// Username ideas from keywords. Word banks are original; randomness is injected (crypto in the tool).

export type Rand = (n: number) => number;
export type UStyle = "cool" | "cute" | "gamer" | "pro" | "funny" | "minimal";
export type USep = "none" | "underscore" | "dot" | "hyphen" | "camel";

export type Platform = { id: string; max: number; min: number; seps: USep[]; note?: string };
export const PLATFORMS: Platform[] = [
  { id: "any", max: 20, min: 3, seps: ["none", "underscore", "dot", "hyphen", "camel"] },
  { id: "instagram", max: 30, min: 1, seps: ["none", "underscore", "dot", "camel"] },
  { id: "x", max: 15, min: 4, seps: ["none", "underscore", "camel"] },
  { id: "tiktok", max: 24, min: 2, seps: ["none", "underscore", "dot", "camel"] },
  { id: "twitch", max: 25, min: 4, seps: ["none", "underscore", "camel"] },
  { id: "github", max: 39, min: 1, seps: ["none", "hyphen", "camel"] },
  { id: "reddit", max: 20, min: 3, seps: ["none", "underscore", "hyphen", "camel"] },
  { id: "gaming", max: 16, min: 3, seps: ["none", "underscore", "camel"] },
];

const BANK: Record<UStyle, { adj: string[]; noun: string[]; suffix: string[] }> = {
  cool: {
    adj: "astral bold cosmic cyber dark electric frost golden hyper iron lunar midnight neon nova obsidian prime quantum rapid rogue shadow silent sonic solar steel storm swift velvet wild zen".split(" "),
    noun: "arrow blade comet echo falcon flux ghost glitch hawk jet nomad orbit phantom pulse raven rebel rider ronin saber spark sphinx titan vector viper vortex wave wolf".split(" "),
    suffix: "x io ix on ex ova ster verse".split(" "),
  },
  cute: {
    adj: "bubbly cozy cuddly dreamy fluffy honey lil lovely mellow minty peachy pixie rosy snuggly sparkly sugar sunny sweet teeny tiny twinkle velvet".split(" "),
    noun: "bean blossom bun bunny button cloud cookie cupcake daisy dumpling kitten koala latte marshmallow mochi muffin noodle panda peach petal pudding sprout star waffle".split(" "),
    suffix: "ie y kins boo bun pop puff".split(" "),
  },
  gamer: {
    adj: "apex brutal chaos crit dark deadly epic feral frag glitch hyper insane lethal mega ninja omega pixel rage savage sniper turbo ultra venom wicked".split(" "),
    noun: "assassin beast bot boss crusher destroyer dragon gamer god hunter knight legend lord master ninja player reaper slayer sniper titan warrior wizard zombie".split(" "),
    suffix: "xd yt gg pro tv zz x".split(" "),
  },
  pro: {
    adj: "clear true bright modern smart open core first prime real".split(" "),
    noun: "studio works labs design dev digital media consulting creative hq co group build code craft".split(" "),
    suffix: "hq co io dev".split(" "),
  },
  funny: {
    adj: "awkward crispy derpy dizzy goofy grumpy hangry lazy nacho noodle overcooked potato sassy sleepy soggy spicy sneaky unbothered wobbly".split(" "),
    noun: "avocado banana burrito chicken dumpling goose llama meatball muffin nugget pickle pigeon pancake platypus potato sloth sock taco toaster walrus".split(" "),
    suffix: "inator zilla saurus master 3000 tron".split(" "),
  },
  minimal: {
    adj: "".split(" ").filter(Boolean),
    noun: "".split(" ").filter(Boolean),
    suffix: "o a ly io ify".split(" "),
  },
};

const LEET: Record<string, string> = { a: "4", e: "3", i: "1", o: "0", s: "5", t: "7" };

const pick = <T,>(a: T[], r: Rand) => a[r(a.length)];

export function cleanKeywords(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[\s,;]+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ""))
    .filter((w) => w.length >= 2)
    .slice(0, 8);
}

/** Join parts with a separator style. */
export function joinParts(parts: string[], sep: USep) {
  const p = parts.filter(Boolean);
  if (sep === "camel") return p.map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join("");
  return p.join(sep === "underscore" ? "_" : sep === "dot" ? "." : sep === "hyphen" ? "-" : "");
}

/** Blend two words: start of one, end of the other ("pixel" + "wizard" -> "pixard"). */
function blend(a: string, b: string) {
  const cut = Math.max(2, Math.ceil(a.length / 2));
  const tail = b.slice(Math.floor(b.length / 2));
  return a.slice(0, cut) + tail;
}

/** Candidate as word parts (the separator is applied later). */
function candidate(kws: string[], style: UStyle, numbers: boolean, r: Rand): string[] {
  const b = BANK[style];
  const kw = kws.length ? pick(kws, r) : pick(BANK.cool.noun, r);
  const allAdj = b.adj.length ? b.adj : BANK.cool.adj;
  const allNoun = b.noun.length ? b.noun : BANK.cool.noun;
  // Alliteration where the bank allows it.
  const alli = allAdj.filter((a) => a[0] === kw[0]);
  const adj = alli.length && r(2) ? pick(alli, r) : pick(allAdj, r);
  const noun = pick(allNoun, r);
  const num = () => String(r(3) === 0 ? 10 + r(90) : r(2) ? 100 + r(900) : 1 + r(9));
  let parts: string[];
  const strategies = style === "minimal" ? 4 : 7;
  switch (r(strategies)) {
    case 0:
      parts = kws.length > 1 ? [blend(kw, pick(kws.filter((k) => k !== kw), r))] : [kw + pick(b.suffix, r)];
      break;
    case 1:
      parts = [kw + pick(b.suffix, r)];
      break;
    case 2:
      parts = kws.length > 1 ? [kw, pick(kws.filter((k) => k !== kw), r)] : [kw[0], kw];
      break;
    case 3:
      parts = style === "minimal" ? [kw.replace(/[aeiou]/g, (m, i) => (i === 0 ? m : ""))] : [adj, kw];
      if (parts[0] === kw || parts[0].length < 3) parts = ["the", kw];
      break;
    case 4:
      parts = [adj, kw];
      break;
    case 5:
      parts = [kw, noun];
      break;
    default:
      parts = ["the", adj, kw];
  }
  if (style === "gamer" && r(3) === 0) parts = parts.map((p) => p.replace(/[aeiost]/g, (m) => (r(2) ? LEET[m] : m)));
  if (style === "pro" && r(2)) parts = [kw, pick(BANK.pro.noun, r)];
  if (numbers && r(2)) parts.push(num());
  return parts;
}

export function makeUsernames(o: { keywords: string; style: UStyle; sep: USep; numbers: boolean; platform: Platform; count: number }, r: Rand): string[] {
  const kws = cleanKeywords(o.keywords);
  const sep = o.platform.seps.includes(o.sep) ? o.sep : "none";
  const out = new Set<string>();
  for (let i = 0; out.size < o.count && i < o.count * 60; i++) {
    const name = joinParts(candidate(kws, o.style, o.numbers, r), sep).replace(/^[._-]+|[._-]+$/g, "");
    if (name.length < o.platform.min || name.length > o.platform.max) continue;
    // Instagram does not allow two dots in a row; no platform allows a leading separator.
    if (/\.\./.test(name)) continue;
    out.add(name);
  }
  return [...out];
}
