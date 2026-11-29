# -*- coding: utf-8 -*-
"""
用 DeepSeek 官方语音合成（TTS）重新生成博物馆讲解包。

接口：POST https://api.deepseek.com/v1/tools/tts
音色：stella（海星，女声）
运行前需要设置环境变量 DEEPSEEK_API_KEY，Key 不会写入项目文件。

台词来自 artifacts/voice-texts.json；输出 public/audio/voice/<hash>.mp3 + manifest.json。
"""
import concurrent.futures
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path

import requests

for k in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"):
    os.environ.pop(k, None)
os.environ["NO_PROXY"] = "*"

ROOT = Path(__file__).resolve().parent.parent
TEXTS_FILE = ROOT / "artifacts" / "voice-texts.json"
OUT_DIR = ROOT / "public" / "audio" / "voice"
MANIFEST = OUT_DIR / "manifest.json"
META = OUT_DIR / "voice-meta.json"
API = "https://api.deepseek.com/v1/tools/tts"
VOICE = os.environ.get("DEEPSEEK_TTS_VOICE", "stella")
WORKERS = int(os.environ.get("DEEPSEEK_TTS_WORKERS", "5"))
FFMPEG = "ffmpeg"
FFPROBE = "ffprobe"
KEY = os.environ.get("DEEPSEEK_API_KEY", "").strip()

OUT_DIR.mkdir(parents=True, exist_ok=True)
if not KEY:
    raise SystemExit("请先设置环境变量 DEEPSEEK_API_KEY")


def text_hash(text: str) -> str:
    h = 2166136261
    for ch in text:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return f"{h:08x}"


def probe_duration(path: Path) -> float:
    try:
        out = subprocess.check_output(
            [FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
            text=True,
        ).strip()
        return round(float(out), 3)
    except Exception:
        return 0.0


def synthesize(text: str, out_path: Path) -> float:
    last_err = None
    tmp_wav = None
    for attempt in range(4):
        try:
            r = requests.post(
                API,
                headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json"},
                json={"text": text, "voice_id": VOICE, "format": "wav", "filter_markdown": True},
                timeout=90,
                proxies={"http": None, "https": None},
            )
            if r.status_code == 429:
                time.sleep(2.5 * (attempt + 1))
                last_err = "HTTP 429 rate limited"
                continue
            if r.status_code != 200:
                last_err = f"HTTP {r.status_code}: {r.text[:200]}"
                time.sleep(1.2 * (attempt + 1))
                continue
            if not r.content.startswith(b"RIFF") or len(r.content) < 2000:
                last_err = f"invalid audio {len(r.content)} bytes"
                continue
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as fh:
                fh.write(r.content)
                tmp_wav = fh.name
            subprocess.run(
                [
                    FFMPEG, "-y", "-hide_banner", "-loglevel", "error",
                    "-i", tmp_wav,
                    "-ac", "1", "-ar", "24000", "-codec:a", "libmp3lame", "-b:a", "40k",
                    str(out_path),
                ],
                check=True,
                timeout=60,
            )
            return probe_duration(out_path)
        except Exception as exc:  # noqa: BLE001
            last_err = str(exc)
            time.sleep(1.2 * (attempt + 1))
        finally:
            if tmp_wav:
                try:
                    os.unlink(tmp_wav)
                except OSError:
                    pass
                tmp_wav = None
    raise RuntimeError(str(last_err))


def main():
    payload = json.loads(TEXTS_FILE.read_text(encoding="utf-8"))
    texts = payload["texts"]
    total_chars = sum(len(t) for t in texts)
    print(f"DeepSeek 官方 TTS · {VOICE} · {len(texts)} 条 · {total_chars} 字符")
    manifest = {}
    done = 0
    failures = []

    def one(item):
        text = item
        digest = text_hash(text)
        out = OUT_DIR / f"{digest}.mp3"
        duration = synthesize(text, out)
        return digest, duration, text

    with concurrent.futures.ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futures = {pool.submit(one, t): t for t in texts}
        for fut in concurrent.futures.as_completed(futures):
            try:
                digest, duration, text = fut.result()
                manifest[digest] = {"file": f"{digest}.mp3", "duration": duration}
                done += 1
                if done % 5 == 0 or done == len(texts):
                    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                    print(f"  {done}/{len(texts)}  {duration:.1f}s  {text[:26]}")
            except Exception as exc:  # noqa: BLE001
                failures.append(str(exc))
                print(f"  [失败] {exc}")

    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    META.write_text(
        json.dumps(
            {
                "provider": "DeepSeek official TTS",
                "endpoint": API,
                "voice_id": VOICE,
                "voice_name": "海星（女声）",
                "format": "wav -> mp3 40k mono 24kHz",
                "clips": len(manifest),
                "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"完成 {done} 条，失败 {len(failures)} 条")
    if failures:
        (ROOT / "artifacts" / "voice-failures.json").write_text(
            json.dumps(failures, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        raise SystemExit(1)


if __name__ == "__main__":
    main()
