from contextlib import asynccontextmanager

from fastapi import HTTPException
from fastapi import FastAPI
from pydantic import BaseModel

from .auth import init_db, lookup_key, seed_admin_key
from .config import settings
from .logger import logger
from .middleware.request_log import RequestLogMiddleware
from .routers import chat, models
from .routers import admin


class ValidateRequest(BaseModel):
    key: str


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    if settings.admin_key:
        seed_admin_key(settings.admin_key)
    logger.info("startup", extra={"ollama_url": settings.ollama_url})
    yield
    logger.info("shutdown")


app = FastAPI(lifespan=lifespan)

app.add_middleware(RequestLogMiddleware)

if settings.dev_cors:
    from fastapi.middleware.cors import CORSMiddleware
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

app.include_router(models.router)
app.include_router(chat.router)
app.include_router(admin.router)


@app.post("/auth/validate")
async def validate_key(req: ValidateRequest):
    entry = lookup_key(req.key)
    if not entry:
        raise HTTPException(status_code=401, detail="Invalid or revoked access key")
    return {"valid": True, "role": entry["role"], "name": entry["name"]}
