"""K12 local agent service entry point."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.api.routes import AuthError, router
from app.config import get_settings
from app.errors import AgentError
from app.service import LocalAgentService

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("k12.local_agent")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    app.state.settings = settings
    service = LocalAgentService(settings)
    try:
        service.startup()
    except AgentError as exc:
        # Stay up so `/health/ready` can report the concrete reason; every
        # admitted call fails closed in that state.
        service.startup_error = f"{exc.code}: {exc.message}"
        logger.error("local agent startup is degraded: %s", service.startup_error)
    app.state.service = service
    try:
        yield
    finally:
        service.shutdown()


app = FastAPI(
    title="K12 local agent",
    version="0.1.0",
    description="Private agent execution service for the Shuangling K12 platform",
    lifespan=lifespan,
)


@app.exception_handler(AuthError)
async def _auth_error(_: Request, exc: AuthError) -> JSONResponse:
    return JSONResponse(
        status_code=401,
        content={
            "schema_version": "k12.agent.error.v1",
            "invocation_id": None,
            "error": {"code": "UNAUTHORIZED", "retry_hint": "NEVER", "message": str(exc)},
        },
    )


app.include_router(router)
