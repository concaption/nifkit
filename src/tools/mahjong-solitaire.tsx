"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Lightbulb, RefreshCw, Shuffle, Undo2 } from "@/components/icons";
import { Check, Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { deal, freeIds, matchGroup, matches, reshuffle, type Tile } from "./_games-sc/mahjong";
import { randInt } from "./_games-sc/rng";
import { Banner, clock, useClock, useSaved } from "./_games-sc/ui";

const TW = 40; // tile width in px (2 half-units)
const TH = 52;
const DEPTH = 5; // per-layer 3D offset
const WINDS = ["東", "南", "西", "北"];
const WIND_EN = ["E", "S", "W", "N"];
const DRAGONS = ["中", "發"];
const FLOWERS = ["梅", "蘭", "菊", "竹"];
const SEASONS = ["春", "夏", "秋", "冬"];
// Table and tile colours are game data (green felt, ivory tiles), not UI chrome. Face ink colours live in TileFace.
const TABLE = {
  felt: "#1f5f46",
  focus: "#2563eb",
  edge: "#b9a77c",
  face: "#fdf8ec",
  selected: "#fde68a",
  hint: "#bbf7d0",
  stroke: "#8a7a55",
} as const;

function TileFace({ f }: { f: number }) {
  const cx = TW / 2;
  if (f < 9 || (f >= 9 && f < 18)) {
    const n = (f % 9) + 1;
    const dots = f < 9;
    return (
      <>
        <text x={cx} y={24} textAnchor="middle" fontSize={20} fontWeight={700} fill="#1f2937">{n}</text>
        {dots ? (
          <circle cx={cx} cy={38} r={6} fill="none" stroke="#1d4ed8" strokeWidth={3} />
        ) : (
          <g fill="#15803d">
            <rect x={cx - 7} y={30} width={4} height={14} rx={2} />
            <rect x={cx - 2} y={30} width={4} height={14} rx={2} />
            <rect x={cx + 3} y={30} width={4} height={14} rx={2} />
          </g>
        )}
      </>
    );
  }
  if (f < 27)
    return (
      <>
        <text x={cx} y={22} textAnchor="middle" fontSize={18} fontWeight={700} fill="#1f2937">{(f % 9) + 1}</text>
        <text x={cx} y={43} textAnchor="middle" fontSize={17} fill="#b91c1c">{"萬"}</text>
      </>
    );
  if (f < 31)
    return (
      <>
        <text x={cx} y={30} textAnchor="middle" fontSize={22} fill="#111827">{WINDS[f - 27]}</text>
        <text x={cx} y={45} textAnchor="middle" fontSize={10} fontWeight={700} fill="#6b7280">{WIND_EN[f - 27]}</text>
      </>
    );
  if (f < 33) return <text x={cx} y={36} textAnchor="middle" fontSize={24} fill={f === 31 ? "#b91c1c" : "#15803d"}>{DRAGONS[f - 31]}</text>;
  if (f === 33) return <rect x={9} y={12} width={TW - 18} height={TH - 26} rx={3} fill="none" stroke="#1d4ed8" strokeWidth={3} />;
  if (f < 38) return <text x={cx} y={34} textAnchor="middle" fontSize={22} fill="#be185d">{FLOWERS[f - 34]}</text>;
  return <text x={cx} y={34} textAnchor="middle" fontSize={22} fill="#c2410c">{SEASONS[f - 38]}</text>;
}

export default function MahjongSolitaire({ t }: ToolProps) {
  const [hist, setHist] = useState<Tile[][]>(() => [deal(randInt)]);
  const [sel, setSel] = useState<number | null>(null);
  const [hint, setHint] = useState<[number, number] | null>(null);
  const [dimBlocked, setDimBlocked] = useSaved("mahjong:dim", true);
  const [gameId, setGameId] = useState(0);
  const [shuffles, setShuffles] = useState(0);
  const [record, setRecord] = useSaved("mahjong:record", { won: 0, bestTime: 0 });
  const [counted, setCounted] = useState(-1);

  const tiles = hist[hist.length - 1];
  const left = tiles.filter((x) => !x.gone).length;
  const free = useMemo(() => new Set(freeIds(tiles)), [tiles]);
  const avail = useMemo(() => matches(tiles), [tiles]);
  const won = left === 0;
  const stuck = !won && avail.length === 0;
  const secs = useClock(hist.length > 1 && !won, gameId);

  useEffect(() => {
    if (!won || counted === gameId) return;
    setCounted(gameId);
    setRecord((r) => ({ won: r.won + 1, bestTime: r.bestTime && r.bestTime < secs ? r.bestTime : secs }));
  }, [won, counted, gameId, secs, setRecord]);

  const newGame = () => {
    setHist([deal(randInt)]);
    setSel(null);
    setHint(null);
    setShuffles(0);
    setGameId((g) => g + 1);
  };

  const pick = (i: number) => {
    if (!free.has(i) || won) return;
    setHint(null);
    if (sel === null) return setSel(i);
    if (sel === i) return setSel(null);
    if (matchGroup(tiles[sel].face) === matchGroup(tiles[i].face)) {
      const next = tiles.map((x, k) => (k === sel || k === i ? { ...x, gone: true } : x));
      setHist((h) => [...h, next]);
      setSel(null);
    } else setSel(i);
  };

  const doShuffle = () => {
    setHist((h) => [...h, reshuffle(tiles, randInt)]);
    setShuffles((s) => s + 1);
    setSel(null);
    setHint(null);
  };

  const faceName = (f: number) => {
    if (f < 27) return fmt(t[["suitDots", "suitBamboo", "suitChars"][Math.floor(f / 9)]], { n: (f % 9) + 1 });
    if (f < 31) return t[`wind${f - 27}`];
    if (f < 34) return t[`dragon${f - 31}`];
    if (f < 38) return fmt(t.flower, { n: f - 33 });
    return fmt(t.season, { n: f - 37 });
  };

  // Paint lower layers first, then top-to-bottom, left-to-right inside a layer.
  const order = useMemo(() => tiles.map((_, i) => i).sort((a, b) => tiles[a].z - tiles[b].z || tiles[a].x - tiles[b].x || tiles[a].y - tiles[b].y), [tiles]);
  const W = 15 * TW + DEPTH * 5 + 8;
  const H = 8 * TH + DEPTH * 5 + 8;

  return (
    <div className="space-y-4">
      <Controls>
        <Button variant="primary" onClick={newGame} className="gap-1.5">
          <RefreshCw size={15} aria-hidden="true" />
          {t.newGame}
        </Button>
        <Button variant="secondary" onClick={() => { setHist((h) => (h.length > 1 ? h.slice(0, -1) : h)); setSel(null); setHint(null); }} disabled={hist.length < 2} className="gap-1.5">
          <Undo2 size={15} aria-hidden="true" />
          {t.undo}
        </Button>
        <Button variant="secondary" onClick={() => { setHint(avail[randInt(avail.length)] ?? null); setSel(null); }} disabled={!avail.length} className="gap-1.5">
          <Lightbulb size={15} aria-hidden="true" />
          {t.hint}
        </Button>
        <Button variant="secondary" onClick={doShuffle} disabled={won} className="gap-1.5">
          <Shuffle size={15} aria-hidden="true" />
          {t.shuffle}
        </Button>
        <Check label={t.dimBlocked} v={dimBlocked} set={setDimBlocked} />
      </Controls>

      <Stats>
        <Stat label={t.tilesLeft} value={left} live />
        <Stat label={t.movesAvailable} value={avail.length} />
        <Stat label={t.time} value={clock(secs)} />
        <Stat label={t.record} value={record.won} hint={record.bestTime ? fmt(t.bestTime, { time: clock(record.bestTime) }) : undefined} />
      </Stats>

      {won && <Banner tone="win">{fmt(t.won, { time: clock(secs), n: shuffles })}</Banner>}
      {stuck && (
        <Banner tone="lose" className="flex flex-wrap items-center justify-between gap-2">
          <span>{t.stuck}</span>
          <Button size="sm" variant="secondary" onClick={doShuffle}>{t.shuffle}</Button>
        </Banner>
      )}

      <div dir="ltr" className="overflow-auto rounded-2xl border border-border p-2 sm:p-4" style={{ backgroundColor: TABLE.felt }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block h-auto w-full min-w-[22rem] max-w-4xl select-none" style={{ ["--tile-focus" as string]: TABLE.focus }} role="group" aria-label={t.board}>
          {order.map((i) => {
            const tile = tiles[i];
            if (tile.gone) return null;
            const x = 4 + (tile.x / 2) * TW + (4 - tile.z) * DEPTH - DEPTH;
            const y = 4 + (tile.y / 2) * TH + (4 - tile.z) * DEPTH - DEPTH;
            const isFree = free.has(i);
            const isSel = sel === i;
            const isHint = hint?.includes(i);
            return (
              <g
                key={tile.id}
                transform={`translate(${x} ${y})`}
                onClick={() => pick(i)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pick(i))}
                tabIndex={isFree ? 0 : undefined}
                role={isFree ? "button" : undefined}
                aria-label={isFree ? fmt(isSel ? t.tileSelected : t.tile, { face: faceName(tile.face) }) : undefined}
                aria-hidden={isFree ? undefined : true}
                className={isFree ? "cursor-pointer outline-none [&:focus-visible>rect:nth-child(2)]:stroke-(--tile-focus) [&:focus-visible>rect:nth-child(2)]:stroke-[3]" : undefined}
              >
                <rect x={3} y={3} width={TW} height={TH} rx={5} fill={TABLE.edge} />
                <rect width={TW} height={TH} rx={5} fill={isSel ? TABLE.selected : isHint ? TABLE.hint : TABLE.face} stroke={TABLE.stroke} strokeWidth={1} />
                <TileFace f={tile.face} />
                {dimBlocked && !isFree && <rect width={TW} height={TH} rx={5} fill="#000" opacity={0.28} />}
              </g>
            );
          })}
        </svg>
      </div>
      <p className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}
