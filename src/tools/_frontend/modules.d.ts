declare module "imagetracerjs" {
  type Opts = Record<string, number | boolean | string | { r: number; g: number; b: number; a: number }[]>;
  const ImageTracer: {
    imagedataToSVG(imgd: ImageData | { width: number; height: number; data: Uint8ClampedArray }, options?: Opts | string): string;
    optionpresets: Record<string, Opts>;
  };
  export default ImageTracer;
}
