"""Game 1: 语音小管家：听话帮帮忙 (game-lower-ai-or-program, ch-01-lower)."""

from __future__ import annotations

from .shared import build_html_document, build_manifest

KEY = "game-lower-ai-or-program"
TITLE = "语音小管家：听话帮帮忙"
SUMMARY = "听语音线索连指令、抓关键词填理解槽，再测试 AI 小管家能做到和做不到的事。"
KNOWLEDGE = ["人工智能", "语音识别", "AI 的边界"]

SCENES = [
    {"id": "step-1", "title": "第 1 关 · 听声连指令", "summary": "点击播放 3 段声音线索，把它们连到客厅里对应的智能设备。"},
    {"id": "step-2", "title": "第 2 关 · 抓关键词", "summary": "从长句子里挑出“做什么”和“对谁做”，帮小管家听懂口令。"},
    {"id": "step-3", "title": "第 3 关 · 能力边界", "summary": "测试小管家能做到哪些事、做不到哪些事，记住 AI 只是工具。"},
    {"id": "step-4", "title": "发现徽章", "summary": "智能语音助手能听声找规律，但它没有手脚，也没有真实感情，重要的事要由人来做主。"},
]

COVER_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" role="img" aria-label="语音小管家：听话帮帮忙">
  <rect width="640" height="360" fill="#fff3dc"/>
  <circle cx="535" cy="76" r="82" fill="#ffe2b0"/>
  <circle cx="110" cy="300" r="68" fill="#ffe8c2"/>
  <text x="36" y="48" font-size="16" font-weight="700" fill="#b45309" font-family="sans-serif">霜铃 · 小学低段 · 人工智能通识</text>
  <text x="36" y="102" font-size="30" font-weight="700" fill="#292524" font-family="sans-serif">语音小管家</text>
  <text x="36" y="140" font-size="20" font-weight="600" fill="#9a3412" font-family="sans-serif">听话帮帮忙 · 声波与 AI 边界</text>
  <g transform="translate(46 184)">
    <rect width="84" height="84" rx="20" fill="#fff" stroke="#d97706" stroke-width="3"/>
    <circle cx="42" cy="36" r="14" fill="#fde68a" stroke="#d97706" stroke-width="3"/>
    <path d="M36 52h12v8H36z" fill="#d97706"/>
    <text x="42" y="75" text-anchor="middle" font-size="12" font-weight="700" fill="#92400e" font-family="sans-serif">开台灯</text>
  </g>
  <g transform="translate(148 184)">
    <rect width="84" height="84" rx="20" fill="#fff" stroke="#0284c7" stroke-width="3"/>
    <circle cx="42" cy="38" r="17" fill="#e0f2fe" stroke="#0284c7" stroke-width="3"/>
    <path d="M42 28v11l7 5" fill="none" stroke="#0284c7" stroke-width="3" stroke-linecap="round"/>
    <text x="42" y="75" text-anchor="middle" font-size="12" font-weight="700" fill="#075985" font-family="sans-serif">定闹钟</text>
  </g>
  <g transform="translate(250 184)">
    <rect width="84" height="84" rx="20" fill="#fff" stroke="#059669" stroke-width="3"/>
    <path d="M36 48V24l20-4v22" fill="none" stroke="#059669" stroke-width="3" stroke-linecap="round"/>
    <circle cx="31" cy="49" r="6" fill="#059669"/>
    <circle cx="51" cy="43" r="6" fill="#059669"/>
    <text x="42" y="75" text-anchor="middle" font-size="12" font-weight="700" fill="#065f46" font-family="sans-serif">放儿歌</text>
  </g>
  <g transform="translate(414 114)">
    <path d="M-24 68c-14-18-14-46 0-64M-40 82c-22-26-22-66 0-92" fill="none" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
    <path d="M144 68c14-18 14-46 0-64M160 82c22-26 22-66 0-92" fill="none" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
    <rect x="8" y="18" width="104" height="118" rx="34" fill="#fff" stroke="#c2410c" stroke-width="4"/>
    <rect x="22" y="34" width="76" height="44" rx="16" fill="#1e293b"/>
    <circle cx="44" cy="56" r="6" fill="#38bdf8"/>
    <circle cx="76" cy="56" r="6" fill="#38bdf8"/>
    <path d="M51 67q9 7 18 0" fill="none" stroke="#fbbf24" stroke-width="3" stroke-linecap="round"/>
    <circle cx="40" cy="100" r="4" fill="#cbd5e1"/><circle cx="60" cy="100" r="4" fill="#cbd5e1"/><circle cx="80" cy="100" r="4" fill="#cbd5e1"/>
    <circle cx="50" cy="114" r="4" fill="#cbd5e1"/><circle cx="70" cy="114" r="4" fill="#cbd5e1"/>
  </g>
  <text x="36" y="324" font-size="15" font-weight="600" fill="#78350f" font-family="sans-serif">趣味练习 · 3 个互动关卡 · 点击试听与组装口令</text>
</svg>"""

EXTRA_CSS = """
.vb-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 16px; }
.vb-card {
  background: #fff;
  border: 2px solid var(--line);
  border-radius: 14px;
  padding: 12px;
  display: grid;
  gap: 8px;
}
.vb-card.is-active { border-color: var(--accent); background: var(--soft); }
.vb-card.is-done { border-color: var(--good-line); background: var(--good-bg); }
.vb-wave { display: flex; align-items: flex-end; gap: 4px; height: 28px; padding: 2px 0; }
.vb-wave i {
  display: block;
  width: 6px;
  border-radius: 4px;
  background: var(--accent);
  height: var(--h, 10px);
  transition: height 0.16s ease;
}
.vb-wave.playing i { animation: wave-dance 0.45s ease-in-out infinite alternate; }
.vb-room {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.vb-device {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 14px 8px;
  text-align: center;
  border-radius: 16px;
}
.vb-device svg { width: 64px; height: 64px; }
.vb-device.lit { background: #fff7d6; border-color: #e59c1d; }
.vb-sentence {
  font-size: 19px;
  font-weight: 700;
  padding: 16px;
  border-radius: 14px;
  background: #fff8eb;
  border: 2px dashed #eab364;
  text-align: center;
}
.vb-slots {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
}
.vb-slot {
  padding: 12px;
  border-radius: 12px;
  background: #fff;
  border: 2px solid var(--line);
  text-align: center;
}
.vb-slot strong { display: block; font-size: 12px; color: var(--muted); margin-bottom: 4px; }
.vb-slot span { font-size: 16px; font-weight: 700; color: var(--accent); }
.vb-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.vb-test-card {
  background: #fff;
  border: 2px solid var(--line);
  border-radius: 16px;
  padding: 16px;
  display: grid;
  gap: 12px;
}
.vb-step-pills { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
@keyframes wave-dance {
  from { transform: scaleY(0.45); }
  to { transform: scaleY(1.15); }
}
@media (max-width: 720px) {
  .vb-grid { grid-template-columns: minmax(0, 1fr); }
  .vb-room { grid-template-columns: minmax(0, 1fr); }
  .vb-slots { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .vb-wave.playing i { animation: none; }
}
"""

GAME_JS = """
(() => {
  'use strict';
  const SCENES = [
    { id: 'step-1', title: '第 1 关 · 听声连指令', summary: '点击“试听声音”，再把这条语音连到客厅里对应的智能设备。' },
    { id: 'step-2', title: '第 2 关 · 抓出关键词', summary: '小主人说了一长串话，帮小管家选出“做什么”和“关键对象”。' },
    { id: 'step-3', title: '第 3 关 · AI 能力边界', summary: '试试看哪些事语音小管家能做到，哪些事它做不到？' },
    { id: 'step-4', title: '发现徽章', summary: '语音助手能听声音、按规律找关键词，但它没有身体和感情，不能替人负责。' },
  ];

  const CLUES = [
    { id: 'alarm', label: '声音 A：“叮铃铃，明早七点叫我！”', freqs: [659, 880, 659, 880], bars: [10, 22, 14, 24, 12], device: 'clock' },
    { id: 'lamp', label: '声音 B：“天黑啦，点亮书桌灯！”', freqs: [440, 523, 659], bars: [8, 16, 24, 16, 10], device: 'lamp' },
    { id: 'song', label: '声音 C：“来一首欢快的太空歌！”', freqs: [523, 587, 659, 784], bars: [14, 24, 18, 26, 16], device: 'speaker' },
  ];

  const DEVICES = [
    { id: 'lamp', name: '书桌小台灯', tip: '点亮柔和灯光' },
    { id: 'clock', name: '早起小闹钟', tip: '设定 7:00 铃声' },
    { id: 'speaker', name: '客厅音乐盒', tip: '播放太空儿歌' },
  ];

  const SENTENCES = [
    {
      text: '“客厅好黑呀，快帮我把书桌台灯打开吧！”',
      actionAns: '打开',
      targetAns: '书桌台灯',
      chips: [
        { text: '打开', role: 'action' },
        { text: '关闭', role: 'action' },
        { text: '书桌台灯', role: 'target' },
        { text: '沙发抱枕', role: 'target' },
        { text: '好黑呀', role: 'noise' },
      ],
      react: '叮当收到！已抓出动作「打开」+ 目标「书桌台灯」，啪嗒一下亮起来啦！',
    },
    {
      text: '“明天早上七点，记得提醒我带水彩笔去学校。”',
      actionAns: '设提醒',
      targetAns: '明早七点带水彩笔',
      chips: [
        { text: '设提醒', role: 'action' },
        { text: '删掉', role: 'action' },
        { text: '明早七点带水彩笔', role: 'target' },
        { text: '明天中午吃西瓜', role: 'target' },
        { text: '去学校', role: 'noise' },
      ],
      react: '已写入备忘闹钟！抓准时间+事件，小管家就不会漏掉重点。',
    },
    {
      text: '“写完作业好开心，放一首快乐动物园儿歌吧！”',
      actionAns: '播放',
      targetAns: '动物园儿歌',
      chips: [
        { text: '播放', role: 'action' },
        { text: '暂停', role: 'action' },
        { text: '动物园儿歌', role: 'target' },
        { text: '数学试卷', role: 'target' },
        { text: '好开心', role: 'noise' },
      ],
      react: '啦啦啦～抓到「播放」+「动物园儿歌」，音符飞起来啦！',
    },
  ];

  const BOUNDARIES = [
    {
      ask: '“小管家，明天出门要带雨伞吗？”',
      canDo: true,
      reasons: ['联网查看明天的天气预报数据', '它自己走到窗外看云朵'],
      correctReason: 0,
      explain: '小管家能连接天气数据库查出降雨概率，这是它擅长的！',
    },
    {
      ask: '“帮我把地上的积木收进玩具箱！”',
      canDo: false,
      reasons: ['能用声音把积木吹进箱子', '它没有手臂和身体，碰不到实物'],
      correctReason: 1,
      explain: '语音助手没有手脚和身体，整理房间还是要我们自己动手哦。',
    },
    {
      ask: '“把‘小兔子’用英语怎么说告诉我！”',
      canDo: true,
      reasons: ['从学过的词典数据里找出 Rabbit', '它像小朋友一样每天背英语单词本'],
      correctReason: 0,
      explain: '查询翻译数据是 AI 和程序很拿手的事情！',
    },
    {
      ask: '“你心里是不是特别喜欢我？”',
      canDo: false,
      reasons: ['它只是在拼出礼貌回复，没有真实感情', '它会偷偷流眼泪和开心'],
      correctReason: 0,
      explain: '小管家说“我也喜欢你”只是学过的客套话，它没有真实的心情。',
    },
  ];

  function mascotSvg(mood) {
    const mouth = mood === 'happy'
      ? '<path d="M36 52q10 9 20 0" fill="none" stroke="#fbbf24" stroke-width="3.5" stroke-linecap="round"/>'
      : mood === 'oops'
        ? '<circle cx="46" cy="53" r="4" fill="#fb7185"/>'
        : '<path d="M38 53h16" fill="none" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/>';
    return '<svg class="mascot-svg" viewBox="0 0 92 92" role="img" aria-label="语音小管家叮当">'
      + '<circle cx="46" cy="46" r="42" fill="#ffe9bf"/>'
      + '<rect x="18" y="18" width="56" height="58" rx="22" fill="#fff" stroke="#c2410c" stroke-width="3"/>'
      + '<rect x="26" y="27" width="40" height="31" rx="12" fill="#1e293b"/>'
      + '<circle cx="38" cy="40" r="4.5" fill="#38bdf8"/><circle cx="54" cy="40" r="4.5" fill="#38bdf8"/>'
      + mouth
      + '<circle cx="36" cy="67" r="2.5" fill="#cbd5e1"/><circle cx="46" cy="67" r="2.5" fill="#cbd5e1"/><circle cx="56" cy="67" r="2.5" fill="#cbd5e1"/>'
      + '</svg>';
  }

  function deviceSvg(id, lit) {
    if (id === 'lamp') {
      return '<svg viewBox="0 0 64 64" aria-hidden="true">'
        + (lit ? '<circle cx="32" cy="24" r="20" fill="#fef08a"/>' : '')
        + '<path d="M18 30h28l-6-16H24z" fill="' + (lit ? '#fbbf24' : '#e2e8f0') + '" stroke="#92400e" stroke-width="2.5"/>'
        + '<path d="M32 30v18M22 48h20" stroke="#92400e" stroke-width="3" stroke-linecap="round"/></svg>';
    }
    if (id === 'clock') {
      return '<svg viewBox="0 0 64 64" aria-hidden="true">'
        + '<circle cx="32" cy="34" r="18" fill="' + (lit ? '#bae6fd' : '#f1f5f9') + '" stroke="#0369a1" stroke-width="2.5"/>'
        + '<path d="M18 16l6 5M46 16l-6 5M32 24v11l7 5" fill="none" stroke="#0369a1" stroke-width="3" stroke-linecap="round"/></svg>';
    }
    return '<svg viewBox="0 0 64 64" aria-hidden="true">'
      + '<rect x="14" y="16" width="36" height="34" rx="10" fill="' + (lit ? '#bbf7d0' : '#f1f5f9') + '" stroke="#047857" stroke-width="2.5"/>'
      + '<circle cx="32" cy="34" r="9" fill="#fff" stroke="#047857" stroke-width="2.5"/>'
      + '<circle cx="32" cy="34" r="3" fill="#047857"/></svg>';
  }

  function freshState() {
    return {
      version: 1,
      key: window.GAME_META.key,
      scene: 0,
      solved: [false, false, false],
      r1: { selectedClue: 'alarm', matched: {} },
      r2: { idx: 0, action: '', target: '', done: [false, false, false] },
      r3: { idx: 0, pickCan: null, pickReason: null, done: [false, false, false, false] },
    };
  }

  function cleanState(raw) {
    const f = freshState();
    if (!raw || raw.version !== 1 || raw.key !== window.GAME_META.key) return f;
    if (Number.isInteger(raw.scene) && raw.scene >= 0 && raw.scene <= 3) f.scene = raw.scene;
    if (Array.isArray(raw.solved)) f.solved = [0, 1, 2].map((i) => raw.solved[i] === true);
    if (raw.r1 && typeof raw.r1 === 'object') {
      if (CLUES.some((c) => c.id === raw.r1.selectedClue)) f.r1.selectedClue = raw.r1.selectedClue;
      if (raw.r1.matched && typeof raw.r1.matched === 'object') {
        for (const c of CLUES) {
          if (raw.r1.matched[c.id] === c.device) f.r1.matched[c.id] = c.device;
        }
      }
    }
    if (raw.r2 && typeof raw.r2 === 'object') {
      f.r2.idx = Number.isInteger(raw.r2.idx) ? Math.max(0, Math.min(2, raw.r2.idx)) : 0;
      f.r2.action = typeof raw.r2.action === 'string' ? raw.r2.action : '';
      f.r2.target = typeof raw.r2.target === 'string' ? raw.r2.target : '';
      if (Array.isArray(raw.r2.done)) f.r2.done = [0, 1, 2].map((i) => raw.r2.done[i] === true);
    }
    if (raw.r3 && typeof raw.r3 === 'object') {
      f.r3.idx = Number.isInteger(raw.r3.idx) ? Math.max(0, Math.min(3, raw.r3.idx)) : 0;
      f.r3.pickCan = typeof raw.r3.pickCan === 'boolean' ? raw.r3.pickCan : null;
      f.r3.pickReason = Number.isInteger(raw.r3.pickReason) ? raw.r3.pickReason : null;
      if (Array.isArray(raw.r3.done)) f.r3.done = [0, 1, 2, 3].map((i) => raw.r3.done[i] === true);
    }
    return f;
  }

  let playingId = '';

  function playClue(clue) {
    playingId = clue.id;
    clue.freqs.forEach((f, i) => Sfx.tone(f, 0.14, 'triangle', i * 0.13, 0.08));
    setTimeout(() => {
      if (playingId === clue.id) {
        playingId = '';
        document.querySelectorAll('.vb-wave.playing').forEach((el) => el.classList.remove('playing'));
      }
    }, clue.freqs.length * 140 + 120);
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
        const matchedCount = Object.keys(state.r1.matched).length;
        const speech = matchedCount === 3
          ? '太棒了！三条语音声波全部连到对应设备，客厅被你唤醒啦！'
          : '先点左边“▶ 试听”听声音，选中后，再点右边对应的家电就能连上线！';
        board.innerHTML = '<div class="mascot-row">' + mascotSvg(matchedCount === 3 ? 'happy' : 'idle')
          + '<div class="speech-bubble"><strong>叮当小管家：</strong>' + ui.esc(speech) + '</div></div>'
          + '<div class="vb-grid">'
          + '<div class="panel"><h3>1. 声音线索卡（选一条）</h3><div style="display:grid;gap:10px;margin-top:10px">'
          + CLUES.map((c) => {
            const done = Boolean(state.r1.matched[c.id]);
            const active = state.r1.selectedClue === c.id && !done;
            return '<div class="vb-card' + (active ? ' is-active' : '') + (done ? ' is-done' : '') + '">'
              + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">'
              + '<strong>' + ui.esc(c.label) + '</strong>'
              + '<span class="pill">' + (done ? '已连线 ✓' : '待连线') + '</span></div>'
              + '<div class="vb-wave' + (playingId === c.id ? ' playing' : '') + '" aria-hidden="true">'
              + c.bars.map((h) => '<i style="--h:' + h + 'px"></i>').join('') + '</div>'
              + '<div class="cluster">'
              + '<button type="button" data-fid="play-' + c.id + '" data-play="' + c.id + '">▶ 试听声波</button>'
              + '<button type="button" data-fid="sel-' + c.id + '" data-select="' + c.id + '" aria-pressed="' + active + '" ' + (done ? 'disabled' : '') + '>'
              + (done ? '完成配对' : active ? '已选中（去点设备 →）' : '选中这条语音') + '</button>'
              + '</div></div>';
          }).join('')
          + '</div></div>'
          + '<div class="panel"><h3>2. 客厅设备（点击配对）</h3><div class="vb-room" style="margin-top:10px">'
          + DEVICES.map((d) => {
            const lit = Object.values(state.r1.matched).includes(d.id);
            return '<button type="button" class="vb-device' + (lit ? ' lit' : '') + '" data-fid="dev-' + d.id + '" data-dev="' + d.id + '">'
              + deviceSvg(d.id, lit)
              + '<strong>' + ui.esc(d.name) + '</strong>'
              + '<small>' + (lit ? '✨ ' + ui.esc(d.tip) : '等待指令…') + '</small></button>';
          }).join('')
          + '</div></div></div>';

        board.querySelectorAll('[data-play]').forEach((b) => {
          b.onclick = () => {
            const clue = CLUES.find((c) => c.id === b.dataset.play);
            if (!clue) return;
            playClue(clue);
            if (!state.r1.matched[clue.id]) state.r1.selectedClue = clue.id;
            ui.rerender();
          };
        });
        board.querySelectorAll('[data-select]').forEach((b) => {
          b.onclick = () => {
            Sfx.pop();
            state.r1.selectedClue = b.dataset.select;
            ui.rerender();
          };
        });
        board.querySelectorAll('[data-dev]').forEach((b) => {
          b.onclick = () => {
            const clue = CLUES.find((c) => c.id === state.r1.selectedClue);
            if (!clue || state.r1.matched[clue.id]) {
              ui.setFeedback('先在左边选一条还没连线的语音线索！');
              return;
            }
            if (b.dataset.dev === clue.device) {
              state.r1.matched[clue.id] = b.dataset.dev;
              const nextUndone = CLUES.find((c) => !state.r1.matched[c.id]);
              if (nextUndone) state.r1.selectedClue = nextUndone.id;
              if (Object.keys(state.r1.matched).length === 3) {
                ui.markSolved(0, '太棒了！声音经过采样和识别，成功唤醒了 3 件智能设备！');
              } else {
                Sfx.good();
                ui.setFeedback('连对啦！' + clue.label + ' → ' + b.querySelector('strong').textContent, 'good');
                ui.saveAndReport();
                ui.rerender();
              }
            } else {
              Sfx.bad();
              ui.setFeedback('声音内容和这个设备对不上哦，再试听一下声音线索吧！', 'bad');
            }
          };
        });
        return;
      }

      if (state.scene === 1) {
        const cur = SENTENCES[state.r2.idx];
        const allDone = state.r2.done.every(Boolean);
        board.innerHTML = '<div class="mascot-row">' + mascotSvg(allDone ? 'happy' : 'idle')
          + '<div class="speech-bubble"><strong>叮当小管家：</strong>小主人说话好快呀！帮我从下面词卡里点出【做什么】和【对谁/什么时候】，放进理解卡槽吧！</div></div>'
          + '<div class="vb-step-pills">'
          + SENTENCES.map((_, i) =>
            '<button type="button" data-fid="s2-' + i + '" data-s2="' + i + '" aria-pressed="' + (state.r2.idx === i) + '">'
            + (state.r2.done[i] ? '✓ ' : '') + '第 ' + (i + 1) + ' 句</button>'
          ).join('') + '</div>'
          + '<div class="panel">'
          + '<div class="vb-sentence">' + ui.esc(cur.text) + '</div>'
          + '<div class="vb-slots">'
          + '<div class="vb-slot"><strong>【动作槽】要做什么？</strong><span>' + (state.r2.action ? ui.esc(state.r2.action) : '点下方蓝色词卡填入') + '</span></div>'
          + '<div class="vb-slot"><strong>【对象/时间槽】关键内容</strong><span>' + (state.r2.target ? ui.esc(state.r2.target) : '点下方词卡填入') + '</span></div>'
          + '</div>'
          + '<div class="vb-chips">'
          + cur.chips.map((ch, i) => {
            const picked = (ch.role === 'action' && state.r2.action === ch.text)
              || (ch.role !== 'action' && state.r2.target === ch.text);
            return '<button type="button" data-fid="chip-' + i + '" data-chip="' + i + '" aria-pressed="' + picked + '">'
              + ui.esc(ch.text) + '</button>';
          }).join('')
          + '</div>'
          + '<div class="cluster" style="margin-top:14px">'
          + '<button type="button" id="r2-run" class="primary" data-fid="r2-run">✨ 让小管家执行口令</button>'
          + '</div></div>';

        board.querySelectorAll('[data-s2]').forEach((b) => {
          b.onclick = () => {
            Sfx.pop();
            state.r2.idx = Number(b.dataset.s2);
            state.r2.action = state.r2.done[state.r2.idx] ? SENTENCES[state.r2.idx].actionAns : '';
            state.r2.target = state.r2.done[state.r2.idx] ? SENTENCES[state.r2.idx].targetAns : '';
            ui.setFeedback('');
            ui.rerender();
          };
        });
        board.querySelectorAll('[data-chip]').forEach((b) => {
          b.onclick = () => {
            Sfx.pop();
            const ch = cur.chips[Number(b.dataset.chip)];
            if (ch.role === 'action') state.r2.action = ch.text;
            else state.r2.target = ch.text;
            ui.setFeedback('');
            ui.rerender();
          };
        });
        document.getElementById('r2-run').onclick = () => {
          if (!state.r2.action || !state.r2.target) {
            ui.setFeedback('请先选好【动作词】和【关键内容】放进两个卡槽哦！');
            return;
          }
          if (state.r2.action === cur.actionAns && state.r2.target === cur.targetAns) {
            state.r2.done[state.r2.idx] = true;
            if (state.r2.done.every(Boolean)) {
              ui.markSolved(1, cur.react + ' 三句话全部听懂啦！');
            } else {
              Sfx.good();
              const nextIdx = state.r2.done.findIndex((d) => !d);
              ui.setFeedback(cur.react + ' 点「第 ' + (nextIdx + 1) + ' 句」继续吧！', 'good');
              ui.saveAndReport();
              ui.rerender();
            }
          } else {
            Sfx.bad();
            ui.setFeedback('咦，小管家没理解对！再读一遍句子，看看【动作】和【目标】分别是什么？', 'bad');
          }
        };
        return;
      }

      const item = BOUNDARIES[state.r3.idx];
      const done3 = state.r3.done.every(Boolean);
      board.innerHTML = '<div class="mascot-row">' + mascotSvg(done3 ? 'happy' : state.r3.pickCan === false ? 'oops' : 'idle')
        + '<div class="speech-bubble"><strong>叮当小管家：</strong>我是很厉害的工具，可我也不是魔法超人！下面 4 个请求，帮我判断“能不能做到”和“为什么”吧！</div></div>'
        + '<div class="vb-step-pills">'
        + BOUNDARIES.map((_, i) =>
          '<button type="button" data-fid="b3-' + i + '" data-b3="' + i + '" aria-pressed="' + (state.r3.idx === i) + '">'
          + (state.r3.done[i] ? '✓ ' : '') + '测试 ' + (i + 1) + '</button>'
        ).join('') + '</div>'
        + '<div class="vb-test-card">'
        + '<div class="vb-sentence">' + ui.esc(item.ask) + '</div>'
        + '<div><strong>第一步：语音小管家能做到吗？</strong><div class="cluster" style="margin-top:8px">'
        + '<button type="button" data-fid="can-yes" data-can="yes" aria-pressed="' + (state.r3.pickCan === true) + '">✅ 可以做到</button>'
        + '<button type="button" data-fid="can-no" data-can="no" aria-pressed="' + (state.r3.pickCan === false) + '">❌ 做不到</button>'
        + '</div></div>'
        + '<div><strong>第二步：因为什么？</strong><div class="cluster" style="margin-top:8px">'
        + item.reasons.map((r, ri) =>
          '<button type="button" data-fid="rsn-' + ri + '" data-rsn="' + ri + '" aria-pressed="' + (state.r3.pickReason === ri) + '">' + ui.esc(r) + '</button>'
        ).join('')
        + '</div></div>'
        + '<div class="cluster"><button type="button" id="r3-test" class="primary" data-fid="r3-test">🧪 让小管家试一试</button></div>'
        + '</div>';

      board.querySelectorAll('[data-b3]').forEach((b) => {
        b.onclick = () => {
          Sfx.pop();
          state.r3.idx = Number(b.dataset.b3);
          const d = state.r3.done[state.r3.idx];
          state.r3.pickCan = d ? BOUNDARIES[state.r3.idx].canDo : null;
          state.r3.pickReason = d ? BOUNDARIES[state.r3.idx].correctReason : null;
          ui.setFeedback('');
          ui.rerender();
        };
      });
      board.querySelectorAll('[data-can]').forEach((b) => {
        b.onclick = () => { Sfx.pop(); state.r3.pickCan = b.dataset.can === 'yes'; ui.rerender(); };
      });
      board.querySelectorAll('[data-rsn]').forEach((b) => {
        b.onclick = () => { Sfx.pop(); state.r3.pickReason = Number(b.dataset.rsn); ui.rerender(); };
      });
      document.getElementById('r3-test').onclick = () => {
        if (state.r3.pickCan === null || state.r3.pickReason === null) {
          ui.setFeedback('先把“能不能做到”和“原因”都选好哦！');
          return;
        }
        if (state.r3.pickCan === item.canDo && state.r3.pickReason === item.correctReason) {
          state.r3.done[state.r3.idx] = true;
          if (state.r3.done.every(Boolean)) {
            ui.markSolved(2, item.explain + ' 全部 4 项测试完成，你真懂 AI 的边界！');
          } else {
            Sfx.good();
            const nextIdx = state.r3.done.findIndex((d) => !d);
            ui.setFeedback(item.explain + ' 点「测试 ' + (nextIdx + 1) + '」继续吧！', 'good');
            ui.saveAndReport();
            ui.rerender();
          }
        } else {
          Sfx.bad();
          ui.setFeedback('再想想：语音小管家能联网查数据、放音频，但没有手脚和真实感情哦！', 'bad');
        }
      };
    },
  });
})();
"""


def build_voice_butler(activity: dict) -> tuple[dict, str, str, dict]:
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
        subtitle="和音箱小管家「叮当」一起闯三关，发现 AI 怎么听懂话、又有哪些事做不到。",
        extra_css=EXTRA_CSS,
        takeaways=[
            ("① 声音变成数字才能识别", "语音助手把声波切成数字，再对照学过的样例找指令。"),
            ("② 抓关键词就能办事", "找出句子里的“做什么”和“对象”，就能控制家电或查天气。"),
            ("③ AI 是工具，不是人", "它没有手臂干不了家务，也没有真实感情，更不能替人负责。"),
        ],
        game_script=GAME_JS,
        theme_vars={
            "--accent": "#c76214",
            "--accent-dark": "#9c4a0b",
            "--soft": "#fff3dc",
            "--paper": "#fffcf6",
            "--line": "#edd8b6",
        },
    )
    item = {
        "folder": f"packages/{KEY}",
        "course_slug": "ai-literacy-k12",
        "chapter_slug": activity["chapter"],
        "stage": "PRIMARY_LOWER",
    }
    return manifest, html_doc, COVER_SVG, item
