import asyncio
import edge_tts


async def main():
    text = "你好，我是小智。欢迎来到计算机文明探索馆。"
    for voice in ["zh-CN-YunxiNeural", "zh-CN-XiaoxiaoNeural"]:
        audio = bytearray()
        comm = edge_tts.Communicate(text, voice, rate="-4%")
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                audio.extend(chunk["data"])
        path = f"artifacts/edge-{voice.split('-')[-1]}.mp3"
        open(path, "wb").write(audio)
        print(voice, len(audio), path)


asyncio.run(main())
