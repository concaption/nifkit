// "How to use" steps for a tool page. A tool's own steps come from `howto` in its pack's message entry; when a
// locale has none of its own, generic steps are picked from what the tool is (file, text, calculator, generator, game)
// and phrased with site strings (`ui.howto*`), so every page gets a short, true walkthrough in its language.
// Server only: reads tool sources from disk at build time to tell a file tool from a text tool.
import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Messages } from "./messages";
import { toolBySlug } from "./tools";
import { tagsOf } from "./tags";

export type HowtoKind = "file" | "text" | "calc" | "gen" | "game" | "any";

const TOOLS_DIR = join(process.cwd(), "src/tools");
let loaderMap: Map<string, string> | null = null;

/** slug -> component path from the generated ToolLoader (aliases like "gif-maker-media" point at shared files). */
function componentPath(slug: string): string | null {
  if (!loaderMap) {
    loaderMap = new Map();
    try {
      const src = readFileSync(join(TOOLS_DIR, "ToolLoader.tsx"), "utf8");
      for (const m of src.matchAll(/^\s*"([a-z0-9-]+)": dynamic\(\(\) => import\("\.\/([^"]+)"\)/gm)) loaderMap.set(m[1], m[2]);
    } catch {}
  }
  const rel = loaderMap.get(slug) ?? slug;
  for (const ext of [".tsx", ".ts", "/index.tsx"]) {
    const p = join(TOOLS_DIR, rel + ext);
    if (existsSync(p)) return p;
  }
  return null;
}

function read(p: string): string {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return "";
  }
}

/** The tool's own source plus the local helpers it imports, two levels deep (pack helpers often wrap FileDrop). */
function sourceOf(slug: string): string {
  const main = componentPath(slug);
  if (!main) return "";
  const seen = new Set<string>([main]);
  let all = "";
  let level = [main];
  for (let depth = 0; depth < 3 && level.length; depth++) {
    const next: string[] = [];
    for (const file of level) {
      const src = read(file);
      all += src;
      if (depth === 2) continue;
      for (const m of src.matchAll(/from "(\.{1,2}\/[^"]+)"/g)) {
        if (/\/kit$/.test(m[1])) continue;
        for (const ext of [".tsx", ".ts", "/index.tsx"]) {
          const p = join(dirname(file), m[1] + ext);
          if (existsSync(p)) {
            if (!seen.has(p)) {
              seen.add(p);
              next.push(p);
            }
            break;
          }
        }
      }
    }
    level = next;
  }
  return all;
}

const kindCache = new Map<string, HowtoKind>();

/** What kind of tool this is, for generic steps. Tags first (cheap, reliable), then the component source. */
export function howtoKind(slug: string): HowtoKind {
  const hit = kindCache.get(slug);
  if (hit) return hit;
  const tags = new Set(tagsOf(slug));
  const src = sourceOf(slug);
  const has = (re: RegExp) => re.test(src);
  const cat = toolBySlug(slug)?.category;
  const fileInput = has(/\bFileDrop\b|type="file"|useImageList|useVideoFile|useAudioFile|ImageBatch|PdfFile/);
  const fileCat = cat === "pdf" || cat === "image" || cat === "files" || cat === "media";
  let kind: HowtoKind;
  if (tags.has("game")) kind = "game";
  else if (fileCat && fileInput && !tags.has("record")) kind = "file";
  else if (tags.has("calculate") || tags.has("units")) kind = "calc";
  else if (tags.has("generate") || tags.has("random")) kind = "gen";
  else if (has(/\bTextTransform\b|\bTextInput\b|<Textarea\b|<textarea\b|code-field/)) kind = "text";
  else if (has(/\bFileDrop\b/)) kind = "file";
  else if (has(/\bNumberField\b/) || cat === "engineering") kind = "calc";
  else kind = "any";
  kindCache.set(slug, kind);
  return kind;
}

const STEPS: Record<HowtoKind, (keyof Messages["ui"])[]> = {
  file: ["howtoFile1", "howtoFile2", "howtoFile3"],
  text: ["howtoText1", "howtoText2", "howtoText3"],
  calc: ["howtoCalc1", "howtoCalc2", "howtoCalc3"],
  gen: ["howtoGen1", "howtoGen2", "howtoGen3"],
  game: ["howtoGame1", "howtoGame2", "howtoGame3"],
  any: ["howtoAny1", "howtoAny2", "howtoAny3"],
};

/**
 * Steps for the page. `own` is the tool's `howto` from this locale's strings, or undefined when the locale only has
 * the English fallback (so a translated page never shows English steps under a translated title). Generic steps get
 * a privacy line for tools that take the user's files or text and run locally.
 */
export function howtoSteps(m: Messages, slug: string, own: string[] | undefined, local: boolean): string[] {
  if (own?.length) return own;
  const kind = howtoKind(slug);
  const steps = STEPS[kind].map((k) => m.ui[k] as string);
  if (local && (kind === "file" || kind === "text")) steps.push(m.ui.howtoLocal);
  return steps;
}
