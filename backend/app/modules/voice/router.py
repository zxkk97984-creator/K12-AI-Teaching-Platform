from __future__ import annotations

import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.identity.dependencies import SessionContext, csrf_dependency, require_student
from app.modules.identity.models import LearnerProfile, VoicePreference
from app.modules.teaching.models import ConversationMessage, LessonSession, MessageRole
from app.modules.voice.deepseek import DeepSeekVoice
from app.modules.voice.service import WAV_RESPONSES, speech_response

router = APIRouter(prefix="/voice", tags=["voice"])


def narration_text(markdown: str) -> str:
    text = re.sub(r"```.*?(?:```|\Z)|~~~.*?(?:~~~|\Z)", " ", markdown, flags=re.DOTALL)
    text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"https?://[^\s<>]+|<[^>]*>|\{[^{}]*\}", " ", text)
    text = re.sub(r"\b[0-9a-f]{8}-[0-9a-f-]{27,}\b", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)", "", text, flags=re.MULTILINE)
    text = re.sub(r"[*_~`|]", "", text)
    return " ".join(text.split())


@router.post(
    "/replies/{message_id}/speech",
    dependencies=[Depends(csrf_dependency)],
    response_class=Response,
    responses=WAV_RESPONSES,
)
async def read_reply_aloud(
    message_id: uuid.UUID,
    request: Request,
    voice_id: DeepSeekVoice = "stella",
    context: SessionContext = Depends(require_student),
    db: AsyncSession = Depends(get_session),
) -> Response:
    owner_id = context.user.id
    row = (
        await db.execute(
            select(
                ConversationMessage.content_markdown,
                ConversationMessage.card,
                LearnerProfile.voice_preference,
            )
            .join(LessonSession, LessonSession.id == ConversationMessage.session_id)
            .outerjoin(LearnerProfile, LearnerProfile.user_id == LessonSession.owner_user_id)
            .where(
                ConversationMessage.id == message_id,
                ConversationMessage.owner_user_id == owner_id,
                LessonSession.owner_user_id == owner_id,
                ConversationMessage.role == MessageRole.ASSISTANT.value,
            )
        )
    ).one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="回复不存在。")
    markdown, card, preference = row
    if preference not in (VoicePreference.OUTPUT_ONLY, VoicePreference.INPUT_AND_OUTPUT):
        raise HTTPException(status_code=403, detail="请先在学习设置中开启语音输出。")
    card_text = (card or {}).get("message_markdown")
    prose = narration_text(card_text if isinstance(card_text, str) else markdown)
    if not prose:
        raise HTTPException(status_code=422, detail="这条回复没有可朗读的正文。")
    return await speech_response(request, db, prose, voice_id)
