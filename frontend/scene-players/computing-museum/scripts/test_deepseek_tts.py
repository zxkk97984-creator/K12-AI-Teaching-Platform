# -*- coding: utf-8 -*-
"""Test DeepSeek official TTS and save one WAV sample."""
import os
import requests
from pathlib import Path

for k in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"):
    os.environ.pop(k, None)
os.environ["NO_PROXY"] = "*"

key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
if not key:
    raise SystemExit("DEEPSEEK_API_KEY is not set")

url = "https://api.deepseek.com/v1/tools/tts"
body = {"text": "你好，我是小智。欢迎来到计算机文明探索馆。", "voice_id": "stella", "format": "wav"}
r = requests.post(
    url,
    headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    json=body,
    timeout=90,
    proxies={"http": None, "https": None},
)
print("status", r.status_code, "content-type", r.headers.get("content-type"), "bytes", len(r.content))
if r.status_code != 200:
    print(r.text[:500])
    raise SystemExit(1)
out = Path("artifacts/ds-tts-test.wav")
out.write_bytes(r.content)
print("saved", out, out.stat().st_size)
