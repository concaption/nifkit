// LaTeX math symbol catalogue shared by the latex pack: palette, symbol finder, latex <-> unicode.
// Each row: "command char [package]". Package is omitted for symbols that work in plain LaTeX + KaTeX.
export type Sym = { cmd: string; ch: string; cat: Cat; pkg?: string; mode?: "text" };
export type Cat = "greek" | "binary" | "relation" | "arrow" | "bigop" | "misc" | "delim" | "logic" | "letter" | "text";

const RAW: Record<Cat, string> = {
  greek: `
\\alpha α|\\beta β|\\gamma γ|\\delta δ|\\epsilon ϵ|\\varepsilon ε|\\zeta ζ|\\eta η|\\theta θ|\\vartheta ϑ|\\iota ι|\\kappa κ|\\varkappa ϰ amssymb|\\lambda λ|\\mu μ|\\nu ν|\\xi ξ|\\pi π|\\varpi ϖ|\\rho ρ|\\varrho ϱ|\\sigma σ|\\varsigma ς|\\tau τ|\\upsilon υ|\\phi ϕ|\\varphi φ|\\chi χ|\\psi ψ|\\omega ω|\\digamma ϝ amssymb|
\\Gamma Γ|\\Delta Δ|\\Theta Θ|\\Lambda Λ|\\Xi Ξ|\\Pi Π|\\Sigma Σ|\\Upsilon Υ|\\Phi Φ|\\Psi Ψ|\\Omega Ω`,
  binary: `
+ +|- −|\\pm ±|\\mp ∓|\\times ×|\\div ÷|\\cdot ⋅|\\ast ∗|\\star ⋆|\\circ ∘|\\bullet ∙|\\oplus ⊕|\\ominus ⊖|\\otimes ⊗|\\oslash ⊘|\\odot ⊙|\\cap ∩|\\cup ∪|\\uplus ⊎|\\sqcap ⊓|\\sqcup ⊔|\\vee ∨|\\wedge ∧|\\setminus ∖|\\wr ≀|\\diamond ⋄|\\bigtriangleup △|\\bigtriangledown ▽|\\triangleleft ◃|\\triangleright ▹|\\dagger †|\\ddagger ‡|\\amalg ⨿|\\dotplus ∔ amssymb|\\ltimes ⋉ amssymb|\\rtimes ⋊ amssymb|\\boxplus ⊞ amssymb|\\boxminus ⊟ amssymb|\\boxtimes ⊠ amssymb|\\boxdot ⊡ amssymb|\\curlyvee ⋎ amssymb|\\curlywedge ⋏ amssymb|\\intercal ⊺ amssymb|\\divideontimes ⋇ amssymb|\\centerdot ⋅ amssymb`,
  relation: `
= =|< <|> >|\\leq ≤|\\geq ≥|\\neq ≠|\\equiv ≡|\\approx ≈|\\sim ∼|\\simeq ≃|\\cong ≅|\\propto ∝|\\ll ≪|\\gg ≫|\\subset ⊂|\\supset ⊃|\\subseteq ⊆|\\supseteq ⊇|\\in ∈|\\ni ∋|\\notin ∉|\\perp ⊥|\\parallel ∥|\\mid ∣|\\nmid ∤ amssymb|\\vdash ⊢|\\dashv ⊣|\\models ⊨|\\prec ≺|\\succ ≻|\\preceq ⪯|\\succeq ⪰|\\asymp ≍|\\doteq ≐|\\bowtie ⋈|\\sqsubseteq ⊑|\\sqsupseteq ⊒|\\smile ⌣|\\frown ⌢|\\leqslant ⩽ amssymb|\\geqslant ⩾ amssymb|\\lesssim ≲ amssymb|\\gtrsim ≳ amssymb|\\approxeq ≊ amssymb|\\backsim ∽ amssymb|\\triangleq ≜ amssymb|\\coloneqq ≔ mathtools|\\nless ≮ amssymb|\\ngtr ≯ amssymb|\\nleq ≰ amssymb|\\ngeq ≱ amssymb|\\nsim ≁ amssymb|\\ncong ≇ amssymb|\\subsetneq ⊊ amssymb|\\supsetneq ⊋ amssymb|\\nsubseteq ⊈ amssymb|\\nsupseteq ⊉ amssymb|\\therefore ∴ amssymb|\\because ∵ amssymb|\\vDash ⊨ amssymb|\\Vdash ⊩ amssymb`,
  arrow: `
\\leftarrow ←|\\rightarrow →|\\to →|\\gets ←|\\leftrightarrow ↔|\\Leftarrow ⇐|\\Rightarrow ⇒|\\Leftrightarrow ⇔|\\uparrow ↑|\\downarrow ↓|\\updownarrow ↕|\\Uparrow ⇑|\\Downarrow ⇓|\\Updownarrow ⇕|\\mapsto ↦|\\longmapsto ⟼|\\longleftarrow ⟵|\\longrightarrow ⟶|\\longleftrightarrow ⟷|\\Longleftarrow ⟸|\\Longrightarrow ⟹|\\Longleftrightarrow ⟺|\\iff ⟺|\\implies ⟹|\\impliedby ⟸|\\nearrow ↗|\\searrow ↘|\\swarrow ↙|\\nwarrow ↖|\\hookleftarrow ↩|\\hookrightarrow ↪|\\leftharpoonup ↼|\\rightharpoonup ⇀|\\leftharpoondown ↽|\\rightharpoondown ⇁|\\rightleftharpoons ⇌|\\leadsto ⇝ amssymb|\\twoheadrightarrow ↠ amssymb|\\twoheadleftarrow ↞ amssymb|\\rightrightarrows ⇉ amssymb|\\leftleftarrows ⇇ amssymb|\\leftrightarrows ⇆ amssymb|\\rightleftarrows ⇄ amssymb|\\curvearrowright ↷ amssymb|\\curvearrowleft ↶ amssymb|\\circlearrowright ↻ amssymb|\\circlearrowleft ↺ amssymb|\\nrightarrow ↛ amssymb|\\nleftarrow ↚ amssymb|\\nRightarrow ⇏ amssymb|\\nLeftrightarrow ⇎ amssymb|\\rightsquigarrow ⇝ amssymb|\\Lsh ↰ amssymb|\\Rsh ↱ amssymb`,
  bigop: `
\\sum ∑|\\prod ∏|\\coprod ∐|\\int ∫|\\iint ∬ amsmath|\\iiint ∭ amsmath|\\oint ∮|\\bigcup ⋃|\\bigcap ⋂|\\bigvee ⋁|\\bigwedge ⋀|\\bigoplus ⨁|\\bigotimes ⨂|\\bigodot ⨀|\\biguplus ⨄|\\bigsqcup ⨆`,
  misc: `
\\infty ∞|\\partial ∂|\\nabla ∇|\\forall ∀|\\exists ∃|\\nexists ∄ amssymb|\\emptyset ∅|\\varnothing ∅ amssymb|\\neg ¬|\\lnot ¬|\\angle ∠|\\measuredangle ∡ amssymb|\\triangle △|\\square □ amssymb|\\blacksquare ■ amssymb|\\Box □ amssymb|\\Diamond ◇ amssymb|\\lozenge ◊ amssymb|\\blacklozenge ⧫ amssymb|\\bigstar ★ amssymb|\\top ⊤|\\bot ⊥|\\aleph ℵ|\\beth ℶ amssymb|\\hbar ℏ|\\hslash ℏ amssymb|\\ell ℓ|\\wp ℘|\\Re ℜ|\\Im ℑ|\\prime ′|\\degree ° gensymb|\\ldots …|\\cdots ⋯|\\vdots ⋮|\\ddots ⋱|\\clubsuit ♣|\\diamondsuit ♢|\\heartsuit ♡|\\spadesuit ♠|\\flat ♭|\\natural ♮|\\sharp ♯|\\checkmark ✓ amssymb|\\maltese ✠ amssymb|\\surd √|\\mho ℧ amssymb|\\eth ð amssymb|\\complement ∁ amssymb|\\imath ı|\\jmath ȷ|\\S §|\\P ¶|\\dag †|\\ddag ‡|\\copyright ©|\\pounds £`,
  delim: `
( (|) )|[ [|] ]|\\{ {|\\} }|\\langle ⟨|\\rangle ⟩|\\lfloor ⌊|\\rfloor ⌋|\\lceil ⌈|\\rceil ⌉|\\lVert ‖ amsmath|\\rVert ‖ amsmath|/ /|\\backslash \\|\\ulcorner ⌜ amssymb|\\urcorner ⌝ amssymb|\\llcorner ⌞ amssymb|\\lrcorner ⌟ amssymb`,
  logic: `
\\land ∧|\\lor ∨|\\lnot ¬|\\forall ∀|\\exists ∃|\\vdash ⊢|\\models ⊨|\\top ⊤|\\bot ⊥|\\veebar ⊻ amssymb|\\barwedge ⊼ amssymb|\\Rightarrow ⇒|\\Leftrightarrow ⇔|\\in ∈|\\notin ∉|\\subset ⊂|\\subseteq ⊆|\\cup ∪|\\cap ∩|\\setminus ∖|\\emptyset ∅`,
  letter: `
\\mathbb{N} ℕ amssymb|\\mathbb{Z} ℤ amssymb|\\mathbb{Q} ℚ amssymb|\\mathbb{R} ℝ amssymb|\\mathbb{C} ℂ amssymb|\\mathbb{P} ℙ amssymb|\\mathbb{H} ℍ amssymb|\\mathcal{L} ℒ|\\mathcal{F} ℱ|\\mathcal{H} ℋ|\\mathcal{B} ℬ|\\mathcal{E} ℰ|\\mathcal{M} ℳ|\\mathcal{O} 𝒪|\\mathcal{A} 𝒜|\\mathcal{N} 𝒩|\\mathcal{P} 𝒫|\\mathcal{S} 𝒮|\\mathfrak{g} 𝔤 amssymb|\\mathfrak{A} 𝔄 amssymb`,
  text: `
\\textdegree ° textcomp|\\textmu µ textcomp|\\texttimes × textcomp|\\textendash –|\\textemdash —|\\textbullet •|\\textellipsis …|\\textregistered ®|\\texttrademark ™|\\euro € eurosym`,
};

function parse(): Sym[] {
  const out: Sym[] = [];
  for (const [cat, s] of Object.entries(RAW) as [Cat, string][]) {
    for (const item of s.replace(/\n/g, "").split("|")) {
      const t = item.trim();
      if (!t) continue;
      // Delimiter rows with a literal "|" cannot be split by "|"; handled below.
      const parts = t.split(" ");
      if (parts.length < 2) continue;
      const [cmd, ch, pkg] = parts;
      out.push({ cmd, ch, cat, pkg, mode: cat === "text" ? "text" : undefined });
    }
  }
  // The bar delimiters (the "|" separator eats them above).
  out.push({ cmd: "|", ch: "|", cat: "delim" }, { cmd: "\\|", ch: "‖", cat: "delim" }, { cmd: "\\vert", ch: "|", cat: "delim" }, { cmd: "\\lvert", ch: "|", cat: "delim", pkg: "amsmath" }, { cmd: "\\rvert", ch: "|", cat: "delim", pkg: "amsmath" });
  return out.filter((s, i, a) => s.ch && a.findIndex((o) => o.cmd === s.cmd && o.cat === s.cat) === i);
}

export const SYMBOLS: Sym[] = parse();
export const CATS: Cat[] = ["greek", "binary", "relation", "arrow", "bigop", "misc", "delim", "logic", "letter", "text"];

/** Structures for the equation palette: label shown on the button, LaTeX inserted, and where the caret goes ("|" marks it). */
export type Snip = { label: string; tex: string; insert: string };
export const STRUCTURES: Snip[] = [
  { label: "a/b", tex: "\\frac{a}{b}", insert: "\\frac{|}{}" },
  { label: "x^n", tex: "x^{n}", insert: "^{|}" },
  { label: "x_i", tex: "x_{i}", insert: "_{|}" },
  { label: "sqrt", tex: "\\sqrt{x}", insert: "\\sqrt{|}" },
  { label: "nroot", tex: "\\sqrt[n]{x}", insert: "\\sqrt[|]{}" },
  { label: "sum", tex: "\\sum_{i=1}^{n}", insert: "\\sum_{i=1}^{n} |" },
  { label: "prod", tex: "\\prod_{i=1}^{n}", insert: "\\prod_{i=1}^{n} |" },
  { label: "int", tex: "\\int_{a}^{b}", insert: "\\int_{|}^{} \\, dx" },
  { label: "lim", tex: "\\lim_{x \\to 0}", insert: "\\lim_{x \\to |}" },
  { label: "dd", tex: "\\frac{d}{dx}", insert: "\\frac{d}{d|}" },
  { label: "pd", tex: "\\frac{\\partial f}{\\partial x}", insert: "\\frac{\\partial |}{\\partial }" },
  { label: "paren", tex: "\\left( x \\right)", insert: "\\left( | \\right)" },
  { label: "brack", tex: "\\left[ x \\right]", insert: "\\left[ | \\right]" },
  { label: "brace", tex: "\\left\\{ x \\right\\}", insert: "\\left\\{ | \\right\\}" },
  { label: "abs", tex: "\\left| x \\right|", insert: "\\left| | \\right|" },
  { label: "norm", tex: "\\lVert x \\rVert", insert: "\\lVert | \\rVert" },
  { label: "binom", tex: "\\binom{n}{k}", insert: "\\binom{|}{}" },
  { label: "hat", tex: "\\hat{x}", insert: "\\hat{|}" },
  { label: "bar", tex: "\\bar{x}", insert: "\\bar{|}" },
  { label: "vec", tex: "\\vec{v}", insert: "\\vec{|}" },
  { label: "dot", tex: "\\dot{x}", insert: "\\dot{|}" },
  { label: "ddot", tex: "\\ddot{x}", insert: "\\ddot{|}" },
  { label: "tilde", tex: "\\tilde{x}", insert: "\\tilde{|}" },
  { label: "overline", tex: "\\overline{AB}", insert: "\\overline{|}" },
  { label: "underbrace", tex: "\\underbrace{x}_{n}", insert: "\\underbrace{|}_{}" },
  { label: "overset", tex: "\\overset{!}{=}", insert: "\\overset{|}{}" },
  { label: "text", tex: "\\text{if }", insert: "\\text{|}" },
  { label: "bold", tex: "\\mathbf{x}", insert: "\\mathbf{|}" },
  { label: "bb", tex: "\\mathbb{R}", insert: "\\mathbb{|}" },
  { label: "cal", tex: "\\mathcal{L}", insert: "\\mathcal{|}" },
  { label: "pmatrix", tex: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}", insert: "\\begin{pmatrix} | & \\\\  & \\end{pmatrix}" },
  { label: "bmatrix", tex: "\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}", insert: "\\begin{bmatrix} | & \\\\  & \\end{bmatrix}" },
  { label: "vmatrix", tex: "\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}", insert: "\\begin{vmatrix} | & \\\\  & \\end{vmatrix}" },
  { label: "cases", tex: "\\begin{cases} a & x>0 \\\\ b & x \\le 0 \\end{cases}", insert: "\\begin{cases} | & \\\\  & \\end{cases}" },
  { label: "aligned", tex: "\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}", insert: "\\begin{aligned} | &=  \\\\  &=  \\end{aligned}" },
  { label: "sin", tex: "\\sin", insert: "\\sin |" },
  { label: "cos", tex: "\\cos", insert: "\\cos |" },
  { label: "tan", tex: "\\tan", insert: "\\tan |" },
  { label: "log", tex: "\\log", insert: "\\log |" },
  { label: "ln", tex: "\\ln", insert: "\\ln |" },
  { label: "exp", tex: "e^{x}", insert: "e^{|}" },
  { label: "max", tex: "\\max", insert: "\\max_{|}" },
];

/** Search the catalogue by command, character or category words. */
export function searchSymbols(q: string, list: Sym[] = SYMBOLS) {
  const s = q.trim().toLowerCase().replace(/^\\/, "");
  if (!s) return list;
  return list.filter((x) => x.cmd.toLowerCase().replace(/^\\/, "").includes(s) || x.ch === q.trim() || x.cat === s || (x.pkg ?? "").includes(s));
}
