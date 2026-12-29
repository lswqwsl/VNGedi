import { readText, writeText } from '../../utils/fileUtils';
import { fileNameFromPath, hasExtension, pathSegments } from '../../utils/path';
import { tryDecodeUtf8 } from '../codecs';
import { jsonGameName } from '../json';
import { NamedVariable, SaveEditor, SaveFormat, SaveTree, TreeNode, TreeValue } from '../types';
import { formatIniString, IniDoc, IniEntry, looksLikeIniText, parseIniDoc, replaceIniEntry } from './parser';

export const INI_EXTENSIONS = ['ini', 'cfg'] as const;

export interface IniSave {
  doc: IniDoc;
  loaded: IniDoc;
  rawText?: string;
}

function entryToNode(entry: IniEntry, index: number): TreeNode {
  const id = `${entry.section}/${entry.key}#${index}`;
  if (entry.kind === 'number') {
    return {
      id,
      key: entry.key,
      type: entry.integer ? 'Integer' : 'Float',
      value: entry.value as number,
      editable: 'number',
      integer: entry.integer,
      hasChildren: false,
      ref: index,
    };
  }
  if (entry.kind === 'boolean') {
    return {
      id,
      key: entry.key,
      type: 'Boolean',
      value: entry.value as boolean,
      editable: 'boolean',
      hasChildren: false,
      ref: index,
    };
  }
  if (entry.kind === 'string') {
    return {
      id,
      key: entry.key,
      type: 'String',
      value: entry.value as string,
      editable: 'string',
      hasChildren: false,
      ref: index,
    };
  }
  return {
    id,
    key: entry.key,
    type: 'Variant',
    summary: entry.raw,
    value: entry.raw,
    editable: 'string',
    hasChildren: false,
    ref: index,
  };
}

function sectionsOf(doc: IniDoc): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of doc.entries) {
    if (!seen.has(e.section)) {
      seen.add(e.section);
      out.push(e.section);
    }
  }
  return out;
}

export const iniTree: SaveTree<IniSave> = {
  roots(save) {
    const sections = sectionsOf(save.doc);
    // Flat file with no section headers: list entries directly at root.
    if (sections.length === 1 && sections[0] === '') {
      return save.doc.entries.map((entry, idx) => entryToNode(entry, idx));
    }
    return sections.map((section) => {
      const count = save.doc.entries.filter((e) => e.section === section).length;
      return {
        id: `section:${section}`,
        key: section || '(默认)',
        type: 'Section',
        summary: `(${count})`,
        hasChildren: count > 0,
        ref: { section },
      };
    });
  },

  children(save, node) {
    if (typeof node.ref !== 'object' || node.ref === null || !('section' in node.ref)) return [];
    const { section } = node.ref as { section: string };
    const result: TreeNode[] = [];
    save.doc.entries.forEach((entry, idx) => {
      if (entry.section === section) result.push(entryToNode(entry, idx));
    });
    return result;
  },

  valueOf(save, node) {
    if (typeof node.ref !== 'number') return undefined;
    const entry = save.doc.entries[node.ref];
    if (!entry) return undefined;
    return entry.kind === 'other' ? entry.raw : entry.value;
  },

  setValue(save, node, value: TreeValue) {
    if (typeof node.ref !== 'number') throw new Error('不能修改分组标题');
    const entry = save.doc.entries[node.ref];
    if (!entry) throw new Error('找不到目标配置项');
    let replacement: string;
    if (entry.kind === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('必须是有效数字');
      if (entry.integer && !Number.isSafeInteger(value)) throw new Error('必须是安全整数');
      replacement = entry.integer ? String(Math.trunc(value)) : String(value);
    } else if (entry.kind === 'boolean') {
      if (typeof value !== 'boolean') throw new Error('必须是布尔值');
      replacement = value ? 'true' : 'false';
    } else if (entry.kind === 'string') {
      if (typeof value !== 'string') throw new Error('必须是文本');
      replacement = formatIniString(value, entry.quote);
    } else {
      if (typeof value !== 'string') throw new Error('必须是文本');
      if (/[\r\n]/.test(value)) throw new Error('该配置项不支持换行符');
      replacement = value;
    }
    return {
      ...save,
      doc: replaceIniEntry(save.doc, node.ref, replacement),
    };
  },
};

function namedVariables(save: IniSave): NamedVariable[] {
  return save.doc.entries.map((entry, idx) => ({
    name: entry.section ? `${entry.section}.${entry.key}` : entry.key,
    node: entryToNode(entry, idx),
  }));
}

export function serializeIniText(save: IniSave): string {
  if (save.doc.text === save.loaded.text && save.rawText !== undefined) return save.rawText;
  return (save.doc.bom ? '\uFEFF' : '') + save.doc.text;
}

const unsupported = (): never => {
  throw new Error('INI / ConfigFile 存档不支持这项操作');
};

const iniEditor: SaveEditor<IniSave> = {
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

export function iniGameName(filePath: string): string | null {
  const parts = pathSegments(filePath);
  if (parts.length >= 2) return jsonGameName(filePath);
  return fileNameFromPath(filePath).replace(/\.(ini|cfg)$/i, '') || null;
}

export const iniFormat: SaveFormat<IniSave> = {
  id: 'ini',
  label: 'GameMaker / Godot 配置存档（INI / ConfigFile）',
  hint: '常见于 GameMaker 与 Godot 独立游戏（.ini / .cfg）。',
  extensions: INI_EXTENSIONS,
  matches: (filePath) => hasExtension(filePath, INI_EXTENSIONS),
  sniff: (bytes) => {
    const text = tryDecodeUtf8(bytes);
    return text !== null && looksLikeIniText(text);
  },
  pages: ['Variables', 'Advanced'],

  async read(filePath) {
    const text = await readText(filePath);
    const doc = parseIniDoc(text);
    return { data: { doc, loaded: doc, rawText: text } };
  },

  async write(filePath, { data }) {
    await writeText(filePath, serializeIniText(data));
  },

  async roundTripCheck(loaded) {
    try {
      const text = serializeIniText({ ...loaded.data, rawText: undefined });
      const reparsed = parseIniDoc(text);
      if (reparsed.entries.length !== loaded.data.doc.entries.length) {
        return 'INI 重解析条目数量不一致，已保护原存档。';
      }
      return null;
    } catch (error) {
      return `往返校验失败：${error instanceof Error ? error.message : String(error)}`;
    }
  },

  loadDatabase: async () => ({ database: { items: null, weapons: null, armors: null, system: null }, warnings: [] }),
  gameName: iniGameName,
  editor: iniEditor,
  tree: iniTree,
  sameData: (a, b) => a.doc.text === b.doc.text,
  namedVariables,
};
