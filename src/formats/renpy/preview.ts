/** Turning the save's screenshot into something an <img> can show. */

/** Ren'Py writes the preview as PNG; older or patched games may write JPEG. */
function mimeOf(bytes: Uint8Array): string | null {
  const starts = (signature: number[], at = 0) => signature.every((byte, i) => bytes[at + i] === byte);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts([0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  return null;
}

/** Bigger than this is not a save thumbnail (a game storing a screenshot format we can't show). */
const MAX_PREVIEW_BYTES = 4 * 1024 * 1024;

const CHUNK = 0x8000;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/** A data URL of the image, or null when the bytes aren't an image we can show. */
export function imageDataUrl(bytes: Uint8Array): string | null {
  if (bytes.length === 0 || bytes.length > MAX_PREVIEW_BYTES) return null;
  const mime = mimeOf(bytes);
  if (!mime) return null;
  return `data:${mime};base64,${toBase64(bytes)}`;
}
