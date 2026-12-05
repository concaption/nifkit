// Sample inputs for the "Try sample files" buttons in the files pack. Everything is generated
// in the browser (canvas images, text, JSON, CSV, SVG, a ZIP built from them), nothing is fetched.
import { buildZip } from "./archive";
import type { Entry } from "./entries";

const DAY = 86_400_000;
const PALETTES: [string, string, string][] = [
  ["#0ea5e9", "#f0abfc", "Beach"],
  ["#22c55e", "#fde68a", "Meadow"],
  ["#f97316", "#7c3aed", "Sunset"],
  ["#64748b", "#e2e8f0", "Fog"],
  ["#be123c", "#fbbf24", "Autumn"],
  ["#0f766e", "#99f6e4", "Lagoon"],
];

async function canvasImage(w: number, h: number, [a, b, label]: [string, string, string], type: "image/jpeg" | "image/png") {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, a);
  grad.addColorStop(1, b);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.beginPath();
  g.arc(w * 0.72, h * 0.3, Math.min(w, h) * 0.16, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(0,0,0,0.25)";
  g.beginPath();
  g.moveTo(0, h);
  g.lineTo(w * 0.35, h * 0.55);
  g.lineTo(w * 0.6, h * 0.8);
  g.lineTo(w * 0.85, h * 0.5);
  g.lineTo(w, h);
  g.fill();
  g.fillStyle = "#fff";
  g.font = `600 ${Math.round(Math.min(w, h) / 9)}px system-ui, sans-serif`;
  g.fillText(label, Math.round(w * 0.06), Math.round(h * 0.18));
  return new Promise<Blob>((r) => cv.toBlob((x) => r(x!), type, 0.88));
}

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#f97316"/><path d="M288 64 128 288h112l-16 160 160-224H272z" fill="#fff"/></svg>`;

const file = (data: BlobPart, name: string, type: string, age: number) => new File([data], name, { type, lastModified: Date.now() - age * DAY });

/** Six photos (JPEG/PNG, mixed sizes and orientations) plus one SVG. */
export async function sampleImages(root = "sample-photos"): Promise<Entry[]> {
  const sizes: [number, number][] = [
    [1600, 1067],
    [1200, 1600],
    [1400, 1400],
    [1920, 1080],
    [1080, 1350],
    [1280, 853],
  ];
  const out: Entry[] = [];
  for (let i = 0; i < PALETTES.length; i++) {
    const [w, h] = sizes[i];
    const png = i === 3;
    const name = `${PALETTES[i][2].toLowerCase()}.${png ? "png" : "jpg"}`;
    const blob = await canvasImage(w, h, PALETTES[i], png ? "image/png" : "image/jpeg");
    out.push({ file: file(blob, name, blob.type, 30 - i * 4), path: `${root}/${name}` });
  }
  out.push({ file: file(SVG, "logo.svg", "image/svg+xml", 2), path: `${root}/logo.svg` });
  return out;
}

const README = `# Sample project

A small folder made up by Nifkit so you can try the file tools without your own files.

- src: a tiny script and a stylesheet
- data: JSON and CSV
- images: two photos (one is an exact duplicate) and an SVG logo
`;
const APP = `// Greets every user in data/users.json\nimport users from "../data/users.json";\n\nfor (const u of users) {\n  console.log(\`Hello, \${u.name}!\`);\n}\n`;
const CSS = `:root {\n  --brand: #f97316;\n}\n\nbody {\n  font-family: system-ui, sans-serif;\n  color: #1f2937;\n}\n`;
const USERS = JSON.stringify(
  [
    { id: 1, name: "Ada Lovelace", email: "ada@example.com", role: "admin" },
    { id: 2, name: "Alan Turing", email: "alan@example.com", role: "editor" },
    { id: 3, name: "Grace Hopper", email: "grace@example.com", role: "viewer" },
  ],
  null,
  2,
);
const CSV = ["month,visits,signups", ...Array.from({ length: 24 }, (_, i) => `2026-${String((i % 12) + 1).padStart(2, "0")},${1200 + ((i * 337) % 900)},${40 + ((i * 53) % 60)}`)].join("\n");
const NOTES = "Shopping list\n- coffee\n- oat milk\n- bread\n";

/** A small project folder: text, code, data, images, an SVG and two exact duplicates. */
export async function sampleFolder(root = "sample-project"): Promise<Entry[]> {
  const beach = await canvasImage(1600, 1067, PALETTES[0], "image/jpeg");
  const meadow = await canvasImage(1200, 800, PALETTES[1], "image/jpeg");
  const items: [string, BlobPart, string, number][] = [
    ["README.md", README, "text/markdown", 40],
    ["src/app.js", APP, "text/javascript", 12],
    ["src/styles.css", CSS, "text/css", 12],
    ["data/users.json", USERS, "application/json", 9],
    ["data/report.csv", CSV, "text/csv", 3],
    ["images/beach.jpg", beach, "image/jpeg", 60],
    ["images/beach (copy).jpg", beach, "image/jpeg", 5],
    ["images/meadow.jpg", meadow, "image/jpeg", 55],
    ["images/logo.svg", SVG, "image/svg+xml", 20],
    ["notes.txt", NOTES, "text/plain", 1],
    ["archive/old-notes.txt", NOTES, "text/plain", 90],
  ];
  return items.map(([p, data, type, age]) => ({ file: file(data, p.split("/").pop()!, type, age), path: `${root}/${p}` }));
}

/** sampleFolder packed as a ZIP file. */
export async function sampleZip(): Promise<File> {
  const entries = await sampleFolder();
  const blob = await buildZip(entries.map((e) => ({ path: e.path, data: e.file, date: new Date(e.file.lastModified) })));
  return new File([blob], "sample-project.zip", { type: "application/zip", lastModified: Date.now() });
}

/** One photo, for single-file tools. */
export async function samplePhoto(): Promise<File> {
  const blob = await canvasImage(1600, 1067, PALETTES[0], "image/jpeg");
  return file(blob, "beach.jpg", "image/jpeg", 3);
}

/** Two versions of the same CSV with a few edited values, for file-compare. */
export function samplePair(): [File, File] {
  const b = CSV.replace("2026-03,1874", "2026-03,1847");
  return [file(CSV, "report.csv", "text/csv", 10), file(b + "\n2027-01,1500,61", "report (edited).csv", "text/csv", 1)];
}
