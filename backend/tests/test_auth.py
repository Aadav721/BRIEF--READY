"""Offline cryptographic unit tests for Supabase JWKS JWT verification (Phase 4.4)."""

from __future__ import annotations

import json
import time
from typing import Any
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from fastapi.testclient import TestClient

from app.core.auth import JWTVerificationError, SupabaseJWTVerifier
from app.core.config import Settings
from app.main import create_app

ISSUER = "https://example-ref.supabase.co/auth/v1"
JWKS_URL = f"{ISSUER}/.well-known/jwks.json"
AUDIENCE = "authenticated"


def _make_es256_keypair(kid: str = "ec-key-1") -> tuple[Any, dict[str, Any]]:
    priv = ec.generate_private_key(ec.SECP256R1())
    jwk_dict = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(priv.public_key()))
    jwk_dict.update({"kid": kid, "use": "sig", "alg": "ES256"})
    return priv, jwk_dict


def _make_rs256_keypair(kid: str = "rsa-key-1") -> tuple[Any, dict[str, Any]]:
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk_dict = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(priv.public_key()))
    jwk_dict.update({"kid": kid, "use": "sig", "alg": "RS256"})
    return priv, jwk_dict


def _make_token(
    priv_key: Any,
    *,
    alg: str = "ES256",
    kid: str | None = "ec-key-1",
    sub: str | None = None,
    iss: str = ISSUER,
    aud: str = AUDIENCE,
    exp_offset: int = 3600,
    role: str = "authenticated",
    email: str | None = "alice@example.com",
    is_anonymous: bool = False,
) -> str:
    payload: dict[str, Any] = {
        "iss": iss,
        "aud": aud,
        "exp": int(time.time()) + exp_offset,
        "role": role,
    }
    if sub is not None:
        payload["sub"] = sub
    if email is not None:
        payload["email"] = email
    if is_anonymous:
        payload["is_anonymous"] = True
    headers = {"kid": kid} if kid is not None else None
    return jwt.encode(payload, priv_key, algorithm=alg, headers=headers)


def test_valid_es256_and_rs256_tokens_verify_cleanly() -> None:
    ec_priv, ec_jwk = _make_es256_keypair("ec-1")
    rsa_priv, rsa_jwk = _make_rs256_keypair("rsa-1")
    jwks = {"keys": [ec_jwk, rsa_jwk]}

    verifier = SupabaseJWTVerifier(
        jwks_url=JWKS_URL,
        issuer=ISSUER,
        audience=AUDIENCE,
        jwks_fetcher=lambda _url: jwks,
    )

    uid = str(uuid4())
    ec_user = verifier.verify_token(_make_token(ec_priv, alg="ES256", kid="ec-1", sub=uid))
    assert str(ec_user.id) == uid
    assert ec_user.email == "alice@example.com"
    assert ec_user.role == "authenticated"

    rsa_user = verifier.verify_token(_make_token(rsa_priv, alg="RS256", kid="rsa-1", sub=uid))
    assert str(rsa_user.id) == uid


def test_rejects_expired_wrong_iss_wrong_aud_bad_sub_anon_and_wrong_role() -> None:
    ec_priv, ec_jwk = _make_es256_keypair("ec-1")
    verifier = SupabaseJWTVerifier(
        jwks_url=JWKS_URL,
        issuer=ISSUER,
        audience=AUDIENCE,
        jwks_fetcher=lambda _url: {"keys": [ec_jwk]},
    )
    uid = str(uuid4())

    cases = [
        ("expired", _make_token(ec_priv, kid="ec-1", sub=uid, exp_offset=-120)),
        ("wrong_iss", _make_token(ec_priv, kid="ec-1", sub=uid, iss="https://evil.example/auth/v1")),
        ("wrong_aud", _make_token(ec_priv, kid="ec-1", sub=uid, aud="wrong-aud")),
        ("missing_sub", _make_token(ec_priv, kid="ec-1", sub=None)),
        ("non_uuid_sub", _make_token(ec_priv, kid="ec-1", sub="not-a-uuid")),
        ("missing_kid", _make_token(ec_priv, kid=None, sub=uid)),
        ("anonymous", _make_token(ec_priv, kid="ec-1", sub=uid, is_anonymous=True)),
        ("wrong_role", _make_token(ec_priv, kid="ec-1", sub=uid, role="anon")),
    ]
    for label, token in cases:
        with pytest.raises(JWTVerificationError), pytest.MonkeyPatch.context():
            verifier.verify_token(token)


def test_rejects_alg_none_and_hs256_confusion_attack() -> None:
    ec_priv, ec_jwk = _make_es256_keypair("ec-1")
    verifier = SupabaseJWTVerifier(
        jwks_url=JWKS_URL,
        issuer=ISSUER,
        audience=AUDIENCE,
        jwks_fetcher=lambda _url: {"keys": [ec_jwk]},
    )
    uid = str(uuid4())

    hs_token = jwt.encode(
        {
            "iss": ISSUER,
            "aud": AUDIENCE,
            "exp": int(time.time()) + 3600,
            "sub": uid,
            "role": "authenticated",
        },
        "shared-secret-value-at-least-32-bytes",
        algorithm="HS256",
        headers={"kid": "ec-1"},
    )
    none_token = jwt.encode(
        {
            "iss": ISSUER,
            "aud": AUDIENCE,
            "exp": int(time.time()) + 3600,
            "sub": uid,
            "role": "authenticated",
        },
        key="",
        algorithm="none",
        headers={"kid": "ec-1"},
    )

    for tok in (hs_token, none_token):
        with pytest.raises(JWTVerificationError):
            verifier.verify_token(tok)


def test_unknown_kid_refresh_is_cooldown_rate_limited() -> None:
    ec_priv_1, ec_jwk_1 = _make_es256_keypair("ec-1")
    ec_priv_2, ec_jwk_2 = _make_es256_keypair("ec-2")
    fetch_count = 0
    now = 100.0
    active_keys = [ec_jwk_1]

    def fetcher(_url: str) -> dict[str, Any]:
        nonlocal fetch_count
        fetch_count += 1
        return {"keys": list(active_keys)}

    verifier = SupabaseJWTVerifier(
        jwks_url=JWKS_URL,
        issuer=ISSUER,
        audience=AUDIENCE,
        jwks_fetcher=fetcher,
        clock=lambda: now,
        refresh_cooldown_seconds=60.0,
    )

    uid = str(uuid4())
    # Initial load -> fetch #1
    verifier.verify_token(_make_token(ec_priv_1, kid="ec-1", sub=uid))
    assert fetch_count == 1

    # Random unknown kid bursts inside 60s window MUST NOT trigger extra HTTP fetches
    unknown_tok = _make_token(ec_priv_2, kid="attacker-random-kid", sub=uid)
    for _ in range(5):
        with pytest.raises(JWTVerificationError):
            verifier.verify_token(unknown_tok)
    assert fetch_count == 1

    # Key rotation after cooldown window -> triggers exactly 1 refresh and succeeds
    now = 165.0
    active_keys.append(ec_jwk_2)
    rotated = verifier.verify_token(_make_token(ec_priv_2, kid="ec-2", sub=uid))
    assert str(rotated.id) == uid
    assert fetch_count == 2


def test_health_stays_public_while_me_and_analysis_require_bearer_jwt() -> None:
    ec_priv, ec_jwk = _make_es256_keypair("ec-1")
    settings = Settings(
        app_env="test",
        supabase_url="https://example-ref.supabase.co",
        ai_provider="unconfigured",
    )
    app = create_app(settings=settings)
    app.state.jwt_verifier = SupabaseJWTVerifier(
        jwks_url=JWKS_URL,
        issuer=ISSUER,
        audience=AUDIENCE,
        jwks_fetcher=lambda _url: {"keys": [ec_jwk]},
    )

    uid = str(uuid4())
    valid_token = _make_token(ec_priv, kid="ec-1", sub=uid, email="owner@example.com")

    with TestClient(app) as client:
        # /health remains public
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json() == {"status": "ok", "service": "briefready-api"}

        # Missing or malformed header -> 401 with WWW-Authenticate: Bearer
        for headers in ({}, {"Authorization": "Basic abc"}, {"Authorization": "Bearer bad.tok.en"}):
            me = client.get("/api/v1/auth/me", headers=headers)
            assert me.status_code == 401
            assert me.headers.get("www-authenticate") == "Bearer"

            ana = client.post(
                "/api/v1/analysis",
                json={"project_title": "Website Project", "original_request": "Build a modern website quickly with login."},
                headers=headers,
            )
            assert ana.status_code == 401
            assert ana.headers.get("www-authenticate") == "Bearer"

        # Valid JWT returns verified identity
        me_ok = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {valid_token}"})
        assert me_ok.status_code == 200
        assert me_ok.json()["id"] == uid
        assert me_ok.json()["email"] == "owner@example.com"


def test_config_split_supabase_flags_and_strict_algorithm_filter() -> None:
    url_only = Settings(
        app_env="test",
        supabase_url="https://example-ref.supabase.co",
        supabase_publishable_key=None,
        supabase_service_role_key=None,
        supabase_db_url=None,
        supabase_jwt_algorithms="HS256,none,ES256",
    )
    assert url_only.is_supabase_auth_configured is True
    assert url_only.is_supabase_admin_configured is False
    assert url_only.is_supabase_db_configured is False
    assert url_only.supabase_jwt_algorithms_list == ["ES256"]
    assert url_only.supabase_issuer == ISSUER
    assert url_only.supabase_jwks_url == JWKS_URL


def test_initial_jwks_outage_returns_503_and_recovers_after_cooldown() -> None:
    ec_priv, ec_jwk = _make_es256_keypair("ec-1")
    now = 100.0
    fetch_calls = 0
    upstream_up = False

    def flaky_fetcher(_url: str) -> dict[str, Any]:
        nonlocal fetch_calls
        fetch_calls += 1
        if not upstream_up:
            raise RuntimeError("secret-internal-upstream-host-down")
        return {"keys": [ec_jwk]}

    settings = Settings(app_env="test", supabase_url="https://example-ref.supabase.co")
    app = create_app(settings=settings)
    app.state.jwt_verifier = SupabaseJWTVerifier(
        jwks_url=JWKS_URL,
        issuer=ISSUER,
        audience=AUDIENCE,
        jwks_fetcher=flaky_fetcher,
        clock=lambda: now,
        refresh_cooldown_seconds=60.0,
    )

    uid = str(uuid4())
    valid_token = _make_token(ec_priv, kid="ec-1", sub=uid)

    with TestClient(app) as client:
        # Initial cold-start outage -> 503 with safe message (never leaks internal exception)
        r1 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {valid_token}"})
        assert r1.status_code == 503
        assert "secret-internal" not in r1.json()["detail"]
        assert fetch_calls == 1

        # Burst inside cooldown window stays 503 without hammering upstream
        r2 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {valid_token}"})
        assert r2.status_code == 503
        assert fetch_calls == 1

        # After cooldown and recovery -> succeeds 200
        now = 165.0
        upstream_up = True
        r3 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {valid_token}"})
        assert r3.status_code == 200
        assert r3.json()["id"] == uid
        assert fetch_calls == 2


def test_cached_keys_keep_verifying_when_jwks_refresh_fails() -> None:
    ec_priv, ec_jwk = _make_es256_keypair("ec-1")
    other_priv, _other_jwk = _make_es256_keypair("ec-other")
    now = 100.0
    upstream_up = True

    def fetcher(_url: str) -> dict[str, Any]:
        if not upstream_up:
            raise RuntimeError("transient outage")
        return {"keys": [ec_jwk]}

    settings = Settings(app_env="test", supabase_url="https://example-ref.supabase.co")
    app = create_app(settings=settings)
    app.state.jwt_verifier = SupabaseJWTVerifier(
        jwks_url=JWKS_URL,
        issuer=ISSUER,
        audience=AUDIENCE,
        jwks_fetcher=fetcher,
        clock=lambda: now,
        cache_ttl_seconds=60,
        refresh_cooldown_seconds=60.0,
    )

    uid = str(uuid4())
    valid_token = _make_token(ec_priv, kid="ec-1", sub=uid)
    bad_sig_token = _make_token(other_priv, kid="ec-1", sub=uid)

    with TestClient(app) as client:
        # Warm cache
        assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {valid_token}"}).status_code == 200

        # Upstream goes down and TTL expires: cached key MUST continue verifying valid tokens
        upstream_up = False
        now = 170.0
        assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {valid_token}"}).status_code == 200
        # Invalid signature MUST still return 401
        assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {bad_sig_token}"}).status_code == 401
