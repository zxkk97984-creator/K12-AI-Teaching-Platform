// 关卡数据自检：每关的"初始代码"必须尚未通关，"标准答案"必须能通关
import assert from 'node:assert/strict';
import { LEVELS, KNOWLEDGE_POINTS, knowledgeById } from '../src/levels.js';
import { runPython } from '../src/python.js';
import { checkGoal } from '../src/goal.js';

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${error.message}`);
  }
}

check('共 9 个关卡', () => assert.equal(LEVELS.length, 9));
check('知识点数量为 16', () => assert.equal(KNOWLEDGE_POINTS.length, 16));
check('知识点顺序连续', () => {
  KNOWLEDGE_POINTS.forEach((item, index) => assert.equal(item.order, index + 1));
});
check('每关引用的知识点都存在', () => {
  for (const level of LEVELS) {
    for (const id of level.knowledge) {
      assert.ok(knowledgeById(id), `${level.title} 引用了不存在的知识点 ${id}`);
    }
  }
});

for (const level of LEVELS) {
  check(`${level.label} ${level.title}：标准答案可通关`, () => {
    const result = runPython(level.solution);
    assert.equal(result.ok, true, `答案运行报错：${result.error?.type} ${result.error?.message}`);
    const verdict = checkGoal(level, result);
    assert.equal(verdict.ok, true, `答案未达成目标：${verdict.reason}`);
  });

  check(`${level.label} ${level.title}：初始代码尚未通关`, () => {
    const result = runPython(level.starter);
    const verdict = checkGoal(level, result);
    assert.equal(verdict.ok, false, '初始代码不应该直接通关');
  });

  check(`${level.label} ${level.title}：提示与视频对照齐全`, () => {
    assert.ok(level.hint.length >= 2);
    assert.ok(level.videoRef.length > 0);
    assert.ok(level.videoMoment.length > 0);
    assert.ok(level.success.title.length > 0);
  });
}

// 输出型关卡的错误教学点：初始代码应该覆盖视频中的错误
check('第 1 关初始代码触发 NameError', () => {
  const result = runPython(LEVELS[0].starter);
  assert.equal(result.error?.type, 'NameError');
});
check('第 4 关初始代码触发 TypeError', () => {
  const result = runPython(LEVELS[3].starter);
  assert.equal(result.error?.type, 'TypeError');
});
check('第 6 关初始代码触发缩进错误', () => {
  const result = runPython(LEVELS[5].starter);
  assert.equal(result.ok, false);
  assert.ok(['SyntaxError', 'IndentationError'].includes(result.error.type));
});
check('第 7 关循环计数器写法能停下', () => {
  const result = runPython(LEVELS[6].solution);
  assert.equal(result.output.length, 3);
});
check('第 9 关海龟目标校验拒绝正方形', () => {
  const square = [
    'import turtle',
    't = turtle.Turtle()',
    'for i in range(4):',
    '    t.forward(200)',
    '    t.right(90)',
  ].join('\n');
  const result = runPython(square);
  const verdict = checkGoal(LEVELS[8], result);
  assert.equal(verdict.ok, false);
});

console.log(`\n===== 关卡数据测试：${passed}/${passed + failed} 通过 =====`);
if (failed > 0) process.exitCode = 1;
