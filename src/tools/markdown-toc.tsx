"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RangeSlider } from "@/components/ui/Slider";
import {
  Check,
  Controls,
  CopyButton,
  DownloadButton,
  Field,
  MoreOptions,
  PaneHeader,
  Segmented,
  type ToolProps,
} from "./kit";
import { TextInput } from "./_text/TextInput";
import { headings } from "./_text/md";

const START = "<!-- toc -->";
const END = "<!-- tocstop -->";

export default function MarkdownToc({ t, c }: ToolProps) {
  const [src, setSrc] = useState(
    "# My project\n\n## Installation\n\n### Requirements\n\n## Usage\n\n### Usage\n\n## FAQ & Troubleshooting\n\n```md\n## Not a heading\n```\n\n## License\n",
  );
  const [range, setRange] = useState<[number, number]>([2, 4]);
  const [style, setStyle] = useState<"bullet" | "numbered">("bullet");
  const [bullet, setBullet] = useState<"-" | "*" | "+">("-");
  const [links, setLinks] = useState(true);
  const [indent, setIndent] = useState<"2" | "4">("2");
  const text = useDeferredValue(src);
  const hs = useMemo(() => headings(text), [text]);
  const toc = useMemo(() => {
    const list = hs.filter((h) => h.level >= range[0] && h.level <= range[1]);
    if (!list.length) return "";
    const minLvl = Math.min(...list.map((h) => h.level));
    const counters: number[] = [];
    return list
      .map((h) => {
        const depth = h.level - minLvl;
        counters.length = depth + 1;
        counters[depth] = (counters[depth] ?? 0) + 1;
        const marker = style === "numbered" ? `${counters[depth]}.` : bullet;
        const label = links
          ? `[${h.text.replace(/[[\]]/g, "\\$&")}](#${h.slug})`
          : h.text;
        return " ".repeat(depth * +indent) + marker + " " + label;
      })
      .join("\n");
  }, [hs, range, style, bullet, links, indent]);

  const withToc = () => {
    const block = `${START}\n\n${toc}\n\n${END}`;
    if (src.includes(START) && src.includes(END))
      return src.replace(new RegExp(`${START}[\\s\\S]*?${END}`), block);
    const first = src.match(/^#\s.*$/m);
    if (first && first.index !== undefined) {
      const at = first.index + first[0].length;
      return src.slice(0, at) + "\n\n" + block + "\n" + src.slice(at);
    }
    return block + "\n\n" + src;
  };

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-56 flex-1">
          <RangeSlider
            label={t.levels}
            value={range}
            onChange={setRange}
            min={1}
            max={6}
            step={1}
            showValue
            formatValue={(v) => `H${v}`}
          />
        </div>
        <Field label={t.style}>
          <Segmented
            label={t.style}
            value={style}
            onChange={setStyle}
            options={[
              { value: "bullet", label: t.bullets },
              { value: "numbered", label: t.numbered },
            ]}
          />
        </Field>
        <MoreOptions c={c} className="basis-full">
          {style === "bullet" && (
            <Field label={t.marker}>
              <Segmented
                label={t.marker}
                value={bullet}
                onChange={setBullet}
                options={["-", "*", "+"].map((v) => ({
                  value: v as "-" | "*" | "+",
                  label: v,
                }))}
              />
            </Field>
          )}
          <Field label={t.indent}>
            <Segmented
              label={t.indent}
              value={indent}
              onChange={setIndent}
              options={[
                { value: "2", label: "2" },
                { value: "4", label: "4" },
              ]}
            />
          </Field>
          <Check label={t.links} v={links} set={setLinks} />
        </MoreOptions>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput
          value={src}
          set={setSrc}
          c={c}
          label={t.markdown}
          openLabel={t.openFile}
          mono
          accept=".md,.markdown,.mdx,.txt,text/*"
        />
        <div className="min-w-0">
          <PaneHeader label={t.toc}>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!toc}
              onClick={() => setSrc(withToc())}
            >
              {t.insert}
            </Button>
            <DownloadButton data={toc} filename="toc.md" c={c} />
            <CopyButton text={toc} c={c} />
          </PaneHeader>
          <textarea
            className="code-field bg-surface-section"
            value={toc || ""}
            readOnly
            placeholder={t.empty}
            spellCheck={false}
            dir="auto"
            aria-label={t.toc}
          />
          <p className="mt-2 text-xs text-text-tertiary">{t.note}</p>
        </div>
      </div>
    </div>
  );
}
