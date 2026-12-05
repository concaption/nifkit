"use client";
// Generic active filter stage schematics (Sallen-Key, multiple feedback, first order with buffer).
import { Diagram } from "../eng-plot";
import { Dot, Gnd, OpAmp, Part, Terminal, Wire, type Kind } from "./draw";

export type Slot = { kind: Kind; label: string; value: string };

/** Sallen-Key: two series parts, one feedback part (node A to output), one to ground (node B). Unity-gain buffer. */
export function SallenKey({ s1, s2, fb, gnd, aria, name }: { s1: Slot; s2: Slot; fb: Slot; gnd: Slot; aria: string; name: string }) {
  return (
    <Diagram width={520} height={270} ariaLabel={aria} exportName={name}>
      <Terminal at={[30, 160]} label="Vin" />
      <Part a={[30, 160]} b={[150, 160]} kind={s1.kind} label={s1.label} value={s1.value} labelSide={-1} />
      <Part a={[150, 160]} b={[260, 160]} kind={s2.kind} label={s2.label} value={s2.value} labelSide={-1} />
      <Wire pts={[[260, 160], [350, 160]]} />
      <Part a={[150, 160]} b={[150, 60]} kind={fb.kind} label={fb.label} value={fb.value} labelSide={-1} />
      <Wire pts={[[150, 60], [470, 60], [470, 142]]} />
      <Part a={[260, 160]} b={[260, 238]} kind={gnd.kind} label={gnd.label} value={gnd.value} labelSide={-1} />
      <Gnd at={[260, 238]} />
      <OpAmp at={[430, 142]} />
      <Wire pts={[[350, 124], [335, 124], [335, 95], [470, 95]]} />
      <Wire pts={[[430, 142], [500, 142]]} />
      <Dot at={[150, 160]} />
      <Dot at={[260, 160]} />
      <Dot at={[470, 95]} />
      <Dot at={[470, 142]} />
      <Terminal at={[500, 142]} label="Vout" side="end" />
    </Diagram>
  );
}

/** Multiple feedback: input part to node A, A to ground, A to output (fb), A to B (mid), B to output (fb2). Inverting. */
export function Mfb({ inp, gnd, fb, mid, fb2, aria, name }: { inp: Slot; gnd: Slot; fb: Slot; mid: Slot; fb2: Slot; aria: string; name: string }) {
  return (
    <Diagram width={520} height={280} ariaLabel={aria} exportName={name}>
      <Terminal at={[30, 170]} label="Vin" />
      <Part a={[30, 170]} b={[140, 170]} kind={inp.kind} label={inp.label} value={inp.value} labelSide={-1} />
      <Part a={[140, 170]} b={[140, 245]} kind={gnd.kind} label={gnd.label} value={gnd.value} labelSide={-1} />
      <Gnd at={[140, 245]} />
      <Part a={[140, 170]} b={[260, 170]} kind={mid.kind} label={mid.label} value={mid.value} labelSide={1} />
      <Wire pts={[[260, 170], [350, 170]]} />
      <Part a={[260, 170]} b={[260, 105]} kind={fb2.kind} label={fb2.label} value={fb2.value} labelSide={1} />
      <Wire pts={[[260, 105], [470, 105], [470, 188]]} />
      <Part a={[140, 170]} b={[140, 40]} kind={fb.kind} label={fb.label} value={fb.value} labelSide={-1} />
      <Wire pts={[[140, 40], [470, 40], [470, 105]]} />
      <OpAmp at={[430, 188]} />
      <Wire pts={[[350, 206], [320, 206], [320, 222]]} />
      <Gnd at={[320, 222]} />
      <Wire pts={[[430, 188], [500, 188]]} />
      <Dot at={[140, 170]} />
      <Dot at={[260, 170]} />
      <Dot at={[470, 105]} />
      <Dot at={[470, 188]} />
      <Terminal at={[500, 188]} label="Vout" side="end" />
    </Diagram>
  );
}

/** First-order RC (or CR) section followed by a voltage follower. */
export function FirstOrder({ ser, sh, aria, name }: { ser: Slot; sh: Slot; aria: string; name: string }) {
  return (
    <Diagram width={500} height={260} ariaLabel={aria} exportName={name}>
      <Terminal at={[30, 150]} label="Vin" />
      <Part a={[30, 150]} b={[170, 150]} kind={ser.kind} label={ser.label} value={ser.value} labelSide={-1} />
      <Part a={[170, 150]} b={[170, 232]} kind={sh.kind} label={sh.label} value={sh.value} labelSide={-1} />
      <Gnd at={[170, 232]} />
      <Wire pts={[[170, 150], [300, 150]]} />
      <OpAmp at={[380, 132]} />
      <Wire pts={[[300, 114], [285, 114], [285, 80], [410, 80], [410, 132]]} />
      <Wire pts={[[380, 132], [460, 132]]} />
      <Dot at={[170, 150]} />
      <Dot at={[410, 132]} />
      <Terminal at={[460, 132]} label="Vout" side="end" />
    </Diagram>
  );
}
