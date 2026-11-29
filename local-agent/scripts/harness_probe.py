#!/usr/bin/env python
"""Run one real teaching probe against the local DeepSeek Harness runtime.

This is an operator tool for phase-0 verification, not part of the HTTP service.
It launches the pinned SDK, applies the K12 student profile plus a generated
role patch, submits one prompt and prints a JSON summary. It never prints
credentials: the model key stays in the DSH credential layer or the launch
environment.

Usage:
    python local-agent/scripts/harness_probe.py \
        --prompt-file prompt.txt --system-prompt-file system.md \
        [--credentials-path C:\\Users\\me\\.dsh\\.credentials.yaml] [--json]
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
PACKAGE_DIR = REPO_ROOT / "local-agent"


def ensure_importable() -> None:
    """Make `deepseek_harness` importable when uv's venv is not activated."""

    try:
        import deepseek_harness  # noqa: F401
    except ModuleNotFoundError:  # pragma: no cover - operator convenience
        raise SystemExit(
            "deepseek_harness is not importable; run with "
            f"`uv run --project {PACKAGE_DIR} python {Path(__file__).name}`"
        ) from None


def yaml_quote_block(text: str) -> str:
    indented = "\n".join("      " + line if line else "" for line in text.splitlines())
    return indented + "\n"


def write_patch(directory: Path, name: str, rows: list[str]) -> Path:
    path = directory / name
    path.write_text("\n".join(rows) + "\n", encoding="utf-8")
    return path


def system_prompt_patch(directory: Path, prompt: str) -> Path:
    row = [
        "- id: system-prompt",
        "  name: '@deepseek-ai/dsh-system-prompt'",
        "  config:",
        "    personaPrefix: |",
        yaml_quote_block(prompt).rstrip("\n"),
    ]
    return write_patch(directory, "role.patch.yml", row)


def credentials_patch(directory: Path, path: str) -> Path:
    serialized = path.replace("\\", "/")
    row = [
        "- id: credentials",
        "  name: '@deepseek-ai/dsh-credentials-local'",
        "  config:",
        f"    path: '{serialized}'",
    ]
    return write_patch(directory, "credentials.patch.yml", row)


def default_dsh_home() -> Path:
    explicit = os.environ.get("K12_DSH_HOME")
    if explicit:
        return Path(explicit).expanduser().resolve()
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        return (Path(local_app_data) / "k12" / "dsh-home").resolve()
    return (Path.home() / ".local" / "share" / "k12" / "dsh-home").resolve()


def summarize(text: str, limit: int = 1200) -> str:
    text = text.strip()
    return text if len(text) <= limit else text[:limit] + "…"


def main(argv: list[str] | None = None) -> int:
    ensure_importable()
    from deepseek_harness import DeepSeekHarness

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prompt-file", required=True)
    parser.add_argument("--system-prompt-file", required=True)
    parser.add_argument("--session-id", default=None)
    parser.add_argument("--dsh-home", default=None)
    parser.add_argument("--profile", default="k12-student")
    parser.add_argument("--provider", default="opencode-go")
    parser.add_argument("--model", default="deepseek-v4.1-flash")
    parser.add_argument("--reasoning-effort", default=None)
    parser.add_argument("--max-tokens", type=int, default=2048)
    parser.add_argument("--timeout-seconds", type=float, default=120.0)
    parser.add_argument("--credentials-path", default=None)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    home = Path(args.dsh_home).resolve() if args.dsh_home else default_dsh_home()
    session_id = args.session_id or f"probe-{uuid.uuid4().hex[:8]}"
    prompt = Path(args.prompt_file).read_text(encoding="utf-8")
    system_prompt = Path(args.system_prompt_file).read_text(encoding="utf-8")
    scratch = Path(tempfile.mkdtemp(prefix="k12-probe-"))

    patches: list[str] = []
    if args.credentials_path:
        patches.append(str(credentials_patch(scratch, args.credentials_path)))
    patches.append(str(system_prompt_patch(scratch, system_prompt)))

    started = time.perf_counter()
    payload: dict[str, object]
    try:
        with DeepSeekHarness(
            dsh_home=str(home),
            cwd=str(scratch),
            profile=args.profile,
            provider=args.provider,
            model=args.model,
            reasoning_effort=args.reasoning_effort,
            max_tokens=args.max_tokens,
            patches=tuple(patches),
            request_timeout_seconds=args.timeout_seconds,
            initialize_timeout_seconds=60.0,
        ) as harness:
            result = harness.run(prompt, session_id=session_id)
        payload = {
            "ok": True,
            "session_id": result.session_id,
            "finish_reason": result.finish_reason,
            "duration_ms": int((time.perf_counter() - started) * 1000),
            "events": len(result.events),
            "response": result.final_response,
        }
        if result.finish_reason != "completed":
            payload["events_tail"] = [
                json.dumps(event, ensure_ascii=False)[:600] for event in result.events[-6:]
            ]
    except Exception as exc:  # noqa: BLE001 - operator tool reports the failure type
        payload = {
            "ok": False,
            "duration_ms": int((time.perf_counter() - started) * 1000),
            "error_type": type(exc).__name__,
            "error": summarize(str(exc), 2000),
        }

    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    elif payload.get("ok"):
        print(f"finish_reason={payload['finish_reason']}")
        print(f"duration_ms={payload['duration_ms']}")
        print("--- response ---")
        print(summarize(str(payload["response"]), 4000))
    else:
        print(f"FAILED {payload['error_type']}: {payload['error']}")
    return 0 if payload.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
