"""Cross-service measurement contract, read from the shared golden vectors.

``contracts/context-measurement.v1.json`` is generated from the backend rules and
asserted here against the local agent's independent implementation. If either
side changes its serialisation or estimator, this test and its backend twin fail
together instead of producing a payload the receiver quietly rejects.
"""

from __future__ import annotations

import json
from pathlib import Path

from app.measurement import estimate_tokens, payload_bytes

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "context-measurement.v1.json"


def _contract() -> dict:
    return json.loads(CONTRACT.read_text(encoding="utf-8"))


def test_payload_bytes_match_the_contract() -> None:
    for case in _contract()["payload_cases"]:
        assert payload_bytes(case["payload"]) == case["expected_bytes"], case["name"]


def test_token_estimates_match_the_contract() -> None:
    document = _contract()
    for case in document["payload_cases"]:
        assert (
            estimate_tokens(json.dumps(case["payload"], ensure_ascii=False))
            == case["expected_tokens"]
        ), case["name"]
    for case in document["estimate_cases"]:
        assert estimate_tokens(case["text"]) == case["expected_tokens"], case["name"]
