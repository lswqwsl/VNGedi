import { parsePickle, PNode } from '../pickle/model';
import { PickleDoc } from '../pickle/tree';
import { writePickle } from '../pickle/writer';
import { readRenpyInfo, RenpyInfo } from './meta';
import { imageDataUrl } from './preview';
import { entryData, readZip, withData, writeZip, ZipArchive, ZipEntry } from './zip';

/**
 * A Ren'Py save: a zip whose "log" entry is pickle.dumps((roots, log)).
 * `roots` maps "store.<name>" to the game's variables; `log` is the rollback
 * history. Edits are kept apart from the parsed pickle (see PickleDoc).
 */
export interface RenpySave extends PickleDoc {
  archive: ZipArchive;
  /** Index of the "log" entry in the archive. */
  logEntry: number;
  /** The file as read, written back unchanged while there are no edits. */
  original: Uint8Array;
  /** Save name, versions and playtime, as read from the archive (see meta.ts). */
  info: RenpyInfo;
  /** The save's own thumbnail as a data URL, for the info bar; null when it can't be shown. */
  preview: string | null;
}

/** The roots dict and rollback log, or null if the pickle isn't shaped like a Ren'Py save. */
export function renpyParts(root: PNode): { roots: PNode; log: PNode } | null {
  if (root.kind !== 'tuple' || root.items.length !== 2) return null;
  const [roots, log] = root.items;
  return roots.kind === 'dict' ? { roots, log } : null;
}

const findEntry = (archive: ZipArchive, name: string): ZipEntry | undefined =>
  archive.entries.find((entry) => entry.name === name);

const decoder = new TextDecoder();

/** An entry's content as text; null when it's missing or unreadable. */
async function textEntry(archive: ZipArchive, name: string): Promise<string | null> {
  const entry = findEntry(archive, name);
  if (!entry) return null;
  try {
    return decoder.decode(await entryData(entry));
  } catch {
    return null;
  }
}

/** The save's thumbnail, decoded; a broken or oversized one is left out rather than refusing to open. */
async function readPreview(archive: ZipArchive): Promise<string | null> {
  const entry = findEntry(archive, 'screenshot.png');
  if (!entry) return null;
  try {
    return imageDataUrl(await entryData(entry));
  } catch {
    return null;
  }
}

export async function parseRenpySave(bytes: Uint8Array): Promise<RenpySave> {
  let archive: ZipArchive;
  try {
    archive = readZip(bytes);
  } catch {
    throw new Error("不是 Ren'Py 存档：该文件不是 zip 压缩包");
  }
  const logEntry = archive.entries.findIndex((entry) => entry.name === 'log');
  if (logEntry < 0) throw new Error("不是 Ren'Py 存档：压缩包里没有 \"log\" 条目");
  const pickle = parsePickle(await entryData(archive.entries[logEntry]));
  if (!renpyParts(pickle.root)) throw new Error("不是 Ren'Py 存档：存档数据布局不符合预期");

  const json = await textEntry(archive, 'json');
  const renpyVersion = await textEntry(archive, 'renpy_version');
  const extraInfo = await textEntry(archive, 'extra_info');
  const info = readRenpyInfo({ json, renpyVersion, extraInfo, signed: !!findEntry(archive, 'signatures') });

  return { archive, logEntry, pickle, edits: new Map(), original: bytes, info, preview: await readPreview(archive) };
}

/**
 * The file to write. Only the "log" entry changes, and the screenshot and
 * metadata are kept.
 *
 * The "signatures" entry (Ren'Py 8.1+) is dropped: it signs the old log, and
 * Ren'Py refuses a save whose signature doesn't match, even after the player
 * agrees to trust it. Without one, Ren'Py asks the player whether to trust the
 * save and loads it if they agree; the game signs it again on its next save.
 */
export async function serializeRenpySave(save: RenpySave): Promise<Uint8Array> {
  if (save.edits.size === 0) return save.original;
  const log = await withData(save.archive.entries[save.logEntry], writePickle(save.pickle, save.edits));
  const entries = save.archive.entries
    .map((entry, i) => (i === save.logEntry ? log : entry))
    .filter((entry) => entry.name !== 'signatures');
  return writeZip({ ...save.archive, entries });
}
