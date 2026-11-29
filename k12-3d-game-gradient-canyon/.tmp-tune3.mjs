// 临时：L6 地形参数搜索
function evalHeight(level, x, y) {
  let sum = level.const || 0;
  for (const t of level.terms) {
    if (t.k === 'b') sum += t.ax * (x - (t.cx || 0)) ** 2 + t.ay * (y - (t.cy || 0)) ** 2;
    else if (t.k === 'g') {
      const dx = x - t.cx;
      const dy = y - t.cy;
      sum += t.amp * Math.exp(-(dx * dx + dy * dy) / (2 * t.s * t.s));
    } else if (t.k === 'sin') sum += t.amp * Math.sin(t.fx * x + t.px) * Math.cos(t.fy * y + t.py);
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
  const n = 200;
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
function simulate(level, lr) {
  const { bounds, min, target, maxSteps, K } = level;
  const lossAt = (x, y) => evalHeight(level, x, y) - min.value;
  let x = level.start[0];
  let y = level.start[1];
  const startLoss = lossAt(x, y);
  for (let step = 0; step < maxSteps; step += 1) {
    const [gx, gy] = grad(level, x, y);
    x -= lr * K * gx;
    y -= lr * K * gy;
    const loss = lossAt(x, y);
    if (loss <= target) return { ok: true, steps: step + 1, loss };
    if (Math.abs(x) > bounds * 0.98 || Math.abs(y) > bounds * 0.98 || loss > startLoss * 3 + 1) return { ok: false, reason: 'diverge' };
    if (Math.hypot(...grad(level, x, y)) < 1e-4) return { ok: false, reason: 'stuck' };
  }
  return { ok: false, reason: 'slow' };
}
function windowInfo(level) {
  const results = [];
  for (let lr = 0.01; lr <= 1.0001; lr += 0.01) {
    const r = simulate(level, Math.round(lr * 100) / 100);
    results.push({ lr: Math.round(lr * 100) / 100, ...r });
  }
  const passes = results.filter((r) => r.ok);
  const runs = [];
  let run = null;
  for (const p of passes) {
    if (run && Math.abs(p.lr - run.end) < 0.011) run.end = p.lr;
    else { run = { start: p.lr, end: p.lr }; runs.push(run); }
  }
  const widest = runs.sort((a, b) => b.end - b.start - (a.end - a.start))[0];
  return { passes: passes.length, runs, widest };
}

const candidates = [];
const start = [12, 9];
const variants = [
  { bowl: 0.02, hills: [[7, 5, 0.9, 2.4], [4, -6, 0.7, 2.0]], dips: [[-6, 6, 0.5, 2.0]], ripple: [0.35, 0.5] },
  { bowl: 0.02, hills: [[7, 5, 1.1, 2.2], [0, 8, 0.8, 2.0]], dips: [[-5, -5, 1.2, 2.2]], ripple: [0.25, 0.5] },
  { bowl: 0.018, hills: [[7, 6, 1.2, 2.2]], dips: [[-5, -4, 2.0, 2.6]], ripple: [0.3, 0.45] },
  { bowl: 0.022, hills: [[6, 6, 1.0, 1.8], [8, -4, 0.8, 2.0]], dips: [[-4, 4, 1.4, 2.0]], ripple: [0.38, 0.5] },
  { bowl: 0.02, hills: [[8, 2, 1.4, 2.0], [2, 8, 1.2, 1.8]], dips: [[-6, -4, 2.0, 2.6]], ripple: [0.28, 0.42] },
];
for (const v of variants) {
  for (const K of [6, 8, 10]) {
    const terms = [{ k: 'b', ax: v.bowl, ay: v.bowl }];
    for (const [cx, cy, amp, s] of v.hills) terms.push({ k: 'g', cx, cy, amp, s });
    for (const [cx, cy, amp, s] of v.dips) terms.push({ k: 'g', cx, cy, amp: -amp, s });
    terms.push({ k: 'sin', amp: v.ripple[0], fx: v.ripple[1], fy: v.ripple[1], px: 0.3, py: -0.2 });
    const level = { terms, start, target: 0.15, maxSteps: 45, K, bounds: 20 };
    level.min = minInfo(level, level.bounds);
    const info = windowInfo(level);
    const startLoss = evalHeight(level, ...start) - level.min.value;
    console.log(JSON.stringify({ variant: variants.indexOf(v), K, min: +level.min.value.toFixed(2), startLoss: +startLoss.toFixed(2), passes: info.passes, runs: info.runs.map((r) => [+r.start.toFixed(2), +r.end.toFixed(2)]) }));
  }
}
