"""Every composed system prompt must fit the reserved system-prompt budget.

The backend reserves ``CONTEXT_SYSTEM_RESERVE_TOKENS`` for the prompt the local
agent patches in as the persona prefix. The prompt is built from files the
backend never reads, so this test is the only place that can prove the reserve
is large enough — before a real request silently overflows the model window.
"""

from __future__ import annotations

import json
from pathlib import Path

from app.assets import Assets
from app.config import Settings
from app.measurement import prompt_tokens

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "context-measurement.v1.json"


def test_composed_prompts_fit_the_reserved_budget() -> None:
    budget = json.loads(CONTRACT.read_text(encoding="utf-8"))["prompt_budget"][
        "max_system_prompt_tokens"
    ]
    measured = prompt_tokens(Assets(Settings()))
    assert measured, "no agent prompt could be measured"
    guided_stages = {
        label.split("/")[2] for _, label in measured if label.endswith("/k12-teaching-core")
    }
    assert guided_stages == {"PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR", "SENIOR"}
    worst_tokens, worst_where = max(measured)
    assert worst_tokens <= budget, f"{worst_where} needs {worst_tokens} > {budget} tokens"
