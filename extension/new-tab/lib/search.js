// Tool search for the popup and the in-page panel. Small and dependency-free: every query word must match the
// name, slug, keywords, category or description (prefix or substring); scores favour name hits and popularity.
let INDEX = null;

export async function loadIndex() {
  if (INDEX) return INDEX;
  const res = await fetch(chrome.runtime.getURL("lib/tools.json"));
  const data = await res.json();
  const n = data.tools.length;
  INDEX = {
    categories: data.categories,
    tools: data.tools.map(([slug, cat, name, desc, kw], i) => ({
      slug, cat, name, desc,
      catName: data.categories[cat] || cat,
      rank: 1 - i / n,
      hay: {
        name: norm(name),
        slug: slug.replace(/-/g, " "),
        kw: norm(kw),
        cat: norm(data.categories[cat] || cat),
        desc: norm(desc),
      },
    })),
  };
  INDEX.bySlug = new Map(INDEX.tools.map((t) => [t.slug, t]));
  return INDEX;
}

export const norm = (s) => (s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const SYN = {
  merge: ["combine", "join"], combine: ["merge"], join: ["merge"],
  compress: ["shrink", "reduce", "smaller", "optimize"], shrink: ["compress"], reduce: ["compress"],
  image: ["photo", "picture", "img"], photo: ["image"], picture: ["image"], img: ["image"], pic: ["image"],
  jpeg: ["jpg"], jpg: ["jpeg"], word: ["docx"], docx: ["word"], excel: ["xlsx"], xlsx: ["excel"],
  remove: ["delete", "erase"], delete: ["remove"], yt: ["youtube"], convert: ["converter", "to"],
};

function wordScore(t, w) {
  const h = t.hay;
  const hit = (field, weight) => {
    if (!field) return 0;
    if ((" " + field + " ").includes(" " + w + " ")) return weight;
    if ((" " + field).includes(" " + w)) return weight * 0.8;
    if (w.length >= 3 && field.includes(w)) return weight * 0.5;
    return 0;
  };
  return Math.max(hit(h.name, 100), hit(h.slug, 80), hit(h.kw, 55), hit(h.cat, 40), hit(h.desc, 22));
}

export function search(index, query, limit = 40) {
  const q = norm(query);
  if (!q) return [];
  const words = q.split(" ").filter((w) => w && !["a", "an", "the", "for", "of", "online", "free", "tool"].includes(w));
  const out = [];
  for (const t of index.tools) {
    let total = 0;
    let ok = true;
    for (const w of words) {
      let s = wordScore(t, w);
      if (!s && SYN[w]) for (const alt of SYN[w]) s = Math.max(s, wordScore(t, alt) * 0.85);
      if (!s && w === "to") s = 1;
      if (!s) { ok = false; break; }
      total += s;
    }
    if (!ok) continue;
    if (t.hay.name === q) total += 200;
    else if (t.hay.name.startsWith(q)) total += 80;
    total += t.rank * 30;
    out.push([total, t]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.slice(0, limit).map((x) => x[1]);
}
