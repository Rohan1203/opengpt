import json
import logging
import logging.handlers
import os
import sys
from datetime import datetime, timezone

LOG_DIR = os.getenv("LOG_DIR", "/app/logs")


class JsonFormatter(logging.Formatter):
    _SKIP = frozenset({
        "args", "asctime", "created", "exc_info", "exc_text", "filename",
        "funcName", "levelname", "levelno", "lineno", "module", "msecs",
        "message", "msg", "name", "pathname", "process", "processName",
        "relativeCreated", "stack_info", "thread", "threadName",
    })

    def format(self, record: logging.LogRecord) -> str:
        base = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname.lower(),
            "logger": record.name,
            "msg": record.getMessage(),
        }
        if record.exc_info:
            base["exc"] = self.formatException(record.exc_info)
        base.update({k: v for k, v in record.__dict__.items() if k not in self._SKIP})
        return json.dumps(base)


class _MsgFilter(logging.Filter):
    """Allow or block records by their msg string."""
    def __init__(self, msg: str, *, exclude: bool = False):
        self._msg = msg
        self._exclude = exclude

    def filter(self, record: logging.LogRecord) -> bool:
        matches = record.getMessage() == self._msg
        return not matches if self._exclude else matches


def _rotating(filename: str, level: int, *filters: logging.Filter) -> logging.Handler:
    os.makedirs(LOG_DIR, exist_ok=True)
    h = logging.handlers.RotatingFileHandler(
        os.path.join(LOG_DIR, filename),
        maxBytes=10 * 1024 * 1024,  # 10 MB per file
        backupCount=5,
        encoding="utf-8",
    )
    h.setLevel(level)
    h.setFormatter(JsonFormatter())
    for f in filters:
        h.addFilter(f)
    return h


def setup_logging() -> logging.Logger:
    # ── stdout — full stream (for docker logs / log drivers) ──────────────────
    stdout = logging.StreamHandler(sys.stdout)
    stdout.setFormatter(JsonFormatter())
    stdout.setLevel(logging.DEBUG)

    # ── access.log — HTTP request records only ────────────────────────────────
    access_h = _rotating("access.log", logging.INFO, _MsgFilter("access"))

    # ── application.log — all app events (all levels), level field in each record
    app_h = _rotating("application.log", logging.DEBUG, _MsgFilter("access", exclude=True))

    logging.root.setLevel(logging.DEBUG)
    logging.root.handlers = [stdout, access_h, app_h]

    # Keep external library noise out of our logs
    for lib in ("httpx", "httpcore", "uvicorn.error"):
        logging.getLogger(lib).setLevel(logging.WARNING)

    # Suppress uvicorn's own access log — handled via our middleware
    logging.getLogger("uvicorn.access").handlers = []
    logging.getLogger("uvicorn.access").propagate = False

    return logging.getLogger("app")


logger = setup_logging()
