"use client";
// Key pages (lib/key-pages.ts) are served with their own strict Content-Security-Policy. A client-side navigation
// keeps the first document's policy and every script it already loaded, so crossing between a key page and any
// other page must be a full page load:
// - into a key page: analytics or other scripts loaded elsewhere must not keep running next to the keys
// - out of a key page: other tools need hosts the key-page policy blocks (model downloads, CDNs)
// Links are caught before Next's router sees them; anything else (router.push) is caught after the URL changes.
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isKeyPage } from "@/lib/key-pages";

let docIsKeyPage: boolean | null = null;

export default function KeyPageBoundary() {
  const path = usePathname();
  useEffect(() => {
    if (docIsKeyPage === null) docIsKeyPage = isKeyPage(location.pathname);
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      let url: URL;
      try {
        url = new URL(a.href, location.href);
      } catch {
        return;
      }
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.hash)) return;
      if (isKeyPage(url.pathname) === docIsKeyPage) return;
      e.preventDefault();
      e.stopPropagation();
      location.assign(url.href);
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);
  useEffect(() => {
    if (docIsKeyPage === null) return;
    if (isKeyPage(location.pathname) !== docIsKeyPage) location.reload();
  }, [path]);
  return null;
}
