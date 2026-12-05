"use client";
import { useId, useState } from "react";
import { Eye, EyeOff } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";

/** Password field with a show/hide toggle. */
export function PasswordInput({ label, value, onChange, show, hide, autoComplete = "new-password", onEnter }: { label: string; value: string; onChange: (v: string) => void; show: string; hide: string; autoComplete?: string; onEnter?: () => void }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="min-w-0">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type={visible ? "text" : "password"}
          className="field min-w-0 flex-1"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onEnter?.()}
          autoComplete={autoComplete}
          spellCheck={false}
          dir="ltr"
        />
        <IconButton label={visible ? hide : show} variant="secondary" onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </IconButton>
      </div>
    </div>
  );
}
