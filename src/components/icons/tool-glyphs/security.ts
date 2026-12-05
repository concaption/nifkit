// Custom tool glyphs for the security pack. See pdf.ts for the format and drawing rules.
// Names carry the pack prefix (ToolSec...) so they stay unique across packs.
import { createIcon } from "../create-icon";

export const ToolSecRedact = /*#__PURE__*/ createIcon("tool-sec-redact", ["M4 7h4", "M11 5.5h9v3h-9Z", "M4 12h9", "M16 12h4", "M4 17h2", "M9 15.5h11v3H9Z"])
export const ToolSecExifView = /*#__PURE__*/ createIcon("tool-sec-exif-view", ["M5 6.5h2l1.5-2h7L17 6.5h2a1.5 1.5 0 0 1 1.5 1.5v4", "M3.5 11V8A1.5 1.5 0 0 1 5 6.5", "M3.5 11v7A1.5 1.5 0 0 0 5 19.5h6", "M12 9.5a3 3 0 1 0 0 6", "M17 14a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5Z", "M19 18.5l1.5 1.5"])
export const ToolSecExifRemove = /*#__PURE__*/ createIcon("tool-sec-exif-remove", ["M5 6.5h2l1.5-2h7L17 6.5h2a1.5 1.5 0 0 1 1.5 1.5v4", "M3.5 8A1.5 1.5 0 0 1 5 6.5", "M3.5 8v10A1.5 1.5 0 0 0 5 19.5h7", "M12 9.5a3 3 0 1 0 2.6 4.5", "M15.5 15.5l4 4M19.5 15.5l-4 4"])
