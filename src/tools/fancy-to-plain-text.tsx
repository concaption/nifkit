"use client";
import { useState } from "react";
import { Check, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { fancyToPlain } from "./_text/clean";

export default function FancyToPlainText({ t, c }: ToolProps) {
  const [combining, setCombining] = useState(true);
  const [keepAccents, setKeepAccents] = useState(true);
  const [flip, setFlip] = useState(true);
  return (
    <Transform
      c={c}
      t={t}
      example={"𝐁𝐨𝐥𝐝 𝘪𝘵𝘢𝘭𝘪𝘤 𝓈𝒸𝓇𝒾𝓅𝓉 ⓒⓘⓡⓒⓛⓔⓓ Ｆｕｌｌｗｉｄｔｈ ꜱᴍᴀʟʟ ᴄᴀᴘꜱ s̶t̶r̶i̶k̶e̶ 🅽🅴🅶🅰🆃🅸🆅🅴 𝚖𝚘𝚗𝚘"}
      outName="plain.txt"
      controls={
        <>
          <Check label={t.combining} v={combining} set={setCombining} />
          {combining && <Check label={t.keepAccents} v={keepAccents} set={setKeepAccents} />}
          <Check label={t.flip} v={flip} set={setFlip} />
        </>
      }
      transform={(s) => fancyToPlain(s, { combining, keepAccents, upsideDown: flip })}
    />
  );
}
