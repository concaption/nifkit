"use client";
// Built-in sample files so file tools are not empty on arrival ("Try a sample").

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f97316"/><stop offset="1" stop-color="#db2777"/></linearGradient></defs>
  <rect width="512" height="512" rx="112" fill="url(#g)"/>
  <path d="M150 360 L256 140 L362 360 Z" fill="none" stroke="#ffffff" stroke-width="40" stroke-linejoin="round"/>
  <circle cx="256" cy="300" r="34" fill="#ffffff"/>
</svg>`;

const ICONS: [string, string][] = [
  ["home", `<path d="M8 30 L32 10 L56 30 V54 H8 Z" fill="#2563eb"/><rect x="26" y="38" width="12" height="16" fill="#fff"/>`],
  ["star", `<path d="M32 6 L39 24 L58 25 L43 37 L48 56 L32 45 L16 56 L21 37 L6 25 L25 24 Z" fill="#f59e0b"/>`],
  ["heart", `<path d="M32 54 C10 40 4 28 10 18 C16 8 28 10 32 18 C36 10 48 8 54 18 C60 28 54 40 32 54 Z" fill="#e11d48"/>`],
  ["leaf", `<path d="M10 54 C10 24 30 8 56 8 C56 36 40 54 10 54 Z" fill="#16a34a"/><path d="M12 52 L44 20" stroke="#fff" stroke-width="3"/>`],
  ["chat", `<rect x="6" y="10" width="52" height="36" rx="10" fill="#7c3aed"/><path d="M18 46 L14 58 L30 46 Z" fill="#7c3aed"/>`],
  ["bell", `<path d="M14 44 C18 40 18 34 18 26 C18 16 24 10 32 10 C40 10 46 16 46 26 C46 34 46 40 50 44 Z" fill="#0891b2"/><circle cx="32" cy="50" r="6" fill="#0891b2"/>`],
];

/** A square SVG logo file. */
export function sampleLogo(): File {
  return new File([LOGO], "sample-logo.svg", { type: "image/svg+xml" });
}

/** Six small SVG icons (for sprite sheets). */
export function sampleIcons(): File[] {
  return ICONS.map(([n, body]) => new File([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">${body}</svg>`], `${n}.svg`, { type: "image/svg+xml" }));
}

/** A colourful landscape photo-like PNG (sky, sun, hills, sea), drawn on a canvas. */
export async function samplePhoto(): Promise<File> {
  const w = 960, h = 640;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const x = cv.getContext("2d")!;
  const sky = x.createLinearGradient(0, 0, 0, h * 0.6);
  sky.addColorStop(0, "#1e3a8a");
  sky.addColorStop(0.55, "#c026d3");
  sky.addColorStop(1, "#fb923c");
  x.fillStyle = sky;
  x.fillRect(0, 0, w, h);
  x.fillStyle = "#fde047";
  x.beginPath();
  x.arc(w * 0.68, h * 0.5, 70, 0, Math.PI * 2);
  x.fill();
  const hill = (y: number, amp: number, col: string, ph: number) => {
    x.fillStyle = col;
    x.beginPath();
    x.moveTo(0, h);
    for (let i = 0; i <= w; i += 8) x.lineTo(i, y + Math.sin(i / 90 + ph) * amp + Math.sin(i / 37 + ph * 2) * amp * 0.3);
    x.lineTo(w, h);
    x.fill();
  };
  hill(h * 0.58, 26, "#7c2d12", 1);
  hill(h * 0.66, 22, "#14532d", 2.5);
  hill(h * 0.76, 18, "#166534", 4);
  x.fillStyle = "#0e7490";
  x.fillRect(0, h * 0.86, w, h * 0.14);
  const blob: Blob = await new Promise((r) => cv.toBlob((b) => r(b!), "image/png"));
  return new File([blob], "sample-landscape.png", { type: "image/png" });
}
