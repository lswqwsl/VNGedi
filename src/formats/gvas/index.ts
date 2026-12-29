import { readBinary, writeBinary } from '../../utils/fileUtils';
import { fileNameFromPath, hasExtension, pathSegments } from '../../utils/path';
import { jsonGameName } from '../json';
import { NamedVariable, SaveEditor, SaveFormat, SaveInfo, SaveTree, TreeNode, TreeValue } from '../types';
import {
  GvasProperty,
  GvasSave,
  isGvasBytes,
  parseGvasBytes,
  serializeGvasBytes,
} from './parser';

export const GVAS_EXTENSIONS = ['sav'] as const;

type GvasPath = number[];

function getPropertyAt(props: GvasProperty[], path: GvasPath): GvasProperty | undefined {
  let list = props;
  let current: GvasProperty | undefined;
  for (let i = 0; i < path.length; i++) {
    const idx = path[i];
    current = list[idx];
    if (!current) return undefined;
    if (i < path.length - 1) {
      if (current.value.k !== 'struct' || !current.value.parsed) return undefined;
      list = current.value.children;
    }
  }
  return current;
}

function updatePropertyAt(
  props: GvasProperty[],
  path: GvasPath,
  updater: (prop: GvasProperty) => GvasProperty,
): GvasProperty[] {
  const [idx, ...rest] = path;
  const target = props[idx];
  if (!target) throw new Error('找不到目标属性');
  const next = props.slice();
  if (rest.length === 0) {
    next[idx] = updater(target);
  } else {
    if (target.value.k !== 'struct' || !target.value.parsed) throw new Error('无法进入不可解析的结构体');
    next[idx] = {
      ...target,
      value: {
        ...target.value,
        children: updatePropertyAt(target.value.children, rest, updater),
      },
    };
  }
  return next;
}

function propToNode(prop: GvasProperty, path: GvasPath): TreeNode {
  const id = path.join('/');
  const key = prop.arrayIndex > 0 ? `${prop.name}[${prop.arrayIndex}]` : prop.name;
  const v = prop.value;
  switch (v.k) {
    case 'int': {
      const safe = v.bits < 64 || (v.rawBig === undefined || (v.rawBig >= BigInt(Number.MIN_SAFE_INTEGER) && v.rawBig <= BigInt(Number.MAX_SAFE_INTEGER)));
      return {
        id,
        key,
        type: prop.type.replace(/Property$/, ''),
        value: v.value,
        summary: safe ? undefined : v.rawBig?.toString(),
        editable: safe ? 'number' : undefined,
        integer: true,
        hasChildren: false,
        ref: path,
      };
    }
    case 'float':
      return {
        id,
        key,
        type: prop.type.replace(/Property$/, ''),
        value: v.value,
        editable: 'number',
        hasChildren: false,
        ref: path,
      };
    case 'bool':
      return {
        id,
        key,
        type: 'Bool',
        value: v.value,
        editable: 'boolean',
        hasChildren: false,
        ref: path,
      };
    case 'string':
      return {
        id,
        key,
        type: prop.type.replace(/Property$/, ''),
        value: v.value,
        editable: 'string',
        hasChildren: false,
        ref: path,
      };
    case 'struct':
      return {
        id,
        key,
        type: v.structType || 'Struct',
        summary: v.parsed ? `Struct(${v.children.length})` : `原始数据 (${v.rawPayload.length} B)`,
        hasChildren: v.parsed && v.children.length > 0,
        ref: path,
      };
    case 'raw':
      return {
        id,
        key,
        type: prop.type.replace(/Property$/, ''),
        summary: `只读 (${v.rawPayload.length} B)`,
        hasChildren: false,
        ref: path,
      };
  }
}

export const gvasTree: SaveTree<GvasSave> = {
  roots(save) {
    return save.properties.map((prop, i) => propToNode(prop, [i]));
  },

  children(save, node) {
    const path = node.ref as GvasPath;
    const prop = getPropertyAt(save.properties, path);
    if (!prop || prop.value.k !== 'struct' || !prop.value.parsed) return [];
    return prop.value.children.map((child, i) => propToNode(child, [...path, i]));
  },

  valueOf(save, node) {
    const prop = getPropertyAt(save.properties, node.ref as GvasPath);
    if (!prop) return undefined;
    const v = prop.value;
    if (v.k === 'int' || v.k === 'float' || v.k === 'bool' || v.k === 'string') return v.value;
    return undefined;
  },

  setValue(save, node, value: TreeValue) {
    const path = node.ref as GvasPath;
    const properties = updatePropertyAt(save.properties, path, (prop) => {
      const v = prop.value;
      if (v.k === 'int') {
        if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isSafeInteger(value)) {
          throw new Error('必须是安全整数');
        }
        const [min, max] =
          v.bits === 8 ? (v.unsigned ? [0, 0xff] : [-128, 127])
          : v.bits === 16 ? (v.unsigned ? [0, 0xffff] : [-32768, 32767])
          : v.bits === 32 ? (v.unsigned ? [0, 0xffffffff] : [-2147483648, 2147483647])
          : v.unsigned ? [0, Number.MAX_SAFE_INTEGER] : [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER];
        if (value < min || value > max) {
          throw new Error(`超出 ${v.unsigned ? 'U' : ''}Int${v.bits} 取值范围 (${min}..${max})`);
        }
        return {
          ...prop,
          value: { ...v, value, rawBig: v.bits === 64 ? BigInt(value) : undefined },
        };
      }
      if (v.k === 'float') {
        if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('必须是有效数字');
        return { ...prop, value: { ...v, value } };
      }
      if (v.k === 'bool') {
        if (typeof value !== 'boolean') throw new Error('必须是布尔值');
        return { ...prop, value: { ...v, value } };
      }
      if (v.k === 'string') {
        if (typeof value !== 'string') throw new Error('必须是文本');
        return { ...prop, value: { ...v, value } };
      }
      throw new Error('该属性暂不支持直接修改');
    });
    return { ...save, properties, dirty: true };
  },
};

function namedVariables(save: GvasSave): NamedVariable[] {
  const out: NamedVariable[] = [];
  const walk = (node: TreeNode, prefix: string, depth: number) => {
    if (out.length >= 300) return;
    if (!node.hasChildren && node.editable !== undefined) {
      out.push({ name: prefix, node });
      return;
    }
    if (depth <= 0 || !node.hasChildren) return;
    for (const child of gvasTree.children(save, node)) {
      walk(child, `${prefix}.${child.key}`, depth - 1);
      if (out.length >= 300) return;
    }
  };
  for (const root of gvasTree.roots(save)) walk(root, root.key, 2);
  return out;
}

function getGvasSummary(save: GvasSave): SaveInfo {
  return {
    title: save.header.saveGameClassName || undefined,
    fields: [
      { label: 'GVAS 版本', value: String(save.header.saveGameVersion) },
      { label: '引擎版本', value: save.header.engineVersion },
      { label: '顶层属性', value: `${save.properties.length} 项` },
    ],
  };
}

export function gvasGameName(filePath: string): string | null {
  const parts = pathSegments(filePath);
  if (parts.length >= 2) return jsonGameName(filePath);
  return fileNameFromPath(filePath).replace(/\.sav$/i, '') || null;
}

const unsupported = (): never => {
  throw new Error('Unreal Engine GVAS 存档不支持这项操作');
};

const gvasEditor: SaveEditor<GvasSave> = {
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

export const gvasFormat: SaveFormat<GvasSave> = {
  id: 'gvas',
  label: 'Unreal Engine 4 / 5 (GVAS)',
  hint: '常见于虚幻引擎游戏，存档通常在 Saved/SaveGames/*.sav。',
  extensions: GVAS_EXTENSIONS,
  matches: (filePath) => hasExtension(filePath, GVAS_EXTENSIONS),
  sniff: isGvasBytes,
  pages: ['Variables', 'Advanced'],

  async read(filePath) {
    return { data: parseGvasBytes(await readBinary(filePath)) };
  },

  async write(filePath, { data }) {
    await writeBinary(filePath, serializeGvasBytes(data));
  },

  async roundTripCheck(loaded) {
    try {
      const encoded = serializeGvasBytes({ ...loaded.data, dirty: true, rawBytes: undefined });
      if (loaded.data.rawBytes) {
        if (encoded.length !== loaded.data.rawBytes.length) {
          return `GVAS 重编码长度与原文件不一致（${encoded.length} ≠ ${loaded.data.rawBytes.length}），已保护原存档。`;
        }
        for (let i = 0; i < encoded.length; i++) {
          if (encoded[i] !== loaded.data.rawBytes[i]) {
            return `GVAS 重编码字节与原文件不一致（偏移 ${i}），已保护原存档。`;
          }
        }
      }
      parseGvasBytes(encoded);
      return null;
    } catch (error) {
      return `GVAS 往返校验失败：${error instanceof Error ? error.message : String(error)}`;
    }
  },

  loadDatabase: async () => ({ database: { items: null, weapons: null, armors: null, system: null }, warnings: [] }),
  gameName: gvasGameName,
  editor: gvasEditor,
  tree: gvasTree,
  sameData: (a, b) => {
    if (!a.dirty && !b.dirty && a.rawBytes === b.rawBytes) return true;
    const bytesA = serializeGvasBytes(a);
    const bytesB = serializeGvasBytes(b);
    if (bytesA.length !== bytesB.length) return false;
    for (let i = 0; i < bytesA.length; i++) {
      if (bytesA[i] !== bytesB[i]) return false;
    }
    return true;
  },
  namedVariables,
  summary: getGvasSummary,
};
