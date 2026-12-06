"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { analyticsAllowed, currentTool, startAnalytics, track } from "@/lib/analytics";

/** Starts GTM + Mixpanel once the page is idle (see lib/analytics.ts), and reports client-side page changes to GTM. */
export default function Analytics({ locale }: { locale: string }) {
  const path = usePathname();
  useEffect(() => {
    // On the Start page (a new tab, opened constantly) analytics waits a few seconds so it never competes with first paint.
    const later = location.pathname.split("/")[2] === "start";
    const go = () => (later ? window.setTimeout(() => startAnalytics(locale), 5000) : startAnalytics(locale));
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const id = ric ? ric(go, { timeout: 4000 }) : window.setTimeout(go, 2500);
    return () => {
      if (!ric) clearTimeout(id);
    };
  }, [locale]);
  useEffect(() => {
    // Mixpanel tracks page views itself (url-with-path); GTM gets a virtual page view on every route change.
    if (!analyticsAllowed()) return;
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event: "page_view_spa", page_path: path });
    const tool = currentTool();
    if (tool) track("Tool Opened", { tool, locale });
  }, [path, locale]);
  return null;
}
