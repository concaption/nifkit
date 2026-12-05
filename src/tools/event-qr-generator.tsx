"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { DatePicker, DateTimePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { CalendarPlus, Download } from "@/components/icons";
import { Check, ErrorText, Output, Panel, Segmented, download, fmt, type ToolProps } from "./kit";
import { icsDate, icsDateTime, icsFile, qrPayload, type EventInput } from "./_random-2/vevent";
import { QrCard } from "./_random-2/Qr";

const pad = (n: number) => String(n).padStart(2, "0");
const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export default function EventQrGenerator({ t, c }: ToolProps) {
  const [title, setTitle] = useState("Team dinner");
  const [allDay, setAllDay] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [zone, setZone] = useState<"utc" | "floating">("utc");
  const [location, setLocation] = useState("Main Street Bistro");
  const [description, setDescription] = useState("Table booked for 8. Bring your appetite.");
  const [url, setUrl] = useState("");
  const [fg, setFg] = useState("#000000");
  const [tz, setTz] = useState("");

  // Default: tomorrow 18:00 to 19:30 in the visitor's own time (set after mount, so the static page has no date).
  useEffect(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(18, 0, 0, 0);
    setStart(localIso(d));
    d.setMinutes(90);
    setEnd(localIso(d));
    setTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);

  const e: EventInput = { title: title.trim() || "Event", start, end, allDay, utc: zone === "utc", location, description, url };
  const endBefore = !allDay && start && end && end < start;
  const payload = start && !endBefore ? qrPayload(e) : "";

  const gcal = () => {
    const dates = allDay ? `${icsDate(start)}/${icsDate(end && end >= start ? end : start, 1)}` : `${icsDateTime(start, true)}/${icsDateTime(end || start, true)}`;
    const p = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates, details: description, location });
    window.open(`https://calendar.google.com/calendar/render?${p}`, "_blank", "noopener");
  };

  const saveIcs = () => {
    const uid = `${crypto.randomUUID()}@nifkit.com`;
    download(icsFile(e, uid, new Date()), `${e.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40) || "event"}.ics`, "text/calendar;charset=utf-8");
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-4">
        <Panel className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input label={t.title} value={title} onChange={(ev) => setTitle(ev.target.value)} dir="auto" />
          </div>
          <div className="sm:col-span-2">
            <Check label={t.allDay} v={allDay} set={(v) => {
              setAllDay(v);
              if (v) {
                setStart((s) => s.slice(0, 10));
                setEnd((s) => s.slice(0, 10));
              } else {
                setStart((s) => (s.length === 10 ? s + "T18:00" : s));
                setEnd((s) => (s.length === 10 ? s + "T19:30" : s));
              }
            }} />
          </div>
          {allDay ? (
            <>
              <DatePicker label={t.startDay} value={start.slice(0, 10)} onChange={setStart} />
              <DatePicker label={t.endDay} value={end.slice(0, 10)} onChange={setEnd} />
            </>
          ) : (
            <>
              <DateTimePicker label={t.start} value={start} onChange={setStart} />
              <DateTimePicker label={t.end} value={end} onChange={setEnd} />
            </>
          )}
          {!allDay && (
            <div className="sm:col-span-2">
              <Segmented
                showLabel
                label={t.timeMode}
                value={zone}
                onChange={setZone}
                options={[
                  { value: "utc", label: t.fixed },
                  { value: "floating", label: t.floating },
                ]}
              />
              <p className="mt-1.5 text-xs text-text-tertiary">{zone === "utc" ? fmt(t.fixedHint, { tz: tz || "UTC" }) : t.floatingHint}</p>
            </div>
          )}
          <div className="sm:col-span-2">
            <Input label={t.location} value={location} onChange={(ev) => setLocation(ev.target.value)} dir="auto" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="ev-desc">
              {t.description}
            </label>
            <textarea id="ev-desc" className="field min-h-24" value={description} onChange={(ev) => setDescription(ev.target.value)} dir="auto" />
          </div>
          <div className="sm:col-span-2">
            <Input label={t.url} value={url} onChange={(ev) => setUrl(ev.target.value)} placeholder="https://" dir="ltr" />
          </div>
        </Panel>
        {endBefore && <ErrorText msg={t.endBefore} />}
        <Panel className="flex flex-wrap gap-2">
          <Button variant="primary" className="gap-1.5" onClick={saveIcs} disabled={!payload}>
            <Download size={15} aria-hidden="true" />
            {t.ics}
          </Button>
          <Button variant="secondary" className="gap-1.5" onClick={gcal} disabled={!payload}>
            <CalendarPlus size={15} aria-hidden="true" />
            {t.gcal}
          </Button>
        </Panel>
        <Output value={payload} c={c} label={t.payload} rows={8} />
      </div>
      <div className="space-y-3">
        <QrCard payload={payload} file="event-qr" alt={t.qrAlt} tooLongMsg={t.tooLong} fg={fg} onFg={setFg} colorLabel={t.color} />
        <p className="text-xs text-text-tertiary">{t.scanNote}</p>
      </div>
    </div>
  );
}
