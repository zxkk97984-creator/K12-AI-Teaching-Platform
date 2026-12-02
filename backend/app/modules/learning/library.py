"""Shared teaching catalogue; personal learning facts remain owner scoped."""

from __future__ import annotations

import re
import uuid
from collections import defaultdict
from typing import Literal
from urllib.parse import urlencode

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.modules.content.models import ContentProfile, Stage
from app.modules.content.schemas import ViewerScope
from app.modules.content.service import visible_courses
from app.modules.interactive.models import InteractiveRevision
from app.modules.learning.models import LearningBookmark
from app.modules.learning.study_books import _DIRECTORY, book_catalog
from app.modules.learning.study_content import catalog as student_content
from app.modules.resources.animation_service import public_definition, visible_animations
from app.modules.resources.models import Resource, ResourceVariant
from app.modules.resources.service import store_for, visibility_condition

LibraryCategory = Literal[
    "TEXTBOOK", "PICTUREBOOK", "COURSE", "ANIMATION", "EXPERIMENT", "GAME", "DOCUMENT"
]
LibraryKind = Literal["COURSE", "RESOURCE", "ANIMATION", "BOOK", "PICTUREBOOK", "GUIDED_ANIMATION"]
CATEGORY_ORDER = [
    "TEXTBOOK",
    "PICTUREBOOK",
    "COURSE",
    "ANIMATION",
    "EXPERIMENT",
    "GAME",
    "DOCUMENT",
]
STAGE_ORDER = [stage.value for stage in Stage]


class LibraryItemDTO(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: LibraryKind
    id: str
    title: str
    description: str = ""
    route: str
    category: LibraryCategory
    format: str
    recommended_stages: list[str] = Field(default_factory=list)
    source_ids: list[str] = Field(default_factory=list)
    is_bookmarked: bool = False
    can_bookmark: bool = False
    is_test_fixture: bool = False
    chapter_count: int | None = None
    body_han_chars: int | None = None
    cover: str | None = None
    content_notice: str | None = None


class LibraryCatalogDTO(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[LibraryItemDTO]
    total: int
    limit: int
    offset: int
    profile: str


def ordered_stages(stages) -> list[str]:
    return [stage for stage in STAGE_ORDER if stage in stages]


def library_route(path: str, stage: str | None = None, **extra: str) -> str:
    return (
        path + "?" + urlencode({"scope": "library", **({"stage": stage} if stage else {}), **extra})
    )


def _html_title(title: str) -> str:
    return title if re.match(r"^[（(]html[）)]", title, re.I) else f"（html）{title}"


async def resource_alias_ids(db: AsyncSession, target_id: str) -> list[str]:
    """Resolve registered identity even after bytes are lost or withdrawn."""
    try:
        identifier = uuid.UUID(target_id)
    except ValueError:
        return [target_id]
    resource = await db.get(Resource, identifier)
    if resource is None:
        return [target_id]
    statement = select(Resource.id).where(
        Resource.kind == resource.kind,
        Resource.title == resource.title,
        Resource.is_test_fixture == resource.is_test_fixture,
        Resource.interactive_purpose == resource.interactive_purpose,
    )
    if resource.kind == "INTERACTIVE":
        revision = (
            await db.get(InteractiveRevision, resource.active_interactive_revision_id)
            if resource.active_interactive_revision_id
            else None
        )
        if revision is None:
            return [target_id]
        statement = statement.join(
            InteractiveRevision, InteractiveRevision.id == Resource.active_interactive_revision_id
        ).where(InteractiveRevision.package_sha256 == revision.package_sha256)
    else:
        source = await db.scalar(
            select(ResourceVariant).where(
                ResourceVariant.resource_id == resource.id, ResourceVariant.variant == "SOURCE"
            )
        )
        if source is None:
            return [target_id]
        statement = statement.join(
            ResourceVariant, ResourceVariant.resource_id == Resource.id
        ).where(ResourceVariant.variant == "SOURCE", ResourceVariant.sha256 == source.sha256)
    return [str(value) for value in await db.scalars(statement)]


async def library_items(
    db: AsyncSession,
    *,
    viewer: ViewerScope,
    settings: Settings,
    owner_id,
    student: bool,
    include_examples: bool = False,
) -> list[LibraryItemDTO]:
    """Filter availability before merging and pagination; no per-source row cap."""
    items: list[LibraryItemDTO] = []
    for course in await visible_courses(db, viewer):
        fixture = any(chapter.is_test_fixture for chapter in course.chapters)
        if fixture and (
            not include_examples or course.slug.startswith("t06-") or "非教学" in course.title
        ):
            continue
        stages = set()
        for chapter in course.chapters:
            stages.update(getattr(chapter, "available_stages", []) or [chapter.stage.value])
        items.append(
            LibraryItemDTO(
                kind="COURSE",
                id=str(course.course_id),
                title=course.title,
                description=course.description,
                route=library_route(f"/courses/{course.course_id}"),
                category="TEXTBOOK" if course.textbook else "COURSE",
                format="在线阅读",
                recommended_stages=ordered_stages(stages),
                source_ids=[str(course.course_id)],
                can_bookmark=student,
                is_test_fixture=fixture,
                chapter_count=len(course.chapters),
                body_han_chars=course.textbook.body_han_chars if course.textbook else None,
                content_notice=next(
                    (c.content_notice for c in course.chapters if c.content_notice), None
                ),
            )
        )

    condition = visibility_condition(viewer)
    resources = (
        list(await db.scalars(select(Resource).where(condition).order_by(Resource.stable_slug)))
        if condition is not None
        else []
    )
    resource_ids = [row.id for row in resources]
    variants = defaultdict(list)
    revisions = {}
    if resource_ids:
        for variant in await db.scalars(
            select(ResourceVariant).where(ResourceVariant.resource_id.in_(resource_ids))
        ):
            variants[variant.resource_id].append(variant)
        revision_ids = [
            r.active_interactive_revision_id for r in resources if r.active_interactive_revision_id
        ]
        if revision_ids:
            revisions = {
                r.id: r
                for r in await db.scalars(
                    select(InteractiveRevision).where(InteractiveRevision.id.in_(revision_ids))
                )
            }
    store = store_for(settings)
    groups: dict[tuple, LibraryItemDTO] = {}
    featured_order: dict[str, tuple[int, str]] = {}
    for resource in resources:
        if resource.is_test_fixture and (
            not include_examples
            or resource.stable_slug.startswith("t06-")
            or "非教学" in resource.title
        ):
            continue
        kind = str(resource.kind)
        category: LibraryCategory = "DOCUMENT"
        title = resource.title
        cover = None
        if kind == "INTERACTIVE":
            revision = revisions.get(resource.active_interactive_revision_id)
            if (
                not revision
                or revision.resource_id != resource.id
                or not store.exists(revision.document_storage_key)
            ):
                continue
            category = {"LESSON": "ANIMATION", "EXPERIMENT": "EXPERIMENT", "GAME": "GAME"}[
                resource.interactive_purpose
            ]
            display_format = "HTML"
            # The manifest is part of an HTML lesson's content identity.
            digest = (
                re.sub(
                    r"-(primary-lower|primary-upper|junior|senior)$", "", resource.stable_slug
                )
                if resource.stable_slug.startswith("lab-v2-")
                else revision.package_sha256
            )
            if resource.interactive_purpose == "LESSON":
                title = _html_title(title)
            route = library_route(f"/interactive/{resource.id}")
        else:
            source = next((v for v in variants[resource.id] if v.variant == "SOURCE"), None)
            if not source or not store.exists(source.storage_key):
                continue
            digest = source.sha256
            display_format = {
                "VIDEO": "MP4" if source.detected_mime == "video/mp4" else "视频",
                "WORD": "Word",
                "SLIDES": "PPT",
                "PDF": "PDF",
                "IMAGE": "图片",
            }.get(kind, kind)
            if kind == "VIDEO":
                category = "ANIMATION"
            route = library_route(f"/resources/{resource.id}")
        key = (kind, category, resource.title, digest, resource.is_test_fixture)
        if key in groups:
            item = groups[key]
            item.source_ids.append(str(resource.id))
            item.recommended_stages = ordered_stages([*item.recommended_stages, resource.stage])
            continue
        groups[key] = LibraryItemDTO(
            kind="RESOURCE",
            id=str(resource.id),
            title=title,
            description=resource.description,
            route=route,
            category=category,
            format=display_format,
            recommended_stages=ordered_stages([resource.stage]),
            source_ids=[str(resource.id)],
            can_bookmark=student,
            is_test_fixture=resource.is_test_fixture,
            cover=cover,
            content_notice="合成演示内容" if resource.is_test_fixture else None,
        )
        if resource.stable_slug.startswith(("ai-course-v2-", "lab-v2-")):
            featured_order[str(resource.id)] = (0, resource.stable_slug)
    items.extend(groups.values())

    for definition in await visible_animations(db, viewer=viewer):
        public = public_definition(definition)
        if public.get("is_test_fixture") and not include_examples:
            continue
        identifier = str(public["id"])
        items.append(
            LibraryItemDTO(
                kind="ANIMATION",
                id=identifier,
                title=public["title"],
                description=public.get("summary", ""),
                route=library_route(f"/animations/{identifier}"),
                category="ANIMATION",
                format="网页动画",
                recommended_stages=ordered_stages([public.get("stage")]),
                source_ids=[identifier],
                can_bookmark=student,
                is_test_fixture=bool(public.get("is_test_fixture")),
                content_notice=public.get("content_notice"),
            )
        )

    # These are the same immutable packaged books the existing reader opens.
    for metadata in book_catalog():
        slug = metadata["slug"]
        path = _DIRECTORY / f"{slug}.md"
        if not path.is_file():
            continue
        items.append(
            LibraryItemDTO(
                kind="BOOK",
                id=slug,
                title=metadata["title"],
                description=metadata["description"],
                route=library_route(f"/books/{slug}"),
                category="TEXTBOOK",
                format="Markdown",
                recommended_stages=["JUNIOR", "SENIOR"] if slug == "python3" else ["SENIOR"],
                source_ids=[slug],
                chapter_count=len(metadata["chapterTitles"]),
            )
        )
    # Curated reading/animation examples were already normal student entries.
    if viewer.profile is ContentProfile.DEVELOPMENT:
        content = student_content()
        for book in content["picturebooks"]:
            items.append(
                LibraryItemDTO(
                    kind="PICTUREBOOK",
                    id=book["id"],
                    title=book["title"],
                    description=book["subtitle"],
                    route=library_route(f"/picturebooks/{book['id']}"),
                    category="PICTUREBOOK",
                    format="绘本",
                    recommended_stages=ordered_stages(book["stage"]),
                    source_ids=[book["id"]],
                    cover=book["image"],
                    is_test_fixture=book.get("is_test_fixture", True),
                    content_notice=book.get("content_notice") or "原创示例故事",
                )
            )
        for guide in content["guided_animations"]:
            items.append(
                LibraryItemDTO(
                    kind="GUIDED_ANIMATION",
                    id=guide["id"],
                    title=guide["title"],
                    description=" · ".join([guide["subject"], guide["topic"]]),
                    route=library_route(
                        "/animations", guide["stage"], legacy="1", guided=guide["id"]
                    ),
                    category="ANIMATION",
                    format="网页动画",
                    recommended_stages=[guide["stage"]],
                    source_ids=[guide["id"]],
                    is_test_fixture=True,
                    content_notice="版本化示例讲解",
                )
            )

    if student:
        bookmarks = {
            (kind, target)
            for kind, target in await db.execute(
                select(LearningBookmark.target_kind, LearningBookmark.target_id).where(
                    LearningBookmark.owner_user_id == owner_id
                )
            )
        }
        # Alias resolution costs a few queries per resource. An account with no
        # resource bookmark cannot have a merged alias state, so skip it.
        has_resource_bookmarks = any(kind == "RESOURCE" for kind, _ in bookmarks)
        for item in items:
            if item.kind == "RESOURCE":
                if not has_resource_bookmarks:
                    continue
                identifiers = await resource_alias_ids(db, item.id)
            else:
                identifiers = item.source_ids
            item.is_bookmarked = any(
                (item.kind, identifier) in bookmarks for identifier in identifiers
            )
    items.sort(
        key=lambda item: (
            CATEGORY_ORDER.index(item.category),
            featured_order.get(item.id, (1, "")) if item.kind == "RESOURCE" else (1, ""),
            item.title.casefold(),
            item.kind,
            item.id,
        )
    )
    return items
