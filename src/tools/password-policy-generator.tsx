"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check as CheckIcon, X } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, Field, Output, Panel, Segmented, fmt, type ToolProps } from "./kit";

type Cls = "lower" | "upper" | "digit" | "symbol";
type Mfa = "none" | "privileged" | "remote" | "all";
type S = {
  minLen: number;
  maxLen: number;
  req: Record<Cls, boolean>;
  minClasses: number;
  spaces: boolean;
  maxRepeat: number;
  blocklist: boolean;
  noUser: boolean;
  rotation: number;
  history: number;
  minAge: number;
  lockout: number;
  lockMins: number;
  mfa: Mfa;
  manager: boolean;
  storage: boolean;
};

const PRESETS: Record<string, S> = {
  nist: { minLen: 15, maxLen: 64, req: { lower: false, upper: false, digit: false, symbol: false }, minClasses: 0, spaces: true, maxRepeat: 0, blocklist: true, noUser: true, rotation: 0, history: 0, minAge: 0, lockout: 100, lockMins: 15, mfa: "all", manager: true, storage: true },
  pci: { minLen: 12, maxLen: 128, req: { lower: false, upper: false, digit: true, symbol: false }, minClasses: 0, spaces: true, maxRepeat: 0, blocklist: true, noUser: true, rotation: 90, history: 4, minAge: 0, lockout: 10, lockMins: 30, mfa: "privileged", manager: true, storage: true },
  strict: { minLen: 16, maxLen: 128, req: { lower: true, upper: true, digit: true, symbol: true }, minClasses: 0, spaces: true, maxRepeat: 3, blocklist: true, noUser: true, rotation: 0, history: 12, minAge: 1, lockout: 5, lockMins: 30, mfa: "all", manager: true, storage: true },
  basic: { minLen: 10, maxLen: 64, req: { lower: false, upper: false, digit: false, symbol: false }, minClasses: 3, spaces: true, maxRepeat: 0, blocklist: true, noUser: true, rotation: 0, history: 5, minAge: 0, lockout: 10, lockMins: 15, mfa: "remote", manager: true, storage: false },
};

const CLASS_RE: Record<Cls, string> = { lower: "[a-z]", upper: "[A-Z]", digit: "\\d", symbol: "[^A-Za-z0-9\\s]" };
const CLASS_TEST: Record<Cls, RegExp> = { lower: /[a-z]/, upper: /[A-Z]/, digit: /\d/, symbol: /[^A-Za-z0-9\s]/ };
const CLASSES: Cls[] = ["lower", "upper", "digit", "symbol"];

function combos<T>(a: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (a.length < k) return [];
  const [h, ...r] = a;
  return [...combos(r, k - 1).map((x) => [h, ...x]), ...combos(r, k)];
}

function buildRegex(s: S) {
  const parts: string[] = [];
  const req = CLASSES.filter((c) => s.req[c]);
  for (const c of req) parts.push(`(?=.*${CLASS_RE[c]})`);
  const n = Math.min(4, s.minClasses);
  if (n > req.length) {
    // "At least n of the four classes": one lookahead group per combination.
    const alts = combos(CLASSES, n).map((cb) => cb.map((c) => `(?=.*${CLASS_RE[c]})`).join(""));
    parts.push(`(?:${alts.join("|")})`);
  }
  if (s.maxRepeat > 0) parts.push(`(?!.*(.)\\1{${s.maxRepeat}})`);
  const body = s.spaces ? "." : "\\S";
  return `^${parts.join("")}${body}{${s.minLen},${s.maxLen}}$`;
}

export default function PasswordPolicyGenerator({ t, c }: ToolProps) {
  const [preset, setPreset] = useState("nist");
  const [org, setOrg] = useState("");
  const [s, setS] = useState<S>(PRESETS.nist);
  const [view, setView] = useState<"policy" | "regex" | "test">("policy");
  const [md, setMd] = useState(true);
  const [pw, setPw] = useState("");

  const set = <K extends keyof S>(k: K, v: S[K]) => (setS((cur) => ({ ...cur, [k]: v })), setPreset("custom"));
  const name = org.trim() || t.orgDefault;
  const regex = useMemo(() => buildRegex(s), [s]);
  const clsName = (cl: Cls) => t["cls_" + cl];

  const doc = useMemo(() => {
    const h = (x: string, lvl = 2) => (md ? `${"#".repeat(lvl)} ${x}` : x.toUpperCase());
    const li = (x: string) => (md ? `- ${x}` : `  * ${x}`);
    const req = CLASSES.filter((cl) => s.req[cl]);
    const rules: string[] = [fmt(t.ruleLen, { min: s.minLen, max: s.maxLen })];
    if (req.length) rules.push(fmt(t.ruleClassesAll, { list: req.map(clsName).join(", ") }));
    if (s.minClasses > req.length) rules.push(fmt(t.ruleClassesN, { n: Math.min(4, s.minClasses) }));
    if (!req.length && s.minClasses <= 0) rules.push(t.ruleNoComposition);
    rules.push(s.spaces ? t.ruleSpaces : t.ruleNoSpaces);
    if (s.maxRepeat > 0) rules.push(fmt(t.ruleRepeat, { n: s.maxRepeat }));
    if (s.blocklist) rules.push(t.ruleBlock);
    if (s.noUser) rules.push(t.ruleUser);
    const change: string[] = [s.rotation > 0 ? fmt(t.ruleRotate, { n: s.rotation }) : t.ruleNoRotate, t.ruleCompromise];
    if (s.history > 0) change.push(fmt(t.ruleHistory, { n: s.history }));
    if (s.minAge > 0) change.push(fmt(t.ruleMinAge, { n: s.minAge }));
    const protect: string[] = [];
    if (s.lockout > 0) protect.push(fmt(t.ruleLockout, { n: s.lockout, m: s.lockMins }));
    protect.push(t["mfa_" + s.mfa]);
    const handling: string[] = [t.ruleShare];
    if (s.manager) handling.push(t.ruleManager);
    if (s.storage) handling.push(t.ruleStorage);
    const sec = (title: string, items: string[]) => [h(title), "", ...items.map(li), ""].join("\n");
    return [
      h(fmt(t.docTitle, { org: name }), 1),
      "",
      h(t.hPurpose),
      "",
      fmt(t.docPurpose, { org: name }),
      "",
      h(t.hScope),
      "",
      fmt(t.docScope, { org: name }),
      "",
      sec(t.hRequirements, rules),
      sec(t.hChanges, change),
      sec(t.hProtection, protect),
      sec(t.hHandling, handling),
      h(t.hEnforcement),
      "",
      fmt(t.docEnforcement, { org: name }),
      "",
    ].join("\n");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, md, name, t]);

  // Tester: each rule checked on its own.
  const checks: [string, boolean][] = pw
    ? [
        [fmt(t.ruleLen, { min: s.minLen, max: s.maxLen }), [...pw].length >= s.minLen && [...pw].length <= s.maxLen],
        ...CLASSES.filter((cl) => s.req[cl]).map((cl) => [fmt(t.testHas, { cls: clsName(cl) }), CLASS_TEST[cl].test(pw)] as [string, boolean]),
        ...(s.minClasses > 0 ? [[fmt(t.ruleClassesN, { n: s.minClasses }), CLASSES.filter((cl) => CLASS_TEST[cl].test(pw)).length >= s.minClasses] as [string, boolean]] : []),
        ...(!s.spaces ? [[t.ruleNoSpaces, !/\s/.test(pw)] as [string, boolean]] : []),
        ...(s.maxRepeat > 0 ? [[fmt(t.ruleRepeat, { n: s.maxRepeat }), !new RegExp(`(.)\\1{${s.maxRepeat}}`, "u").test(pw)] as [string, boolean]] : []),
      ]
    : [];
  let regexOk = false;
  try {
    regexOk = new RegExp(regex, "u").test(pw);
  } catch {
    regexOk = false;
  }

  const js = `const PASSWORD_RE = /${regex}/u;\nPASSWORD_RE.test(password);`;
  const py = `import re\nPASSWORD_RE = re.compile(r"${regex.replace(/"/g, '\\"')}")\nbool(PASSWORD_RE.fullmatch(password))`;
  const html = `<input type="password" minlength="${s.minLen}" maxlength="${s.maxLen}" pattern="${regex.slice(1, -1).replace(/"/g, "&quot;")}" required>`;

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.preset}
          containerClassName="w-full sm:w-64"
          value={preset}
          onChange={(v) => {
            setPreset(v);
            if (PRESETS[v]) setS(PRESETS[v]);
          }}
          options={[
            { value: "nist", label: t.pNist },
            { value: "pci", label: t.pPci },
            { value: "strict", label: t.pStrict },
            { value: "basic", label: t.pBasic },
            { value: "custom", label: t.pCustom },
          ]}
        />
        <div className="w-full sm:w-64">
          <Input label={t.org} value={org} onChange={(e) => setOrg(e.target.value)} placeholder={t.orgDefault} dir="auto" />
        </div>
      </Controls>

      <div className="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-4">
          <Panel className="space-y-3">
            <p className="text-sm font-semibold text-text-primary">{t.hRequirements}</p>
            <div className="grid grid-cols-2 gap-3">
              <NumberField label={t.minLen} value={s.minLen} onChange={(v) => set("minLen", Math.max(1, v ?? 8))} min={1} max={256} />
              <NumberField label={t.maxLen} value={s.maxLen} onChange={(v) => set("maxLen", Math.max(s.minLen, v ?? 64))} min={s.minLen} max={1024} />
            </div>
            <Field label={t.mustContain}>
              <div className="grid grid-cols-2 gap-2">
                {CLASSES.map((cl) => (
                  <Check key={cl} label={clsName(cl)} v={s.req[cl]} set={(v) => set("req", { ...s.req, [cl]: v })} />
                ))}
              </div>
            </Field>
            <NumberField label={t.minClasses} hint={t.minClassesHint} value={s.minClasses} onChange={(v) => set("minClasses", Math.max(0, Math.min(4, v ?? 0)))} min={0} max={4} />
            <NumberField label={t.maxRepeat} hint={t.zeroOff} value={s.maxRepeat} onChange={(v) => set("maxRepeat", Math.max(0, v ?? 0))} min={0} max={10} />
            <Check label={t.allowSpaces} v={s.spaces} set={(v) => set("spaces", v)} />
            <Check label={t.blocklist} v={s.blocklist} set={(v) => set("blocklist", v)} />
            <Check label={t.noUser} v={s.noUser} set={(v) => set("noUser", v)} />
          </Panel>
          <Panel className="space-y-3">
            <p className="text-sm font-semibold text-text-primary">{t.hChanges}</p>
            <NumberField label={t.rotation} hint={t.rotationHint} value={s.rotation} onChange={(v) => set("rotation", Math.max(0, v ?? 0))} min={0} max={730} suffix={t.days} />
            <div className="grid grid-cols-2 gap-3">
              <NumberField label={t.history} hint={t.zeroOff} value={s.history} onChange={(v) => set("history", Math.max(0, v ?? 0))} min={0} max={50} />
              <NumberField label={t.minAge} hint={t.zeroOff} value={s.minAge} onChange={(v) => set("minAge", Math.max(0, v ?? 0))} min={0} max={30} suffix={t.days} />
            </div>
          </Panel>
          <Panel className="space-y-3">
            <p className="text-sm font-semibold text-text-primary">{t.hProtection}</p>
            <div className="grid grid-cols-2 gap-3">
              <NumberField label={t.lockout} hint={t.zeroOff} value={s.lockout} onChange={(v) => set("lockout", Math.max(0, v ?? 0))} min={0} max={1000} />
              <NumberField label={t.lockMins} value={s.lockMins} onChange={(v) => set("lockMins", Math.max(1, v ?? 15))} min={1} max={1440} suffix={t.min} />
            </div>
            <Select
              label={t.mfa}
              value={s.mfa}
              onChange={(v) => set("mfa", v as Mfa)}
              options={[
                { value: "all", label: t.mfaAllLabel },
                { value: "remote", label: t.mfaRemoteLabel },
                { value: "privileged", label: t.mfaPrivLabel },
                { value: "none", label: t.mfaNoneLabel },
              ]}
            />
            <Check label={t.manager} v={s.manager} set={(v) => set("manager", v)} />
            <Check label={t.storage} v={s.storage} set={(v) => set("storage", v)} />
          </Panel>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Segmented
            value={view}
            onChange={setView}
            label={t.view}
            options={[
              { value: "policy", label: t.vPolicy },
              { value: "regex", label: t.vRegex },
              { value: "test", label: t.vTest },
            ]}
          />
          {view === "policy" && (
            <>
              <Controls>
                <Segmented value={md ? "md" : "txt"} onChange={(v) => setMd(v === "md")} label={t.docFormat} options={[{ value: "md", label: "Markdown" }, { value: "txt", label: t.plainText }]} />
              </Controls>
              <Output value={doc} c={c} label={t.vPolicy} filename={md ? "password-policy.md" : "password-policy.txt"} rows={24} mono={false} />
            </>
          )}
          {view === "regex" && (
            <div className="space-y-3">
              <Output value={regex} c={c} label={t.regex} rows={3} />
              <Output value={js} c={c} label="JavaScript" rows={3} />
              <Output value={py} c={c} label="Python" rows={4} />
              <Output value={html} c={c} label={t.htmlInput} rows={3} />
              <p className="text-xs text-text-tertiary">{t.regexNote}</p>
            </div>
          )}
          {view === "test" && (
            <Panel className="space-y-3">
              <Input label={t.testPw} value={pw} onChange={(e) => setPw(e.target.value)} dir="ltr" autoComplete="off" spellCheck={false} />
              {pw ? (
                <>
                  <ul className="space-y-1.5">
                    {checks.map(([label, ok], i) => (
                      <li key={i} className={`flex items-start gap-2 text-sm ${ok ? "text-semantic-success" : "text-semantic-error"}`}>
                        {ok ? <CheckIcon size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> : <X size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
                        <span>{label}</span>
                      </li>
                    ))}
                  </ul>
                  <p className={`text-sm font-medium ${regexOk ? "text-semantic-success" : "text-semantic-error"}`}>{regexOk ? t.regexPass : t.regexFail}</p>
                  {(s.blocklist || s.noUser) && <p className="text-xs text-text-tertiary">{t.testNote}</p>}
                </>
              ) : (
                <p className="text-sm text-text-tertiary">{t.testEmpty}</p>
              )}
              <div className="flex gap-2">
                <CopyButton text={regex} c={c} />
                <DownloadButton data={doc} filename="password-policy.md" c={c} />
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
