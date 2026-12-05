"use client";
import { type ToolProps } from "./kit";
import { DelimConvert } from "./_data/convert";

export default function TsvToCsv({ t, c }: ToolProps) {
  return <DelimConvert t={t} c={c} from={"\t"} to="," initial={"name\tcity\tnote\nAda\tLondon\tlikes, commas\nLinus\tHelsinki\tsays \"hi\""} />;
}
