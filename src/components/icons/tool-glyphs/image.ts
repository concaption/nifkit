// Custom tool glyphs for the image pack. See pdf.ts for the format and drawing rules.
// Names carry the pack prefix (ToolImage...) so they stay unique across packs.
import { createIcon } from "../create-icon";

export const ToolImageCompress = /*#__PURE__*/ createIcon("tool-image-compress", ["M12 3v6", "M9 6l3 3 3-3", "M12 21v-6", "M9 18l3-3 3 3", "M4 12h16"])
export const ToolImageCrop = /*#__PURE__*/ createIcon("tool-image-crop", ["M7 3v12a2 2 0 0 0 2 2h12", "M3 7h12a2 2 0 0 1 2 2v12"])
export const ToolImageEraser = /*#__PURE__*/ createIcon("tool-image-eraser", ["M4 21h16", "M10 19.5 4.6 14.1a1.5 1.5 0 0 1 0-2.1L13 3.6a1.5 1.5 0 0 1 2.1 0l4.8 4.8a1.5 1.5 0 0 1 0 2.1L11.5 19", "M8.5 9.5l6 6"])
export const ToolImageSize = /*#__PURE__*/ createIcon("tool-image-size", ["M10.5 9h9a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 9 19.5v-9A1.5 1.5 0 0 1 10.5 9Z", "M9 4.5h12M9 3v3M21 3v3", "M4.5 9v12M3 9h3M3 21h3"])
export const ToolImageDesaturate = /*#__PURE__*/ createIcon("tool-image-desaturate", ["M12 3.5s-6 6.2-6 10.5a6 6 0 0 0 12 0c0-4.3-6-10.5-6-10.5Z", "M4 4l16 16"])
export const ToolImageSharpen = /*#__PURE__*/ createIcon("tool-image-sharpen", ["M3 17l4.5-9 4.5 9 4.5-9 4.5 9", "M3 20.5h18"])
export const ToolImagePixelArt = /*#__PURE__*/ createIcon("tool-image-pixel-art", ["M6 5h4v3h4V5h4v3h3v6h-3v3h-3v3H9v-3H6v-3H3V8h3Z"])
export const ToolImageSepia = /*#__PURE__*/ createIcon("tool-image-sepia", ["M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5Z", "M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16", "M8 3.5v2.5", "M11 3.5v2.5", "M14 3.5v2.5"])
export const ToolImageDuotone = /*#__PURE__*/ createIcon("tool-image-duotone", ["M9 6a6 6 0 1 0 0 12a6 6 0 1 0 0 -12Z", "M15 6a6 6 0 1 0 0 12a6 6 0 1 0 0 -12Z"])
export const ToolImageHalftone = /*#__PURE__*/ createIcon("tool-image-halftone", ["M6 4a2 2 0 1 0 0 4a2 2 0 1 0 0 -4ZM12 4a2 2 0 1 0 0 4a2 2 0 1 0 0 -4ZM18 4a2 2 0 1 0 0 4a2 2 0 1 0 0 -4Z", "M6 10.7a1.3 1.3 0 1 0 0 2.6a1.3 1.3 0 1 0 0 -2.6ZM12 10.7a1.3 1.3 0 1 0 0 2.6a1.3 1.3 0 1 0 0 -2.6ZM18 10.7a1.3 1.3 0 1 0 0 2.6a1.3 1.3 0 1 0 0 -2.6Z"])
export const ToolImageVignette = /*#__PURE__*/ createIcon("tool-image-vignette", ["M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4Z", "M12 7.5c3.6 0 5.5 2 5.5 4.5s-1.9 4.5-5.5 4.5-5.5-2-5.5-4.5 1.9-4.5 5.5-4.5Z"])
export const ToolImageGrain = /*#__PURE__*/ createIcon("tool-image-grain", ["M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4Z", "M8 7.2a0.8 0.8 0 1 0 0 1.6a0.8 0.8 0 1 0 0 -1.6ZM13 6.7a0.8 0.8 0 1 0 0 1.6a0.8 0.8 0 1 0 0 -1.6ZM16.5 10.2a0.8 0.8 0 1 0 0 1.6a0.8 0.8 0 1 0 0 -1.6ZM10.5 11.2a0.8 0.8 0 1 0 0 1.6a0.8 0.8 0 1 0 0 -1.6ZM7.5 15.2a0.8 0.8 0 1 0 0 1.6a0.8 0.8 0 1 0 0 -1.6ZM13.5 15.2a0.8 0.8 0 1 0 0 1.6a0.8 0.8 0 1 0 0 -1.6Z"])
export const ToolImageThreshold = /*#__PURE__*/ createIcon("tool-image-threshold", ["M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4Z", "M7 16.5h5v-9h5"])
export const ToolImageEdges = /*#__PURE__*/ createIcon("tool-image-edges", ["M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9", "M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9", "M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15", "M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15", "M7.5 15.5l3-4.5 2.5 3 1.5-2 2 3.5"])
export const ToolImageEmboss = /*#__PURE__*/ createIcon("tool-image-emboss", ["M5.5 3.5h13A2 2 0 0 1 20.5 5.5v13a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z", "M8.5 7.5h7a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z", "M4 4l3.8 3.8M20 4l-3.8 3.8M4 20l3.8-3.8M20 20l-3.8-3.8"])
export const ToolImageGamma = /*#__PURE__*/ createIcon("tool-image-gamma", ["M4 3.5v15A1.5 1.5 0 0 0 5.5 20h15", "M6.5 17.5C11 17.5 14 13 19.5 5"])
