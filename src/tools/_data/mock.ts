// Seeded fake-data generator shared by mock-data-generator and mock-csv.
// Data is synthetic: names and places are common words, emails use example domains.
// An optional locale (src/tools/_data/mock-locales.ts) swaps names, places, phone, postcode and street formats.
import { MOCK_LOCALES } from "./mock-locales";

export type FieldType =
  | "id"
  | "uuid"
  | "firstName"
  | "lastName"
  | "fullName"
  | "email"
  | "username"
  | "phone"
  | "company"
  | "jobTitle"
  | "street"
  | "city"
  | "country"
  | "countryCode"
  | "zip"
  | "latitude"
  | "longitude"
  | "url"
  | "ipv4"
  | "date"
  | "datetime"
  | "integer"
  | "float"
  | "price"
  | "currency"
  | "boolean"
  | "status"
  | "product"
  | "category"
  | "sku"
  | "quantity"
  | "rating"
  | "color"
  | "word"
  | "sentence"
  | "paragraph"
  | "list"
  | "constant";

export const FIELD_TYPES: FieldType[] = ["id", "uuid", "firstName", "lastName", "fullName", "email", "username", "phone", "company", "jobTitle", "street", "city", "country", "countryCode", "zip", "latitude", "longitude", "url", "ipv4", "date", "datetime", "integer", "float", "price", "currency", "boolean", "status", "product", "category", "sku", "quantity", "rating", "color", "word", "sentence", "paragraph", "list", "constant"];

/** Types whose `opt` string changes the output, with an example placeholder. */
export const OPT_PLACEHOLDER: Partial<Record<FieldType, string>> = {
  id: "1",
  integer: "1-1000",
  float: "0-100",
  price: "5-500",
  quantity: "1-10",
  date: "2020-2025",
  datetime: "2020-2025",
  list: "red, green, blue",
  constant: "value",
  status: "active, pending, closed",
  boolean: "50",
};

export type Field = { name: string; type: FieldType; opt?: string };

const FIRST = "James Mary Robert Patricia John Jennifer Michael Linda David Elizabeth William Barbara Richard Susan Joseph Jessica Thomas Sarah Charles Karen Daniel Lisa Matthew Nancy Anthony Sandra Mark Ashley Paul Emily Steven Kimberly Andrew Donna Joshua Michelle Kenji Aiko Wei Mei Arjun Priya Omar Layla Lucas Sofia Mateo Valentina Noah Emma Liam Olivia Ahmed Fatima Ivan Olga Kwame Amara Diego Lucia".split(" ");
const LAST = "Smith Johnson Williams Brown Jones Garcia Miller Davis Rodriguez Martinez Hernandez Lopez Gonzalez Wilson Anderson Thomas Taylor Moore Jackson Martin Lee Perez Thompson White Harris Clark Lewis Robinson Walker Young Allen King Wright Scott Green Baker Adams Nelson Hill Campbell Tanaka Sato Chen Wang Patel Sharma Khan Ali Silva Santos Muller Schmidt Rossi Ferrari Novak Ivanova Mensah Okafor Dubois Laurent".split(" ");
const COMPANY_A = "Blue Bright North Silver Green Rapid Summit Prime Clear Iron Swift Golden Urban Pixel Quantum Cedar Harbor Atlas Nova Vertex".split(" ");
const COMPANY_B = "Labs Systems Works Solutions Partners Dynamics Logistics Foods Media Analytics Health Studio Ventures Supply Networks Energy Robotics Capital Retail Software".split(" ");
const SUFFIX = ["Inc", "LLC", "Ltd", "Co", "Group", "GmbH"];
const JOBS = "Software Engineer|Product Manager|Data Analyst|Sales Representative|Marketing Manager|Designer|Accountant|Customer Success Manager|Operations Lead|HR Specialist|Project Manager|DevOps Engineer|Content Writer|Support Agent|Account Executive|Researcher".split("|");
const STREETS = "Main|Oak|Pine|Maple|Cedar|Elm|Washington|Lake|Hill|Park|River|Sunset|Church|High|Mill|Station|Bridge|King|Queen|Victoria".split("|");
const STREET_T = ["St", "Ave", "Rd", "Blvd", "Lane", "Way", "Drive"];
const CITIES: [string, string, string][] = [
  ["New York", "United States", "US"],
  ["Austin", "United States", "US"],
  ["Seattle", "United States", "US"],
  ["Toronto", "Canada", "CA"],
  ["Vancouver", "Canada", "CA"],
  ["London", "United Kingdom", "GB"],
  ["Manchester", "United Kingdom", "GB"],
  ["Berlin", "Germany", "DE"],
  ["Munich", "Germany", "DE"],
  ["Paris", "France", "FR"],
  ["Lyon", "France", "FR"],
  ["Madrid", "Spain", "ES"],
  ["Barcelona", "Spain", "ES"],
  ["Rome", "Italy", "IT"],
  ["Amsterdam", "Netherlands", "NL"],
  ["Stockholm", "Sweden", "SE"],
  ["Tokyo", "Japan", "JP"],
  ["Osaka", "Japan", "JP"],
  ["Seoul", "South Korea", "KR"],
  ["Singapore", "Singapore", "SG"],
  ["Sydney", "Australia", "AU"],
  ["Melbourne", "Australia", "AU"],
  ["Dubai", "United Arab Emirates", "AE"],
  ["Mumbai", "India", "IN"],
  ["Bengaluru", "India", "IN"],
  ["Karachi", "Pakistan", "PK"],
  ["Lahore", "Pakistan", "PK"],
  ["Sao Paulo", "Brazil", "BR"],
  ["Mexico City", "Mexico", "MX"],
  ["Lagos", "Nigeria", "NG"],
  ["Nairobi", "Kenya", "KE"],
  ["Cairo", "Egypt", "EG"],
];
const ADJ = "Classic Smart Ultra Compact Portable Wireless Premium Eco Deluxe Mini Pro Organic Ergonomic Vintage Modern Rugged".split(" ");
const NOUN = "Lamp Chair Backpack Headphones Bottle Keyboard Mug Notebook Watch Speaker Jacket Sneakers Blender Camera Desk Pillow Charger Wallet Sunglasses Kettle".split(" ");
const CATEGORIES = "Electronics|Home & Kitchen|Clothing|Sports|Books|Toys|Beauty|Office|Garden|Grocery|Health|Automotive".split("|");
const WORDS = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim minim veniam quis nostrud exercitation ullamco laboris nisi aliquip commodo consequat duis aute irure reprehenderit voluptate velit esse cillum fugiat nulla pariatur".split(" ");
const DOMAINS = ["example.com", "example.org", "example.net", "test.dev", "mail.example"];
const STATUS = ["active", "pending", "inactive", "suspended"];
const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "CAD", "AUD", "INR", "PKR", "AED", "CHF"];

/** mulberry32: small, fast, seeded PRNG. */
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

function range(opt: string | undefined, lo: number, hi: number): [number, number] {
  const m = opt?.match(/^\s*(-?\d+(?:\.\d+)?)\s*(?:-|to|\.\.|,)\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return [lo, hi];
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a <= b ? [a, b] : [b, a];
}

function slug(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "");
}

/** Generate `count` rows. Values in one row stay consistent (the email matches the name). */
export function generate(fields: Field[], count: number, seed: number, locale?: string): Record<string, unknown>[] {
  const r = rng(seed);
  // Without a locale the output is exactly what it always was (same lists, same random draws).
  const L = locale ? MOCK_LOCALES[locale] : undefined;
  const FIRSTS = L?.first ?? FIRST;
  const LASTS = L?.last ?? LAST;
  const PLACES = L?.cities ?? CITIES;
  const native = (s: string) => s.split("|")[0];
  const latin = (s: string) => s.split("|").pop() ?? s;
  const int = (a: number, b: number) => Math.floor(r() * (b - a + 1)) + a;
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join("");
  const words = (n: number) => Array.from({ length: n }, () => pick(WORDS)).join(" ");
  const sentence = () => {
    const s = words(int(6, 14));
    return s[0].toUpperCase() + s.slice(1) + ".";
  };
  const rows: Record<string, unknown>[] = [];
  for (let i = 0; i < count; i++) {
    const firstRaw = pick(FIRSTS);
    const lastRaw = pick(LASTS);
    const first = native(firstRaw);
    const last = native(lastRaw);
    const firstL = latin(firstRaw);
    const lastL = latin(lastRaw);
    const place = pick(PLACES);
    const company = `${pick(COMPANY_A)} ${pick(COMPANY_B)}`;
    const row: Record<string, unknown> = {};
    for (const f of fields) {
      const name = f.name || f.type;
      let v: unknown;
      switch (f.type) {
        case "id":
          v = (Number(f.opt) || 1) + i;
          break;
        case "uuid": {
          const h = hex(32);
          v = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${"89ab"[int(0, 3)]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
          break;
        }
        case "firstName":
          v = first;
          break;
        case "lastName":
          v = last;
          break;
        case "fullName":
          v = L?.familyFirst ? `${last}${L.sep ?? " "}${first}` : `${first} ${last}`;
          break;
        case "email":
          v = `${slug(firstL)}.${slug(lastL)}${int(0, 3) ? "" : int(1, 99)}@${pick(DOMAINS)}`;
          break;
        case "username":
          v = `${slug(firstL)}${pick(["_", ".", ""])}${slug(lastL).slice(0, int(1, 6))}${int(1, 999)}`;
          break;
        case "phone":
          v = L ? L.phone(int) : `+1-555-${String(int(100, 999))}-${String(int(1000, 9999))}`;
          break;
        case "company":
          v = `${company} ${pick(SUFFIX)}`;
          break;
        case "jobTitle":
          v = pick(JOBS);
          break;
        case "street":
          v = L ? L.street(int, pick) : `${int(1, 9999)} ${pick(STREETS)} ${pick(STREET_T)}`;
          break;
        case "city":
          v = place[0];
          break;
        case "country":
          v = place[1];
          break;
        case "countryCode":
          v = place[2];
          break;
        case "zip":
          v = L ? L.zip(int) : String(int(10000, 99999));
          break;
        case "latitude":
          v = Number((r() * 180 - 90).toFixed(6));
          break;
        case "longitude":
          v = Number((r() * 360 - 180).toFixed(6));
          break;
        case "url":
          v = `https://${slug(company)}.example.com${pick(["", "/about", "/products", "/blog"])}`;
          break;
        case "ipv4":
          v = `${int(1, 223)}.${int(0, 255)}.${int(0, 255)}.${int(1, 254)}`;
          break;
        case "date":
        case "datetime": {
          const [a, b] = range(f.opt, 2020, 2025);
          const from = Date.UTC(Math.floor(a), 0, 1);
          const to = Date.UTC(Math.floor(b), 11, 31, 23, 59, 59);
          const d = new Date(from + r() * (to - from));
          v = f.type === "date" ? d.toISOString().slice(0, 10) : d.toISOString().replace(/\.\d{3}Z$/, "Z");
          break;
        }
        case "integer": {
          const [a, b] = range(f.opt, 1, 1000);
          v = int(Math.ceil(a), Math.floor(b));
          break;
        }
        case "float": {
          const [a, b] = range(f.opt, 0, 100);
          v = Number((a + r() * (b - a)).toFixed(4));
          break;
        }
        case "price": {
          const [a, b] = range(f.opt, 5, 500);
          v = Number((a + r() * (b - a)).toFixed(2));
          break;
        }
        case "currency":
          v = pick(CURRENCIES);
          break;
        case "boolean": {
          const p = f.opt && !Number.isNaN(Number(f.opt)) ? Number(f.opt) / 100 : 0.5;
          v = r() < p;
          break;
        }
        case "status":
          v = pick(f.opt ? listOf(f.opt) : STATUS);
          break;
        case "product":
          v = `${pick(ADJ)} ${pick(NOUN)}`;
          break;
        case "category":
          v = pick(CATEGORIES);
          break;
        case "sku":
          v = `${pick(NOUN).slice(0, 3).toUpperCase()}-${int(1000, 9999)}-${hex(2).toUpperCase()}`;
          break;
        case "quantity": {
          const [a, b] = range(f.opt, 1, 10);
          v = int(Math.ceil(a), Math.floor(b));
          break;
        }
        case "rating":
          v = int(1, 5);
          break;
        case "color":
          v = `#${hex(6)}`;
          break;
        case "word":
          v = pick(WORDS);
          break;
        case "sentence":
          v = sentence();
          break;
        case "paragraph":
          v = Array.from({ length: int(3, 5) }, sentence).join(" ");
          break;
        case "list": {
          const l = listOf(f.opt || "a, b, c");
          v = pick(l.length ? l : ["a"]);
          break;
        }
        case "constant":
          v = f.opt ?? "";
          break;
      }
      row[name] = v;
    }
    rows.push(row);
  }
  return rows;
}

function listOf(s: string) {
  return s
    .split(/[,|]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export const PRESETS: Record<string, Field[]> = {
  users: [
    { name: "id", type: "id" },
    { name: "first_name", type: "firstName" },
    { name: "last_name", type: "lastName" },
    { name: "email", type: "email" },
    { name: "phone", type: "phone" },
    { name: "city", type: "city" },
    { name: "country", type: "country" },
    { name: "signup_date", type: "date" },
    { name: "is_active", type: "boolean", opt: "80" },
  ],
  orders: [
    { name: "order_id", type: "id", opt: "1001" },
    { name: "customer", type: "fullName" },
    { name: "email", type: "email" },
    { name: "product", type: "product" },
    { name: "quantity", type: "quantity" },
    { name: "unit_price", type: "price" },
    { name: "currency", type: "list", opt: "USD, EUR, GBP" },
    { name: "status", type: "status", opt: "paid, shipped, delivered, refunded" },
    { name: "ordered_at", type: "datetime", opt: "2024-2025" },
  ],
  products: [
    { name: "sku", type: "sku" },
    { name: "name", type: "product" },
    { name: "category", type: "category" },
    { name: "price", type: "price" },
    { name: "stock", type: "integer", opt: "0-500" },
    { name: "rating", type: "rating" },
    { name: "color", type: "color" },
    { name: "description", type: "sentence" },
  ],
  companies: [
    { name: "id", type: "uuid" },
    { name: "company", type: "company" },
    { name: "website", type: "url" },
    { name: "employees", type: "integer", opt: "5-5000" },
    { name: "industry", type: "list", opt: "SaaS, Retail, Healthcare, Finance, Logistics, Education" },
    { name: "city", type: "city" },
    { name: "country", type: "countryCode" },
    { name: "founded", type: "integer", opt: "1950-2024" },
  ],
  events: [
    { name: "event_id", type: "uuid" },
    { name: "user_id", type: "integer", opt: "1-500" },
    { name: "event", type: "list", opt: "page_view, sign_up, add_to_cart, purchase, logout" },
    { name: "ip", type: "ipv4" },
    { name: "country", type: "countryCode" },
    { name: "timestamp", type: "datetime", opt: "2025-2025" },
    { name: "duration_ms", type: "integer", opt: "10-60000" },
  ],
};

export const PRESET_NAMES = Object.keys(PRESETS);

/** TypeScript type of a generated field. */
export function tsType(t: FieldType) {
  if (["id", "latitude", "longitude", "integer", "float", "price", "quantity", "rating"].includes(t)) return "number";
  if (t === "boolean") return "boolean";
  return "string";
}
