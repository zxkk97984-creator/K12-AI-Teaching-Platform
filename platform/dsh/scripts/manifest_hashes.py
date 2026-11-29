#!/usr/bin/env python
"""Refresh and verify the SHA-256 map in `platform/dsh/manifest.json`.

The manifest lists every prompt, skill and contract file the local agent may read.
This script writes their digests into the manifest (`--write`) and verifies an
existing map (`--check`, default).

Usage:
    python platform/dsh/scripts/manifest_hashes.py --write
    python platform/dsh/scripts/manifest_hashes.py --check
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
MANIFEST = REPO_ROOT / "platform" / "dsh" / "manifest.json"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def collect(manifest: dict) -> list[str]:
    paths: list[str] = []
    for operation in manifest["operations"].values():
        paths.extend(
            value
            for key, value in operation.items()
            if key.endswith("schema") and isinstance(value, str)
        )
    for agent in manifest["agents"].values():
        prompt = agent.get("prompt") or {}
        paths.extend(prompt.get("shared") or [])
        if prompt.get("role"):
            paths.append(prompt["role"])
        paths.extend((prompt.get("stages") or {}).values())
        paths.extend((prompt.get("operations") or {}).values())
        paths.extend(skill["path"] for skill in agent.get("skills") or [])
        paths.extend(agent.get("references") or [])
    seen: list[str] = []
    for path in paths:
        if path not in seen:
            seen.append(path)
    return seen


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    write = args.write

    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    paths = collect(manifest)
    current = {path: sha256(REPO_ROOT / path) for path in paths if (REPO_ROOT / path).is_file()}
    missing = [path for path in paths if not (REPO_ROOT / path).is_file()]
    if missing:
        print("missing asset files:", file=sys.stderr)
        for path in missing:
            print(f"  {path}", file=sys.stderr)
        return 2

    recorded = manifest.get("files") or {}
    if write:
        manifest["files"] = dict(sorted(current.items()))
        MANIFEST.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"wrote {len(current)} digests to {MANIFEST.relative_to(REPO_ROOT)}")
        return 0

    problems: list[str] = []
    for path, digest in current.items():
        if recorded.get(path) is None:
            problems.append(f"not recorded: {path}")
        elif recorded[path] != digest:
            problems.append(f"digest mismatch: {path}")
    for path in recorded:
        if path not in current:
            problems.append(f"recorded but unused: {path}")
    if problems:
        for problem in problems:
            print(f"VIOLATION: {problem}", file=sys.stderr)
        return 1
    print(f"assets ok: {len(current)} files, revision {manifest.get('asset_revision')}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
