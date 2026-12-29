import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';

export interface FileFilter {
  name: string;
  extensions: string[];
}

/** Opens the native "open file" dialog; resolves to the chosen path or null if cancelled. */
export async function selectFile(filters: FileFilter[]): Promise<string | null> {
  const filePath = await open({ multiple: false, filters });
  return filePath as string | null;
}

/** Opens the native "choose folder" dialog; resolves to the chosen path or null if cancelled. */
export async function selectFolder(): Promise<string | null> {
  const folder = await open({ directory: true, multiple: false });
  return folder as string | null;
}

/** The names of the entries in a folder (empty when it can't be read). */
export async function listDir(folder: string): Promise<{ name: string; isDirectory: boolean }[]> {
  try {
    return await invoke<{ name: string; isDirectory: boolean }[]>('fs_read_dir', { path: folder });
  } catch {
    return [];
  }
}

export const readText = (filePath: string): Promise<string> =>
  invoke<string>('fs_read_text_file', { path: filePath });

/** Writes text to a file. Throws on failure so callers can report it. */
export const writeText = (filePath: string, content: string): Promise<void> =>
  invoke<void>('fs_write_text_file', { path: filePath, content });

export const readBinary = async (filePath: string): Promise<Uint8Array> =>
  new Uint8Array(await invoke<ArrayBuffer>('fs_read_file', { path: filePath }));

/** Writes bytes to a file. Throws on failure so callers can report it. */
export const writeBinary = (filePath: string, content: Uint8Array): Promise<void> =>
  invoke<void>('fs_write_file', content, {
    headers: { path: encodeURIComponent(filePath) },
  });

export interface BackupResult {
  created: string[];
  failed: string | null;
  error?: string | null;
}

/** Atomically backs up `filePath` to `<filePath>.bak` and (once) `<filePath>.original.bak`. */
export const backupFile = (filePath: string): Promise<BackupResult> =>
  invoke<BackupResult>('fs_backup_file', { path: filePath });

export const fileExists = (filePath: string): Promise<boolean> =>
  invoke<boolean>('fs_exists', { path: filePath });

/**
 * Opens a file for random-access reads (e.g. pulling a few entries out of a
 * large archive without loading it). Call `close` when done.
 */
export async function openRandomAccess(filePath: string) {
  const id = await invoke<number>('fs_open_random', { path: filePath });
  const readAt = async (offset: number, length: number): Promise<Uint8Array> =>
    new Uint8Array(await invoke<ArrayBuffer>('fs_read_at', { id, offset, length }));
  return { readAt, close: () => invoke<void>('fs_close_random', { id }) };
}
