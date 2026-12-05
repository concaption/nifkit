"use client";
import DocumentTool from "./_business/doc/DocumentTool";
import { KINDS } from "./_business/doc/kinds";
import type { ToolProps } from "./kit";

export default function PurchaseOrder(p: ToolProps) {
  return <DocumentTool {...p} cfg={KINDS["purchase-order"]} />;
}
