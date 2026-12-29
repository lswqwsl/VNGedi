/**
 * Universal reversible text/binary codecs for game saves (URL encoding,
 * Base64, Hex, single-byte XOR).
 *
 * Used by formats that wrap JSON or text payloads (TyranoScript .sav,
 * SaveCode clipboard import, obfuscated Unity/indie JSON saves).
 */

const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function tryDecodeUtf8(bytes: Uint8Array): string | null {
  try {
    return utf8Decoder.decode(bytes);
  } catch {
    return null;
  }
}

/** True when `text` looks like percent-encoded JSON (e.g. TyranoScript `.sav`). */
export function looksUrlEncodedJson(text: string): boolean {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  return /^(%7B|%5B)/i.test(trimmed);
}

/** Decodes percent-encoded strings, including legacy JS `escape()` `%uXXXX` sequences. */
export function decodeUrlText(text: string): string | null {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  try {
    return decodeURIComponent(cleaned);
  } catch {
    try {
      const normalized = cleaned.replace(/%u([0-9a-fA-F]{4})/g, (_, hex) =>
        String.fromCharCode(parseInt(hex, 16)),
      );
      return decodeURIComponent(normalized);
    } catch {
      return null;
    }
  }
}

export function encodeUrlText(text: string): string {
  return encodeURIComponent(text);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array | null {
  const cleaned = text.replace(/\s+/g, '');
  if (!cleaned) return null;
  // Support standard and URL-safe Base64.
  let standard = cleaned.replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(standard)) return null;
  const rem = standard.length % 4;
  if (rem === 1) return null;
  if (rem > 0) standard += '='.repeat(4 - rem);
  try {
    const raw = atob(standard);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function looksHex(text: string): boolean {
  const cleaned = text.replace(/\s+/g, '');
  return cleaned.length >= 4 && cleaned.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(cleaned);
}

export function hexToBytes(text: string): Uint8Array | null {
  const cleaned = text.replace(/\s+/g, '');
  if (!looksHex(cleaned)) return null;
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array, upper = false): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return upper ? out.toUpperCase() : out;
}

export function applyXorByte(bytes: Uint8Array, key: number): Uint8Array {
  const out = new Uint8Array(bytes.length);
  const k = key & 0xff;
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ k;
  return out;
}

/**
 * Detects a single-byte XOR key (1..255) that turns `bytes` into valid UTF-8
 * JSON object or array text. Only accepts candidates whose first non-whitespace
 * byte is `{` or `[`, the last is `}` or `]`, and the whole decoded text parses
 * cleanly as JSON (preventing false positives on arbitrary binaries).
 */
export function detectXorJson(bytes: Uint8Array): { key: number; text: string } | null {
  // Require enough bytes to avoid 2-byte random binaries colliding with "{}" / "[]".
  if (bytes.length < 8) return null;
  const first = bytes[0];
  const last = bytes[bytes.length - 1];
  const targets = [0x7b /* { */, 0x5b /* [ */, 0xef /* BOM */];
  const tried = new Set<number>();

  for (const target of targets) {
    const key = first ^ target;
    if (key === 0 || tried.has(key)) continue;
    tried.add(key);

    // Quick sanity check on the trailing byte (ignoring typical whitespace XOR).
    const tail = last ^ key;
    if (tail !== 0x7d /* } */ && tail !== 0x5d /* ] */ && tail !== 0x0a && tail !== 0x0d && tail !== 0x20 && tail !== 0x09) {
      continue;
    }

    // Check a short prefix first so large random binaries aren't copied/decoded in full.
    const prefixLen = Math.min(bytes.length, 64);
    const prefixDecoded = tryDecodeUtf8(applyXorByte(bytes.subarray(0, prefixLen), key));
    if (prefixDecoded === null) continue;
    const prefixTrim = prefixDecoded.replace(/^\uFEFF/, '').trimStart();
    if (prefixTrim[0] !== '{' && prefixTrim[0] !== '[') continue;
    // Reject obvious non-JSON control bytes in the prefix.
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(prefixTrim)) continue;

    const decodedBytes = applyXorByte(bytes, key);
    const text = tryDecodeUtf8(decodedBytes);
    if (text === null) continue;
    const trimmed = text.replace(/^\uFEFF/, '').trim();
    if ((trimmed[0] !== '{' || trimmed[trimmed.length - 1] !== '}') && (trimmed[0] !== '[' || trimmed[trimmed.length - 1] !== ']')) {
      continue;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === 'object') {
        return { key, text };
      }
    } catch {
      // Not valid JSON for this key.
    }
  }
  return null;
}

/**
 * Checks whether `bytes` are printable ASCII Base64 that decodes to something
 * passing `predicate`.
 */
export function tryDecodeBase64Text(bytes: Uint8Array): { bytes: Uint8Array; bom: boolean } | null {
  const text = tryDecodeUtf8(bytes);
  if (text === null) return null;
  const bom = text.startsWith('\uFEFF');
  const body = (bom ? text.slice(1) : text).trim();
  if (body.length < 4 || !/^[A-Za-z0-9+/=_-]+$/.test(body.replace(/\s+/g, ''))) return null;
  const decoded = base64ToBytes(body);
  if (!decoded) return null;
  return { bytes: decoded, bom };
}
