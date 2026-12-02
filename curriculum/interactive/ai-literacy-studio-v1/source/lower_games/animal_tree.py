"""Game 4: 动物猜猜树：3 步锁定小伙伴 (game-lower-sound-sample, ch-03-lower)."""

from __future__ import annotations

from .shared import build_html_document, build_manifest

KEY = "game-lower-sound-sample"
TITLE = "动物猜猜树：3 步锁定小伙伴"
SUMMARY = "在森林卡片里默选动物回答 AI 的“是/否”提问，再亲自当出题官搭出一棵会认新朋友的决策树。"
KNOWLEDGE = ["特征提问", "决策树", "分类逻辑"]

SCENES = [
    {"id": "step-1", "title": "第 1 关 · 森林猜猜猜", "summary": "在心里默选一只动物（或点随机选），回答 3 个问题，看 AI 如何排除一半又一半！"},
    {"id": "step-2", "title": "第 2 关 · 我当小出题官", "summary": "帮决策树挑出“一刀分成两半”的好问题，把 4 只动物分得明明白白。"},
    {"id": "step-3", "title": "第 3 关 · 来了新朋友", "summary": "小企鹅加入森林后，旧树居然把它认成了鸭子！给决策树添一条新分枝救场吧！"},
    {"id": "step-4", "title": "发现徽章", "summary": "好问题能把候选范围快速劈成两半；遇到新成员时，要给树添上区分它俩的新特征。"},
]

COVER_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" role="img" aria-label="动物猜猜树：3 步锁定小伙伴">
  <rect width="640" height="360" fill="#eef9eb"/>
  <circle cx="538" cy="76" r="82" fill="#d7f0cf"/>
  <circle cx="96" cy="296" r="64" fill="#e0f4da"/>
  <text x="36" y="48" font-size="16" font-weight="700" fill="#3f7a38" font-family="sans-serif">霜铃 · 小学低段 · 人工智能通识</text>
  <text x="36" y="102" font-size="30" font-weight="700" fill="#1e3a1e" font-family="sans-serif">动物猜猜树</text>
  <text x="36" y="140" font-size="20" font-weight="600" fill="#3f7a38" font-family="sans-serif">3 步锁定小伙伴 · 决策树小侦探</text>
  <g transform="translate(46 170)">
    <rect x="78" y="0" width="118" height="34" rx="12" fill="#fff" stroke="#3f7a38" stroke-width="2.5"/>
    <text x="137" y="22" text-anchor="middle" font-size="13" font-weight="700" fill="#1e3a1e" font-family="sans-serif">生活在水里吗？</text>
    <path d="M110 34 62 66M164 34l48 32" stroke="#3f7a38" stroke-width="3" stroke-linecap="round"/>
    <rect x="6" y="66" width="112" height="34" rx="12" fill="#dcfce7" stroke="#16a34a" stroke-width="2.5"/>
    <text x="62" y="88" text-anchor="middle" font-size="13" font-weight="700" fill="#14532d" font-family="sans-serif">是 → 有羽毛吗？</text>
    <rect x="156" y="66" width="112" height="34" rx="12" fill="#ffedd5" stroke="#ea580c" stroke-width="2.5"/>
    <text x="212" y="88" text-anchor="middle" font-size="13" font-weight="700" fill="#9a3412" font-family="sans-serif">否 → 会飞吗？</text>
  </g>
  <g transform="translate(392 152)">
    <rect x="0" y="0" width="90" height="90" rx="22" fill="#fff" stroke="#3f7a38" stroke-width="3"/>
    <circle cx="45" cy="48" r="24" fill="#fff" stroke="#1e293b" stroke-width="3"/>
    <circle cx="29" cy="28" r="8" fill="#1e293b"/><circle cx="61" cy="28" r="8" fill="#1e293b"/>
    <circle cx="37" cy="45" r="5" fill="#1e293b"/><circle cx="53" cy="45" r="5" fill="#1e293b"/>
    <circle cx="45" cy="54" r="3.5" fill="#1e293b"/>
    <rect x="108" y="22" width="90" height="90" rx="22" fill="#fff" stroke="#0284c7" stroke-width="3"/>
    <ellipse cx="153" cy="68" rx="24" ry="16" fill="#fb923c" stroke="#c2410c" stroke-width="2.5"/>
    <path d="M175 68l14-10v20z" fill="#fb923c" stroke="#c2410c" stroke-width="2"/>
    <circle cx="141" cy="64" r="3" fill="#1e293b"/>
  </g>
  <text x="36" y="328" font-size="15" font-weight="600" fill="#2f5c2a" font-family="sans-serif">趣味练习 · 是非提问与决策树建枝</text>
</svg>"""

EXTRA_CSS = """
.at-grid { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 16px; }
.at-animals {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.at-card {
  background: #fff;
  border: 2px solid var(--line);
  border-radius: 14px;
  padding: 8px 6px;
  text-align: center;
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.at-card svg { width: 50px; height: 50px; margin: 0 auto 2px; }
.at-card strong { display: block; font-size: 13px; }
.at-card.dim { opacity: 0.28; background: #eef2f1; }
.at-card.picked { border-color: #d97706; background: #fffbeb; }
.at-card.winner { border-color: var(--good); background: var(--good-bg); }
.at-qbox {
  background: #fff;
  border: 2px solid var(--accent);
  border-radius: 16px;
  padding: 16px;
  text-align: center;
  margin-top: 12px;
}
.at-qbox h3 { font-size: 19px; margin: 6px 0 12px; }
.at-tree {
  display: grid;
  gap: 8px;
  margin-top: 10px;
}
.at-step {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #fff;
  border: 2px solid var(--line);
  font-size: 13px;
}
.at-tag {
  padding: 3px 10px;
  border-radius: 999px;
  font-weight: 700;
  white-space: nowrap;
}
.at-tag.yes { background: var(--good-bg); color: var(--good); }
.at-tag.no { background: var(--bad-bg); color: var(--bad); }
.at-q-list { display: grid; gap: 8px; margin-top: 10px; }
@media (max-width: 740px) {
  .at-grid { grid-template-columns: minmax(0, 1fr); }
  .at-animals { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (prefers-reduced-motion: reduce) {
  .at-card { transition: none; }
}
"""

GAME_JS = """
(() => {
  'use strict';
  const SCENES = [
    { id: 'step-1', title: '第 1 关 · 森林猜猜猜', summary: '在 8 只小动物里选一只记在心里，回答「是」或「不是」，看 AI 用 3 步锁定它！' },
    { id: 'step-2', title: '第 2 关 · 我当小出题官', summary: '挑出“最公平、能劈成两半”的问题，把 4 只动物分成两队再分清！' },
    { id: 'step-3', title: '第 3 关 · 来了新朋友', summary: '新朋友「企鹅」被旧树误认成了鸭子！给分支添一条新问题，把它们分开吧！' },
    { id: 'step-4', title: '发现徽章', summary: '决策树每问一个好问题就缩小一半范围；新伙伴出现时要补充新特征分枝。' },
  ];

  const TREE = {
    q: '它主要生活在水里（或离不开水）吗？',
    yes: {
      q: '它是用肺呼吸且身上没有羽毛的动物吗？',
      yes: {
        q: '它身手矫健、经常跃出水面表演吗？',
        yes: { leaf: 'dolphin', name: '小海豚', desc: '聪明又爱跳跃的海洋哺乳动物！' },
        no: { leaf: 'hippo', name: '大河马', desc: '喜欢泡在河水里乘凉的大家伙！' },
      },
      no: {
        q: '它长着羽毛、会“嘎嘎”叫吗？',
        yes: { leaf: 'duck', name: '小黄鸭', desc: '爱在水面划水嘎嘎叫的小鸭子！' },
        no: { leaf: 'fish', name: '小金鱼', desc: '用鳃呼吸、摆尾巴游来游去的小鱼！' },
      },
    },
    no: {
      q: '它长着翅膀、能在天空中飞翔吗？',
      yes: {
        q: '它全身长满羽毛、白天在高空飞吗？',
        yes: { leaf: 'eagle', name: '小老鹰', desc: '视力超级敏锐的空中勇士！' },
        no: { leaf: 'bat', name: '小蝙蝠', desc: '靠超声波在夜晚飞翔的哺乳动物！' },
      },
      no: {
        q: '它的鼻子特别长、耳朵像大扇子吗？',
        yes: { leaf: 'elephant', name: '小大象', desc: '长鼻子能卷树叶吃的小象！' },
        no: { leaf: 'cat', name: '小花猫', desc: '长着尖耳朵和胡须的陆地小伙伴！' },
      },
    },
  };

  const ANIMALS = [
    { id: 'dolphin', name: '小海豚', color: '#38bdf8' },
    { id: 'hippo', name: '大河马', color: '#a78bfa' },
    { id: 'duck', name: '小黄鸭', color: '#facc15' },
    { id: 'fish', name: '小金鱼', color: '#fb923c' },
    { id: 'eagle', name: '小老鹰', color: '#92400e' },
    { id: 'bat', name: '小蝙蝠', color: '#475569' },
    { id: 'elephant', name: '小大象', color: '#94a3b8' },
    { id: 'cat', name: '小花猫', color: '#f472b6' },
    { id: 'penguin', name: '小企鹅', color: '#1e293b' },
  ];

  function animalSvg(id) {
    const map = {
      dolphin: '<path d="M12 40c10-20 34-20 40-4-10 4-16 8-22 14l-6-4-12-6Z" fill="#38bdf8" stroke="#0369a1" stroke-width="2.5"/><circle cx="38" cy="27" r="2.5" fill="#0f172a"/>',
      hippo: '<rect x="14" y="20" width="36" height="28" rx="14" fill="#c4b5fd" stroke="#5b21b6" stroke-width="2.5"/><circle cx="25" cy="28" r="3" fill="#1e293b"/><circle cx="39" cy="28" r="3" fill="#1e293b"/><circle cx="27" cy="40" r="2.5" fill="#6d28d9"/><circle cx="37" cy="40" r="2.5" fill="#6d28d9"/>',
      duck: '<circle cx="30" cy="34" r="15" fill="#fde047" stroke="#a16207" stroke-width="2.5"/><path d="M44 33h10l-8 6z" fill="#f97316"/><circle cx="35" cy="29" r="3" fill="#1e293b"/>',
      fish: '<ellipse cx="28" cy="32" rx="16" ry="12" fill="#fb923c" stroke="#c2410c" stroke-width="2.5"/><path d="M43 32l11-9v18z" fill="#fb923c" stroke="#c2410c" stroke-width="2"/><circle cx="21" cy="29" r="2.5" fill="#1e293b"/>',
      eagle: '<path d="M10 26l22 8 22-8-14 18-8 8-8-8z" fill="#b45309" stroke="#78350f" stroke-width="2.5"/><path d="M30 28l4 4-4 4z" fill="#facc15"/>',
      bat: '<path d="M8 28c8-10 16-4 24 4 8-8 16-14 24-4-6 12-16 14-24 10-8 4-18 2-24-10Z" fill="#475569" stroke="#1e293b" stroke-width="2.5"/><circle cx="28" cy="31" r="2" fill="#fff"/><circle cx="36" cy="31" r="2" fill="#fff"/>',
      elephant: '<circle cx="32" cy="32" r="16" fill="#cbd5e1" stroke="#475569" stroke-width="2.5"/><ellipse cx="14" cy="32" rx="7" ry="12" fill="#cbd5e1" stroke="#475569" stroke-width="2"/><ellipse cx="50" cy="32" rx="7" ry="12" fill="#cbd5e1" stroke="#475569" stroke-width="2"/><path d="M32 36v14q6 2 8-4" fill="none" stroke="#475569" stroke-width="4" stroke-linecap="round"/><circle cx="27" cy="29" r="2.5" fill="#1e293b"/><circle cx="37" cy="29" r="2.5" fill="#1e293b"/>',
      cat: '<path d="M18 26l-3-12 11 8M46 26l3-12-11 8" fill="#fbcfe8" stroke="#be185d" stroke-width="2.5"/><circle cx="32" cy="36" r="15" fill="#fbcfe8" stroke="#be185d" stroke-width="2.5"/><circle cx="26" cy="34" r="2.5" fill="#1e293b"/><circle cx="38" cy="34" r="2.5" fill="#1e293b"/><path d="M29 40q3 3 6 0" fill="none" stroke="#be185d" stroke-width="2"/>',
      penguin: '<ellipse cx="32" cy="34" rx="15" ry="19" fill="#1e293b"/><ellipse cx="32" cy="37" rx="10" ry="13" fill="#fff"/><path d="M28 28l4 4 4-4z" fill="#f97316"/><circle cx="27" cy="24" r="2.5" fill="#fff"/><circle cx="37" cy="24" r="2.5" fill="#fff"/>',
    };
    return '<svg viewBox="0 0 64 64" aria-hidden="true">' + (map[id] || '') + '</svg>';
  }

  function scoutSvg(happy) {
    return '<svg class="mascot-svg" viewBox="0 0 92 92" role="img" aria-label="侦探小助手探探">'
      + '<circle cx="46" cy="46" r="42" fill="#dcfce7"/>'
      + '<rect x="20" y="24" width="52" height="46" rx="18" fill="#fff" stroke="#3f7a38" stroke-width="3"/>'
      + '<circle cx="36" cy="44" r="7" fill="#eef9eb" stroke="#3f7a38" stroke-width="2.5"/>'
      + '<circle cx="56" cy="44" r="7" fill="#eef9eb" stroke="#3f7a38" stroke-width="2.5"/>'
      + '<circle cx="36" cy="44" r="2.8" fill="#1e3a1e"/><circle cx="56" cy="44" r="2.8" fill="#1e3a1e"/>'
      + (happy
        ? '<path d="M36 58q10 8 20 0" fill="none" stroke="#3f7a38" stroke-width="3" stroke-linecap="round"/>'
        : '<path d="M38 59h16" fill="none" stroke="#3f7a38" stroke-width="3" stroke-linecap="round"/>')
      + '</svg>';
  }

  function collectLeaves(node) {
    if (node.leaf) return [node.leaf];
    return [...collectLeaves(node.yes), ...collectLeaves(node.no)];
  }

  function walkNode(path) {
    let cur = TREE;
    for (const ans of path) cur = ans ? cur.yes : cur.no;
    return cur;
  }

  function freshState() {
    return {
      version: 1,
      key: window.GAME_META.key,
      scene: 0,
      solved: [false, false, false],
      r1: { path: [], secret: '' },
      r2: { q1: '', qWater: '', qLand: '' },
      r3: { sawBug: false, fixQ: '', retested: false },
    };
  }

  function cleanState(raw) {
    const f = freshState();
    if (!raw || raw.version !== 1 || raw.key !== window.GAME_META.key) return f;
    if (Number.isInteger(raw.scene) && raw.scene >= 0 && raw.scene <= 3) f.scene = raw.scene;
    if (Array.isArray(raw.solved)) f.solved = [0, 1, 2].map((i) => raw.solved[i] === true);
    if (raw.r1 && typeof raw.r1 === 'object') {
      if (Array.isArray(raw.r1.path)) f.r1.path = raw.r1.path.filter((x) => typeof x === 'boolean').slice(0, 3);
      if (typeof raw.r1.secret === 'string') f.r1.secret = raw.r1.secret;
    }
    if (raw.r2 && typeof raw.r2 === 'object') {
      f.r2.q1 = typeof raw.r2.q1 === 'string' ? raw.r2.q1 : '';
      f.r2.qWater = typeof raw.r2.qWater === 'string' ? raw.r2.qWater : '';
      f.r2.qLand = typeof raw.r2.qLand === 'string' ? raw.r2.qLand : '';
    }
    if (raw.r3 && typeof raw.r3 === 'object') {
      f.r3.sawBug = raw.r3.sawBug === true;
      f.r3.fixQ = typeof raw.r3.fixQ === 'string' ? raw.r3.fixQ : '';
      f.r3.retested = raw.r3.retested === true;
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
        const node = walkNode(state.r1.path);
        const remaining = new Set(collectLeaves(node));
        let traceNode = TREE;
        const logs = state.r1.path.map((ans) => {
          const row = { q: traceNode.q, ans };
          traceNode = ans ? traceNode.yes : traceNode.no;
          return row;
        });

        board.innerHTML = '<div class="mascot-row">' + scoutSvg(Boolean(node.leaf))
          + '<div class="speech-bubble"><strong>探探：</strong>在心里选一只小伙伴（也可以点「帮我记一只」做标记），再回答我的问题，看看 3 步怎么把它抓出来！</div></div>'
          + '<div class="at-grid">'
          + '<div class="panel"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px">'
          + '<h3>森林动物池（剩 ' + remaining.size + ' 只）</h3>'
          + '<button type="button" id="r1-rand" data-fid="r1-rand">🎲 帮我抽一只</button></div>'
          + '<div class="at-animals" style="margin-top:10px">'
          + ANIMALS.slice(0, 8).map((a) =>
            '<button type="button" class="at-card' + (remaining.has(a.id) ? '' : ' dim') + (state.r1.secret === a.id ? ' picked' : '') + (node.leaf === a.id ? ' winner' : '') + '" data-fid="pick-' + a.id + '" data-pick="' + a.id + '">'
            + animalSvg(a.id) + '<strong>' + ui.esc(a.name) + '</strong>'
            + (state.r1.secret === a.id ? '<small>已记住</small>' : '') + '</button>'
          ).join('')
          + '</div>'
          + '<div class="at-qbox">'
          + (node.leaf
            ? '<span class="pill">🎉 第 ' + state.r1.path.length + ' 步锁定！</span>'
              + '<h3>你心里想的一定是：【' + ui.esc(node.name) + '】！</h3>'
              + '<p style="font-size:14px;color:var(--muted)">' + ui.esc(node.desc) + '</p>'
              + '<div class="cluster" style="justify-content:center;margin-top:12px"><button type="button" id="r1-again" data-fid="r1-again">再猜另一只动物</button></div>'
            : '<span class="pill">第 ' + (state.r1.path.length + 1) + ' 问</span>'
              + '<h3>' + ui.esc(node.q) + '</h3>'
              + '<div class="cluster" style="justify-content:center">'
              + '<button type="button" id="r1-yes" class="primary" data-fid="r1-yes">是 (Yes)</button>'
              + '<button type="button" id="r1-no" data-fid="r1-no">不是 (No)</button>'
              + '</div>')
          + '</div></div>'
          + '<div class="panel"><h3>决策树推理轨迹</h3><div class="at-tree">'
          + (logs.length
            ? logs.map((l, i) =>
              '<div class="at-step"><span>Q' + (i + 1) + '. ' + ui.esc(l.q) + '</span>'
              + '<span class="at-tag ' + (l.ans ? 'yes' : 'no') + '">' + (l.ans ? '是' : '不是') + '</span></div>'
            ).join('')
            : '<p style="font-size:13px;color:var(--muted)">还没开始提问，快点击左下角的「是」或「不是」吧！</p>')
          + '</div></div></div>';

        board.querySelectorAll('[data-pick]').forEach((b) => {
          b.onclick = () => {
            Sfx.pop();
            state.r1.secret = state.r1.secret === b.dataset.pick ? '' : b.dataset.pick;
            ui.rerender();
          };
        });
        document.getElementById('r1-rand').onclick = () => {
          Sfx.pop();
          const list = ANIMALS.slice(0, 8);
          state.r1.secret = list[Math.floor(Math.random() * list.length)].id;
          state.r1.path = [];
          ui.setFeedback('已偷偷帮你记住一只小伙伴，快回答右边的问题看看 AI 能不能猜中！');
          ui.rerender();
        };
        const yesBtn = document.getElementById('r1-yes');
        const noBtn = document.getElementById('r1-no');
        const answer = (val) => {
          Sfx.pop();
          state.r1.path.push(val);
          const next = walkNode(state.r1.path);
          if (next.leaf) {
            ui.markSolved(0, '太神奇了！每个问题劈掉一半，3 步就在 8 只动物里锁定了「' + next.name + '」！');
          } else {
            ui.saveAndReport();
            ui.rerender();
          }
        };
        if (yesBtn) yesBtn.onclick = () => answer(true);
        if (noBtn) noBtn.onclick = () => answer(false);
        const againBtn = document.getElementById('r1-again');
        if (againBtn) againBtn.onclick = () => { Sfx.pop(); state.r1.path = []; ui.setFeedback(''); ui.rerender(); };
        return;
      }

      if (state.scene === 1) {
        const Q1_OPTS = [
          { id: 'water', text: '它主要生活在水里吗？（拆成 2 只 vs 2 只）', good: true },
          { id: 'nose', text: '它的鼻子特别长吗？（只能拆出 1 只 vs 3 只）', good: false },
          { id: 'purple', text: '它长着紫色翅膀吗？（全都不符合：0 只 vs 4 只）', good: false },
        ];
        const QW_OPTS = [
          { id: 'gill', text: '它用鳃呼吸、身体有鱼鳞吗？', good: true },
          { id: 'swim', text: '它会不会游泳？（海豚和金鱼都会，分不开！）', good: false },
        ];
        const QL_OPTS = [
          { id: 'trunk', text: '它长着长鼻子和扇子大耳朵吗？', good: true },
          { id: 'tail', text: '它长着尾巴吗？（大象和小猫都有尾巴！）', good: false },
        ];

        board.innerHTML = '<div class="mascot-row">' + scoutSvg(state.solved[1])
          + '<div class="speech-bubble"><strong>探探：</strong>场上只剩【🐬 海豚、🐠 金鱼、🐘 大象、🐱 小猫】！请当小出题官，选出能把它们一分为二的“好问题”！</div></div>'
          + '<div class="at-animals" style="margin-bottom:12px">'
          + ['dolphin', 'fish', 'elephant', 'cat'].map((id) => {
            const a = ANIMALS.find((x) => x.id === id);
            return '<div class="at-card">' + animalSvg(a.id) + '<strong>' + ui.esc(a.name) + '</strong></div>';
          }).join('')
          + '</div>'
          + '<div class="at-grid">'
          + '<div class="panel"><h3>第 1 步：选树根问题（4 → 2 + 2）</h3><div class="at-q-list">'
          + Q1_OPTS.map((o) => '<button type="button" data-fid="q1-' + o.id + '" data-q1="' + o.id + '" aria-pressed="' + (state.r2.q1 === o.id) + '">' + ui.esc(o.text) + '</button>').join('')
          + '</div></div>'
          + '<div class="panel"><h3>第 2 步：给两边各自选分枝问题</h3>'
          + '<p style="font-size:13px;font-weight:700;margin-top:8px">水里小队（海豚 / 金鱼）：</p><div class="at-q-list">'
          + QW_OPTS.map((o) => '<button type="button" data-fid="qw-' + o.id + '" data-qw="' + o.id + '" aria-pressed="' + (state.r2.qWater === o.id) + '">' + ui.esc(o.text) + '</button>').join('')
          + '</div>'
          + '<p style="font-size:13px;font-weight:700;margin-top:12px">陆地小队（大象 / 小猫）：</p><div class="at-q-list">'
          + QL_OPTS.map((o) => '<button type="button" data-fid="ql-' + o.id + '" data-ql="' + o.id + '" aria-pressed="' + (state.r2.qLand === o.id) + '">' + ui.esc(o.text) + '</button>').join('')
          + '</div>'
          + '<div class="cluster" style="margin-top:14px"><button type="button" id="r2-check" class="primary" data-fid="r2-check">🌳 检验这棵决策树</button></div>'
          + '</div></div>';

        board.querySelectorAll('[data-q1]').forEach((b) => { b.onclick = () => { Sfx.pop(); state.r2.q1 = b.dataset.q1; ui.rerender(); }; });
        board.querySelectorAll('[data-qw]').forEach((b) => { b.onclick = () => { Sfx.pop(); state.r2.qWater = b.dataset.qw; ui.rerender(); }; });
        board.querySelectorAll('[data-ql]').forEach((b) => { b.onclick = () => { Sfx.pop(); state.r2.qLand = b.dataset.ql; ui.rerender(); }; });
        document.getElementById('r2-check').onclick = () => {
          if (!state.r2.q1 || !state.r2.qWater || !state.r2.qLand) {
            ui.setFeedback('请把树根问题和左右两个分枝问题都选好！');
            return;
          }
          if (state.r2.q1 === 'water' && state.r2.qWater === 'gill' && state.r2.qLand === 'trunk') {
            ui.markSolved(1, '大出题官！“生活在水里吗”一刀劈成 2 vs 2，再用鳃和长鼻子就把 4 只全部分开啦！');
          } else {
            Sfx.bad();
            ui.setFeedback('提示：好问题能把动物分成数量接近的两组，不能用“大家都有/都没有”的特征哦！', 'bad');
          }
        };
        return;
      }

      const FIX_OPTS = [
        { id: 'antarctic', text: '它住在南极冰面、不会在天上飞吗？（是→企鹅，不是→小黄鸭）' },
        { id: 'water', text: '它喜欢玩水吗？（小鸭和企鹅都喜欢玩水，分不开！）' },
        { id: 'wings', text: '它长着翅膀吗？（小鸭和企鹅都有翅膀，分不开！）' },
      ];

      board.innerHTML = '<div class="mascot-row">' + scoutSvg(state.solved[2])
        + '<div class="speech-bubble"><strong>探探：</strong>森林里新来了一只 🐧 <strong>小企鹅</strong>（生活在水边、有羽毛、但不会飞）！先点「测试旧决策树」，看看会发生什么事？</div></div>'
        + '<div class="at-grid">'
        + '<div class="panel"><h3>1. 用旧决策树测试小企鹅</h3>'
        + '<div style="display:flex;align-items:center;gap:12px;margin:10px 0">'
        + '<div class="at-card" style="width:96px">' + animalSvg('penguin') + '<strong>小企鹅</strong></div>'
        + '<div style="font-size:13px"><div>Q1. 生活在水里？ → <strong>是</strong></div><div>Q2. 没有羽毛？ → <strong>不是</strong></div><div>Q3. 长着羽毛？ → <strong>是</strong></div></div></div>'
        + (state.r3.sawBug ? '<div class="at-step" style="background:var(--bad-bg);border-color:var(--bad-line)"><span>🤖 旧树误判结果：<strong>小黄鸭</strong>！（因为旧树没见过企鹅）</span></div>' : '')
        + '<div class="cluster" style="margin-top:10px"><button type="button" id="r3-bug" class="primary" data-fid="r3-bug">🧪 测试旧决策树</button></div>'
        + '</div>'
        + '<div class="panel"><h3>2. 给「小黄鸭 / 小企鹅」加新分枝</h3>'
        + '<div class="at-q-list">'
        + FIX_OPTS.map((o) => '<button type="button" data-fid="f3-' + o.id + '" data-f3="' + o.id + '" aria-pressed="' + (state.r3.fixQ === o.id) + '" ' + (state.r3.sawBug ? '' : 'disabled') + '>' + ui.esc(o.text) + '</button>').join('')
        + '</div>'
        + '<div class="cluster" style="margin-top:12px"><button type="button" id="r3-fix" class="primary" data-fid="r3-fix" ' + (state.r3.sawBug && state.r3.fixQ ? '' : 'disabled') + '>🌿 添枝并重测小企鹅</button></div>'
        + '</div></div>';

      document.getElementById('r3-bug').onclick = () => {
        state.r3.sawBug = true;
        Sfx.bad();
        ui.setFeedback('看！旧树把小企鹅猜成了小黄鸭！现在去右边给树添一个能区分它俩的新问题吧！', 'bad');
        ui.saveAndReport();
        ui.rerender();
      };
      board.querySelectorAll('[data-f3]').forEach((b) => {
        b.onclick = () => { Sfx.pop(); state.r3.fixQ = b.dataset.f3; ui.rerender(); };
      });
      document.getElementById('r3-fix').onclick = () => {
        if (state.r3.fixQ === 'antarctic') {
          state.r3.retested = true;
          ui.markSolved(2, '太棒啦！加上“住在南极、不会飞”的新分枝后，决策树立刻分清了小黄鸭和小企鹅！');
        } else {
          Sfx.bad();
          ui.setFeedback('小鸭和企鹅都有翅膀、也都会玩水，这个问题分不开它俩哦，换一个特征试试！', 'bad');
        }
      };
    },
  });
})();
"""


def build_animal_tree(activity: dict) -> tuple[dict, str, str, dict]:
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
        subtitle="和侦探小助手「探探」一起用“是/否”问题抓出隐藏动物，亲手搭出聪明决策树！",
        extra_css=EXTRA_CSS,
        takeaways=[
            ("① 好问题能把答案砍半", "每次提问分出数量接近的两队，3 步就能从 8 个选项里锁出唯一答案。"),
            ("② 选特征要挑“不同点”", "大家都有的特征分不出高低，必须选一个有、另一个没有的特征。"),
            ("③ 遇到新情况要升级树枝", "当 AI 没见过新成员时，人需要为它补充新的判断分枝。"),
        ],
        game_script=GAME_JS,
        theme_vars={
            "--accent": "#3f7a38",
            "--accent-dark": "#2b5926",
            "--soft": "#eaf6e7",
            "--paper": "#f7fbf6",
            "--line": "#cce3c6",
        },
    )
    item = {
        "folder": f"packages/{KEY}",
        "course_slug": "ai-literacy-k12",
        "chapter_slug": activity["chapter"],
        "stage": "PRIMARY_LOWER",
    }
    return manifest, html_doc, COVER_SVG, item
