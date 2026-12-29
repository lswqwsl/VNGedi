import LZString from 'lz-string';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  decodeUrlText,
  encodeUrlText,
  hexToBytes,
  looksHex,
  looksUrlEncodedJson,
  tryDecodeUtf8,
} from '../formats/codecs';
import { isSugarCubeSave } from '../formats/sugarcube/save';

export type SaveCodeEncoding = 'plain' | 'url' | 'base64' | 'hex' | 'sugarcube-lz';

export interface DecodedSaveCode {
  encoding: SaveCodeEncoding;
  jsonText: string;
  /** Original raw Base64 LZString text when `isSugarCube` is true (required by `parseSugarCubeSave`). */
  rawSugarCubeText?: string;
  isSugarCube: boolean;
}

const isJsonObjectText = (text: string): boolean => {
  const t = text.replace(/^\uFEFF/, '').trim();
  if (t[0] !== '{' && t[0] !== '[') return false;
  try {
    const parsed = JSON.parse(t);
    return parsed !== null && typeof parsed === 'object';
  } catch {
    return false;
  }
};

/**
 * Decodes a pasted save code string (plain JSON, URL-encoded JSON, SugarCube
 * LZString-Base64 save string, raw Base64 JSON, or Hex JSON).
 */
export function decodeSaveCode(rawInput: string): DecodedSaveCode {
  const input = rawInput.trim();
  if (!input) throw new Error('请先粘贴存档码文本。');

  // 1. Plain JSON
  if (isJsonObjectText(input)) {
    return { encoding: 'plain', jsonText: input, isSugarCube: false };
  }

  // 2. URL-encoded JSON (e.g. TyranoScript)
  if (looksUrlEncodedJson(input)) {
    const decoded = decodeUrlText(input);
    if (decoded && isJsonObjectText(decoded)) {
      return { encoding: 'url', jsonText: decoded, isSugarCube: false };
    }
  }

  // 3. SugarCube / LZString Base64 save code
  const compact = input.replace(/\s+/g, '');
  const lzDecoded = LZString.decompressFromBase64(compact);
  if (lzDecoded && isJsonObjectText(lzDecoded)) {
    const sugarCube = isSugarCubeSave(new TextEncoder().encode(compact));
    return {
      encoding: 'sugarcube-lz',
      jsonText: lzDecoded,
      rawSugarCubeText: sugarCube ? compact : undefined,
      isSugarCube: sugarCube,
    };
  }

  // 4. Standard Base64 JSON
  const b64Bytes = base64ToBytes(input);
  if (b64Bytes) {
    const text = tryDecodeUtf8(b64Bytes);
    if (text && isJsonObjectText(text)) {
      return { encoding: 'base64', jsonText: text, isSugarCube: false };
    }
  }

  // 5. Hex JSON
  if (looksHex(input)) {
    const hexBytes = hexToBytes(input);
    if (hexBytes) {
      const text = tryDecodeUtf8(hexBytes);
      if (text && isJsonObjectText(text)) {
        return { encoding: 'hex', jsonText: text, isSugarCube: false };
      }
    }
  }

  throw new Error('无法识别该存档码格式（支持 JSON、URL 编码、SugarCube LZString、Base64、Hex）。');
}

export function encodeSaveCode(jsonText: string, encoding: SaveCodeEncoding): string {
  switch (encoding) {
    case 'plain':
      return jsonText;
    case 'url':
      return encodeUrlText(jsonText);
    case 'base64':
      return bytesToBase64(new TextEncoder().encode(jsonText));
    case 'hex':
      return bytesToHex(new TextEncoder().encode(jsonText));
    case 'sugarcube-lz':
      return LZString.compressToBase64(jsonText);
  }
}

export const SAVE_CODE_LABELS: Record<SaveCodeEncoding, string> = {
  plain: '纯 JSON',
  url: 'URL 编码 JSON',
  base64: 'Base64 JSON',
  hex: 'Hex JSON',
  'sugarcube-lz': 'SugarCube LZString',
};
