"""Hybrid 60 + 40 CodeLab AI process grading and advice service.

Sandbox execution determines the objective 0-60 passing floor and the
authoritative PASSED/PARTIAL/FAILED correctness verdict. This module evaluates
the remaining 0-40 strict process score (20 logic/boundary + 20 code quality)
and produces targeted improvement advice via the frozen CODE_FEEDBACK contract.
"""

from __future__ import annotations

import ast
import copy
import json
import re
from dataclasses import dataclass
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.knodo import GatewayStatus
from app.integrations.knodo.operations import Operation
from app.modules.codelab.feedback import (
    FeedbackSnapshotError,
    TutorFeedback,
    build_feedback_request,
    build_run_snapshot,
    validate_feedback,
)
from app.modules.codelab.grading import (
    AI_LOGIC_MAX_SCORE,
    AI_PROCESS_MAX_SCORE,
    AI_QUALITY_MAX_SCORE,
    EXECUTION_MAX_SCORE,
    GRADING_SCHEMA_VERSION_V1,
    GRADING_SCHEMA_VERSION_V2,
    TOTAL_SCORE_SCALE,
    GradingResult,
    GroupResult,
)
from app.modules.codelab.models import CodeRun, CodeTaskRevision
from app.modules.codelab.trusted import trusted_cases

GRADE_START_MARKER = "<!--K12_CODE_GRADE_START-->"
GRADE_END_MARKER = "<!--K12_CODE_GRADE_END-->"
FEEDBACK_FACTS_VERSION = "hybrid-grade-v2"

_MARKER_RE = re.compile(
    re.escape(GRADE_START_MARKER) + r"\s*(.*?)\s*" + re.escape(GRADE_END_MARKER),
    re.DOTALL,
)
_FENCE_RE = re.compile(r"^```(?:json)?\s*(.*?)\s*```$", re.DOTALL | re.IGNORECASE)
_VALID_EXECUTION_STATUSES = {"SUCCEEDED", "FAILED", "TIMEOUT", "OUTPUT_LIMIT"}


class AIGradeFormatError(ValueError):
    """Raised when AI output does not contain a valid strict process grade."""


@dataclass(frozen=True)
class AIProcessGrade:
    logic_score: int
    logic_reason: str
    quality_score: int
    quality_reason: str
    capped: bool = False

    @property
    def total(self) -> int:
        return self.logic_score + self.quality_score


def _is_stub_stmt(node: ast.stmt) -> bool:
    if isinstance(node, ast.Pass):
        return True
    if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant):
        return node.value.value is Ellipsis or isinstance(node.value.value, str)
    if isinstance(node, ast.Return):
        return node.value is None or (
            isinstance(node.value, ast.Constant) and node.value.value is None
        )
    return False


def is_empty_or_stub_code(code: str, starter_code: str | None = None) -> bool:
    """Return True when the submission has no real implementation beyond a stub."""
    stripped = code.strip()
    if not stripped:
        return True
    if starter_code is not None and stripped == starter_code.strip():
        return True
    try:
        tree = ast.parse(stripped)
    except SyntaxError:
        return False
    if not tree.body:
        return True
    for stmt in tree.body:
        if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
            if any(not _is_stub_stmt(inner) for inner in stmt.body):
                return False
        elif not _is_stub_stmt(stmt):
            return False
    return True


def _require_score(raw: dict[str, Any], key: str, max_score: int) -> int:
    value = raw.get(key)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise AIGradeFormatError(f"{key} must be an integer between 0 and {max_score}")
    if isinstance(value, float):
        if not value.is_integer():
            raise AIGradeFormatError(f"{key} must be an integer between 0 and {max_score}")
        value = int(value)
    if not 0 <= value <= max_score:
        raise AIGradeFormatError(f"{key} out of range: {value}")
    return value


def _require_reason(raw: dict[str, Any], key: str) -> str:
    value = raw.get(key)
    if not isinstance(value, str) or not value.strip():
        raise AIGradeFormatError(f"{key} must be a non-empty string")
    return " ".join(value.strip().split())[:300]


def parse_ai_process_grade(message_markdown: str) -> tuple[AIProcessGrade, str]:
    """Extract and validate the delimited JSON grade block and clean advice."""
    match = _MARKER_RE.search(message_markdown or "")
    if match is None:
        raise AIGradeFormatError("missing K12_CODE_GRADE block")
    raw_block = match.group(1).strip()
    fenced = _FENCE_RE.match(raw_block)
    if fenced is not None:
        raw_block = fenced.group(1).strip()
    try:
        parsed = json.loads(raw_block)
    except json.JSONDecodeError as exc:
        raise AIGradeFormatError("invalid JSON in K12_CODE_GRADE block") from exc
    if not isinstance(parsed, dict):
        raise AIGradeFormatError("K12_CODE_GRADE payload must be a JSON object")
    logic_score = _require_score(parsed, "logic_score", int(AI_LOGIC_MAX_SCORE))
    quality_score = _require_score(parsed, "quality_score", int(AI_QUALITY_MAX_SCORE))
    logic_reason = _require_reason(parsed, "logic_reason")
    quality_reason = _require_reason(parsed, "quality_reason")
    cleaned = (message_markdown[: match.start()] + "\n" + message_markdown[match.end() :]).strip()
    if not cleaned:
        raise AIGradeFormatError("missing student-facing advice after grade block")
    return (
        AIProcessGrade(
            logic_score=logic_score,
            logic_reason=logic_reason,
            quality_score=quality_score,
            quality_reason=quality_reason,
        ),
        cleaned,
    )


def apply_process_score_guardrails(
    raw: AIProcessGrade,
    *,
    execution_status: str,
    correctness_status: str,
    execution_score: float,
    code: str,
    starter_code: str | None = None,
) -> AIProcessGrade:
    """Apply deterministic anti-inflation caps on top of AI process scores."""
    logic = max(0, min(int(AI_LOGIC_MAX_SCORE), raw.logic_score))
    quality = max(0, min(int(AI_QUALITY_MAX_SCORE), raw.quality_score))
    logic_reason = raw.logic_reason
    quality_reason = raw.quality_reason
    capped = False

    if execution_score <= 0 and is_empty_or_stub_code(code, starter_code):
        return AIProcessGrade(
            logic_score=0,
            logic_reason="代码尚未包含有效实现，逻辑与边界过程分计 0 分。",
            quality_score=0,
            quality_reason="代码尚未包含有效实现，代码规范过程分计 0 分。",
            capped=raw.total > 0,
        )

    if (
        execution_score <= 0
        or correctness_status == "FAILED"
        or execution_status in {"FAILED", "TIMEOUT", "OUTPUT_LIMIT"}
    ):
        if logic > 6:
            logic = 6
            capped = True
        if quality > 8:
            quality = 8
            capped = True
    elif correctness_status == "PARTIAL" or execution_score < EXECUTION_MAX_SCORE:
        if logic > 12:
            logic = 12
            capped = True
        if quality > 16:
            quality = 16
            capped = True

    return AIProcessGrade(
        logic_score=logic,
        logic_reason=logic_reason,
        quality_score=quality,
        quality_reason=quality_reason,
        capped=capped,
    )


def execution_score_from_grading(grading: dict[str, Any] | None) -> float | None:
    """Read the 0-60 sandbox execution score from a persisted grading dict."""
    if not isinstance(grading, dict):
        return None
    raw = grading.get("execution_score")
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        return round(float(raw), 1)
    if grading.get("schema_version") == GRADING_SCHEMA_VERSION_V1:
        legacy = grading.get("deterministic_score")
        if isinstance(legacy, (int, float)) and not isinstance(legacy, bool):
            return round(float(legacy) * EXECUTION_MAX_SCORE / 70.0, 1)
    return None


def score_scale_from_grading(grading: dict[str, Any] | None) -> int:
    if isinstance(grading, dict):
        scale = grading.get("score_scale")
        if isinstance(scale, int) and not isinstance(scale, bool) and scale > 0:
            return scale
        if grading.get("schema_version") == GRADING_SCHEMA_VERSION_V1:
            return 70
    return TOTAL_SCORE_SCALE


def merge_ai_process_grade(
    base_grading: dict[str, Any], process_grade: AIProcessGrade
) -> dict[str, Any]:
    """Combine sandbox 0-60 execution score with strict 0-40 AI process score."""
    merged = copy.deepcopy(base_grading)
    execution_score = execution_score_from_grading(merged)
    if execution_score is None:
        raise FeedbackSnapshotError("missing sandbox execution score")
    passed_cases = merged.get("passed_cases")
    total_cases = merged.get("total_cases")
    if (passed_cases is None or total_cases is None) and isinstance(merged.get("groups"), list):
        total_cases = sum(
            int(item.get("passed", 0)) + int(item.get("failed", 0)) + int(item.get("errors", 0))
            for item in merged["groups"]
            if isinstance(item, dict)
        )
        passed_cases = sum(
            int(item.get("passed", 0)) for item in merged["groups"] if isinstance(item, dict)
        )
    ai_total = float(process_grade.total)
    total_score = round(min(float(TOTAL_SCORE_SCALE), execution_score + ai_total), 1)
    merged["schema_version"] = GRADING_SCHEMA_VERSION_V2
    merged["grading_mode"] = "HYBRID_60_40"
    merged["execution_score"] = execution_score
    merged["execution_max_score"] = EXECUTION_MAX_SCORE
    merged["ai_score"] = ai_total
    merged["ai_max_score"] = AI_PROCESS_MAX_SCORE
    merged["total_score"] = total_score
    merged["deterministic_score"] = total_score
    merged["score_scale"] = TOTAL_SCORE_SCALE
    merged["passed_cases"] = passed_cases
    merged["total_cases"] = total_cases
    merged["ai_status"] = "READY"
    merged["dimensions"] = [
        {
            "id": "CORRECTNESS",
            "name": "功能正确性（沙箱实测）",
            "source": "RUNNER",
            "score": execution_score,
            "max_score": EXECUTION_MAX_SCORE,
            "detail": (
                f"通过 {passed_cases} / {total_cases} 个测试用例"
                if isinstance(passed_cases, int)
                and isinstance(total_cases, int)
                and total_cases > 0
                else "已完成沙箱运行判定"
            ),
        },
        {
            "id": "LOGIC",
            "name": "逻辑与边界健壮性",
            "source": "AI",
            "score": float(process_grade.logic_score),
            "max_score": AI_LOGIC_MAX_SCORE,
            "detail": process_grade.logic_reason,
        },
        {
            "id": "QUALITY",
            "name": "代码规范与可读性",
            "source": "AI",
            "score": float(process_grade.quality_score),
            "max_score": AI_QUALITY_MAX_SCORE,
            "detail": process_grade.quality_reason,
        },
    ]
    return merged


def mark_ai_grading_failed(base_grading: dict[str, Any]) -> dict[str, Any]:
    """Preserve sandbox 0-60 score when AI process grading fails or times out."""
    updated = copy.deepcopy(base_grading)
    execution_score = execution_score_from_grading(updated)
    updated["schema_version"] = GRADING_SCHEMA_VERSION_V2
    updated["grading_mode"] = "HYBRID_60_40"
    updated["execution_score"] = execution_score
    updated["execution_max_score"] = EXECUTION_MAX_SCORE
    updated["ai_score"] = None
    updated["ai_max_score"] = AI_PROCESS_MAX_SCORE
    updated["total_score"] = execution_score
    updated["deterministic_score"] = execution_score
    updated["score_scale"] = TOTAL_SCORE_SCALE
    updated["ai_status"] = "FAILED"
    return updated


def fixture_process_grade(
    *,
    execution_status: str,
    correctness_status: str,
    execution_score: float,
    code: str,
    starter_code: str | None = None,
) -> tuple[AIProcessGrade, str]:
    """Offline deterministic process grade for fixture/test mode."""
    if execution_score >= EXECUTION_MAX_SCORE and correctness_status == "PASSED":
        raw = AIProcessGrade(
            logic_score=16,
            logic_reason="核心逻辑清晰且通过全部用例，可进一步补充极端边界检查。",
            quality_score=16,
            quality_reason="结构简洁、命名基本清晰，仍有少量可读性与注释优化空间。",
        )
        summary = (
            "代码已通过全部沙箱测试用例（功能分 60 / 60）。"
            "整体实现直接明了，建议进一步核对极端边界输入与函数可读性，争取过程分更接近满分。"
        )
    elif correctness_status == "PARTIAL" or execution_score > 0:
        raw = AIProcessGrade(
            logic_score=10,
            logic_reason="核心思路部分成立，但仍存在未覆盖的边界条件导致部分用例失败。",
            quality_score=12,
            quality_reason="代码基本可读，建议在排查逻辑分叉时顺带简化表达式与变量命名。",
        )
        summary = (
            "代码通过了部分沙箱用例，说明基本思路已起步，但仍有边界或分支条件未覆盖。"
            "建议结合公开示例与极值输入逐步手算排查，再重新提交判题。"
        )
    else:
        raw = AIProcessGrade(
            logic_score=4,
            logic_reason="当前实现未通过测试用例，需要重新梳理题意与核心计算步骤。",
            quality_score=6,
            quality_reason="先确保函数能正常返回符合类型要求的输出，再优化结构与命名。",
        )
        summary = (
            "当前代码尚未跑通测试用例（功能分 0 / 60）。"
            "建议先用「运行示例」对照函数签名和返回类型逐行排查报错或逻辑偏差。"
        )
    guarded = apply_process_score_guardrails(
        raw,
        execution_status=execution_status,
        correctness_status=correctness_status,
        execution_score=execution_score,
        code=code,
        starter_code=starter_code,
    )
    return guarded, summary


def build_code_grade_request(
    *,
    run: CodeRun,
    task: CodeTaskRevision,
    learner_stage: str | None = None,
    execution_score: float | None = None,
    passed_cases: int | None = None,
    total_cases: int | None = None,
    retry_hint: str = "",
) -> dict[str, Any]:
    """Build a schema-valid CODE_FEEDBACK request for strict 40-point process grading."""
    binding = task.chapter_binding if isinstance(task.chapter_binding, dict) else {}
    stage = (
        learner_stage
        if learner_stage in {"PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR", "SENIOR"}
        else binding.get("stage")
    )
    if stage not in {"PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR", "SENIOR"}:
        stage = "JUNIOR"
    objectives = [
        value
        for value in binding.get("knowledge_point_slugs", [])
        if isinstance(value, str) and value
    ][:12]
    if not objectives:
        objectives = [f"{task.task_id}-code"]
    chapter_slug = str(binding.get("chapter_slug") or task.task_id)[:160]
    curriculum_revision = f"codelab:{task.task_id}:{task.revision}"[:160]

    examples_text = json.dumps(getattr(task, "examples", None) or [], ensure_ascii=False)[:1800]
    entrypoint = getattr(task, "entrypoint", "")
    task_context = (
        f"题目：{task.title}\n"
        f"{f'函数入口：{entrypoint}' + chr(10) if entrypoint else ''}"
        f"题目要求：{task.description}\n"
        f"公开示例：{examples_text}"
    )[:8000]

    score_note = (
        f"本次服务端沙箱实测得分：{execution_score:g} / 60"
        if execution_score is not None
        else "本次服务端沙箱实测结果见 code_feedback_facts"
    )
    cases_note = (
        f"（通过 {passed_cases} / {total_cases} 个隐藏测试用例）"
        if isinstance(passed_cases, int) and isinstance(total_cases, int) and total_cases > 0
        else ""
    )
    student_prompt = (
        f"{score_note}{cases_note}。"
        "请你作为严格的编程阅卷老师，基于题目要求、学生代码与沙箱实测结果，"
        "给出 40 分的过程分评定（逻辑与边界健壮性 0-20 分 + 代码规范与可读性 0-20 分）"
        "和针对性改进建议。不要只因跑通就随手给接近满分，未拿满分必须说明具体扣分依据。"
    )
    if retry_hint:
        student_prompt = f"{student_prompt}\n{retry_hint}"

    return {
        "schema_version": "k12.teaching.request.v1",
        "request_id": f"codelab-feedback-{run.id}",
        "lesson_session_id": f"codelab-{run.id}",
        "base_revision": 0,
        "curriculum_revision": curriculum_revision,
        "policy_revision": "codelab-hybrid-grade-v2",
        "operation": Operation.CODE_FEEDBACK.value,
        "event": "CODE_RUN_COMPLETED",
        "current_phase": "PRACTICE",
        "learner": {"stage": stage, "grade": None, "preferred_style": "CODE"},
        "chapter": {
            "id": chapter_slug,
            "title": task.title[:250],
            "objective_ids": objectives,
        },
        "knowledge_context": [
            {
                "source_id": f"codelab-task:{task.task_id}",
                "revision": str(task.revision),
                "locator": "task.description",
                "text": task_context or "编程任务代码评阅",
            }
        ],
        "evidence": [],
        "allowed_actions": [],
        "allowed_resource_ids": [],
        "allowed_animation_ids": [],
        "allowed_code_task_ids": [task.task_id],
        "allowed_phase_suggestions": ["PRACTICE", "REFLECT"],
        "limits": {
            "max_quiz_questions": 0,
            "allowed_difficulties": ["EASY"],
            "max_reply_chars": 2400,
        },
        "student_input": student_prompt,
        "code_feedback_facts": None,
    }


def validation_context_for_request(request: dict[str, Any]) -> dict[str, Any]:
    return {
        **request,
        "allowed_source_ids": [
            item["source_id"]
            for item in request.get("knowledge_context", [])
            if isinstance(item, dict) and isinstance(item.get("source_id"), str)
        ],
        "allowed_evidence_ids": [],
    }


def snapshot_for_run(
    *,
    run: CodeRun,
    task: CodeTaskRevision,
    owner_id: str,
    raw_observations: list[dict[str, Any]] | None = None,
):
    """Build an immutable CodeRunSnapshot for AI process grading from persisted state."""
    result_payload = run.result if isinstance(run.result, dict) else {}
    observations = (
        raw_observations if raw_observations is not None else result_payload.get("observations")
    )
    if not isinstance(observations, list) or not observations:
        raise FeedbackSnapshotError("deterministic runner observations are unavailable")
    if run.purpose != "GRADE":
        raise FeedbackSnapshotError("AI feedback requires a graded submission")
    saved = result_payload.get("grading")
    if (
        not isinstance(saved, dict)
        or saved.get("schema_version") not in {GRADING_SCHEMA_VERSION_V1, GRADING_SCHEMA_VERSION_V2}
        or saved.get("task_id") != task.task_id
        or saved.get("task_revision") != task.revision
        or saved.get("status") not in {"PASSED", "PARTIAL", "FAILED"}
        or saved.get("status") != run.correctness_status
        or not isinstance(saved.get("groups"), list)
    ):
        raise FeedbackSnapshotError("persisted grade does not match this run")

    execution_score = execution_score_from_grading(saved)
    if execution_score is None:
        raise FeedbackSnapshotError("persisted execution score is missing")

    if saved.get("schema_version") == GRADING_SCHEMA_VERSION_V1:
        if saved.get("deterministic_score") != run.deterministic_score:
            raise FeedbackSnapshotError("persisted grade does not match this run")
    else:
        persisted_total = saved.get("total_score")
        if (
            persisted_total != run.deterministic_score
            and execution_score != run.deterministic_score
        ):
            raise FeedbackSnapshotError("persisted grade does not match this run")

    try:
        groups = tuple(
            GroupResult(
                group_id=item["id"],
                dimension=item["dimension"],
                max_score=float(item["max_score"]),
                passed=int(item["passed"]),
                failed=int(item["failed"]),
                errors=int(item["errors"]),
                score=float(item["score"]) if item["score"] is not None else None,
            )
            for item in saved["groups"]
        )
    except (KeyError, TypeError, ValueError) as caught:
        raise FeedbackSnapshotError("persisted grade groups are invalid") from caught
    if any(
        group.dimension not in {"F", "R"} or min(group.passed, group.failed, group.errors) < 0
        for group in groups
    ):
        raise FeedbackSnapshotError("persisted grade groups are invalid")

    grade = GradingResult(
        task_id=task.task_id,
        task_revision=task.revision,
        status=saved["status"],
        deterministic_tests_available=True,
        deterministic_score=execution_score,
        groups=groups,
    )
    first_case = trusted_cases(task.task_id)[0]
    from runner.host.runner import ContainerResult, RunRequest

    request = RunRequest.from_payload(
        {
            "case_id": first_case.case_id,
            "task_id": task.task_id,
            "task_revision": task.revision,
            "entrypoint": task.entrypoint,
            "input": first_case.input,
            "student_code": run.code,
            "owner_id": owner_id,
            "lease_id": str(run.id),
        }
    )
    execution_status = {
        "SUCCEEDED": "COMPLETED",
        "FAILED": "STUDENT_EXCEPTION",
        "TIMEOUT": "TIMEOUT",
        "OUTPUT_LIMIT": "OUTPUT_LIMIT",
        "SYSTEM_ERROR": "RUNNER_ERROR",
    }.get(run.execution_status, "RUNNER_ERROR")
    stdout = "\n".join(
        str(item.get("stdout") or item.get("student_stdout") or "")[:1000]
        for item in observations
        if isinstance(item, dict) and (item.get("stdout") or item.get("student_stdout"))
    )[:3000]
    stderr = "\n".join(
        str(item.get("stderr") or item.get("student_stderr") or item.get("error") or "")[:1000]
        for item in observations
        if isinstance(item, dict)
        and (item.get("stderr") or item.get("student_stderr") or item.get("error"))
    )[:3000]
    result = ContainerResult(
        case_id=first_case.case_id,
        execution_status=execution_status,
        student_stdout=stdout,
        student_stderr=stderr,
        code_sha256=run.code_sha256,
        system_error=("runner/system failure" if execution_status == "RUNNER_ERROR" else None),
    )
    return build_run_snapshot(
        owner_id=owner_id,
        run_id=str(run.id),
        request=request,
        result=result,
        grade=grade,
    )


def _apply_failed_state(
    run: CodeRun,
    *,
    source: str | None,
    reason_code: str,
    summary: str,
) -> None:
    if isinstance(run.result, dict) and isinstance(run.result.get("grading"), dict):
        next_result = copy.deepcopy(run.result)
        failed_grading = mark_ai_grading_failed(next_result["grading"])
        next_result["grading"] = failed_grading
        run.result = next_result
        if failed_grading.get("execution_score") is not None:
            run.deterministic_score = float(failed_grading["execution_score"])
    run.feedback_status = "FAILED"
    payload: dict[str, Any] = {
        "status": "FAILED",
        "reason_code": reason_code,
        "run_id": str(run.id),
        "code_hash": run.code_sha256,
        "summary": summary,
        "references": [],
    }
    if source:
        payload["source"] = source
    run.feedback = payload


async def evaluate_code_run_with_ai(
    db: AsyncSession,
    *,
    settings: Any,
    gateway: Any,
    run: CodeRun,
    task: CodeTaskRevision,
    owner_id: str,
    learner_stage: str | None = None,
    raw_observations: list[dict[str, Any]] | None = None,
) -> tuple[bool, str | None, bool]:
    """Run strict 40-point AI process grading and merge into ``run``.

    Returns ``(succeeded, reason_code, is_fixture)``. Caller commits ``db``.
    """
    if run.purpose != "GRADE" or run.execution_status not in _VALID_EXECUTION_STATUSES:
        return False, "TRUSTED_RESULT_UNAVAILABLE", settings.gateway_mode == "fixture"
    if not isinstance(run.result, dict) or not isinstance(run.result.get("grading"), dict):
        return False, "TRUSTED_RESULT_UNAVAILABLE", settings.gateway_mode == "fixture"

    base_grading = run.result["grading"]
    execution_score = execution_score_from_grading(base_grading)
    if execution_score is None:
        return False, "TRUSTED_RESULT_UNAVAILABLE", settings.gateway_mode == "fixture"

    if settings.gateway_mode not in {"fixture", "knodo", "local"}:
        run.feedback_status = "UNAVAILABLE"
        return False, "AI_DISABLED", False

    if settings.gateway_mode == "fixture":
        process_grade, summary = fixture_process_grade(
            execution_status=run.execution_status,
            correctness_status=run.correctness_status,
            execution_score=execution_score,
            code=run.code,
            starter_code=getattr(task, "starter_code", None),
        )
        merged = merge_ai_process_grade(base_grading, process_grade)
        next_result = copy.deepcopy(run.result)
        next_result["grading"] = merged
        run.result = next_result
        run.deterministic_score = float(merged["total_score"])
        run.feedback_status = "READY"
        run.feedback = {
            "status": "READY",
            "source": "FIXTURE",
            "facts_version": FEEDBACK_FACTS_VERSION,
            "run_id": str(run.id),
            "code_hash": run.code_sha256,
            "summary": summary,
            "references": [],
        }
        return True, None, True

    try:
        snapshot = snapshot_for_run(
            run=run,
            task=task,
            owner_id=owner_id,
            raw_observations=raw_observations,
        )
    except (FeedbackSnapshotError, KeyError, TypeError, ValueError):
        run.feedback_status = "UNAVAILABLE"
        run.feedback = {
            "status": "UNAVAILABLE",
            "run_id": str(run.id),
            "code_hash": run.code_sha256,
            "summary": "这次运行缺少可供 AI 参考的沙箱结果。",
            "references": [],
        }
        return False, "DETERMINISTIC_RESULT_UNAVAILABLE", False

    from app.modules.ai.service import target_arguments
    from app.modules.teaching.validation import validate_assistant_output

    last_reason = "LOCAL_FEEDBACK_UNAVAILABLE"
    last_source = "LOCAL" if settings.gateway_mode == "local" else "KNODO"
    retry_hint = ""

    for attempt in range(2):
        base_request = build_code_grade_request(
            run=run,
            task=task,
            learner_stage=learner_stage,
            execution_score=execution_score,
            passed_cases=snapshot.passed_cases,
            total_cases=snapshot.total_cases,
            retry_hint=retry_hint,
        )
        if attempt == 1:
            base_request["request_id"] = f"codelab-feedback-{run.id}-retry"
        try:
            payload = build_feedback_request(
                base_request,
                snapshot,
                authenticated_owner_id=owner_id,
            )
        except (FeedbackSnapshotError, KeyError, TypeError, ValueError):
            _apply_failed_state(
                run,
                source=last_source,
                reason_code="DETERMINISTIC_RESULT_UNAVAILABLE",
                summary="这次运行缺少可供 AI 参考的沙箱结果。",
            )
            return False, "DETERMINISTIC_RESULT_UNAVAILABLE", False

        target_options = await target_arguments(
            db, Operation.CODE_FEEDBACK, payload, require_route=settings.gateway_mode == "knodo"
        )
        await db.commit()
        feedback_provider = getattr(target_options.get("target"), "provider", "KNODO")
        feedback_source = "LOCAL" if feedback_provider == "LOCAL" else "KNODO"
        last_source = feedback_source
        unavailable_code = (
            "LOCAL_FEEDBACK_UNAVAILABLE"
            if feedback_source == "LOCAL"
            else "KNODO_FEEDBACK_UNAVAILABLE"
        )

        outcome = await gateway.invoke(
            Operation.CODE_FEEDBACK,
            payload,
            **target_options,
            timeout_seconds=settings.gateway_timeout_seconds,
        )
        if outcome.status != GatewayStatus.OK or outcome.output is None:
            last_reason = (
                outcome.error.reason_code if outcome.error is not None else unavailable_code
            )
            break

        message = str(outcome.output.get("message_markdown", "")).strip()
        problems = validate_assistant_output(
            operation=Operation.CODE_FEEDBACK,
            payload=outcome.output,
            context=validation_context_for_request(base_request),
            fixture_allowance=None,
        )
        if problems or not message:
            last_reason = problems[0] if problems else "FEEDBACK_CONTENT_INVALID"
            break

        try:
            raw_grade, clean_summary = parse_ai_process_grade(message)
        except AIGradeFormatError:
            last_reason = "AI_GRADE_FORMAT_INVALID"
            if attempt == 0:
                retry_hint = (
                    "上一次回复缺少合法的评分定界块。"
                    f"请务必在正文最开头输出 {GRADE_START_MARKER} 和 {GRADE_END_MARKER} "
                    "包裹的 JSON 对象，包含整数 logic_score(0-20)、logic_reason、"
                    "quality_score(0-20)、quality_reason，随后换行写中文改进建议。"
                )
                continue
            break

        guarded = apply_process_score_guardrails(
            raw_grade,
            execution_status=run.execution_status,
            correctness_status=run.correctness_status,
            execution_score=execution_score,
            code=run.code,
            starter_code=getattr(task, "starter_code", None),
        )
        try:
            feedback = TutorFeedback(
                status="READY",
                run_id=str(run.id),
                code_hash=run.code_sha256,
                summary=clean_summary,
                references=[],
            )
            validate_feedback(feedback.model_dump(mode="json"), snapshot)
        except (FeedbackSnapshotError, ValueError, TypeError):
            last_reason = "FEEDBACK_CONTENT_INVALID"
            break

        merged = merge_ai_process_grade(base_grading, guarded)
        next_result = copy.deepcopy(run.result)
        next_result["grading"] = merged
        run.result = next_result
        run.deterministic_score = float(merged["total_score"])
        run.feedback_status = "READY"
        run.feedback = {
            **feedback.model_dump(mode="json"),
            "source": feedback_source,
            "facts_version": FEEDBACK_FACTS_VERSION,
        }
        return True, None, False

    _apply_failed_state(
        run,
        source=last_source,
        reason_code=last_reason,
        summary="AI 过程评阅暂时未完成，已保留沙箱实测得分，请点击「重试 AI 过程评阅」。",
    )
    return False, last_reason, False
