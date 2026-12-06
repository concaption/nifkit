import Link from "next/link";
import { TOOLS } from "@/lib/tools";
import { CATEGORY_STYLE } from "@/lib/categories";
import { ArrowUpRight } from "@/components/icons";
import ToolIcon, { toolIconKey } from "../ToolIcon";
import { SpriteIcon, spriteKey } from "@/components/icons/sprite";

/**
 * "Start from a task": cards that open a tool with a use-case preset already applied (`?preset=<id>`, read by the
 * kit's usePresets). `id` keys the card's text in `ui.tasks`; `preset` must be a preset id the tool defines.
 */
export const HOME_TASKS: { id: string; tool: string; preset?: string }[] = [
  { id: "photosEmail", tool: "image-compressor", preset: "email" },
  { id: "uploadLimit", tool: "compress-image-to-size", preset: "form" },
  { id: "mergePdf", tool: "merge-pdf" },
  { id: "pdfEmail", tool: "pdf-compress", preset: "email" },
  { id: "qrPoster", tool: "qr-code-generator", preset: "print" },
  { id: "instagram", tool: "image-resizer", preset: "instagram" },
  { id: "videoDiscord", tool: "video-compress", preset: "discord" },
  { id: "clipGif", tool: "video-to-gif", preset: "chat" },
  { id: "wifiPassword", tool: "password-generator", preset: "wifi" },
  { id: "essay", tool: "word-counter", preset: "essay-500" },
  { id: "focus", tool: "pomodoro-timer", preset: "classic" },
  { id: "yesNo", tool: "spin-the-wheel", preset: "yes-no" },
];

/** Sprite keys the task cards draw from; the page's directory sprite must include them. */
export function startTaskIconKeys() {
  return [spriteKey(ArrowUpRight, "d"), ...HOME_TASKS.map((x) => {
    const tool = TOOLS.find((t) => t.slug === x.tool);
    return tool ? toolIconKey(tool.slug, tool.category) : null;
  })];
}

export default function StartFromTask({ locale, title, sub, tasks, toolName }: { locale: string; title: string; sub: string; tasks: Record<string, string>; toolName: (slug: string) => string }) {
  const items = HOME_TASKS.flatMap((x) => {
    const tool = TOOLS.find((t) => t.slug === x.tool);
    const label = tasks[x.id];
    return tool && label ? [{ ...x, label, category: tool.category }] : [];
  });
  if (!items.length) return null;
  return (
    <section className="pt-14" aria-labelledby="start-task">
      <div className="mb-4">
        <h2 id="start-task" className="text-lg font-semibold text-text-primary">
          {title}
        </h2>
        <p className="text-[13px] text-text-secondary">{sub}</p>
      </div>
      <ul className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2 lg:grid-cols-4">
        {items.map((x, i) => (
          <li key={x.id} className={i >= 8 ? "hidden min-w-0 sm:block" : "min-w-0"}>
            <Link
              href={`/${locale}/${x.tool}/${x.preset ? `?preset=${x.preset}` : ""}`}
              prefetch={false}
              style={{ "--accent": CATEGORY_STYLE[x.category].color } as React.CSSProperties}
              className="tool-card group relative flex h-full min-h-16 items-center gap-3 rounded-xl border border-border bg-surface-card py-3 pe-8 ps-3 shadow-xs transition-[border-color,box-shadow] duration-150 focus-visible:shadow-focus focus-visible:outline-none"
            >
              <ToolIcon slug={x.tool} category={x.category} className="tool-card-icon shrink-0" sprite />
              <span className="min-w-0">
                <span className="block text-sm font-medium leading-5 text-text-primary text-pretty group-hover:text-brand-primary">{x.label}</span>
                <span className="block truncate text-xs text-text-tertiary">{toolName(x.tool)}</span>
              </span>
              <SpriteIcon icon={ArrowUpRight} size={14} className="absolute end-3 top-3 text-text-muted opacity-0 transition-opacity duration-150 group-hover:opacity-100 rtl:-scale-x-100" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
