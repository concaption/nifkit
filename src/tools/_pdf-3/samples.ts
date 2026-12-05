// Sample PDFs made in the browser for the pdf-3 tools. Nothing is fetched.
import { loadPdfLib } from "../pdf";

const TX: [string, string, string, string][] = [
  ["01 Nov 2026", "Opening balance", "", ""],
  ["02 Nov 2026", "Salary - Acme Studio", "", "4,250.00"],
  ["03 Nov 2026", "Rent - Garden Court Apartments", "1,200.00", ""],
  ["04 Nov 2026", "Card payment - City Grocers", "86.40", ""],
  ["05 Nov 2026", "Electricity bill - Northern Power reference 4471-2209 November", "64.15", ""],
  ["07 Nov 2026", "Transfer from savings", "", "500.00"],
  ["08 Nov 2026", "Card payment - Metro Rail pass", "45.00", ""],
  ["10 Nov 2026", "Internet - FibreNet", "39.99", ""],
  ["11 Nov 2026", "Card payment - Bookshop", "23.50", ""],
  ["12 Nov 2026", "Refund - Online store order 88213", "", "19.99"],
  ["14 Nov 2026", "Mobile top-up", "15.00", ""],
  ["15 Nov 2026", "Card payment - Pharmacy", "12.80", ""],
  ["17 Nov 2026", "Insurance - HomeSure monthly premium", "42.00", ""],
  ["18 Nov 2026", "Cash withdrawal - ATM Main Street", "100.00", ""],
  ["20 Nov 2026", "Card payment - Cinema", "18.00", ""],
  ["21 Nov 2026", "Freelance payment - Blue Owl Design", "", "650.00"],
  ["23 Nov 2026", "Card payment - City Grocers", "92.15", ""],
  ["24 Nov 2026", "Gym membership", "29.00", ""],
  ["26 Nov 2026", "Water bill - City Water", "21.30", ""],
  ["27 Nov 2026", "Card payment - Restaurant Olive", "54.60", ""],
  ["28 Nov 2026", "Transfer to savings", "300.00", ""],
  ["29 Nov 2026", "Card payment - Hardware store", "33.25", ""],
  ["30 Nov 2026", "Interest", "", "1.82"],
];

/** A two-page bank statement: account header, transactions table (wrapped row, right-aligned amounts), page footers. */
export async function sampleStatement(): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle("Account statement November 2026");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28,
    H = 841.89,
    M = 50;
  const ink = rgb(0.12, 0.14, 0.2),
    muted = rgb(0.42, 0.45, 0.52),
    accent = rgb(0.11, 0.37, 0.62);
  const cols = { date: M, desc: M + 82, debit: W - M - 150, credit: W - M - 78, balance: W - M };
  const right = (p: ReturnType<typeof doc.addPage>, s: string, x: number, y: number, f = font) => p.drawText(s, { x: x - f.widthOfTextAtSize(s, 9.5), y, size: 9.5, font: f, color: ink });
  const fmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = (s: string) => (s ? Number(s.replace(/,/g, "")) : 0);
  const perPage = 14;
  const pages = Math.ceil(TX.length / perPage);
  let balance = 2318.64;
  for (let pi = 0; pi < pages; pi++) {
    const p = doc.addPage([W, H]);
    p.drawText("Northbridge Bank", { x: M, y: H - 58, size: 16, font: bold, color: accent });
    p.drawText("Account statement", { x: W - M - bold.widthOfTextAtSize("Account statement", 12), y: H - 56, size: 12, font: bold, color: ink });
    let y = H - 92;
    if (pi === 0) {
      for (const [k, v] of [["Account holder", "Jane Doe"], ["Account number", "0012 4471 8820"], ["Period", "1 - 30 November 2026"], ["Currency", "USD"]]) {
        p.drawText(k, { x: M, y, size: 9.5, font, color: muted });
        p.drawText(v, { x: M + 110, y, size: 9.5, font: bold, color: ink });
        y -= 15;
      }
      y -= 14;
    }
    p.drawRectangle({ x: M - 6, y: y - 6, width: W - 2 * M + 12, height: 20, color: rgb(0.93, 0.95, 0.98) });
    p.drawText("Date", { x: cols.date, y, size: 9.5, font: bold, color: ink });
    p.drawText("Description", { x: cols.desc, y, size: 9.5, font: bold, color: ink });
    right(p, "Debit", cols.debit, y, bold);
    right(p, "Credit", cols.credit, y, bold);
    right(p, "Balance", cols.balance, y, bold);
    y -= 22;
    for (const [date, desc, debit, credit] of TX.slice(pi * perPage, (pi + 1) * perPage)) {
      balance += num(credit) - num(debit);
      p.drawText(date, { x: cols.date, y, size: 9.5, font, color: ink });
      // Long descriptions wrap onto a second line in the description column only.
      const words = desc.split(" ");
      const lines: string[] = [];
      let line = "";
      for (const w of words) {
        const next = line ? `${line} ${w}` : w;
        if (font.widthOfTextAtSize(next, 9.5) > cols.debit - cols.desc - 70 && line) lines.push(line), (line = w);
        else line = next;
      }
      lines.push(line);
      lines.forEach((l, k) => p.drawText(l, { x: cols.desc, y: y - k * 12, size: 9.5, font, color: ink }));
      if (debit) right(p, debit, cols.debit, y);
      if (credit) right(p, credit, cols.credit, y);
      right(p, fmt(balance), cols.balance, y);
      y -= 12 * (lines.length - 1) + 19;
    }
    if (pi === pages - 1) {
      y -= 8;
      p.drawText("Closing balance", { x: cols.desc, y, size: 10, font: bold, color: ink });
      right(p, fmt(balance), cols.balance, y, bold);
    }
    const foot = `Page ${pi + 1} of ${pages}`;
    p.drawText(foot, { x: (W - font.widthOfTextAtSize(foot, 8)) / 2, y: 30, size: 8, font, color: muted });
    p.drawText("Northbridge Bank - statement generated as an example", { x: M, y: 44, size: 7.5, font, color: muted });
  }
  const bytes = await doc.save();
  return new File([bytes as BlobPart], "bank-statement-november-2026.pdf", { type: "application/pdf" });
}
