import { describe, expect, it } from 'vitest';
import { parsePickle } from '../pickle/model';
import { isRenpyPersistentPath, parseRenpyPersistent, persistentData, renpyPersistentFormat, serializeRenpyPersistent } from './persistent';
import { deflateZlib, inflateZlib, splitSignature } from './zlib';

const encoder = new TextEncoder();

/** Pickle bytes: protocol 2, one op after another. */
function pickle(ops: number[]): Uint8Array {
  return new Uint8Array([0x80, 0x02, ...ops, 0x2e]);
}

const shortText = (text: string): number[] => [0x8c, text.length, ...encoder.encode(text)];
const binInt = (value: number): number[] => [0x4a, value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >>> 24) & 0xff];

/** One value as pickle ops. */
function literal(value: string | number | boolean): number[] {
  if (typeof value === 'string') return shortText(value);
  if (typeof value === 'boolean') return [value ? 0x88 : 0x89];
  return binInt(value);
}

/**
 * What Ren'Py writes: a Persistent object built and then filled from a dict
 * (GLOBAL / EMPTY_TUPLE / REDUCE, then a dict with the values, then BUILD).
 */
function persistentOps(values: Record<string, string | number | boolean>): number[] {
  const ops = [
    0x63, // GLOBAL
    ...encoder.encode('renpy.persistent'),
    0x0a,
    ...encoder.encode('Persistent'),
    0x0a,
    0x29, // EMPTY_TUPLE (the constructor arguments)
    0x52, // REDUCE
    0x7d, // EMPTY_DICT (the instance __dict__)
  ];
  for (const [key, value] of Object.entries(values)) ops.push(...shortText(key), ...literal(value), 0x73); // SETITEM
  ops.push(0x62); // BUILD
  return ops;
}

const zlib = async (raw: Uint8Array) => deflateZlib(raw);

async function sample(values: Record<string, string | number | boolean> = { _seen_images: true, rew_jill_unlocked: true, player_name: 'Aya', money: 42 }) {
  return { original: await zlib(pickle(persistentOps(values))), values };
}

describe("Ren'Py persistent files", () => {
  it('reads the values of the Persistent object', async () => {
    const { original, values } = await sample();
    const save = await parseRenpyPersistent(original);
    expect(persistentData(save.pickle.root)).not.toBeNull();
    const rows = renpyPersistentFormat.namedVariables!(save);
    // Ren'Py's own "_" names are exactly what a gallery needs, so they are kept here.
    expect(rows.map((row) => row.name)).toEqual(['_seen_images', 'rew_jill_unlocked', 'player_name', 'money']);
    expect(rows.map((row) => row.node.value)).toEqual(Object.values(values));
    expect(rows.find((row) => row.name === 'money')!.node.editable).toBe('number');
  });

  it('reads a plain dict too (older versions)', async () => {
    const ops = [0x7d, ...shortText('seen'), 0x88, 0x73];
    const save = await parseRenpyPersistent(await zlib(pickle(ops)));
    expect(renpyPersistentFormat.namedVariables!(save).map((row) => row.name)).toEqual(['seen']);
  });

  it('writes an edit back, and writes the file unchanged while there are none', async () => {
    const { original } = await sample();
    const save = await parseRenpyPersistent(original);
    expect(await serializeRenpyPersistent(save)).toEqual(original);

    const row = renpyPersistentFormat.namedVariables!(save).find((r) => r.name === 'money')!;
    const edited = renpyPersistentFormat.tree.setValue(save, row.node, 9999);
    const out = await serializeRenpyPersistent(edited);
    expect(out).not.toEqual(original);

    const saved = await parseRenpyPersistent(out);
    const rows = renpyPersistentFormat.namedVariables!(saved);
    expect(rows.find((r) => r.name === 'money')!.node.value).toBe(9999);
    expect(rows.map((r) => r.name)).toEqual(['_seen_images', 'rew_jill_unlocked', 'player_name', 'money']);
    // zlib data again, not a zip.
    expect(out[0]).toBe(0x78);
  });

  it('drops the signature Ren\'Py 8.1 appends, keeping the data', async () => {
    const { original } = await sample();
    const signed = new Uint8Array([...original, ...encoder.encode('signature MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE')]);
    const save = await parseRenpyPersistent(signed);
    expect(save.signature).toMatch(/^MFkwEw/);
    expect(renpyPersistentFormat.namedVariables!(save)).toHaveLength(4);
    // Nothing changed: the file goes back exactly as it came.
    expect(await serializeRenpyPersistent(save)).toEqual(signed);

    const row = renpyPersistentFormat.namedVariables!(save).find((r) => r.name === '_seen_images')!;
    const out = await serializeRenpyPersistent(renpyPersistentFormat.tree.setValue(save, row.node, false));
    expect(new TextDecoder().decode(out.subarray(Math.max(0, out.length - 32)))).not.toContain('signature');
    const saved = await parseRenpyPersistent(out);
    expect(saved.signature).toBeNull();
    expect(renpyPersistentFormat.namedVariables!(saved).find((r) => r.name === '_seen_images')!.node.value).toBe(false);
  });

  it('keeps the file byte for byte when every edit is set back', async () => {
    const { original } = await sample();
    const save = await parseRenpyPersistent(original);
    const row = renpyPersistentFormat.namedVariables!(save).find((r) => r.name === 'money')!;
    const edited = renpyPersistentFormat.tree.setValue(save, row.node, 43);
    const back = renpyPersistentFormat.tree.setValue(edited, row.node, 42);
    expect(renpyPersistentFormat.sameData!(back, save)).toBe(true);
    expect(await serializeRenpyPersistent(back)).toEqual(original);
  });

  it.each([
    ['a zip', [0x50, 0x4b, 0x03, 0x04]],
    ['plain text', [...encoder.encode('hello, this is not a persistent file')]],
  ])('refuses %s', async (_label, bytes) => {
    await expect(parseRenpyPersistent(new Uint8Array(bytes))).rejects.toThrow(/persistent/);
  });

  it('refuses compressed data that is not a Persistent', async () => {
    await expect(parseRenpyPersistent(await zlib(pickle([...shortText('plain text')])))).rejects.toThrow(/没有 Persistent 数据/);
    // A container that isn't a dict can't hold the values either.
    await expect(parseRenpyPersistent(await zlib(pickle([0x5d, ...shortText('x')])))).rejects.toThrow(/没有 Persistent 数据/);
  });

  it('recognises the file by its name', () => {
    expect(isRenpyPersistentPath('C:\\G\\game\\saves\\persistent')).toBe(true);
    expect(isRenpyPersistentPath('C:\\Users\\me\\AppData\\Roaming\\RenPy\\Game-123\\persistent')).toBe(true);
    expect(isRenpyPersistentPath('/home/me/persistent.show')).toBe(false);
    expect(isRenpyPersistentPath('/home/me/1-1-LT1.save')).toBe(false);
    expect(renpyPersistentFormat.sniff!(new Uint8Array([0x78, 0x9c, 0x03]))).toBe(true);
    expect(renpyPersistentFormat.sniff!(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(false);
  });

  it('tells the user to close the game first', async () => {
    const { original } = await sample();
    const info = renpyPersistentFormat.summary!(await parseRenpyPersistent(original), 'C:/Users/me/AppData/Roaming/RenPy/AcademyLive-1682234702/persistent')!;
    expect(info.title).toBe('AcademyLive');
    expect(info.notes!.join()).toContain('关闭游戏');
    expect(info.fields.map((field) => field.label)).toEqual(['条目', '变量', '大小', '签名']);
    expect(info.fields[1].value).toBe('4 个');
  });
});

describe('zlib helpers', () => {
  it('round-trips data', async () => {
    const data = encoder.encode('{"a":1}'.repeat(100));
    expect(new Uint8Array(await inflateZlib(await deflateZlib(data)))).toEqual(data);
  });

  it('splits the signature off, and nothing else', async () => {
    const data = await deflateZlib(encoder.encode('values'));
    const signed = new Uint8Array([...data, ...encoder.encode('signature AEwEwYHKoZ')]);
    expect(splitSignature(signed)).toEqual({ data: new Uint8Array(data), signature: 'AEwEwYHKoZ' });
    expect(splitSignature(new Uint8Array(data))).toEqual({ data: new Uint8Array(data), signature: null });
  });

  it('reads the marked text even when it appears inside the data', async () => {
    // The marker only counts at the very end: compressed bytes before it are untouched.
    const data = await deflateZlib(encoder.encode('signature not this one'));
    expect(splitSignature(new Uint8Array(data)).signature).toBeNull();
  });
});

describe('pickle of the fixtures', () => {
  it('is what the format expects', async () => {
    const { original } = await sample();
    const save = await parseRenpyPersistent(original);
    expect(save.pickle.protocol).toBe(2);
    expect(parsePickle(await inflateZlib(original)).root.kind).toBe('object');
  });
});
