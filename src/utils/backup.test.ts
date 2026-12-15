import { beforeEach, describe, expect, it, vi } from 'vitest';

const disk = new Map<string, Uint8Array>();
const writes: string[] = [];
const failOn = new Set<string>();

vi.mock('./fileUtils', () => ({
  fileExists: async (path: string) => disk.has(path),
  readBinary: async (path: string) => {
    const bytes = disk.get(path);
    if (!bytes) throw new Error(`no such file: ${path}`);
    return bytes;
  },
  writeBinary: async (path: string, bytes: Uint8Array) => {
    if (failOn.has(path)) throw new Error(`denied: ${path}`);
    writes.push(path);
    disk.set(path, bytes);
  },
}));

const { backupBeforeWrite, backupPaths } = await import('./backup');

const bytesOf = (text: string) => new TextEncoder().encode(text);
const SAVE = 'C:\\Games\\Summer Days\\game\\saves\\1-1-LT1.save';

describe('backup paths', () => {
  it('keeps the save extension first, so the game ignores the copies', () => {
    expect(backupPaths(SAVE)).toEqual({
      previous: `${SAVE}.bak`,
      original: `${SAVE}.original.bak`,
    });
  });

  it('works for saves with other extensions too', () => {
    expect(backupPaths('/home/me/game/save1.rpgsave').previous).toBe('/home/me/game/save1.rpgsave.bak');
  });
});

describe('backing a save up before writing over it', () => {
  beforeEach(() => {
    disk.clear();
    writes.length = 0;
    failOn.clear();
  });

  it('copies the file on disk twice: the one before this save, and the one before any save', async () => {
    disk.set(SAVE, bytesOf('original'));
    const result = await backupBeforeWrite(SAVE);
    expect(result).toEqual({ created: [`${SAVE}.bak`, `${SAVE}.original.bak`], failed: null });
    expect(new TextDecoder().decode(disk.get(`${SAVE}.bak`)!)).toBe('original');
    expect(new TextDecoder().decode(disk.get(`${SAVE}.original.bak`)!)).toBe('original');
  });

  it('refreshes the previous copy but never overwrites the original one', async () => {
    disk.set(SAVE, bytesOf('first edit'));
    disk.set(`${SAVE}.bak`, bytesOf('original'));
    disk.set(`${SAVE}.original.bak`, bytesOf('original'));

    const result = await backupBeforeWrite(SAVE);
    expect(result).toEqual({ created: [`${SAVE}.bak`], failed: null });
    expect(new TextDecoder().decode(disk.get(`${SAVE}.bak`)!)).toBe('first edit');
    expect(new TextDecoder().decode(disk.get(`${SAVE}.original.bak`)!)).toBe('original');
  });

  it('does nothing for a file that is not there yet', async () => {
    expect(await backupBeforeWrite(SAVE)).toEqual({ created: [], failed: null });
    expect(writes).toEqual([]);
  });

  it('reports a copy it could not write, and says which', async () => {
    disk.set(SAVE, bytesOf('original'));
    failOn.add(`${SAVE}.bak`);
    expect(await backupBeforeWrite(SAVE)).toEqual({ created: [], failed: `${SAVE}.bak` });
  });
});
