"""Centralized logging configuration for BriefReady API."""

from __future__ import annotations

import logging


def configure_logging(level: str = "INFO") -> None:
    """Configure application-wide structured-friendly plain-text logging."""
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    root_logger = logging.getLogger()

    if not root_logger.handlers:
        logging.basicConfig(
            level=numeric_level,
            format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S",
        )
    else:
        root_logger.setLevel(numeric_level)
