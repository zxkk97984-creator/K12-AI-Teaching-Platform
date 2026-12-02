"""HTTP client for the private K12 local agent service.

Business modules never import the DSH SDK. They resolve a :class:`TargetSpec`
from the AI registry and this client speaks the `k12.agent.*.v1` contract over
loopback HTTP.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable
from typing import Any

import httpx

from app.integrations.knodo.errors import GatewayError, GatewayErrorCategory
from app.integrations.knodo.operations import Operation
from app.integrations.knodo.partial import partial_teaching_markdown
from app.integrations.knodo.types import BackendOutcome, TargetSpec

_PROGRESS_HEADERS = {"X-K12-Reply-Progress": "1"}
_STREAM_HEADERS = {"Accept": "text/event-stream", "X-K12-Reply-Progress": "1"}
_PROGRESS_INTERVAL = 0.15
_QUIZ_PROGRESS_INTERVAL = 0.5
_QUIZ_PROGRESS_PHASES = frozenset({"thinking", "writing", "validating", "retrying"})
_MAX_PROGRESS_BYTES = 32768
_MEMORY_RECOVERY_SECONDS = 5.0

_AUTH_CODES = {"UPSTREAM_AUTH", "UNAUTHORIZED"}
_RATE_CODES = {"UPSTREAM_RATE_LIMIT", "UPSTREAM_QUOTA", "LOCAL_CAPACITY"}
_VALIDATION_CODES = {
    "INVALID_JSON",
    "INVALID_REQUEST",
    "ROLE_MISMATCH",
    "UNSUPPORTED_OPERATION",
    "INVALID_OUTPUT",
    "PAYLOAD_TOO_LARGE",
    "INVOCATION_CONFLICT",
    "INVOCATION_ALREADY_ADMITTED",
    "NOT_FOUND",
}
_CANCEL_CODES = {"CALL_CANCELLED"}
_SERVER_CODES = {
    "RUNTIME_UNAVAILABLE",
    "ASSET_UNAVAILABLE",
    "UPSTREAM_UNCERTAIN",
    "UPSTREAM_ERROR",
    "INTERNAL_ERROR",
}


def _category_for(code: str, http_status: int) -> GatewayErrorCategory:
    if code in _AUTH_CODES or http_status in (401, 403):
        return GatewayErrorCategory.AUTH
    if code in _RATE_CODES or http_status == 429:
        return GatewayErrorCategory.RATE
    if code in _CANCEL_CODES:
        return GatewayErrorCategory.CANCEL
    if code in _VALIDATION_CODES or http_status in (400, 409, 413, 422):
        return GatewayErrorCategory.VALIDATION
    if code in _SERVER_CODES or http_status >= 500:
        return GatewayErrorCategory.SERVER
    return GatewayErrorCategory.UNKNOWN


class LocalAgentClient:
    def __init__(
        self,
        *,
        base_url: str,
        token: str,
        timeout_seconds: float,
        max_output_bytes: int,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.max_output_bytes = max_output_bytes
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {token}"},
            timeout=httpx.Timeout(timeout_seconds, connect=10.0),
            follow_redirects=False,
            trust_env=False,
            transport=transport,
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    # -- helpers ---------------------------------------------------------
    @staticmethod
    def _error(code: str, http_status: int) -> GatewayError:
        return GatewayError(
            _category_for(code, http_status),
            code if code else f"LOCAL_{http_status}",
            upstream_status=http_status if http_status >= 400 else None,
        )

    def _envelope_error(self, response: httpx.Response) -> GatewayError:
        code = f"LOCAL_{response.status_code}"
        try:
            body = response.json()
            if isinstance(body, dict):
                error = body.get("error") or {}
                if isinstance(error, dict) and isinstance(error.get("code"), str):
                    code = error["code"]
        except (json.JSONDecodeError, ValueError):
            pass
        return self._error(code, response.status_code)

    # -- operations ------------------------------------------------------
    async def invoke(
        self,
        operation: Operation | str,
        payload: Any,
        *,
        target: TargetSpec,
        timeout_seconds: float,
        invocation_id: str,
        history: list[dict[str, str]] | None = None,
        cancel: asyncio.Event | None = None,
        on_content: Callable[[str | None], Awaitable[None]] | None = None,
        on_progress: Callable[[dict[str, Any]], Awaitable[None]] | None = None,
        skill_id: str | None = None,
    ) -> BackendOutcome:
        if target.agent_key is None or target.asset_revision is None:
            return BackendOutcome(
                error=GatewayError(GatewayErrorCategory.CONFIG, "LOCAL_TARGET_INCOMPLETE")
            )
        operation_name = operation.value if isinstance(operation, Operation) else operation
        body: dict[str, Any] = {
            "schema_version": "k12.agent.invoke.v1",
            "invocation_id": invocation_id,
            "operation": operation_name,
            "agent_key": target.agent_key,
            "asset_revision": target.asset_revision,
            "timeout_ms": max(1000, int(timeout_seconds * 1000)),
            "payload": payload,
        }
        if history:
            body["history"] = history
        if skill_id is not None:
            body["skill_id"] = skill_id

        if cancel is not None and cancel.is_set():
            return BackendOutcome(cancelled=True)
        watchers: list[asyncio.Task[None]] = []
        cancel_watcher = None
        if cancel is not None:
            cancel_watcher = asyncio.create_task(self._cancel_when_requested(invocation_id, cancel))
            watchers.append(cancel_watcher)
        headers = None
        progress_done = None
        lookup_context = payload.get("lookup_context") if isinstance(payload, dict) else None
        is_lookup_final = (
            isinstance(lookup_context, dict)
            and lookup_context.get("phase") == "FINAL"
            and bool(lookup_context.get("results"))
        )
        stream_reply = (
            on_content is not None
            and operation_name == Operation.TEACH_TURN.value
            and not is_lookup_final
        )
        if (
            not stream_reply
            and on_progress is not None
            and operation_name == Operation.QUIZ_DRAFT.value
        ):
            headers = _PROGRESS_HEADERS
            progress_done = asyncio.Event()
            watchers.append(
                asyncio.create_task(
                    self._follow_quiz_progress(invocation_id, on_progress, cancel, progress_done)
                )
            )
        is_memory = operation_name == Operation.MEMORY_EXTRACT
        http_timeout = (
            timeout_seconds if is_memory else max(timeout_seconds + 10.0, timeout_seconds)
        )
        request_options = {"timeout": httpx.Timeout(http_timeout, connect=10.0)}
        try:
            if stream_reply:
                assert on_content is not None
                return await self._invoke_sse(
                    body=body,
                    target=target,
                    on_content=on_content,
                    cancel=cancel,
                    request_options=request_options,
                )
            response = await self._client.post(
                "/v1/invocations", json=body, headers=headers, **request_options
            )
        except httpx.TimeoutException as exc:
            if is_memory and not isinstance(exc, (httpx.ConnectTimeout, httpx.PoolTimeout)):
                return await self._recover_memory(invocation_id, target)
            return BackendOutcome(
                error=GatewayError(GatewayErrorCategory.TIMEOUT, "LOCAL_TIMEOUT"),
                upstream_calls=1,
            )
        except httpx.HTTPError as exc:
            if is_memory and not isinstance(exc, httpx.ConnectError):
                return await self._recover_memory(invocation_id, target)
            return BackendOutcome(
                error=GatewayError(GatewayErrorCategory.SERVER, "LOCAL_UNAVAILABLE"),
                upstream_calls=1,
            )
        finally:
            if cancel_watcher is not None:
                cancel_watcher.cancel()
            if progress_done is not None:
                progress_done.set()
            if watchers:
                await asyncio.gather(*watchers, return_exceptions=True)

        if response.status_code != 200:
            error = self._envelope_error(response)
            ambiguous = response.status_code >= 500 and (
                error.reason_code == f"LOCAL_{response.status_code}"
            )
            if is_memory and (ambiguous or error.reason_code == "INVOCATION_ALREADY_ADMITTED"):
                return await self._recover_memory(invocation_id, target)
            return BackendOutcome(error=error, upstream_calls=1)
        try:
            envelope = response.json()
        except ValueError:
            envelope = None
        if not isinstance(envelope, dict):
            if is_memory:
                return await self._recover_memory(invocation_id, target)
            return BackendOutcome(
                error=GatewayError(GatewayErrorCategory.SERVER, "LOCAL_PROTOCOL_ERROR"),
                upstream_calls=1,
            )
        return self._result_from_envelope(envelope, target)

    async def _invoke_sse(
        self,
        *,
        body: dict[str, Any],
        target: TargetSpec,
        on_content: Callable[[str | None], Awaitable[None]],
        cancel: asyncio.Event | None,
        request_options: dict[str, Any],
    ) -> BackendOutcome:
        async with self._client.stream(
            "POST",
            "/v1/invocations",
            json=body,
            headers=_STREAM_HEADERS,
            **request_options,
        ) as response:
            if response.status_code != 200:
                await response.aread()
                return BackendOutcome(error=self._envelope_error(response), upstream_calls=1)
            content_type = response.headers.get("content-type", "").lower()
            if not content_type.startswith("text/event-stream"):
                await response.aread()
                try:
                    envelope = response.json()
                except ValueError:
                    envelope = None
                if not isinstance(envelope, dict):
                    return BackendOutcome(
                        error=GatewayError(GatewayErrorCategory.SERVER, "LOCAL_PROTOCOL_ERROR"),
                        upstream_calls=1,
                    )
                return self._result_from_envelope(envelope, target)

            envelope: dict[str, Any] | None = None
            event_name = "message"
            data_lines: list[str] = []
            attempt_id: str | None = None
            document = ""
            published: str | None = None

            async def dispatch(name: str, lines: list[str]) -> None:
                nonlocal envelope, attempt_id, document, published
                if not lines:
                    return
                try:
                    payload = json.loads("\n".join(lines))
                except (json.JSONDecodeError, ValueError):
                    return
                if not isinstance(payload, dict):
                    return
                if name == "result":
                    envelope = payload
                    return
                if name != "progress" or (cancel is not None and cancel.is_set()):
                    return
                kind = payload.get("t")
                if kind in ("reset", "overflow"):
                    attempt_id = None
                    document = ""
                    if published is not None:
                        await on_content(None)
                        published = None
                    return
                if kind == "start":
                    attempt_id = str(payload.get("a") or "")
                    document = ""
                    if published is not None:
                        await on_content(None)
                        published = None
                    return
                if kind == "end":
                    if not payload.get("c"):
                        document = ""
                        if published is not None:
                            await on_content(None)
                            published = None
                    return
                if kind == "delta":
                    attempt = str(payload.get("a") or "")
                    delta = payload.get("d")
                    if not isinstance(delta, str) or not delta:
                        return
                    if attempt != attempt_id:
                        attempt_id = attempt
                        document = ""
                        if published is not None:
                            await on_content(None)
                            published = None
                    if len(document) + len(delta) > _MAX_PROGRESS_BYTES:
                        document = ""
                        if published is not None:
                            await on_content(None)
                            published = None
                        return
                    document += delta
                    visible = partial_teaching_markdown(document)
                    if published is not None and (
                        visible is None or not visible.startswith(published)
                    ):
                        await on_content(None)
                        published = None
                    if visible and visible != published:
                        await on_content(visible)
                        published = visible

            async for line in response.aiter_lines():
                if line == "":
                    await dispatch(event_name, data_lines)
                    event_name = "message"
                    data_lines = []
                    if envelope is not None:
                        break
                    continue
                if line.startswith(":"):
                    continue
                if line.startswith("event:"):
                    event_name = line[6:].strip() or "message"
                elif line.startswith("data:"):
                    data_lines.append(line[5:].lstrip(" "))
            if envelope is None and data_lines:
                await dispatch(event_name, data_lines)

        if not isinstance(envelope, dict):
            return BackendOutcome(
                error=GatewayError(GatewayErrorCategory.SERVER, "LOCAL_PROTOCOL_ERROR"),
                upstream_calls=1,
            )
        return self._result_from_envelope(envelope, target)

    async def _recover_memory(self, invocation_id: str, target: TargetSpec) -> BackendOutcome:
        # The POST may have been accepted. Look up the original ledger entry.
        try:
            async with asyncio.timeout(_MEMORY_RECOVERY_SECONDS):
                while True:
                    envelope = await self.get_invocation(invocation_id)
                    if not envelope:
                        break
                    if (
                        envelope.get("invocation_id") != invocation_id
                        or envelope.get("operation") != Operation.MEMORY_EXTRACT
                    ):
                        break
                    if envelope.get("schema_version") == "k12.agent.result.v1":
                        meta = envelope.get("meta")
                        if (
                            not isinstance(meta, dict)
                            or meta.get("agent_key") != target.agent_key
                            or meta.get("asset_revision") != target.asset_revision
                        ):
                            break
                        return self._result_from_envelope(envelope, target)
                    if envelope.get("status") not in {"ADMITTED", "RUNNING"}:
                        break
                    await asyncio.sleep(0.25)
        except TimeoutError:
            pass
        return BackendOutcome(
            error=GatewayError(GatewayErrorCategory.SERVER, "UPSTREAM_UNCERTAIN"),
            upstream_calls=1,
        )

    def _result_from_envelope(self, envelope: dict, target: TargetSpec) -> BackendOutcome:
        status = envelope.get("status")
        meta = envelope.get("meta") if isinstance(envelope.get("meta"), dict) else {}
        remote_metadata = {
            "provider": "LOCAL",
            "agent_key": target.agent_key,
            "asset_revision": target.asset_revision,
            "runtime_version": meta.get("runtime_version"),
            "model": meta.get("model"),
            "finish_reason": meta.get("finish_reason"),
            "duration_ms": meta.get("duration_ms"),
            "usage": meta.get("usage"),
        }
        usage = meta.get("usage")
        calls = 2 if isinstance(usage, dict) and usage.get("upstream_calls") == 2 else 1
        if status == "SUCCEEDED":
            data = envelope.get("data")
            if not isinstance(data, dict):
                return BackendOutcome(
                    error=GatewayError(GatewayErrorCategory.UNKNOWN, "LOCAL_EMPTY_RESULT"),
                    upstream_calls=1,
                    remote_metadata=remote_metadata,
                )
            return BackendOutcome(
                payload=data,
                upstream_calls=calls,
                remote_metadata=remote_metadata,
            )
        if status == "CANCELLED":
            return BackendOutcome(
                cancelled=True, upstream_calls=calls, remote_metadata=remote_metadata
            )

        error = envelope.get("error") if isinstance(envelope.get("error"), dict) else {}
        code = str(error.get("code") or "LOCAL_FAILURE")
        return BackendOutcome(
            error=self._error(code, 200),
            upstream_calls=calls,
            remote_metadata=remote_metadata,
        )

    async def _cancel_when_requested(self, invocation_id: str, cancel: asyncio.Event) -> None:
        await cancel.wait()
        try:
            await self._client.post(f"/v1/invocations/{invocation_id}/cancel")
        except (httpx.HTTPError, asyncio.CancelledError):  # pragma: no cover - best effort
            return

    async def _follow_reply(
        self,
        invocation_id: str,
        on_content: Callable[[str | None], Awaitable[None]],
        cancel: asyncio.Event | None,
        done: asyncio.Event,
    ) -> None:
        last_revision = -1
        attempt_id: str | None = None
        published: str | None = None
        while cancel is None or not cancel.is_set():
            try:
                await asyncio.wait_for(done.wait(), timeout=_PROGRESS_INTERVAL)
                return
            except TimeoutError:
                pass
            if done.is_set() or (cancel is not None and cancel.is_set()):
                return
            state = await self.get_invocation(invocation_id, include_progress=True)
            if done.is_set():
                return
            if state is None or state.get("invocation_id") != invocation_id:
                continue
            if state.get("status") not in ("ADMITTED", "RUNNING"):
                return
            progress = state.get("progress")
            if not isinstance(progress, dict):
                if published is not None:
                    await on_content(None)
                    published = None
                continue
            if cancel is not None and cancel.is_set():
                continue

            revision = progress.get("revision")
            attempt = progress.get("attempt_id")
            if (
                type(revision) is not int
                or revision <= last_revision
                or not isinstance(attempt, str)
            ):
                continue
            document = progress.get("text")
            visible = None
            if isinstance(document, str) and len(document) <= _MAX_PROGRESS_BYTES:
                visible = partial_teaching_markdown(document)

            if published is not None and (
                attempt != attempt_id or visible is None or not visible.startswith(published)
            ):
                await on_content(None)
                published = None
            if visible and visible != published:
                await on_content(visible)
                published = visible
            attempt_id = attempt
            last_revision = revision

    async def _follow_quiz_progress(
        self,
        invocation_id: str,
        on_progress: Callable[[dict[str, Any]], Awaitable[None]],
        cancel: asyncio.Event | None,
        done: asyncio.Event,
    ) -> None:
        last_revision = -1
        attempt_id: str | None = None
        last_emitted: tuple[str, int] | None = None
        while cancel is None or not cancel.is_set():
            try:
                await asyncio.wait_for(done.wait(), timeout=_QUIZ_PROGRESS_INTERVAL)
                return
            except TimeoutError:
                pass
            if done.is_set() or (cancel is not None and cancel.is_set()):
                return
            state = await self.get_invocation(invocation_id, include_progress=True)
            if done.is_set():
                return
            if state is None or state.get("invocation_id") != invocation_id:
                continue
            if state.get("status") not in ("ADMITTED", "RUNNING"):
                return
            progress = state.get("progress")
            if not isinstance(progress, dict):
                continue
            if cancel is not None and cancel.is_set():
                continue

            revision = progress.get("revision")
            attempt = progress.get("attempt_id")
            if type(revision) is not int or not isinstance(attempt, str):
                continue
            if attempt != attempt_id:
                last_revision = -1
            if revision <= last_revision:
                continue
            phase = progress.get("phase")
            completed = progress.get("completed_questions")
            if phase not in _QUIZ_PROGRESS_PHASES or type(completed) is not int or completed < 0:
                continue

            attempt_id = attempt
            last_revision = revision
            key = (phase, completed)
            if key != last_emitted:
                last_emitted = key
                await on_progress({"phase": phase, "completed_questions": completed})

    async def get_invocation(
        self, invocation_id: str, *, include_progress: bool = False
    ) -> dict[str, Any] | None:
        try:
            path = f"/v1/invocations/{invocation_id}"
            if include_progress:
                response = await self._client.get(path, headers=_PROGRESS_HEADERS, timeout=1.0)
            else:
                response = await self._client.get(path)
        except httpx.HTTPError:
            return None
        if response.status_code not in (200, 202):
            return None
        try:
            body = response.json()
        except (json.JSONDecodeError, ValueError):
            return None
        return body if isinstance(body, dict) else None

    async def ready(self) -> bool:
        try:
            response = await self._client.get("/health/ready")
        except httpx.HTTPError:
            return False
        return response.status_code == 200
