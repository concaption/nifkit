// Feature tests for the browser feature checker. Each test is cheap, has no side effects and asks for no permission.
export type Test = { id: string; name: string; cat: string; test: () => boolean | Promise<boolean> };

const w = () => window as unknown as Record<string, unknown>;
const n = () => navigator as unknown as Record<string, unknown>;
const has = (o: unknown, k: string) => !!o && k in (o as object);
const css = (s: string) => typeof CSS !== "undefined" && CSS.supports(s);
const syntax = (src: string) => {
  try {
    new Function(src);
    return true;
  } catch {
    return false;
  }
};
const wasm = (bytes: number[]) => {
  try {
    return typeof WebAssembly === "object" && WebAssembly.validate(new Uint8Array(bytes));
  } catch {
    return false;
  }
};
const H = [0, 97, 115, 109, 1, 0, 0, 0];
const img = (src: string) =>
  new Promise<boolean>((res) => {
    const i = new Image();
    i.onload = () => res(i.width > 0);
    i.onerror = () => res(false);
    i.src = src;
    setTimeout(() => res(false), 3000);
  });
const media = (type: string) => {
  try {
    const v = document.createElement(type.startsWith("audio") ? "audio" : "video");
    return v.canPlayType(type) !== "";
  } catch {
    return false;
  }
};
const mse = (type: string) => {
  const M = w().MediaSource as { isTypeSupported?: (t: string) => boolean } | undefined;
  return !!M?.isTypeSupported?.(type);
};

export const TESTS: Test[] = [
  // JavaScript
  { cat: "js", id: "esm", name: "ES modules", test: () => "noModule" in document.createElement("script") },
  { cat: "js", id: "optional", name: "Optional chaining and ??", test: () => syntax("const a = {}; return a?.b ?? 1") },
  { cat: "js", id: "classfields", name: "Private class fields", test: () => syntax("class A { #x = 1; static y = 2; m() { return this.#x } }") },
  { cat: "js", id: "bigint", name: "BigInt", test: () => typeof BigInt === "function" },
  { cat: "js", id: "asyncgen", name: "Async generators and for await", test: () => syntax("async function* g() { yield 1 } return (async () => { for await (const x of g()) {} })") },
  { cat: "js", id: "structured", name: "structuredClone", test: () => typeof structuredClone === "function" },
  { cat: "js", id: "intlseg", name: "Intl.Segmenter", test: () => typeof Intl !== "undefined" && "Segmenter" in Intl },
  { cat: "js", id: "arrayat", name: "Array.prototype.at / findLast", test: () => typeof [].at === "function" && "findLast" in [] },
  { cat: "js", id: "groupby", name: "Object.groupBy", test: () => "groupBy" in Object },
  { cat: "js", id: "setmethods", name: "Set methods (union, intersection)", test: () => "union" in Set.prototype },
  { cat: "js", id: "withresolvers", name: "Promise.withResolvers", test: () => "withResolvers" in Promise },
  { cat: "js", id: "iterhelpers", name: "Iterator helpers", test: () => has(w(), "Iterator") && has((w().Iterator as { prototype: object }).prototype, "map") },
  { cat: "js", id: "temporal", name: "Temporal", test: () => has(w(), "Temporal") },
  { cat: "js", id: "decorators", name: "Decorators", test: () => syntax("@d class A {} function d() {}") },
  { cat: "js", id: "regexv", name: "RegExp v flag", test: () => syntax("return /[\\p{L}--[a-z]]/v") },
  // WebAssembly
  { cat: "wasm", id: "wasm", name: "WebAssembly", test: () => typeof WebAssembly === "object" },
  { cat: "wasm", id: "wasmstream", name: "Streaming compilation", test: () => typeof WebAssembly === "object" && "instantiateStreaming" in WebAssembly },
  { cat: "wasm", id: "simd", name: "SIMD", test: () => wasm([...H, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]) },
  { cat: "wasm", id: "rsimd", name: "Relaxed SIMD", test: () => wasm([...H, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11]) },
  { cat: "wasm", id: "threads", name: "Threads (shared memory)", test: () => typeof SharedArrayBuffer !== "undefined" && wasm([...H, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 5, 4, 1, 3, 1, 1, 10, 11, 1, 9, 0, 65, 0, 254, 16, 2, 0, 26, 11]) },
  { cat: "wasm", id: "bulk", name: "Bulk memory", test: () => wasm([...H, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 5, 3, 1, 0, 1, 10, 14, 1, 12, 0, 65, 0, 65, 0, 65, 0, 252, 10, 0, 0, 11]) },
  { cat: "wasm", id: "exceptions", name: "Exception handling", test: () => wasm([...H, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 8, 1, 6, 0, 6, 64, 25, 11, 11]) },
  { cat: "wasm", id: "multivalue", name: "Multi-value", test: () => wasm([...H, 1, 6, 1, 96, 0, 2, 127, 127, 3, 2, 1, 0, 10, 8, 1, 6, 0, 65, 0, 65, 0, 11]) },
  { cat: "wasm", id: "reftypes", name: "Reference types", test: () => wasm([...H, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 7, 1, 5, 0, 208, 112, 26, 11]) },
  { cat: "wasm", id: "satconv", name: "Non-trapping float-to-int", test: () => wasm([...H, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 12, 1, 10, 0, 67, 0, 0, 0, 0, 252, 0, 26, 11]) },
  { cat: "wasm", id: "signext", name: "Sign extension", test: () => wasm([...H, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 8, 1, 6, 0, 65, 0, 192, 26, 11]) },
  { cat: "wasm", id: "tailcall", name: "Tail calls", test: () => wasm([...H, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 6, 1, 4, 0, 18, 0, 11]) },
  { cat: "wasm", id: "gc", name: "Garbage collection (WasmGC)", test: () => wasm([...H, 1, 5, 1, 95, 1, 120, 0]) },
  { cat: "wasm", id: "mem64", name: "Memory64", test: () => wasm([...H, 5, 3, 1, 4, 0]) },
  { cat: "wasm", id: "jspi", name: "JS Promise Integration", test: () => typeof WebAssembly === "object" && "Suspending" in WebAssembly },
  // Graphics
  { cat: "gfx", id: "canvas", name: "Canvas 2D", test: () => !!document.createElement("canvas").getContext("2d") },
  { cat: "gfx", id: "webgl", name: "WebGL", test: () => !!document.createElement("canvas").getContext("webgl") },
  { cat: "gfx", id: "webgl2", name: "WebGL 2", test: () => !!document.createElement("canvas").getContext("webgl2") },
  {
    cat: "gfx",
    id: "webgpu",
    name: "WebGPU (adapter available)",
    test: async () => {
      const gpu = n().gpu as { requestAdapter?: () => Promise<unknown> } | undefined;
      if (!gpu?.requestAdapter) return false;
      try {
        return !!(await Promise.race([gpu.requestAdapter(), new Promise((r) => setTimeout(() => r(null), 3000))]));
      } catch {
        return false;
      }
    },
  },
  { cat: "gfx", id: "offscreen", name: "OffscreenCanvas", test: () => typeof OffscreenCanvas !== "undefined" },
  { cat: "gfx", id: "imagebitmap", name: "createImageBitmap", test: () => "createImageBitmap" in window },
  { cat: "gfx", id: "p3", name: "Wide colour (Display P3) screen", test: () => matchMedia("(color-gamut: p3)").matches },
  { cat: "gfx", id: "hdr", name: "HDR screen", test: () => matchMedia("(dynamic-range: high)").matches },
  { cat: "gfx", id: "webp", name: "WebP images", test: () => img("data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA") },
  { cat: "gfx", id: "avif", name: "AVIF images", test: () => img("data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A=") },
  { cat: "gfx", id: "jxl", name: "JPEG XL images", test: () => img("data:image/jxl;base64,/woIAAAMABKIAgC4AF3lEgAAFSqjjBu8nOv58kOHxbSN6wxttW1hSaLIODZJJ3BIEkkaoCUzGM6qJAE=") },
  // Media
  { cat: "media", id: "webaudio", name: "Web Audio", test: () => "AudioContext" in window },
  { cat: "media", id: "worklet", name: "AudioWorklet", test: () => "AudioWorkletNode" in window },
  { cat: "media", id: "recorder", name: "MediaRecorder", test: () => "MediaRecorder" in window },
  { cat: "media", id: "webcodecs", name: "WebCodecs (VideoEncoder)", test: () => "VideoEncoder" in window },
  { cat: "media", id: "audiocodecs", name: "WebCodecs (AudioEncoder)", test: () => "AudioEncoder" in window },
  { cat: "media", id: "mse", name: "Media Source Extensions", test: () => "MediaSource" in window || "ManagedMediaSource" in window },
  { cat: "media", id: "pip", name: "Picture-in-Picture", test: () => "pictureInPictureEnabled" in document },
  { cat: "media", id: "docpip", name: "Document Picture-in-Picture", test: () => "documentPictureInPicture" in window },
  { cat: "media", id: "eme", name: "Encrypted Media (DRM)", test: () => "requestMediaKeySystemAccess" in navigator },
  { cat: "media", id: "h264", name: "H.264 video", test: () => media('video/mp4; codecs="avc1.42E01E"') },
  { cat: "media", id: "hevc", name: "HEVC / H.265 video", test: () => media('video/mp4; codecs="hvc1.1.6.L93.B0"') || mse('video/mp4; codecs="hvc1.1.6.L93.B0"') },
  { cat: "media", id: "vp9", name: "VP9 video", test: () => media('video/webm; codecs="vp9"') },
  { cat: "media", id: "av1", name: "AV1 video", test: () => media('video/mp4; codecs="av01.0.05M.08"') || mse('video/mp4; codecs="av01.0.05M.08"') },
  { cat: "media", id: "opus", name: "Opus audio", test: () => media('audio/webm; codecs="opus"') || media('audio/ogg; codecs="opus"') },
  { cat: "media", id: "aac", name: "AAC audio", test: () => media('audio/mp4; codecs="mp4a.40.2"') },
  { cat: "media", id: "flac", name: "FLAC audio", test: () => media("audio/flac") },
  { cat: "media", id: "speechsyn", name: "Speech synthesis", test: () => "speechSynthesis" in window },
  { cat: "media", id: "speechrec", name: "Speech recognition", test: () => "SpeechRecognition" in window || "webkitSpeechRecognition" in window },
  { cat: "media", id: "display", name: "Screen capture", test: () => !!navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices },
  // Storage and files
  { cat: "storage", id: "idb", name: "IndexedDB", test: () => "indexedDB" in window },
  { cat: "storage", id: "cache", name: "Cache API", test: () => "caches" in window },
  { cat: "storage", id: "opfs", name: "Origin private file system", test: () => !!navigator.storage && "getDirectory" in navigator.storage },
  { cat: "storage", id: "estimate", name: "Storage estimate", test: () => !!navigator.storage && "estimate" in navigator.storage },
  { cat: "storage", id: "persist", name: "Persistent storage", test: () => !!navigator.storage && "persist" in navigator.storage },
  {
    cat: "storage",
    id: "local",
    name: "localStorage",
    test: () => {
      try {
        localStorage.setItem("__t", "1");
        localStorage.removeItem("__t");
        return true;
      } catch {
        return false;
      }
    },
  },
  { cat: "storage", id: "cookies", name: "Cookies enabled", test: () => navigator.cookieEnabled },
  { cat: "storage", id: "fsa", name: "File System Access (open/save pickers)", test: () => "showOpenFilePicker" in window },
  { cat: "storage", id: "dirpicker", name: "Directory picker", test: () => "showDirectoryPicker" in window },
  { cat: "storage", id: "compression", name: "Compression Streams (gzip)", test: () => typeof CompressionStream !== "undefined" },
  {
    cat: "storage",
    id: "brotli",
    name: "Compression Streams (brotli)",
    test: () => {
      try {
        new CompressionStream("brotli" as CompressionFormat);
        return true;
      } catch {
        return false;
      }
    },
  },
  { cat: "storage", id: "blobstream", name: "Blob.stream()", test: () => typeof Blob !== "undefined" && "stream" in Blob.prototype },
  // Workers and performance
  { cat: "workers", id: "worker", name: "Web Workers", test: () => typeof Worker !== "undefined" },
  { cat: "workers", id: "sharedworker", name: "Shared Workers", test: () => "SharedWorker" in window },
  { cat: "workers", id: "sw", name: "Service Workers", test: () => "serviceWorker" in navigator },
  { cat: "workers", id: "sab", name: "SharedArrayBuffer", test: () => typeof SharedArrayBuffer !== "undefined" },
  { cat: "workers", id: "coi", name: "Cross-origin isolated page", test: () => !!w().crossOriginIsolated },
  { cat: "workers", id: "waitasync", name: "Atomics.waitAsync", test: () => typeof Atomics !== "undefined" && "waitAsync" in Atomics },
  { cat: "workers", id: "broadcast", name: "BroadcastChannel", test: () => "BroadcastChannel" in window },
  { cat: "workers", id: "ric", name: "requestIdleCallback", test: () => "requestIdleCallback" in window },
  { cat: "workers", id: "scheduler", name: "Scheduler API (postTask)", test: () => has(w(), "scheduler") && has(w().scheduler, "postTask") },
  { cat: "workers", id: "compute", name: "Compute Pressure", test: () => "PressureObserver" in window },
  // Network
  { cat: "net", id: "fetchstream", name: "Fetch upload streams", test: () => { try { let dup = false; const r = new Request("data:,", { method: "POST", body: new ReadableStream(), get duplex() { dup = true; return "half"; } } as RequestInit); return dup && !r.headers.has("Content-Type"); } catch { return false; } } },
  { cat: "net", id: "websocket", name: "WebSocket", test: () => "WebSocket" in window },
  { cat: "net", id: "webtransport", name: "WebTransport", test: () => "WebTransport" in window },
  { cat: "net", id: "webrtc", name: "WebRTC", test: () => "RTCPeerConnection" in window },
  { cat: "net", id: "beacon", name: "Beacon", test: () => "sendBeacon" in navigator },
  { cat: "net", id: "push", name: "Push API", test: () => "PushManager" in window },
  { cat: "net", id: "bgsync", name: "Background Sync", test: () => "SyncManager" in window },
  { cat: "net", id: "bgfetch", name: "Background Fetch", test: () => "BackgroundFetchManager" in window },
  { cat: "net", id: "netinfo", name: "Network Information", test: () => "connection" in navigator },
  // Device
  { cat: "device", id: "bluetooth", name: "Web Bluetooth", test: () => "bluetooth" in navigator },
  { cat: "device", id: "usb", name: "WebUSB", test: () => "usb" in navigator },
  { cat: "device", id: "serial", name: "Web Serial", test: () => "serial" in navigator },
  { cat: "device", id: "hid", name: "WebHID", test: () => "hid" in navigator },
  { cat: "device", id: "nfc", name: "Web NFC", test: () => "NDEFReader" in window },
  { cat: "device", id: "midi", name: "Web MIDI", test: () => "requestMIDIAccess" in navigator },
  { cat: "device", id: "gamepad", name: "Gamepad", test: () => "getGamepads" in navigator },
  { cat: "device", id: "xr", name: "WebXR", test: () => "xr" in navigator },
  { cat: "device", id: "geo", name: "Geolocation", test: () => "geolocation" in navigator },
  { cat: "device", id: "orientation", name: "Device orientation", test: () => "DeviceOrientationEvent" in window },
  { cat: "device", id: "sensors", name: "Generic Sensors", test: () => "Accelerometer" in window },
  { cat: "device", id: "vibrate", name: "Vibration", test: () => "vibrate" in navigator },
  { cat: "device", id: "battery", name: "Battery status", test: () => "getBattery" in navigator },
  { cat: "device", id: "wakelock", name: "Screen Wake Lock", test: () => "wakeLock" in navigator },
  { cat: "device", id: "touch", name: "Touch screen", test: () => navigator.maxTouchPoints > 0 },
  // UI and DOM
  { cat: "ui", id: "viewtrans", name: "View Transitions", test: () => "startViewTransition" in document },
  { cat: "ui", id: "popover", name: "Popover API", test: () => "popover" in HTMLElement.prototype },
  { cat: "ui", id: "dialog", name: "<dialog>", test: () => typeof HTMLDialogElement === "function" },
  { cat: "ui", id: "customel", name: "Custom elements", test: () => "customElements" in window },
  { cat: "ui", id: "dsd", name: "Declarative Shadow DOM", test: () => "shadowRootMode" in HTMLTemplateElement.prototype },
  { cat: "ui", id: "resizeobs", name: "ResizeObserver", test: () => "ResizeObserver" in window },
  { cat: "ui", id: "waapi", name: "Web Animations", test: () => "animate" in Element.prototype },
  { cat: "ui", id: "eyedropper", name: "EyeDropper", test: () => "EyeDropper" in window },
  { cat: "ui", id: "fullscreen", name: "Fullscreen", test: () => "requestFullscreen" in document.documentElement },
  { cat: "ui", id: "pointerlock", name: "Pointer Lock", test: () => "requestPointerLock" in document.documentElement },
  { cat: "ui", id: "clipread", name: "Async clipboard (write)", test: () => !!navigator.clipboard && "write" in navigator.clipboard },
  { cat: "ui", id: "share", name: "Web Share", test: () => "share" in navigator },
  { cat: "ui", id: "notify", name: "Notifications", test: () => "Notification" in window },
  { cat: "ui", id: "badge", name: "App badge", test: () => "setAppBadge" in navigator },
  { cat: "ui", id: "idle", name: "Idle detection", test: () => "IdleDetector" in window },
  { cat: "ui", id: "payment", name: "Payment Request", test: () => "PaymentRequest" in window },
  { cat: "ui", id: "webauthn", name: "WebAuthn / passkeys", test: () => "PublicKeyCredential" in window },
  { cat: "ui", id: "navapi", name: "Navigation API", test: () => "navigation" in window },
  // CSS
  { cat: "css", id: "container", name: "Container queries", test: () => css("container-type: inline-size") },
  { cat: "css", id: "has", name: ":has()", test: () => css("selector(:has(a))") },
  { cat: "css", id: "nesting", name: "Nesting", test: () => css("selector(&)") },
  { cat: "css", id: "subgrid", name: "Subgrid", test: () => css("grid-template-columns: subgrid") },
  { cat: "css", id: "anchor", name: "Anchor positioning", test: () => css("anchor-name: --a") },
  { cat: "css", id: "colormix", name: "color-mix()", test: () => css("color: color-mix(in srgb, red, blue)") },
  { cat: "css", id: "oklch", name: "OKLCH colours", test: () => css("color: oklch(70% 0.1 200)") },
  { cat: "css", id: "relcolor", name: "Relative colours", test: () => css("color: rgb(from red r g b)") },
  { cat: "css", id: "scrolltl", name: "Scroll-driven animations", test: () => css("animation-timeline: scroll()") },
  { cat: "css", id: "balance", name: "text-wrap: balance", test: () => css("text-wrap: balance") },
  { cat: "css", id: "field", name: "field-sizing", test: () => css("field-sizing: content") },
  { cat: "css", id: "property", name: "@property (registerProperty)", test: () => typeof CSS !== "undefined" && "registerProperty" in CSS },
  { cat: "css", id: "layers", name: "Cascade layers", test: () => typeof CSSLayerBlockRule !== "undefined" },
  { cat: "css", id: "scope", name: "@scope", test: () => "CSSScopeRule" in window },
  { cat: "css", id: "starting", name: "@starting-style", test: () => "CSSStartingStyleRule" in window },
  { cat: "css", id: "interpolate", name: "interpolate-size", test: () => css("interpolate-size: allow-keywords") },
  { cat: "css", id: "houdini", name: "CSS Paint API", test: () => typeof CSS !== "undefined" && "paintWorklet" in CSS },
  // Built-in AI
  { cat: "ai", id: "prompt", name: "Prompt API (LanguageModel)", test: () => "LanguageModel" in window },
  { cat: "ai", id: "summarizer", name: "Summarizer", test: () => "Summarizer" in window },
  { cat: "ai", id: "translator", name: "Translator", test: () => "Translator" in window },
  { cat: "ai", id: "langdetect", name: "Language Detector", test: () => "LanguageDetector" in window },
  { cat: "ai", id: "writer", name: "Writer / Rewriter", test: () => "Writer" in window || "Rewriter" in window },
  { cat: "ai", id: "webnn", name: "WebNN", test: () => "ml" in navigator },
];

export const CATS = ["js", "wasm", "gfx", "media", "storage", "workers", "net", "device", "ui", "css", "ai"] as const;
