import { describe, expect, it } from 'vitest';
import { gvasFormat } from './index';
import { encodeFString, isGvasBytes, parseGvasBytes, serializeGvasBytes } from './parser';

function concat(...parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(len);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function u16(v: number): Uint8Array {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, v, true);
  return b;
}

function i32(v: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, v, true);
  return b;
}

function u32(v: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v, true);
  return b;
}

function f32(v: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, v, true);
  return b;
}

function buildSampleGvas(): Uint8Array {
  const header = concat(
    new TextEncoder().encode('GVAS'),
    i32(3), // SaveGameVersion (UE5)
    i32(522), // UE4Version
    i32(1009), // UE5Version
    u16(5), u16(3), u16(0), u32(12345),
    encodeFString('++UE5+Release-5.3'),
    i32(3), // custom version format
    i32(0), // 0 custom versions
    encodeFString('/Script/TestGame.MySaveGame_C'),
  );
  const goldProp = concat(
    encodeFString('Gold'),
    encodeFString('IntProperty'),
    u32(4), u32(0), new Uint8Array([0]),
    i32(250),
  );
  const nameProp = concat(
    encodeFString('PlayerName'),
    encodeFString('StrProperty'),
    u32(encodeFString('Alice').length), u32(0), new Uint8Array([0]),
    encodeFString('Alice'),
  );
  const flagProp = concat(
    encodeFString('Cleared'),
    encodeFString('BoolProperty'),
    u32(0), u32(0), new Uint8Array([0, 0]),
  );
  const hpProp = concat(
    encodeFString('Health'),
    encodeFString('FloatProperty'),
    u32(4), u32(0), new Uint8Array([0]),
    f32(87.5),
  );
  const innerStruct = concat(
    encodeFString('Chapter'),
    encodeFString('IntProperty'),
    u32(4), u32(0), new Uint8Array([0]),
    i32(2),
    encodeFString('None'),
  );
  const structProp = concat(
    encodeFString('Progress'),
    encodeFString('StructProperty'),
    u32(innerStruct.length), u32(0),
    encodeFString('FProgressData'),
    new Uint8Array(16), // guid
    new Uint8Array([0]), // hasPropertyGuid
    innerStruct,
  );
  return concat(header, goldProp, nameProp, flagProp, hpProp, structProp, encodeFString('None'), new Uint8Array(4));
}

describe('unreal gvas format', () => {
  it('sniffs, round-trips byte-for-byte, and edits properties cleanly', async () => {
    const raw = buildSampleGvas();
    expect(isGvasBytes(raw)).toBe(true);
    expect(isGvasBytes(new Uint8Array([1, 2, 3, 4]))).toBe(false);

    const parsed = parseGvasBytes(raw);
    expect(parsed.header.saveGameVersion).toBe(3);
    expect(parsed.header.saveGameClassName).toBe('/Script/TestGame.MySaveGame_C');
    expect(serializeGvasBytes(parsed)).toEqual(raw);
    // Strict re-serialize check (no rawBytes shortcut)
    expect(serializeGvasBytes({ ...parsed, dirty: true, rawBytes: undefined })).toEqual(raw);
    expect(await gvasFormat.roundTripCheck!({ data: parsed })).toBeNull();

    const vars = gvasFormat.namedVariables!(parsed);
    expect(vars.map((v) => v.name)).toEqual(['Gold', 'PlayerName', 'Cleared', 'Health', 'Progress.Chapter']);

    let next = gvasFormat.tree.setValue(parsed, vars.find((v) => v.name === 'Gold')!.node, 9999);
    next = gvasFormat.tree.setValue(next, vars.find((v) => v.name === 'PlayerName')!.node, '英雄Alice');
    next = gvasFormat.tree.setValue(next, vars.find((v) => v.name === 'Cleared')!.node, true);
    next = gvasFormat.tree.setValue(next, vars.find((v) => v.name === 'Progress.Chapter')!.node, 5);

    const written = serializeGvasBytes(next);
    const reparsed = parseGvasBytes(written);
    const afterVars = gvasFormat.namedVariables!(reparsed);
    expect(gvasFormat.tree.valueOf(reparsed, afterVars.find((v) => v.name === 'Gold')!.node)).toBe(9999);
    expect(gvasFormat.tree.valueOf(reparsed, afterVars.find((v) => v.name === 'PlayerName')!.node)).toBe('英雄Alice');
    expect(gvasFormat.tree.valueOf(reparsed, afterVars.find((v) => v.name === 'Cleared')!.node)).toBe(true);
    expect(gvasFormat.tree.valueOf(reparsed, afterVars.find((v) => v.name === 'Progress.Chapter')!.node)).toBe(5);
  });
});
