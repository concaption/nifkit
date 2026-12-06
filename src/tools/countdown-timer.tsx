"use client";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Controls, CopyButton, Presets, fmt, usePresets, type ToolProps } from "./kit";
import { useNow, useTitle } from "./_utilities-2/hooks";

const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function presets(now: Date) {
  const y = now.getFullYear();
  const next = (m: number, d: number) => {
    const x = new Date(y, m, d);
    return x > now ? x : new Date(y + 1, m, d);
  };
  return { newYear: next(0, 1), christmas: next(11, 25), halloween: next(9, 31), valentine: next(1, 14) };
}

export default function CountdownTimer({ t, c }: ToolProps) {
  const now = useNow(250);
  const [target, setTarget] = useState("");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = new URLSearchParams(location.hash.slice(1));
    const to = h.get("to");
    if (to && !isNaN(new Date(to).getTime())) {
      setTarget(toLocalInput(new Date(to)));
      setTitle(h.get("title") ?? "");
    } else setTarget(toLocalInput(presets(new Date()).newYear));
  }, []);

  useEffect(() => {
    if (!target) return;
    const d = new Date(target);
    if (isNaN(d.getTime())) return;
    const h = new URLSearchParams({ to: d.toISOString(), ...(title ? { title } : {}) });
    setUrl(`${location.origin}${location.pathname}#${h}`);
  }, [target, title]);

  const tgt = target ? new Date(target) : null;
  const diff = tgt && now ? tgt.getTime() - now.getTime() : 0;
  const past = diff < 0;
  const a = Math.abs(diff);
  const parts = [
    [Math.floor(a / 86400000), t.days],
    [Math.floor((a % 86400000) / 3600000), t.hours],
    [Math.floor((a % 3600000) / 60000), t.minutes],
    [Math.floor((a % 60000) / 1000), t.seconds],
  ] as const;
  useTitle(now && tgt ? `${parts[0][0]}d ${String(parts[1][0]).padStart(2, "0")}:${String(parts[2][0]).padStart(2, "0")}:${String(parts[3][0]).padStart(2, "0")}` : null);
  // Holiday presets (next occurrence); ?preset=christmas opens one.
  const P = presets(now ?? new Date());
  const IDS = { newYear: "new-year", christmas: "christmas", halloween: "halloween", valentine: "valentines-day" } as const;
  const ctl = usePresets(
    (Object.keys(P) as (keyof typeof P)[]).map((k) => ({ id: IDS[k], label: t[k], values: { target: toLocalInput(P[k]), title: t[k] } })),
    { target: [target, setTarget], title: [title, setTitle] },
  );

  return (
    <div className="space-y-4">
      <Controls>
        <DateTimePicker label={t.target} value={target} onChange={setTarget} className="w-full sm:w-60" />
        <div className="min-w-48 flex-1">
          <Input label={t.title} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.titlePlaceholder} dir="auto" />
        </div>
      </Controls>
      <Presets ctl={ctl} c={c} />
      <div ref={box} className="panel flex flex-col items-center justify-center gap-4 py-10 text-center [&:fullscreen]:bg-surface-page">
        {title && (
          <p className="text-xl font-medium text-text-primary" dir="auto">
            {title}
          </p>
        )}
        <div className="grid grid-cols-4 gap-2 sm:gap-4" dir="ltr">
          {parts.map(([n, label]) => (
            <div key={label} className="min-w-16 rounded-xl border border-border bg-surface-section px-2 py-3 sm:min-w-24 sm:px-4">
              <p className="font-mono text-3xl font-semibold tabular-nums text-text-primary sm:text-5xl">{String(n).padStart(2, "0")}</p>
              <p className="mt-1 text-xs text-text-tertiary sm:text-sm">{label}</p>
            </div>
          ))}
        </div>
        {tgt && now && (
          <p className="text-sm text-text-secondary">
            {past ? fmt(t.since, { date: tgt.toLocaleString() }) : fmt(t.until, { date: tgt.toLocaleString() })}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen?.())}>
          {t.fullscreen}
        </Button>
        <span className="ms-auto inline-flex items-center gap-2">
          <span className="text-sm text-text-tertiary">{t.shareHint}</span>
          <CopyButton text={url} c={c} />
        </span>
      </div>
    </div>
  );
}
