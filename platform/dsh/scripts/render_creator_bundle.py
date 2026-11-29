#!/usr/bin/env python
"""Render an installable creator-bundle copy from the repository mirror.

`platform/dsh/bundle/` keeps the bundle byte-identical to the installed
`dsh-knodo-agents` plugin so `verify_creator_bundle.py` can prove there is one
source of truth. The bundle's patch and scripts embed the absolute source
directory; a profile can only load it from a directory that exists. This script
copies the mirror to a target directory and rewrites the original absolute root
to the target, so the copy can be installed into any DSH profile.

    python platform/dsh/scripts/render_creator_bundle.py --output "<target dir>"
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
MIRROR = REPO_ROOT / "platform" / "dsh" / "bundle"
ORIGINAL_ROOT = "E:\\Deepseek-harness project\\knodo-agents"
TEXT_SUFFIXES = {".yml", ".yaml", ".json", ".js", ".mjs", ".md", ".py", ".svg"}


def rewrite(text: str, target: Path) -> str:
    for original in (ORIGINAL_ROOT, ORIGINAL_ROOT.replace("\\", "/")):
        for rendered in (str(target), str(target).replace("\\", "/")):
            text = text.replace(original, rendered)
    return text


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args(argv)

    target = Path(args.output).expanduser().resolve()
    if target.exists():
        if not args.force:
            print(f"target exists (use --force): {target}", file=sys.stderr)
            return 2
        shutil.rmtree(target)
    shutil.copytree(MIRROR, target)
    rendered = 0
    for path in target.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in TEXT_SUFFIXES:
            continue
        original = path.read_text(encoding="utf-8")
        updated = rewrite(original, target)
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            rendered += 1
    print(f"rendered bundle at {target} ({rendered} files rewritten)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
