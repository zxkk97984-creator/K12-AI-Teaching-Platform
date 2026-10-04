"""Validate or import the repository's video catalogue without replacing resources."""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings
from app.core.database import get_engine
from app.modules.identity.models import User
from app.modules.interactive import models as _interactive_models  # noqa: F401
from app.modules.resources.models import Resource, ResourceVariant
from app.modules.resources.schemas import ResourceCreateRequest
from app.modules.resources.service import create_resource, store_for, store_variant

ROOT = Path(__file__).resolve().parents[3] / "curriculum/videos/ai-literacy-v1"


def load_catalog(root: Path) -> list[tuple[ResourceCreateRequest, Path, dict]]:
    catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
    if catalog["schema_version"] != "k12.video-catalog.v1":
        raise ValueError("Unsupported video catalogue")
    entries = []
    slugs = set()
    for item in catalog["items"]:
        name = item["file"]
        if Path(name).name != name or not name.endswith(".mp4"):
            raise ValueError("Video filename must be a local MP4 basename")
        path = root / name
        if path.is_symlink():
            raise ValueError(f"Video symlink rejected: {name}")
        data = path.read_bytes()
        if len(data) != item["size_bytes"] or hashlib.sha256(data).hexdigest() != item["sha256"]:
            raise ValueError(f"Video integrity check failed: {name}")
        if data[4:8] != b"ftyp":
            raise ValueError(f"Invalid MP4 header: {name}")
        payload = ResourceCreateRequest.model_validate(item["resource"])
        if payload.kind != "VIDEO" or payload.slug in slugs:
            raise ValueError("Catalogue must contain unique VIDEO resource slugs")
        slugs.add(payload.slug)
        entries.append((payload, path, item))
    return entries


async def import_videos(
    db: AsyncSession, *, actor: User, settings: Settings, root: Path = ROOT
) -> dict[str, int]:
    if settings.app_env == "production":
        raise ValueError("Demo videos may only be imported in development/test")
    if actor.role != "admin" or not actor.is_active:
        raise ValueError("An active administrator is required")
    store = store_for(settings)
    planned = []
    # Check every existing registration before creating anything. Keep edits,
    # review/publication state and resource identity on subsequent imports.
    for payload, path, item in load_catalog(root):
        if item["size_bytes"] > settings.resource_upload_max_bytes:
            raise ValueError(f"Video exceeds upload limit: {path.name}")
        resource = await db.scalar(select(Resource).where(Resource.stable_slug == payload.slug))
        variant = None
        if resource is not None:
            if resource.kind != "VIDEO" or resource.stage != payload.stage:
                raise ValueError(f"Resource conflict: {payload.slug}")
            variant = await db.scalar(
                select(ResourceVariant).where(
                    ResourceVariant.resource_id == resource.id, ResourceVariant.variant == "SOURCE"
                )
            )
            if variant is not None and variant.sha256 != item["sha256"]:
                raise ValueError(f"Existing video differs: {payload.slug}")
            if variant is not None and store.exists(variant.storage_key):
                stored = store.resolve(variant.storage_key).read_bytes()
                if hashlib.sha256(stored).hexdigest() != item["sha256"]:
                    raise ValueError(f"Stored video integrity check failed: {payload.slug}")
        planned.append((payload, path, resource, variant))
    result = {"resources_created": 0, "files_stored": 0, "resources_reused": 0}
    for payload, path, resource, variant in planned:
        if resource is None:
            resource = await create_resource(db, actor=actor, payload=payload)
            result["resources_created"] += 1
        else:
            result["resources_reused"] += 1
        if variant is not None and store.exists(variant.storage_key):
            continue
        with path.open("rb") as stream:
            staged, size, digest = store.write_temp(
                stream, max_bytes=settings.resource_upload_max_bytes
            )
        await store_variant(
            db,
            actor=actor,
            resource=resource,
            variant="SOURCE",
            staged=staged,
            size_bytes=size,
            sha256=digest,
            filename=path.name,
            declared_mime="video/mp4",
            settings=settings,
        )
        result["files_stored"] += 1
    return result


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--admin-username", default="demo_admin")
    parser.add_argument(
        "--apply", action="store_true", help="Import into development/test database"
    )
    args = parser.parse_args()
    entries = load_catalog(args.root)
    if not args.apply:
        print(
            json.dumps({"registrations": len(entries), "videos": len({p for _, p, _ in entries})})
        )
        return
    settings = Settings()
    engine = get_engine(settings.active_database_url, settings.app_env)
    try:
        async with async_sessionmaker(engine, expire_on_commit=False)() as db:
            actor = await db.scalar(select(User).where(User.username == args.admin_username))
            if actor is None:
                raise ValueError("Seed the administrator before importing videos")
            print(
                json.dumps(await import_videos(db, actor=actor, settings=settings, root=args.root))
            )
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
