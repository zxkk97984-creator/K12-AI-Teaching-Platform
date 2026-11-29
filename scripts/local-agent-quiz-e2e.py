#!/usr/bin/env python
"""End-to-end live check for the local Designer QUIZ_DRAFT path.

Logs in with the junior synthetic student, picks a visible junior chapter,
enqueues a quiz generation job, waits for the worker, and prints the job,
the created quiz session and the local designer invocation metadata. The job
runs through the same K12 worker and gateway as the production path.

    python scripts/local-agent-quiz-e2e.py --json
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

    def junior_chapter(self) -> dict:
        response = self.http.get("/api/v1/courses")
        response.raise_for_status()
        for course in response.json().get("items", []):
            for chapter in course.get("chapters", []):
                if chapter.get("stage") == "JUNIOR":
                    return chapter
        raise SystemExit("no junior chapter is visible to this account")

    def create_job(self, chapter: dict) -> dict:
        body = {
            "chapter_id": chapter["chapter_id"],
            "chapter_revision": chapter.get("revision"),
            "idempotency_key": uuid.uuid4().hex,
            "ordinary_question_count": 2,
            "ordinary_question_types": ["SINGLE_CHOICE"],
            "difficulty": "EASY",
        }
        response = self.http.post(
            "/api/v1/quiz-generation-jobs", json=body, headers=self._headers()
        )
        if response.status_code not in (200, 201, 202):
            raise SystemExit(f"job failed: {response.status_code} {response.text[:400]}")
        return response.json()

    def job(self, job_id: str) -> dict:
        response = self.http.get(f"/api/v1/quiz-generation-jobs/{job_id}")
        response.raise_for_status()
        return response.json()

    def sessions(self) -> list[dict]:
        response = self.http.get("/api/v1/quiz-sessions")
        response.raise_for_status()
        body = response.json()
        return body.get("items", body) if isinstance(body, dict) else body


def latest_designer_invocation(env: dict[str, str]) -> dict | None:
    state = Path(env.get("LOCAL_AGENT_STATE_DIR") or Path.home() / "AppData/Local/k12/local-agent")
    database = state / "ledger.sqlite3"
    if not database.is_file():
        return None
    connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    try:
        row = connection.execute(
            "SELECT invocation_id, status, phase, envelope FROM invocations "
            "WHERE agent_key = 'tutor-designer' ORDER BY updated_at DESC LIMIT 1"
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
        "phase": row["phase"],
        "model": meta.get("model"),
        "runtime_version": meta.get("runtime_version"),
        "finish_reason": meta.get("finish_reason"),
        "duration_ms": meta.get("duration_ms"),
    }


def summarize_job(job: dict) -> dict:
    return {
        "job_id": job.get("id"),
        "status": job.get("status"),
        "error_code": job.get("error_code"),
        "gateway_invocation_id": job.get("gateway_invocation_id"),
        "quiz_session_id": job.get("quiz_session_id"),
        "usage": job.get("usage"),
        "created_at": job.get("created_at"),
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
        chapter = client.junior_chapter()
        created = client.create_job(chapter)
        job = created.get("job") if isinstance(created.get("job"), dict) else created
        job_id = job.get("id") or job.get("job_id") or created.get("id") or created.get("job_id")
        if not job_id:
            raise SystemExit(f"job id missing in response: {json.dumps(created)[:400]}")
        deadline = time.monotonic() + args.timeout
        while time.monotonic() < deadline:
            raw = client.job(str(job_id))
            job = raw.get("job") if isinstance(raw.get("job"), dict) else raw
            if job.get("status") in {"SUCCEEDED", "FAILED", "CANCELLED"}:
                break
            time.sleep(1.0)
        report["job"] = summarize_job(job)
        report["chapter"] = {
            "chapter_id": chapter.get("chapter_id"),
            "stage": chapter.get("stage"),
            "revision": chapter.get("revision"),
        }
        report["sessions"] = [
            {"id": item.get("id"), "status": item.get("status")}
            for item in client.sessions()[:3]
        ]
        report["designer_invocation"] = latest_designer_invocation(env)
    finally:
        client.close()

    print(json.dumps(report, ensure_ascii=False, indent=2))
    ok = report.get("job", {}).get("status") == "SUCCEEDED"
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
