import { describe, expect, it } from 'vitest';

import { imageSize } from './image-size.ts';

/** A PNG header: signature, then an IHDR chunk with the given size. */
function png(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  const view = new DataView(bytes.buffer);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  view.setUint32(8, 13);
  view.setUint32(12, 0x49_48_44_52);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

/** A JPEG header: start of image, an APP0 segment to skip, then a baseline start of frame. */
function jpeg(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0x00,
    0x04,
    0x00,
    0x00,
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    0x03,
  ]);
}

describe('imageSize', () => {
  it('reads the size a PNG declares', () => {
    expect(imageSize(png(256, 128), 'image/png')).toStrictEqual({ width: 256, height: 128 });
    expect(imageSize(png(40_000, 40_000), 'image/png')).toStrictEqual({
      width: 40_000,
      height: 40_000,
    });
  });

  it('reads the size from a JPEG start-of-frame segment after other segments', () => {
    expect(imageSize(jpeg(640, 480), 'image/jpeg')).toStrictEqual({ width: 640, height: 480 });
  });

  it('returns undefined for a header it cannot read', () => {
    expect(imageSize(png(1, 1).slice(0, 20), 'image/png')).toBeUndefined();
    expect(imageSize(jpeg(1, 1), 'image/png')).toBeUndefined();
    expect(imageSize(new Uint8Array([0xff, 0xd8, 0x00, 0x00]), 'image/jpeg')).toBeUndefined();
    expect(imageSize(png(1, 1), 'image/gif')).toBeUndefined();
  });
});
