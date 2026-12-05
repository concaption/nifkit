// A front-view T-shirt drawn with paths, fabric folds and a print that takes on the fabric shading.
import { ctx2d, grain, iw, ih, lum, newCanvas, shade, type Img } from "./canvas";

export type Placement = "center" | "chest" | "full";
export type ShirtOpts = { color: string; placement: Placement; size: number; offsetY: number; folds: boolean };
export const SHIRT_W = 1000,
  SHIRT_H = 1100;

function body(x: CanvasRenderingContext2D) {
  x.beginPath();
  x.moveTo(380, 40);
  x.quadraticCurveTo(500, 132, 620, 40);
  x.lineTo(770, 84);
  x.quadraticCurveTo(880, 150, 985, 300);
  x.lineTo(870, 425);
  x.lineTo(790, 352);
  x.quadraticCurveTo(782, 700, 806, 1062);
  x.quadraticCurveTo(500, 1080, 194, 1062);
  x.quadraticCurveTo(218, 700, 210, 352);
  x.lineTo(130, 425);
  x.lineTo(15, 300);
  x.quadraticCurveTo(120, 150, 230, 84);
  x.closePath();
}

/** Where the print goes, in shirt units. */
export function printBox(img: Img, o: ShirtOpts) {
  const base = o.placement === "chest" ? { cx: 620, top: 236, w: 120, maxH: 150 } : o.placement === "full" ? { cx: 500, top: 210, w: 520, maxH: 720 } : { cx: 500, top: 250, w: 380, maxH: 460 };
  let w = (base.w * o.size) / 100;
  let h = (w * ih(img)) / iw(img);
  const maxH = (base.maxH * o.size) / 100;
  if (h > maxH) {
    w *= maxH / h;
    h = maxH;
  }
  return { l: base.cx - w / 2, t: base.top + o.offsetY, w, h };
}

export function tshirt(img: Img, o: ShirtOpts, s: number) {
  const c = newCanvas(SHIRT_W * s, SHIRT_H * s);
  const x = ctx2d(c);
  x.scale(s, s);
  const light = lum(o.color) > 0.55;
  x.save();
  body(x);
  x.fillStyle = o.color;
  x.fill();
  x.clip();
  // Inner back of the neck.
  x.beginPath();
  x.moveTo(380, 40);
  x.quadraticCurveTo(500, 132, 620, 40);
  x.quadraticCurveTo(500, 76, 380, 40);
  x.fillStyle = shade(o.color, light ? -0.22 : -0.45);
  x.fill();
  // Print.
  const b = printBox(img, o);
  x.save();
  x.globalCompositeOperation = light ? "multiply" : "source-over";
  x.globalAlpha = light ? 1 : 0.96;
  x.drawImage(img, b.l, b.t, b.w, b.h);
  x.restore();
  // Fabric shading over shirt and print alike.
  const side = x.createLinearGradient(0, 0, SHIRT_W, 0);
  side.addColorStop(0.17, "rgba(0,0,0,0.22)");
  side.addColorStop(0.3, "rgba(0,0,0,0)");
  side.addColorStop(0.5, "rgba(255,255,255,0.05)");
  side.addColorStop(0.7, "rgba(0,0,0,0)");
  side.addColorStop(0.83, "rgba(0,0,0,0.24)");
  x.fillStyle = side;
  x.fillRect(0, 0, SHIRT_W, SHIRT_H);
  if (o.folds) {
    const folds: [number, number, number, number][] = [
      [300, 380, 260, 1060],
      [690, 400, 740, 1060],
      [430, 760, 400, 1060],
      [600, 820, 620, 1060],
      [250, 140, 330, 330],
      [750, 140, 670, 330],
    ];
    x.lineCap = "round";
    const stroke = (x1: number, y1: number, x2: number, y2: number, dx: number, col: string, widths: number[]) => {
      for (const w of widths) {
        x.strokeStyle = col;
        x.lineWidth = w;
        x.beginPath();
        x.moveTo(x1 + dx, y1);
        x.quadraticCurveTo((x1 + x2) / 2 + 18 + dx, (y1 + y2) / 2, x2 + dx, y2);
        x.stroke();
      }
    };
    for (const [x1, y1, x2, y2] of folds) {
      // Many wide, faint strokes stacked make a soft-edged fold instead of a hard band.
      stroke(x1, y1, x2, y2, 0, light ? "rgba(0,0,0,0.014)" : "rgba(0,0,0,0.03)", [90, 74, 60, 48, 38, 30]);
      stroke(x1, y1, x2, y2, 34, light ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.012)", [50, 38, 28, 20]);
    }
  }
  // Under-arm shadow.
  for (const ax of [210, 790]) {
    const g = x.createRadialGradient(ax, 370, 0, ax, 370, 120);
    g.addColorStop(0, "rgba(0,0,0,0.22)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(ax - 120, 250, 240, 240);
  }
  // Collar rib.
  x.strokeStyle = shade(o.color, light ? -0.1 : 0.08);
  x.lineWidth = 26;
  x.beginPath();
  x.moveTo(372, 34);
  x.quadraticCurveTo(500, 142, 628, 34);
  x.stroke();
  // Stitches: collar, sleeve hems, bottom hem, shoulder seams.
  x.setLineDash([7, 6]);
  x.lineWidth = 2;
  x.strokeStyle = light ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.22)";
  x.beginPath();
  x.moveTo(360, 50);
  x.quadraticCurveTo(500, 166, 640, 50);
  x.moveTo(194, 1040);
  x.quadraticCurveTo(500, 1058, 806, 1040);
  x.moveTo(40, 318);
  x.lineTo(140, 410);
  x.moveTo(960, 318);
  x.lineTo(860, 410);
  x.stroke();
  x.setLineDash([]);
  x.strokeStyle = "rgba(0,0,0,0.12)";
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(230, 86);
  x.quadraticCurveTo(250, 220, 210, 352);
  x.moveTo(770, 86);
  x.quadraticCurveTo(750, 220, 790, 352);
  x.stroke();
  x.restore();
  // Knit grain.
  x.save();
  body(x);
  x.clip();
  x.setTransform(1, 0, 0, 1, 0, 0);
  grain(x, c.width, c.height, light ? 0.05 : 0.08, 21);
  x.restore();
  return c;
}
