import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from ..auth import get_disabled_models, require_admin, require_user, set_model_enabled
from ..config import settings
from ..schemas.models import EnableRequest, PullRequest

logger = logging.getLogger("app")
router = APIRouter(prefix="/models", tags=["models"])


@router.get("")
async def list_models(caller: dict = Depends(require_user)):
    async with httpx.AsyncClient() as client:
        try:
            res = await client.get(f"{settings.ollama_url}/api/tags")
            data = res.json()
            all_names = [m["name"] for m in data.get("models", [])]
            disabled = get_disabled_models()
            if caller.get("role") == "admin":
                return {"models": [{"name": n, "enabled": n not in disabled} for n in all_names]}
            return {"models": [{"name": n, "enabled": True} for n in all_names if n not in disabled]}
        except Exception:
            raise HTTPException(status_code=503, detail="Ollama not reachable. Run: ollama serve")


@router.get("/{model_name}/info")
async def model_info(model_name: str, _: dict = Depends(require_user)):
    async with httpx.AsyncClient() as client:
        try:
            res = await client.post(f"{settings.ollama_url}/api/show", json={"name": model_name})
            data = res.json()
            context_length = None
            for key, val in data.get("model_info", {}).items():
                if any(k in key for k in ("context_length", "ctx_length", "max_position")):
                    context_length = val
                    break
            if not context_length:
                for line in data.get("parameters", "").splitlines():
                    if "num_ctx" in line:
                        try:
                            context_length = int(line.split()[-1])
                        except ValueError:
                            pass
            return {"context_length": context_length or 4096}
        except Exception:
            return {"context_length": 4096}


@router.post("/pull")
async def pull_model(req: PullRequest, _: dict = Depends(require_admin)):
    logger.info("pull_start", extra={"model": req.name})

    async def stream():
        async with httpx.AsyncClient(timeout=None) as client:
            async with client.stream(
                "POST",
                f"{settings.ollama_url}/api/pull",
                json={"name": req.name, "stream": True},
            ) as res:
                async for line in res.aiter_lines():
                    if line:
                        yield line + "\n"
        logger.info("pull_done", extra={"model": req.name})

    return StreamingResponse(stream(), media_type="application/x-ndjson")


@router.patch("/{model_name}/enabled")
async def toggle_model_enabled(model_name: str, req: EnableRequest, _: dict = Depends(require_admin)):
    set_model_enabled(model_name, req.enabled)
    return {"ok": True}


@router.delete("/{model_name}")
async def delete_model(model_name: str, _: dict = Depends(require_admin)):
    async with httpx.AsyncClient() as client:
        try:
            res = await client.request(
                "DELETE", f"{settings.ollama_url}/api/delete", json={"name": model_name}
            )
            if res.status_code == 200:
                logger.info("model_deleted", extra={"model": model_name})
                return {"ok": True}
            raise HTTPException(status_code=res.status_code, detail="Failed to delete model")
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
