// Starter boards for the whiteboard, written as Excalidraw "element skeletons" (convertToExcalidrawElements turns them
// into full elements). All layouts and wording are our own. Labels come from the tool's strings so they translate.

export type TemplateId = "blank" | "kanban" | "retro" | "flowchart" | "wireframe" | "mindmap" | "swot";
export const TEMPLATE_IDS: TemplateId[] = ["blank", "kanban", "retro", "flowchart", "mindmap", "wireframe", "swot"];

type Skel = Record<string, unknown>;
export type TemplateLabels = Record<string, string>;

const STICKY = ["#ffec99", "#b2f2bb", "#a5d8ff", "#ffc9c9", "#d0bfff"];

function column(x: number, title: string, color: string, notes: string[], w = 260): Skel[] {
  const out: Skel[] = [
    { type: "rectangle", x, y: 0, width: w, height: 520, strokeColor: "#868e96", backgroundColor: "transparent", roundness: { type: 3 }, strokeStyle: "dashed" },
    { type: "text", x: x + 16, y: 16, text: title, fontSize: 28 },
  ];
  notes.forEach((n, i) =>
    out.push({ type: "rectangle", x: x + 20, y: 80 + i * 110, width: w - 40, height: 90, backgroundColor: color, fillStyle: "solid", strokeColor: "#1e1e1e", roundness: { type: 3 }, label: { text: n, fontSize: 18 } }),
  );
  return out;
}

/** Element skeletons for a template (empty for "blank"). */
export function templateSkeleton(id: TemplateId, L: TemplateLabels): Skel[] {
  switch (id) {
    case "kanban":
      return [...column(0, L.tplTodo, STICKY[0], [L.tplNote1, L.tplNote2]), ...column(300, L.tplDoing, STICKY[2], [L.tplNote3]), ...column(600, L.tplDone, STICKY[1], [L.tplNote4])];
    case "retro":
      return [...column(0, L.tplWentWell, STICKY[1], [L.tplNote1]), ...column(300, L.tplToImprove, STICKY[3], [L.tplNote2]), ...column(600, L.tplActions, STICKY[0], [L.tplNote3])];
    case "swot": {
      const box = (x: number, y: number, title: string, bg: string): Skel[] => [
        { type: "rectangle", x, y, width: 340, height: 240, backgroundColor: bg, fillStyle: "solid", strokeColor: "#1e1e1e", roundness: { type: 3 } },
        { type: "text", x: x + 18, y: y + 14, text: title, fontSize: 26 },
      ];
      return [...box(0, 0, L.tplStrengths, "#b2f2bb"), ...box(360, 0, L.tplWeaknesses, "#ffc9c9"), ...box(0, 260, L.tplOpportunities, "#a5d8ff"), ...box(360, 260, L.tplThreats, "#ffec99")];
    }
    case "flowchart": {
      const node = (id: string, type: string, x: number, y: number, text: string, bg: string): Skel => ({
        id,
        type,
        x,
        y,
        width: type === "diamond" ? 220 : 200,
        height: type === "diamond" ? 140 : 80,
        backgroundColor: bg,
        fillStyle: "solid",
        strokeColor: "#1e1e1e",
        roundness: type === "rectangle" ? { type: 3 } : null,
        label: { text, fontSize: 20 },
      });
      const arrow = (from: string, to: string, x: number, y: number, w: number, h: number, text?: string): Skel => ({
        type: "arrow",
        x,
        y,
        width: w,
        height: h,
        points: [
          [0, 0],
          [w, h],
        ],
        start: { id: from },
        end: { id: to },
        strokeColor: "#1e1e1e",
        ...(text ? { label: { text, fontSize: 16 } } : {}),
      });
      return [
        node("fc-start", "ellipse", 10, 0, L.tplStart, "#b2f2bb"),
        node("fc-step", "rectangle", 10, 160, L.tplStep, "#a5d8ff"),
        node("fc-q", "diamond", 0, 320, L.tplDecision, "#ffec99"),
        node("fc-yes", "rectangle", 340, 350, L.tplStep2, "#a5d8ff"),
        node("fc-end", "ellipse", 10, 540, L.tplEnd, "#ffc9c9"),
        arrow("fc-start", "fc-step", 110, 82, 0, 76),
        arrow("fc-step", "fc-q", 110, 242, 0, 76),
        arrow("fc-q", "fc-yes", 222, 390, 116, 0, L.tplNo),
        arrow("fc-q", "fc-end", 110, 462, 0, 76, L.tplYes),
      ];
    }
    case "mindmap": {
      const out: Skel[] = [{ id: "mm-c", type: "ellipse", x: 300, y: 220, width: 220, height: 100, backgroundColor: "#d0bfff", fillStyle: "solid", strokeColor: "#1e1e1e", label: { text: L.tplIdea, fontSize: 24 } }];
      const spots: [number, number][] = [
        [0, 40],
        [620, 40],
        [0, 420],
        [620, 420],
      ];
      spots.forEach(([x, y], i) => {
        const id = `mm-${i}`;
        out.push({ id, type: "rectangle", x, y, width: 200, height: 80, backgroundColor: STICKY[i], fillStyle: "solid", strokeColor: "#1e1e1e", roundness: { type: 3 }, label: { text: `${L.tplBranch} ${i + 1}`, fontSize: 20 } });
        const sx = x < 300 ? 300 : 520;
        const sy = y < 200 ? 240 : 300;
        const ex = x < 300 ? x + 200 : x;
        const ey = y + 40;
        out.push({ type: "arrow", x: sx, y: sy, width: ex - sx, height: ey - sy, points: [[0, 0], [ex - sx, ey - sy]], start: { id: "mm-c" }, end: { id }, strokeColor: "#1e1e1e", endArrowhead: null });
      });
      return out;
    }
    case "wireframe": {
      const g = "#868e96";
      return [
        { type: "rectangle", x: 0, y: 0, width: 900, height: 600, strokeColor: "#1e1e1e", roundness: { type: 3 } },
        { type: "line", x: 0, y: 40, width: 900, height: 0, points: [[0, 0], [900, 0]], strokeColor: "#1e1e1e" },
        { type: "ellipse", x: 14, y: 14, width: 12, height: 12, strokeColor: g },
        { type: "ellipse", x: 34, y: 14, width: 12, height: 12, strokeColor: g },
        { type: "ellipse", x: 54, y: 14, width: 12, height: 12, strokeColor: g },
        { type: "rectangle", x: 20, y: 60, width: 860, height: 60, strokeColor: g, label: { text: L.tplHeader, fontSize: 20 } },
        { type: "rectangle", x: 20, y: 140, width: 200, height: 440, strokeColor: g, label: { text: L.tplSidebar, fontSize: 20 } },
        { type: "rectangle", x: 240, y: 140, width: 640, height: 240, strokeColor: g, backgroundColor: "#e9ecef", fillStyle: "hachure", label: { text: L.tplHero, fontSize: 22 } },
        { type: "rectangle", x: 240, y: 400, width: 200, height: 180, strokeColor: g, label: { text: L.tplCard, fontSize: 18 } },
        { type: "rectangle", x: 460, y: 400, width: 200, height: 180, strokeColor: g, label: { text: L.tplCard, fontSize: 18 } },
        { type: "rectangle", x: 680, y: 400, width: 200, height: 180, strokeColor: g, label: { text: L.tplCard, fontSize: 18 } },
      ];
    }
    default:
      return [];
  }
}
