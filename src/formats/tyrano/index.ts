import { readBinary, writeBinary } from '../../utils/fileUtils';
import { fileNameFromPath, hasExtension, pathSegments } from '../../utils/path';
import {
  base64ToBytes,
  bytesToBase64,
  decodeUrlText,
  encodeUrlText,
  looksUrlEncodedJson,
  tryDecodeUtf8,
} from '../codecs';
import { parseDoc } from '../json/doc';
import { jsonGameName } from '../json';
import { JsonSave, parseJsonSave, sameJsonData, serializeJsonSave } from '../json/save';
import { jsonTree } from '../json/tree';
import { NamedVariable, SaveEditor, SaveFormat, SaveInfo, SaveInfoField, TreeNode } from '../types';

export const TYRANO_EXTENSIONS = ['sav'] as const;

type TyranoEncoding = 'plain' | 'url' | 'base64';

export interface TyranoSave extends JsonSave {
  tyranoEncoding: TyranoEncoding;
  rawBytes?: Uint8Array;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Checks whether a decoded JSON object looks like a TyranoScript / TyranoBuilder save:
 * - Slot array format: `{ data: [ { stat: { f: {...}, ... }, save_date, title } ], ... }`
 * - Single save object: `{ stat: { f: {...}, current_scenario }, ... }`
 * - Global system variables: `{ sf: {...} }` or `{ global: { sf: {...} } }`
 */
export function isTyranoJsonObject(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (isRecord(value.stat) && ('f' in value.stat || 'current_scenario' in value.stat || 'current_label' in value.stat)) {
    return true;
  }
  if (Array.isArray(value.data) && value.data.length > 0) {
    const first = value.data[0];
    if (isRecord(first) && isRecord(first.stat) && ('f' in first.stat || 'current_scenario' in first.stat || 'save_date' in first)) {
      return true;
    }
  }
  if (isRecord(value.global) && isRecord(value.global.sf)) return true;
  if (isRecord(value.sf) && Object.keys(value).length <= 4) return true;
  return false;
}

function unwrapTyranoBytes(bytes: Uint8Array): { text: string; encoding: TyranoEncoding; bom: boolean } | null {
  const raw = tryDecodeUtf8(bytes);
  if (raw === null) return null;
  const bom = raw.startsWith('\uFEFF');
  const trimmed = (bom ? raw.slice(1) : raw).trim();
  if (!trimmed) return null;

  if (trimmed[0] === '{' || trimmed[0] === '[') {
    return { text: raw, encoding: 'plain', bom };
  }
  if (looksUrlEncodedJson(trimmed)) {
    const decoded = decodeUrlText(trimmed);
    if (decoded && (decoded.trimStart()[0] === '{' || decoded.trimStart()[0] === '[')) {
      return { text: decoded, encoding: 'url', bom };
    }
  }
  // Some Tyrano wrappers store Base64-encoded UTF-8 JSON.
  if (trimmed.length >= 8 && /^[A-Za-z0-9+/=_-]+$/.test(trimmed.replace(/\s+/g, ''))) {
    const b64 = base64ToBytes(trimmed);
    if (b64) {
      const text = tryDecodeUtf8(b64);
      if (text) {
        const inner = text.replace(/^\uFEFF/, '').trimStart();
        if (inner[0] === '{' || inner[0] === '[') {
          return { text, encoding: 'base64', bom };
        }
      }
    }
  }
  return null;
}

export function isTyranoSaveBytes(bytes: Uint8Array): boolean {
  const unwrapped = unwrapTyranoBytes(bytes);
  if (!unwrapped) return false;
  try {
    const parsed = JSON.parse(unwrapped.text.replace(/^\uFEFF/, ''));
    return isTyranoJsonObject(parsed);
  } catch {
    return false;
  }
}

export function parseTyranoBytes(bytes: Uint8Array): TyranoSave {
  const unwrapped = unwrapTyranoBytes(bytes);
  if (!unwrapped) throw new Error('不是有效的 TyranoScript 存档文件（期望 URL 编码或纯 JSON）。');
  const jsonSave = parseJsonSave(unwrapped.text, { bytes });
  if (jsonSave.doc.root.k !== 'object') throw new Error('TyranoScript 存档顶层必须是 JSON 对象。');
  try {
    const parsed = JSON.parse(jsonSave.doc.text);
    if (!isTyranoJsonObject(parsed)) {
      throw new Error('JSON 结构不符合 TyranoScript 存档特征。');
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('TyranoScript')) throw error;
    throw new Error('不是有效的 TyranoScript 存档 JSON。');
  }
  return {
    ...jsonSave,
    tyranoEncoding: unwrapped.encoding,
    outerBom: unwrapped.bom,
    rawBytes: bytes,
  };
}

export function serializeTyranoBytes(save: TyranoSave): Uint8Array {
  if (save.doc.text === save.loaded.text && save.rawBytes) return save.rawBytes;
  const inner = serializeJsonSave(save);
  const prefix = save.outerBom && !inner.startsWith('\uFEFF') ? '\uFEFF' : '';
  if (save.tyranoEncoding === 'url') {
    return new TextEncoder().encode(prefix + encodeUrlText(inner));
  }
  if (save.tyranoEncoding === 'base64') {
    return new TextEncoder().encode(prefix + bytesToBase64(new TextEncoder().encode(inner)));
  }
  return new TextEncoder().encode(inner);
}

const isLeaf = (node: TreeNode) => !node.hasChildren && node.editable !== undefined;

function collectFromContainer(save: JsonSave, node: TreeNode, prefix: string, depth: number, out: NamedVariable[], limit = 300): void {
  if (out.length >= limit) return;
  if (isLeaf(node)) {
    out.push({ name: prefix, node });
    return;
  }
  if (depth <= 0 || node.type !== 'Object') return;
  for (const child of jsonTree.children(save, node)) {
    collectFromContainer(save, child, `${prefix}.${child.key}`, depth - 1, out, limit);
    if (out.length >= limit) return;
  }
}

function namedVariables(save: TyranoSave): NamedVariable[] {
  const result: NamedVariable[] = [];
  const roots = jsonTree.roots(save);
  const byKey = new Map(roots.map((n) => [n.key, n]));

  // Direct single-save shape: { stat: { f, sf } }
  const statNode = byKey.get('stat');
  if (statNode && statNode.type === 'Object') {
    for (const child of jsonTree.children(save, statNode)) {
      if (child.key === 'f' || child.key === 'sf') {
        collectFromContainer(save, child, child.key, 3, result);
      }
    }
  }

  // Slot array shape: { data: [ { stat: { f, sf } }, ... ] }
  const dataNode = byKey.get('data');
  if (dataNode && dataNode.type === 'Array') {
    const slots = jsonTree.children(save, dataNode);
    slots.forEach((slot, idx) => {
      if (slot.type !== 'Object') return;
      const prefixBase = slots.length === 1 ? '' : `slot${idx}.`;
      for (const prop of jsonTree.children(save, slot)) {
        if (prop.key !== 'stat' || prop.type !== 'Object') continue;
        for (const sub of jsonTree.children(save, prop)) {
          if (sub.key === 'f' || sub.key === 'sf') {
            collectFromContainer(save, sub, `${prefixBase}${sub.key}`, 3, result);
          }
        }
      }
    });
  }

  // Global system variables: { global: { sf } } or top-level { sf }
  const globalNode = byKey.get('global');
  if (globalNode && globalNode.type === 'Object') {
    for (const child of jsonTree.children(save, globalNode)) {
      if (child.key === 'sf') collectFromContainer(save, child, 'global.sf', 3, result);
    }
  }
  const topSf = byKey.get('sf');
  if (topSf && topSf.type === 'Object') {
    collectFromContainer(save, topSf, 'sf', 3, result);
  }

  return result;
}

function getTyranoSummary(save: TyranoSave): SaveInfo | null {
  try {
    const root = JSON.parse(save.doc.text) as Record<string, unknown>;
    const slot =
      Array.isArray(root.data) && isRecord(root.data[0]) ? root.data[0] : root;
    const fields: SaveInfoField[] = [];
    const title = typeof slot.title === 'string' && slot.title.trim() ? slot.title.trim() : undefined;
    if (typeof slot.save_date === 'string' && slot.save_date) {
      fields.push({ label: '存档时间', value: slot.save_date });
    }
    const stat = isRecord(slot.stat) ? slot.stat : undefined;
    if (stat && typeof stat.current_scenario === 'string' && stat.current_scenario) {
      fields.push({ label: '剧本文件', value: stat.current_scenario });
    }
    if (save.tyranoEncoding === 'url') {
      fields.push({ label: '编码', value: 'URL 编码 JSON' });
    } else if (save.tyranoEncoding === 'base64') {
      fields.push({ label: '编码', value: 'Base64 JSON' });
    }
    const imgSrc =
      typeof slot.img_data === 'string' && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(slot.img_data)
        ? slot.img_data
        : undefined;
    if (!title && fields.length === 0 && !imgSrc) return null;
    return {
      title,
      fields,
      image: imgSrc ? { src: imgSrc, alt: '存档缩略图' } : undefined,
    };
  } catch {
    return null;
  }
}

export function tyranoGameName(filePath: string): string | null {
  const parts = pathSegments(filePath);
  if (parts.length >= 2) return jsonGameName(filePath);
  return fileNameFromPath(filePath).replace(/\.sav$/i, '') || null;
}

const unsupported = (): never => {
  throw new Error('TyranoScript 存档不支持这项操作');
};

const tyranoEditor: SaveEditor<TyranoSave> = {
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

export const tyranoFormat: SaveFormat<TyranoSave> = {
  id: 'tyrano',
  label: 'TyranoScript / TyranoBuilder',
  hint: '常见于同人视觉小说，存档通常为 .sav（URL 编码或纯 JSON）。',
  extensions: TYRANO_EXTENSIONS,
  matches: (filePath) => hasExtension(filePath, TYRANO_EXTENSIONS),
  sniff: isTyranoSaveBytes,
  pages: ['Variables', 'Advanced'],

  async read(filePath) {
    const bytes = await readBinary(filePath);
    return { data: parseTyranoBytes(bytes) };
  },

  async write(filePath, { data }) {
    await writeBinary(filePath, serializeTyranoBytes(data));
  },

  async roundTripCheck(loaded) {
    try {
      const checkSave: TyranoSave = { ...loaded.data, rawBytes: undefined };
      const encoded = serializeTyranoBytes(checkSave);
      const reparsed = parseTyranoBytes(encoded);
      parseDoc(reparsed.doc.text);
      return null;
    } catch (error) {
      return `往返校验失败：${error instanceof Error ? error.message : String(error)}`;
    }
  },

  loadDatabase: async () => ({ database: { items: null, weapons: null, armors: null, system: null }, warnings: [] }),
  gameName: tyranoGameName,
  editor: tyranoEditor,
  tree: jsonTree as SaveFormat<TyranoSave>['tree'],
  sameData: (a, b) => sameJsonData(a, b),
  namedVariables,
  summary: (save) => getTyranoSummary(save),
};
