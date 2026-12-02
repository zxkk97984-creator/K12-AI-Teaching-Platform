/**
 * 收集所有需要人声合成的台词：24 件展品 × 3 学段 × 每个讲解节拍 + AI 简史 + 小智引导 + 讲解模式。
 * 使用 esbuild 把 TypeScript 内容模块打包成临时 ESM，再在 Node 中执行。
 *
 * 输出：artifacts/voice-texts.json
 */
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outfile = path.join(root, 'artifacts', '.voice-texts.mjs');
fs.mkdirSync(path.dirname(outfile), { recursive: true });

const entry = `
  import { KNOWLEDGE } from './src/content/exhibits';
  import { loadKnowledgeStory, AI_HISTORY_BEATS } from './src/ui/storyData';
  import { GUIDE_VOICE_TEXTS } from './src/content/voiceLines';
  import { CINEMA_VOICE_TEXTS } from './src/content/cinemaVoice';

  const texts = new Set();
  const meta = [];
  for (const id of Object.keys(KNOWLEDGE)) {
    for (const tier of ['primary', 'middle', 'high']) {
      const story = loadKnowledgeStory(id, tier);
      if (!story) continue;
      for (const beat of story.beats) {
        if (beat.text.trim()) {
          texts.add(beat.text.trim());
          meta.push({ kind: 'story', id, tier, text: beat.text.trim() });
        }
      }
    }
  }
  for (const beat of AI_HISTORY_BEATS) {
    texts.add(beat.text.trim());
    meta.push({ kind: 'ai-history', text: beat.text.trim() });
  }
  for (const text of GUIDE_VOICE_TEXTS) {
    if (text.trim()) {
      texts.add(text.trim());
      meta.push({ kind: 'guide', text: text.trim() });
    }
  }
  for (const text of CINEMA_VOICE_TEXTS) {
    if (text.trim()) {
      texts.add(text.trim());
      meta.push({ kind: 'cinema', text: text.trim() });
    }
  }
  console.log(JSON.stringify({ texts: [...texts], meta }));
`;

await build({
  stdin: { contents: entry, resolveDir: root, sourcefile: 'voice-entry.ts', loader: 'ts' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile,
  logLevel: 'silent',
  absWorkingDir: root,
});

const mod = await import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);
const payload = JSON.parse(mod.default ?? '{}');
if (!payload.texts) {
  // 入口用 console.log 输出，改为直接执行 esbuild 产物并捕获 stdout 更稳
  const { execFileSync } = await import('node:child_process');
  const raw = execFileSync(process.execPath, [outfile], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  Object.assign(payload, JSON.parse(raw));
}
if (!Array.isArray(payload.texts) || payload.texts.length === 0) {
  throw new Error('没有收集到任何台词');
}
const unique = [...new Set(payload.texts)];
const metaUnique = [];
const seen = new Set();
for (const m of payload.meta ?? []) {
  if (seen.has(m.text)) continue;
  seen.add(m.text);
  metaUnique.push(m);
}
fs.writeFileSync(
  path.join(root, 'artifacts', 'voice-texts.json'),
  JSON.stringify({ texts: unique, meta: metaUnique }, null, 2),
  'utf8',
);
console.log(`收集到 ${unique.length} 条不重复台词 -> artifacts/voice-texts.json`);
