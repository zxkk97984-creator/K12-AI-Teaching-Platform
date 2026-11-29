from __future__ import annotations

from app.config import Settings
from app.integrations.knodo import gateway as gateway_module
from app.integrations.knodo.types import TargetSpec


def _local_settings(monkeypatch) -> Settings:
    monkeypatch.setenv("LOCAL_AGENT_TOKEN", "local-mode-token")
    return Settings(
        app_env="test",
        app_session_secret="t" * 40,
        test_database_url="postgresql+asyncpg://u:p@127.0.0.1:55434/k12r1_test",
        database_url="postgresql+asyncpg://u:p@127.0.0.1:55433/k12r1_dev",
        allowed_origins="http://127.0.0.1:15173",
        gateway_mode="local",
        local_agent_base_url="http://127.0.0.1:18082",
        agent_local_enabled=True,
        knodo_base_url="https://127.0.0.1:1",
        knodo_token_env_var="UNUSED_KNODO_TOKEN",
    )


def test_local_mode_never_builds_a_knodo_transport(monkeypatch):
    monkeypatch.delenv("UNUSED_KNODO_TOKEN", raising=False)
    settings = _local_settings(monkeypatch)
    gateway = gateway_module.build_gateway(settings)
    assert gateway.mode == "local"
    assert gateway._backend is None  # noqa: SLF001 - isolation regression check


def test_local_mode_fails_closed_for_knodo_target(monkeypatch):
    import asyncio

    settings = _local_settings(monkeypatch)
    gateway = gateway_module.build_gateway(settings)
    payload = {"schema_version": "k12.teaching.request.v1"}
    result = asyncio.run(
        gateway.invoke(
            "TEACH_TURN",
            payload,
            target=TargetSpec(provider="KNODO", bot_id="bot-x", workspace_id="ws-x"),
        )
    )
    assert result.status.value == "FAILED"
    assert result.error is not None
    assert result.error.reason_code in {"GATEWAY_DISABLED", "LOCAL_TARGET_UNSUPPORTED"}
