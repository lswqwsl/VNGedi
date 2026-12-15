import { describe, expect, it } from 'vitest';
import { imageDataUrl } from './preview';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46]);

describe("the save's screenshot", () => {
  it('becomes a data URL an <img> can show', () => {
    expect(imageDataUrl(PNG)).toMatch(/^data:image\/png;base64,/);
    expect(imageDataUrl(JPEG)).toMatch(/^data:image\/jpeg;base64,/);
  });

  it('is left out when the bytes are not an image', () => {
    expect(imageDataUrl(new TextEncoder().encode('<html>'))).toBeNull();
    expect(imageDataUrl(new Uint8Array())).toBeNull();
  });
});
