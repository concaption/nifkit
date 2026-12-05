"use client";
import { useMemo, useState } from "react";
import { Check, Output, Segmented, type ToolProps } from "./kit";
import { Area, ChipSet, CodeOut, GenLayout, Section, list } from "./_devops/ui";

type Eol = "auto" | "lf" | "none";

const LF = ["*.sh", "*.bash", "Makefile", "*.mk", "Dockerfile", "*.py", "*.rb", "*.pl", "*.yml", "*.yaml"];
const CRLF = ["*.bat", "*.cmd", "*.ps1", "*.psm1", "*.sln", "*.vcxproj", "*.csproj"];
const BIN: Record<string, string[]> = {
  images: ["*.png", "*.jpg", "*.jpeg", "*.gif", "*.webp", "*.avif", "*.ico", "*.bmp", "*.tiff"],
  fonts: ["*.woff", "*.woff2", "*.ttf", "*.otf", "*.eot"],
  archives: ["*.zip", "*.gz", "*.tgz", "*.7z", "*.rar", "*.tar", "*.jar"],
  media: ["*.mp3", "*.mp4", "*.mov", "*.wav", "*.webm", "*.ogg"],
  docs: ["*.pdf", "*.docx", "*.xlsx", "*.pptx"],
  exe: ["*.exe", "*.dll", "*.so", "*.dylib", "*.class", "*.pyc", "*.wasm"],
};
const LFS = ["*.psd", "*.ai", "*.sketch", "*.fig", "*.blend", "*.fbx", "*.obj", "*.mp4", "*.mov", "*.wav", "*.zip", "*.7z", "*.iso", "*.dmg", "*.bin", "*.onnx", "*.safetensors", "*.pt", "*.h5", "*.parquet", "*.sqlite"];
const DIFF: Record<string, string> = {
  "*.md": "markdown",
  "*.py": "python",
  "*.rb": "ruby",
  "*.go": "golang",
  "*.rs": "rust",
  "*.java": "java",
  "*.cs": "csharp",
  "*.php": "php",
  "*.css": "css",
  "*.html": "html",
  "*.tex": "tex",
  "*.ex": "elixir",
  "*.kt": "kotlin",
};
const LOCKS = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "Cargo.lock", "poetry.lock", "uv.lock", "composer.lock", "Gemfile.lock", "go.sum"];

export default function GitattributesGenerator({ t, c }: ToolProps) {
  const [eol, setEol] = useState<Eol>("auto");
  const [lf, setLf] = useState<string[]>(["*.sh", "*.bash", "Makefile", "Dockerfile"]);
  const [crlf, setCrlf] = useState<string[]>(["*.bat", "*.cmd", "*.ps1"]);
  const [bins, setBins] = useState<string[]>(["images", "fonts", "archives", "docs"]);
  const [lfs, setLfs] = useState<string[]>([]);
  const [diffs, setDiffs] = useState<string[]>(["*.md", "*.py", "*.go"]);
  const [locks, setLocks] = useState(true);
  const [vendored, setVendored] = useState("vendor/**\nthird_party/**");
  const [generated, setGenerated] = useState("dist/**\n*.min.js\n*.min.css");
  const [docs, setDocs] = useState("docs/**");
  const [exportIgnore, setExportIgnore] = useState(".github/\n.gitattributes\n.gitignore\ntests/");
  const [custom, setCustom] = useState("");

  const out = useMemo(() => {
    const b: string[] = [];
    const lfsSet = new Set(lfs);
    if (eol !== "none") b.push(`# Normalize line endings in the repository\n* text=auto${eol === "lf" ? " eol=lf" : ""}`);
    if (lf.length) b.push("# Always LF, even on Windows\n" + lf.map((p) => `${p} text eol=lf`).join("\n"));
    if (crlf.length) b.push("# Always CRLF\n" + crlf.map((p) => `${p} text eol=crlf`).join("\n"));
    const binList = bins.flatMap((k) => BIN[k]).filter((p) => !lfsSet.has(p));
    if (binList.length) b.push("# Binary files: no line-ending changes, no text diff\n" + [...new Set(binList)].map((p) => `${p} binary`).join("\n"));
    if (lfs.length) b.push("# Git LFS (run: git lfs install)\n" + lfs.map((p) => `${p} filter=lfs diff=lfs merge=lfs -text`).join("\n"));
    if (diffs.length) b.push("# Language-aware diff hunk headers\n" + diffs.map((p) => `${p} diff=${DIFF[p]}`).join("\n"));
    if (locks) b.push("# Lockfiles: collapse in GitHub diffs and leave out of language stats\n" + LOCKS.map((p) => `${p} linguist-generated=true`).join("\n"));
    const ling: string[] = [];
    for (const p of list(vendored)) ling.push(`${p} linguist-vendored`);
    for (const p of list(generated)) ling.push(`${p} linguist-generated`);
    for (const p of list(docs)) ling.push(`${p} linguist-documentation`);
    if (ling.length) b.push("# GitHub Linguist: exclude from language stats and collapse in diffs\n" + ling.join("\n"));
    const ex = list(exportIgnore);
    if (ex.length) b.push("# Leave out of git archive / release tarballs\n" + ex.map((p) => `${p} export-ignore`).join("\n"));
    if (custom.trim()) b.push("# Custom\n" + custom.trim());
    return b.join("\n\n") + "\n";
  }, [eol, lf, crlf, bins, lfs, diffs, locks, vendored, generated, docs, exportIgnore, custom]);

  const renorm = "git add --renormalize .\ngit commit -m \"Normalize line endings\"" + (lfs.length ? `\n\n# Move files that are already committed into LFS:\ngit lfs migrate import --include="${lfs.join(",")}" --everything` : "");

  return (
    <GenLayout
      form={
        <>
          <Section title={t.eol}>
            <Segmented label={t.eol} value={eol} onChange={setEol} options={[{ value: "auto", label: t.eolAuto }, { value: "lf", label: t.eolLf }, { value: "none", label: t.eolNone }]} />
            <p className="text-xs text-text-tertiary">{t[`h_${eol}`]}</p>
            <ChipSet label={t.forceLf} all={LF} value={lf} set={setLf} mono />
            <ChipSet label={t.forceCrlf} all={CRLF} value={crlf} set={setCrlf} mono />
          </Section>
          <Section title={t.binary}>
            <ChipSet label={t.binaryGroups} all={Object.keys(BIN).map((k) => ({ value: k, label: t[`b_${k}`] }))} value={bins} set={setBins} />
            <ChipSet label={t.lfs} all={LFS} value={lfs} set={setLfs} mono />
            <p className="text-xs text-text-tertiary">{t.lfsHint}</p>
          </Section>
          <Section title={t.diff}>
            <ChipSet label={t.diffDrivers} all={Object.keys(DIFF).map((k) => ({ value: k, label: `${k} (${DIFF[k]})` }))} value={diffs} set={setDiffs} mono />
            <Check label={t.locks} v={locks} set={setLocks} />
          </Section>
          <Section title={t.linguist}>
            <Area label={t.vendored} value={vendored} set={setVendored} rows={2} />
            <Area label={t.generated} value={generated} set={setGenerated} rows={2} />
            <Area label={t.documentation} value={docs} set={setDocs} rows={1} />
          </Section>
          <Section title={t.other}>
            <Area label={t.exportIgnore} value={exportIgnore} set={setExportIgnore} rows={3} hint={t.exportHint} />
            <Area label={t.custom} value={custom} set={setCustom} rows={3} placeholder="*.svg text" />
          </Section>
        </>
      }
      code={
        <>
          <CodeOut value={out} c={c} label=".gitattributes" filename=".gitattributes" rows={26} />
          <Output value={renorm} c={c} label={t.after} rows={4} />
        </>
      }
    />
  );
}
