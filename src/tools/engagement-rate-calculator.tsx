"use client";
import { useMemo, useState } from "react";
import { ChipGroup, Controls, Field, Segmented, Stat, Stats, fmt, usePresets, Presets, type ToolProps } from "./kit";
import { Headline, Note, Num, nf, parseNum, plain, useUrlFields } from "./_tk-finance/ui";

type Basis = "followers" | "reach" | "impressions";
type Kind = "likes" | "comments" | "shares" | "saves";
const KINDS: Kind[] = ["likes", "comments", "shares", "saves"];

export default function EngagementRateCalculator({ t, c }: ToolProps) {
  const [basis, setBasis] = useState<Basis>("followers");
  const [audience, setAudience] = useState("12500");
  const [posts, setPosts] = useState("10");
  const [likes, setLikes] = useState("4200");
  const [comments, setComments] = useState("310");
  const [shares, setShares] = useState("140");
  const [saves, setSaves] = useState("260");
  const [count, setCount] = useState<Kind[]>(KINDS);
  const isBasis = (v: string): v is Basis => v === "followers" || v === "reach" || v === "impressions";
  useUrlFields({
    b: [basis, (v) => isBasis(v) && setBasis(v)],
    a: [audience, setAudience],
    n: [posts, setPosts],
    l: [likes, setLikes],
    cm: [comments, setComments],
    s: [shares, setShares],
    sv: [saves, setSaves],
    k: [count.join("."), (v) => setCount(v.split(".").filter((x): x is Kind => (KINDS as string[]).includes(x)))],
  });

  const presets = usePresets(
    [
      { id: "instagram", label: t.pInstagram, hint: t.pInstagramHint, values: { basis: "followers" as Basis, count: ["likes", "comments", "shares", "saves"] as Kind[] } },
      { id: "tiktok", label: t.pTiktok, hint: t.pTiktokHint, values: { basis: "impressions" as Basis, count: ["likes", "comments", "shares", "saves"] as Kind[] } },
      { id: "classic", label: t.pClassic, hint: t.pClassicHint, values: { basis: "followers" as Basis, count: ["likes", "comments"] as Kind[] } },
    ],
    { basis: [basis, setBasis], count: [count, setCount] },
    { url: false },
  );

  const vals: Record<Kind, string> = { likes, comments, shares, saves };
  const r = useMemo(() => {
    const A = parseNum(audience),
      N = Math.max(1, Math.round(parseNum(posts) || 1));
    const total = count.reduce((a, k) => a + (parseNum(vals[k]) || 0), 0);
    if (!(A > 0) || !count.length) return null;
    const perPost = total / N;
    return { total, perPost, rate: (perPost / A) * 100, per1k: (perPost / A) * 1000, N, A, comLike: parseNum(likes) > 0 ? (parseNum(comments) || 0) / parseNum(likes) : NaN };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audience, posts, likes, comments, shares, saves, count]);

  const audLabel = basis === "followers" ? t.followers : basis === "reach" ? t.reach : t.impressions;
  const audHint = basis === "followers" ? t.followersHint : basis === "reach" ? t.reachHint : t.impressionsHint;

  return (
    <div className="space-y-4">
      <Field label={t.basis} hint={t.basisHint}>
        <Segmented
          value={basis}
          onChange={setBasis}
          label={t.basis}
          options={[
            { value: "followers", label: t.bFollowers },
            { value: "reach", label: t.bReach },
            { value: "impressions", label: t.bImpressions },
          ]}
        />
      </Field>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label={audLabel} value={audience} onChange={setAudience} hint={audHint} />
        <Num label={t.posts} value={posts} onChange={setPosts} hint={t.postsHint} />
        <div className="hidden lg:block" />
        <Num label={t.likes} value={likes} onChange={setLikes} hint={t.totalHint} />
        <Num label={t.comments} value={comments} onChange={setComments} />
        <Num label={t.shares} value={shares} onChange={setShares} />
        <Num label={t.saves} value={saves} onChange={setSaves} />
      </Controls>
      <div className="flex flex-wrap items-center gap-3">
        <ChipGroup size="sm" multi label={t.count} showLabel="inline" value={count} onChange={setCount} options={KINDS.map((k) => ({ value: k, label: t[k] }))} />
        <Presets ctl={presets} c={c} label={t.presets} />
      </div>
      {r ? (
        <>
          <Headline label={fmt(t.rateBy, { b: audLabel.toLowerCase() })} value={`${nf(r.rate, 2)}%`} sub={fmt(t.rateSub, { i: nf(r.perPost, 1), a: nf(r.A, 0) })} copy={plain(r.rate, 4) + "%"} c={c} />
          <Stats>
            <Stat label={t.totalInteractions} value={nf(r.total, 0)} hint={fmt(t.acrossPosts, { n: r.N })} />
            <Stat label={t.perPost} value={nf(r.perPost, 1)} />
            <Stat label={t.per1k} value={nf(r.per1k, 1)} hint={fmt(t.per1kHint, { a: audLabel.toLowerCase() })} />
            {Number.isFinite(r.comLike) && <Stat label={t.comLike} value={nf(r.comLike * 100, 1) + "%"} hint={t.comLikeHint} />}
          </Stats>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <Note>{t.formula}</Note>
      <Note>{t.note}</Note>
    </div>
  );
}
