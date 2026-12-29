import { readBinary, writeBinary } from '../../utils/fileUtils';
import { fileNameFromPath, hasExtension, pathSegments } from '../../utils/path';
import { tryDecodeUtf8 } from '../codecs';
import { jsonGameName } from '../json';
import { NamedVariable, SaveEditor, SaveFormat, SaveTree, TreeNode, TreeValue } from '../types';
import { formatTjsString, nodeAtTjsPath, parseTjsDoc, replaceTjsSpan, sameTjsNode, TjsDoc, TjsNode } from './parser';

export const KIRIKIRI_EXTENSIONS = ['ksd'] as const;

export type KiriKiriMode =
  | 'plain-utf8'
  | 'plain-utf16le'
  | 'mode0'
  | 'mode1'
  | 'mode2-raw'
  | 'mode2-sized';

export interface KiriKiriSave {
  doc: TjsDoc;
  loaded: TjsDoc;
  mode: KiriKiriMode;
  bom: boolean;
  /** Original raw bytes returned verbatim when nothing was modified. */
  rawBytes?: Uint8Array;
}

const isMagic = (bytes: Uint8Array): boolean =>
  bytes.length >= 5 && bytes[0] === 0xfe && bytes[1] === 0xfe && bytes[3] === 0xff && bytes[4] === 0xfe;

const isZlibHeader = (b0: number, b1: number): boolean =>
  (b0 & 0x0f) === 8 && (b0 >> 4) <= 7 && ((b0 << 8) | b1) % 31 === 0;

function decodeUtf16Le(bytes: Uint8Array): { text: string; bom: boolean } {
  const bom = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe;
  const slice = bom ? bytes.subarray(2) : bytes;
  const text = new TextDecoder('utf-16le').decode(slice);
  return { text, bom };
}

function encodeUtf16Le(text: string, bom: boolean): Uint8Array {
  const out = new Uint8Array((bom ? 2 : 0) + text.length * 2);
  let off = 0;
  if (bom) {
    out[0] = 0xff;
    out[1] = 0xfe;
    off = 2;
  }
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[off++] = code & 0xff;
    out[off++] = (code >> 8) & 0xff;
  }
  return out;
}

function scrambleMode0(payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(payload.length);
  for (let i = 0; i + 1 < payload.length; i += 2) {
    let c = payload[i] | (payload[i + 1] << 8);
    if (c >= 0x20) {
      c = (c ^ (((c & 0xfe) << 8) ^ 1)) & 0xffff;
    }
    out[i] = c & 0xff;
    out[i + 1] = (c >> 8) & 0xff;
  }
  if (payload.length % 2 === 1) out[payload.length - 1] = payload[payload.length - 1];
  return out;
}

function scrambleMode1(payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(payload.length);
  for (let i = 0; i + 1 < payload.length; i += 2) {
    let c = payload[i] | (payload[i + 1] << 8);
    c = ((c & 0xaaaa) >> 1) | ((c & 0x5555) << 1);
    out[i] = c & 0xff;
    out[i + 1] = (c >> 8) & 0xff;
  }
  if (payload.length % 2 === 1) out[payload.length - 1] = payload[payload.length - 1];
  return out;
}

async function pipeStream(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export function isKiriKiriSaveBytes(bytes: Uint8Array): boolean {
  if (isMagic(bytes) && (bytes[2] === 0 || bytes[2] === 1 || bytes[2] === 2)) return true;
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    const text = decodeUtf16Le(bytes).text.trimStart();
    // Avoid hijacking UTF-16LE INI files (`[section]\nkey=val`) or JSON arrays (`[{"a":1}]`).
    return text.startsWith('(const)') || text.startsWith('%[');
  }
  const utf8 = tryDecodeUtf8(bytes);
  if (utf8 !== null) {
    const trimmed = utf8.replace(/^\uFEFF/, '').trimStart();
    return trimmed.startsWith('(const) %[') || trimmed.startsWith('(const)%[') || trimmed.startsWith('%[');
  }
  return false;
}

export async function parseKiriKiriBytes(bytes: Uint8Array): Promise<KiriKiriSave> {
  let mode: KiriKiriMode = 'plain-utf8';
  let bom = false;
  let text: string;

  if (isMagic(bytes)) {
    const m = bytes[2];
    const body = bytes.subarray(5);
    if (m === 0) {
      mode = 'mode0';
      const decoded = decodeUtf16Le(scrambleMode0(body));
      text = decoded.text;
      bom = decoded.bom;
    } else if (m === 1) {
      mode = 'mode1';
      const decoded = decodeUtf16Le(scrambleMode1(body));
      text = decoded.text;
      bom = decoded.bom;
    } else if (m === 2) {
      let zlibBytes: Uint8Array;
      if (body.length >= 2 && isZlibHeader(body[0], body[1])) {
        mode = 'mode2-raw';
        zlibBytes = body;
      } else if (body.length >= 18 && isZlibHeader(body[16], body[17])) {
        mode = 'mode2-sized';
        zlibBytes = body.subarray(16);
      } else {
        throw new Error('不支持的 KiriKiri Mode 2 压缩头格式。');
      }
      const inflated = await pipeStream(zlibBytes, new DecompressionStream('deflate'));
      const decoded = decodeUtf16Le(inflated);
      text = decoded.text;
      bom = decoded.bom;
    } else {
      throw new Error(`不支持的 KiriKiri 混淆模式：${m}`);
    }
  } else if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    mode = 'plain-utf16le';
    const decoded = decodeUtf16Le(bytes);
    text = decoded.text;
    bom = decoded.bom;
  } else {
    const utf8 = tryDecodeUtf8(bytes);
    if (utf8 === null) throw new Error('无法解码 KiriKiri 存档文本（既非 UTF-16LE 也非 UTF-8）。');
    mode = 'plain-utf8';
    bom = utf8.startsWith('\uFEFF');
    text = bom ? utf8.slice(1) : utf8;
  }

  const doc = parseTjsDoc(text);
  return { doc, loaded: doc, mode, bom, rawBytes: bytes };
}

export async function serializeKiriKiriBytes(save: KiriKiriSave): Promise<Uint8Array> {
  if (save.doc.text === save.loaded.text && save.rawBytes) return save.rawBytes;
  if (save.mode === 'plain-utf8') {
    return new TextEncoder().encode((save.bom ? '\uFEFF' : '') + save.doc.text);
  }
  const utf16 = encodeUtf16Le(save.doc.text, save.bom);
  if (save.mode === 'plain-utf16le') return utf16;

  if (save.mode === 'mode0') {
    const scrambled = scrambleMode0(utf16);
    const out = new Uint8Array(5 + scrambled.length);
    out.set([0xfe, 0xfe, 0x00, 0xff, 0xfe]);
    out.set(scrambled, 5);
    return out;
  }
  if (save.mode === 'mode1') {
    const scrambled = scrambleMode1(utf16);
    const out = new Uint8Array(5 + scrambled.length);
    out.set([0xfe, 0xfe, 0x01, 0xff, 0xfe]);
    out.set(scrambled, 5);
    return out;
  }

  const compressed = await pipeStream(utf16, new CompressionStream('deflate'));
  if (save.mode === 'mode2-sized') {
    const out = new Uint8Array(21 + compressed.length);
    out.set([0xfe, 0xfe, 0x02, 0xff, 0xfe]);
    const view = new DataView(out.buffer);
    view.setBigUint64(5, BigInt(compressed.length), true);
    view.setBigUint64(13, BigInt(utf16.length), true);
    out.set(compressed, 21);
    return out;
  }
  const out = new Uint8Array(5 + compressed.length);
  out.set([0xfe, 0xfe, 0x02, 0xff, 0xfe]);
  out.set(compressed, 5);
  return out;
}

type TjsRef = (string | number)[];
const escapeSegment = (seg: string | number) => String(seg).replace(/~/g, '~0').replace(/\//g, '~1');

function toTreeNode(node: TjsNode, key: string, path: TjsRef): TreeNode {
  const id = path.length === 0 ? '/' : path.map(escapeSegment).join('/');
  switch (node.k) {
    case 'dict':
      return {
        id,
        key,
        type: 'Dict',
        summary: `Dict(${node.entries.length})`,
        hasChildren: node.entries.length > 0,
        ref: path,
      };
    case 'array':
      return {
        id,
        key,
        type: 'Array',
        summary: `Array(${node.items.length})`,
        hasChildren: node.items.length > 0,
        ref: path,
      };
    case 'number':
      return {
        id,
        key,
        type: node.integer ? 'Integer' : 'Float',
        value: node.value,
        editable: 'number',
        integer: node.integer,
        hasChildren: false,
        ref: path,
      };
    case 'string':
      return {
        id,
        key,
        type: 'String',
        value: node.value,
        editable: 'string',
        hasChildren: false,
        ref: path,
      };
    case 'boolean':
      return {
        id,
        key,
        type: 'Boolean',
        value: node.value,
        editable: 'boolean',
        hasChildren: false,
        ref: path,
      };
    case 'void':
      return {
        id,
        key,
        type: 'Void',
        value: null,
        hasChildren: false,
        ref: path,
      };
    case 'other':
      return {
        id,
        key,
        type: 'Expression',
        summary: node.raw,
        hasChildren: false,
        ref: path,
      };
  }
}

export const kirikiriTree: SaveTree<KiriKiriSave> = {
  roots(save) {
    const root = save.doc.root;
    if (root.k === 'dict') return root.entries.map((e) => toTreeNode(e.value, e.key, [e.key]));
    if (root.k === 'array') return root.items.map((item, i) => toTreeNode(item, String(i), [i]));
    return [toTreeNode(root, 'root', [])];
  },

  children(save, node) {
    const target = nodeAtTjsPath(save.doc.root, node.ref as TjsRef);
    if (!target) return [];
    const base = node.ref as TjsRef;
    if (target.k === 'dict') return target.entries.map((e) => toTreeNode(e.value, e.key, [...base, e.key]));
    if (target.k === 'array') return target.items.map((item, i) => toTreeNode(item, String(i), [...base, i]));
    return [];
  },

  valueOf(save, node) {
    const target = nodeAtTjsPath(save.doc.root, node.ref as TjsRef);
    if (!target) return undefined;
    if (target.k === 'number' || target.k === 'string' || target.k === 'boolean') return target.value;
    if (target.k === 'void') return null;
    return undefined;
  },

  setValue(save, node, value: TreeValue) {
    const path = node.ref as TjsRef;
    const target = nodeAtTjsPath(save.doc.root, path);
    if (!target) throw new Error('找不到目标字段');
    let replacement: string;
    if (target.k === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('必须是有效数字');
      if (target.integer && !Number.isSafeInteger(value)) throw new Error('必须是安全整数');
      replacement = target.integer ? String(Math.trunc(value)) : String(value);
    } else if (target.k === 'string') {
      if (typeof value !== 'string') throw new Error('必须是文本');
      replacement = formatTjsString(value, target.quote);
    } else if (target.k === 'boolean') {
      if (typeof value !== 'boolean') throw new Error('必须是布尔值');
      replacement = value ? 'true' : 'false';
    } else {
      throw new Error('该类型暂不支持直接修改');
    }
    return {
      ...save,
      doc: replaceTjsSpan(save.doc, target.start, target.end, replacement),
    };
  },
};

function namedVariables(save: KiriKiriSave): NamedVariable[] {
  const result: NamedVariable[] = [];
  const walk = (node: TreeNode, prefix: string, depth: number) => {
    if (result.length >= 300) return;
    if (!node.hasChildren && node.editable !== undefined) {
      result.push({ name: prefix, node });
      return;
    }
    if (depth <= 0 || node.type !== 'Dict') return;
    for (const child of kirikiriTree.children(save, node)) {
      walk(child, `${prefix}.${child.key}`, depth - 1);
      if (result.length >= 300) return;
    }
  };
  for (const root of kirikiriTree.roots(save)) {
    walk(root, root.key, 2);
  }
  return result;
}

const unsupported = (): never => {
  throw new Error('KiriKiri 存档不支持这项操作');
};

const kirikiriEditor: SaveEditor<KiriKiriSave> = {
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

export function kirikiriGameName(filePath: string): string | null {
  const parts = pathSegments(filePath);
  if (parts.length >= 2) return jsonGameName(filePath);
  return fileNameFromPath(filePath).replace(/\.ksd$/i, '') || null;
}

export const kirikiriFormat: SaveFormat<KiriKiriSave> = {
  id: 'kirikiri',
  label: '吉里吉里 / KiriKiri Z / KAG',
  hint: '日系视觉小说常见引擎，存档通常在 savedata/ 目录下的 .ksd 文件。',
  extensions: KIRIKIRI_EXTENSIONS,
  matches: (filePath) => hasExtension(filePath, KIRIKIRI_EXTENSIONS),
  sniff: isKiriKiriSaveBytes,
  pages: ['Variables', 'Advanced'],

  async read(filePath) {
    return { data: await parseKiriKiriBytes(await readBinary(filePath)) };
  },

  async write(filePath, { data }) {
    await writeBinary(filePath, await serializeKiriKiriBytes(data));
  },

  async roundTripCheck(loaded) {
    try {
      const encoded = await serializeKiriKiriBytes({ ...loaded.data, rawBytes: undefined });
      const reparsed = await parseKiriKiriBytes(encoded);
      if (reparsed.doc.text !== loaded.data.doc.text && !sameTjsNode(reparsed.doc.root, loaded.data.doc.root)) {
        return 'KiriKiri 重编码内容与原文件不一致，已保护原存档。';
      }
      return null;
    } catch (error) {
      return `往返校验失败：${error instanceof Error ? error.message : String(error)}`;
    }
  },

  loadDatabase: async () => ({ database: { items: null, weapons: null, armors: null, system: null }, warnings: [] }),
  gameName: kirikiriGameName,
  editor: kirikiriEditor,
  tree: kirikiriTree,
  sameData: (a, b) => a.doc.text === b.doc.text || sameTjsNode(a.doc.root, b.doc.root),
  namedVariables,
};
