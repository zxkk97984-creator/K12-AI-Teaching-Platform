"""Canonical payload measurement and token estimation for the local agent.

``payload_bytes`` is the exact expression the service enforces against
``LOCAL_AGENT_MAX_PAYLOAD_BYTES``. ``estimate_tokens`` mirrors
``backend/app/modules/context/estimate.py``; both are pinned by
``contracts/context-measurement.v1.json`` and asserted on both sides.
"""

from __future__ import annotations

import json
import math
from typing import Any

ASCII = 0.30
CJK = 1.0
SYMBOL = 2.5
OTHER = 0.8


def payload_bytes(payload: Any) -> int:
    """Serialize exactly the way the budget layer on the backend does."""

    return len(json.dumps(payload, ensure_ascii=False).encode("utf-8"))


def _char_cost(code_point: int) -> float:
    if code_point < 0x80:
        return ASCII
    if (
        0x3000 <= code_point <= 0x303F
        or 0x3040 <= code_point <= 0x30FF
        or 0x3400 <= code_point <= 0x4DBF
        or 0x4E00 <= code_point <= 0x9FFF
        or 0xF900 <= code_point <= 0xFAFF
        or 0xAC00 <= code_point <= 0xD7AF
        or 0xFF00 <= code_point <= 0xFFEF
    ):
        return CJK
    if (
        code_point > 0xFFFF
        or 0x2600 <= code_point <= 0x27BF
        or 0xFE00 <= code_point <= 0xFE0F
        or 0x1F000 <= code_point <= 0x1FAFF
    ):
        return SYMBOL
    return OTHER


def estimate_tokens(text: str, scale: float = 1.0) -> int:
    if not text:
        return 0
    total = 0.0
    # Accumulate character by character to stay bit-identical with the backend
    # and the shared golden vectors in contracts/context-measurement.v1.json.
    for character in text:
        total += _char_cost(ord(character))
    return max(1, math.ceil(total * float(scale)))


def prompt_tokens(assets) -> list[tuple[int, str]]:
    """Estimated tokens for every agent/operation/stage prompt this service can build."""

    measured: list[tuple[int, str]] = []
    for agent in assets.agents.values():
        for operation in agent.operations:
            for stage in agent.stages or ("*",):
                label = f"{agent.agent_key}/{operation}/{stage}"
                for skill_id in (None, *agent.on_demand_skills[operation]):
                    text = assets.system_prompt(agent, operation, stage, skill_id=skill_id)
                    variant = f"{label}/{skill_id}" if skill_id else label
                    measured.append((estimate_tokens(text), variant))
    return measured
