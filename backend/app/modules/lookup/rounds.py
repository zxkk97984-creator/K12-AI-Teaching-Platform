"""One optional follow-up for a teaching Skill or a batch of read-only queries."""

import json
import logging
import re
from datetime import UTC, datetime

from pydantic import ValidationError
from sqlalchemy import text

from app.integrations.knodo.errors import GatewayError, GatewayErrorCategory
from app.integrations.knodo.operations import Operation
from app.integrations.knodo.types import GatewayErrorInfo, GatewayResult, GatewayStatus
from app.modules.ai.service import execute_backend_capability
from app.modules.context.budget import enforce_request_budget, narrow_allowed_context
from app.modules.lookup.schemas import LookupCard, LookupPlan, LookupResult
from app.modules.lookup.service import LABELS, LookupRuntime
from app.modules.teaching.models import AgentRun
from app.modules.teaching.validation import validate_assistant_output

logger = logging.getLogger("uvicorn.error.k12.lookup")
TEACHING_SKILL_ID = "k12-teaching-core"


def _record_lookup(
    result: GatewayResult,
    run_id,
    results: list[LookupResult],
    *,
    reply_source: str,
    reason_code: str | None = None,
    explanation: GatewayResult | None = None,
    skill_id: str | None = None,
) -> GatewayResult:
    diagnostics = {
        "tools": [{"tool": item.tool, "status": item.status} for item in results],
        "explanation_status": explanation.status.value if explanation else "NOT_RUN",
        "explanation_error_category": (
            explanation.error.category.value if explanation and explanation.error else None
        ),
        "reply_source": reply_source,
        "reason_code": reason_code,
    }
    if skill_id is not None:
        diagnostics["skill_id"] = skill_id
    logger.info(
        "teaching_lookup_round %s",
        json.dumps({"run_id": str(run_id), **diagnostics}, separators=(",", ":")),
    )
    return result.model_copy(
        update={"remote_metadata": {**(result.remote_metadata or {}), "lookup_round": diagnostics}}
    )


def _cancelled(result: GatewayResult, run_id, results: list[LookupResult]) -> GatewayResult:
    cancelled = result.model_copy(update={"status": GatewayStatus.CANCELLED, "output": None})
    return _record_lookup(
        cancelled, run_id, results, reply_source="NONE", reason_code="RUN_INACTIVE"
    )


def planning_context():
    return {
        "schema_version": "k12.lookup.context.v1",
        "phase": "PLAN",
        "tools": list(LABELS),
        "max_queries": 3,
        "results": [],
    }


def unwrap_final(output):
    if isinstance(output, dict) and output.get("kind") == "final":
        return output["response"]
    return output


async def _active(factory, run_id, lease_token, signal):
    if signal is not None and signal.is_set():
        return False
    async with factory() as db:
        run = await db.get(AgentRun, run_id)
        return bool(
            run
            and run.status == "RUNNING"
            and run.lease_token == lease_token
            and not run.cancel_requested_at
            and run.lease_expires_at
            and run.lease_expires_at > datetime.now(UTC)
        )


def status_card(result):
    return LookupCard(
        id=f"lookup:status:{result.tool}",
        tool=result.tool,
        kind={
            "COURSE_SEARCH": "COURSE",
            "WRONG_QUESTIONS": "WRONG_QUESTION",
            "LEARNING_PROGRESS": "PROGRESS",
        }[result.tool],
        status=result.status,
        title=LABELS[result.tool],
        description=result.summary,
        queried_at=result.queried_at,
    ).model_dump(mode="json")


def _local_final(request, results, *, notice=None):
    summaries = "\n\n".join(f"{LABELS[result.tool]}：{result.summary}" for result in results)
    return {
        "schema_version": "k12.teaching.response.v1",
        "request_id": request["request_id"],
        "lesson_session_id": request["lesson_session_id"],
        "base_revision": request["base_revision"],
        "curriculum_revision": request["curriculum_revision"],
        "message_markdown": (notice or "已按你的当前账号查询。请查看下面的结果和查询时间。")
        + (f"\n\n{summaries}" if summaries else ""),
        "source_refs": [],
        "evidence_refs": [],
        "followup_question": None,
        "action": None,
        "phase_suggestion": None,
        "warnings": [],
    }


async def complete_lookup_round(
    first,
    *,
    request,
    gateway,
    factory,
    settings,
    run_id,
    lease_token,
    owner_user_id,
    expected_stage,
    signal,
    target,
    context,
    allowance,
    invoke_args,
    invocation_id=None,
    on_content=None,
    on_status=None,
):
    if first.status is not GatewayStatus.OK or not first.output:
        return first, []
    kind = first.output.get("kind")
    if kind not in {"lookup_request", "skill_request"}:
        return first.model_copy(update={"output": unwrap_final(first.output)}), []
    skill_id = None
    try:
        if any(
            first.output.get(key) != request[key]
            for key in ("request_id", "lesson_session_id", "base_revision")
        ):
            raise ValueError("plan does not match the leased turn")
        if kind == "skill_request":
            if (
                first.mode != "local"
                or getattr(target, "provider", None) != "LOCAL"
                or (request.get("lookup_context") or {}).get("phase") != "PLAN"
                or first.output.get("skill_id") != TEACHING_SKILL_ID
            ):
                raise ValueError("Skill is not allowed for the planned turn")
            skill_id = TEACHING_SKILL_ID
            queries = []
            if on_status is not None:
                on_status("正在为你梳理引导思路…")
        else:
            queries = LookupPlan.model_validate(first.output).queries
            if on_status is not None:
                tool_names = "、".join(dict.fromkeys(LABELS.get(q.tool, q.tool) for q in queries))
                on_status(f"正在查询你的{tool_names}…")
    except (ValueError, ValidationError):
        notice = (
            "这次讲解准备未能完成，请重新提问。"
            if kind == "skill_request"
            else "查询请求不符合约定，本次未执行。请重新提问。"
        )
        fallback = _local_final(request, [], notice=notice)
        result = first.model_copy(update={"output": fallback})
        return _record_lookup(
            result, run_id, [], reply_source="LOCAL", reason_code="PLAN_REJECTED"
        ), []

    results = []
    for query in queries:
        if not await _active(factory, run_id, lease_token, signal):
            return _cancelled(first, run_id, results), []
        now = datetime.now(UTC).isoformat()
        try:
            async with factory() as db:
                # Database-enforced read only; each failure rolls back its own transaction.
                await db.execute(text("SET TRANSACTION READ ONLY"))
                await db.execute(text("SET LOCAL statement_timeout = '5s'"))
                runtime = LookupRuntime(db, owner_user_id, expected_stage, settings)
                value = await execute_backend_capability(
                    db,
                    query.tool,
                    query.parameters.model_dump(),
                    {},
                    runtime=runtime,
                )
        except ValueError:
            value = LookupResult(
                tool=query.tool,
                status="UNAVAILABLE",
                queried_at=now,
                summary="功能暂不可用，请核对当前学段后重新提问。",
            )
        except Exception:
            # No exception text / SQL / credentials in model context or stored cards.
            value = LookupResult(
                tool=query.tool,
                status="FAILED",
                queried_at=now,
                summary="查询失败，请稍后重新提问。",
            )
        results.append(value)
    cards = [
        card
        for result in results
        for card in [status_card(result), *(item.model_dump(mode="json") for item in result.cards)]
    ]
    if not await _active(factory, run_id, lease_token, signal):
        return _cancelled(first, run_id, results), []
    followup = {
        **request,
        "lookup_context": {
            "schema_version": "k12.lookup.context.v1",
            "phase": "FINAL",
            "tools": [],
            "max_queries": 0,
            "results": [result.model_dump(mode="json") for result in results],
        },
    }
    # The second pass carries the query results on top of the first payload, so
    # the same byte/token guard applies here. Only optional context is trimmed;
    # if even the emergency payload is too large we refuse to call the model.
    narrowed = enforce_request_budget(
        followup,
        max_bytes=settings.context_max_payload_bytes,
        max_tokens=settings.context_request_token_budget,
        scale=settings.context_token_estimate_scale,
        knowledge_tokens=settings.context_knowledge_tokens,
        memory_tokens=settings.context_memory_tokens,
        evidence_tokens=settings.context_evidence_tokens,
    )
    if not narrowed.check.ok:
        error = GatewayError(GatewayErrorCategory.VALIDATION, "CONTEXT_OVER_BUDGET")
        result = first.model_copy(
            update={
                "status": GatewayStatus.FAILED,
                "output": None,
                "error": GatewayErrorInfo.from_error(error),
            }
        )
        return _record_lookup(
            result,
            run_id,
            results,
            reply_source="NONE",
            reason_code=error.reason_code,
            skill_id=skill_id,
        ), []
    followup = narrowed.payload
    # Validation must not accept a reference to content that was just dropped.
    context = narrow_allowed_context(context, followup)
    metadata = first.remote_metadata or {}
    args = {
        **invoke_args,
        "remote_conversation_id": metadata.get("conversation_id"),
        "on_content": None,
    }

    # Stream the final pass internally without publishing unchecked query prose.
    # Pure teaching-skill rounds (no lookup results) may stream prose directly.
    async def silent_content(_text):
        return None

    if skill_id is not None and not results and on_content is not None:
        args["on_content"] = on_content
    else:
        if results and on_status is not None:
            on_status("查询完成，正在核对结果并整理回答…")
        args["on_content"] = silent_content
    if skill_id is not None:
        args["skill_id"] = skill_id
    second = await gateway.invoke(
        Operation.TEACH_TURN.value,
        followup,
        **({"target": target} if target else {}),
        **args,
        invocation_id=invocation_id,
    )
    if second.status is GatewayStatus.CANCELLED or not await _active(
        factory, run_id, lease_token, signal
    ):
        cancelled = second.model_copy(update={"status": GatewayStatus.CANCELLED, "output": None})
        return _record_lookup(
            cancelled,
            run_id,
            results,
            reply_source="NONE",
            reason_code="EXPLANATION_CANCELLED",
            explanation=second,
            skill_id=skill_id,
        ), []
    explanation = unwrap_final(second.output)
    repeated_plan = (second.output or {}).get("kind") in {"lookup_request", "skill_request"}
    usage = second.usage.model_copy(
        update={
            "input_bytes": first.usage.input_bytes + second.usage.input_bytes,
            "output_bytes": first.usage.output_bytes + second.usage.output_bytes,
            "duration_ms": first.usage.duration_ms + second.usage.duration_ms,
            "upstream_calls": first.usage.upstream_calls + second.usage.upstream_calls,
        }
    )
    if skill_id is not None:
        result = second.model_copy(update={"output": explanation, "usage": usage})
        if repeated_plan:
            error = GatewayError(GatewayErrorCategory.VALIDATION, "REPEATED_PLAN")
            result = result.model_copy(
                update={
                    "status": GatewayStatus.FAILED,
                    "output": None,
                    "error": GatewayErrorInfo.from_error(error),
                }
            )
        return _record_lookup(
            result,
            run_id,
            results,
            reply_source="MODEL" if result.status is GatewayStatus.OK else "NONE",
            reason_code=result.error.reason_code if result.error else None,
            explanation=second,
            skill_id=skill_id,
        ), []
    sources = [card["source_ref"] for card in cards if card.get("source_ref")]
    trusted_context = {**context, "allowed_source_ids": [ref["source_id"] for ref in sources]}
    valid = (
        second.status is GatewayStatus.OK
        and explanation
        and not repeated_plan
        and not validate_assistant_output(
            operation=Operation.TEACH_TURN,
            payload=explanation,
            context=trusted_context,
            fixture_allowance=allowance,
        )
    )
    if valid:
        valid = all(ref in sources for ref in explanation.get("source_refs", []))
        valid = valid and all(
            explanation.get(key) == request[key]
            for key in ("request_id", "lesson_session_id", "base_revision", "curriculum_revision")
        )
        # Statistical values and URLs must come from local cards. Reject model-made ones,
        # as well as forged card fields (already rejected by the strict semantic schema).
        prose = explanation.get("message_markdown", "")
        valid = valid and not re.search(
            r"[0-9]|https?://|\]\(|www\.|/(?:courses|chapters|practice|code|resources)",
            prose,
            re.IGNORECASE,
        )
    reason_code = None
    notice = "已完成本轮查询；请以卡片中的状态和记录为准。可以重新提问重试。"
    if repeated_plan:
        reason_code = "REPEATED_LOOKUP"
        notice = "本次查询已结束，老师再次请求查询已被拒绝。请查看卡片，或重新提问。"
    elif second.status is not GatewayStatus.OK:
        reason_code = "EXPLANATION_FAILED"
        notice = "查询已结束，老师的解释暂不可用。请查看本地结果，或重新提问。"
    elif not valid:
        reason_code = "EXPLANATION_REJECTED"
    elif any(result.status != "OK" for result in results):
        reason_code = "TOOL_RESULT_NOT_OK"
    if reason_code:
        explanation = _local_final(request, results, notice=notice)
    else:
        explanation = {
            **explanation,
            "action": None,
            "followup_question": None,
            "phase_suggestion": None,
            "source_refs": [],
            "evidence_refs": [],
        }
    # Every model-derived reference is discarded. The stored source list is local too.
    explanation["source_refs"] = sources[:8]
    result = second.model_copy(
        update={
            "status": GatewayStatus.OK,
            "error": None,
            "output": explanation,
            "usage": usage,
        }
    )
    return _record_lookup(
        result,
        run_id,
        results,
        reply_source="LOCAL" if reason_code else "MODEL",
        reason_code=reason_code,
        explanation=second,
    ), cards
