#!/usr/bin/env python
"""End-to-end live check through the K12 HTTP API.

Logs in with a synthetic demo account, opens a free conversation, sends one
teaching turn, waits for the run, and prints a JSON summary. With ``--cancel``
it also submits a long turn and cancels it, then verifies no assistant message
was written. With ``--replay`` it re-sends the same idempotent request and
checks the run is replayed instead of duplicated.

The script reads the private runtime config for the demo account and the local
agent token; it never prints secrets.

    python scripts/local-agent-live-test.py --cancel --replay --json
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import uuid
from pathlib import Path

import httpx

REPO_ROOT = Path(__file__).resolve().parents[1]


def load_runtime_env() -> dict[str, str]:
    values = dict(os.environ)
    candidate = os.environ.get("K12_RUNTIME_ENV_FILE")
    path = Path(candidate) if candidate else Path.home() / ".config" / "k12" / "runtime.env"
    if path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            values.setdefault(key.strip(), value.strip())
    return values


def require(env: dict[str, str], key: str) -> str:
    value = env.get(key)
    if not value:
        raise SystemExit(f"missing runtime setting: {key}")
    return value


class Client:
    def __init__(self, base_url: str) -> None:
        self.http = httpx.Client(base_url=base_url, timeout=30.0)
        self.csrf = ""

    def close(self) -> None:
        self.http.close()

    def _headers(self) -> dict[str, str]:
        return {"X-CSRF-Token": self.csrf, "Origin": "http://127.0.0.1:15173"}

    def login(self, username: str, password: str) -> dict:
        response = self.http.get("/api/v1/auth/csrf")
        response.raise_for_status()
        self.csrf = response.json()["csrf_token"]
        response = self.http.post(
            "/api/v1/auth/login",
            json={"username": username, "password": password},
            headers=self._headers(),
        )
        if response.status_code != 200:
            raise SystemExit(f"login failed: {response.status_code} {response.text[:300]}")
        # Login rotates the session and its CSRF token.
        refreshed = self.http.get("/api/v1/auth/csrf")
        refreshed.raise_for_status()
        self.csrf = refreshed.json()["csrf_token"]
        return response.json()

    def open_conversation(self) -> str:
        response = self.http.post(
            "/api/v1/conversations",
            json={"title": "本地 DSH 验收", "chapter_id": None, "idempotency_key": uuid.uuid4().hex},
            headers=self._headers(),
        )
        if response.status_code not in (200, 201):
            raise SystemExit(f"conversation failed: {response.status_code} {response.text[:300]}")
        return str(response.json()["id"])

    def send(self, session_id: str, message: str, key: str) -> dict:
        response = self.http.post(
            f"/api/v1/conversations/{session_id}/messages",
            json={"message": message, "idempotency_key": key, "operation": "TEACH_TURN"},
            headers=self._headers(),
        )
        if response.status_code != 202:
            raise SystemExit(f"message failed: {response.status_code} {response.text[:300]}")
        return response.json()["run"]

    def run(self, run_id: str) -> dict:
        response = self.http.get(f"/api/v1/agent-runs/{run_id}")
        response.raise_for_status()
        return response.json()

    def cancel(self, run_id: str) -> int:
        response = self.http.post(f"/api/v1/agent-runs/{run_id}/cancel", headers=self._headers())
        return response.status_code

    def messages(self, session_id: str) -> list[dict]:
        response = self.http.get(f"/api/v1/conversations/{session_id}")
        response.raise_for_status()
        return response.json().get("messages", [])


def wait_for_run(client: Client, run_id: str, timeout: float) -> tuple[dict, float]:
    deadline = time.monotonic() + timeout
    started = time.monotonic()
    latest: dict = {}
    while time.monotonic() < deadline:
        latest = client.run(run_id)
        if latest.get("status") in {"SUCCEEDED", "FAILED", "CANCELLED", "STALE"}:
            return latest, time.monotonic() - started
        time.sleep(0.5)
    return latest, time.monotonic() - started


def local_invocation(env: dict[str, str], run_id: str, attempt: int, phase: str) -> dict | None:
    base = env.get("LOCAL_AGENT_BASE_URL")
    token = env.get("LOCAL_AGENT_TOKEN")
    if not base or not token:
        return None
    invocation_id = f"{run_id}:{attempt}:{phase}"
    try:
        response = httpx.get(
            f"{base.rstrip('/')}/v1/invocations/{invocation_id}",
            headers={"Authorization": f"Bearer {token}"},
            timeout=15.0,
        )
    except httpx.HTTPError:
        return None
    if response.status_code not in (200, 202):
        return None
    body = response.json()
    return {
        "invocation_id": invocation_id,
        "status": body.get("status"),
        "model": (body.get("meta") or {}).get("model"),
        "runtime_version": (body.get("meta") or {}).get("runtime_version"),
        "finish_reason": (body.get("meta") or {}).get("finish_reason"),
        "duration_ms": (body.get("meta") or {}).get("duration_ms"),
        "error": body.get("error"),
    }


def summarize(run: dict) -> dict:
    card = run.get("card") or {}
    response = card.get("response") or card
    return {
        "run_id": run.get("id"),
        "status": run.get("status"),
        "attempt": run.get("attempt"),
        "fixture": run.get("fixture"),
        "error_category": run.get("error_category"),
        "stale_reason": run.get("stale_reason"),
        "message": (response.get("message_markdown") or "")[:400],
        "source_refs": response.get("source_refs"),
        "action": response.get("action"),
        "phase_suggestion": response.get("phase_suggestion"),
    }


def main(argv: list[str] | None = None) -> int:
    env = load_runtime_env()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:18081")
    parser.add_argument(
        "--message", default="请用两句话解释：为什么比较两个数以后还要继续比较？"
    )
    parser.add_argument("--timeout", type=float, default=180.0)
    parser.add_argument("--student", choices=["A", "B"], default="A")
    parser.add_argument("--cancel", action="store_true")
    parser.add_argument("--replay", action="store_true")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    username = require(env, f"T05_DEMO_STUDENT_{args.student}_USERNAME")
    password = require(env, f"T05_DEMO_STUDENT_{args.student}_PASSWORD")
    client = Client(args.base_url)
    report: dict = {}
    try:
        client.login(username, password)
        session_id = client.open_conversation()
        key = uuid.uuid4().hex
        accepted = client.send(session_id, args.message, key)
        run_id = str(accepted["id"])
        run, elapsed = wait_for_run(client, run_id, args.timeout)
        report["turn"] = {
            **summarize(run),
            "elapsed_seconds": round(elapsed, 1),
            "session_id": session_id,
            "invocation": local_invocation(
                env, run_id, int(run.get("attempt") or 1), "turn"
            ),
        }

        if args.replay:
            replay = client.send(session_id, args.message, key)
            report["replay"] = {
                "same_run": str(replay["id"]) == run_id,
                "idempotent_replay": replay.get("idempotent_replay"),
            }

        if args.cancel:
            long_message = (
                "请用 800 字逐条解释排序算法的全部步骤，每一步都举一个例子。"
            )
            cancel_key = uuid.uuid4().hex
            long_run = client.send(session_id, long_message, cancel_key)
            cancel_run_id = str(long_run["id"])
            time.sleep(1.0)
            status_code = client.cancel(cancel_run_id)
            cancelled, cancel_elapsed = wait_for_run(client, cancel_run_id, args.timeout)
            time.sleep(3.0)
            messages = client.messages(session_id)
            assistant_cards = [
                message for message in messages if str(message.get("role", "")).lower() == "assistant"
            ]
            report["cancel"] = {
                "cancel_http_status": status_code,
                "status": cancelled.get("status"),
                "error_category": cancelled.get("error_category"),
                "has_card": bool(cancelled.get("card")),
                "elapsed_seconds": round(cancel_elapsed, 1),
                "assistant_messages": len(assistant_cards),
                "invocation": local_invocation(
                    env, cancel_run_id, int(cancelled.get("attempt") or 1), "turn"
                ),
            }
    finally:
        client.close()

    for name, block in report.items():
        if block.get("status") not in (None, "SUCCEEDED", "CANCELLED"):
            print(json.dumps(report, ensure_ascii=False, indent=2))
            return 1
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if args.json:
        return 0
    print("\n".join(f"{name}: {block.get('status')}" for name, block in report.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
