"""Build deterministic, directly openable original HTML activities; no ZIP artifacts."""
from __future__ import annotations
import argparse
import html
import json
from pathlib import Path
from catalogue import ACTIVITIES, LINKS, STAGES

SOURCE = Path(__file__).resolve().parent
ROOT = SOURCE.parent
ROBOT = '<svg class="brand-art" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45" fill="var(--soft)"/><path d="M50 15v12" stroke="var(--accent)" stroke-width="3"/><circle cx="50" cy="12" r="5" fill="#e5bc64"/><rect x="20" y="27" width="60" height="49" rx="16" fill="#fff" stroke="var(--accent)" stroke-width="3"/><circle cx="37" cy="48" r="5" fill="var(--accent)"/><circle cx="63" cy="48" r="5" fill="var(--accent)"/><path d="M38 63q12 10 24 0M30 80v9m40-9v9" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/></svg>'

def compile_activity(activity):
    data = dict(activity)
    stage, course, chapter, accent, soft = STAGES[data['stage']]
    course, chapter = LINKS.get(data['key'], (course, chapter))
    titles = ['第一关', '第二关', '第三关', '发现徽章'] if data['purpose'] == 'GAME' else ['观察问题', '改变设置', '比较证据', '实验回顾']
    summaries = [data['rounds'][i].get('hint', data['summary']) if data['purpose'] == 'GAME' and i < 3 else data['summary'] for i in range(4)]
    if data['purpose'] == 'EXPERIMENT':
        summaries = [data['summary'], '改变一个输入，观察实际计算的输出；可以记录当前设置。', '保留其他条件，再改变一个设置；记录至少两次不同观察，比较结果。', data['discovery']]
    else:
        summaries[3] = data['discovery']
    scenes = [dict(id=f'step-{i+1}', title=title, summary=summaries[i]) for i, title in enumerate(titles)]
    data['scenes'] = scenes
    manifest = dict(schema_version='k12-interactive-v1', content_key=data['key'], title=data['title'], purpose=data['purpose'], stage=data['stage'], subject='人工智能通识', entry='index.html', cover='assets/cover.svg', summary=data['summary'], knowledge_points=data['knowledge'], capabilities=['SCENES', 'CHECKPOINTS', 'COMPLETION'], scenes=scenes, prompts=[dict(id=s['id']+'-read', scene_id=s['id'], text=s['summary'], trigger='SCENE_ENTER') for s in scenes])
    title = html.escape(data['title'])
    js = '\n'.join((f'window.ACTIVITY={json.dumps(data, ensure_ascii=False).replace("<", chr(92)+"u003c")};', (SOURCE/'math.js').read_text(), (SOURCE/'runtime.js').read_text())).replace('</', '<\\/')
    css = (SOURCE/'style.css').read_text()+f'\n:root{{--accent:{accent};--soft:{soft};}}'
    document = f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title><style>{css}</style></head><body>
<header><div><span class="eyebrow">霜铃 · {stage} · {'趣味游戏' if data['purpose']=='GAME' else '互动实验'}</span><h1>{title}</h1><p>{html.escape(data['summary'])}</p></div>{ROBOT}</header>
<main class="shell"><nav id="scenes" class="scenes" aria-label="活动环节"></nav><section class="task"><div><h2 id="scene-title"></h2><p id="task-copy"></p></div><span class="badge" id="progress"></span></section><section id="board" class="board" aria-label="互动操作区"></section>
<p class="note">{html.escape(data['discovery'])}</p><div class="controls"><button type="button" id="read">朗读本步讲解</button><button type="button" id="ask">问问老师</button></div><p id="error" class="error" role="alert"></p><footer class="toolbar"><small id="save-status" role="status">正在准备活动…</small><div class="cluster"><button type="button" id="retry" hidden>重试保存</button><button type="button" id="finish" class="primary">{'领取发现徽章' if data['purpose']=='GAME' else '确认完成实验'}</button></div></footer>
<p class="source-note">霜铃原创 · AI 辅助编写 · 合成教学数据 · 本地演示内容，未经人工教学审校。画布内计算为本地教学模拟；问老师由平台教师服务提供，不把模拟结果作为正式题目成绩。</p></main><script>{js}</script></body></html>'''
    subtitle = html.escape('趣味练习 · 三关探索' if data['purpose']=='GAME' else '互动实验 · 改变设置与对照')
    # Two short title lines, with an original device/plot motif for each activity.
    fragments = data['title'].split('·', 1)
    first, second = map(html.escape, (fragments+[data['kind']])[:2])
    cover = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="{soft}"/><circle cx="532" cy="70" r="75" fill="#fff" opacity=".5"/><g font-family="sans-serif" fill="{accent}"><text x="38" y="52" font-size="16">霜铃 · {stage} · 人工智能通识</text><text x="38" y="112" font-size="27" font-weight="700">{first}</text><text x="38" y="154" font-size="21">{second}</text><text x="38" y="316" font-size="15">{subtitle}</text></g><path d="M58 252h220" stroke="{accent}" stroke-opacity=".2" stroke-width="2"/><g fill="#fff" stroke="{accent}" stroke-width="2"><rect x="42" y="190" width="65" height="65" rx="16"/><rect x="125" y="190" width="65" height="65" rx="16"/><rect x="208" y="190" width="65" height="65" rx="16"/><circle cx="74" cy="222" r="15"/><path d="m140 236 18-29 18 29Z"/><path d="m223 224 11 11 24-25" fill="none" stroke-linecap="round"/></g><g transform="translate(410 160)"><rect x="0" y="0" width="136" height="96" rx="25" fill="#fff" stroke="{accent}" stroke-width="3"/><circle cx="41" cy="37" r="9" fill="{accent}"/><circle cx="95" cy="37" r="9" fill="{accent}"/><path d="M45 64q23 18 46 0M68-4v-18" stroke="{accent}" stroke-width="3" fill="none"/><circle cx="68" cy="-26" r="7" fill="#e5bc64"/></g></svg>'''
    item = dict(folder=data['key'], course_slug=course, chapter_slug=chapter, stage=data['stage'])
    return manifest, document, cover, item

def build(check=False):
    items, failures = [], []
    for activity in ACTIVITIES:
        manifest, document, cover, item = compile_activity(activity)
        items.append(item)
        folder = ROOT/activity['key']
        outputs = {'manifest.json':json.dumps(manifest,ensure_ascii=False,indent=2)+'\n', 'index.html':document, 'cover.svg':cover}
        for name, content in outputs.items():
            path=folder/name
            if check:
                if not path.exists() or path.read_text()!=content: failures.append(str(path.relative_to(ROOT)))
            else:
                folder.mkdir(exist_ok=True);path.write_text(content,encoding='utf-8')
    catalog=json.dumps(dict(items=items),ensure_ascii=False,indent=2)+'\n'
    if check:
        if not (ROOT/'catalog.json').exists() or (ROOT/'catalog.json').read_text()!=catalog: failures.append('catalog.json')
    else: (ROOT/'catalog.json').write_text(catalog,encoding='utf-8')
    if failures: raise SystemExit('Generated files differ: '+', '.join(failures))
    print(f'{len(items)} activities '+('verified' if check else 'built'))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true');parser.add_argument('--json',action='store_true')
    args=parser.parse_args()
    if args.json: print(json.dumps(ACTIVITIES,ensure_ascii=False))
    else: build(args.check)
