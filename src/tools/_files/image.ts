// Decode any image the browser can show into an ImageBitmap. createImageBitmap() rejects SVG
// blobs, so SVG (and anything else it refuses) falls back to an <img> element, which can.
export async function decodeImage(file: Blob, opts?: ImageBitmapOptions): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, opts);
  } catch (err) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      // SVGs without width/height report 0x0; give them a sensible raster size.
      const w = img.naturalWidth || 1024,
        h = img.naturalHeight || 1024;
      return await createImageBitmap(img, 0, 0, w, h, { ...opts, resizeWidth: w, resizeHeight: h });
    } catch {
      throw err;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
