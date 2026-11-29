"""Match browser reading segments to the visible chapter or an authorized answer."""

from __future__ import annotations

import re
from html import unescape

from pydantic import BaseModel, ConfigDict, Field

from app.modules.content.schemas import ChapterDetailDTO, RenderedBlock, SelfTestAnswerDTO


class ChapterSpeechRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revision: int = Field(ge=1, le=10_000)
    text: str = Field(min_length=1, max_length=500)
    block_id: str | None = Field(default=None, pattern=r"^b[1-9][0-9]{0,14}$")
    question_id: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{1,40}$")


_CODE_HINT = "代码示例，请对照正文查看。"


def _key(text: str) -> str:
    """Match the words after rendering, tolerating formatting and table spacing."""
    return "".join(character for character in unescape(text) if character.isalnum())


def _markdown_key(text: str) -> str:
    text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\[[^\]]*\]", r"\1", text)
    text = re.sub(r"^[ \t]*(?:\d+[.)]|[-*+])\s+(?:\[[ xX]\]\s+)?", "", text, flags=re.M)
    text = re.sub(r"(\${1,2})(.+?)\1", r" 公式 \2 ", text, flags=re.S)
    return _key(text)


def _block_text(block: RenderedBlock) -> str:
    if block.type == "MARKDOWN":
        return _markdown_key(block.text or "")
    parts = [block.title, block.text, block.alt, block.caption]
    if block.example:
        parts.extend([block.example.label, block.example.text])
    return _key(" ".join(part for part in parts if part))


def chapter_speech_matches(
    chapter: ChapterDetailDTO, payload: ChapterSpeechRequest, answer: SelfTestAnswerDTO | None
) -> bool:
    requested = _key(payload.text)
    if not requested:
        return False
    if answer:
        choice = "正确选项" + "".join(answer.correct_options) if answer.correct_options else ""
        return requested in (
            _key(choice)
            + "参考答案"
            + _markdown_key(answer.reference_answer)
            + "答案解析"
            + _markdown_key(answer.explanation)
        )

    blocks = [block for block in chapter.blocks if isinstance(block, RenderedBlock)]
    if payload.block_id and all(block.block_id != payload.block_id for block in blocks):
        return False
    if payload.text.strip() == _CODE_HINT and any(block.type == "MARKDOWN" for block in blocks):
        return True
    # Selections can span adjacent rendered blocks. Only displayable fields are used.
    return requested in (_key(chapter.title) + "".join(_block_text(block) for block in blocks))
