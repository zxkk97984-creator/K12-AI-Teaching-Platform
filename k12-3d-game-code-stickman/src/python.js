// ============================================================================
// 迷你 Python 解释器（K12 教学子集）
// ----------------------------------------------------------------------------
// 为了让"写代码 → 火柴人执行 → 看到真实报错"这个玩法成立，这里实现了一个
// 不依赖任何外部库的 Python 子集解释器。它只覆盖视频里出现的知识点：
//   print / 变量 / 算术运算 / 字符串 / 类型转换 / len / 下标 /
//   for / while / if / 列表 / 字符串方法 / import turtle 海龟绘图
// 报错信息尽量贴近 CPython，便于学生对照真正的 Python。
// ============================================================================

const TURTLE_LIMIT_SEGMENTS = 4000;

// ---------------------------------------------------------------------------
// 值系统
// ---------------------------------------------------------------------------
const NONE = Object.freeze({ t: 'none' });
const INT = (v) => ({ t: 'int', v });
const FLOAT = (v) => ({ t: 'float', v });
const STR = (v) => ({ t: 'str', v });
const BOOL = (v) => ({ t: 'bool', v });
const LIST = (v) => ({ t: 'list', v });

function typeName(value) {
  switch (value.t) {
    case 'int': return 'int';
    case 'float': return 'float';
    case 'str': return 'str';
    case 'bool': return 'bool';
    case 'list': return 'list';
    case 'none': return 'NoneType';
    case 'turtle': return 'Turtle';
    case 'module': return 'module';
    case 'builtin': return 'builtin_function_or_method';
    case 'method': return 'builtin_function_or_method';
    case 'turtleclass': return 'type';
    default: return value.t;
  }
}

function isNumber(value) {
  return value.t === 'int' || value.t === 'float';
}

function formatFloat(n) {
  if (!Number.isFinite(n)) {
    if (Number.isNaN(n)) return 'nan';
    return n > 0 ? 'inf' : '-inf';
  }
  if (Number.isInteger(n)) return `${n.toFixed(1)}`;
  return String(n);
}

function formatValue(value, { repr = false } = {}) {
  switch (value.t) {
    case 'int': return String(value.v);
    case 'float': return formatFloat(value.v);
    case 'str': return repr ? `'${value.v.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'` : value.v;
    case 'bool': return value.v ? 'True' : 'False';
    case 'list': return `[${value.v.map((item) => formatValue(item, { repr: true })).join(', ')}]`;
    case 'none': return 'None';
    case 'turtle': return `<turtle.Turtle object at 0x${(value.id ?? 0).toString(16).padStart(8, '0')}>`;
    case 'module': return `<module 'turtle' from 'turtle.py'>`;
    case 'builtin': return `<built-in function ${value.name}>`;
    case 'method': return `<built-in method ${value.name}>`;
    case 'turtleclass': return `<class 'turtle.Turtle'>`;
    default: return String(value);
  }
}

function truthy(value) {
  switch (value.t) {
    case 'bool': return value.v;
    case 'int':
    case 'float': return value.v !== 0;
    case 'str': return value.v.length > 0;
    case 'list': return value.v.length > 0;
    case 'none': return false;
    default: return true;
  }
}

function assertNumber(value, opName, line) {
  if (!isNumber(value)) {
    throw new PyError('TypeError', `bad operand type for ${opName}: '${typeName(value)}'`, line);
  }
}

class PyError extends Error {
  constructor(type, message, line = 0) {
    super(message);
    this.name = 'PyError';
    this.pyType = type;
    this.line = line;
  }
}

const FRIENDLY_HINT = {
  NameError: '名字还没定义：检查拼写；想输出一段文字，要给它加引号。',
  TypeError: '类型不匹配：字符串和数字不能直接相加，可以用 str() 把数字转成字符串。',
  SyntaxError: '语法错误：检查引号、括号是否成对，或这一行是不是少写了冒号。',
  IndentationError: '缩进错误：for / while / if 里面的代码要向右缩进 4 个空格。',
  ZeroDivisionError: '不能除以 0。',
  IndexError: '下标越界了：下标从 0 开始，最大是长度减 1。',
  ValueError: '值的类型转换失败：int() / float() 只能转换长得像数字的文字。',
  AttributeError: '方法名写错了：检查点号后面的名字。',
  RuntimeError: '程序跑了太多步：可能是死循环，检查 while 的条件能不能停下来。',
  ModuleNotFoundError: '找不到这个模块：目前只支持 import turtle。',
};

// ---------------------------------------------------------------------------
// 词法分析
// ---------------------------------------------------------------------------
function isNameStart(ch) {
  return /[A-Za-z_\p{L}]/u.test(ch);
}
function isNameChar(ch) {
  return /[A-Za-z0-9_\p{L}\p{N}]/u.test(ch);
}

function lexLine(text, lineNo, push) {
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === ' ' || ch === '\t') { i += 1; continue; }
    if (ch === '#') break;
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let value = '';
      let j = i + 1;
      let closed = false;
      while (j < text.length) {
        const c = text[j];
        if (c === '\\') {
          const next = text[j + 1];
          const map = { n: '\n', t: '\t', r: '\r', '\\': '\\', '"': '"', "'": "'", '0': '\0' };
          if (next === undefined) throw new PyError('SyntaxError', 'unterminated string literal', lineNo);
          value += map[next] ?? next;
          j += 2;
          continue;
        }
        if (c === quote) { closed = true; j += 1; break; }
        value += c;
        j += 1;
      }
      if (!closed) {
        throw new PyError('SyntaxError', `unterminated string literal (${quote} 没有闭合)`, lineNo);
      }
      push('STRING', value, lineNo, i);
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < text.length && /[0-9]/.test(text[j])) j += 1;
      let isFloat = false;
      if (text[j] === '.' && /[0-9]/.test(text[j + 1] ?? '')) {
        isFloat = true;
        j += 1;
        while (j < text.length && /[0-9]/.test(text[j])) j += 1;
      }
      push(isFloat ? 'FLOAT' : 'NUMBER', text.slice(i, j), lineNo, i);
      i = j;
      continue;
    }
    if (isNameStart(ch)) {
      let j = i;
      while (j < text.length && isNameChar(text[j])) j += 1;
      push('NAME', text.slice(i, j), lineNo, i);
      i = j;
      continue;
    }
    const three = text.slice(i, i + 3);
    const two = text.slice(i, i + 2);
    if (three === '//=' || three === '**=') {
      push('OP', three, lineNo, i);
      i += 3;
      continue;
    }
    if (['==', '!=', '<=', '>=', '//', '**', '+=', '-=', '*=', '/='].includes(two)) {
      push('OP', two, lineNo, i);
      i += 2;
      continue;
    }
    if ('+-*/%<>=()[]:,.;'.includes(ch)) {
      push('OP', ch, lineNo, i);
      i += 1;
      continue;
    }
    throw new PyError('SyntaxError', `invalid character ${JSON.stringify(ch)}`, lineNo);
  }
}

export function tokenize(source) {
  const rawLines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n');
  const tokens = [];
  const indents = [0];
  const push = (type, value, line, col = 0) => tokens.push({ type, value, line, col });
  let lastLine = rawLines.length;

  for (let i = 0; i < rawLines.length; i += 1) {
    const lineNo = i + 1;
    const text = rawLines[i];
    let indent = 0;
    let k = 0;
    for (; k < text.length; k += 1) {
      const ch = text[k];
      if (ch === ' ') indent += 1;
      else if (ch === '\t') indent += 4;
      else break;
    }
    const body = text.slice(k);
    const stripped = body.trim();
    if (stripped === '' || stripped.startsWith('#')) continue;
    lastLine = lineNo;

    if (indent > indents[indents.length - 1]) {
      indents.push(indent);
      push('INDENT', indent, lineNo);
    } else if (indent < indents[indents.length - 1]) {
      while (indent < indents[indents.length - 1]) {
        indents.pop();
        push('DEDENT', indent, lineNo);
      }
      if (indent !== indents[indents.length - 1]) {
        throw new PyError('IndentationError', 'unindent does not match any outer indentation level', lineNo);
      }
    }
    lexLine(body, lineNo, push);
    push('NEWLINE', null, lineNo);
  }
  while (indents.length > 1) {
    indents.pop();
    push('DEDENT', 0, lastLine);
  }
  push('EOF', null, lastLine);
  return tokens;
}

// ---------------------------------------------------------------------------
// 语法分析
// ---------------------------------------------------------------------------
const COMPARE_OPS = new Set(['==', '!=', '<', '>', '<=', '>=']);
const AUG_OPS = new Set(['+=', '-=', '*=', '/=']);

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.pos = 0;
  }

  peek(offset = 0) {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  next() {
    const token = this.tokens[this.pos];
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    return token;
  }

  check(type, value) {
    const token = this.peek();
    return token.type === type && (value === undefined || token.value === value);
  }

  match(type, value) {
    if (this.check(type, value)) {
      return this.next();
    }
    return null;
  }

  checkName(name) {
    return this.check('NAME', name);
  }

  matchName(name) {
    if (this.checkName(name)) return this.next();
    return null;
  }

  expect(type, value, message) {
    const token = this.peek();
    if (token.type === type && (value === undefined || token.value === value)) {
      return this.next();
    }
    const shown = token.type === 'EOF' ? '文件结尾' : JSON.stringify(token.value ?? token.type);
    throw new PyError('SyntaxError', `${message ?? '语法错误'}（第 ${token.line} 行附近遇到 ${shown}）`, token.line);
  }

  parseProgram() {
    const statements = [];
    while (!this.check('EOF')) {
      if (this.match('NEWLINE')) continue;
      statements.push(this.parseStatement());
    }
    return statements;
  }

  parseStatement() {
    const token = this.peek();
    if (token.type === 'INDENT') {
      throw new PyError('IndentationError', 'unexpected indent（这一行不需要缩进）', token.line);
    }
    if (token.type === 'NAME') {
      switch (token.value) {
        case 'for': return this.parseFor();
        case 'while': return this.parseWhile();
        case 'if': return this.parseIf();
        case 'import': return this.parseImport();
        case 'pass': {
          this.next();
          this.endSimpleStatement(token.line);
          return { kind: 'pass', line: token.line };
        }
        default: break;
      }
      const next = this.peek(1);
      if (next.type === 'OP' && (next.value === '=' || AUG_OPS.has(next.value))) {
        return this.parseAssignment();
      }
    }
    const expression = this.parseExpression();
    this.endSimpleStatement(token.line);
    return { kind: 'expr', expression, line: token.line };
  }

  endSimpleStatement(line) {
    if (this.match('NEWLINE')) return;
    if (this.check('EOF') || this.check('DEDENT')) return;
    const token = this.peek();
    throw new PyError('SyntaxError', `invalid syntax（第 ${line} 行这一句还没结束，遇到 ${JSON.stringify(token.value ?? token.type)}）`, line);
  }

  parseAssignment() {
    const nameToken = this.next();
    const opToken = this.next();
    const value = this.parseExpression();
    this.endSimpleStatement(nameToken.line);
    return { kind: 'assign', name: nameToken.value, op: opToken.value, value, line: nameToken.line };
  }

  parseFor() {
    const forToken = this.next();
    const varToken = this.expect('NAME', undefined, 'for 后面要写循环变量名');
    this.expect('NAME', 'in', 'for 循环要写成 for i in ...:');
    const iterable = this.parseExpression();
    const body = this.parseBlock(forToken.line);
    return { kind: 'for', varName: varToken.value, iterable, body, line: forToken.line };
  }

  parseWhile() {
    const whileToken = this.next();
    const test = this.parseExpression();
    const body = this.parseBlock(whileToken.line);
    return { kind: 'while', test, body, line: whileToken.line };
  }

  parseIf() {
    const ifToken = this.next();
    const branches = [];
    branches.push({ test: this.parseExpression(), body: this.parseBlock(ifToken.line) });
    let orelse = null;
    while (true) {
      if (this.checkName('elif')) {
        this.next();
        branches.push({ test: this.parseExpression(), body: this.parseBlock(ifToken.line) });
      } else if (this.checkName('else')) {
        this.next();
        orelse = this.parseBlock(ifToken.line);
        break;
      } else {
        break;
      }
    }
    return { kind: 'if', branches, orelse, line: ifToken.line };
  }

  parseImport() {
    const importToken = this.next();
    const nameToken = this.expect('NAME', undefined, 'import 后面要写模块名');
    this.endSimpleStatement(importToken.line);
    return { kind: 'import', module: nameToken.value, line: importToken.line };
  }

  parseBlock(headerLine) {
    this.expect('OP', ':', '这一行末尾要写一个冒号 ":"');
    if (this.match('NEWLINE')) {
      this.expect('INDENT', undefined, '冒号后面换行后，代码要缩进 4 个空格');
      const statements = [];
      while (!this.check('DEDENT') && !this.check('EOF')) {
        if (this.match('NEWLINE')) continue;
        statements.push(this.parseStatement());
      }
      if (statements.length === 0) {
        throw new PyError('IndentationError', 'expected an indented block', headerLine);
      }
      this.match('DEDENT');
      return statements;
    }
    // 单行块：for i in a: print(i)
    const statements = [this.parseStatement()];
    return statements;
  }

  parseExpression() {
    return this.parseOr();
  }

  parseOr() {
    let left = this.parseAnd();
    while (this.checkName('or')) {
      this.next();
      left = { kind: 'or', left, right: this.parseAnd() };
    }
    return left;
  }

  parseAnd() {
    let left = this.parseNot();
    while (this.checkName('and')) {
      this.next();
      left = { kind: 'and', left, right: this.parseNot() };
    }
    return left;
  }

  parseNot() {
    if (this.checkName('not')) {
      const token = this.next();
      return { kind: 'not', operand: this.parseNot(), line: token.line };
    }
    return this.parseComparison();
  }

  parseComparison() {
    const first = this.parseAdd();
    const operands = [first];
    const operators = [];
    while (this.peek().type === 'OP' && COMPARE_OPS.has(this.peek().value)) {
      operators.push(this.next().value);
      operands.push(this.parseAdd());
    }
    if (operators.length === 0) return first;
    return { kind: 'compare', operands, operators, line: first.line };
  }

  parseAdd() {
    let left = this.parseMultiply();
    while (this.peek().type === 'OP' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value;
      const right = this.parseMultiply();
      left = { kind: 'binary', op, left, right, line: left.line };
    }
    return left;
  }

  parseMultiply() {
    let left = this.parseUnary();
    while (this.peek().type === 'OP' && ['*', '/', '//', '%'].includes(this.peek().value)) {
      const op = this.next().value;
      const right = this.parseUnary();
      left = { kind: 'binary', op, left, right, line: left.line };
    }
    return left;
  }

  parseUnary() {
    const token = this.peek();
    if (token.type === 'OP' && (token.value === '-' || token.value === '+')) {
      this.next();
      return { kind: 'unary', op: token.value, operand: this.parseUnary(), line: token.line };
    }
    return this.parsePower();
  }

  parsePower() {
    const base = this.parsePostfix();
    if (this.peek().type === 'OP' && this.peek().value === '**') {
      this.next();
      const exponent = this.parseUnary();
      return { kind: 'binary', op: '**', left: base, right: exponent, line: base.line };
    }
    return base;
  }

  parsePostfix() {
    let node = this.parseAtom();
    while (true) {
      const token = this.peek();
      if (token.type === 'OP' && token.value === '.') {
        this.next();
        const nameToken = this.expect('NAME', undefined, '点号后面要写名字');
        node = { kind: 'attr', object: node, name: nameToken.value, line: token.line };
      } else if (token.type === 'OP' && token.value === '(') {
        this.next();
        const args = [];
        if (!this.check('OP', ')')) {
          while (true) {
            if (this.match('OP', '*')) {
              args.push({ star: true, value: this.parseExpression() });
            } else {
              args.push({ star: false, value: this.parseExpression() });
            }
            if (this.match('OP', ',')) {
              if (this.check('OP', ')')) break;
              continue;
            }
            break;
          }
        }
        this.expect('OP', ')', '函数调用的括号没有闭合');
        node = { kind: 'call', callee: node, args, line: node.line };
      } else if (token.type === 'OP' && token.value === '[') {
        this.next();
        const index = this.parseExpression();
        this.expect('OP', ']', '下标的中括号没有闭合');
        node = { kind: 'index', object: node, index, line: node.line };
      } else {
        break;
      }
    }
    return node;
  }

  parseAtom() {
    const token = this.peek();
    if (token.type === 'NUMBER') {
      this.next();
      return { kind: 'literal', value: INT(Number(token.value)), line: token.line };
    }
    if (token.type === 'FLOAT') {
      this.next();
      return { kind: 'literal', value: FLOAT(Number(token.value)), line: token.line };
    }
    if (token.type === 'STRING') {
      this.next();
      return { kind: 'literal', value: STR(token.value), line: token.line };
    }
    if (token.type === 'NAME') {
      this.next();
      if (token.value === 'True') return { kind: 'literal', value: BOOL(true), line: token.line };
      if (token.value === 'False') return { kind: 'literal', value: BOOL(false), line: token.line };
      if (token.value === 'None') return { kind: 'literal', value: NONE, line: token.line };
      return { kind: 'name', name: token.value, line: token.line };
    }
    if (this.match('OP', '[')) {
      const items = [];
      if (!this.check('OP', ']')) {
        while (true) {
          items.push(this.parseExpression());
          if (this.match('OP', ',')) {
            if (this.check('OP', ']')) break;
            continue;
          }
          break;
        }
      }
      this.expect('OP', ']', '列表的方括号没有闭合');
      return { kind: 'list', items, line: token.line };
    }
    if (this.match('OP', '(')) {
      const inner = this.parseExpression();
      this.expect('OP', ')', '括号没有闭合');
      return inner;
    }
    const shown = token.type === 'EOF' ? '文件结尾' : JSON.stringify(token.value ?? token.type);
    throw new PyError('SyntaxError', `invalid syntax（这里需要一个值，却遇到了 ${shown}）`, token.line);
  }
}

// ---------------------------------------------------------------------------
// 求值器
// ---------------------------------------------------------------------------
class Interpreter {
  constructor(options = {}) {
    this.maxSteps = Number.isFinite(options.maxSteps) ? options.maxSteps : 2000;
    this.maxOutput = Number.isFinite(options.maxOutput) ? options.maxOutput : 300;
    this.variables = new Map();
    this.output = [];
    this.trace = [];
    this.steps = 0;
    this.turtle = null;
    this.turtleCount = 0;
    this.segments = [];
    this.usedTurtle = false;
  }

  record(event) {
    this.trace.push(event);
  }

  tick(line) {
    this.steps += 1;
    if (this.steps > this.maxSteps) {
      throw new PyError('RuntimeError', `执行了 ${this.maxSteps} 步还没结束，可能是死循环（检查 while 的条件能否变成 False）`, line);
    }
  }

  run(statements) {
    for (const statement of statements) {
      this.execStatement(statement);
    }
  }

  execStatement(statement) {
    this.record({ type: 'line', line: statement.line });
    switch (statement.kind) {
      case 'assign': {
        this.tick(statement.line);
        const value = this.evalExpr(statement.value);
        let result = value;
        if (statement.op !== '=') {
          const current = this.variables.get(statement.name);
          if (current === undefined) {
            throw new PyError('NameError', `name '${statement.name}' is not defined`, statement.line);
          }
          result = this.binary(statement.op[0], current, value, statement.line);
        }
        this.variables.set(statement.name, result);
        this.record({
          type: 'assign',
          name: statement.name,
          value: result,
          text: formatValue(result),
          line: statement.line,
        });
        return;
      }
      case 'expr': {
        this.tick(statement.line);
        this.evalExpr(statement.expression);
        return;
      }
      case 'for': {
        this.tick(statement.line);
        const iterable = this.evalExpr(statement.iterable);
        const items = this.iterate(iterable, statement.line);
        for (const item of items) {
          this.tick(statement.line);
          this.variables.set(statement.varName, item);
          this.record({
            type: 'assign',
            name: statement.varName,
            value: item,
            text: formatValue(item),
            line: statement.line,
          });
          this.runBlock(statement.body);
        }
        return;
      }
      case 'while': {
        this.tick(statement.line);
        let guard = 0;
        while (truthy(this.evalExpr(statement.test))) {
          this.runBlock(statement.body);
          this.tick(statement.line);
          guard += 1;
          if (guard > this.maxSteps) {
            throw new PyError('RuntimeError', 'while 循环停不下来了：让条件最终变成 False，或者用计数器', statement.line);
          }
        }
        return;
      }
      case 'if': {
        this.tick(statement.line);
        for (const branch of statement.branches) {
          if (truthy(this.evalExpr(branch.test))) {
            this.runBlock(branch.body);
            return;
          }
        }
        if (statement.orelse) this.runBlock(statement.orelse);
        return;
      }
      case 'import': {
        this.tick(statement.line);
        if (statement.module !== 'turtle') {
          throw new PyError('ModuleNotFoundError', `No module named '${statement.module}'`, statement.line);
        }
        this.usedTurtle = true;
        this.variables.set('turtle', { t: 'module', name: 'turtle' });
        return;
      }
      case 'pass': {
        this.tick(statement.line);
        return;
      }
      default:
        throw new PyError('SyntaxError', '暂不支持这种语句', statement.line);
    }
  }

  runBlock(statements) {
    for (const statement of statements) this.execStatement(statement);
  }

  iterate(value, line) {
    if (value.t === 'str') return Array.from(value.v).map((ch) => STR(ch));
    if (value.t === 'list') return value.v;
    if (value.t === 'range') return value.v.map((n) => INT(n));
    throw new PyError('TypeError', `'${typeName(value)}' object is not iterable`, line);
  }

  evalExpr(node) {
    switch (node.kind) {
      case 'literal': return node.value;
      case 'name': {
        if (this.variables.has(node.name)) return this.variables.get(node.name);
        if (BUILTINS[node.name]) return { t: 'builtin', name: node.name };
        throw new PyError('NameError', `name '${node.name}' is not defined`, node.line);
      }
      case 'list': {
        const items = [];
        for (const item of node.items) items.push(this.evalExpr(item));
        return LIST(items);
      }
      case 'binary': {
        const left = this.evalExpr(node.left);
        const right = this.evalExpr(node.right);
        return this.binary(node.op, left, right, node.line);
      }
      case 'unary': {
        const value = this.evalExpr(node.operand);
        if (node.op === '+') {
          assertNumber(value, 'unary +', node.line);
          return value;
        }
        assertNumber(value, 'unary -', node.line);
        return value.t === 'int' ? INT(-value.v) : FLOAT(-value.v);
      }
      case 'not': {
        return BOOL(!truthy(this.evalExpr(node.operand)));
      }
      case 'and': {
        const left = this.evalExpr(node.left);
        return truthy(left) ? this.evalExpr(node.right) : left;
      }
      case 'or': {
        const left = this.evalExpr(node.left);
        return truthy(left) ? left : this.evalExpr(node.right);
      }
      case 'compare': {
        let left = this.evalExpr(node.operands[0]);
        for (let i = 0; i < node.operators.length; i += 1) {
          const right = this.evalExpr(node.operands[i + 1]);
          if (!this.compare(node.operators[i], left, right, node.line)) return BOOL(false);
          left = right;
        }
        return BOOL(true);
      }
      case 'attr': {
        const object = this.evalExpr(node.object);
        return this.getAttr(object, node.name, node.line);
      }
      case 'call': {
        const callee = this.evalExpr(node.callee);
        const args = [];
        for (const arg of node.args) {
          const value = this.evalExpr(arg.value);
          if (arg.star) {
            if (value.t === 'list') args.push(...value.v);
            else if (value.t === 'str') args.push(...Array.from(value.v).map((ch) => STR(ch)));
            else throw new PyError('TypeError', `argument after * must be an iterable, not ${typeName(value)}`, node.line);
          } else {
            args.push(value);
          }
        }
        return this.call(callee, args, node.line);
      }
      case 'index': {
        const object = this.evalExpr(node.object);
        const index = this.evalExpr(node.index);
        return this.index(object, index, node.line);
      }
      default:
        throw new PyError('SyntaxError', '暂不支持这种表达式', node.line ?? 0);
    }
  }

  binary(op, left, right, line) {
    if (op === '+') {
      if (left.t === 'str' && right.t === 'str') return STR(left.v + right.v);
      if (isNumber(left) && isNumber(right)) return this.numberResult(left.v + right.v, left, right);
      if (left.t === 'list' && right.t === 'list') return LIST([...left.v, ...right.v]);
      if (left.t === 'str') {
        throw new PyError('TypeError', `can only concatenate str (not "${typeName(right)}") to str`, line);
      }
      if (right.t === 'str') {
        throw new PyError('TypeError', `unsupported operand type(s) for +: '${typeName(left)}' and 'str'`, line);
      }
      throw this.unsupportedOperand('+', left, right, line);
    }
    if (op === '-') {
      this.requireNumbers(op, left, right, line);
      return this.numberResult(left.v - right.v, left, right);
    }
    if (op === '*') {
      if (isNumber(left) && isNumber(right)) return this.numberResult(left.v * right.v, left, right);
      if (left.t === 'str' && right.t === 'int') return STR(left.v.repeat(Math.max(0, right.v)));
      if (left.t === 'int' && right.t === 'str') return STR(right.v.repeat(Math.max(0, left.v)));
      if (left.t === 'list' && right.t === 'int') {
        return LIST(Array.from({ length: Math.max(0, right.v) }, () => left.v).flat());
      }
      throw this.unsupportedOperand('*', left, right, line);
    }
    if (op === '/') {
      this.requireNumbers(op, left, right, line);
      if (right.v === 0) throw new PyError('ZeroDivisionError', 'division by zero', line);
      return FLOAT(left.v / right.v);
    }
    if (op === '//') {
      this.requireNumbers(op, left, right, line);
      if (right.v === 0) throw new PyError('ZeroDivisionError', 'integer division or modulo by zero', line);
      const result = Math.floor(left.v / right.v);
      return left.t === 'int' && right.t === 'int' ? INT(result) : FLOAT(result);
    }
    if (op === '%') {
      this.requireNumbers(op, left, right, line);
      if (right.v === 0) throw new PyError('ZeroDivisionError', 'integer modulo by zero', line);
      const result = ((left.v % right.v) + right.v) % right.v;
      return this.numberResult(result, left, right);
    }
    if (op === '**') {
      this.requireNumbers(op, left, right, line);
      if (right.t === 'int' && right.v >= 0 && left.t === 'int') {
        return INT(left.v ** right.v);
      }
      return FLOAT(left.v ** right.v);
    }
    throw new PyError('SyntaxError', `不支持的运算符 ${op}`, line);
  }

  unsupportedOperand(op, left, right, line) {
    return new PyError('TypeError', `unsupported operand type(s) for ${op}: '${typeName(left)}' and '${typeName(right)}'`, line);
  }

  requireNumbers(op, left, right, line) {
    if (!isNumber(left) || !isNumber(right)) {
      if (left.t === 'str' && op === '*' && right.t === 'str') {
        throw new PyError('TypeError', 'can only multiply str by int', line);
      }
      throw this.unsupportedOperand(op, left, right, line);
    }
  }

  numberResult(value, left, right) {
    if (left.t === 'int' && right.t === 'int') return INT(value);
    return FLOAT(value);
  }

  compare(op, left, right, line) {
    if (op === '==' || op === '!=') {
      const equal = this.equal(left, right);
      return op === '==' ? equal : !equal;
    }
    let result;
    if (isNumber(left) && isNumber(right)) {
      result = [left.v, right.v];
    } else if (left.t === 'str' && right.t === 'str') {
      result = [left.v, right.v];
    } else if (left.t === 'bool' && right.t === 'bool') {
      result = [left.v ? 1 : 0, right.v ? 1 : 0];
    } else {
      throw new PyError('TypeError', `'${op}' not supported between instances of '${typeName(left)}' and '${typeName(right)}'`, line);
    }
    const [a, b] = result;
    switch (op) {
      case '<': return a < b;
      case '>': return a > b;
      case '<=': return a <= b;
      case '>=': return a >= b;
      default: return false;
    }
  }

  equal(left, right) {
    if (isNumber(left) && isNumber(right)) return left.v === right.v;
    if (left.t !== right.t) {
      if ((left.t === 'bool' && isNumber(right)) || (right.t === 'bool' && isNumber(left))) {
        return (left.t === 'bool' ? (left.v ? 1 : 0) : left.v) === (right.t === 'bool' ? (right.v ? 1 : 0) : right.v);
      }
      return false;
    }
    if (left.t === 'list') {
      if (left.v.length !== right.v.length) return false;
      return left.v.every((item, index) => this.equal(item, right.v[index]));
    }
    return left.v === right.v;
  }

  getAttr(object, name, line) {
    if (object.t === 'str') {
      if (STR_METHODS.has(name)) return { t: 'method', kind: 'str', name, receiver: object };
      throw new PyError('AttributeError', `'str' object has no attribute '${name}'`, line);
    }
    if (object.t === 'turtle') {
      if (TURTLE_METHODS.has(name)) return { t: 'method', kind: 'turtle', name, receiver: object };
      throw new PyError('AttributeError', `'Turtle' object has no attribute '${name}'`, line);
    }
    if (object.t === 'module' && object.name === 'turtle') {
      if (name === 'Turtle') return { t: 'turtleclass' };
      throw new PyError('AttributeError', `module 'turtle' has no attribute '${name}'`, line);
    }
    if (object.t === 'list') {
      throw new PyError('AttributeError', `'list' object has no attribute '${name}'（这一关用不到列表方法）`, line);
    }
    throw new PyError('AttributeError', `'${typeName(object)}' object has no attribute '${name}'`, line);
  }

  index(object, index, line) {
    if (index.t !== 'int') {
      throw new PyError('TypeError', `${object.t === 'str' ? 'string' : 'list'} indices must be integers, not '${typeName(index)}'`, line);
    }
    if (object.t === 'str') {
      const chars = Array.from(object.v);
      let i = index.v;
      if (i < 0) i += chars.length;
      if (i < 0 || i >= chars.length) {
        throw new PyError('IndexError', 'string index out of range', line);
      }
      return STR(chars[i]);
    }
    if (object.t === 'list') {
      let i = index.v;
      if (i < 0) i += object.v.length;
      if (i < 0 || i >= object.v.length) {
        throw new PyError('IndexError', 'list index out of range', line);
      }
      return object.v[i];
    }
    throw new PyError('TypeError', `'${typeName(object)}' object is not subscriptable`, line);
  }

  call(callee, args, line) {
    if (callee.t === 'builtin') {
      return this.callBuiltin(callee.name, args, line);
    }
    if (callee.t === 'method') {
      return this.callMethod(callee, args, line);
    }
    if (callee.t === 'turtleclass') {
      if (args.length !== 0) {
        throw new PyError('TypeError', 'Turtle() takes no arguments（这里不用传参数）', line);
      }
      this.turtleCount += 1;
      const turtle = {
        t: 'turtle',
        id: this.turtleCount,
        x: 0,
        y: 0,
        heading: 0,
        penDown: true,
      };
      this.usedTurtle = true;
      return turtle;
    }
    throw new PyError('TypeError', `'${typeName(callee)}' object is not callable`, line);
  }

  callBuiltin(name, args, line) {
    switch (name) {
      case 'print': {
        const text = args.map((arg) => formatValue(arg)).join(' ');
        this.output.push(text);
        this.record({ type: 'print', text, line });
        if (this.output.length > this.maxOutput) {
          throw new PyError('RuntimeError', `输出超过 ${this.maxOutput} 行，可能是死循环`, line);
        }
        return NONE;
      }
      case 'len': {
        if (args.length !== 1) throw new PyError('TypeError', `len() takes exactly one argument (${args.length} given)`, line);
        const value = args[0];
        if (value.t === 'str') return INT(Array.from(value.v).length);
        if (value.t === 'list') return INT(value.v.length);
        throw new PyError('TypeError', `object of type '${typeName(value)}' has no len()`, line);
      }
      case 'str': {
        if (args.length > 1) throw new PyError('TypeError', 'str() takes at most 1 argument', line);
        if (args.length === 0) return STR('');
        return STR(formatValue(args[0]));
      }
      case 'int': {
        if (args.length !== 1) throw new PyError('TypeError', `int() takes exactly one argument (${args.length} given)`, line);
        const value = args[0];
        if (value.t === 'int') return value;
        if (value.t === 'float') return INT(Math.trunc(value.v));
        if (value.t === 'bool') return INT(value.v ? 1 : 0);
        if (value.t === 'str') {
          const text = value.v.trim();
          if (!/^[+-]?\d+$/.test(text)) {
            throw new PyError('ValueError', `invalid literal for int() with base 10: '${value.v}'`, line);
          }
          return INT(Number.parseInt(text, 10));
        }
        throw new PyError('TypeError', `int() argument must be a string or a number, not '${typeName(value)}'`, line);
      }
      case 'float': {
        if (args.length !== 1) throw new PyError('TypeError', `float() takes exactly one argument (${args.length} given)`, line);
        const value = args[0];
        if (value.t === 'float') return value;
        if (value.t === 'int') return FLOAT(value.v);
        if (value.t === 'bool') return FLOAT(value.v ? 1 : 0);
        if (value.t === 'str') {
          const text = value.v.trim();
          if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(text)) {
            throw new PyError('ValueError', `could not convert string to float: '${value.v}'`, line);
          }
          return FLOAT(Number.parseFloat(text));
        }
        throw new PyError('TypeError', `float() argument must be a string or a number, not '${typeName(value)}'`, line);
      }
      case 'range': {
        const numbers = args.map((arg) => {
          if (arg.t !== 'int') throw new PyError('TypeError', `'${typeName(arg)}' object cannot be interpreted as an integer`, line);
          return arg.v;
        });
        if (numbers.length < 1 || numbers.length > 3) {
          throw new PyError('TypeError', `range expected 1 to 3 arguments, got ${numbers.length}`, line);
        }
        let start = 0;
        let stop = 0;
        let step = 1;
        if (numbers.length === 1) {
          stop = numbers[0];
        } else if (numbers.length === 2) {
          start = numbers[0];
          stop = numbers[1];
        } else {
          start = numbers[0];
          stop = numbers[1];
          step = numbers[2];
        }
        if (step === 0) throw new PyError('ValueError', 'range() arg 3 must not be zero', line);
        const values = [];
        if (step > 0) {
          for (let n = start; n < stop && values.length < 10000; n += step) values.push(n);
        } else {
          for (let n = start; n > stop && values.length < 10000; n += step) values.push(n);
        }
        return { t: 'range', v: values };
      }
      default:
        throw new PyError('NameError', `name '${name}' is not defined`, line);
    }
  }

  callMethod(method, args, line) {
    if (method.kind === 'str') {
      const text = method.receiver.v;
      switch (method.name) {
        case 'upper': return STR(text.toUpperCase());
        case 'lower': return STR(text.toLowerCase());
        case 'isdigit': return BOOL(text.length > 0 && /^[0-9]+$/.test(text));
        case 'isalpha': return BOOL(text.length > 0 && /^[A-Za-z\u4e00-\u9fff]+$/.test(text));
        case 'isprintable': return BOOL(!/[\u0000-\u001f\u007f]/.test(text));
        default: throw new PyError('AttributeError', `'str' object has no attribute '${method.name}'`, line);
      }
    }
    if (method.kind === 'turtle') {
      const turtle = method.receiver;
      const num = (value) => {
        if (!isNumber(value)) {
          throw new PyError('TypeError', `${method.name}() 需要一个数字参数`, line);
        }
        return value.v;
      };
      switch (method.name) {
        case 'forward':
        case 'fd': {
          if (args.length !== 1) throw new PyError('TypeError', `${method.name}() takes exactly one argument`, line);
          const distance = num(args[0]);
          const radians = (turtle.heading * Math.PI) / 180;
          const x2 = turtle.x + Math.cos(radians) * distance;
          const y2 = turtle.y + Math.sin(radians) * distance;
          const segment = { x1: turtle.x, y1: turtle.y, x2, y2, pen: turtle.penDown };
          turtle.x = x2;
          turtle.y = y2;
          if (turtle.penDown) {
            this.segments.push(segment);
            if (this.segments.length > TURTLE_LIMIT_SEGMENTS) {
              throw new PyError('RuntimeError', '画笔画的线段太多了，检查循环次数', line);
            }
          }
          this.record({ type: 'turtle', kind: 'move', segment, line });
          return NONE;
        }
        case 'backward':
        case 'bk': {
          if (args.length !== 1) throw new PyError('TypeError', `${method.name}() takes exactly one argument`, line);
          const distance = num(args[0]);
          const radians = (turtle.heading * Math.PI) / 180;
          const x2 = turtle.x - Math.cos(radians) * distance;
          const y2 = turtle.y - Math.sin(radians) * distance;
          const segment = { x1: turtle.x, y1: turtle.y, x2, y2, pen: turtle.penDown };
          turtle.x = x2;
          turtle.y = y2;
          if (turtle.penDown) this.segments.push(segment);
          this.record({ type: 'turtle', kind: 'move', segment, line });
          return NONE;
        }
        case 'right':
        case 'rt': {
          if (args.length !== 1) throw new PyError('TypeError', `${method.name}() takes exactly one argument`, line);
          turtle.heading -= num(args[0]);
          this.record({ type: 'turtle', kind: 'turn', line });
          return NONE;
        }
        case 'left':
        case 'lt': {
          if (args.length !== 1) throw new PyError('TypeError', `${method.name}() takes exactly one argument`, line);
          turtle.heading += num(args[0]);
          this.record({ type: 'turtle', kind: 'turn', line });
          return NONE;
        }
        case 'speed': {
          if (args.length !== 1) throw new PyError('TypeError', 'speed() takes exactly one argument', line);
          const value = args[0];
          if (value.t !== 'str' && value.t !== 'int') {
            throw new PyError('TypeError', "speed() 的参数可以是 'fast' / 'slow' 等字符串，或 0~10 的数字", line);
          }
          return NONE;
        }
        case 'penup':
        case 'pu':
          turtle.penDown = false;
          return NONE;
        case 'pendown':
        case 'pd':
          turtle.penDown = true;
          return NONE;
        default:
          throw new PyError('AttributeError', `'Turtle' object has no attribute '${method.name}'`, line);
      }
    }
    throw new PyError('TypeError', '不能调用这个对象', line);
  }
}

const BUILTINS = {
  print: true,
  len: true,
  str: true,
  int: true,
  float: true,
  range: true,
};

const STR_METHODS = new Set(['upper', 'lower', 'isdigit', 'isalpha', 'isprintable']);
const TURTLE_METHODS = new Set([
  'forward', 'fd', 'backward', 'bk', 'right', 'rt', 'left', 'lt',
  'speed', 'penup', 'pu', 'pendown', 'pd',
]);

// ---------------------------------------------------------------------------
// 对外入口
// ---------------------------------------------------------------------------
export function runPython(source, options = {}) {
  const interpreter = new Interpreter(options);
  let error = null;
  try {
    const tokens = tokenize(source);
    const parser = new Parser(tokens);
    const statements = parser.parseProgram();
    interpreter.run(statements);
  } catch (thrown) {
    if (thrown instanceof PyError) {
      error = {
        type: thrown.pyType,
        message: thrown.message,
        line: thrown.line || 0,
        friendly: FRIENDLY_HINT[thrown.pyType] ?? '出错了，检查一下这一行。',
      };
    } else {
      error = {
        type: 'InternalError',
        message: thrown?.message ?? String(thrown),
        line: 0,
        friendly: '解释器内部错误，请把这一关的代码反馈给老师。',
      };
    }
    interpreter.record({
      type: 'error',
      errorType: error.type,
      message: error.message,
      line: error.line,
    });
  }

  const variables = [];
  for (const [name, value] of interpreter.variables.entries()) {
    if (value.t === 'module') continue;
    variables.push({ name, type: typeName(value), text: formatValue(value) });
  }

  return {
    ok: error === null,
    output: interpreter.output,
    trace: interpreter.trace,
    error,
    variables,
    segments: interpreter.segments,
    usedTurtle: interpreter.usedTurtle,
    steps: interpreter.steps,
    turtle: interpreter.turtle ?? {
      x: 0,
      y: 0,
      heading: 0,
    },
  };
}

export { PyError, formatValue, typeName, truthy };
