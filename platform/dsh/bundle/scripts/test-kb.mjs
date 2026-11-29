// Offline test for the local knowledge-base plugin.
// Run: node "E:\Deepseek-harness project\knodo-agents\scripts\test-kb.mjs"
//
// It needs no DSH process: the plugin registers on a fake scoped context, then
// the test exercises the same tools an Agent would call.

import { apply, _test } from '../kb/index.js';

const config = {
  bases: [
    {
      id: 'knodo',
      name: '霜铃 Knodo 教学资产',
      description: '提示词、契约、阶段策略与教学技能',
      dirs: ['E:/K12/platform/knodo'],
    },
    {
      id: 'curriculum',
      name: 'K12 课程与题库',
      description: '课程版本、题目草稿与代码任务',
      dirs: ['E:/K12/curriculum'],
    },
    {
      id: 'classroom',
      name: '霜铃课堂内容包',
      description: '四学段课堂内容',
      dirs: ['E:/K12/platform/knodo/bundles/classroom/content'],
    },
  ],
};

const tools = new Map();
const ctx = {
  effect(callback) {
    const dispose = callback();
    return typeof dispose === 'function' ? dispose : () => {};
  },
  tools: {
    register(definition) {
      tools.set(definition.name, definition);
      return () => tools.delete(definition.name);
    },
  },
};

const failures = [];
function check(condition, message) {
  if (!condition) failures.push(message);
}

function validateValue(definition, value) {
  const schema = definition.output.schema;
  check(typeof value === 'object' && value !== null, `${definition.name} must return an object`);
  for (const required of schema.required ?? []) {
    check(Object.hasOwn(value, required), `${definition.name} result misses required field ${required}`);
  }
  for (const [key, property] of Object.entries(schema.properties ?? {})) {
    if (!(key in value)) continue;
    const expected = property.type;
    if (expected === 'array') check(Array.isArray(value[key]), `${definition.name}.${key} must be an array`);
    if (expected === 'string') check(typeof value[key] === 'string', `${definition.name}.${key} must be a string`);
    if (expected === 'integer') check(Number.isInteger(value[key]), `${definition.name}.${key} must be an integer`);
    if (expected === 'number') check(typeof value[key] === 'number', `${definition.name}.${key} must be a number`);
    if (expected === 'boolean') check(typeof value[key] === 'boolean', `${definition.name}.${key} must be a boolean`);
  }
}

async function callTool(name, args) {
  const definition = tools.get(name);
  if (definition === undefined) throw new Error(`tool ${name} was not registered`);
  const value = await definition.execute(args, { signal: new AbortController().signal });
  validateValue(definition, value);
  const rendered = definition.output.render(args, value);
  check(Array.isArray(rendered) && rendered[0]?.type === 'text', `${name} render must return one text block`);
  return value;
}

async function expectThrow(label, operation) {
  try {
    await operation();
    failures.push(`${label} should have thrown`);
  } catch {
    // Expected.
  }
}

apply(ctx, config);
check(tools.size === 3, `expected 3 tools, got ${tools.size}`);

const listed = await callTool('kb_list', {});
check(listed.bases.length === 3, `expected 3 bases, got ${listed.bases.length}`);

const chinese = await callTool('kb_search', { query: '人工智能 分类', limit: 5 });
check(chinese.totalMatches > 0, 'Chinese search returned no matches');
check(chinese.matches.length > 0, 'Chinese search returned no rows');
check(chinese.matches.every((match) => match.path.length > 0 && match.locator.includes('-')), 'matches miss path/locator');

const english = await callTool('kb_search', { query: 'TEACH_TURN', base: 'knodo', limit: 3 });
check(english.totalMatches > 0, 'English contract search returned no matches');

const teacherPrompt = await callTool('kb_search', { query: '小学教师 低年级', base: 'knodo', limit: 3 });
check(teacherPrompt.totalMatches > 0, 'teacher prompt search returned no matches');

const first = chinese.matches[0];
const firstStart = Number(first.locator.split('-')[0]);
const read = await callTool('kb_read', {
  path: first.path,
  base: first.base,
  offset: firstStart,
  limit: 40,
});
check(read.text.trim().length > 0, 'kb_read returned empty text');
check(read.startLine === firstStart, 'kb_read ignored offset');

await expectThrow('path traversal', () => callTool('kb_read', { path: '../README.md', base: 'knodo' }));
await expectThrow('absolute path outside roots', () => callTool('kb_read', { path: 'C:/Windows/win.ini' }));
await expectThrow('empty query', () => callTool('kb_search', { query: '   ' }));

const chunks = _test.buildChunks('# 标题\n\n段落一。\n\n## 小节\n\n段落二。');
check(chunks.length >= 2, 'chunk builder should split headings into chunks');
check(_test.isWithin('E:/K12/platform/knodo', 'E:/K12/platform/knodo/tutor/v1/system-prompt.md'), 'isWithin rejected a child');
check(!_test.isWithin('E:/K12/platform/knodo', 'E:/K12/platform/README.md'), 'isWithin accepted a sibling');

const summary = {
  tools: [...tools.keys()],
  bases: listed.bases.map((base) => base.id),
  chineseMatches: chinese.totalMatches,
  chineseTop: chinese.matches.slice(0, 2).map((match) => `${match.path}:${match.locator}`),
  englishMatches: english.totalMatches,
  teacherPromptMatches: teacherPrompt.totalMatches,
  readWindow: `${read.startLine}-${read.endLine}/${read.totalLines}`,
  failures,
};

console.log(JSON.stringify(summary, null, 2));
if (failures.length > 0) process.exitCode = 1;
