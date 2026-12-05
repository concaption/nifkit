// A small sales workbook built in code: formulas, cross-sheet refs, formats, a merged title and a frozen header.
import { partsToSerial } from "./numfmt";
import type { BookData, CellData } from "./types";

export function sampleBook(): BookData {
  const styles = [
    { b: true, fill: "#1F4E79", color: "#FFFFFF", ha: "center" as const, bb: "#1F4E79" }, // 0 header
    { nf: "yyyy-mm-dd" }, // 1 date
    { nf: "$#,##0.00" }, // 2 money
    { nf: "$#,##0.00", b: true, bt: "#1F4E79" }, // 3 total money
    { b: true, bt: "#1F4E79" }, // 4 total label
    { b: true, ha: "center" as const }, // 5 title
    { nf: "0.0%" }, // 6 percent
    { nf: "#,##0", bt: "#1F4E79", b: true }, // 7 total units
  ];
  const regions = ["North", "South", "East", "West"];
  const products = [
    ["Notebook", 4.5],
    ["Pen set", 12],
    ["Desk lamp", 39.9],
    ["Backpack", 54],
    ["Stapler", 8.25],
  ] as const;
  const cells: CellData[] = [];
  ["Date", "Region", "Product", "Units", "Price", "Revenue"].forEach((h, c) => cells.push([0, c, h, null, 0]));
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const n = 24;
  for (let i = 0; i < n; i++) {
    const r = i + 1;
    const [p, price] = products[Math.floor(rnd() * products.length)];
    cells.push([r, 0, partsToSerial(2026, 1 + Math.floor(i / 2), 3 + ((i * 5) % 24)), null, 1]);
    cells.push([r, 1, regions[Math.floor(rnd() * regions.length)], null, -1]);
    cells.push([r, 2, p, null, -1]);
    cells.push([r, 3, 5 + Math.floor(rnd() * 60), null, -1]);
    cells.push([r, 4, price, null, 2]);
    cells.push([r, 5, null, `D${r + 1}*E${r + 1}`, 2]);
  }
  const t = n + 1;
  cells.push([t, 0, "Total", null, 4]);
  for (const c of [1, 2, 4]) cells.push([t, c, null, null, 4]);
  cells.push([t, 3, null, `SUM(D2:D${n + 1})`, 7]);
  cells.push([t, 5, null, `SUM(F2:F${n + 1})`, 3]);

  const sum: CellData[] = [];
  sum.push([0, 0, "Sales by region", null, 5]);
  ["Region", "Revenue", "Share", "Orders", "Status"].forEach((h, c) => sum.push([2, c, h, null, 0]));
  regions.forEach((reg, i) => {
    const r = 3 + i;
    const R = r + 1;
    sum.push([r, 0, reg, null, -1]);
    sum.push([r, 1, null, `SUMIF(Sales!B2:B${n + 1},A${R},Sales!F2:F${n + 1})`, 2]);
    sum.push([r, 2, null, `IFERROR(B${R}/Sales!F${n + 2},0)`, 6]);
    sum.push([r, 3, null, `COUNTIF(Sales!B2:B${n + 1},A${R})`, -1]);
    sum.push([r, 4, null, `IF(B${R}>=AVERAGE(B$4:B$7),"Above average","Below average")`, -1]);
  });
  sum.push([8, 0, "Best region", null, 4]);
  sum.push([8, 1, null, "INDEX(A4:A7,MATCH(MAX(B4:B7),B4:B7,0))", 4]);
  sum.push([9, 0, "Lamp price", null, -1]);
  sum.push([9, 1, null, `XLOOKUP("Desk lamp",Sales!C2:C${n + 1},Sales!E2:E${n + 1},"none")`, 2]);
  sum.push([10, 0, "Report date", null, -1]);
  sum.push([10, 1, null, 'TEXT(TODAY(),"mmm d, yyyy")', -1]);
  return {
    styles,
    sheets: [
      { name: "Sales", cells, colW: [[0, 110], [2, 120], [5, 120]], rowH: [], merges: [], freezeR: 1, freezeC: 0 },
      { name: "Summary", cells: sum, colW: [[0, 130], [1, 130], [4, 140]], rowH: [[0, 32]], merges: [{ r1: 0, c1: 0, r2: 0, c2: 4 }], freezeR: 0, freezeC: 0 },
    ],
  };
}
