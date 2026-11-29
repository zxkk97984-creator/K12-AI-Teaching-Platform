// 临时：L6 地形参数搜索 2（带窄坑陷阱）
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
  const n = 240;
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
  let increases = 0;
  let prev = startLoss;
  for (let step = 0; step < maxSteps; step += 1) {
    const [gx, gy] = grad(level, x, y);
    x -= lr * K * gx;
    y -= lr * K * gy;
    const loss = lossAt(x, y);
    if (loss > prev + 1e-6) increases += 1;
    prev = loss;
    if (loss <= target) return { ok: true, steps: step + 1, loss, increases };
    if (Math.abs(x) > bounds * 0.98 || Math.abs(y) > bounds * 0.98 || loss > startLoss * 3 + 1) return { ok: false, reason: 'diverge', increases };
    if (Math.hypot(...grad(level, x, y)) < 1e-4) return { ok: false, reason: 'stuck', loss, increases };
  }
  return { ok: false, reason: 'slow', loss: lossAt(x, y), increases };
}
function windowInfo(level) {
  const results = [];
  for (let i = 1; i <= 100; i += 1) {
    const lr = i / 100;
    results.push({ lr, ...simulate(level, lr) });
  }
  const passes = results.filter((r) => r.ok);
  const runs = [];
  let run = null;
  for (const p of passes) {
    if (run && Math.abs(p.lr - run.end) < 0.011) run.end = p.lr;
    else { run = { start: p.lr, end: p.lr }; runs.push(run); }
  }
  return { results, passes, runs };
}

const designs = [
  {
    name: 'A', bowl: 0.016, start: [12, 8], K: 8,
    terms: [
      { k: 'g', cx: 8, cy: 3.5, amp: -2.6, s: 1.1 },
      { k: 'g', cx: 0, cy: -6, amp: -3.4, s: 3.2 },
      { k: 'g', cx: 0, cy: 4, amp: 1.2, s: 2.2 },
      { k: 'sin', amp: 0.25, fx: 0.5, fy: 0.5, px: 0.3, py: -0.2 },
    ],
  },
  {
    name: 'B', bowl: 0.016, start: [11, 9], K: 8,
    terms: [
      { k: 'g', cx: 7, cy: 5, amp: -2.4, s: 1.2 },
      { k: 'g', cx: -2, cy: -5, amp: -3.2, s: 3.0 },
      { k: 'g', cx: 3, cy: 5, amp: 1.3, s: 2.0 },
      { k: 'g', cx: -7, cy: 5, amp: 0.9, s: 2.0 },
      { k: 'sin', amp: 0.3, fx: 0.45, fy: 0.45, px: 0.2, py: 0.4 },
    ],
  },
  {
    name: 'C', bowl: 0.018, start: [10, 10], K: 9,
    terms: [
      { k: 'g', cx: 6, cy: 6, amp: -2.2, s: 1.2 },
      { k: 'g', cx: -4, cy: -4, amp: -3.0, s: 2.8 },
      { k: 'g', cx: 5, cy: -4, amp: 1.1, s: 2.0 },
      { k: 'g', cx: -6, cy: 6, amp: 1.0, s: 2.0 },
      { k: 'sin', amp: 0.4, fx: 0.4, fy: 0.4, px: 0.0, py: 0.2 },
    ],
  },
  {
    name: 'D', bowl: 0.02, start: [13, 7], K: 9,
    terms: [
      { k: 'g', cx: 9, cy: 4, amp: -2.0, s: 1.0 },
      { k: 'g', cx: 2, cy: -6, amp: -3.0, s: 3.0 },
      { k: 'g', cx: 0, cy: 3, amp: 1.2, s: 2.0 },
      { k: 'sin', amp: 0.45, fx: 0.42, fy: 0.42, px: 0.5, py: -0.4 },
    ],
  },
];

for (const d of designs) {
  const terms = [{ k: 'b', ax: d.bowl, ay: d.bowl }, ...d.terms];
  const level = { terms, start: d.start, target: 0.15, maxSteps: 45, K: d.K, bounds: 20 };
  level.min = minInfo(level, level.bounds);
  const info = windowInfo(level);
  const startLoss = evalHeight(level, ...d.start) - level.min.value;
  console.log(`\n=== ${d.name} K=${d.K} min=${level.min.value.toFixed(2)} at (${level.min.x.toFixed(1)},${level.min.y.toFixed(1)}) startLoss=${startLoss.toFixed(2)}`);
  console.log('runs:', info.runs.map((r) => `[${r.start},${r.end}]`).join(' '));
  for (const lr of [0.01, 0.03, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]) {
    const r = info.results.find((x) => Math.abs(x.lr - lr) < 1e-6);
    console.log(`  lr=${lr.toFixed(2)} ${r.ok ? `OK ${String(r.steps).padStart(2)}步↑${r.increases}` : `${r.reason} @${r.increases}次上升`}`);
  }
  const def = simulate(level, 0.4);
  console.log('  default lr=0.4:', def.ok ? `OK ${def.steps} 步` : def.reason);
}
