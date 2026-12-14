const PNG_SIGNATURE = 0x89_50_4e_47;
const PNG_IHDR = 0x49_48_44_52;
const JPEG_START = 0xff_d8;

/** Start-of-frame markers carry the image size; C4, C8 and CC share the range but do not. */
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function jpegSize(view: DataView): { width: number; height: number } | undefined {
  let offset = 2;
  while (offset + 9 <= view.byteLength && view.getUint8(offset) === 0xff) {
    if (isStartOfFrame(view.getUint8(offset + 1))) {
      return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
    }
    offset += 2 + view.getUint16(offset + 2);
  }
  return undefined;
}

/**
 * The pixel size a PNG or JPEG declares in its header, read without decoding it, so a small file
 * that would decode to a huge bitmap can be refused first. Undefined when the header is unreadable.
 */
export function imageSize(
  bytes: Uint8Array,
  type: string,
): { width: number; height: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (type === 'image/png') {
    return bytes.length >= 24 &&
      view.getUint32(0) === PNG_SIGNATURE &&
      view.getUint32(12) === PNG_IHDR
      ? { width: view.getUint32(16), height: view.getUint32(20) }
      : undefined;
  }
  if (type === 'image/jpeg' && bytes.length >= 4 && view.getUint16(0) === JPEG_START) {
    return jpegSize(view);
  }
  return undefined;
}
