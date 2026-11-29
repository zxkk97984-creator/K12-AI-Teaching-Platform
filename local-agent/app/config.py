"""Runtime configuration for the K12 local agent service.

All values come from the process environment; there is no dotenv file. The
K12 launcher (`k12.ps1` / `scripts/windows/dev.ps1`) loads the private runtime
config and exports the values before starting this service.
"""

from __future__ import annotations

import os
import sys
from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


def _default_state_dir() -> Path:
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        return Path(local_app_data) / "k12" / "local-agent"
    return Path.home() / ".local" / "share" / "k12" / "local-agent"


def _default_dsh_home() -> Path:
    explicit = os.environ.get("K12_DSH_HOME")
    if explicit:
        return Path(explicit).expanduser().resolve()
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        return Path(local_app_data) / "k12" / "dsh-home"
    return Path.home() / ".local" / "share" / "k12" / "dsh-home"


def _default_dsh_bin() -> Path:
    explicit = os.environ.get("K12_DSH_BIN")
    if explicit:
        return Path(explicit).expanduser().resolve()
    suffix = "dsh.exe" if sys.platform == "win32" else "dsh"
    return (
        REPO_ROOT
        / "local-agent"
        / ".venv"
        / ("Scripts" if sys.platform == "win32" else "bin")
        / suffix
    )


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="LOCAL_AGENT_", env_file=None, extra="ignore")

    host: str = "127.0.0.1"
    port: int = Field(default=18082, ge=1, le=65535)
    token_env_var: str = Field(default="LOCAL_AGENT_TOKEN", min_length=1, max_length=128)

    repo_root: Path = REPO_ROOT
    asset_dir: Path = Field(default_factory=lambda: REPO_ROOT / "platform" / "dsh")

    dsh_home: Path = Field(default_factory=_default_dsh_home)
    dsh_bin: Path = Field(default_factory=_default_dsh_bin)
    dsh_profile: str = "k12-student"
    state_dir: Path = Field(default_factory=_default_state_dir)

    credentials_path: str | None = None
    provider: str = "opencode-go"
    model: str = "deepseek-v4.1-flash"
    reasoning_effort: str | None = None
    max_tokens: int = Field(default=2048, ge=64, le=32768)

    concurrency: int = Field(default=2, ge=1, le=8)
    queue_wait_seconds: float = Field(default=20.0, ge=0.0, le=120.0)
    default_timeout_ms: int = Field(default=60000, ge=5000, le=300000)
    max_timeout_ms: int = Field(default=180000, ge=5000, le=600000)
    max_payload_bytes: int = Field(default=262144, ge=1024, le=4194304)
    max_output_bytes: int = Field(default=262144, ge=1024, le=4194304)

    # Comma-separated allow-list. Phase 2 only opens TEACH_TURN.
    allowed_operations: str = "TEACH_TURN"
    invocation_ttl_seconds: int = Field(default=7 * 24 * 3600, ge=3600)
    uncertain_after_seconds: int = Field(default=900, ge=60)

    # Deterministic structural tests replace the model call with a scripted
    # worker; production never sets this.
    fake_worker_script: str | None = None

    @field_validator("credentials_path", "fake_worker_script", mode="before")
    @classmethod
    def _blank_to_none(cls, value):
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("dsh_home", "dsh_bin", "state_dir", "asset_dir", "repo_root", mode="before")
    @classmethod
    def _expand_path(cls, value):
        if isinstance(value, (str, os.PathLike)):
            return Path(value).expanduser().resolve()
        return value

    @property
    def token(self) -> str | None:
        value = os.environ.get(self.token_env_var, "")
        return value or None

    @property
    def allowed_operation_set(self) -> frozenset[str]:
        return frozenset(
            item.strip() for item in self.allowed_operations.split(",") if item.strip()
        )

    @property
    def ledger_path(self) -> Path:
        return self.state_dir / "ledger.sqlite3"

    @property
    def scratch_root(self) -> Path:
        return self.state_dir / "scratch"

    @property
    def profile_dir(self) -> Path:
        return self.dsh_home / "profiles" / self.dsh_profile

    @property
    def asset_manifest(self) -> Path:
        return self.asset_dir / "manifest.json"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
