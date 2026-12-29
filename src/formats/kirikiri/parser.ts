/**
 * Span-based lossless parser and editor for TJS2 serialized structures
 * (KiriKiri2 / KiriKiri Z / KAG `.ksd` save files).
 *
 * Every value records its exact `[start, end]` range in the original text so
 * editing a leaf replaces only that slice — comments, `(const)` markers,
 * indentation, line endings, key quoting, and untouched values stay verbatim.
 */

export type TjsNode =
  | { k: 'dict'; start: number; end: number; entries: { key: string; value: TjsNode }[]; constFlag: boolean }
  | { k: 'array'; start: number; end: number; items: TjsNode[]; constFlag: boolean }
  | { k: 'number'; start: number; end: number; raw: string; value: number; integer: boolean }
  | { k: 'string'; start: number; end: number; raw: string; value: string; quote: '"' | "'" }
  | { k: 'boolean'; start: number; end: number; raw: string; value: boolean }
  | { k: 'void'; start: number; end: number; raw: string }
  | { k: 'other'; start: number; end: number; raw: string };

export interface TjsDoc {
  text: string;
  root: TjsNode;
}

const isWs = (ch: string) => ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n';
const isIdentStart = (ch: string) => /[A-Za-z_$]/.test(ch);
const isIdentPart = (ch: string) => /[A-Za-z0-9_$]/.test(ch);

export function parseTjsString(raw: string, _quote: '"' | "'"): string {
  const inner = raw.slice(1, -1);
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch !== '\\' || i + 1 >= inner.length) {
      out += ch;
      continue;
    }
    const next = inner[++i];
    switch (next) {
      case 'n': out += '\n'; break;
      case 'r': out += '\r'; break;
      case 't': out += '\t'; break;
      case 'b': out += '\b'; break;
      case 'f': out += '\f'; break;
      case 'v': out += '\v'; break;
      case '\\': out += '\\'; break;
      case '"': out += '"'; break;
      case "'": out += "'"; break;
      case '0': out += '\0'; break;
      case 'x': {
        const hex = inner.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16));
          i += 2;
        } else out += 'x';
        break;
      }
      case 'u': {
        const hex = inner.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16));
          i += 4;
        } else out += 'u';
        break;
      }
      default:
        out += next;
    }
  }
  return out;
}

export function formatTjsString(value: string, quote: '"' | "'" = '"'): string {
  let out = quote;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '\\') out += '\\\\';
    else if (ch === quote) out += `\\${quote}`;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\b') out += '\\b';
    else if (ch === '\f') out += '\\f';
    else if (ch === '\v') out += '\\v';
    else if (ch === '\0') out += '\\0';
    else out += ch;
  }
  return out + quote;
}

export function parseTjsDoc(text: string): TjsDoc {
  const len = text.length;
  let pos = 0;

  const skipWsAndComments = () => {
    while (pos < len) {
      const ch = text[pos];
      if (isWs(ch)) {
        pos++;
      } else if (ch === '/' && text[pos + 1] === '/') {
        pos += 2;
        while (pos < len && text[pos] !== '\n') pos++;
      } else if (ch === '/' && text[pos + 1] === '*') {
        pos += 2;
        while (pos + 1 < len && !(text[pos] === '*' && text[pos + 1] === '/')) pos++;
        if (pos + 1 >= len) throw new Error('未闭合的块注释');
        pos += 2;
      } else {
        break;
      }
    }
  };

  const readString = (): { start: number; end: number; raw: string; value: string; quote: '"' | "'" } => {
    const start = pos;
    const quote = text[pos] as '"' | "'";
    pos++;
    while (pos < len) {
      const ch = text[pos++];
      if (ch === '\\') {
        if (pos < len) pos++;
      } else if (ch === quote) {
        const raw = text.slice(start, pos);
        return { start, end: pos, raw, value: parseTjsString(raw, quote), quote };
      }
    }
    throw new Error('未闭合的字符串');
  };

  const readKey = (): string => {
    skipWsAndComments();
    if (pos >= len) throw new Error('期望字典键名，但已到文件末尾');
    const ch = text[pos];
    if (ch === '"' || ch === "'") return readString().value;
    if (isIdentStart(ch) || ch.charCodeAt(0) >= 0x80) {
      const start = pos;
      pos++;
      while (pos < len && (isIdentPart(text[pos]) || text.charCodeAt(pos) >= 0x80)) pos++;
      return text.slice(start, pos);
    }
    throw new Error(`字典键名语法错误（位置 ${pos}）`);
  };

  const consumeConstPrefix = (): boolean => {
    if (text.startsWith('(const)', pos)) {
      pos += 7;
      skipWsAndComments();
      return true;
    }
    return false;
  };

  const readDict = (constFlag: boolean, start: number): TjsNode => {
    pos += 2; // skip %[
    const entries: { key: string; value: TjsNode }[] = [];
    skipWsAndComments();
    while (pos < len && text[pos] !== ']') {
      const key = readKey();
      skipWsAndComments();
      if (text[pos] === '=' && text[pos + 1] === '>') {
        pos += 2;
      } else if (text[pos] === ':') {
        pos += 1;
      } else {
        throw new Error(`期望 "=>" 或 ":"（位置 ${pos}）`);
      }
      const value = readValue();
      entries.push({ key, value });
      skipWsAndComments();
      if (text[pos] === ',') {
        pos++;
        skipWsAndComments();
      } else if (text[pos] !== ']') {
        throw new Error(`期望 "," 或 "]"（位置 ${pos}）`);
      }
    }
    if (text[pos] !== ']') throw new Error('字典缺少结束符号 "]"');
    pos++;
    return { k: 'dict', start, end: pos, entries, constFlag };
  };

  const readArray = (constFlag: boolean, start: number): TjsNode => {
    pos += 1; // skip [
    const items: TjsNode[] = [];
    skipWsAndComments();
    while (pos < len && text[pos] !== ']') {
      if (text[pos] === ',') {
        // Sparse TJS2 array slot (`[1, , 3]`): represent empty slot as `void`.
        items.push({ k: 'void', start: pos, end: pos, raw: '' });
        pos++;
        skipWsAndComments();
        continue;
      }
      items.push(readValue());
      skipWsAndComments();
      if (text[pos] === ',') {
        pos++;
        skipWsAndComments();
      } else if (text[pos] !== ']') {
        throw new Error(`期望 "," 或 "]"（位置 ${pos}）`);
      }
    }
    if (text[pos] !== ']') throw new Error('数组缺少结束符号 "]"');
    pos++;
    return { k: 'array', start, end: pos, items, constFlag };
  };

  const readValue = (): TjsNode => {
    skipWsAndComments();
    if (pos >= len) throw new Error('期望值，但已到文件末尾');
    const start = pos;
    const constFlag = consumeConstPrefix();
    if (text[pos] === '%' && text[pos + 1] === '[') {
      return readDict(constFlag, start);
    }
    if (text[pos] === '[') {
      return readArray(constFlag, start);
    }
    if (text[pos] === '"' || text[pos] === "'") {
      const s = readString();
      return { k: 'string', ...s };
    }
    // Literal or expression token (stop at comma, closing bracket, or whitespace outside quotes/parens/brackets).
    let depth = 0;
    while (pos < len) {
      const ch = text[pos];
      if (ch === '"' || ch === "'") {
        readString();
        continue;
      }
      if (ch === '(' || ch === '[') depth++;
      else if ((ch === ')' || ch === ']') && depth > 0) depth--;
      else if (depth === 0 && (ch === ',' || ch === ']' || ch === ';')) break;
      else if (depth === 0 && isWs(ch)) break;
      else if (depth === 0 && ch === '/' && (text[pos + 1] === '/' || text[pos + 1] === '*')) break;
      pos++;
    }
    const raw = text.slice(start, pos);
    if (!raw) throw new Error(`无法解析值（位置 ${start}）`);
    if (raw === 'true' || raw === 'false') {
      return { k: 'boolean', start, end: pos, raw, value: raw === 'true' };
    }
    if (raw === 'void' || raw === 'null') {
      return { k: 'void', start, end: pos, raw };
    }
    if (/^[-+]?0[xX][0-9a-fA-F]+$/.test(raw)) {
      const num = parseInt(raw, 16);
      if (Number.isSafeInteger(num)) {
        return { k: 'number', start, end: pos, raw, value: num, integer: true };
      }
    }
    if (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(raw)) {
      const num = Number(raw);
      if (Number.isFinite(num)) {
        const integer = /^[-+]?\d+$/.test(raw) && Number.isSafeInteger(num);
        return { k: 'number', start, end: pos, raw, value: num, integer };
      }
    }
    return { k: 'other', start, end: pos, raw };
  };

  skipWsAndComments();
  // KiriKiri `.ksd` files sometimes wrap the dictionary with `return ...;`.
  if (
    text.startsWith('return', pos) &&
    pos + 6 < len &&
    !isIdentPart(text[pos + 6])
  ) {
    pos += 6;
  }
  const root = readValue();
  skipWsAndComments();
  if (text[pos] === ';') {
    pos++;
    skipWsAndComments();
  }
  if (pos < len) {
    throw new Error(`文件末尾存在无法识别的内容（位置 ${pos}）`);
  }
  return { text, root };
}

export function replaceTjsSpan(doc: TjsDoc, start: number, end: number, replacement: string): TjsDoc {
  const nextText = doc.text.slice(0, start) + replacement + doc.text.slice(end);
  return parseTjsDoc(nextText);
}

export function nodeAtTjsPath(root: TjsNode, path: (string | number)[]): TjsNode | undefined {
  let cur: TjsNode = root;
  for (const step of path) {
    if (typeof step === 'number') {
      if (cur.k !== 'array' || step < 0 || step >= cur.items.length) return undefined;
      cur = cur.items[step];
    } else {
      if (cur.k !== 'dict') return undefined;
      const entry = cur.entries.find((e) => e.key === step);
      if (!entry) return undefined;
      cur = entry.value;
    }
  }
  return cur;
}

export function sameTjsNode(a: TjsNode, b: TjsNode): boolean {
  if (a.k !== b.k) return false;
  if (a.k === 'number' && b.k === 'number') return a.value === b.value && a.integer === b.integer;
  if (a.k === 'string' && b.k === 'string') return a.value === b.value;
  if (a.k === 'boolean' && b.k === 'boolean') return a.value === b.value;
  if (a.k === 'void' && b.k === 'void') return true;
  if (a.k === 'other' && b.k === 'other') return a.raw === b.raw;
  if (a.k === 'array' && b.k === 'array') {
    return a.items.length === b.items.length && a.items.every((item, i) => sameTjsNode(item, b.items[i]));
  }
  if (a.k === 'dict' && b.k === 'dict') {
    return (
      a.entries.length === b.entries.length &&
      a.entries.every((entry, i) => entry.key === b.entries[i].key && sameTjsNode(entry.value, b.entries[i].value))
    );
  }
  return false;
}
