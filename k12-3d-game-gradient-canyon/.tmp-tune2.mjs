// 临时调参脚本 2（不进入交付物，调完删除）
function evalHeight(level, x, y) {
  let sum = level.const || 0;
  for (const t of level.terms) {
    if (t.k === 'b') sum += t.ax * (x - (t.cx || 0)) ** 2 + t.ay * (y - (t.cy || 0)) ** 2;
    else if (t.k === 'g') {
      const dx = x - t.cx;
      const dy = y - t.cy;
      sum += t.amp * Math.exp(-(dx * dx + dy * dy) / (2 * t.s * t.s));
    } else if (t.k === 'lin') sum += t.ax * x + t.ay * y;
    else if (t.k === 'sin') sum += t.amp * Math.sin(t.fx * x + t.px) * Math.cos(t.fy * y + t.py);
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
  const n = 300;
  for (let i = 0; i <= n; i += 1) {
    for (let j = 0; j <= n; j += 1) {
      const x = -bounds + (2 * bounds * i) / n;
      const y = -bounds + (2 * bounds * j) / n;
      const v = evalHeight(level, x, y);
      if (v < best.value) best = { value: v, x, y };
    }
  }
  let step = (2 * bounds) / n;
  for (let iter = 0; iter < 80; iter += 1) {
    let improved = false;
    for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step], [step, step], [-step, -step], [step, -step], [-step, step]]) {
      const x = best.x + dx;
      const y = best.y + dy;
      const v = evalHeight(level, x, y);
      if (v < best.value - 1e-12) { best = { value: v, x, y }; improved = true; }
    }
    if (!improved) step *= 0.5;
    if (step < 1e-7) break;
  }
  return best;
}
function simulate(level, lr, verbose = false) {
  const bounds = level.bounds;
  const min = level.min;
  const lossAt = (x, y) => evalHeight(level, x, y) - min.value;
  let x = level.start[0];
  let y = level.start[1];
  const startLoss = lossAt(x, y);
  if (verbose) console.log(`   start (${x},${y}) loss=${startLoss.toFixed(3)}`);
  let prevLoss = startLoss;
  let flips = 0;
  let prevDx = 0;
  for (let step = 0; step < level.maxSteps; step += 1) {
    const [gx, gy] = grad(level, x, y);
    const nx = x - lr * level.K * gx;
    const ny = y - lr * level.K * gy;
    if (verbose) console.log(`   #${step + 1} pos=(${nx.toFixed(2)},${ny.toFixed(2)}) g=(${gx.toFixed(2)},${gy.toFixed(2)}) loss=${lossAt(nx, ny).toFixed(3)}`);
    if (Math.sign(nx - x) !== Math.sign(prevDx) && prevDx !== 0) flips += 1;
    prevDx = nx - x;
    x = nx; y = ny;
    const loss = lossAt(x, y);
    if (loss <= level.target) return { ok: true, steps: step + 1, loss, x, y, startLoss, flips };
    if (Math.abs(x) > bounds * 0.98 || Math.abs(y) > bounds * 0.98 || loss > startLoss * 3 + 1) {
      return { ok: false, reason: 'diverge', steps: step + 1, loss, x, y, startLoss, flips };
    }
    if (Math.hypot(...grad(level, x, y)) < 1e-4) {
      return { ok: false, reason: 'stuck', steps: step + 1, loss, x, y, startLoss, flips };
    }
    prevLoss = loss;
  }
  return { ok: false, reason: 'slow', steps: level.maxSteps, loss: lossAt(x, y), x, y, startLoss, flips };
}

const base = [
  {
    name: 'L5 双坑 K=6 def=0.1',
    terms: [
      { k: 'b', ax: 0.01, ay: 0.01 },
      { k: 'g', cx: 6, cy: 0, amp: -1.6, s: 0.9 },
      { k: 'g', cx: -6, cy: 0, amp: -4.5, s: 3.2 },
    ],
    start: [8.5, 0.5], target: 0.2, maxSteps: 45, K: 6, defLR: 0.1, bounds: 20,
  },
  {
    name: 'L6a 多峰 K=10',
    terms: [
      { k: 'b', ax: 0.015, ay: 0.015 },
      { k: 'g', cx: -5, cy: -4, amp: -2.2, s: 2.2 },
      { k: 'g', cx: 6, cy: 6, amp: -1.2, s: 1.4 },
      { k: 'g', cx: 0, cy: 8, amp: 1.0, s: 2.0 },
      { k: 'g', cx: 9, cy: -7, amp: 0.9, s: 2.2 },
    ],
    start: [9, 8], target: 0.15, maxSteps: 45, K: 10, defLR: 0.3, bounds: 20,
  },
  {
    name: 'L6b 多峰+波纹 K=9',
    terms: [
      { k: 'b', ax: 0.014, ay: 0.014 },
      { k: 'g', cx: -5.5, cy: -4.5, amp: -2.4, s: 2.1 },
      { k: 'g', cx: 6.5, cy: 5.5, amp: -1.1, s: 1.3 },
      { k: 'g', cx: 0.5, cy: 8.5, amp: 1.1, s: 1.9 },
      { k: 'g', cx: 9, cy: -7, amp: 0.9, s: 2.2 },
      { k: 'g', cx: -9, cy: 8, amp: 0.7, s: 2.0 },
    ],
    start: [10, 8.5], target: 0.15, maxSteps: 45, K: 9, defLR: 0.35, bounds: 20,
  },
];

for (const level of base) {
  level.min = minInfo(level, level.bounds);
  console.log(`\n=== ${level.name} min=${level.min.value.toFixed(3)} at (${level.min.x.toFixed(2)},${level.min.y.toFixed(2)}) startLoss=${(evalHeight(level, ...level.start) - level.min.value).toFixed(3)}`);
  for (const lr of [0.01, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]) {
    const r = simulate(level, lr);
    console.log(`  lr=${lr.toFixed(2)}  ${r.ok ? `OK ${String(r.steps).padStart(2)}步 loss=${r.loss.toFixed(4)} flips=${r.flips}` : `${r.reason} @${r.steps} loss=${r.loss.toFixed(3)} flips=${r.flips}`}`);
  }
  for (const lr of [level.defLR, 0.5, 0.7]) {
    console.log(`  --- trajectory lr=${lr}`);
    simulate(level, lr, true);
  }
}
