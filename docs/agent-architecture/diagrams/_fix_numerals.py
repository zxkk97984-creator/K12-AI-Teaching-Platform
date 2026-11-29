from pathlib import Path

path = Path(r"E:\K12\docs\agent-architecture\diagrams\make_diagrams.py")
text = path.read_text(encoding="utf-8")
for index, char in enumerate("①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯", 1):
    text = text.replace(char, f"{index}.")
path.write_text(text, encoding="utf-8")
print("replaced")
