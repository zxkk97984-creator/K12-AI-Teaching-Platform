"""Single entry point for the fixed agent operations.

``AgentGateway.invoke`` is the only business-facing call. It parses the
operation (fail-closed on unknown operations), validates the
request against the frozen T03 schema, selects the backend named by the target
provider, enforces the output byte budget, validates the response against the
frozen schema and returns a :class:`GatewayResult`.

Fail-closed rules (QA38, extended for the local DSH runtime):

* ``disabled`` never falls back to fixture, local or a direct LLM call;
* ``fixture`` is rejected in production (settings + defence in depth here);
* ``knodo`` requires a bare HTTPS origin, token, fixed Tutor/Designer targets,
  an explicit unlimited or finite request policy and the frozen contract files;
* a ``LOCAL`` target requires the local agent service and its token; when they
  are missing the call fails closed with a configuration error and never falls
  back to Knodo, fixture or another model.
"""

from __future__ import annotations

import asyncio
import json
import os
import time
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Literal

import httpx

from app.integrations.knodo.budget import FileRequestBudget, UnlimitedRequestBudget
from app.integrations.knodo.errors import (
    GatewayError,
    GatewayErrorCategory,
)
from app.integrations.knodo.fixture import FIXTURE_NOTICE, FixtureGateway, FixtureScenario
from app.integrations.knodo.operations import (
    OPERATION_SPECS,
    Operation,
    UnknownOperation,
    parse_operation,
)
from app.integrations.knodo.schema_models import (
    MissingContractSchema,
    SchemaRegistry,
    default_registry,
)
from app.integrations.knodo.transport import HttpTransport
from app.integrations.knodo.types import (
    GatewayErrorInfo,
    GatewayMode,
    GatewayResult,
    GatewayStatus,
    GatewayUsage,
    TargetSpec,
)
from app.integrations.knodo.wire import KnodoTarget, KnodoWireMapper
from app.integrations.local_agent.client import LocalAgentClient

WIRE_MAPPER_STATUS = "KNODO_BOT_CHAT_V1"


class GatewayConfigurationError(RuntimeError):
    """Raised when the requested gateway mode cannot be served safely."""


@dataclass(frozen=True)
class GatewayRuntimeStatus:
    mode: GatewayMode
    available: bool
    reason_code: str
    wire_mapper: str
    fixture: bool
    contract_version: str | None
    providers: dict[str, bool]

    def to_public(self) -> dict[str, Any]:
        return {
            "mode": self.mode,
            "available": self.available,
            "reason_code": self.reason_code,
            "wire_mapper": self.wire_mapper,
            "fixture": self.fixture,
            "contract_version": self.contract_version,
            "providers": dict(self.providers),
            "operations": [
                {"id": spec.operation.value, "role": spec.role}
                for spec in OPERATION_SPECS.values()
                if self.mode == "local"
                or self.providers["local"]
                or spec.operation is not Operation.MEMORY_EXTRACT
            ],
        }


def resolve_target(target: Any) -> TargetSpec | None:
    """Normalise a KnodoTarget / TargetSpec / None into a TargetSpec."""

    if target is None:
        return None
    if isinstance(target, TargetSpec):
        return target
    if isinstance(target, KnodoTarget):
        return TargetSpec(
            provider="KNODO",
            bot_id=target.bot_id,
            workspace_id=target.workspace_id,
        )
    if isinstance(target, dict):
        provider = str(target.get("provider") or "KNODO")
        if provider not in ("KNODO", "LOCAL"):
            return None
        return TargetSpec(
            provider=provider,  # type: ignore[arg-type]
            bot_id=target.get("bot_id"),
            workspace_id=target.get("workspace_id"),
            agent_key=target.get("agent_key"),
            asset_revision=target.get("asset_revision"),
            configuration_revision=target.get("configuration_revision"),
            signature=target.get("signature"),
        )
    return None


class AgentGateway:
    def __init__(
        self,
        *,
        mode: GatewayMode,
        registry: SchemaRegistry,
        backend: FixtureGateway | KnodoWireMapper | None = None,
        local_backend: LocalAgentClient | None = None,
        timeout_seconds: float,
        max_output_bytes: int,
        unavailable_reason: str | None = None,
        local_unavailable_reason: str | None = None,
    ):
        self.mode = mode
        self.registry = registry
        self._backend = backend
        self._local_backend = local_backend
        self.timeout_seconds = timeout_seconds
        self.max_output_bytes = max_output_bytes
        self._unavailable_reason = unavailable_reason
        self._local_unavailable_reason = local_unavailable_reason

    async def aclose(self) -> None:
        for candidate in (self._backend, self._local_backend):
            closer = getattr(candidate, "aclose", None)
            if closer is not None:
                await closer()

    def continuation_scope(self, operation: str | Operation, *, target: Any = None) -> str | None:
        spec = resolve_target(target)
        if spec is not None and spec.provider != "KNODO":
            return None
        if self.mode == "local" and spec is None:
            return None
        builder = getattr(self._backend, "continuation_scope", None)
        if builder is None:
            return None
        try:
            parsed = parse_operation(operation)
        except UnknownOperation:
            return None
        contract_version = self.registry.contract_version
        if not contract_version:
            return None
        knodo_target = (
            KnodoTarget(bot_id=spec.bot_id, workspace_id=spec.workspace_id) if spec else None
        )
        return builder(
            parsed,
            contract_version=contract_version,
            **({"target": knodo_target} if knodo_target else {}),
        )

    # -- status ---------------------------------------------------------- #
    @property
    def status(self) -> GatewayRuntimeStatus:
        _, backend, unavailable = self._select(None)
        available = backend is not None and unavailable is None
        reason = "AVAILABLE" if available else (unavailable or "GATEWAY_DISABLED")
        return GatewayRuntimeStatus(
            mode=self.mode,
            available=available,
            reason_code=reason,
            wire_mapper=WIRE_MAPPER_STATUS if self.mode == "knodo" else "NOT_APPLICABLE",
            fixture=self.mode == "fixture",
            contract_version=self.registry.contract_version,
            providers={
                "knodo": self._backend is not None and self.mode != "fixture",
                "local": self._local_backend is not None,
                "fixture": self.mode == "fixture",
            },
        )

    # -- backend selection ---------------------------------------------- #
    def _select(self, target: Any) -> tuple[str, Any, str | None]:
        """Return (provider, backend, unavailable_reason)."""

        if self.mode == "fixture":
            return "FIXTURE", self._backend, None
        if self.mode == "disabled":
            return "KNODO", None, self._unavailable_reason or "GATEWAY_DISABLED"
        spec = resolve_target(target)
        if spec is not None:
            provider = spec.provider
        else:
            provider = "KNODO" if self.mode == "knodo" else "LOCAL"
        if provider == "LOCAL":
            if self._local_backend is None:
                return provider, None, self._local_unavailable_reason or "LOCAL_AGENT_UNAVAILABLE"
            return provider, self._local_backend, None
        if self._backend is None:
            return provider, None, self._unavailable_reason or "GATEWAY_DISABLED"
        return provider, self._backend, None

    # -- the single business entry point --------------------------------- #
    async def invoke(
        self,
        operation: str | Operation,
        payload: Any,
        *,
        target: Any = None,
        scenario: FixtureScenario = FixtureScenario.SUCCESS,
        timeout_seconds: float | None = None,
        cancel: Any = None,
        delay_seconds: float | None = None,
        remote_conversation_id: str | None = None,
        on_content: Callable[[str | None], Awaitable[None]] | None = None,
        on_progress: Callable[[dict[str, Any]], Awaitable[None]] | None = None,
        invocation_id: str | None = None,
        history: list[dict[str, str]] | None = None,
        skill_id: str | None = None,
    ) -> GatewayResult:
        invocation_id = invocation_id or str(uuid.uuid4())
        started = time.perf_counter()
        input_bytes = self._byte_length(payload)

        provider, backend, unavailable = self._select(target)
        effective_mode: GatewayMode = (
            "fixture"
            if provider == "FIXTURE"
            else "local"
            if provider == "LOCAL"
            else ("knodo" if self.mode == "knodo" else self.mode)
        )

        def fail(
            error: GatewayError,
            *,
            upstream_calls: int = 0,
            remote_metadata: dict[str, Any] | None = None,
        ) -> GatewayResult:
            return self._result(
                invocation_id=invocation_id,
                operation=self._safe_operation(operation),
                mode=effective_mode,
                status=GatewayStatus.FAILED,
                output=None,
                error=GatewayErrorInfo.from_error(error),
                started=started,
                input_bytes=input_bytes or 0,
                output_bytes=0,
                upstream_calls=upstream_calls,
                remote_metadata=remote_metadata,
            )

        if backend is None or unavailable is not None:
            return fail(
                GatewayError(
                    GatewayErrorCategory.CONFIG,
                    unavailable or self._unavailable_reason or "GATEWAY_DISABLED",
                )
            )

        try:
            parsed = parse_operation(operation)
        except UnknownOperation:
            return fail(
                GatewayError(GatewayErrorCategory.UNSUPPORTED_OPERATION, "UNKNOWN_OPERATION")
            )

        if parsed is Operation.MEMORY_EXTRACT and provider != "LOCAL":
            return fail(
                GatewayError(GatewayErrorCategory.UNSUPPORTED_OPERATION, "OPERATION_REQUIRES_LOCAL")
            )
        if input_bytes is None:
            return fail(GatewayError(GatewayErrorCategory.VALIDATION, "REQUEST_NOT_SERIALIZABLE"))
        request_problems = self.registry.validate_request(parsed, payload)
        if parsed is not Operation.TEACH_TURN and isinstance(payload, dict):
            if "lookup_context" in payload:
                request_problems.append("LOOKUP_OPERATION_NOT_ALLOWED")
        if request_problems:
            return fail(GatewayError(GatewayErrorCategory.VALIDATION, "REQUEST_SCHEMA_MISMATCH"))
        if skill_id is not None and (
            provider != "LOCAL"
            or parsed is not Operation.TEACH_TURN
            or (payload.get("lookup_context") or {}).get("phase") != "FINAL"
        ):
            return fail(GatewayError(GatewayErrorCategory.VALIDATION, "SKILL_NOT_ALLOWED"))

        spec = resolve_target(target)
        backend_timeout = timeout_seconds or self.timeout_seconds
        if provider == "LOCAL":
            if spec is None:
                return fail(GatewayError(GatewayErrorCategory.CONFIG, "LOCAL_TARGET_MISSING"))
            if not isinstance(backend, LocalAgentClient):
                return fail(GatewayError(GatewayErrorCategory.CONFIG, "LOCAL_AGENT_UNAVAILABLE"))
            outcome = await backend.invoke(
                parsed,
                payload,
                target=spec,
                timeout_seconds=backend_timeout,
                invocation_id=invocation_id,
                cancel=cancel if isinstance(cancel, asyncio.Event) else None,
                history=history,
                on_content=on_content,
                **({"on_progress": on_progress} if on_progress is not None else {}),
                **({"skill_id": skill_id} if skill_id is not None else {}),
            )
        else:
            backend_kwargs: dict[str, Any] = {
                "scenario": scenario,
                "timeout_seconds": backend_timeout,
                "cancel": cancel,
                "delay_seconds": delay_seconds,
                "remote_conversation_id": remote_conversation_id,
                "on_content": on_content,
            }
            if spec is not None and provider == "KNODO":
                backend_kwargs["target"] = KnodoTarget(
                    bot_id=spec.bot_id, workspace_id=spec.workspace_id
                )
            outcome = await backend.invoke(parsed, payload, **backend_kwargs)

        if outcome.cancelled:
            return self._result(
                invocation_id=invocation_id,
                operation=parsed,
                mode=effective_mode,
                status=GatewayStatus.CANCELLED,
                output=None,
                error=GatewayErrorInfo.from_error(
                    GatewayError(GatewayErrorCategory.CANCEL, "CALL_CANCELLED")
                ),
                started=started,
                input_bytes=input_bytes,
                output_bytes=0,
                upstream_calls=outcome.upstream_calls,
                remote_metadata=outcome.remote_metadata,
            )
        if outcome.error is not None:
            return fail(
                outcome.error,
                upstream_calls=outcome.upstream_calls,
                remote_metadata=outcome.remote_metadata,
            )

        payload_out = outcome.payload or {}
        output_bytes = self._byte_length(payload_out)
        if output_bytes is None:
            return fail(
                GatewayError(GatewayErrorCategory.VALIDATION, "OUTPUT_NOT_SERIALIZABLE"),
                remote_metadata=outcome.remote_metadata,
            )
        if output_bytes > self.max_output_bytes:
            return fail(
                GatewayError(GatewayErrorCategory.OUTPUT_LIMIT, "OUTPUT_LIMIT_EXCEEDED"),
                upstream_calls=outcome.upstream_calls,
                remote_metadata=outcome.remote_metadata,
            )
        if (
            provider == "LOCAL"
            and parsed is Operation.TEACH_TURN
            and (payload.get("lookup_context") or {}).get("phase") == "PLAN"
            and isinstance(payload_out, dict)
            and payload_out.get("kind") == "skill_request"
        ):
            response_problems = self.registry.validate_schema("teaching-skill-request", payload_out)
        else:
            response_problems = self.registry.validate_response(parsed, payload_out)
        if response_problems:
            return fail(
                GatewayError(GatewayErrorCategory.VALIDATION, "RESPONSE_SCHEMA_MISMATCH"),
                upstream_calls=outcome.upstream_calls,
                remote_metadata=outcome.remote_metadata,
            )

        return self._result(
            invocation_id=invocation_id,
            operation=parsed,
            mode=effective_mode,
            status=(
                GatewayStatus.INSUFFICIENT_EVIDENCE
                if outcome.insufficient_evidence
                else GatewayStatus.OK
            ),
            output=payload_out,
            error=None,
            started=started,
            input_bytes=input_bytes,
            output_bytes=output_bytes,
            upstream_calls=outcome.upstream_calls,
            remote_metadata=outcome.remote_metadata,
        )

    # -- helpers --------------------------------------------------------- #
    def _safe_operation(self, operation: Any) -> Operation:
        try:
            return parse_operation(operation)
        except UnknownOperation:
            return Operation.TEACH_TURN  # placeholder only; status is FAILED

    @staticmethod
    def _byte_length(value: Any) -> int | None:
        try:
            return len(json.dumps(value, ensure_ascii=False).encode("utf-8"))
        except (TypeError, ValueError):
            return None

    def _result(
        self,
        *,
        invocation_id: str,
        operation: Operation,
        mode: GatewayMode,
        status: GatewayStatus,
        output: dict[str, Any] | None,
        error: GatewayErrorInfo | None,
        started: float,
        input_bytes: int,
        output_bytes: int,
        upstream_calls: int,
        remote_metadata: dict[str, Any] | None = None,
    ) -> GatewayResult:
        fixture = mode == "fixture"
        return GatewayResult(
            invocation_id=invocation_id,
            operation=operation,
            mode=mode,
            status=status,
            output=output,
            error=error,
            usage=GatewayUsage(
                input_bytes=input_bytes,
                output_bytes=output_bytes,
                duration_ms=int((time.perf_counter() - started) * 1000),
                upstream_calls=upstream_calls,
            ),
            remote_metadata=remote_metadata,
            fixture=fixture,
            fixture_notice=FIXTURE_NOTICE if fixture else None,
        )


def build_gateway(settings: Any) -> AgentGateway:
    """Build the gateway for the configured mode, or fail closed."""

    try:
        registry = default_registry()
    except MissingContractSchema as exc:
        raise GatewayConfigurationError(f"frozen contract files unavailable: {exc}") from exc

    mode: Literal["disabled", "fixture", "knodo", "local"] = settings.gateway_mode
    timeout_seconds = float(settings.gateway_timeout_seconds)
    max_output_bytes = int(settings.gateway_max_output_bytes)

    local_backend: LocalAgentClient | None = None
    local_reason: str | None = None
    if (
        mode in ("knodo", "local")
        and settings.local_agent_configured
        and settings.agent_local_enabled
    ):
        local_backend = LocalAgentClient(
            base_url=settings.local_agent_base_url,
            token=settings.local_agent_token,
            timeout_seconds=float(settings.local_agent_timeout_seconds),
            max_output_bytes=max_output_bytes,
        )
    elif not settings.agent_local_enabled:
        local_reason = "LOCAL_AGENT_DISABLED"
    else:
        local_reason = "LOCAL_AGENT_UNAVAILABLE"

    if mode == "disabled":
        return AgentGateway(
            mode="disabled",
            registry=registry,
            timeout_seconds=timeout_seconds,
            max_output_bytes=max_output_bytes,
            unavailable_reason="GATEWAY_DISABLED",
            local_unavailable_reason=local_reason,
        )

    if mode == "fixture":
        if settings.app_env == "production":
            raise GatewayConfigurationError("fixture gateway mode is forbidden in production")
        return AgentGateway(
            mode="fixture",
            registry=registry,
            backend=FixtureGateway(
                max_output_bytes=max_output_bytes, default_timeout_seconds=timeout_seconds
            ),
            timeout_seconds=timeout_seconds,
            max_output_bytes=max_output_bytes,
        )

    if mode in ("knodo", "local"):
        backend = None
        unavailable_reason = "GATEWAY_DISABLED"
        # Local mode must not construct a Knodo transport at all: every route is
        # expected to point at a LOCAL agent, and a stray KNODO target must fail
        # closed instead of reaching the remote platform.
        if mode == "knodo" and settings.knodo_base_url:
            token = os.environ.get(settings.knodo_token_env_var, "")
            if not token:
                if mode == "knodo":
                    raise GatewayConfigurationError(
                        f"environment variable {settings.knodo_token_env_var} is not set"
                    )
            else:
                try:
                    targets = {
                        role: KnodoTarget(
                            bot_id=getattr(settings, f"knodo_{role}_bot_id"),
                            workspace_id=getattr(settings, f"knodo_{role}_workspace_id"),
                        )
                        for role in ("tutor", "designer")
                        if getattr(settings, f"knodo_{role}_bot_id", None)
                        and getattr(settings, f"knodo_{role}_workspace_id", None)
                    }
                    max_requests = int(settings.knodo_max_requests)
                    budget = (
                        UnlimitedRequestBudget()
                        if max_requests == 0
                        else FileRequestBudget(
                            settings.knodo_budget_ledger_path,
                            max_requests=max_requests,
                        )
                    )
                    # Redirects are intentionally disabled so credentials never follow
                    # an upstream Location header to a different origin. Environment
                    # proxy variables are ignored for the same credential boundary.
                    client = httpx.AsyncClient(follow_redirects=False, trust_env=False)
                    backend = KnodoWireMapper(
                        base_url=settings.knodo_base_url,
                        token=token,
                        targets=targets,
                        transport=HttpTransport(client, max_output_bytes=max_output_bytes),
                        budget=budget,
                        stream_timeout_seconds=settings.knodo_stream_timeout_seconds,
                    )
                    unavailable_reason = "KNOWN"
                except (AttributeError, TypeError, ValueError) as exc:
                    raise GatewayConfigurationError(
                        "invalid Knodo target or budget configuration"
                    ) from exc
        if mode == "local" and local_backend is None:
            raise GatewayConfigurationError(local_reason or "local agent service is not configured")
        return AgentGateway(
            mode=mode,
            registry=registry,
            backend=backend,
            local_backend=local_backend,
            timeout_seconds=timeout_seconds,
            max_output_bytes=max_output_bytes,
            unavailable_reason=None if backend is not None else unavailable_reason,
            local_unavailable_reason=local_reason,
        )

    raise GatewayConfigurationError(f"unsupported gateway mode: {mode!r}")
