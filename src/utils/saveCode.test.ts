import LZString from 'lz-string';
import { describe, expect, it } from 'vitest';
import { decodeSaveCode, encodeSaveCode } from './saveCode';

describe('saveCode', () => {
  const sample = JSON.stringify({ state: { history: [{ variables: { gold: 100 } }], index: 0 } });

  it('round-trips plain JSON', () => {
    const decoded = decodeSaveCode(sample);
    expect(decoded.encoding).toBe('plain');
    expect(decoded.isSugarCube).toBe(false);
    expect(encodeSaveCode(decoded.jsonText, decoded.encoding)).toBe(sample);
  });

  it('round-trips URL-encoded JSON', () => {
    const code = encodeURIComponent(sample);
    const decoded = decodeSaveCode(code);
    expect(decoded.encoding).toBe('url');
    expect(encodeSaveCode(decoded.jsonText, decoded.encoding)).toBe(code);
  });

  it('round-trips SugarCube LZString Base64', () => {
    const sc = JSON.stringify({
      id: 'demo',
      state: { history: [{ title: 'Start', variables: { gold: 100 } }], index: 0 },
    });
    const code = LZString.compressToBase64(sc);
    const decoded = decodeSaveCode(code);
    expect(decoded.encoding).toBe('sugarcube-lz');
    expect(decoded.isSugarCube).toBe(true);
    expect(decoded.rawSugarCubeText).toBe(code);
    expect(encodeSaveCode(decoded.jsonText, decoded.encoding)).toBe(code);
  });

  it('round-trips Base64 JSON', () => {
    const raw = JSON.stringify({ gold: 42, hp: 99 });
    const code = btoa(raw);
    const decoded = decodeSaveCode(code);
    expect(decoded.encoding).toBe('base64');
    expect(decoded.isSugarCube).toBe(false);
    expect(encodeSaveCode(decoded.jsonText, decoded.encoding)).toBe(code);
  });

  it('round-trips Hex JSON', () => {
    const raw = '{"gold":7}';
    const code = Array.from(new TextEncoder().encode(raw))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const decoded = decodeSaveCode(code);
    expect(decoded.encoding).toBe('hex');
    expect(encodeSaveCode(decoded.jsonText, decoded.encoding)).toBe(code);
  });
});
