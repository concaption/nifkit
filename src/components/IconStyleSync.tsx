"use client";
// Tool tiles are drawn by server components (ToolIcon on cards), so they carry no client code each. When a theme
// picks its own icon drawings (Ocean, Forest, Mono: icons/icon-style.ts), this one listener redraws the marked
// server icons (svg[data-ssr-icon]) in that style, and puts the default drawing back when the theme returns.
// Card lists draw from a page sprite (icons/sprite.tsx): restyling each marked symbol (symbol[data-ssr-icon]) once
// restyles every <use> of it. Unmarked symbols keep the default drawing, like other unmarked server icons. Inside a symbol the default drawing is hidden with a display attribute, because the clone in each
// <use> copies attributes, not the page's svg[data-styled] rule.
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { iconStyleServerSnapshot, iconStyleSnapshot, subscribeIconStyle } from "@/components/icons/icon-style";
import { drawGlyph } from "@/components/icons/draw-glyph";
import type { IconGlyph } from "@/components/icons";
import { wireClickSounds } from "@/lib/ui-sound";
import { wireChunkReload } from "@/lib/chunk-reload";

const drawn = new WeakMap<SVGSVGElement, IconGlyph>();

function restyle(svg: SVGSVGElement, styled: Readonly<Record<string, IconGlyph>> | null) {
  let name = "";
  svg.classList.forEach((c) => {
    if (!name && c.startsWith("fx-") && c !== "fx-icon") name = c.slice(3);
  });
  const glyph = (styled && name && styled[name]) || null;
  if ((drawn.get(svg) ?? null) === glyph) return;
  svg.querySelector(":scope > g[data-styled]")?.remove();
  if (glyph) {
    svg.appendChild(drawGlyph(svg, glyph));
    svg.setAttribute("data-styled", "");
    drawn.set(svg, glyph);
  } else {
    svg.removeAttribute("data-styled");
    drawn.delete(svg);
  }
}

const drawnSymbols = new WeakMap<SVGSymbolElement, IconGlyph>();

function restyleSymbol(sym: SVGSymbolElement, styled: Readonly<Record<string, IconGlyph>> | null) {
  const name = sym.getAttribute("data-icon") ?? "";
  const glyph = (styled && name && styled[name]) || null;
  if ((drawnSymbols.get(sym) ?? null) === glyph) return;
  sym.querySelector(":scope > g[data-styled]")?.remove();
  for (const kid of sym.children) {
    if (glyph) kid.setAttribute("display", "none");
    else kid.removeAttribute("display");
  }
  if (glyph) {
    sym.appendChild(drawGlyph(sym, glyph));
    sym.setAttribute("data-styled", "");
    drawnSymbols.set(sym, glyph);
  } else {
    sym.removeAttribute("data-styled");
    drawnSymbols.delete(sym);
  }
}

export default function IconStyleSync() {
  // Also the one site-wide client hook: interface click sounds, and a one-time reload when a tab from an older
  // build asks for a code file the new deploy removed.
  useEffect(() => (wireClickSounds(), wireChunkReload()), []);
  const styled = useSyncExternalStore(subscribeIconStyle, iconStyleSnapshot, iconStyleServerSnapshot);
  const path = usePathname();
  useEffect(() => {
    if (!styled && !document.querySelector("svg[data-styled], symbol[data-styled]")) return;
    document.querySelectorAll<SVGSVGElement>("svg[data-ssr-icon]").forEach((svg) => restyle(svg, styled));
    document.querySelectorAll<SVGSymbolElement>("svg[data-icon-sprite] > symbol[data-ssr-icon]").forEach((sym) => restyleSymbol(sym, styled));
  }, [styled, path]);
  return null;
}
