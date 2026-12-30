"use client";
// Secret Santa: draw names with rules, then hand each person a private link (or a folded paper slip) that only shows
// who they got. The name travels inside the link itself, after the #, so it never reaches a server.
// Logic in _occasions/santa.ts. Saved in this browser only.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Gift, Plus, Print, Share, Shuffle, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { Textarea } from "@/components/ui/Textarea";
import { intlLocale } from "@/lib/i18n";
import { Check, ChipGroup, CopyButton, EmptyState, InspectorSection, Panel, SettingsCard, download, fmt, fmtCount, type ToolProps } from "./kit";
import { BoardBar, DataBar } from "./_tk-productivity/BoardBar";
import { escHtml, parseCollection, printHtml, slugify, uid, useLocalDoc, type Collection } from "./_tk-productivity/store";
import { csv } from "./_occasions/party";
import {
  MAX_GROUPS, MAX_PEOPLE, addPeople, decodeSecret, drawFits, drawNames, encodeSecret, followsRules, newSanta, orderFits, parseSanta, pickOrder, splitNames,
  type Group, type Person, type SantaDoc, type Secret,
} from "./_occasions/santa";

type Tab = "people" | "apart" | "result";
/** The opened link, kept for this tab only: the address is cleaned at once, and a reload should still show it. */
const OPENED = "nifkit:secret-santa-opened";
const CHIPS = 14;

/** Reads and clears #draw=... from the address, before anything can record it. */
function takeLink(): string | null {
  const m = /^#draw=(.*)$/.exec(location.hash);
  try {
    if (!m) return sessionStorage.getItem(OPENED);
    history.replaceState(history.state, "", location.pathname + location.search);
    sessionStorage.setItem(OPENED, m[1]);
  } catch {
    /* storage is blocked: the link still opens, only a reload forgets it */
  }
  return m ? m[1] : null;
}

export default function SecretSanta(props: ToolProps) {
  const [code, setCode] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setCode(takeLink());
    read();
    const onHash = () => location.hash.startsWith("#draw=") && read();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  if (code === undefined) return <div className="panel min-h-[480px]" aria-busy="true" />;
  if (code === null) return <Organizer {...props} />;
  return (
    <Reveal
      key={code}
      {...props}
      secret={decodeSecret(code)}
      onClose={() => {
        try {
          sessionStorage.removeItem(OPENED);
        } catch {
          /* nothing was stored */
        }
        setCode(null);
      }}
    />
  );
}

function useDay() {
  const [locale, setLocale] = useState("en");
  useEffect(() => setLocale(intlLocale(document.documentElement.lang) || "en"), []);
  const day = useCallback((iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }), [locale]);
  return { locale, day };
}

/* ---------------------------------------------------------------- what the person with the link sees */

function Reveal({ t, secret, onClose }: ToolProps & { secret: Secret | null; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const { day } = useDay();
  if (!secret)
    return (
      <EmptyState icon={<Gift size={20} aria-hidden="true" />} title={t.badLink} action={<Button variant="secondary" onClick={onClose}>{t.makeOwn}</Button>}>
        {t.badLinkHint}
      </EmptyState>
    );
  const facts = [
    [t.budget, secret.budget],
    [t.date, secret.date && day(secret.date)],
    [t.note, secret.note],
  ].filter(([, v]) => v);
  return (
    <Panel className="mx-auto max-w-xl space-y-6 px-5 py-8 text-center sm:px-8 sm:py-10">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-surface-section text-text-primary">
        <Gift size={26} aria-hidden="true" />
      </span>
      <div className="space-y-1.5">
        <h2 dir="auto" className="break-words text-2xl font-semibold text-text-primary">{fmt(t.hello, { name: secret.giver })}</h2>
        <p dir="auto" className="break-words text-sm text-text-secondary">{secret.title || t.untitled}</p>
      </div>
      <div aria-live="polite">
        {open ? (
          <div className="space-y-2 rounded-2xl border border-border bg-surface-section px-4 py-6">
            <p className="text-sm text-text-secondary">{t.youGot}</p>
            <p id="ss-name" dir="auto" className="break-words text-3xl font-semibold text-text-primary">{secret.receiver}</p>
            {secret.wish && (
              <p dir="auto" className="break-words pt-1 text-sm text-text-primary">
                <span className="text-text-secondary">{t.wish}: </span>
                {secret.wish}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-text-secondary">{t.alone}</p>
        )}
      </div>
      <Button variant={open ? "secondary" : "primary"} onClick={() => setOpen(!open)}>
        {open ? t.hide : t.show}
      </Button>
      {facts.length > 0 && (
        <dl className="space-y-3 border-t border-border pt-5 text-start text-sm">
          {facts.map(([k, v]) => (
            <div key={k} className="grid gap-0.5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-3">
              <dt className="text-text-secondary">{k}</dt>
              <dd dir="auto" className="whitespace-pre-line break-words text-text-primary">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <Button size="sm" variant="ghost" onClick={onClose}>
        {t.makeOwn}
      </Button>
    </Panel>
  );
}

/* ---------------------------------------------------------------- the organizer's side */

function Organizer({ t, c }: ToolProps) {
  const { doc, setDoc, status, ready, undo, redo, canUndo, canRedo, checkpoint } = useLocalDoc<Collection<SantaDoc>>(
    "nifkit:secret-santa",
    () => {
      const d = newSanta();
      return { v: 1, current: d.id, items: [d] };
    },
    (v) => parseCollection(v, parseSanta),
  );
  const { locale, day } = useDay();
  const [tab, setTab] = useState<Tab>("people");
  const [names, setNames] = useState("");
  const [msg, setMsg] = useState("");
  const [asking, setAsking] = useState(false);
  const [list, setList] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);

  const d = doc.items.find((x) => x.id === doc.current) ?? doc.items[0];
  const n = (x: number) => x.toLocaleString(locale);
  const set = (v: Partial<SantaDoc>, history = true) => {
    setMsg("");
    setAsking(false);
    setDoc((o) => ({ ...o, items: o.items.map((x) => (x.id === d.id ? { ...x, ...v } : x)) }), history);
  };
  const person = (id: string, v: Partial<Person>) => set({ people: d.people.map((p) => (p.id === id ? { ...p, ...v } : p)) }, false);
  const group = (id: string, ids: string[]) => set({ groups: d.groups.map((g) => (g.id === id ? { ...g, ids } : g)) });
  const nameOf = useMemo(() => new Map(d.people.map((p) => [p.id, p])), [d.people]);

  const swap = d.mode === "swap";
  const has = swap ? orderFits(d) && d.order.length > 0 : drawFits(d);
  const stale = !has && (swap ? d.order.length > 0 : !!d.draw);
  const title = d.name.trim() || t.untitled;
  const base = slugify(title, "secret-santa");

  const add = () => {
    const r = addPeople(d.people, splitNames(names));
    set({ people: r.people });
    setNames("");
    if (r.skipped.length) setMsg(fmt(r.people.length >= MAX_PEOPLE ? t.tooMany : t.skipped, { names: r.skipped.slice(0, 5).join(", "), max: n(MAX_PEOPLE) }));
  };
  const drawNow = () => {
    if (swap) {
      set({ order: pickOrder(d) });
      setTab("result");
      return;
    }
    const r = drawNames(d);
    if ("draw" in r) {
      set({ draw: r.draw, sent: [] });
      setList(false);
      setTab("result");
      return;
    }
    setAsking(false);
    setMsg(fmt(t[`why_${r.why}`], { names: r.who.slice(0, 8).join(", ") }));
  };

  // One private link per person. The address is this page, so the link opens in the organizer's language.
  const links = useMemo(() => {
    if (!has || swap || !d.draw) return new Map<string, string>();
    const at = location.origin + location.pathname;
    return new Map(
      d.people.map((p) => {
        const to = nameOf.get(d.draw![p.id])!;
        return [p.id, `${at}#draw=${encodeSecret({ giver: p.name.trim(), receiver: to.name.trim(), title: d.name.trim(), budget: d.budget.trim(), date: d.date, note: d.note.trim(), wish: to.wish.trim() })}`];
      }),
    );
  }, [has, swap, d.draw, d.people, d.name, d.budget, d.date, d.note, nameOf]);
  const message = (p: Person) => fmt(t.message, { name: p.name.trim(), title, link: links.get(p.id) ?? "" });

  const print = () => {
    const root = document.documentElement;
    const b = (s: string) => `<bdi>${escHtml(s)}</bdi>`;
    const facts = [d.budget && `${escHtml(t.budget)}: ${b(d.budget)}`, d.date && b(day(d.date)), d.note && b(d.note)].filter(Boolean).join("<br>");
    const body = swap
      ? `<ol>${d.order.map((id) => `<li>${b(nameOf.get(id)!.name)}</li>`).join("")}</ol>`
      : d.people
          .map((p) => {
            const to = nameOf.get(d.draw![p.id])!;
            return `<div class="s"><div class="a"><small>${escHtml(t.slipFor)}</small><b dir="auto">${escHtml(p.name)}</b></div><div class="b"><small>${escHtml(t.youGot)}</small><b dir="auto">${escHtml(to.name)}</b>${to.wish ? `<p>${escHtml(t.wish)}: ${b(to.wish)}</p>` : ""}${facts ? `<p>${facts}</p>` : ""}</div><div class="f"></div></div>`;
          })
          .join("");
    printHtml(
      `<!doctype html><html lang="${root.lang}" dir="${root.dir || "ltr"}"><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>@page{margin:12mm}body{font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",Arial,sans-serif;color:#111;margin:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}h1{font-size:20px;margin:0 0 4mm}ol{font-size:18px;line-height:1.9;columns:${d.people.length > 24 ? 2 : 1}}p.i{margin:0 0 5mm;color:#444}.s{display:grid;grid-template-columns:1fr 1.25fr 1.25fr;min-height:36mm;border:1px dashed #888;break-inside:avoid;margin-bottom:3mm}.s>div{padding:4mm;overflow-wrap:anywhere;min-width:0}.b,.f{border-inline-start:1px dotted #aaa}.a,.b{display:flex;flex-direction:column;justify-content:center}small{color:#555}b{font-size:18px}.b p{margin:1.5mm 0 0;font-size:11px}.f{background:repeating-linear-gradient(45deg,#999 0 1px,transparent 1px 4px),repeating-linear-gradient(-45deg,#999 0 1px,transparent 1px 4px)}</style></head><body><h1 dir="auto">${escHtml(title)}</h1>${swap ? "" : `<p class="i">${escHtml(t.slipHow)}</p>`}${body}</body></html>`,
    );
  };

  const example = () => {
    const people = splitNames(t.exampleNames).map((name, i): Person => ({ id: uid(), name, wish: i === 1 ? t.exampleWish : "" }));
    set({ name: t.exampleTitle, budget: t.exampleBudget, people, groups: [{ id: uid(), ids: [people[0].id, people[1].id] }] });
  };

  const peopleTab = (
    <div className="space-y-5">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Textarea id="ss-names" label={t.addPeople} rows={3} dir="auto" value={names} placeholder={t.namesPh} onChange={(e) => setNames(e.target.value)} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-text-secondary">{t.addHint}</p>
          <Button type="submit" variant="secondary" className="gap-1.5" disabled={!names.trim() || d.people.length >= MAX_PEOPLE}>
            <Plus size={16} aria-hidden="true" />
            {t.add}
          </Button>
        </div>
      </form>
      {!d.people.length ? (
        <EmptyState compact title={t.nobody} action={<Button size="sm" variant="secondary" onClick={example}>{t.tryExample}</Button>}>
          {t.nobodyHint}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border">
          {d.people.map((p) => (
            <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_2.25rem] items-end gap-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_2.25rem] md:py-2 md:[&:not(:first-child)_label]:sr-only">
              <Input label={t.personName} dir="auto" maxLength={60} value={p.name} onFocus={checkpoint} onChange={(e) => person(p.id, { name: e.target.value })} />
              <IconButton label={`${c.remove}: ${p.name}`} className="md:order-last" onClick={() => set({ people: d.people.filter((x) => x.id !== p.id), groups: d.groups.map((g) => ({ ...g, ids: g.ids.filter((x) => x !== p.id) })) })}>
                <X />
              </IconButton>
              {!swap && (
                <div className="col-span-2 min-w-0 md:col-span-1">
                  <Input label={t.wish} dir="auto" maxLength={200} value={p.wish} placeholder={t.wishPh} onFocus={checkpoint} onChange={(e) => person(p.id, { wish: e.target.value })} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const groupBox = (g: Group, i: number) => {
    const few = d.people.length <= CHIPS;
    const shown = few ? d.people : d.people.filter((p) => g.ids.includes(p.id));
    const label = fmt(t.groupN, { n: n(i + 1) });
    return (
      <li key={g.id} className="space-y-3 rounded-xl border border-border p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-text-primary">{label}</span>
          <IconButton size="sm" label={`${c.remove}: ${label}`} onClick={() => set({ groups: d.groups.filter((x) => x.id !== g.id) })}>
            <X />
          </IconButton>
        </div>
        {!few && (
          <Select
            searchable
            aria-label={fmt(t.addTo, { group: label })}
            containerClassName="w-full"
            className="w-full"
            value=""
            placeholder={t.addPerson}
            onChange={(id) => group(g.id, [...g.ids, id])}
            options={d.people.filter((p) => !g.ids.includes(p.id)).map((p) => ({ value: p.id, label: p.name || "-" }))}
          />
        )}
        {shown.length > 0 && <ChipGroup<string> multi size="sm" label={label} value={g.ids} onChange={(ids) => group(g.id, ids)} options={shown.map((p) => ({ value: p.id, label: p.name || "-" }))} />}
        {g.ids.length === 1 && <p className="text-[13px] text-text-secondary">{t.groupOne}</p>}
      </li>
    );
  };
  const apartTab = (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">{t.apartHint}</p>
      {d.people.length < 3 ? (
        <EmptyState compact title={t.apartFirst} />
      ) : (
        <>
          {d.groups.length > 0 && <ul className="grid gap-3 xl:grid-cols-2">{d.groups.map(groupBox)}</ul>}
          <Button variant="secondary" className="gap-1.5" disabled={d.groups.length >= MAX_GROUPS} onClick={() => set({ groups: [...d.groups, { id: uid(), ids: [] }] })}>
            <Plus size={16} aria-hidden="true" />
            {t.addGroup}
          </Button>
        </>
      )}
    </div>
  );

  const resultTab = !has ? (
    <EmptyState compact icon={<Gift size={18} aria-hidden="true" />} title={stale ? t.changed : t.notYet}>
      {stale ? t.changedHint : swap ? t.notYetSwap : t.notYetHint}
    </EmptyState>
  ) : swap ? (
    <div className="space-y-4">
      <ol id="ss-order" className="divide-y divide-border">
        {d.order.map((id, i) => (
          <li key={id} className="flex items-center gap-3 py-2.5 text-sm text-text-primary">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-section text-[13px] font-medium tabular-nums">{n(i + 1)}</span>
            <span dir="auto" className="min-w-0 break-words">{nameOf.get(id)!.name}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <CopyButton size="md" c={c} label={t.copyOrder} text={d.order.map((id, i) => `${i + 1}. ${nameOf.get(id)!.name}`).join("\n")} />
        <Button variant="secondary" className="gap-1.5" onClick={print}>
          <Print size={16} aria-hidden="true" />
          {t.print}
        </Button>
      </div>
    </div>
  ) : (
    <div className="space-y-6">
      {!followsRules(d) && <p role="status" className="rounded-xl bg-surface-section px-3 py-2.5 text-sm text-text-primary">{t.rulesChanged}</p>}
      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-medium text-text-primary">{t.sendTitle}</h3>
          <span className="text-[13px] tabular-nums text-text-secondary">{fmt(t.sentN, { n: n(d.sent.length), total: n(d.people.length) })}</span>
        </div>
        <p className="text-[13px] leading-5 text-text-secondary">{t.sendHint}</p>
        <ul className="divide-y divide-border">
          {d.people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5">
              <span dir="auto" className="min-w-0 flex-1 basis-32 break-words text-sm font-medium text-text-primary">{p.name}</span>
              <div className="flex flex-wrap items-center gap-2">
                <CopyButton c={c} label={t.copyMessage} text={message(p)} />
                <CopyButton c={c} variant="ghost" label={t.copyLink} text={links.get(p.id) ?? ""} />
                {canShare && (
                  <IconButton size="sm" label={`${t.share}: ${p.name}`} onClick={() => void navigator.share({ text: message(p) }).catch(() => {})}>
                    <Share />
                  </IconButton>
                )}
                <Check label={t.sent} v={d.sent.includes(p.id)} set={(v) => set({ sent: v ? [...d.sent, p.id] : d.sent.filter((x) => x !== p.id) }, false)} />
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-2 border-t border-border pt-5">
        <h3 className="text-sm font-medium text-text-primary">{t.slips}</h3>
        <p className="text-[13px] leading-5 text-text-secondary">{t.slipsHint}</p>
        <Button variant="secondary" className="gap-1.5" onClick={print}>
          <Print size={16} aria-hidden="true" />
          {t.printSlips}
        </Button>
      </section>
      <section className="space-y-2 border-t border-border pt-5">
        <h3 className="text-sm font-medium text-text-primary">{t.fullList}</h3>
        <p className="text-[13px] leading-5 text-text-secondary">{t.fullHint}</p>
        <Button variant="secondary" aria-expanded={list} onClick={() => setList(!list)}>
          {list ? t.hideList : t.showList}
        </Button>
        {list && (
          <ul id="ss-list" className="divide-y divide-border">
            {d.people.map((p) => (
              <li key={p.id} className="grid grid-cols-2 gap-3 py-2 text-sm">
                <span dir="auto" className="min-w-0 break-words text-text-secondary">{p.name}</span>
                <span dir="auto" className="min-w-0 break-words text-text-primary">{nameOf.get(d.draw![p.id])!.name}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2 border-t border-border pt-5">
        <h3 className="text-sm font-medium text-text-primary">{t.nextYear}</h3>
        <p className="text-[13px] leading-5 text-text-secondary">{t.nextHint}</p>
        <Button
          variant="secondary"
          onClick={() => {
            set({ last: d.draw, draw: null, sent: [], date: "", fresh: true });
            setTab("people");
          }}
        >
          {t.startNext}
        </Button>
      </section>
    </div>
  );

  if (!ready) return <div className="panel min-h-[480px]" aria-busy="true" />;
  const tabs: Tab[] = swap ? ["people", "result"] : ["people", "apart", "result"];
  const shownTab = tabs.includes(tab) ? tab : "people";
  const go = (x: Collection<SantaDoc>, history = true) => {
    setMsg("");
    setAsking(false);
    setList(false);
    setTab("people");
    setDoc(x, history);
  };
  return (
    <div className="space-y-4">
      <BoardBar
        t={t}
        items={doc.items}
        current={d.id}
        onSelect={(current) => go({ ...doc, current }, false)}
        onNew={() => {
          const x = newSanta();
          go({ ...doc, current: x.id, items: [...doc.items, x] });
        }}
        onRename={(name) => set({ name })}
        onDelete={() => {
          const rest = doc.items.filter((x) => x.id !== d.id);
          const items = rest.length ? rest : [newSanta()];
          go({ ...doc, current: items[0].id, items });
        }}
        undo={undo}
        redo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <SettingsCard title={t.settings} className="max-lg:order-last">
          <InspectorSection label={t.basics}>
            <div className="space-y-3">
              <Select label={t.mode} value={d.mode} onChange={(v) => set({ mode: v as SantaDoc["mode"] })} options={(["santa", "swap"] as const).map((x) => ({ value: x, label: t[`mode_${x}`] }))} />
              <Input label={t.name} dir="auto" maxLength={80} value={d.name} placeholder={t.untitled} onFocus={checkpoint} onChange={(e) => set({ name: e.target.value }, false)} />
              {!swap && (
                <>
                  <Input label={t.budget} dir="auto" maxLength={40} value={d.budget} placeholder={t.budgetPh} onFocus={checkpoint} onChange={(e) => set({ budget: e.target.value }, false)} />
                  <DatePicker label={t.date} clearable value={d.date} onChange={(date) => set({ date })} />
                  <Textarea label={t.note} rows={3} dir="auto" maxLength={400} value={d.note} placeholder={t.notePh} onFocus={checkpoint} onChange={(e) => set({ note: e.target.value }, false)} />
                  <p className="text-[13px] leading-5 text-text-secondary">{t.inLink}</p>
                </>
              )}
            </div>
          </InspectorSection>
          {!swap && (
            <InspectorSection label={t.rules}>
              <div className="flex flex-col items-start gap-3">
                <Check label={t.noSwap} v={d.noSwap} set={(noSwap) => set({ noSwap })} />
                {d.last && <Check label={t.fresh} v={d.fresh} set={(fresh) => set({ fresh })} />}
              </div>
            </InspectorSection>
          )}
        </SettingsCard>
        <Panel className="min-w-0 space-y-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-text-secondary">{fmtCount(t, "peopleN", d.people.length)}</p>
              <Button id="ss-draw" variant={has ? "secondary" : "primary"} className="gap-1.5" disabled={d.people.length < 2} onClick={() => (has && d.sent.length && !swap ? setAsking(true) : drawNow())}>
                <Shuffle size={16} aria-hidden="true" />
                {swap ? (has ? t.orderAgain : t.orderNow) : has ? t.drawAgain : t.drawNow}
              </Button>
            </div>
            {asking && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-section px-3 py-2.5 text-sm text-text-primary">
                <span className="min-w-0 flex-1 basis-56">{t.again}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={drawNow}>{t.drawAgain}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>{t.cancel}</Button>
                </div>
              </div>
            )}
            {msg && <p id="ss-msg" role="alert" dir="auto" className="rounded-xl bg-surface-section px-3 py-2.5 text-sm text-text-primary">{msg}</p>}
          </div>
          <Tabs aria-label={t.sections} activeTab={shownTab} onChange={(x) => setTab(x as Tab)} tabs={tabs.map((x) => ({ id: x, label: x === "result" && swap ? t.tab_order : t[`tab_${x}`] }))} />
          <div role="tabpanel" aria-label={t[`tab_${shownTab}`]}>
            {shownTab === "people" ? peopleTab : shownTab === "apart" ? apartTab : resultTab}
          </div>
        </Panel>
      </div>
      <DataBar
        t={t}
        c={c}
        status={status}
        onImport={(txt) => {
          const x = parseSanta(JSON.parse(txt));
          if (!x) return t.importBad;
          const item = { ...x, id: uid() };
          go({ ...doc, current: item.id, items: [...doc.items, item] });
          return null;
        }}
        exports={[
          ...(has && !swap ? [{ label: t.listCsv, run: () => download(csv([[t.gives, t.gets], ...d.people.map((p) => [p.name, nameOf.get(d.draw![p.id])!.name])]), `${base}.csv`, "text/csv;charset=utf-8") }] : []),
          { label: t.backup, run: () => download(JSON.stringify({ app: "nifkit-secret-santa", ...d }, null, 2), `${base}.json`, "application/json") },
        ]}
      />
    </div>
  );
}
