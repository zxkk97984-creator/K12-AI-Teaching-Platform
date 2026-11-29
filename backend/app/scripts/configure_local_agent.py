"""Point K12 teaching routes at the local DSH agent (maintenance helper).

This is an operator/developer tool for the migration window, not a request path.
It edits the versioned AI registry in PostgreSQL through the same schema the
admin API validates, so an invalid draft is refused rather than saved.

Usage (from the repository root, with the K12 runtime env loaded):

    uv run --project backend python -m app.scripts.configure_local_agent show
    uv run --project backend python -m app.scripts.configure_local_agent apply
    uv run --project backend python -m app.scripts.configure_local_agent revert
"""

from __future__ import annotations

import argparse
import asyncio
import copy
import json
import os
import sys
from datetime import datetime
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.config import Settings
from app.core.database import get_engine
from app.modules.ai.models import AIConfiguration
from app.modules.ai.schemas import RegistryData

REPO_ROOT = Path(__file__).resolve().parents[3]
MANIFEST = REPO_ROOT / "platform" / "dsh" / "manifest.json"
LOCAL_AGENTS = {
    "local-primary": {
        "agent_key": "tutor-primary",
        "name": "霜铃·小学教师（本地 DSH）",
        "description": "由本机 local-agent 服务执行的小学教师",
        "stages": ("PRIMARY_LOWER", "PRIMARY_UPPER"),
    },
    "local-junior": {
        "agent_key": "tutor-junior",
        "name": "霜铃·初中教师（本地 DSH）",
        "description": "由本机 local-agent 服务执行的初中教师",
        "stages": ("JUNIOR",),
    },
    "local-senior": {
        "agent_key": "tutor-senior",
        "name": "霜铃·高中教师（本地 DSH）",
        "description": "由本机 local-agent 服务执行的高中教师",
        "stages": ("SENIOR",),
    },
    "local-designer": {
        "agent_key": "tutor-designer",
        "name": "霜铃·教研助手（本地 DSH）",
        "description": "由本机 local-agent 服务执行的教研设计助手",
        "stages": ("*",),
        "role": "designer",
    },
    "local-memory": {
        "agent_key": "memory-curator",
        "name": "霜铃·个人记忆整理助手（本地 DSH）",
        "description": "由本机 local-agent 服务执行的内存整理助手",
        "stages": ("*",),
        "role": "memory",
    },
}
LOCAL_STAGES = {
    stage: agent_id
    for agent_id, spec in LOCAL_AGENTS.items()
    for stage in spec["stages"]
    if stage != "*"
}
# Knodo teachers keep serving whatever is not migrated yet (also used by revert).
TEACHING_AGENT_BY_STAGE = {
    "PRIMARY_LOWER": "primary",
    "PRIMARY_UPPER": "primary",
    "JUNIOR": "junior",
    "SENIOR": "senior",
}
REMOTE_AGENTS = {
    "TEACH_TURN": dict(TEACHING_AGENT_BY_STAGE),
    "CODE_FEEDBACK": dict(TEACHING_AGENT_BY_STAGE),
    "QUIZ_DRAFT": {"*": "designer"},
    "LESSON_PACKAGE_DRAFT": {"*": "designer"},
    "MEMORY_EXTRACT": {"*": "memory"},
}
OPERATION_STAGES = {
    "TEACH_TURN": dict(LOCAL_STAGES),
    "CODE_FEEDBACK": dict(LOCAL_STAGES),
    "QUIZ_DRAFT": {"*": "local-designer"},
    "LESSON_PACKAGE_DRAFT": {"*": "local-designer"},
    "MEMORY_EXTRACT": {"*": "local-memory"},
}


def asset_revision() -> str:
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    revision = str(manifest.get("asset_revision") or "").strip()
    if not revision:
        raise SystemExit("platform/dsh/manifest.json has no asset_revision")
    return revision


def _local_agent(agent_id: str, spec: dict, revision: str) -> dict:
    return {
        "id": agent_id,
        "name": spec["name"],
        "role": spec.get("role", "teacher"),
        "description": spec["description"],
        "enabled": True,
        "provider": "LOCAL",
        "bot_id": None,
        "workspace_id": None,
        "agent_key": spec["agent_key"],
        "asset_revision": revision,
        "prompt_version": "v1",
        "remote_memory_disabled": False,
        "capabilities": [],
    }


def apply_local_routes(data: dict, revision: str) -> dict:
    agents = [agent for agent in data["agents"] if agent.get("id") not in LOCAL_AGENTS]
    for agent_id, spec in LOCAL_AGENTS.items():
        agents.append(_local_agent(agent_id, spec, revision))
    routes = [
        route
        for route in data["routes"]
        if not (
            route["operation"] in OPERATION_STAGES
            and route["stage"] in OPERATION_STAGES[route["operation"]]
        )
    ]
    routes.extend(
        {"operation": operation, "stage": stage, "agent_id": agent_id}
        for operation, mapping in OPERATION_STAGES.items()
        for stage, agent_id in mapping.items()
    )
    return {**data, "agents": agents, "routes": routes}


def revert_local_routes(data: dict) -> dict:
    agents = [dict(agent) for agent in data["agents"]]
    for agent in agents:
        if agent.get("id") in LOCAL_AGENTS:
            agent["enabled"] = False
    by_id = {agent["id"]: agent for agent in agents}
    routes = [
        route
        for route in data["routes"]
        if not (
            route["operation"] in OPERATION_STAGES
            and route["stage"] in OPERATION_STAGES[route["operation"]]
        )
    ]
    for operation, mapping in OPERATION_STAGES.items():
        for stage in mapping:
            remote_id = REMOTE_AGENTS[operation].get(stage)
            if remote_id is None:
                continue
            target = by_id.get(remote_id)
            if not target or not target.get("enabled") or not target.get("bot_id"):
                continue
            routes.append({"operation": operation, "stage": stage, "agent_id": remote_id})
    return {**data, "agents": agents, "routes": routes}


async def _run(action: str) -> int:
    settings = Settings()
    factory = async_sessionmaker(
        get_engine(settings.active_database_url, settings.app_env), expire_on_commit=False
    )
    revision = asset_revision()
    async with factory() as db:
        row = await db.scalar(
            select(AIConfiguration)
            .where(AIConfiguration.id == 1)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if row is None:
            print("AI registry row is missing; run the API once first.", file=sys.stderr)
            return 2
        data = copy.deepcopy(row.data)
        registry_revision = row.revision
    routes = [(route["operation"], route["stage"], route["agent_id"]) for route in data["routes"]]
    if action == "show":
        agents = [
            {
                key: agent.get(key)
                for key in ("id", "role", "enabled", "provider", "bot_id", "agent_key")
            }
            for agent in data["agents"]
        ]
        print(
            json.dumps(
                {
                    "revision": revision,
                    "registry_revision": registry_revision,
                    "agents": agents,
                    "routes": routes,
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return 0

    # Keep a UTF-8 backup next to the other private runtime files before a rewrite.
    backup_dir = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "k12" / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%dT%H%M%S")
    backup_path = backup_dir / f"ai-registry-{stamp}.json"
    backup_path.write_text(
        json.dumps(
            {"registry_revision": registry_revision, "data": data},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    if action == "apply":
        updated = apply_local_routes(data, revision)
    elif action == "revert":
        updated = revert_local_routes(data)
    else:  # pragma: no cover - argparse constrains this
        raise SystemExit(f"unknown action {action}")

    validated = RegistryData.model_validate(updated).model_dump(mode="json")
    async with factory() as db:
        row = await db.scalar(
            select(AIConfiguration)
            .where(AIConfiguration.id == 1)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if row is None:
            return 2
        row.data = validated
        row.revision += 1
        await db.commit()
        print(
            json.dumps(
                {
                    "action": action,
                    "revision": revision,
                    "registry_revision": row.revision,
                    "backup": str(backup_path),
                    "routes": [
                        (route["operation"], route["stage"], route["agent_id"])
                        for route in validated["routes"]
                        if route["operation"] in OPERATION_STAGES
                    ],
                },
                ensure_ascii=False,
                indent=2,
            )
        )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["show", "apply", "revert"])
    args = parser.parse_args(argv)
    return asyncio.run(_run(args.action))


if __name__ == "__main__":
    raise SystemExit(main())
