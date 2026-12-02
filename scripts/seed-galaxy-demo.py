#!/usr/bin/env python
"""Populate realistic learning activity for the 3D Knowledge Galaxy demo via HTTP.

Uses only the public student API (reading events, real Designer quiz generation,
student-side quiz answering without bypassing answer isolation, and recommendation
refresh) so the synthetic demo account has genuine READ, EMERGING, CONSISTENT and
open-mistake stars ready for live presentation.

Usage:
    python scripts/seed-galaxy-demo.py
    python scripts/seed-galaxy-demo.py --read-chapters 5 --quiz-chapters 2 --json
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


class GalaxySeeder:
    def __init__(self, base_url: str) -> None:
        self.http = httpx.Client(base_url=base_url, timeout=30.0, trust_env=False)
        self.csrf = ""

    def close(self) -> None:
        self.http.close()

    def _headers(self) -> dict[str, str]:
        return {"X-CSRF-Token": self.csrf, "Origin": "http://127.0.0.1:15173"}

    def login(self, username: str, password: str) -> None:
        self.csrf = self.http.get("/api/v1/auth/csrf").json()["csrf_token"]
        res = self.http.post(
            "/api/v1/auth/login",
            json={"username": username, "password": password},
            headers=self._headers(),
        )
        if res.status_code != 200:
            raise SystemExit(f"login failed: {res.status_code} {res.text[:300]}")
        self.csrf = self.http.get("/api/v1/auth/csrf").json()["csrf_token"]

    def visible_chapters(self) -> list[dict]:
        res = self.http.get("/api/v1/courses")
        res.raise_for_status()
        chapters: list[dict] = []
        for course in res.json().get("items", []):
            for chapter in course.get("chapters", []):
                chapters.append({**chapter, "course_title": course.get("title", "")})
        # Prefer non-fixture curriculum chapters first.
        chapters.sort(key=lambda c: (bool(c.get("is_test_fixture")), c.get("course_slug", ""), c.get("order_index", 0)))
        return chapters

    def record_read(self, chapter: dict) -> None:
        res = self.http.post(
            "/api/v1/reading-events",
            json={
                "client_event_id": f"galaxy-demo-read-{uuid.uuid4().hex[:12]}",
                "chapter_id": chapter["chapter_id"],
                "revision": chapter.get("revision", 1),
                "event_kind": "ENTER",
            },
            headers=self._headers(),
        )
        res.raise_for_status()

    def generate_and_wait_quiz(self, chapter: dict, timeout_s: float = 120.0) -> str | None:
        body = {
            "chapter_id": chapter["chapter_id"],
            "chapter_revision": chapter.get("revision"),
            "idempotency_key": f"galaxy-demo-{uuid.uuid4().hex[:16]}",
            "ordinary_question_count": 2,
            "ordinary_question_types": ["SINGLE_CHOICE"],
            "difficulty": "EASY",
        }
        res = self.http.post("/api/v1/quiz-generation-jobs", json=body, headers=self._headers())
        if res.status_code not in (200, 201, 202):
            return None
        data = res.json()
        if data.get("quiz") and data["quiz"].get("id"):
            return str(data["quiz"]["id"])
        job_id = data["job"]["id"]
        deadline = time.monotonic() + timeout_s
        while time.monotonic() < deadline:
            poll = self.http.get(f"/api/v1/quiz-generation-jobs/{job_id}")
            poll.raise_for_status()
            job = poll.json()["job"]
            status = job.get("status")
            if status == "SUCCEEDED":
                return job.get("quiz_session_id")
            if status in ("FAILED", "REJECTED"):
                return None
            time.sleep(1.5)
        return None

    def answer_quiz(self, quiz_id: str, *, retry_until_right: bool) -> dict:
        session = self.http.get(f"/api/v1/quiz-sessions/{quiz_id}")
        session.raise_for_status()
        quiz = session.json()
        summary = {"quiz_id": quiz_id, "answered": 0, "correct": 0}
        for idx, question in enumerate(quiz.get("questions", [])):
            options = [opt["key"] for opt in (question.get("options") or []) if "key" in opt]
            if not options:
                continue
            max_tries = min(len(options), int(question.get("max_attempts") or 2)) if retry_until_right else 1
            start = idx % len(options)
            for attempt in range(max_tries):
                choice = options[(start + attempt) % len(options)]
                ans = self.http.post(
                    f"/api/v1/quiz-sessions/{quiz_id}/questions/{question['id']}/answers",
                    json={"answer": choice, "idempotency_key": f"gd-{uuid.uuid4().hex[:14]}"},
                    headers=self._headers(),
                )
                if ans.status_code != 200:
                    break
                payload = ans.json()
                summary["answered"] += 1
                if payload.get("is_correct"):
                    summary["correct"] += 1
                    break
        return summary

    def refresh_and_read_galaxy(self) -> dict:
        self.http.post("/api/v1/recommendation/refresh", headers=self._headers())
        res = self.http.get("/api/v1/learning/galaxy")
        res.raise_for_status()
        return res.json()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed realistic learning activity for 3D Knowledge Galaxy.")
    parser.add_argument("--base-url", default="http://127.0.0.1:18081")
    parser.add_argument("--stage", choices=("lower", "junior", "senior"), default="junior")
    parser.add_argument("--read-chapters", type=int, default=5)
    parser.add_argument("--quiz-chapters", type=int, default=2)
    parser.add_argument("--timeout", type=float, default=120.0)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    env = load_runtime_env()
    key_prefix = {
        "lower": "DEMO_STUDENT_LOWER",
        "junior": "DEMO_STUDENT_JUNIOR",
        "senior": "DEMO_STUDENT_SENIOR",
    }[args.stage]
    username = require(env, f"{key_prefix}_USERNAME")
    password = require(env, f"{key_prefix}_PASSWORD")

    seeder = GalaxySeeder(args.base_url)
    try:
        seeder.login(username, password)
        chapters = seeder.visible_chapters()
        if not chapters:
            raise SystemExit("no visible chapters for this account")

        read_targets = chapters[: max(args.read_chapters, 0)]
        for ch in read_targets:
            seeder.record_read(ch)

        quiz_results = []
        for idx, ch in enumerate(read_targets[: max(args.quiz_chapters, 0)]):
            quiz_id = seeder.generate_and_wait_quiz(ch, timeout_s=args.timeout)
            if not quiz_id:
                quiz_results.append({"chapter_id": ch["chapter_id"], "title": ch["title"], "status": "SKIPPED"})
                continue
            # First quiz retries across options to produce CONSISTENT stars; later ones answer once
            # so authentic right/wrong outcomes naturally surface EMERGING / open-mistake stars.
            res = seeder.answer_quiz(quiz_id, retry_until_right=(idx == 0))
            quiz_results.append({"chapter_id": ch["chapter_id"], "title": ch["title"], **res})

        galaxy = seeder.refresh_and_read_galaxy()
    finally:
        seeder.close()

    report = {
        "account_stage": galaxy.get("stage"),
        "read_chapters_seeded": len(read_targets),
        "quizzes": quiz_results,
        "galaxy_totals": galaxy.get("totals"),
    }
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(f"Galaxy demo data seeded for stage={report['account_stage']}:")
        print(f"  Chapters read: {report['galaxy_totals']['chapters_read']}/{report['galaxy_totals']['chapters']}")
        print(f"  Total answers: {report['galaxy_totals']['answers']}")
        print(f"  Consistent KPs: {report['galaxy_totals']['points_consistent']}")
        print(f"  Open mistakes: {report['galaxy_totals']['open_mistakes']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
