from __future__ import annotations

import os
from functools import lru_cache
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

SESSION_COOKIE_NAME = "sl_session"
CSRF_COOKIE_NAME = "sl_csrf"


class Settings(BaseSettings):
    """Runtime settings loaded only from the process environment.

    No dotenv file is read. Deployment must inject values through its secret
    manager so an old project's .env cannot silently become authoritative.
    """

    model_config = SettingsConfigDict(env_file=None, extra="ignore", case_sensitive=False)

    app_name: str = "霜铃 K12 本地业务服务"
    app_version: str = "0.2.0"
    app_env: Literal["development", "test", "production"] = "development"
    app_session_secret: str | None = None
    deepseek_tts_api_key: SecretStr | None = None
    database_url: str | None = None
    test_database_url: str | None = None
    allowed_origins: str = Field(default="http://127.0.0.1:15173")
    cookie_secure: bool = False
    session_ttl_seconds: int = Field(default=8 * 60 * 60, ge=300, le=30 * 24 * 60 * 60)
    login_rate_limit_attempts: int = Field(default=5, ge=1, le=100)
    login_rate_limit_window_seconds: int = Field(default=300, ge=10, le=3600)
    demo_quick_login_password: SecretStr | None = Field(default=None, max_length=256)
    argon2_time_cost: int = Field(default=3, ge=1, le=10)
    argon2_memory_cost_kib: int = Field(default=65536, ge=8192, le=1048576)
    argon2_parallelism: int = Field(default=1, ge=1, le=4)
    gateway_mode: Literal["disabled", "fixture", "knodo", "local"] = "disabled"
    knodo_base_url: str | None = None
    knodo_token_env_var: str = Field(default="KNODO_PAT", min_length=1, max_length=64)
    # Local DSH agent service. Business modules never import its SDK; they only
    # see the gateway. Per-agent routing lives in the AI registry, not here.
    local_agent_base_url: str | None = None
    local_agent_token_env_var: str = Field(default="LOCAL_AGENT_TOKEN", min_length=1, max_length=64)
    local_agent_timeout_seconds: float = Field(default=90.0, ge=5.0, le=600.0)
    # Operations kill switch: false makes every LOCAL agent fail closed instead
    # of silently falling back to Knodo or another model.
    agent_local_enabled: bool = True
    knodo_tutor_bot_id: str | None = Field(
        default=None, min_length=1, max_length=128, pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]*$"
    )
    knodo_tutor_workspace_id: str | None = Field(
        default=None, min_length=1, max_length=128, pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]*$"
    )
    knodo_designer_bot_id: str | None = Field(
        default=None, min_length=1, max_length=128, pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]*$"
    )
    knodo_designer_workspace_id: str | None = Field(
        default=None, min_length=1, max_length=128, pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]*$"
    )
    # Zero means unlimited local Knodo calls. A positive value enables the
    # optional durable request cap without automatically retrying failed calls.
    knodo_max_requests: int = Field(default=0, ge=0)
    knodo_budget_ledger_path: str = Field(
        default="storage/private/knodo-request-budget.json", min_length=1, max_length=400
    )
    gateway_timeout_seconds: float = Field(default=20.0, ge=1.0, le=120.0)
    # Bot Chat streams may spend much longer than a non-streaming operation.
    # This is one bounded attempt, never an automatic retry.
    knodo_stream_timeout_seconds: float = Field(default=300.0, ge=30.0, le=600.0)
    knodo_designer_timeout_seconds: float = Field(default=300.0, ge=30.0, le=600.0)
    gateway_max_output_bytes: int = Field(default=262144, ge=1024, le=4194304)
    teaching_autorun: bool = True  # API schedules the in-process worker per run
    authoring_autorun: bool = True  # API schedules the in-process Designer worker per job
    assessment_autorun: bool = True  # API schedules one in-process student generation attempt
    teaching_fixture_delay_seconds: float = Field(default=0.0, ge=0.0, le=10.0)
    teaching_lease_seconds: int = Field(default=60, ge=10, le=600)
    teaching_sse_poll_seconds: float = Field(default=0.25, ge=0.02, le=2.0)
    teaching_sse_heartbeat_seconds: float = Field(default=15.0, ge=1.0, le=60.0)
    quiz_max_attempts_per_question: int = Field(default=2, ge=1, le=5)
    quiz_max_hints_per_question: int = Field(default=3, ge=1, le=3)
    # T18: conservative bounds for evidence projection and context injection.
    growth_projection_max_events: int = Field(default=200, ge=10, le=2000)
    growth_context_evidence_limit: int = Field(default=6, ge=0, le=8)
    growth_context_memory_limit: int = Field(default=4, ge=0, le=6)
    memory_coalesce_seconds: int = Field(default=30, ge=0, le=300)
    memory_max_wait_seconds: int = Field(default=120, ge=1, le=600)
    memory_extract_timeout_seconds: float = Field(default=90, ge=5, le=300)
    # V4 memory governance: an ACTIVE row with an unverified basis stays usable
    # by default but is injected with an explicit marker; these switches let an
    # operator stop injecting it entirely without touching stored status.
    memory_inject_unknown_basis: bool = True
    memory_inject_source_deleted: bool = True
    # T19: conservative bounds for the single next-step decision.
    recommendation_evidence_limit: int = Field(default=100, ge=10, le=500)
    recommendation_memory_limit: int = Field(default=4, ge=0, le=6)
    # V4 context layer. Characters, tokens and payload bytes are independent
    # limits and are never substituted for each other; see app/modules/context/.
    context_model_window_tokens: int = Field(default=65_536, ge=8_192, le=1_000_000)
    context_request_token_budget: int = Field(default=32_000, ge=2_000, le=200_000)
    context_system_reserve_tokens: int = Field(default=13_000, ge=0, le=100_000)
    context_output_reserve_tokens: int = Field(default=2_048, ge=0, le=65_536)
    context_safety_reserve_tokens: int = Field(default=1_024, ge=0, le=65_536)
    context_render_overhead_tokens: int = Field(default=300, ge=0, le=10_000)
    context_max_payload_bytes: int = Field(default=200_000, ge=4_096, le=262_144)
    context_student_input_chars: int = Field(default=8_000, ge=1_000, le=8_000)
    context_token_estimate_scale: float = Field(default=1.0, ge=0.5, le=3.0)
    context_max_message_tokens: int = Field(default=30_000, ge=1_000, le=200_000)
    context_metadata_token_budget: int = Field(default=2_000, ge=200, le=10_000)
    context_knowledge_tokens: int = Field(default=12_000, ge=0, le=60_000)
    context_knowledge_source_chars: int = Field(default=4_000, ge=200, le=8_000)
    context_memory_tokens: int = Field(default=4_000, ge=0, le=20_000)
    context_evidence_tokens: int = Field(default=2_000, ge=0, le=10_000)
    # Rollout switches: off = legacy assembly, shadow = build both and send the
    # legacy result, on = send the new Context Builder package.
    context_builder_mode: Literal["off", "shadow", "on"] = "shadow"
    context_history_mode: Literal["off", "free", "all"] = "free"
    context_episodic_mode: Literal["off", "on"] = "off"
    context_recent_history_chars: int = Field(default=2_400, ge=0, le=8_000)
    context_recent_history_tokens: int = Field(default=1_400, ge=0, le=10_000)
    context_lesson_history_messages: int = Field(default=6, ge=0, le=20)
    context_episodic_limit: int = Field(default=3, ge=0, le=8)
    context_episodic_window_days: int = Field(default=90, ge=1, le=730)
    context_episodic_scan_messages: int = Field(default=400, ge=20, le=5_000)
    context_episodic_min_score: float = Field(default=2.0, ge=0.0, le=100.0)
    context_trace_enabled: bool = True
    context_trace_stale_minutes: int = Field(default=15, ge=1, le=1440)
    context_trace_retention_days: int = Field(default=30, ge=1, le=3650)
    # V4 context layer. Characters, tokens and payload bytes are independent
    # limits and are never substituted for each other; see app/modules/context/.
    context_model_window_tokens: int = Field(default=65_536, ge=8_192, le=1_000_000)
    context_request_token_budget: int = Field(default=32_000, ge=2_000, le=200_000)
    context_system_reserve_tokens: int = Field(default=13_000, ge=0, le=100_000)
    context_output_reserve_tokens: int = Field(default=2_048, ge=0, le=65_536)
    context_safety_reserve_tokens: int = Field(default=1_024, ge=0, le=65_536)
    context_render_overhead_tokens: int = Field(default=300, ge=0, le=10_000)
    context_max_payload_bytes: int = Field(default=200_000, ge=4_096, le=262_144)
    context_student_input_chars: int = Field(default=8_000, ge=1_000, le=8_000)
    context_token_estimate_scale: float = Field(default=1.0, ge=0.5, le=3.0)
    context_knowledge_tokens: int = Field(default=12_000, ge=0, le=60_000)
    context_memory_tokens: int = Field(default=4_000, ge=0, le=20_000)
    context_evidence_tokens: int = Field(default=2_000, ge=0, le=10_000)
    # Rollout switches: off = legacy assembly, shadow = build both and send the
    # legacy result, on = send the new Context Builder package.
    context_builder_mode: Literal["off", "shadow", "on"] = "shadow"
    context_history_mode: Literal["off", "free", "all"] = "free"
    context_episodic_mode: Literal["off", "on"] = "off"
    context_recent_history_chars: int = Field(default=2_400, ge=0, le=8_000)
    context_recent_history_messages: int = Field(default=12, ge=0, le=20)
    # Pre-V4 free-chat window. ``off`` and ``shadow`` still send this so a
    # rollback restores the old assembly and shadow stays a true observation.
    context_legacy_history_chars: int = Field(default=4_000, ge=0, le=8_000)
    context_legacy_history_messages: int = Field(default=12, ge=0, le=20)
    context_legacy_history_user_chars: int = Field(default=1_200, ge=100, le=4_000)
    context_legacy_history_assistant_chars: int = Field(default=1_200, ge=100, le=4_000)
    context_episodic_chars: int = Field(default=800, ge=0, le=4_000)
    context_lesson_history_messages: int = Field(default=6, ge=0, le=20)
    context_episodic_limit: int = Field(default=3, ge=0, le=8)
    context_episodic_window_days: int = Field(default=90, ge=1, le=730)
    context_episodic_min_score: float = Field(default=2.0, ge=0.0, le=100.0)
    # Heuristic weights for lexical history retrieval; tune with the fixture
    # cases in backend/tests/fixtures/context_retrieval_cases.json.
    context_episodic_w_term: float = Field(default=2.0, ge=0.0, le=10.0)
    context_episodic_w_alias: float = Field(default=2.0, ge=0.0, le=10.0)
    context_episodic_w_phrase: float = Field(default=1.5, ge=0.0, le=10.0)
    context_episodic_w_chapter: float = Field(default=1.0, ge=0.0, le=10.0)
    context_episodic_w_recency: float = Field(default=0.5, ge=0.0, le=10.0)
    context_episodic_w_role: float = Field(default=0.3, ge=0.0, le=10.0)
    context_trace_enabled: bool = True
    context_trace_stale_minutes: int = Field(default=15, ge=1, le=1440)
    context_trace_retention_days: int = Field(default=30, ge=1, le=3650)
    # T20: restricted local storage for registered learning resources.
    resource_storage_root: str = Field(default="storage/resources", min_length=1, max_length=400)
    resource_upload_max_bytes: int = Field(default=20 * 1024 * 1024, ge=1024, le=200 * 1024 * 1024)
    resource_ticket_ttl_seconds: int = Field(default=120, ge=15, le=900)
    # T22: authoring (教研) generation budget and artefact roots.
    authoring_max_attempts: int = Field(default=2, ge=1, le=5)
    authoring_lease_seconds: int = Field(default=120, ge=10, le=3600)
    authoring_fixture_delay_seconds: float = Field(default=0.0, ge=0.0, le=10.0)
    authoring_artifact_root: str = Field(default="storage/authoring", min_length=1, max_length=400)
    authoring_bundle_root: str = Field(
        default="platform/knodo/bundles/authoring", min_length=1, max_length=400
    )
    # T26 local bridge: FastAPI never owns Docker; a loopback runner process does.
    codelab_runner_url: str | None = None
    codelab_runner_token: str | None = None
    codelab_autorun: bool = True

    @field_validator(
        "knodo_tutor_bot_id",
        "knodo_tutor_workspace_id",
        "knodo_designer_bot_id",
        "knodo_designer_workspace_id",
        mode="before",
    )
    @classmethod
    def empty_bootstrap_target(cls, value):
        # The runtime template leaves optional legacy pairs blank after migration.
        return None if value == "" else value

    @model_validator(mode="after")
    def validate_runtime(self) -> Settings:
        if not self.app_session_secret or len(self.app_session_secret) < 32:
            raise ValueError("APP_SESSION_SECRET must contain at least 32 characters")
        if not self.origins:
            raise ValueError("ALLOWED_ORIGINS must contain at least one origin")
        if self.app_env == "production":
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true in production")
            if any(not origin.startswith("https://") for origin in self.origins):
                raise ValueError("production ALLOWED_ORIGINS must use https")
        if self.gateway_mode == "fixture" and self.app_env == "production":
            raise ValueError("GATEWAY_MODE=fixture is forbidden in production")
        if self.local_agent_base_url:
            parsed_local = urlsplit(self.local_agent_base_url)
            if (
                parsed_local.scheme not in ("http", "https")
                or not parsed_local.hostname
                or parsed_local.username is not None
                or parsed_local.password is not None
                or parsed_local.path not in ("", "/")
                or parsed_local.query
                or parsed_local.fragment
            ):
                raise ValueError("LOCAL_AGENT_BASE_URL must be a bare http(s) origin")
            if parsed_local.hostname not in ("127.0.0.1", "localhost", "::1"):
                raise ValueError("LOCAL_AGENT_BASE_URL must stay on the loopback interface")
        if self.gateway_mode == "local":
            if not self.local_agent_base_url:
                raise ValueError("LOCAL_AGENT_BASE_URL is required when GATEWAY_MODE=local")
            if not self.agent_local_enabled:
                raise ValueError("AGENT_LOCAL_ENABLED must not be false when GATEWAY_MODE=local")
            if not os.environ.get(self.local_agent_token_env_var):
                raise ValueError(
                    f"{self.local_agent_token_env_var} must be set when GATEWAY_MODE=local"
                )
        if self.gateway_mode == "knodo":
            if not self.knodo_base_url:
                raise ValueError("KNODO_BASE_URL is required when GATEWAY_MODE=knodo")
            parsed = urlsplit(self.knodo_base_url)
            if (
                parsed.scheme != "https"
                or not parsed.hostname
                or parsed.username is not None
                or parsed.password is not None
                or parsed.path not in ("", "/")
                or parsed.query
                or parsed.fragment
            ):
                raise ValueError("KNODO_BASE_URL must be a bare HTTPS origin")
            if not os.environ.get(self.knodo_token_env_var):
                raise ValueError(f"{self.knodo_token_env_var} must be set when GATEWAY_MODE=knodo")
            # Legacy pairs are optional once targets live in the AI registry.
            for role in ("tutor", "designer"):
                bot = getattr(self, f"knodo_{role}_bot_id")
                workspace = getattr(self, f"knodo_{role}_workspace_id")
                if bool(bot) != bool(workspace):
                    raise ValueError(f"incomplete legacy Knodo {role} target pair")
        reserved = (
            self.context_system_reserve_tokens
            + self.context_output_reserve_tokens
            + self.context_safety_reserve_tokens
            + self.context_render_overhead_tokens
        )
        if self.context_request_token_budget > self.context_model_window_tokens - reserved:
            raise ValueError(
                "CONTEXT_REQUEST_TOKEN_BUDGET must leave room for the reserved system, "
                "output, safety and render budgets"
            )
        return self

    @property
    def active_database_url(self) -> str:
        if self.app_env == "test":
            if not self.test_database_url:
                raise RuntimeError("TEST_DATABASE_URL is required when APP_ENV=test")
            return self.test_database_url
        if not self.database_url:
            raise RuntimeError("DATABASE_URL is required")
        return self.database_url

    @property
    def local_agent_token(self) -> str | None:
        return os.environ.get(self.local_agent_token_env_var) or None

    @property
    def local_agent_configured(self) -> bool:
        return bool(self.local_agent_base_url and self.local_agent_token)

    @property
    def requires_registry_route(self) -> bool:
        """Operations may only run when the registry resolves a target."""

        return self.gateway_mode in ("knodo", "local")

    @property
    def attempt_timeout_seconds(self) -> float:
        if self.gateway_mode == "knodo":
            return self.knodo_stream_timeout_seconds
        if self.gateway_mode == "local":
            return self.local_agent_timeout_seconds
        return self.gateway_timeout_seconds

    @property
    def origins(self) -> list[str]:
        return [item.strip() for item in self.allowed_origins.split(",") if item.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
