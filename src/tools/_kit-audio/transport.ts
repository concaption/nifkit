"use client";
// Transport / clock for the audio kit: a lookahead scheduler (a coarse JS timer queues sample-accurate events a
// short way ahead on the audio clock), with tempo, steps per beat, swing, and a UI cursor that follows what is
// actually heard. Tempo and swing changes apply from the next step, so live edits never stutter.

export type StepEvent = {
  /** Step counter since start (0, 1, 2, ...). */
  step: number;
  /** Audio-clock time the step sounds at. */
  time: number;
  /** Length of one (unswung) step in seconds at the current tempo. */
  dur: number;
};

export type TransportOptions = {
  bpm: number;
  /** Steps per quarter note (4 = sixteenths). */
  stepsPerBeat?: number;
  /** 0..0.75: delays every second step by this fraction of a step. */
  swing?: number;
};

export class Transport {
  bpm: number;
  stepsPerBeat: number;
  swing: number;
  private timer = 0;
  private next = 0;
  private step = 0;
  private queue: { step: number; time: number }[] = [];
  private raf = 0;
  running = false;

  constructor(
    private ctx: BaseAudioContext & { currentTime: number },
    private onStep: (e: StepEvent) => void,
    opts: TransportOptions,
    private onCursor?: (step: number) => void,
    private lookahead = 0.12,
  ) {
    this.bpm = opts.bpm;
    this.stepsPerBeat = opts.stepsPerBeat ?? 4;
    this.swing = opts.swing ?? 0;
  }

  /** Seconds per step at the current tempo. */
  get stepDur() {
    return 60 / this.bpm / this.stepsPerBeat;
  }

  start(fromStep = 0, delay = 0.06) {
    if (this.running) this.stop();
    this.running = true;
    this.step = fromStep;
    this.next = this.ctx.currentTime + delay;
    this.queue = [];
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 25);
    if (this.onCursor) {
      const loop = () => {
        const now = this.ctx.currentTime;
        let cur = -1;
        while (this.queue.length && this.queue[0].time <= now) cur = this.queue.shift()!.step;
        if (cur >= 0) this.onCursor?.(cur);
        if (this.running) this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    }
  }

  private tick() {
    const horizon = this.ctx.currentTime + this.lookahead;
    while (this.next < horizon) {
      const dur = this.stepDur;
      const swingOffset = this.step % 2 === 1 ? this.swing * dur : 0;
      const time = this.next + swingOffset;
      this.onStep({ step: this.step, time, dur });
      this.queue.push({ step: this.step, time });
      if (this.queue.length > 256) this.queue.splice(0, 128);
      this.next += dur;
      this.step++;
    }
  }

  stop() {
    this.running = false;
    clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    this.queue = [];
  }
}

/** Time of step `i` from t0 with swing, for offline rendering (same maths as the live transport). */
export function stepTime(i: number, t0: number, bpm: number, stepsPerBeat: number, swing: number): number {
  const dur = 60 / bpm / stepsPerBeat;
  return t0 + i * dur + (i % 2 === 1 ? swing * dur : 0);
}
