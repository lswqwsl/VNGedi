import { describe, expect, it } from 'vitest';
import { isTyranoSaveBytes, parseTyranoBytes, serializeTyranoBytes, tyranoFormat } from './index';
import { encodeUrlText } from '../codecs';

const SAMPLE_OBJ = {
  data: [
    {
      title: '第一章 夜晚',
      save_date: '2026-12-29 18:00:00',
      stat: {
        current_scenario: 'scene1.ks',
        f: { gold: 500, affection: 12, cleared: false },
        sf: { cg_01: true },
      },
    },
  ],
  global: {
    sf: { ending_1: false },
  },
};

describe('tyrano format', () => {
  it('sniffs and round-trips URL-encoded .sav byte-for-byte', () => {
    const rawText = encodeUrlText(JSON.stringify(SAMPLE_OBJ));
    const bytes = new TextEncoder().encode(rawText);
    expect(isTyranoSaveBytes(bytes)).toBe(true);

    const parsed = parseTyranoBytes(bytes);
    expect(parsed.tyranoEncoding).toBe('url');
    expect(serializeTyranoBytes(parsed)).toEqual(bytes);

    const vars = tyranoFormat.namedVariables!(parsed);
    expect(vars.map((v) => v.name)).toEqual([
      'f.gold',
      'f.affection',
      'f.cleared',
      'sf.cg_01',
      'global.sf.ending_1',
    ]);

    const goldVar = vars.find((v) => v.name === 'f.gold')!;
    const edited = tyranoFormat.tree.setValue(parsed, goldVar.node, 9999);
    const out = serializeTyranoBytes(edited);
    const reparsed = parseTyranoBytes(out);
    const after = JSON.parse(reparsed.doc.text);
    expect(after.data[0].stat.f.gold).toBe(9999);
    expect(after.data[0].stat.f.affection).toBe(12);
    expect(reparsed.tyranoEncoding).toBe('url');
  });

  it('supports plain JSON and summary extraction', () => {
    const bytes = new TextEncoder().encode(JSON.stringify(SAMPLE_OBJ, null, 2));
    expect(isTyranoSaveBytes(bytes)).toBe(true);
    const parsed = parseTyranoBytes(bytes);
    expect(serializeTyranoBytes(parsed)).toEqual(bytes);

    const info = tyranoFormat.summary!(parsed);
    expect(info?.title).toBe('第一章 夜晚');
    expect(info?.fields.some((f) => f.value === 'scene1.ks')).toBe(true);
  });

  it('rejects unrelated binary files during sniffing', () => {
    expect(isTyranoSaveBytes(new Uint8Array([0x00, 0x01, 0x02, 0x03]))).toBe(false);
    expect(isTyranoSaveBytes(new TextEncoder().encode('{"hello":"world"}'))).toBe(false);
  });
});
