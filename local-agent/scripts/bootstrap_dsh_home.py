#!/usr/bin/env python
"""Install the K12 student profile into a dedicated DSH home.

The runtime profile lives in the repository (`platform/dsh/runtime-profile/`)
and is copied into `$DSH_HOME/profiles/k12-student/`, never the user's desktop
home. Running this script is idempotent: it rewrites the two profile files and
reports their SHA-256 digests so callers can verify what was installed.

Usage:
    python local-agent/scripts/bootstrap_dsh_home.py [--dsh-home PATH] [--profile NAME]
"""

from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TEMPLATE_DIR = REPO_ROOT / "platform" / "dsh" / "runtime-profile"
PROFILE_FILES = ("package.json", "cordis.patch.yml")


def default_dsh_home() -> Path:
    explicit = os.environ.get("K12_DSH_HOME")
    if explicit:
        return Path(explicit).expanduser().resolve()
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        return (Path(local_app_data) / "k12" / "dsh-home").resolve()
    return (Path.home() / ".local" / "share" / "k12" / "dsh-home").resolve()


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dsh-home", default=None)
    parser.add_argument("--profile", default="k12-student")
    args = parser.parse_args(argv)

    home = Path(args.dsh_home).resolve() if args.dsh_home else default_dsh_home()
    profile_dir = home / "profiles" / args.profile

    if not TEMPLATE_DIR.is_dir():
        print(f"runtime profile template missing: {TEMPLATE_DIR}", file=sys.stderr)
        return 2
    for name in PROFILE_FILES:
        if not (TEMPLATE_DIR / name).is_file():
            print(f"profile template file missing: {TEMPLATE_DIR / name}", file=sys.stderr)
            return 2

    profile_dir.mkdir(parents=True, exist_ok=True)
    for name in PROFILE_FILES:
        shutil.copyfile(TEMPLATE_DIR / name, profile_dir / name)
    # Profiles created by the CLI also carry a workspace marker; keep it so the
    # launcher does not treat the directory as a half-written profile.
    workspace = profile_dir / "pnpm-workspace.yaml"
    if not workspace.exists():
        workspace.write_text("packages:\n  - .\n", encoding="utf-8")

    print(f"dsh_home={home}")
    print(f"profile_dir={profile_dir}")
    for name in PROFILE_FILES:
        print(f"sha256[{name}]={digest(profile_dir / name)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
