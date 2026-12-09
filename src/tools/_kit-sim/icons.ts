// Sim kit glyphs (24x24, stroked, round caps, same style as the drawn set) plus re-exports of stock icons the sim
// tools use, so every sim tool imports its toolbar icons from one place.
import { createIcon } from "@/components/icons";

export { Maximize, PenLine, Shuffle, Trash2, Upload, Plus, Minus, Target, MousePointer } from "@/components/icons";

export const Eraser = /*#__PURE__*/ createIcon("sim-eraser", ["M8.5 20.5 4.2 16.2a1.5 1.5 0 0 1 0-2.1l9.4-9.4a1.5 1.5 0 0 1 2.1 0l4.6 4.6a1.5 1.5 0 0 1 0 2.1l-8.8 8.8", "M8.5 20.5H20", "M7.5 10.5l6.5 6.5"]);
export const Hand = /*#__PURE__*/ createIcon("sim-hand", ["M8 13V6.5a1.5 1.5 0 0 1 3 0V12", "M11 11V5a1.5 1.5 0 0 1 3 0v6", "M14 11V6.5a1.5 1.5 0 0 1 3 0V14", "M17 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.8-2.4L4.6 15.1a1.5 1.5 0 0 1 2.3-1.9L8 14.5"]);
export const Stamp = /*#__PURE__*/ createIcon("sim-stamp", ["M9.5 3.5h5l-1 7h-3z", "M5.5 13.5h13A1.5 1.5 0 0 1 20 15v2.5H4V15a1.5 1.5 0 0 1 1.5-1.5Z", "M5 20.5h14"]);
export const Obstacle = /*#__PURE__*/ createIcon("sim-obstacle", ["M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z", "M6.5 6.5l11 11"]);
export const Predator = /*#__PURE__*/ createIcon("sim-predator", ["M4 12l7-6v4h9v4h-9v4z", "M15 12h.01"]);
export const Launch = /*#__PURE__*/ createIcon("sim-launch", ["M6 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z", "M8 14.5 19 5.5", "M14 5h5v5"]);
export const Orbit = /*#__PURE__*/ createIcon("sim-orbit", ["M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z", "M3.5 12c0-2.5 3.8-4.5 8.5-4.5s8.5 2 8.5 4.5-3.8 4.5-8.5 4.5S3.5 14.5 3.5 12Z", "M19 7.5h.01"]);
export const Flock = /*#__PURE__*/ createIcon("sim-flock", ["M3.5 9.5 7 8l-1.5 3.5", "M10.5 5.5 14 4l-1.5 3.5", "M12.5 15.5 16 14l-1.5 3.5", "M4 17.5l2.5-1-1 2.5", "M17.5 9.5l3-1.5-1.5 3"]);
export const LifeGrid = /*#__PURE__*/ createIcon("sim-life", ["M4.5 4.5h15v15h-15z", "M10 4.5v15", "M14 4.5v15", "M4.5 10h15", "M4.5 14h15", "M11.5 11.5h1v1h-1z"]);
export const Sand = /*#__PURE__*/ createIcon("sim-sand", ["M7 3.5h10", "M7 20.5h10", "M8 3.5c0 4 4 5 4 8.5s-4 4.5-4 8.5", "M16 3.5c0 4-4 5-4 8.5s4 4.5 4 8.5", "M9.5 18.5h5"]);
export const Controller = /*#__PURE__*/ createIcon("sim-gamepad", ["M7 7.5h10a4.5 4.5 0 0 1 4.4 5.4l-.8 4a2.5 2.5 0 0 1-4.3 1.2L14.5 16h-5l-1.8 2.1a2.5 2.5 0 0 1-4.3-1.2l-.8-4A4.5 4.5 0 0 1 7 7.5Z", "M7.5 11v3", "M6 12.5h3", "M15.5 11.5h.01", "M17.5 13.5h.01"]);
