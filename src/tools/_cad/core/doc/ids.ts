// Stable short ids for documents, features, params, sketch entities: 10 chars of Crockford base32 (no I L O U).
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

export function newId(len = 10): string {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  let s = "";
  for (const b of bytes) s += ALPHABET[b & 31];
  return s;
}

/** Next free "Base N" name: nextName(["Extrude 1", "Extrude 3"], "Extrude") -> "Extrude 4". */
export function nextName(existing: string[], base: string): string {
  let max = 0;
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")} (\\d+)$`, "u");
  for (const n of existing) {
    const m = re.exec(n);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${base} ${max + 1}`;
}
