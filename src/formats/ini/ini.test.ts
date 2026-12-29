import { describe, expect, it } from 'vitest';
import { iniFormat, serializeIniText } from './index';
import { looksLikeIniText, parseIniDoc } from './parser';

const SAMPLE_INI = `; GameMaker / Godot ConfigFile sample\r\n[player]\r\ngold=1250\r\nname="Alice"\r\nalive=true\r\npos=Vector2(10, 20)\r\n\r\n[progress]\r\nchapter=3\r\n`;

describe('ini / godot configfile format', () => {
  it('detects INI text and round-trips byte-for-byte including CRLF', () => {
    expect(looksLikeIniText(SAMPLE_INI)).toBe(true);
    expect(looksLikeIniText('{"gold":1}')).toBe(false);

    const doc = parseIniDoc(SAMPLE_INI);
    const save = { doc, loaded: doc, rawText: SAMPLE_INI };
    expect(serializeIniText(save)).toBe(SAMPLE_INI);

    const vars = iniFormat.namedVariables!(save);
    expect(vars.map((v) => v.name)).toEqual([
      'player.gold',
      'player.name',
      'player.alive',
      'player.pos',
      'progress.chapter',
    ]);

    const gold = vars.find((v) => v.name === 'player.gold')!;
    const edited = iniFormat.tree.setValue(save, gold.node, 9999);
    const out = serializeIniText(edited);
    expect(out).toContain('gold=9999\r\n');
    expect(out).toContain('name="Alice"\r\n');
    expect(out).toContain('pos=Vector2(10, 20)\r\n');
    expect(out).toContain('; GameMaker / Godot ConfigFile sample\r\n');
  });

  it('edits string and boolean values preserving quote style', () => {
    const doc = parseIniDoc(SAMPLE_INI);
    const save = { doc, loaded: doc };
    const vars = iniFormat.namedVariables!(save);
    const name = vars.find((v) => v.name === 'player.name')!;
    const alive = vars.find((v) => v.name === 'player.alive')!;
    let next = iniFormat.tree.setValue(save, name.node, 'Bob "Pro"');
    next = iniFormat.tree.setValue(next, alive.node, false);
    const out = serializeIniText(next);
    expect(out).toContain('name="Bob \\"Pro\\""\r\n');
    expect(out).toContain('alive=false\r\n');
  });
});
