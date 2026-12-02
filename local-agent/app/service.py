"""Invocation orchestration: admission, capacity, worker execution and envelopes."""

from __future__ import annotations

import asyncio
import hashlib
import heapq
import json
import logging
import re
import subprocess
from collections.abc import AsyncIterator, Awaitable, Callable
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
from app.launcher import (
    RunPlan,
    WorkerLauncher,
    WorkerOutcome,
    parse_json_object,
    runtime_environment,
    tail_reply_stream,
)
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


class _RecoverableQuizFailure(Exception):
    """A single bounded QUIZ_DRAFT retry is safe (zero-token drop or output validation slip)."""

    def __init__(self, reason: str, *, prompt_hint: str | None = None) -> None:
        super().__init__(reason)
        self.reason = reason
        self.prompt_hint = prompt_hint


class _PrioritySlotPool:
    """Bounded concurrency slots where interactive operations preempt background work."""

    def __init__(self, capacity: int) -> None:
        self._available = capacity
        self._waiters: list[tuple[int, int, asyncio.Future[None]]] = []
        self._seq = 0

    async def acquire(self, *, priority: int, timeout: float) -> None:
        if self._available > 0 and not self._waiters:
            self._available -= 1
            return
        loop = asyncio.get_running_loop()
        future: asyncio.Future[None] = loop.create_future()
        self._seq += 1
        heapq.heappush(self._waiters, (priority, self._seq, future))
        try:
            await asyncio.wait_for(asyncio.shield(future), timeout=timeout)
        except BaseException:
            if not future.done():
                future.cancel()
            elif not future.cancelled():
                self.release()
            raise

    def release(self) -> None:
        while self._waiters:
            _, _, future = heapq.heappop(self._waiters)
            if not future.done():
                future.set_result(None)
                return
        self._available += 1


def _slot_priority(operation: str) -> int:
    return 1 if operation == "MEMORY_EXTRACT" else 0


def _is_zero_token_usage(usage: dict[str, Any] | None) -> bool:
    if usage is None:
        return True
    if not isinstance(usage, dict):
        return False
    return int(usage.get("inputTokens") or 0) == 0 and int(usage.get("outputTokens") or 0) == 0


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
        self.slots = _PrioritySlotPool(settings.concurrency)
        self._cancel_requested: set[str] = set()
        self._background_tasks: set[asyncio.Task[None]] = set()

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
    def _progress_mode_for(self, request: InvokeRequest, *, report_progress: bool) -> str | None:
        if not report_progress:
            return None
        if request.operation == "TEACH_TURN":
            lookup = request.payload.get("lookup_context") or {}
            is_lookup_final = lookup.get("phase") == "FINAL" and bool(lookup.get("results"))
            return None if is_lookup_final else "reply"
        if request.operation == "QUIZ_DRAFT":
            return "quiz"
        return None

    def _admit(self, request: InvokeRequest, digest: str) -> tuple[int, dict[str, Any]] | None:
        assert self.ledger is not None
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
        return None

    async def _run_plan(
        self,
        plan: RunPlan,
        on_stream_event: Callable[[dict[str, Any]], Awaitable[None]] | None = None,
    ) -> WorkerOutcome:
        assert self.launcher is not None
        if on_stream_event is None or plan.stream_path is None:
            return await self.launcher.run(plan)
        stop = asyncio.Event()
        stream_path = plan.stream_path

        async def forward() -> None:
            async for event in tail_reply_stream(stream_path, stop):
                if plan.cancelled:
                    break
                await on_stream_event(event)

        watcher = asyncio.create_task(forward())
        try:
            return await self.launcher.run(plan)
        finally:
            stop.set()
            await asyncio.gather(watcher, return_exceptions=True)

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
            await self.slots.acquire(
                priority=_slot_priority(request.operation),
                timeout=self.settings.queue_wait_seconds,
            )
        except TimeoutError:
            return 429, error_envelope(request, local_capacity("all local agent slots are busy"))

        try:
            immediate = self._admit(request, digest)
            if immediate is not None:
                return immediate
            return await self._execute_admitted(
                request, stage, prompt, bounded, report_progress=report_progress
            )
        finally:
            self.slots.release()

    async def invoke_stream(
        self, request: InvokeRequest, *, report_progress: bool = True
    ) -> tuple[
        int,
        dict[str, Any] | None,
        AsyncIterator[tuple[str, dict[str, Any]]] | None,
    ]:
        try:
            if self.runtime_probe == "RUNTIME_UNAVAILABLE":
                raise runtime_unavailable("DSH runtime failed its startup probe")
            _, stage, prompt = self._validate(request)
        except AgentError as exc:
            return exc.http_status, error_envelope(request, exc), None

        digest = request_digest(request)
        bounded = min(request.timeout_ms, self.settings.max_timeout_ms)
        try:
            await self.slots.acquire(
                priority=_slot_priority(request.operation),
                timeout=self.settings.queue_wait_seconds,
            )
        except TimeoutError:
            return (
                429,
                error_envelope(request, local_capacity("all local agent slots are busy")),
                None,
            )

        try:
            immediate = self._admit(request, digest)
        except BaseException:
            self.slots.release()
            raise
        if immediate is not None:
            self.slots.release()
            return immediate[0], immediate[1], None

        queue: asyncio.Queue[tuple[str, dict[str, Any]] | None] = asyncio.Queue()

        async def emit_progress(event: dict[str, Any]) -> None:
            await queue.put(("progress", event))

        async def drive() -> None:
            try:
                _, result_payload = await self._execute_admitted(
                    request,
                    stage,
                    prompt,
                    bounded,
                    report_progress=report_progress,
                    on_stream_event=emit_progress,
                )
                await queue.put(("result", result_payload))
            finally:
                self.slots.release()
                await queue.put(None)

        task = asyncio.create_task(drive())
        self._background_tasks.add(task)
        task.add_done_callback(self._background_tasks.discard)

        async def stream() -> AsyncIterator[tuple[str, dict[str, Any]]]:
            yield "accepted", {"invocation_id": request.invocation_id}
            while True:
                item = await queue.get()
                if item is None:
                    break
                yield item

        return 200, None, stream()

    async def _execute_admitted(
        self,
        request: InvokeRequest,
        stage: str,
        prompt: str,
        timeout_ms: int,
        *,
        report_progress: bool,
        on_stream_event: Callable[[dict[str, Any]], Awaitable[None]] | None = None,
    ) -> tuple[int, dict[str, Any]]:
        assert self.ledger is not None
        assert self.assets is not None
        assert self.launcher is not None

        deadline = asyncio.get_running_loop().time() + timeout_ms / 1000
        progress_mode = self._progress_mode_for(request, report_progress=report_progress)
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
                progress_mode=progress_mode,
            )
        except AgentError as exc:
            envelope = failure_envelope(
                request, exc, status="FAILED", runtime_version=self.runtime_version
            )
            self.ledger.finish(request.invocation_id, "FAILED", envelope.model_dump())
            return exc.http_status, envelope.model_dump()

        self.ledger.mark_running(request.invocation_id, None)
        worker = await self._run_plan(plan, on_stream_event)
        try:
            return self._finish(
                request,
                worker,
                recover_echo=request.operation == "TEACH_TURN",
                recover_quiz=request.operation == "QUIZ_DRAFT",
            )
        except EchoMismatch as exc:
            remaining = int((deadline - asyncio.get_running_loop().time()) * 1000)
            logger.warning(
                "teaching binding failure code=%s retry=%s", exc.code, remaining >= 20000
            )
            if remaining < 20000:
                return self._finish(request, worker)
            if on_stream_event is not None:
                await on_stream_event({"t": "reset"})
            try:
                retry = self.launcher.prepare(
                    invocation_id=request.invocation_id,
                    agent_key=request.agent_key,
                    operation=request.operation,
                    stage=stage,
                    asset_revision=request.asset_revision,
                    system_prompt=prompt
                    + "\n输出前逐项核对本轮协议回显值，原样复制，勿使用示例或历史值。",
                    payload=request.payload,
                    history=request.history,
                    timeout_ms=remaining,
                    progress_mode=progress_mode,
                    echo_retry=True,
                )
            except AgentError:
                return self._finish(request, worker)
            if self.ledger.cancel_requested(request.invocation_id):
                self._cancel_requested.discard(request.invocation_id)
                self.launcher.cleanup(retry)
                return self._finish(request, WorkerOutcome(kind="cancelled"))
            recovered = await self._run_plan(retry, on_stream_event)
            recovered.duration_ms += worker.duration_ms
            if self.ledger.cancel_requested(request.invocation_id):
                recovered.kind = "cancelled"
            self._cancel_requested.discard(request.invocation_id)
            calls = 2 if recovered.kind == "completed" or recovered.phase == "running" else 1
            return self._finish(request, recovered, upstream_calls=calls)
        except _RecoverableQuizFailure as exc:
            remaining = int((deadline - asyncio.get_running_loop().time()) * 1000)
            will_retry = remaining >= 20000 and not self.ledger.cancel_requested(
                request.invocation_id
            )
            logger.warning("quiz draft recovery reason=%s retry=%s", exc.reason, will_retry)
            if not will_retry:
                return self._finish(request, worker)
            try:
                retry = self.launcher.prepare(
                    invocation_id=request.invocation_id,
                    agent_key=request.agent_key,
                    operation=request.operation,
                    stage=stage,
                    asset_revision=request.asset_revision,
                    system_prompt=prompt + (exc.prompt_hint or ""),
                    payload=request.payload,
                    history=request.history,
                    timeout_ms=remaining,
                    progress_mode=progress_mode,
                    echo_retry=True,
                )
            except AgentError:
                return self._finish(request, worker)
            if retry.progress_path is not None:
                try:
                    retry.progress_path.write_text(
                        json.dumps(
                            {
                                "attempt_id": retry.session_id,
                                "revision": 0,
                                "phase": "retrying",
                                "completed_questions": 0,
                            }
                        ),
                        encoding="utf-8",
                    )
                except OSError:
                    pass
            if self.ledger.cancel_requested(request.invocation_id):
                self._cancel_requested.discard(request.invocation_id)
                self.launcher.cleanup(retry)
                return self._finish(request, WorkerOutcome(kind="cancelled"))
            recovered = await self._run_plan(retry, on_stream_event)
            recovered.duration_ms += worker.duration_ms
            if self.ledger.cancel_requested(request.invocation_id):
                recovered.kind = "cancelled"
            self._cancel_requested.discard(request.invocation_id)
            calls = 2 if recovered.kind == "completed" or recovered.phase == "running" else 1
            return self._finish(request, recovered, upstream_calls=calls)

    def _finish(
        self,
        request: InvokeRequest,
        worker: WorkerOutcome,
        *,
        recover_echo: bool = False,
        recover_quiz: bool = False,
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
            if (
                recover_quiz
                and finish_reason != "max-tokens"
                and factory is None
                and _is_zero_token_usage(usage)
            ):
                raise _RecoverableQuizFailure(f"upstream:{finish_reason or 'error'}")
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
            if recover_quiz:
                raise _RecoverableQuizFailure(
                    exc.message,
                    prompt_hint=(
                        f"\n上一次草稿未通过校验（{exc.message[:160]}），"
                        "请修正该问题并仅输出合法 JSON 对象。"
                    ),
                ) from exc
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
            if recover_quiz:
                raise _RecoverableQuizFailure(
                    str(exc),
                    prompt_hint=(
                        f"\n上一次草稿格式无效（{str(exc)[:160]}），"
                        "请严格按契约仅输出单个合法 JSON 对象。"
                    ),
                ) from exc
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
