"""Small constructors shared by the lesson catalogues."""

from __future__ import annotations


def scene(title, text, visual):
    return {"title": title, "text": text, "visual": visual}


def lesson(key, stage, title, summary, knowledge, chapter, scenes, objectives, alternative):
    return {
        "key": key,
        "stage": stage,
        "purpose": "LESSON",
        "title": title,
        "summary": summary,
        "knowledge": knowledge,
        "chapter": chapter,
        "scenes": scenes,
        "objectives": objectives,
        "text_alternative": alternative,
        "discovery": "讲解看完后，可以回到章节页继续阅读、提问或做配套练习。",
        "kind": "lesson",
    }


def flow(*steps, highlight=None):
    return {
        "kind": "flow",
        "steps": [
            {"label": item[0], "detail": item[1]} if isinstance(item, tuple) else {"label": item}
            for item in steps
        ],
        "highlight": highlight,
    }


def grid(cols, cells, note=""):
    return {"kind": "grid", "cols": cols, "cells": cells, "note": note}


def bars(items, note=""):
    return {
        "kind": "bars",
        "items": [{"label": label, "value": value, "color": color} for label, value, color in items],
        "note": note,
    }


def tokens(items, highlight=None, note=""):
    return {"kind": "tokens", "tokens": items, "highlight": highlight or [], "note": note}


def network(layers, note=""):
    return {
        "kind": "network",
        "layers": [
            [{"label": item, "hot": False} if isinstance(item, str) else item for item in layer]
            for layer in layers
        ],
        "note": note,
    }


def retrieval(query, chunks):
    return {"kind": "retrieval", "query": query, "chunks": chunks}


def chat(*messages):
    return {"kind": "chat", "messages": [{"role": role, "text": text} for role, text in messages]}


def timeline(*steps):
    return {"kind": "timeline", "steps": [{"title": title, "text": text} for title, text in steps]}


def compare(left_title, left_items, right_title, right_items):
    return {
        "kind": "compare",
        "left": {"title": left_title, "items": left_items},
        "right": {"title": right_title, "items": right_items},
    }


def plot(points, line=None, note=""):
    return {"kind": "plot", "points": points, "line": line or [], "note": note}
