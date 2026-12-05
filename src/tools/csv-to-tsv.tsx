"use client";
import { type ToolProps } from "./kit";
import { DelimConvert } from "./_data/convert";

export default function CsvToTsv({ t, c }: ToolProps) {
  return <DelimConvert t={t} c={c} from="auto" to={"\t"} initial={'name,city,note\nAda,London,"likes, commas"\nLinus,Helsinki,plain'} />;
}
