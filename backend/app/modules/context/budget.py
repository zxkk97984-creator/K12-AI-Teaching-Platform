"""Per-request token and byte budgets (pure functions).

Three limits are checked independently and never substituted for each other:

* characters — the frozen contract caps ``student_input`` at 8000 code points;
* tokens — the model window minus the reserved system/output/safety budget;
* bytes — the payload measurement the local agent itself enforces.

``enforce_request_budget`` trims in reverse priority order and never touches
``student_input``. If even the minimal payload does not fit, the caller must
fail the run honestly instead of calling the model.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.modules.context.estimate import DEFAULT_SCALE, estimate_tokens
from app.modules.context.serialization import canonical_json


@dataclass(frozen=True)
class RequestBudgetCheck:
    payload_bytes: int
    payload_tokens: int
    byte_limit: int
    token_limit: int

    @property
    def within_bytes(self) -> bool:
        return self.payload_bytes <= self.byte_limit

    @property
    def within_tokens(self) -> bool:
        return self.payload_tokens <= self.token_limit

    @property
    def ok(self) -> bool:
        return self.within_bytes and self.within_tokens


@dataclass(frozen=True)
class BudgetOutcome:
    payload: dict[str, Any]
    check: RequestBudgetCheck
    dropped: tuple[str, ...] = ()
    emergency: bool = False


class RequestBudgetExceeded(RuntimeError):
    """The payload cannot be sent even after dropping every optional block."""


def narrow_allowed_context(context: dict[str, Any], request: dict[str, Any]) -> dict[str, Any]:
    """Keep response validation in step with a payload the budget trimmed."""

    sources = {
        item.get("source_id")
        for item in request.get("knowledge_context") or []
        if isinstance(item, dict)
    }
    evidence = {item.get("id") for item in request.get("evidence") or [] if isinstance(item, dict)}
    return {
        **context,
        "allowed_source_ids": [
            item for item in context.get("allowed_source_ids") or [] if item in sources
        ],
        "allowed_evidence_ids": [
            item for item in context.get("allowed_evidence_ids") or [] if item in evidence
        ],
    }


def check_request_budget(
    payload: Any,
    *,
    max_bytes: int,
    max_tokens: int,
    scale: float = DEFAULT_SCALE,
) -> RequestBudgetCheck:
    text = canonical_json(payload)
    return RequestBudgetCheck(
        payload_bytes=len(text.encode("utf-8")),
        payload_tokens=estimate_tokens(text, scale),
        byte_limit=int(max_bytes),
        token_limit=int(max_tokens),
    )


def _trim_knowledge(payload: dict[str, Any]) -> dict[str, Any] | None:
    sources = payload.get("knowledge_context")
    if isinstance(sources, list) and sources:
        return {**payload, "knowledge_context": sources[:-1]}
    return None


def _trim_personal(payload: dict[str, Any]) -> dict[str, Any] | None:
    personal = payload.get("personal_context")
    if not isinstance(personal, dict):
        return None
    items = personal.get("items")
    if not isinstance(items, list) or not items:
        return None
    return {**payload, "personal_context": {**personal, "items": items[:-1]}}


def _trim_evidence(payload: dict[str, Any]) -> dict[str, Any] | None:
    evidence = payload.get("evidence")
    if isinstance(evidence, list) and evidence:
        return {**payload, "evidence": evidence[:-1]}
    return None


def _emergency(payload: dict[str, Any]) -> dict[str, Any]:
    stripped = {**payload, "knowledge_context": [], "evidence": []}
    stripped.pop("personal_context", None)
    return stripped


def _field_tokens(payload: dict[str, Any], key: str, scale: float) -> int:
    value = payload.get(key)
    return estimate_tokens(canonical_json([] if value is None else value), scale)


def enforce_request_budget(
    payload: dict[str, Any],
    *,
    max_bytes: int,
    max_tokens: int,
    scale: float = DEFAULT_SCALE,
    knowledge_tokens: int | None = None,
    memory_tokens: int | None = None,
    evidence_tokens: int | None = None,
    max_steps: int = 200,
) -> BudgetOutcome:
    """Trim optional context until the payload fits; ``student_input`` is kept.

    Two stages: first each contract field is held to its own token cap (the
    document promises ``knowledge <= 12000``, ``memory <= 4000`` and
    ``evidence <= 2000``), then whole payload items are dropped until the total
    fits. Trimming never touches ``student_input``; when even the emergency
    payload is too large the caller must fail the run instead of calling the
    model.
    """

    current = payload
    dropped: list[str] = []
    caps = (
        ("knowledge_context", knowledge_tokens, "knowledge_cap", _trim_knowledge),
        ("personal_context", memory_tokens, "memory_cap", _trim_personal),
        ("evidence", evidence_tokens, "evidence_cap", _trim_evidence),
    )
    for key, cap, label, trim in caps:
        if cap is None:
            continue
        while _field_tokens(current, key, scale) > int(cap):
            trimmed = trim(current)
            if trimmed is None:
                break
            current = trimmed
            dropped.append(label)
    for _ in range(max_steps):
        check = check_request_budget(
            current, max_bytes=max_bytes, max_tokens=max_tokens, scale=scale
        )
        if check.ok:
            return BudgetOutcome(current, check, tuple(dropped), False)
        for name, trim in (
            ("knowledge_source", _trim_knowledge),
            ("personal_item", _trim_personal),
            ("evidence_item", _trim_evidence),
        ):
            trimmed = trim(current)
            if trimmed is not None:
                current = trimmed
                dropped.append(name)
                break
        else:
            current = _emergency(current)
            dropped.append("emergency_context")
            check = check_request_budget(
                current, max_bytes=max_bytes, max_tokens=max_tokens, scale=scale
            )
            return BudgetOutcome(current, check, tuple(dropped), True)
    check = check_request_budget(current, max_bytes=max_bytes, max_tokens=max_tokens, scale=scale)
    return BudgetOutcome(current, check, tuple(dropped), False)
