import { fileExists, readBinary, writeBinary } from './fileUtils';

/**
 * Copies of a save, kept next to it, so a bad edit can be undone after the
 * file was saved (undo only covers the edits of this session).
 *
 * - `<save>.bak` is the file as it was just before this save.
 * - `<save>.original.bak` is the file as it was before VNGedi ever wrote it,
 *   and is never overwritten.
 *
 * Both keep the save's own extension first, so the game ignores them: it only
 * looks for its own save files, not for `.bak` ones.
 */
export const backupPaths = (filePath: string) => ({
  previous: `${filePath}.bak`,
  original: `${filePath}.original.bak`,
});

export interface BackupResult {
  /** The copies made (empty when there was nothing to copy). */
  created: string[];
  /** A copy that couldn't be written; the save itself is untouched by this. */
  failed: string | null;
}

/** Copies the file as it is on disk now, before it's overwritten. */
export async function backupBeforeWrite(filePath: string): Promise<BackupResult> {
  const created: string[] = [];
  if (!(await fileExists(filePath))) return { created, failed: null };

  let bytes: Uint8Array;
  try {
    bytes = await readBinary(filePath);
  } catch {
    return { created, failed: backupPaths(filePath).previous };
  }

  const { previous, original } = backupPaths(filePath);
  try {
    await writeBinary(previous, bytes);
    created.push(previous);
  } catch {
    return { created, failed: previous };
  }
  try {
    if (!(await fileExists(original))) {
      await writeBinary(original, bytes);
      created.push(original);
    }
  } catch {
    return { created, failed: original };
  }
  return { created, failed: null };
}
