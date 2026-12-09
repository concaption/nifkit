// Can this device run a local image model? Pure, unit-tested. The page measures the device once (caps()) and each
// model card asks gate() for a yes, a yes with a warning, or a no with one plain reason.
import type { LocalModel } from "./models";

export type Caps = {
  webgpu: boolean;
  f16: boolean;
  maxBuffer: number;
  maxBinding: number;
  /** navigator.deviceMemory in GB (browsers cap it at 8), or null when the browser does not say. */
  deviceMemory: number | null;
  mobile: boolean;
  /** The private file system with sync handles, needed to keep GBs on disk. */
  opfs: boolean;
};

export type Gate =
  | { ok: true; warn: null | "memoryUnknown" | "slowDevice" }
  | { ok: false; reason: "noWebgpu" | "noF16" | "mobile" | "memory" | "limits" | "noStorage" };

export function gate(m: LocalModel, c: Caps): Gate {
  if (!c.webgpu) return { ok: false, reason: "noWebgpu" };
  if (!c.opfs) return { ok: false, reason: "noStorage" };
  if (!m.req.mobile && c.mobile) return { ok: false, reason: "mobile" };
  if (!c.f16) return { ok: false, reason: "noF16" };
  if (c.maxBinding < m.req.minBinding || c.maxBuffer < m.req.minBuffer) return { ok: false, reason: "limits" };
  if (c.deviceMemory != null && c.deviceMemory < m.req.minDeviceMemory) return { ok: false, reason: "memory" };
  if (c.deviceMemory == null && m.req.minDeviceMemory >= 8) return { ok: true, warn: "memoryUnknown" };
  if (c.mobile) return { ok: true, warn: "slowDevice" };
  return { ok: true, warn: null };
}

/** Phone or tablet, including iPadOS, which reports a Mac user agent. */
export function isMobile(ua: string, uaMobile: boolean | undefined, touchPoints: number): boolean {
  if (uaMobile) return true;
  if (/Android|iPhone|iPod|iPad|Mobi/i.test(ua)) return true;
  return /Macintosh/.test(ua) && touchPoints > 1;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Measure the device (browser only). */
export async function caps(): Promise<Caps> {
  const nav = navigator as any;
  const mobile = isMobile(nav.userAgent ?? "", nav.userAgentData?.mobile, nav.maxTouchPoints ?? 0);
  const deviceMemory = typeof nav.deviceMemory === "number" ? nav.deviceMemory : null;
  // The private file system (OPFS). Its sync handles exist only inside workers, where the downloads run, so the page
  // checks that the directory opens (it fails in some private windows).
  let opfs = false;
  try {
    opfs = !!(await nav.storage?.getDirectory?.());
  } catch {
    opfs = false;
  }
  const base: Caps = { webgpu: false, f16: false, maxBuffer: 0, maxBinding: 0, deviceMemory, mobile, opfs };
  try {
    const a = await nav.gpu?.requestAdapter({ powerPreference: "high-performance" });
    if (!a) return base;
    return { ...base, webgpu: true, f16: a.features.has("shader-f16"), maxBuffer: Number(a.limits.maxBufferSize), maxBinding: Number(a.limits.maxStorageBufferBindingSize) };
  } catch {
    return base;
  }
}
