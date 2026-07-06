import json
import logging
import time

import httpx
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from ..auth import require_user
from ..config import settings
from ..schemas.chat import ChatRequest

logger = logging.getLogger("app")
router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("")
async def chat(req: ChatRequest, _: dict = Depends(require_user)):
    messages = []
    if req.system_prompt:
        messages.append({"role": "system", "content": req.system_prompt})
    messages += req.history + [{"role": "user", "content": req.message}]

    async def stream():
        t_start = time.time()
        async with httpx.AsyncClient(timeout=None) as client:
            async with client.stream(
                "POST",
                f"{settings.ollama_url}/api/chat",
                json={
                    "model": req.model,
                    "messages": messages,
                    "stream": True,
                    "options": {
                        "temperature": req.options.temperature,
                        "top_p": req.options.top_p,
                        "top_k": req.options.top_k,
                        "repeat_penalty": req.options.repeat_penalty,
                    },
                },
            ) as res:
                async for line in res.aiter_lines():
                    if not line:
                        continue
                    data = json.loads(line)
                    token = data.get("message", {}).get("content", "")
                    if token:
                        yield json.dumps({"type": "token", "content": token}) + "\n"

                    if data.get("done"):
                        elapsed_ms = (time.time() - t_start) * 1000
                        response_tokens = data.get("eval_count", 0)
                        prompt_tokens = data.get("prompt_eval_count", 0)
                        eval_duration_ns = data.get("eval_duration", 1)
                        tokens_per_sec = (
                            response_tokens / (eval_duration_ns / 1e9)
                            if eval_duration_ns > 0 and response_tokens > 0
                            else 0
                        )
                        stats = {
                            "type": "stats",
                            "prompt_tokens": prompt_tokens,
                            "response_tokens": response_tokens,
                            "tokens_per_sec": round(tokens_per_sec, 1),
                            "elapsed_ms": round(elapsed_ms),
                        }
                        yield json.dumps(stats) + "\n"
                        logger.info(
                            "chat_complete",
                            extra={
                                "model": req.model,
                                "prompt_tokens": prompt_tokens,
                                "response_tokens": response_tokens,
                                "tokens_per_sec": round(tokens_per_sec, 1),
                                "elapsed_ms": round(elapsed_ms),
                            },
                        )
                        break

    return StreamingResponse(stream(), media_type="application/x-ndjson")
