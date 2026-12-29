import { readBinary, writeBinary } from '../../utils/fileUtils';
import { fileNameFromPath } from '../../utils/path';
import { sameValue } from '../sameValue';
import { parsePickle, ParsedPickle, PDict, PNode } from '../pickle/model';
import { createPickleTree, PickleDoc } from '../pickle/tree';
import { writePickle } from '../pickle/writer';
import { NamedVariable, SaveEditor, SaveFormat, SaveInfo, SaveInfoField, SaveTree } from '../types';
import { renpyGameName } from './paths';
import { collectVariables, MAX_ROWS } from './variables';
import { pickKeyValues } from './stats';
import { deflateZlib, inflateZlib, splitSignature } from './zlib';

/**
 * A Ren'Py "persistent" file: the data shared by all of a game's saves —
 * which gallery entries and CG were seen, achievements, preferences.
 *
 * It is zlib-wrapped pickle, not a zip, and it has no extension. Ren'Py 8.1+
 * appends a `signature <base64>` block after the compressed data (older
 * versions don't); that block is dropped when saving, since it can't be
 * recomputed and files without one are read as usual.
 *
 * The game rewrites this file when it exits, so it has to be edited while the
 * game is closed.
 */
export interface RenpyPersistent extends PickleDoc {
  /** The file as read, written back unchanged while there are no edits. */
  original: Uint8Array;
  /** The signature block the file ended with, if any. */
  signature: string | null;
}

/** The dict holding the shared values: a Persistent object's state (or a plain dict). */
export function persistentData(root: PNode): PDict | null {
  if (root.kind === 'dict') return root;
  if (root.kind !== 'object') return null;
  const cls = root.cls;
  if (cls.kind !== 'global' || cls.name !== 'Persistent') return null;
  const state = root.state;
  if (state?.kind === 'dict') return state;
  // Some versions build the object with (dict, slots).
  if (state?.kind === 'tuple' && state.items[0]?.kind === 'dict') return state.items[0];
  return null;
}

export async function parseRenpyPersistent(bytes: Uint8Array): Promise<RenpyPersistent> {
  const { data, signature } = splitSignature(bytes);
  let raw: Uint8Array;
  try {
    raw = await inflateZlib(data);
  } catch (error) {
    throw new Error(`不是 Ren'Py 的 persistent 文件：${(error as Error).message}`);
  }
  let pickle: ParsedPickle;
  try {
    pickle = parsePickle(raw);
  } catch (error) {
    throw new Error(`persistent 里的数据无法解析：${(error as Error).message}`);
  }
  if (!persistentData(pickle.root)) throw new Error("不是 Ren'Py 的 persistent 文件：里面没有 Persistent 数据");
  return { pickle, edits: new Map(), original: bytes, signature };
}

export async function serializeRenpyPersistent(save: RenpyPersistent): Promise<Uint8Array> {
  if (save.edits.size === 0) return save.original;
  return deflateZlib(writePickle(save.pickle, save.edits));
}

const persistentTree: SaveTree<RenpyPersistent> = createPickleTree((root) => [
  { key: '持久数据', node: persistentData(root) ?? root },
]);

/**
 * The shared values, by name. Unlike a save, the ones starting with "_" are
 * the interesting half here (`_seen_images`, `_seen_ever`): they are what a
 * gallery unlocks.
 *
 * Two things are kept small on purpose, because a real file is mostly engine
 * bookkeeping: only two levels are opened (deeper crawls Ren'Py's own objects
 * such as `_preferences`), and a table with more than a few hundred entries is
 * left whole — `_seen_images` alone holds every image the game ever showed
 * (4,400 of them in one sample), which would bury the game's own flags. Both
 * stay reachable in the Advanced page.
 *
 * Walked once per version of the file and kept: the info bar asks for them too.
 */
const PERSISTENT_MAX_DEPTH = 2;
const PERSISTENT_MAX_ITEMS = 300;

const variableSets = new WeakMap<RenpyPersistent, { rows: NamedVariable[]; truncated: boolean }>();

function variablesOf(save: RenpyPersistent): { rows: NamedVariable[]; truncated: boolean } {
  const cached = variableSets.get(save);
  if (cached) return cached;
  const [top] = persistentTree.roots(save);
  const rows = top
    ? collectVariables(persistentTree, save, top, {
        maxDepth: PERSISTENT_MAX_DEPTH,
        maxContainerItems: PERSISTENT_MAX_ITEMS,
        maxRows: MAX_ROWS + 1,
      })
    : [];
  const set = { rows: rows.length > MAX_ROWS ? rows.slice(0, MAX_ROWS) : rows, truncated: rows.length > MAX_ROWS };
  variableSets.set(save, set);
  return set;
}

/** What the file holds, for the bar above the pages. */
function summarize(save: RenpyPersistent, filePath?: string): SaveInfo {
  const data = persistentData(save.pickle.root);
  const fields: SaveInfoField[] = [];
  if (data) fields.push({ label: '条目', value: `${data.entries.length.toLocaleString('zh-CN')} 项` });
  const variables = variablesOf(save);
  if (variables.rows.length > 0) {
    fields.push({ label: '变量', value: `${variables.rows.length.toLocaleString('zh-CN')} 个`, title: '「变量」页按名称列出的数值个数' });
  }
  fields.push({ label: '大小', value: `${Math.round(save.original.length / 1024).toLocaleString('zh-CN')} KB` });
  fields.push({
    label: '签名',
    value: save.signature ? '有' : '无',
    title: save.signature ? "Ren'Py 8.1+ 给持久数据加的签名，保存时会去掉" : '这份数据没有签名（Ren\'Py 8.1 之前的版本写的，或游戏本身不签名）',
  });

  return {
    title: renpyGameName(filePath ?? '') ?? undefined,
    fields,
    notes: [
      '改之前请先完全关闭游戏：Ren\'Py 在游戏退出时会用内存里的数据覆盖这个文件，改动会白费。',
      ...(variables.truncated ? ['变量太多，「变量」页只列到上限，剩下的在「高级」页里。'] : []),
      ...(save.signature ? ['这份文件带签名，保存后签名会被去掉（不带签名的持久数据 Ren\'Py 一样读取）。'] : []),
    ],
  };
}

const unsupported = (): never => {
  throw new Error("Ren'Py 的持久数据不支持这项操作");
};

/** Persistent data has no party/items/switches; only Variables and Advanced apply. */
const renpyPersistentEditor: SaveEditor<RenpyPersistent> = {
  getGold: () => 0,
  setGold: unsupported,
  getInventory: () => ({}),
  setInventoryCount: unsupported,
  getActors: () => [],
  setActorField: unsupported,
  setActorParamPlus: unsupported,
  getSwitches: () => [],
  setSwitch: unsupported,
  getVariables: () => ({}),
  setVariable: unsupported,
};

/** The file is always named "persistent", with no extension. */
export const isRenpyPersistentPath = (filePath: string) => fileNameFromPath(filePath).toLowerCase() === 'persistent';

export const renpyPersistentFormat: SaveFormat<RenpyPersistent> = {
  id: 'renpy-persistent',
  label: "Ren'Py 持久数据",
  hint: '画廊、CG、成就的解锁状态：文件名叫 persistent（没有扩展名），在 %APPDATA%/RenPy/<游戏目录>/ 或游戏的 game/saves/ 下',
  extensions: [],
  matches: isRenpyPersistentPath,
  // Validate zlib header (CMF/FLG) instead of matching any file starting with 'x'.
  sniff: (bytes) => bytes.length > 2 && (bytes[0] & 0x0f) === 8 && (bytes[0] >> 4) <= 7 && ((bytes[0] << 8) | bytes[1]) % 31 === 0,
  pages: ['KeyValues', 'Variables', 'Advanced'],

  async read(filePath) {
    return { data: await parseRenpyPersistent(await readBinary(filePath)) };
  },

  async write(filePath, { data }) {
    await writeBinary(filePath, await serializeRenpyPersistent(data));
  },

  loadDatabase: async () => ({ database: { items: null, weapons: null, armors: null, system: null }, warnings: [] }),
  gameName: renpyGameName,
  editor: renpyPersistentEditor,
  tree: persistentTree,
  sameData: (a, b) => a.pickle === b.pickle && sameValue(a.edits, b.edits),
  namedVariables: (save) => variablesOf(save).rows,
  keyValues: (save) => pickKeyValues(variablesOf(save).rows),
  summary: summarize,
};
