"""Wire models for the private HTTP v1 contract (`k12.agent.*.v1`)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

INVOKE_SCHEMA_VERSION = "k12.agent.invoke.v1"
RESULT_SCHEMA_VERSION = "k12.agent.result.v1"
ERROR_SCHEMA_VERSION = "k12.agent.error.v1"
CANCEL_SCHEMA_VERSION = "k12.agent.cancel.v1"

InvocationStatus = Literal[
    "ADMITTED",
    "RUNNING",
    "SUCCEEDED",
    "FAILED",
    "CANCELLED",
    "UPSTREAM_UNCERTAIN",
]
TERMINAL_STATUSES = frozenset({"SUCCEEDED", "FAILED", "CANCELLED", "UPSTREAM_UNCERTAIN"})


class HistoryMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    text: str = Field(min_length=0, max_length=8000)


class InvokeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["k12.agent.invoke.v1"]
    invocation_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9:_-]+$")
    operation: str = Field(min_length=1, max_length=40)
    agent_key: str = Field(min_length=1, max_length=64, pattern=r"^[a-z][a-z0-9-]*$")
    asset_revision: str = Field(min_length=1, max_length=64)
    timeout_ms: int = Field(gt=0, le=600000)
    payload: dict[str, Any]
    history: list[HistoryMessage] | None = Field(default=None, max_length=20)
    skill_id: str | None = Field(default=None, max_length=64, pattern=r"^[a-z][a-z0-9-]*$")

    @field_validator("history")
    @classmethod
    def _trim_history(cls, value: list[HistoryMessage] | None) -> list[HistoryMessage] | None:
        if value is None:
            return None
        return value[-12:]


class ErrorInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str
    retry_hint: Literal["NEVER", "BACKOFF_IF_NOT_STARTED", "NEW_ATTEMPT"]
    message: str


class ResultMeta(BaseModel):
    model_config = ConfigDict(extra="forbid")

    agent_key: str
    asset_revision: str
    runtime_version: str | None = None
    model: str | None = None
    finish_reason: str | None = None
    duration_ms: int | None = None
    usage: dict[str, Any] | None = None


class ResultEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["k12.agent.result.v1"] = RESULT_SCHEMA_VERSION
    invocation_id: str
    operation: str
    status: InvocationStatus
    data: dict[str, Any] | None = None
    error: ErrorInfo | None = None
    meta: ResultMeta


class ErrorEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["k12.agent.error.v1"] = ERROR_SCHEMA_VERSION
    invocation_id: str | None = None
    error: ErrorInfo


class CancelResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["k12.agent.cancel.v1"] = CANCEL_SCHEMA_VERSION
    invocation_id: str
    status: Literal["CANCEL_REQUESTED", "SUCCEEDED", "FAILED", "CANCELLED", "UPSTREAM_UNCERTAIN"]


class InvocationState(BaseModel):
    model_config = ConfigDict(extra="forbid")

    invocation_id: str
    operation: str
    agent_key: str
    asset_revision: str
    status: InvocationStatus
    created_at: float
    updated_at: float
