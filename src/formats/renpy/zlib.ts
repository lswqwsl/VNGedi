/**
 * zlib-wrapped deflate, as Ren'Py writes its "persistent" file.
 *
 * Ren'Py 8.1+ appends a `signature <base64>` block after the compressed data
 * (see splitSignature). Browsers refuse a stream with bytes left over, so that
 * block is cut off before decompressing.
 */

async function transform(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function inflateZlib(data: Uint8Array): Promise<Uint8Array> {
  try {
    return await transform(data, new DecompressionStream('deflate'));
  } catch {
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
