"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Segmented, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";

export function slugify(s: string, sep = "-", lower = true) {
  let out = s.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  out = out.replace(/[ßæøœđłÆØŒĐŁ]/g, (ch) => ({ ß: "ss", æ: "ae", ø: "o", œ: "oe", đ: "d", ł: "l", Æ: "AE", Ø: "O", Œ: "OE", Đ: "D", Ł: "L" })[ch] ?? ch);
  out = out.replace(/&/g, " and ");
  if (lower) out = out.toLocaleLowerCase();
  out = out.replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, sep);
  const e = sep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return out.replace(new RegExp(`^${e}+|${e}+$`, "g"), "");
}

const STOP = new Set("a an the and or of to in on at for by with from is are".split(" "));

export default function SlugGenerator({ t, c }: ToolProps) {
  const [sep, setSep] = useState<"-" | "_" | ".">("-");
  const [lower, setLower] = useState(true);
  const [stop, setStop] = useState(false);
  const [ascii, setAscii] = useState(true);
  const [max, setMax] = useState<number | null>(null);
  return (
    <Transform
      c={c}
      t={t}
      inputLabel={t.inputLabel}
      example={"How to Write a Great Blog Post in 2026!\nCafé & Crème Brûlée Recipe"}
      outName="slugs.txt"
      controls={
        <>
          <div>
            <span className="label">{t.separator}</span>
            <Segmented
              label={t.separator}
              value={sep}
              onChange={setSep}
              options={[
                { value: "-", label: "-" },
                { value: "_", label: "_" },
                { value: ".", label: "." },
              ]}
            />
          </div>
          <div className="w-36">
            <NumberField label={t.maxLength} value={max} onChange={setMax} min={1} max={500} allowEmpty placeholder={t.noLimit} />
          </div>
          <Check label={t.lowercase} v={lower} set={setLower} />
          <Check label={t.ascii} v={ascii} set={setAscii} />
          <Check label={t.removeStop} v={stop} set={setStop} />
        </>
      }
      transform={(s) =>
        s
          .split(/\r?\n/)
          .map((l) => {
            let src = l;
            if (stop) src = src.split(/\s+/).filter((w, i, a) => a.length < 3 || !STOP.has(w.toLowerCase())).join(" ");
            let out = slugify(src, sep, lower);
            if (ascii) out = out.replace(/[^\x00-\x7F]/g, "").replace(new RegExp(`\\${sep}{2,}`, "g"), sep).replace(new RegExp(`^\\${sep}|\\${sep}$`, "g"), "");
            if (max && out.length > max) {
              out = out.slice(0, max);
              const cut = out.lastIndexOf(sep);
              if (cut > max / 2) out = out.slice(0, cut);
              out = out.replace(new RegExp(`\\${sep}+$`), "");
            }
            return out;
          })
          .join("\n")
      }
    />
  );
}
