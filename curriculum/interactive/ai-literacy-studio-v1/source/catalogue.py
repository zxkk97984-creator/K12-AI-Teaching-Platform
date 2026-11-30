"""Canonical activity catalogue for the AI literacy studio."""

from __future__ import annotations

from catalogue_games import GAMES
from catalogue_labs import LABS
from catalogue_lessons import LESSONS

COURSE = "ai-literacy-k12"

STAGES = {
    "PRIMARY_LOWER": ("小学低段", "#2167b3", "#fff4cf"),
    "PRIMARY_UPPER": ("小学高段", "#2b5e94", "#e7f1fa"),
    "JUNIOR": ("初中", "#805c20", "#fff2d8"),
    "SENIOR": ("高中", "#234663", "#e7f0f8"),
}

ACTIVITIES = LESSONS + GAMES + LABS
