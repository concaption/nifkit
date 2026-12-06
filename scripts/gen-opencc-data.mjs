// Builds public/data/opencc/ for the chinese-converter tool (tk-rc-text pack) from OpenCC's dictionaries
// (Apache-2.0, https://github.com/BYVoid/OpenCC). Inputs: a folder with the raw dictionary .txt files and LICENSE
// from one OpenCC tag, e.g. downloaded from https://cdn.jsdelivr.net/gh/BYVoid/OpenCC@ver.1.1.9/data/dictionary/<file>
// Usage: node scripts/gen-opencc-data.mjs <TAG> <src-dir>
// Output per dictionary: "key\tvalue" lines; character dictionaries keep every candidate ("key\tv1 v2") so the tool
// can flag one-to-many characters; phrase dictionaries keep the first candidate only (smaller, same output).
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";

const [tag, src] = process.argv.slice(2);
if (!tag || !src) throw new Error("usage: gen-opencc-data.mjs <TAG> <src-dir>");
const out = "public/data/opencc";
mkdirSync(out, { recursive: true });
const CHAR = new Set(["STCharacters", "TSCharacters", "TWVariants", "HKVariants", "JPVariants", "JPShinjitaiCharacters"]);
const FILES = ["STCharacters", "STPhrases", "TSCharacters", "TSPhrases", "TWVariants", "TWVariantsRevPhrases", "TWPhrasesIT", "TWPhrasesName", "TWPhrasesOther", "HKVariants", "HKVariantsRevPhrases", "JPVariants", "JPShinjitaiCharacters", "JPShinjitaiPhrases"];
let total = 0;
for (const f of FILES) {
  const lines = readFileSync(join(src, f + ".txt"), "utf8").split("\n");
  const keep = [];
  for (const line of lines) {
    const [k, v] = line.split("\t");
    if (!k || !v) continue;
    const vals = v.trim().split(/\s+/);
    keep.push(k + "\t" + (CHAR.has(f) ? vals.join(" ") : vals[0]));
  }
  const body = keep.join("\n") + "\n";
  writeFileSync(join(out, f + ".txt"), body);
  total += Buffer.byteLength(body);
  console.log(f, keep.length);
}
copyFileSync(join(src, "LICENSE"), join(out, "LICENSE.txt"));
writeFileSync(join(out, "VERSION.txt"), `OpenCC ${tag} dictionaries (Apache-2.0), trimmed by scripts/gen-opencc-data.mjs\n`);
console.log("bytes", total);
