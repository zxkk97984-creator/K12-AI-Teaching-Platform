"""Bespoke high-polish HTML5 games for PRIMARY_LOWER."""

from __future__ import annotations

from .animal_tree import build_animal_tree
from .doodle_guess import build_doodle_guess
from .garbage_guard import build_garbage_guard
from .privacy_shield import build_privacy_shield
from .voice_butler import build_voice_butler

LOWER_GAME_BUILDERS = {
    "voice_butler": build_voice_butler,
    "doodle_guess": build_doodle_guess,
    "garbage_guard": build_garbage_guard,
    "animal_tree": build_animal_tree,
    "privacy_shield": build_privacy_shield,
}
