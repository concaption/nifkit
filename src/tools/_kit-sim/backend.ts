// Sim kit: compute backend detection and small WebGPU helpers.
//
// Every simulation picks the best backend it implements, in this order: WebGPU compute, WebGL2, CPU.
// `?backend=cpu|webgl2|webgpu` in the page URL forces one (handy for testing a fallback on a fast machine).
// TypeScript in this repo has no WebGPU typings, so GPU objects are typed loosely (`Gpu*` aliases below).

/* eslint-disable @typescript-eslint/no-explicit-any */
export type GpuDevice = any;
export type GpuBuffer = any;
export type GpuPipeline = any;
export type GpuContext = any;

export type BackendKind = "webgpu" | "webgl2" | "cpu";

/** Numeric WebGPU flags (the global GPUBufferUsage objects are not typed here). */
export const BUF = { MAP_READ: 0x1, MAP_WRITE: 0x2, COPY_SRC: 0x4, COPY_DST: 0x8, INDEX: 0x10, VERTEX: 0x20, UNIFORM: 0x40, STORAGE: 0x80, INDIRECT: 0x100 } as const;
export const MAP_READ_MODE = 0x1;

export type GpuInfo = { device: GpuDevice; format: string; limits: { maxStorageBufferBindingSize: number; maxComputeWorkgroupsPerDimension: number } };

let gpuPromise: Promise<GpuInfo | null> | null = null;

/** The shared WebGPU device, or null when WebGPU is missing, blocked or fails. Cached for the page. */
export function getGpu(): Promise<GpuInfo | null> {
  if (gpuPromise) return gpuPromise;
  gpuPromise = (async () => {
    try {
      const gpu = (navigator as any).gpu;
      if (!gpu) return null;
      const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
      if (!adapter) return null;
      const device = await adapter.requestDevice({
        requiredLimits: {
          maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 256 * 1024 * 1024),
          maxBufferSize: Math.min(adapter.limits.maxBufferSize, 256 * 1024 * 1024),
        },
      });
      device.lost?.then(() => {
        gpuPromise = null;
      });
      return {
        device,
        format: gpu.getPreferredCanvasFormat?.() ?? "bgra8unorm",
        limits: { maxStorageBufferBindingSize: device.limits.maxStorageBufferBindingSize, maxComputeWorkgroupsPerDimension: device.limits.maxComputeWorkgroupsPerDimension },
      };
    } catch {
      return null;
    }
  })();
  return gpuPromise;
}

let gl2: boolean | null = null;
/** True when the browser can create a WebGL2 context. */
export function hasWebGL2(): boolean {
  if (gl2 !== null) return gl2;
  try {
    const c = document.createElement("canvas");
    gl2 = !!c.getContext("webgl2");
  } catch {
    gl2 = false;
  }
  return gl2;
}

export function forcedBackend(): BackendKind | null {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("backend");
  return v === "cpu" || v === "webgl2" || v === "webgpu" ? v : null;
}

/**
 * Pick the best backend among the ones a tool implements. Resolves with the kind plus the GPU device when it is WebGPU.
 * Order: WebGPU, WebGL2, CPU (a forced `?backend=` wins when supported).
 */
export async function pickBackend(supported: readonly BackendKind[]): Promise<{ kind: BackendKind; gpu: GpuInfo | null; why: "auto" | "forced" | "fallback" }> {
  const forced = forcedBackend();
  const order: BackendKind[] = ["webgpu", "webgl2", "cpu"];
  const best = order.find((k) => supported.includes(k)) ?? "cpu";
  const want = forced && supported.includes(forced) ? [forced, ...order.filter((k) => k !== forced)] : order;
  const why = (k: BackendKind) => (k === forced ? ("forced" as const) : k === best ? ("auto" as const) : ("fallback" as const));
  for (const k of want) {
    if (!supported.includes(k)) continue;
    if (k === "webgpu") {
      const gpu = await getGpu();
      if (gpu) return { kind: k, gpu, why: why(k) };
    } else if (k === "webgl2") {
      if (hasWebGL2()) return { kind: k, gpu: null, why: why(k) };
    } else return { kind: "cpu", gpu: null, why: why(k) };
  }
  return { kind: "cpu", gpu: null, why: "fallback" };
}

/** Compile a WGSL compute pipeline (auto layout). */
export function computePipeline(device: GpuDevice, code: string, entryPoint = "main"): GpuPipeline {
  const module = device.createShaderModule({ code });
  return device.createComputePipeline({ layout: "auto", compute: { module, entryPoint } });
}

export function makeBuffer(device: GpuDevice, size: number, usage: number, data?: ArrayBufferView): GpuBuffer {
  const buf = device.createBuffer({ size: Math.max(16, Math.ceil(size / 4) * 4), usage, mappedAtCreation: !!data });
  if (data) {
    new Uint8Array(buf.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    buf.unmap();
  }
  return buf;
}

export function bindGroup(device: GpuDevice, pipeline: GpuPipeline, buffers: GpuBuffer[], group = 0): any {
  return device.createBindGroup({ layout: pipeline.getBindGroupLayout(group), entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) });
}

/**
 * Non-blocking GPU to CPU readback with two staging buffers. Call `request(encoder)` after the work that fills the
 * source, submit, then `collect()`; `latest` holds the newest finished copy. A busy staging buffer is skipped, so the
 * sim never waits on a map.
 */
export class Readback {
  private staging: { buf: GpuBuffer; busy: boolean }[];
  latest: ArrayBuffer | null = null;
  latestAt = 0;
  private pending: number[] = [];
  constructor(
    private device: GpuDevice,
    private size: number,
  ) {
    this.staging = [0, 1].map(() => ({ buf: makeBuffer(device, size, BUF.MAP_READ | BUF.COPY_DST), busy: false }));
  }
  /** Queue a copy from `src` (at `offset`) into a free staging buffer. Returns false when both are busy. */
  request(encoder: any, src: GpuBuffer, offset = 0, size = this.size): boolean {
    const i = this.staging.findIndex((s) => !s.busy);
    if (i < 0) return false;
    encoder.copyBufferToBuffer(src, offset, this.staging[i].buf, 0, Math.min(size, this.size));
    this.staging[i].busy = true;
    this.pending.push(i);
    return true;
  }
  /** Start mapping what `request` queued. Call after `queue.submit`. */
  collect(onData?: (data: ArrayBuffer) => void) {
    const list = this.pending;
    this.pending = [];
    for (const i of list) {
      const s = this.staging[i];
      s.buf
        .mapAsync(MAP_READ_MODE)
        .then(() => {
          this.latest = s.buf.getMappedRange().slice(0);
          this.latestAt = performance.now();
          s.buf.unmap();
          s.busy = false;
          onData?.(this.latest!);
        })
        .catch(() => {
          s.busy = false;
        });
    }
  }
  destroy() {
    for (const s of this.staging) {
      try {
        s.buf.destroy();
      } catch {}
    }
  }
}

/** One-off awaited readback of a whole buffer (exports, saves). */
export async function readBuffer(device: GpuDevice, src: GpuBuffer, size: number): Promise<ArrayBuffer> {
  const staging = makeBuffer(device, size, BUF.MAP_READ | BUF.COPY_DST);
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(src, 0, staging, 0, size);
  device.queue.submit([enc.finish()]);
  await staging.mapAsync(MAP_READ_MODE);
  const out = staging.getMappedRange().slice(0, size);
  staging.unmap();
  staging.destroy();
  return out;
}
