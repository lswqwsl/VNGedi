import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Paths that exist on the pretend disk. */
const disk = new Set<string>();
let failTruth = false;

vi.mock('../../utils/fileUtils', () => ({
  fileExists: async (path: string) => {
    if (failTruth) throw new Error('permission denied');
    return disk.has(path);
  },
  readBinary: async () => new Uint8Array(),
  writeBinary: async () => undefined,
}));

const { renpyFormat } = await import('./index');
const { renpyPersistentFormat } = await import('./persistent');

const SAVE = 'C:\\Games\\My Story\\game\\saves\\1-1-LT1.save';
const PERSISTENT = 'C:/Games/My Story/game/saves/persistent';

describe('files offered from an open save', () => {
  beforeEach(() => {
    disk.clear();
    failTruth = false;
  });

  it('offers the persistent beside the saves, where a gallery unlocks live', async () => {
    disk.add(PERSISTENT);
    const related = await renpyFormat.related!(SAVE);
    expect(related).toHaveLength(1);
    expect(related[0].path).toBe(PERSISTENT);
    expect(related[0].label).toBe('画廊与成就数据');
    expect(related[0].note).toMatch(/persistent/);
  });

  it('offers nothing when the game has no persistent yet', async () => {
    expect(await renpyFormat.related!(SAVE)).toEqual([]);
  });

  it('offers nothing when the folder cannot be read', async () => {
    disk.add(PERSISTENT);
    failTruth = true;
    expect(await renpyFormat.related!(SAVE)).toEqual([]);
  });

  it('finds it in the per-user copy too (%APPDATA%/RenPy/<game>)', async () => {
    const userSave = 'C:\\Users\\me\\AppData\\Roaming\\RenPy\\MyStory-1234567890\\1-1-LT1.save';
    const userPersistent = 'C:/Users/me/AppData/Roaming/RenPy/MyStory-1234567890/persistent';
    disk.add(userPersistent);
    const related = await renpyFormat.related!(userSave);
    expect(related.map((file) => file.path)).toEqual([userPersistent]);
  });

  it('says nothing about a persistent that is not next to the file', async () => {
    expect(await renpyPersistentFormat.related?.(PERSISTENT)).toBeUndefined();
  });
});
