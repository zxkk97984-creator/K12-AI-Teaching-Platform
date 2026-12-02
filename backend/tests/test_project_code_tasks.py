"""Every project-authored CodeLab reference solution matches its trusted cases."""

from __future__ import annotations

import importlib.util
from pathlib import Path

from app.modules.codelab.trusted import expected_output, trusted_cases

ROOT = Path(__file__).resolve().parents[2]
SOLUTIONS = ROOT / "curriculum" / "code-tasks" / "source" / "solutions"

PROJECT_TASKS = [
    "count-vowels",
    "max-min-gap",
    "reverse-words",
    "running-total",
    "unique-in-order",
    "two-sum-exists",
    "lower-bound",
    "matrix-row-sums",
    "grade-bands",
    "majority-label",
    "dot-product",
    "top-k-indices",
    "confusion-counts",
    "next-token",
    "retrieval-best",
    "edit-distance",
    "prompt-risk",
    "knn-label",
    "min-max-scale",
    "distance-squared",
]


def _load(task_id: str):
    path = SOLUTIONS / f"{task_id}.py"
    spec = importlib.util.spec_from_file_location(task_id.replace("-", "_"), path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return getattr(module, task_id.replace("-", "_"))


def test_project_reference_solutions_cover_all_trusted_cases() -> None:
    for task_id in PROJECT_TASKS:
        function = _load(task_id)
        cases = trusted_cases(task_id)
        assert len(cases) == 8, task_id
        for case in cases:
            assert function(**case.input) == expected_output(task_id, case.input), (
                task_id,
                case.case_id,
            )
