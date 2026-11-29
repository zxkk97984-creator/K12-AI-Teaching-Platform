// Offline test for the deterministic contract / citation / ledger / eval tools.
// Run: node "E:\Deepseek-harness project\knodo-agents\scripts\test-contract.mjs"
//
// It needs no DSH process: the plugin registers on a fake scoped context and the
// test calls the same tools an Agent would call.

import { apply } from '../contract/index.js';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const bundle = decodeURIComponent(root).replace(/^\/([A-Za-z]:)/, '$1');

const ledgerPath = join(tmpdir(), `knodo-ledger-${Date.now()}.jsonl`);

const config = {
  schemasDir: join(bundle, 'skills', 'contract', 'knodo-contract-mode', 'references'),
  casesDir: join(bundle, 'evals', 'cases'),
  ledgerPath,
  bases: [
    { id: 'knodo', dirs: ['E:/K12/platform/knodo'] },
    { id: 'curriculum', dirs: ['E:/K12/curriculum'] },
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

async function callTool(name, args) {
  const definition = tools.get(name);
  if (definition === undefined) throw new Error(`tool ${name} was not registered`);
  const value = await definition.execute(args, { signal: new AbortController().signal });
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
check(tools.size === 4, `expected 4 tools, got ${tools.size}: ${[...tools.keys()].join(', ')}`);

// 1. Golden cases.
const suite = await callTool('eval_run', { verbose: true });
check(suite.total >= 7, `expected at least 7 golden cases, got ${suite.total}`);
check(suite.failed === 0, `golden cases failed: ${suite.cases.filter((item) => item.status === 'fail').map((item) => `${item.name} (${item.actual})`).join('; ')}`);

// 2. Direct validation of a valid payload and a hand-broken one.
const acceptCase = JSON.parse(await readFile(join(bundle, 'evals', 'cases', 'teaching-response.accept.json'), 'utf8'));
const accepted = await callTool('contract_validate', {
  contract: acceptCase.contract,
  payload: acceptCase.payload,
  context: acceptCase.context,
});
check(accepted.valid === true, 'valid teaching response was rejected');

const broken = structuredClone(acceptCase.payload);
broken.phase_suggestion = 'COMPLETED';
broken.message_markdown = '<script>alert(1)</script>你好';
const rejected = await callTool('contract_validate', {
  contract: acceptCase.contract,
  payload: broken,
  context: acceptCase.context,
});
check(rejected.valid === false, 'invalid payload was accepted');
check(
  rejected.errors.some((error) => error.code === 'PHASE_INVALID'),
  'expected PHASE_INVALID',
);
check(
  rejected.errors.some((error) => error.code === 'UNSAFE_MARKDOWN'),
  'expected UNSAFE_MARKDOWN',
);

// 3. Citation verification against the real repository.
const citation = await callTool('citation_verify', {
  refs: [
    { path: 'tutor/v1/system-prompt.md', locator: '1-6' },
    { path: 'tutor/v1/system-prompt.md', locator: '1-999999' },
    { path: '../README.md', locator: '1-2' },
  ],
  base: 'knodo',
});
check(citation.total === 3, 'citation total mismatch');
check(citation.verified === 1, `expected exactly 1 verified citation, got ${citation.verified}`);
check(
  citation.results.some((result) => result.status === 'out_of_range'),
  'expected an out_of_range result',
);
check(
  citation.results.some((result) => result.status === 'not_found'),
  'expected a not_found result for path traversal',
);

const contentCheck = await callTool('citation_verify', {
  refs: [{ path: 'tutor/v1/system-prompt.md', locator: '1-3' }],
  base: 'knodo',
  contains: '霜铃',
});
check(contentCheck.verified === 1, 'content check should verify a matching window');

const contentMiss = await callTool('citation_verify', {
  refs: [{ path: 'tutor/v1/system-prompt.md', locator: '1-3' }],
  base: 'knodo',
  contains: '完全不存在的短语',
});
check(contentMiss.results[0].status === 'content_mismatch', 'content check should fail on a missing phrase');

// 4. Memory ledger: append, dedupe, confirm, reject, verify integrity.
const appended = await callTool('memory_ledger', {
  action: 'append',
  facts: [
    { key: 'learning.interest.ai', statement: '用户对人工智能感兴趣。', category: 'INTEREST', source: 'm1' },
    { key: 'goal.study.python', statement: '用户想学 Python。', category: 'GOAL', source: 'm2' },
  ],
});
check(appended.count === 2, `expected 2 candidates, got ${appended.count}`);

const deduped = await callTool('memory_ledger', {
  action: 'append',
  facts: [{ key: 'learning.interest.ai', statement: '用户对人工智能感兴趣。', category: 'INTEREST', source: 'm1' }],
});
check(deduped.count === 0, 'duplicate candidate should not be recorded twice');

const candidates = await callTool('memory_ledger', { action: 'list', state: 'candidate' });
check(candidates.count === 2, `expected 2 candidates, got ${candidates.count}`);
const firstSeq = candidates.entries[0].seq;

await callTool('memory_ledger', { action: 'confirm', seq: firstSeq, note: '用户已确认' });
const secondSeq = candidates.entries[1].seq;
await callTool('memory_ledger', { action: 'reject', seq: secondSeq, note: '不稳定' });

const exported = await callTool('memory_ledger', { action: 'export' });
check(exported.count === 1, `expected 1 confirmed entry, got ${exported.count}`);
check(exported.entries.every((entry) => entry.state === 'confirmed'), 'export must only include confirmed entries');

const verified = await callTool('memory_ledger', { action: 'verify' });
check(verified.integrity.ok === true, 'ledger hash chain should be intact');

// Tamper with one line and confirm the chain check notices.
const lines = (await readFile(ledgerPath, 'utf8')).trim().split('\n');
const tampered = JSON.parse(lines[0]);
tampered.fact.statement = '被篡改的陈述';
lines[0] = JSON.stringify(tampered);
await writeFile(ledgerPath, `${lines.join('\n')}\n`, 'utf8');
const tamperedCheck = await callTool('memory_ledger', { action: 'verify' });
check(tamperedCheck.integrity.ok === false, 'tampered ledger should fail integrity verification');

await expectThrow('confirm without seq', () => callTool('memory_ledger', { action: 'confirm' }));
await expectThrow('unknown contract', () => callTool('contract_validate', { contract: 'nope', payload: {} }));

await rm(ledgerPath, { force: true });

console.log(
  JSON.stringify(
    {
      tools: [...tools.keys()],
      goldenCases: { total: suite.total, passed: suite.passed, failed: suite.failed },
      citations: { total: citation.total, verified: citation.verified },
      ledger: { candidates: appended.count, confirmed: exported.count, tamperDetected: tamperedCheck.integrity.ok === false },
      failures,
    },
    null,
    2,
  ),
);
if (failures.length > 0) process.exitCode = 1;
