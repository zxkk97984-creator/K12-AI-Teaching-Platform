// =============================================================================
// 边界实验室 · Boundary Lab —— 关卡数据与教学内容
// 说明：
//  - 本作是机器学习"分类"问题的 3D 互动实验：每个样本有 2 个特征，
//    分别对应数据空间地面上的 x、z 两个坐标；颜色代表类别标签（0 = 蓝类，1 = 红类）。
//  - 决策平面由「角度（法线方向）」与「偏移（沿法线的平移量，即偏置）」确定：
//        法线 n = (cosθ, 0, sinθ)        θ = 角度
//        平面方程：x·cosθ + z·sinθ = offset
//        预测规则：score = x·cosθ + z·sinθ − offset，score ≥ 0 判为红类，否则蓝类。
//  - 所有样本使用固定随机种子生成，保证每次打开游戏数据完全一致（可重现）。
//  - 每关包含：样本数据、目标、提示文案、知识卡（3 条核心事实 + 关键概念）与测验。
// =============================================================================

export const GAME_TITLE = '边界实验室';
export const GAME_SUBTITLE = 'BOUNDARY LAB · 机器学习启蒙计划';
export const GAME_INTRO =
  '数据空间里漂浮着红色、蓝色两类发光样本，每一个小球都是一条数据。你面前的全息决策平面，就是分类模型用来划分类别的"边界"。旋转它的角度、平移它的位置，让准确率达到目标，再通过每一关的知识校验。';

export const LEVEL_COUNT_TITLE = '6';

// -----------------------------------------------------------------------------
// 伪随机数（固定种子，保证样本可重现）
// -----------------------------------------------------------------------------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEG = Math.PI / 180;

/** 三角分布随机数：中间多、两边少，比均匀分布更像真实数据的聚集形态 */
function pseudoGaussian(rng) {
  return (rng() + rng() + rng() - 1.5) / 1.5;
}

/** 规范化角度到 (−180, 180] */
export function normalizeAngle(angle) {
  let value = angle % 360;
  if (value > 180) value -= 360;
  if (value <= -180) value += 360;
  return value;
}

/** 把「沿法线的距离 u」和「沿边界的距离 v」转换回世界坐标 x / z */
function toWorld(u, v, theta) {
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  return { x: u * cos - v * sin, z: u * sin + v * cos };
}

/**
 * 生成"两条带状分布"的样本（线性可分或只含少量噪声）。
 * 蓝类位于 offset 的负侧，红类位于 offset 的正侧。
 */
function buildBandSamples(config, levelTag) {
  const {
    seed,
    angleDeg,
    offset,
    nearGap,
    farGap,
    vSpread,
    blueCount,
    redCount,
    noise = [],
  } = config;
  const rng = mulberry32(seed);
  const theta = angleDeg * DEG;
  const samples = [];
  let blueIndex = 0;
  let redIndex = 0;
  let noiseIndex = 0;

  const pushSample = (classId, u, v, isNoise) => {
    const point = toWorld(u, v, theta);
    const label = classId === 'red' ? 1 : 0;
    let id;
    if (isNoise) {
      noiseIndex += 1;
      id = `${levelTag}-N${String(noiseIndex).padStart(2, '0')}`;
    } else if (classId === 'red') {
      redIndex += 1;
      id = `${levelTag}-R${String(redIndex).padStart(2, '0')}`;
    } else {
      blueIndex += 1;
      id = `${levelTag}-B${String(blueIndex).padStart(2, '0')}`;
    }
    samples.push({
      id,
      classId,
      label,
      x: Number(point.x.toFixed(3)),
      z: Number(point.z.toFixed(3)),
      // 样本悬浮在地面上方：高度只为 3D 观感，不代表第三个特征
      y: Number((1.0 + rng() * 1.9).toFixed(3)),
      bobPhase: Number((rng() * Math.PI * 2).toFixed(4)),
      bobSpeed: Number((0.55 + rng() * 0.65).toFixed(4)),
      isNoise,
    });
  };

  for (let i = 0; i < blueCount; i += 1) {
    const u = offset - farGap + rng() * (farGap - nearGap);
    const v = pseudoGaussian(rng) * vSpread;
    pushSample('blue', u, v, false);
  }
  for (let i = 0; i < redCount; i += 1) {
    const u = offset + nearGap + rng() * (farGap - nearGap);
    const v = pseudoGaussian(rng) * vSpread;
    pushSample('red', u, v, false);
  }
  for (const item of noise) {
    pushSample(item.classId, item.u, item.v, true);
  }

  return samples;
}

/**
 * 生成"环形分布"样本（线性不可分）：内圈红类，外圈蓝类。
 * 任何一块平面（二维空间中的一条直线）都无法把内圈完全包起来。
 */
function buildRingSamples(config, levelTag) {
  const { seed, innerRadius, innerCount, outerRadius, outerCount } = config;
  const rng = mulberry32(seed);
  const samples = [];
  const build = (classId, index, radiusRange, prefix) => {
    const angle = rng() * Math.PI * 2;
    const radius = radiusRange[0] + rng() * (radiusRange[1] - radiusRange[0]);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    samples.push({
      id: `${levelTag}-${prefix}${String(index + 1).padStart(2, '0')}`,
      classId,
      label: classId === 'red' ? 1 : 0,
      x: Number(x.toFixed(3)),
      z: Number(z.toFixed(3)),
      y: Number((1.0 + rng() * 1.9).toFixed(3)),
      bobPhase: Number((rng() * Math.PI * 2).toFixed(4)),
      bobSpeed: Number((0.55 + rng() * 0.65).toFixed(4)),
      isNoise: false,
    });
  };
  for (let i = 0; i < innerCount; i += 1) build('red', i, innerRadius, 'R');
  for (let i = 0; i < outerCount; i += 1) build('blue', i, outerRadius, 'B');
  return samples;
}

// -----------------------------------------------------------------------------
// 六关配置
// -----------------------------------------------------------------------------
const RAW_LEVELS = [
  // ------------------------------ 第 1 关 ------------------------------
  {
    id: 'classify',
    name: '初识分类',
    en: 'CLASSIFY',
    kicker: 'LEVEL 01 · 分类与特征',
    brief:
      '红、蓝两类样本漂浮在数据空间里。转动中间的决策平面，让红点和蓝点分别落在平面的两侧，达到 100% 准确率。',
    defaultPlane: { angle: 0, offset: 0 },
    solution: { angle: 28, offset: 0 },
    goalType: 'accuracy',
    targetPercent: 100,
    goalText: '准确率 ≥ 100%',
    sampleConfig: {
      kind: 'bands',
      seed: 11001,
      angleDeg: 28,
      offset: 0,
      nearGap: 3.2,
      farGap: 10.5,
      vSpread: 8.5,
      blueCount: 14,
      redCount: 14,
    },
    knowledge: {
      title: '分类与特征',
      en: 'CLASSIFICATION & FEATURES',
      tag: '第 1 关 · 给样本贴标签',
      summary: '分类模型要学会把每个样本归入正确的类别。',
      facts: [
        '分类任务是把每个样本归入一个事先定好的类别，比如把邮件分成"垃圾邮件"和"正常邮件"。',
        '特征是描述样本的数字。本关每个样本有两个特征：它在地面上的横坐标和纵坐标。',
        '样本球的颜色代表"标签"，也就是正确答案；模型要根据特征来预测标签。',
      ],
      concepts: [
        { term: '分类', en: 'classification', desc: '把样本归入事先定好的类别。' },
        { term: '特征', en: 'feature', desc: '描述样本的数字，是模型的输入。' },
        { term: '标签', en: 'label', desc: '样本的正确类别，是模型要学习的目标。' },
      ],
    },
    quiz: {
      question: '在本游戏中，一个样本的"特征"指的是什么？',
      options: [
        '它在地面上的两个位置坐标',
        '样本球的颜色',
        '模型给出的准确率',
      ],
      answer: 0,
      explain:
        '颜色是标签（正确答案），地面上的两个坐标才是输入模型的特征。分类模型学习的正是"特征 → 标签"的对应关系。',
    },
  },

  // ------------------------------ 第 2 关 ------------------------------
  {
    id: 'boundary',
    name: '更精确的边界',
    en: 'DECISION BOUNDARY',
    kicker: 'LEVEL 02 · 决策边界',
    brief:
      '两类样本靠得更近了，边界必须穿过它们之间的狭窄空隙。仔细微调平面的角度，看看准确率如何变化。',
    defaultPlane: { angle: 90, offset: 0 },
    solution: { angle: -52, offset: 0.5 },
    goalType: 'accuracy',
    targetPercent: 96,
    goalText: '准确率 ≥ 96%',
    sampleConfig: {
      kind: 'bands',
      seed: 22002,
      angleDeg: -52,
      offset: 0.5,
      nearGap: 1.6,
      farGap: 9.2,
      vSpread: 9.5,
      blueCount: 22,
      redCount: 22,
    },
    knowledge: {
      title: '决策边界',
      en: 'DECISION BOUNDARY',
      tag: '第 2 关 · 模型划分空间的线',
      summary: '决策边界把特征空间分成两部分，同一侧的样本会被预测为同一类。',
      facts: [
        '决策边界把特征空间分成两部分：落在同一侧的样本会被模型预测为同一类。',
        '本游戏用地面上的两个方向表示两个特征，所以二维空间里的"一条分界线"，在 3D 里表现为一块竖直的平面。',
        '边界角度的微小变化，会在离边界较远的样本处放大成明显的分类错误，所以要仔细微调。',
      ],
      concepts: [
        { term: '决策边界', en: 'decision boundary', desc: '模型用来划分类别的边界。' },
        { term: '特征空间', en: 'feature space', desc: '由所有特征值构成的空间，样本是其中的点。' },
        { term: '线性模型', en: 'linear model', desc: '决策边界是直线或平面的模型。' },
      ],
    },
    quiz: {
      question: '在本游戏中调整决策平面的"角度"，相当于改变什么？',
      options: [
        '样本的位置',
        '决策边界的倾斜方向',
        '样本的类别',
      ],
      answer: 1,
      explain:
        '角度决定边界的倾斜方向，偏移决定边界离原点的距离；样本的特征和标签都不会随平面改变。',
    },
  },

  // ------------------------------ 第 3 关 ------------------------------
  {
    id: 'bias',
    name: '偏置问题',
    en: 'BIAS',
    kicker: 'LEVEL 03 · 偏置',
    brief:
      '这一关两类样本都偏向原点的一侧。只旋转平面是不够的——你需要用"偏移"把平面整体平移过去。',
    defaultPlane: { angle: 70, offset: 0 },
    solution: { angle: 8, offset: 5.5 },
    goalType: 'accuracy',
    targetPercent: 97,
    goalText: '准确率 ≥ 97%',
    sampleConfig: {
      kind: 'bands',
      seed: 33003,
      angleDeg: 8,
      offset: 5.5,
      nearGap: 2.2,
      farGap: 4.8,
      vSpread: 6.5,
      blueCount: 16,
      redCount: 16,
    },
    knowledge: {
      title: '偏置，让边界离开原点',
      en: 'BIAS',
      tag: '第 3 关 · 边界不一定要经过原点',
      summary: '偏置项让决策边界可以整体平移，数据偏向一侧时必须用到它。',
      facts: [
        '偏置（bias）让决策边界可以离开原点：偏移量越大，边界沿法线方向平移得越远。',
        '当两类样本整体偏向一侧时，只旋转边界没有用，必须用偏置把它平移到两类样本之间。',
        '平面上的黄色箭头表示边界的正侧（法线方向），红类样本应该出现在箭头指向的一侧。',
      ],
      concepts: [
        { term: '偏置', en: 'bias', desc: '边界沿法线方向的平移量，让边界不必经过原点。' },
        { term: '法线', en: 'normal', desc: '垂直于决策平面的方向，决定边界的朝向。' },
        { term: '原点', en: 'origin', desc: '两个特征轴的交点；没有偏置时，边界必须经过原点。' },
      ],
    },
    quiz: {
      question: '只旋转决策平面、不改变偏移，为什么在本关分不开两类样本？',
      options: [
        '因为两类样本整体都在原点的一侧，边界必须平移到它们中间',
        '因为平面的旋转角度范围太小',
        '因为样本的数量太多',
      ],
      answer: 0,
      explain:
        '本关红蓝两组样本都在原点的同一侧，边界如果只能经过原点，就一定会切到其中一类。加上偏置把边界平移过去，才能从两组样本中间穿过。',
    },
  },

  // ------------------------------ 第 4 关 ------------------------------
  {
    id: 'noise',
    name: '噪声样本',
    en: 'NOISE',
    kicker: 'LEVEL 04 · 噪声与准确率',
    brief:
      '数据里混进了少量"噪声"样本：它们的位置和标签互相矛盾。本关目标 92%——不必为个别噪声点过度调整边界。',
    defaultPlane: { angle: 20, offset: 0 },
    solution: { angle: 62, offset: -0.5 },
    goalType: 'accuracy',
    targetPercent: 92,
    goalText: '准确率 ≥ 92%',
    sampleConfig: {
      kind: 'bands',
      seed: 44004,
      angleDeg: 62,
      offset: -0.5,
      nearGap: 1.5,
      farGap: 9.0,
      vSpread: 8.2,
      blueCount: 16,
      redCount: 16,
      noise: [
        { classId: 'red', u: -3.4, v: 2.6 },
        { classId: 'blue', u: 3.1, v: -2.4 },
      ],
    },
    knowledge: {
      title: '噪声与准确率',
      en: 'NOISE & ACCURACY',
      tag: '第 4 关 · 真实数据并不完美',
      summary: '准确率是分类正确的比例；噪声样本要"容忍"，而不是不惜代价地分对。',
      facts: [
        '真实数据不总是"干净"的：可能有少量样本被贴错标签，或者位置本身就很奇怪，这类样本叫噪声。',
        '准确率 = 分类正确的样本数 ÷ 样本总数 × 100%，它是衡量分类模型表现的常用指标。',
        '为了迁就极少数噪声点而大幅调整边界，常常会让更多正常样本被分错，所以边界要"抓大放小"。',
      ],
      concepts: [
        { term: '噪声', en: 'noise', desc: '位置或标签异常、难以正确分类的样本。' },
        { term: '准确率', en: 'accuracy', desc: '分类正确的样本数占样本总数的比例。' },
        { term: '训练数据', en: 'training data', desc: '模型用来学习、调整边界的样本集合。' },
      ],
    },
    quiz: {
      question: '本关里，有些噪声点无论怎么调整边界都很难分对。合理的做法是？',
      options: [
        '继续扭曲边界，直到准确率达到 100%',
        '接受少量错误，让边界尽量分开大多数正常样本',
        '把所有红点都删掉',
      ],
      answer: 1,
      explain:
        '噪声点本身就可能与正常样本互相矛盾，追求 100% 往往会让边界过拟合。92% 的目标就是让我们学会容忍少量噪声，把注意力放在整体规律上。',
    },
  },

  // ------------------------------ 第 5 关 ------------------------------
  {
    id: 'inseparable',
    name: '线性不可分',
    en: 'LINEARLY INSEPARABLE',
    kicker: 'LEVEL 05 · 线性模型的局限',
    brief:
      '内圈是红类、外圈是蓝类。试着转动和移动平面，看看准确率最高能到多少——如果无论怎么摆都分不开，就大胆下结论。',
    defaultPlane: { angle: 0, offset: 0 },
    solution: null,
    goalType: 'infeasible',
    targetPercent: null,
    goalText: '判断这组数据线性不可分',
    sampleConfig: {
      kind: 'ring',
      seed: 55005,
      innerRadius: [1.2, 3.4],
      innerCount: 18,
      outerRadius: [6.6, 9.8],
      outerCount: 24,
    },
    knowledge: {
      title: '线性不可分',
      en: 'LINEARLY INSEPARABLE',
      tag: '第 5 关 · 直线分不开的环形数据',
      summary: '环形分布无法被任何一条直线（一块平面）完全分开，这暴露了线性模型的局限。',
      facts: [
        '内圈一类、外圈另一类的环形分布，找不到任何一条直线（或一块平面）能把它完全分开，这叫做"线性不可分"。',
        '线性分类模型只能产生"直的"决策边界，因此面对线性不可分的数据时，准确率存在上限。',
        '常见处理思路有两种：换用能弯曲边界的非线性模型，或把特征变换到新的空间（例如新增"到中心的距离"这个特征）。',
      ],
      concepts: [
        { term: '线性不可分', en: 'linearly inseparable', desc: '无法用直线/平面完全分开的数据分布。' },
        { term: '非线性模型', en: 'non-linear model', desc: '可以产生弯曲决策边界的模型。' },
        { term: '特征变换', en: 'feature transformation', desc: '把样本映射到新的空间，让原本分不开的数据变得可分。' },
      ],
    },
    quiz: {
      question: '为什么任何一块平面都无法把环形分布完全分开？',
      options: [
        '平面只能把空间分成两个半空间，而环形数据需要一圈封闭的边界',
        '平面只覆盖了地面的一半',
        '样本球的颜色不够醒目',
      ],
      answer: 0,
      explain:
        '一块平面只能把空间切成两个"半空间"，边界是一条直线；而被另一类包围的内圈，需要一圈封闭的边界才能包住，所以无论平面怎么摆，总有一部分样本会被分错。',
    },
  },

  // ------------------------------ 第 6 关 ------------------------------
  {
    id: 'final',
    name: '综合挑战',
    en: 'FINAL CHALLENGE',
    kicker: 'LEVEL 06 · 偏置 + 角度 + 噪声',
    brief:
      '这一关同时考察偏置、角度和噪声：边界要既平移到正确位置、又有正确角度，同时忽略个别噪声点。目标 96%。',
    defaultPlane: { angle: 80, offset: 0 },
    solution: { angle: -22, offset: 3.0 },
    goalType: 'accuracy',
    targetPercent: 96,
    goalText: '准确率 ≥ 96%',
    sampleConfig: {
      kind: 'bands',
      seed: 66006,
      angleDeg: -22,
      offset: 3.0,
      nearGap: 2.2,
      farGap: 4.8,
      vSpread: 7.0,
      blueCount: 24,
      redCount: 24,
      noise: [
        { classId: 'red', u: 1.1, v: 2.2 },
        { classId: 'blue', u: 5.4, v: -2.8 },
      ],
    },
    knowledge: {
      title: '准确率高 ≠ 模型好',
      en: 'OVERFITTING',
      tag: '第 6 关 · 过拟合与泛化',
      summary: '为少数噪声点把边界扭曲，可能换来更高的训练准确率，却损害对新样本的判断。',
      facts: [
        '训练数据里可能混着少量噪声。为了把每个点都分对而让边界剧烈扭曲，这种做法叫做过拟合。',
        '过拟合的模型在训练数据上准确率很高，但遇到新的样本时往往表现更差；我们希望模型学到的是整体规律。',
        '在这类任务中，选择位置合理、给正常样本留有余量的边界，通常比强行追求 100% 更可靠。',
      ],
      concepts: [
        { term: '过拟合', en: 'overfitting', desc: '过度贴合训练数据，反而损害新数据上的表现。' },
        { term: '泛化', en: 'generalization', desc: '模型在新样本上的表现能力。' },
        { term: '噪声', en: 'noise', desc: '位置或标签异常、难以正确分类的样本。' },
      ],
    },
    quiz: {
      question: '如果为了分对一个噪声点，把决策平面大幅度歪曲，最可能发生什么？',
      options: [
        '更多正常样本被分到错误的一侧，整体准确率反而下降',
        '模型会自动学会识别噪声',
        '数据样本会变少',
      ],
      answer: 0,
      explain:
        '边界被少数噪声点"带偏"后，原本可以分对的正常样本可能会被切到错误一侧。这正是过拟合：训练数据上看起来很努力，实际泛化能力反而变差。',
    },
  },
];

// -----------------------------------------------------------------------------
// 生成最终关卡数据
// -----------------------------------------------------------------------------
export const LEVELS = RAW_LEVELS.map((level, index) => {
  const buffer = String(index + 1).padStart(2, '0');
  const levelTag = `L${index + 1}`;
  const samples =
    level.sampleConfig.kind === 'ring'
      ? buildRingSamples(level.sampleConfig, levelTag)
      : buildBandSamples(level.sampleConfig, levelTag);
  const sampleSummary = {
    total: samples.length,
    red: samples.filter((sample) => sample.classId === 'red').length,
    blue: samples.filter((sample) => sample.classId === 'blue').length,
    noise: samples.filter((sample) => sample.isNoise).length,
  };
  return {
    ...level,
    index,
    order: index + 1,
    tag: `第 ${index + 1} 关`,
    levelTag,
    buffer,
    samples,
    sampleSummary,
  };
});

export const TOTAL_LEVELS = LEVELS.length;

// -----------------------------------------------------------------------------
// 通关小结（与六关知识卡一一对应）
// -----------------------------------------------------------------------------
export const SUMMARY_LINES = [
  '分类与特征：把样本归入事先定好的类别；特征是模型的输入，标签是正确答案。',
  '决策边界：模型用边界把特征空间分成两侧，同一侧的样本会被预测为同一类。',
  '偏置：边界不必经过原点，偏移量让边界整体平移，数据偏向一侧时尤其重要。',
  '噪声与准确率：真实数据会有异常样本；准确率是分对的比例，边界要学会"抓大放小"。',
  '线性不可分：环形、异或等分布无法用直线/平面完全分开，需要非线性模型或特征变换。',
  '过拟合：为少数噪声点扭曲边界，训练准确率变高，对新数据的泛化却可能变差。',
];

// 通关评级阈值（满分约 1000 星能）
export const RANK_TABLE = [
  { rank: 'S', min: 900, label: '边界大师' },
  { rank: 'A', min: 780, label: '建模研究员' },
  { rank: 'B', min: 620, label: '实验助教' },
  { rank: 'C', min: 0, label: '见习实验员' },
];

/** 根据分数返回评级 */
export function getRank(score) {
  for (const item of RANK_TABLE) {
    if (score >= item.min) return item;
  }
  return RANK_TABLE[RANK_TABLE.length - 1];
}

// -----------------------------------------------------------------------------
// 分类判定：返回每个样本的预测与整关准确率
// -----------------------------------------------------------------------------
/**
 * @param {Array} samples 样本数组
 * @param {number} angleDeg 决策平面法线角度（度）
 * @param {number} offset 决策平面沿法线的偏移
 * @returns {{percent:number, correct:number, wrong:number, total:number, results:Array, theta:number}}
 */
export function classifySamples(samples, angleDeg, offset) {
  const theta = angleDeg * DEG;
  const nx = Math.cos(theta);
  const nz = Math.sin(theta);
  let correct = 0;
  const results = samples.map((sample) => {
    const score = sample.x * nx + sample.z * nz - offset;
    const prediction = score >= 0 ? 1 : 0;
    const isCorrect = prediction === sample.label;
    if (isCorrect) correct += 1;
    return { id: sample.id, score, prediction, correct: isCorrect };
  });
  const total = samples.length;
  const wrong = total - correct;
  const ratio = total > 0 ? correct / total : 0;
  return {
    percent: Math.round(ratio * 100),
    ratio,
    correct,
    wrong,
    total,
    results,
    theta,
  };
}

/** 关卡目标描述（供调试接口 getTarget 使用） */
export function describeTarget(level) {
  return {
    index: level.index,
    order: level.order,
    id: level.id,
    name: level.name,
    en: level.en,
    goalType: level.goalType,
    targetPercent: level.targetPercent,
    goalText: level.goalText,
    sampleCount: level.samples.length,
    bestSolution: level.solution ? { ...level.solution } : null,
    defaultPlane: { ...level.defaultPlane },
  };
}
