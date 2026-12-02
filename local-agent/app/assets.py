"""Versioned K12 agent assets: manifest, prompt assembly and output schemas."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError

from app.config import Settings
from app.errors import asset_unavailable, invalid_output, role_mismatch, unsupported_operation


@dataclass(frozen=True)
class RuntimeSpec:
    profile: str
    provider: str
    model: str
    reasoning_effort: str | None
    max_tokens: int


@dataclass(frozen=True)
class AgentSpec:
    agent_key: str
    preset_id: str
    role: str
    stages: tuple[str, ...]
    operations: tuple[str, ...]
    prompt_files: tuple[str, ...]
    shared_files: tuple[str, ...]
    role_file: str | None
    stage_files: dict[str, str]
    operation_files: dict[str, str]
    skill_files: dict[str, tuple[str, ...]]
    on_demand_skills: dict[str, dict[str, str]]


@dataclass(frozen=True)
class OperationSpec:
    name: str
    max_tokens: int
    request_schema: dict[str, Any]
    response_schema: dict[str, Any]
    skill_request_schema: dict[str, Any] | None
    response_schema_version: str


class Assets:
    """Read-only view over `platform/dsh/manifest.json` and its files."""

    def __init__(self, settings: Settings, *, verify: bool = True) -> None:
        self.settings = settings
        self.root = settings.repo_root
        manifest_path = settings.asset_manifest
        if not manifest_path.is_file():
            raise asset_unavailable(f"asset manifest missing: {manifest_path}")
        try:
            self.manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise asset_unavailable(f"asset manifest unreadable: {type(exc).__name__}") from exc

        self.asset_revision = str(self.manifest.get("asset_revision") or "")
        runtime = self.manifest.get("runtime") or {}
        self.runtime = RuntimeSpec(
            profile=str(runtime.get("profile") or settings.dsh_profile),
            provider=str(runtime.get("provider") or settings.provider),
            model=str(runtime.get("model") or settings.model),
            reasoning_effort=runtime.get("reasoning_effort") or settings.reasoning_effort,
            max_tokens=int(runtime.get("max_tokens") or settings.max_tokens),
        )
        self.agents: dict[str, AgentSpec] = {}
        for key, raw in (self.manifest.get("agents") or {}).items():
            prompt = raw.get("prompt") or {}
            stages = {str(k): str(v) for k, v in (prompt.get("stages") or {}).items()}
            operations = {str(k): str(v) for k, v in (prompt.get("operations") or {}).items()}
            shared = [str(item) for item in prompt.get("shared") or []]
            prompt_files = [*shared]
            if prompt.get("role"):
                prompt_files.append(str(prompt["role"]))
            prompt_files.extend(stages.values())
            prompt_files.extend(operations.values())
            agent_operations = tuple(str(item) for item in raw.get("operations") or ())
            skill_files: dict[str, list[str]] = {operation: [] for operation in agent_operations}
            on_demand: dict[str, dict[str, str]] = {operation: {} for operation in agent_operations}
            for skill in raw.get("skills") or ():
                path = str(skill["path"])
                scope = skill.get("operations", agent_operations)
                is_on_demand = skill.get("on_demand", False)
                if not isinstance(is_on_demand, bool):
                    raise asset_unavailable(f"invalid on-demand Skill setting for {key}")
                if (
                    not isinstance(scope, (list, tuple))
                    or not scope
                    or any(not isinstance(op, str) or op not in skill_files for op in scope)
                ):
                    raise asset_unavailable(f"invalid Skill operation scope for {key}: {path}")
                prompt_files.append(path)
                for operation in scope:
                    if is_on_demand:
                        skill_id = skill.get("id")
                        if not isinstance(skill_id, str) or not skill_id:
                            raise asset_unavailable(f"missing on-demand Skill ID for {key}")
                        if skill_id in on_demand[operation]:
                            raise asset_unavailable(f"duplicate on-demand Skill ID for {key}")
                        on_demand[operation][skill_id] = path
                    else:
                        skill_files[operation].append(path)
            self.agents[key] = AgentSpec(
                agent_key=key,
                preset_id=str(raw.get("preset_id") or ""),
                role=str(raw.get("role") or ""),
                stages=tuple(str(item) for item in raw.get("stages") or ()),
                operations=agent_operations,
                prompt_files=tuple(dict.fromkeys(prompt_files)),
                shared_files=tuple(shared),
                role_file=str(prompt["role"]) if prompt.get("role") else None,
                stage_files=stages,
                operation_files=operations,
                skill_files={
                    operation: tuple(dict.fromkeys(paths))
                    for operation, paths in skill_files.items()
                },
                on_demand_skills=on_demand,
            )
        self.operations: dict[str, OperationSpec] = {}
        for name, raw in (self.manifest.get("operations") or {}).items():
            skill_request_schema = raw.get("skill_request_schema")
            max_tokens = raw.get("max_tokens", self.runtime.max_tokens)
            if not isinstance(max_tokens, int) or not 64 <= max_tokens <= 32768:
                raise asset_unavailable(f"invalid max_tokens for {name}")
            self.operations[name] = OperationSpec(
                name=name,
                max_tokens=max_tokens,
                request_schema=self._schema(str(raw["request_schema"])),
                response_schema=self._schema(str(raw["response_schema"])),
                skill_request_schema=(
                    self._schema(str(skill_request_schema)) if skill_request_schema else None
                ),
                response_schema_version=str(raw.get("response_schema_version") or ""),
            )
        self._prompt_cache: dict[tuple[str, str, str, str | None], str] = {}
        if verify:
            self.verify()

    # -- verification ----------------------------------------------------
    def verify(self) -> None:
        recorded: dict[str, str] = self.manifest.get("files") or {}
        for agent in self.agents.values():
            for path in agent.prompt_files:
                self._verified_bytes(path, recorded)
        for operation in self.operations.values():
            for schema_path in self._operation_schema_paths(operation):
                self._verified_bytes(schema_path, recorded)

    def _operation_schema_paths(self, operation: OperationSpec) -> list[str]:
        paths = []
        for raw in (self.manifest.get("operations") or {}).values():
            if str(raw.get("response_schema_version")) == operation.response_schema_version:
                paths.append(str(raw["request_schema"]))
                paths.append(str(raw["response_schema"]))
                if raw.get("skill_request_schema"):
                    paths.append(str(raw["skill_request_schema"]))
        return list(dict.fromkeys(paths))

    def _verified_bytes(self, relative: str, recorded: dict[str, str]) -> bytes:
        path = (self.root / relative).resolve()
        try:
            path.relative_to(self.root.resolve())
        except ValueError:
            raise asset_unavailable(f"asset path escapes the repository: {relative}") from None
        if not path.is_file():
            raise asset_unavailable(f"asset file missing: {relative}")
        expected = recorded.get(relative)
        if expected is None:
            raise asset_unavailable(f"asset digest not recorded: {relative}")
        # All runtime assets are text. Use the same bytes on LF and CRLF checkouts.
        data = path.read_bytes().replace(b"\r\n", b"\n")
        actual = hashlib.sha256(data).hexdigest()
        if actual != expected:
            raise asset_unavailable(f"asset digest mismatch: {relative}")
        return data

    def _read_text(self, relative: str) -> str:
        return self._verified_bytes(relative, self.manifest.get("files") or {}).decode("utf-8")

    def _schema(self, relative: str) -> dict[str, Any]:
        data = json.loads(self._read_text(relative))
        Draft202012Validator.check_schema(data)
        return data

    # -- resolution ------------------------------------------------------
    def require_agent(self, agent_key: str, operation: str, asset_revision: str) -> AgentSpec:
        agent = self.agents.get(agent_key)
        if agent is None:
            raise role_mismatch(f"unknown agent_key: {agent_key!r}")
        if asset_revision != self.asset_revision:
            raise role_mismatch(
                f"asset_revision mismatch: requested {asset_revision!r}, "
                f"installed {self.asset_revision!r}"
            )
        if operation not in agent.operations or operation not in self.operations:
            raise unsupported_operation(operation)
        return agent

    def require_stage(self, agent: AgentSpec, stage: str) -> str:
        if stage in agent.stages:
            return stage
        if "*" in agent.stages:
            return "*"
        if not stage:
            raise role_mismatch("learner stage is required for this agent")
        raise role_mismatch(f"stage {stage!r} is not served by agent {agent.agent_key!r}")

    def stage_from_payload(self, payload: dict[str, Any]) -> str:
        learner = payload.get("learner")
        if isinstance(learner, dict) and isinstance(learner.get("stage"), str):
            return str(learner["stage"])
        if isinstance(payload.get("stage"), str):
            return str(payload["stage"])
        return ""

    def system_prompt(
        self, agent: AgentSpec, operation: str, stage: str, *, skill_id: str | None = None
    ) -> str:
        stage_key = stage if stage in agent.stage_files else "*"
        key = (agent.agent_key, operation, stage_key, skill_id)
        cached = self._prompt_cache.get(key)
        if cached is not None:
            return cached
        stage_file = agent.stage_files.get(stage_key)
        operation_file = agent.operation_files.get(operation)
        if stage_file is None:
            raise role_mismatch(f"stage {stage!r} has no prompt for agent {agent.agent_key!r}")
        if operation_file is None:
            raise unsupported_operation(operation)
        ordered: list[str] = [*agent.shared_files]
        if agent.role_file:
            ordered.append(agent.role_file)
        ordered.extend([stage_file, *agent.skill_files[operation]])
        if skill_id is not None:
            skill_file = agent.on_demand_skills.get(operation, {}).get(skill_id)
            if skill_file is None:
                raise role_mismatch("requested Skill is not allowed for this role and operation")
            ordered.append(skill_file)
        ordered.append(operation_file)
        parts = [self._read_text(path).strip() for path in ordered]
        text = "\n\n---\n\n".join(part for part in parts if part) + "\n"
        self._prompt_cache[key] = text
        return text

    def validate_response(self, operation_name: str, output: dict[str, Any]) -> None:
        operation = self.operations.get(operation_name)
        if operation is None:
            raise unsupported_operation(operation_name)
        schema = operation.response_schema
        if output.get("kind") == "skill_request" and operation.skill_request_schema is not None:
            schema = operation.skill_request_schema
        try:
            Draft202012Validator(schema).validate(output)
        except ValidationError as exc:
            location = "/".join(str(item) for item in exc.absolute_path) or "<root>"
            if exc.validator == "maxItems":
                detail = f"too many items (max {exc.validator_value})"
            elif exc.validator == "minItems":
                detail = f"too few items (min {exc.validator_value})"
            elif exc.validator == "required":
                detail = "missing required field"
            elif exc.validator == "type":
                detail = f"invalid type (expected {exc.validator_value})"
            elif exc.validator == "enum":
                detail = "value not in allowed enum"
            else:
                detail = f"violated {exc.validator}" if exc.validator else "invalid value"
            raise invalid_output(f"response schema mismatch at {location}: {detail}") from exc

    def response_schema_version(self, operation_name: str) -> str:
        operation = self.operations.get(operation_name)
        if operation is None:
            raise unsupported_operation(operation_name)
        return operation.response_schema_version
