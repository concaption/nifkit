// Split pasted text into separate equations: $$..$$, \[..\], \(..\), $..$ and equation-like environments when present,
// otherwise one equation per non-empty line.
export function splitEquations(text: string): string[] {
  const src = text.replace(/\r\n?/g, "\n");
  const re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<!\\)\$([^$\n]+?)(?<!\\)\$|\\begin\{(equation\*?|align\*?|gather\*?|multline\*?)\}([\s\S]+?)\\end\{\5\}/g;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const body = m[1] ?? m[2] ?? m[3] ?? m[4] ?? (m[5] ? envBody(m[5], m[6]) : "");
    const s = body.replace(/\\label\{[^}]*\}/g, "").trim();
    if (s) out.push(s);
  }
  if (out.length) return out;
  return src
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("%"));
}

function envBody(env: string, body: string) {
  if (/^(align|multline)/.test(env)) return `\\begin{aligned}${body}\\end{aligned}`;
  if (/^gather/.test(env)) return `\\begin{gathered}${body}\\end{gathered}`;
  return body;
}
