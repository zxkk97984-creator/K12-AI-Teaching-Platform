#!/usr/bin/env python
"""Verify the repository creator bundle against an installed DSH bundle.

`platform/dsh/bundle/` is a byte-identical mirror of the user's
`dsh-knodo-agents` DSH plugin (eight presets, five skills, deterministic tools).
The desktop profile still links to its original source directory; this check
proves the repository copy has not drifted from what is installed, and the
migration notes explain how to switch the link safely.

Usage:
    python platform/dsh/scripts/verify_creator_bundle.py
    python platform/dsh/scripts/verify_creator_bundle.py --installed "<path>"
"""

from __future__ import annotations

import argparse
import hashlib
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
MIRROR = REPO_ROOT / "platform" / "dsh" / "bundle"
DEFAULT_INSTALLED = Path("E:/Deepseek-harness project/knodo-agents")


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def collect(root: Path) -> dict[str, str]:
    return {
        str(path.relative_to(root)).replace("\\", "/"): digest(path)
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--installed", default=str(DEFAULT_INSTALLED))
    args = parser.parse_args(argv)

    installed = Path(args.installed)
    if not installed.is_dir():
        print(f"installed bundle not found: {installed}", file=sys.stderr)
        return 2
    if not MIRROR.is_dir():
        print(f"repository mirror not found: {MIRROR}", file=sys.stderr)
        return 2

    mirror_files = collect(MIRROR)
    installed_files = collect(installed)
    problems: list[str] = []
    for relative, value in mirror_files.items():
        if relative == "SHA256SUMS":
            continue
        if relative not in installed_files:
            problems.append(f"missing in installed bundle: {relative}")
        elif installed_files[relative] != value:
            problems.append(f"differs: {relative}")
    for relative in installed_files:
        if relative not in mirror_files:
            problems.append(f"installed-only file (not in repository): {relative}")

    if problems:
        for problem in problems:
            print(f"DRIFT: {problem}", file=sys.stderr)
        return 1
    print(f"bundle mirror matches installed plugin: {len(mirror_files)} files")
    return 0


if __name__ == "__main__":
    sys.exit(main())
