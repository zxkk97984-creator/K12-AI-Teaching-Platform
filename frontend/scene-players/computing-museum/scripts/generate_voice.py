# -*- coding: utf-8 -*-
"""
把 artifacts/voice-texts.json 中的台词合成为本地 mp3 人声。
使用百度翻译的公开语音接口（无需 key），只用于本项目离线语音包。
生成结果：public/audio/voice/<hash>.mp3 + manifest.json
"""
import concurrent.futures
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
TEXTS_FILE = ROOT / "artifacts" / "voice-texts.json"
OUT_DIR = ROOT / "public" / "audio" / "voice"
MANIFEST = OUT_DIR / "manifest.json"
FFMPEG = "ffmpeg"
FFPROBE = "ffprobe"
SPEED = 5
WORKERS = 4
RETRIES = 3

OUT_DIR.mkdir(parents=True, exist_ok=True)


def text_hash(text: str) -> str:
    """与前端 Narrator.hashText 完全一致的 FNV-1a 32 位哈希。"""
    h = 2166136261
    for ch in text:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return f"{h:08x}"


def load_manifest():
    if MANIFEST.exists():
        try:
            return json.loads(MANIFEST.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_manifest(manifest):
    tmp = MANIFEST.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(MANIFEST)


def probe_duration(path: Path) -> float:
    try:
        out = subprocess.check_output(
            [FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
            text=True,
        ).strip()
        return round(float(out), 3)
    except Exception:
        return 0.0


def fetch_audio(text: str, raw_path: Path) -> None:
    session = requests.Session()
    session.trust_env = False
    params = {"lan": "zh", "text": text, "spd": str(SPEED), "source": "web"}
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
        "Referer": "https://fanyi.baidu.com/",
        "Accept": "*/*",
    }
    last_err = None
    for attempt in range(RETRIES):
        try:
            resp = session.get(
                "https://fanyi.baidu.com/gettts",
                params=params,
                headers=headers,
                timeout=30,
            )
            if resp.status_code == 200 and len(resp.content) > 2000:
                raw_path.write_bytes(resp.content)
                return
            last_err = f"HTTP {resp.status_code}, {len(resp.content)} bytes"
        except Exception as exc:
            last_err = str(exc)
        time.sleep(1.2 + attempt * 1.5)
    raise RuntimeError(f"下载语音失败：{text[:30]}... -> {last_err}")


def transcode(raw_path: Path, out_path: Path) -> None:
    cmd = [
        FFMPEG,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(raw_path),
        "-ac",
        "1",
        "-ar",
        "24000",
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "32k",
        str(out_path),
    ]
    subprocess.run(cmd, check=True)


def make_one(item):
    text = item["text"].strip()
    digest = text_hash(text)
    out_path = OUT_DIR / f"{digest}.mp3"
    if out_path.exists() and out_path.stat().st_size > 2000:
        return digest, out_path, probe_duration(out_path)
    with tempfile.TemporaryDirectory() as td:
        raw = Path(td) / "raw.mp3"
        fetch_audio(text, raw)
        transcode(raw, out_path)
    return digest, out_path, probe_duration(out_path)


def main():
    payload = json.loads(TEXTS_FILE.read_text(encoding="utf-8"))
    texts = [{"text": t} for t in payload["texts"]]
    manifest = load_manifest()
    pending = []
    for item in texts:
        digest = text_hash(item["text"])
        if digest in manifest and (OUT_DIR / manifest[digest]["file"]).exists():
            continue
        pending.append(item)
    print(f"总台词 {len(texts)} 条，已有 {len(texts) - len(pending)} 条，待生成 {len(pending)} 条。")
    if not pending:
        return
    done = 0
    failed = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futures = {pool.submit(make_one, item): item for item in pending}
        for future in concurrent.futures.as_completed(futures):
            item = futures[future]
            try:
                digest, path, duration = future.result()
                manifest[digest] = {"file": path.name, "duration": duration}
                done += 1
                if done % 5 == 0 or done == len(pending):
                    save_manifest(manifest)
                    print(f"  {done}/{len(pending)}  {duration:.1f}s  {item['text'][:24]}")
            except Exception as exc:
                failed.append((item["text"], str(exc)))
                print(f"  [失败] {item['text'][:30]} -> {exc}")
    save_manifest(manifest)
    print(f"完成 {done} 条，失败 {len(failed)} 条。语音包目录：{OUT_DIR}")
    if failed:
        with open(ROOT / "artifacts" / "voice-failures.json", "w", encoding="utf-8") as f:
            json.dump(failed, f, ensure_ascii=False, indent=2)
        sys.exit(1)


if __name__ == "__main__":
    main()
