"use client";
// Small UI parts shared by the kit-calc tools.
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** "See also" line with relative links to sibling tools: items are [slug, label]. */
export function SeeAlso({ label, items, className }: { label: string; items: [string, string][]; className?: string }) {
  return (
    <p className={cn("text-xs text-text-tertiary", className)}>
      {label}{" "}
      {items.map(([slug, text], i) => (
        <Fragment key={slug}>
          {i > 0 && ", "}
          <a className="font-medium text-brand-primary underline-offset-2 hover:underline" href={`../${slug}/`}>
            {text}
          </a>
        </Fragment>
      ))}
    </p>
  );
}

/** Horizontal-free vertical bar chart (tokens only). `values` are drawn relative to the max; `mark` highlights bars. */
export function Bars({ values, labels, mark, height = 96, label, compare, onPick }: { values: number[]; labels: string[]; mark?: (i: number) => boolean; height?: number; label: string; compare?: number[]; onPick?: (i: number) => void }) {
  const max = Math.max(1e-9, ...values, ...(compare ?? []));
  return (
    <div className="overflow-x-auto" dir="ltr">
      <div role="img" aria-label={label} className="flex min-w-max items-end gap-[3px]" style={{ height: height + 18 }}>
        {values.map((v, i) => {
          const body = (
            <>
              <div className="relative flex w-full items-end" style={{ height }}>
                {compare && <div className="absolute inset-x-0 bottom-0 rounded-t-sm border-t-2 border-text-muted" style={{ height: `${(compare[i] / max) * 100}%` }} />}
                <div className={cn("w-full rounded-t-sm", mark?.(i) ? "bg-brand-primary" : "bg-brand-primary/35")} style={{ height: `${Math.max(1, (v / max) * 100)}%` }} />
              </div>
              <span className="mt-0.5 font-mono text-[10px] leading-none text-text-tertiary">{labels[i]}</span>
            </>
          );
          return onPick ? (
            <button key={i} type="button" onClick={() => onPick(i)} className="flex w-4 flex-col items-center focus-visible:shadow-focus focus-visible:outline-none" aria-label={labels[i]}>
              {body}
            </button>
          ) : (
            <div key={i} className="flex w-4 flex-col items-center">
              {body}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Monospace chip used for keys, codons and coordinates. */
export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span dir="ltr" className={cn("font-mono text-[13px]", className)}>
      {children}
    </span>
  );
}
