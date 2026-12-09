// Drawing-tool glyphs the site icon set does not have (brush, eraser, bucket, eyedropper, onion skin, shapes).
// Same 24-unit grid and stroke style as @/components/icons (createIcon), so they sit beside the stock icons.
import { createIcon } from "@/components/icons";

export const KcBrush = /*#__PURE__*/ createIcon("kc-brush", ["M14.5 4.5L19.5 9.5L12 17L7 12Z", "M7 12C4.5 12.5 4.5 15 4 17.5C3.8 18.8 4.2 20 5.5 20C8 19.5 11.5 19.5 12 17"]);
export const KcEraser = /*#__PURE__*/ createIcon("kc-eraser", ["M4.5 14.5L13.5 5.5C14.3 4.7 15.7 4.7 16.5 5.5L19 8C19.8 8.8 19.8 10.2 19 11L11 19H7.5L4.5 16C4.1 15.6 4.1 14.9 4.5 14.5Z", "M9 10L14 15", "M11 19H20"]);
export const KcBucket = /*#__PURE__*/ createIcon("kc-bucket", ["M5 11L11 5L18 12L12 18C11.2 18.8 9.8 18.8 9 18L5 14C4.2 13.2 4.2 11.8 5 11Z", "M5 12H18", "M19.5 15C20.5 16.5 21 17.5 21 18.3C21 19.2 20.3 20 19.5 20C18.7 20 18 19.2 18 18.3C18 17.5 18.5 16.5 19.5 15Z", "M9 3.5L11 5"]);
export const KcPipette = /*#__PURE__*/ createIcon("kc-pipette", ["M14 6.5L17.5 10", "M15.5 4.5C16.6 3.4 18.4 3.4 19.5 4.5C20.6 5.6 20.6 7.4 19.5 8.5L17.5 10.5L13.5 6.5Z", "M14.5 9.5L7 17L4 20L7 17", "M7 17L5.5 15.5L13 8"]);
export const KcOnion = /*#__PURE__*/ createIcon("kc-onion", ["M4 7.5H13.5V17H4Z", "M7.5 4.5H17V14", "M11 2.5H20.5V11"]);
export const KcLine = /*#__PURE__*/ createIcon("kc-line", ["M5 19L19 5"]);
export const KcRect = /*#__PURE__*/ createIcon("kc-rect", ["M4.5 6.5H19.5V17.5H4.5Z"]);
export const KcEllipse = /*#__PURE__*/ createIcon("kc-ellipse", ["M12 6C16.7 6 20 8.7 20 12C20 15.3 16.7 18 12 18C7.3 18 4 15.3 4 12C4 8.7 7.3 6 12 6Z"]);
export const KcHold = /*#__PURE__*/ createIcon("kc-hold", ["M4 6.5H9V17.5H4Z", "M12 6.5H20", "M12 12H20", "M12 17.5H20"]);
