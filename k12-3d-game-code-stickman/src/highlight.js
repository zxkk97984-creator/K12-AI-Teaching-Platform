// 代码高亮：DOM 编辑器与 3D 浮动代码共用的轻量词法着色
const KEYWORDS = new Set([
  'for', 'in', 'while', 'if', 'elif', 'else', 'import', 'and', 'or', 'not',
  'True', 'False', 'None', 'pass', 'break', 'continue',
]);
const BUILTINS = new Set(['print', 'len', 'str', 'int', 'float', 'range', 'bool', 'turtle']);

const MULTI_OPS = ['**', '//', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/='];

function isNameStart(ch) {
  return /[A-Za-z_\u4e00-\u9fff]/.test(ch);
}
function isNameChar(ch) {
  return /[A-Za-z0-9_\u4e00-\u9fff]/.test(ch);
}

export function tokenizeForHighlight(line) {
  const tokens = [];
  let i = 0;
  const push = (type, text) => {
    if (!text) return;
    tokens.push({ type, text });
  };
  while (i < line.length) {
    const ch = line[i];
    if (ch === ' ' || ch === '\t') {
      let j = i;
      while (j < line.length && (line[j] === ' ' || line[j] === '\t')) j += 1;
      push('plain', line.slice(i, j));
      i = j;
      continue;
    }
    if (ch === '#') {
      push('comment', line.slice(i));
      break;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') { j += 2; continue; }
        if (line[j] === quote) { j += 1; break; }
        j += 1;
      }
      push('str', line.slice(i, Math.min(j, line.length)));
      i = Math.min(j, line.length);
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < line.length && /[0-9.]/.test(line[j])) j += 1;
      push('num', line.slice(i, j));
      i = j;
      continue;
    }
    if (isNameStart(ch)) {
      let j = i;
      while (j < line.length && isNameChar(line[j])) j += 1;
      const word = line.slice(i, j);
      if (KEYWORDS.has(word)) push('kw', word);
      else if (BUILTINS.has(word)) push('builtin', word);
      else push('name', word);
      i = j;
      continue;
    }
    const multi = MULTI_OPS.find((op) => line.startsWith(op, i));
    if (multi) {
      push('op', multi);
      i += multi.length;
      continue;
    }
    if ('+-*/%<>=()[]:,.;'.includes(ch)) {
      push('op', ch);
      i += 1;
      continue;
    }
    push('plain', ch);
    i += 1;
  }
  return tokens;
}

export function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function tokensToHtml(tokens) {
  return tokens
    .map((token) => (token.type === 'plain' ? escapeHtml(token.text) : `<span class="tok-${token.type}">${escapeHtml(token.text)}</span>`))
    .join('');
}

export function highlightCode(codeLines, activeLine = -1) {
  return codeLines
    .map((line, index) => {
      const html = tokensToHtml(tokenizeForHighlight(line)) || '&nbsp;';
      const active = index === activeLine ? ' is-active' : '';
      return `<span class="hl-line${active}" data-line="${index + 1}">${html}</span>`;
    })
    .join('');
}
