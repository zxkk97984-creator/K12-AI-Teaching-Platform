"""Invocation orchestration: admission, capacity, worker execution and envelopes."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import subprocess
from typing import Any

from app.assets import Assets
from app.config import Settings
from app.errors import (
    AgentError,
    asset_unavailable,
    cancelled,
    invalid_output,
    invocation_already_admitted,
    invocation_conflict,
    local_capacity,
    payload_too_large,
    role_mismatch,
    runtime_unavailable,
    unsupported_operation,
    upstream_auth,
    upstream_error,
    upstream_quota,
    upstream_rate_limit,
    upstream_uncertain,
)
from app.launcher import WorkerLauncher, WorkerOutcome, parse_json_object, runtime_environment
from app.ledger import TERMINAL, Ledger
from app.measurement import payload_bytes
from app.schemas import (
    ErrorEnvelope,
    ErrorInfo,
    InvocationState,
    InvokeRequest,
    ResultEnvelope,
    ResultMeta,
)
from app.semantics import EchoMismatch, validate_semantics

logger = logging.getLogger("k12.local_agent")

_FAILURE_CODES = {
    "MISSING_CREDENTIAL": upstream_auth,
    "AUTH": upstream_auth,
    "INVALID_CREDENTIAL": upstream_auth,
    "RATE_LIMIT": upstream_rate_limit,
    "QUOTA": upstream_quota,
    "MAX_TOKENS": invalid_output,
}


def request_digest(request: InvokeRequest) -> str:
    canonical = {
        "operation": request.operation,
        "agent_key": request.agent_key,
        "asset_revision": request.asset_revision,
        "payload": request.payload,
        "history": [message.model_dump() for message in request.history or []],
    }
    if request.skill_id is not None:
        canonical["skill_id"] = request.skill_id
    encoded = json.dumps(canonical, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def probe_runtime_version(settings: Settings) -> tuple[str | None, str]:
    try:
        completed = subprocess.run(
            [str(settings.dsh_bin), "--version"],
            env=runtime_environment(settings),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=30,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None, "RUNTIME_UNAVAILABLE"
    if completed.returncode != 0:
        return None, "RUNTIME_UNAVAILABLE"
    for line in reversed(completed.stdout.splitlines()):
        version = re.fullmatch(r"v?(\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.+-]+)?)", line.strip())
        if version:
            return version[1], "OK"
    return None, "VERSION_UNRECOGNIZED"


def _meta(
    request: InvokeRequest,
    *,
    runtime_version: str | None,
    model: str | None,
    finish_reason: str | None,
    duration_ms: int | None,
    usage: dict[str, Any] | None,
) -> ResultMeta:
    return ResultMeta(
        agent_key=request.agent_key,
        asset_revision=request.asset_revision,
        runtime_version=runtime_version,
        model=model,
        finish_reason=finish_reason,
        duration_ms=duration_ms,
        usage=usage,
    )


def success_envelope(
    request: InvokeRequest,
    *,
    data: dict[str, Any],
    runtime_version: str | None,
    model: str | None,
    finish_reason: str | None,
    duration_ms: int | None,
    usage: dict[str, Any] | None,
) -> ResultEnvelope:
    return ResultEnvelope(
        invocation_id=request.invocation_id,
        operation=request.operation,
        status="SUCCEEDED",
        data=data,
        error=None,
        meta=_meta(
            request,
            runtime_version=runtime_version,
            model=model,
            finish_reason=finish_reason,
            duration_ms=duration_ms,
            usage=usage,
        ),
    )


def failure_envelope(
    request: InvokeRequest,
    error: AgentError,
    *,
    status: str,
    runtime_version: str | None = None,
    model: str | None = None,
    duration_ms: int | None = None,
    finish_reason: str | None = None,
    usage: dict[str, Any] | None = None,
) -> ResultEnvelope:
    return ResultEnvelope(
        invocation_id=request.invocation_id,
        operation=request.operation,
        status=status,  # type: ignore[arg-type]
        data=None,
        error=ErrorInfo(code=error.code, retry_hint=error.retry_hint, message=error.message),
        meta=_meta(
            request,
            runtime_version=runtime_version,
            model=model,
            finish_reason=finish_reason,
            duration_ms=duration_ms,
            usage=usage,
        ),
    )


def error_envelope(request: InvokeRequest | None, error: AgentError) -> dict[str, Any]:
    envelope = ErrorEnvelope(
        invocation_id=request.invocation_id if request else None,
        error=ErrorInfo(code=error.code, retry_hint=error.retry_hint, message=error.message),
    )
    return envelope.model_dump()


class LocalAgentService:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.assets: Assets | None = None
        self.ledger: Ledger | None = None
        self.launcher: WorkerLauncher | None = None
        self.runtime_version: str | None = None
        self.runtime_probe = "RUNTIME_UNAVAILABLE"
        self.startup_error: str | None = None
        self.semaphore = asyncio.Semaphore(settings.concurrency)
        self._cancel_requested: set[str] = set()

    # -- lifecycle -------------------------------------------------------
    def startup(self) -> None:
        self.settings.state_dir.mkdir(parents=True, exist_ok=True)
        self.settings.scratch_root.mkdir(parents=True, exist_ok=True)
        if self.settings.fake_worker_script:
            self.runtime_probe = "FAKE_WORKER"
        else:
            self.runtime_version, self.runtime_probe = probe_runtime_version(self.settings)
        try:
            self.assets = Assets(self.settings)
        except AgentError as exc:
            self.startup_error = f"{exc.code}: {exc.message}"
            raise
        self.ledger = Ledger(self.settings.ledger_path)
        swept = self.ledger.sweep_uncertain(self.settings.uncertain_after_seconds)
        purged = self.ledger.purge_expired(self.settings.invocation_ttl_seconds)
        self.launcher = WorkerLauncher(
            self.settings, self.assets, self.runtime_version or "unknown"
        )
        stale = self.launcher.cleanup_stale_scratch()
        if swept or purged or stale:
            logger.warning(
                "startup maintenance: uncertain=%s purged=%s stale_scratch=%s", swept, purged, stale
            )

    def shutdown(self) -> None:
        if self.ledger is not None:
            self.ledger.close()

    def ready(self) -> tuple[bool, dict[str, Any]]:
        details: dict[str, Any] = {
            "assets": self.assets is not None,
            "asset_revision": self.assets.asset_revision if self.assets else None,
            "runtime_version": self.runtime_version,
            "runtime_probe": self.runtime_probe,
            "profile": str(self.settings.profile_dir),
            "concurrency": self.settings.concurrency,
        }
        if self.startup_error:
            details["error"] = self.startup_error
            return False, details
        profile_files = [
            self.settings.profile_dir / "package.json",
            self.settings.profile_dir / "cordis.patch.yml",
        ]
        details["profile_present"] = all(path.is_file() for path in profile_files)
        details["dsh_bin_present"] = self.settings.dsh_bin.is_file()
        details["token_configured"] = self.settings.token is not None
        details["ledger_present"] = self.ledger is not None
        ok = self.runtime_probe != "RUNTIME_UNAVAILABLE" and all(
            bool(details[key])
            for key in (
                "assets",
                "profile_present",
                "dsh_bin_present",
                "token_configured",
                "ledger_present",
            )
        )
        return ok, details

    # -- admission helpers ----------------------------------------------
    def _validate(self, request: InvokeRequest) -> tuple[Any, str, str]:
        size = payload_bytes(request.payload)
        if size > self.settings.max_payload_bytes:
            raise payload_too_large(
                f"payload is {size} bytes, limit is {self.settings.max_payload_bytes}"
            )
        if request.operation not in self.settings.allowed_operation_set:
            raise unsupported_operation(request.operation)
        assets = self.assets
        if assets is None:
            raise asset_unavailable(self.startup_error or "assets are not loaded")
        agent = assets.require_agent(request.agent_key, request.operation, request.asset_revision)
        stage = assets.stage_from_payload(request.payload)
        assets.require_stage(agent, stage)
        if request.skill_id is not None:
            lookup = request.payload.get("lookup_context")
            if not isinstance(lookup, dict) or lookup.get("phase") != "FINAL":
                raise role_mismatch("a Skill may be applied only in the FINAL phase")
        prompt = assets.system_prompt(agent, request.operation, stage, skill_id=request.skill_id)
        return agent, stage, prompt

    # -- public operations ----------------------------------------------
    async def invoke(
        self, request: InvokeRequest, *, report_progress: bool = False
    ) -> tuple[int, dict[str, Any]]:
        try:
            if self.runtime_probe == "RUNTIME_UNAVAILABLE":
                raise runtime_unavailable("DSH runtime failed its startup probe")
            _, stage, prompt = self._validate(request)
        except AgentError as exc:
            return exc.http_status, error_envelope(request, exc)

        digest = request_digest(request)
        bounded = min(request.timeout_ms, self.settings.max_timeout_ms)
        try:
            await asyncio.wait_for(
                self.semaphore.acquire(), timeout=self.settings.queue_wait_seconds
            )
        except TimeoutError:
            return 429, error_envelope(request, local_capacity("all local agent slots are busy"))

        try:
            return await self._execute(
                request, stage, prompt, digest, bounded, report_progress=report_progress
            )
        finally:
            self.semaphore.release()

    async def _execute(
        self,
        request: InvokeRequest,
        stage: str,
        prompt: str,
        digest: str,
        timeout_ms: int,
        *,
        report_progress: bool,
    ) -> tuple[int, dict[str, Any]]:
        assert self.ledger is not None
        assert self.assets is not None
        assert self.launcher is not None

        admission, row = self.ledger.admit(
            invocation_id=request.invocation_id,
            request_digest=digest,
            operation=request.operation,
            agent_key=request.agent_key,
            asset_revision=request.asset_revision,
        )
        if admission == "conflict":
            return 409, error_envelope(
                request,
                invocation_conflict("invocation_id was already used with a different request"),
            )
        if admission == "in_progress":
            return 409, error_envelope(
                request,
                invocation_already_admitted("invocation is already running; query its status"),
            )
        if admission == "replay" and row is not None:
            if row.get("envelope"):
                return 200, json.loads(row["envelope"])
            return 409, error_envelope(
                request,
                invocation_already_admitted("invocation has no stored terminal envelope yet"),
            )
        if request.invocation_id in self._cancel_requested:
            self._cancel_requested.discard(request.invocation_id)
            envelope = failure_envelope(request, cancelled(), status="CANCELLED")
            self.ledger.finish(request.invocation_id, "CANCELLED", envelope.model_dump())
            return 200, envelope.model_dump()

        deadline = asyncio.get_running_loop().time() + timeout_ms / 1000
        try:
            plan = self.launcher.prepare(
                invocation_id=request.invocation_id,
                agent_key=request.agent_key,
                operation=request.operation,
                stage=stage,
                asset_revision=request.asset_revision,
                system_prompt=prompt,
                payload=request.payload,
                history=request.history,
                timeout_ms=timeout_ms,
                report_progress=(
                    report_progress
                    and request.operation == "TEACH_TURN"
                    and (request.payload.get("lookup_context") or {}).get("phase") != "FINAL"
                ),
            )
        except AgentError as exc:
            envelope = failure_envelope(
                request, exc, status="FAILED", runtime_version=self.runtime_version
            )
            self.ledger.finish(request.invocation_id, "FAILED", envelope.model_dump())
            return exc.http_status, envelope.model_dump()

        self.ledger.mark_running(request.invocation_id, None)
        worker = await self.launcher.run(plan)
        try:
            return self._finish(request, worker, recover_echo=request.operation == "TEACH_TURN")
        except EchoMismatch as exc:
            remaining = int((deadline - asyncio.get_running_loop().time()) * 1000)
            logger.warning("teaching binding failure code=%s retry=%s", exc.code, remaining >= 20000)
            if remaining < 20000:
                return self._finish(request, worker)
            try:
                retry = self.launcher.prepare(
                    invocation_id=request.invocation_id,
                    agent_key=request.agent_key,
                    operation=request.operation,
                    stage=stage,
                    asset_revision=request.asset_revision,
                    system_prompt=prompt + "\n输出前逐项核对本轮协议回显值，原样复制，勿使用示例或历史值。",
                    payload=request.payload,
                    history=request.history,
                    timeout_ms=remaining,
                    echo_retry=True,
                )
            except AgentError:
                return self._finish(request, worker)
            if self.ledger.cancel_requested(request.invocation_id):
                self._cancel_requested.discard(request.invocation_id)
                self.launcher.cleanup(retry)
                return self._finish(request, WorkerOutcome(kind="cancelled"))
            recovered = await self.launcher.run(retry)
            recovered.duration_ms += worker.duration_ms
            if self.ledger.cancel_requested(request.invocation_id):
                recovered.kind = "cancelled"
            self._cancel_requested.discard(request.invocation_id)
            calls = 2 if recovered.kind == "completed" or recovered.phase == "running" else 1
            return self._finish(request, recovered, upstream_calls=calls)

    def _finish(
        self, request: InvokeRequest, worker: WorkerOutcome, *, recover_echo: bool = False,
        upstream_calls: int | None = None,
    ) -> tuple[int, dict[str, Any]]:
        assert self.ledger is not None
        assert self.assets is not None
        runtime_version = self.runtime_version
        model = self.assets.runtime.model
        usage = (worker.result or {}).get("usage")
        if upstream_calls is not None:
            usage = {**(usage or {}), "upstream_calls": upstream_calls}

        if worker.kind == "cancelled":
            envelope = failure_envelope(
                request,
                cancelled(),
                status="CANCELLED",
                runtime_version=runtime_version,
                model=model,
                duration_ms=worker.duration_ms,
                usage=usage,
            )
            self.ledger.finish(request.invocation_id, "CANCELLED", envelope.model_dump())
            return 200, envelope.model_dump()

        if worker.kind in {"timeout", "crashed", "failed"}:
            reached_model = worker.phase == "running"
            if reached_model:
                error = upstream_uncertain(worker.error_message or "worker stopped before a result")
                status = "UPSTREAM_UNCERTAIN"
            else:
                error = runtime_unavailable(worker.error_message or "local runtime unavailable")
                status = "FAILED"
            logger.warning(
                "invocation %s %s phase=%s code=%s",
                request.invocation_id,
                worker.kind,
                worker.phase,
                error.code,
            )
            envelope = failure_envelope(
                request,
                error,
                status=status,
                runtime_version=runtime_version,
                model=model,
                duration_ms=worker.duration_ms,
                usage=usage,
            )
            self.ledger.finish(request.invocation_id, status, envelope.model_dump())
            return 200, envelope.model_dump()

        payload = worker.result or {}
        finish_reason = str(payload.get("finish_reason") or "")
        if finish_reason != "completed":
            code = str(payload.get("failure_code") or "")
            factory = _FAILURE_CODES.get(code)
            if finish_reason == "max-tokens":
                error = invalid_output("model output was truncated by the token limit")
            elif factory is not None:
                error = factory(
                    f"model finished with {finish_reason or 'unknown'}: {code or 'no code'}"
                )
            else:
                error = upstream_error(f"model finished with {finish_reason or 'unknown'}")
            envelope = failure_envelope(
                request,
                error,
                status="FAILED",
                runtime_version=runtime_version,
                model=model,
                duration_ms=worker.duration_ms,
                finish_reason=finish_reason,
                usage=usage,
            )
            self.ledger.finish(request.invocation_id, "FAILED", envelope.model_dump())
            return 200, envelope.model_dump()

        try:
            data = parse_json_object(str(payload.get("response") or ""))
            if payload_bytes(data) > self.settings.max_output_bytes:
                raise ValueError("output exceeds the byte budget")
            self.assets.validate_response(request.operation, data)
            agent = self.assets.agents[request.agent_key]
            validate_semantics(
                request.operation,
                request.payload,
                data,
                allowed_skill_ids=agent.on_demand_skills[request.operation],
            )
        except AgentError as exc:
            if isinstance(exc, EchoMismatch) and recover_echo:
                raise
            envelope = failure_envelope(
                request,
                exc,
                status="FAILED",
                runtime_version=runtime_version,
                model=model,
                duration_ms=worker.duration_ms,
                usage=usage,
            )
            self.ledger.finish(request.invocation_id, "FAILED", envelope.model_dump())
            return 200, envelope.model_dump()
        except ValueError as exc:
            error = invalid_output(f"model output rejected: {exc}")
            envelope = failure_envelope(
                request,
                error,
                status="FAILED",
                runtime_version=runtime_version,
                model=model,
                duration_ms=worker.duration_ms,
                usage=usage,
            )
            self.ledger.finish(request.invocation_id, "FAILED", envelope.model_dump())
            return 200, envelope.model_dump()

        envelope = success_envelope(
            request,
            data=data,
            runtime_version=runtime_version,
            model=model,
            finish_reason=finish_reason,
            duration_ms=worker.duration_ms,
            usage=usage,
        )
        self.ledger.finish(request.invocation_id, "SUCCEEDED", envelope.model_dump())
        return 200, envelope.model_dump()

    # -- status and cancel ----------------------------------------------
    def get(
        self, invocation_id: str, *, include_progress: bool = False
    ) -> tuple[int, dict[str, Any]]:
        assert self.ledger is not None
        row = self.ledger.get(invocation_id)
        if row is None:
            return 404, error_envelope(
                None, AgentError("NOT_FOUND", "unknown invocation", "NEW_ATTEMPT", 404)
            )
        if row["status"] in TERMINAL and row.get("envelope"):
            return 200, json.loads(row["envelope"])
        state = InvocationState(
            invocation_id=row["invocation_id"],
            operation=row["operation"],
            agent_key=row["agent_key"],
            asset_revision=row["asset_revision"],
            status=row["status"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )
        body = state.model_dump()
        if (
            include_progress
            and row["status"] == "RUNNING"
            and not row["cancel_requested"]
            and self.launcher is not None
        ):
            progress = self.launcher.reply_progress(invocation_id)
            if progress is not None:
                body["progress"] = progress
        return 202, body

    def cancel(self, invocation_id: str) -> tuple[int, dict[str, Any]]:
        assert self.ledger is not None
        row = self.ledger.get(invocation_id)
        if row is None:
            return 404, error_envelope(
                None, AgentError("NOT_FOUND", "unknown invocation", "NEW_ATTEMPT", 404)
            )
        if row["status"] in TERMINAL and row.get("envelope"):
            return 200, json.loads(row["envelope"])
        self._cancel_requested.add(invocation_id)
        if self.launcher is not None:
            self.launcher.cancel(invocation_id)
        self.ledger.request_cancel(invocation_id)
        return 202, {
            "schema_version": "k12.agent.cancel.v1",
            "invocation_id": invocation_id,
            "status": "CANCEL_REQUESTED",
        }
