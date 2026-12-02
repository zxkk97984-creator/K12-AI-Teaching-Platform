# -*- coding: utf-8 -*-
"""清理不再使用的语音文件，并重写 manifest。"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_PUBLIC_VOICE = ROOT.parent.parent / "public" / "scene-players" / "computing-museum" / "audio" / "voice"
OUT_DIR = FRONTEND_PUBLIC_VOICE if FRONTEND_PUBLIC_VOICE.parent.parent.exists() else (ROOT / "public" / "audio" / "voice")
MANIFEST = OUT_DIR / "manifest.json"
TEXTS = ROOT / "artifacts" / "voice-texts.json"


def text_hash(text: str) -> str:
    h = 2166136261
    for ch in text:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return f"{h:08x}"


def main():
    payload = json.loads(TEXTS.read_text(encoding="utf-8"))
    wanted = {text_hash(t) for t in payload["texts"]}
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else {}
    kept = {k: v for k, v in manifest.items() if k in wanted and (OUT_DIR / v["file"]).exists()}
    removed = 0
    for f in OUT_DIR.glob("*.mp3"):
        if f.name == "silence.mp3":
            continue
        if f.stem not in wanted:
            f.unlink()
            removed += 1
    MANIFEST.write_text(json.dumps(kept, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    total = sum((OUT_DIR / v["file"]).stat().st_size for v in kept.values())
    print(f"保留 {len(kept)} 条语音，删除 {removed} 个旧文件，共 {total / 1024 / 1024:.2f} MB")
    missing = wanted - set(kept)
    if missing:
        print(f"仍有 {len(missing)} 条台词没有语音：{sorted(missing)[:10]}")


if __name__ == "__main__":
    main()
