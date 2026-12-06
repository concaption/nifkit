#!/usr/bin/env node
// Checks tool translations against English.
// Usage: node scripts/check-i18n.mjs [locale] [pack]
// Reports, per pack file: missing keys, extra (stale) keys, {placeholder} mismatches,
// strings identical to English (possible untranslated), and invalid JSON.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../src/messages/tools/", import.meta.url).pathname;
const LOCALES = ["ar", "bho", "de", "es", "fr", "hi", "ja", "kn", "ko", "mai", "pl", "pt", "skr", "ta", "te", "ur", "vi", "zh"];
const [onlyLocale, onlyPack] = process.argv.slice(2);

function flat(o, pre = "", out = {}) {
  for (const [k, v] of Object.entries(o ?? {})) {
    const key = pre ? `${pre}.${k}` : k;
    if (v && typeof v === "object") flat(v, key, out);
    else out[key] = String(v);
  }
  return out;
}
const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(",");
// Strings that legitimately stay the same in every language.
const keepable = (s) => s.length <= 3 || /^[\d\s.,:%x×+\-/()#@$€£¥*=<>|&^~!?_'"`]+$/.test(s) || /^[A-Z0-9 .+\-/]+$/.test(s) || /^[a-z0-9-]+\.[a-z0-9]+$/i.test(s) || /^(https?:|\.|e\.g\.)/.test(s);

let problems = 0;
for (const pack of readdirSync(root).sort()) {
  if (onlyPack && pack !== onlyPack) continue;
  const en = flat(JSON.parse(readFileSync(join(root, pack, "en.json"), "utf8")));
  for (const loc of LOCALES) {
    if (onlyLocale && loc !== onlyLocale) continue;
    let data;
    try {
      data = flat(JSON.parse(readFileSync(join(root, pack, `${loc}.json`), "utf8")));
    } catch (e) {
      console.log(`${pack}/${loc}: INVALID JSON ${e.message}`);
      problems++;
      continue;
    }
    const missing = Object.keys(en).filter((k) => !(k in data));
    const extra = Object.keys(data).filter((k) => !(k in en));
    const badPh = Object.keys(en).filter((k) => k in data && ph(en[k]) !== ph(data[k]));
    const same = Object.keys(en).filter((k) => data[k] === en[k] && !keepable(en[k]));
    const n = missing.length + extra.length + badPh.length;
    problems += n;
    if (n || same.length)
      console.log(
        `${pack}/${loc}: ${Object.keys(en).length - missing.length}/${Object.keys(en).length} keys` +
          (missing.length ? ` | missing ${missing.length} (${missing.slice(0, 3).join(", ")})` : "") +
          (extra.length ? ` | stale ${extra.length} (${extra.slice(0, 3).join(", ")})` : "") +
          (badPh.length ? ` | placeholder mismatch ${badPh.length} (${badPh.slice(0, 3).join(", ")})` : "") +
          (same.length ? ` | same as English ${same.length} (${same.slice(0, 3).join(", ")})` : ""),
      );
  }
}
console.log(problems ? `${problems} problems` : "ok");
process.exit(problems ? 1 : 0);
