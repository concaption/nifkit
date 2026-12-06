"use client";
import KitchenWeight from "./_tk-kitchen/KitchenWeight";
import type { ToolProps } from "./kit";

export default function Tool(props: ToolProps) {
  return <KitchenWeight {...props} from="tbsp" />;
}
