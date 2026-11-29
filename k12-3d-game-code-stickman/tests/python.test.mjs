// 迷你 Python 解释器单元测试：覆盖视频里出现的每个知识点与常见报错
import assert from 'node:assert/strict';
import { runPython } from '../src/python.js';

const cases = [];
function test(name, fn) {
  cases.push({ name, fn });
}

function outputs(code) {
  return runPython(code).output;
}
function expectOutput(code, expected) {
  assert.deepEqual(outputs(code), expected);
}
function expectError(code, type, line) {
  const result = runPython(code);
  assert.equal(result.ok, false, `期望报错 ${type}，实际成功输出 ${JSON.stringify(result.output)}`);
  assert.equal(result.error.type, type, `期望 ${type}，实际 ${result.error.type}: ${result.error.message}`);
  if (line !== undefined) assert.equal(result.error.line, line, `错误行号应为 ${line}，实际 ${result.error.line}`);
}

// 1. print 与字符串
test('print("hi") 输出 hi', () => expectOutput('print("hi")', ['hi']));
test('单引号字符串', () => expectOutput("print('hello')", ['hello']));
test('多行 print 逐行输出', () => expectOutput('print("hi")\nprint("hi")\nprint("hi")', ['hi', 'hi', 'hi']));
test('空 print 输出空行', () => expectOutput('print()', ['']));
test('print 多参数用空格连接', () => expectOutput('print("a", 1, True)', ['a 1 True']));

// 2. NameError：没加引号
test('print(hello) → NameError', () => expectError('print(hello)', 'NameError', 1));
test('只输入 hello 也会 NameError', () => expectError('hello', 'NameError', 1));
test('未定义变量 → NameError', () => expectError('print(a)', 'NameError', 1));

// 3. 变量
test('变量赋值与读取', () => expectOutput('a = 3\nprint(a)', ['3']));
test('变量可以重新赋值', () => expectOutput('a = 1\nprint(a)\na = 2\nprint(a)\na = 3\nprint(a)', ['1', '2', '3']));
test('变量先赋值后使用', () => expectOutput('a = 9\nb = a + 1\nprint(b)', ['10']));
test('赋值会被记录在变量表里', () => {
  const result = runPython('a = 3\nb = "x"');
  assert.deepEqual(result.variables.map((item) => [item.name, item.text]), [['a', '3'], ['b', 'x']]);
});

// 4. 算术：整除 / 浮点除法
test('3//2 = 1', () => expectOutput('a = 3//2\nprint(a)', ['1']));
test('3/2 = 1.5', () => expectOutput('a = 3/2\nprint(a)', ['1.5']));
test('3.0 保留小数点', () => expectOutput('print(3.0)', ['3.0']));
test('加减乘幂', () => expectOutput('print(2+3*4)\nprint(2**3)\nprint(7%3)', ['14', '8', '1']));
test('浮点除法结果是浮点', () => expectOutput('print(7/2)', ['3.5']));
test('除以 0 报 ZeroDivisionError', () => expectError('print(1/0)', 'ZeroDivisionError'));

// 5. 字符串拼接 / TypeError / str() / len()
test('字符串拼接', () => expectOutput('b = "string"\nprint(b+"ing")', ['stringing']));
test('字符串 + 数字 → TypeError', () => expectError('a = 3+2\nb = "string"\nprint(b+a)', 'TypeError', 3));
test('数字 + 字符串 → TypeError', () => expectError('print(1 + "a")', 'TypeError'));
test('str() 转换后可以拼接', () => expectOutput('a = 3+2\nb = "string"\nprint(b+str(a))', ['string5']));
test('len() 求长度', () => expectOutput('a = 3+2\nb = "string"\nprint(len(b+str(a)))', ['7']));
test('len() 作用于列表', () => expectOutput('print(len([1, 2, 3]))', ['3']));

// 6. 下标
test('a[0] 取第一个字符', () => expectOutput('a = "string"\nb = a[0]\nprint(b)', ['s']));
test('a[2] 取第三个字符', () => expectOutput('a = "string"\nb = a[2]\nprint(b)', ['r']));
test('负下标', () => expectOutput('a = "string"\nprint(a[-1])', ['g']));
test('下标越界 → IndexError', () => expectError('print("abc"[5])', 'IndexError'));

// 7. for 循环
test('for 遍历字符串', () => expectOutput('a = "string"\nfor i in a:\n    print(i)', ['s', 't', 'r', 'i', 'n', 'g']));
test('for + range', () => expectOutput('for i in range(3):\n    print(i)', ['0', '1', '2']));
test('for 单行写法', () => expectOutput('for i in range(2): print(i)', ['0', '1']));
test('for 循环里累加', () => expectOutput('total = 0\nfor i in range(1, 4):\n    total = total + i\nprint(total)', ['6']));

// 8. while + 字符串方法
test('while 计数输出 3 次', () => {
  expectOutput('i = 0\nwhile i < 3:\n    print("BARK")\n    i = i + 1', ['BARK', 'BARK', 'BARK']);
});
test('upper() 转大写', () => expectOutput('a = "bark"\nprint(a.upper())', ['BARK']));
test('isdigit() 判断', () => expectOutput('a = "bark"\nprint(a.isdigit())\nprint("1234".isdigit())', ['False', 'True']));
test('while + isdigit() 不执行循环体', () => expectOutput('a = "bark"\nwhile a.isdigit():\n    print(a.upper())', []));
test('isprintable()', () => expectOutput('print("1234".isprintable())', ['True']));
test('while True 死循环被拦截', () => expectError('a = "bark"\nwhile True:\n    print(a)', 'RuntimeError'));

// 9. 列表与解包
test('列表与 print(*bomb)', () => {
  expectOutput("bomb = ['BANG', 'BOOM', 'BAM', 'POW', 'POOF', 'PAH']\nprint(*bomb)", ['BANG BOOM BAM POW POOF PAH']);
});
test('列表下标', () => expectOutput("bomb = ['a', 'b']\nprint(bomb[1])", ['b']));

// 10. if / 比较
test('if 分支', () => expectOutput('a = 5\nif a > 3:\n    print("big")\nelse:\n    print("small")', ['big']));
test('not 运算符', () => expectOutput('print(not False)', ['True']));

// 11. turtle
test('turtle 画正方形：4 段、闭合', () => {
  const code = [
    'import turtle',
    't = turtle.Turtle()',
    "t.speed('fast')",
    'for i in range(4):',
    '    t.forward(100)',
    '    t.right(90)',
  ].join('\n');
  const result = runPython(code);
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.segments.length, 4);
  const first = result.segments[0];
  const last = result.segments[3];
  assert.ok(Math.hypot(last.x2 - first.x1, last.y2 - first.y1) < 1e-6, '正方形应闭合');
  assert.equal(result.turtle.heading % 360, 0);
});
test('turtle 画三角形：3 段、闭合', () => {
  const code = [
    'import turtle',
    't = turtle.Turtle()',
    'for i in range(3):',
    '    t.forward(200)',
    '    t.left(120)',
  ].join('\n');
  const result = runPython(code);
  assert.equal(result.ok, true);
  assert.equal(result.segments.length, 3);
  const first = result.segments[0];
  const last = result.segments[2];
  assert.ok(Math.hypot(last.x2 - first.x1, last.y2 - first.y1) < 1e-6);
});
test('penup 不留下线', () => {
  const result = runPython('import turtle\nt = turtle.Turtle()\nt.penup()\nt.forward(100)');
  assert.equal(result.segments.length, 0);
});

// 12. 语法 / 缩进 / 模块错误
test('括号没闭合 → SyntaxError', () => expectError('print("hi"', 'SyntaxError'));
test('引号没闭合 → SyntaxError', () => expectError('print("hi)', 'SyntaxError'));
test('缩进错误 → IndentationError', () => expectError('for i in range(2):\nprint(i)', 'SyntaxError'));
test('冒号后没有缩进块 → SyntaxError', () => expectError('for i in range(2):\nprint(i)', 'SyntaxError'));
test('int("abc") → ValueError', () => expectError('print(int("abc"))', 'ValueError'));
test('int("12") 正常', () => expectOutput('print(int("12") + 1)', ['13']));
test('不存在的模块 → ModuleNotFoundError', () => expectError('import math', 'ModuleNotFoundError'));
test('点号后面写错方法 → AttributeError', () => expectError('print("abc".up())', 'AttributeError'));

// 13. 轨迹 trace
test('trace 包含 print / assign / error 事件', () => {
  const result = runPython('a = 1\nprint(a)\nprint(b)');
  const types = result.trace.map((event) => event.type);
  assert.ok(types.includes('line'));
  assert.ok(types.includes('assign'));
  assert.ok(types.includes('print'));
  assert.ok(types.includes('error'));
  const printEvent = result.trace.find((event) => event.type === 'print');
  assert.equal(printEvent.text, '1');
  assert.equal(result.trace.at(-1).errorType, 'NameError');
});

let passed = 0;
let failed = 0;
for (const item of cases) {
  try {
    item.fn();
    passed += 1;
    console.log(`PASS  ${item.name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${item.name}`);
    console.log(`      ${error.message}`);
  }
}
console.log(`\n===== 解释器测试：${passed}/${passed + failed} 通过 =====`);
if (failed > 0) process.exitCode = 1;
