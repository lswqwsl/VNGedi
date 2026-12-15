import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { writePickle } from '../pickle/writer';
import { TreeValue } from '../types';
import { corpusSaves } from './corpusFiles';
import { parseRenpySave, RenpySave, serializeRenpySave } from './save';
import { renpyFormat } from './index';
import { parseRenpyPersistent, RenpyPersistent, serializeRenpyPersistent, renpyPersistentFormat, persistentData } from './persistent';
import { entryData } from './zip';

/**
 * Regression run over real game saves. Off unless VNGEDI_CORPUS points at a
 * folder of them (the saves themselves are not part of the repository).
 *
 * One save per game (set VNGEDI_CORPUS_ALL=1 for every save): a game's tenth
 * save does not test anything its first did not.
 *
 * Every save must open, its variable list must survive an edit of one value,
 * and writing a pickle back with no edits must reproduce its "log" entry exactly.
 *
 * The "persistent" file (gallery and achievement state) is its own format with
 * its own tests; it is only swept with VNGEDI_CORPUS_PERSISTENT=1.
 */
const CORPUS = process.env.VNGEDI_CORPUS;
const ALL = process.env.VNGEDI_CORPUS_ALL === '1';
/** A "persistent" (gallery/achievement data) is a different format; its test runs only when asked. */
const PERSISTENT = process.env.VNGEDI_CORPUS_PERSISTENT === '1';

function walk(dir: string): string[] {
  return corpusSaves(dir, { all: ALL, persistent: PERSISTENT });
}

/** A changed value of the same Python type, or undefined when the row has no input. */
function nextValue(row: { node: { editable?: 'number' | 'string' | 'boolean'; value?: TreeValue } }): TreeValue | undefined {
  const { editable, value } = row.node;
  if (editable === 'number' && typeof value === 'number') return value + 1;
  if (editable === 'string' && typeof value === 'string') return `${value}#`;
  if (editable === 'boolean' && typeof value === 'boolean') return !value;
  return undefined;
}

const rel = (path: string) => (CORPUS ? path.slice(CORPUS.length + 1) : path);

describe.skipIf(!CORPUS)('真实游戏存档', () => {
  it('每个存档都能打开、改一个值后原样保存回来', async () => {
    const files = walk(CORPUS!);
    const problems: string[] = [];
    const stats: { path: string; bytes: number; rows: number }[] = [];

    for (const path of files) {
      if (path.endsWith('persistent')) continue;
      const bytes = new Uint8Array(readFileSync(path));
      let save: RenpySave;
      try {
        save = await parseRenpySave(bytes);
      } catch (error) {
        problems.push(`${rel(path)}: 打不开 — ${(error as Error).message}`);
        continue;
      }

      const rows = renpyFormat.namedVariables!(save);
      stats.push({ path: rel(path), bytes: bytes.length, rows: rows.length });

      // Writing with no edits must give back the very same "log" entry.
      const logBefore = await entryData(save.archive.entries[save.logEntry]);
      const logAgain = writePickle(save.pickle, new Map());
      if (Buffer.compare(Buffer.from(logAgain), Buffer.from(logBefore)) !== 0) {
        problems.push(`${rel(path)}: 未改动的 log 写回后字节不同（${logAgain.length} ≠ ${logBefore.length}）`);
      }

      // Edit one value, save, read back: the variable list and the edit must survive.
      const row = rows.find((candidate) => nextValue(candidate) !== undefined);
      if (!row) {
        if (rows.length > 0) problems.push(`${rel(path)}: ${rows.length} 个变量全都没有可编辑的输入`);
        continue;
      }
      const value = nextValue(row)!;
      const edited = renpyFormat.tree.setValue(save, row.node, value);
      if (edited.edits.size === 0) {
        problems.push(`${rel(path)}: 修改 ${row.name} 没有产生编辑`);
        continue;
      }

      let out: Uint8Array;
      try {
        out = await serializeRenpySave(edited);
      } catch (error) {
        problems.push(`${rel(path)}: 保存失败 — ${(error as Error).message}`);
        continue;
      }

      let save2: RenpySave;
      try {
        save2 = await parseRenpySave(out);
      } catch (error) {
        problems.push(`${rel(path)}: 保存后的文件打不开 — ${(error as Error).message}`);
        continue;
      }

      const rows2 = renpyFormat.namedVariables!(save2);
      const names = rows.map((r) => r.name);
      const names2 = rows2.map((r) => r.name);
      if (names.join('\u0000') !== names2.join('\u0000')) {
        const missing = names.filter((n) => !names2.includes(n)).slice(0, 3);
        const added = names2.filter((n) => !names.includes(n)).slice(0, 3);
        problems.push(`${rel(path)}: 变量表变了（少 ${JSON.stringify(missing)} 多 ${JSON.stringify(added)}）`);
      }
      const back = rows2.find((r) => r.name === row.name);
      if (back && back.node.value !== value) {
        problems.push(`${rel(path)}: ${row.name} 改成了 ${JSON.stringify(value)}，读回来是 ${JSON.stringify(back.node.value)}`);
      }

      // Everything but the log entry has to come back untouched.
      for (const entry of save.archive.entries) {
        if (entry.name === 'log' || entry.name === 'signatures') continue;
        const after = save2.archive.entries.find((candidate) => candidate.name === entry.name);
        if (!after) problems.push(`${rel(path)}: 保存后丢了 ${entry.name} 条目`);
        else if (after.crc32 !== entry.crc32) problems.push(`${rel(path)}: 保存后 ${entry.name} 变了`);
      }
    }

    const total = stats.reduce((n, s) => n + s.bytes, 0);
    const rowless = stats.filter((s) => s.rows === 0);
    const mean = stats.reduce((n, s) => n + s.rows, 0) / Math.max(1, stats.length);
    console.log(
      [
        `存档 ${stats.length} 个 / ${(total / 1024 / 1024).toFixed(1)} MB，问题 ${problems.length} 处`,
        `变量 0 条的存档 ${rowless.length} 个，平均 ${mean.toFixed(0)} 条`,
        ...rowless.slice(0, 12).map((s) => `  变量 0 条: ${s.path}`),
        ...problems.slice(0, 40),
      ].join('\n'),
    );
    expect(problems).toEqual([]);
  }, 600_000);

  it.skipIf(!PERSISTENT)('每个 persistent 都能打开、改一个值后原样保存回来', async () => {
    const files = walk(CORPUS!)
      .filter((path) => path.endsWith('persistent'))
      .sort();
    const problems: string[] = [];
    const stats: { path: string; entries: number; rows: number; signed: boolean }[] = [];

    for (const path of files) {
      const bytes = new Uint8Array(readFileSync(path));
      let save: RenpyPersistent;
      try {
        save = await parseRenpyPersistent(bytes);
      } catch (error) {
        problems.push(`${rel(path)}: 打不开 — ${(error as Error).message}`);
        continue;
      }
      const entries = persistentData(save.pickle.root)?.entries.length ?? 0;
      const rows = renpyPersistentFormat.namedVariables!(save);
      stats.push({ path: rel(path), entries, rows: rows.length, signed: save.signature !== null });
      if (rows.length === 0) problems.push(`${rel(path)}: 解析出了 ${entries} 个条目，但一个变量都没列出来`);

      // Writing with no edits must give back the file exactly, signature and all.
      if (Buffer.compare(Buffer.from(await serializeRenpyPersistent(save)), Buffer.from(bytes)) !== 0) {
        problems.push(`${rel(path)}: 未改动的文件写回后字节不同`);
      }

      const row = rows.find((candidate) => nextValue(candidate) !== undefined);
      if (!row) {
        problems.push(`${rel(path)}: ${rows.length} 个变量全都没有可编辑的输入`);
        continue;
      }
      const value = nextValue(row)!;
      let out: Uint8Array;
      let saved: RenpyPersistent;
      try {
        out = await serializeRenpyPersistent(renpyPersistentFormat.tree.setValue(save, row.node, value));
        saved = await parseRenpyPersistent(out);
      } catch (error) {
        problems.push(`${rel(path)}: 保存后再打开失败 — ${(error as Error).message}`);
        continue;
      }
      if (saved.signature !== null) problems.push(`${rel(path)}: 改动后签名没去掉`);
      const back = renpyPersistentFormat.namedVariables!(saved).find((candidate) => candidate.name === row.name);
      if (!back) problems.push(`${rel(path)}: 保存后找不到 ${row.name}`);
      else if (back.node.value !== value) problems.push(`${rel(path)}: ${row.name} 改成了 ${JSON.stringify(value)}，读回来是 ${JSON.stringify(back.node.value)}`);
    }

    const signedCount = stats.filter((s) => s.signed).length;
    const mean = stats.reduce((n, s) => n + s.rows, 0) / Math.max(1, stats.length);
    const worst = [...stats].sort((a, b) => b.rows - a.rows).slice(0, 5);
    console.log(
      [
        `persistent ${stats.length} 个（带签名 ${signedCount}），问题 ${problems.length} 处`,
        `变量平均 ${mean.toFixed(0)} 条，条目平均 ${(stats.reduce((n, s) => n + s.entries, 0) / Math.max(1, stats.length)).toFixed(0)} 个`,
        ...worst.map((s) => `  变量最多: ${s.path}（${s.entries} 条目 → ${s.rows} 行）`),
        ...problems.slice(0, 20),
      ].join('\n'),
    );
    expect(problems).toEqual([]);
  }, 600_000);
});
