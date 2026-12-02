"""Durable polling consumer for queued teaching and authoring work.

The API may keep its in-process fast path in development. A deployment sets
``TEACHING_AUTORUN=false`` and ``AUTHORING_AUTORUN=false`` so this process is
the single consumer. Teaching leases make a restart or duplicate poll safe;
authoring claims are consumed serially by this worker.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import signal
import uuid
from collections.abc import Awaitable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.config import Settings
from app.core.database import get_engine
from app.integrations.knodo.gateway import build_gateway
from app.jobs.authoring_worker import execute_job, recover_authoring_jobs
from app.jobs.codelab_worker import execute_code_run, recover_code_runs
from app.jobs.teaching_worker import execute_run, recover_runs
from app.modules.assessment.models import GenerationJob
from app.modules.assessment.service import execute_student_generation, recover_student_generations
from app.modules.authoring.models import AuthoringJob
from app.modules.codelab.models import CodeRun
from app.modules.context.trace import prune, sweep_stale
from app.modules.teaching.models import AgentRun

logger = logging.getLogger("k12.worker")

# Trace sweep/prune is cheap but not needed every second; run it every ~30 polls.
_MAINTENANCE_EVERY_POLLS = 30


def _poll_seconds() -> float:
    raw = os.environ.get("WORKER_POLL_SECONDS", "1")
    try:
        return max(0.2, min(float(raw), 30.0))
    except ValueError:
        return 1.0


async def _queued_ids(settings: Settings) -> tuple[list[str], list[str], list[str], list[str]]:
    engine = get_engine(settings.active_database_url, settings.app_env)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as db:
        teaching = [
            str(value)
            for value in (
                await db.scalars(select(AgentRun.id).where(AgentRun.status == "QUEUED").limit(8))
            ).all()
        ]
        authoring = [
            str(value)
            for value in (
                await db.scalars(
                    select(AuthoringJob.id).where(AuthoringJob.status == "QUEUED").limit(4)
                )
            ).all()
        ]
        codelab = [
            str(value)
            for value in (
                await db.scalars(select(CodeRun.id).where(CodeRun.status == "QUEUED").limit(8))
            ).all()
        ]
        assessment = [
            str(value)
            for value in (
                await db.scalars(
                    select(GenerationJob.id)
                    .where(
                        GenerationJob.status == "QUEUED",
                        GenerationJob.purpose == "STUDENT",
                    )
                    .limit(4)
                )
            ).all()
        ]
    return teaching, authoring, codelab, assessment


async def maintain_context_traces(settings: Settings) -> dict[str, int]:
    """Sweep abandoned BUILT traces and drop expired ones; never fails a poll."""

    if settings.context_builder_mode == "off" or not settings.context_trace_enabled:
        return {"swept": 0, "pruned": 0}
    engine = get_engine(settings.active_database_url, settings.app_env)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with factory() as db:
            swept = await sweep_stale(db, stale_minutes=settings.context_trace_stale_minutes)
            pruned = await prune(db, retention_days=settings.context_trace_retention_days)
        return {"swept": swept, "pruned": pruned}
    except Exception:  # noqa: BLE001 - maintenance must never stop the worker
        logger.warning("context trace maintenance failed", exc_info=True)
        return {"swept": 0, "pruned": 0}


async def run_once(settings: Settings | None = None) -> dict[str, int]:
    runtime = settings or Settings()
    recovered_teaching = await recover_runs(runtime)
    recovered_authoring = await recover_authoring_jobs(runtime)
    recovered_codelab = await recover_code_runs(runtime)
    engine = get_engine(runtime.active_database_url, runtime.app_env)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as db:
        recovered_assessment = await recover_student_generations(db)
    teaching_ids, authoring_ids, codelab_ids, assessment_ids = await _queued_ids(runtime)
    gateway = build_gateway(runtime)
    try:
        for run_id in teaching_ids:
            await execute_run(runtime, gateway, run_id)
        for job_id in authoring_ids:
            await execute_job(runtime, uuid.UUID(job_id))
        for run_id in codelab_ids:
            await execute_code_run(runtime, uuid.UUID(run_id), gateway=gateway)
        for job_id in assessment_ids:
            await execute_student_generation(runtime, gateway, uuid.UUID(job_id))
    finally:
        await gateway.aclose()
    return {
        "recovered_teaching": recovered_teaching,
        "recovered_authoring": recovered_authoring,
        "recovered_codelab": recovered_codelab,
        "recovered_assessment": recovered_assessment,
        "teaching_processed": len(teaching_ids),
        "authoring_processed": len(authoring_ids),
        "codelab_processed": len(codelab_ids),
        "assessment_processed": len(assessment_ids),
    }


async def serve(stop: Awaitable[object] | None = None) -> None:
    settings = Settings()
    stop_event = asyncio.Event()
    maintenance_polls = 0
    if stop is not None:
        asyncio.create_task(stop).add_done_callback(lambda _: stop_event.set())
    while not stop_event.is_set():
        try:
            outcome = await run_once(settings)
            if any(outcome[key] for key in ("recovered_teaching", "recovered_authoring")):
                logger.warning("worker recovery: %s", outcome)
        except Exception:  # pragma: no cover - process boundary
            logger.exception("worker poll failed; retrying")
        maintenance_polls += 1
        if maintenance_polls >= _MAINTENANCE_EVERY_POLLS:
            maintenance_polls = 0
            maintenance = await maintain_context_traces(settings)
            if any(maintenance.values()):
                logger.info("context trace maintenance: %s", maintenance)
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=_poll_seconds())
        except TimeoutError:
            continue


def _install_stop_handlers(loop: asyncio.AbstractEventLoop, stop: asyncio.Event) -> None:
    """Stop cleanly on SIGINT/SIGTERM where the loop supports signal handlers.

    ``add_signal_handler`` is not implemented by the Windows proactor loop, so
    fall back to ``signal.signal``. On Windows that still covers Ctrl-C; a hard
    ``taskkill`` cannot be caught, and the worker's leases make a restart safe.
    """

    for signum in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(signum, stop.set)
        except (NotImplementedError, AttributeError, RuntimeError, ValueError):
            try:
                signal.signal(signum, lambda *_args, _stop=stop: _stop.set())
            except (ValueError, OSError):  # pragma: no cover - non-main thread
                pass


def main() -> None:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"))
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    stop = asyncio.Event()
    _install_stop_handlers(loop, stop)
    if os.environ.get("WORKER_ONESHOT") == "1":
        print(json.dumps(loop.run_until_complete(run_once()), sort_keys=True))
    else:
        loop.run_until_complete(serve(stop.wait()))


if __name__ == "__main__":
    main()
