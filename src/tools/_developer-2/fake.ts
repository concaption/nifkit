// Seeded fake data for the Mock JSON generator. All word lists are original and small.

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Ada", "Alan", "Amara", "Ben", "Chloe", "Daniel", "Elena", "Farah", "George", "Hana", "Ivan", "Jade", "Kenji", "Lena", "Mateo", "Nora", "Omar", "Priya", "Quinn", "Rosa", "Sam", "Tara", "Umar", "Vera", "Wei", "Ximena", "Yusuf", "Zoe", "Leo", "Maya", "Noah", "Iris"];
const LAST = ["Smith", "Garcia", "Khan", "Chen", "Novak", "Okafor", "Silva", "Müller", "Rossi", "Tanaka", "Nguyen", "Johansson", "Patel", "Kowalski", "Dubois", "Haddad", "Ivanova", "Mensah", "Larsen", "Costa", "Ahmed", "Kim", "Lopez", "Walsh"];
const WORDS = "lorem ipsum dolor sit amet tempor magna aliqua veniam quis nostrud ullamco laboris nisi aliquip commodo consequat duis aute irure reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat proident culpa officia deserunt mollit anim".split(" ");
const CO_A = ["North", "Blue", "Bright", "Silver", "Rapid", "Green", "Iron", "Clear", "Summit", "Pixel", "Harbor", "Atlas"];
const CO_B = ["Labs", "Works", "Systems", "Partners", "Studio", "Logistics", "Foods", "Health", "Analytics", "Media", "Energy", "Capital"];
const JOBS = ["Software Engineer", "Product Manager", "Designer", "Data Analyst", "Sales Lead", "Support Specialist", "Marketing Manager", "Accountant", "Operations Lead", "Recruiter", "DevOps Engineer", "QA Engineer"];
const STREETS = ["Oak", "Maple", "Cedar", "Park", "Lake", "Hill", "River", "Station", "Church", "Mill", "Bridge", "Garden"];
const ST_T = ["Street", "Avenue", "Road", "Lane", "Way", "Drive"];
const CITIES: [string, string, string][] = [["Lisbon", "Portugal", "PT"], ["Toronto", "Canada", "CA"], ["Osaka", "Japan", "JP"], ["Lyon", "France", "FR"], ["Austin", "United States", "US"], ["Manchester", "United Kingdom", "GB"], ["Munich", "Germany", "DE"], ["Melbourne", "Australia", "AU"], ["Lahore", "Pakistan", "PK"], ["Nairobi", "Kenya", "KE"], ["Monterrey", "Mexico", "MX"], ["Gothenburg", "Sweden", "SE"], ["Pune", "India", "IN"], ["Porto Alegre", "Brazil", "BR"]];
const DOMAINS = ["example.com", "example.org", "example.net", "test.dev", "mail.test"];
const CURR = ["USD", "EUR", "GBP", "JPY", "CAD", "AUD", "PKR", "INR", "BRL", "CHF"];
const LANG = ["en", "fr", "es", "de", "ja", "zh", "ar", "ur", "hi", "pt"];

export const TYPES = ["id", "uuid", "firstName", "lastName", "fullName", "email", "username", "phone", "company", "jobTitle", "street", "city", "country", "countryCode", "zip", "latitude", "longitude", "url", "domain", "ipv4", "ipv6", "int", "float", "price", "boolean", "date", "datetime", "timestamp", "word", "sentence", "paragraph", "enum", "color", "currency", "language", "constant", "null"] as const;
export type FieldType = (typeof TYPES)[number];
export type FieldSpec = { name: string; type: FieldType; opt: string };

type Ctx = { r: () => number; i: number; row: Record<string, unknown> };

const pick = <T>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)];
const int = (r: () => number, a: number, b: number) => Math.floor(r() * (b - a + 1)) + a;
const range = (opt: string, a: number, b: number): [number, number] => {
  const m = opt.match(/(-?[\d.]+)\s*(?:-|\.\.|to|,)\s*(-?[\d.]+)/);
  return m ? [Number(m[1]), Number(m[2])] : [a, b];
};
const slug = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".");
const sentence = (r: () => number, n: number) => {
  const w = Array.from({ length: n }, () => pick(r, WORDS));
  return w.join(" ").replace(/^./, (x) => x.toUpperCase()) + ".";
};

function person(ctx: Ctx) {
  const k = "__p";
  if (!ctx.row[k]) ctx.row[k] = [pick(ctx.r, FIRST), pick(ctx.r, LAST)];
  return ctx.row[k] as [string, string];
}
function place(ctx: Ctx) {
  const k = "__c";
  if (!ctx.row[k]) ctx.row[k] = pick(ctx.r, CITIES);
  return ctx.row[k] as [string, string, string];
}

export function gen(f: FieldSpec, ctx: Ctx): unknown {
  const r = ctx.r;
  switch (f.type) {
    case "id":
      return (Number(f.opt) || 1) + ctx.i;
    case "uuid": {
      const h = Array.from({ length: 32 }, () => Math.floor(r() * 16).toString(16));
      h[12] = "4";
      h[16] = ((parseInt(h[16], 16) & 3) | 8).toString(16);
      const s = h.join("");
      return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
    }
    case "firstName":
      return person(ctx)[0];
    case "lastName":
      return person(ctx)[1];
    case "fullName":
      return person(ctx).join(" ");
    case "email": {
      const [a, b] = person(ctx);
      return `${slug(a)}.${slug(b)}${r() < 0.4 ? int(r, 1, 99) : ""}@${f.opt.trim() || pick(r, DOMAINS)}`;
    }
    case "username": {
      const [a, b] = person(ctx);
      return `${slug(a)}${r() < 0.5 ? "_" : ""}${slug(b).slice(0, 4)}${int(r, 1, 999)}`;
    }
    case "phone":
      return `+1 555 ${String(int(r, 100, 999))} ${String(int(r, 1000, 9999))}`;
    case "company":
      return `${pick(r, CO_A)} ${pick(r, CO_B)}`;
    case "jobTitle":
      return pick(r, JOBS);
    case "street":
      return `${int(r, 1, 999)} ${pick(r, STREETS)} ${pick(r, ST_T)}`;
    case "city":
      return place(ctx)[0];
    case "country":
      return place(ctx)[1];
    case "countryCode":
      return place(ctx)[2];
    case "zip":
      return String(int(r, 10000, 99999));
    case "latitude":
      return Number((r() * 180 - 90).toFixed(6));
    case "longitude":
      return Number((r() * 360 - 180).toFixed(6));
    case "url":
      return `https://${f.opt.trim() || pick(r, DOMAINS)}/${pick(r, WORDS)}/${int(r, 1, 9999)}`;
    case "domain":
      return `${pick(r, WORDS)}${pick(r, WORDS)}.${pick(r, ["com", "io", "dev", "net", "org"])}`;
    case "ipv4":
      return `${int(r, 1, 223)}.${int(r, 0, 255)}.${int(r, 0, 255)}.${int(r, 1, 254)}`;
    case "ipv6":
      return Array.from({ length: 8 }, () => int(r, 0, 65535).toString(16)).join(":");
    case "int": {
      const [a, b] = range(f.opt, 0, 1000);
      return int(r, Math.ceil(a), Math.floor(b));
    }
    case "float": {
      const [a, b] = range(f.opt, 0, 1);
      return Number((a + r() * (b - a)).toFixed(4));
    }
    case "price": {
      const [a, b] = range(f.opt, 1, 500);
      return Number((a + r() * (b - a)).toFixed(2));
    }
    case "boolean": {
      const p = f.opt.trim() ? Number(f.opt) / 100 : 0.5;
      return r() < p;
    }
    case "date":
    case "datetime":
    case "timestamp": {
      const [y1, y2] = range(f.opt, 2020, 2026);
      const a = Date.UTC(Math.floor(y1), 0, 1);
      const b = Date.UTC(Math.floor(y2), 11, 31, 23, 59, 59);
      const d = new Date(a + r() * (b - a));
      if (f.type === "date") return d.toISOString().slice(0, 10);
      if (f.type === "timestamp") return Math.floor(d.getTime() / 1000);
      return d.toISOString().replace(/\.\d{3}Z$/, "Z");
    }
    case "word":
      return pick(r, WORDS);
    case "sentence":
      return sentence(r, Number(f.opt) || int(r, 6, 12));
    case "paragraph":
      return Array.from({ length: Number(f.opt) || int(r, 3, 5) }, () => sentence(r, int(r, 6, 14))).join(" ");
    case "enum": {
      const opts = f.opt.split(",").map((x) => x.trim()).filter(Boolean);
      return opts.length ? pick(r, opts) : null;
    }
    case "color":
      return "#" + int(r, 0, 0xffffff).toString(16).padStart(6, "0");
    case "currency":
      return pick(r, CURR);
    case "language":
      return pick(r, LANG);
    case "constant": {
      const s = f.opt;
      try {
        return JSON.parse(s);
      } catch {
        return s;
      }
    }
    case "null":
      return null;
  }
}

/** Build rows. Dotted names (address.city) become nested objects. */
export function makeRows(fields: FieldSpec[], count: number, seed: number, nullPct: number) {
  const r = rng(seed);
  const rows: Record<string, unknown>[] = [];
  for (let i = 0; i < count; i++) {
    const ctx: Ctx = { r, i, row: {} };
    const out: Record<string, unknown> = {};
    for (const f of fields) {
      const name = f.name.trim();
      if (!name) continue;
      let v = gen(f, ctx);
      if (nullPct > 0 && f.type !== "id" && r() * 100 < nullPct) v = null;
      const path = name.split(".");
      let cur = out;
      path.slice(0, -1).forEach((p) => {
        if (typeof cur[p] !== "object" || cur[p] === null) cur[p] = {};
        cur = cur[p] as Record<string, unknown>;
      });
      cur[path[path.length - 1]] = v;
    }
    rows.push(out);
  }
  return rows;
}
