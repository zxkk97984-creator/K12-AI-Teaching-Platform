/**
 * 知识卡示意图：每件展品在知识讲解面板中显示对应原理的矢量示意图。
 * 全部由内联 SVG 程序化绘制，不依赖外部图片。
 * 注意：这些图形是科普示意图，不是工程图纸。
 */

const BG = '#111820';
const GRID = 'rgba(255,255,255,0.06)';
const TEXT = '#e8e2d4';
const MUTED = 'rgba(255,255,255,0.45)';

function frame(content: string, accent: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 320" style="font-family:'Microsoft YaHei','PingFang SC',sans-serif">
    <rect width="640" height="320" fill="${BG}"/>
    <g stroke="${GRID}" stroke-width="1">
      ${Array.from({ length: 10 }, (_, i) => `<line x1="${i * 64 + 32}" y1="0" x2="${i * 64 + 32}" y2="320"/>`).join('')}
      ${Array.from({ length: 5 }, (_, i) => `<line x1="0" y1="${i * 64 + 32}" x2="640" y2="${i * 64 + 32}"/>`).join('')}
    </g>
    <rect x="0" y="0" width="640" height="3" fill="${accent}" opacity="0.85"/>
    ${content}
    <text x="616" y="300" text-anchor="end" font-size="9" fill="${MUTED}" letter-spacing="2">SCHEMATIC · NOT TO SCALE</text>
  </svg>`;
}

function label(x: number, y: number, text: string, color = TEXT, size = 13): string {
  return `<text x="${x}" y="${y}" fill="${color}" font-size="${size}">${text}</text>`;
}

function arrow(x1: number, y1: number, x2: number, y2: number, color: string, dashed = false): string {
  const dash = dashed ? ' stroke-dasharray="5 4"' : '';
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const ax = x2 - Math.cos(angle - 0.4) * 9;
  const ay = y2 - Math.sin(angle - 0.4) * 9;
  const bx = x2 - Math.cos(angle + 0.4) * 9;
  const by = y2 - Math.sin(angle + 0.4) * 9;
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.6"${dash} marker-end=""/>
    <path d="M${x2} ${y2} L${ax} ${ay} M${x2} ${y2} L${bx} ${by}" stroke="${color}" stroke-width="1.6" fill="none"/>`;
}

function abacus(accent: string): string {
  let rods = '';
  for (let i = 0; i < 6; i++) {
    const x = 180 + i * 46;
    rods += `<line x1="${x}" y1="92" x2="${x}" y2="238" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>`;
    for (let j = 0; j < 2; j++) {
      rods += `<circle cx="${x}" cy="${112 + j * 22}" r="7" fill="${accent}" opacity="0.85"/>`;
    }
    for (let j = 0; j < 4; j++) {
      rods += `<circle cx="${x}" cy="${168 + j * 20}" r="7" fill="${j === 3 ? '#fff' : 'rgba(255,255,255,0.65)'}" opacity="${j === 3 ? 0.9 : 0.55}"/>`;
    }
  }
  return frame(
    `<rect x="168" y="80" width="284" height="170" rx="4" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="3"/>
     <rect x="168" y="136" width="284" height="10" fill="rgba(255,255,255,0.22)"/>
     ${rods}
     ${label(180, 60, '上珠 = 5', '#ffffff', 14)}
     ${label(320, 60, '下珠 = 1', '#ffffff', 14)}
     ${label(492, 60, '满十进一', accent, 14)}
     ${arrow(500, 100, 500, 130, accent, true)}
     ${label(180, 285, '每一档代表一个十进制数位：个位、十位、百位……', MUTED, 12)}`,
    accent,
  );
}

function gearTrain(accent: string, title: string): string {
  const gear = (cx: number, cy: number, r: number) => {
    let teeth = '';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      teeth += `<line x1="${cx + Math.cos(a) * r}" y1="${cy + Math.sin(a) * r}" x2="${cx + Math.cos(a) * (r + 7)}" y2="${cy + Math.sin(a) * (r + 7)}" stroke="${accent}" stroke-width="3"/>`;
    }
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${accent}" stroke-width="2.5"/>${teeth}
      <circle cx="${cx}" cy="${cy}" r="${r * 0.18}" fill="${accent}"/>
      ${Array.from({ length: 5 }, (_, i) => {
        const a = (i / 5) * Math.PI * 2;
        return `<line x1="${cx}" y1="${cy}" x2="${cx + Math.cos(a) * r * 0.8}" y2="${cy + Math.sin(a) * r * 0.8}" stroke="${accent}" stroke-width="1" opacity="0.55"/>`;
      }).join('')}`;
  };
  return frame(
    `${gear(196, 172, 62)}${gear(312, 172, 42)}${gear(410, 172, 24)}
     ${arrow(268, 112, 284, 132, '#ffffff', true)}
     ${label(120, 62, title, '#ffffff', 16)}
     ${label(160, 266, '低位齿轮每转满一圈，就推动高位齿轮前进一格', MUTED, 12)}
     ${label(436, 140, '进位', accent, 14)}
     ${arrow(420, 150, 368, 170, accent, true)}`,
    accent,
  );
}

function vacuumTube(accent: string): string {
  const electronCoords: [number, number][] = [
    [276, 148], [296, 144], [316, 149],
    [284, 128], [304, 124], [322, 130],
    [278, 108], [298, 104], [316, 110],
  ];
  const electrons = electronCoords
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#9fe3ff"/>`)
    .join('');
  return frame(
    `<path d="M240 62h112v96a56 56 0 0 1-112 0V62Z" fill="rgba(180,220,255,0.06)" stroke="rgba(210,235,255,0.55)" stroke-width="2"/>
     <rect x="246" y="190" width="100" height="16" rx="2" fill="rgba(255,255,255,0.14)"/>
     <rect x="252" y="78" width="88" height="14" rx="3" fill="${accent}" opacity="0.55"/>
     <rect x="264" y="158" width="64" height="14" rx="3" fill="#ffd18a" opacity="0.85"/>
     <path d="M280 92v56M296 92v56M312 92v56" stroke="${accent}" stroke-width="2" opacity="0.85"/>
     ${electrons}
     ${arrow(270, 178, 270, 106, '#ffe1a8', true)}
     ${label(120, 72, '阳极（屏极）', MUTED, 12)}
     ${label(120, 122, '栅极', accent, 13)}
     ${label(120, 172, '阴极', '#ffd18a', 13)}
     ${label(120, 240, '加热阴极 → 发射电子；栅极电压控制电子流', MUTED, 12)}
     ${label(420, 108, '栅极 = 开关', '#ffffff', 14)}
     ${label(420, 132, '有电子流 → 1', MUTED, 11)}
     ${label(420, 150, '无电子流 → 0', MUTED, 11)}`,
    accent,
  );
}

function punchCard(accent: string): string {
  let holes = '';
  const rows = 8;
  const cols = 12;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 180 + c * 18;
      const y = 96 + r * 17;
      const on = (r * 7 + c * 3) % 5 === 0;
      holes += on
        ? `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" rx="1" fill="${accent}"/>`
        : `<rect x="${x - 3}" y="${y - 3}" width="6" height="6" rx="1" fill="none" stroke="rgba(255,255,255,0.22)"/>`;
    }
  }
  return frame(
    `<rect x="160" y="72" width="250" height="160" rx="5" fill="rgba(245,238,220,0.08)" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
     ${holes}
     ${label(160, 58, '80 列打孔卡', '#ffffff', 14)}
     ${label(470, 110, '有孔 → 1', accent, 14)}
     ${label(470, 140, '无孔 → 0', MUTED, 13)}
     ${label(470, 190, '一张卡片 = 一组数据', MUTED, 12)}
     ${label(470, 212, '一叠卡片 = 一个程序', MUTED, 12)}
     ${arrow(410, 150, 456, 140, accent, true)}`,
    accent,
  );
}

function transistorSwitch(accent: string): string {
  return frame(
    `<rect x="196" y="118" width="150" height="56" rx="6" fill="${accent}" opacity="0.16" stroke="${accent}" stroke-width="2"/>
     <rect x="208" y="72" width="34" height="94" rx="5" fill="#8aa3b8" opacity="0.55" stroke="rgba(255,255,255,0.4)"/>
     <rect x="298" y="72" width="34" height="94" rx="5" fill="#8aa3b8" opacity="0.55" stroke="rgba(255,255,255,0.4)"/>
     <rect x="256" y="132" width="30" height="28" rx="3" fill="#c9d6e2" opacity="0.28"/>
     ${label(202, 58, '发射极 E', '#ffffff', 12)}
     ${label(292, 58, '集电极 C', '#ffffff', 12)}
     ${label(222, 214, '基极 B（控制端）', '#ffffff', 12)}
     ${arrow(240, 240, 258, 166, accent)}
     ${arrow(360, 100, 392, 100, accent)}
     ${label(404, 104, '集电极电流', MUTED, 12)}
     ${label(392, 190, '基极小电流 → 控制大电流', MUTED, 12)}
     ${label(100, 104, '导通 = 1', '#8ff0b5', 14)}
     ${label(100, 128, '截止 = 0', MUTED, 12)}
     ${label(100, 170, '现代芯片里的每个 0 和 1', MUTED, 11)}
     ${label(100, 188, '都来自这样的开关', MUTED, 11)}`,
    accent,
  );
}

function chipLayers(accent: string): string {
  return frame(
    `<rect x="208" y="112" width="170" height="120" rx="6" fill="#1a3b2a" stroke="${accent}" stroke-width="2"/>
     <rect x="232" y="136" width="122" height="72" rx="3" fill="#0f2a1d" stroke="rgba(140,235,180,0.5)"/>
     ${Array.from({ length: 6 }, (_, i) => `<line x1="${242 + i * 20}" y1="146" x2="${242 + i * 20}" y2="198" stroke="rgba(140,235,180,0.5)" stroke-width="2"/>`).join('')}
     ${Array.from({ length: 5 }, (_, i) => `<line x1="232" y1="${146 + i * 14}" x2="354" y2="${146 + i * 14}" stroke="rgba(140,235,180,0.25)" stroke-width="1"/>`).join('')}
     ${label(212, 96, '集成电路（芯片）', '#ffffff', 14)}
     ${label(212, 254, '1958 年第一块集成电路只有几个元件', MUTED, 11)}
     ${label(408, 130, '晶体管数量', MUTED, 12)}
     ${label(408, 152, '1971：2 300', MUTED, 12)}
     ${label(408, 174, '2020s：数百亿', accent, 14)}
     ${label(408, 210, '晶体管越小 → 越快、越省电', MUTED, 11)}
     ${arrow(140, 172, 196, 172, accent, true)}`,
    accent,
  );
}

function logicGate(accent: string): string {
  const wire = 'rgba(255,255,255,0.45)';
  const fill = 'rgba(255,255,255,0.06)';
  return frame(
    `${label(64, 52, '三种基本逻辑门：把 0 和 1 组合成判断规则', '#ffffff', 14)}
     <!-- NOT 非门 -->
     <text x="64" y="132" fill="${MUTED}" font-size="12">A</text>
     <line x1="78" y1="128" x2="112" y2="128" stroke="${wire}" stroke-width="1.8"/>
     <path d="M112 96 L170 128 L112 160 Z" fill="${fill}" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
     <circle cx="177" cy="128" r="6" fill="${BG}" stroke="${accent}" stroke-width="2.2"/>
     <line x1="183" y1="128" x2="210" y2="128" stroke="${wire}" stroke-width="1.8"/>
     <text x="144" y="192" fill="${TEXT}" font-size="13" text-anchor="middle">非门 NOT</text>

     <!-- AND 与门 -->
     <text x="234" y="114" fill="${MUTED}" font-size="12">A</text>
     <text x="234" y="150" fill="${MUTED}" font-size="12">B</text>
     <line x1="248" y1="110" x2="278" y2="110" stroke="${wire}" stroke-width="1.8"/>
     <line x1="248" y1="146" x2="278" y2="146" stroke="${wire}" stroke-width="1.8"/>
     <path d="M278 96 H314 A32 32 0 0 1 314 160 H278 Z" fill="${fill}" stroke="${accent}" stroke-width="2.2"/>
     <line x1="346" y1="128" x2="376" y2="128" stroke="${wire}" stroke-width="1.8"/>
     <text x="312" y="192" fill="${TEXT}" font-size="13" text-anchor="middle">与门 AND</text>

     <!-- OR 或门 -->
     <text x="410" y="114" fill="${MUTED}" font-size="12">A</text>
     <text x="410" y="150" fill="${MUTED}" font-size="12">B</text>
     <line x1="424" y1="110" x2="460" y2="110" stroke="${wire}" stroke-width="1.8"/>
     <line x1="424" y1="146" x2="460" y2="146" stroke="${wire}" stroke-width="1.8"/>
     <path d="M452 96 Q470 128 452 160 H484 Q518 160 534 128 Q518 96 484 96 Z" fill="${fill}" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
     <line x1="534" y1="128" x2="564" y2="128" stroke="${wire}" stroke-width="1.8"/>
     <text x="492" y="192" fill="${TEXT}" font-size="13" text-anchor="middle">或门 OR</text>

     ${label(64, 240, '非门：输出与输入相反（0 ↔ 1）', MUTED, 12)}
     ${label(64, 264, '与门：两个输入都为 1，输出才为 1　｜　或门：任一输入为 1，输出即为 1', MUTED, 12)}`,
    accent,
  );
}

function computerScreen(accent: string, gui = false): string {
  const lines = gui
    ? `<rect x="190" y="90" width="180" height="120" fill="#dfe3e0" stroke="rgba(255,255,255,0.35)"/>
       <rect x="190" y="90" width="180" height="18" fill="#f2f2ec"/>
       <rect x="210" y="124" width="130" height="66" fill="#ffffff" stroke="#555"/>
       <rect x="210" y="124" width="130" height="14" fill="#deded6" stroke="#555"/>
       <circle cx="289" cy="164" r="18" fill="none" stroke="#333" stroke-width="2"/>
       <rect x="326" y="152" width="30" height="46" fill="#eee" stroke="#555"/>`
    : `<rect x="186" y="88" width="190" height="124" fill="#04120a" stroke="rgba(255,255,255,0.3)"/>
       ${['C:\\> dir', 'README  TXT', 'C:\\> type readme.txt', '欢迎来到个人电脑时代'].map((t, i) => `<text x="202" y="${116 + i * 22}" fill="#7dffa2" font-size="11" font-family="monospace">${t}</text>`).join('')}
       <rect x="202" y="182" width="6" height="12" fill="#7dffa2"><animate attributeName="opacity" values="1;0;1" dur="1.2s" repeatCount="indefinite"/></rect>`;
  return frame(
    `${lines}
     ${label(420, 108, gui ? '图形界面 GUI' : '命令行 CLI', '#ffffff', 15)}
     ${label(420, 132, gui ? '窗口、图标、鼠标' : '输入命令 → 机器执行', MUTED, 12)}
     ${label(420, 154, gui ? '直接操作，所见即所得' : '需要记住命令与路径', MUTED, 11)}
     ${label(420, 176, gui ? 'WIMP：窗口 / 图标 / 菜单 / 指针' : '人与机器通过文字对话', MUTED, 11)}
     ${label(96, 88, '屏幕', MUTED, 12)}
     ${label(96, 240, gui ? '1984：普通人也能使用电脑' : '1981：个人计算机进入办公室', accent, 12)}`,
    accent,
  );
}

function network(accent: string): string {
  const nodes = [
    { x: 110, y: 210, label: '你的电脑' },
    { x: 230, y: 110, label: '路由器' },
    { x: 360, y: 180, label: 'ISP' },
    { x: 500, y: 90, label: '服务器' },
  ];
  const links = [
    [0, 1],
    [1, 2],
    [2, 3],
    [1, 3],
  ];
  let edges = '';
  for (const [a, b] of links) {
    const n1 = nodes[a];
    const n2 = nodes[b];
    edges += `<line x1="${n1.x}" y1="${n1.y}" x2="${n2.x}" y2="${n2.y}" stroke="rgba(140,200,255,0.35)" stroke-width="2"/>`;
  }
  let dots = '';
  for (const n of nodes) {
    dots += `<circle cx="${n.x}" cy="${n.y}" r="20" fill="rgba(140,200,255,0.08)" stroke="${accent}" stroke-width="2"/>
      <circle cx="${n.x}" cy="${n.y}" r="4" fill="${accent}"/>
      <text x="${n.x}" y="${n.y + 40}" text-anchor="middle" fill="${MUTED}" font-size="11">${n.label}</text>`;
  }
  return frame(
    `${edges}${dots}
     <rect x="258" y="118" width="18" height="14" rx="2" fill="#ffe0a0" transform="rotate(-18 267 125)"/>
     <rect x="330" y="134" width="18" height="14" rx="2" fill="#ffe0a0" transform="rotate(12 339 141)"/>
     ${label(72, 60, '分组交换：数据被拆成小包', '#ffffff', 14)}
     ${label(72, 82, '每个包独立选择路径', MUTED, 12)}
     ${label(420, 250, '源 IP → 路由器 → 目的地', MUTED, 12)}
     ${label(420, 274, '丢包可重传，路径可切换', MUTED, 11)}`,
    accent,
  );
}

function neural(accent: string): string {
  const layers = [
    [96, 152, 208],
    [82, 128, 174, 220],
    [104, 152, 200],
    [152],
  ];
  const xs = [120, 260, 400, 530];
  let edges = '';
  for (let l = 0; l < layers.length - 1; l++) {
    for (const y1 of layers[l]) {
      for (const y2 of layers[l + 1]) {
        edges += `<line x1="${xs[l]}" y1="${y1}" x2="${xs[l + 1]}" y2="${y2}" stroke="rgba(160,180,255,0.24)" stroke-width="1.2"/>`;
      }
    }
  }
  let nodes = '';
  for (let l = 0; l < layers.length; l++) {
    for (const y of layers[l]) {
      nodes += `<circle cx="${xs[l]}" cy="${y}" r="14" fill="rgba(120,140,255,0.12)" stroke="${l === 0 ? '#9fc4ff' : l === layers.length - 1 ? accent : 'rgba(180,195,255,0.65)'}" stroke-width="2"/>
        <circle cx="${xs[l]}" cy="${y}" r="4" fill="${l === layers.length - 1 ? accent : '#9fc4ff'}" opacity="0.9"/>`;
    }
  }
  return frame(
    `${edges}${nodes}
     <text x="${xs[0]}" y="264" fill="${MUTED}" font-size="12" text-anchor="middle">输入层</text>
     <text x="${xs[1]}" y="264" fill="${MUTED}" font-size="12" text-anchor="middle">隐藏层 1</text>
     <text x="${xs[2]}" y="264" fill="${MUTED}" font-size="12" text-anchor="middle">隐藏层 2</text>
     <text x="${xs[3]}" y="210" fill="${accent}" font-size="12" text-anchor="middle">输出</text>
     ${label(72, 46, '一个神经元：加权求和 + 阈值判断', '#ffffff', 14)}
     ${label(408, 46, '训练 = 调整权重', accent, 13)}
     ${arrow(444, 62, 514, 132, accent, true)}`,
    accent,
  );
}

function gpuCores(accent: string): string {
  const cores = Array.from({ length: 32 }, (_, i) => {
    const x = 150 + (i % 8) * 34;
    const y = 100 + Math.floor(i / 8) * 32;
    return `<rect x="${x}" y="${y}" width="26" height="24" rx="2" fill="${accent}" opacity="${0.25 + (i % 4) * 0.14}" stroke="${accent}" stroke-width="1"/>`;
  }).join('');
  return frame(
    `<rect x="126" y="80" width="300" height="160" rx="6" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.2)"/>
     ${cores}
     <rect x="128" y="106" width="80" height="60" rx="4" fill="rgba(255,255,255,0.1)" stroke="#ffd18a"/>
     ${label(130, 100, 'CPU', '#ffffff', 13)}
     ${label(130, 190, '少量强核心', MUTED, 11)}
     ${label(300, 268, 'GPU：成千上万个简单核心并行计算', '#ffffff', 12)}
     ${label(480, 110, '深度学习', '#ffffff', 14)}
     ${label(480, 134, '矩阵运算 = 大量重复计算', MUTED, 11)}
     ${label(480, 156, '天然适合并行', MUTED, 11)}
     ${label(480, 190, 'GPU 让训练时间', accent, 12)}
     ${label(480, 210, '从几周缩短到几小时', accent, 12)}`,
    accent,
  );
}

function generative(accent: string): string {
  const bars = [
    { w: 220, t: '0.62', label: '的', color: accent },
    { w: 140, t: '0.41', label: '信息', color: 'rgba(160,190,255,0.7)' },
    { w: 80, t: '0.23', label: '数字', color: 'rgba(160,190,255,0.5)' },
  ];
  return frame(
    `${label(72, 74, '下一词预测：根据前文计算词的概率', '#ffffff', 14)}
     <text x="72" y="118" fill="${TEXT}" font-size="15">计算机是一种能够处理</text>
     <rect x="248" y="104" width="54" height="20" rx="3" fill="${accent}" opacity="0.25" stroke="${accent}"/>
     <text x="251" y="118" fill="${accent}" font-size="13">____</text>
     ${bars.map((b, i) => `
       <rect x="72" y="${156 + i * 40}" width="${b.w}" height="16" rx="3" fill="${b.color}" opacity="0.55"/>
       <text x="${80 + b.w}" y="${169 + i * 40}" fill="${TEXT}" font-size="14">“${b.label}”  ${b.t}</text>
     `).join('')}
     ${label(400, 200, '大语言模型逐词生成', '#ffffff', 13)}
     ${label(400, 224, '每一步都基于概率采样', MUTED, 11)}
     ${label(400, 270, '生成内容可能出错，需核实', '#ffcf8a', 11)}`,
    accent,
  );
}

function mobile(accent: string): string {
  return frame(
    `<rect x="120" y="90" width="64" height="150" rx="8" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.35)"/>
     <rect x="138" y="108" width="28" height="16" fill="rgba(255,255,255,0.1)" stroke="rgba(255,255,255,0.25)"/>
     <rect x="242" y="70" width="80" height="170" rx="10" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.4)"/>
     <rect x="256" y="86" width="52" height="128" rx="3" fill="#0e2733" stroke="${accent}" stroke-width="2"/>
     <circle cx="282" cy="226" r="5" fill="none" stroke="rgba(255,255,255,0.4)"/>
     <rect x="380" y="96" width="90" height="150" rx="12" fill="rgba(255,255,255,0.06)" stroke="${accent}" stroke-width="2"/>
     <rect x="392" y="110" width="66" height="112" rx="4" fill="rgba(120,200,255,0.1)" stroke="rgba(255,255,255,0.25)"/>
     ${Array.from({ length: 6 }, (_, i) => `<rect x="${398 + (i % 3) * 19}" y="${118 + Math.floor(i / 3) * 22}" width="14" height="14" rx="3" fill="${accent}" opacity="0.3"/>`).join('')}
     ${label(120, 270, '1973 手持电话', MUTED, 11)}
     ${label(242, 270, '2007 触屏智能机', MUTED, 11)}
     ${label(392, 270, '5G 移动互联网', accent, 11)}
     ${label(520, 120, '1G 语音', MUTED, 11)}
     ${label(520, 142, '2G 短信', MUTED, 11)}
     ${label(520, 164, '3G 上网', MUTED, 11)}
     ${label(520, 186, '4G 视频', MUTED, 11)}
     ${label(520, 208, '5G 万物互联', accent, 11)}`,
    accent,
  );
}

export function getAIHistoryDiagram(accent: string): string {
  const milestones = [
    { year: '1956', title: '达特茅斯会议', desc: '“人工智能”诞生' },
    { year: '1980s', title: '专家系统', desc: '规则与两次寒冬' },
    { year: '1997', title: '深蓝', desc: '机器战胜棋王' },
    { year: '2012', title: '深度学习', desc: 'GPU 与大数据的爆发' },
    { year: '2022', title: '生成式 AI', desc: '大模型走进生活' },
  ];
  const nodes = milestones
    .map((m, i) => {
      const x = 110 + i * 185;
      return `<g class="ai-milestone" style="--i:${i}">
        <circle class="ai-halo" cx="${x}" cy="190" r="42" fill="none" stroke="${accent}" stroke-width="1.4" opacity="0.28"/>
        <circle cx="${x}" cy="190" r="18" fill="rgba(13,20,30,0.95)" stroke="${accent}" stroke-width="2.5"/>
        <circle class="ai-core" cx="${x}" cy="190" r="6" fill="${accent}"/>
        <text x="${x}" y="128" text-anchor="middle" fill="${accent}" font-size="22" font-weight="700">${m.year}</text>
        <text x="${x}" y="250" text-anchor="middle" fill="${TEXT}" font-size="17" font-weight="600">${m.title}</text>
        <text x="${x}" y="274" text-anchor="middle" fill="${MUTED}" font-size="12">${m.desc}</text>
      </g>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" class="ai-history-svg" viewBox="0 0 960 420" style="font-family:'Microsoft YaHei','PingFang SC',sans-serif">
    <rect width="960" height="420" fill="${BG}"/>
    <g stroke="${GRID}" stroke-width="1">
      ${Array.from({ length: 15 }, (_, i) => `<line x1="${i * 64 + 32}" y1="0" x2="${i * 64 + 32}" y2="420"/>`).join('')}
      ${Array.from({ length: 7 }, (_, i) => `<line x1="0" y1="${i * 60 + 30}" x2="960" y2="${i * 60 + 30}"/>`).join('')}
    </g>
    <rect x="0" y="0" width="960" height="3" fill="${accent}" opacity="0.85"/>
    <text x="48" y="56" fill="${TEXT}" font-size="23" font-weight="700">AI 简史 · 从一次会议到每个人身边</text>
    <text x="48" y="80" fill="${MUTED}" font-size="12" letter-spacing="2">A SHORT HISTORY OF ARTIFICIAL INTELLIGENCE</text>
    <line class="ai-timeline" x1="90" y1="190" x2="870" y2="190" stroke="rgba(255,255,255,0.25)" stroke-width="2" stroke-dasharray="7 7"/>
    ${nodes}
    <text x="480" y="348" text-anchor="middle" fill="rgba(255,255,255,0.55)" font-size="14">算法 · 算力 · 数据 · 交互 —— AI 是几十年技术积累的结果</text>
    <text x="912" y="398" text-anchor="end" fill="${MUTED}" font-size="9" letter-spacing="2">MUSEUM OF COMPUTING · AI GALLERY</text>
  </svg>`;
}

function generic(accent: string, title: string): string {
  return frame(
    `<circle cx="180" cy="160" r="44" fill="none" stroke="${accent}" stroke-width="2"/>
     <circle cx="320" cy="100" r="30" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="2"/>
     <circle cx="400" cy="210" r="24" fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="2"/>
     <line x1="218" y1="138" x2="294" y2="112" stroke="${accent}" stroke-width="2"/>
     <line x1="210" y1="192" x2="378" y2="208" stroke="rgba(255,255,255,0.3)" stroke-width="2" stroke-dasharray="5 4"/>
     <line x1="344" y1="118" x2="382" y2="190" stroke="rgba(255,255,255,0.3)" stroke-width="2"/>
     ${label(72, 60, title, '#ffffff', 15)}
     ${label(72, 280, '原理示意：观察结构、理解输入与输出之间的关系', MUTED, 12)}`,
    accent,
  );
}

export function getExhibitDiagram(knowledgeId: string, accent: string): string {
  switch (knowledgeId) {
    case 'abacus':
      return abacus(accent);
    case 'pascaline':
      return gearTrain(accent, '齿轮式加法器与进位机构');
    case 'difference-engine':
      return gearTrain(accent, '差分机：用齿轮计算多项式');
    case 'mechanical-tools':
      return gearTrain(accent, '机械计算工具：把数学做成机械');
    case 'vacuum-tube':
      return vacuumTube(accent);
    case 'eniac':
      return vacuumTube(accent);
    case 'machine-room':
      return vacuumTube(accent);
    case 'punch-card':
      return punchCard(accent);
    case 'transistor':
      return transistorSwitch(accent);
    case 'integrated-circuit':
    case 'scale-compare':
      return chipLayers(accent);
    case 'logic-lab':
      return logicGate(accent);
    case 'ibm-pc':
      return computerScreen(accent, false);
    case 'macintosh':
    case 'gui-gallery':
      return computerScreen(accent, true);
    case 'peripherals':
      return computerScreen(accent, false);
    case 'network-topology':
    case 'packet':
    case 'server-fiber':
      return network(accent);
    case 'mobile':
      return mobile(accent);
    case 'neural-network':
    case 'ml-pipeline':
    case 'generative-ai':
      return neural(accent);
    case 'gpu':
      return gpuCores(accent);
    default:
      return generic(accent, '原理示意');
  }
}

export function getGenerativeDiagram(accent: string): string {
  return generative(accent);
}
