"use client";
// Gurmukhi font for the sikh pack. Nifkit tools make no third-party requests, so the font is self-hosted:
// when public/data/fonts/noto-sans-gurmukhi/NotoSansGurmukhi-Regular.ttf (SIL OFL) is present it is loaded on
// demand; until then (or if the file is missing) the device's own Gurmukhi fonts below are used.
import { useEffect } from "react";

const FAMILY = "Nifkit Gurmukhi";
const URL = "/data/fonts/noto-sans-gurmukhi/NotoSansGurmukhi-Regular.ttf";

export const GURMUKHI_FONT = `"${FAMILY}", "Noto Sans Gurmukhi", "Raavi", "Gurmukhi MN", "Gurmukhi Sangam MN", "Mukta Mahee", "Lohit Gurmukhi", sans-serif`;
/** Shahmukhi (Punjabi in Perso-Arabic script) reads best in a Nastaliq or Naskh face. */
export const SHAHMUKHI_FONT = '"Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Noto Naskh Arabic", "Geeza Pro", "Segoe UI", serif';

let started = false;
export function useGurmukhiFont() {
  useEffect(() => {
    if (started || typeof document === "undefined" || typeof FontFace === "undefined") return;
    started = true;
    const f = new FontFace(FAMILY, `url(${URL}) format("truetype")`, { display: "swap", unicodeRange: "U+0A00-0A7F, U+0964-0965, U+25CC" });
    f.load().then(
      (ok) => document.fonts.add(ok),
      () => {
        started = false;
      },
    );
  }, []);
}
