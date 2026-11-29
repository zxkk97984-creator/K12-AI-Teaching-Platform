// Deterministic contract, citation, ledger and evaluation tools for the
// Knodo-style K12 assistants.
//
// Why this exists: the platform contract says a tutor "must return one JSON
// object that follows the schema". A prompt alone cannot guarantee that, and a
// platform-side validator is opaque and unavailable before the answer is sent.
// These tools make the rules executable on this machine:
//
//   contract_validate - JSON Schema + semantic rules (allowed sources, objective
//                       ids, action limits, quiz answer consistency, verbatim
//                       memory quotes)
//   citation_verify   - resolves a cited `path:lines` against the real files
//   memory_ledger     - append-only, hash-chained, human-confirmed memory
//                       candidates instead of silent auto-capture
//   eval_run          - golden-case regression suite for the contract checks
//
// The module uses only Node.js built-ins so it survives Harness upgrades.

import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, stat, appendFile, readdir } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

const SCHEMA_FILES = {
  'teaching-request': 'teaching-request.schema.json',
  'teaching-response': 'teaching-response.schema.json',
  'teaching-turn-response': 'teaching-turn-response.schema.json',
  'designer-request': 'designer-request.schema.json',
  'quiz-draft': 'quiz-draft.schema.json',
  'lesson-package-draft': 'lesson-package-draft.schema.json',
  'memory-extract-request': 'memory-extract-request.schema.json',
  'memory-extract-response': 'memory-extract-response.schema.json',
};

const PHASE_VALUES = new Set(['ORIENT', 'EXPLAIN', 'CHECK', 'PRACTICE', 'REFLECT', null]);
const ACTION_TYPES = new Set(['OFFER_QUIZ', 'OPEN_RESOURCE', 'OPEN_ANIMATION', 'OPEN_CODE_TASK']);

// ---------------------------------------------------------------------------
// JSON Schema subset validator
// ---------------------------------------------------------------------------

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function deepEqual(left, right) {
  if (left === right) return true;
  if (typeOf(left) !== typeOf(right)) return false;
  if (Array.isArray(left)) {
    return left.length === right.length && left.every((item, index) => deepEqual(item, right[index]));
  }
  if (left !== null && typeof left === 'object') {
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index] && deepEqual(left[key], right[key]));
  }
  return false;
}

function resolveRef(root, ref) {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return undefined;
  let node = root;
  for (const raw of ref.slice(2).split('/')) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (node === null || typeof node !== 'object' || !(key in node)) return undefined;
    node = node[key];
  }
  return node;
}

function checkType(expected, value) {
  const actual = typeOf(value);
  if (expected === 'number') return actual === 'number' || actual === 'integer';
  if (expected === 'integer') return actual === 'integer';
  return actual === expected;
}

/** Validate one JSON value against a supported JSON Schema subset. */
function validateNode(schema, value, root, path, errors, depth = 0) {
  if (schema === true || schema === undefined) return;
  if (schema === false) {
    errors.push({ path, code: 'SCHEMA_FALSE', message: 'no value is allowed here' });
    return;
  }
  if (depth > 40) {
    errors.push({ path, code: 'SCHEMA_DEPTH', message: 'schema nesting is too deep' });
    return;
  }

  if (schema.$ref !== undefined) {
    const target = resolveRef(root, schema.$ref);
    if (target === undefined) {
      errors.push({ path, code: 'SCHEMA_REF', message: `unresolved $ref ${schema.$ref}` });
      return;
    }
    validateNode(target, value, root, path, errors, depth + 1);
    return;
  }

  for (const keyword of ['allOf']) {
    if (Array.isArray(schema[keyword])) {
      for (const branch of schema[keyword]) validateNode(branch, value, root, path, errors, depth + 1);
    }
  }

  if (Array.isArray(schema.anyOf)) {
    const branchErrors = [];
    for (const branch of schema.anyOf) {
      const local = [];
      validateNode(branch, value, root, path, local, depth + 1);
      if (local.length === 0) {
        branchErrors.length = 0;
        break;
      }
      branchErrors.push(local);
    }
    if (branchErrors.length === schema.anyOf.length) {
      const detail = branchErrors.map((branch, index) => `#${index + 1}: ${branch[0]?.message ?? 'invalid'}`).join('; ');
      errors.push({ path, code: 'ANY_OF', message: `does not match any allowed shape (${detail})` });
      return;
    }
  }

  if (Array.isArray(schema.oneOf)) {
    let matches = 0;
    const firstErrors = [];
    for (const branch of schema.oneOf) {
      const local = [];
      validateNode(branch, value, root, path, local, depth + 1);
      if (local.length === 0) matches += 1;
      else if (firstErrors.length === 0) firstErrors.push(...local);
    }
    if (matches !== 1) {
      errors.push({
        path,
        code: 'ONE_OF',
        message: matches === 0 ? `matches none of the allowed shapes (${firstErrors[0]?.message ?? 'invalid'})` : `matches ${matches} allowed shapes, exactly one is required`,
      });
      return;
    }
  }

  if (schema.const !== undefined && !deepEqual(schema.const, value)) {
    errors.push({ path, code: 'CONST', message: `must equal ${JSON.stringify(schema.const)}` });
    return;
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((candidate) => deepEqual(candidate, value))) {
    errors.push({ path, code: 'ENUM', message: `must be one of ${schema.enum.map((item) => JSON.stringify(item)).join(', ')}` });
    return;
  }

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((expected) => checkType(expected, value))) {
      errors.push({ path, code: 'TYPE', message: `expected ${types.join(' | ')}, got ${typeOf(value)}` });
      return;
    }
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push({ path, code: 'MIN_LENGTH', message: `must be at least ${schema.minLength} characters` });
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push({ path, code: 'MAX_LENGTH', message: `must be at most ${schema.maxLength} characters, got ${value.length}` });
    }
    if (typeof schema.pattern === 'string') {
      try {
        if (!new RegExp(schema.pattern, 'u').test(value)) {
          errors.push({ path, code: 'PATTERN', message: `must match ${schema.pattern}` });
        }
      } catch {
        // A malformed author pattern is not the caller's problem.
      }
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push({ path, code: 'MINIMUM', message: `must be >= ${schema.minimum}` });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push({ path, code: 'MAXIMUM', message: `must be <= ${schema.maximum}` });
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push({ path, code: 'MIN_ITEMS', message: `must contain at least ${schema.minItems} items, got ${value.length}` });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push({ path, code: 'MAX_ITEMS', message: `must contain at most ${schema.maxItems} items, got ${value.length}` });
    }
    if (schema.uniqueItems === true) {
      for (let index = 0; index < value.length; index += 1) {
        for (let other = index + 1; other < value.length; other += 1) {
          if (deepEqual(value[index], value[other])) {
            errors.push({ path: `${path}/${index}`, code: 'UNIQUE_ITEMS', message: `duplicates item ${other}` });
          }
        }
      }
    }
    if (schema.items !== undefined) {
      value.forEach((item, index) => validateNode(schema.items, item, root, `${path}/${index}`, errors, depth + 1));
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const properties = schema.properties ?? {};
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) {
        errors.push({ path, code: 'REQUIRED', message: `missing required field "${key}"` });
      }
    }
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) {
        validateNode(properties[key], item, root, `${path}/${key}`, errors, depth + 1);
        continue;
      }
      if (schema.additionalProperties === false) {
        errors.push({ path: `${path}/${key}`, code: 'ADDITIONAL_PROPERTY', message: `field "${key}" is not allowed` });
      } else if (schema.additionalProperties !== undefined && schema.additionalProperties !== true) {
        validateNode(schema.additionalProperties, item, root, `${path}/${key}`, errors, depth + 1);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Semantic rules the platform relies on but the schema cannot express
// ---------------------------------------------------------------------------

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function semanticChecks(contract, payload, context, errors, warnings) {
  const allowedSources = new Set(asArray(context.allowedSourceIds));
  const allowedEvidence = new Set(asArray(context.allowedEvidenceIds));
  const objectiveIds = new Set(asArray(context.objectiveIds));
  const allowedActions = Array.isArray(context.allowedActions) ? new Set(context.allowedActions) : undefined;
  const limits = context.limits ?? {};
  const allowedPhases = Array.isArray(context.allowedPhaseSuggestions) ? new Set(context.allowedPhaseSuggestions) : undefined;

  if (contract === 'teaching-response' || contract === 'teaching-turn-response') {
    for (const [index, ref] of asArray(payload.source_refs).entries()) {
      if (allowedSources.size > 0 && !allowedSources.has(ref?.source_id)) {
        errors.push({ path: `/source_refs/${index}/source_id`, code: 'SOURCE_NOT_ALLOWED', message: `"${ref?.source_id}" is not in this turn's knowledge_context` });
      }
    }
    for (const [index, ref] of asArray(payload.evidence_refs).entries()) {
      if (allowedEvidence.size > 0 && !allowedEvidence.has(ref)) {
        errors.push({ path: `/evidence_refs/${index}`, code: 'EVIDENCE_NOT_ALLOWED', message: `"${ref}" is not in this turn's evidence` });
      }
    }

    const action = payload.action ?? null;
    if (allowedActions !== undefined && allowedActions.size === 0 && action !== null) {
      errors.push({ path: '/action', code: 'ACTION_NOT_ALLOWED', message: 'allowed_actions is empty, so action must be null' });
    }
    if (action !== null && action !== undefined) {
      if (allowedActions !== undefined && allowedActions.size > 0 && !allowedActions.has(action.type)) {
        errors.push({ path: '/action/type', code: 'ACTION_NOT_ALLOWED', message: `"${action.type}" is not in allowed_actions` });
      }
      if (!ACTION_TYPES.has(action.type)) {
        errors.push({ path: '/action/type', code: 'ACTION_UNKNOWN', message: `unknown action type "${action.type}"` });
      }
      if (action.type === 'OFFER_QUIZ') {
        for (const [index, id] of asArray(action.objective_ids).entries()) {
          if (objectiveIds.size > 0 && !objectiveIds.has(id)) {
            errors.push({ path: `/action/objective_ids/${index}`, code: 'OBJECTIVE_NOT_ALLOWED', message: `"${id}" is not in chapter.objective_ids` });
          }
        }
        if (typeof limits.maxQuizQuestions === 'number' && typeof action.question_count === 'number' && action.question_count > limits.maxQuizQuestions) {
          errors.push({ path: '/action/question_count', code: 'LIMIT_EXCEEDED', message: `question_count must be <= ${limits.maxQuizQuestions}` });
        }
        if (Array.isArray(limits.allowedDifficulties) && !limits.allowedDifficulties.includes(action.difficulty)) {
          errors.push({ path: '/action/difficulty', code: 'LIMIT_EXCEEDED', message: `difficulty must be one of ${limits.allowedDifficulties.join(', ')}` });
        }
      }
    }

    if (payload.phase_suggestion !== undefined) {
      if (!PHASE_VALUES.has(payload.phase_suggestion)) {
        errors.push({ path: '/phase_suggestion', code: 'PHASE_INVALID', message: 'phase_suggestion must be null or one of ORIENT/EXPLAIN/CHECK/PRACTICE/REFLECT' });
      }
      if (allowedPhases !== undefined && allowedPhases.size > 0 && payload.phase_suggestion !== null && !allowedPhases.has(payload.phase_suggestion)) {
        errors.push({ path: '/phase_suggestion', code: 'PHASE_NOT_ALLOWED', message: `"${payload.phase_suggestion}" is not in allowed_phase_suggestions` });
      }
    }

    if (typeof payload.message_markdown === 'string') {
      const markdown = payload.message_markdown;
      if (/<\s*script/i.test(markdown) || /javascript:/i.test(markdown)) {
        errors.push({ path: '/message_markdown', code: 'UNSAFE_MARKDOWN', message: 'message_markdown must not contain scripts or javascript: URLs' });
      }
      if (asArray(payload.source_refs).length === 0 && /https?:\/\//i.test(markdown)) {
        warnings.push('message_markdown contains a URL while source_refs is empty; confirm the link is real and allowed');
      }
    }
  }

  if (contract === 'quiz-draft' || contract === 'lesson-package-draft') {
    const stage = payload.stage;
    if (Array.isArray(context.allowedStages) && stage !== undefined && !context.allowedStages.includes(stage)) {
      errors.push({ path: '/stage', code: 'STAGE_NOT_ALLOWED', message: `"${stage}" is not an allowed stage for this request` });
    }
    if (Array.isArray(context.objectiveIds)) {
      for (const [index, question] of asArray(payload.questions).entries()) {
        if (objectiveIds.size > 0 && !objectiveIds.has(question?.objective_id)) {
          errors.push({ path: `/questions/${index}/objective_id`, code: 'OBJECTIVE_NOT_ALLOWED', message: `"${question?.objective_id}" is not in chapter.objective_ids` });
        }
        for (const [refIndex, ref] of asArray(question?.source_refs).entries()) {
          if (allowedSources.size > 0 && !allowedSources.has(ref?.source_id)) {
            errors.push({ path: `/questions/${index}/source_refs/${refIndex}/source_id`, code: 'SOURCE_NOT_ALLOWED', message: `"${ref?.source_id}" is not in knowledge_context` });
          }
        }
      }
    }
  }

  if (contract === 'quiz-draft') {
    const keys = new Set();
    const stems = new Set();
    for (const [index, question] of asArray(payload.questions).entries()) {
      const where = `/questions/${index}`;
      if (typeof question?.question_key === 'string') {
        if (keys.has(question.question_key)) {
          errors.push({ path: `${where}/question_key`, code: 'DUPLICATE_KEY', message: `question_key "${question.question_key}" is duplicated` });
        }
        keys.add(question.question_key);
      }
      if (typeof question?.stem === 'string') {
        const normalized = question.stem.replace(/\s+/g, ' ').trim();
        if (stems.has(normalized)) {
          errors.push({ path: `${where}/stem`, code: 'DUPLICATE_STEM', message: 'two questions share the same stem' });
        }
        stems.add(normalized);
      }
      if (Array.isArray(question?.hints) && question.hints.length !== 3) {
        errors.push({ path: `${where}/hints`, code: 'HINTS_COUNT', message: `hints must contain exactly 3 items, got ${question.hints.length}` });
      }
      if (question?.type === 'SINGLE_CHOICE') {
        const optionKeys = asArray(question.options).map((option) => option?.key);
        if (new Set(optionKeys).size !== optionKeys.length) {
          errors.push({ path: `${where}/options`, code: 'DUPLICATE_OPTION', message: 'option keys must be unique' });
        }
        if (!optionKeys.includes(question.correct_answer)) {
          errors.push({ path: `${where}/correct_answer`, code: 'ANSWER_NOT_IN_OPTIONS', message: `correct_answer "${question.correct_answer}" is not one of the option keys` });
        }
      }
      if (question?.type === 'ORDERING') {
        const itemKeys = asArray(question.items).map((item) => item?.key);
        if (new Set(itemKeys).size !== itemKeys.length) {
          errors.push({ path: `${where}/items`, code: 'DUPLICATE_OPTION', message: 'ordering item keys must be unique' });
        }
        const order = asArray(question.correct_order);
        if (order.length !== itemKeys.length) {
          errors.push({ path: `${where}/correct_order`, code: 'ORDER_LENGTH', message: `correct_order must list all ${itemKeys.length} items` });
        }
        const unknown = order.filter((key) => !itemKeys.includes(key));
        if (unknown.length > 0) {
          errors.push({ path: `${where}/correct_order`, code: 'ORDER_UNKNOWN_KEY', message: `unknown item keys: ${unknown.join(', ')}` });
        }
      }
      if (question?.type === 'TRUE_FALSE' && typeof question.correct_answer !== 'boolean') {
        errors.push({ path: `${where}/correct_answer`, code: 'ANSWER_TYPE', message: 'TRUE_FALSE correct_answer must be a boolean' });
      }
    }
  }

  if (contract === 'lesson-package-draft') {
    for (const [index, request] of asArray(payload.asset_requests).entries()) {
      if (request?.status !== undefined && request.status !== 'NOT_PROVIDED') {
        errors.push({ path: `/asset_requests/${index}/status`, code: 'ASSET_CLAIMED', message: 'asset_requests must stay NOT_PROVIDED: no file was generated' });
      }
    }
  }

  if (contract === 'memory-extract-response') {
    const sources = new Map();
    for (const source of asArray(context.sources)) {
      if (typeof source?.message_id === 'string') sources.set(source.message_id, String(source.text ?? ''));
    }
    const existing = new Map();
    for (const entry of asArray(context.existing)) {
      if (typeof entry?.key === 'string') existing.set(entry.key, entry);
    }
    const seen = new Set();
    for (const [index, fact] of asArray(payload.facts).entries()) {
      const where = `/facts/${index}`;
      if (typeof fact?.key === 'string') {
        if (seen.has(fact.key)) {
          errors.push({ path: `${where}/key`, code: 'DUPLICATE_KEY', message: `fact key "${fact.key}" is duplicated` });
        }
        seen.add(fact.key);
        const previous = existing.get(fact.key);
        if (previous?.state === 'REMOVED') {
          errors.push({ path: `${where}/key`, code: 'REMOVED_KEY', message: `"${fact.key}" was removed by the user and must not be extracted again` });
        }
        if (previous?.manual === true) {
          errors.push({ path: `${where}/key`, code: 'MANUAL_KEY', message: `"${fact.key}" is user-edited and must not be overwritten` });
        }
      }
      if (sources.size > 0) {
        const text = sources.get(fact?.source_message_id);
        if (text === undefined) {
          errors.push({ path: `${where}/source_message_id`, code: 'SOURCE_UNKNOWN', message: `"${fact?.source_message_id}" is not in sources` });
        } else if (typeof fact?.quote === 'string' && !text.includes(fact.quote)) {
          errors.push({ path: `${where}/quote`, code: 'QUOTE_NOT_VERBATIM', message: 'quote is not a verbatim substring of the user message' });
        }
      }
    }
    for (const [index, summary] of asArray(payload.summaries).entries()) {
      if (sources.size === 0) continue;
      for (const [refIndex, messageId] of asArray(summary?.source_message_ids).entries()) {
        if (!sources.has(messageId)) {
          errors.push({ path: `/summaries/${index}/source_message_ids/${refIndex}`, code: 'SOURCE_UNKNOWN', message: `"${messageId}" is not in sources` });
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Citation resolution
// ---------------------------------------------------------------------------

function lineRange(locator) {
  const match = /^L?(\d+)(?:\s*[-–~]\s*L?(\d+))?$/i.exec(String(locator ?? '').trim());
  if (match === null) return undefined;
  const start = Number(match[1]);
  const end = match[2] === undefined ? start : Number(match[2]);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) return undefined;
  return { start, end };
}

function within(root, candidate) {
  const rel = relative(root, candidate);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

class CitationResolver {
  constructor(bases) {
    this.bases = bases;
  }

  async verify(reference, options) {
    const path = String(reference.path ?? reference.source_id ?? '');
    const range = lineRange(reference.locator ?? reference.lines);
    if (range === undefined) {
      return { ref: path, status: 'invalid_locator', reason: 'locator must look like "12-34" or "12"' };
    }
    const scope = options.base === undefined ? this.bases : this.bases.filter((base) => base.id === options.base);
    if (scope.length === 0) {
      return { ref: path, status: 'unknown_base', reason: `no base "${options.base}"` };
    }
    for (const base of scope) {
      for (const directory of base.dirs) {
        const candidate = isAbsolute(path) ? resolve(path) : resolve(directory, path);
        if (!within(directory, candidate)) continue;
        let real;
        try {
          real = await realpath(candidate);
        } catch {
          continue;
        }
        const realRoot = await realpath(directory);
        if (!within(realRoot, real)) continue;
        const info = await stat(real);
        if (!info.isFile()) continue;
        const content = await readFile(real, 'utf8');
        const lines = content.split(/\r?\n/);
        if (range.end > lines.length) {
          return {
            ref: path,
            status: 'out_of_range',
            reason: `lines ${range.start}-${range.end} exceed the ${lines.length} lines of ${path}`,
            base: base.id,
          };
        }
        const window = lines.slice(range.start - 1, range.end).join('\n');
        if (typeof options.contains === 'string' && options.contains !== '' && !window.includes(options.contains)) {
          return {
            ref: path,
            status: 'content_mismatch',
            reason: `the cited window does not contain ${JSON.stringify(options.contains.slice(0, 60))}`,
            base: base.id,
          };
        }
        return {
          ref: path,
          status: 'verified',
          base: base.id,
          resolved: relative(realRoot, real),
          lineRange: `${range.start}-${range.end}`,
          totalLines: lines.length,
        };
      }
    }
    return { ref: path, status: 'not_found', reason: 'no configured base contains this path' };
  }
}

// ---------------------------------------------------------------------------
// Append-only hash-chained memory ledger
// ---------------------------------------------------------------------------

function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
}

function hashRecord(body, prevHash) {
  return createHash('sha256').update(`${prevHash}\n${canonical(body)}`, 'utf8').digest('hex');
}

class MemoryLedger {
  constructor(path) {
    this.path = path;
    this.lock = Promise.resolve();
  }

  async readAll() {
    let raw = '';
    try {
      raw = await readFile(this.path, 'utf8');
    } catch {
      return { records: [], integrity: { ok: true, checked: 0, lastHash: 'GENESIS' } };
    }
    const records = [];
    const problems = [];
    let prevHash = 'GENESIS';
    for (const [index, line] of raw.split('\n').entries()) {
      const trimmed = line.trim();
      if (trimmed === '') continue;
      let record;
      try {
        record = JSON.parse(trimmed);
      } catch {
        problems.push({ line: index + 1, code: 'MALFORMED_JSON' });
        continue;
      }
      const { hash, prevHash: recordedPrev, ...body } = record;
      if (recordedPrev !== prevHash) problems.push({ line: index + 1, code: 'CHAIN_PREV_MISMATCH', seq: record.seq });
      const expected = hashRecord(body, prevHash);
      if (hash !== expected) problems.push({ line: index + 1, code: 'CHAIN_HASH_MISMATCH', seq: record.seq });
      prevHash = typeof hash === 'string' ? hash : prevHash;
      records.push(record);
    }
    return { records, integrity: { ok: problems.length === 0, checked: records.length, lastHash: prevHash, problems } };
  }

  /** Fold the append-only log into effective entries. */
  static fold(records) {
    const entries = new Map();
    for (const record of records) {
      if (record.kind === 'candidate' && typeof record.seq === 'number') {
        entries.set(record.seq, {
          seq: record.seq,
          key: record.fact?.key,
          statement: record.fact?.statement,
          category: record.fact?.category,
          source: record.fact?.source,
          confidence: record.fact?.confidence,
          state: 'candidate',
          recordedAt: record.at,
        });
        continue;
      }
      if ((record.kind === 'confirm' || record.kind === 'reject') && typeof record.targetSeq === 'number') {
        const entry = entries.get(record.targetSeq);
        if (entry !== undefined) {
          entry.state = record.kind === 'confirm' ? 'confirmed' : 'rejected';
          entry.decidedAt = record.at;
          entry.note = record.note;
        }
      }
    }
    return [...entries.values()];
  }

  async append(records) {
    await mkdir(dirname(this.path), { recursive: true });
    const existing = await this.readAll();
    let prevHash = existing.integrity.lastHash ?? 'GENESIS';
    let seq = existing.records.reduce((max, record) => Math.max(max, Number(record.seq) || 0), 0);
    const written = [];
    const lines = [];
    for (const body of records) {
      seq += 1;
      const record = { ...body, seq, at: body.at ?? new Date().toISOString() };
      const hash = hashRecord(record, prevHash);
      const sealed = { ...record, prevHash, hash };
      prevHash = hash;
      lines.push(JSON.stringify(sealed));
      written.push(sealed);
    }
    if (lines.length > 0) await appendFile(this.path, `${lines.join('\n')}\n`, 'utf8');
    return written;
  }
}

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

function text(value, fallback = '') {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
}

function normalizeBases(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((base, index) => ({
      id: text(base?.id, `base${index + 1}`),
      dirs: (Array.isArray(base?.dirs) ? base.dirs : [base?.dir]).map((dir) => text(String(dir ?? ''))).filter(Boolean).map((dir) => resolve(dir)),
    }))
    .filter((base) => base.dirs.length > 0);
}

function textRender(value) {
  return [{ type: 'text', text: value }];
}

export const name = 'knodo-contract';
export const inject = ['tools'];

export function apply(ctx, config) {
  const schemasDir = text(config?.schemasDir);
  const ledgerPath = text(config?.ledgerPath);
  const casesDir = text(config?.casesDir);
  const bases = normalizeBases(config?.bases);
  const citations = new CitationResolver(bases);
  const ledger = ledgerPath === '' ? undefined : new MemoryLedger(ledgerPath);
  const schemaCache = new Map();

  async function loadSchema(contract) {
    if (schemaCache.has(contract)) return schemaCache.get(contract);
    const file = SCHEMA_FILES[contract];
    if (file === undefined) throw new Error(`unknown contract "${contract}"; expected one of ${Object.keys(SCHEMA_FILES).join(', ')}`);
    if (schemasDir === '') throw new Error('schemasDir is not configured for this preset');
    const schema = JSON.parse(await readFile(resolve(schemasDir, file), 'utf8'));
    schemaCache.set(contract, schema);
    return schema;
  }

  async function validate(contract, payload, context) {
    const schema = await loadSchema(contract);
    const errors = [];
    const warnings = [];
    validateNode(schema, payload, schema, '', errors);
    semanticChecks(contract, payload, context, errors, warnings);
    return { contract, valid: errors.length === 0, errors, warnings };
  }

  const validateTool = {
    name: 'contract_validate',
    description:
      'Validate a K12 contract payload before returning it. Deterministically checks the JSON Schema (fields, enums, lengths, item counts) plus the rules the platform enforces at runtime: source_refs must come from knowledge_context, evidence_refs from this turn, action must respect allowed_actions/limits, OFFER_QUIZ objective_ids must come from chapter.objective_ids, quiz answers must be consistent, and memory quotes must be verbatim. ' +
      'Contracts: teaching-response, teaching-turn-response, quiz-draft, lesson-package-draft, memory-extract-response, teaching-request, designer-request, memory-extract-request. ' +
      'Call it with the candidate JSON and the request context; fix every error and re-validate before replying.',
    parameters: {
      contract: {
        type: 'string',
        required: true,
        description: 'Contract name, for example "teaching-response" or "quiz-draft".',
      },
      payload: { type: 'json', required: true, description: 'The candidate JSON object to validate.' },
      context: {
        type: 'json',
        description:
          'Optional request context used by semantic rules: allowedSourceIds[], allowedEvidenceIds[], objectiveIds[], allowedActions[], allowedPhaseSuggestions[], limits{maxQuizQuestions, allowedDifficulties}, allowedStages[], sources[{message_id,text}], existing[{key,state,manual}].',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['contract', 'valid', 'errors', 'warnings'],
        properties: {
          contract: { type: 'string' },
          valid: { type: 'boolean' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['path', 'code', 'message'],
              properties: {
                path: { type: 'string' },
                code: { type: 'string' },
                message: { type: 'string' },
              },
            },
          },
          warnings: { type: 'array', items: { type: 'string' } },
        },
      },
      render: (args, value) => {
        if (value.valid && value.warnings.length === 0) {
          return textRender(`契约校验通过：${value.contract} 符合 schema 与运行时规则，可以返回。`);
        }
        const lines = [value.valid ? `契约校验通过，但有 ${value.warnings.length} 条提醒。` : `契约校验未通过：${value.errors.length} 个错误。`];
        for (const error of value.errors) lines.push(`- ${error.path || '/'} [${error.code}] ${error.message}`);
        for (const warning of value.warnings) lines.push(`- 提醒：${warning}`);
        return textRender(lines.join('\n'));
      },
    },
    async execute(args) {
      const context = args.context !== null && typeof args.context === 'object' ? args.context : {};
      return validate(String(args.contract ?? ''), args.payload, context);
    },
  };

  const citationTool = {
    name: 'citation_verify',
    description:
      'Verify that cited references actually exist on this machine: resolve each "path" plus "locator" (like "12-34" or "12") inside the configured knowledge bases, confirm the file exists, the line range is inside the file, and optionally that the cited window contains an expected phrase. ' +
      'Use it after kb_search/kb_read and before quoting a source, and use it to check source_refs locators when you cite local material. It never writes.',
    parameters: {
      refs: {
        type: 'json',
        required: true,
        description: 'Array of references: [{path:"relative/or/absolute", locator:"12-34"}] or [{source_id:"...", locator:"12"}].',
      },
      base: { type: 'string', description: 'Optional knowledge base id; omit to search every configured base.' },
      contains: { type: 'string', description: 'Optional phrase that the cited window must contain.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['total', 'verified', 'failed', 'results'],
        properties: {
          total: { type: 'integer' },
          verified: { type: 'integer' },
          failed: { type: 'integer' },
          results: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: true,
              required: ['ref', 'status'],
              properties: {
                ref: { type: 'string' },
                status: { type: 'string' },
              },
            },
          },
        },
      },
      render: (args, value) => {
        const lines = [`引用核验：${value.verified}/${value.total} 通过。`];
        for (const result of value.results) {
          lines.push(`- ${result.status === 'verified' ? '✓' : '✗'} ${result.ref} — ${result.status}${result.reason ? `：${result.reason}` : ''}${result.lineRange ? `（第 ${result.lineRange} 行）` : ''}`);
        }
        return textRender(lines.join('\n'));
      },
    },
    async execute(args, exec) {
      exec.signal?.throwIfAborted?.();
      const refs = Array.isArray(args.refs) ? args.refs : [args.refs];
      const results = [];
      for (const reference of refs) {
        results.push(await citations.verify(reference ?? {}, { base: args.base, contains: args.contains }));
      }
      return {
        total: results.length,
        verified: results.filter((result) => result.status === 'verified').length,
        failed: results.filter((result) => result.status !== 'verified').length,
        results,
      };
    },
  };

  const ledgerTool = {
    name: 'memory_ledger',
    description:
      'Append-only, hash-chained record of personal-memory candidates for this K12 workspace. Instead of silently writing memory, record a candidate, let the human confirm or reject it, and export only confirmed entries. ' +
      'Actions: "append" (facts[] -> candidate records, deduplicated by key+statement), "list" (fold the ledger), "confirm"/"reject" (target one seq), "verify" (recompute the hash chain), "export" (confirmed entries only). ' +
      'This tool never edits or deletes existing records; decisions are new records.',
    parameters: {
      action: {
        type: 'string',
        required: true,
        description: 'One of append, list, confirm, reject, verify, export.',
      },
      facts: {
        type: 'json',
        description: 'For append: [{key, statement, category, source, confidence}].',
      },
      seq: { type: 'integer', description: 'For confirm/reject: the target candidate seq.' },
      note: { type: 'string', description: 'Optional human note for a decision.' },
      state: { type: 'string', description: 'For list: optional filter such as candidate, confirmed, rejected.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['action', 'count', 'entries', 'integrity'],
        properties: {
          action: { type: 'string' },
          count: { type: 'integer' },
          entries: {
            type: 'array',
            items: { type: 'object', additionalProperties: true },
          },
          integrity: {
            type: 'object',
            additionalProperties: true,
            required: ['ok', 'checked'],
            properties: {
              ok: { type: 'boolean' },
              checked: { type: 'integer' },
            },
          },
        },
      },
      render: (args, value) => {
        const head = `记忆账本「${value.action}」：${value.count} 条${value.integrity ? `（哈希链${value.integrity.ok ? '完整' : '校验失败'}，共 ${value.integrity.checked} 条记录）` : ''}`;
        const rows = value.entries.slice(0, 30).map((entry) => {
          return `- #${entry.seq} [${entry.state}] ${entry.key ?? '(无 key)'}：${entry.statement ?? ''}`;
        });
        return textRender([head, ...rows].join('\n'));
      },
    },
    async execute(args, exec) {
      exec.signal?.throwIfAborted?.();
      if (ledger === undefined) throw new Error('ledgerPath is not configured for this preset');
      const action = text(String(args.action ?? ''));
      if (action === 'append') {
        const facts = Array.isArray(args.facts) ? args.facts : [];
        if (facts.length === 0) throw new Error('append requires a non-empty facts array');
        const current = MemoryLedger.fold((await ledger.readAll()).records);
        const known = new Set(current.map((entry) => `${entry.key}\u0000${entry.statement}`));
        const fresh = facts
          .filter((fact) => text(fact?.key) !== '' && text(fact?.statement) !== '')
          .filter((fact) => !known.has(`${text(fact.key)}\u0000${text(fact.statement)}`))
          .map((fact) => ({
            kind: 'candidate',
            fact: {
              key: text(fact.key),
              statement: text(fact.statement),
              category: text(fact.category, 'GENERAL'),
              source: text(fact.source, 'unknown'),
              confidence: text(fact.confidence, 'medium'),
            },
          }));
        const written = await ledger.append(fresh);
        const after = await ledger.readAll();
        return { action, count: written.length, entries: MemoryLedger.fold(after.records), integrity: after.integrity };
      }
      if (action === 'confirm' || action === 'reject') {
        if (!Number.isInteger(args.seq)) throw new Error(`${action} requires an integer seq`);
        const before = await ledger.readAll();
        const entry = MemoryLedger.fold(before.records).find((candidate) => candidate.seq === args.seq);
        if (entry === undefined) throw new Error(`no ledger entry with seq ${args.seq}`);
        await ledger.append([{ kind: action, targetSeq: args.seq, note: text(args.note) }]);
        const after = await ledger.readAll();
        return { action, count: 1, entries: MemoryLedger.fold(after.records), integrity: after.integrity };
      }
      const snapshot = await ledger.readAll();
      const folded = MemoryLedger.fold(snapshot.records);
      const filter = action === 'export' ? 'confirmed' : text(args.state);
      const entries = filter === '' ? folded : folded.filter((entry) => entry.state === filter);
      return { action, count: entries.length, entries, integrity: snapshot.integrity };
    },
  };

  const evalTool = {
    name: 'eval_run',
    description:
      'Run the golden-case regression suite for the K12 contracts: each case is a JSON file with {name, contract, payload, context, expect{valid, errorCodes}}. Reports pass/fail per case so a prompt or schema change can be checked before it is used with a student. ' +
      'Use it after changing a preset, schema copy, or contract skill.',
    parameters: {
      suite: { type: 'string', description: 'Optional case file name (without .json). Omit to run every case in the configured directory.' },
      verbose: { type: 'boolean', description: 'Include each case\'s errors in the result.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['total', 'passed', 'failed', 'cases'],
        properties: {
          total: { type: 'integer' },
          passed: { type: 'integer' },
          failed: { type: 'integer' },
          cases: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['name', 'status', 'expected', 'actual', 'errors'],
              properties: {
                name: { type: 'string' },
                status: { type: 'string' },
                expected: { type: 'string' },
                actual: { type: 'string' },
                errors: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        },
      },
      render: (args, value) => {
        const lines = [`契约评测：${value.passed}/${value.total} 通过${value.failed > 0 ? `，${value.failed} 个失败` : ''}。`];
        for (const item of value.cases) {
          lines.push(`- ${item.status === 'pass' ? '✓' : '✗'} ${item.name}（期望 ${item.expected}，实际 ${item.actual}）`);
          for (const error of item.errors) lines.push(`    ${error}`);
        }
        return textRender(lines.join('\n'));
      },
    },
    async execute(args, exec) {
      exec.signal?.throwIfAborted?.();
      if (casesDir === '') throw new Error('casesDir is not configured for this preset');
      const suite = text(String(args.suite ?? ''));
      let files;
      try {
        files = (await readdir(casesDir)).filter((file) => file.endsWith('.json'));
      } catch {
        throw new Error(`cannot read casesDir ${casesDir}`);
      }
      const selected = suite === '' ? files : files.filter((file) => file === `${suite}.json`);
      if (selected.length === 0) throw new Error(`no case files found${suite === '' ? '' : ` for suite "${suite}"`}`);
      const cases = [];
      let passed = 0;
      for (const file of selected.sort()) {
        const definition = JSON.parse(await readFile(resolve(casesDir, file), 'utf8'));
        const result = await validate(definition.contract, definition.payload, definition.context ?? {});
        const actualValid = result.valid;
        const actualCodes = [...new Set(result.errors.map((error) => error.code))].sort();
        const expectedValid = definition.expect?.valid !== false;
        const expectedCodes = [...new Set(asArray(definition.expect?.errorCodes))].sort();
        const codesMatch = expectedCodes.every((code) => actualCodes.includes(code));
        const ok = actualValid === expectedValid && codesMatch;
        if (ok) passed += 1;
        cases.push({
          name: definition.name ?? file.replace(/\.json$/, ''),
          status: ok ? 'pass' : 'fail',
          expected: `${expectedValid ? 'valid' : 'invalid'}${expectedCodes.length > 0 ? ` [${expectedCodes.join(',')}]` : ''}`,
          actual: `${actualValid ? 'valid' : 'invalid'}${actualCodes.length > 0 ? ` [${actualCodes.join(',')}]` : ''}`,
          errors: args.verbose === true ? result.errors.map((error) => `${error.path || '/'} [${error.code}] ${error.message}`) : [],
        });
      }
      return { total: cases.length, passed, failed: cases.length - passed, cases };
    },
  };

  ctx.effect(() => ctx.tools.register(validateTool), 'knodo-contract.validate');
  ctx.effect(() => ctx.tools.register(citationTool), 'knodo-contract.citation');
  if (ledger !== undefined) ctx.effect(() => ctx.tools.register(ledgerTool), 'knodo-contract.ledger');
  if (casesDir !== '') ctx.effect(() => ctx.tools.register(evalTool), 'knodo-contract.eval');
}

// Exported for offline tests only; not part of the plugin contract.
export const _test = { validateNode, semanticChecks, lineRange, within, MemoryLedger, hashRecord, canonical, CitationResolver };
