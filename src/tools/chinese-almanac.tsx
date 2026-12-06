"use client";
// Chinese almanac (黄历 / 通书): the traditional almanac fields for a day: activities listed as suitable (宜)
// and to avoid (忌), the twelve day officers (建除), clash and direction of sha (冲煞), Pengzu taboos,
// nayin, lunar mansion and the directions of the joy, wealth and fortune deities. Field data from the MIT
// lunar-javascript tables (loaded on demand); the lunar date from our own engine. Presented as cultural
// tradition, with no claims about outcomes.
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Note } from "./_pdf-3/ui";
import { fmt, type ToolProps } from "./kit";
import { ganzhiDay } from "./_faith/lunisolar";
import { DAY, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { dateLabel, pageLang } from "./_faith/format";
import { CJK_FONT, cycleIndex, cycleText, nativeDate } from "./_east-asian/cycle";
import { YEAR_MAX, YEAR_MIN, useEngines } from "./_east-asian/engines";

type Fields = { yi: string[]; ji: string[]; yiEn: string[]; jiEn: string[]; officer: string; officerEn: string; shen: string; shenLuck: string; chong: string; sha: string; pzGan: string; pzZhi: string; nayin: string; xiu: string; xiuLuck: string; xi: string; cai: string; fu: string; jiShen: string[]; xiongSha: string[] };

let lib: Promise<typeof import("lunar-javascript")> | null = null;
const loadLib = () => (lib ??= import("lunar-javascript"));

async function almanac(day: number): Promise<Fields> {
  const { Solar, I18n } = await loadLib();
  const { y, m, d } = ymdFromDay(day);
  I18n.setLanguage("chs");
  const l = Solar.fromYmd(y, m, d).getLunar();
  const f = {
    yi: l.getDayYi(), ji: l.getDayJi(), officer: l.getZhiXing(), shen: l.getDayTianShen(), shenLuck: l.getDayTianShenLuck(), chong: l.getDayChongDesc(), sha: l.getDaySha(),
    pzGan: l.getPengZuGan(), pzZhi: l.getPengZuZhi(), nayin: l.getDayNaYin(), xiu: l.getXiu(), xiuLuck: l.getXiuLuck(), xi: l.getDayPositionXiDesc(), cai: l.getDayPositionCaiDesc(), fu: l.getDayPositionFuDesc(),
    jiShen: l.getDayJiShen(), xiongSha: l.getDayXiongSha(),
  };
  I18n.setLanguage("en");
  const yiEn = l.getDayYi();
  const jiEn = l.getDayJi();
  const officerEn = l.getZhiXing();
  I18n.setLanguage("chs");
  return { ...f, yiEn, jiEn, officerEn };
}

export default function ChineseAlmanac({ t }: ToolProps) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const [iso, setIso] = useState("");
  const [f, setF] = useState<Fields | null>(null);
  const [libError, setLibError] = useState(false);
  useEffect(() => setIso(isoDay(todayIn("Asia/Shanghai"))), []);
  const day = parseIsoDay(iso);
  useEffect(() => {
    if (day === null) return;
    let live = true;
    almanac(day).then(
      (v) => live && setF(v),
      () => live && setLibError(true),
    );
    return () => {
      live = false;
    };
  }, [day]);
  if (error || libError) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E || day === null) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const y = ymdFromDay(day).y;
  const p = y >= YEAR_MIN && y <= YEAR_MAX ? E.cal("zh").fromDay(day) : null;
  const g = ganzhiDay(day);
  const step = (n: number) => setIso(isoDay(day + n * DAY));
  const both = (zh: string[], en: string[]) => zh.map((z, i) => ({ z, e: en[i] && en[i] !== z ? en[i] : "" }));

  return (
    <div className="space-y-4">
      <section className="panel flex flex-wrap items-end gap-2" aria-label={t.input}>
        <IconButton label={t.prevDay} onClick={() => step(-1)}>
          <ChevronLeft size={18} className="rtl:rotate-180" />
        </IconButton>
        <div className="w-48">
          <DatePicker label={t.date} value={iso} onChange={setIso} min={`${YEAR_MIN}-01-01`} max={`${YEAR_MAX}-12-31`} />
        </div>
        <IconButton label={t.nextDay} onClick={() => step(1)}>
          <ChevronRight size={18} className="rtl:rotate-180" />
        </IconButton>
        <Button type="button" variant="ghost" size="sm" onClick={() => setIso(isoDay(todayIn("Asia/Shanghai")))}>
          {t.today}
        </Button>
      </section>
      <section className="panel space-y-4" aria-live="polite">
        <div>
          <p className="text-sm text-text-secondary">{dateLabel(day, lang, "full")}</p>
          {p && (
            <p lang="zh-Hans" className="text-2xl font-semibold text-text-primary" style={{ fontFamily: CJK_FONT }}>
              {nativeDate("zh", p)} · {cycleText(cycleIndex(g.stem, g.branch))}日
            </p>
          )}
        </div>
        {!f ? (
          <div className="h-40 skeleton rounded-xl" aria-busy="true" />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <List title={t.yi} tone="success" items={both(f.yi, f.yiEn)} empty={t.none} />
              <List title={t.ji} tone="error" items={both(f.ji, f.jiEn)} empty={t.none} />
            </div>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <Row k={t.officer} v={`${f.officer}${f.officerEn && f.officerEn !== f.officer ? ` (${f.officerEn})` : ""}`} />
              <Row k={t.deity} v={`${f.shen} · ${f.shenLuck}`} />
              <Row k={t.clash} v={`${f.chong} · ${fmt(t.shaDir, { dir: f.sha })}`} />
              <Row k={t.nayin} v={f.nayin} />
              <Row k={t.mansion} v={`${f.xiu} · ${f.xiuLuck}`} />
              <Row k={t.directions} v={`${t.joy} ${f.xi} · ${t.wealth} ${f.cai} · ${t.fortune} ${f.fu}`} />
              <Row k={t.pengzu} v={`${f.pzGan} · ${f.pzZhi}`} />
              <Row k={t.goodSpirits} v={f.jiShen.join(" ")} />
              <Row k={t.badSpirits} v={f.xiongSha.join(" ")} />
            </dl>
          </>
        )}
      </section>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}

function List({ title, tone, items, empty }: { title: string; tone: "success" | "error"; items: { z: string; e: string }[]; empty: string }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <p className={tone === "success" ? "mb-2 text-sm font-semibold text-semantic-success" : "mb-2 text-sm font-semibold text-semantic-error"}>{title}</p>
      {items.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {items.map((x) => (
            <li key={x.z} className="rounded-lg bg-surface-section px-2 py-1 text-sm">
              <span lang="zh-Hans" className="text-text-primary" style={{ fontFamily: CJK_FONT }}>
                {x.z}
              </span>
              {x.e && <span className="ms-1 text-xs text-text-tertiary">{x.e}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-tertiary">{empty}</p>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-3 border-b border-border py-1">
      <dt className="w-28 shrink-0 text-text-tertiary">{k}</dt>
      <dd lang="zh-Hans" className="min-w-0 text-text-primary" style={{ fontFamily: CJK_FONT }}>
        {v}
      </dd>
    </div>
  );
}
