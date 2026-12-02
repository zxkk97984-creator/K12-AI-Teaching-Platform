#!/usr/bin/env python3
"""Run every project reference solution against its trusted hidden cases."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.modules.codelab.trusted import expected_output, trusted_cases

TASKS = [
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


def load(task_id: str):
    path = ROOT / "curriculum" / "code-tasks" / "source" / "solutions" / f"{task_id}.py"
    spec = importlib.util.spec_from_file_location(task_id.replace("-", "_"), path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    entrypoint = task_id.replace("-", "_")
    return getattr(module, entrypoint)


def main() -> None:
    for task_id in TASKS:
        function = load(task_id)
        for case in trusted_cases(task_id):
            actual = function(**case.input)
            wanted = expected_output(task_id, case.input)
            if actual != wanted:
                raise SystemExit(f"{task_id}/{case.case_id}: {actual!r} != {wanted!r}")
        print("ok", task_id)


if __name__ == "__main__":
    main()
