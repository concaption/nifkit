"use client";
// Shared UI for the home-life pack: metric/imperial switch and a list of rooms (length x width).
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Field, Segmented } from "../kit";
import { Num } from "../_utilities/ui";
import { parseNum } from "../_utilities/num";
import type { Sys } from "./calc";

type T = Record<string, string>;

/** Positive finite number or NaN. */
export const pos = (s: string) => {
  const v = parseNum(s);
  return Number.isFinite(v) && v >= 0 ? v : NaN;
};

export function SysField({ t, sys, setSys }: { t: T; sys: Sys; setSys: (s: Sys) => void }) {
  return (
    <Field label={t.units}>
      <Segmented size="field"
        value={sys}
        onChange={setSys}
        label={t.units}
        options={[
          { value: "metric", label: t.metric },
          { value: "imperial", label: t.imperial },
        ]}
      />
    </Field>
  );
}

export type Room = { id: number; name: string; l: string; w: string };
let nextId = 100;
export const newRoom = (name: string, l: string, w: string): Room => ({ id: nextId++, name, l, w });

/** Editable list of rectangular rooms. Area of each = l x w in the current unit. */
export function RoomList({ t, rooms, setRooms, unit }: { t: T; rooms: Room[]; setRooms: (r: Room[]) => void; unit: string }) {
  const upd = (id: number, patch: Partial<Room>) => setRooms(rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <div className="panel space-y-3">
      {rooms.map((r, i) => {
        const a = pos(r.l) * pos(r.w);
        return (
          <div key={r.id} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_8rem_8rem_7rem_auto]">
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <label className="label" htmlFor={`room-${r.id}`}>
                {t.roomName}
              </label>
              <input id={`room-${r.id}`} className="field" dir="auto" value={r.name} onChange={(e) => upd(r.id, { name: e.target.value })} placeholder={`${t.room} ${i + 1}`} />
            </div>
            <Num label={t.length} value={r.l} onChange={(v) => upd(r.id, { l: v })} suffix={unit} />
            <Num label={t.width} value={r.w} onChange={(v) => upd(r.id, { w: v })} suffix={unit} />
            <div className="min-w-0 pb-2.5 text-sm text-text-secondary tabular-nums" dir="ltr">
              {Number.isFinite(a) ? `${+a.toFixed(2)} ${unit}²` : "-"}
            </div>
            <IconButton label={t.removeRoom} variant="danger" onClick={() => setRooms(rooms.filter((x) => x.id !== r.id))} disabled={rooms.length === 1} className="mb-1 justify-self-end">
              <Trash2 size={16} aria-hidden="true" />
            </IconButton>
          </div>
        );
      })}
      <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setRooms([...rooms, newRoom("", "", "")])}>
        <Plus size={15} aria-hidden="true" />
        {t.addRoom}
      </Button>
    </div>
  );
}

/** Sum of room areas in the unit typed (unit²). Rooms with a missing number are skipped. */
export const roomsArea = (rooms: Room[]) => rooms.reduce((s, r) => s + (Number.isFinite(pos(r.l) * pos(r.w)) ? pos(r.l) * pos(r.w) : 0), 0);
