"""Logging configuration using structlog"""

import logging
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any, Dict

import structlog
from structlog.types import Processor

from .config import get_settings

settings = get_settings()
AGENT_ROOT = Path(__file__).resolve().parents[2]


def setup_logging(log_level: str | None = None) -> None:
    """Configure structlog for the application"""

    level = log_level or settings.log_level

    shared_processors: list[Processor] = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_logger_name,
        structlog.stdlib.add_log_level,
        structlog.stdlib.PositionalArgumentsFormatter(),
        structlog.processors.TimeStamper(fmt="ISO"),
        structlog.processors.StackInfoRenderer(),
        structlog.processors.format_exc_info,
        structlog.processors.UnicodeDecoder(),
    ]

    pretty = settings.debug or settings.app_env == "dev"

    def formatter(colors: bool) -> logging.Formatter:
        # Pretty text for development, JSON for production; no color codes in files
        renderers: list[Processor] = (
            [structlog.dev.ConsoleRenderer(colors=colors)]
            if pretty
            else [structlog.processors.dict_tracebacks, structlog.processors.JSONRenderer()]
        )
        return structlog.stdlib.ProcessorFormatter(
            foreign_pre_chain=shared_processors,
            processors=[structlog.stdlib.ProcessorFormatter.remove_processors_meta, *renderers],
        )

    structlog.configure(
        processors=shared_processors + [structlog.stdlib.ProcessorFormatter.wrap_for_formatter],
        wrapper_class=structlog.stdlib.BoundLogger,
        logger_factory=structlog.stdlib.LoggerFactory(),
        cache_logger_on_first_use=True,
    )

    console = logging.StreamHandler(sys.stdout)
    console.setFormatter(formatter(colors=True))
    handlers: list[logging.Handler] = [console]

    if settings.log_dir:
        log_dir = AGENT_ROOT / settings.log_dir  # an absolute log_dir replaces AGENT_ROOT
        log_dir.mkdir(parents=True, exist_ok=True)
        file = RotatingFileHandler(
            log_dir / "agent.log",
            maxBytes=10_000_000,
            backupCount=5,
            encoding="utf-8",
        )
        file.setFormatter(formatter(colors=False))
        handlers.append(file)
        # uvicorn does not pass its records to the root logger
        logging.getLogger("uvicorn").addHandler(file)

    root = logging.getLogger()
    root.handlers = handlers
    root.setLevel(getattr(logging, level.upper()))

    # Reduce noise from third-party libraries
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
    logging.getLogger("langchain").setLevel(logging.WARNING)
    logging.getLogger("langgraph").setLevel(logging.WARNING)
    # At DEBUG these write request bodies, which contain document text
    for name in ("openai", "anthropic", "urllib3", "asyncio", "psycopg"):
        logging.getLogger(name).setLevel(logging.WARNING)


def get_logger(name: str) -> structlog.stdlib.BoundLogger:
    """Get a structured logger instance"""
    return structlog.get_logger(name)


def log_context(**kwargs):
    """Context manager to add context variables to all log statements within the block."""
    return structlog.contextvars.bound_contextvars(**kwargs)
