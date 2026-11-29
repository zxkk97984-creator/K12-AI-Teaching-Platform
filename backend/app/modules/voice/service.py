from __future__ import annotations

from fastapi import HTTPException, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.identity.dependencies import SessionContext
from app.modules.identity.models import LearnerProfile, UserRole, VoicePreference
from app.modules.voice.deepseek import DeepSeekVoice, SpeechSynthesisError, synthesize_speech

WAV_RESPONSES = {
    200: {"content": {"audio/wav": {"schema": {"type": "string", "format": "binary"}}}},
    204: {"description": "Client disconnected during synthesis"},
    503: {"description": "Speech synthesis is not configured"},
}


async def require_voice_output(db: AsyncSession, context: SessionContext) -> None:
    if context.user.role == UserRole.ADMIN.value:
        return
    profile = await db.get(LearnerProfile, context.user.id)
    if profile is None or profile.voice_preference not in (
        VoicePreference.OUTPUT_ONLY,
        VoicePreference.INPUT_AND_OUTPUT,
    ):
        raise HTTPException(status_code=403, detail="请先在学习设置中开启语音输出。")


async def speech_response(
    request: Request, db: AsyncSession, text: str, voice_id: DeepSeekVoice
) -> Response:
    text = " ".join(text.split())
    if not text:
        raise HTTPException(status_code=422, detail="这段文字没有可朗读的正文。")
    # Bounding non-ASCII characters at two units keeps requests within the provider limit.
    if sum(1 if character.isascii() else 2 for character in text) > 10_000:
        raise HTTPException(status_code=422, detail="这段文字太长，请分段朗读。")

    secret = request.app.state.settings.deepseek_tts_api_key
    key = secret.get_secret_value().strip() if secret else ""
    if not key:
        raise HTTPException(status_code=503, detail="语音合成服务尚未配置。")

    # The caller has already loaded the authorized text. Free its DB connection during synthesis.
    await db.rollback()
    try:
        audio = await synthesize_speech(
            text, api_key=key, voice_id=voice_id, is_disconnected=request.is_disconnected
        )
    except SpeechSynthesisError as error:
        raise HTTPException(status_code=error.status_code, detail=str(error)) from None
    if audio is None:
        return Response(status_code=204)
    return Response(
        content=audio, media_type="audio/wav", headers={"Cache-Control": "private, no-store"}
    )
