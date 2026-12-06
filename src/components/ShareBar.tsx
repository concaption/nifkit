"use client";
import { useEffect, useState } from "react";
import { Check, Link2, Mail, Share2, XLogo, Linkedin, Facebook, Reddit, Whatsapp, Telegram, type IconComponent } from "@/components/icons";
import { copyText } from "@/tools/kit";
import { cn } from "@/lib/utils";

type Labels = { share: string; shareOn: string; copyLink: string; linkCopied: string; email: string };

/** Share links for a page. Plain links to each platform's public share URL; nothing is sent until the user clicks. */
export default function ShareBar({ url, title, labels, className, id }: { url: string; title: string; labels: Labels; className?: string; id?: string }) {
  const [copied, setCopied] = useState(false);
  const [native, setNative] = useState(false);
  useEffect(() => setNative(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  const targets: { name: string; icon: IconComponent; href: string; color: string }[] = [
    { name: "X", icon: XLogo, href: `https://x.com/intent/post?text=${t}&url=${u}`, color: "currentColor" },
    { name: "LinkedIn", icon: Linkedin, href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`, color: "#0A66C2" },
    { name: "Facebook", icon: Facebook, href: `https://www.facebook.com/sharer/sharer.php?u=${u}`, color: "#0866FF" },
    { name: "Reddit", icon: Reddit, href: `https://www.reddit.com/submit?url=${u}&title=${t}`, color: "#FF4500" },
    { name: "WhatsApp", icon: Whatsapp, href: `https://wa.me/?text=${t}%20${u}`, color: "#25D366" },
    { name: "Telegram", icon: Telegram, href: `https://t.me/share/url?url=${u}&text=${t}`, color: "#26A5E4" },
  ];
  const btn = "grid h-9 w-9 place-items-center rounded-lg border border-border bg-surface-card text-text-secondary shadow-xs transition-[border-color,color,background-color] duration-150 hover:border-border-hover hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none";
  return (
    <div id={id} className={cn("flex scroll-mt-20 flex-wrap items-center gap-2", className)}>
      <span className="me-1 text-[13px] font-medium text-text-secondary">{labels.share}</span>
      {native && (
        <button type="button" className={btn} aria-label={labels.share} title={labels.share} onClick={() => navigator.share({ title, url }).catch(() => {})}>
          <Share2 size={16} aria-hidden="true" />
        </button>
      )}
      {targets.map(({ name, icon: Icon, href, color }) => {
        const label = labels.shareOn.replace("{name}", name);
        return (
          <a key={name} href={href} target="_blank" rel="noopener noreferrer" className={cn(btn, "group")} aria-label={label} title={label}>
            <Icon size={16} aria-hidden="true" className="transition-colors group-hover:text-[var(--brand)]" style={{ ["--brand" as string]: color }} />
          </a>
        );
      })}
      <a href={`mailto:?subject=${t}&body=${u}`} className={btn} aria-label={labels.email} title={labels.email}>
        <Mail size={16} aria-hidden="true" />
      </a>
      <button
        type="button"
        className={cn(btn, "inline-flex w-auto gap-1.5 px-3 text-[13px] font-medium")}
        onClick={async () => {
          await copyText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check size={15} aria-hidden="true" className="text-semantic-success" /> : <Link2 size={15} aria-hidden="true" />}
        <span aria-live="polite">{copied ? labels.linkCopied : labels.copyLink}</span>
      </button>
    </div>
  );
}

/**
 * Compact share button for a page title. Opens the system share sheet where the browser has one (phones, Safari,
 * Edge); elsewhere it is a plain link to the page's ShareBar (`#<target>`), so it also works before hydration.
 */
export function ShareButton({ url, title, label, target = "share", className }: { url: string; title: string; label: string; target?: string; className?: string }) {
  return (
    <a
      href={`#${target}`}
      aria-label={label}
      title={label}
      onClick={(e) => {
        if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
          // Let the anchor scroll, then move focus into the bar so keyboard users land on the share links.
          setTimeout(() => document.getElementById(target)?.querySelector<HTMLElement>("a,button")?.focus({ preventScroll: true }), 0);
          return;
        }
        e.preventDefault();
        navigator.share({ title, url }).catch(() => {});
      }}
      className={cn(
        "grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border bg-surface-card text-text-muted shadow-xs transition-[color,border-color,transform] duration-150 hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none active:scale-90",
        className,
      )}
    >
      <Share2 size={18} aria-hidden="true" />
    </a>
  );
}
