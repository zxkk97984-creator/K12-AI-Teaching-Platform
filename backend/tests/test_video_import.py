"""Video import preserves existing resources and validates before writing."""

import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app.modules.identity.models import UserRole
from app.modules.resources.models import Resource, ResourceVariant
from app.modules.resources.service import store_for
from app.scripts.import_videos import import_videos
from tests.identity_helpers import create_synthetic_user


@pytest.mark.asyncio
async def test_standalone_cli_registers_foreign_key_models(test_settings, tmp_path):
    await admin(test_settings)
    root = catalogue(tmp_path)
    env = os.environ.copy()
    env.update(RESOURCE_STORAGE_ROOT=str(tmp_path / "cli-store"), GATEWAY_MODE="fixture")
    command = [
        sys.executable,
        "-m",
        "app.scripts.import_videos",
        "--root",
        str(root),
        "--apply",
        "--admin-username",
        "video.import.admin",
    ]
    first = json.loads(subprocess.check_output(command, env=env, text=True))
    assert first["resources_created"] == 2
    second = json.loads(subprocess.check_output(command, env=env, text=True))
    assert second == {"resources_created": 0, "files_stored": 0, "resources_reused": 2}


def catalogue(tmp_path):
    root = tmp_path / "catalogue"
    root.mkdir()
    data = (Path(__file__).parent / "fixtures/t20/synthetic-clip.mp4").read_bytes()
    (root / "lesson.mp4").write_bytes(data)
    items = [
        {
            "file": "lesson.mp4",
            "size_bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "resource": {
                "slug": f"video-import-{stage.lower().replace('_', '-')}",
                "title": "合成视频导入测试",
                "kind": "VIDEO",
                "stage": stage,
                "source_kind": "SYNTHETIC_FIXTURE",
                "license_code": "SYNTHETIC-FIXTURE",
                "is_test_fixture": True,
                "local_demo_visible": True,
            },
        }
        for stage in ["PRIMARY_LOWER", "PRIMARY_UPPER"]
    ]
    (root / "catalog.json").write_text(
        json.dumps({"schema_version": "k12.video-catalog.v1", "items": items})
    )
    return root


async def admin(settings):
    return await create_synthetic_user(
        settings,
        username="video.import.admin",
        password="synthetic-video-import-password",
        role=UserRole.ADMIN,
        stage=None,
        grade=None,
    )


@pytest.mark.asyncio
async def test_reimport_preserves_identity_edits_and_restores_missing_files(
    content_session, test_settings, tmp_path
):
    settings = test_settings.model_copy(update={"resource_storage_root": str(tmp_path / "store")})
    actor = await admin(settings)
    root = catalogue(tmp_path)
    first = await import_videos(content_session, actor=actor, settings=settings, root=root)
    assert first == {"resources_created": 2, "files_stored": 2, "resources_reused": 0}
    resources = list(await content_session.scalars(select(Resource).order_by(Resource.stable_slug)))
    original_ids = [r.id for r in resources]
    resources[0].title = "管理员编辑的标题"
    resources[0].publication_status = "WITHDRAWN"
    await content_session.commit()
    second = await import_videos(content_session, actor=actor, settings=settings, root=root)
    assert second == {"resources_created": 0, "files_stored": 0, "resources_reused": 2}
    variant = await content_session.scalar(
        select(ResourceVariant).where(ResourceVariant.resource_id == resources[0].id)
    )
    store_for(settings).remove(variant.storage_key)
    third = await import_videos(content_session, actor=actor, settings=settings, root=root)
    assert third["files_stored"] == 1
    assert [r.id for r in resources] == original_ids
    await content_session.refresh(resources[0])
    assert resources[0].title == "管理员编辑的标题"
    assert resources[0].publication_status == "WITHDRAWN"
    assert await content_session.scalar(select(func.count()).select_from(ResourceVariant)) == 2


@pytest.mark.asyncio
async def test_invalid_hash_writes_no_resources(content_session, test_settings, tmp_path):
    actor = await admin(test_settings)
    root = catalogue(tmp_path)
    (root / "lesson.mp4").write_bytes(b"corrupted")
    with pytest.raises(ValueError, match="integrity"):
        await import_videos(content_session, actor=actor, settings=test_settings, root=root)
    assert await content_session.scalar(select(func.count()).select_from(Resource)) == 0


@pytest.mark.asyncio
async def test_existing_different_video_is_not_replaced(content_session, test_settings, tmp_path):
    settings = test_settings.model_copy(update={"resource_storage_root": str(tmp_path / "store")})
    actor = await admin(settings)
    root = catalogue(tmp_path)
    await import_videos(content_session, actor=actor, settings=settings, root=root)
    variant = await content_session.scalar(select(ResourceVariant))
    key = variant.storage_key
    variant.sha256 = "0" * 64
    await content_session.commit()
    with pytest.raises(ValueError, match="Existing video differs"):
        await import_videos(content_session, actor=actor, settings=settings, root=root)
    assert variant.storage_key == key
    assert store_for(settings).exists(key)
