"""Conservative token estimation shared with the local agent.

The estimator is deliberately conservative: CJK counts as one token per code
point even though tokenizers usually pack 1.5–2 characters into one token, and
astral/symbol code points (emoji) count as 2.5. A calibration factor
(``context_token_estimate_scale``) lets operations raise the estimate once real
``usage.input_tokens`` values are recorded in context traces.

The rules are pinned by ``contracts/context-measurement.v1.json`` and must stay
identical to ``local-agent/app/prompt_budget.py``.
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
        0x3000 <= code_point <= 0x303F  # CJK punctuation
        or 0x3040 <= code_point <= 0x30FF  # kana
        or 0x3400 <= code_point <= 0x4DBF  # CJK extension A
        or 0x4E00 <= code_point <= 0x9FFF  # CJK unified ideographs
        or 0xF900 <= code_point <= 0xFAFF  # CJK compatibility ideographs
        or 0xAC00 <= code_point <= 0xD7AF  # hangul syllables
        or 0xFF00 <= code_point <= 0xFFEF  # fullwidth forms
    ):
        return CJK
    if (
        code_point > 0xFFFF  # astral plane, including emoji
        or 0x2600 <= code_point <= 0x27BF  # misc symbols
        or 0xFE00 <= code_point <= 0xFE0F  # variation selectors
        or 0x1F000 <= code_point <= 0x1FAFF  # emoji blocks
    ):
        return SYMBOL
    return OTHER


def estimate_tokens(text: str, scale: float = DEFAULT_SCALE) -> int:
    if not text:
        return 0
    total = 0.0
    # Accumulate character by character. The shared golden vectors in
    # contracts/context-measurement.v1.json were produced this way; switching to
    # ``sum()`` can change a ceil boundary and would fail both sides at once.
    for character in text:
        total += _char_cost(ord(character))
    return max(1, math.ceil(total * float(scale)))
