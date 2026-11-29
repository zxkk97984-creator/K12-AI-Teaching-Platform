// 关卡目标判定：把解释器执行结果与关卡目标做比对
function distance(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function checkGoal(level, result) {
  const goal = level.goal;
  if (goal.kind === 'output') {
    const expected = goal.target;
    const actual = result.output;
    if (actual.length !== expected.length) {
      return {
        ok: false,
        reason: `输出了 ${actual.length} 行，目标是 ${expected.length} 行`,
        expected,
        actual,
      };
    }
    for (let i = 0; i < expected.length; i += 1) {
      if (actual[i] !== expected[i]) {
        return {
          ok: false,
          reason: `第 ${i + 1} 行应该是 ${JSON.stringify(expected[i])}，实际是 ${JSON.stringify(actual[i])}`,
          expected,
          actual,
        };
      }
    }
    return { ok: true, expected, actual };
  }

  if (goal.kind === 'turtle') {
    const segments = result.segments;
    if (segments.length === 0) {
      return { ok: false, reason: '画笔还什么都没画出来，试试 t.forward(200)' };
    }
    if (goal.shape === 'triangle') {
      if (segments.length !== 3) {
        return {
          ok: false,
          reason: `这次画了 ${segments.length} 条线段，目标是三角形（3 条边）`,
        };
      }
      const lengths = segments.map((segment) => distance(segment.x1, segment.y1, segment.x2, segment.y2));
      if (lengths.some((length) => length < goal.minSideLength * 0.9)) {
        return { ok: false, reason: `每条边至少 ${goal.minSideLength} 像素，现在有几条太短了` };
      }
      const first = segments[0];
      const last = segments[segments.length - 1];
      const gap = distance(first.x1, first.y1, last.x2, last.y2);
      if (goal.closed && gap > 30) {
        return { ok: false, reason: `首尾没有接上，还差 ${gap.toFixed(0)} 像素（转角度数检查一下）` };
      }
      const perimeter = lengths.reduce((sum, length) => sum + length, 0);
      if (perimeter < goal.minSideLength * 3) {
        return { ok: false, reason: '三角形太小了，把边长调大一点' };
      }
      return { ok: true, detail: `三条边：${lengths.map((n) => n.toFixed(0)).join(' / ')}，首尾闭合` };
    }
    return { ok: false, reason: '未知的绘图目标' };
  }

  return { ok: false, reason: '未知的关卡目标' };
}

export function formatGoal(level) {
  const goal = level.goal;
  if (goal.kind === 'output') return goal.target.map((line) => (line === '' ? '（空行）' : line));
  if (goal.kind === 'turtle') return ['画出一个首尾相接的三角形'];
  return [];
}
