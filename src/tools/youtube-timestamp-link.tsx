"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, ErrorText, Output, Panel, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { compactTime, formatTime, parseTime, parseYouTube } from "./_social-2/yt";

const SAMPLE_CHAPTERS = `Intro 0:00
Why most setups fail - 1:25
(04:10) Building the workflow
Testing it live 9:42
12:05 Wrap up and next steps`;

type Chapter = { sec: number; title: string; line: number };

/** Find a timestamp anywhere in each line; the rest (minus separators and brackets) is the title. */
function parseChapters(text: string): { chapters: Chapter[]; skipped: number[] } {
  const chapters: Chapter[] = [];
  const skipped: number[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = /(?:^|[\s([])(\d{1,2}:\d{2}(?::\d{2})?)(?=$|[\s)\]\-–—|:,.])/.exec(line);
    if (!m) return skipped.push(i + 1);
    const sec = parseTime(m[1]);
    if (sec === null) return skipped.push(i + 1);
    const title = (line.slice(0, m.index) + " " + line.slice(m.index + m[0].length))
      .replace(/[()[\]]/g, " ")
      .replace(/^[\s\-–—|:.,•*]+|[\s\-–—|:.,•*]+$/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    chapters.push({ sec, title, line: i + 1 });
  });
  chapters.sort((a, b) => a.sec - b.sec);
  return { chapters, skipped };
}

export default function YoutubeTimestampLink({ t, c }: ToolProps) {
  const [url, setUrl] = useState("");
  const [time, setTime] = useState("1:30");
  const [chapters, setChapters] = useState(SAMPLE_CHAPTERS);
  const [sep, setSep] = useState(" ");
  const [pad, setPad] = useState(false);
  const [linkFmt, setLinkFmt] = useState<"plain" | "markdown" | "html">("plain");
  const [addZero, setAddZero] = useState(true);

  const ref = parseYouTube(url);
  const sec = parseTime(time);
  const id = ref?.id ?? "";
  const links = useMemo(() => {
    if (!id || sec === null) return null;
    return {
      short: `https://youtu.be/${id}${sec ? `?t=${sec}` : ""}`,
      watch: `https://www.youtube.com/watch?v=${id}${sec ? `&t=${compactTime(sec)}` : ""}${ref?.list ? `&list=${ref.list}` : ""}`,
      embed: `https://www.youtube.com/embed/${id}${sec ? `?start=${sec}` : ""}`,
    };
  }, [id, sec, ref?.list]);

  const parsed = useMemo(() => parseChapters(chapters), [chapters]);
  const list = useMemo(() => {
    const ch = [...parsed.chapters];
    if (addZero && ch.length && ch[0].sec !== 0) ch.unshift({ sec: 0, title: t.introTitle, line: 0 });
    return ch;
  }, [parsed, addZero, t.introTitle]);
  const longest = list.reduce((m, x) => Math.max(m, x.sec), 0);
  const usePad = pad || longest >= 3600;
  const desc = list.map((x) => `${formatTime(x.sec, usePad)}${sep}${x.title}`).join("\n");

  const issues: string[] = [];
  if (list.length) {
    if (list[0].sec !== 0) issues.push(t.issueZero);
    if (list.length < 3) issues.push(t.issueThree);
    list.forEach((x, i) => {
      if (i && x.sec - list[i - 1].sec < 10) issues.push(fmt(t.issueGap, { a: formatTime(list[i - 1].sec), b: formatTime(x.sec) }));
      if (i && x.sec === list[i - 1].sec) issues.push(fmt(t.issueDup, { a: formatTime(x.sec) }));
      if (!x.title) issues.push(fmt(t.issueTitle, { a: formatTime(x.sec) }));
    });
  }

  const linkList = id
    ? list
        .map((x) => {
          const u = `https://youtu.be/${id}?t=${x.sec}`;
          const label = `${formatTime(x.sec, usePad)} ${x.title}`.trim();
          return linkFmt === "markdown" ? `- [${label}](${u})` : linkFmt === "html" ? `<li><a href="${u}">${label.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</a></li>` : `${label}: ${u}`;
        })
        .join("\n")
    : "";

  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
          <Input label={t.url} value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" placeholder="https://www.youtube.com/watch?v=..." error={url.trim() && !id ? t.badUrl : undefined} />
          <Input label={t.time} value={time} onChange={(e) => setTime(e.target.value)} dir="ltr" placeholder="1:23:45" error={time.trim() && sec === null ? t.badTime : undefined} />
        </div>
        <p className="text-xs text-text-tertiary">{t.timeHint}</p>
        {links && (
          <div className="space-y-2">
            {(
              [
                ["short", t.shortLink],
                ["watch", t.watchLink],
                ["embed", t.embedLink],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-section p-2 ps-3">
                <span className="w-28 shrink-0 text-xs font-medium text-text-secondary">{label}</span>
                <a href={links[k]} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 basis-56 truncate font-mono text-[13px] text-brand-primary hover:underline" dir="ltr">
                  {links[k]}
                </a>
                <CopyButton text={links[k]} c={c} variant={k === "short" ? "primary" : "secondary"} />
              </div>
            ))}
            {sec !== null && <p className="text-xs text-text-tertiary">{fmt(t.startsAt, { time: formatTime(sec), s: sec })}</p>}
          </div>
        )}
      </Panel>

      <Panel className="space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">{t.chapters}</h3>
          <p className="text-xs text-text-tertiary">{t.chaptersHint}</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <PaneHeader label={t.rawList} htmlFor="ytl-ch" />
            <textarea id="ytl-ch" className="code-field min-h-56" dir="auto" value={chapters} onChange={(e) => setChapters(e.target.value)} spellCheck={false} />
            {parsed.skipped.length > 0 && <p className="mt-1 text-xs text-semantic-warning">{fmt(t.skippedLines, { lines: parsed.skipped.join(", ") })}</p>}
          </div>
          <div className="min-w-0 space-y-3">
            <Output value={desc} c={c} label={t.forDescription} rows={9} />
            <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
              <div className="w-full sm:w-40">
                <Select
                  label={t.separator}
                  size="sm"
                  value={sep}
                  onChange={setSep}
                  options={[
                    { value: " ", label: t.space },
                    { value: " - ", label: "0:00 - " },
                    { value: " | ", label: "0:00 | " },
                    { value: ": ", label: "0:00: " },
                  ]}
                />
              </div>
              <Check label={t.addZero} v={addZero} set={setAddZero} />
              <Check label={t.padHours} v={pad} set={setPad} />
            </div>
          </div>
        </div>
        {list.length > 0 && (issues.length ? <ErrorText msg={`${t.issues} ${issues.slice(0, 4).join(" ")}`} /> : <p className="text-sm text-semantic-success">{t.valid}</p>)}
        {id ? (
          <div className="space-y-3">
            <Segmented
              label={t.linkFormat}
              value={linkFmt}
              onChange={setLinkFmt}
              options={[
                { value: "plain", label: t.plain },
                { value: "markdown", label: "Markdown" },
                { value: "html", label: "HTML" },
              ]}
            />
            <Output value={linkFmt === "html" ? `<ul>\n${linkList}\n</ul>` : linkList} c={c} label={t.chapterLinks} rows={7} />
          </div>
        ) : (
          <p className="text-xs text-text-tertiary">{t.addUrlForLinks}</p>
        )}
      </Panel>
    </div>
  );
}
