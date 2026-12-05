// Which tools need (or work much better on) a desktop or laptop computer, and why.
// Classified from each tool's code (memory/features/device-support.md):
//   only  the core job cannot work in phone browsers (screen capture, folder access, a physical keyboard or mouse...)
//   best  works on phones, but a big screen, keyboard and mouse, or desktop memory make it much easier
// Tools not listed work the same on any device. Labels, notices, the FAQ and llms.txt all follow this table.
import data from "./device-data.json";

export type DeviceClass = "only" | "best";
export type DeviceWhy = "screen" | "folder" | "keyboard" | "mouse" | "hardware" | "heavy" | "space" | "gpu";
export const DEVICE_WHY: DeviceWhy[] = ["screen", "folder", "keyboard", "mouse", "hardware", "heavy", "space", "gpu"];

const DEVICE = data as Record<string, { d: DeviceClass; why: DeviceWhy }>;

/** null when the tool works the same on phones, tablets and computers. */
export const deviceOf = (slug: string): { d: DeviceClass; why: DeviceWhy } | null => DEVICE[slug] ?? null;
