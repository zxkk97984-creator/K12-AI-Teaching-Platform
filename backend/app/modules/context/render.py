"""Assemble ``student_input`` with the current message reserved first.

The contract caps ``student_input`` at 8000 characters (JSON Schema
``maxLength``, Unicode code points). That single field also carries the
optional context blocks, so the character budget is not a token budget: the
current student message is measured first and every optional block competes for
what is left.

The rendered separators are part of the measured string, so the algorithm trims
against the *rendered* length instead of summing block lengths. The message is
never modified; optional blocks are either shortened (server facts, page
snapshot) or dropped whole (style, task note, history).
"""

from __future__ import annotations

from app.modules.context.types import (
    PART_PRIORITY,
    PREFIX_PARTS,
    TRUNCATABLE_PARTS,
    ComposedInput,
    Part,
    PartReport,
)

TRUNCATION_MARK = "…（已截断）"
# The marker separates history from this turn. Optional blocks (style, facts,
# page snapshot) belong to the current turn, so they follow the marker too.
HISTORY_MARKER = "\n本轮上下文与当前学生消息：\n"
SEPARATOR = "\n\n"
MAX_TRIM_STEPS = 32


def _render(message: str, selected: dict[str, str], order: list[str]) -> str:
    prefix = [selected[name] for name in order if name in selected and name in PREFIX_PARTS]
    body = [selected[name] for name in order if name in selected and name not in PREFIX_PARTS]
    prefix_text = SEPARATOR.join(prefix)
    body_text = SEPARATOR.join(body)
    if prefix_text and body_text:
        return prefix_text + HISTORY_MARKER + body_text + SEPARATOR + message
    if prefix_text:
        return prefix_text + HISTORY_MARKER + message
    if body_text:
        return body_text + SEPARATOR + message
    return message


def compose_legacy_student_input(
    *,
    message: str,
    facts: str = "",
    style: str = "",
    scene: str = "",
    history: str = "",
    char_limit: int,
) -> ComposedInput:
    """The pre-V4 layout used by ``off`` and ``shadow``.

    Blocks keep their old order (history first, then the page snapshot, the style
    hint, the server facts, and the message last) and the same separators. The
    only intentional change is that the 8000-character cut no longer falls on the
    student message: whole optional blocks are dropped instead, in the old
    outermost-first order (history, page, style, facts).
    """

    message = message or ""
    limit = max(int(char_limit), 0)
    blocks = [
        ("recent_history", history),
        ("page_scene", scene),
        ("style", style),
        ("server_facts", facts),
    ]
    kept: dict[str, str] = {name: text.strip() for name, text in blocks if text and text.strip()}
    reports: list[PartReport] = []

    def render() -> str:
        body = SEPARATOR.join(
            kept[name] for name in ("page_scene", "style", "server_facts") if name in kept
        )
        current = body + SEPARATOR + message if body else message
        if "recent_history" in kept:
            return kept["recent_history"] + HISTORY_MARKER + current
        return current

    text = render()
    # Drop the outermost block first, exactly like the old prepend order, until
    # the message (which is never touched) fits.
    for name in ("recent_history", "page_scene", "style", "server_facts"):
        if len(text) <= limit:
            break
        if name in kept:
            kept.pop(name, None)
            text = render()

    for name, original in blocks:
        priority = PART_PRIORITY.get(name, "P7_PAGE_SCENE")
        length = len(original or "")
        if not (original or "").strip():
            reports.append(
                PartReport(
                    name=name,
                    priority=priority,
                    chars=0,
                    original_chars=0,
                    dropped=True,
                    dropped_reason="EMPTY",
                )
            )
        elif name not in kept:
            reports.append(
                PartReport(
                    name=name,
                    priority=priority,
                    chars=0,
                    original_chars=length,
                    dropped=True,
                    dropped_reason="BUDGET_EXCEEDED",
                )
            )
        else:
            reports.append(
                PartReport(
                    name=name,
                    priority=priority,
                    chars=len(kept[name]),
                    original_chars=length,
                )
            )
    return ComposedInput(text=text, message_chars=len(message), parts=tuple(reports))


def compose_student_input(
    *,
    message: str,
    parts: list[Part] | tuple[Part, ...] = (),
    char_limit: int,
) -> ComposedInput:
    """Render the message plus whatever optional blocks still fit."""

    message = message or ""
    limit = max(int(char_limit), 0)
    order = [part.name for part in parts]
    original = {part.name: part.text or "" for part in parts}
    selected = {name: text for name, text in original.items() if text.strip()}

    text = _render(message, selected, order)
    for _ in range(MAX_TRIM_STEPS):
        if len(text) <= limit:
            break
        lowest = next((name for name in reversed(order) if name in selected), None)
        if lowest is None:
            break
        overflow = len(text) - limit
        current = selected[lowest]
        if lowest in TRUNCATABLE_PARTS:
            keep = len(current) - overflow - len(TRUNCATION_MARK)
            if keep > 2 * len(TRUNCATION_MARK):
                selected[lowest] = current[:keep].rstrip() + TRUNCATION_MARK
                text = _render(message, selected, order)
                continue
        selected.pop(lowest, None)
        text = _render(message, selected, order)

    reports: list[PartReport] = []
    for name in order:
        priority = PART_PRIORITY.get(name, "P7_PAGE_SCENE")
        length = len(original[name])
        if not original[name].strip():
            reports.append(
                PartReport(
                    name=name,
                    priority=priority,
                    chars=0,
                    original_chars=0,
                    dropped=True,
                    dropped_reason="EMPTY",
                )
            )
        elif name not in selected:
            reports.append(
                PartReport(
                    name=name,
                    priority=priority,
                    chars=0,
                    original_chars=length,
                    dropped=True,
                    dropped_reason="BUDGET_EXCEEDED",
                )
            )
        else:
            kept = len(selected[name])
            reports.append(
                PartReport(
                    name=name,
                    priority=priority,
                    chars=kept,
                    original_chars=length,
                    truncated=kept < length,
                )
            )
    return ComposedInput(text=text, message_chars=len(message), parts=tuple(reports))
