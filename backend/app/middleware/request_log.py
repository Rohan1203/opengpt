import logging
import time

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

logger = logging.getLogger("app")


class RequestLogMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        start = time.perf_counter()
        status_code = 500
        try:
            response = await call_next(request)
            status_code = response.status_code
            return response
        except Exception as exc:
            logger.error(
                "unhandled_exception",
                extra={"path": request.url.path, "exc": str(exc)},
                exc_info=True,
            )
            raise
        finally:
            duration_ms = round((time.perf_counter() - start) * 1000, 2)
            level = logging.WARNING if status_code >= 400 else logging.INFO
            logger.log(
                level,
                "access",
                extra={
                    "method": request.method,
                    "path": str(request.url.path),
                    "query": str(request.url.query) or None,
                    "status": status_code,
                    "duration_ms": duration_ms,
                    "client_ip": request.headers.get("x-real-ip") or (
                        request.client.host if request.client else None
                    ),
                    "ua": request.headers.get("user-agent"),
                },
            )
