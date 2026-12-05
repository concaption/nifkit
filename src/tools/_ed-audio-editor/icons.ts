// Icons for the audio editor: the drawn set plus a few editor glyphs in the same style.
import { createIcon } from "@/components/icons";

export {
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Cut,
  Download,
  Maximize,
  Maximize2,
  Mic,
  Minimize2,
  MousePointer,
  Move,
  PanelLeft,
  PanelRight,
  Paste,
  Pause,
  Play,
  Redo,
  Repeat,
  Split,
  Trash2,
  Undo,
  ZoomIn,
  ZoomOut,
} from "@/components/icons";

/** Snap to edges. */
export const Magnet = /*#__PURE__*/ createIcon("ed-magnet", ["M6 4v8a6 6 0 0 0 12 0V4", "M6 8h4", "M14 8h4", "M10 4v8a2 2 0 0 0 4 0V4"]);
/** Stop. */
export const Square = /*#__PURE__*/ createIcon("ed-stop", ["M7.5 6h9A1.5 1.5 0 0 1 18 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 16.5v-9A1.5 1.5 0 0 1 7.5 6z"]);
/** Crop to selection: keep the middle, brackets on both sides. */
export const Scale = /*#__PURE__*/ createIcon("ed-crop-sel", ["M7 5H4v14h3", "M17 5h3v14h-3", "M9 12h6"]);
