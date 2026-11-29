"""DeepSeek speech synthesis for authorized teaching text."""

from __future__ import annotations

import asyncio
import io
import wave
from collections.abc import Awaitable, Callable
from typing import Literal

import httpx

TTS_URL = "https://api.deepseek.com/v1/tools/tts"
SAMPLE_RATE = 24_000
SAMPLE_WIDTH = 2
MAX_PCM_BYTES = SAMPLE_RATE * SAMPLE_WIDTH * 30 * 60
DeepSeekVoice = Literal["stella", "tide"]


class SpeechSynthesisError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code


async def synthesize_speech(
    text: str,
    *,
    api_key: str,
    voice_id: DeepSeekVoice,
    is_disconnected: Callable[[], Awaitable[bool]],
) -> bytes | None:
    """Return a complete WAV with a finite header for reliable browser seeking."""
    client_timeout = httpx.Timeout(60, connect=8)
    pcm = bytearray()
    try:
        async with (
            asyncio.timeout(90),
            httpx.AsyncClient(timeout=client_timeout, trust_env=False) as client,
            client.stream(
                "POST",
                TTS_URL,
                headers={"Authorization": f"Bearer {api_key}", "Accept": "audio/pcm"},
                json={"text": text, "voice_id": voice_id, "format": "pcm", "filter_markdown": True},
            ) as response,
        ):
            if response.status_code == 400:
                raise SpeechSynthesisError(422, "这段文字暂时无法合成为语音。")
            if response.status_code == 429:
                raise SpeechSynthesisError(429, "朗读请求较多，请稍后重试。")
            if response.status_code == 504:
                raise SpeechSynthesisError(504, "准备语音超时，请重试。")
            response.raise_for_status()
            media_type = response.headers.get("content-type", "").partition(";")[0].strip().lower()
            if media_type != "audio/pcm":
                raise SpeechSynthesisError(502, "语音服务返回的音频无法播放。")
            async for chunk in response.aiter_bytes():
                if await is_disconnected():
                    return None
                if len(pcm) + len(chunk) > MAX_PCM_BYTES:
                    raise SpeechSynthesisError(502, "合成音频超出长度限制。")
                pcm.extend(chunk)
    except (TimeoutError, httpx.TimeoutException):
        raise SpeechSynthesisError(504, "准备语音超时，请重试。") from None
    except httpx.HTTPError:
        raise SpeechSynthesisError(502, "语音服务暂时不可用，请重试。") from None

    if not pcm or len(pcm) % SAMPLE_WIDTH:
        raise SpeechSynthesisError(502, "语音服务返回的音频不完整，请重试。")
    with io.BytesIO() as wav:
        with wave.open(wav, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(SAMPLE_WIDTH)
            audio.setframerate(SAMPLE_RATE)
            audio.writeframes(pcm)
        return wav.getvalue()
