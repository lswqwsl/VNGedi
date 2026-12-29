import { describe, expect, it } from 'vitest';
import {
  applyXorByte,
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  decodeUrlText,
  detectXorJson,
  encodeUrlText,
  hexToBytes,
  looksHex,
  looksUrlEncodedJson,
} from './codecs';

describe('codecs', () => {
  it('detects and round-trips URL-encoded JSON', () => {
    const raw = JSON.stringify({ f: { gold: 500, name: 'alice' } });
    const encoded = encodeUrlText(raw);
    expect(looksUrlEncodedJson(encoded)).toBe(true);
    expect(looksUrlEncodedJson(raw)).toBe(false);
    expect(decodeUrlText(encoded)).toBe(raw);
  });

  it('round-trips Base64 including URL-safe input', () => {
    const input = new Uint8Array([0, 1, 250, 251, 255, 62, 63]);
    const b64 = bytesToBase64(input);
    expect(base64ToBytes(b64)).toEqual(input);
    const urlSafe = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(base64ToBytes(urlSafe)).toEqual(input);
  });

  it('round-trips Hex', () => {
    const input = new Uint8Array([0x0a, 0x1b, 0xff, 0x00]);
    expect(looksHex(bytesToHex(input))).toBe(true);
    expect(looksHex('zz11')).toBe(false);
    expect(hexToBytes(bytesToHex(input, true))).toEqual(input);
  });

  it('auto-detects single-byte XOR encoded JSON', () => {
    const plain = JSON.stringify({ gold: 123, ok: true });
    const plainBytes = new TextEncoder().encode(plain);
    const xored = applyXorByte(plainBytes, 0x5a);
    const detected = detectXorJson(xored);
    expect(detected).not.toBeNull();
    expect(detected!.key).toBe(0x5a);
    expect(detected!.text).toBe(plain);
  });

  it('does not falsely match plain JSON or random binary as XOR JSON', () => {
    const plainBytes = new TextEncoder().encode('{"gold":1}');
    expect(detectXorJson(plainBytes)).toBeNull();
    const random = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x12, 0x34]);
    expect(detectXorJson(random)).toBeNull();
  });
});
