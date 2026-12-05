"use client";
import { useEffect, useMemo, useState } from "react";
import { FileText } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, FileDrop, PaneHeader, Stat, Stats, download, fmt, type ToolProps, MoreOptions } from "./kit";
import { parseCsv, guessDelim } from "./csv";
import { CanvasView, ColorPick, ImagePick, canvasBlob } from "./_creator/ui";
import { SANS, canvas, contain, isLight, slugify } from "./_creator/draw";
import { fitText, drawLines } from "./_creator/card";

const PX = 12; // pixels per mm when rendering (about 300 dpi)
const MM = 72 / 25.4; // PDF points per mm
const SIZES: Record<string, [number, number]> = {
  in4x3: [101.6, 76.2],
  a6: [105, 148],
  in3x4: [76.2, 101.6],
  card: [85.6, 54],
  mm90x55: [90, 55],
};
const PAGES: Record<string, [number, number]> = { a4: [210, 297], letter: [215.9, 279.4] };
const TICKET_COLORS = ["#2563eb", "#16a34a", "#ea580c", "#9333ea", "#db2777", "#0891b2", "#ca8a04", "#475569"];

type Person = Record<string, string>;
type Design = { event: string; date: string; accent: string; logo: HTMLImageElement | null; size: string; qrField: string; showRole: boolean; dark: boolean };

type QRLib = { create: (typeof import("qrcode"))["create"] };

function qrModules(text: string, QR: QRLib) {
  const q = QR.create(text || " ", { errorCorrectionLevel: "M" });
  return { size: q.modules.size, get: (r: number, c: number) => !!q.modules.data[r * q.modules.size + c] };
}

function renderBadge(p: Person, d: Design, ticketColor: string, QR: QRLib | null, map: Record<string, string>) {
  const [wm, hm] = SIZES[d.size];
  const W = Math.round(wm * PX), H = Math.round(hm * PX);
  const { cv, ctx } = canvas(W, H);
  const u = Math.min(W, H);
  const bg = d.dark ? "#0f172a" : "#ffffff", fg = d.dark ? "#f8fafc" : "#0f172a", sub = d.dark ? "#cbd5e1" : "#475569";
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const P = u * 0.07;
  // Header band.
  const hh = u * 0.2;
  ctx.fillStyle = d.accent;
  ctx.fillRect(0, 0, W, hh);
  const onA = isLight(d.accent) ? "#111111" : "#ffffff";
  let hx = P;
  if (d.logo) {
    const lh = hh * 0.62;
    const lw = Math.min(W * 0.35, (d.logo.naturalWidth / d.logo.naturalHeight || 1) * lh);
    contain(ctx, d.logo, P, (hh - lh) / 2, lw, lh);
    hx += lw + P * 0.6;
  }
  ctx.fillStyle = onA;
  ctx.textBaseline = "middle";
  ctx.font = `800 ${u * 0.07}px ${SANS}`;
  ctx.fillText(d.event, hx, hh / 2 - (d.date ? u * 0.03 : 0), W - hx - P);
  if (d.date) {
    ctx.font = `500 ${u * 0.045}px ${SANS}`;
    ctx.fillText(d.date, hx, hh / 2 + u * 0.045, W - hx - P);
  }
  // Ticket stripe.
  const sh = u * 0.13;
  const ticket = (map.ticket && p[map.ticket]) || "";
  ctx.fillStyle = ticket ? ticketColor : d.accent;
  ctx.fillRect(0, H - sh, W, sh);
  if (ticket) {
    ctx.fillStyle = isLight(ticketColor) ? "#111111" : "#ffffff";
    ctx.font = `800 ${u * 0.06}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.fillText(ticket.toUpperCase(), W / 2, H - sh / 2 + 1, W - P * 2);
    ctx.textAlign = "left";
  }
  // QR in the bottom end corner.
  const qrVal = d.qrField ? p[d.qrField] ?? "" : "";
  const qs = qrVal && QR ? u * 0.3 : 0;
  if (qs && QR) {
    const m = qrModules(qrVal, QR);
    const qx = W - P - qs, qy = H - sh - P * 0.6 - qs;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(qx - u * 0.015, qy - u * 0.015, qs + u * 0.03, qs + u * 0.03);
    ctx.fillStyle = "#000000";
    const cell = qs / m.size;
    for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.get(r, c)) ctx.fillRect(qx + c * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell));
  }
  // Name, company, role.
  const name = (map.name && p[map.name]) || "";
  const company = (map.company && p[map.company]) || "";
  const role = (map.role && p[map.role]) || "";
  const tall = H > W;
  const textW = W - P * 2 - (qs && !tall ? qs + P * 0.5 : 0);
  const top = hh + P * (tall ? 1.6 : 0.9);
  const bottom = H - sh - P * 0.6 - (qs && tall ? qs + P * 0.4 : 0);
  const restH = (company ? u * 0.075 : 0) + (role && d.showRole ? u * 0.065 : 0) + u * 0.04;
  const ft = fitText(ctx, name, textW, Math.max(u * 0.1, bottom - top - restH), u * (tall ? 0.2 : 0.16), u * 0.06, 800, 1.05, 2);
  ctx.fillStyle = fg;
  drawLines(ctx, ft.lines, P, top, ft.lh, ft.size);
  let y = top + ft.height + u * 0.03;
  ctx.textBaseline = "top";
  if (company) {
    ctx.fillStyle = d.accent === "#ffffff" ? fg : d.dark ? "#ffffff" : d.accent;
    ctx.font = `700 ${u * 0.065}px ${SANS}`;
    ctx.fillText(company, P, y, textW);
    y += u * 0.085;
  }
  if (role && d.showRole) {
    ctx.fillStyle = sub;
    ctx.font = `500 ${u * 0.055}px ${SANS}`;
    ctx.fillText(role, P, y, textW);
  }
  return cv;
}

function cropMarks(page: { drawLine: (o: { start: { x: number; y: number }; end: { x: number; y: number }; thickness: number; color: unknown }) => void }, x: number, y: number, w: number, h: number, color: unknown) {
  const L = 4 * MM, g = 1.5 * MM;
  const corners: [number, number, number, number][] = [
    [x, y, -1, -1],
    [x + w, y, 1, -1],
    [x, y + h, -1, 1],
    [x + w, y + h, 1, 1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    page.drawLine({ start: { x: cx + sx * g, y: cy }, end: { x: cx + sx * (g + L), y: cy }, thickness: 0.4, color });
    page.drawLine({ start: { x: cx, y: cy + sy * g }, end: { x: cx, y: cy + sy * (g + L) }, thickness: 0.4, color });
  }
}

/** How many badges fit on a page (10 mm margin, 6 mm gap for crop marks), picking portrait or landscape. */
function grid(size: string, pageKey: string) {
  const [bw, bh] = SIZES[size];
  const margin = 10, gap = 6;
  const fit = (pw: number, ph: number) => ({ pw, ph, cols: Math.max(1, Math.floor((pw - margin * 2 + gap) / (bw + gap))), rows: Math.max(1, Math.floor((ph - margin * 2 + gap) / (bh + gap))) });
  // Use whichever page orientation fits more badges.
  const [a, b] = PAGES[pageKey];
  const p = fit(a, b), l = fit(b, a);
  const { pw, ph, cols, rows } = l.cols * l.rows > p.cols * p.rows ? l : p;
  return { cols, rows, bw, bh, pw, ph, gap, ox: (pw - (cols * bw + (cols - 1) * gap)) / 2, oy: (ph - (rows * bh + (rows - 1) * gap)) / 2 };
}

export default function ConferenceBadgeMaker({ t, c }: ToolProps) {
  const [csv, setCsv] = useState(t.sampleCsv);
  const [d, setDesign] = useState<Design>({ event: "DevConf 2027", date: t.sampleDate, accent: "#4f46e5", logo: null, size: "in4x3", qrField: "", showRole: true, dark: false });
  const setD = <K extends keyof Design>(k: K, v: Design[K]) => setDesign((o) => ({ ...o, [k]: v }));
  const [page, setPage] = useState("a4");
  const [marks, setMarks] = useState(true);
  const [cur, setCur] = useState("0");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [QR, setQR] = useState<QRLib | null>(null);

  const { header, people } = useMemo(() => {
    const rows = parseCsv(csv.trim(), guessDelim(csv)).filter((r) => r.some((x) => x.trim()));
    const header = (rows[0] ?? []).map((h) => h.trim());
    const people = rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
    return { header, people };
  }, [csv]);
  // Guess which column is which.
  const auto = useMemo(() => {
    const find = (re: RegExp) => header.find((h) => re.test(h)) ?? "";
    return { name: find(/name|nom|nombre|名前|姓名|नाम|نام|اسم/i) || header[0] || "", company: find(/company|org|employer|empresa|soci|会社|公司|कंपनी|کمپنی|شركة/i), role: find(/role|title|job|position|cargo|poste|役職|职位|भूमिका|عہدہ|منصب/i), ticket: find(/ticket|type|pass|tier|entrada|billet|チケット|门票|टिकट|ٹکٹ|تذكرة/i) };
  }, [header]);
  const [mapOverride, setMap] = useState<Record<string, string>>({});
  const map = { ...auto, ...mapOverride };
  const tickets = useMemo(() => Array.from(new Set(people.map((p) => (map.ticket ? p[map.ticket] : "")).filter(Boolean))), [people, map.ticket]);
  const colorOf = (p: Person) => TICKET_COLORS[Math.max(0, tickets.indexOf(map.ticket ? p[map.ticket] : "")) % TICKET_COLORS.length];

  const ensureQR = async () => {
    if (QR) return QR;
    const mod = await import("qrcode");
    const m: QRLib = (mod as unknown as { default?: QRLib }).default ?? mod;
    setQR(m);
    return m;
  };
  useEffect(() => {
    if (d.qrField && !QR) ensureQR();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.qrField]);
  const g = grid(d.size, page);
  const perPage = g.cols * g.rows;
  const idx = Math.min(+cur, Math.max(0, people.length - 1));
  const person = people[idx];

  const exportPdf = async () => {
    setErr(null);
    if (!people.length) return setErr(t.noRows);
    setBusy(true);
    setProgress(0);
    try {
      const qr = d.qrField ? await ensureQR() : null;
      const { PDFDocument, rgb } = await import("pdf-lib");
      const pdf = await PDFDocument.create();
      pdf.setTitle(`${d.event} badges`);
      const grey = rgb(0.45, 0.45, 0.45);
      let pg = null as ReturnType<typeof pdf.addPage> | null;
      for (let i = 0; i < people.length; i++) {
        const slot = i % perPage;
        if (slot === 0) pg = pdf.addPage([g.pw * MM, g.ph * MM]);
        const col = slot % g.cols, row = Math.floor(slot / g.cols);
        const x = (g.ox + col * (g.bw + g.gap)) * MM;
        const yTop = (g.oy + row * (g.bh + g.gap)) * MM;
        const y = g.ph * MM - yTop - g.bh * MM;
        const blob = await canvasBlob(renderBadge(people[i], d, colorOf(people[i]), qr, map), "image/jpeg", 0.9);
        const img = await pdf.embedJpg(await blob.arrayBuffer());
        pg!.drawImage(img, { x, y, width: g.bw * MM, height: g.bh * MM });
        if (marks) cropMarks(pg! as never, x, y, g.bw * MM, g.bh * MM, grey);
        setProgress(Math.round(((i + 1) / people.length) * 100));
        if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
      }
      const bytes = await pdf.save();
      download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${slugify(d.event, "event")}-badges-${page}.pdf`);
    } catch {
      setErr(c.error);
    } finally {
      setBusy(false);
    }
  };

  const colOpts = [{ value: "", label: t.none }, ...header.map((h) => ({ value: h, label: h }))];
  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.badgeSize}
          value={d.size}
          onChange={(v) => setD("size", v)}
          containerClassName="w-72"
          options={Object.entries(SIZES).map(([k, [w, h]]) => ({ value: k, label: `${t["sz_" + k]} (\u2066${w}×${h} mm\u2069)` }))}
        />
        <Select
          label={t.paper}
          value={page}
          onChange={setPage}
          containerClassName="w-36"
          options={[
            { value: "a4", label: "A4" },
            { value: "letter", label: "Letter" },
          ]}
        />
        <ColorPick label={t.accent} value={d.accent} onChange={(v) => setD("accent", v)} />
        <Check label={t.cropMarks} v={marks} set={setMarks} />
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          {person ? (
            <CanvasView label={t.previewAlt} deps={[person, d, map.name, map.company, map.role, map.ticket, QR, tickets]} draw={() => renderBadge(person, d, colorOf(person), QR, map)} className="[&_canvas]:shadow-card" />
          ) : (
            <p className="panel text-sm text-text-secondary">{t.noRows}</p>
          )}
          {people.length > 1 && (
            <Select label={t.previewing} value={String(idx)} onChange={setCur} searchable containerClassName="w-full" options={people.map((p, i) => ({ value: String(i), label: (map.name && p[map.name]) || fmt(t.rowN, { n: i + 1 }) }))} />
          )}
          <Stats className="grid-cols-3 sm:grid-cols-3 lg:grid-cols-3">
            <Stat label={t.badges} value={people.length} live />
            <Stat label={t.perPage} value={perPage} />
            <Stat label={t.pages} value={Math.ceil(people.length / perPage) || 0} />
          </Stats>
          <Button type="button" variant="primary" className="gap-1.5" isLoading={busy} disabled={busy || !people.length} onClick={exportPdf}>
            <FileText size={15} aria-hidden="true" />
            {busy ? fmt(t.building, { n: progress }) : t.downloadPdf}
          </Button>
          <ErrorText msg={err} />
          <p className="text-xs text-text-tertiary">{t.printHint}</p>
        </div>
        <div className="space-y-4">
          <div className="panel space-y-3">
            <PaneHeader label={t.attendees} htmlFor="cb-csv">
              <Button type="button" size="sm" variant="ghost" disabled={!csv} onClick={() => setCsv("")}>
                {c.clear}
              </Button>
            </PaneHeader>
            <textarea id="cb-csv" className="code-field min-h-44" dir="auto" wrap="off" spellCheck={false} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={t.csvPlaceholder} />
            <FileDrop c={c} accept=".csv,.tsv,.txt,text/csv" compact hint={t.csvHint} onFiles={async (f) => setCsv(await f[0].text())} />
          </div>
          <div className="panel space-y-3">
            <Input label={t.event} value={d.event} onChange={(e) => setD("event", e.target.value)} dir="auto" />
            <Input label={t.date} value={d.date} onChange={(e) => setD("date", e.target.value)} dir="auto" />
            <ImagePick label={t.logo} img={d.logo} onPick={(i) => setD("logo", i)} onClear={() => setD("logo", null)} change={t.upload} remove={c.remove} error={t.badImage} />
            <Select label={t.qrField} value={d.qrField} onChange={(v) => setD("qrField", v)} containerClassName="w-full" options={colOpts} />
            <MoreOptions c={c}>
              <div className="w-full space-y-3">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    {(["name", "company", "role", "ticket"] as const).map((k) => (
                      <Select key={k} label={t["col_" + k]} value={map[k]} onChange={(v) => setMap((m) => ({ ...m, [k]: v }))} containerClassName="w-full" options={colOpts} />
                    ))}
                  </div>
                  <Check label={t.showRole} v={d.showRole} set={(v) => setD("showRole", v)} />
                  <Check label={t.dark} v={d.dark} set={(v) => setD("dark", v)} />
                </div>
              </div>
            </MoreOptions>
          </div>
        </div>
      </div>
    </div>
  );
}
