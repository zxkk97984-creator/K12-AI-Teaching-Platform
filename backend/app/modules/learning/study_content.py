"""Versioned synthetic student reading and guided-animation content.

The canonical text is packaged in curriculum; a scene may refer to it by id,
version and section, but never supplies the authoritative teaching text.
"""

from __future__ import annotations

import json
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.modules.content.service import viewer_scope_from_profile, visible_chapter_detail
from app.modules.identity.models import LearnerProfile
from app.modules.interactive.service import InteractiveError, owned_session

_CONTENT_PATH = (
    Path(__file__).resolve().parents[4]
    / "curriculum/source/synthetic/k12-demo-v1/student-content.json"
)


@lru_cache(maxsize=2)
def _load_catalog(mtime_ns: int, size: int) -> dict[str, Any]:
    del mtime_ns, size
    return json.loads(_CONTENT_PATH.read_text(encoding="utf-8"))


def catalog() -> dict[str, Any]:
    stat = _CONTENT_PATH.stat()
    return _load_catalog(stat.st_mtime_ns, stat.st_size)


def visible_picturebooks(stage: str) -> list[dict[str, Any]]:
    content = catalog()
    return [
        {
            **book,
            "version": content["version"],
            "is_test_fixture": book.get("is_test_fixture", True),
        }
        for book in content["picturebooks"]
        if stage in book["stage"]
    ]


def visible_guided_animation(stage: str) -> dict[str, Any] | None:
    content = catalog()
    for item in content["guided_animations"]:
        if item["stage"] == stage:
            return {**item, "version": content["version"], "is_test_fixture": True}
    return None


def bind_scene(
    scene: dict[str, Any] | None,
    *,
    stage: str,
    access_scope: Literal["learner", "library"] = "learner",
) -> dict[str, Any] | None:
    if not scene:
        return scene
    shared = access_scope == "library" or scene.get("access_scope") == "library"
    kind = scene.get("content_kind")
    if kind == "BOOK":
        from app.modules.learning.study_books import bind_book_scene

        return bind_book_scene(scene)
    if kind not in {"PICTUREBOOK", "GUIDED_ANIMATION"}:
        return scene
    index = scene.get("section_index")
    if not isinstance(index, int) or isinstance(index, bool):
        raise ValueError("学习内容位置无效")
    version = catalog()["version"]
    if scene.get("content_version") != version:
        raise ValueError("学习内容版本已变化，请刷新页面")
    if kind == "PICTUREBOOK":
        item = next(
            (
                book
                for book in (catalog()["picturebooks"] if shared else visible_picturebooks(stage))
                if book["id"] == scene.get("content_id")
            ),
            None,
        )
        if item is None or not 0 <= index < len(item["pages"]):
            raise ValueError("绘本当前学段不可用")
        page = item["pages"][index]
        return {
            **scene,
            "visible_section": f"{item['title']} · {page['title']}",
            "selected_text": page["text"],
            "knowledge_points": [item["topic"]],
        }
    item = (
        next(
            (
                item
                for item in catalog()["guided_animations"]
                if item["id"] == scene.get("content_id")
            ),
            None,
        )
        if shared
        else visible_guided_animation(stage)
    )
    if item is None or scene.get("content_id") != item["id"] or not 0 <= index < len(item["steps"]):
        raise ValueError("动画当前学段不可用")
    return {
        **scene,
        "visible_section": f"{item['title']} · 第 {index + 1} 步",
        "selected_text": item["steps"][index],
        "knowledge_points": [item["topic"]],
    }


async def chapter_scene_context(db, *, scene, profile, settings, access_scope="learner"):
    """Resolve chapter text from the server, never from client prose or answers."""
    if not scene or not scene.get("chapter_id"):
        return None
    try:
        chapter_id = uuid.UUID(scene["chapter_id"])
    except ValueError as exc:
        raise ValueError("章节引用无效") from exc
    chapter = await visible_chapter_detail(
        db,
        chapter_id=chapter_id,
        viewer=viewer_scope_from_profile(
            profile,
            settings,
            access_scope="library"
            if access_scope == "library" or scene.get("access_scope") == "library"
            else "learner",
        ),
        revision=scene.get("chapter_revision"),
    )
    if chapter is None:
        raise ValueError("章节对当前学段不可用")
    block_id = scene.get("content_block_id")
    if block_id and not any(block.block_id == block_id for block in chapter.blocks):
        raise ValueError("当前章节没有该段落，请刷新后提问")
    from app.modules.teaching.context import build_session_context

    return build_session_context(
        chapter_slug=chapter.chapter_slug,
        chapter_id=str(chapter.chapter_id),
        chapter_title=chapter.title,
        revision_number=chapter.revision,
        revision_id=str(chapter.revision_id),
        stage=profile.stage if profile is not None and profile.stage else chapter.stage,
        objectives=chapter.objectives,
        blocks=[block.model_dump(mode="json") for block in chapter.blocks],
    )


async def bind_interactive_scene(
    db: AsyncSession,
    *,
    scene: dict[str, Any],
    owner_id: uuid.UUID,
    profile: LearnerProfile | None,
    settings: Settings,
    access_scope: Literal["learner", "library"] = "learner",
) -> dict[str, Any]:
    """Replace iframe/client text with the fixed, owner-visible revision metadata."""
    if profile is None or not profile.stage:
        raise ValueError("请先设置学习阶段")
    try:
        session_id = uuid.UUID(scene.get("interactive_session_id") or "")
        content_id = uuid.UUID(scene.get("content_id") or "")
        revision_id = uuid.UUID(scene.get("content_version") or "")
    except ValueError as caught:
        raise ValueError("互动活动引用无效") from caught
    try:
        activity, resource, revision = await owned_session(
            db,
            session_id=session_id,
            owner_id=owner_id,
            viewer=viewer_scope_from_profile(
                profile,
                settings,
                access_scope="library"
                if access_scope == "library" or scene.get("access_scope") == "library"
                else "learner",
            ),
            settings=settings,
        )
    except InteractiveError as caught:
        raise ValueError(caught.message) from caught
    if activity.resource_id != content_id or activity.revision_id != revision_id:
        raise ValueError("互动内容与活动版本不一致")
    manifest = revision.manifest
    requested_scene = scene.get("interactive_scene_id")
    current_scene_id = activity.current_scene_id or manifest["scenes"][0]["id"]
    if requested_scene != current_scene_id:
        raise ValueError("请先保存当前场景，再向老师提问")
    current = next((item for item in manifest["scenes"] if item["id"] == current_scene_id), None)
    if current is None:
        raise ValueError("互动场景不存在")
    prompt_id = scene.get("interactive_prompt_id")
    prompt = next((item for item in manifest["prompts"] if item["id"] == prompt_id), None)
    if prompt_id and (prompt is None or prompt["scene_id"] != current_scene_id):
        raise ValueError("当前场景没有这个预设问题")
    summary = current.get("summary") or manifest.get("summary") or resource.description
    # Owner-scoped persisted data, not client-supplied prose or executable evidence.
    import json

    operation = json.dumps(activity.game_state, ensure_ascii=False, separators=(",", ":"))
    operation = operation[:1200] if len(operation) <= 1200 else operation[:1199] + "…"
    return {
        **scene,
        "page_type": "INTERACTIVE",
        "activity_type": resource.interactive_purpose,
        "visible_section": f"{resource.title} · {current['title']}",
        "selected_text": (
            f"场景摘要：{summary}"
            + (f"\n预设问题：{prompt['text']}" if prompt else "")
            + (
                f"\n课件上报的已保存操作（非代码执行验证）：{operation}"
                if activity.game_state
                else ""
            )
        ),
        "knowledge_points": manifest.get("knowledge_points", []),
        "content_id": str(resource.id),
        "content_version": str(revision.id),
    }
