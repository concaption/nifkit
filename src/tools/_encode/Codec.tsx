"use client";
// Two-way text codec shell for the encode pack: direction switch, swap, input pane first (so the home page's
// paste-anything fills it), live output, and errors mapped from short codes ("bad-hex" -> t.errBadHex).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { ArrowLeftRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, DownloadButton, ErrorText, PaneHeader, Segmented, Stat, Stats, fmt, type Common } from "../kit";

export type Mode = "enc" | "dec";
export type CodecResult = string | { out: string; note?: string | null; warn?: string | null };

/** "bad-hex" -> t.errBadHex, or the message itself. */
export function errText(t: Record<string, string>, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  const key = "err" + msg.replace(/(^|-)([a-z])/g, (_, __, ch: string) => ch.toUpperCase());
  const cause = e instanceof Error && e.cause !== undefined ? String(e.cause) : "";
  return t[key] ? fmt(t[key], { ch: cause }) : msg;
}

export function Codec({
  t,
  c,
  samples,
  transform,
  deps = [],
  controls,
  outName,
  encLabel,
  decLabel,
  inLabel,
  outLabel,
  stats,
  initialMode = "enc",
  ltr = true,
  below,
}: {
  t: Record<string, string>;
  c: Common;
  samples: Record<Mode, string>;
  transform: (input: string, mode: Mode) => CodecResult | Promise<CodecResult>;
  deps?: unknown[];
  controls?: (mode: Mode) => ReactNode;
  outName?: (mode: Mode) => string;
  encLabel?: string;
  decLabel?: string;
  /** Pane labels per mode. */
  inLabel?: (mode: Mode) => string;
  outLabel?: (mode: Mode) => string;
  /** Stat cards under the panes. */
  stats?: (input: string, output: string, mode: Mode) => { label: string; value: ReactNode }[];
  initialMode?: Mode;
  /** Keep the panes left-to-right (encoded data). */
  ltr?: boolean;
  below?: (input: string, output: string, mode: Mode) => ReactNode;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [input, setInput] = useState(samples[initialMode]);
  const [res, setRes] = useState<{ out: string; note?: string | null; warn?: string | null }>({ out: "" });
  const [error, setError] = useState<string | null>(null);
  const tf = useRef(transform);
  tf.current = transform;
  const seq = useRef(0);
  useEffect(() => {
    const id = ++seq.current;
    if (!input) {
      setRes({ out: "" });
      setError(null);
      return;
    }
    const run = async () => {
      try {
        const r = await tf.current(input, mode);
        if (id !== seq.current) return;
        setRes(typeof r === "string" ? { out: r } : r);
        setError(null);
      } catch (e) {
        if (id !== seq.current) return;
        setRes({ out: "" });
        setError(errText(t, e));
      }
    };
    const timer = setTimeout(run, input.length > 200_000 ? 250 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, mode, ...deps]);

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    // Carry the result over so a round trip is one click; fall back to the sample when there is none.
    setInput(res.out && !error ? res.out : samples[m]);
    setMode(m);
  };
  const st = stats?.(input, res.out, mode);
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.direction ?? ""}
          showLabel={!!t.direction}
          value={mode}
          onChange={switchMode}
          options={[
            { value: "enc", label: encLabel ?? c.encode },
            { value: "dec", label: decLabel ?? c.decode },
          ]}
        />
        {controls?.(mode)}
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={inLabel?.(mode) ?? c.input} htmlFor="enc-in">
            <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea
            id="enc-in"
            className="code-field min-h-64 max-lg:min-h-44"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            dir={ltr && mode === "dec" ? "ltr" : "auto"}
            placeholder={mode === "enc" ? t.placeholderEnc : t.placeholderDec}
          />
        </div>
        <div className="min-w-0">
          <PaneHeader label={outLabel?.(mode) ?? c.output} htmlFor="enc-out">
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" disabled={!res.out || !!error} onClick={() => switchMode(mode === "enc" ? "dec" : "enc")}>
              <ArrowLeftRight size={15} aria-hidden="true" />
              {t.swap}
            </Button>
            {outName && <DownloadButton data={res.out} filename={outName(mode)} c={c} />}
            <CopyButton text={res.out} c={c} />
          </PaneHeader>
          <textarea
            id="enc-out"
            className={cn("code-field min-h-64 bg-surface-section max-lg:min-h-44")}
            value={res.out}
            readOnly
            spellCheck={false}
            dir={ltr && mode === "enc" ? "ltr" : "auto"}
          />
          <ErrorText msg={error} />
          {!error && res.warn && <p className="mt-2 text-sm text-semantic-warning">{res.warn}</p>}
          {!error && res.note && <p className="mt-2 text-sm text-text-tertiary">{res.note}</p>}
        </div>
      </div>
      {st && st.length > 0 && !error && res.out && (
        <Stats>
          {st.map((s, i) => (
            <Stat key={i} label={s.label} value={s.value} />
          ))}
        </Stats>
      )}
      {below?.(input, res.out, mode)}
    </div>
  );
}
