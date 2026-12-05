"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Check, Controls, Field, Panel, type ToolProps } from "./kit";
import { KVList } from "./_developer-3/ui";

// mode is a 12-bit number: special (suid 4, sgid 2, sticky 1) then user, group, other (r 4, w 2, x 1).
const WHO = ["user", "group", "other"] as const;
const BITS = [4, 2, 1] as const;
const PRESETS = ["644", "755", "600", "700", "664", "775", "640", "750", "400", "444", "777"];

const octal = (m: number) => (m >> 9 ? (m & 0o7777).toString(8).padStart(4, "0") : (m & 0o777).toString(8).padStart(3, "0"));

function symbolic(m: number) {
  const s = (m >> 9) & 7;
  let out = "";
  WHO.forEach((_, i) => {
    const v = (m >> (6 - i * 3)) & 7;
    const special = i === 0 ? s & 4 : i === 1 ? s & 2 : s & 1;
    const xs = i === 2 ? ["t", "T"] : ["s", "S"];
    out += (v & 4 ? "r" : "-") + (v & 2 ? "w" : "-") + (special ? (v & 1 ? xs[0] : xs[1]) : v & 1 ? "x" : "-");
  });
  return out;
}

function parseOctal(s: string): number | null {
  return /^[0-7]{3,4}$/.test(s.trim()) ? parseInt(s.trim(), 8) : null;
}

function parseSymbolic(s: string): number | null {
  const x = s.trim().replace(/^[-dlcbps]?(?=.{9}$)/, "");
  if (!/^[r-][w-][xsS-][r-][w-][xsS-][r-][w-][xtT-]$/.test(x)) return null;
  let m = 0;
  for (let i = 0; i < 3; i++) {
    const [r, w, e] = x.slice(i * 3, i * 3 + 3);
    let v = (r === "r" ? 4 : 0) + (w === "w" ? 2 : 0);
    if (e === "x" || e === "s" || e === "t") v += 1;
    m |= v << (6 - i * 3);
    if (e === "s" || e === "S") m |= (i === 0 ? 4 : 2) << 9;
    if (e === "t" || e === "T") m |= 1 << 9;
  }
  return m;
}

function ugo(m: number) {
  const parts = WHO.map((w, i) => {
    const v = (m >> (6 - i * 3)) & 7;
    return `${w[0]}=${v & 4 ? "r" : ""}${v & 2 ? "w" : ""}${v & 1 ? "x" : ""}`;
  });
  const s = (m >> 9) & 7;
  if (s & 4) parts[0] += "s";
  if (s & 2) parts[1] += "s";
  if (s & 1) parts[2] += "t";
  return parts.join(",");
}

export default function ChmodCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState(0o755);
  const [octText, setOctText] = useState<string | null>(null);
  const [symText, setSymText] = useState<string | null>(null);
  const [file, setFile] = useState("file.sh");
  const [recursive, setRecursive] = useState(false);
  const [dir, setDir] = useState(false);
  const [umaskText, setUmaskText] = useState("022");

  const setAll = (m: number) => {
    setMode(m);
    setOctText(null);
    setSymText(null);
  };
  const toggle = (bit: number) => setAll(mode ^ bit);

  const name = file.trim() || "file";
  const quoted = /[\s'"$`\\]/.test(name) ? `'${name.replace(/'/g, "'\\''")}'` : name;
  const r = recursive ? "-R " : "";
  const umask = /^[0-7]{3,4}$/.test(umaskText.trim()) ? parseInt(umaskText.trim(), 8) & 0o777 : null;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-4">
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-text-secondary">
                  <th className="py-2 text-start font-medium" />
                  <th className="py-2 text-center font-medium">{t.read}</th>
                  <th className="py-2 text-center font-medium">{t.write}</th>
                  <th className="py-2 text-center font-medium">{t.execute}</th>
                  <th className="py-2 text-center font-medium" dir="ltr">
                    #
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {WHO.map((w, i) => (
                  <tr key={w}>
                    <td className="py-2 font-medium text-text-primary">{t[w]}</td>
                    {BITS.map((b) => {
                      const bit = b << (6 - i * 3);
                      return (
                        <td key={b} className="py-2 text-center">
                          <span className="inline-flex">
                            <Checkbox checked={!!(mode & bit)} onChange={() => toggle(bit)} aria-label={`${t[w]} ${b === 4 ? t.read : b === 2 ? t.write : t.execute}`} />
                          </span>
                        </td>
                      );
                    })}
                    <td className="py-2 text-center font-mono text-text-secondary">{(mode >> (6 - i * 3)) & 7}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-x-6">
            <Check label={t.setuid} v={!!(mode & 0o4000)} set={() => toggle(0o4000)} />
            <Check label={t.setgid} v={!!(mode & 0o2000)} set={() => toggle(0o2000)} />
            <Check label={t.sticky} v={!!(mode & 0o1000)} set={() => toggle(0o1000)} />
          </div>
          {/* Big readout of the current mode: fills the panel and puts the answer first. */}
          <div dir="ltr" aria-live="polite" className="flex flex-wrap items-baseline justify-center gap-x-5 gap-y-1 rounded-xl bg-surface-section px-4 py-4 font-mono tabular-nums">
            <span className="text-4xl font-semibold text-text-primary">{octal(mode)}</span>
            <span className="text-xl text-text-secondary">{`${dir ? "d" : "-"}${symbolic(mode)}`}</span>
          </div>
        </Panel>
        <Panel className="space-y-4">
          <Input
            label={t.octal}
            dir="ltr"
            className="font-mono"
            value={octText ?? octal(mode)}
            onChange={(e) => {
              setOctText(e.target.value);
              const m = parseOctal(e.target.value);
              if (m !== null) {
                setMode(m);
                setSymText(null);
              }
            }}
            error={octText !== null && parseOctal(octText) === null ? t.badOctal : undefined}
          />
          <Input
            label={t.symbolic}
            dir="ltr"
            className="font-mono"
            value={symText ?? symbolic(mode)}
            onChange={(e) => {
              setSymText(e.target.value);
              const m = parseSymbolic(e.target.value);
              if (m !== null) {
                setMode(m);
                setOctText(null);
              }
            }}
            error={symText !== null && parseSymbolic(symText) === null ? t.badSymbolic : undefined}
          />
          <Field label={t.presets}>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <Button key={p} size="sm" variant={octal(mode) === p ? "primary" : "secondary"} onClick={() => setAll(parseInt(p, 8))} title={t[`p${p}`]}>
                  <span className="font-mono">{p}</span>
                </Button>
              ))}
            </div>
          </Field>
          {t[`p${octal(mode)}`] && <p className="text-sm text-text-secondary">{t[`p${octal(mode)}`]}</p>}
        </Panel>
      </div>

      <Controls>
        <div className="min-w-48 flex-1">
          <Input label={t.fileName} value={file} onChange={(e) => setFile(e.target.value)} dir="ltr" spellCheck={false} />
        </div>
        <Check label={t.isDir} v={dir} set={setDir} />
        <Check label={t.recursive} v={recursive} set={setRecursive} />
      </Controls>
      <KVList
        c={c}
        rows={[
          { label: t.cmdOctal, value: `chmod ${r}${octal(mode)} ${quoted}`, highlight: true },
          { label: t.cmdSymbolic, value: `chmod ${r}${ugo(mode)} ${quoted}` },
          { label: t.lsView, value: `${dir ? "d" : "-"}${symbolic(mode)}` },
          { label: t.statFormat, value: `0${(mode & 0o7777).toString(8).padStart(4, "0").slice(-4)}` },
        ]}
      />

      <Panel className="space-y-3">
        <h2 className="text-sm font-medium text-text-primary">{t.umaskTitle}</h2>
        <div className="max-w-48">
          <Input label={t.umask} value={umaskText} onChange={(e) => setUmaskText(e.target.value)} dir="ltr" className="font-mono" error={umask === null ? t.badOctal : undefined} />
        </div>
        {umask !== null && (
          <KVList
            c={c}
            rows={[
              { label: t.newFiles, value: `${(0o666 & ~umask).toString(8).padStart(3, "0")}  -${symbolic(0o666 & ~umask)}` },
              { label: t.newDirs, value: `${(0o777 & ~umask).toString(8).padStart(3, "0")}  d${symbolic(0o777 & ~umask)}` },
              { label: t.umaskForThis, value: (0o777 & ~(mode & 0o777)).toString(8).padStart(3, "0") },
            ]}
          />
        )}
        <p className="text-xs text-text-tertiary">{t.umaskHint}</p>
      </Panel>
    </div>
  );
}
