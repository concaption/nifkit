// Decode any image the browser can show into an ImageBitmap. createImageBitmap() rejects SVG
// blobs, so SVG (and anything else it refuses) falls back to an <img> element, which can.
// Kept as a name for this pack's callers; the logic lives in the shared kit-image helper.
import { fileBitmap } from "../kit-image";

export function decodeImage(file: Blob, opts?: ImageBitmapOptions): Promise<ImageBitmap> {
  return fileBitmap(file, opts);
}
