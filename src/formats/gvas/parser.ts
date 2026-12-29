/**
 * Self-contained Unreal Engine 4 / 5 GVAS (`.sav`) binary reader and lossless patcher.
 *
 * Strategy for zero-corruption safety:
 * - Parses the GVAS header (v2 / v3) verbatim as a raw byte slice.
 * - Parses tagged properties (`FName` name, `FName` type, `u32` size, `u32` arrayIndex,
 *   tag-specific header bytes, optional property GUID, payload bytes).
 * - Decodes common scalar & string properties (`Int`, `Int8`, `Int16`, `UInt16`,
 *   `UInt32`, `Int64`, `UInt64`, `Float`, `Double`, `Bool`, `Str`, `Name`).
 * - Recursively decodes `StructProperty` inner property bags when they consume exact
 *   `size` bytes; otherwise preserves the entire payload as untouched raw bytes.
 * - When unmodified, writes back the exact original bytes.
 * - When edited, re-encodes only the edited property values and recomputes enclosing
 *   `size` headers accurately (including variable-length `StrProperty` / `NameProperty`).
 */

const utf8Decoder = new TextDecoder('utf-8');
const utf8Encoder = new TextEncoder();
const utf16Decoder = new TextDecoder('utf-16le');

export const isGvasBytes = (bytes: Uint8Array): boolean =>
  bytes.length >= 16 &&
  bytes[0] === 0x47 && // G
  bytes[1] === 0x56 && // V
  bytes[2] === 0x41 && // A
  bytes[3] === 0x53; // S

class BinReader {
  private view: DataView;
  pos = 0;

  constructor(private bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining(): number {
    return this.bytes.length - this.pos;
  }

  private need(n: number): void {
    if (n < 0 || this.pos + n > this.bytes.length) {
      throw new Error(`GVAS 读取越界（偏移 ${this.pos}，需要 ${n} 字节）`);
    }
  }

  u8(): number {
    this.need(1);
    return this.bytes[this.pos++];
  }

  i8(): number {
    this.need(1);
    return this.view.getInt8(this.pos++);
  }

  u16(): number {
    this.need(2);
    const v = this.view.getUint16(this.pos, true);
    this.pos += 2;
    return v;
  }

  i16(): number {
    this.need(2);
    const v = this.view.getInt16(this.pos, true);
    this.pos += 2;
    return v;
  }

  u32(): number {
    this.need(4);
    const v = this.view.getUint32(this.pos, true);
    this.pos += 4;
    return v;
  }

  i32(): number {
    this.need(4);
    const v = this.view.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }

  u64(): bigint {
    this.need(8);
    const v = this.view.getBigUint64(this.pos, true);
    this.pos += 8;
    return v;
  }

  i64(): bigint {
    this.need(8);
    const v = this.view.getBigInt64(this.pos, true);
    this.pos += 8;
    return v;
  }

  f32(): number {
    this.need(4);
    const v = this.view.getFloat32(this.pos, true);
    this.pos += 4;
    return v;
  }

  f64(): number {
    this.need(8);
    const v = this.view.getFloat64(this.pos, true);
    this.pos += 8;
    return v;
  }

  slice(n: number): Uint8Array {
    this.need(n);
    const out = this.bytes.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }

  fstring(): string {
    const len = this.i32();
    if (len === 0) return '';
    if (len > 0) {
      if (len > 16 * 1024 * 1024) throw new Error(`GVAS 字符串长度异常：${len}`);
      const raw = this.slice(len);
      return utf8Decoder.decode(raw[len - 1] === 0 ? raw.subarray(0, len - 1) : raw);
    }
    const charCount = -len;
    if (charCount > 8 * 1024 * 1024) throw new Error(`GVAS UTF-16 字符串长度异常：${charCount}`);
    const raw = this.slice(charCount * 2);
    const decoded = utf16Decoder.decode(raw);
    return decoded.endsWith('\0') ? decoded.slice(0, -1) : decoded;
  }
}

export function encodeFString(value: string, forceUtf16 = false): Uint8Array {
  if (value.length === 0) return new Uint8Array(4);
  const nonAscii = /[^\x00-\x7f]/.test(value);
  if (forceUtf16 || nonAscii) {
    const chars = value.length + 1;
    const out = new Uint8Array(4 + chars * 2);
    const view = new DataView(out.buffer);
    view.setInt32(0, -chars, true);
    for (let i = 0; i < value.length; i++) {
      view.setUint16(4 + i * 2, value.charCodeAt(i), true);
    }
    return out;
  }
  const encoded = utf8Encoder.encode(value);
  const out = new Uint8Array(4 + encoded.length + 1);
  const view = new DataView(out.buffer);
  view.setInt32(0, encoded.length + 1, true);
  out.set(encoded, 4);
  return out;
}

class BinWriter {
  private chunks: Uint8Array[] = [];
  private total = 0;

  push(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.total += bytes.length;
  }

  u8(v: number): void {
    this.push(new Uint8Array([v & 0xff]));
  }

  u32(v: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v >>> 0, true);
    this.push(b);
  }

  i32(v: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setInt32(0, v | 0, true);
    this.push(b);
  }

  fstring(v: string): void {
    this.push(encodeFString(v));
  }

  finish(): Uint8Array {
    const out = new Uint8Array(this.total);
    let off = 0;
    for (const c of this.chunks) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  }
}

export type GvasPropValue =
  | { k: 'int'; bits: 8 | 16 | 32 | 64; unsigned: boolean; value: number; rawBig?: bigint }
  | { k: 'float'; bits: 32 | 64; value: number }
  | { k: 'bool'; value: boolean }
  | { k: 'string'; value: string }
  | { k: 'struct'; structType: string; children: GvasProperty[]; rawPayload: Uint8Array; parsed: boolean }
  | { k: 'raw'; rawPayload: Uint8Array };

export interface GvasProperty {
  name: string;
  type: string;
  arrayIndex: number;
  /** Header metadata right after `arrayIndex` and before `payload` (e.g. struct type/guid, enum name, bool byte + guid). */
  metaBytes: Uint8Array;
  value: GvasPropValue;
}

export interface GvasHeaderInfo {
  saveGameVersion: number;
  ue4Version: number;
  ue5Version: number | null;
  engineVersion: string;
  saveGameClassName: string;
  rawBytes: Uint8Array;
}

export interface GvasSave {
  header: GvasHeaderInfo;
  properties: GvasProperty[];
  /** Any trailing bytes after the root `None` terminator (usually 4 zero bytes). */
  trailer: Uint8Array;
  /** Original raw file bytes returned verbatim when unmodified. */
  rawBytes?: Uint8Array;
  dirty: boolean;
}

function readTagMeta(r: BinReader, type: string): { metaBytes: Uint8Array; boolValue?: boolean; structType?: string } {
  const start = r.pos;
  switch (type) {
    case 'BoolProperty': {
      const boolValue = r.u8() !== 0;
      const hasGuid = r.u8();
      if (hasGuid !== 0) r.slice(16);
      return { metaBytes: r['bytes'].subarray(start, r.pos), boolValue };
    }
    case 'StructProperty': {
      const structType = r.fstring();
      r.slice(16); // struct GUID
      const hasGuid = r.u8();
      if (hasGuid !== 0) r.slice(16);
      return { metaBytes: r['bytes'].subarray(start, r.pos), structType };
    }
    case 'ArrayProperty':
    case 'SetProperty':
    case 'EnumProperty':
    case 'ByteProperty': {
      r.fstring(); // inner/enum type name
      const hasGuid = r.u8();
      if (hasGuid !== 0) r.slice(16);
      return { metaBytes: r['bytes'].subarray(start, r.pos) };
    }
    case 'MapProperty': {
      r.fstring(); // key type
      r.fstring(); // value type
      const hasGuid = r.u8();
      if (hasGuid !== 0) r.slice(16);
      return { metaBytes: r['bytes'].subarray(start, r.pos) };
    }
    default: {
      const hasGuid = r.u8();
      if (hasGuid !== 0) r.slice(16);
      return { metaBytes: r['bytes'].subarray(start, r.pos) };
    }
  }
}

function parsePropertyList(bytes: Uint8Array, startOffset: number, endOffset: number): { properties: GvasProperty[]; endPos: number } {
  const r = new BinReader(bytes.subarray(0, endOffset));
  r.pos = startOffset;
  const properties: GvasProperty[] = [];

  while (r.remaining > 0) {
    const name = r.fstring();
    if (name === 'None') {
      return { properties, endPos: r.pos };
    }
    const type = r.fstring();
    const size = r.u32();
    const arrayIndex = r.u32();
    const meta = readTagMeta(r, type);
    const payload = r.slice(size);
    const pv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);

    let value: GvasPropValue;
    switch (type) {
      case 'BoolProperty':
        value = { k: 'bool', value: meta.boolValue ?? false };
        break;
      case 'Int8Property':
        value = payload.length === 1 ? { k: 'int', bits: 8, unsigned: false, value: pv.getInt8(0) } : { k: 'raw', rawPayload: payload };
        break;
      case 'Int16Property':
        value = payload.length === 2 ? { k: 'int', bits: 16, unsigned: false, value: pv.getInt16(0, true) } : { k: 'raw', rawPayload: payload };
        break;
      case 'UInt16Property':
        value = payload.length === 2 ? { k: 'int', bits: 16, unsigned: true, value: pv.getUint16(0, true) } : { k: 'raw', rawPayload: payload };
        break;
      case 'IntProperty':
        value = payload.length === 4 ? { k: 'int', bits: 32, unsigned: false, value: pv.getInt32(0, true) } : { k: 'raw', rawPayload: payload };
        break;
      case 'UInt32Property':
        value = payload.length === 4 ? { k: 'int', bits: 32, unsigned: true, value: pv.getUint32(0, true) } : { k: 'raw', rawPayload: payload };
        break;
      case 'Int64Property':
        if (payload.length === 8) {
          const big = pv.getBigInt64(0, true);
          value = { k: 'int', bits: 64, unsigned: false, value: Number(big), rawBig: big };
        } else {
          value = { k: 'raw', rawPayload: payload };
        }
        break;
      case 'UInt64Property':
        if (payload.length === 8) {
          const big = pv.getBigUint64(0, true);
          value = { k: 'int', bits: 64, unsigned: true, value: Number(big), rawBig: big };
        } else {
          value = { k: 'raw', rawPayload: payload };
        }
        break;
      case 'FloatProperty':
        value = payload.length === 4 ? { k: 'float', bits: 32, value: pv.getFloat32(0, true) } : { k: 'raw', rawPayload: payload };
        break;
      case 'DoubleProperty':
        value = payload.length === 8 ? { k: 'float', bits: 64, value: pv.getFloat64(0, true) } : { k: 'raw', rawPayload: payload };
        break;
      case 'StrProperty':
      case 'NameProperty': {
        try {
          const sr = new BinReader(payload);
          const s = sr.fstring();
          value = sr.remaining === 0 ? { k: 'string', value: s } : { k: 'raw', rawPayload: payload };
        } catch {
          value = { k: 'raw', rawPayload: payload };
        }
        break;
      }
      case 'StructProperty': {
        const structType = meta.structType ?? '';
        // Attempt to parse tagged inner property bag; fall back cleanly to raw bytes if fixed struct (Vector, Guid, etc.).
        try {
          const inner = parsePropertyList(payload, 0, payload.length);
          if (inner.endPos === payload.length && inner.properties.length > 0) {
            value = { k: 'struct', structType, children: inner.properties, rawPayload: payload, parsed: true };
          } else {
            value = { k: 'struct', structType, children: [], rawPayload: payload, parsed: false };
          }
        } catch {
          value = { k: 'struct', structType, children: [], rawPayload: payload, parsed: false };
        }
        break;
      }
      default:
        value = { k: 'raw', rawPayload: payload };
    }

    properties.push({ name, type, arrayIndex, metaBytes: meta.metaBytes, value });
  }

  throw new Error('GVAS 属性列表缺少 None 结束标记');
}

function serializePropertyPayload(prop: GvasProperty): Uint8Array {
  const v = prop.value;
  switch (v.k) {
    case 'bool':
      return new Uint8Array(0);
    case 'int': {
      if (v.bits === 8) {
        const b = new Uint8Array(1);
        new DataView(b.buffer).setInt8(0, v.value);
        return b;
      }
      if (v.bits === 16) {
        const b = new Uint8Array(2);
        const dv = new DataView(b.buffer);
        if (v.unsigned) dv.setUint16(0, v.value, true);
        else dv.setInt16(0, v.value, true);
        return b;
      }
      if (v.bits === 32) {
        const b = new Uint8Array(4);
        const dv = new DataView(b.buffer);
        if (v.unsigned) dv.setUint32(0, v.value, true);
        else dv.setInt32(0, v.value, true);
        return b;
      }
      const b = new Uint8Array(8);
      const dv = new DataView(b.buffer);
      const big = v.rawBig ?? BigInt(Math.trunc(v.value));
      if (v.unsigned) dv.setBigUint64(0, big, true);
      else dv.setBigInt64(0, big, true);
      return b;
    }
    case 'float': {
      if (v.bits === 32) {
        const b = new Uint8Array(4);
        new DataView(b.buffer).setFloat32(0, v.value, true);
        return b;
      }
      const b = new Uint8Array(8);
      new DataView(b.buffer).setFloat64(0, v.value, true);
      return b;
    }
    case 'string':
      return encodeFString(v.value);
    case 'struct':
      if (!v.parsed) return v.rawPayload;
      return serializePropertyList(v.children);
    case 'raw':
      return v.rawPayload;
  }
}

function serializePropertyList(properties: GvasProperty[]): Uint8Array {
  const w = new BinWriter();
  for (const prop of properties) {
    const payload = serializePropertyPayload(prop);
    w.fstring(prop.name);
    w.fstring(prop.type);
    w.u32(payload.length);
    w.u32(prop.arrayIndex);
    if (prop.value.k === 'bool' && prop.metaBytes.length >= 1) {
      const meta = new Uint8Array(prop.metaBytes);
      meta[0] = prop.value.value ? 1 : 0;
      w.push(meta);
    } else {
      w.push(prop.metaBytes);
    }
    w.push(payload);
  }
  w.fstring('None');
  return w.finish();
}

export function parseGvasBytes(bytes: Uint8Array): GvasSave {
  if (!isGvasBytes(bytes)) {
    throw new Error('不是有效的 Unreal Engine GVAS (.sav) 文件。');
  }
  const r = new BinReader(bytes);
  r.pos = 4; // skip "GVAS"
  const saveGameVersion = r.i32();
  const ue4Version = r.i32();
  const ue5Version = saveGameVersion >= 3 ? r.i32() : null;
  const major = r.u16();
  const minor = r.u16();
  const patch = r.u16();
  const changelist = r.u32();
  const branch = r.fstring();
  const engineVersion = `${major}.${minor}.${patch} (${branch || changelist})`;

  r.i32(); // customVersionFormat
  const customCount = r.i32();
  if (customCount < 0 || customCount > 10000) {
    throw new Error(`GVAS 自定义版本数量异常：${customCount}`);
  }
  r.slice(customCount * 20); // 16-byte GUID + 4-byte version
  const saveGameClassName = r.fstring();
  const headerEnd = r.pos;

  const { properties, endPos } = parsePropertyList(bytes, headerEnd, bytes.length);
  const trailer = bytes.subarray(endPos);

  return {
    header: {
      saveGameVersion,
      ue4Version,
      ue5Version,
      engineVersion,
      saveGameClassName,
      rawBytes: bytes.subarray(0, headerEnd),
    },
    properties,
    trailer,
    rawBytes: bytes,
    dirty: false,
  };
}

export function serializeGvasBytes(save: GvasSave): Uint8Array {
  if (!save.dirty && save.rawBytes) return save.rawBytes;
  const body = serializePropertyList(save.properties);
  const out = new Uint8Array(save.header.rawBytes.length + body.length + save.trailer.length);
  out.set(save.header.rawBytes, 0);
  out.set(body, save.header.rawBytes.length);
  out.set(save.trailer, save.header.rawBytes.length + body.length);
  return out;
}
