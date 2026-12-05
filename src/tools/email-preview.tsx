"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/Input";
import { Monitor, Smartphone, Star } from "@/components/icons";
import { Check, Controls, Field, Panel, fmt, type ToolProps } from "./kit";
import { cn } from "@/lib/utils";

// Typical visible characters per field (default font size and density, common screen widths). Approximations.
const LIMITS = {
  gmailDesktop: { from: 20, line: 90 },
  gmailMobile: { from: 24, subject: 34, preview: 42 },
  outlook: { from: 30, subject: 40, preview: 48 },
  apple: { from: 26, subject: 36, preview: 88 },
};

const cut = (s: string, n: number) => {
  const a = [...s];
  return a.length > n ? a.slice(0, Math.max(1, n - 1)).join("").trimEnd() + "…" : s;
};
const len = (s: string) => [...s].length;

function Mock({ title, icon, children, className }: { title: string; icon: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0 space-y-2", className)}>
      <p className="flex items-center gap-1.5 text-sm font-medium text-text-secondary">
        {icon}
        {title}
      </p>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">{children}</div>
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  return <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-primary-light text-sm font-semibold text-brand-primary">{(name.trim()[0] ?? "?").toUpperCase()}</span>;
}

export default function EmailPreview({ t }: ToolProps) {
  const [from, setFrom] = useState("Alex Morgan");
  const [subject, setSubject] = useState("quick question about Cyberdyne");
  const [preview, setPreview] = useState("Noticed you just opened a second warehouse in Leeds. Congrats on the growth, Sarah.");
  const [body, setBody] = useState("");
  const [unread, setUnread] = useState(true);
  const [time, setTime] = useState("9:41");

  const pv = useMemo(() => {
    if (preview.trim()) return preview.trim();
    return body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }, [preview, body]);
  const w = unread ? "font-semibold text-text-primary" : "font-normal text-text-secondary";

  const rows: { id: string; from: number; subject: number | null; preview: number | null; line: number | null }[] = [
    { id: "gmailDesktop", from: LIMITS.gmailDesktop.from, subject: null, preview: null, line: LIMITS.gmailDesktop.line },
    { id: "gmailMobile", ...LIMITS.gmailMobile, line: null },
    { id: "outlook", ...LIMITS.outlook, line: null },
    { id: "apple", ...LIMITS.apple, line: null },
  ];
  const lineLen = len(subject) + (pv ? 3 + len(pv) : 0);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-56">
          <Input label={t.from} value={from} onChange={(e) => setFrom(e.target.value)} dir="auto" />
        </div>
        <div className="w-full sm:flex-1">
          <Input label={t.subject} value={subject} onChange={(e) => setSubject(e.target.value)} dir="auto" />
        </div>
        <div className="w-full sm:w-24">
          <Input label={t.time} value={time} onChange={(e) => setTime(e.target.value)} dir="ltr" />
        </div>
        <Field label={t.preview} hint={t.previewHint} className="basis-full">
          <textarea className="field min-h-16" rows={2} value={preview} onChange={(e) => setPreview(e.target.value)} dir="auto" aria-label={t.preview} />
        </Field>
        {!preview.trim() && (
          <Field label={t.body} hint={t.bodyHint} className="basis-full">
            <textarea className="field min-h-20" rows={3} value={body} onChange={(e) => setBody(e.target.value)} dir="auto" aria-label={t.body} />
          </Field>
        )}
        <Check label={t.unread} v={unread} set={setUnread} />
      </Controls>

      <Mock title={t.gmailDesktop} icon={<Monitor size={16} aria-hidden="true" />}>
        <div className={cn("flex items-center gap-3 border-b border-border px-4 py-2.5 text-sm", unread ? "bg-surface-card" : "bg-surface-section")}>
          <span className="h-4 w-4 shrink-0 rounded border border-border-hover" aria-hidden="true" />
          <Star size={16} aria-hidden="true" className="shrink-0 text-text-muted" />
          <span className={cn("w-40 shrink-0 truncate", w)} dir="auto">
            {cut(from, LIMITS.gmailDesktop.from)}
          </span>
          <span className="min-w-0 flex-1 truncate" dir="auto">
            <span className={w}>{cut(subject, LIMITS.gmailDesktop.line)}</span>
            {pv && len(subject) < LIMITS.gmailDesktop.line - 4 && <span className="text-text-tertiary"> - {cut(pv, LIMITS.gmailDesktop.line - len(subject) - 3)}</span>}
          </span>
          <span className={cn("shrink-0 text-xs", unread ? "font-semibold text-text-primary" : "text-text-tertiary")}>{time}</span>
        </div>
        <div className="flex items-center gap-3 px-4 py-2.5 text-sm text-text-muted" aria-hidden="true">
          <span className="h-4 w-4 rounded border border-border" />
          <span className="h-2 w-40 rounded bg-surface-section" />
          <span className="h-2 flex-1 rounded bg-surface-section" />
        </div>
      </Mock>

      <div className="grid gap-4 md:grid-cols-3">
        <Mock title={t.gmailMobile} icon={<Smartphone size={16} aria-hidden="true" />} className="max-w-sm">
          <div className="flex gap-3 px-4 py-3">
            <Avatar name={from} />
            <div className="min-w-0 flex-1 text-sm">
              <div className="flex justify-between gap-2">
                <span className={cn("truncate", w)} dir="auto">
                  {cut(from, LIMITS.gmailMobile.from)}
                </span>
                <span className={cn("shrink-0 text-xs", unread ? "font-semibold text-text-primary" : "text-text-tertiary")}>{time}</span>
              </div>
              <p className={cn("truncate", w)} dir="auto">
                {cut(subject, LIMITS.gmailMobile.subject)}
              </p>
              <p className="truncate text-text-tertiary" dir="auto">
                {cut(pv, LIMITS.gmailMobile.preview)}
              </p>
            </div>
          </div>
        </Mock>
        <Mock title={t.outlook} icon={<Monitor size={16} aria-hidden="true" />} className="max-w-sm">
          <div className={cn("border-s-4 px-4 py-3 text-sm", unread ? "border-brand-primary" : "border-transparent")}>
            <div className="flex justify-between gap-2">
              <span className={cn("truncate", w)} dir="auto">
                {cut(from, LIMITS.outlook.from)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className={cn("truncate", unread ? "font-semibold text-brand-primary" : "text-text-secondary")} dir="auto">
                {cut(subject, LIMITS.outlook.subject)}
              </span>
              <span className="shrink-0 text-xs text-text-tertiary">{time}</span>
            </div>
            <p className="truncate text-text-tertiary" dir="auto">
              {cut(pv, LIMITS.outlook.preview)}
            </p>
          </div>
        </Mock>
        <Mock title={t.apple} icon={<Smartphone size={16} aria-hidden="true" />} className="max-w-sm">
          <div className="flex gap-2 px-3 py-3 text-sm">
            <span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", unread ? "bg-brand-primary" : "bg-transparent")} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2">
                <span className="truncate font-semibold text-text-primary" dir="auto">
                  {cut(from, LIMITS.apple.from)}
                </span>
                <span className="shrink-0 text-xs text-text-tertiary">{time}</span>
              </div>
              <p className="truncate text-text-primary" dir="auto">
                {cut(subject, LIMITS.apple.subject)}
              </p>
              <p className="line-clamp-2 text-text-tertiary" dir="auto">
                {cut(pv, LIMITS.apple.preview)}
              </p>
            </div>
          </div>
        </Mock>
      </div>

      <Panel>
        <p className="mb-3 text-sm font-semibold text-text-primary">{t.limits}</p>
        <div className="overflow-auto">
          <table className="w-full min-w-[32rem] text-sm">
            <thead>
              <tr className="text-start text-text-tertiary">
                <th className="py-1.5 text-start font-medium">{t.client}</th>
                <th className="py-1.5 text-start font-medium">{t.from}</th>
                <th className="py-1.5 text-start font-medium">{t.subject}</th>
                <th className="py-1.5 text-start font-medium">{t.preview}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const cell = (value: number, limit: number | null) => (limit === null ? <span className="text-text-muted">-</span> : <span className={value > limit ? "font-medium text-semantic-error" : "text-semantic-success"}>{fmt(t.ofLimit, { n: value, max: limit })}</span>);
                return (
                  <tr key={r.id} className="border-t border-border">
                    <td className="py-1.5 text-text-primary">{t[r.id]}</td>
                    <td className="py-1.5 tabular-nums">{cell(len(from), r.from)}</td>
                    {r.line ? (
                      <td className="py-1.5 tabular-nums" colSpan={2}>
                        {cell(lineLen, r.line)} <span className="text-xs text-text-tertiary">{t.combined}</span>
                      </td>
                    ) : (
                      <>
                        <td className="py-1.5 tabular-nums">{cell(len(subject), r.subject)}</td>
                        <td className="py-1.5 tabular-nums">{cell(len(pv), r.preview)}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-text-tertiary">{t.note}</p>
      </Panel>
    </div>
  );
}
