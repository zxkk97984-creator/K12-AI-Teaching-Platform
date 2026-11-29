"""Concept alias expansion for lexical history search.

This is not a knowledge base: it reuses a small maintained list of common
synonyms (``data/concept_aliases.v1.json``) so that "函数增减性" can still find a
message that says "函数的单调性" without any embedding model. Expansion only
adds recall candidates; the relevance threshold and the strong-signal rule keep
unrelated history out.
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

ALIAS_PATH = Path(__file__).resolve().parent / "data" / "concept_aliases.v1.json"
MAX_CONCEPTS = 3
MAX_TERMS = 24
STOPWORDS = frozenset(
    {
        "什么",
        "怎么",
        "怎样",
        "为什",
        "我们",
        "你们",
        "之前",
        "刚才",
        "刚刚",
        "上次",
        "昨天",
        "那个",
        "这个",
        "方法",
        "可以",
        "知道",
        "请问",
        "一下",
        "还是",
        "就是",
        "然后",
        "因为",
        "所以",
        "是不",
        "有没",
        "能不",
        "老师",
        "学生",
        "问题",
        "内容",
        "时候",
        "现在",
        "已经",
        "继续",
        "接着",
        "记得",
        "讲过",
        "说过",
        "那道",
        "这道",
        "那种",
        "这种",
        "第二",
        "第一",
        "三种",
        "两个",
    }
)
_LATIN = re.compile(r"[a-z0-9_]{2,}")
_CJK = re.compile(r"[\u4e00-\u9fff]+")


@lru_cache(maxsize=1)
def aliases() -> tuple[tuple[str, tuple[str, ...]], ...]:
    """Return ``(canonical, names)`` pairs from the maintained data file."""

    try:
        payload: dict[str, Any] = json.loads(ALIAS_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return ()
    concepts = payload.get("concepts")
    if not isinstance(concepts, list):
        return ()
    pairs: list[tuple[str, tuple[str, ...]]] = []
    for entry in concepts:
        if not isinstance(entry, dict):
            continue
        canonical = entry.get("canonical")
        if not isinstance(canonical, str) or not canonical.strip():
            continue
        names = [canonical.strip()]
        raw_aliases = entry.get("aliases")
        if isinstance(raw_aliases, list):
            names.extend(item.strip() for item in raw_aliases if isinstance(item, str))
        pairs.append((canonical.strip(), tuple(dict.fromkeys(name for name in names if name))))
    return tuple(pairs)


def terms(text: str, *, limit: int = MAX_TERMS) -> tuple[str, ...]:
    """Bounded content terms: latin words plus CJK bigrams, stopwords removed."""

    found: list[str] = list(_LATIN.findall((text or "").lower()))
    for segment in _CJK.findall(text or ""):
        found.extend(segment[index : index + 2] for index in range(len(segment) - 1))
    ordered: list[str] = []
    for term in found:
        if term in STOPWORDS or len(term) < 2 or term in ordered:
            continue
        ordered.append(term)
        if len(ordered) >= limit:
            break
    return tuple(ordered)


def expand(query: str, base_terms: tuple[str, ...]) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """Return ``(alias_terms, canonical_concepts)`` for a query.

    A concept expands only when its canonical name or one of its aliases appears
    in the query. At most three concepts and ``MAX_TERMS`` extra terms are added
    so a broad word such as 函数 cannot pull in the whole file.
    """

    if not query:
        return (), ()
    extra: list[str] = []
    matched: list[str] = []
    for canonical, names in aliases():
        if not any(name in query for name in names):
            continue
        matched.append(canonical)
        for name in names:
            if len(name) >= 2 and name not in base_terms and name not in extra:
                extra.append(name)
        if len(matched) >= MAX_CONCEPTS or len(extra) >= MAX_TERMS:
            break
    return tuple(extra[:MAX_TERMS]), tuple(matched)


def phrases(query: str, *, size: int = 3, limit: int = 16) -> tuple[str, ...]:
    """CJK n-grams used for the phrase-match bonus (never used alone as evidence)."""

    found: list[str] = []
    for segment in _CJK.findall(query or ""):
        for index in range(max(len(segment) - size + 1, 0)):
            phrase = segment[index : index + size]
            if phrase in STOPWORDS or phrase in found:
                continue
            found.append(phrase)
            if len(found) >= limit:
                return tuple(found)
    return tuple(found)
