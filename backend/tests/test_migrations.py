from __future__ import annotations

import asyncio
import os
import subprocess
import sys
from pathlib import Path

import asyncpg
import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy.engine import make_url

from app.core.clean_test_database import clean_test_database_url, empty_clean_test_schema
from app.core.test_database import UnsafeTestDatabase, validate_test_database_url

BACKEND = Path(__file__).resolve().parents[1]


def _migration_head() -> str:
    return ScriptDirectory.from_config(Config(str(BACKEND / "alembic.ini"))).get_current_head()


def _run_upgrade(url: str) -> None:
    env = os.environ.copy()
    env["APP_ENV"] = "test"
    env["TEST_DATABASE_URL"] = url
    subprocess.run(
        [sys.executable, "-m", "alembic", "-c", "alembic.ini", "upgrade", "head"],
        cwd=BACKEND,
        env=env,
        check=True,
    )


@pytest.mark.asyncio
async def test_t04_baseline_upgrade_is_idempotent(test_settings):
    _run_upgrade(test_settings.active_database_url)
    _run_upgrade(test_settings.active_database_url)
    connection = await asyncpg.connect(
        test_settings.active_database_url.replace("postgresql+asyncpg", "postgresql")
    )
    try:
        revision = await connection.fetchval("SELECT version_num FROM alembic_version")
        tables = await connection.fetch(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
        )
        constraints = await connection.fetch(
            "SELECT conname FROM pg_constraint WHERE contype = 'c' ORDER BY conname"
        )
        binding_columns = await connection.fetch(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = 'teaching_remote_bindings'"
        )
        session_columns = await connection.fetch(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = 'teaching_lesson_sessions'"
        )
        run_columns = await connection.fetch(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = 'teaching_agent_runs'"
        )
        quiz_columns = await connection.fetch(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = 'assessment_quiz_sessions'"
        )
        memory_columns = await connection.fetch(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = 'personal_memory_items'"
        )
        trace_columns = await connection.fetch(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = 'context_request_traces'"
        )
    finally:
        await connection.close()
    assert revision == _migration_head()
    assert {"remote_scope", "remote_metadata"} <= {row["column_name"] for row in binding_columns}
    assert {"conversation_type", "title", "archived_at"} <= {
        row["column_name"] for row in session_columns
    }
    assert "scene_snapshot" in {row["column_name"] for row in run_columns}
    assert "is_favorite" in {row["column_name"] for row in quiz_columns}
    assert "statement_basis" in {row["column_name"] for row in memory_columns}
    assert {
        "run_id",
        "owner_user_id",
        "budget",
        "sections",
        "decision",
        "usage",
        "duration_ms",
    } <= {row["column_name"] for row in trace_columns}
    assert {
        "identity_users",
        "auth_sessions",
        "learner_profiles",
        "login_attempts",
        "content_courses",
        "content_chapters",
        "content_releases",
        "content_chapter_revisions",
        "content_knowledge_points",
        "content_revision_knowledge_points",
        "content_chapter_review_states",
        "content_reading_events",
        "teaching_lesson_sessions",
        "teaching_agent_runs",
        "teaching_messages",
        "teaching_remote_bindings",
        "learning_policy_snapshots",
        "assessment_designer_sessions",
        "assessment_generation_jobs",
        "assessment_quiz_drafts",
        "assessment_quiz_sessions",
        "assessment_quiz_questions",
        "assessment_quiz_attempts",
        "assessment_quiz_hint_events",
        "assessment_quiz_review_links",
        "learning_quiz_evidence",
        "learning_evidence",
        "teaching_phase_events",
        "learning_evidence_items",
        "learning_observations",
        "memory_candidates",
        "memory_events",
        "recommendation_snapshots",
        "recommendation_feedback",
        "recommendation_feedback_events",
        "resource_items",
        "resource_variants",
        "resource_chapter_links",
        "resource_knowledge_points",
        "authoring_jobs",
        "authoring_packages",
        "authoring_artifacts",
        "authoring_reviews",
        "authoring_publications",
        "codelab_task_revisions",
        "codelab_code_drafts",
        "codelab_code_runs",
        "privacy_deletion_requests",
        "learning_bookmarks",
        "learning_open_events",
        "learning_picturebook_progress",
        "memory_documents",
        "memory_document_versions",
        "memory_context_states",
    } <= {row["tablename"] for row in tables}
    constraint_names = {row["conname"] for row in constraints}
    assert {
        "ck_identity_users_username",
        "ck_auth_sessions_token_hash_sha256",
        "ck_learner_profiles_preferred_style",
        "ck_learner_profiles_voice_preference",
        "ck_learner_profiles_interests_array",
        "ck_teaching_runs_status",
        "ck_teaching_runs_attempt",
        "ck_teaching_sessions_stage",
        "ck_teaching_messages_role",
        "ck_teaching_bindings_kind",
        "ck_teaching_sessions_conversation_type",
        "ck_teaching_sessions_conversation_target",
        "ck_teaching_sessions_phase",
        "ck_teaching_sessions_lifecycle",
        "ck_assessment_job_status",
        "ck_assessment_draft_status",
        "ck_assessment_quiz_session_status",
        "ck_assessment_attempt_shape",
        "ck_assessment_hint_level",
        "ck_assessment_draft_human_requires_reviewer",
        "ck_learning_policy_evidence_level",
        "ck_learning_evidence_kind",
        "ck_learning_evidence_items_kind",
        "ck_learning_evidence_items_kps_array",
        "ck_learning_observations_level",
        "ck_learning_observations_revision",
        "ck_memory_candidates_status",
        "ck_memory_candidates_revision",
        "ck_memory_events_action",
        "ck_recommendation_snapshots_revision",
        "ck_recommendation_snapshots_primary",
        "ck_recommendation_feedback_state",
        "ck_resource_items_kind",
        "ck_resource_items_stage",
        "ck_resource_items_grade_range",
        "ck_resource_items_source_kind",
        "ck_resource_items_license",
        "ck_resource_items_review_status",
        "ck_resource_items_publication_status",
        "ck_resource_items_fixture_kind",
        "ck_resource_items_human_review_actor",
        "ck_resource_items_slug",
        "ck_resource_variants_variant",
        "ck_resource_variants_size",
        "ck_resource_variants_sha256",
        "ck_resource_variants_no_traversal",
        "ck_resource_variants_relative",
        "ck_resource_variants_no_backslash",
        "ck_recommendation_feedback_action",
        "ck_authoring_jobs_status",
        "ck_authoring_jobs_budget",
        "ck_authoring_packages_status",
        "ck_authoring_packages_revision",
        "ck_authoring_packages_asset_requests_array",
        "ck_authoring_artifacts_kind",
        "ck_authoring_artifacts_size",
        "ck_authoring_artifacts_sha256",
        "ck_authoring_artifacts_key_safe",
        "ck_authoring_reviews_actor_kind",
        "ck_authoring_reviews_decision",
        "ck_authoring_publications_revision",
        "ck_authoring_publications_sha256",
        "ck_codelab_task_revision_positive",
        "ck_codelab_task_status",
        "ck_codelab_task_review_status",
        "ck_codelab_task_io_contract_object",
        "ck_codelab_task_examples_array",
        "ck_codelab_task_manifest_object",
        "ck_codelab_task_binding_object",
        "ck_codelab_task_definition_sha256",
        "ck_codelab_draft_revision_positive",
        "ck_codelab_draft_code_sha256",
        "ck_codelab_run_revision_positive",
        "ck_codelab_run_code_sha256",
        "ck_codelab_run_status",
        "ck_codelab_run_execution_status",
        "ck_codelab_run_correctness_status",
        "ck_codelab_run_feedback_status",
        "ck_privacy_delete_status",
        "ck_privacy_delete_platform_status",
        "ck_codelab_draft_revision",
        "ck_codelab_draft_scope_key",
        "ck_codelab_run_scope_key",
        "ck_codelab_run_purpose",
        "ck_memory_documents_category",
        "ck_memory_documents_revision",
        "ck_memory_documents_title",
        "ck_memory_documents_content_length",
        "ck_memory_document_versions_category",
        "ck_memory_document_versions_action",
        "ck_memory_document_versions_revision",
        "ck_memory_document_versions_title",
        "ck_memory_document_versions_content_length",
        "ck_memory_context_states_revision",
        "ck_teaching_runs_memory_revision",
        "ck_personal_memory_statement_basis",
        "ck_context_traces_status",
        "ck_context_traces_mode",
        "ck_context_traces_duration",
        "ck_context_traces_sections",
        "ck_context_traces_decision",
        "ck_context_traces_budget",
        "ck_learning_bookmarks_target_kind",
        "ck_learning_bookmarks_target_id",
        "ck_learning_bookmarks_title",
        "ck_learning_open_events_target_kind",
        "ck_learning_open_events_target_id",
        "ck_learning_open_events_title",
        "ck_picturebook_story_id",
        "ck_picturebook_page_index",
    } <= constraint_names


@pytest.mark.asyncio
async def test_clean_test_baseline_upgrade_is_idempotent(test_settings):
    async with empty_clean_test_schema(test_settings.active_database_url) as clean_url:
        _run_upgrade(clean_url)
        _run_upgrade(clean_url)
        connection = await asyncpg.connect(clean_url.replace("postgresql+asyncpg", "postgresql"))
        try:
            revision = await connection.fetchval("SELECT version_num FROM alembic_version")
            triggers = await connection.fetch(
                "SELECT tgname FROM pg_trigger WHERE NOT tgisinternal ORDER BY tgname"
            )
        finally:
            await connection.close()
    assert revision == _migration_head()
    assert {
        "content_chapter_revisions_immutable",
        "content_review_state_guard",
        "resource_publication_guard_trigger",
        "authoring_human_approval_guard",
        "authoring_publication_guard",
        "codelab_task_revisions_immutable",
    } <= {row["tgname"] for row in triggers}


def test_development_database_is_rejected_before_migration(test_settings):
    dev_url = test_settings.active_database_url.replace(":55434/", ":55433/").replace(
        "k12r1_test", "k12r1_dev"
    )
    with pytest.raises(UnsafeTestDatabase):
        validate_test_database_url(dev_url)


def test_clean_database_is_derived_and_cannot_be_the_base(test_settings):
    base = test_settings.active_database_url
    clean = clean_test_database_url(base)
    assert make_url(clean).database == make_url(base).database.removesuffix("_test") + "_clean_test"
    with pytest.raises(UnsafeTestDatabase):
        clean_test_database_url(clean)


@pytest.mark.asyncio
async def test_clean_schema_starts_empty_on_every_run(test_settings):
    for _ in range(2):
        async with empty_clean_test_schema(test_settings.active_database_url) as url:
            connection = await asyncpg.connect(url.replace("postgresql+asyncpg", "postgresql"))
            try:
                assert not await connection.fetchval(
                    "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'"
                )
                await connection.execute("CREATE TABLE migration_reset_probe (id integer)")
            finally:
                await connection.close()


@pytest.mark.asyncio
async def test_clean_migration_runs_are_serialized(test_settings):
    entered = asyncio.Event()

    async def second_run():
        async with empty_clean_test_schema(test_settings.active_database_url):
            entered.set()

    async with empty_clean_test_schema(test_settings.active_database_url):
        pending = asyncio.create_task(second_run())
        await asyncio.sleep(0.1)
        assert not entered.is_set()
    await asyncio.wait_for(pending, timeout=5)
    assert entered.is_set()
