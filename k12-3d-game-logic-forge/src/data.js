// =============================================================================
// 《逻辑工坊 · Logic Forge》关卡与教学内容
// 主题：计算机如何用 0/1 与逻辑门处理信息（二进制、逻辑门、半加器、位权、通用门）。
// =============================================================================

export const GAME_TITLE = '逻辑工坊';
export const GAME_SUBTITLE = 'LOGIC FORGE · 芯片电路实验室';
export const GAME_INTRO =
  '欢迎来到芯片工坊。这里的一切都由 0 和 1 构成：电流通过是 1，没有电流是 0。你是新上任的芯片工程师，需要用一根根数据线把输入、逻辑门和输出灯连接起来，让电路按真值表工作，修复这座数字工坊的八条核心电路。';

/** 逻辑门定义：inputs 是输入端口数量，fn 是真值函数 */
export const GATE_TYPES = {
  AND: {
    key: 'AND',
    name: '与门',
    symbol: '&',
    inputs: 2,
    fn: (a, b) => (a === 1 && b === 1 ? 1 : 0),
    color: 0x53e6b0,
  },
  OR: {
    key: 'OR',
    name: '或门',
    symbol: '≥1',
    inputs: 2,
    fn: (a, b) => (a === 1 || b === 1 ? 1 : 0),
    color: 0x62b8ff,
  },
  NOT: {
    key: 'NOT',
    name: '非门',
    symbol: '¬',
    inputs: 1,
    fn: (a) => (a === 1 ? 0 : 1),
    color: 0xffc46b,
  },
  XOR: {
    key: 'XOR',
    name: '异或门',
    symbol: '⊕',
    inputs: 2,
    fn: (a, b) => (a === b ? 0 : 1),
    color: 0xc58cff,
  },
  NAND: {
    key: 'NAND',
    name: '与非门',
    symbol: '⊼',
    inputs: 2,
    fn: (a, b) => (a === 1 && b === 1 ? 0 : 1),
    color: 0xff8f6b,
  },
};

/**
 * 关卡数据。
 * kind: 'logic'（连线电路）| 'binary'（位权开关）
 * gates: [{ id, type, x, z }] 逻辑门及其在 3D 工作台上的位置
 * switches: [{ id, label, x, z, bit? }] 输入开关位置
 * bulbs: [{ id, label, x, z }] 输出灯位置
 * targetTruth: [{ A, B, out: [灯的期望值...] }] 目标真值表（kind=logic）
 * targetValue: 目标十进制值（kind=binary）
 * solution: 标准连线方案 [源端口, 目标端口]（用于提示与自动测试）
 */
export const LEVELS = [
  {
    id: 'bits',
    kind: 'logic',
    order: 1,
    title: '0 和 1',
    subtitle: '认识二进制',
    goal: '把输入 A 连接到输出灯，让 A = 1 时灯泡亮起。',
    hint: '点击左侧 A 开关的输出端口，再点击右侧灯泡的输入端口，就能连出一根数据线。',
    gates: [],
    switches: [
      { id: 'A', label: 'A', x: -10, z: -3.2 },
      { id: 'B', label: 'B', x: -10, z: 3.2 },
    ],
    bulbs: [{ id: 'bulb', label: '输出灯', x: 10, z: 0 }],
    targetTruth: [
      { A: 0, B: 0, out: [0] },
      { A: 1, B: 0, out: [1] },
    ],
    solution: [['A', 'bulb:in']],
    knowledge: {
      tag: '第 1 关 · 二进制',
      title: '0 和 1',
      facts: [
        '计算机用高电平表示 1、低电平表示 0，一位二进制数字就是一个 bit。',
        '文字、图片、声音在计算机里，最终都会变成 0 和 1 的序列。',
        '一根导线上"有电流"记作 1，"没有电流"记作 0，这是最简单的信息。',
      ],
    },
    quiz: {
      question: '计算机内部主要用什么来表示信息？',
      options: ['十进制数字 0 ~ 9', '0 和 1 两种状态', '26 个英文字母'],
      answer: 1,
      explain: '计算机由大量电子开关组成，每个开关只有"通"和"断"两种状态，正好对应 1 和 0，所以所有信息最终都用二进制表示。',
    },
  },
  {
    id: 'and',
    kind: 'logic',
    order: 2,
    title: '与门 AND',
    subtitle: '两个都为 1 才输出 1',
    goal: '用与门连接电路，让灯泡只在 A = 1 且 B = 1 时亮起，其余情况熄灭。',
    hint: '把 A、B 分别接到与门的两个输入端口，再把与门的输出接到灯泡。',
    gates: [{ id: 'g1', type: 'AND', x: 0, z: 0 }],
    switches: [
      { id: 'A', label: 'A', x: -10, z: -3.2 },
      { id: 'B', label: 'B', x: -10, z: 3.2 },
    ],
    bulbs: [{ id: 'bulb', label: '输出灯', x: 10, z: 0 }],
    targetTruth: [
      { A: 0, B: 0, out: [0] },
      { A: 0, B: 1, out: [0] },
      { A: 1, B: 0, out: [0] },
      { A: 1, B: 1, out: [1] },
    ],
    solution: [
      ['A', 'g1:in1'],
      ['B', 'g1:in2'],
      ['g1:out', 'bulb:in'],
    ],
    knowledge: {
      tag: '第 2 关 · 逻辑门',
      title: '与门 AND',
      facts: [
        '与门有两个输入，只有当两个输入都是 1 时，输出才是 1。',
        '它像两把串联的锁：两把都打开，电流才能通过。',
        '真值表：0 AND 0 = 0，0 AND 1 = 0，1 AND 1 = 1。',
      ],
    },
    quiz: {
      question: '与门在什么情况下输出 1？',
      options: ['任意一个输入为 1', '两个输入都为 1', '两个输入都为 0'],
      answer: 1,
      explain: '与门要求"全部满足"：只有两个输入同时为 1 时输出才为 1，只要有一个输入是 0，输出就是 0。',
    },
  },
  {
    id: 'or',
    kind: 'logic',
    order: 3,
    title: '或门 OR',
    subtitle: '有一个为 1 就输出 1',
    goal: '用或门连接电路，让灯泡在 A 或 B 任意一个为 1 时亮起，只有都为 0 时才熄灭。',
    hint: '把 A、B 分别接到或门的两个输入端口，再把或门的输出接到灯泡。',
    gates: [{ id: 'g1', type: 'OR', x: 0, z: 0 }],
    switches: [
      { id: 'A', label: 'A', x: -10, z: -3.2 },
      { id: 'B', label: 'B', x: -10, z: 3.2 },
    ],
    bulbs: [{ id: 'bulb', label: '输出灯', x: 10, z: 0 }],
    targetTruth: [
      { A: 0, B: 0, out: [0] },
      { A: 0, B: 1, out: [1] },
      { A: 1, B: 0, out: [1] },
      { A: 1, B: 1, out: [1] },
    ],
    solution: [
      ['A', 'g1:in1'],
      ['B', 'g1:in2'],
      ['g1:out', 'bulb:in'],
    ],
    knowledge: {
      tag: '第 3 关 · 逻辑门',
      title: '或门 OR',
      facts: [
        '或门只要有一个输入是 1，输出就是 1。',
        '它像两条并联的电路，任意一条接通就能点亮灯。',
        '真值表：0 OR 0 = 0，其余三种情况输出都是 1。',
      ],
    },
    quiz: {
      question: '或门的两个输入都是 0 时，输出是什么？',
      options: ['1', '0', '无法确定'],
      answer: 1,
      explain: '或门需要"至少一个输入为 1"才输出 1。两个输入都是 0 时，输出就是 0。',
    },
  },
  {
    id: 'not',
    kind: 'logic',
    order: 4,
    title: '非门 NOT',
    subtitle: '把信号反过来',
    goal: '用非门连接电路，让灯泡在 A = 0 时亮起、A = 1 时熄灭。',
    hint: '非门只有一个输入端口，把 A 接到它唯一的输入，再把输出接到灯泡。',
    gates: [{ id: 'g1', type: 'NOT', x: 0, z: 0 }],
    switches: [
      { id: 'A', label: 'A', x: -10, z: -3.2 },
      { id: 'B', label: 'B', x: -10, z: 3.2 },
    ],
    bulbs: [{ id: 'bulb', label: '输出灯', x: 10, z: 0 }],
    targetTruth: [
      { A: 0, B: 0, out: [1] },
      { A: 1, B: 0, out: [0] },
    ],
    solution: [
      ['A', 'g1:in'],
      ['g1:out', 'bulb:in'],
    ],
    knowledge: {
      tag: '第 4 关 · 逻辑门',
      title: '非门 NOT',
      facts: [
        '非门只有一个输入，输出与输入正好相反。',
        '1 进去变成 0，0 进去变成 1。',
        '它常用来翻转信号，比如把"按下按钮"变成"松开按钮"。',
      ],
    },
    quiz: {
      question: '非门的输入是 0，输出是什么？',
      options: ['0', '1', '取决于另一个输入'],
      answer: 1,
      explain: '非门把输入取反：输入 0 输出 1，输入 1 输出 0。它只有一个输入。',
    },
  },
  {
    id: 'xor',
    kind: 'logic',
    order: 5,
    title: '异或门 XOR',
    subtitle: '不同才输出 1',
    goal: '用异或门连接电路，让灯泡在 A、B 不同时亮起，相同时熄灭。',
    hint: '把 A、B 分别接到异或门的两个输入端口，再把输出接到灯泡。',
    gates: [{ id: 'g1', type: 'XOR', x: 0, z: 0 }],
    switches: [
      { id: 'A', label: 'A', x: -10, z: -3.2 },
      { id: 'B', label: 'B', x: -10, z: 3.2 },
    ],
    bulbs: [{ id: 'bulb', label: '输出灯', x: 10, z: 0 }],
    targetTruth: [
      { A: 0, B: 0, out: [0] },
      { A: 0, B: 1, out: [1] },
      { A: 1, B: 0, out: [1] },
      { A: 1, B: 1, out: [0] },
    ],
    solution: [
      ['A', 'g1:in1'],
      ['B', 'g1:in2'],
      ['g1:out', 'bulb:in'],
    ],
    knowledge: {
      tag: '第 5 关 · 逻辑门',
      title: '异或门 XOR',
      facts: [
        '异或门在两个输入不同时输出 1，相同时输出 0。',
        '真值表：0 ⊕ 0 = 0，0 ⊕ 1 = 1，1 ⊕ 0 = 1，1 ⊕ 1 = 0。',
        '异或的结果正好是二进制加法中"和"的那一位。',
      ],
    },
    quiz: {
      question: '异或门的两个输入都是 1 时，输出是什么？',
      options: ['1', '0', '2'],
      answer: 1,
      explain: '异或门要求两个输入"不同"才输出 1。输入都是 1 时相同，所以输出 0。',
    },
  },
  {
    id: 'half-adder',
    kind: 'logic',
    order: 6,
    title: '半加器',
    subtitle: '两位二进制数相加',
    goal: '连接异或门与与门：让「和」灯等于 A ⊕ B，让「进位」灯等于 A AND B（1+1 时进位为 1）。',
    hint: 'A、B 要同时接到两个门：异或门的输出接「和」灯，与门的输出接「进位」灯。',
    gates: [
      { id: 'g1', type: 'XOR', x: 0, z: -5.5 },
      { id: 'g2', type: 'AND', x: 0, z: 5.5 },
    ],
    switches: [
      { id: 'A', label: 'A', x: -10, z: -3.2 },
      { id: 'B', label: 'B', x: -10, z: 3.2 },
    ],
    bulbs: [
      { id: 'bulb0', label: '和', x: 10, z: -4 },
      { id: 'bulb1', label: '进位', x: 10, z: 4 },
    ],
    targetTruth: [
      { A: 0, B: 0, out: [0, 0] },
      { A: 0, B: 1, out: [1, 0] },
      { A: 1, B: 0, out: [1, 0] },
      { A: 1, B: 1, out: [0, 1] },
    ],
    solution: [
      ['A', 'g1:in1'],
      ['B', 'g1:in2'],
      ['g1:out', 'bulb0:in'],
      ['A', 'g2:in1'],
      ['B', 'g2:in2'],
      ['g2:out', 'bulb1:in'],
    ],
    knowledge: {
      tag: '第 6 关 · 加法电路',
      title: '半加器：让计算机做加法',
      facts: [
        '两个二进制位相加：0+0=00，0+1=01，1+0=01，1+1=10。',
        '异或门输出低位"和"，与门输出向高位的"进位"。',
        '把多个半加器连起来，就是能加多位二进制数的加法器。',
      ],
    },
    quiz: {
      question: '半加器中，表示"进位"的信号由哪个逻辑门产生？',
      options: ['异或门 XOR', '与门 AND', '非门 NOT'],
      answer: 1,
      explain: '只有 1 和 1 相加才会进位，这正好对应"两个输入都为 1 时输出 1"的与门；异或门则给出低位和。',
    },
  },
  {
    id: 'binary',
    kind: 'binary',
    order: 7,
    title: '二进制位权',
    subtitle: '每一位都有不同的"重量"',
    goal: '点击位开关，让二进制数值显示为 1011（十进制 11）。',
    hint: '从左到右四位的权重是 8、4、2、1：8×1 + 4×0 + 2×1 + 1×1 = 11。',
    gates: [],
    switches: [
      { id: 'bit3', label: '8', x: -10, z: -6.3, bit: 8 },
      { id: 'bit2', label: '4', x: -10, z: -2.1, bit: 4 },
      { id: 'bit1', label: '2', x: -10, z: 2.1, bit: 2 },
      { id: 'bit0', label: '1', x: -10, z: 6.3, bit: 1 },
    ],
    bulbs: [],
    targetValue: 11,
    display: { x: 8, z: 0, label: '二进制数值' },
    solution: [],
    knowledge: {
      tag: '第 7 关 · 二进制',
      title: '位权：二进制怎么换成十进制',
      facts: [
        '二进制从左到右每一位的权重是 2 的幂：8、4、2、1。',
        '1011₂ = 8×1 + 4×0 + 2×1 + 1×1 = 11。',
        '计算机里 8 位二进制组成 1 个字节，可以表示 0 ~ 255 共 256 个值。',
      ],
    },
    quiz: {
      question: '二进制 1011 对应的十进制数是多少？',
      options: ['9', '11', '13'],
      answer: 1,
      explain: '按位权展开：8×1 + 4×0 + 2×1 + 1×1 = 8 + 0 + 2 + 1 = 11。',
    },
  },
  {
    id: 'nand',
    kind: 'logic',
    order: 8,
    title: '通用门 NAND',
    subtitle: '一块门搭出所有逻辑',
    goal: '用一枚与非门（NAND）让灯泡在 A = 0 时亮起、A = 1 时熄灭。',
    hint: '把 A 同时接到与非门的两个输入端口，与非门就变成了非门。',
    gates: [{ id: 'g1', type: 'NAND', x: 0, z: 0 }],
    switches: [
      { id: 'A', label: 'A', x: -10, z: -3.2 },
      { id: 'B', label: 'B', x: -10, z: 3.2 },
    ],
    bulbs: [{ id: 'bulb', label: '输出灯', x: 10, z: 0 }],
    targetTruth: [
      { A: 0, B: 0, out: [1] },
      { A: 1, B: 0, out: [0] },
    ],
    solution: [
      ['A', 'g1:in1'],
      ['A', 'g1:in2'],
      ['g1:out', 'bulb:in'],
    ],
    knowledge: {
      tag: '第 8 关 · 通用门',
      title: 'NAND 与芯片',
      facts: [
        '与非门（NAND）先做与运算，再把结果取反。',
        '把同一个输入接到 NAND 的两个输入，它就变成了非门。',
        'NAND 是"通用门"：任何逻辑电路都可以只由 NAND 搭出来；现代 CPU 里有几十亿个晶体管组成的逻辑门。',
      ],
    },
    quiz: {
      question: '关于与非门（NAND），下列说法正确的是？',
      options: ['它不能组合出其他门', '它可以组合出所有逻辑门', '它只能做异或运算'],
      answer: 1,
      explain: 'NAND 被称为通用门：用足够多的 NAND 可以搭出与、或、非、异或等所有逻辑，所以芯片设计经常只使用一种门。',
    },
  },
];

/** 通关知识小结 */
export const SUMMARY_LINES = [
  '二进制：计算机用 0/1 表示信息，一位就是一个 bit。',
  '与门 AND：两个输入都为 1 时，输出才是 1。',
  '或门 OR：只要有一个输入为 1，输出就是 1。',
  '非门 NOT：输出与输入相反，1 变 0、0 变 1。',
  '异或门 XOR：两个输入不同时输出 1，相同时输出 0。',
  '半加器：异或得到"和"，与门得到"进位"，是加法器的基本单元。',
  '位权：二进制每一位的权重是 8、4、2、1…… 1011₂ = 11。',
  '通用门：NAND 可以组合出所有逻辑，芯片由海量逻辑门组成。',
];
