// Password-based text encryption shared by encrypt-text and decrypt-text.
// Format (must stay stable): base64( salt[16] | iv[12] | AES-256-GCM ciphertext+tag ).
// Key: PBKDF2-SHA256, 250,000 iterations, 256-bit AES-GCM key.
import { randomBytes, toB64 } from "./random";

export const ITERATIONS = 250_000;
const SALT = 16;
const IV = 12;
const TAG = 16;

async function deriveKey(pass: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptText(text: string, pass: string): Promise<string> {
  const salt = randomBytes(SALT);
  const iv = randomBytes(IV);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await deriveKey(pass, salt), new TextEncoder().encode(text)));
  const all = new Uint8Array(SALT + IV + ct.length);
  all.set(salt);
  all.set(iv, SALT);
  all.set(ct, SALT + IV);
  return toB64(all);
}

export class CipherFormatError extends Error {}

/** Decode the Base64 container. Accepts whitespace/line breaks and Base64URL characters. */
export function parseCipher(s: string): Uint8Array<ArrayBuffer> {
  let clean = s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!clean || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) throw new CipherFormatError("base64");
  clean = clean.padEnd(clean.length + ((4 - (clean.length % 4)) % 4), "=");
  let bin: string;
  try {
    bin = atob(clean);
  } catch {
    throw new CipherFormatError("base64");
  }
  const all = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  if (all.length < SALT + IV + TAG) throw new CipherFormatError("short");
  return all;
}

/** Throws CipherFormatError for malformed input, a DOMException (OperationError) for a wrong password. */
export async function decryptText(cipher: string, pass: string): Promise<string> {
  const all = parseCipher(cipher);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(SALT, SALT + IV) }, await deriveKey(pass, all.slice(0, SALT)), all.slice(SALT + IV));
  return new TextDecoder().decode(pt);
}
