"use client";
import { useEffect } from "react";
import { rememberTool } from "@/lib/palette";

/** Drop on a tool page so it shows under "Recent" in the palette. */
export default function RememberVisit({ slug }: { slug: string }) {
  useEffect(() => rememberTool(slug), [slug]);
  return null;
}
