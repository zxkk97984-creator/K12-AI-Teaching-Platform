#!/usr/bin/env python
"""Scripted worker used by the structural tests.

It speaks the same request/result/phase file protocol as `app.worker` but never
imports the SDK or calls a model. Behaviour comes from environment variables so
one service process can serve several scenarios:

``K12_FAKE_RUN_LOG``        append one invocation id per run
``K12_FAKE_DELAY_MS``       sleep before writing the result
``K12_FAKE_PHASE``          phase to record before finishing (prepared|running)
``K12_FAKE_OK``             "0" to emit a worker-level failure
``K12_FAKE_FINISH``         finish_reason (default completed)
``K12_FAKE_FAILURE_CODE``   failure code reported with a non-completed finish
``K12_FAKE_RESPONSE``       raw model response text
"""

from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--request", required=True)
    parser.add_argument("--result", required=True)
    parser.add_argument("--phase", required=True)
    args = parser.parse_args()

    request = json.loads(Path(args.request).read_text(encoding="utf-8"))
    phase_path = Path(args.phase)
    phase = os.environ.get("K12_FAKE_PHASE", "running")
    phase_path.write_text(phase, encoding="utf-8")

    log_path = os.environ.get("K12_FAKE_RUN_LOG")
    if log_path:
        with open(log_path, "a", encoding="utf-8") as handle:
            handle.write(request["invocation_id"] + "\n")

    delay = float(os.environ.get("K12_FAKE_DELAY_MS", "0") or 0)
    if delay:
        time.sleep(delay / 1000.0)

    ok = os.environ.get("K12_FAKE_OK", "1") != "0"
    if ok:
        payload = {
            "ok": True,
            "finish_reason": os.environ.get("K12_FAKE_FINISH", "completed"),
            "response": os.environ.get("K12_FAKE_RESPONSE", ""),
            "events": 1,
            "failure_code": os.environ.get("K12_FAKE_FAILURE_CODE") or None,
            "failure_message": None,
            "usage": {"input_tokens": 10, "output_tokens": 20},
        }
    else:
        payload = {
            "ok": False,
            "error_type": "RuntimeError",
            "message": "scripted worker failure",
        }

    result_path = Path(args.result)
    temp = result_path.with_suffix(result_path.suffix + ".tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    os.replace(temp, result_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
