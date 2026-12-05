// Disk scheduling: FCFS, SSTF, SCAN, C-SCAN, LOOK, C-LOOK.

export type DAlgo = "fcfs" | "sstf" | "scan" | "cscan" | "look" | "clook";
export const DALGOS: DAlgo[] = ["fcfs", "sstf", "scan", "cscan", "look", "clook"];
export type DMove = { from: number; to: number; jump: boolean; serviced: number | null };
export type DResult = { moves: DMove[]; order: number[]; total: number; totalWithJumps: number };

export function simulateDisk(reqs: number[], head: number, cylinders: number, dir: "up" | "down", algo: DAlgo, countJump: boolean): DResult {
  const moves: DMove[] = [];
  const order: number[] = [];
  let pos = head;
  const go = (to: number, serviced: number | null, jump = false) => {
    moves.push({ from: pos, to, jump, serviced });
    pos = to;
    if (serviced !== null) order.push(serviced);
  };
  const maxC = cylinders - 1;
  if (algo === "fcfs") for (const r of reqs) go(r, r);
  else if (algo === "sstf") {
    const left = reqs.slice();
    while (left.length) {
      let bi = 0;
      for (let i = 1; i < left.length; i++) if (Math.abs(left[i] - pos) < Math.abs(left[bi] - pos)) bi = i;
      go(left[bi], left[bi]);
      left.splice(bi, 1);
    }
  } else {
    const up = reqs.filter((r) => r >= head).sort((a, b) => a - b);
    const down = reqs.filter((r) => r < head).sort((a, b) => b - a);
    const first = dir === "up" ? up : down;
    const second = dir === "up" ? down : up;
    // Requests exactly at the head belong to the first sweep when moving down too.
    if (dir === "down") {
      const at = up.filter((r) => r === head);
      first.unshift(...at);
      second.splice(0, at.length);
    }
    const edge = dir === "up" ? maxC : 0;
    const other = dir === "up" ? 0 : maxC;
    for (const r of first) go(r, r);
    if (algo === "scan") {
      if (second.length && pos !== edge) go(edge, null);
      for (const r of second) go(r, r);
    } else if (algo === "look") {
      for (const r of second) go(r, r);
    } else if (algo === "cscan") {
      if (second.length) {
        if (pos !== edge) go(edge, null);
        go(other, null, true);
        const rest = second.slice().reverse();
        for (const r of rest) go(r, r);
      }
    } else if (algo === "clook") {
      if (second.length) {
        const rest = second.slice().reverse();
        go(rest[0], rest[0], true);
        for (const r of rest.slice(1)) go(r, r);
      }
    }
  }
  const totalWithJumps = moves.reduce((a, m) => a + Math.abs(m.to - m.from), 0);
  const total = countJump ? totalWithJumps : moves.reduce((a, m) => a + (m.jump ? 0 : Math.abs(m.to - m.from)), 0);
  return { moves, order, total, totalWithJumps };
}
