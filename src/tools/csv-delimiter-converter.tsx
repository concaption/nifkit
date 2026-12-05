"use client";
import { type ToolProps } from "./kit";
import { DelimConvert } from "./_data/convert";

export default function CsvDelimiterConverter({ t, c }: ToolProps) {
  return <DelimConvert t={t} c={c} from="auto" to=";" choose initial={'name,price,city\nWidget,"1,99",Berlin\nGadget,4.50,Paris'} />;
}
