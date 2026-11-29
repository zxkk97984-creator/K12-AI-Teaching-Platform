"""Value objects for the context layer (no I/O, no database)."""

from __future__ import annotations

from dataclasses import dataclass, field

# Allocation order inside ``student_input``. The current student message is
# reserved before any of these parts, so a full-length message never truncates.
# There is no separate "task note" part: the task state already travels in the
# structured request fields, and an unused part would only be dead weight.
STUDENT_INPUT_PARTS: tuple[str, ...] = (
    "style",
    "server_facts",
    "recent_history",
    "episodic_history",
    "page_scene",
)

# Priority labels recorded in the context trace (V4 §二/§三).
PART_PRIORITY: dict[str, str] = {
    "style": "P2_TASK_STATE",
    "server_facts": "P2_TASK_STATE",
    "recent_history": "P3_RECENT_HISTORY",
    "episodic_history": "P6_EPISODIC_HISTORY",
    "page_scene": "P7_PAGE_SCENE",
}

# Parts that are split from their head instead of being dropped whole.
TRUNCATABLE_PARTS: frozenset[str] = frozenset({"server_facts", "page_scene"})

# Parts rendered before the "current student message" marker (history only).
PREFIX_PARTS: frozenset[str] = frozenset({"recent_history", "episodic_history"})

DROP_REASONS: tuple[str, ...] = (
    "BUDGET_EXCEEDED",
    "EMPTY",
    "DUPLICATE",
    "STALE",
    "FORGOTTEN",
    "NOT_AUTHORIZED",
    "LOW_RELEVANCE",
    "OVER_BUDGET_EMERGENCY",
)


@dataclass(frozen=True)
class PartReport:
    name: str
    priority: str
    chars: int
    original_chars: int
    dropped: bool = False
    dropped_reason: str | None = None
    truncated: bool = False


@dataclass(frozen=True)
class Part:
    name: str
    text: str


@dataclass(frozen=True)
class ComposedInput:
    text: str
    message_chars: int
    parts: tuple[PartReport, ...] = field(default_factory=tuple)

    @property
    def total_chars(self) -> int:
        return len(self.text)
