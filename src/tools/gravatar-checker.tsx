"use client";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Search } from "@/components/icons";
import { Controls, CopyButton, ErrorText, Field, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { toHex } from "./_hashes-crypto/hashers";

type State = "idle" | "loading" | "found" | "none" | "error";
const DEFAULTS = ["404", "mp", "identicon", "monsterid", "wavatar", "retro", "robohash", "blank"];

const normalize = (e: string) => e.trim().toLowerCase();
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

async function hashes(email: string) {
  const data = new TextEncoder().encode(email);
  const sha = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", data)));
  const { md5 } = await import("@noble/hashes/legacy.js");
  return { sha, md5: toHex(md5(data)) };
}

/** Loads an image and reports whether it exists. Gravatar answers 404 for d=404 when no avatar is set. */
function probe(url: string) {
  return new Promise<boolean>((res, rej) => {
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    const timer = setTimeout(() => rej(new Error("timeout")), 15000);
    img.onload = () => {
      clearTimeout(timer);
      res(true);
    };
    img.onerror = () => {
      clearTimeout(timer);
      res(false);
    };
    img.src = url;
  });
}

export default function GravatarChecker({ t, c }: ToolProps) {
  const [email, setEmail] = useState("");
  const [hs, setHs] = useState<{ sha: string; md5: string } | null>(null);
  const [state, setState] = useState<State>("idle");
  const [checked, setChecked] = useState("");
  const [size, setSize] = useState<number | null>(200);
  const [def, setDef] = useState("mp");
  const [rating, setRating] = useState("g");
  const [algo, setAlgo] = useState<"sha" | "md5">("sha");
  const [err, setErr] = useState<string | null>(null);

  const norm = normalize(email);

  // Hashes are computed locally and live; nothing is sent until the user presses Check.
  useEffect(() => {
    let live = true;
    if (!validEmail(norm)) {
      setHs(null);
      return;
    }
    hashes(norm).then((h) => live && setHs(h));
    return () => {
      live = false;
    };
  }, [norm]);

  const check = async () => {
    setErr(null);
    if (!validEmail(norm)) return setErr(t.invalidEmail);
    const h = await hashes(norm);
    setHs(h);
    setState("loading");
    setChecked(norm);
    try {
      setState((await probe(`https://gravatar.com/avatar/${h.sha}?s=80&d=404`)) ? "found" : "none");
    } catch {
      setState("error");
    }
  };

  const hash = hs ? (algo === "sha" ? hs.sha : hs.md5) : "";
  const px = Math.max(1, Math.min(2048, size ?? 200));
  const url = hash ? `https://gravatar.com/avatar/${hash}?s=${px}&d=${def}&r=${rating}` : "";
  const showImg = state === "found" || (state === "none" && def !== "404");

  return (
    <div className="space-y-4">
      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-[2] basis-60">
            <Input label={t.email} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" dir="ltr" autoComplete="email" spellCheck={false} />
          </div>
          <Button type="submit" variant="primary" isLoading={state === "loading"} disabled={!email.trim()} className="gap-1.5">
            <Search size={16} aria-hidden="true" />
            {t.check}
          </Button>
        </div>
        <p className="text-xs text-text-tertiary">{t.via}</p>
      </form>
      <ErrorText msg={err} />

      {state !== "idle" && state !== "loading" && checked === norm && hs && (
        <Panel className="flex flex-wrap items-center gap-4" aria-live="polite">
          {showImg && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`https://gravatar.com/avatar/${hs.sha}?s=160&d=${state === "found" ? "404" : def}`} alt={t.avatarAlt} width={80} height={80} referrerPolicy="no-referrer" className="h-20 w-20 rounded-xl border border-border" />
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {state === "found" && <Badge variant="success">{t.found}</Badge>}
              {state === "none" && <Badge variant="warning">{t.notFound}</Badge>}
              {state === "error" && <Badge variant="error">{t.probeError}</Badge>}
              <span className="break-all text-sm text-text-secondary" dir="ltr">
                {checked}
              </span>
            </div>
            <p className="text-sm text-text-secondary">{state === "found" ? t.foundHelp : state === "none" ? t.notFoundHelp : t.probeErrorHelp}</p>
            {state === "found" && (
              <a className="text-sm text-brand-primary underline" href={`https://gravatar.com/${hs.sha}`} target="_blank" rel="noopener noreferrer">
                {t.openProfile}
              </a>
            )}
          </div>
        </Panel>
      )}

      {hs && (
        <>
          <div className="space-y-2">
            {(
              [
                ["SHA-256", hs.sha, t.shaHint],
                ["MD5", hs.md5, t.md5Hint],
              ] as const
            ).map(([label, v, hint]) => (
              <div key={label} className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-text-secondary">
                    {label} · {hint}
                  </div>
                  <div className="break-all font-mono text-[13px] text-text-primary" dir="ltr">
                    {v}
                  </div>
                </div>
                <CopyButton text={v} c={c} />
              </div>
            ))}
          </div>

          <Controls>
            <Field label={t.hashFor}>
              <Segmented value={algo} onChange={setAlgo} options={[{ value: "sha", label: "SHA-256" }, { value: "md5", label: "MD5" }]} label={t.hashFor} />
            </Field>
            <NumberField label={t.size} value={size} onChange={setSize} min={1} max={2048} step={10} suffix="px" className="w-36" />
            <Select label={t.fallback} value={def} onChange={setDef} containerClassName="w-full sm:w-44" options={DEFAULTS.map((d) => ({ value: d, label: t["d_" + d] ?? d }))} />
            <Select label={t.rating} value={rating} onChange={setRating} containerClassName="w-full sm:w-32" options={["g", "pg", "r", "x"].map((r) => ({ value: r, label: r.toUpperCase() }))} />
          </Controls>
          <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
            <div className="min-w-0 flex-1">
              <div className="text-xs text-text-secondary">{t.imageUrl}</div>
              <div className="break-all font-mono text-[13px] text-text-primary" dir="ltr">
                {url}
              </div>
            </div>
            <CopyButton text={url} c={c} />
          </div>
          <CopyButton text={`<img src="${url}" width="${px}" height="${px}" alt="">`} c={c} label={t.copyHtml} />
        </>
      )}
      {!hs && <p className="text-sm text-text-secondary">{t.typeEmail}</p>}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
