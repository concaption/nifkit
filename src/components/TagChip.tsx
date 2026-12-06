import Link from "next/link";
import { cn } from "@/lib/utils";

/** A tag link: small, quiet chip (rounded-lg, same height as the attribute badges). `count` is optional. */
export default function TagChip({ href, name, count, active }: { href: string; name: string; count?: number; active?: boolean }) {
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[13px] leading-[18px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
        active ? "border-brand-primary-strong bg-brand-primary-strong text-brand-on-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
      )}
    >
      <span className="text-text-muted" aria-hidden="true">#</span>
      {name}
      {count !== undefined && <span className="text-[11px] tabular-nums text-text-muted">{count}</span>}
    </Link>
  );
}
