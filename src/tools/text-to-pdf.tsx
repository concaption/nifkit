"use client";
import { useEffect, useState } from "react";
import { FilePlus, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, MoreOptions, ErrorText, FileDrop, PaneHeader, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { ResultCard, printHtml } from "./_pdf-2/ui";
import { MM, PAPERS, escapeHtml, paperById, unsupportedChars } from "./_pdf-2/util";

type Font = "Helvetica" | "TimesRoman" | "Courier";

export default function TextToPdf({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [name, setName] = useState("document");
  const [font, setFont] = useState<Font>("Helvetica");
  const [size, setSize] = useState<number | null>(11);
  const [leading, setLeading] = useState("1.4");
  const [paper, setPaper] = useState("a4");
  const [landscape, setLandscape] = useState(false);
  const [margin, setMargin] = useState<number | null>(20);
  const [numbers, setNumbers] = useState(true);
  const [out, setOut] = useState<{ blob: Blob; pages: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => setOut(null), [text, font, size, leading, paper, landscape, margin, numbers]);

  const bad = unsupportedChars(text);
  const p = paperById(paper);
  const W = landscape ? p.h : p.w,
    H = landscape ? p.w : p.h;

  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument, StandardFonts } = await loadPdfLib();
      const doc = await PDFDocument.create();
      doc.setTitle(name);
      const f = await doc.embedFont(StandardFonts[font]);
      const fs = size ?? 11,
        lh = fs * +leading,
        m = (margin ?? 20) * MM;
      const maxW = W - 2 * m;
      const footer = numbers ? fs * 2 : 0;
      const perPage = Math.max(1, Math.floor((H - 2 * m - footer) / lh));
      const clean = text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
      const safe = [...clean].map((ch) => (unsupportedChars(ch).length ? "?" : ch)).join("");
      const width = (s: string) => f.widthOfTextAtSize(s, fs);
      // Word-wrap every paragraph; break words longer than a line.
      const lines: string[] = [];
      for (const para of safe.split("\n")) {
        if (!para) {
          lines.push("");
          continue;
        }
        let line = "";
        for (const word of para.match(/\s*\S+\s*|\s+/g) ?? []) {
          if (width(line + word) <= maxW) {
            line += word;
            continue;
          }
          if (line) lines.push(line.trimEnd());
          line = "";
          let w = word;
          while (width(w) > maxW) {
            let k = w.length;
            while (k > 1 && width(w.slice(0, k)) > maxW) k--;
            lines.push(w.slice(0, k));
            w = w.slice(k);
          }
          line = w;
        }
        lines.push(line.trimEnd());
      }
      const total = Math.max(1, Math.ceil(lines.length / perPage));
      for (let pg = 0; pg < total; pg++) {
        const page = doc.addPage([W, H]);
        lines.slice(pg * perPage, (pg + 1) * perPage).forEach((ln, i) => {
          if (ln) page.drawText(ln, { x: m, y: H - m - fs - i * lh, size: fs, font: f });
        });
        if (numbers) {
          const label = `${pg + 1} / ${total}`;
          page.drawText(label, { x: (W - f.widthOfTextAtSize(label, fs * 0.8)) / 2, y: m / 2, size: fs * 0.8, font: f });
        }
      }
      setOut({ blob: pdfBlob(await doc.save()), pages: total });
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const print = () => {
    const family = font === "Courier" ? "ui-monospace,Menlo,Consolas,monospace" : font === "TimesRoman" ? "Georgia,'Times New Roman',serif" : "system-ui,-apple-system,'Segoe UI',Arial,sans-serif";
    printHtml(
      `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(name)}</title><style>@page{size:${W}pt ${H}pt;margin:${margin ?? 20}mm}body{margin:0;font-family:${family};font-size:${size ?? 11}pt;line-height:${leading}}pre{margin:0;white-space:pre-wrap;word-wrap:break-word;font:inherit;unicode-bidi:plaintext}</style></head><body><pre dir="auto">${escapeHtml(text)}</pre></body></html>`,
    );
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.font}
          value={font}
          onChange={(v) => setFont(v as Font)}
          containerClassName="w-40"
          options={[
            { value: "Helvetica", label: "Helvetica" },
            { value: "TimesRoman", label: "Times" },
            { value: "Courier", label: "Courier" },
          ]}
        />
        <Select label={t.paper} value={paper} onChange={setPaper} containerClassName="w-36" options={PAPERS.filter((x) => ["a3", "a4", "a5", "letter", "legal"].includes(x.id)).map((x) => ({ value: x.id, label: x.name }))} />
        <NumberField label={t.size} value={size} onChange={setSize} min={6} max={48} suffix="pt" className="w-36" />
        <MoreOptions c={c} className="w-full">
          <Select label={t.lineSpacing} value={leading} onChange={setLeading} containerClassName="w-32" options={["1.2", "1.4", "1.6", "2"].map((v) => ({ value: v, label: v }))} />
          <NumberField label={t.margin} value={margin} onChange={setMargin} min={0} max={80} suffix="mm" className="w-36" />
          <Check label={t.landscape} v={landscape} set={setLandscape} />
          <Check label={t.pageNumbers} v={numbers} set={setNumbers} />
        </MoreOptions>
      </Controls>
      <div>
        <PaneHeader label={t.text} htmlFor="ttp-text">
          {text ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => setText("")}>
              {c.clear}
            </Button>
          ) : (
            <Button type="button" size="sm" variant="ghost" onClick={() => setText(t.example)}>
              {t.tryExample}
            </Button>
          )}
        </PaneHeader>
        <textarea
          id="ttp-text"
          className="code-field min-h-72"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && text && (e.preventDefault(), run())}
          dir="auto"
          spellCheck={false}
          placeholder={t.placeholder}
        />
      </div>
      {bad.length > 0 && <p className="text-sm text-semantic-warning">{fmt(t.unsupported, { chars: bad.slice(0, 12).join(" ") })}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={!text} onClick={run}>
          <FilePlus size={16} aria-hidden="true" />
          {t.create}
        </Button>
        <Button variant="secondary" className="gap-1.5" disabled={!text} onClick={print}>
          <Print size={16} aria-hidden="true" />
          {t.print}
        </Button>
      </div>
      <ErrorText msg={err} />
      <div aria-live="polite">{out && <ResultCard c={c} blob={out.blob} filename={`${name}.pdf`} text={fmt(t.pages, { n: out.pages })} />}</div>
      <FileDrop
        c={c}
        compact
        accept=".txt,.text,.log,.md,.csv,.json,.xml,.yaml,.yml,.ini,.cfg,text/*"
        hint={t.loadFile}
        onFiles={async (f) => {
          setText(await f[0].text());
          setName(baseName(f[0].name));
        }}
      />
    </div>
  );
}
