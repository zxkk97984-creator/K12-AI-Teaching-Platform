// =============================================================================
// 《梯度峡谷 · Gradient Canyon》—— 关卡数据与教学内容
//
// 设计说明：
//  - 每关的“地形”就是一张损失函数曲面 L(x, y)，谷底 = 损失最小处。
//  - 数学形式统一由若干项叠加而成（碗形、凸起/凹坑高斯、波纹正弦），
//    这样既好调参，也方便数值求梯度（中心差分）。
//  - 游戏里显示的“损失值”统一换算为：loss = 原始函数值 − 本关全局最小值，
//    所以 0 就是谷底；目标阈值即“离谷底还差多少”。
//  - lrScale 是“学习率缩放系数”：参数更新量 = 学习率 × lrScale × 梯度。
//    它相当于把屏幕上 1 格参数坐标定义成若干“公式单位”，让 0.01~1.00 的
//    学习率滑块在同一套操作下手感一致；知识卡里的公式仍按原始函数书写。
//  - 6 关的地形系数、默认学习率与目标阈值都经过数值模拟（见 README），
//    确保：合理的默认/调整后学习率能在步数上限内收敛；过小会太慢；
//    过大会震荡或发散；第 5、6 关会被浅坑困住。
// =============================================================================

export const GAME_TITLE = '梯度峡谷';
export const GAME_SUBTITLE = 'GRADIENT CANYON · 机器学习探索计划';
export const GAME_KICKER = 'K12 · 机器学习 3D 互动科普游戏';
export const GAME_INTRO =
  '在机器学习里，模型通过“不断犯错”来学习：损失函数衡量它错得有多离谱，梯度告诉它下坡的方向，学习率决定每一步迈多大。你眼前的每一座山谷，都是一张损失函数曲面。操控发光的参数球，沿着梯度的反方向一步步下降，把损失降到谷底。';

export const GAME_GOALS = [
  ['观察', '读懂损失曲面，找到谷底位置'],
  ['调参', '拨动学习率，观察收敛与震荡'],
  ['理解', '掌握梯度下降的完整思路'],
];

export const START_CONTROLS =
  '鼠标拖拽旋转视角 · 滚轮缩放 · 空格下降一步 · Tab 档案库 · H 操作说明';

export const TOTAL_LEVELS = 6;

// -----------------------------------------------------------------------------
// 地形求值工具（world.js / main.js 共用）
// -----------------------------------------------------------------------------

/** 计算某一关地形在参数 (x, y) 处的原始函数值 */
export function evalRawHeight(level, x, y) {
  let sum = level.offset || 0;
  for (const term of level.terms) {
    switch (term.type) {
      case 'bowl': {
        const dx = x - (term.cx || 0);
        const dy = y - (term.cy || 0);
        sum += term.ax * dx * dx + term.ay * dy * dy;
        break;
      }
      case 'gauss': {
        const dx = x - term.cx;
        const dy = y - term.cy;
        sum += term.amp * Math.exp(-(dx * dx + dy * dy) / (2 * term.sigma * term.sigma));
        break;
      }
      case 'ripple': {
        sum += term.amp * Math.sin(term.fx * x + term.px) * Math.cos(term.fy * y + term.py);
        break;
      }
      default:
        break;
    }
  }
  return sum;
}

/** 数值梯度（中心差分） */
export function numericGradient(level, x, y, h = 0.02) {
  return {
    gx: (evalRawHeight(level, x + h, y) - evalRawHeight(level, x - h, y)) / (2 * h),
    gy: (evalRawHeight(level, x, y + h) - evalRawHeight(level, x, y - h)) / (2 * h),
  };
}

/**
 * 在关卡范围内搜索全局最小值。
 * 先粗网格扫描，再逐步缩小步长做局部细化，精度足以支撑阈值判定与画面标记。
 */
export function findGlobalMin(level) {
  const bounds = level.bounds;
  let best = { value: Infinity, x: 0, y: 0 };
  const samples = 220;
  for (let i = 0; i <= samples; i += 1) {
    const x = -bounds + (2 * bounds * i) / samples;
    for (let j = 0; j <= samples; j += 1) {
      const y = -bounds + (2 * bounds * j) / samples;
      const value = evalRawHeight(level, x, y);
      if (value < best.value) best = { value, x, y };
    }
  }
  let step = (2 * bounds) / samples;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
  ];
  for (let iter = 0; iter < 80; iter += 1) {
    let improved = false;
    for (const [dx, dy] of dirs) {
      const x = best.x + dx * step;
      const y = best.y + dy * step;
      const value = evalRawHeight(level, x, y);
      if (value < best.value - 1e-12) {
        best = { value, x, y };
        improved = true;
      }
    }
    if (!improved) step *= 0.5;
    if (step < 1e-7) break;
  }
  return best;
}

// -----------------------------------------------------------------------------
// 关卡定义
// -----------------------------------------------------------------------------

export const LEVELS = [
  {
    id: 'canyon-1',
    index: 1,
    name: '入门碗形山谷',
    en: 'THE BOWL',
    concept: '损失函数',
    conceptEn: 'LOSS FUNCTION',
    stateLabel: '读懂损失曲面',
    clue:
      '这是一座圆形的碗形山谷：参数球的坐标 (x, y) 就是它的位置，地面高度就是损失值。越靠近中心，损失越小。先按几次「下降一步」，看看损失曲线怎么变化。',
    hint: '本关没有陷阱，大胆点击「下降一步」。注意观察：球的位置和损失值是一一对应的。',
    formulaText: 'L(x, y) = 0.02·(x² + y²)',
    goalText: '把损失降到 0.20 以下，找到碗底',
    terms: [{ type: 'bowl', ax: 0.02, ay: 0.02 }],
    start: { x: 6, y: 6 },
    bounds: 20,
    targetLoss: 0.2,
    maxSteps: 40,
    defaultLearningRate: 0.15,
    lrScale: 18,
    heightScale: 1.25,
    heightCap: 3.2,
    colorCap: 2.4,
    startLoss: 1.44,
    landmarks: [],
    knowledge: {
      tag: '第 1 关 · 损失函数',
      kicker: 'CONCEPT 01 · LOSS FUNCTION',
      title: '损失函数：模型离正确答案有多远',
      lead: '把损失函数想象成一张地形图：参数是地面上的位置，损失就是那里的海拔。',
      facts: [
        '损失函数（Loss Function）用来衡量模型的预测和正确答案差多少：损失越小，说明预测越接近正确结果。',
        '训练的目标，就是不断调整参数，让损失函数的值尽量小——在游戏里就是“走到海拔最低的谷底”。',
        '参数 (x, y) 每改变一点，损失就跟着变；地形的高度差，就是损失函数在不同参数下的取值。',
      ],
      stats: [
        ['本关地形', 'L = 0.02(x² + y²)'],
        ['谷底位置', '(0, 0)，L = 0'],
        ['起点损失', '1.440'],
        ['目标阈值', 'L ≤ 0.20'],
      ],
      note: '碗形山谷的谷底就是 L 最小的点。梯度下降要做的第一件事，就是“认路”——知道哪边海拔更低。',
    },
    quiz: {
      question: '在《梯度峡谷》里，地形的“海拔高度”对应机器学习里的什么？',
      options: ['损失函数的值', '学习率的大小', '训练用的步数'],
      answer: 0,
      explain:
        '地形高度就是损失函数的值。模型参数决定站在哪个位置，损失值决定海拔；训练就是找海拔最低的地方，让损失最小。',
    },
  },
  {
    id: 'canyon-2',
    index: 2,
    name: '椭圆山谷',
    en: 'THE ELLIPSE',
    concept: '梯度与学习率',
    conceptEn: 'GRADIENT & LEARNING RATE',
    stateLabel: '寻找下坡方向',
    clue:
      '这座山谷是椭圆形的：x 方向的坡度比 y 方向陡得多。球会沿着“梯度反方向”滚动，但一步迈多远由学习率决定。先观察球到底往哪边滚。',
    hint: '坡度陡的方向，梯度分量的绝对值更大。把学习率调到 1.00 试试，会发生什么？',
    formulaText: 'L(x, y) = 0.03x² + 0.008y²',
    goalText: '把损失降到 0.05 以下',
    terms: [
      { type: 'bowl', ax: 0.03, ay: 0.008 },
    ],
    start: { x: -7, y: 5 },
    bounds: 20,
    targetLoss: 0.05,
    maxSteps: 40,
    defaultLearningRate: 0.1,
    lrScale: 40,
    heightScale: 0.72,
    heightCap: 2.1,
    colorCap: 1.8,
    startLoss: 1.67,
    landmarks: [],
    knowledge: {
      tag: '第 2 关 · 梯度与学习率',
      kicker: 'CONCEPT 02 · GRADIENT DESCENT',
      title: '梯度与学习率：往哪走，走多远',
      lead: '梯度负责“方向”，学习率负责“步长”，两者合在一起就是梯度下降。',
      facts: [
        '梯度是一个向量，它指向损失上升最快的方向；取它的反方向，就是下降最快的方向。',
        '梯度下降的核心公式：参数 ← 参数 − 学习率 × 梯度。每一步都沿着梯度的反方向挪一点。',
        '学习率 α 决定每一步走多远：α 太小走得太慢，α 太大会一步迈过谷底、来回震荡。',
      ],
      stats: [
        ['本关地形', 'L = 0.03x² + 0.008y²'],
        ['坡度对比', 'x 方向约为 y 方向的 3.75 倍'],
        ['目标阈值', 'L ≤ 0.05'],
        ['步数上限', '40 步'],
      ],
      note: '在这座椭圆山谷里，x 方向很陡、y 方向很缓：同样一步，参数在 x 方向移动得更多。这就是“梯度分量大小”带来的差别。',
    },
    quiz: {
      question: '梯度这个向量，指向的是哪个方向？',
      options: ['损失下降最快的方向', '损失上升最快的方向', '随机选中的方向'],
      answer: 1,
      explain:
        '梯度的定义是损失上升最快的方向，所以梯度下降要取它的反方向：参数 ← 参数 − 学习率 × 梯度。本关球往下坡滚，方向就是梯度的反方向。',
    },
  },
  {
    id: 'canyon-3',
    index: 3,
    name: '学习率陷阱',
    en: 'THE TRAP',
    concept: '学习率过大',
    conceptEn: 'UNSTABLE LEARNING RATE',
    stateLabel: '小心步子太大',
    clue:
      '注意：本关的初始学习率被设成了 1.00，这是一个“陷阱”。山谷比上一关更陡，步子太大时球会直接冲过谷底，在两侧来回震荡，甚至被甩出地形。',
    hint: '先点「下降一步」感受一下，再把学习率调小（例如 0.10 左右），让损失稳定下降。',
    formulaText: 'L(x, y) = 0.08·(x² + y²)',
    goalText: '把损失降到 0.10 以下',
    terms: [{ type: 'bowl', ax: 0.08, ay: 0.08 }],
    start: { x: 5, y: 5 },
    bounds: 20,
    targetLoss: 0.1,
    maxSteps: 30,
    defaultLearningRate: 1.0,
    lrScale: 16,
    heightScale: 0.5,
    heightCap: 2.6,
    colorCap: 2.6,
    startLoss: 4.0,
    landmarks: [],
    knowledge: {
      tag: '第 3 关 · 学习率过大',
      kicker: 'CONCEPT 03 · OVERSIZED STEP',
      title: '学习率过大：一步迈过谷底',
      lead: '学习率不是越大越好。步长超过谷底的宽度，就会“冲过头”。',
      facts: [
        '学习率太大时，一步会跨过谷底落到另一侧更高的地方，下一步又跨回来——这就是震荡。',
        '继续加大学习率，损失会一步比一步更大，球甚至会飞出地形，这种现象叫发散。',
        '判断依据就在损失曲线上：曲线不降反升、上下大幅跳动，通常说明学习率偏大，需要调小。',
      ],
      stats: [
        ['本关地形', 'L = 0.08(x² + y²)'],
        ['初始学习率', '1.00（过大）'],
        ['目标阈值', 'L ≤ 0.10'],
        ['步数上限', '30 步'],
      ],
      note: '把学习率调小，球就不会冲过谷底。稳定收敛的前提是：每一步的移动量要和地形的陡峭程度相匹配。',
    },
    quiz: {
      question: '参数球在谷底两侧来回大幅跳动，损失不降反升，最可能的原因是什么？',
      options: ['学习率过大，一步跨过了谷底', '学习率过小，走得太慢', '损失函数写错了'],
      answer: 0,
      explain:
        '学习率太大时，一步的移动量超过了谷底的“宽度”，球从一侧跳到另一侧，损失反而变大。把学习率调小，步长合适后就能稳定下降。',
    },
  },
  {
    id: 'canyon-4',
    index: 4,
    name: '狭长峡谷',
    en: 'THE LONG VALLEY',
    concept: '训练步数与收敛',
    conceptEn: 'CONVERGENCE',
    stateLabel: '控制训练步数',
    clue:
      '这条峡谷又窄又长：横向（y）非常平缓，纵向（x）相对陡峭。参数要在平缓方向挪很久，才走得到谷底。学习率太小会“磨蹭”，太大又会在陡的方向震荡。',
    hint: '试试 0.40 左右。如果曲线几乎不动，说明学习率太小；如果曲线上下跳，说明太大。',
    formulaText: 'L(x, y) = 0.05x² + 0.004y²',
    goalText: '在 40 步内把损失降到 0.05 以下',
    terms: [{ type: 'bowl', ax: 0.05, ay: 0.004 }],
    start: { x: 8, y: 18 },
    bounds: 22,
    targetLoss: 0.05,
    maxSteps: 40,
    defaultLearningRate: 0.4,
    lrScale: 20,
    heightScale: 0.46,
    heightCap: 2.4,
    colorCap: 2.4,
    startLoss: 4.496,
    landmarks: [],
    knowledge: {
      tag: '第 4 关 · 训练步数与收敛',
      kicker: 'CONCEPT 04 · CONVERGENCE',
      title: '收敛：损失稳定在很低的位置',
      lead: '训练不会无限进行。我们要在有限的步数内，把损失降到足够低。',
      facts: [
        '损失下降到接近最小值、并且基本不再变化，叫作收敛；本关用“损失 ≤ 0.05”作为收敛的判定标准。',
        '平缓的方向梯度小，参数移动得慢：这一步可能要重复很多次，所以训练需要一定的步数。',
        '训练步数（迭代次数）越多，消耗的计算资源越多。学习率合适，才能在有限步数内收敛。',
      ],
      stats: [
        ['本关地形', 'L = 0.05x² + 0.004y²'],
        ['方向差异', '陡方向曲率约为缓方向的 12.5 倍'],
        ['目标阈值', 'L ≤ 0.05'],
        ['步数上限', '40 步'],
      ],
      note: '收敛不是“某一步突然完成”，而是损失曲线逐渐变平、稳定在低位的过程。看曲线比看单个数更有用。',
    },
    quiz: {
      question: '损失曲线很长时间几乎不下降，参数球每一步只挪动一点点，最可能的原因是？',
      options: ['学习率过小，收敛太慢', '学习率过大，正在震荡', '已经到达全局最优'],
      answer: 0,
      explain:
        '学习率太小，每一步的移动量很小，虽然方向没错，但需要非常多步才能到达谷底。适当调大学习率（又不至于震荡）可以加快收敛。',
    },
  },
  {
    id: 'canyon-5',
    index: 5,
    name: '双坑迷局',
    en: 'THE TWO PITS',
    concept: '局部最优与全局最优',
    conceptEn: 'LOCAL VS GLOBAL MINIMUM',
    stateLabel: '别被浅坑骗了',
    clue:
      '前方有两座坑：右边是一个又窄又浅的小坑，左边是一个又宽又深的大坑。起点就在浅坑附近。小心——如果一步迈得太小，球会舒舒服服地停在小坑里。',
    hint: '如果损失不再下降、球停住了，说明它掉进了浅坑（局部最优）。重试本关，并把学习率调大一些（例如 0.50～0.70），让球一次性越过浅坑。',
    formulaText: 'L = 0.01(x² + y²) − 1.6·G(浅坑) − 4.5·G(深坑)',
    goalText: '越过浅坑，把损失降到 0.20 以下',
    terms: [
      { type: 'bowl', ax: 0.01, ay: 0.01 },
      { type: 'gauss', cx: 6, cy: 0, amp: -1.6, sigma: 0.9 },
      { type: 'gauss', cx: -6, cy: 0, amp: -4.5, sigma: 3.2 },
    ],
    start: { x: 8.5, y: 0.5 },
    bounds: 20,
    targetLoss: 0.2,
    maxSteps: 45,
    defaultLearningRate: 0.1,
    lrScale: 6,
    heightScale: 0.42,
    heightCap: 1.9,
    colorCap: 2.6,
    startLoss: 4.852,
    landmarks: [
      { x: 5.94, y: 0, label: '浅坑 · 局部最优', kind: 'trap' },
    ],
    knowledge: {
      tag: '第 5 关 · 局部最优与全局最优',
      kicker: 'CONCEPT 05 · LOCAL MINIMUM',
      title: '局部最优：脚下没坡，不代表已到谷底',
      lead: '梯度下降只看脚下这一小片地形，很容易被小坑“骗”住。',
      facts: [
        '球停在较浅的小坑里，那里坡度接近 0、确实无法继续下降，但损失并不是最小值——这个位置叫局部最优。',
        '整张地形里损失最低的位置叫全局最优。局部最优不等于全局最优，这是优化中很常见的困难。',
        '跳出局部最优的常见办法：在到达之前用更大的步长越过浅坑、换一个初始位置，或使用带动量等改进的优化方法（进阶内容）。',
      ],
      stats: [
        ['浅坑损失', '约 2.91（局部最优）'],
        ['深坑损失', '0（全局最优）'],
        ['目标阈值', 'L ≤ 0.20'],
        ['步数上限', '45 步'],
      ],
      note: '固定学习率的梯度下降一旦精确停在小坑底部，梯度为 0，就再也走不出来了。实际训练里常用更好的初始化、合适的学习率安排或动量来缓解这个问题。',
    },
    quiz: {
      question: '参数球停在一个小坑底部，此时坡度几乎为 0、无法继续下降，但损失并不是最小。这属于什么情况？',
      options: ['局部最优', '已经收敛到全局最优', '学习率过大导致发散'],
      answer: 0,
      explain:
        '小坑底部梯度接近 0，球停在那里，但小坑不是整张地形的最低点，所以只是局部最优。要到达全局最优，需要在到达之前用合适的步长越过它，或换一个起点。',
    },
  },
  {
    id: 'canyon-6',
    index: 6,
    name: '群峰综合挑战',
    en: 'THE FINAL RIDGE',
    concept: '收敛与训练调参',
    conceptEn: 'TRAINING PRACTICE',
    stateLabel: '综合运用前五关知识',
    clue:
      '最后一片地形由多个山峰和凹坑叠加而成：起点附近就藏着一个窄坑，远处还有更深的谷底。没有唯一“正确”的学习率，你要根据损失曲线的表现，边观察边调整。',
    hint: '初始学习率偏小，球会卡在窄坑里。试着把它调到 0.30～0.60 之间；如果损失上下乱跳，说明太大了。',
    formulaText: 'L = 0.016(x²+y²) + 多个高斯峰/坑 + 波纹',
    goalText: '把损失降到 0.15 以下',
    terms: [
      { type: 'bowl', ax: 0.016, ay: 0.016 },
      { type: 'gauss', cx: 8, cy: 3.5, amp: -2.6, sigma: 1.1 },
      { type: 'gauss', cx: 0, cy: -6, amp: -3.4, sigma: 3.2 },
      { type: 'gauss', cx: 0, cy: 4, amp: 1.2, sigma: 2.2 },
      { type: 'ripple', amp: 0.25, fx: 0.5, fy: 0.5, px: 0.3, py: -0.2 },
    ],
    start: { x: 12, y: 8 },
    bounds: 20,
    targetLoss: 0.15,
    maxSteps: 45,
    defaultLearningRate: 0.08,
    lrScale: 8,
    heightScale: 0.36,
    heightCap: 2.4,
    colorCap: 3.2,
    startLoss: 6.29,
    landmarks: [
      { x: 7.2, y: 3.1, label: '窄坑 · 容易困住小球', kind: 'trap' },
    ],
    knowledge: {
      tag: '第 6 关 · 收敛与训练调参',
      kicker: 'CONCEPT 06 · TRAINING PRACTICE',
      title: '训练调参：边观察，边调整',
      lead: '真实训练不是一次就成功，而是根据损失曲线不断调整的循环。',
      facts: [
        '综合运用前五关：先看损失曲面的整体形状，再判断当前学习率是“太小、太大还是刚好”。',
        '学习率太小会卡在局部小坑或走得太慢；太大又会在陡坡震荡甚至飞出地形。合适的范围往往需要试出来。',
        '实践中常用“观察损失曲线 → 调整学习率或步数 → 再观察”的循环；有时还会使用学习率衰减、动量等改进方法。',
      ],
      stats: [
        ['地形结构', '碗形 + 3 个高斯峰/坑 + 波纹'],
        ['起点损失', '约 6.29'],
        ['目标阈值', 'L ≤ 0.15'],
        ['步数上限', '45 步'],
      ],
      note: '没有一套参数能适用于所有地形。能读懂损失曲线、根据现象判断原因，才是真正的“调参”能力。',
    },
    quiz: {
      question: '下面哪种做法最接近真实的“训练调参”过程？',
      options: [
        '先设定一个学习率，观察损失曲线，再按需要调大或调小',
        '直接把学习率拉到最大，训练一步就结束',
        '只要步数够多，学习率设多少都无所谓',
      ],
      answer: 0,
      explain:
        '真实训练中，我们会先选一个初始学习率，观察损失曲线：下降太慢就调大，震荡不降就调小，如此反复。学习率和步数都会影响最终的收敛效果。',
    },
  },
];

/** 通关时的知识小结（与 6 张知识卡一一对应） */
export const SUMMARY_LINES = [
  '损失函数：衡量预测与正确答案的差距，训练就是让损失变小。',
  '梯度指向损失上升最快的方向，沿其反方向更新参数就是梯度下降。',
  '学习率决定每一步的步长：太小收敛慢，太大会震荡。',
  '步子太大跨过谷底会来回震荡，继续加大甚至会发散、飞出地形。',
  '局部最优是“小坑”，全局最优是整张地形的最低点；梯度下降可能被困在局部最优。',
  '收敛 = 损失稳定在低位；训练要在有限步数内观察损失曲线、调整学习率。',
];

export const FAIL_REASONS = {
  diverge: {
    title: '震荡发散了',
    kicker: 'DIVERGED · 学习率过大',
    body: '球被甩出了地形边界：一步迈得太大，损失不但没有下降，反而越来越大。学习率与地形的陡峭程度不匹配时，就会出现这种“发散”。',
    advice: '把学习率调小一些，再重试本关。',
  },
  slow: {
    title: '步数用完了',
    kicker: 'TOO SLOW · 收敛太慢',
    body: '损失在下降，但速度太慢，没能在步数上限内到达谷底。通常是因为学习率偏小，或者地形在某个方向上特别平缓。',
    advice: '把学习率调大一点（注意不要太大），再重试本关。',
  },
  oscillate: {
    title: '一直在震荡',
    kicker: 'OSCILLATION · 学习率过大',
    body: '损失曲线没有稳定下降，球在谷底两侧来回跳动。步长超过了谷底的宽度，所以总也停不下来。',
    advice: '把学习率调小一些，让每一步的移动量和坡度匹配。',
  },
  stuck: {
    title: '掉进了浅坑',
    kicker: 'LOCAL MINIMUM · 局部最优',
    body: '球停在了小坑底部：这里的坡度几乎为 0，梯度下降没有“推力”再往前走，但损失还不是全局最小。',
    advice: '重试本关，并把学习率调大一些，让球在到达浅坑前就凭惯性越过去。',
  },
};

/** 操作说明里的按键表 */
export const HELP_ROWS = [
  ['鼠标左键拖拽', '环绕旋转视角'],
  ['鼠标滚轮', '拉近 / 拉远视角'],
  ['<kbd>空格</kbd> / 「下降一步」', '让参数球沿梯度反方向下降一步'],
  ['<kbd>R</kbd>', '重置本关（球回到起点）'],
  ['<kbd>Tab</kbd>', '打开知识档案库'],
  ['<kbd>H</kbd>', '打开本操作说明'],
  ['<kbd>Esc</kbd>', '关闭当前面板'],
];

export const HELP_NOTES = [
  '本作把参数坐标 (x, y) 映射到一片 3D 地形上：地形高度 = 损失值。参数更新公式为「参数 ← 参数 − 学习率 × 梯度」，梯度用中心差分数值计算。',
  '为了让 0.01～1.00 的学习率在同一套操作下手感一致，每一关按地形尺度设了一个缩放系数（相当于重新定义了参数坐标的单位）；知识卡中的公式仍按原始函数书写，不影响教学含义。',
  '超过关卡显示上限的高处地形做了截断显示（颜色与高度封顶），这只是一处可视化处理，不会改变损失的数值与梯度计算。',
];
