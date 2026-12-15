import { stat } from '@tauri-apps/plugin-fs';

/**
 * Whether the file on disk is still the one that is open.
 *
 * A save is edited here and played in the game; between the two the game
 * rewrites the same file, and the values on screen go stale without anything
 * here noticing. Comparing "size:modified time" is enough to see that something
 * else wrote to it.
 */

export type FileStamp = string;

export const stampOf = (size: number, mtime: number): FileStamp => `${size}:${mtime}`;

/** The stamp of a file right now, or null when it can't be read (gone, locked). */
export async function fileStamp(filePath: string): Promise<FileStamp | null> {
  try {
    const info = await stat(filePath);
    const mtime = info.mtime instanceof Date ? info.mtime.getTime() : new Date(info.mtime ?? 0).getTime();
    return stampOf(info.size ?? 0, Number.isFinite(mtime) ? mtime : 0);
  } catch {
    return null;
  }
}

export type DiskState = 'same' | 'changed' | 'unknown';

/** 'unknown' when there is nothing to compare (no stamp remembered, or the file can't be read). */
export const diskState = (known: FileStamp | undefined, current: FileStamp | null): DiskState => {
  if (!known || current === null) return 'unknown';
  return current === known ? 'same' : 'changed';
};
