#!/usr/bin/env python
"""Install the rendered K12 creator bundle into an isolated DSH profile.

The installed desktop profile is never modified by this repository tooling.
Use it when you want a separate profile (for example the migration verification
profile) to serve the same eight presets from the repository copy.

    python platform/dsh/scripts/install_creator_bundle.py --profile k12-creator --apply
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
MIRROR = REPO_ROOT / "platform" / "dsh" / "bundle"
RENDER = Path(__file__).with_name("render_creator_bundle.py")


def default_dsh_home() -> Path:
    explicit = os.environ.get("K12_CREATOR_DSH_HOME")
    if explicit:
        return Path(explicit).expanduser().resolve()
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        return (Path(local_app_data) / "k12" / "dsh-creator").resolve()
    return (Path.home() / ".local" / "share" / "k12" / "dsh-creator").resolve()


def default_dsh_bin() -> Path:
    suffix = "dsh.exe" if sys.platform == "win32" else "dsh"
    scripts = "Scripts" if sys.platform == "win32" else "bin"
    return REPO_ROOT / "local-agent" / ".venv" / scripts / suffix


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dsh-home", default=None)
    parser.add_argument("--dsh-bin", default=None)
    parser.add_argument("--profile", default="k12-creator")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)

    home = Path(args.dsh_home).resolve() if args.dsh_home else default_dsh_home()
    dsh_bin = Path(args.dsh_bin).resolve() if args.dsh_bin else default_dsh_bin()
    target = home / "bundle"
    if not MIRROR.is_dir():
        print(f"bundle mirror missing: {MIRROR}", file=sys.stderr)
        return 2

    plan = {
        "dsh_home": str(home),
        "profile": args.profile,
        "bundle_dir": str(target),
        "dsh_bin": str(dsh_bin),
    }
    if not args.apply:
        print(plan)
        return 0

    home.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [sys.executable, str(RENDER), "--output", str(target), "--force"],
        check=True,
    )
    env = dict(os.environ)
    env["DSH_HOME"] = str(home)
    subprocess.run(
        [str(dsh_bin), "plugin", "--profile", args.profile, "add", f"file:{target}"],
        check=True,
        env=env,
    )
    print(f"installed {target} into profile {args.profile!r} under {home}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
