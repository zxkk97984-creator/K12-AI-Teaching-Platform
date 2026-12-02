# -*- coding: utf-8 -*-
"""
用与既往视频一致的 Edge 神经语音（zh-CN-XiaoxiaoNeural）合成博物馆讲解包。

运行前会主动忽略系统里残留的失效代理，避免 edge-tts 连接被代理拦截。
台词来自 artifacts/voice-texts.json（由 collect-voice-texts.mjs 生成）。
输出：public/audio/voice/<hash>.mp3 + manifest.json
"""
import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

# 必须在导入 edge_tts 前清掉失效代理
for key in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"):
    os.environ.pop(key, None)
os.environ["NO_PROXY"] = "*"

import edge_tts  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TEXTS_FILE = ROOT / "artifacts" / "voice-texts.json"
FRONTEND_PUBLIC_VOICE = ROOT.parent.parent / "public" / "scene-players" / "computing-museum" / "audio" / "voice"
OUT_DIR = FRONTEND_PUBLIC_VOICE if FRONTEND_PUBLIC_VOICE.parent.parent.exists() else (ROOT / "public" / "audio" / "voice")
MANIFEST = OUT_DIR / "manifest.json"
VOICE = os.environ.get("MUSEUM_VOICE", "zh-CN-XiaoxiaoNeural")
RATE = os.environ.get("MUSEUM_VOICE_RATE", "-4%")
PITCH = os.environ.get("MUSEUM_VOICE_PITCH", "+0Hz")
WORKERS = int(os.environ.get("MUSEUM_VOICE_WORKERS", "4"))
FFMPEG = "ffmpeg"
FFPROBE = "ffprobe"

OUT_DIR.mkdir(parents=True, exist_ok=True)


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


async def synth(text: str, out_path: Path, sem: asyncio.Semaphore) -> float:
    async with sem:
        last_err = None
        for attempt in range(3):
            try:
                async def collect() -> bytes:
                    audio = bytearray()
                    comm = edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH)
                    async for chunk in comm.stream():
                        if chunk["type"] == "audio":
                            audio.extend(chunk["data"])
                    return bytes(audio)

                # 个别网络请求可能一直不返回，必须有超时，否则整批任务会挂住
                audio = await asyncio.wait_for(collect(), timeout=35)
                if len(audio) < 2000:
                    raise RuntimeError(f"音频过短：{len(audio)} bytes")
                raw = out_path.with_suffix(".raw.mp3")
                raw.write_bytes(audio)
                # 统一为单声道 24k / 32k，并做轻度响度归一，避免各段忽大忽小
                subprocess.run(
                    [
                        FFMPEG, "-y", "-hide_banner", "-loglevel", "error",
                        "-i", str(raw),
                        "-af", "loudnorm=I=-18:TP=-2:LRA=9",
                        "-ac", "1", "-ar", "24000", "-codec:a", "libmp3lame", "-b:a", "32k",
                        str(out_path),
                    ],
                    check=True,
                    timeout=60,
                )
                raw.unlink(missing_ok=True)
                return probe_duration(out_path)
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                # 网络抖动时退避
                await asyncio.sleep(1.2 * (attempt + 1))
        raise RuntimeError(str(last_err))


async def main_async():
    payload = json.loads(TEXTS_FILE.read_text(encoding="utf-8"))
    texts = payload["texts"]
    manifest = {}
    if MANIFEST.exists():
        try:
            manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        except Exception:
            manifest = {}
    # 检查是否已经是同一音色的完整包；文件存在但源音色未知时仍重新生成
    force = os.environ.get("MUSEUM_VOICE_FORCE", "0") == "1"
    pending = []
    for t in texts:
        digest = text_hash(t)
        out = OUT_DIR / f"{digest}.mp3"
        if not force and digest in manifest and out.exists() and out.stat().st_size > 2000:
            continue
        pending.append((t, digest, out))
    print(f"语音音色 {VOICE} rate={RATE} · 共 {len(texts)} 条，待生成 {len(pending)} 条")
    if not pending:
        # manifest 可能为空或缺少音频，补全
        for t in texts:
            digest = text_hash(t)
            out = OUT_DIR / f"{digest}.mp3"
            if out.exists():
                manifest[digest] = {"file": out.name, "duration": probe_duration(out)}
        MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print("无需生成，manifest 已补全")
        return

    sem = asyncio.Semaphore(WORKERS)
    done = 0
    failures = []

    async def one(text, digest, out):
        duration = await synth(text, out, sem)
        return digest, duration, text

    tasks = [asyncio.create_task(one(t, d, o)) for t, d, o in pending]
    for fut in asyncio.as_completed(tasks):
        try:
            digest, duration, text = await fut
            manifest[digest] = {"file": f"{digest}.mp3", "duration": duration}
            done += 1
            if done % 5 == 0 or done == len(pending):
                MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                print(f"  {done}/{len(pending)}  {duration:.1f}s  {text[:26]}")
        except Exception as exc:  # noqa: BLE001
            failures.append(str(exc))
            print(f"  [失败] {exc}")

    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"完成 {done} 条，失败 {len(failures)} 条")
    if failures:
        (ROOT / "artifacts" / "voice-failures.json").write_text(
            json.dumps(failures, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main_async())
