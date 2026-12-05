"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, CopyButton, ErrorText, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";

const WHO = ["u", "g", "o"] as const;

/** Parse an octal umask ("022", "0027") or a symbolic one ("u=rwx,g=rx,o="), which lists what is ALLOWED. */
function parseUmask(s: string): number | null {
  const x = s.trim();
  if (/^0?[0-7]{1,3}$/.test(x)) return parseInt(x, 8) & 0o777;
  if (/^[ugoa]*[=+-][rwx]*(,[ugoa]*[=+-][rwx]*)*$/.test(x)) {
    let allowed = 0o777; // symbolic umask edits the allowed set, starting from "nothing masked"
    for (const part of x.split(",")) {
      const m = /^([ugoa]*)([=+-])([rwx]*)$/.exec(part)!;
      const who = !m[1] || m[1].includes("a") ? "ugo" : m[1];
      let bits = 0;
      for (const p of m[3]) bits |= p === "r" ? 4 : p === "w" ? 2 : 1;
      for (const w of who) {
        const shift = w === "u" ? 6 : w === "g" ? 3 : 0;
        if (m[2] === "=") allowed = (allowed & ~(7 << shift)) | (bits << shift);
        else if (m[2] === "+") allowed |= bits << shift;
        else allowed &= ~(bits << shift);
      }
    }
    return ~allowed & 0o777;
  }
  return null;
}
const oct = (n: number) => n.toString(8).padStart(3, "0");
const sym = (n: number) => WHO.map((_, i) => {
  const b = (n >> (6 - 3 * i)) & 7;
  return (b & 4 ? "r" : "-") + (b & 2 ? "w" : "-") + (b & 1 ? "x" : "-");
}).join("");
const symUmask = (mask: number) => WHO.map((w, i) => {
  const b = ~(mask >> (6 - 3 * i)) & 7;
  return `${w}=${b & 4 ? "r" : ""}${b & 2 ? "w" : ""}${b & 1 ? "x" : ""}`;
}).join(",");

const PRESETS: [string, string][] = [
  ["022", "p022"],
  ["002", "p002"],
  ["027", "p027"],
  ["077", "p077"],
  ["007", "p007"],
  ["000", "p000"],
];

export default function UmaskCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"mask" | "reverse">("mask");
  const [input, setInput] = useState("022");
  const [want, setWant] = useState(0o640);
  const [wantDir, setWantDir] = useState(true);
  const mask = useMemo(() => parseUmask(input), [input]);
  const file = mask === null ? 0 : 0o666 & ~mask;
  const dir = mask === null ? 0 : 0o777 & ~mask;
  const rev = wantDir ? 0o777 & ~want : 0o666 & ~want;
  const revFile = 0o666 & ~rev;
  const revDir = 0o777 & ~rev;
  const grid = (val: number, set: ((n: number) => void) | null) => (
    <div className="overflow-auto">
      <table className="text-sm">
        <thead className="text-xs text-text-secondary">
          <tr>
            <th scope="col" className="px-2 py-1 text-start font-medium"></th>
            <th scope="col" className="px-2 py-1 font-medium">{t.read}</th>
            <th scope="col" className="px-2 py-1 font-medium">{t.write}</th>
            <th scope="col" className="px-2 py-1 font-medium">{t.exec}</th>
          </tr>
        </thead>
        <tbody>
          {WHO.map((w, i) => (
            <tr key={w}>
              <th scope="row" className="px-2 py-1 text-start font-medium text-text-primary">{t["who_" + w]}</th>
              {[4, 2, 1].map((bit) => {
                const on = !!((val >> (6 - 3 * i)) & bit);
                return (
                  <td key={bit} className="px-2 py-1 text-center">
                    {set ? (
                      <Check label={<span className="sr-only">{`${t["who_" + w]} ${bit === 4 ? t.read : bit === 2 ? t.write : t.exec}`}</span>} v={on} set={(v) => set(v ? val | (bit << (6 - 3 * i)) : val & ~(bit << (6 - 3 * i)))} />
                    ) : (
                      <span className={on ? "font-semibold text-semantic-success" : "text-text-muted"}>{on ? "✓" : "-"}</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.mode} value={mode} onChange={setMode} options={[{ value: "mask", label: t.fromUmask }, { value: "reverse", label: t.fromPerms }]} />
        {mode === "mask" && (
          <Field label={t.umask} htmlFor="um-in" hint={t.umaskHint}>
            <input id="um-in" className="field w-56 font-mono" dir="ltr" value={input} onChange={(e) => setInput(e.target.value)} />
          </Field>
        )}
      </Controls>
      {mode === "mask" ? (
        <>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map(([v, k]) => (
              <Button key={v} size="sm" variant={input === v ? "primary" : "secondary"} onClick={() => setInput(v)} title={t[k]}>
                <span className="font-mono">{v}</span>
              </Button>
            ))}
          </div>
          {mask === null ? (
            <ErrorText msg={t.invalid} />
          ) : (
            <>
              <Stats>
                <Stat label={t.umask} value={<span className="font-mono" dir="ltr">{oct(mask)}</span>} hint={<span className="font-mono" dir="ltr">{symUmask(mask)}</span>} />
                <Stat label={t.newFiles} value={<span className="font-mono" dir="ltr">{oct(file)}</span>} hint={<span className="font-mono" dir="ltr">-{sym(file)}</span>} />
                <Stat label={t.newDirs} value={<span className="font-mono" dir="ltr">{oct(dir)}</span>} hint={<span className="font-mono" dir="ltr">d{sym(dir)}</span>} />
              </Stats>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="panel space-y-2">
                  <p className="text-sm font-medium text-text-primary">{fmt(t.filesTitle, { p: oct(file) })}</p>
                  {grid(file, null)}
                </div>
                <div className="panel space-y-2">
                  <p className="text-sm font-medium text-text-primary">{fmt(t.dirsTitle, { p: oct(dir) })}</p>
                  {grid(dir, null)}
                </div>
              </div>
              <div className="panel space-y-1 text-sm text-text-secondary">
                <p>{fmt(t.explainFile, { m: oct(mask), f: oct(file) })}</p>
                <p>{fmt(t.explainDir, { m: oct(mask), d: oct(dir) })}</p>
                <p>{t.explainExec}</p>
              </div>
              <div className="panel flex flex-wrap items-center gap-3">
                <code className="font-mono text-sm" dir="ltr">umask {oct(mask)}</code>
                <CopyButton text={`umask ${oct(mask)}`} c={c} />
                <span className="text-xs text-text-tertiary">{t.persist}</span>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <div className="panel space-y-3">
            <p className="text-sm font-medium text-text-primary">{t.wantTitle}</p>
            <Segmented label={t.forType} value={wantDir ? "dir" : "file"} onChange={(v) => setWantDir(v === "dir")} options={[{ value: "file", label: t.forFiles }, { value: "dir", label: t.forDirs }]} />
            {grid(want, (n) => setWant(wantDir ? n : n & 0o666))}
          </div>
          <Stats>
            <Stat label={t.umask} value={<span className="font-mono" dir="ltr">{oct(rev)}</span>} hint={<span className="font-mono" dir="ltr">{symUmask(rev)}</span>} />
            <Stat label={t.newFiles} value={<span className="font-mono" dir="ltr">{oct(revFile)}</span>} hint={<span className="font-mono" dir="ltr">-{sym(revFile)}</span>} />
            <Stat label={t.newDirs} value={<span className="font-mono" dir="ltr">{oct(revDir)}</span>} hint={<span className="font-mono" dir="ltr">d{sym(revDir)}</span>} />
          </Stats>
          {!wantDir && <p className="text-xs text-text-tertiary">{t.filesNoExec}</p>}
          <div className="panel flex flex-wrap items-center gap-3">
            <code className="font-mono text-sm" dir="ltr">umask {oct(rev)}</code>
            <CopyButton text={`umask ${oct(rev)}`} c={c} />
          </div>
        </>
      )}
    </div>
  );
}
