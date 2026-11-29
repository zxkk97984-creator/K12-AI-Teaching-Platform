"""Dump each preset's `kb` and `contract` row config from cordis.patch.yml.

The YAML uses the Loader's `!!js` tag for platform-conditional rows, which plain
YAML parsers reject; this script tags them as scalars so the file still parses and
the environment-independent rows can be extracted.

Usage: python scripts/dump-preset-configs.py
"""

import json
from pathlib import Path

import yaml

BUNDLE = Path(__file__).resolve().parent.parent
PATCH = BUNDLE / "cordis.patch.yml"
OUT = BUNDLE / "evals" / "preset-configs.json"


class Loader(yaml.SafeLoader):
    pass


Loader.add_constructor(
    "tag:yaml.org,2002:js", lambda loader, node: {"__js__": loader.construct_scalar(node)}
)


def main() -> None:
    rows = yaml.load(PATCH.read_text(encoding="utf-8"), Loader=Loader)[0]["insert"]
    presets = []
    for row in rows:
        config = row["config"]
        entry = {"id": config["id"], "name": config.get("name"), "kb": None, "contract": None}
        for plugin in config["plugins"]:
            if plugin.get("id") == "kb":
                entry["kb"] = plugin["config"]
            elif plugin.get("id") == "contract":
                entry["contract"] = plugin["config"]
        presets.append(entry)
    OUT.write_text(json.dumps(presets, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT} with {len(presets)} presets")


if __name__ == "__main__":
    main()
