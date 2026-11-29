// 临时调参脚本（不进入交付物，调完删除）
function evalHeight(level, x, y) {
  let sum = level.const || 0;
  for (const t of level.terms) {
    if (t.k === 'b') {
      sum += t.ax * (x - (t.cx || 0)) ** 2 + t.ay * (y - (t.cy || 0)) ** 2;
    } else if (t.k === 'g') {
      const dx = x - t.cx;
      const dy = y - t.cy;
      sum += t.amp * Math.exp(-(dx * dx + dy * dy) / (2 * t.s * t.s));
    } else if (t.k === 'lin') {
      sum += t.ax * x + t.ay * y;
    }
  }
  return sum;
}
function grad(level, x, y, h = 0.02) {
  return [
    (evalHeight(level, x + h, y) - evalHeight(level, x - h, y)) / (2 * h),
    (evalHeight(level, x, y + h) - evalHeight(level, x, y - h)) / (2 * h),
  ];
}
function minInfo(level, bounds) {
  let best = { value: Infinity, x: 0, y: 0 };
  const n = 260;
  for (let i = 0; i <= n; i += 1) {
    for (let j = 0; j <= n; j += 1) {
      const x = -bounds + (2 * bounds * i) / n;
      const y = -bounds + (2 * bounds * j) / n;
      const v = evalHeight(level, x, y);
      if (v < best.value) best = { value: v, x, y };
    }
  }
  // 局部细化
  let step = (2 * bounds) / n;
  for (let iter = 0; iter < 60; iter += 1) {
    let improved = false;
    for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step], [step, step], [-step, -step], [step, -step], [-step, step]]) {
      const x = best.x + dx;
      const y = best.y + dy;
      const v = evalHeight(level, x, y);
      if (v < best.value - 1e-12) {
        best = { value: v, x, y };
        improved = true;
      }
    }
    if (!improved) step *= 0.5;
    if (step < 1e-6) break;
  }
  return best;
}
function simulate(level, lr) {
  const bounds = level.bounds;
  const min = level.min;
  const lossAt = (x, y) => evalHeight(level, x, y) - min.value;
  let x = level.start[0];
  let y = level.start[1];
  const startLoss = lossAt(x, y);
  const trail = [];
  let g = grad(level, x, y);
  for (let step = 0; step < level.maxSteps; step += 1) {
    const [gx, gy] = g;
    x -= lr * level.K * gx;
    y -= lr * level.K * gy;
    const loss = lossAt(x, y);
    trail.push(loss);
    if (loss <= level.target) return { ok: true, steps: step + 1, loss, x, y, startLoss, trail };
    if (Math.abs(x) > bounds * 0.98 || Math.abs(y) > bounds * 0.98 || loss > startLoss * 3 + 1) {
      return { ok: false, reason: 'diverge', steps: step + 1, loss, x, y, startLoss, trail };
    }
    g = grad(level, x, y);
    if (Math.hypot(g[0], g[1]) < 1e-4) {
      return { ok: false, reason: 'stuck', steps: step + 1, loss, x, y, startLoss, trail };
    }
  }
  return { ok: false, reason: 'slow', steps: level.maxSteps, loss: lossAt(x, y), x, y, startLoss, trail };
}

const levels = [
  {
    name: 'L1 碗形',
    terms: [{ k: 'b', ax: 0.02, ay: 0.02 }],
    start: [6, 6], target: 0.2, maxSteps: 40, K: 18, defLR: 0.15, bounds: 20,
  },
  {
    name: 'L2 椭圆',
    terms: [{ k: 'b', ax: 0.03, ay: 0.008 }],
    start: [-7, 5], target: 0.05, maxSteps: 40, K: 40, defLR: 0.10, bounds: 20,
  },
  {
    name: 'L3 陡碗',
    terms: [{ k: 'b', ax: 0.08, ay: 0.08, const: -3 }],
    start: [5, 5], target: 0.1, maxSteps: 30, K: 16, defLR: 0.1, bounds: 20,
  },
  {
    name: 'L4 狭长',
    terms: [{ k: 'b', ax: 0.05, ay: 0.004 }],
    start: [8, 18], target: 0.05, maxSteps: 40, K: 20, defLR: 0.4, bounds: 22,
  },
  {
    name: 'L5 双坑',
    terms: [
      { k: 'b', ax: 0.01, ay: 0.01 },
      { k: 'g', cx: 6, cy: 0, amp: -1.6, s: 0.9 },
      { k: 'g', cx: -6, cy: 0, amp: -4.5, s: 3.2 },
    ],
    start: [8.5, 0.5], target: 0.2, maxSteps: 45, K: 6, defLR: 0.05, bounds: 20,
  },
  {
    name: 'L6 多峰',
    terms: [
      { k: 'b', ax: 0.015, ay: 0.015 },
      { k: 'g', cx: -5, cy: -4, amp: -2.2, s: 2.2 },
      { k: 'g', cx: 6, cy: 6, amp: -1.2, s: 1.4 },
      { k: 'g', cx: 0, cy: 8, amp: 1.0, s: 2.0 },
      { k: 'g', cx: 9, cy: -7, amp: 0.9, s: 2.2 },
    ],
    start: [9, 8], target: 0.15, maxSteps: 45, K: 8, defLR: 0.25, bounds: 20,
  },
];

for (const level of levels) {
  level.min = minInfo(level, level.bounds);
  console.log(`\n=== ${level.name}  min=${level.min.value.toFixed(3)} at (${level.min.x.toFixed(2)}, ${level.min.y.toFixed(2)})  起点loss=${(evalHeight(level, ...level.start) - level.min.value).toFixed(3)}`);
  for (const lr of [0.01, 0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1.0]) {
    const r = simulate(level, lr);
    const tag = r.ok ? `OK  ${String(r.steps).padStart(2)} 步  loss=${r.loss.toFixed(4)}` : `${r.reason} @${r.steps} 步 loss=${r.loss.toFixed(3)}`;
    console.log(`  lr=${lr.toFixed(2)}  ${tag}`);
  }
  const d = simulate(level, level.defLR);
  console.log(`  默认 lr=${level.defLR}:`, d.ok ? `通过 ${d.steps} 步` : `${d.reason}`);
}
