"""Durable invocation ledger.

The ledger is the idempotency and crash-recovery record for the local agent
service. It is written before a worker starts and receives the terminal
envelope before the HTTP response is produced, so a restart cannot silently
re-run a model call and a completed call can still be retrieved.
"""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

TERMINAL = frozenset({"SUCCEEDED", "FAILED", "CANCELLED", "UPSTREAM_UNCERTAIN"})

_SCHEMA = """
CREATE TABLE IF NOT EXISTS invocations (
    invocation_id TEXT PRIMARY KEY,
    request_digest TEXT NOT NULL,
    operation TEXT NOT NULL,
    agent_key TEXT NOT NULL,
    asset_revision TEXT NOT NULL,
    status TEXT NOT NULL,
    cancel_requested INTEGER NOT NULL DEFAULT 0,
    worker_pid INTEGER,
    phase TEXT,
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL,
    envelope TEXT,
    error_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_invocations_status ON invocations(status, updated_at);
"""


class Ledger:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(str(path), check_same_thread=False, timeout=15)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.execute("PRAGMA synchronous=FULL")
            self._conn.executescript(_SCHEMA)
            self._conn.commit()

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    # -- helpers ---------------------------------------------------------
    @staticmethod
    def _row(row: sqlite3.Row | None) -> dict[str, Any] | None:
        return dict(row) if row is not None else None

    def _select(self, invocation_id: str) -> sqlite3.Row | None:
        return self._conn.execute(
            "SELECT * FROM invocations WHERE invocation_id = ?", (invocation_id,)
        ).fetchone()

    # -- admission -------------------------------------------------------
    def admit(
        self,
        *,
        invocation_id: str,
        request_digest: str,
        operation: str,
        agent_key: str,
        asset_revision: str,
    ) -> tuple[str, dict[str, Any] | None]:
        """Return (outcome, row).

        outcome is ``new``, ``replay`` (terminal row, same digest),
        ``in_progress`` (non-terminal row, same digest) or ``conflict``.
        """

        now = time.time()
        with self._lock:
            try:
                self._conn.execute("BEGIN IMMEDIATE")
                row = self._select(invocation_id)
                if row is not None:
                    self._conn.rollback()
                    current = self._row(row)
                    if current and current["request_digest"] != request_digest:
                        return "conflict", current
                    if current and current["status"] in TERMINAL:
                        return "replay", current
                    return "in_progress", current
                self._conn.execute(
                    """
                    INSERT INTO invocations (
                        invocation_id, request_digest, operation, agent_key,
                        asset_revision, status, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, 'ADMITTED', ?, ?)
                    """,
                    (
                        invocation_id,
                        request_digest,
                        operation,
                        agent_key,
                        asset_revision,
                        now,
                        now,
                    ),
                )
                self._conn.commit()
            except Exception:
                self._conn.rollback()
                raise
            return "new", None

    # -- lifecycle -------------------------------------------------------
    def mark_running(self, invocation_id: str, worker_pid: int | None) -> None:
        with self._lock:
            self._conn.execute(
                "UPDATE invocations SET status='RUNNING', worker_pid=?, updated_at=? "
                "WHERE invocation_id=? AND status='ADMITTED'",
                (worker_pid, time.time(), invocation_id),
            )
            self._conn.commit()

    def set_phase(self, invocation_id: str, phase: str) -> None:
        with self._lock:
            self._conn.execute(
                "UPDATE invocations SET phase=?, updated_at=? WHERE invocation_id=?",
                (phase, time.time(), invocation_id),
            )
            self._conn.commit()

    def finish(
        self,
        invocation_id: str,
        status: str,
        envelope: dict[str, Any] | None,
        *,
        error: dict[str, Any] | None = None,
    ) -> bool:
        """Store a terminal envelope once. Returns False if already terminal."""

        with self._lock:
            row = self._select(invocation_id)
            if row is None or row["status"] in TERMINAL:
                return False
            self._conn.execute(
                "UPDATE invocations SET status=?, envelope=?, error_json=?, updated_at=? "
                "WHERE invocation_id=?",
                (
                    status,
                    json.dumps(envelope, ensure_ascii=False) if envelope is not None else None,
                    json.dumps(error, ensure_ascii=False) if error is not None else None,
                    time.time(),
                    invocation_id,
                ),
            )
            self._conn.commit()
            return True

    def request_cancel(self, invocation_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._select(invocation_id)
            if row is None:
                return None
            if row["status"] not in TERMINAL:
                self._conn.execute(
                    "UPDATE invocations SET cancel_requested=1, updated_at=? WHERE invocation_id=?",
                    (time.time(), invocation_id),
                )
                self._conn.commit()
            return self._row(self._select(invocation_id))

    def cancel_requested(self, invocation_id: str) -> bool:
        with self._lock:
            row = self._select(invocation_id)
            return bool(row and row["cancel_requested"])

    def get(self, invocation_id: str) -> dict[str, Any] | None:
        with self._lock:
            return self._row(self._select(invocation_id))

    # -- recovery --------------------------------------------------------
    def sweep_uncertain(self, older_than_seconds: float) -> int:
        """Mark abandoned non-terminal invocations as uncertain.

        A row whose worker died may have already sent the model request, so it
        must never be retried automatically.
        """

        cutoff = time.time() - older_than_seconds
        changed = 0
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM invocations "
                "WHERE status IN ('ADMITTED','RUNNING') AND updated_at < ?",
                (cutoff,),
            ).fetchall()
            for row in rows:
                envelope = {
                    "schema_version": "k12.agent.result.v1",
                    "invocation_id": row["invocation_id"],
                    "operation": row["operation"],
                    "status": "UPSTREAM_UNCERTAIN",
                    "data": None,
                    "error": {
                        "code": "UPSTREAM_UNCERTAIN",
                        "retry_hint": "NEW_ATTEMPT",
                        "message": "local worker stopped before reporting a terminal result",
                    },
                    "meta": {
                        "agent_key": row["agent_key"],
                        "asset_revision": row["asset_revision"],
                        "runtime_version": None,
                        "model": None,
                        "finish_reason": None,
                        "duration_ms": None,
                        "usage": None,
                    },
                }
                self._conn.execute(
                    "UPDATE invocations SET status='UPSTREAM_UNCERTAIN', envelope=?, updated_at=? "
                    "WHERE invocation_id=?",
                    (
                        json.dumps(envelope, ensure_ascii=False),
                        time.time(),
                        row["invocation_id"],
                    ),
                )
                changed += 1
            self._conn.commit()
        return changed

    def purge_expired(self, ttl_seconds: float) -> int:
        cutoff = time.time() - ttl_seconds
        with self._lock:
            cursor = self._conn.execute(
                "DELETE FROM invocations WHERE status IN "
                "('SUCCEEDED','FAILED','CANCELLED','UPSTREAM_UNCERTAIN') AND updated_at < ?",
                (cutoff,),
            )
            self._conn.commit()
            return cursor.rowcount
