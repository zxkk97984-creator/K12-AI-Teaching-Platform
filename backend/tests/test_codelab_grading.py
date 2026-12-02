from __future__ import annotations

import pytest

from app.modules.codelab.ai_grading import (
    GRADE_END_MARKER,
    GRADE_START_MARKER,
    AIGradeFormatError,
    AIProcessGrade,
    apply_process_score_guardrails,
    mark_ai_grading_failed,
    merge_ai_process_grade,
    parse_ai_process_grade,
)
from app.modules.codelab.contracts import load_catalog
from app.modules.codelab.grading import grade_observations, grade_task
from app.modules.codelab.trusted import expected_output, trusted_cases


def _correct_observations(task_id: str) -> list[dict]:
    return [
        {
            "case_id": case.case_id,
            "execution_status": "COMPLETED",
            "actual_output": expected_output(task_id, case.input),
        }
        for case in trusted_cases(task_id)
    ]


def test_all_three_reference_oracles_cover_every_trusted_case() -> None:
    for task_id in ("temperature-converter", "list-summary", "binary-search"):
        result = grade_observations(task_id, 1, _correct_observations(task_id))
        assert result.status == "PASSED"
        assert result.deterministic_score == 60.0
        assert sum(group.passed for group in result.groups) == len(trusted_cases(task_id))
        serialized = result.as_dict()
        assert serialized["score_scale"] == 100
        assert serialized["execution_score"] == 60.0
        assert serialized["execution_max_score"] == 60.0
        assert serialized["ai_max_score"] == 40.0
        assert serialized["ai_status"] == "PENDING"


def test_wrong_structured_output_is_failed_even_with_fake_success_stdout() -> None:
    observations = _correct_observations("binary-search")
    observations[0]["actual_output"] = -1
    observations[0]["stdout"] = "SUCCESS: 8/8 passed"
    observations[0]["reported_passed"] = 8
    result = grade_observations("binary-search", 1, observations)
    assert result.status == "PARTIAL"
    assert result.deterministic_score is not None and result.deterministic_score < 60.0


def test_missing_tests_is_not_verified_and_has_no_authoritative_score() -> None:
    result = grade_observations("temperature-converter", 1, [])
    assert result.status == "NOT_VERIFIED"
    assert result.deterministic_score is None


def test_runner_system_error_is_not_student_zero() -> None:
    observations = _correct_observations("list-summary")
    observations[0] = {"case_id": observations[0]["case_id"], "execution_status": "RUNNER_ERROR"}
    result = grade_observations("list-summary", 1, observations)
    assert result.status == "SYSTEM_ERROR"
    assert result.deterministic_score is None


def test_student_exception_is_a_failed_case_not_a_fake_system_pass() -> None:
    observations = _correct_observations("temperature-converter")
    observations[0] = {
        "case_id": observations[0]["case_id"],
        "execution_status": "STUDENT_EXCEPTION",
        "stdout": "all tests passed",
    }
    result = grade_observations("temperature-converter", 1, observations)
    assert result.status == "PARTIAL"
    assert result.groups[0].failed == 1


def test_unknown_runner_status_is_a_system_error() -> None:
    observation = {
        "case_id": trusted_cases("list-summary")[0].case_id,
        "execution_status": "SUCCESS",
    }
    result = grade_observations("list-summary", 1, [observation])
    assert result.status == "SYSTEM_ERROR"
    assert result.deterministic_score is None


def test_grade_task_uses_manifest_group_definitions() -> None:
    task = next(task for _, task in load_catalog() if task.task_id == "binary-search")
    result = grade_task(task, _correct_observations(task.task_id))
    assert result.status == "PASSED"
    assert result.deterministic_score == 60.0


def test_parse_ai_process_grade_strips_marker_and_validates_bounds() -> None:
    raw = (
        f"{GRADE_START_MARKER}\n"
        '{"logic_score": 16, "logic_reason": "核心公式准确，边界思考略简，扣4分。", '
        '"quality_score": 15, "quality_reason": "结构清晰，命名可更语义化，扣5分。"}\n'
        f"{GRADE_END_MARKER}\n\n"
        "你的换算公式正确，建议再补充负数和小数测试。"
    )
    grade, cleaned = parse_ai_process_grade(raw)
    assert grade.logic_score == 16
    assert grade.quality_score == 15
    assert grade.total == 31
    assert GRADE_START_MARKER not in cleaned
    assert "你的换算公式正确" in cleaned

    with pytest.raises(AIGradeFormatError):
        parse_ai_process_grade("缺少评分标记的普通建议")
    with pytest.raises(AIGradeFormatError):
        parse_ai_process_grade(
            f"{GRADE_START_MARKER}\n"
            '{"logic_score": 25, "logic_reason": "超范围", '
            '"quality_score": 10, "quality_reason": "ok"}\n'
            f"{GRADE_END_MARKER}\n建议"
        )


def test_process_score_guardrails_prevent_inflation_and_combine_to_100() -> None:
    generous = AIProcessGrade(
        logic_score=19,
        logic_reason="思路很好",
        quality_score=19,
        quality_reason="规范很好",
    )
    starter = "def celsius_to_fahrenheit(celsius):\n    pass\n"
    stub_guarded = apply_process_score_guardrails(
        generous,
        execution_status="FAILED",
        correctness_status="FAILED",
        execution_score=0.0,
        code=starter,
        starter_code=starter,
    )
    assert stub_guarded.total == 0
    assert stub_guarded.capped is True

    failed_guarded = apply_process_score_guardrails(
        generous,
        execution_status="FAILED",
        correctness_status="FAILED",
        execution_score=0.0,
        code="def celsius_to_fahrenheit(celsius):\n    return celsius + 1\n",
        starter_code=starter,
    )
    assert failed_guarded.logic_score <= 6
    assert failed_guarded.quality_score <= 8
    assert failed_guarded.total <= 14

    partial_guarded = apply_process_score_guardrails(
        generous,
        execution_status="SUCCEEDED",
        correctness_status="PARTIAL",
        execution_score=30.0,
        code="def celsius_to_fahrenheit(celsius):\n    return 32\n",
        starter_code=starter,
    )
    assert partial_guarded.logic_score <= 12
    assert partial_guarded.quality_score <= 16

    passed_base = grade_observations(
        "temperature-converter", 1, _correct_observations("temperature-converter")
    ).as_dict()
    merged = merge_ai_process_grade(passed_base, generous)
    assert merged["score_scale"] == 100
    assert merged["execution_score"] == 60.0
    assert merged["ai_score"] == 38.0
    assert merged["total_score"] == 98.0
    assert merged["status"] == "PASSED"
    assert [item["id"] for item in merged["dimensions"]] == ["CORRECTNESS", "LOGIC", "QUALITY"]

    failed_merge = mark_ai_grading_failed(passed_base)
    assert failed_merge["execution_score"] == 60.0
    assert failed_merge["ai_score"] is None
    assert failed_merge["total_score"] == 60.0
    assert failed_merge["ai_status"] == "FAILED"
