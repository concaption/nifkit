"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, TextTransform, fmt, type ToolProps } from "./kit";
import { htmlToText, type H2TOpts } from "./_outreach-2/html2text";
import { SAMPLE_HTML } from "./_outreach-2/samples";

export default function HtmlEmailToPlainText({ t, c }: ToolProps) {
  const [links, setLinks] = useState<H2TOpts["links"]>("paren");
  const [images, setImages] = useState(true);
  const [headings, setHeadings] = useState(false);
  const [wrap, setWrap] = useState("0");
  const [stripUtm, setStripUtm] = useState(true);
  const [hidden, setHidden] = useState(true);
  const [bullets, setBullets] = useState("-");

  return (
    <TextTransform
      c={c}
      initial={SAMPLE_HTML}
      inputLabel={t.input}
      outputLabel={t.output}
      outName="email.txt"
      placeholder={t.placeholder}
      transform={(s) => htmlToText(s, { links, images, headings, wrap: Number(wrap), stripUtm, hidden, bullets })}
      controls={
        <>
          <Select
            label={t.links}
            value={links}
            onChange={(v) => setLinks(v as H2TOpts["links"])}
            options={[
              { value: "paren", label: t.linkParen },
              { value: "angle", label: t.linkAngle },
              { value: "urlOnly", label: t.linkUrl },
              { value: "drop", label: t.linkDrop },
            ]}
            containerClassName="w-full sm:w-56"
          />
          <Select
            label={t.wrap}
            value={wrap}
            onChange={setWrap}
            options={[
              { value: "0", label: t.noWrap },
              { value: "72", label: fmt(t.cols, { n: 72 }) },
              { value: "78", label: fmt(t.cols, { n: 78 }) },
            ]}
            containerClassName="w-full sm:w-40"
          />
          <Select label={t.bullets} value={bullets} onChange={setBullets} options={["-", "*", "•"].map((b) => ({ value: b, label: b }))} containerClassName="w-28" />
          <Check label={t.stripUtm} v={stripUtm} set={setStripUtm} />
          <Check label={t.hidden} v={hidden} set={setHidden} />
          <Check label={t.images} v={images} set={setImages} />
          <Check label={t.headings} v={headings} set={setHeadings} />
        </>
      }
    />
  );
}

