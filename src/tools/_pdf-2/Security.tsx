"use client";
// Permission editor shared by Protect, Change password and Restrict.
import { Select } from "@/components/ui/Select";
import { Check } from "../kit";
import type { Perms } from "./util";

export function PermissionsEditor({ t, perms, set }: { t: Record<string, string>; perms: Perms; set: (p: Perms) => void }) {
  const box = (k: Exclude<keyof Perms, "print">, label: string) => <Check label={label} v={perms[k]} set={(v) => set({ ...perms, [k]: v })} />;
  return (
    <div className="panel space-y-3">
      <h2 className="text-sm font-semibold text-text-primary">{t.permissions}</h2>
      <Select
        label={t.permPrint}
        value={perms.print}
        onChange={(v) => set({ ...perms, print: v as Perms["print"] })}
        containerClassName="max-w-xs"
        options={[
          { value: "high", label: t.printHigh },
          { value: "low", label: t.printLow },
          { value: "none", label: t.printNone },
        ]}
      />
      <div className="grid gap-x-6 sm:grid-cols-2">
        {box("copy", t.permCopy)}
        {box("modify", t.permModify)}
        {box("annotate", t.permAnnotate)}
        {box("fillForms", t.permFill)}
        {box("assemble", t.permAssemble)}
        {box("accessibility", t.permAccess)}
      </div>
      <p className="text-xs text-text-tertiary">{t.permNote}</p>
    </div>
  );
}
