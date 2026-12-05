"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { cn } from "@/lib/utils";
import { fmt, type ToolProps } from "./kit";
import { CODES } from "./_developer/http-codes";
import { CopyIcon } from "./_developer/ui";

const CLASSES = ["all", "1", "2", "3", "4", "5"] as const;
const TONE: Record<string, "info" | "success" | "brand" | "warning" | "error"> = { "1": "info", "2": "success", "3": "brand", "4": "warning", "5": "error" };

export default function HttpStatus({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [cls, setCls] = useState<(typeof CLASSES)[number]>("all");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return CODES.filter(([code, name]) => {
      if (cls !== "all" && String(code)[0] !== cls) return false;
      if (!s) return true;
      if (/^\d+$/.test(s)) return String(code).startsWith(s);
      return `${name} ${t[`d${code}`] ?? ""}`.toLowerCase().includes(s);
    });
  }, [q, cls, t]);

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
        <div className="flex flex-wrap gap-1.5">
          {CLASSES.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={cls === k}
              onClick={() => setCls(k)}
              className={cn(
                "min-h-9 rounded-full border px-3 py-1 text-sm transition-colors",
                cls === k ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover",
              )}
            >
              {k === "all" ? t.all : `${k}xx ${t[`c${k}`]}`}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-text-secondary">{fmt(t.count, { n: list.length })}</p>
      <ul className="grid gap-3 md:grid-cols-2">
        {list.map(([code, name, spec]) => (
          <li key={code} className="panel min-w-0 space-y-2">
            <div className="flex items-start gap-3">
              <Badge variant={TONE[String(code)[0]]} className="shrink-0 font-mono text-sm">
                {code}
              </Badge>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold text-text-primary" dir="ltr">
                  {name}
                </h3>
                <p className="text-xs text-text-tertiary" dir="ltr">
                  {spec}
                </p>
              </div>
              <CopyIcon text={`${code} ${name}`} c={c} />
            </div>
            <p className="text-sm leading-6 text-text-secondary">{t[`d${code}`]}</p>
          </li>
        ))}
      </ul>
      {!list.length && <p className="panel text-sm text-text-tertiary">{t.none}</p>}
    </div>
  );
}
