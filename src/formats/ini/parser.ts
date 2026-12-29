/**
 * Span-based lossless parser and editor for GameMaker `.ini` and Godot
 * `ConfigFile` (`.cfg`) save files.
 *
 * Preserves comments (`;` / `#`), blank lines, quoting, CRLF/LF endings, BOM,
 * section ordering, and untouched values byte-for-byte.
 */

export type IniValueKind = 'number' | 'boolean' | 'string' | 'other';

export interface IniEntry {
  section: string;
  key: string;
  /** Exact span of the value portion (after `=`, trimmed of trailing spaces/CR). */
  start: number;
  end: number;
  raw: string;
  kind: IniValueKind;
  value: number | boolean | string | null;
  integer?: boolean;
  quote?: '"' | "'";
}

export interface IniDoc {
  text: string;
  bom: boolean;
  entries: IniEntry[];
}

function unquoteIniString(raw: string, quote: '"' | "'"): string {
  const inner = raw.slice(1, -1);
  if (quote === "'") return inner;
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
      case '\\': out += '\\'; break;
      case '"': out += '"'; break;
      default:
        // Preserve unknown escapes like Windows paths (`C:\Users\Foo`).
        out += '\\' + next;
    }
  }
  return out;
}

export function formatIniString(value: string, quote?: '"' | "'"): string {
  const noNewlines = value.replace(/\r?\n/g, ' ');
  if (!quote) return noNewlines;
  if (quote === "'") {
    return `'${noNewlines.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  }
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

function classifyValue(raw: string): Pick<IniEntry, 'kind' | 'value' | 'integer' | 'quote'> {
  if (raw.length >= 2 && raw[0] === '"' && raw[raw.length - 1] === '"') {
    return { kind: 'string', value: unquoteIniString(raw, '"'), quote: '"' };
  }
  if (raw.length >= 2 && raw[0] === "'" && raw[raw.length - 1] === "'") {
    return { kind: 'string', value: unquoteIniString(raw, "'"), quote: "'" };
  }
  if (raw === 'true' || raw === 'false') {
    return { kind: 'boolean', value: raw === 'true' };
  }
  if (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(raw)) {
    const num = Number(raw);
    if (Number.isFinite(num)) {
      const integer = /^[-+]?\d+$/.test(raw) && Number.isSafeInteger(num);
      return { kind: 'number', value: num, integer };
    }
  }
  // Godot typed variants like Vector2(1, 2), arrays, dicts keep raw text.
  if (/^([A-Z][A-Za-z0-9_]*\s*\(|\[|\{)/.test(raw)) {
    return { kind: 'other', value: null };
  }
  return { kind: 'string', value: raw };
}

/** Finds an inline `;` or `#` comment outside quotes, or -1 if none. */
function findInlineComment(line: string): number {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\' && i + 1 < line.length) i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if ((ch === ';' || ch === '#') && i > 0 && (line[i - 1] === ' ' || line[i - 1] === '\t')) {
      return i;
    }
  }
  return -1;
}

export function parseIniDoc(fullText: string): IniDoc {
  const bom = fullText.startsWith('\uFEFF');
  const text = bom ? fullText.slice(1) : fullText;
  const entries: IniEntry[] = [];
  let section = '';
  let pos = 0;

  while (pos < text.length) {
    const nlIdx = text.indexOf('\n', pos);
    const lineEnd = nlIdx === -1 ? text.length : nlIdx;
    const rawLine = text.slice(pos, lineEnd);
    const lineNoCr = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    const trimmed = lineNoCr.trim();

    if (trimmed && !trimmed.startsWith(';') && !trimmed.startsWith('#')) {
      const commentIdx = findInlineComment(lineNoCr);
      const effectiveLine = commentIdx >= 0 ? lineNoCr.slice(0, commentIdx) : lineNoCr;
      const effectiveTrim = effectiveLine.trim();
      if (effectiveTrim.startsWith('[') && effectiveTrim.endsWith(']')) {
        section = effectiveTrim.slice(1, -1).trim();
      } else {
        const eq = effectiveLine.indexOf('=');
        if (eq > 0) {
          const key = effectiveLine.slice(0, eq).trim();
          if (key) {
            let valStart = pos + eq + 1;
            let valEnd = pos + effectiveLine.length;
            while (valStart < valEnd && (text[valStart] === ' ' || text[valStart] === '\t')) valStart++;
            while (valEnd > valStart && (text[valEnd - 1] === ' ' || text[valEnd - 1] === '\t')) valEnd--;
            const raw = text.slice(valStart, valEnd);
            entries.push({
              section,
              key,
              start: valStart,
              end: valEnd,
              raw,
              ...classifyValue(raw),
            });
          }
        }
      }
    }

    if (nlIdx === -1) break;
    pos = nlIdx + 1;
  }

  return { text, bom, entries };
}

export function replaceIniEntry(doc: IniDoc, index: number, replacement: string): IniDoc {
  const entry = doc.entries[index];
  if (!entry) throw new Error('找不到目标配置项');
  const nextText = doc.text.slice(0, entry.start) + replacement + doc.text.slice(entry.end);
  return parseIniDoc((doc.bom ? '\uFEFF' : '') + nextText);
}

export function looksLikeIniText(fullText: string): boolean {
  const body = fullText.replace(/^\uFEFF/, '');
  const lines = body.split(/\r?\n/).slice(0, 60);
  let sections = 0;
  let kv = 0;
  let nonEmpty = 0;
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith(';') || t.startsWith('#')) continue;
    nonEmpty++;
    const commentIdx = findInlineComment(t);
    const eff = (commentIdx >= 0 ? t.slice(0, commentIdx) : t).trim();
    if (/^\[[A-Za-z0-9_.\-/ ]+\]$/.test(eff)) sections++;
    else if (/^[A-Za-z0-9_.\-/ ]+\s*=\s*.+$/.test(eff) && !eff.includes('==')) kv++;
    else return false;
  }
  return nonEmpty >= 2 && sections >= 1 && kv >= 1;
}
