"""Stable error codes for the private HTTP v1 contract."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

RetryHint = Literal["NEVER", "BACKOFF_IF_NOT_STARTED", "NEW_ATTEMPT"]


@dataclass(frozen=True)
class AgentError(Exception):
    """One admitted-call failure with a stable code and HTTP status."""

    code: str
    message: str
    retry_hint: RetryHint = "NEVER"
    http_status: int = 422

    def __str__(self) -> str:  # pragma: no cover - trivial
        return f"{self.code}: {self.message}"

    def to_public(self) -> dict[str, str]:
        return {"code": self.code, "retry_hint": self.retry_hint, "message": self.message}


def invalid_request(message: str) -> AgentError:
    return AgentError("INVALID_REQUEST", message, "NEVER", 422)


def unsupported_operation(operation: str) -> AgentError:
    return AgentError(
        "UNSUPPORTED_OPERATION",
        f"operation {operation!r} is not enabled for local execution",
        "NEVER",
        422,
    )


def role_mismatch(message: str) -> AgentError:
    return AgentError("ROLE_MISMATCH", message, "NEVER", 422)


def asset_unavailable(message: str) -> AgentError:
    return AgentError("ASSET_UNAVAILABLE", message, "NEVER", 503)


def runtime_unavailable(message: str) -> AgentError:
    return AgentError("RUNTIME_UNAVAILABLE", message, "BACKOFF_IF_NOT_STARTED", 503)


def local_capacity(message: str) -> AgentError:
    return AgentError("LOCAL_CAPACITY", message, "BACKOFF_IF_NOT_STARTED", 429)


def invocation_conflict(message: str) -> AgentError:
    return AgentError("INVOCATION_CONFLICT", message, "NEW_ATTEMPT", 409)


def invocation_already_admitted(message: str) -> AgentError:
    return AgentError("INVOCATION_ALREADY_ADMITTED", message, "NEVER", 409)


def invalid_json(message: str) -> AgentError:
    return AgentError("INVALID_JSON", message, "NEVER", 400)


def payload_too_large(message: str) -> AgentError:
    return AgentError("PAYLOAD_TOO_LARGE", message, "NEVER", 413)


def invalid_output(message: str) -> AgentError:
    return AgentError("INVALID_OUTPUT", message, "NEW_ATTEMPT", 200)


def upstream_uncertain(message: str) -> AgentError:
    return AgentError("UPSTREAM_UNCERTAIN", message, "NEW_ATTEMPT", 200)


def upstream_rate_limit(message: str) -> AgentError:
    return AgentError("UPSTREAM_RATE_LIMIT", message, "BACKOFF_IF_NOT_STARTED", 200)


def upstream_quota(message: str) -> AgentError:
    return AgentError("UPSTREAM_QUOTA", message, "NEW_ATTEMPT", 200)


def upstream_auth(message: str) -> AgentError:
    return AgentError("UPSTREAM_AUTH", message, "NEW_ATTEMPT", 200)


def upstream_error(message: str) -> AgentError:
    return AgentError("UPSTREAM_ERROR", message, "NEW_ATTEMPT", 200)


def cancelled(message: str = "invocation cancelled") -> AgentError:
    return AgentError("CALL_CANCELLED", message, "NEVER", 200)


def internal_error(message: str = "local agent internal error") -> AgentError:
    return AgentError("INTERNAL_ERROR", message, "NEW_ATTEMPT", 500)
