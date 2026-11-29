"""Conservative token estimation for prompt budgets.

This mirrors ``backend/app/modules/context/estimate.py``. The two services live
in separate virtualenvs, so the rules are duplicated on purpose and pinned by
``contracts/context-measurement.v1.json``: both sides assert the same expected
values, and a change on either side breaks a test.
"""

from __future__ import annotations

import math

ASCII = 0.30
CJK = 1.0
SYMBOL = 2.5
OTHER = 0.8

DEFAULT_SCALE = 1.0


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


def estimate_tokens(text: str, scale: float = DEFAULT_SCALE) -> int:
    if not text:
        return 0
    total = 0.0
    for character in text:
        total += _char_cost(ord(character))
    return max(1, math.ceil(total * float(scale)))


def prompt_tokens(assets) -> list[tuple[int, str]]:
    """Estimated tokens for every agent/operation/stage prompt this agent can build."""

    measured: list[tuple[int, str]] = []
    for agent in assets.agents.values():
        for operation in agent.operations:
            for stage in agent.stages or ("*",):
                try:
                    text = assets.system_prompt(agent, operation, stage)
                except Exception:  # noqa: BLE001 - unsupported combos are simply absent
                    continue
                measured.append(
                    (estimate_tokens(text), f"{agent.agent_key}/{operation}/{stage}")
                )
    return measured
