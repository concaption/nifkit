"use client";
// Site context for canvas tools: dark mode (the `dark` class on <html>, set by the theme script and Settings) and the
// page language (<html lang>). Both follow live changes.
import { useEffect, useState } from "react";

const isDark = () => typeof document !== "undefined" && document.documentElement.classList.contains("dark");

/** True while the site is in dark mode; updates when the user switches theme. */
export function useSiteDark(): boolean {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(isDark());
    const mo = new MutationObserver(() => setDark(isDark()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

/** The page language ("en", "ar", "zh"...), from <html lang>. */
export function useSiteLang(): string {
  const [lang, setLang] = useState("en");
  useEffect(() => {
    const read = () => setLang((document.documentElement.lang || "en").toLowerCase());
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    return () => mo.disconnect();
  }, []);
  return lang;
}

/** True when the user asked for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The brand colour token as a CSS colour (for canvas drawing of UI chrome such as selection outlines). */
export function brandColor(): string {
  if (typeof document === "undefined") return "#f97316";
  const v = getComputedStyle(document.documentElement).getPropertyValue("--fx-brand-primary").trim();
  return v ? (v.includes(" ") || /^\d/.test(v) ? `rgb(${v.split(/\s+/).join(" ")})` : v) : "#f97316";
}
