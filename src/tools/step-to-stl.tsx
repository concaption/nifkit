"use client";
// Placeholder until CAD Phase 1 lands (see src/tools/_cad/LANES.md). Lane E owns this file.
import { Box } from "@/components/icons";
import { Panel, type ToolProps } from "./kit";

export default function Tool({ t }: ToolProps) {
  return (
    <Panel>
      <div className="flex flex-col items-center gap-3 py-12 text-center">
        <Box className="size-10 text-text-tertiary" aria-hidden="true" />
        <p className="text-text-primary">{t.comingSoon}</p>
      </div>
    </Panel>
  );
}
