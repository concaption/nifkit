"use client";
// The static card list of ToolDirectory (home previews, category and tag pages), drawn from compact rows.
//
// A server component's markup is sent twice: once as HTML and once in the RSC payload. For hundreds of cards the
// payload copy (every element, class list and attribute) cost more than the HTML itself. As a client component the
// payload carries only each card's data (a short tuple), and the HTML is the same server-rendered markup as before:
// identical to ToolCard's static (`ui`) variant, icons drawn from the page's IconSprite, star made live by FavDelegate.
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { CATEGORY_STYLE } from "@/lib/categories";
import { ATTR_VARIANT, type AttrKind } from "./attr-badge";
import type { CardUi } from "./StaticToolBits";
import { CARD_CLOUD, CARD_DEVICE_BEST, CARD_DEVICE_ONLY, CARD_PAID, CARD_WEB, type CardIconKeys, type CardRow } from "./card-row";

// Same markup as SpriteIcon (icons/sprite).
const Use = ({ k, size, className }: { k: string; size: number; className?: string }) => (
  <svg width={size} height={size} fill="none" aria-hidden="true" className={className}>
    <use href={`#i-${k}`} />
  </svg>
);

function Attr({ kind, k, children }: { kind: AttrKind; k: string; children: ReactNode }) {
  return (
    <Badge variant={ATTR_VARIANT[kind]} size="xs" bordered icon={<Use k={k} size={12} />}>
      {children}
    </Badge>
  );
}

export default function CardGrid({ rows, locale, ui, keys, tagNames, className }: { rows: CardRow[]; locale: string; ui: CardUi; keys: CardIconKeys; tagNames: Record<string, string>; className: string }) {
  // One category (category pages, each home group): its colours are set once on the grid and inherited.
  const one = rows.length > 0 && rows.every((r) => r[3] === rows[0][3]);
  const shared = one ? CATEGORY_STYLE[rows[0][3]] : null;
  return (
    <div className={className} style={shared ? ({ "--accent": shared.color, "--c1": shared.color, "--c2": shared.color2 } as CSSProperties) : undefined}>
      {rows.map(([slug, name, desc, category, tile, flags, tagIds, href]) => {
        const { color: c1, color2: c2 } = CATEGORY_STYLE[category];
        const device = flags & CARD_DEVICE_ONLY ? "deviceOnly" : flags & CARD_DEVICE_BEST ? "deviceBest" : null;
        return (
          <div key={slug} className="group/card relative min-w-0" style={one ? undefined : ({ "--accent": c1 } as CSSProperties)}>
            <Link href={href || `/${locale}/${slug}/`} prefetch={false} className="tool-card group tcard">
              {typeof tile === "string" ? (
                <span aria-hidden="true" className="tool-tile text-white tile-md tool-card-icon" style={one ? undefined : ({ "--c1": c1, "--c2": c2 } as CSSProperties)}>
                  <Use k={tile} size={21} />
                </span>
              ) : (
                tile
              )}
              <span className="min-w-0 flex-1 pe-6">
                <span className="tcard-name">{name}</span>
                <span className="tcard-desc">{desc}</span>
                {flags ? (
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    {flags & CARD_WEB ? <Attr kind="web" k={keys.web}>{ui.web}</Attr> : null}
                    {flags & CARD_CLOUD ? <Attr kind="cloud" k={keys.cloud}>{ui.cloud}</Attr> : null}
                    {device && <Attr kind={device} k={keys.device}>{device === "deviceOnly" ? ui.deviceOnly : ui.deviceBest}</Attr>}
                    {flags & CARD_PAID ? <Attr kind="paid" k={keys.paid}>{ui.paid}</Attr> : null}
                  </span>
                ) : null}
                {tagIds !== 0 && tagIds.length > 0 && (
                  <span className="tcard-tags">
                    {tagIds.map((id) => (
                      <span key={id}>{`#${tagNames[id] ?? id}`}</span>
                    ))}
                  </span>
                )}
              </span>
            </Link>
            <button type="button" data-fav={slug} aria-pressed={false} aria-label={ui.addFavourite.replace("{name}", name)} className="fav-btn fav-card fav-card-off">
              <Use k={keys.star} size={16} className="transition-transform" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
