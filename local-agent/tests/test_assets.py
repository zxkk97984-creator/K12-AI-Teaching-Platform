from __future__ import annotations

import json

import pytest

from app.assets import Assets
from app.config import Settings
from app.errors import AgentError


def _settings() -> Settings:
    return Settings()


def test_prompt_differs_between_primary_stages():
    assets = Assets(_settings())
    agent = assets.agents["tutor-primary"]
    lower = assets.system_prompt(agent, "TEACH_TURN", "PRIMARY_LOWER")
    upper = assets.system_prompt(agent, "TEACH_TURN", "PRIMARY_UPPER")
    assert lower != upper
    assert "小学低段" in lower
    assert "小学高段" in upper
    assert "只讲一个观察点" in lower
    assert "从现象出发" in upper


def test_prompt_includes_runtime_rules_and_operation_contract():
    assets = Assets(_settings())
    agent = assets.agents["tutor-primary"]
    prompt = assets.system_prompt(agent, "TEACH_TURN", "PRIMARY_UPPER")
    assert "没有任何可调用的工具" in prompt
    assert "teaching-turn-response.schema.json" in prompt
    assert "lookup_context.phase=FINAL" in prompt


@pytest.mark.parametrize(
    ("agent_key", "stage"),
    [
        ("tutor-primary", "PRIMARY_LOWER"),
        ("tutor-primary", "PRIMARY_UPPER"),
        ("tutor-junior", "JUNIOR"),
        ("tutor-senior", "SENIOR"),
    ],
)
def test_tutors_load_the_skill_only_when_requested(agent_key, stage):
    assets = Assets(_settings())
    agent = assets.agents[agent_key]
    regular = assets.system_prompt(agent, "TEACH_TURN", stage)
    guided = assets.system_prompt(agent, "TEACH_TURN", stage, skill_id="k12-teaching-core")
    assert "每轮都遵守的教学规则" in regular and "每轮都遵守的教学规则" in guided
    assert "name: k12-teaching-core" in guided and "name: k12-teaching-core" not in regular
    assert assets.system_prompt(agent, "TEACH_TURN", stage) == regular
    with pytest.raises(AgentError, match="requested Skill is not allowed"):
        assets.system_prompt(agent, "CODE_FEEDBACK", stage, skill_id="k12-teaching-core")


def test_prompt_differs_between_junior_and_senior():
    assets = Assets(_settings())
    junior = assets.system_prompt(assets.agents["tutor-junior"], "TEACH_TURN", "JUNIOR")
    senior = assets.system_prompt(assets.agents["tutor-senior"], "TEACH_TURN", "SENIOR")
    assert junior != senior
    assert "初中" in junior and "高中" in senior
    assert "反例" in junior and "边界" in senior


def test_junior_agent_accepts_only_its_stage():
    assets = Assets(_settings())
    agent = assets.require_agent("tutor-junior", "TEACH_TURN", assets.asset_revision)
    assert agent.stages == ("JUNIOR",)
    assert assets.require_stage(agent, "JUNIOR") == "JUNIOR"
    with pytest.raises(AgentError) as excinfo:
        assets.require_stage(agent, "SENIOR")
    assert excinfo.value.code == "ROLE_MISMATCH"


def test_designer_agent_serves_any_stage():
    assets = Assets(_settings())
    agent = assets.require_agent("tutor-designer", "QUIZ_DRAFT", assets.asset_revision)
    assert agent.stages == ("*",)
    assert assets.require_stage(agent, "PRIMARY_UPPER") == "*"
    prompt = assets.system_prompt(agent, "QUIZ_DRAFT", "PRIMARY_UPPER")
    assert "k12.quiz.draft.v1" in prompt
    assert "name: k12-assessment-author" in prompt


def test_designer_prompt_uses_the_skill_for_its_operation():
    assets = Assets(_settings())
    designer = assets.agents["tutor-designer"]
    quiz = assets.system_prompt(designer, "QUIZ_DRAFT", "SENIOR")
    package = assets.system_prompt(designer, "LESSON_PACKAGE_DRAFT", "SENIOR")

    assert "name: k12-assessment-author" in quiz and "k12.quiz.draft.v1" in quiz
    assert "name: k12-content-author" in package and "k12.lesson.package.draft.v1" in package
    assert "k12-assessment-author" not in package and "k12.quiz.draft.v1" not in package
    assert "k12-content-author" not in quiz and "k12.lesson.package.draft.v1" not in quiz


def test_manifest_digests_verified():
    assets = Assets(_settings())
    manifest = json.loads(assets.settings.asset_manifest.read_text(encoding="utf-8"))
    assert assets.asset_revision == manifest["asset_revision"]
    assert assets.runtime.provider == "opencode-go"
    assert assets.runtime.model == "deepseek-v4.1-flash"
    assert "TEACH_TURN" in assets.operations
    assert {"tutor-primary", "tutor-junior", "tutor-senior"} <= set(assets.agents)


def test_generation_limits_are_scoped_to_the_operation():
    assets = Assets(_settings())
    for name in ("QUIZ_DRAFT", "LESSON_PACKAGE_DRAFT"):
        assert assets.operations[name].max_tokens == 16384
    for name in ("TEACH_TURN", "CODE_FEEDBACK", "MEMORY_EXTRACT"):
        assert assets.operations[name].max_tokens == assets.runtime.max_tokens


@pytest.mark.parametrize("limit", [True, "16384", 32769])
def test_invalid_operation_limit_is_rejected(tmp_path, limit):
    settings = _settings()
    manifest = json.loads(settings.asset_manifest.read_text(encoding="utf-8"))
    manifest["operations"]["QUIZ_DRAFT"]["max_tokens"] = limit
    (tmp_path / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    with pytest.raises(AgentError, match="invalid max_tokens for QUIZ_DRAFT"):
        Assets(Settings(repo_root=settings.repo_root, asset_dir=tmp_path))


def test_asset_revision_mismatch_rejected():
    assets = Assets(_settings())
    with pytest.raises(AgentError) as excinfo:
        assets.require_agent("tutor-primary", "TEACH_TURN", "other-revision")
    assert excinfo.value.code == "ROLE_MISMATCH"


def test_unknown_agent_rejected():
    assets = Assets(_settings())
    with pytest.raises(AgentError) as excinfo:
        assets.require_agent("tutor-unknown", "TEACH_TURN", assets.asset_revision)
    assert excinfo.value.code == "ROLE_MISMATCH"


def test_tampered_asset_digest_rejected(tmp_path, monkeypatch):
    original = Assets(_settings())
    manifest = json.loads((original.settings.asset_manifest).read_text(encoding="utf-8"))
    manifest["files"][next(iter(manifest["files"]))] = "0" * 64
    broken_manifest = tmp_path / "platform" / "dsh"
    broken_manifest.mkdir(parents=True)
    (broken_manifest / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False), encoding="utf-8"
    )
    root = tmp_path
    # Mirror the repository files the manifest references.
    for relative in manifest["files"]:
        source = original.settings.repo_root / relative
        target = root / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(source.read_bytes())
    settings = Settings(repo_root=str(root), asset_dir=str(broken_manifest))
    with pytest.raises(AgentError) as excinfo:
        Assets(settings)
    assert excinfo.value.code == "ASSET_UNAVAILABLE"
