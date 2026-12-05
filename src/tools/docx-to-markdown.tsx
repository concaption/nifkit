"use client";
import { useEffect, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, MoreOptions, Output, Stat, Stats, baseName, type ToolProps } from "./kit";
import { docxToHtml, type DocxHtml, type ImageMode } from "./_docs/docx-read";
import { htmlToMarkdown, type MdOptions } from "./_docs/html-md";
import { DocxPicker } from "./_docs/DocxPicker";

export default function DocxToMarkdown({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [images, setImages] = useState<ImageMode>("alt");
  const [o, setO] = useState<MdOptions>({ headingStyle: "atx", bullet: "-", emphasis: "*", tables: "gfm" });
  const [res, setRes] = useState<DocxHtml | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setRes(null);
    setErr("");
    if (!file) return;
    let live = true;
    setBusy(true);
    (async () => {
      try {
        const r = await docxToHtml(await file.arrayBuffer(), images);
        if (live) setRes(r);
      } catch {
        if (live) setErr(t.failed);
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [file, images, t]);

  const md = useMemo(() => (res ? htmlToMarkdown(res.html, o) : ""), [res, o]);
  const set = (p: Partial<MdOptions>) => setO((x) => ({ ...x, ...p }));

  return (
    <div className="space-y-4">
      <DocxPicker file={file} onFile={setFile} c={c} hint={t.hint} />
      <Controls>
        <div className="w-56">
          <Select
            label={t.images}
            value={images}
            onChange={(v) => setImages(v as ImageMode)}
            options={[
              { value: "alt", label: t.imgAlt },
              { value: "embed", label: t.imgEmbed },
              { value: "drop", label: t.imgDrop },
            ]}
          />
        </div>
        <div className="w-44">
          <Select
            label={t.tables}
            value={o.tables}
            onChange={(v) => set({ tables: v as MdOptions["tables"] })}
            options={[
              { value: "gfm", label: t.tablesGfm },
              { value: "html", label: t.tablesHtml },
            ]}
          />
        </div>
        <MoreOptions c={c}>
          <div className="w-40">
            <Select
              label={t.headingStyle}
              value={o.headingStyle}
              onChange={(v) => set({ headingStyle: v as MdOptions["headingStyle"] })}
              options={[
                { value: "atx", label: "# Heading" },
                { value: "setext", label: "Heading ===" },
              ]}
            />
          </div>
          <div className="w-32">
            <Select label={t.bullet} value={o.bullet} onChange={(v) => set({ bullet: v as MdOptions["bullet"] })} options={["-", "*", "+"].map((b) => ({ value: b, label: b }))} />
          </div>
          <div className="w-36">
            <Select
              label={t.emphasis}
              value={o.emphasis}
              onChange={(v) => set({ emphasis: v as MdOptions["emphasis"] })}
              options={[
                { value: "*", label: "*italic*" },
                { value: "_", label: "_italic_" },
              ]}
            />
          </div>
        </MoreOptions>
      </Controls>
      {images === "embed" && <p className="text-xs text-text-tertiary">{t.embedNote}</p>}
      {busy && <p className="text-sm text-text-secondary">{c.processing}</p>}
      <ErrorText msg={err} />
      {res && (
        <>
          <Stats>
            <Stat label={t.statLines} value={md.split("\n").length.toLocaleString()} />
            <Stat label={t.statImages} value={res.images} />
            <Stat label={t.statWarnings} value={res.warnings.length} hint={res.warnings[0]} />
          </Stats>
          <Output value={md} c={c} label="Markdown" filename={`${file ? baseName(file.name) : "document"}.md`} rows={20} />
        </>
      )}
    </div>
  );
}
