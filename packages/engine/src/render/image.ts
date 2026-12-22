import { toBase64 } from './bytes.js';

export interface ImageSize {
  width: number;
  height: number;
}
const PNG_SIGNATURE = 0x89504e47;
/** JPEG segments in this range hold the size, except for these three. */
const isJpegFrame = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

/** Reads the size of a PNG or JPG from its header. */
export function imageSize(bytes: Uint8Array): ImageSize {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length > 24 && view.getUint32(0) === PNG_SIGNATURE)
    return { width: view.getUint32(16), height: view.getUint32(20) };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i < bytes.length - 9 && bytes[i] === 0xff) {
      if (isJpegFrame(bytes[i + 1])) return { width: view.getUint16(i + 7), height: view.getUint16(i + 5) };
      i += 2 + view.getUint16(i + 2);
    }
  }
  throw new Error('it is not a valid PNG or JPG');
}

export const imageDataUri = (bytes: Uint8Array): string =>
  `data:image/${bytes[0] === 0xff ? 'jpeg' : 'png'};base64,${toBase64(bytes)}`;
