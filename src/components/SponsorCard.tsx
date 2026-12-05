// Sponsor cards. "tile" sits in grids (home, category, sponsor page); "wide" sits under a tool.
// Open slots render the same frame with a dashed border and a mailto to bid.
import { bidLink, sponsorHref, type Placement, type Sponsor } from "@/lib/sponsors";
import { ArrowUpRight, Megaphone } from "@/components/icons";

export type SponsorUi = { sponsored: string; openTitle: string; openBody: string; openCta: string; tagline: Record<string, string> };

export default function SponsorCard({
  sponsor,
  ui,
  placement,
  detail,
  variant = "tile",
}: {
  sponsor: Sponsor | null;
  ui: SponsorUi;
  placement: Placement;
  detail?: string;
  variant?: "tile" | "wide";
}) {
  const wide = variant === "wide";
  const frame = `group relative flex ${wide ? "flex-row items-center gap-4" : "flex-col gap-3"} rounded-2xl border p-4 transition-colors focus-visible:shadow-focus focus-visible:outline-none`;
  if (!sponsor) {
    return (
      <a {...bidLink("en", placement, detail)} className={`${frame} border-dashed border-border bg-transparent hover:border-brand-primary/60 hover:bg-surface-section`}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-dashed border-border text-text-muted transition-colors group-hover:text-brand-primary">
          <Megaphone size={20} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold text-text-primary">{ui.openTitle}</span>
          <span className="mt-0.5 block text-[13px] leading-5 text-text-secondary">{ui.openBody}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-brand-primary-ink">
          {ui.openCta}
          <ArrowUpRight size={14} aria-hidden="true" className="rtl:-scale-x-100" />
        </span>
      </a>
    );
  }
  return (
    <a
      href={sponsorHref(sponsor, placement, detail)}
      target="_blank"
      rel="sponsored noopener"
      className={`${frame} border-border bg-surface-card shadow-xs hover:border-border-hover`}
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-border bg-white p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={sponsor.logo} alt="" width={28} height={28} className="h-7 w-7" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-[14px] font-semibold text-text-primary">{sponsor.name}</span>
          <span className="rounded border border-border px-1 py-px text-[10.5px] font-medium uppercase tracking-wide text-text-muted">{ui.sponsored}</span>
        </span>
        <span className="mt-0.5 block text-[13px] leading-5 text-text-secondary">{ui.tagline[sponsor.id]}</span>
      </span>
      <ArrowUpRight size={16} aria-hidden="true" className={`shrink-0 text-text-muted transition-colors group-hover:text-text-primary rtl:-scale-x-100 ${wide ? "" : "absolute end-4 top-4"}`} />
    </a>
  );
}

/** Picks the sponsor strings out of a locale's `ui` messages. */
export function sponsorUi(ui: Record<string, string>): SponsorUi {
  return {
    sponsored: ui.sponsored,
    openTitle: ui.sponsorOpenTitle,
    openBody: ui.sponsorOpenBody,
    openCta: ui.sponsorOpenCta,
    tagline: { foxreach: ui.sponsor_foxreach, buildberg: ui.sponsor_buildberg },
  };
}
