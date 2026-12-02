from __future__ import annotations

from types import SimpleNamespace

from app.config import Settings
from app.modules.codelab.router import _feedback_eligibility


def _settings(mode: str) -> Settings:
    return Settings(
        app_env="test",
        app_session_secret="t" * 40,
        test_database_url="postgresql+asyncpg://u:p@127.0.0.1:55434/k12r1_test",
        database_url="postgresql+asyncpg://u:p@127.0.0.1:55433/k12r1_dev",
        allowed_origins="http://127.0.0.1:15173",
        gateway_mode=mode,
        local_agent_base_url="http://127.0.0.1:18082" if mode == "local" else "",
    )


def _grade_run() -> SimpleNamespace:
    return SimpleNamespace(
        purpose="GRADE",
        status="SUCCEEDED",
        execution_status="SUCCEEDED",
        correctness_status="PASSED",
        deterministic_score=70,
        task_id="double",
        task_revision=1,
        result={
            "grading": {
                "schema_version": "k12.grading-result.v1",
                "task_id": "double",
                "task_revision": 1,
                "status": "PASSED",
                "deterministic_score": 70,
                "groups": [],
            }
        },
    )


def test_local_mode_enables_trusted_feedback(monkeypatch):
    monkeypatch.setenv("LOCAL_AGENT_TOKEN", "local-feedback-fixture")
    assert _feedback_eligibility(_grade_run(), _settings("local")) == (True, None)


def test_disabled_mode_keeps_feedback_unavailable():
    assert _feedback_eligibility(_grade_run(), _settings("disabled")) == (False, "AI_DISABLED")


def test_hybrid_v2_run_is_eligible_even_on_student_exception(monkeypatch):
    monkeypatch.setenv("LOCAL_AGENT_TOKEN", "local-feedback-fixture")
    failed_v2 = SimpleNamespace(
        purpose="GRADE",
        status="FAILED",
        execution_status="FAILED",
        correctness_status="FAILED",
        deterministic_score=0.0,
        task_id="double",
        task_revision=1,
        result={
            "grading": {
                "schema_version": "k12.grading-result.v2",
                "task_id": "double",
                "task_revision": 1,
                "status": "FAILED",
                "execution_score": 0.0,
                "total_score": 0.0,
                "score_scale": 100,
                "groups": [],
            }
        },
    )
    assert _feedback_eligibility(failed_v2, _settings("local")) == (True, None)
