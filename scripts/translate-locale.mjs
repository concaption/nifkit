#!/usr/bin/env node
// Machine-translates the English string files into new locales with the `claude` CLI.
// Usage: node scripts/translate-locale.mjs <loc,loc,...> [--jobs 10] [--only pack] [--missing]
// --missing: keep the existing locale file and translate only the keys it lacks (new English strings).
// Work is cached per chunk in .translate-cache/<loc>/ (gitignored), so a rerun resumes.
// Each chunk is checked (same keys, same {placeholders}, same number of "|") and retried on failure.
// Outputs: src/messages/<loc>.json and src/messages/tools/<pack>/<loc>.json.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const MSG = join(ROOT, "src/messages");
const CACHE = join(ROOT, ".translate-cache");

const LANGS = {
  de: "German",
  pt: "Brazilian Portuguese",
  ko: "Korean",
  vi: "Vietnamese",
  pl: "Polish",
  te: "Telugu",
  ta: "Tamil",
  kn: "Kannada",
  bho: "Bhojpuri (Devanagari script)",
  mai: "Maithili (Devanagari script)",
  zh: "Simplified Chinese",
  ja: "Japanese",
  es: "Spanish",
  fr: "French",
  ar: "Arabic",
  ur: "Urdu",
  hi: "Hindi",
  skr: "Saraiki (Shahmukhi script, right to left)",
};
// Extra per-language guidance appended to the prompt.
const NOTES = {
  skr: `Write real Saraiki as spoken in South Punjab (Multan, Bahawalpur, Dera Ghazi Khan), not Urdu and not standard Punjabi. Use standard Saraiki Shahmukhi orthography with the Saraiki letters where the word has them (ٻ ڄ ݙ ڳ ݨ). Use Saraiki grammar and function words (for example "دا/دی/دے" for possessives, Saraiki verb forms such as "کرو", "ڄاݨو", "ݙیکھو", "ہووے", "تھیسی", "ہن"), but keep it plain and easy for any Saraiki reader. Keep technical and product terms readable in their usual form (PDF, JSON, CSV, QR, URL, Base64, CSS, HTML), and keep common loanwords such as فائل or ڈیٹا where Saraiki speakers use them. Digits stay as Western digits.`,
};
// Scripts that cost more tokens get smaller chunks.
const SMALL = new Set(["te", "ta", "kn", "bho", "mai", "ko", "hi", "ur", "ar", "ja", "zh", "skr"]);
// Low-resource languages: a stronger model, plus a related language's text as a reference.
const STRONG = new Set(["bho", "mai", "skr"]);
const REF = { bho: ["hi", "Hindi"], mai: ["hi", "Hindi"], skr: ["ur", "Urdu"] };

const args = process.argv.slice(2);
const locales = (args[0] || "").split(",").filter(Boolean);
const jobs = Number(args[args.indexOf("--jobs") + 1]) || 10;
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const missingOnly = args.includes("--missing");

/** The parts of `en` whose keys are absent from `have` (same nesting). */
function missing(en, have) {
  const out = {};
  for (const [k, v] of Object.entries(en)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const sub = missing(v, have && typeof have[k] === "object" ? have[k] : undefined);
      if (Object.keys(sub).length) out[k] = sub;
    } else if (!have || !(k in have)) out[k] = v;
  }
  return out;
}
for (const l of locales) if (!LANGS[l]) throw new Error(`unknown locale ${l}`);

const flat = (o, pre = "", out = {}) => {
  for (const [k, v] of Object.entries(o ?? {})) {
    const key = pre ? `${pre}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flat(v, key, out);
    else out[key] = Array.isArray(v) ? JSON.stringify(v) : String(v);
  }
  return out;
};
const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(",");
const pipes = (s) => (s.match(/\|/g) || []).length;

/** Splits an object into chunks of whole top-level keys, each under `max` bytes of JSON. */
function chunk(obj, max) {
  const out = [];
  let cur = {};
  let size = 0;
  for (const [k, v] of Object.entries(obj)) {
    const s = JSON.stringify(v).length;
    if (size && size + s > max) (out.push(cur), (cur = {}), (size = 0));
    cur[k] = v;
    size += s;
  }
  if (size) out.push(cur);
  return out;
}

function check(en, tr) {
  const a = flat(en);
  const b = flat(tr);
  const errs = [];
  for (const k of Object.keys(a)) {
    if (!(k in b)) errs.push(`missing key ${k}`);
    else if (ph(a[k]) !== ph(b[k])) errs.push(`placeholders differ in ${k}: need ${ph(a[k]) || "none"}`);
    else if (pipes(a[k]) !== pipes(b[k])) errs.push(`"|" count differs in ${k}: need ${pipes(a[k])}`);
  }
  for (const k of Object.keys(b)) if (!(k in a)) errs.push(`extra key ${k}`);
  return errs.slice(0, 15);
}

const SYSTEM = `You translate the UI strings of Nifkit, a website of free tools that run in the browser (PDF, image, text, developer, design and business tools). You are given a JSON object of English strings. Return the same JSON object with every string value translated. Rules:
- Output only the JSON object. No code fences, no comments, no explanation.
- Keep every key exactly as is, at the same nesting. Never add or drop keys.
- Keep {placeholders} exactly (same names, untranslated). Keep "|" separators: the same number of "|" in each value; you may reorder the words between them only if the sentence needs it.
- Keep unchanged: brand and product names (Nifkit, PDF, JSON, CSV, Base64, Excel, Google, etc.), file extensions, code, units, regex, keyboard keys, URLs, HTML tags, Markdown syntax, emoji, and strings that are only symbols or codes.
- Write short, natural, everyday UI language a local user would expect, not a literal word-for-word rendering. Use the common local term for technical words where one exists; otherwise keep the English term.
- Values that are JSON arrays: translate their string items, keep the array shape.`;

function run(model, prompt) {
  return new Promise((resolve, reject) => {
    const p = spawn(
      "claude",
      ["-p", "--model", model, "--system-prompt", SYSTEM, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence", "--disable-slash-commands"],
      { cwd: CACHE, stdio: ["pipe", "pipe", "pipe"] },
    );
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => p.kill("SIGTERM"), 15 * 60 * 1000);
    p.on("close", (code) => (clearTimeout(timer), code === 0 ? resolve(out) : reject(new Error(`claude exit ${code}: ${err.slice(0, 300)}`))));
    p.stdin.end(prompt);
  });
}

function parse(text) {
  const s = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(s);
}

async function translate(task) {
  const { loc, en, ref, file } = task;
  if (existsSync(file)) {
    try {
      const done = JSON.parse(readFileSync(file, "utf8"));
      if (!check(en, done).length) return done;
    } catch {}
  }
  const model = STRONG.has(loc) ? "opus" : "sonnet";
  let feedback = "";
  for (let attempt = 1; attempt <= 4; attempt++) {
    let prompt = `Translate into ${LANGS[loc]}.\n`;
    if (NOTES[loc]) prompt += `\n${NOTES[loc]}\n`;
    if (ref) {
      const refName = REF[loc]?.[1] ?? "Hindi";
      prompt += `\nFor reference only, the existing ${refName} translation of the same strings (use it to understand meaning and keep terms consistent, but write real ${LANGS[loc]}, not ${refName}):\n${JSON.stringify(ref)}\n`;
    }
    if (feedback) prompt += `\nYour previous attempt had these problems, fix them:\n${feedback}\n`;
    prompt += `\nEnglish JSON:\n${JSON.stringify(en)}`;
    try {
      const tr = parse(await run(model, prompt));
      const errs = check(en, tr);
      if (!errs.length) {
        writeFileSync(file, JSON.stringify(tr));
        return tr;
      }
      feedback = errs.join("\n");
    } catch (e) {
      feedback = `Output was not a valid JSON object (${String(e.message).slice(0, 200)}).`;
    }
    console.log(`retry ${attempt} ${file.replace(CACHE + "/", "")}: ${feedback.split("\n")[0]}`);
  }
  throw new Error(`failed ${file}`);
}

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj && k in obj).map((k) => [k, obj[k]]));

// Build the task list.
const tasks = [];
const targets = []; // { loc, out, parts: [file...] }
const packs = readdirSync(join(MSG, "tools")).sort();
for (const loc of locales) {
  const max = SMALL.has(loc) ? 9000 : 16000;
  const refCode = REF[loc]?.[0] ?? "hi";
  const sources = [];
  if (!only || only === "site") sources.push(["site", join(MSG, "en.json"), join(MSG, `${loc}.json`), join(MSG, `${refCode}.json`)]);
  for (const p of packs) if (!only || only === p) sources.push([p, join(MSG, "tools", p, "en.json"), join(MSG, "tools", p, `${loc}.json`), join(MSG, "tools", p, `${refCode}.json`)]);
  for (const [name, enPath, out, hiPath] of sources) {
    let en = JSON.parse(readFileSync(enPath, "utf8"));
    let existing = null;
    if (missingOnly) {
      existing = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : {};
      en = missing(en, existing);
      if (!Object.keys(en).length) continue;
    }
    const hi = STRONG.has(loc) && existsSync(hiPath) ? JSON.parse(readFileSync(hiPath, "utf8")) : null;
    // The site file has a few big sections; split them one level further.
    const units = name === "site" ? Object.entries(en).flatMap(([sec, v]) => chunk(v, max).map((c) => ({ [sec]: c }))) : chunk(en, max);
    const dir = join(CACHE, loc, missingOnly ? `${name}.missing` : name);
    mkdirSync(dir, { recursive: true });
    const parts = units.map((u, i) => {
      const file = join(dir, `${i}.json`);
      const ref = hi && (name === "site" ? Object.fromEntries(Object.entries(u).map(([sec, v]) => [sec, pick(hi[sec], Object.keys(v))])) : pick(hi, Object.keys(u)));
      tasks.push({ loc, en: u, ref, file });
      return file;
    });
    targets.push({ loc, name, out, parts, existing });
  }
}

mkdirSync(CACHE, { recursive: true });
console.log(`${tasks.length} chunks for ${locales.join(", ")}, ${jobs} at a time`);
let done = 0;
let failed = 0;
const queue = [...tasks];
await Promise.all(
  Array.from({ length: jobs }, async () => {
    while (queue.length) {
      const t = queue.shift();
      try {
        await translate(t);
      } catch (e) {
        failed++;
        console.log(String(e.message));
      }
      if (++done % 10 === 0 || done === tasks.length) console.log(`${done}/${tasks.length} done, ${failed} failed`);
    }
  }),
);

// Merge chunk files into the locale files (only complete ones).
const deepMerge = (a, b) => {
  for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object" ? deepMerge(a[k], v) : v;
  return a;
};
for (const t of targets) {
  if (!t.parts.every((f) => existsSync(f))) {
    console.log(`incomplete ${t.loc}/${t.name}`);
    continue;
  }
  const merged = t.parts.reduce((acc, f) => deepMerge(acc, JSON.parse(readFileSync(f, "utf8"))), t.existing ? structuredClone(t.existing) : {});
  writeFileSync(t.out, JSON.stringify(merged, null, 2) + "\n");
}
console.log(`finished, ${failed} failed chunks`);
