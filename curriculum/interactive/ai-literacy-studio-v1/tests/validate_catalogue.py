"""Validate the authored catalogue before generating packages."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "source"))

from catalogue import ACTIVITIES


def validate() -> list[str]:
    errors: list[str] = []
    keys = set()
    for activity in ACTIVITIES:
        key = activity["key"]
        if key in keys:
            errors.append(f"duplicate key: {key}")
        keys.add(key)
        if activity["stage"] not in {
            "PRIMARY_LOWER",
            "PRIMARY_UPPER",
            "JUNIOR",
            "SENIOR",
        }:
            errors.append(f"{key}: unknown stage")
        if activity["purpose"] not in {"LESSON", "GAME", "EXPERIMENT"}:
            errors.append(f"{key}: unknown purpose")
        if not activity.get("chapter"):
            errors.append(f"{key}: missing chapter")
        if activity["purpose"] == "LESSON":
            if len(activity["scenes"]) < 3:
                errors.append(f"{key}: lesson needs at least 3 scenes")
            for scene in activity["scenes"]:
                if not scene.get("title") or not scene.get("text"):
                    errors.append(f"{key}: scene missing title/text")
                if not scene.get("visual"):
                    errors.append(f"{key}: scene missing visual")
        elif activity["purpose"] == "GAME":
            if len(activity["rounds"]) != 3:
                errors.append(f"{key}: game needs exactly 3 rounds")
            if activity.get("mode") not in {
                "choice",
                "multi",
                "order",
                "match",
                "grid",
            }:
                errors.append(f"{key}: unknown game mode")
            for index, round_ in enumerate(activity["rounds"]):
                mode = round_.get("mode")
                label = f"{key} round {index + 1}"
                if mode in {"choice", "multi"}:
                    ids = {option["id"] for option in round_["options"]}
                    if mode == "choice" and round_["answer"] not in ids:
                        errors.append(f"{label}: choice answer is not an option")
                    if mode == "multi" and not set(round_["answer"]) <= ids:
                        errors.append(f"{label}: multi answer contains unknown option")
                elif mode == "order":
                    ids = {item["id"] for item in round_["items"]}
                    if set(round_["answer"]) != ids:
                        errors.append(f"{label}: order answer must use every item once")
                elif mode == "match":
                    item_ids = {item["id"] for item in round_["items"]}
                    label_ids = {item["id"] for item in round_["labels"]}
                    if set(round_["answer"]) != item_ids:
                        errors.append(f"{label}: match answer must cover every item")
                    if not set(round_["answer"].values()) <= label_ids:
                        errors.append(f"{label}: match answer uses an unknown label")
                elif mode == "grid":
                    palette = {item["id"] for item in round_["palette"]}
                    if len(round_["target"]) != round_["rows"] * round_["cols"]:
                        errors.append(f"{label}: grid target has the wrong size")
                    if not set(round_["target"]) <= palette:
                        errors.append(
                            f"{label}: grid target uses an unknown palette id"
                        )
                else:
                    errors.append(f"{label}: unknown round mode")
        else:
            lab = activity["lab"]
            param = lab["param"]
            if param["min"] > param["default"] or param["default"] > param["max"]:
                errors.append(f"{key}: default is outside the slider range")
            values = [row["value"] for row in lab["table"]]
            if len(values) < 2 or len(set(values)) != len(values):
                errors.append(f"{key}: lab needs at least two distinct rows")
            for row in lab["table"]:
                if not (param["min"] <= row["value"] <= param["max"]):
                    errors.append(f"{key}: lab row outside slider range")
                if not row.get("output"):
                    errors.append(f"{key}: lab row missing output")
    catalog = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))
    if len(catalog["items"]) != len(ACTIVITIES):
        errors.append("catalog item count does not match activities")
    for item, activity in zip(catalog["items"], ACTIVITIES, strict=False):
        if item["folder"] != f"packages/{activity['key']}":
            errors.append(f"{activity['key']}: catalog folder mismatch")
        if item["stage"] != activity["stage"]:
            errors.append(f"{activity['key']}: catalog stage mismatch")
        if not (ROOT / item["folder"] / "index.html").exists():
            errors.append(f"{activity['key']}: package folder missing")
    return errors


if __name__ == "__main__":
    problems = validate()
    if problems:
        raise SystemExit("\n".join(problems))
    print(f"catalogue ok: {len(ACTIVITIES)} activities")
