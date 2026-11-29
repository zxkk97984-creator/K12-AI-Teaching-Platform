#!/usr/bin/env python
"""End-to-end live check for the local memory curator (MEMORY_EXTRACT).

Logs in with the junior synthetic student, sends one explicit personal fact in a
real conversation turn, waits for the independent memory worker to run the local
curator, and prints the resulting tasks, items and invocation metadata. Existing
failed tasks from before the local route are retried explicitly.

    python scripts/local-agent-memory-e2e.py --json
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
import time
import uuid
from pathlib import Path

import httpx

REPO_ROOT = Path(__file__).resolve().parents[1]
SEED_MESSAGE = "我喜欢用积木搭机器人，这个周末想做一个会走路的。"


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
        self.http = httpx.Client(base_url=base_url, timeout=30.0, trust_env=False)
        self.csrf = ""

    def close(self) -> None:
        self.http.close()

    def _headers(self) -> dict[str, str]:
        return {"X-CSRF-Token": self.csrf, "Origin": "http://127.0.0.1:15173"}

    def login(self, username: str, password: str) -> None:
        self.csrf = self.http.get("/api/v1/auth/csrf").json()["csrf_token"]
        response = self.http.post(
            "/api/v1/auth/login",
            json={"username": username, "password": password},
            headers=self._headers(),
        )
        if response.status_code != 200:
            raise SystemExit(f"login failed: {response.status_code} {response.text[:300]}")
        self.csrf = self.http.get("/api/v1/auth/csrf").json()["csrf_token"]

    def session_ids(self) -> list[str]:
        response = self.http.get("/api/v1/conversations")
        response.raise_for_status()
        body = response.json()
        items = body.get("items", body) if isinstance(body, dict) else body
        return [str(item["id"]) for item in items][:20]

    def seed_turn(self, session_id: str) -> dict:
        response = self.http.post(
            f"/api/v1/conversations/{session_id}/messages",
            json={
                "message": SEED_MESSAGE,
                "idempotency_key": f"memory-seed-{uuid.uuid4().hex[:12]}",
                "operation": "TEACH_TURN",
            },
            headers=self._headers(),
        )
        if response.status_code != 202:
            raise SystemExit(f"seed turn failed: {response.status_code} {response.text[:300]}")
        run = response.json()["run"]
        run_id = str(run["id"])
        deadline = time.monotonic() + 180
        while time.monotonic() < deadline:
            current = self.http.get(f"/api/v1/agent-runs/{run_id}").json()
            if current.get("status") in {"SUCCEEDED", "FAILED", "CANCELLED", "STALE"}:
                return current
            time.sleep(1.0)
        return current

    def overview(self) -> dict:
        response = self.http.get("/api/v1/growth/personal-memory")
        response.raise_for_status()
        return response.json()

    def retry_task(self, task_id: str) -> dict:
        response = self.http.post(
            f"/api/v1/growth/personal-memory/tasks/{task_id}/events",
            json={"action": "RETRY"},
            headers=self._headers(),
        )
        return {"status_code": response.status_code, "body": response.text[:200]}


def latest_memory_invocation() -> dict | None:
    state = Path(os.environ.get("LOCAL_AGENT_STATE_DIR") or Path.home() / "AppData/Local/k12/local-agent")
    database = state / "ledger.sqlite3"
    if not database.is_file():
        return None
    connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    try:
        row = connection.execute(
            "SELECT invocation_id, status, envelope FROM invocations "
            "WHERE agent_key = 'memory-curator' ORDER BY updated_at DESC LIMIT 1"
        ).fetchone()
    finally:
        connection.close()
    if row is None:
        return None
    envelope = json.loads(row["envelope"]) if row["envelope"] else {}
    meta = envelope.get("meta") or {}
    return {
        "invocation_id": row["invocation_id"],
        "status": row["status"],
        "model": meta.get("model"),
        "runtime_version": meta.get("runtime_version"),
        "finish_reason": meta.get("finish_reason"),
        "duration_ms": meta.get("duration_ms"),
    }


def summarize_overview(overview: dict) -> dict:
    tasks = overview.get("tasks") or []
    items = overview.get("items") or []
    return {
        "task_statuses": [
            {"id": task.get("id"), "status": task.get("status"), "reason": task.get("reason")}
            for task in tasks[:6]
        ],
        "items": [
            {
                "key": item.get("key"),
                "category": item.get("category"),
                "statement": item.get("statement"),
                "status": item.get("status"),
            }
            for item in items[:10]
        ],
    }


def main(argv: list[str] | None = None) -> int:
    env = load_runtime_env()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:18081")
    parser.add_argument("--student", choices=["A", "B"], default="B")
    parser.add_argument("--timeout", type=float, default=240.0)
    args = parser.parse_args(argv)

    client = Client(args.base_url)
    report: dict = {}
    try:
        client.login(
            require(env, f"T05_DEMO_STUDENT_{args.student}_USERNAME"),
            require(env, f"T05_DEMO_STUDENT_{args.student}_PASSWORD"),
        )
        sessions = client.session_ids()
        report["sessions"] = sessions[:5]
        if not sessions:
            raise SystemExit("account has no conversations to seed memory")
        seeded = client.seed_turn(sessions[0])
        report["seed_run"] = {
            "id": seeded.get("id"),
            "status": seeded.get("status"),
            "error_category": seeded.get("error_category"),
            "stale_reason": seeded.get("stale_reason"),
        }
        if seeded.get("status") != "SUCCEEDED":
            print(json.dumps(report, ensure_ascii=False, indent=2))
            return 1

        first = client.overview()
        retried = [
            {"id": task.get("id"), **client.retry_task(str(task.get("id")))}
            for task in (first.get("tasks") or [])
            if task.get("status") == "RETRY_REQUIRED"
        ][:3]
        if retried:
            report["retried_tasks"] = retried

        deadline = time.monotonic() + args.timeout
        overview: dict = {}
        while time.monotonic() < deadline:
            overview = client.overview()
            pending = [
                task
                for task in overview.get("tasks") or []
                if task.get("status") in {"QUEUED", "RUNNING", "RETRY_REQUIRED"}
            ]
            if (overview.get("items") or []) and not pending:
                break
            time.sleep(1.0)
        report["memory"] = summarize_overview(overview)
        report["curator_invocation"] = latest_memory_invocation()
    finally:
        client.close()

    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report.get("memory", {}).get("items") else 1


if __name__ == "__main__":
    sys.exit(main())
