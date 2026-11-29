"""Data-only checks for the packaged picturebook library and its illustrations.

These tests do not touch the API or database: they protect the authoritative
``student-content.json`` package and the static SVG files it references.
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CONTENT_PATH = REPO / "curriculum/source/synthetic/k12-demo-v1/student-content.json"
PUBLIC_ROOT = REPO / "frontend" / "public"
VALID_STAGES = {"PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR", "SENIOR"}
EXAMPLE_IDS = ("crow", "tortoise")
ORIGINAL_IDS = ("xiaoman", "flower-robot", "fair-algorithm")
PALETTE = {"#FFF8EC", "#2B2B2B", "#E86A5A", "#2F7F7A", "#F2C14E"}


def _content() -> dict:
    return json.loads(CONTENT_PATH.read_text(encoding="utf-8"))


def _picturebook_files() -> list[Path]:
    return sorted(PUBLIC_ROOT.glob("picturebooks/*"))


def test_catalog_is_v2_with_the_two_examples_and_three_original_books():
    content = _content()
    assert content["version"] == "synthetic-student-content-v2"
    books = content["picturebooks"]
    assert [book["id"] for book in books] == [*EXAMPLE_IDS, *ORIGINAL_IDS]
    assert len(books) == 5


def test_every_book_stage_is_known_and_reaches_the_intended_bands():
    books = {book["id"]: book for book in _content()["picturebooks"]}
    for book in books.values():
        assert book["stage"], book["id"]
        assert set(book["stage"]) <= VALID_STAGES, book["id"]
    assert set(books["xiaoman"]["stage"]) == {"PRIMARY_LOWER", "PRIMARY_UPPER"}
    assert set(books["flower-robot"]["stage"]) == {"PRIMARY_UPPER", "JUNIOR"}
    assert set(books["fair-algorithm"]["stage"]) == {"JUNIOR", "SENIOR"}


def test_original_books_have_five_readable_pages_with_story_metadata():
    books = {book["id"]: book for book in _content()["picturebooks"]}
    for book_id in ORIGINAL_IDS:
        book = books[book_id]
        assert len(book["pages"]) == 5, book_id
        assert book["is_test_fixture"] is False, book_id
        assert book["content_notice"] == "原创绘本 · 未经人工教学审校"
        assert book["credit"] == "原创故事与插图：霜铃 K12"
        assert book["title"] and book["subtitle"] and book["topic"] and book["question"]
        assert book["image"] == book["pages"][0]["image"], book_id
        for index, page in enumerate(book["pages"]):
            assert {"title", "text", "image", "caption"} <= set(page), (book_id, index)
            assert 100 <= len(page["text"]) <= 220, (book_id, index, len(page["text"]))
            assert page["caption"].strip(), (book_id, index)


def test_every_referenced_picturebook_image_exists_under_public():
    books = _content()["picturebooks"]
    referenced: list[str] = []
    for book in books:
        referenced.append(book["image"])
        referenced.extend(
            page["image"] for page in book["pages"] if isinstance(page.get("image"), str)
        )
    assert len(referenced) == 15 + 2 + 3  # three original covers repeat page one
    for reference in referenced:
        assert reference.startswith("/picturebooks/"), reference
        path = PUBLIC_ROOT / reference.removeprefix("/")
        assert path.is_file(), f"missing packaged illustration: {reference}"
        assert path.suffix in {".jpg", ".svg"}, reference

    original_images = {
        page["image"] for book in books if book["id"] in ORIGINAL_IDS for page in book["pages"]
    }
    assert len(original_images) == 15
    for reference in original_images:
        assert reference.endswith(".svg")
        assert reference.startswith("/picturebooks/")


def test_original_svg_illustrations_are_well_formed_flat_vectors():
    for book_id in ORIGINAL_IDS:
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


def test_illustration_directory_holds_the_two_example_jpgs_and_fifteen_svgs():
    names = {path.name for path in _picturebook_files()}
    expected_svgs = {
        f"{book_id}-{page_number:02d}.svg"
        for book_id in ORIGINAL_IDS
        for page_number in range(1, 6)
    }
    assert expected_svgs <= names
    assert {"crow-pitcher.jpg", "hare-tortoise.jpg"} <= names
    assert len(expected_svgs) == 15
