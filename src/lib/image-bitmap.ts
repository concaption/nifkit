// Shared image decoding for every tool that opens a user's image file.
// createImageBitmap(file) rejects SVG blobs in Chromium (and some other formats a plain <img> can show),
// so dropped SVGs used to fail silently. Tools import it from src/tools/kit-image.ts (a re-export). fileBitmap() sends SVG straight through an <img> element and
// falls back to one for anything else createImageBitmap refuses.

export type FileBitmapOptions = ImageBitmapOptions & {
  /** Raster size for an SVG without width/height (it reports 0x0). Default 1024. */
  fallbackSize?: number;
};

export function isSvgFile(file: Blob) {
  return /svg/i.test(file.type) || (file instanceof File && /\.svg$/i.test(file.name));
}

async function viaImg(file: Blob, opts: ImageBitmapOptions, fallbackSize: number): Promise<ImageBitmap> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || fallbackSize,
      h = img.naturalHeight || fallbackSize;
    return await createImageBitmap(img, 0, 0, w, h, { ...opts, resizeWidth: w, resizeHeight: h });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** createImageBitmap that also works for SVG files and anything else an <img> can decode. */
export async function fileBitmap(file: Blob, options: FileBitmapOptions = {}): Promise<ImageBitmap> {
  const { fallbackSize = 1024, ...opts } = options;
  if (isSvgFile(file)) return viaImg(file, opts, fallbackSize);
  try {
    return await createImageBitmap(file, opts);
  } catch (err) {
    try {
      return await viaImg(file, opts, fallbackSize);
    } catch {
      throw err;
    }
  }
}
