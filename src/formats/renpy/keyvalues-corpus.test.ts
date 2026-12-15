import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { corpusSaves } from './corpusFiles';
import { parseRenpySave } from './save';
import { renpyFormat } from './index';

/**
 * How often the key-values page finds something in real saves, and what it
 * finds. Off unless VNGEDI_CORPUS points at a folder of real saves: it measures
 * the word list in lexicon.ts rather than testing a behaviour, so the floor
 * below is a regression guard on that list, not a specification.
 *
 * One save per game — the word list reads names, and every save of a game is
 * named by the same author. VNGEDI_CORPUS_ALL=1 measures every save instead.
 */
const CORPUS = process.env.VNGEDI_CORPUS;

function saves(dir: string): string[] {
  return corpusSaves(dir, { all: process.env.VNGEDI_CORPUS_ALL === '1' }).filter((path) => /\.save$/i.test(path));
}

describe.skipIf(!CORPUS)('关键数值在真实存档上的表现', () => {
  it('大多数存档都能认出一些常用数值', async () => {
    const files = saves(CORPUS!);
    let withRows = 0;
    let total = 0;
    const counts: number[] = [];
    const empty: string[] = [];
    const categoryTotals = new Map<string, number>();

    for (const path of files) {
      const save = await parseRenpySave(new Uint8Array(readFileSync(path)));
      const rows = renpyFormat.keyValues!(save);
      counts.push(rows.length);
      total += rows.length;
      if (rows.length > 0) withRows++;
      else empty.push(path.slice(CORPUS!.length + 1));
      for (const row of rows) categoryTotals.set(row.categoryLabel, (categoryTotals.get(row.categoryLabel) ?? 0) + 1);
    }

    counts.sort((a, b) => a - b);
    const median = counts[Math.floor(counts.length / 2)];
    console.log(`存档 ${files.length} 个（每款游戏 1 份）：有内容的 ${withRows} 个（${((withRows / files.length) * 100).toFixed(0)}%）`);
    console.log(`关键数值合计 ${total} 个，平均 ${(total / files.length).toFixed(0)}，中位数 ${median}，最多 ${counts[counts.length - 1]}`);
    console.log('分类合计:', [...categoryTotals].map(([label, n]) => `${label} ${n}`).join('  '));
    console.log(`没有内容的样例（前 8 个）: ${empty.slice(0, 8).join(' | ')}`);

    // Measured on real saves, one per game: 80% have something, median 12 rows.
    expect(withRows / files.length).toBeGreaterThan(0.7);
    expect(median).toBeGreaterThan(5);
  }, 900_000);
});
