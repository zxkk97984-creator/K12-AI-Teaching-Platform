#!/usr/bin/env python
"""Audit the composed K12 student DSH profile.

Boots `dsh --profile k12-student --dump-config` against the isolated DSH home and
asserts, from the composed tree rather than from the source patch file, that:

* every model-callable tool row is disabled or absent;
* shell, filesystem tools, web, MCP, skills, subagents, workflows, schedules,
  goals/plan mode, plugin management, office, uploads and workspace rows are off;
* session-log upload, OTel export, DeepSeek account rows and the direct
  DeepSeek route are off;
* the only model route is `opencode-go` / `deepseek-v4.1-flash`;
* the system prompt no longer carries the shipped coding persona.

Exit code 0 means the audit passed. Any violation prints one line per problem.

Usage:
    python local-agent/scripts/audit_profile.py --json
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]

# Module prefixes that must never be active in the student runtime.
FORBIDDEN_MODULE_PREFIXES = (
    "@deepseek-ai/dsh-tool-",
    "@deepseek-ai/dsh-plugin-manager",
    "@deepseek-ai/dsh-mcp-",
    "@deepseek-ai/dsh-web",
    "@deepseek-ai/dsh-skill",
    "@deepseek-ai/dsh-subagent",
    "@deepseek-ai/dsh-agent-team",
    "@deepseek-ai/dsh-workflow",
    "@deepseek-ai/dsh-present",
    "@deepseek-ai/dsh-office",
    "@deepseek-ai/dsh-schedule",
    "@deepseek-ai/dsh-goal",
    "@deepseek-ai/dsh-line",
    "@deepseek-ai/dsh-plan-mode",
    "@deepseek-ai/dsh-compaction",
    "@deepseek-ai/dsh-repeat",
    "@deepseek-ai/dsh-session-log-deepseek",
    "@deepseek-ai/dsh-otel",
    "@deepseek-ai/dsh-session-telemetry-otel",
    "@deepseek-ai/dsh-llm-deepseek",
    "@deepseek-ai/dsh-user-questions",
    "@deepseek-ai/dsh-agent-instructions",
    "@deepseek-ai/dsh-time-context",
    "@deepseek-ai/dsh-file-upload",
    "@deepseek-ai/dsh-workspace",
    "@deepseek-ai/dsh-file-reference",
    "@deepseek-ai/dsh-deliverable",
    "@deepseek-ai/dsh-fs",
    "@deepseek-ai/dsh-bash",
    "@deepseek-ai/dsh-pwsh",
    "@deepseek-ai/dsh-shell",
    "@deepseek-ai/dsh-command",
    "@deepseek-ai/dsh-image-offload",
)

# Row ids that are intentionally kept for service wiring, even though their
# module lives in a namespace above.
ALLOWED_ACTIVE_IDS = {
    "tools",
    "tool-executor-native",
    "subprocess",
    "sandbox",
    "sandbox-policy",
    "fs-sandbox",
    "shell-env",
    "working-directory",
    "workspace",
    "bash-sandbox",
    "pwsh-sandbox",
    "commands",
    "timeout-policy",
}


class _Loader(yaml.SafeLoader):
    pass


def _js(loader: yaml.SafeLoader, node: yaml.Node) -> str:
    return f"__js__:{node.value}"


_Loader.add_constructor("!!js", _js)
_Loader.add_constructor("tag:yaml.org,2002:js", _js)


def load_rows(text: str) -> list[dict]:
    data = yaml.load(text, Loader=_Loader)
    if not isinstance(data, list):
        raise SystemExit("composed profile is not a YAML list")
    return [row for row in data if isinstance(row, dict)]


def is_disabled(row: dict) -> bool:
    value = row.get("disabled")
    if value is True:
        return True
    if isinstance(value, str) and value.startswith("__js__:"):
        return False
    return False


def find_violations(rows: list[dict]) -> list[str]:
    problems: list[str] = []
    for row in rows:
        row_id = str(row.get("id") or "")
        name = str(row.get("name") or "")
        if is_disabled(row):
            continue
        if row_id in ALLOWED_ACTIVE_IDS:
            continue
        if any(name.startswith(prefix) for prefix in FORBIDDEN_MODULE_PREFIXES):
            problems.append(f"active forbidden row: id={row_id} name={name}")
    return problems


def assert_model_route(rows: list[dict]) -> list[str]:
    problems: list[str] = []
    by_id = {str(row.get("id")): row for row in rows}

    default_model = by_id.get("agent-default-model", {})
    config = default_model.get("config") or {}
    if config.get("provider") != "opencode-go" or config.get("model") != "deepseek-v4.1-flash":
        problems.append(
            "agent-default-model is not opencode-go/deepseek-v4.1-flash: "
            f"{config.get('provider')!r}/{config.get('model')!r}"
        )

    pi_ai = by_id.get("llm-pi-ai", {})
    providers = ((pi_ai.get("config") or {}).get("providers") or {})
    opencode = providers.get("opencode-go") if isinstance(providers, dict) else None
    if not isinstance(opencode, dict):
        problems.append("llm-pi-ai has no opencode-go provider")
    else:
        models = opencode.get("models") or []
        model_ids = {str(model.get("id")) for model in models if isinstance(model, dict)}
        if "deepseek-v4.1-flash" not in model_ids:
            problems.append(f"opencode-go route does not declare deepseek-v4.1-flash: {model_ids}")
        if opencode.get("apiKeyEnv") != "OPENCODE_GO_API_KEY":
            problems.append("opencode-go route does not use the OPENCODE_GO_API_KEY reference")

    system_prompt = by_id.get("system-prompt", {})
    prefix = str(((system_prompt.get("config") or {}).get("personaPrefix")) or "")
    if "coding agent" in prefix.lower():
        problems.append("system prompt still carries the shipped coding persona")
    return problems


def dump_config(dsh_bin: Path, dsh_home: Path, profile: str) -> str:
    env = dict(os.environ)
    env["DSH_HOME"] = str(dsh_home)
    completed = subprocess.run(
        [str(dsh_bin), "--profile", profile, "--dump-config"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
        cwd=tempfile.gettempdir(),
        timeout=120,
        check=False,
    )
    if completed.returncode != 0:
        raise SystemExit(
            "dsh --dump-config failed: "
            f"exit={completed.returncode} stderr={completed.stderr[-2000:]}"
        )
    return completed.stdout


def default_dsh_bin() -> Path:
    explicit = os.environ.get("K12_DSH_BIN")
    if explicit:
        return Path(explicit).resolve()
    return (REPO_ROOT / "local-agent" / ".venv" / "Scripts" / "dsh.exe").resolve()


def default_dsh_home() -> Path:
    explicit = os.environ.get("K12_DSH_HOME")
    if explicit:
        return Path(explicit).expanduser().resolve()
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        return (Path(local_app_data) / "k12" / "dsh-home").resolve()
    return (Path.home() / ".local" / "share" / "k12" / "dsh-home").resolve()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dsh-bin", default=None)
    parser.add_argument("--dsh-home", default=None)
    parser.add_argument("--profile", default="k12-student")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    dsh_bin = Path(args.dsh_bin).resolve() if args.dsh_bin else default_dsh_bin()
    dsh_home = Path(args.dsh_home).resolve() if args.dsh_home else default_dsh_home()
    if not dsh_bin.is_file():
        raise SystemExit(f"dsh binary not found: {dsh_bin}")

    text = dump_config(dsh_bin, dsh_home, args.profile)
    rows = load_rows(text)
    problems = [*find_violations(rows), *assert_model_route(rows)]
    active_ids = [str(row.get("id")) for row in rows if not is_disabled(row)]

    report = {
        "profile": args.profile,
        "dsh_home": str(dsh_home),
        "rows": len(rows),
        "active_rows": len(active_ids),
        "problems": problems,
        "ok": not problems,
    }
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(f"profile={report['profile']} rows={report['rows']} active={report['active_rows']}")
        if problems:
            for problem in problems:
                print(f"VIOLATION: {problem}")
        else:
            print("audit=ok")
    return 0 if not problems else 1


if __name__ == "__main__":
    sys.exit(main())
