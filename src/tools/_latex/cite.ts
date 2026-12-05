// citation-js 0.7.18 (MIT; CSL processing by citeproc-js), loaded on first use. Converts BibTeX to formatted
// references (APA, MLA, Chicago, IEEE, Harvard, Vancouver), CSL-JSON and RIS. Extra CSL styles are bundled as
// lazily imported strings (src/tools/_latex/csl/*, CC BY-SA 3.0 from the CSL project).
export type Style = "apa" | "mla" | "chicago" | "ieee" | "harvard" | "vancouver";
export type OutFmt = "text" | "html";

type CiteCtor = {
  new (data: unknown): { format: (f: string, o?: Record<string, unknown>) => string; data: unknown[] };
  async: (data: unknown) => Promise<InstanceType<CiteCtor>>;
};
type Core = { Cite: CiteCtor; plugins: { config: { get: (n: string) => { templates: { add: (n: string, xml: string) => void; has?: (n: string) => boolean } } } } };

let coreP: Promise<Core> | null = null;
const added = new Set<string>();

export function loadCite(): Promise<Core> {
  if (!coreP)
    coreP = (async () => {
      const core = (await import("@citation-js/core")) as unknown as Core;
      await Promise.all([import("@citation-js/plugin-bibtex"), import("@citation-js/plugin-csl"), import("@citation-js/plugin-ris")]);
      return core;
    })();
  coreP.catch(() => (coreP = null));
  return coreP;
}

const EXTRA: Partial<Record<Style, () => Promise<{ default: string }>>> = {
  mla: () => import("./csl/mla"),
  chicago: () => import("./csl/chicago"),
  ieee: () => import("./csl/ieee"),
  harvard: () => import("./csl/harvard"),
};

/** citation-js template name for a style, registering bundled CSL the first time. */
async function template(core: Core, s: Style) {
  if (s === "apa" || s === "vancouver") return s;
  const name = `nifkit-${s}`;
  if (!added.has(name)) {
    const xml = (await EXTRA[s]!()).default;
    core.plugins.config.get("@csl").templates.add(name, xml);
    added.add(name);
  }
  return name;
}

export async function parseCitations(bibtex: string) {
  const core = await loadCite();
  return new core.Cite(bibtex);
}

export async function formatBibliography(bibtex: string, style: Style, format: OutFmt) {
  const core = await loadCite();
  const cite = new core.Cite(bibtex);
  const tpl = await template(core, style);
  return { out: cite.format("bibliography", { format, template: tpl, lang: "en-US" }), count: cite.data.length };
}

export async function formatCitations(bibtex: string, style: Style) {
  const core = await loadCite();
  const cite = new core.Cite(bibtex);
  const tpl = await template(core, style);
  return cite.format("citation", { format: "text", template: tpl, lang: "en-US" });
}

export async function toCslJson(bibtex: string) {
  const core = await loadCite();
  // Drop citation-js internals (_graph etc.) so the output is plain CSL-JSON.
  const data = (new core.Cite(bibtex).data as Record<string, unknown>[]).map((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith("_"))));
  return JSON.stringify(data, null, 2);
}

export async function toRis(bibtex: string) {
  const core = await loadCite();
  return new core.Cite(bibtex).format("ris");
}
