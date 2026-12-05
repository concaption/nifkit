// Traces raster pixels into an SVG with imagetracerjs, off the main thread.
export type TraceJob = { id: number; width: number; height: number; data: Uint8ClampedArray; options: Record<string, number | boolean | { r: number; g: number; b: number; a: number }[]> };
export type TraceResult = { id: number; svg?: string; error?: string };

self.onmessage = async (e: MessageEvent<TraceJob>) => {
  const { id, width, height, data, options } = e.data;
  try {
    const ImageTracer = (await import("imagetracerjs")).default;
    const svg = ImageTracer.imagedataToSVG({ width, height, data }, options);
    (self as unknown as Worker).postMessage({ id, svg } satisfies TraceResult);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: err instanceof Error ? err.message : String(err) } satisfies TraceResult);
  }
};
