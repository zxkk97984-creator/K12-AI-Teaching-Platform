"""Authenticated reply playback exercises the real DeepSeek request shape with fake audio."""

import io
import json
import wave

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.database import engine_for
from app.modules.identity.models import LearnerProfile, VoicePreference
from app.modules.teaching.models import ConversationMessage, LessonSession, MessageRole
from app.modules.voice import deepseek
from tests.identity_helpers import create_synthetic_user, login
from tests.teaching_helpers import create_app_client, csrf_headers


@pytest.mark.asyncio
async def test_speech_uses_only_owned_reply_prose_and_respects_output_preference(
    test_settings, monkeypatch
):
    settings = test_settings.model_copy(update={"deepseek_tts_api_key": SecretStr("test-tts")})
    password = "synthetic-tts-pass"
    owner = await create_synthetic_user(
        settings,
        username="tts.owner",
        password=password,
        voice_preference=VoicePreference.OUTPUT_ONLY,
    )
    await create_synthetic_user(
        settings,
        username="tts.other",
        password=password,
        voice_preference=VoicePreference.OUTPUT_ONLY,
    )
    factory = async_sessionmaker(engine_for(settings), expire_on_commit=False)
    async with factory() as db:
        session = LessonSession(
            owner_user_id=owner.id,
            conversation_type="FREE",
            curriculum_revision="synthetic",
            stage="PRIMARY_LOWER",
            grade=2,
            context={"internal_note": "never send"},
        )
        db.add(session)
        await db.flush()
        reply = ConversationMessage(
            owner_user_id=owner.id,
            session_id=session.id,
            role=MessageRole.ASSISTANT.value,
            content_markdown="正文的兼容副本",
            card={
                "message_markdown": "# **解释**\n- 看[课程](https://example.invalid/private)。\n```json\n{}\n```",
                "warnings": ["never send"],
            },
        )
        question = ConversationMessage(
            owner_user_id=owner.id,
            session_id=session.id,
            role=MessageRole.USER.value,
            content_markdown="学生提问。",
        )
        db.add_all([reply, question])
        await db.commit()

    requests = []
    samples = b"\x00\x00\x11\x00"

    def synthesize(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, content=samples, headers={"Content-Type": "audio/pcm"})

    client = create_app_client(settings)
    other_client = create_app_client(settings)
    original_client = httpx.AsyncClient
    monkeypatch.setattr(
        deepseek.httpx,
        "AsyncClient",
        lambda **kwargs: original_client(transport=httpx.MockTransport(synthesize), **kwargs),
    )
    path = f"/api/v1/voice/replies/{reply.id}/speech"
    async with client, other_client:
        assert (await login(client, "tts.owner", password)).status_code == 200
        assert (await login(other_client, "tts.other", password)).status_code == 200
        assert (await client.post(path)).status_code == 403
        assert (
            await other_client.post(path, headers=await csrf_headers(other_client))
        ).status_code == 404
        headers = await csrf_headers(client)
        question_path = f"/api/v1/voice/replies/{question.id}/speech"
        assert (await client.post(question_path, headers=headers)).status_code == 404
        assert requests == []

        response = await client.post(path, headers=headers)
        assert response.status_code == 200, response.text if response.status_code != 200 else ""
        assert response.headers["content-type"] == "audio/wav"
        assert response.headers["cache-control"] == "private, no-store"
        with wave.open(io.BytesIO(response.content)) as audio:
            assert (audio.getframerate(), audio.getnchannels(), audio.getsampwidth()) == (
                24_000,
                1,
                2,
            )
            assert audio.getnframes() == 2
            assert audio.readframes(2) == samples
        [upstream] = requests
        assert str(upstream.url) == "https://api.deepseek.com/v1/tools/tts"
        assert upstream.headers["authorization"] == "Bearer test-tts"
        assert json.loads(upstream.content) == {
            "text": "解释 看课程。",
            "voice_id": "stella",
            "format": "pcm",
            "filter_markdown": True,
        }

        client._transport.app.state.settings = settings.model_copy(
            update={"deepseek_tts_api_key": None}
        )
        assert (await client.post(path, headers=headers)).status_code == 503
        client._transport.app.state.settings = settings
        async with factory() as db:
            profile = await db.get(LearnerProfile, owner.id)
            profile.voice_preference = VoicePreference.INPUT_ONLY.value
            await db.commit()
        assert (await client.post(path, headers=headers)).status_code == 403
        assert len(requests) == 1
