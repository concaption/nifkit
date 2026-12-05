// InScript, the standard Indian keyboard layout (Windows "Hindi Traditional" / "Bengali - INSCRIPT").
// Keyed by KeyboardEvent.code (physical key), so it works whatever layout the OS has active.
// Each entry is [unshifted, shifted]; "" = no character.

export type KeyMap = Record<string, [string, string]>;

export const ROWS: string[][] = [
  ["Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"],
  ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Backslash"],
  ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote"],
  ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash"],
];

/** Latin key caps (US layout) for the on-screen keyboard. */
export const LATIN: KeyMap = Object.fromEntries(
  ROWS.flat().map((code, i) => {
    const n = "`1234567890-=qwertyuiop[]\\asdfghjkl;'zxcvbnm,./"[i];
    const s = "~!@#$%^&*()_+QWERTYUIOP{}|ASDFGHJKL:\"ZXCVBNM<>?"[i];
    return [code, [n, s]];
  }),
);

const HI: KeyMap = {
  Backquote: ["ॊ", "ऒ"], Digit1: ["१", "ऍ"], Digit2: ["२", "ॅ"], Digit3: ["३", "्र"], Digit4: ["४", "र्"], Digit5: ["५", "ज्ञ"], Digit6: ["६", "त्र"], Digit7: ["७", "क्ष"], Digit8: ["८", "श्र"], Digit9: ["९", "("], Digit0: ["०", ")"], Minus: ["-", "ः"], Equal: ["ृ", "ऋ"],
  KeyQ: ["ौ", "औ"], KeyW: ["ै", "ऐ"], KeyE: ["ा", "आ"], KeyR: ["ी", "ई"], KeyT: ["ू", "ऊ"], KeyY: ["ब", "भ"], KeyU: ["ह", "ङ"], KeyI: ["ग", "घ"], KeyO: ["द", "ध"], KeyP: ["ज", "झ"], BracketLeft: ["ड", "ढ"], BracketRight: ["़", "ञ"], Backslash: ["ॉ", "ऑ"],
  KeyA: ["ो", "ओ"], KeyS: ["े", "ए"], KeyD: ["्", "अ"], KeyF: ["ि", "इ"], KeyG: ["ु", "उ"], KeyH: ["प", "फ"], KeyJ: ["र", "ऱ"], KeyK: ["क", "ख"], KeyL: ["त", "थ"], Semicolon: ["च", "छ"], Quote: ["ट", "ठ"],
  KeyZ: ["ॆ", "ऎ"], KeyX: ["ं", "ँ"], KeyC: ["म", "ण"], KeyV: ["न", "ऩ"], KeyB: ["व", "ऴ"], KeyN: ["ल", "ळ"], KeyM: ["स", "श"], Comma: [",", "ष"], Period: [".", "।"], Slash: ["य", "य़"],
};

const BN: KeyMap = {
  Backquote: ["", ""], Digit1: ["১", ""], Digit2: ["২", ""], Digit3: ["৩", "্র"], Digit4: ["৪", "র্"], Digit5: ["৫", "জ্ঞ"], Digit6: ["৬", "ত্র"], Digit7: ["৭", "ক্ষ"], Digit8: ["৮", "শ্র"], Digit9: ["৯", "("], Digit0: ["০", ")"], Minus: ["-", "ঃ"], Equal: ["ৃ", "ঋ"],
  KeyQ: ["ৌ", "ঔ"], KeyW: ["ৈ", "ঐ"], KeyE: ["া", "আ"], KeyR: ["ী", "ঈ"], KeyT: ["ূ", "ঊ"], KeyY: ["ব", "ভ"], KeyU: ["হ", "ঙ"], KeyI: ["গ", "ঘ"], KeyO: ["দ", "ধ"], KeyP: ["জ", "ঝ"], BracketLeft: ["ড", "ঢ"], BracketRight: ["়", "ঞ"], Backslash: ["", ""],
  KeyA: ["ো", "ও"], KeyS: ["ে", "এ"], KeyD: ["্", "অ"], KeyF: ["ি", "ই"], KeyG: ["ু", "উ"], KeyH: ["প", "ফ"], KeyJ: ["র", ""], KeyK: ["ক", "খ"], KeyL: ["ত", "থ"], Semicolon: ["চ", "ছ"], Quote: ["ট", "ঠ"],
  KeyZ: ["", ""], KeyX: ["ং", "ঁ"], KeyC: ["ম", "ণ"], KeyV: ["ন", ""], KeyB: ["ব", ""], KeyN: ["ল", ""], KeyM: ["স", "শ"], Comma: [",", "ষ"], Period: [".", "।"], Slash: ["য", "য়"],
};

export const INSCRIPT: Partial<Record<string, KeyMap>> = { hi: HI, bn: BN };

/** The key (and whether Shift is needed) that types the next part of `rest`, longest match first. */
export function keyFor(map: KeyMap, rest: string): { code: string; shift: boolean } | null {
  let best: { code: string; shift: boolean; len: number } | null = null;
  for (const [code, [n, s]] of Object.entries(map)) {
    for (const [out, shift] of [[n, false], [s, true]] as const) {
      const o = out.normalize("NFC");
      if (o && rest.startsWith(o) && (!best || o.length > best.len)) best = { code, shift, len: o.length };
    }
  }
  return best && { code: best.code, shift: best.shift };
}
