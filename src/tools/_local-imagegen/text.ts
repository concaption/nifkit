// Text-side helpers for the local image models, pure and unit-tested:
//  - a CLIP byte-level BPE tokenizer for SDXS (the algorithm of OpenAI CLIP's simple_tokenizer, MIT; reimplemented),
//  - the 4-bit embedding-table decoder and prompt layout for SANA-Sprint's Gemma 2 text encoder.

// ---------- CLIP BPE ----------

export const CLIP = { bos: 49406, eos: 49407, len: 77 } as const;

/** GPT-2 / CLIP byte to printable-unicode table. */
export function bytesToUnicode(): string[] {
  const bs: number[] = [];
  for (let i = 33; i <= 126; i++) bs.push(i);
  for (let i = 161; i <= 172; i++) bs.push(i);
  for (let i = 174; i <= 255; i++) bs.push(i);
  const cs = bs.slice();
  let n = 0;
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n++);
    }
  }
  const out: string[] = new Array(256);
  bs.forEach((b, i) => (out[b] = String.fromCharCode(cs[i])));
  return out;
}

const PAT = /<\|startoftext\|>|<\|endoftext\|>|'s|'t|'re|'ve|'m|'ll|'d|[\p{L}]+|[\p{N}]|[^\s\p{L}\p{N}]+/giu;

export type ClipTokenizer = { encode(text: string): number[] };

/** Build a tokenizer from vocab.json (token -> id) and merges.txt. */
export function clipTokenizer(vocab: Record<string, number>, merges: string): ClipTokenizer {
  const ranks = new Map<string, number>();
  const lines = merges.split("\n");
  let r = 0;
  for (const l of lines) {
    if (!l || l.startsWith("#version")) continue;
    ranks.set(l.trim(), r++);
  }
  const b2u = bytesToUnicode();
  const enc = new TextEncoder();
  const cache = new Map<string, string[]>();
  const bpe = (token: string): string[] => {
    const hit = cache.get(token);
    if (hit) return hit;
    let word = [...token.slice(0, -1)].concat(token.slice(-1) + "</w>");
    if (word.length === 1) return [word[0]];
    for (;;) {
      let best = -1;
      let bestRank = Infinity;
      for (let i = 0; i < word.length - 1; i++) {
        const k = ranks.get(`${word[i]} ${word[i + 1]}`);
        if (k !== undefined && k < bestRank) {
          bestRank = k;
          best = i;
        }
      }
      if (best < 0) break;
      const a = word[best];
      const b = word[best + 1];
      const next: string[] = [];
      for (let i = 0; i < word.length; ) {
        if (i < word.length - 1 && word[i] === a && word[i + 1] === b) {
          next.push(a + b);
          i += 2;
        } else next.push(word[i++]);
      }
      word = next;
      if (word.length === 1) break;
    }
    cache.set(token, word);
    return word;
  };
  return {
    encode(text: string) {
      const clean = text.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
      const ids: number[] = [];
      for (const m of clean.matchAll(PAT)) {
        const tok = [...enc.encode(m[0])].map((b) => b2u[b]).join("");
        for (const piece of bpe(tok)) {
          const id = vocab[piece];
          if (id !== undefined) ids.push(id);
        }
      }
      return ids;
    },
  };
}

/** CLIP input ids: start, at most 75 tokens, end, padded with end to 77. */
export function clipIds(tok: ClipTokenizer, text: string): number[] {
  const body = tok.encode(text).slice(0, CLIP.len - 2);
  const ids = [CLIP.bos, ...body, CLIP.eos];
  while (ids.length < CLIP.len) ids.push(CLIP.eos);
  return ids;
}

// ---------- SANA-Sprint / Gemma 2 ----------

export const GEMMA = { dim: 2304, block: 32 } as const;

/**
 * The instruction SANA prepends to every prompt (the diffusers SanaSprintPipeline default "complex human
 * instruction"); the text encoder reads it, and only its last token is kept in front of the user's prompt.
 */
export const SANA_INSTRUCTION = [
  "Given a user prompt, generate an 'Enhanced prompt' that provides detailed visual descriptions suitable for image generation. Evaluate the level of detail in the user prompt:",
  "- If the prompt is simple, focus on adding specifics about colors, shapes, sizes, textures, and spatial relationships to create vivid and concrete scenes.",
  "- If the prompt is already detailed, refine and enhance the existing details slightly without overcomplicating.",
  "Here are examples of how to transform or refine prompts:",
  "- User Prompt: A cat sleeping -> Enhanced: A small, fluffy white cat curled up in a round shape, sleeping peacefully on a warm sunny windowsill, surrounded by pots of blooming red flowers.",
  "- User Prompt: A busy city street -> Enhanced: A bustling city street scene at dusk, featuring glowing street lamps, a diverse crowd of people in colorful clothing, and a double-decker bus passing by towering glass skyscrapers.",
  "Please generate only the enhanced description for the prompt below and avoid including any additional commentary or evaluations:",
  "User Prompt: ",
].join("\n");

/**
 * Which encoder positions become the caption. The reference pads to instruction + 298 tokens, keeps position 0 and
 * the last 299 positions, and masks the padding; with no padding that is position 0 and positions nChi-1 .. len-1.
 * `len` is the unpadded token count, already truncated to nChi + 298.
 */
export function sanaSelect(nChi: number, len: number): number[] {
  const out = [0];
  for (let i = Math.max(1, nChi - 1); i < len; i++) out.push(i);
  return out;
}
export const sanaMaxLen = (nChi: number) => nChi + 300 - 2;

/**
 * Decode rows of the 4-bit embedding table: each row is dim/2 bytes (even column in the low nibble, stored plus 8)
 * and dim/32 float16 scales. `q` and `scales` hold the rows in `ids` order, back to back.
 */
export function dequantRows(q: Uint8Array, scales: Uint16Array, rows: number, dim: number = GEMMA.dim, block: number = GEMMA.block, half: (h: number) => number): Float32Array {
  const out = new Float32Array(rows * dim);
  const rb = dim / 2;
  const sb = dim / block;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < dim; c++) {
      const byte = q[r * rb + (c >> 1)];
      const nib = c & 1 ? byte >> 4 : byte & 15;
      out[r * dim + c] = (nib - 8) * half(scales[r * sb + Math.floor(c / block)]);
    }
  }
  return out;
}

/** Gather rows `idx` of a [n, dim] matrix. */
export function gatherRows(m: Float32Array, dim: number, idx: number[]): Float32Array {
  const out = new Float32Array(idx.length * dim);
  idx.forEach((r, i) => out.set(m.subarray(r * dim, (r + 1) * dim), i * dim));
  return out;
}
