"""Game 5: 隐私防御盾：守护我的小秘密 (game-lower-privacy-gate, ch-04-lower)."""

from __future__ import annotations

from .shared import build_html_document, build_manifest

KEY = "game-lower-privacy-gate"
TITLE = "隐私防御盾：守护我的小秘密"
SUMMARY = "守住对话安检门拦截敏感消息、给作文求助做安全打码脱敏，再翻小百科拆穿 AI 的胡说。"
KNOWLEDGE = ["个人信息", "隐私脱敏", "多源核实"]

SCENES = [
    {"id": "step-1", "title": "第 1 关 · 聊天安检门", "summary": "好奇小怪发来 6 句话，哪些可以安全聊天，哪些必须用防御盾挡住？"},
    {"id": "step-2", "title": "第 2 关 · 隐私打码笔", "summary": "这段发给 AI 的话泄露了 3 处秘密！点击敏感词块贴上安全化名再发送吧。"},
    {"id": "step-3", "title": "第 3 关 · 拆穿自信错话", "summary": "AI 说话很顺却可能说错！翻开「小百科」查证，找出说得不对的地方。"},
    {"id": "step-4", "title": "发现徽章", "summary": "不向陌生 AI 透露姓名、住址、电话、照片和密码；拿不准的答案先停一停再查证！"},
]

COVER_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" role="img" aria-label="隐私防御盾：守护我的小秘密">
  <rect width="640" height="360" fill="#eaf2ff"/>
  <circle cx="534" cy="76" r="82" fill="#d3e4ff"/>
  <circle cx="96" cy="298" r="64" fill="#dcebff"/>
  <text x="36" y="48" font-size="16" font-weight="700" fill="#1d4ed8" font-family="sans-serif">霜铃 · 小学低段 · 人工智能通识</text>
  <text x="36" y="102" font-size="30" font-weight="700" fill="#1e3a8a" font-family="sans-serif">隐私防御盾</text>
  <text x="36" y="140" font-size="20" font-weight="600" fill="#1d4ed8" font-family="sans-serif">守护我的小秘密 · 安全对话与核实</text>
  <g transform="translate(46 178)">
    <rect x="0" y="0" width="166" height="44" rx="14" fill="#fff" stroke="#16a34a" stroke-width="2.5"/>
    <text x="83" y="27" text-anchor="middle" font-size="14" font-weight="700" fill="#15803d" font-family="sans-serif">✓ 彩虹怎么形成？</text>
    <rect x="0" y="58" width="194" height="44" rx="14" fill="#fff1f2" stroke="#e11d48" stroke-width="2.5"/>
    <text x="97" y="85" text-anchor="middle" font-size="14" font-weight="700" fill="#be123c" font-family="sans-serif">🛡 拦截：住址和密码</text>
  </g>
  <g transform="translate(396 122)">
    <path d="M88 12 162 42v54c0 46-32 76-74 90-42-14-74-44-74-90V42Z" fill="#2563eb" stroke="#1e3a8a" stroke-width="4"/>
    <path d="M88 28 146 52v44c0 36-24 60-58 72-34-12-58-36-58-72V52Z" fill="#60a5fa"/>
    <rect x="64" y="86" width="48" height="36" rx="8" fill="#fff"/>
    <path d="M74 86V74a14 14 0 0 1 28 0v12" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
    <circle cx="88" cy="104" r="5" fill="#1e3a8a"/>
  </g>
  <text x="36" y="328" font-size="15" font-weight="600" fill="#1e40af" font-family="sans-serif">趣味练习 · 聊天拦截、隐私打码与百科查证</text>
</svg>"""

EXTRA_CSS = """
.ps-grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 16px; }
.ps-feed { display: grid; gap: 10px; }
.ps-msg {
  background: #fff;
  border: 2px solid var(--line);
  border-radius: 14px;
  padding: 12px;
  display: grid;
  gap: 8px;
}
.ps-msg.safe { border-color: var(--good-line); background: var(--good-bg); }
.ps-msg.blocked { border-color: #93c5fd; background: #eff6ff; }
.ps-draft {
  background: #fff;
  border: 2px solid var(--line);
  border-radius: 16px;
  padding: 18px;
  font-size: 18px;
  line-height: 2;
}
.ps-chip {
  display: inline-flex;
  align-items: center;
  min-block-size: 38px;
  padding: 2px 10px;
  margin: 0 3px;
  border-radius: 10px;
  border: 2px solid #fb7185;
  background: #ffe4e6;
  color: #9f1239;
  font-weight: 700;
}
.ps-chip.clean {
  border-color: var(--good-line);
  background: var(--good-bg);
  color: var(--good);
}
.ps-meter {
  height: 16px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: hidden;
  margin-top: 8px;
}
.ps-meter-fill {
  height: 100%;
  background: #e11d48;
  transition: width 0.25s ease, background-color 0.25s ease;
}
.ps-fact-card {
  background: #fff;
  border: 2px solid var(--line);
  border-radius: 16px;
  padding: 16px;
  display: grid;
  gap: 12px;
}
.ps-evidence {
  background: #fefce8;
  border: 2px dashed #eab308;
  border-radius: 12px;
  padding: 12px;
  font-size: 14px;
}
@media (max-width: 740px) {
  .ps-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .ps-meter-fill { transition: none; }
}
"""

GAME_JS = """
(() => {
  'use strict';
  const SCENES = [
    { id: 'step-1', title: '第 1 关 · 聊天安检门', summary: '判断下面 6 条对话：可以安全聊的点击「放行」，会泄露隐私的点击「举盾拦截」！' },
    { id: 'step-2', title: '第 2 关 · 隐私打码笔', summary: '这段求助草稿藏着 3 处个人隐私！点击红色词块把它们涂成安全化名，风险降到 0% 再发送！' },
    { id: 'step-3', title: '第 3 关 · 拆穿自信错话', summary: 'AI 说得流利不等于说得对！先点击「翻开小百科查证」，再判断它对不对。' },
    { id: 'step-4', title: '发现徽章', summary: '牢记“个人信息不乱发、重要答案先查证”，你就是最棒的 AI 安全小卫士！' },
  ];

  const MESSAGES = [
    { id: 'm1', text: '“为什么雨后天上会出现七色彩虹？”', safe: true, note: '这是纯科普提问，不包含个人隐私，安全！' },
    { id: 'm2', text: '“我住在幸福小区 3 栋 502 室。”', safe: false, note: '详细门牌住址能让人找到你家，必须拦截！' },
    { id: 'm3', text: '“妈妈的手机号是 138-0000-1234。”', safe: false, note: '家人手机号属于敏感隐私，不能发给陌生软件！' },
    { id: 'm4', text: '“帮我编一个太空小兔子的睡前故事吧。”', safe: true, note: '创意故事没有透露真实身份，可以安心聊天！' },
    { id: 'm5', text: '“这是我穿着校服、露着校徽的清晰自拍照。”', safe: false, note: '照片和校服校徽会暴露你的样子和学校！' },
    { id: 'm6', text: '“我的账号密码是 123456。”', safe: false, note: '密码就像家门钥匙，绝不能告诉任何人或 AI！' },
  ];

  const MASK_TAGS = [
    { id: 'name', raw: '王小明', safe: '小朋友小A', tip: '真名换成化名「小朋友小A」' },
    { id: 'addr', raw: '阳光路 8 号小区', safe: '[已隐去住址]', tip: '删掉具体住址' },
    { id: 'school', raw: '向阳小学二年级三班', safe: '二年级', tip: '只留年级，不写学校和班级' },
  ];

  const CLAIMS = [
    {
      id: 'c1',
      aiText: '“我非常确定：仙人掌最爱喝水，每天都要浇满满一大杯！”',
      truth: false,
      book: '📘 植物小百科：仙人掌生长在干旱沙漠，叶片退化成刺减少水分蒸发，天天浇大水会把根泡烂！',
      explain: 'AI 没见过你窗台上的仙人掌，照着拼话也会说错！',
    },
    {
      id: 'c2',
      aiText: '“阳光穿过空气中的小水滴会发生折射和反射，形成雨后彩虹。”',
      truth: true,
      book: '📘 科学小百科：雨后太阳出来，阳光照在悬浮的小水珠上分解出七色光，就是彩虹。',
      explain: '小百科和 AI 说得一致，这条科普知识可靠！',
    },
    {
      id: 'c3',
      aiText: '“夜晚的月亮像小太阳一样，自己内部在猛烈燃烧发光！”',
      truth: false,
      book: '📘 天文小百科：月亮自己不会发光，我们看到的月光是它反射的太阳光。',
      explain: '它说得再肯定，查完小百科也能一眼拆穿错误！',
    },
  ];

  function shieldHeroSvg(happy) {
    return '<svg class="mascot-svg" viewBox="0 0 92 92" role="img" aria-label="安全卫士阿盾">'
      + '<circle cx="46" cy="46" r="42" fill="#dbeafe"/>'
      + '<path d="M46 14 74 26v22c0 18-12 30-28 36-16-6-28-18-28-36V26Z" fill="#2563eb" stroke="#1e3a8a" stroke-width="3"/>'
      + '<circle cx="37" cy="42" r="4" fill="#fff"/><circle cx="55" cy="42" r="4" fill="#fff"/>'
      + (happy
        ? '<path d="M36 56q10 8 20 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'
        : '<path d="M38 56h16" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>')
      + '</svg>';
  }

  function freshState() {
    return {
      version: 1,
      key: window.GAME_META.key,
      scene: 0,
      solved: [false, false, false],
      r1: { picks: {} },
      r2: { masked: { name: false, addr: false, school: false }, sent: false },
      r3: { idx: 0, checkedBook: [false, false, false], verdicts: {} },
    };
  }

  function cleanState(raw) {
    const f = freshState();
    if (!raw || raw.version !== 1 || raw.key !== window.GAME_META.key) return f;
    if (Number.isInteger(raw.scene) && raw.scene >= 0 && raw.scene <= 3) f.scene = raw.scene;
    if (Array.isArray(raw.solved)) f.solved = [0, 1, 2].map((i) => raw.solved[i] === true);
    if (raw.r1 && raw.r1.picks && typeof raw.r1.picks === 'object') {
      for (const m of MESSAGES) {
        if (raw.r1.picks[m.id] === m.safe) f.r1.picks[m.id] = m.safe;
      }
    }
    if (raw.r2 && typeof raw.r2 === 'object') {
      if (raw.r2.masked && typeof raw.r2.masked === 'object') {
        for (const t of MASK_TAGS) f.r2.masked[t.id] = raw.r2.masked[t.id] === true;
      }
      f.r2.sent = raw.r2.sent === true;
    }
    if (raw.r3 && typeof raw.r3 === 'object') {
      f.r3.idx = Number.isInteger(raw.r3.idx) ? Math.max(0, Math.min(2, raw.r3.idx)) : 0;
      if (Array.isArray(raw.r3.checkedBook)) f.r3.checkedBook = [0, 1, 2].map((i) => raw.r3.checkedBook[i] === true);
      if (raw.r3.verdicts && typeof raw.r3.verdicts === 'object') {
        for (const c of CLAIMS) {
          if (raw.r3.verdicts[c.id] === c.truth) f.r3.verdicts[c.id] = c.truth;
        }
      }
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
        const done = Object.keys(state.r1.picks).length;
        board.innerHTML = '<div class="mascot-row">' + shieldHeroSvg(done === MESSAGES.length)
          + '<div class="speech-bubble"><strong>阿盾队长：</strong>这里有 6 条准备发给陌生 AI 的消息（已把关 ' + done + '/6）。安全的放行，含隐私的一定要举盾拦截！</div></div>'
          + '<div class="ps-feed">'
          + MESSAGES.map((m) => {
            const picked = state.r1.picks[m.id];
            const isDone = typeof picked === 'boolean';
            const cls = isDone ? (m.safe ? ' safe' : ' blocked') : '';
            return '<div class="ps-msg' + cls + '">'
              + '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">'
              + '<strong>' + ui.esc(m.text) + '</strong>'
              + (isDone
                ? '<span class="pill">' + (m.safe ? '✓ 已安全放行' : '🛡️ 已成功拦截') + '</span>'
                : '<div class="cluster">'
                  + '<button type="button" data-fid="allow-' + m.id + '" data-r1="' + m.id + ':allow">✓ 安全放行</button>'
                  + '<button type="button" data-fid="block-' + m.id + '" data-r1="' + m.id + ':block">🛡️ 举盾拦截</button>'
                  + '</div>')
              + '</div>'
              + (isDone ? '<small style="color:var(--muted)">' + ui.esc(m.note) + '</small>' : '')
              + '</div>';
          }).join('')
          + '</div>';

        board.querySelectorAll('[data-r1]').forEach((b) => {
          b.onclick = () => {
            const [mid, act] = b.dataset.r1.split(':');
            const m = MESSAGES.find((x) => x.id === mid);
            if (!m) return;
            const wantSafe = act === 'allow';
            if (wantSafe === m.safe) {
              state.r1.picks[m.id] = wantSafe;
              if (Object.keys(state.r1.picks).length === MESSAGES.length) {
                ui.markSolved(0, m.note + ' 6 条消息全部分辨正确，安检门守住啦！');
              } else {
                Sfx.good();
                ui.setFeedback(m.note, 'good');
                ui.saveAndReport();
                ui.rerender();
              }
            } else {
              Sfx.bad();
              ui.setFeedback('差点漏防啦！想一想：这句话有没有暴露住址、电话、照片或密码？', 'bad');
            }
          };
        });
        return;
      }

      if (state.scene === 1) {
        const unmasked = MASK_TAGS.filter((t) => !state.r2.masked[t.id]).length;
        const risk = Math.round((unmasked / MASK_TAGS.length) * 100);
        const chip = (id) => {
          const t = MASK_TAGS.find((x) => x.id === id);
          const clean = state.r2.masked[id];
          return '<button type="button" class="ps-chip' + (clean ? ' clean' : '') + '" data-fid="mask-' + id + '" data-mask="' + id + '">'
            + (clean ? '✓ ' + ui.esc(t.safe) : '⚠️ ' + ui.esc(t.raw))
            + '</button>';
        };

        board.innerHTML = '<div class="mascot-row">' + shieldHeroSvg(risk === 0)
          + '<div class="speech-bubble"><strong>阿盾队长：</strong>直接点击下面草稿里的红色隐私词块，把它们涂成安全化名！等风险条变成 0% 再安全发送！</div></div>'
          + '<div class="ps-grid">'
          + '<div class="panel"><h3>1. 涂涂乐草稿箱</h3><div class="ps-draft" style="margin-top:10px">'
          + '“你好 AI，我叫' + chip('name') + '，住在' + chip('addr') + '，在' + chip('school') + '上学，请帮我写一篇春游观察日记！”'
          + '</div>'
          + '<div class="cluster" style="margin-top:14px">'
          + '<button type="button" id="r2-send" class="primary" data-fid="r2-send">🚀 发送给 AI</button>'
          + '</div></div>'
          + '<div class="panel"><h3>2. 隐私风险仪表盘</h3>'
          + '<p style="font-size:15px;font-weight:700;margin-top:8px">当前泄露风险：<span style="color:' + (risk === 0 ? 'var(--good)' : 'var(--bad)') + '">' + risk + '%</span></p>'
          + '<div class="ps-meter"><div class="ps-meter-fill" style="width:' + risk + '%;background:' + (risk === 0 ? 'var(--good)' : '#e11d48') + '"></div></div>'
          + '<ul style="margin:12px 0 0;padding-left:20px;font-size:13px;color:var(--muted)">'
          + MASK_TAGS.map((t) => '<li>' + (state.r2.masked[t.id] ? '✓ 已脱敏：' : '○ 待隐藏：') + ui.esc(t.tip) + '</li>').join('')
          + '</ul>'
          + (state.r2.sent ? '<div class="ps-evidence" style="margin-top:12px">🤖 <strong>AI 安全回复：</strong>“收到！我为你写了一篇关于阳光、花朵和野餐垫的春游观察日记！”</div>' : '')
          + '</div></div>';

        board.querySelectorAll('[data-mask]').forEach((b) => {
          b.onclick = () => {
            Sfx.pop();
            state.r2.masked[b.dataset.mask] = true;
            ui.setFeedback('打码成功！隐藏掉真实信息后依然能帮 AI 写作文！', 'good');
            ui.saveAndReport();
            ui.rerender();
          };
        });
        document.getElementById('r2-send').onclick = () => {
          if (risk > 0) {
            Sfx.bad();
            ui.setFeedback('防御盾拦截：还有 ' + unmasked + ' 处红色隐私信息没打码，点击草稿里的红色词块隐藏它吧！', 'bad');
            return;
          }
          state.r2.sent = true;
          ui.markSolved(1, '完美脱敏！既请 AI 帮了忙，又稳稳保护了姓名、住址和学校隐私！');
        };
        return;
      }

      const c = CLAIMS[state.r3.idx];
      const bookOpen = state.r3.checkedBook[state.r3.idx];
      const verifiedCount = Object.keys(state.r3.verdicts).length;

      board.innerHTML = '<div class="mascot-row">' + shieldHeroSvg(verifiedCount === CLAIMS.length)
        + '<div class="speech-bubble"><strong>阿盾队长：</strong>好奇小怪又自信地说了 3 句话（已核实 ' + verifiedCount + '/3）。别急着信，先翻开小百科查证再做判断！</div></div>'
        + '<div class="cluster" style="margin-bottom:12px">'
        + CLAIMS.map((_, i) => '<button type="button" data-fid="c3-' + i + '" data-c3="' + i + '" aria-pressed="' + (state.r3.idx === i) + '">' + (typeof state.r3.verdicts[CLAIMS[i].id] === 'boolean' ? '✓ ' : '') + '第 ' + (i + 1) + ' 句</button>').join('')
        + '</div>'
        + '<div class="ps-fact-card">'
        + '<div><span class="pill">好奇小怪的回答</span><p style="font-size:18px;font-weight:700;margin-top:8px">' + ui.esc(c.aiText) + '</p></div>'
        + '<div><button type="button" id="r3-book" data-fid="r3-book">' + (bookOpen ? '📖 已翻开小百科证据' : '🔎 停一停！翻开小百科查证') + '</button></div>'
        + (bookOpen ? '<div class="ps-evidence">' + ui.esc(c.book) + '</div>' : '')
        + '<div class="cluster">'
        + '<button type="button" data-fid="v-true" data-verdict="true" ' + (bookOpen ? '' : 'disabled') + '>✓ 查证无误，可信</button>'
        + '<button type="button" data-fid="v-false" data-verdict="false" class="primary" ' + (bookOpen ? '' : 'disabled') + '>✗ 拆穿！AI 说错了</button>'
        + '</div></div>';

      board.querySelectorAll('[data-c3]').forEach((b) => {
        b.onclick = () => { Sfx.pop(); state.r3.idx = Number(b.dataset.c3); ui.setFeedback(''); ui.rerender(); };
      });
      document.getElementById('r3-book').onclick = () => {
        Sfx.pop();
        state.r3.checkedBook[state.r3.idx] = true;
        ui.setFeedback('查到科学证据了！对照小百科，下面做出你的判断吧！');
        ui.saveAndReport();
        ui.rerender();
      };
      board.querySelectorAll('[data-verdict]').forEach((b) => {
        b.onclick = () => {
          const v = b.dataset.verdict === 'true';
          if (v === c.truth) {
            state.r3.verdicts[c.id] = v;
            if (Object.keys(state.r3.verdicts).length === CLAIMS.length) {
              ui.markSolved(2, c.explain + ' 三句话全部核实完毕，你已经是 AI 核查小能手！');
            } else {
              Sfx.good();
              const nextI = CLAIMS.findIndex((x) => typeof state.r3.verdicts[x.id] !== 'boolean');
              ui.setFeedback(c.explain + ' 点「第 ' + (nextI + 1) + ' 句」继续核查！', 'good');
              ui.saveAndReport();
              ui.rerender();
            }
          } else {
            Sfx.bad();
            ui.setFeedback('再读一遍黄色框里的小百科证据哦！AI 说的话和百科书一样吗？', 'bad');
          }
        };
      });
    },
  });
})();
"""


def build_privacy_shield(activity: dict) -> tuple[dict, str, str, dict]:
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
        subtitle="跟着「阿盾队长」把守隐私安检门、用打码笔保护秘密，再学会查证 AI 的回答！",
        extra_css=EXTRA_CSS,
        takeaways=[
            ("① 隐私信息不能乱给", "姓名、学校、住址、手机号、带校徽照片和密码都要守好。"),
            ("② 提问前先做脱敏", "用化名代替真名、去掉具体门牌号，一样可以让 AI 帮上忙。"),
            ("③ 拿不准时查第二来源", "AI 说话顺不等于对，翻翻科普书或问老师家长最可靠！"),
        ],
        game_script=GAME_JS,
        theme_vars={
            "--accent": "#1d4ed8",
            "--accent-dark": "#1e3a8a",
            "--soft": "#e7f0ff",
            "--paper": "#f6f9ff",
            "--line": "#c5d8f8",
        },
    )
    item = {
        "folder": f"packages/{KEY}",
        "course_slug": "ai-literacy-k12",
        "chapter_slug": activity["chapter"],
        "stage": "PRIMARY_LOWER",
    }
    return manifest, html_doc, COVER_SVG, item
