// Integration check: activate the real `kb` and `contract` plugin rows for every
// preset exactly as `cordis.patch.yml` declares them, then exercise one tool from
// each. Catches config typos (missing dirs, bad ledger path, wrong schema dir)
// that unit tests with hand-written config would miss.
//
// Run:
//   python scripts/dump-preset-configs.py   # writes evals/preset-configs.json
//   node scripts/test-presets.mjs

import { apply as applyKb } from '../kb/index.js';
import { apply as applyContract } from '../contract/index.js';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const bundle = decodeURIComponent(root).replace(/^\/([A-Za-z]:)/, '$1');
const definitions = JSON.parse(await readFile(join(bundle, 'evals', 'preset-configs.json'), 'utf8'));

const failures = [];
function check(condition, message) {
  if (!condition) failures.push(message);
}

// The tool registry only accepts a JSON Schema subset: type / oneOf / properties /
// required / additionalProperties / items / enum / const plus annotations. `required`
// is an array on an object node — a per-property boolean is rejected at registration
// time, which a fake context otherwise hides.
const ALLOWED_SCHEMA_KEYWORDS = new Set([
  'type', 'oneOf', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const', 'description', 'title',
]);
const ALLOWED_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object', 'null']);

function assertSchemaSubset(schema, path, problems) {
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) {
    problems.push(`${path} must be a schema object`);
    return;
  }
  for (const key of Object.keys(schema)) {
    if (!ALLOWED_SCHEMA_KEYWORDS.has(key)) problems.push(`${path}.${key} is not a supported keyword`);
  }
  if (schema.type !== undefined && !ALLOWED_TYPES.has(schema.type)) {
    problems.push(`${path}.type "${schema.type}" is not supported`);
  }
  if (schema.required !== undefined) {
    if (!Array.isArray(schema.required)) problems.push(`${path}.required must be an array of property names, got ${typeof schema.required}`);
    else if (schema.required.some((name) => typeof name !== 'string')) problems.push(`${path}.required must contain strings`);
    else if (schema.type !== 'object') problems.push(`${path}.required is only supported on an object node`);
    else {
      for (const name of schema.required) {
        if (schema.properties === undefined || !Object.hasOwn(schema.properties, name)) {
          problems.push(`${path}.required names "${name}", which is not declared in properties`);
        }
      }
    }
  }
  if (schema.additionalProperties !== undefined && typeof schema.additionalProperties !== 'boolean') {
    problems.push(`${path}.additionalProperties must be a boolean`);
  }
  if (schema.properties !== undefined) {
    if (typeof schema.properties !== 'object' || schema.properties === null) problems.push(`${path}.properties must be an object`);
    else for (const [key, child] of Object.entries(schema.properties)) assertSchemaSubset(child, `${path}.properties.${key}`, problems);
  }
  if (schema.items !== undefined) assertSchemaSubset(schema.items, `${path}.items`, problems);
  if (Array.isArray(schema.oneOf)) schema.oneOf.forEach((branch, index) => assertSchemaSubset(branch, `${path}.oneOf[${index}]`, problems));
}

function makeContext() {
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
  return { ctx, tools };
}

const summary = [];
for (const preset of definitions) {
  const { ctx, tools } = makeContext();
  const activated = [];

  if (preset.kb !== null) {
    applyKb(ctx, preset.kb);
    activated.push('kb');
  }
  if (preset.contract !== null) {
    applyContract(ctx, preset.contract);
    activated.push('contract');
  }

  const expectedKb = preset.kb === null ? 0 : 3;
  const expectedContract = preset.contract === null ? 0 : preset.contract.ledgerPath === undefined || preset.contract.ledgerPath === '' ? 3 : 4;
  check(tools.size === expectedKb + expectedContract, `${preset.id}: expected ${expectedKb + expectedContract} tools, got ${tools.size} (${[...tools.keys()].join(',')})`);

  for (const [toolName, definition] of tools) {
    const problems = [];
    assertSchemaSubset(definition.output.schema, `${preset.id}.${toolName}.output.schema`, problems);
    for (const problem of problems) failures.push(problem);
    check(typeof definition.output.render === 'function', `${preset.id}.${toolName}: missing output.render`);
    check(Array.isArray(definition.parameters) === false && typeof definition.parameters === 'object', `${preset.id}.${toolName}: parameters must be a property map`);
  }

  let searchHits = 0;
  if (preset.kb !== null && tools.has('kb_search')) {
    const result = await tools.get('kb_search').execute({ query: '教学', limit: 3 }, { signal: new AbortController().signal });
    searchHits = result.totalMatches;
    check(result.totalMatches > 0, `${preset.id}: kb_search returned no matches for 教学`);
  }

  let evalPassed = 0;
  if (preset.contract !== null && tools.has('eval_run')) {
    const result = await tools.get('eval_run').execute({}, { signal: new AbortController().signal });
    evalPassed = result.passed;
    check(result.failed === 0, `${preset.id}: eval_run had ${result.failed} failing case(s)`);
  }

  summary.push({
    preset: preset.id,
    activated,
    tools: [...tools.keys()],
    kbSearchHits: searchHits,
    goldenPassed: evalPassed,
  });
}

console.log(JSON.stringify({ presets: summary, failures }, null, 2));
if (failures.length > 0) process.exitCode = 1;
