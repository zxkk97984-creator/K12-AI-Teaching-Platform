"""Per-invocation worker process.

The service starts one worker per invocation, so cancelling or crashing a worker
cannot affect any other invocation. The worker owns the DSH runtime process,
prints nothing to stdout (the service reads a result file), and records a phase
marker so the parent can distinguish "never reached inference" from "may have
reached inference" when it has to kill the process.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Any


def write_phase(path: Path, phase: str) -> None:
    try:
        path.write_text(phase, encoding="utf-8")
    except OSError:
        pass


def failure_from_events(events: list[dict[str, Any]]) -> tuple[str | None, str | None]:
    for event in reversed(events):
        if event.get("type") != "turn/end":
            continue
        data = event.get("data") or {}
        reason = data.get("reason") or {}
        if reason.get("kind") != "error":
            continue
        error = reason.get("error") or {}
        return str(error.get("code") or "UPSTREAM_ERROR"), str(error.get("message") or "")
    return None, None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--request", required=True)
    parser.add_argument("--result", required=True)
    parser.add_argument("--phase", required=True)
    args = parser.parse_args(argv)

    request_path = Path(args.request)
    result_path = Path(args.result)
    phase_path = Path(args.phase)
    request = json.loads(request_path.read_text(encoding="utf-8"))
    started = time.perf_counter()

    def finish(payload: dict[str, Any]) -> int:
        payload.setdefault("duration_ms", int((time.perf_counter() - started) * 1000))
        temp = result_path.with_suffix(result_path.suffix + ".tmp")
        temp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        os.replace(temp, result_path)
        return 0

    write_phase(phase_path, "prepared")
    try:
        from deepseek_harness import DeepSeekHarness
    except Exception as exc:  # noqa: BLE001 - report as data, never crash silently
        return finish({"ok": False, "error_type": type(exc).__name__, "message": str(exc)})

    try:
        with DeepSeekHarness(
            dsh_home=request["dsh_home"],
            cwd=request["scratch_dir"],
            dsh_bin=request.get("dsh_bin") or None,
            profile=request["profile"],
            provider=request["provider"],
            model=request["model"],
            reasoning_effort=request.get("reasoning_effort") or None,
            max_tokens=int(request["max_tokens"]),
            patches=tuple(request.get("patches") or ()),
            initialize_timeout_seconds=float(request.get("initialize_timeout_seconds") or 60.0),
            request_timeout_seconds=float(request.get("timeout_seconds") or 120.0),
            shutdown_timeout_seconds=3.0,
        ) as harness:
            write_phase(phase_path, "running")
            result = harness.run(request["user_message"], session_id=request["session_id"])
        code, message = failure_from_events(result.events)
        usage = None
        for event in result.events:
            for entry in (event.get("data") or {}).get("stream") or []:
                chunk = entry.get("chunk") or {}
                if chunk.get("type") == "usage":
                    usage = chunk.get("usage")
        return finish(
            {
                "ok": True,
                "finish_reason": result.finish_reason,
                "response": result.final_response,
                "events": len(result.events),
                "failure_code": code,
                "failure_message": message,
                "usage": usage,
            }
        )
    except Exception as exc:  # noqa: BLE001 - the parent maps the exception type
        return finish({"ok": False, "error_type": type(exc).__name__, "message": str(exc)[:2000]})


if __name__ == "__main__":
    sys.exit(main())
