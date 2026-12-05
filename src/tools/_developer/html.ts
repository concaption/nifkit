// HTML entity helpers.
export const NAMED: Record<string, string> = {
  " ": "nbsp", "¡": "iexcl", "¢": "cent", "£": "pound", "¤": "curren", "¥": "yen", "¦": "brvbar", "§": "sect", "¨": "uml", "©": "copy",
  "ª": "ordf", "«": "laquo", "¬": "not", "­": "shy", "®": "reg", "¯": "macr", "°": "deg", "±": "plusmn", "²": "sup2", "³": "sup3",
  "´": "acute", "µ": "micro", "¶": "para", "·": "middot", "¸": "cedil", "¹": "sup1", "º": "ordm", "»": "raquo", "¼": "frac14", "½": "frac12",
  "¾": "frac34", "¿": "iquest", "×": "times", "÷": "divide", "À": "Agrave", "Á": "Aacute", "Â": "Acirc", "Ã": "Atilde", "Ä": "Auml", "Å": "Aring",
  "Æ": "AElig", "Ç": "Ccedil", "È": "Egrave", "É": "Eacute", "Ê": "Ecirc", "Ë": "Euml", "Ì": "Igrave", "Í": "Iacute", "Î": "Icirc", "Ï": "Iuml",
  "Ñ": "Ntilde", "Ò": "Ograve", "Ó": "Oacute", "Ô": "Ocirc", "Õ": "Otilde", "Ö": "Ouml", "Ø": "Oslash", "Ù": "Ugrave", "Ú": "Uacute", "Û": "Ucirc",
  "Ü": "Uuml", "Ý": "Yacute", "ß": "szlig", "à": "agrave", "á": "aacute", "â": "acirc", "ã": "atilde", "ä": "auml", "å": "aring", "æ": "aelig",
  "ç": "ccedil", "è": "egrave", "é": "eacute", "ê": "ecirc", "ë": "euml", "ì": "igrave", "í": "iacute", "î": "icirc", "ï": "iuml", "ñ": "ntilde",
  "ò": "ograve", "ó": "oacute", "ô": "ocirc", "õ": "otilde", "ö": "ouml", "ø": "oslash", "ù": "ugrave", "ú": "uacute", "û": "ucirc", "ü": "uuml",
  "ý": "yacute", "ÿ": "yuml", "Œ": "OElig", "œ": "oelig", "Š": "Scaron", "š": "scaron", "Ÿ": "Yuml", "ƒ": "fnof", "ˆ": "circ", "˜": "tilde",
  "–": "ndash", "—": "mdash", "‘": "lsquo", "’": "rsquo", "‚": "sbquo", "“": "ldquo", "”": "rdquo", "„": "bdquo", "†": "dagger", "‡": "Dagger",
  "•": "bull", "…": "hellip", "‰": "permil", "′": "prime", "″": "Prime", "‹": "lsaquo", "›": "rsaquo", "€": "euro", "™": "trade", "←": "larr",
  "↑": "uarr", "→": "rarr", "↓": "darr", "↔": "harr", "⇒": "rArr", "⇔": "hArr", "∀": "forall", "∂": "part", "∃": "exist", "∅": "empty",
  "∇": "nabla", "∈": "isin", "∉": "notin", "∏": "prod", "∑": "sum", "−": "minus", "√": "radic", "∞": "infin", "∧": "and", "∨": "or",
  "∩": "cap", "∪": "cup", "∫": "int", "≈": "asymp", "≠": "ne", "≡": "equiv", "≤": "le", "≥": "ge", "♠": "spades", "♣": "clubs",
  "♥": "hearts", "♦": "diams", "Α": "Alpha", "Β": "Beta", "Γ": "Gamma", "Δ": "Delta", "Ω": "Omega", "α": "alpha", "β": "beta", "γ": "gamma",
  "δ": "delta", "ε": "epsilon", "θ": "theta", "λ": "lambda", "μ": "mu", "π": "pi", "σ": "sigma", "τ": "tau", "φ": "phi", "ω": "omega",
  " ": "thinsp", "‌": "zwnj", "‍": "zwj", "‎": "lrm", "‏": "rlm",
};

const BASIC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export type EncodeScope = "special" | "nonascii" | "all";
export function encodeEntities(s: string, o: { scope: EncodeScope; named: boolean; hex: boolean; quotes: boolean }) {
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (ch in BASIC && (o.quotes || (ch !== '"' && ch !== "'"))) {
      out += BASIC[ch];
      continue;
    }
    const encodeIt = o.scope === "all" ? !/[\s]/.test(ch) : o.scope === "nonascii" ? cp > 0x7e : false;
    if (!encodeIt) {
      out += ch;
      continue;
    }
    if (o.named && NAMED[ch]) out += `&${NAMED[ch]};`;
    else out += o.hex ? `&#x${cp.toString(16).toUpperCase()};` : `&#${cp};`;
  }
  return out;
}

/** Decode every HTML5 named and numeric reference using the browser's parser (textarea content is RCDATA, no markup runs). */
export function decodeEntities(s: string) {
  const ta = document.createElement("textarea");
  ta.innerHTML = s;
  return ta.value;
}

export function countEntities(s: string) {
  return (s.match(/&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]+);?/gi) ?? []).length;
}

/** Visible text of an HTML fragment (DOMParser does not run scripts). */
export function stripTags(s: string) {
  const doc = new DOMParser().parseFromString(s, "text/html");
  doc.querySelectorAll("script,style,template").forEach((n) => n.remove());
  return doc.body.textContent ?? "";
}
