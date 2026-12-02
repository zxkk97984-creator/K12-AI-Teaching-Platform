"""Extract a provisional teaching markdown string without exposing wire JSON.

Models stream structured JSON as text deltas (either the wrapped
``{"schema_version":"k12.teaching.turn.v1","kind":"final","response":{"message_markdown":...}}``
envelope or the flat ``{"schema_version":"k12.teaching.response.v1","message_markdown":...}``
shape). Only the ``message_markdown`` value of a final teaching reply is
suitable for a provisional bubble; plan payloads (``lookup_request``,
``skill_request``), sources, actions and identifiers remain private until
validation.
"""

from __future__ import annotations

import json


def _strip_optional_json_fence(document: str) -> str | None:
    trimmed = document.lstrip()
    if not trimmed.startswith("```"):
        return trimmed
    newline = trimmed.find("\n")
    if newline == -1:
        return None
    return trimmed[newline + 1 :].lstrip()


def _skip_ws(document: str, cursor: int) -> int:
    length = len(document)
    while cursor < length and document[cursor].isspace():
        cursor += 1
    return cursor


def _scan_string_value(document: str, quote_index: int) -> tuple[str | None, bool, int]:
    """Decode a JSON string starting at ``quote_index`` (which points at ``"``).

    Returns ``(decoded_prefix, closed, next_index)``. When ``closed`` is False
    the document ended before the closing quote and ``next_index`` equals
    ``len(document)``.
    """

    raw = document[quote_index + 1 :]
    result: list[str] = []
    cursor = 0
    length = len(raw)
    escapes = {
        '"': '"',
        "\\": "\\",
        "/": "/",
        "b": "\b",
        "f": "\f",
        "n": "\n",
        "r": "\r",
        "t": "\t",
    }
    while cursor < length:
        char = raw[cursor]
        if char == '"':
            return "".join(result), True, quote_index + 1 + cursor + 1
        if char != "\\":
            if ord(char) < 32:
                return None, False, len(document)
            result.append(char)
            cursor += 1
            continue
        if cursor + 1 >= length:
            break
        code = raw[cursor + 1]
        if code != "u":
            if code not in escapes:
                return None, False, len(document)
            result.append(escapes[code])
            cursor += 2
            continue
        if cursor + 6 > length:
            break
        try:
            point = int(raw[cursor + 2 : cursor + 6], 16)
        except ValueError:
            return None, False, len(document)
        if 0xD800 <= point <= 0xDBFF:
            if cursor + 12 > length:
                break
            if raw[cursor + 6 : cursor + 8] != "\\u":
                return None, False, len(document)
            try:
                low = int(raw[cursor + 8 : cursor + 12], 16)
            except ValueError:
                return None, False, len(document)
            if not 0xDC00 <= low <= 0xDFFF:
                return None, False, len(document)
            result.append(chr(0x10000 + (point - 0xD800) * 1024 + low - 0xDC00))
            cursor += 12
        elif 0xDC00 <= point <= 0xDFFF:
            return None, False, len(document)
        else:
            result.append(chr(point))
            cursor += 6
    return "".join(result), False, len(document)


def partial_teaching_markdown(document: str) -> str | None:
    """Extract provisional ``message_markdown`` from flat or wrapped final turns.

    Supports both:
    - wrapped: ``{"kind":"final","response":{"message_markdown":"..."}}``
    - flat: ``{"schema_version":"k12.teaching.response.v1","message_markdown":"..."}``

    Returns ``None`` for ``lookup_request`` / ``skill_request`` envelopes,
    unrelated nested objects, or malformed JSON.
    """

    body = _strip_optional_json_fence(document)
    if not body:
        return None
    length = len(body)
    cursor = body.find("{")
    if cursor == -1:
        return None

    stack: list[str] = []  # "object" | "array"
    expect_key: list[bool] = []
    in_response = False
    pending_key: str | None = None
    pending_key_depth = 0
    saw_colon = False
    in_string = False
    escaped = False
    key_start: int | None = None

    top_schema_version: str | None = None
    top_kind: str | None = None
    top_kind_partial: str | None = None
    top_message: str | None = None
    response_message: str | None = None

    while cursor < length:
        char = body[cursor]
        if in_string:
            if escaped:
                escaped = False
                cursor += 1
                continue
            if char == "\\":
                escaped = True
                cursor += 1
                continue
            if char == '"':
                in_string = False
                if key_start is not None:
                    try:
                        key = json.loads(body[key_start : cursor + 1])
                    except (json.JSONDecodeError, UnicodeDecodeError):
                        return None
                    key_start = None
                    depth = len(stack)
                    if depth == 1 and key in (
                        "schema_version",
                        "kind",
                        "response",
                        "message_markdown",
                    ):
                        pending_key = key
                        pending_key_depth = 1
                        saw_colon = False
                    elif depth == 2 and in_response and key == "message_markdown":
                        pending_key = key
                        pending_key_depth = 2
                        saw_colon = False
            cursor += 1
            continue

        if char.isspace():
            cursor += 1
            continue

        if pending_key is not None:
            if not saw_colon:
                if char == ":":
                    saw_colon = True
                    cursor += 1
                    continue
                pending_key = None
            else:
                if pending_key_depth == 1 and pending_key == "response":
                    pending_key = None
                    saw_colon = False
                    if char == "{":
                        stack.append("object")
                        expect_key.append(True)
                        in_response = True
                        cursor += 1
                        continue
                elif char == '"':
                    decoded, closed, next_cursor = _scan_string_value(body, cursor)
                    field = pending_key
                    field_depth = pending_key_depth
                    pending_key = None
                    saw_colon = False
                    if decoded is None:
                        return None
                    if field_depth == 1:
                        if field == "schema_version" and closed:
                            top_schema_version = decoded
                        elif field == "kind":
                            if closed:
                                top_kind = decoded
                                if top_kind != "final":
                                    return None
                            else:
                                top_kind_partial = decoded
                                if not "final".startswith(top_kind_partial):
                                    return None
                        elif field == "message_markdown":
                            top_message = decoded
                    elif field_depth == 2 and field == "message_markdown":
                        response_message = decoded
                    cursor = next_cursor
                    continue
                else:
                    pending_key = None
                    saw_colon = False

        if char == '"':
            in_string = True
            if stack and stack[-1] == "object" and expect_key[-1]:
                if len(stack) == 1 or (len(stack) == 2 and in_response):
                    key_start = cursor
                expect_key[-1] = False
            cursor += 1
            continue

        if char == "{":
            stack.append("object")
            expect_key.append(True)
            cursor += 1
            continue
        if char == "[":
            stack.append("array")
            expect_key.append(False)
            cursor += 1
            continue
        if char == "}":
            if not stack or stack[-1] != "object":
                return None
            if len(stack) == 2 and in_response:
                in_response = False
            stack.pop()
            expect_key.pop()
            cursor += 1
            continue
        if char == "]":
            if not stack or stack[-1] != "array":
                return None
            stack.pop()
            expect_key.pop()
            cursor += 1
            continue
        if char == ",":
            if stack and stack[-1] == "object":
                expect_key[-1] = True
            cursor += 1
            continue
        cursor += 1

    if top_kind is not None:
        return response_message if top_kind == "final" else None
    if top_kind_partial is not None:
        return None
    if response_message is not None:
        return response_message
    if top_schema_version == "k12.teaching.turn.v1":
        return None
    return top_message


def partial_top_level_string(document: str, field: str) -> str | None:
    depth = 0
    in_string = False
    escaped = False
    expect_key = False
    key_start: int | None = None
    for index, char in enumerate(document):
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
                if key_start is not None:
                    try:
                        key = json.loads(document[key_start : index + 1])
                    except (json.JSONDecodeError, UnicodeDecodeError):
                        return None
                    key_start = None
                    if key == field:
                        cursor = index + 1
                        while cursor < len(document) and document[cursor].isspace():
                            cursor += 1
                        if cursor >= len(document) or document[cursor] != ":":
                            return None
                        cursor += 1
                        while cursor < len(document) and document[cursor].isspace():
                            cursor += 1
                        if cursor >= len(document) or document[cursor] != '"':
                            return None
                        return _decode_string_prefix(document[cursor + 1 :])
            continue
        if char == '"':
            in_string = True
            if depth == 1 and expect_key:
                key_start = index
                expect_key = False
        elif char in "{[":
            depth += 1
            if depth == 1:
                expect_key = True
        elif char in "}]":
            depth -= 1
            if depth < 0:
                return None
        elif char == "," and depth == 1:
            expect_key = True
    return None


def _decode_string_prefix(raw: str) -> str | None:
    result: list[str] = []
    cursor = 0
    escapes = {
        '"': '"',
        "\\": "\\",
        "/": "/",
        "b": "\b",
        "f": "\f",
        "n": "\n",
        "r": "\r",
        "t": "\t",
    }
    while cursor < len(raw):
        char = raw[cursor]
        if char == '"':
            return "".join(result)
        if char != "\\":
            if ord(char) < 32:
                return None
            result.append(char)
            cursor += 1
            continue
        if cursor + 1 >= len(raw):
            break
        code = raw[cursor + 1]
        if code != "u":
            if code not in escapes:
                return None
            result.append(escapes[code])
            cursor += 2
            continue
        if cursor + 6 > len(raw):
            break
        try:
            point = int(raw[cursor + 2 : cursor + 6], 16)
        except ValueError:
            return None
        if 0xD800 <= point <= 0xDBFF:
            if cursor + 12 > len(raw):
                break
            if raw[cursor + 6 : cursor + 8] != "\\u":
                return None
            try:
                low = int(raw[cursor + 8 : cursor + 12], 16)
            except ValueError:
                return None
            if not 0xDC00 <= low <= 0xDFFF:
                return None
            result.append(chr(0x10000 + (point - 0xD800) * 1024 + low - 0xDC00))
            cursor += 12
        elif 0xDC00 <= point <= 0xDFFF:
            return None
        else:
            result.append(chr(point))
            cursor += 6
    return "".join(result)
