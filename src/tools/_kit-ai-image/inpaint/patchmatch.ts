// Non-AI object removal (own code, MIT): multi-scale PatchMatch completion in the style of Wexler, Shechtman and
// Irani (2007) with Barnes et al.'s PatchMatch (2009) for the nearest-neighbour search. The hole is filled from
// coarse to fine: at each scale every patch touching the hole is matched to a fully known patch elsewhere in the
// image, and hole pixels become the vote of all overlapping matches. Deterministic (seeded) so tests are stable.

const R = 3; // patch radius (7 x 7)

type Level = { w: number; h: number; img: Float32Array; hole: Uint8Array };

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Halve an RGB image, averaging only known pixels; a coarse pixel is a hole when any fine pixel is. */
function down(l: Level): Level {
  const w = Math.max(1, l.w >> 1),
    h = Math.max(1, l.h >> 1);
  const img = new Float32Array(w * h * 3);
  const hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let n = 0,
        r = 0,
        g = 0,
        b = 0,
        any = 0;
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const sx = Math.min(l.w - 1, 2 * x + dx),
            sy = Math.min(l.h - 1, 2 * y + dy);
          const i = sy * l.w + sx;
          if (l.hole[i]) {
            any = 1;
            continue;
          }
          n++;
          r += l.img[i * 3];
          g += l.img[i * 3 + 1];
          b += l.img[i * 3 + 2];
        }
      const o = y * w + x;
      hole[o] = any;
      if (n) {
        img[o * 3] = r / n;
        img[o * 3 + 1] = g / n;
        img[o * 3 + 2] = b / n;
      }
    }
  return { w, h, img, hole };
}

/** Coarsest-level start: fill the hole from its border inwards with the mean of known neighbours. */
function diffuse(l: Level) {
  const { w, h, img } = l;
  const known = Uint8Array.from(l.hole, (v) => 1 - v);
  let left = l.hole.reduce((a, v) => a + v, 0);
  for (let pass = 0; left > 0 && pass < w + h; pass++) {
    const add: number[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (known[i]) continue;
        let n = 0,
          r = 0,
          g = 0,
          b = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx,
              yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const j = yy * w + xx;
            if (!known[j]) continue;
            n++;
            r += img[j * 3];
            g += img[j * 3 + 1];
            b += img[j * 3 + 2];
          }
        if (n) {
          img[i * 3] = r / n;
          img[i * 3 + 1] = g / n;
          img[i * 3 + 2] = b / n;
          add.push(i);
        }
      }
    if (!add.length) break;
    for (const i of add) known[i] = 1;
    left -= add.length;
  }
}

/** Fill `l.hole` at one scale, `iters` EM rounds, starting from whatever is in the hole now. */
function solve(l: Level, iters: number, rand: () => number) {
  const { w, h, img, hole } = l;
  // Valid source centres: the whole patch is inside the image and known.
  const holeD = new Uint8Array(w * h); // hole dilated by R: target patch centres
  const valid: number[] = [];
  const ok = new Uint8Array(w * h);
  for (let y = R; y < h - R; y++)
    for (let x = R; x < w - R; x++) {
      let clean = true;
      for (let dy = -R; dy <= R && clean; dy++) for (let dx = -R; dx <= R; dx++) if (hole[(y + dy) * w + x + dx]) ((clean = false), (dx = R));
      if (clean) {
        ok[y * w + x] = 1;
        valid.push(y * w + x);
      }
    }
  if (!valid.length) return;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!hole[y * w + x]) continue;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx,
            yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h) holeD[yy * w + xx] = 1;
        }
    }
  const targets: number[] = [];
  for (let i = 0; i < w * h; i++) if (holeD[i]) targets.push(i);
  const nnf = new Int32Array(w * h).fill(-1);
  const cost = new Float32Array(w * h);

  const dist = (t: number, s: number, cap: number) => {
    const tx = t % w,
      ty = (t - tx) / w;
    const sx = s % w,
      sy = (s - sx) / w;
    let d = 0,
      n = 0;
    for (let dy = -R; dy <= R; dy++) {
      const yy = ty + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -R; dx <= R; dx++) {
        const xx = tx + dx;
        if (xx < 0 || xx >= w) continue;
        const a = (yy * w + xx) * 3,
          b = ((sy + dy) * w + sx + dx) * 3;
        const e0 = img[a] - img[b],
          e1 = img[a + 1] - img[b + 1],
          e2 = img[a + 2] - img[b + 2];
        d += e0 * e0 + e1 * e1 + e2 * e2;
        n++;
        if (d > cap * n * 2 && n > 8) return Infinity;
      }
    }
    return n ? d / n : Infinity;
  };
  const tryS = (t: number, s: number) => {
    if (s < 0 || s >= w * h || !ok[s]) return;
    const d = dist(t, s, cost[t]);
    if (d < cost[t]) {
      cost[t] = d;
      nnf[t] = s;
    }
  };

  const votes = new Float32Array(w * h * 4);
  for (let it = 0; it < iters; it++) {
    // Nearest neighbours: keep previous matches (re-scored), else random.
    for (const t of targets) {
      cost[t] = Infinity;
      const prev = nnf[t];
      if (prev >= 0 && ok[prev]) tryS(t, prev);
      if (nnf[t] < 0 || cost[t] === Infinity) {
        const s = valid[(rand() * valid.length) | 0];
        nnf[t] = s;
        cost[t] = dist(t, s, Infinity);
      }
    }
    for (let pass = 0; pass < 4; pass++) {
      const rev = pass % 2 === 1;
      for (let k = 0; k < targets.length; k++) {
        const t = targets[rev ? targets.length - 1 - k : k];
        const tx = t % w;
        const step = rev ? 1 : -1;
        // Propagation from the left/right and up/down neighbours (shifted match).
        const nx = tx + step;
        if (nx >= 0 && nx < w) {
          const n = nnf[t + step];
          if (n >= 0) tryS(t, n - step);
        }
        const ny = t + step * w;
        if (ny >= 0 && ny < w * h) {
          const n = nnf[ny];
          if (n >= 0) tryS(t, n - step * w);
        }
        // Random search in shrinking windows around the current match.
        const best = nnf[t];
        const bx = best % w,
          by = (best - bx) / w;
        for (let rad = Math.max(w, h); rad >= 1; rad >>= 1) {
          const x = Math.round(bx + (rand() * 2 - 1) * rad),
            y = Math.round(by + (rand() * 2 - 1) * rad);
          if (x >= 0 && y >= 0 && x < w && y < h) tryS(t, y * w + x);
        }
      }
    }
    // Voting: every target patch votes its source colours into the hole pixels it covers.
    votes.fill(0);
    for (const t of targets) {
      const s = nnf[t];
      if (s < 0) continue;
      const wt = Math.exp(-cost[t] / 800);
      const tx = t % w,
        ty = (t - tx) / w,
        sx = s % w,
        sy = (s - sx) / w;
      for (let dy = -R; dy <= R; dy++) {
        const yy = ty + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -R; dx <= R; dx++) {
          const xx = tx + dx;
          if (xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (!hole[q]) continue;
          const b = ((sy + dy) * w + sx + dx) * 3;
          votes[q * 4] += img[b] * wt;
          votes[q * 4 + 1] += img[b + 1] * wt;
          votes[q * 4 + 2] += img[b + 2] * wt;
          votes[q * 4 + 3] += wt;
        }
      }
    }
    for (let q = 0; q < w * h; q++) {
      const n = votes[q * 4 + 3];
      if (!hole[q] || !n) continue;
      img[q * 3] = votes[q * 4] / n;
      img[q * 3 + 1] = votes[q * 4 + 1] / n;
      img[q * 3 + 2] = votes[q * 4 + 2] / n;
    }
  }
}

/**
 * Fill the masked pixels (mask 1 = remove) of an RGBA image in place. Works best on crops of up to about
 * 1000 px a side; the caller crops around each region.
 */
export function patchFill(rgba: Uint8ClampedArray, w: number, h: number, mask: Uint8Array, seed = 7, onProgress?: (f: number) => void) {
  const base: Level = { w, h, img: new Float32Array(w * h * 3), hole: mask.slice() };
  for (let i = 0; i < w * h; i++) {
    base.img[i * 3] = rgba[i * 4];
    base.img[i * 3 + 1] = rgba[i * 4 + 1];
    base.img[i * 3 + 2] = rgba[i * 4 + 2];
  }
  const levels: Level[] = [base];
  while (levels.length < 8) {
    const l = levels[levels.length - 1];
    if (Math.min(l.w, l.h) < 4 * (2 * R + 1) || Math.max(l.w, l.h) <= 48) break;
    levels.push(down(l));
  }
  const rand = rng(seed);
  for (let k = levels.length - 1; k >= 0; k--) {
    const l = levels[k];
    if (k === levels.length - 1) diffuse(l);
    else {
      // Initialise this level's hole from the finished coarser level (bilinear).
      const c = levels[k + 1];
      for (let y = 0; y < l.h; y++)
        for (let x = 0; x < l.w; x++) {
          const i = y * l.w + x;
          if (!l.hole[i]) continue;
          const fx = Math.min(c.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)),
            fy = Math.min(c.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
          const x0 = Math.floor(fx),
            y0 = Math.floor(fy),
            x1 = Math.min(c.w - 1, x0 + 1),
            y1 = Math.min(c.h - 1, y0 + 1);
          const ax = fx - x0,
            ay = fy - y0;
          for (let ch = 0; ch < 3; ch++) {
            const v = (1 - ay) * ((1 - ax) * c.img[(y0 * c.w + x0) * 3 + ch] + ax * c.img[(y0 * c.w + x1) * 3 + ch]) + ay * ((1 - ax) * c.img[(y1 * c.w + x0) * 3 + ch] + ax * c.img[(y1 * c.w + x1) * 3 + ch]);
            l.img[i * 3 + ch] = v;
          }
        }
    }
    solve(l, k === 0 ? 2 : k === levels.length - 1 ? 6 : 4, rand);
    onProgress?.(1 - k / levels.length);
  }
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) continue;
    rgba[i * 4] = base.img[i * 3];
    rgba[i * 4 + 1] = base.img[i * 3 + 1];
    rgba[i * 4 + 2] = base.img[i * 3 + 2];
    rgba[i * 4 + 3] = 255;
  }
}
