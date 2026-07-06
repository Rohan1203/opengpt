import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..auth import create_key, list_keys, require_admin, revoke_key

logger = logging.getLogger("app")
router = APIRouter(prefix="/admin", tags=["admin"])


class CreateKeyRequest(BaseModel):
    name: str
    role: str = "user"


@router.get("/keys")
async def get_keys(_: dict = Depends(require_admin)):
    return {"keys": list_keys()}


@router.post("/keys")
async def post_key(req: CreateKeyRequest, admin: dict = Depends(require_admin)):
    if req.role not in ("admin", "user"):
        raise HTTPException(status_code=400, detail="Role must be 'admin' or 'user'")
    key = create_key(req.name, req.role)
    logger.info("key_generated_via_ui", extra={"by": admin.get("name"), "new_key_name": req.name})
    return key  # includes the raw key value — shown only this once


@router.delete("/keys/{key_id}")
async def delete_key(key_id: str, admin: dict = Depends(require_admin)):
    if not revoke_key(key_id):
        raise HTTPException(status_code=404, detail="Key not found")
    return {"ok": True}
