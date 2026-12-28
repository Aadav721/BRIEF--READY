"""Thread-safe in-memory sliding-window rate limiting and concurrency guards."""

from __future__ import annotations

import asyncio
import math
import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import HTTPException, Request, status


def extract_client_ip(request: Request) -> str:
    """Resolve client IP safely without logging sensitive headers."""
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        first = forwarded.split(",", 1)[0].strip()
        if first:
            return first[:64]
    real_ip = request.headers.get("x-real-ip", "").strip()
    if real_ip:
        return real_ip[:64]
    if request.client and request.client.host:
        return str(request.client.host)[:64]
    return "unknown"


class SlidingWindowRateLimiter:
    """Per-IP sliding window limiter protecting public AI endpoints from abuse."""

    def __init__(self, *, max_keys: int = 5000) -> None:
        self._max_keys = max_keys
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()

    def check_and_consume(
        self,
        key: str,
        *,
        per_minute: int,
        per_hour: int,
        now: float | None = None,
    ) -> tuple[bool, int]:
        ts = time.monotonic() if now is None else now
        hour_cutoff = ts - 3600.0
        min_cutoff = ts - 60.0

        with self._lock:
            if len(self._buckets) >= self._max_keys and key not in self._buckets:
                stale_keys = [
                    k for k, dq in self._buckets.items() if not dq or dq[-1] < hour_cutoff
                ]
                for sk in stale_keys:
                    self._buckets.pop(sk, None)
                if len(self._buckets) >= self._max_keys:
                    oldest_key = next(iter(self._buckets), None)
                    if oldest_key is not None:
                        self._buckets.pop(oldest_key, None)

            dq = self._buckets[key]
            while dq and dq[0] < hour_cutoff:
                dq.popleft()

            in_hour = len(dq)
            if in_hour >= per_hour:
                retry_after = max(1, int(math.ceil(3600.0 - (ts - dq[0]))))
                return False, retry_after

            in_minute = sum(1 for item in dq if item >= min_cutoff)
            if in_minute >= per_minute:
                oldest_in_min = next((item for item in dq if item >= min_cutoff), ts)
                retry_after = max(1, int(math.ceil(60.0 - (ts - oldest_in_min))))
                return False, retry_after

            dq.append(ts)
            return True, 0


class CopilotConcurrencyGuard:
    """Async semaphore wrapper preventing simultaneous requests from overwhelming the AI provider."""

    def __init__(self, limit: int = 6) -> None:
        self._limit = max(1, limit)
        self._sem: asyncio.Semaphore | None = None
        self._active = 0

    def _get_sem(self) -> asyncio.Semaphore:
        # Lazily create per active event loop (safe across pytest TestClient loops).
        if self._sem is None:
            self._sem = asyncio.Semaphore(self._limit)
        return self._sem

    async def acquire_or_429(self) -> None:
        sem = self._get_sem()
        if sem.locked():
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="BriefReady AI is handling high demand right now. Please wait a moment and retry.",
                headers={"Retry-After": "3"},
            )
        await sem.acquire()
        self._active += 1

    def release(self) -> None:
        if self._sem is not None and self._active > 0:
            self._active -= 1
            self._sem.release()


copilot_rate_limiter = SlidingWindowRateLimiter()
