"use client";
import { useCallback, useState } from "react";
import yaml from "js-yaml";
import { Check, Segmented, fmt, type ToolProps } from "./kit";
import { parseJson } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { postmanToOpenApi } from "./_data-3/postman";
import { POSTMAN_SAMPLE } from "./_data-3/postman-sample";

export default function PostmanToOpenapi({ t, c }: ToolProps) {
  const [format, setFormat] = useState<"yaml" | "json">("yaml");
  const [examples, setExamples] = useState(true);
  const [tags, setTags] = useState(true);
  const transform = useCallback(
    (s: string) => {
      const col = parseJson(s, t);
      let r;
      try {
        r = postmanToOpenApi(col, { examples, tagsFromFolders: tags });
      } catch {
        throw new Error(t.notCollection);
      }
      const text = format === "yaml" ? yaml.dump(r.doc, { indent: 2, lineWidth: -1, noRefs: true }) : JSON.stringify(r.doc, null, 2);
      return { text, notes: [fmt(t.converted, { n: r.ops }), ...r.notes] };
    },
    [t, format, examples, tags],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={POSTMAN_SAMPLE}
      accept=".json,.postman_collection,.postman_collection.json,application/json"
      inputLabel={t.collection}
      outputLabel="OpenAPI 3.0"
      outName={(b) => `${(b ?? "openapi").replace(/\.postman_collection$/, "")}.${format === "yaml" ? "yaml" : "json"}`}
      transform={transform}
      controls={
        <>
          <Segmented
            label={t.format}
            showLabel
            value={format}
            onChange={setFormat}
            options={[
              { value: "yaml", label: "YAML" },
              { value: "json", label: "JSON" },
            ]}
          />
          <Check label={t.examples} v={examples} set={setExamples} />
          <Check label={t.tags} v={tags} set={setTags} />
        </>
      }
    />
  );
}
