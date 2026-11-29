// Local, read-only knowledge-base tools for DeepSeek Harness agents.
//
// This module deliberately uses only Node.js built-ins: it is loaded inside the
// DSH Host process but must not depend on DSH internals, so it keeps working
// across Harness patch releases. It mirrors the "knowledge_context" that the
// Knodo K12 gateways pass to their bots, without a platform account. It
// registers three scoped tools on a preset's agent context:
//
//   kb_list   - show the configured knowledge bases
//   kb_search - keyword/bigram search across Markdown, text, CSV and JSON files
//   kb_read   - read one bounded file window inside a configured base
//
// The search is intentionally lexical (CJK bigrams/trigrams + ASCII words),
// which is fast, deterministic and needs no embedding service. It mirrors the
// "knowledge base node" of a low-code agent platform without a cloud account.

import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

const TEXT_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.csv', '.json', '.yml', '.yaml']);
const SKIP_DIRECTORIES = new Set([
  'node_modules', '.git', '.venv', '__pycache__', 'dist', 'build', '.next', '.turbo',
  'videos', 'video', 'animations', 'assets', 'public', '.cache', '.dsh',
]);
const MAX_FILE_BYTES = 1_500_000;
const MAX_FILES = 3000;
const MAX_CHUNKS_PER_FILE = 400;
const CACHE_TTL_MS = 30_000;

function text(value, fallback = '') {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
}

function normalizeExtensions(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return new Set(TEXT_EXTENSIONS);
  const extensions = raw
    .map((item) => text(String(item)).toLowerCase())
    .filter(Boolean)
    .map((item) => (item.startsWith('.') ? item : `.${item}`));
  return extensions.length > 0 ? new Set(extensions) : new Set(TEXT_EXTENSIONS);
}

function normalizeBases(config) {
  const raw = Array.isArray(config?.bases) ? config.bases : [];
  return raw
    .map((base, index) => {
      const dirs = (Array.isArray(base?.dirs) ? base.dirs : [base?.dir])
        .map((dir) => text(String(dir ?? '')))
        .filter(Boolean)
        .map((dir) => resolve(dir));
      return {
        id: text(base?.id, `kb${index + 1}`),
        name: text(base?.name, text(base?.id, `知识库 ${index + 1}`)),
        description: text(base?.description, ''),
        dirs,
        extensions: normalizeExtensions(base?.extensions),
      };
    })
    .filter((base) => base.dirs.length > 0);
}

function isWithin(root, candidate) {
  const rel = relative(root, candidate);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

function firstHeading(markdown) {
  for (const line of markdown.split(/\r?\n/, 40)) {
    const match = /^#{1,6}\s+(.+?)\s*$/.exec(line);
    if (match) return match[1].trim();
    if (line.trim() !== '') return line.trim().slice(0, 80);
  }
  return '';
}

function buildChunks(markdown) {
  const lines = markdown.split(/\r?\n/);
  const chunks = [];
  let heading = firstHeading(markdown);
  let buffer = [];
  let bufferChars = 0;
  let startLine = 1;

  const flush = (endLine) => {
    const body = buffer.join('\n').trim();
    buffer = [];
    bufferChars = 0;
    if (body === '') return;
    chunks.push({ heading, text: body, startLine, endLine: Math.max(startLine, endLine) });
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const title = /^#{1,6}\s+(.+?)\s*$/.exec(line);
    if (title) {
      flush(index);
      heading = title[1].trim();
      startLine = index + 1;
    }
    buffer.push(line);
    bufferChars += line.length + 1;
    if (bufferChars >= 1200 || buffer.length >= 70) {
      flush(index + 1);
      startLine = index + 2;
    }
    if (chunks.length >= MAX_CHUNKS_PER_FILE) break;
  }
  flush(lines.length);
  return chunks;
}

async function collectFiles(directory, baseDirectory, output, extensions, depth = 0) {
  if (depth > 10 || output.length >= MAX_FILES) return;
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (output.length >= MAX_FILES) return;
    const absolute = resolve(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name)) continue;
      await collectFiles(absolute, baseDirectory, output, extensions, depth + 1);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!extensions.has(extname(entry.name).toLowerCase())) continue;
    let info;
    try {
      info = await stat(absolute);
    } catch {
      continue;
    }
    if (info.size > MAX_FILE_BYTES) continue;
    output.push({ absolute, relative: relative(baseDirectory, absolute), size: info.size, modified: info.mtimeMs });
  }
}

function queryTerms(query) {
  const normalized = query.toLowerCase().normalize('NFKC');
  const terms = new Set();
  for (const match of normalized.matchAll(/[a-z0-9][a-z0-9_+.#-]{1,}/g)) terms.add(match[0]);
  for (const run of normalized.match(/[\u3400-\u9fff]+/g) ?? []) {
    if (run.length === 1) terms.add(run);
    for (let index = 0; index + 1 < run.length; index += 1) terms.add(run.slice(index, index + 2));
    if (run.length >= 3) {
      for (let index = 0; index + 2 < run.length; index += 1) terms.add(run.slice(index, index + 3));
    }
  }
  return [...terms].filter((term) => term.length > 0).slice(0, 48);
}

function countOccurrences(haystack, needle) {
  if (needle === '') return 0;
  let count = 0;
  let position = haystack.indexOf(needle);
  while (position !== -1 && count < 12) {
    count += 1;
    position = haystack.indexOf(needle, position + needle.length);
  }
  return count;
}

function compactQuery(query) {
  return query.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '');
}

function snippetAround(body, terms, query) {
  const lower = body.toLowerCase();
  let index = -1;
  for (const term of terms) {
    index = lower.indexOf(term);
    if (index !== -1) break;
  }
  if (index === -1) {
    const compact = compactQuery(query);
    if (compact.length >= 2) index = lower.replace(/\s+/g, '').indexOf(compact);
  }
  let start = index === -1 ? 0 : Math.max(0, index - 220);
  let end = Math.min(body.length, start + 620);
  let snippet = body.slice(start, end).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (start > 0) snippet = `…${snippet}`;
  if (end < body.length) snippet = `${snippet}…`;
  return snippet;
}

class KnowledgeIndex {
  constructor(bases) {
    this.bases = bases;
    this.cache = new Map();
  }

  base(id) {
    return this.bases.find((candidate) => candidate.id === id);
  }

  async build(base, signal) {
    signal?.throwIfAborted?.();
    const cached = this.cache.get(base.id);
    if (cached !== undefined && Date.now() - cached.builtAt < CACHE_TTL_MS) return cached;

    const files = [];
    for (const directory of base.dirs) {
      await collectFiles(directory, directory, files, base.extensions);
    }
    const records = [];
    let skipped = 0;
    for (const file of files) {
      signal?.throwIfAborted?.();
      try {
        const content = await readFile(file.absolute, 'utf8');
        const chunks = buildChunks(content);
        records.push({
          absolute: file.absolute,
          relative: file.relative,
          title: firstHeading(content) || file.relative,
          chunks,
        });
      } catch {
        skipped += 1;
      }
    }
    const index = { builtAt: Date.now(), records, filesScanned: files.length, skipped };
    this.cache.set(base.id, index);
    return index;
  }

  async search(query, options, signal) {
    const terms = queryTerms(query);
    const compact = compactQuery(query);
    const scope = options.base === undefined ? this.bases : [this.base(options.base)].filter(Boolean);
    if (scope.length === 0) throw new Error(`unknown knowledge base "${options.base}"`);
    const limit = Math.max(1, Math.min(10, Number(options.limit ?? 5)));
    const matches = [];
    let scanned = 0;

    for (const base of scope) {
      const index = await this.build(base, signal);
      scanned += index.filesScanned;
      for (const record of index.records) {
        for (const chunk of record.chunks) {
          const body = chunk.text.toLowerCase();
          const title = `${chunk.heading} ${record.title}`.toLowerCase();
          let score = 0;
          for (const term of terms) {
            const bodyHits = countOccurrences(body, term);
            const titleHits = countOccurrences(title, term);
            if (bodyHits === 0 && titleHits === 0) continue;
            score += bodyHits + titleHits * 2.5;
          }
          if (score === 0 && compact.length >= 2) {
            if (body.replace(/\s+/g, '').includes(compact)) score += 7;
          }
          if (score <= 0) continue;
          score /= Math.sqrt(Math.max(160, chunk.text.length) / 240);
          matches.push({
            base: base.id,
            baseName: base.name,
            title: chunk.heading || record.title,
            path: record.relative,
            locator: `${chunk.startLine}-${chunk.endLine}`,
            score: Math.round(score * 1000) / 1000,
            snippet: snippetAround(chunk.text, terms, query),
          });
        }
      }
    }

    matches.sort((left, right) => right.score - left.score);
    return {
      query,
      scannedFiles: scanned,
      totalMatches: matches.length,
      truncated: matches.length > limit,
      matches: matches.slice(0, limit),
    };
  }

  async read(path, options, signal) {
    signal?.throwIfAborted?.();
    const offset = Math.max(1, Number(options.offset ?? 1));
    const limit = Math.max(1, Math.min(600, Number(options.limit ?? 200)));
    const roots = options.base === undefined ? this.bases : [this.base(options.base)].filter(Boolean);
    if (roots.length === 0) throw new Error(`unknown knowledge base "${options.base}"`);

    for (const base of roots) {
      for (const directory of base.dirs) {
        const candidate = isAbsolute(path) ? resolve(path) : resolve(directory, path);
        if (!isWithin(directory, candidate)) continue;
        let real;
        try {
          real = await realpath(candidate);
        } catch {
          continue;
        }
        const realRoot = await realpath(directory);
        if (!isWithin(realRoot, real)) continue;
        const info = await stat(real);
        if (!info.isFile() || info.size > MAX_FILE_BYTES) continue;
        const content = await readFile(real, 'utf8');
        const lines = content.split(/\r?\n/);
        const start = Math.min(offset, Math.max(1, lines.length));
        const end = Math.min(lines.length, start + limit - 1);
        return {
          base: base.id,
          baseName: base.name,
          path: relative(realRoot, real),
          totalLines: lines.length,
          startLine: start,
          endLine: end,
          text: lines.slice(start - 1, end).join('\n'),
        };
      }
    }
    throw new Error(`cannot read "${path}": not found in a configured knowledge base, or outside its roots`);
  }
}

function textRender(value) {
  return [{ type: 'text', text: value }];
}

function listTool(index) {
  return {
    name: 'kb_list',
    description:
      'List the local read-only knowledge bases configured for this agent. Call it once when you need to know which sources exist; each base also appears in the kb_search and kb_read descriptions.',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['bases'],
        properties: {
          bases: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['id', 'name', 'description', 'dirs'],
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                description: { type: 'string' },
                dirs: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        },
      },
      render: (args, value) => {
        const lines = ['本机只读知识库：'];
        for (const base of value.bases) {
          lines.push(`- ${base.name}（${base.id}）：${base.description || '未填写说明'}`);
        }
        return textRender(lines.join('\n'));
      },
    },
    async execute() {
      return {
        bases: index.bases.map((base) => ({
          id: base.id,
          name: base.name,
          description: base.description,
          dirs: base.dirs,
        })),
      };
    },
  };
}

function searchTool(index) {
  const baseNames = index.bases.map((base) => `${base.id}（${base.name}）`).join('、');
  return {
    name: 'kb_search',
    description:
      `Search this machine's read-only knowledge bases by keywords and Chinese bigrams, and return cited snippets with file paths and line ranges. ` +
      `Use it before answering factual questions about the configured sources. Bases: ${baseNames || 'none configured'}. ` +
      'The search is lexical, not semantic: try domain keywords, synonyms and shorter phrases; call kb_read to inspect a promising hit in full.',
    parameters: {
      query: {
        type: 'string',
        required: true,
        description: 'Keywords, a phrase, or a question. Chinese and English are both supported.',
      },
      base: { type: 'string', description: 'Optional base id. Omit to search every configured base.' },
      limit: { type: 'integer', description: 'Maximum matches to return, 1-10. Defaults to 5.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['query', 'scannedFiles', 'totalMatches', 'truncated', 'matches'],
        properties: {
          query: { type: 'string' },
          scannedFiles: { type: 'integer' },
          totalMatches: { type: 'integer' },
          truncated: { type: 'boolean' },
          matches: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['base', 'baseName', 'title', 'path', 'locator', 'score', 'snippet'],
              properties: {
                base: { type: 'string' },
                baseName: { type: 'string' },
                title: { type: 'string' },
                path: { type: 'string' },
                locator: { type: 'string' },
                score: { type: 'number' },
                snippet: { type: 'string' },
              },
            },
          },
        },
      },
      render: (args, value) => {
        const header = `知识库检索「${value.query}」：命中 ${value.totalMatches} 段，扫描 ${value.scannedFiles} 个文件${value.truncated ? '（已截断）' : ''}。`;
        if (value.matches.length === 0) return textRender(`${header}\n没有命中。换用更短的关键词或其他同义词再试。`);
        const rows = value.matches.map((match, position) => {
          return `${position + 1}. [${match.baseName}] ${match.title} — ${match.path}:${match.locator}（score ${match.score}）\n${match.snippet}`;
        });
        return textRender(`${header}\n\n${rows.join('\n\n')}`);
      },
    },
    async execute(args, exec) {
      exec.signal?.throwIfAborted?.();
      const query = text(String(args.query ?? ''));
      if (query === '') throw new Error('query must be a non-empty string');
      return index.search(query, { base: args.base, limit: args.limit }, exec.signal);
    },
  };
}

function readTool(index) {
  return {
    name: 'kb_read',
    description:
      'Read a bounded window from one file inside a configured knowledge base. Paths are relative to the base directory; absolute paths are accepted only inside a configured root. ' +
      'Use it to inspect a kb_search hit in full, or to read a known curriculum/resource file. Read-only: it never writes or lists arbitrary directories.',
    parameters: {
      path: {
        type: 'string',
        required: true,
        description: 'File path relative to the base directory, or an absolute path inside it.',
      },
      base: { type: 'string', description: 'Optional base id. Omit to search every configured base for the file.' },
      offset: { type: 'integer', description: '1-based first line. Defaults to 1.' },
      limit: { type: 'integer', description: 'Maximum lines to return, 1-600. Defaults to 200.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['base', 'baseName', 'path', 'totalLines', 'startLine', 'endLine', 'text'],
        properties: {
          base: { type: 'string' },
          baseName: { type: 'string' },
          path: { type: 'string' },
          totalLines: { type: 'integer' },
          startLine: { type: 'integer' },
          endLine: { type: 'integer' },
          text: { type: 'string' },
        },
      },
      render: (args, value) => {
        return textRender(
          `[${value.baseName}] ${value.path} 第 ${value.startLine}-${value.endLine} 行，共 ${value.totalLines} 行\n\n${value.text}`,
        );
      },
    },
    async execute(args, exec) {
      exec.signal?.throwIfAborted?.();
      const path = text(String(args.path ?? ''));
      if (path === '') throw new Error('path must be a non-empty string');
      return index.read(path, { base: args.base, offset: args.offset, limit: args.limit }, exec.signal);
    },
  };
}

export const name = 'knodo-kb';
export const inject = ['tools'];

export function apply(ctx, config) {
  const bases = normalizeBases(config);
  if (bases.length === 0) return;
  const index = new KnowledgeIndex(bases);
  ctx.effect(() => ctx.tools.register(listTool(index)), 'knodo-kb.list');
  ctx.effect(() => ctx.tools.register(searchTool(index)), 'knodo-kb.search');
  ctx.effect(() => ctx.tools.register(readTool(index)), 'knodo-kb.read');
}

// Exported for offline tests only; not part of the plugin contract.
export const _test = { KnowledgeIndex, normalizeBases, queryTerms, buildChunks, isWithin };
