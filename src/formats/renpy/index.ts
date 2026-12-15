import { readBinary, writeBinary, fileExists } from '../../utils/fileUtils';
import { ancestorDirs, fileNameFromPath } from '../../utils/path';
import { sameValue } from '../sameValue';
import { PDict, PLeaf } from '../pickle/model';
import { createPickleTree, Ref, withLeafValue } from '../pickle/tree';
import { LeafEdit } from '../pickle/writer';
import { NamedVariable, SaveEditor, SaveFormat, SaveInfo, SaveInfoField, SaveTree, TreeNode } from '../types';
import { formatRuntime, slotText } from './meta';
import { isRenpySavePath, RENPY_EXTENSIONS, renpyGameName } from './paths';
import { recordedMember, recordedVariable, rollbackEntries, sameKindLeaves } from './rollback';
import { parseRenpySave, RenpySave, renpyParts, serializeRenpySave } from './save';
import { pickKeyValues } from './stats';
import { collectVariables, MAX_ROWS, namespaces, rootKeys, storeView } from './variables';

const pickleTree = createPickleTree<RenpySave>((root) => {
  const parts = renpyParts(root);
  if (!parts) return [{ key: 'data', node: root, readOnly: true }];
  return [
    { key: 'store', node: storeView(parts.roots as PDict) },
    // The rollback history: Ren'Py restores the variables from "store" and only
    // rolls back to the start of the current statement, so it isn't edited.
    { key: 'rollback log', node: parts.log, readOnly: true },
  ];
});

/** Values recorded in the rollback log for the leaf `node` (see rollback.ts). */
function recordedCopies(save: RenpySave, node: TreeNode): PLeaf[] {
  const { node: leaf, ancestors } = node.ref as Ref;
  const parts = renpyParts(save.pickle.root);
  if (leaf.kind !== 'leaf' || !parts) return [];
  const entries = rollbackEntries(parts.log);
  const parent = ancestors[ancestors.length - 1];
  const rootKey = parent && namespaces.has(parent) ? rootKeys.get(leaf) : undefined;
  const recorded = rootKey
    ? recordedVariable(entries, rootKey)
    : parent?.kind === 'object'
      ? recordedMember(entries, parent, leaf)
      : [];
  return sameKindLeaves(recorded, leaf);
}

/** Edits also update the values the rollback log restores on load, so they aren't undone. */
const renpyTree: SaveTree<RenpySave> = {
  ...pickleTree,
  setValue(save, node, value) {
    const leaf = (node.ref as Ref).node as PLeaf;
    let edits: ReadonlyMap<number, LeafEdit> = pickleTree.setValue(save, node, value).edits;
    // Back to the value in the file: the recorded copies go back to theirs too.
    const backToFile = !edits.has(leaf.site);
    for (const copy of recordedCopies(save, node)) {
      if (!backToFile) edits = withLeafValue(edits, copy, value);
      else if (edits.has(copy.site)) {
        const next = new Map(edits);
        next.delete(copy.site);
        edits = next;
      }
    }
    return { ...save, edits };
  },
};

/** Ren'Py's own variables that show up among the game's. */
const INTERNAL = new Set(['save_name', 'main_menu', 'mouse_visible', 'suppress_overlay', 'default_mouse', 'nvl_list']);

/** The Variables page's rows, and whether the walk stopped at the row limit. */
interface VariableSet {
  rows: NamedVariable[];
  truncated: boolean;
}

const variableSets = new WeakMap<RenpySave, VariableSet>();

/**
 * Game variables with a simple value, named by path (see variables.ts),
 * including the ones inside the game's own containers. Ren'Py's own variables
 * (the "_" ones) are left out.
 *
 * Walked once per version of the save and kept: the info bar asks for them too
 * (to warn when a huge store was cut off), and an edit makes a new save, so the
 * cache only ever holds the current one.
 */
function variablesOf(save: RenpySave): VariableSet {
  const cached = variableSets.get(save);
  if (cached) return cached;
  const [store] = renpyTree.roots(save);
  const rows =
    !store || store.key !== 'store'
      ? []
      : collectVariables(renpyTree, save, store, {
          maxRows: MAX_ROWS + 1,
          // Ren'Py's own variables start with "_" and sit at the top of the store.
          // A game's own "_money" one level down is the player's money, not ours.
          skip: (key, depth, inNamespace) => inNamespace && depth === 0 && (key.startsWith('_') || INTERNAL.has(key)),
        });
  const set: VariableSet = { rows: rows.length > MAX_ROWS ? rows.slice(0, MAX_ROWS) : rows, truncated: rows.length > MAX_ROWS };
  variableSets.set(save, set);
  return set;
}

/** What the file says about itself, for the bar above the pages. */
function summarize(save: RenpySave, filePath?: string): SaveInfo {
  const { info, preview } = save;
  const fields: SaveInfoField[] = [];
  const slot = slotText(fileNameFromPath(filePath ?? ''));
  if (slot) fields.push({ label: '存档位', value: slot });
  const runtime = formatRuntime(info.runtimeSeconds);
  if (runtime) fields.push({ label: '游玩时长', value: runtime, title: '这个存档里记录的游戏时长' });
  if (info.gameVersion) fields.push({ label: '游戏版本', value: info.gameVersion, title: '游戏自己的版本号（config.version）' });
  if (info.renpyVersion) fields.push({ label: "Ren'Py", value: info.renpyVersion, title: '写出这个存档的引擎版本' });

  const notes: string[] = [];
  const variables = variablesOf(save);
  if (variables.rows.length > 0) {
    fields.push({
      label: '变量',
      value: `${variables.rows.length.toLocaleString('zh-CN')} 个`,
      title: '「变量」页按名称列出的数值个数（包括游戏放在对象、字典、列表里的）',
    });
  }
  if (variables.truncated) {
    notes.push(
      `这个存档的变量超过 ${MAX_ROWS.toLocaleString('zh-CN')} 个，「变量」页只列到上限；剩下的可以在「高级」页逐层展开。`,
    );
  }
  if (info.signed) {
    notes.push('这个存档带有游戏签名：改动后签名会被移除，游戏载入时会问一次是否信任它，选「是」即可。');
  }
  return {
    title: info.saveName ?? undefined,
    fields,
    image: preview ? { src: preview, alt: info.saveName ? `存档「${info.saveName}」的缩略图` : '存档的缩略图' } : undefined,
    notes,
  };
}

const unsupported = (): never => {
  throw new Error("Ren'Py 存档不支持这项操作");
};

/** Ren'Py games have no standard party/items/switches; only Variables and Advanced apply. */
const renpyEditor: SaveEditor<RenpySave> = {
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

export const renpyFormat: SaveFormat<RenpySave> = {
  id: 'renpy',
  label: "Ren'Py",
  hint: '视觉小说引擎：存档在游戏目录的 game/saves/ 下，或在 %APPDATA%/RenPy/ 里',
  extensions: RENPY_EXTENSIONS,
  matches: isRenpySavePath,
  // Ren'Py saves are zip files.
  sniff: (bytes) => bytes[0] === 0x50 && bytes[1] === 0x4b,
  pages: ['KeyValues', 'Variables', 'Advanced'],

  async read(filePath) {
    return { data: await parseRenpySave(await readBinary(filePath)) };
  },

  async write(filePath, { data }) {
    await writeBinary(filePath, await serializeRenpySave(data));
  },

  // Names come from the save itself.
  loadDatabase: async () => ({ database: { items: null, weapons: null, armors: null, system: null }, warnings: [] }),
  gameName: renpyGameName,
  editor: renpyEditor,
  tree: renpyTree,
  // Edits set back to the value in the file are dropped, so equal edits = same file.
  sameData: (a, b) => a.pickle === b.pickle && sameValue(a.edits, b.edits),
  namedVariables: (save) => variablesOf(save).rows,
  // What most players came for: money, affection, stats — named in Chinese.
  keyValues: (save) => pickKeyValues(variablesOf(save).rows),
  summary: summarize,

  /**
   * A gallery's unlocks aren't in the save: they are in the "persistent" file
   * that sits beside the saves (either in the game's game/saves/ or in
   * %APPDATA%/RenPy/<game>/), so offer to open it from here.
   */
  async related(saveFilePath) {
    const folder = ancestorDirs(saveFilePath, 1)[0];
    if (!folder) return [];
    const path = `${folder}/persistent`;
    try {
      if (!(await fileExists(path))) return [];
    } catch {
      return [];
    }
    return [
      {
        label: '画廊与成就数据',
        path,
        note: "这是同目录下的 persistent：Ren'Py 把看过哪些 CG、解锁了哪些画廊存这里，不在存档里。打开前请先关闭游戏。",
      },
    ];
  },
};
