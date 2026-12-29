import { describe, expect, it } from 'vitest';
import { isKiriKiriSaveBytes, kirikiriFormat, parseKiriKiriBytes, serializeKiriKiriBytes } from './index';

const SAMPLE_TJS = `(const) %[
 "f" => (const) %[
  "gold" => 1500,
  "heroine" => "亚丝娜",
  "cleared" => false,
  "flags" => (const) [ 1, 2, 3 ]
 ],
 "sf" => (const) %[
  "cg_01" => true
 ]
]`;

function encodeUtf16LeWithBom(text: string): Uint8Array {
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    out[2 + i * 2] = c & 0xff;
    out[2 + i * 2 + 1] = (c >> 8) & 0xff;
  }
  return out;
}

describe('kirikiri format', () => {
  it('round-trips UTF-16LE plaintext .ksd byte-for-byte and supports edits', async () => {
    const bytes = encodeUtf16LeWithBom(SAMPLE_TJS);
    expect(isKiriKiriSaveBytes(bytes)).toBe(true);

    const parsed = await parseKiriKiriBytes(bytes);
    expect(parsed.mode).toBe('plain-utf16le');
    expect(await serializeKiriKiriBytes(parsed)).toEqual(bytes);

    const vars = kirikiriFormat.namedVariables!(parsed);
    expect(vars.map((v) => v.name)).toContain('f.gold');
    expect(vars.map((v) => v.name)).toContain('f.heroine');

    const gold = vars.find((v) => v.name === 'f.gold')!;
    const edited = kirikiriFormat.tree.setValue(parsed, gold.node, 99999);
    const out = await serializeKiriKiriBytes(edited);
    const reparsed = await parseKiriKiriBytes(out);
    const goldAfter = kirikiriFormat.namedVariables!(reparsed).find((v) => v.name === 'f.gold')!;
    expect(kirikiriFormat.tree.valueOf(reparsed, goldAfter.node)).toBe(99999);
  });

  it('round-trips Mode 1 bit-scrambled .ksd', async () => {
    const utf16 = encodeUtf16LeWithBom(SAMPLE_TJS);
    const scrambled = new Uint8Array(utf16.length);
    for (let i = 0; i + 1 < utf16.length; i += 2) {
      let c = utf16[i] | (utf16[i + 1] << 8);
      c = ((c & 0xaaaa) >> 1) | ((c & 0x5555) << 1);
      scrambled[i] = c & 0xff;
      scrambled[i + 1] = (c >> 8) & 0xff;
    }
    const file = new Uint8Array(5 + scrambled.length);
    file.set([0xfe, 0xfe, 0x01, 0xff, 0xfe]);
    file.set(scrambled, 5);

    expect(isKiriKiriSaveBytes(file)).toBe(true);
    const parsed = await parseKiriKiriBytes(file);
    expect(parsed.mode).toBe('mode1');
    expect(await serializeKiriKiriBytes(parsed)).toEqual(file);

    const cleared = kirikiriFormat.namedVariables!(parsed).find((v) => v.name === 'f.cleared')!;
    const edited = kirikiriFormat.tree.setValue(parsed, cleared.node, true);
    const rewritten = await serializeKiriKiriBytes(edited);
    expect(rewritten.slice(0, 5)).toEqual(new Uint8Array([0xfe, 0xfe, 0x01, 0xff, 0xfe]));
    const reparsed = await parseKiriKiriBytes(rewritten);
    const clearedAfter = kirikiriFormat.namedVariables!(reparsed).find((v) => v.name === 'f.cleared')!;
    expect(kirikiriFormat.tree.valueOf(reparsed, clearedAfter.node)).toBe(true);
  });

  it('round-trips Mode 2 zlib-compressed (raw and sized header) .ksd', async () => {
    const utf16 = encodeUtf16LeWithBom(SAMPLE_TJS);
    const stream = new Blob([utf16 as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());

    // Raw header variant
    const rawFile = new Uint8Array(5 + compressed.length);
    rawFile.set([0xfe, 0xfe, 0x02, 0xff, 0xfe]);
    rawFile.set(compressed, 5);
    const p1 = await parseKiriKiriBytes(rawFile);
    expect(p1.mode).toBe('mode2-raw');
    expect(await serializeKiriKiriBytes(p1)).toEqual(rawFile);

    // Sized header variant
    const sizedFile = new Uint8Array(21 + compressed.length);
    sizedFile.set([0xfe, 0xfe, 0x02, 0xff, 0xfe]);
    const view = new DataView(sizedFile.buffer);
    view.setBigUint64(5, BigInt(compressed.length), true);
    view.setBigUint64(13, BigInt(utf16.length), true);
    sizedFile.set(compressed, 21);
    const p2 = await parseKiriKiriBytes(sizedFile);
    expect(p2.mode).toBe('mode2-sized');
    expect(await serializeKiriKiriBytes(p2)).toEqual(sizedFile);
  });
});
