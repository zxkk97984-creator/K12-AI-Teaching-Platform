"""Canonical request measurement shared with the local agent.

The local agent re-serialises the parsed payload before it compares it against
its own byte limit::

    len(json.dumps(request.payload, ensure_ascii=False).encode("utf-8"))

(``local-agent/app/service.py``). The budget layer must use the *same*
expression, otherwise a request that looks small here is rejected there. The
HTTP client also compacts separators, so the receiver's measurement is the
largest of the three and is the only safe acceptance criterion.

Do not "optimise" this file: the constants are a cross-service contract pinned
by ``contracts/context-measurement.v1.json`` and tests on both sides.
"""

from __future__ import annotations

import json
from typing import Any

ENSURE_ASCII = False
ENCODING = "utf-8"


def canonical_json(payload: Any) -> str:
    """Serialize exactly like the receiver before it measures the payload."""

    return json.dumps(payload, ensure_ascii=ENSURE_ASCII)


def payload_bytes(payload: Any) -> int:
    return len(canonical_json(payload).encode(ENCODING))
