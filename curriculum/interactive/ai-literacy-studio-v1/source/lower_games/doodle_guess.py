"""Game 2: 涂鸦猜猜乐：神笔小 AI (game-lower-pixel-picture, ch-02-lower)."""

from __future__ import annotations

from .shared import build_html_document, build_manifest

KEY = "game-lower-pixel-picture"
TITLE = "涂鸦猜猜乐：神笔小 AI"
SUMMARY = "在画板上自由涂鸦让小 AI 实时猜画，切换像素放大镜，再补画关键笔画救回认错的图。"
KNOWLEDGE = ["图像识别", "像素表示", "关键特征"]

SCENES = [
    {"id": "step-1", "title": "第 1 关 · 我画你猜", "summary": "在画板上画一个大太阳，看右侧小 AI 的猜画进度条怎么随笔画跳动。"},
    {"id": "step-2", "title": "第 2 关 · 像素放大镜", "summary": "画一栋小房子，切换「人类视角 ↔ 机器像素眼」，对比 4×4 与 8×8 格子。"},
    {"id": "step-3", "title": "第 3 关 · 补画救认错", "summary": "两张半成品涂鸦被 AI 认错了！帮它们补画最关键的 1~2 笔特征。"},
    {"id": "step-4", "title": "发现徽章", "summary": "图片在机器眼里是一个个像素数字；格子越细越清楚，关键特征少了机器就会认错。"},
]

COVER_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" role="img" aria-label="涂鸦猜猜乐：神笔小 AI">
  <rect width="640" height="360" fill="#e3f7f4"/>
  <circle cx="545" cy="70" r="80" fill="#ccf0eb"/>
  <circle cx="96" cy="296" r="64" fill="#d4f4ef"/>
  <text x="36" y="48" font-size="16" font-weight="700" fill="#0f766e" font-family="sans-serif">霜铃 · 小学低段 · 人工智能通识</text>
  <text x="36" y="102" font-size="30" font-weight="700" fill="#134e4a" font-family="sans-serif">涂鸦猜猜乐</text>
  <text x="36" y="140" font-size="20" font-weight="600" fill="#0d9488" font-family="sans-serif">神笔小 AI · 手绘涂鸦与像素眼</text>
  <g transform="translate(44 168)">
    <rect width="206" height="122" rx="18" fill="#fff" stroke="#0f766e" stroke-width="3"/>
    <circle cx="76" cy="60" r="24" fill="none" stroke="#f59e0b" stroke-width="5"/>
    <path d="M76 22v10M76 88v10M38 60h10M104 60h10M49 33l7 7M96 80l7 7M103 33l-7 7M56 80l-7 7" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
    <g transform="translate(132 24)">
      <rect x="0" y="0" width="16" height="16" rx="2" fill="#99f6e4"/><rect x="18" y="0" width="16" height="16" rx="2" fill="#0f766e"/><rect x="36" y="0" width="16" height="16" rx="2" fill="#99f6e4"/>
      <rect x="0" y="18" width="16" height="16" rx="2" fill="#0f766e"/><rect x="18" y="18" width="16" height="16" rx="2" fill="#0f766e"/><rect x="36" y="18" width="16" height="16" rx="2" fill="#0f766e"/>
      <rect x="0" y="36" width="16" height="16" rx="2" fill="#99f6e4"/><rect x="18" y="36" width="16" height="16" rx="2" fill="#0f766e"/><rect x="36" y="36" width="16" height="16" rx="2" fill="#99f6e4"/>
      <text x="26" y="72" text-anchor="middle" font-size="11" font-weight="700" fill="#0f766e" font-family="sans-serif">0/1 像素格</text>
    </g>
  </g>
  <g transform="translate(390 120)">
    <rect x="0" y="0" width="204" height="44" rx="16" fill="#fff" stroke="#0f766e" stroke-width="2.5"/>
    <text x="102" y="28" text-anchor="middle" font-size="15" font-weight="700" fill="#0f766e" font-family="sans-serif">我猜是：大太阳 92%!</text>
    <g transform="translate(52 60)">
      <path d="M20 20c8-16 54-16 62 0z" fill="#fb7185" stroke="#134e4a" stroke-width="3"/>
      <rect x="14" y="20" width="74" height="66" rx="22" fill="#fff" stroke="#134e4a" stroke-width="3"/>
      <circle cx="38" cy="48" r="5" fill="#0f766e"/><circle cx="64" cy="48" r="5" fill="#0f766e"/>
      <path d="M42 64q9 7 18 0" fill="none" stroke="#0f766e" stroke-width="3" stroke-linecap="round"/>
    </g>
  </g>
  <text x="36" y="328" font-size="15" font-weight="600" fill="#115e59" font-family="sans-serif">趣味练习 · 实时猜画与像素格子探秘</text>
</svg>"""

EXTRA_CSS = """
.dg-grid { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 18px; align-items: start; }
.dg-stage {
  position: relative;
  width: 100%;
  max-width: 310px;
  aspect-ratio: 1 / 1;
  margin: 0 auto;
  border-radius: 16px;
  border: 3px solid var(--accent);
  background: #ffffff;
  overflow: hidden;
  box-shadow: 0 6px 16px rgba(15, 118, 110, 0.08);
}
.dg-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
}
.dg-pixel-overlay {
  position: absolute;
  inset: 0;
  display: grid;
  background: #ffffff;
}
.dg-pix {
  display: grid;
  place-items: center;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid rgba(15, 118, 110, 0.14);
}
.dg-kbd-grid {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 3px;
  max-width: 300px;
  margin: 10px auto 0;
}
.dg-kbd-cell {
  min-block-size: 30px;
  min-inline-size: 30px;
  padding: 0;
  border-radius: 6px;
  border: 1px solid var(--line);
  background: #fff;
}
.dg-kbd-cell.on { background: #134e4a; border-color: #0f766e; }
.dg-bars { display: grid; gap: 10px; margin-top: 10px; }
.dg-bar-row { display: grid; gap: 4px; }
.dg-bar-head { display: flex; justify-content: space-between; font-size: 14px; font-weight: 700; }
.dg-bar-track { height: 16px; border-radius: 999px; background: #e2efec; overflow: hidden; }
.dg-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--accent);
  transition: width 0.2s ease;
}
.dg-bar-row.top .dg-bar-fill { background: #f59e0b; }
.dg-tools { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 12px; }
.dg-case-tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
@media (max-width: 740px) {
  .dg-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .dg-bar-fill { transition: none; }
}
"""

GAME_JS = """
(() => {
  'use strict';
  const SCENES = [
    { id: 'step-1', title: '第 1 关 · 我画你猜', summary: '在画板上画一个「大太阳 ☀️」（圆圈 + 四周光芒），看看小 AI 实时猜得有多准！' },
    { id: 'step-2', title: '第 2 关 · 像素放大镜', summary: '画一栋「小房子 🏠」（尖屋顶 + 墙壁），对比 4×4 粗格子和 8×8 细格子。' },
    { id: 'step-3', title: '第 3 关 · 补画救认错', summary: '这两幅半成品图被认错了！帮它们补上 1~2 笔关键特征吧。' },
    { id: 'step-4', title: '发现徽章', summary: '机器把图画切成像素数字，再找形状特征去猜；格子越细、特征越完整，就认得越准。' },
  ];

  function painterSvg(mood) {
    return '<svg class="mascot-svg" viewBox="0 0 92 92" role="img" aria-label="画笔小博">'
      + '<circle cx="46" cy="46" r="42" fill="#d3f4ef"/>'
      + '<path d="M22 30c6-16 42-16 48 0z" fill="#fb7185" stroke="#134e4a" stroke-width="2.5"/>'
      + '<rect x="20" y="30" width="52" height="44" rx="16" fill="#fff" stroke="#134e4a" stroke-width="3"/>'
      + '<circle cx="37" cy="49" r="4.5" fill="#0f766e"/><circle cx="55" cy="49" r="4.5" fill="#0f766e"/>'
      + (mood === 'happy'
        ? '<path d="M37 61q9 8 18 0" fill="none" stroke="#0f766e" stroke-width="3" stroke-linecap="round"/>'
        : '<path d="M39 62h14" fill="none" stroke="#0f766e" stroke-width="3" stroke-linecap="round"/>')
      + '</svg>';
  }

  function presetFishStrokes() {
    const pts = [];
    for (let i = 0; i <= 28; i += 1) {
      const a = (i / 28) * Math.PI * 2;
      pts.push([Math.round(135 + 70 * Math.cos(a)), Math.round(140 + 44 * Math.sin(a))]);
    }
    return [pts];
  }

  function presetCatStrokes() {
    const pts = [];
    for (let i = 0; i <= 28; i += 1) {
      const a = (i / 28) * Math.PI * 2;
      pts.push([Math.round(140 + 68 * Math.cos(a)), Math.round(166 + 64 * Math.sin(a))]);
    }
    const eyeL = [[116, 152], [116, 158]];
    const eyeR = [[164, 152], [164, 158]];
    return [pts, eyeL, eyeR];
  }

  function templateSunStrokes() {
    const ring = [];
    for (let i = 0; i <= 24; i += 1) {
      const a = (i / 24) * Math.PI * 2;
      ring.push([Math.round(140 + 50 * Math.cos(a)), Math.round(140 + 50 * Math.sin(a))]);
    }
    return [
      ring,
      [[140, 40], [140, 74]], [[140, 206], [140, 240]],
      [[40, 140], [74, 140]], [[206, 140], [240, 140]],
      [[68, 68], [94, 94]], [[186, 186], [212, 212]],
      [[212, 68], [186, 94]], [[94, 186], [68, 212]],
    ];
  }

  function templateHouseStrokes() {
    return [
      [[60, 130], [140, 50], [220, 130], [60, 130]],
      [[78, 130], [78, 228], [202, 228], [202, 130]],
      [[124, 228], [124, 174], [156, 174], [156, 228]],
    ];
  }

  function rasterize(strokes, size) {
    const grid = Array(size * size).fill(0);
    const scale = size / 280;
    function mark(px, py) {
      const gx = Math.max(0, Math.min(size - 1, Math.floor(px * scale)));
      const gy = Math.max(0, Math.min(size - 1, Math.floor(py * scale)));
      grid[gy * size + gx] = 1;
    }
    for (const s of strokes) {
      for (let i = 0; i < s.length; i += 1) {
        const [x0, y0] = s[i];
        mark(x0, y0);
        if (i + 1 < s.length) {
          const [x1, y1] = s[i + 1];
          const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6));
          for (let k = 1; k < steps; k += 1) {
            mark(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps);
          }
        }
      }
    }
    return grid;
  }

  function classify(strokes, context) {
    const g = rasterize(strokes, 16);
    let total = 0;
    let ringHits = 0;
    let centerVoid = 0;
    let rayQuads = [0, 0, 0, 0];
    let roofTop = 0;
    let leftWall = 0;
    let rightWall = 0;
    let bottomBar = 0;
    let tailRight = 0;
    let tailLeft = 0;
    let earL = 0;
    let earR = 0;
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const v = g[y * 16 + x];
        if (!v) continue;
        total += 1;
        const dx = x - 7.5;
        const dy = y - 7.5;
        const dist = Math.hypot(dx, dy);
        if (dist >= 1.8 && dist <= 4.3) ringHits += 1;
        if (dist < 1.5) centerVoid += 1;
        if (dist > 4.5) {
          if (y < 5) rayQuads[0] += 1;
          if (y > 10) rayQuads[1] += 1;
          if (x < 5) rayQuads[2] += 1;
          if (x > 10) rayQuads[3] += 1;
        }
        if (y >= 2 && y <= 5 && x >= 5 && x <= 10) roofTop += 1;
        if (y >= 7 && y <= 13 && x >= 3 && x <= 5) leftWall += 1;
        if (y >= 7 && y <= 13 && x >= 10 && x <= 12) rightWall += 1;
        if (y >= 12 && y <= 13 && x >= 4 && x <= 11) bottomBar += 1;
        if (x >= 12 && y >= 5 && y <= 11) tailRight += 1;
        if (x <= 3 && y >= 5 && y <= 11) tailLeft += 1;
        if (y <= 5 && x >= 3 && x <= 6) earL += 1;
        if (y <= 5 && x >= 9 && x <= 12) earR += 1;
      }
    }
    if (total < 4) {
      return {
        reason: '多画几笔吧，画板里现在还空空的！',
        scores: [
          { id: 'sun', label: '☀️ 大太阳', pct: 25 },
          { id: 'house', label: '🏠 小房子', pct: 25 },
          { id: 'fish', label: '🐟 小鱼', pct: 25 },
          { id: 'cat', label: '🐱 小猫', pct: 25 },
        ],
      };
    }
    const rayCount = rayQuads.filter((n) => n >= 1).length;
    const sunRaw = Math.max(
      6,
      10 + Math.min(36, ringHits * 2.8) + rayCount * 16 - (bottomBar >= 5 ? 24 : 0) - (centerVoid > 6 ? 10 : 0)
    );
    const hasBoxShape = bottomBar >= 4 && leftWall >= 2 && rightWall >= 2;
    const houseRaw = Math.max(
      6,
      8 + Math.min(24, roofTop * 5) + Math.min(24, (leftWall + rightWall) * 3) + Math.min(26, bottomBar * 4) + (hasBoxShape ? 22 : -14)
    );
    const hasTail = Math.max(tailRight, tailLeft);
    const fishRaw = 14 + Math.min(18, total * 0.4) + (hasTail >= 3 ? 42 : hasTail * 6);
    const catRaw = 14 + Math.min(18, total * 0.4) + (earL >= 2 && earR >= 2 ? 44 : (earL + earR) * 4);

    if (context === 'fish') {
      const fishPct = hasTail >= 3 ? Math.min(94, 72 + hasTail * 3) : Math.min(44, 24 + hasTail * 5);
      const leafPct = 100 - fishPct;
      return {
        reason: hasTail >= 3 ? '看到了长圆身体 + 鱼尾巴特征 → 确认是小鱼！' : '只看到椭圆形，没有鱼尾巴，很像树叶！',
        scores: [
          { id: 'fish', label: '🐟 小鱼', pct: fishPct },
          { id: 'leaf', label: '🍃 树叶', pct: leafPct },
        ],
      };
    }
    if (context === 'cat') {
      const bothEars = earL >= 2 && earR >= 2;
      const catPct = bothEars ? Math.min(95, 76 + (earL + earR) * 2) : Math.min(42, 20 + (earL + earR) * 4);
      const balloonPct = 100 - catPct;
      return {
        reason: bothEars ? '抓到了头顶两只尖耳朵 → 是可爱小猫！' : '只有一个圆圆轮廓，太像圆气球啦！',
        scores: [
          { id: 'cat', label: '🐱 小猫', pct: catPct },
          { id: 'balloon', label: '🎈 圆气球', pct: balloonPct },
        ],
      };
    }

    const rawList = [
      { id: 'sun', label: '☀️ 大太阳', raw: Math.pow(sunRaw, 1.5) },
      { id: 'house', label: '🏠 小房子', raw: Math.pow(houseRaw, 1.5) },
      { id: 'fish', label: '🐟 小鱼', raw: Math.pow(Math.max(4, fishRaw * 0.55), 1.5) },
      { id: 'cat', label: '🐱 小猫', raw: Math.pow(Math.max(4, catRaw * 0.52), 1.5) },
    ];
    const sum = rawList.reduce((acc, r) => acc + r.raw, 0);
    const scores = rawList
      .map((r) => ({ id: r.id, label: r.label, pct: Math.round((r.raw / sum) * 100) }))
      .sort((a, b) => b.pct - a.pct);
    const reason = scores[0].id === 'sun'
      ? '看到了中间圆圈 + 四周光芒线条！'
      : scores[0].id === 'house'
        ? '看到了尖尖屋顶 + 方正墙壁与地面！'
        : '正在努力寻找更多图形特征…';
    return { reason, scores };
  }

  function freshState() {
    return {
      version: 1,
      key: window.GAME_META.key,
      scene: 0,
      solved: [false, false, false],
      r1: { strokes: [], guide: true, kbdMode: false },
      r2: { strokes: [], pixelView: false, res: 4, seenRes: [] },
      r3: { idx: 0, strokes: [presetFishStrokes(), presetCatStrokes()], done: [false, false] },
    };
  }

  function cleanStrokes(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, 40).filter((s) => Array.isArray(s)).map((s) =>
      s.slice(0, 80).filter((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
        .map((p) => [Math.round(Math.max(0, Math.min(280, p[0]))), Math.round(Math.max(0, Math.min(280, p[1])))])
    );
  }

  function cleanState(raw) {
    const f = freshState();
    if (!raw || raw.version !== 1 || raw.key !== window.GAME_META.key) return f;
    if (Number.isInteger(raw.scene) && raw.scene >= 0 && raw.scene <= 3) f.scene = raw.scene;
    if (Array.isArray(raw.solved)) f.solved = [0, 1, 2].map((i) => raw.solved[i] === true);
    if (raw.r1 && typeof raw.r1 === 'object') {
      f.r1.strokes = cleanStrokes(raw.r1.strokes);
      f.r1.guide = raw.r1.guide !== false;
      f.r1.kbdMode = raw.r1.kbdMode === true;
    }
    if (raw.r2 && typeof raw.r2 === 'object') {
      f.r2.strokes = cleanStrokes(raw.r2.strokes);
      f.r2.pixelView = raw.r2.pixelView === true;
      f.r2.res = [4, 8, 12].includes(raw.r2.res) ? raw.r2.res : 4;
      if (Array.isArray(raw.r2.seenRes)) f.r2.seenRes = raw.r2.seenRes.filter((n) => [4, 8, 12].includes(n));
    }
    if (raw.r3 && typeof raw.r3 === 'object') {
      f.r3.idx = raw.r3.idx === 1 ? 1 : 0;
      if (Array.isArray(raw.r3.strokes) && raw.r3.strokes.length === 2) {
        const s0 = cleanStrokes(raw.r3.strokes[0]);
        const s1 = cleanStrokes(raw.r3.strokes[1]);
        f.r3.strokes = [s0.length ? s0 : presetFishStrokes(), s1.length ? s1 : presetCatStrokes()];
      }
      if (Array.isArray(raw.r3.done)) f.r3.done = [0, 1].map((i) => raw.r3.done[i] === true);
    }
    return f;
  }

  function drawCanvas(canvas, strokes, guideType) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 280, 280);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 280, 280);
    if (guideType) {
      ctx.save();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      if (guideType === 'sun') {
        ctx.beginPath(); ctx.arc(140, 140, 48, 0, Math.PI * 2); ctx.stroke();
        [[140, 44, 140, 74], [140, 206, 140, 236], [44, 140, 74, 140], [206, 140, 236, 140],
         [74, 74, 96, 96], [184, 184, 206, 206], [206, 74, 184, 96], [96, 184, 74, 206]].forEach(([a, b, c, d]) => {
          ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
        });
      } else if (guideType === 'house') {
        ctx.beginPath(); ctx.moveTo(60, 130); ctx.lineTo(140, 50); ctx.lineTo(220, 130); ctx.closePath(); ctx.stroke();
        ctx.strokeRect(78, 130, 124, 98);
      } else if (guideType === 'fish') {
        ctx.beginPath(); ctx.moveTo(205, 140); ctx.lineTo(252, 102); ctx.lineTo(252, 178); ctx.closePath(); ctx.stroke();
      } else if (guideType === 'cat') {
        ctx.beginPath(); ctx.moveTo(84, 114); ctx.lineTo(74, 52); ctx.lineTo(118, 92); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(196, 114); ctx.lineTo(206, 52); ctx.lineTo(162, 92); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.strokeStyle = '#134e4a';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokes) {
      if (!s.length) continue;
      ctx.beginPath();
      ctx.moveTo(s[0][0], s[0][1]);
      for (let i = 1; i < s.length; i += 1) ctx.lineTo(s[i][0], s[i][1]);
      if (s.length === 1) ctx.lineTo(s[0][0] + 0.5, s[0][1] + 0.5);
      ctx.stroke();
    }
  }

  function renderBarsHtml(result, esc) {
    return '<div class="dg-bars">' + result.scores.map((s, i) =>
      '<div class="dg-bar-row' + (i === 0 ? ' top' : '') + '">'
      + '<div class="dg-bar-head"><span>' + esc(s.label) + '</span><span>' + s.pct + '%</span></div>'
      + '<div class="dg-bar-track"><div class="dg-bar-fill" style="width:' + s.pct + '%"></div></div>'
      + '</div>'
    ).join('') + '</div><p style="font-size:13px;color:var(--muted);margin-top:10px">' + esc(result.reason) + '</p>';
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
      const getStrokes = () => state.scene === 0 ? state.r1.strokes : state.scene === 1 ? state.r2.strokes : state.r3.strokes[state.r3.idx];
      const ctxMode = state.scene === 2 ? (state.r3.idx === 0 ? 'fish' : 'cat') : null;
      const result = classify(getStrokes(), ctxMode);
      const top = result.scores[0];

      const headerSpeech = state.scene === 0
        ? (state.solved[0] ? '我猜中啦！你画的正是「☀️ 大太阳」！点“去下一关”看看机器眼睛怎么看画！' : '在左侧画布里画一个圆圈和四周阳光射线，看看我能不能一眼认出来！')
        : state.scene === 1
          ? '先画（或点一键示范）一栋「小房子」，再切换【机器像素眼】拖动 4×4 ↔ 8×8，观察数字矩阵变化！'
          : (state.r3.idx === 0
            ? '哎呀，这条没尾巴的椭圆鱼被认成树叶了！帮它加上右边的三角形鱼尾巴吧！'
            : '这个圆脸被当成了气球！在头顶左右两边画上两只尖尖的猫耳朵救救它吧！');

      let extraPanel = '';
      if (state.scene === 0) {
        extraPanel = '<div class="dg-tools">'
          + '<button type="button" id="dg-guide" data-fid="dg-guide" aria-pressed="' + state.r1.guide + '">' + (state.r1.guide ? '隐藏描红线' : '显示淡色描红') + '</button>'
          + '<button type="button" id="dg-kbd" data-fid="dg-kbd" aria-pressed="' + state.r1.kbdMode + '">' + (state.r1.kbdMode ? '切换手绘板' : '⌨️ 格子键盘画') + '</button>'
          + '<button type="button" id="dg-clear" data-fid="dg-clear">🗑 清空画布</button>'
          + '<button type="button" id="dg-demo" data-fid="dg-demo">✨ 示范太阳</button>'
          + '</div>';
      } else if (state.scene === 1) {
        extraPanel = '<div class="dg-tools">'
          + '<button type="button" id="dg-eye" data-fid="dg-eye" aria-pressed="' + state.r2.pixelView + '">' + (state.r2.pixelView ? '🤖 机器像素眼（开）' : '👁️ 人类原图视角') + '</button>'
          + [4, 8, 12].map((n) => '<button type="button" data-fid="res-' + n + '" data-res="' + n + '" aria-pressed="' + (state.r2.res === n) + '">' + n + '×' + n + '</button>').join('')
          + '<button type="button" id="dg-demo-house" data-fid="dg-demo-house">🏠 一键描房子</button>'
          + '<button type="button" id="dg-clear" data-fid="dg-clear">🗑 清空</button>'
          + '</div>';
      } else {
        extraPanel = '<div class="dg-case-tabs">'
          + '<button type="button" data-fid="c3-0" data-c3="0" aria-pressed="' + (state.r3.idx === 0) + '">' + (state.r3.done[0] ? '✓ ' : '') + '画作 1：树叶变小鱼</button>'
          + '<button type="button" data-fid="c3-1" data-c3="1" aria-pressed="' + (state.r3.idx === 1) + '">' + (state.r3.done[1] ? '✓ ' : '') + '画作 2：气球变小猫</button>'
          + '</div>'
          + '<div class="dg-tools">'
          + '<button type="button" id="dg-undo" data-fid="dg-undo">↶ 撤回最后一笔</button>'
          + '<button type="button" id="dg-reset-doodle" data-fid="dg-reset-doodle">重置原半成品</button>'
          + '</div>';
      }

      const showPixels = state.scene === 1 && state.r2.pixelView;
      const showKbdGrid = state.scene === 0 && state.r1.kbdMode;
      const pxRes = state.r2.res;
      const pxGrid = showPixels ? rasterize(state.r2.strokes, pxRes) : [];
      const kbdGrid = showKbdGrid ? rasterize(state.r1.strokes, 8) : [];

      board.innerHTML = '<div class="mascot-row">' + painterSvg(state.solved[state.scene] ? 'happy' : 'idle')
        + '<div class="speech-bubble"><strong>画笔小博：</strong>' + ui.esc(headerSpeech) + '</div></div>'
        + (state.scene === 2 ? '' : '')
        + '<div class="dg-grid"><div class="panel">'
        + (showKbdGrid
          ? '<p style="font-size:13px;color:var(--muted);text-align:center">用键盘 Tab 和空格在 8×8 格子点出图案：</p>'
            + '<div class="dg-kbd-grid">' + kbdGrid.map((v, i) => '<button type="button" class="dg-kbd-cell' + (v ? ' on' : '') + '" data-fid="kc-' + i + '" data-kc="' + i + '" aria-label="第 ' + (Math.floor(i / 8) + 1) + ' 行第 ' + ((i % 8) + 1) + ' 列，' + (v ? '有笔画' : '空白') + '" aria-pressed="' + Boolean(v) + '"></button>').join('') + '</div>'
          : '<div class="dg-stage">'
            + '<canvas id="dg-canvas" class="dg-canvas" width="280" height="280" aria-label="涂鸦画板"></canvas>'
            + (showPixels
              ? '<div class="dg-pixel-overlay" style="grid-template-columns:repeat(' + pxRes + ',minmax(0,1fr))">'
                + pxGrid.map((v) => '<div class="dg-pix" style="background:' + (v ? '#0f766e' : '#f0fdfa') + ';color:' + (v ? '#fff' : '#64748b') + '">' + v + '</div>').join('')
                + '</div>'
              : '')
            + '</div>')
        + extraPanel + '</div>'
        + '<div class="panel"><h3>小 AI 实时猜猜榜</h3><div id="dg-bars-host">' + renderBarsHtml(result, ui.esc) + '</div>'
        + (state.scene === 1
          ? '<p style="font-size:13px;color:var(--muted);margin-top:12px">已观察分辨率：' + state.r2.seenRes.map((n) => n + '×' + n).join('、') + '（试试切换 4×4 和 8×8）</p>'
          : '')
        + '<div class="cluster" style="margin-top:14px"><button type="button" id="dg-check" class="primary" data-fid="dg-check">🔍 锁定本关结果</button></div>'
        + '</div></div>';

      const canvas = document.getElementById('dg-canvas');
      if (canvas) {
        const guide = state.scene === 0 && state.r1.guide ? 'sun' : state.scene === 1 ? 'house' : state.r3.idx === 0 ? 'fish' : 'cat';
        drawCanvas(canvas, getStrokes(), guide);
        if (!showPixels) {
          let drawing = false;
          let activeStroke = null;
          const pt = (ev) => {
            const r = canvas.getBoundingClientRect();
            return [Math.round(((ev.clientX - r.left) / r.width) * 280), Math.round(((ev.clientY - r.top) / r.height) * 280)];
          };
          canvas.onpointerdown = (ev) => {
            ev.preventDefault();
            canvas.setPointerCapture(ev.pointerId);
            drawing = true;
            activeStroke = [pt(ev)];
            getStrokes().push(activeStroke);
            drawCanvas(canvas, getStrokes(), guide);
          };
          canvas.onpointermove = (ev) => {
            if (!drawing || !activeStroke) return;
            const p = pt(ev);
            const last = activeStroke[activeStroke.length - 1];
            if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 4) {
              activeStroke.push(p);
              drawCanvas(canvas, getStrokes(), guide);
            }
          };
          const finishStroke = () => {
            if (!drawing) return;
            drawing = false;
            activeStroke = null;
            Sfx.pop();
            const nextRes = classify(getStrokes(), ctxMode);
            const host = document.getElementById('dg-bars-host');
            if (host) host.innerHTML = renderBarsHtml(nextRes, ui.esc);
            ui.saveAndReport();
          };
          canvas.onpointerup = finishStroke;
          canvas.onpointercancel = finishStroke;
        }
      }

      board.querySelectorAll('[data-kc]').forEach((b) => {
        b.onclick = () => {
          Sfx.pop();
          const idx = Number(b.dataset.kc);
          const gx = idx % 8;
          const gy = Math.floor(idx / 8);
          const cx = Math.round((gx + 0.5) * 35);
          const cy = Math.round((gy + 0.5) * 35);
          state.r1.strokes.push([[cx - 10, cy - 10], [cx + 10, cy + 10]]);
          ui.saveAndReport();
          ui.rerender();
        };
      });

      const guideBtn = document.getElementById('dg-guide');
      if (guideBtn) guideBtn.onclick = () => { Sfx.pop(); state.r1.guide = !state.r1.guide; ui.rerender(); };
      const kbdBtn = document.getElementById('dg-kbd');
      if (kbdBtn) kbdBtn.onclick = () => { Sfx.pop(); state.r1.kbdMode = !state.r1.kbdMode; ui.rerender(); };
      const demoBtn = document.getElementById('dg-demo');
      if (demoBtn) demoBtn.onclick = () => { Sfx.pop(); state.r1.strokes = templateSunStrokes(); ui.saveAndReport(); ui.rerender(); };
      const demoHouse = document.getElementById('dg-demo-house');
      if (demoHouse) demoHouse.onclick = () => { Sfx.pop(); state.r2.strokes = templateHouseStrokes(); ui.saveAndReport(); ui.rerender(); };
      const clearBtn = document.getElementById('dg-clear');
      if (clearBtn) clearBtn.onclick = () => {
        Sfx.pop();
        if (state.scene === 0) state.r1.strokes = [];
        else state.r2.strokes = [];
        ui.setFeedback('');
        ui.saveAndReport();
        ui.rerender();
      };
      const eyeBtn = document.getElementById('dg-eye');
      if (eyeBtn) eyeBtn.onclick = () => {
        Sfx.pop();
        state.r2.pixelView = !state.r2.pixelView;
        if (state.r2.pixelView && !state.r2.seenRes.includes(state.r2.res)) state.r2.seenRes.push(state.r2.res);
        ui.saveAndReport();
        ui.rerender();
      };
      board.querySelectorAll('[data-res]').forEach((b) => {
        b.onclick = () => {
          Sfx.pop();
          const n = Number(b.dataset.res);
          state.r2.res = n;
          state.r2.pixelView = true;
          if (!state.r2.seenRes.includes(n)) state.r2.seenRes.push(n);
          ui.saveAndReport();
          ui.rerender();
        };
      });
      board.querySelectorAll('[data-c3]').forEach((b) => {
        b.onclick = () => { Sfx.pop(); state.r3.idx = Number(b.dataset.c3); ui.setFeedback(''); ui.rerender(); };
      });
      const undoBtn = document.getElementById('dg-undo');
      if (undoBtn) undoBtn.onclick = () => {
        Sfx.pop();
        const minLen = state.r3.idx === 0 ? 1 : 3;
        if (state.r3.strokes[state.r3.idx].length > minLen) state.r3.strokes[state.r3.idx].pop();
        ui.saveAndReport();
        ui.rerender();
      };
      const resetDoodleBtn = document.getElementById('dg-reset-doodle');
      if (resetDoodleBtn) resetDoodleBtn.onclick = () => {
        Sfx.pop();
        state.r3.strokes[state.r3.idx] = state.r3.idx === 0 ? presetFishStrokes() : presetCatStrokes();
        ui.saveAndReport();
        ui.rerender();
      };

      document.getElementById('dg-check').onclick = () => {
        const res = classify(getStrokes(), ctxMode);
        const lead = res.scores[0];
        if (state.scene === 0) {
          if (lead.id === 'sun' && lead.pct >= 40) {
            ui.markSolved(0, '小 AI 成功认出了你的「☀️ 大太阳」！圆心加光芒的特征抓得真准！');
          } else {
            Sfx.bad();
            ui.setFeedback('还差一点点：试着画一个中间的圆圈，并在周围加上放射状太阳光线（或点“示范太阳”观察）！', 'bad');
          }
        } else if (state.scene === 1) {
          const sawCoarse = state.r2.seenRes.includes(4);
          const sawFine = state.r2.seenRes.some((n) => n >= 8);
          if (!sawCoarse || !sawFine) {
            ui.setFeedback('请先点击切换「4×4」和「8×8」（或 12×12），对比一下粗细像素眼的差别！');
          } else if (lead.id === 'house' && lead.pct >= 35) {
            ui.markSolved(1, '太棒了！你既画出了小房子，又对比出 8×8 比 4×4 保留了更多细节！');
          } else {
            Sfx.bad();
            ui.setFeedback('画布里还不够像小房子哦，加上三角形屋顶和方正墙壁（或点“一键描房子”）再检查！', 'bad');
          }
        } else {
          const wantId = state.r3.idx === 0 ? 'fish' : 'cat';
          if (lead.id === wantId && lead.pct >= 65) {
            state.r3.done[state.r3.idx] = true;
            if (state.r3.done.every(Boolean)) {
              ui.markSolved(2, '两幅迷惑涂鸦都被你用关键笔画救回来啦！小 AI 分清了鱼和树叶、猫和气球！');
            } else {
              Sfx.good();
              const nextI = state.r3.idx === 0 ? 1 : 0;
              ui.setFeedback('太神了！现在点上方「画作 ' + (nextI + 1) + '」救回另一张图吧！', 'good');
              ui.saveAndReport();
              ui.rerender();
            }
          } else {
            Sfx.bad();
            ui.setFeedback(state.r3.idx === 0 ? '鱼尾巴还不够明显，在椭圆右侧画一个大三角尾巴吧！' : '猫耳朵还没出现哦，在圆圆脑袋的左上和右上各加一只尖耳朵吧！', 'bad');
          }
        }
      };
    },
  });
})();
"""


def build_doodle_guess(activity: dict) -> tuple[dict, str, str, dict]:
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
        subtitle="手绘涂鸦让小 AI 实时猜画，再用像素放大镜看看机器眼里的数字方格！",
        extra_css=EXTRA_CSS,
        takeaways=[
            ("① 画画变成小方格", "图画在电脑里会切成一行行像素，格子越细，细节越清楚。"),
            ("② 机器靠关键特征认图", "认太阳看圆和光芒，认小猫看尖耳朵，特征明显就猜得准。"),
            ("③ 缺了特征容易认错", "当两样东西长得像、关键笔画又缺失时，AI 就会分不清。"),
        ],
        game_script=GAME_JS,
        theme_vars={
            "--accent": "#0f766e",
            "--accent-dark": "#0a5852",
            "--soft": "#e3f7f4",
            "--paper": "#f7fcfb",
            "--line": "#c7e4df",
        },
    )
    item = {
        "folder": f"packages/{KEY}",
        "course_slug": "ai-literacy-k12",
        "chapter_slug": activity["chapter"],
        "stage": "PRIMARY_LOWER",
    }
    return manifest, html_doc, COVER_SVG, item
