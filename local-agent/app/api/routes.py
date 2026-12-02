"""Private HTTP v1 routes."""

from __future__ import annotations

import hmac
import json
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import ValidationError

from app.errors import AgentError, invalid_json, invalid_request
from app.schemas import InvokeRequest
from app.service import LocalAgentService

router = APIRouter()
_REPLY_PROGRESS_HEADER = "x-k12-reply-progress"


class AuthError(Exception):
    pass


def _service(request: Request) -> LocalAgentService:
    return request.app.state.service


def _error(
    code: str, message: str, retry_hint: str, http_status: int, invocation_id: str | None = None
):
    return JSONResponse(
        status_code=http_status,
        content={
            "schema_version": "k12.agent.error.v1",
            "invocation_id": invocation_id,
            "error": {"code": code, "retry_hint": retry_hint, "message": message},
        },
    )


def _require_token(request: Request) -> None:
    settings = request.app.state.settings
    expected = settings.token
    if not expected:
        raise AuthError("service token is not configured")
    header = request.headers.get("authorization", "")
    prefix = "Bearer "
    if not header.startswith(prefix):
        raise AuthError("missing bearer token")
    provided = header[len(prefix) :].strip()
    if not hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8")):
        raise AuthError("invalid bearer token")


@router.get("/health/live")
async def health_live() -> dict[str, Any]:
    return {"status": "live"}


@router.get("/health/ready")
async def health_ready(request: Request):
    ok, details = _service(request).ready()
    return JSONResponse(
        status_code=200 if ok else 503,
        content={"status": "ready" if ok else "not_ready", **details},
    )


@router.post("/v1/invocations")
async def create_invocation(request: Request):
    _require_token(request)
    service = _service(request)
    settings = request.app.state.settings
    raw = await request.body()
    if len(raw) > settings.max_payload_bytes * 2:
        error = AgentError(
            "PAYLOAD_TOO_LARGE", "request body exceeds the byte budget", "NEVER", 413
        )
        return JSONResponse(status_code=413, content=_envelope(None, error))
    try:
        body = json.loads(raw)
    except json.JSONDecodeError as exc:
        error = invalid_json(f"request body is not valid JSON: {exc.msg}")
        return JSONResponse(status_code=400, content=_envelope(None, error))
    try:
        envelope = InvokeRequest.model_validate(body)
    except ValidationError as exc:
        fields = ", ".join(".".join(str(part) for part in item["loc"]) for item in exc.errors()[:6])
        error = invalid_request(f"request envelope is invalid at: {fields}")
        return JSONResponse(status_code=422, content=_envelope(None, error))
    wants_sse = "text/event-stream" in request.headers.get("accept", "").lower()
    if wants_sse:
        report_progress = request.headers.get(_REPLY_PROGRESS_HEADER) != "0"
        status, payload, stream = await service.invoke_stream(
            envelope, report_progress=report_progress
        )
        if stream is None:
            return JSONResponse(status_code=status, content=payload)

        async def sse_body() -> AsyncIterator[bytes]:
            async for event_name, event_payload in stream:
                encoded = json.dumps(event_payload, ensure_ascii=False, separators=(",", ":"))
                yield f"event: {event_name}\ndata: {encoded}\n\n".encode("utf-8")

        return StreamingResponse(
            sse_body(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )
    status, payload = await service.invoke(
        envelope, report_progress=request.headers.get(_REPLY_PROGRESS_HEADER) == "1"
    )
    return JSONResponse(status_code=status, content=payload)


@router.get("/v1/invocations/{invocation_id}")
async def get_invocation(request: Request, invocation_id: str):
    _require_token(request)
    status, payload = _service(request).get(
        invocation_id, include_progress=request.headers.get(_REPLY_PROGRESS_HEADER) == "1"
    )
    return JSONResponse(status_code=status, content=payload, headers={"Cache-Control": "no-store"})


@router.post("/v1/invocations/{invocation_id}/cancel")
async def cancel_invocation(request: Request, invocation_id: str):
    _require_token(request)
    status, payload = _service(request).cancel(invocation_id)
    return JSONResponse(status_code=status, content=payload)


def _envelope(invocation_id: str | None, error: AgentError) -> dict[str, Any]:
    return {
        "schema_version": "k12.agent.error.v1",
        "invocation_id": invocation_id,
        "error": {"code": error.code, "retry_hint": error.retry_hint, "message": error.message},
    }
