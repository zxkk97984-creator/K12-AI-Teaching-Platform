from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass
from typing import Any, Literal

from app.modules.codelab.contracts import TaskDefinition
from app.modules.codelab.trusted import expected_output, trusted_cases

ExecutionStatus = Literal[
    "COMPLETED",
    "STUDENT_EXCEPTION",
    "INVALID_JSON",
    "TIMEOUT",
    "OUTPUT_LIMIT",
    "RUNNER_ERROR",
    "NOT_RUN",
    "NO_TESTS",
]
GradeStatus = Literal["PASSED", "PARTIAL", "FAILED", "NOT_VERIFIED", "SYSTEM_ERROR"]
EXECUTION_MAX_SCORE = 60.0
AI_LOGIC_MAX_SCORE = 20.0
AI_QUALITY_MAX_SCORE = 20.0
AI_PROCESS_MAX_SCORE = AI_LOGIC_MAX_SCORE + AI_QUALITY_MAX_SCORE
TOTAL_SCORE_SCALE = 100
GRADING_SCHEMA_VERSION_V1 = "k12.grading-result.v1"
GRADING_SCHEMA_VERSION_V2 = "k12.grading-result.v2"
_STUDENT_FAILURES = {"STUDENT_EXCEPTION", "INVALID_JSON", "TIMEOUT", "OUTPUT_LIMIT"}
_NON_VERIFIED = {"NOT_RUN", "NO_TESTS"}
_VALID_EXECUTION_STATUSES = {"COMPLETED", "RUNNER_ERROR", *_STUDENT_FAILURES, *_NON_VERIFIED}


@dataclass(frozen=True)
class GroupResult:
    group_id: str
    dimension: Literal["F", "R"]
    max_score: float
    passed: int
    failed: int
    errors: int
    score: float | None

    def as_dict(self) -> dict[str, Any]:
        return {
            "id": self.group_id,
            "dimension": self.dimension,
            "max_score": self.max_score,
            "passed": self.passed,
            "failed": self.failed,
            "errors": self.errors,
            "score": self.score,
        }


@dataclass(frozen=True)
class GradingResult:
    task_id: str
    task_revision: int
    status: GradeStatus
    deterministic_tests_available: bool
    deterministic_score: float | None
    groups: tuple[GroupResult, ...]
    errors: tuple[str, ...] = ()

    def as_dict(self) -> dict[str, Any]:
        total_cases = sum(group.passed + group.failed + group.errors for group in self.groups)
        passed_cases = sum(group.passed for group in self.groups)
        execution_score = self.deterministic_score
        dimensions: list[dict[str, Any]] = []
        if execution_score is not None:
            dimensions.append(
                {
                    "id": "CORRECTNESS",
                    "name": "功能正确性（沙箱实测）",
                    "source": "RUNNER",
                    "score": execution_score,
                    "max_score": EXECUTION_MAX_SCORE,
                    "detail": (
                        f"通过 {passed_cases} / {total_cases} 个测试用例"
                        if total_cases > 0
                        else "未执行测试用例"
                    ),
                }
            )
        return {
            "schema_version": GRADING_SCHEMA_VERSION_V2,
            "grading_mode": "HYBRID_60_40",
            "task_id": self.task_id,
            "task_revision": self.task_revision,
            "status": self.status,
            "deterministic_tests_available": self.deterministic_tests_available,
            "deterministic_score": execution_score,
            "execution_score": execution_score,
            "execution_max_score": EXECUTION_MAX_SCORE,
            "ai_score": None,
            "ai_max_score": AI_PROCESS_MAX_SCORE,
            "total_score": execution_score,
            "score_scale": TOTAL_SCORE_SCALE,
            "passed_cases": passed_cases if total_cases > 0 else None,
            "total_cases": total_cases if total_cases > 0 else None,
            "ai_status": (
                "PENDING" if self.status in {"PASSED", "PARTIAL", "FAILED"} else "UNAVAILABLE"
            ),
            "dimensions": dimensions,
            "groups": [group.as_dict() for group in self.groups],
            "errors": list(self.errors),
        }


def _same_json(expected: Any, actual: Any, *, tolerance: float = 1e-6) -> bool:
    if isinstance(expected, bool) or isinstance(actual, bool):
        return type(expected) is type(actual) and expected == actual
    if isinstance(expected, (int, float)) and isinstance(actual, (int, float)):
        return math.isfinite(float(actual)) and abs(float(expected) - float(actual)) <= tolerance
    if type(expected) is not type(actual):
        return False
    if isinstance(expected, dict):
        return expected.keys() == actual.keys() and all(
            _same_json(expected[key], actual[key], tolerance=tolerance) for key in expected
        )
    if isinstance(expected, list):
        return len(expected) == len(actual) and all(
            _same_json(left, right, tolerance=tolerance)
            for left, right in zip(expected, actual, strict=True)
        )
    return expected == actual


def _observation_map(
    observations: list[dict[str, Any]],
) -> tuple[dict[str, dict[str, Any]], list[str]]:
    mapped: dict[str, dict[str, Any]] = {}
    errors: list[str] = []
    for observation in observations:
        case_id = observation.get("case_id") if isinstance(observation, dict) else None
        if not isinstance(case_id, str) or not case_id:
            errors.append("runner observation is missing case_id")
            continue
        if case_id in mapped:
            errors.append(f"duplicate runner observation: {case_id}")
            continue
        mapped[case_id] = observation
    return mapped, errors


def grade_observations(
    task_id: str,
    task_revision: int,
    observations: list[dict[str, Any]],
    group_definitions: dict[str, tuple[Literal["F", "R"], float]] | None = None,
) -> GradingResult:
    """Grade runner observations using only trusted expected outputs.

    ``stdout``, ``reported_passed`` and other student-controlled fields are
    intentionally ignored. Runner/system faults do not become a student zero.
    """

    cases = trusted_cases(task_id)
    if not cases:
        return GradingResult(
            task_id, task_revision, "NOT_VERIFIED", False, None, (), ("no trusted tests",)
        )

    mapped, structural_errors = _observation_map(observations)
    known_case_ids = {case.case_id for case in cases}
    structural_errors.extend(
        f"unknown runner observation: {case_id}"
        for case_id in mapped
        if case_id not in known_case_ids
    )
    if structural_errors:
        return GradingResult(
            task_id,
            task_revision,
            "SYSTEM_ERROR",
            True,
            None,
            (),
            tuple(structural_errors[:4]),
        )

    grouped: dict[str, list[tuple[str, bool, str | None]]] = defaultdict(list)
    not_verified = False
    system_error = False
    errors: list[str] = []
    for case in cases:
        observation = mapped.get(case.case_id)
        if observation is None:
            not_verified = True
            errors.append(f"missing trusted observation: {case.case_id}")
            continue
        status: ExecutionStatus = observation.get("execution_status", "RUNNER_ERROR")
        if not isinstance(status, str) or status not in _VALID_EXECUTION_STATUSES:
            system_error = True
            errors.append(f"unknown runner status: {case.case_id}")
            continue
        if status in _NON_VERIFIED:
            not_verified = True
            errors.append(f"test not run: {case.case_id}")
            continue
        if status == "RUNNER_ERROR":
            system_error = True
            errors.append(f"runner system error: {case.case_id}")
            continue
        passed = False
        if status == "COMPLETED" and "actual_output" in observation:
            try:
                passed = _same_json(
                    expected_output(task_id, case.input), observation["actual_output"]
                )
            except (TypeError, ValueError, OverflowError):
                system_error = True
                errors.append(f"trusted oracle error: {case.case_id}")
                continue
        grouped[case.group_id].append((case.case_id, passed, None if passed else status))

    if system_error:
        return GradingResult(
            task_id, task_revision, "SYSTEM_ERROR", True, None, (), tuple(errors[:4])
        )
    if not_verified:
        return GradingResult(
            task_id, task_revision, "NOT_VERIFIED", True, None, (), tuple(errors[:4])
        )

    group_definitions = group_definitions or {
        "F1": ("F", 30.0),
        "F2": ("F", 30.0),
        "R1": ("R", 10.0),
    }
    total_cases = sum(len(grouped.get(group_id, [])) for group_id in group_definitions)
    total_passed = sum(
        sum(1 for _, is_passed, _ in grouped.get(group_id, []) if is_passed)
        for group_id in group_definitions
    )
    results: list[GroupResult] = []
    for group_id, (dimension, _legacy_max_score) in group_definitions.items():
        cases_in_group = grouped.get(group_id, [])
        passed = sum(1 for _, is_passed, _ in cases_in_group if is_passed)
        failed = len(cases_in_group) - passed
        scaled_max = (
            round(EXECUTION_MAX_SCORE * len(cases_in_group) / total_cases, 1)
            if total_cases > 0 and cases_in_group
            else 0.0
        )
        score = (
            round(EXECUTION_MAX_SCORE * passed / total_cases, 1)
            if total_cases > 0 and cases_in_group
            else None
        )
        results.append(GroupResult(group_id, dimension, scaled_max, passed, failed, 0, score))

    status: GradeStatus
    if total_cases == 0:
        status = "NOT_VERIFIED"
        score_value: float | None = None
    elif total_passed == total_cases:
        status = "PASSED"
        score_value = EXECUTION_MAX_SCORE
    elif total_passed > 0:
        status = "PARTIAL"
        score_value = round(EXECUTION_MAX_SCORE * total_passed / total_cases, 1)
    else:
        status = "FAILED"
        score_value = 0.0
    return GradingResult(task_id, task_revision, status, True, score_value, tuple(results), ())


def grade_task(task: TaskDefinition, observations: list[dict[str, Any]]) -> GradingResult:
    group_definitions = {
        group.id: (group.dimension, group.max_score) for group in task.test_manifest.public_groups
    }
    return grade_observations(task.task_id, task.revision, observations, group_definitions)
