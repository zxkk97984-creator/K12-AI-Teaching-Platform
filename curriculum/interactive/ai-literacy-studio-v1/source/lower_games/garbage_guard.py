"""Game 3: AI 垃圾分类小卫士：环保小分队 (game-lower-label-fix, ch-03-lower)."""

from __future__ import annotations

from .shared import build_html_document, build_manifest

KEY = "game-lower-label-fix"
TITLE = "AI 垃圾分类小卫士：环保小分队"
SUMMARY = "用特征扫描仪亲手分拣垃圾、组装自动分类规则，再揪出贴错标签的坏样例纠正小 AI。"
KNOWLEDGE = ["特征提取", "标签质量", "分类训练"]

SCENES = [
    {"id": "step-1", "title": "第 1 关 · 特征分拣站", "summary": "观察物品的材质、易腐性和有害性三个特征，投入正确的分类垃圾桶。"},
    {"id": "step-2", "title": "第 2 关 · 设定分类规则", "summary": "为环保机器人设置 3 条特征判断规则，启动传送带看看它分得对不对！"},
    {"id": "step-3", "title": "第 3 关 · 修复错标签", "summary": "样例本里混进了错标签！先试跑看机器人闹笑话，再把错标签改回来。"},
    {"id": "step-4", "title": "发现徽章", "summary": "机器分类先看特征，再对照样例标签学习；标签贴错了，机器就会照着错！"},
]

COVER_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" role="img" aria-label="AI 垃圾分类小卫士：环保小分队">
  <rect width="640" height="360" fill="#eaf8ef"/>
  <circle cx="536" cy="74" r="82" fill="#d1f0dd"/>
  <circle cx="88" cy="300" r="64" fill="#d9f5e4"/>
  <text x="36" y="48" font-size="16" font-weight="700" fill="#15803d" font-family="sans-serif">霜铃 · 小学低段 · 人工智能通识</text>
  <text x="36" y="102" font-size="30" font-weight="700" fill="#14532d" font-family="sans-serif">AI 垃圾分类小卫士</text>
  <text x="36" y="140" font-size="20" font-weight="600" fill="#166534" font-family="sans-serif">环保小分队 · 特征与标签纠错</text>
  <g transform="translate(38 182)">
    <rect x="0" y="16" width="66" height="82" rx="12" fill="#38bdf8" stroke="#0369a1" stroke-width="3"/>
    <rect x="-4" y="6" width="74" height="14" rx="7" fill="#0284c7"/>
    <text x="33" y="64" text-anchor="middle" font-size="13" font-weight="700" fill="#fff" font-family="sans-serif">可回收</text>
  </g>
  <g transform="translate(122 182)">
    <rect x="0" y="16" width="66" height="82" rx="12" fill="#34d399" stroke="#047857" stroke-width="3"/>
    <rect x="-4" y="6" width="74" height="14" rx="7" fill="#059669"/>
    <text x="33" y="64" text-anchor="middle" font-size="13" font-weight="700" fill="#fff" font-family="sans-serif">厨余</text>
  </g>
  <g transform="translate(206 182)">
    <rect x="0" y="16" width="66" height="82" rx="12" fill="#fb7185" stroke="#be123c" stroke-width="3"/>
    <rect x="-4" y="6" width="74" height="14" rx="7" fill="#e11d48"/>
    <text x="33" y="64" text-anchor="middle" font-size="13" font-weight="700" fill="#fff" font-family="sans-serif">有害</text>
  </g>
  <g transform="translate(290 182)">
    <rect x="0" y="16" width="66" height="82" rx="12" fill="#94a3b8" stroke="#475569" stroke-width="3"/>
    <rect x="-4" y="6" width="74" height="14" rx="7" fill="#64748b"/>
    <text x="33" y="64" text-anchor="middle" font-size="13" font-weight="700" fill="#fff" font-family="sans-serif">其他</text>
  </g>
  <g transform="translate(428 118)">
    <rect x="18" y="34" width="104" height="84" rx="26" fill="#fff" stroke="#15803d" stroke-width="3.5"/>
    <rect x="34" y="48" width="72" height="38" rx="14" fill="#ecfdf5"/>
    <circle cx="55" cy="67" r="5.5" fill="#15803d"/><circle cx="85" cy="67" r="5.5" fill="#15803d"/>
    <path d="M59 78q11 8 22 0" fill="none" stroke="#15803d" stroke-width="3" stroke-linecap="round"/>
    <path d="M70 34V16" stroke="#15803d" stroke-width="3"/>
    <circle cx="70" cy="12" r="7" fill="#4ade80" stroke="#15803d" stroke-width="2.5"/>
    <rect x="30" y="130" width="80" height="32" rx="10" fill="#bbf7d0" stroke="#15803d" stroke-width="2.5"/>
    <text x="70" y="151" text-anchor="middle" font-size="13" font-weight="700" fill="#14532d" font-family="sans-serif">特征扫描中</text>
  </g>
  <text x="36" y="328" font-size="15" font-weight="600" fill="#166534" font-family="sans-serif">趣味练习 · 特征扫描、规则与标签纠错</text>
</svg>"""

EXTRA_CSS = """
.gg-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 16px; }
.gg-items { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.gg-item-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 12px 8px;
  text-align: center;
  border-radius: 14px;
}
.gg-item-btn svg { width: 54px; height: 54px; }
.gg-item-btn.done { background: var(--good-bg); border-color: var(--good-line); }
.gg-scanner {
  background: #ffffff;
  border: 2px solid var(--accent);
  border-radius: 16px;
  padding: 14px;
}
.gg-feats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}
.gg-feat {
  background: var(--soft);
  border-radius: 10px;
  padding: 8px 6px;
  text-align: center;
  font-size: 12px;
}
.gg-feat strong { display: block; font-size: 13px; color: var(--ink); margin-top: 2px; }
.gg-bins {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
}
.gg-bin {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px 10px;
  border-radius: 14px;
  font-weight: 700;
  border: 2px solid transparent;
}
.gg-bin[data-bin="recyclable"] { background: #e0f2fe; border-color: #38bdf8; color: #075985; }
.gg-bin[data-bin="kitchen"] { background: #dcfce7; border-color: #34d399; color: #065f46; }
.gg-bin[data-bin="harmful"] { background: #ffe4e6; border-color: #fb7185; color: #9f1239; }
.gg-bin[data-bin="other"] { background: #f1f5f9; border-color: #94a3b8; color: #334155; }
.gg-rule-card {
  background: #fff;
  border: 2px solid var(--line);
  border-radius: 14px;
  padding: 12px;
  display: grid;
  gap: 8px;
}
.gg-belt {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 10px;
}
.gg-belt-card {
  background: #fff;
  border: 2px solid var(--line);
  border-radius: 14px;
  padding: 10px;
  text-align: center;
}
.gg-belt-card.ok { border-color: var(--good-line); background: var(--good-bg); }
.gg-belt-card.err { border-color: var(--bad-line); background: var(--bad-bg); }
.gg-belt-card svg { width: 46px; height: 46px; margin: 0 auto 4px; }
@media (max-width: 740px) {
  .gg-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 440px) {
  .gg-feats { grid-template-columns: minmax(0, 1fr); }
}
"""

GAME_JS = """
(() => {
  'use strict';
  const SCENES = [
    { id: 'step-1', title: '第 1 关 · 特征分拣站', summary: '点选左边的垃圾物品，查看 AI 特征扫描结果，再投进对应的垃圾桶！' },
    { id: 'step-2', title: '第 2 关 · 设定分类规则', summary: '给环保机器人配好 3 条判断规则，点击「启动传送带」测试自动分拣。' },
    { id: 'step-3', title: '第 3 关 · 揪出坏样例', summary: '先试跑看看机器人哪儿学错了，再把贴错标签的样例改正确！' },
    { id: 'step-4', title: '发现徽章', summary: '智能垃圾桶靠特征分类，更需要干净准确的训练标签，错标签会把 AI 带偏。' },
  ];

  const BINS = [
    { id: 'recyclable', name: '可回收物', icon: '♻️' },
    { id: 'kitchen', name: '厨余垃圾', icon: '🥬' },
    { id: 'harmful', name: '有害垃圾', icon: '☣️' },
    { id: 'other', name: '其他垃圾', icon: '🗑️' },
  ];

  const R1_ITEMS = [
    { id: 'bottle', name: '矿泉水瓶', mat: '洁净塑料', rot: '不腐烂', toxic: '无毒害', bin: 'recyclable', tip: '干净塑料瓶能循环再造，投入蓝色可回收物！' },
    { id: 'banana', name: '香蕉皮', mat: '植物果皮', rot: '易腐烂', toxic: '无毒害', bin: 'kitchen', tip: '果皮容易生物降解，投入绿色厨余垃圾！' },
    { id: 'battery', name: '废旧电池', mat: '金属化学物', rot: '不腐烂', toxic: '含重金属', bin: 'harmful', tip: '废电池含重金属会污染土壤，投入红色有害垃圾！' },
    { id: 'tissue', name: '带油纸巾', mat: '油污纤维', rot: '难回收', toxic: '无毒害', bin: 'other', tip: '沾满油污的纸巾无法再造纸，投入灰色其他垃圾！' },
  ];

  const R2_RULES = [
    { id: 'toxic', cond: '如果检测到【含重金属 / 化学有害】', ans: 'harmful' },
    { id: 'rot', cond: '如果检测到【植物果皮 / 容易腐烂】', ans: 'kitchen' },
    { id: 'clean', cond: '如果检测到【洁净纸张 / 金属塑料】', ans: 'recyclable' },
  ];

  const R2_TESTS = [
    { id: 'fish', name: '鱼骨剩菜', feat: 'rot', bin: 'kitchen' },
    { id: 'pill', name: '过期药片', feat: 'toxic', bin: 'harmful' },
    { id: 'book', name: '旧纸箱', feat: 'clean', bin: 'recyclable' },
    { id: 'can', name: '易拉罐', feat: 'clean', bin: 'recyclable' },
  ];

  const R3_SAMPLES = [
    { id: 's_book', name: '干净旧课本', feat: 'clean', truth: 'recyclable', initLabel: 'recyclable' },
    { id: 's_bat', name: '废旧电池', feat: 'toxic', truth: 'harmful', initLabel: 'recyclable' },
    { id: 's_apple', name: '烂苹果核', feat: 'rot', truth: 'kitchen', initLabel: 'other' },
    { id: 's_bowl', name: '碎陶瓷碗', feat: 'inert', truth: 'other', initLabel: 'other' },
  ];

  const R3_TESTS = [
    { id: 't_bat', name: '废旧纽扣电池', feat: 'toxic', truth: 'harmful' },
    { id: 't_apple', name: '西瓜皮', feat: 'rot', truth: 'kitchen' },
    { id: 't_can', name: '金属饮料罐', feat: 'clean', truth: 'recyclable' },
  ];

  function binLabel(id) {
    const f = BINS.find((b) => b.id === id);
    return f ? f.icon + ' ' + f.name : '未设置';
  }

  function itemSvg(id) {
    if (id === 'bottle' || id === 't_can' || id === 'can') {
      return '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="23" y="10" width="18" height="8" rx="3" fill="#0284c7"/><rect x="19" y="18" width="26" height="36" rx="8" fill="#bae6fd" stroke="#0369a1" stroke-width="2.5"/><rect x="19" y="30" width="26" height="12" fill="#38bdf8"/></svg>';
    }
    if (id === 'banana' || id === 's_apple' || id === 't_apple' || id === 'fish') {
      return '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M16 44c12 8 34-2 34-26-8 10-20 14-34 26Z" fill="#fde047" stroke="#a16207" stroke-width="2.5"/><circle cx="38" cy="36" r="8" fill="#86efac" stroke="#15803d" stroke-width="2"/></svg>';
    }
    if (id === 'battery' || id === 's_bat' || id === 't_bat' || id === 'pill') {
      return '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="20" y="16" width="24" height="36" rx="5" fill="#fecdd3" stroke="#be123c" stroke-width="2.5"/><rect x="26" y="10" width="12" height="6" rx="2" fill="#be123c"/><path d="M32 24l-5 10h6l-2 9 7-11h-6z" fill="#e11d48"/></svg>';
    }
    if (id === 'book' || id === 's_book') {
      return '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="14" y="14" width="36" height="36" rx="6" fill="#dbeafe" stroke="#1d4ed8" stroke-width="2.5"/><path d="M22 24h20M22 33h14" stroke="#1d4ed8" stroke-width="3" stroke-linecap="round"/></svg>';
    }
    return '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M16 26c4-10 26-12 32 2 6 14-6 24-18 22-12-2-18-12-14-24Z" fill="#e2e8f0" stroke="#475569" stroke-width="2.5"/><circle cx="28" cy="34" r="4" fill="#cbd5e1"/><circle cx="38" cy="38" r="3" fill="#cbd5e1"/></svg>';
  }

  function ecoBotSvg(mood) {
    return '<svg class="mascot-svg" viewBox="0 0 92 92" role="img" aria-label="环保机器人绿宝">'
      + '<circle cx="46" cy="46" r="42" fill="#d1fae5"/>'
      + '<rect x="20" y="24" width="52" height="48" rx="18" fill="#fff" stroke="#15803d" stroke-width="3"/>'
      + '<circle cx="36" cy="44" r="4.5" fill="#15803d"/><circle cx="56" cy="44" r="4.5" fill="#15803d"/>'
      + (mood === 'oops'
        ? '<path d="M36 60q10-7 20 0" fill="none" stroke="#be123c" stroke-width="3" stroke-linecap="round"/>'
        : '<path d="M36 56q10 8 20 0" fill="none" stroke="#15803d" stroke-width="3" stroke-linecap="round"/>')
      + '<path d="M46 24V12" stroke="#15803d" stroke-width="3"/><circle cx="46" cy="10" r="5" fill="#4ade80" stroke="#15803d" stroke-width="2"/>'
      + '</svg>';
  }

  function freshState() {
    return {
      version: 1,
      key: window.GAME_META.key,
      scene: 0,
      solved: [false, false, false],
      r1: { active: 'bottle', sorted: {} },
      r2: { rules: { toxic: '', rot: '', clean: '' }, tested: false },
      r3: {
        labels: Object.fromEntries(R3_SAMPLES.map((s) => [s.id, s.initLabel])),
        sawMistake: false,
        tested: false,
      },
    };
  }

  function cleanState(raw) {
    const f = freshState();
    if (!raw || raw.version !== 1 || raw.key !== window.GAME_META.key) return f;
    if (Number.isInteger(raw.scene) && raw.scene >= 0 && raw.scene <= 3) f.scene = raw.scene;
    if (Array.isArray(raw.solved)) f.solved = [0, 1, 2].map((i) => raw.solved[i] === true);
    if (raw.r1 && typeof raw.r1 === 'object') {
      if (R1_ITEMS.some((it) => it.id === raw.r1.active)) f.r1.active = raw.r1.active;
      if (raw.r1.sorted && typeof raw.r1.sorted === 'object') {
        for (const it of R1_ITEMS) {
          if (raw.r1.sorted[it.id] === it.bin) f.r1.sorted[it.id] = it.bin;
        }
      }
    }
    if (raw.r2 && typeof raw.r2 === 'object') {
      if (raw.r2.rules && typeof raw.r2.rules === 'object') {
        for (const r of R2_RULES) {
          if (BINS.some((b) => b.id === raw.r2.rules[r.id])) f.r2.rules[r.id] = raw.r2.rules[r.id];
        }
      }
      f.r2.tested = raw.r2.tested === true;
    }
    if (raw.r3 && typeof raw.r3 === 'object') {
      if (raw.r3.labels && typeof raw.r3.labels === 'object') {
        for (const s of R3_SAMPLES) {
          if (BINS.some((b) => b.id === raw.r3.labels[s.id])) f.r3.labels[s.id] = raw.r3.labels[s.id];
        }
      }
      f.r3.sawMistake = raw.r3.sawMistake === true;
      f.r3.tested = raw.r3.tested === true;
    }
    return f;
  }

  createGameRunner({
    scenes: SCENES,
    freshState,
    cleanState,
    resetRound(st, idx) {
      if (idx === 0) st.r1 = freshState().r1;
      if (idx === 1) st.r2 = freshState().r2;
      if (idx === 2) st.r3 = freshState().r3;
    },
    describeHint(st) {
      return SCENES[st.scene].title + '，已完成 ' + st.solved.filter(Boolean).length + '/3 关';
    },
    renderBoard(board, state, ui) {
      if (state.scene === 0) {
        const cur = R1_ITEMS.find((it) => it.id === state.r1.active) || R1_ITEMS[0];
        const doneCount = Object.keys(state.r1.sorted).length;
        board.innerHTML = '<div class="mascot-row">' + ecoBotSvg(doneCount === 4 ? 'happy' : 'idle')
          + '<div class="speech-bubble"><strong>绿宝：</strong>选中左边物品，我用扫描仪帮你读出它的三个特征，再放进右边对应的垃圾桶！</div></div>'
          + '<div class="gg-grid">'
          + '<div class="panel"><h3>1. 待分类物品（' + doneCount + '/4）</h3><div class="gg-items" style="margin-top:10px">'
          + R1_ITEMS.map((it) => {
            const done = Boolean(state.r1.sorted[it.id]);
            const active = state.r1.active === it.id;
            return '<button type="button" class="gg-item-btn' + (done ? ' done' : '') + '" data-fid="r1i-' + it.id + '" data-r1i="' + it.id + '" aria-pressed="' + active + '">'
              + itemSvg(it.id)
              + '<strong>' + ui.esc(it.name) + '</strong>'
              + '<small>' + (done ? '✓ ' + ui.esc(binLabel(it.bin)) : '点击扫描') + '</small></button>';
          }).join('')
          + '</div></div>'
          + '<div class="panel"><h3>2. AI 特征扫描仪</h3><div class="gg-scanner" style="margin-top:10px">'
          + '<strong>当前扫描：' + ui.esc(cur.name) + '</strong>'
          + '<div class="gg-feats">'
          + '<div class="gg-feat">材质<strong>' + ui.esc(cur.mat) + '</strong></div>'
          + '<div class="gg-feat">腐烂性<strong>' + ui.esc(cur.rot) + '</strong></div>'
          + '<div class="gg-feat">有害性<strong>' + ui.esc(cur.toxic) + '</strong></div>'
          + '</div></div>'
          + '<p style="font-size:13px;color:var(--muted);margin-top:12px">点击投入垃圾桶（也可按键盘 1~4）：</p>'
          + '<div class="gg-bins">'
          + BINS.map((b, bi) => '<button type="button" class="gg-bin" data-fid="bin-' + b.id + '" data-bin="' + b.id + '">' + (bi + 1) + '. ' + b.icon + ' ' + ui.esc(b.name) + '</button>').join('')
          + '</div></div></div>';

        board.querySelectorAll('[data-r1i]').forEach((b) => {
          b.onclick = () => { Sfx.pop(); state.r1.active = b.dataset.r1i; ui.setFeedback(''); ui.rerender(); };
        });
        const pickBin = (binId) => {
          const item = R1_ITEMS.find((it) => it.id === state.r1.active);
          if (!item) return;
          if (binId === item.bin) {
            state.r1.sorted[item.id] = binId;
            const next = R1_ITEMS.find((it) => !state.r1.sorted[it.id]);
            if (next) state.r1.active = next.id;
            if (Object.keys(state.r1.sorted).length === R1_ITEMS.length) {
              ui.markSolved(0, item.tip + ' 四样垃圾全都靠特征分对啦！');
            } else {
              Sfx.good();
              ui.setFeedback(item.tip, 'good');
              ui.saveAndReport();
              ui.rerender();
            }
          } else {
            Sfx.bad();
            ui.setFeedback('再看看扫描仪里的特征：【' + item.name + '】' + item.mat + '、' + item.rot + '、' + item.toxic + '，应该去哪个桶呢？', 'bad');
          }
        };
        board.querySelectorAll('[data-bin]').forEach((b) => { b.onclick = () => pickBin(b.dataset.bin); });
        window.__ggPickBin = pickBin;
        if (!window.__ggKeyBound) {
          window.__ggKeyBound = true;
          document.addEventListener('keydown', (ev) => {
            if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
            const idx = ['1', '2', '3', '4'].indexOf(ev.key);
            if (idx >= 0 && document.querySelector('[data-bin]') && window.__ggPickBin) {
              window.__ggPickBin(BINS[idx].id);
            }
          });
        }
        return;
      }

      if (state.scene === 1) {
        const allSet = R2_RULES.every((r) => Boolean(state.r2.rules[r.id]));
        board.innerHTML = '<div class="mascot-row">' + ecoBotSvg(state.solved[1] ? 'happy' : 'idle')
          + '<div class="speech-bubble"><strong>绿宝：</strong>光靠人工一件件捡太累啦！帮我定好 3 条自动分类规则，再启动传送带试试新垃圾！</div></div>'
          + '<div class="gg-grid">'
          + '<div class="panel"><h3>1. 配置机器人规则</h3><div style="display:grid;gap:10px;margin-top:10px">'
          + R2_RULES.map((r) =>
            '<div class="gg-rule-card"><strong>' + ui.esc(r.cond) + '</strong>'
            + '<div class="cluster">'
            + BINS.map((b) => '<button type="button" data-fid="r2-' + r.id + '-' + b.id + '" data-r2rule="' + r.id + ':' + b.id + '" aria-pressed="' + (state.r2.rules[r.id] === b.id) + '">' + b.icon + ' ' + ui.esc(b.name) + '</button>').join('')
            + '</div></div>'
          ).join('')
          + '</div></div>'
          + '<div class="panel"><h3>2. 自动分拣传送带</h3><div class="gg-belt">'
          + R2_TESTS.map((t) => {
            const pred = state.r2.rules[t.feat] || '';
            const ok = state.r2.tested && pred === t.bin;
            const err = state.r2.tested && pred !== t.bin;
            return '<div class="gg-belt-card' + (ok ? ' ok' : err ? ' err' : '') + '">'
              + itemSvg(t.id)
              + '<strong>' + ui.esc(t.name) + '</strong>'
              + '<div style="font-size:12px;margin-top:4px">'
              + (state.r2.tested ? '机器投向：' + ui.esc(binLabel(pred)) + (ok ? ' ✓' : ' ×') : '等待传送带启动')
              + '</div></div>';
          }).join('')
          + '</div><div class="cluster" style="margin-top:14px">'
          + '<button type="button" id="r2-go" class="primary" data-fid="r2-go" ' + (allSet ? '' : 'disabled') + '>▶ 启动自动分拣传送带</button>'
          + '</div></div></div>';

        board.querySelectorAll('[data-r2rule]').forEach((b) => {
          b.onclick = () => {
            Sfx.pop();
            const [rid, bid] = b.dataset.r2rule.split(':');
            state.r2.rules[rid] = bid;
            state.r2.tested = false;
            ui.setFeedback('');
            ui.saveAndReport();
            ui.rerender();
          };
        });
        document.getElementById('r2-go').onclick = () => {
          state.r2.tested = true;
          const allRight = R2_TESTS.every((t) => state.r2.rules[t.feat] === t.bin);
          if (allRight) {
            ui.markSolved(1, '哇！只要抓住“有害、易腐、洁净可回收”这三条规律，4 件新物品一秒全部分对！');
          } else {
            Sfx.bad();
            ui.setFeedback('有垃圾放错桶啦！请检查左侧三条“如果……就投入……”的规则哦！', 'bad');
            ui.saveAndReport();
            ui.rerender();
          }
        };
        return;
      }

      const classifyFromSamples = (testItem) => {
        const match = R3_SAMPLES.find((s) => s.feat === testItem.feat);
        return match ? state.r3.labels[match.id] : 'other';
      };
      const allLabelsGood = R3_SAMPLES.every((s) => state.r3.labels[s.id] === s.truth);
      const allTestsPass = R3_TESTS.every((t) => classifyFromSamples(t) === t.truth);

      board.innerHTML = '<div class="mascot-row">' + ecoBotSvg(state.solved[2] ? 'happy' : state.r3.tested && !allTestsPass ? 'oops' : 'idle')
        + '<div class="speech-bubble"><strong>绿宝：</strong>'
        + (state.r3.sawMistake
          ? '原来样例本里有人贴错了标签！点左边贴错的卡片改正标签，再让我重新学一遍吧！'
          : '我照着左边“训练样例本”学好了分类！先点右边「让小 AI 试分新垃圾」，看看出了什么问题？')
        + '</div></div>'
        + '<div class="gg-grid">'
        + '<div class="panel"><h3>1. 机器人的训练样例本</h3><div style="display:grid;gap:10px;margin-top:10px">'
        + R3_SAMPLES.map((s) => {
          const curLbl = state.r3.labels[s.id];
          return '<div class="gg-rule-card"><div style="display:flex;align-items:center;gap:10px">'
            + '<div style="width:42px;height:42px;flex:none">' + itemSvg(s.id) + '</div>'
            + '<div><strong>' + ui.esc(s.name) + '</strong><div style="font-size:12px;color:var(--muted)">当前所贴标签：' + ui.esc(binLabel(curLbl)) + '</div></div></div>'
            + '<div class="cluster">'
            + BINS.map((b) => '<button type="button" data-fid="r3-' + s.id + '-' + b.id + '" data-r3lbl="' + s.id + ':' + b.id + '" aria-pressed="' + (curLbl === b.id) + '" ' + (state.r3.sawMistake ? '' : 'disabled') + '>' + b.icon + ' ' + ui.esc(b.name) + '</button>').join('')
            + '</div></div>';
        }).join('')
        + '</div></div>'
        + '<div class="panel"><h3>2. 新垃圾测试台</h3><div class="gg-belt">'
        + R3_TESTS.map((t) => {
          const pred = classifyFromSamples(t);
          const ok = state.r3.tested && pred === t.truth;
          const err = state.r3.tested && pred !== t.truth;
          return '<div class="gg-belt-card' + (ok ? ' ok' : err ? ' err' : '') + '">'
            + itemSvg(t.id)
            + '<strong>' + ui.esc(t.name) + '</strong>'
            + '<div style="font-size:12px;margin-top:4px">'
            + (state.r3.tested ? 'AI 判定：' + ui.esc(binLabel(pred)) + (ok ? ' ✓' : ' ⚠️ 错啦！') : '等待测试')
            + '</div></div>';
        }).join('')
        + '</div><div class="cluster" style="margin-top:14px">'
        + '<button type="button" id="r3-test" class="primary" data-fid="r3-test">' + (state.r3.sawMistake ? '🔄 重新学习并再试' : '🧪 让小 AI 试分新垃圾') + '</button>'
        + '</div></div></div>';

      board.querySelectorAll('[data-r3lbl]').forEach((b) => {
        b.onclick = () => {
          Sfx.pop();
          const [sid, bid] = b.dataset.r3lbl.split(':');
          state.r3.labels[sid] = bid;
          ui.setFeedback('');
          ui.saveAndReport();
          ui.rerender();
        };
      });
      document.getElementById('r3-test').onclick = () => {
        state.r3.tested = true;
        if (!state.r3.sawMistake) {
          state.r3.sawMistake = true;
          Sfx.bad();
          ui.setFeedback('警报！小 AI 把电池投进了可回收、把西瓜皮投进了其他垃圾！快去左边样例本找出贴错的标签吧！', 'bad');
          ui.saveAndReport();
          ui.rerender();
          return;
        }
        if (allLabelsGood && allTestsPass) {
          ui.markSolved(2, '破案成功！改掉样例本里的错误标签后，小 AI 立刻学会了正确分类！');
        } else {
          Sfx.bad();
          ui.setFeedback('还有样例标签没改对哦！仔细看看「废旧电池」和「烂苹果核」现在的标签对不对？', 'bad');
          ui.saveAndReport();
          ui.rerender();
        }
      };
    },
  });
})();
"""


def build_garbage_guard(activity: dict) -> tuple[dict, str, str, dict]:
    manifest = build_manifest(
        key=KEY,
        title=TITLE,
        summary=SUMMARY,
        knowledge=KNOWLEDGE,
        scenes=SCENES,
    )
    html_doc = build_html_document(
        key=KEY,
        title=TITLE,
        eyebrow="霜铃 · 小学低段 · 趣味游戏",
        subtitle="跟着环保机器人「绿宝」扫描特征、组装规则、纠正错标签，守卫整洁地球！",
        extra_css=EXTRA_CSS,
        takeaways=[
            ("① 先看特征，再做分类", "AI 不是死记名字，而是观察材质、会不会腐烂、有没有毒害这些特征。"),
            ("② 规则与样例都要准", "如果有人把训练样例贴错标签，机器就会照着错的规律去判断。"),
            ("③ 人类负责检查把关", "发现 AI 投错桶时，检查并修正它的训练数据，它就能越学越准。"),
        ],
        game_script=GAME_JS,
        theme_vars={
            "--accent": "#15803d",
            "--accent-dark": "#14532d",
            "--soft": "#e7f7ed",
            "--paper": "#f5fbf7",
            "--line": "#c5e4d0",
        },
    )
    item = {
        "folder": f"packages/{KEY}",
        "course_slug": "ai-literacy-k12",
        "chapter_slug": activity["chapter"],
        "stage": "PRIMARY_LOWER",
    }
    return manifest, html_doc, COVER_SVG, item
