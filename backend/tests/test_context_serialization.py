"""The cross-service serialisation and estimation contract must stay identical.

``contracts/context-measurement.v1.json`` is read by this test and by
``local-agent/tests/test_payload_measurement.py``. The backend measures the
payload exactly the way the local agent does before it enforces its byte limit,
so a divergence here is a real rejection risk, not a cosmetic difference.
"""

from __future__ import annotations

import json
from pathlib import Path

from app.modules.context.estimate import estimate_tokens
from app.modules.context.serialization import canonical_json, payload_bytes

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "context-measurement.v1.json"


def _contract() -> dict:
    return json.loads(CONTRACT.read_text(encoding="utf-8"))


def test_payload_bytes_match_the_contract() -> None:
    for case in _contract()["payload_cases"]:
        assert payload_bytes(case["payload"]) == case["expected_bytes"], case["name"]


def test_token_estimates_match_the_contract() -> None:
    document = _contract()
    for case in document["payload_cases"]:
        assert estimate_tokens(canonical_json(case["payload"])) == case["expected_tokens"], case[
            "name"
        ]
    for case in document["estimate_cases"]:
        assert estimate_tokens(case["text"]) == case["expected_tokens"], case["name"]


def test_serialization_keeps_cjk_unescaped() -> None:
    assert "函数" in canonical_json({"text": "函数"})
    assert "\\u51fd" not in canonical_json({"text": "函数"})


def test_estimator_bounds_are_monotonic() -> None:
    assert estimate_tokens("") == 0
    assert estimate_tokens("函数") < estimate_tokens("函数单调性判断方法")
    assert estimate_tokens("函数", scale=1.5) >= estimate_tokens("函数")
