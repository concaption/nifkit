// Global names for the JavaScript linter's environments (ES built-ins come from ecmaVersion).
export const BROWSER_GLOBALS =
  "window self document navigator location history screen console localStorage sessionStorage indexedDB caches crypto performance fetch Request Response Headers FormData URL URLSearchParams Blob File FileList FileReader AbortController AbortSignal Event CustomEvent EventTarget MessageChannel MessageEvent BroadcastChannel WebSocket Worker SharedWorker ServiceWorker XMLHttpRequest TextEncoder TextDecoder DOMParser XMLSerializer Node NodeList Element HTMLElement HTMLInputElement HTMLCanvasElement HTMLImageElement HTMLAnchorElement HTMLFormElement HTMLDivElement HTMLButtonElement HTMLSelectElement HTMLTextAreaElement HTMLVideoElement HTMLAudioElement SVGElement Text Comment DocumentFragment ShadowRoot Range Selection MutationObserver IntersectionObserver ResizeObserver PerformanceObserver Image Audio Option Notification KeyboardEvent MouseEvent PointerEvent TouchEvent FocusEvent InputEvent WheelEvent DragEvent ClipboardEvent ErrorEvent ProgressEvent setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback queueMicrotask structuredClone atob btoa alert confirm prompt print open close focus blur scrollTo scrollBy getComputedStyle matchMedia getSelection customElements innerWidth innerHeight outerWidth outerHeight devicePixelRatio scrollX scrollY pageXOffset pageYOffset addEventListener removeEventListener dispatchEvent postMessage name frames parent top opener origin isSecureContext createImageBitmap reportError ImageData ImageBitmap OffscreenCanvas CanvasRenderingContext2D WebGLRenderingContext Path2D DOMRect DOMMatrix Intl globalThis"
    .split(" ");
export const NODE_GLOBALS =
  "process require module exports __dirname __filename Buffer global setImmediate clearImmediate setTimeout clearTimeout setInterval clearInterval queueMicrotask structuredClone console URL URLSearchParams TextEncoder TextDecoder AbortController AbortSignal fetch Request Response Headers FormData Blob performance crypto EventTarget Event MessageChannel BroadcastChannel WebAssembly atob btoa globalThis"
    .split(" ");
export const WORKER_GLOBALS = "self postMessage importScripts onmessage close console fetch setTimeout clearTimeout setInterval clearInterval crypto performance caches indexedDB location navigator URL URLSearchParams Blob File FileReader TextEncoder TextDecoder Request Response Headers AbortController structuredClone atob btoa queueMicrotask OffscreenCanvas ImageData createImageBitmap globalThis".split(" ");
export const JEST_GLOBALS = "describe it test expect beforeEach afterEach beforeAll afterAll jest vi".split(" ");

/** Extra rules (beyond eslint:recommended) in the "Strict" preset. */
export const STRICT_EXTRA = [
  "eqeqeq",
  "no-var",
  "prefer-const",
  "no-implicit-globals",
  "no-eval",
  "no-implied-eval",
  "no-new-func",
  "no-throw-literal",
  "no-return-assign",
  "no-self-compare",
  "no-template-curly-in-string",
  "no-unmodified-loop-condition",
  "no-unused-expressions",
  "no-use-before-define",
  "no-shadow",
  "no-console",
  "no-alert",
  "no-param-reassign",
  "default-case-last",
  "curly",
  "dot-notation",
  "prefer-template",
  "object-shorthand",
  "require-await",
  "no-await-in-loop",
  "no-promise-executor-return",
  "array-callback-return",
  "consistent-return",
];
