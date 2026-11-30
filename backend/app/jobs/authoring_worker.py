"""Designer LESSON_PACKAGE_DRAFT worker (T22 V1/V2/V5).

Transaction discipline (same shape as the teaching worker):

1. short transaction: QUEUED -> RUNNING, spend one attempt from the budget;
2. **no transaction**: call the Designer through the frozen gateway abstraction;
3. short transaction: validate the returned structured spec and store the
   package, then render the real files.

The gateway is never called for ``gateway_mode='knodo'`` unless a live
authorisation exists: without it the job fails closed with
``AUTHORING_LIVE_NOT_AUTHORIZED`` and the report stays honest.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.config import Settings
from app.core.database import get_engine
from app.integrations.knodo.gateway import build_gateway
from app.integrations.knodo.operations import Operation
from app.integrations.knodo.schema_models import default_registry
from app.integrations.knodo.types import GatewayStatus
from app.modules.ai.service import target_arguments
from app.modules.authoring.errors import AuthoringError
from app.modules.authoring.material import build_package_request, load_authoring_material
from app.modules.authoring.models import AuthoringJob
from app.modules.authoring.service import (
    claim_attempt,
    complete_job_failure,
    lock_job,
    store_package,
)

logger = logging.getLogger(__name__)

LIVE_NOT_AUTHORIZED = "AUTHORING_LIVE_NOT_AUTHORIZED"
GATEWAY_DISABLED = "AUTHORING_GATEWAY_DISABLED"
STALE_RUNNING = "AUTHORING_WORKER_RESTARTED"
SPEC_INVALID = "AUTHORING_SPEC_INVALID"
TARGET_UNAVAILABLE = "AUTHORING_LOCAL_TARGET_UNAVAILABLE"


def session_factory(settings: Settings) -> async_sessionmaker:
    return async_sessionmaker(engine_for(settings), expire_on_commit=False)


def engine_for(settings: Settings):
    return get_engine(settings.active_database_url, settings.app_env)


def validate_spec(request: dict, payload: object) -> dict | None:
    """Validate the draft shape and the scope of this authoring request."""

    if default_registry().validate_response(Operation.LESSON_PACKAGE_DRAFT, payload):
        return None
    assert isinstance(payload, dict)
    if any(
        payload[field] != request[field]
        for field in ("request_id", "chapter_id", "curriculum_revision", "stage")
    ):
        return None

    lesson = request["lesson_spec"]
    allowed_resources = set(request["allowed_resource_ids"])
    if any(
        activity["suggested_resource_id"] is not None
        and activity["suggested_resource_id"] not in allowed_resources
        for activity in payload["activities"]
    ):
        return None
    if payload["asset_requests"] and not lesson["asset_requests_allowed"]:
        return None

    allowed_sources = {
        (source["source_id"], source["revision"], source["locator"])
        for source in request["knowledge_context"]
    }
    references = list(payload["source_refs"])
    for animation in payload["animation_specs"]:
        if animation["template"] not in lesson["allowed_animation_templates"]:
            return None
        if animation["template"] == "BINARY_SEARCH" and (
            animation["target"] is None or animation["values"] != sorted(animation["values"])
        ):
            return None
        references.extend(animation["source_refs"])
    if any(
        (ref["source_id"], ref["revision"], ref["locator"]) not in allowed_sources
        for ref in references
    ):
        return None
    return payload


async def execute_job(settings: Settings, job_id: uuid.UUID) -> str:
    """Run one job attempt. Returns the terminal status it reached."""

    factory = session_factory(settings)
    async with factory() as db:
        job = await claim_attempt(db, job_id=job_id)
        if job is None:
            return "NO_ATTEMPT"
        gateway_mode = job.gateway_mode
        run_ref = job.run_ref
        assert run_ref is not None
        if gateway_mode == "knodo":
            return await complete_job_failure(
                db, job_id=job_id, run_ref=run_ref, code=LIVE_NOT_AUTHORIZED
            )
        if gateway_mode not in {"fixture", "local"} or gateway_mode != settings.gateway_mode:
            return await complete_job_failure(
                db, job_id=job_id, run_ref=run_ref, code=GATEWAY_DISABLED
            )
        try:
            # Server-side truth only: the exact revision the job is bound to.
            material = await load_authoring_material(db, revision_id=job.chapter_revision_id)
        except AuthoringError as error:
            return await complete_job_failure(db, job_id=job_id, run_ref=run_ref, code=error.code)
        request = build_package_request(material, request_id=run_ref)
        target_options = {}
        if gateway_mode == "local":
            try:
                target_options = await target_arguments(
                    db, Operation.LESSON_PACKAGE_DRAFT, request, require_route=True
                )
            except ValueError:
                pass
            target = target_options.get("target")
            if target is None or target.provider != "LOCAL":
                return await complete_job_failure(
                    db, job_id=job_id, run_ref=run_ref, code=TARGET_UNAVAILABLE
                )

    try:
        gateway = build_gateway(settings)
        try:
            if gateway_mode == "fixture" and settings.authoring_fixture_delay_seconds > 0:
                await asyncio.sleep(settings.authoring_fixture_delay_seconds)
            result = await gateway.invoke(
                Operation.LESSON_PACKAGE_DRAFT,
                request,
                invocation_id=run_ref,
                timeout_seconds=settings.attempt_timeout_seconds,
                **target_options,
            )
        finally:
            await gateway.aclose()
    except Exception as error:  # gateway failures are recorded, never guessed
        logger.warning("designer gateway failed for job %s: %s", run_ref, type(error).__name__)
        async with factory() as db:
            return await complete_job_failure(
                db, job_id=job_id, run_ref=run_ref, code="AUTHORING_GATEWAY_FAILED"
            )

    async with factory() as db:
        if result.status is not GatewayStatus.OK or result.output is None:
            code = (
                result.error.reason_code
                if result.error is not None
                else f"AUTHORING_GATEWAY_{result.status.value}"
            )
            return await complete_job_failure(db, job_id=job_id, run_ref=run_ref, code=code)
        spec = validate_spec(request, result.output)
        if spec is None:
            return await complete_job_failure(db, job_id=job_id, run_ref=run_ref, code=SPEC_INVALID)
        job = await lock_job(db, job_id)
        if job is None or job.run_ref != run_ref:
            return "CANCELLED"
        if job.status != "RUNNING":
            return job.status
        try:
            await store_package(db, settings=settings, job=job, spec=spec)
        except AuthoringError as error:
            await db.rollback()
            return await complete_job_failure(db, job_id=job_id, run_ref=run_ref, code=error.code)
        except Exception as error:  # pragma: no cover - defensive
            logger.warning("authoring store failed for job %s: %s", job_id, type(error).__name__)
            await db.rollback()
            return await complete_job_failure(
                db, job_id=job_id, run_ref=run_ref, code="AUTHORING_STORE_FAILED"
            )
    return "SUCCEEDED"


async def recover_authoring_jobs(settings: Settings) -> int:
    """Mark runs that were interrupted by a restart as failed (no zombie RUNNING)."""

    factory = session_factory(settings)
    lease_seconds = max(settings.authoring_lease_seconds, settings.attempt_timeout_seconds)
    cutoff = datetime.now(UTC) - timedelta(seconds=lease_seconds)
    recovered = 0
    async with factory() as db:
        rows = await db.scalars(
            select(AuthoringJob)
            .where(AuthoringJob.status == "RUNNING", AuthoringJob.updated_at <= cutoff)
            .with_for_update(skip_locked=True)
        )
        for job in rows:
            job.status = "FAILED"
            job.error_code = STALE_RUNNING
            recovered += 1
        await db.commit()
    return recovered


__all__ = [
    "GATEWAY_DISABLED",
    "LIVE_NOT_AUTHORIZED",
    "SPEC_INVALID",
    "execute_job",
    "recover_authoring_jobs",
    "session_factory",
    "validate_spec",
]
