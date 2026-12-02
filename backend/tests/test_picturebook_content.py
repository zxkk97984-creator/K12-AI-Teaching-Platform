"""Data-only checks for the packaged picturebook library, illustrations, and TTS voice packs.

These tests do not touch the API or database: they protect the authoritative
``student-content.json`` package and the static SVG/JPG/MP3 files it references.
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CONTENT_PATH = REPO / "curriculum/source/synthetic/k12-demo-v1/student-content.json"
PUBLIC_ROOT = REPO / "frontend" / "public"
VALID_STAGES = {"PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR", "SENIOR"}
AI_ORIGINAL_IDS = ("xiaoman", "flower-robot", "fair-algorithm")
GROWTH_ORIGINAL_IDS = (
    "cloud-backpack",
    "water-drop",
    "robot-abu",
    "sloth-courier",
    "minute-monster",
)
ALL_BOOK_IDS = (*AI_ORIGINAL_IDS, *GROWTH_ORIGINAL_IDS)
PALETTE = {"#FFF8EC", "#2B2B2B", "#E86A5A", "#2F7F7A", "#F2C14E"}
VOICES = ("stella", "tide")


def _content() -> dict:
    return json.loads(CONTENT_PATH.read_text(encoding="utf-8"))


def test_catalog_is_v2_with_all_eight_original_picturebooks():
    content = _content()
    assert content["version"] == "synthetic-student-content-v2"
    books = content["picturebooks"]
    assert [book["id"] for book in books] == list(ALL_BOOK_IDS)
    assert len(books) == 8


def test_every_book_stage_is_known_and_reaches_the_intended_bands():
    books = {book["id"]: book for book in _content()["picturebooks"]}
    for book in books.values():
        assert book["stage"], book["id"]
        assert set(book["stage"]) <= VALID_STAGES, book["id"]
    assert set(books["xiaoman"]["stage"]) == {"PRIMARY_LOWER", "PRIMARY_UPPER"}
    assert set(books["flower-robot"]["stage"]) == {"PRIMARY_UPPER", "JUNIOR"}
    assert set(books["fair-algorithm"]["stage"]) == {"JUNIOR", "SENIOR"}
    assert set(books["cloud-backpack"]["stage"]) == {"PRIMARY_LOWER"}
    assert set(books["water-drop"]["stage"]) == {"PRIMARY_LOWER", "PRIMARY_UPPER"}
    assert set(books["robot-abu"]["stage"]) == {"PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR"}
    assert set(books["sloth-courier"]["stage"]) == {"PRIMARY_LOWER", "PRIMARY_UPPER"}
    assert set(books["minute-monster"]["stage"]) == {"PRIMARY_UPPER", "JUNIOR"}


def test_all_books_have_readable_pages_metadata_and_voice_packs():
    books = {book["id"]: book for book in _content()["picturebooks"]}
    for book_id in ALL_BOOK_IDS:
        book = books[book_id]
        expected_pages = 5 if book_id in AI_ORIGINAL_IDS else 6
        assert len(book["pages"]) == expected_pages, book_id
        assert book["is_test_fixture"] is False, book_id
        assert book["content_notice"] == "原创绘本 · 含配音朗读", book_id
        assert book["title"] and book["subtitle"] and book["topic"] and book["question"]
        for index, page in enumerate(book["pages"]):
            assert {"title", "text", "image", "caption", "audio", "audio_voices"} <= set(page), (
                book_id,
                index,
            )
            assert 100 <= len(page["text"]) <= 220, (book_id, index, len(page["text"]))
            assert page["caption"].strip(), (book_id, index)
            for voice in VOICES:
                voice_ref = page["audio_voices"][voice]
                assert voice_ref.startswith(f"/picturebooks/audio/{voice}/"), (
                    book_id,
                    index,
                    voice,
                )
                audio_path = PUBLIC_ROOT / voice_ref.removeprefix("/")
                assert audio_path.is_file(), f"missing audio pack: {voice_ref}"
                assert audio_path.stat().st_size > 2048, f"empty audio pack: {voice_ref}"


def test_every_referenced_picturebook_image_exists_under_public():
    books = _content()["picturebooks"]
    referenced: list[str] = []
    for book in books:
        referenced.append(book["image"])
        referenced.extend(
            page["image"] for page in book["pages"] if isinstance(page.get("image"), str)
        )
    assert len(referenced) == 8 + 15 + 30
    for reference in referenced:
        assert reference.startswith("/picturebooks/"), reference
        path = PUBLIC_ROOT / reference.removeprefix("/")
        assert path.is_file(), f"missing packaged illustration: {reference}"
        assert path.suffix in {".jpg", ".svg"}, reference


def test_svg_illustrations_are_well_formed_xml():
    for book_id in AI_ORIGINAL_IDS:
        for page_number in range(1, 6):
            path = PUBLIC_ROOT / "picturebooks" / f"{book_id}-{page_number:02d}.svg"
            assert path.is_file(), path.name
            root = ET.parse(path).getroot()
            assert root.tag == "{http://www.w3.org/2000/svg}svg", path.name
            assert root.get("viewBox") == "0 0 800 600", path.name
            assert root.get("width") == "800" and root.get("height") == "600", path.name
            text = path.read_text(encoding="utf-8")
            assert "<text" not in text, path.name
            assert "<image" not in text, path.name
            assert "href=" not in text, path.name
            assert any(color in text for color in PALETTE), path.name

    for book_id in GROWTH_ORIGINAL_IDS:
        cover = PUBLIC_ROOT / "picturebooks" / f"{book_id}-cover.jpg"
        assert cover.is_file() and cover.read_bytes()[:2] == b"\xff\xd8", cover.name
        for page_number in range(1, 7):
            path = PUBLIC_ROOT / "picturebooks" / f"{book_id}-{page_number:02d}.svg"
            assert path.is_file(), path.name
            root = ET.parse(path).getroot()
            assert root.tag == "{http://www.w3.org/2000/svg}svg", path.name
            assert root.get("viewBox") == "0 0 400 320", path.name
