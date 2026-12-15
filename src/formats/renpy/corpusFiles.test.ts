import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { corpusSaves } from './corpusFiles';

/** A corpus folder shaped like a real one: <collection>\<Game>\game\saves\<file>. */
function corpus(files: { path: string; size?: number }[]): string {
  const root = mkdtempSync(join(tmpdir(), 'vngedi-corpus-'));
  for (const { path, size } of files) {
    // Build the tree with the host separator, whatever the platform: the
    // fixtures below are written as Windows paths so they read naturally.
    const at = join(root, ...path.split(/[\\/]/));
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, 'x'.repeat(size ?? 1));
  }
  return root;
}

const names = (paths: string[]) => paths.map((path) => path.split(/[\\/]/).slice(-2).join('/'));

describe('the saves a corpus run opens', () => {
  it('takes one save per game, not every autosave of it', () => {
    const root = corpus([
      { path: 'a\\Game One\\game\\saves\\1-1-LT1.save', size: 10 },
      { path: 'a\\Game One\\game\\saves\\3-1-LT1.save', size: 40 },
      { path: 'a\\Game One\\game\\saves\\2-1-LT1.save', size: 20 },
      { path: 'a\\Game One\\game\\saves\\auto-1-LT1.save', size: 50 },
      { path: 'a\\Game Two\\game\\saves\\1-1-LT1.save', size: 5 },
      { path: 'a\\Game Two\\game\\saves\\_tracesave-4-LT1.save', size: 60 },
    ]);
    // The biggest save a player made: an autosave is skipped even when larger.
    expect(names(corpusSaves(root))).toEqual(['saves/3-1-LT1.save', 'saves/1-1-LT1.save']);
  });

  it('falls back to an autosave when a game has nothing else', () => {
    const root = corpus([
      { path: 'a\\Game\\game\\saves\\auto-1-LT1.save', size: 10 },
      { path: 'a\\Game\\game\\saves\\auto-2-LT1.save', size: 20 },
    ]);
    expect(names(corpusSaves(root))).toEqual(['saves/auto-2-LT1.save']);
  });

  it('keeps every save when asked for all of them', () => {
    const root = corpus([
      { path: 'a\\Game One\\game\\saves\\1-1-LT1.save' },
      { path: 'a\\Game One\\game\\saves\\2-1-LT1.save' },
      { path: 'a\\Game Two\\game\\saves\\1-1-LT1.save' },
    ]);
    expect(corpusSaves(root, { all: true })).toHaveLength(3);
  });

  it('counts a game by its folder, so two folders are two games', () => {
    const root = corpus([
      { path: 'a\\Same Name\\game\\saves\\1-1-LT1.save' },
      { path: 'b\\Same Name\\game\\saves\\1-1-LT1.save' },
    ]);
    expect(corpusSaves(root)).toHaveLength(2);
  });

  it('leaves the persistent file out unless asked', () => {
    const root = corpus([
      { path: 'a\\Game\\game\\saves\\1-1-LT1.save' },
      { path: 'a\\Game\\game\\saves\\persistent' },
    ]);
    expect(names(corpusSaves(root))).toEqual(['saves/1-1-LT1.save']);
    expect(names(corpusSaves(root, { persistent: true }))).toEqual(['saves/1-1-LT1.save', 'saves/persistent']);
  });
});
