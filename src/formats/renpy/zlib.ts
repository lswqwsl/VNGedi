/**
 * zlib-wrapped deflate, as Ren'Py writes its "persistent" file.
 *
 * Ren'Py 8.1+ appends a `signature <base64>` block after the compressed data
 * (see splitSignature). Browsers refuse a stream with bytes left over, so that
 * block is cut off before decompressing.
 */

const MAX_INFLATE_BYTES = 256 * 1024 * 1024;

async function transform(data: Uint8Array, stream: CompressionStream | DecompressionStream, maxBytes?: number): Promise<Uint8Array> {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (maxBytes !== undefined && total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error('解压数据超出安全上限');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

export async function inflateZlib(data: Uint8Array): Promise<Uint8Array> {
  try {
    return await transform(data, new DecompressionStream('deflate'), MAX_INFLATE_BYTES);
  } catch (error) {
    if (error instanceof Error && error.message.includes('安全上限')) throw error;
    throw new Error('压缩数据无法解开（文件可能已损坏）');
  }
}

export const deflateZlib = (data: Uint8Array): Promise<Uint8Array> => transform(data, new CompressionStream('deflate'));

/** Ren'Py's marker before the signature it appends to a persistent file. */
const SIGNATURE_MARK = 'signature ';

/**
 * The compressed data and the signature after it. Ren'Py writes
 * `<zlib data>signature <base64>`; files from before 8.1 have no signature.
 */
export function splitSignature(bytes: Uint8Array): { data: Uint8Array; signature: string | null } {
  const decoder = new TextDecoder();
  // The signature is at most a few hundred bytes; no need to scan a whole file.
  const from = Math.max(0, bytes.length - 4096);
  for (let at = bytes.length - SIGNATURE_MARK.length; at >= from; at--) {
    let matches = true;
    for (let i = 0; i < SIGNATURE_MARK.length; i++) {
      if (bytes[at + i] !== SIGNATURE_MARK.charCodeAt(i)) {
        matches = false;
        break;
      }
    }
    if (matches) {
      return { data: bytes.subarray(0, at), signature: decoder.decode(bytes.subarray(at + SIGNATURE_MARK.length)).trim() };
    }
  }
  return { data: bytes, signature: null };
}
