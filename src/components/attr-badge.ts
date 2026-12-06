// Tool attribute badges (Free / Paid / Runs locally / Uses the web / Cloud / Desktop only / Best on desktop), shared by
// the tool page header (Badge size md, bordered, beside the tag chips) and ToolCard (size xs). They use the shared
// semantic tones (ui/tones.ts via Badge variants), so they follow the accent palette and the Mono style
// (owner decision 2026-12-06). Plain module (no "use client") so server pages and client components can both import it.
import type { BadgeVariant } from "@/components/ui/Badge";

export type AttrKind = "free" | "paid" | "local" | "web" | "cloud" | "deviceOnly" | "deviceBest";

/** Badge variant per attribute (`default` is the neutral badge). */
export const ATTR_VARIANT: Record<AttrKind, BadgeVariant> = {
  free: "success",
  paid: "warning",
  local: "info",
  web: "warning",
  cloud: "brand",
  deviceOnly: "warning",
  deviceBest: "default",
};
