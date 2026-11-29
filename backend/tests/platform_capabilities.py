"""Host capabilities that are not guaranteed on every development platform.

The product code stays fail-closed everywhere; these helpers only let a test
report "this host cannot express the guarantee" instead of a false failure.
POSIX hosts keep full coverage, and Windows keeps everything that does not
depend on the missing capability.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

_symlink_supported: bool | None = None


def symlinks_supported() -> bool:
    """Whether this account may create symlinks.

    Windows requires SeCreateSymbolicLinkPrivilege (developer mode or an
    elevated token); without it ``os.symlink`` raises WinError 1314.
    """

    global _symlink_supported
    if _symlink_supported is None:
        with tempfile.TemporaryDirectory(prefix="k12-symlink-probe-") as directory:
            root = Path(directory)
            target = root / "target.txt"
            target.write_text("probe", encoding="utf-8")
            try:
                os.symlink(target, root / "link.txt")
                _symlink_supported = True
            except (OSError, NotImplementedError):
                _symlink_supported = False
    return _symlink_supported


def posix_mode_bits_supported() -> bool:
    """Whether ``st_mode`` carries POSIX permission bits.

    Windows reports 0o666/0o777 for every ordinary file, so an assertion about
    mode 0600 cannot hold there; the account-profile ACL is the real boundary
    and ``os.chmod`` only toggles the read-only attribute.
    """

    return os.name != "nt"


def posix_shell_runtime_supported() -> bool:
    """Whether the bash runtime helpers can run on this host.

    ``scripts/load-runtime-env.sh`` and ``scripts/qa-runtime.sh`` depend on
    ``getent``, ``stat -c`` and ``python3``; Windows uses ``k12.ps1`` and
    ``scripts/windows`` instead.
    """

    return os.name != "nt"
