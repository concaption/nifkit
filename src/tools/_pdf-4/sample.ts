// Sample PDFs for the pdf-4 pack, generated with pdf-lib on demand.
import { loadPdfLib } from "../pdf";

const file = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: "application/pdf" });

export async function formSample(): Promise<File[]> {
  const L = await loadPdfLib();
  const doc = await L.PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  const bold = await doc.embedFont(L.StandardFonts.HelveticaBold);
  const form = doc.getForm();
  page.drawText("Membership Application", { x: 50, y: 780, size: 20, font: bold });
  const label = (s: string, y: number) => page.drawText(s, { x: 50, y, size: 11, font });
  label("Full name", 730);
  form.createTextField("full_name").addToPage(page, { x: 160, y: 722, width: 300, height: 22 });
  label("Email", 690);
  form.createTextField("email").addToPage(page, { x: 160, y: 682, width: 300, height: 22 });
  label("Plan", 650);
  const plan = form.createDropdown("plan");
  plan.addOptions(["Basic", "Plus", "Family"]);
  plan.addToPage(page, { x: 160, y: 642, width: 150, height: 22 });
  label("Contact by", 610);
  const radio = form.createRadioGroup("contact");
  radio.addOptionToPage("Email", page, { x: 160, y: 606, width: 14, height: 14 });
  page.drawText("Email", { x: 180, y: 609, size: 10, font });
  radio.addOptionToPage("Phone", page, { x: 240, y: 606, width: 14, height: 14 });
  page.drawText("Phone", { x: 260, y: 609, size: 10, font });
  label("Notes", 570);
  const notes = form.createTextField("notes");
  notes.enableMultiline();
  notes.addToPage(page, { x: 160, y: 500, width: 300, height: 80 });
  form.createCheckBox("agree_terms").addToPage(page, { x: 50, y: 460, width: 14, height: 14 });
  page.drawText("I agree to the membership terms", { x: 72, y: 463, size: 10, font });
  return [file(await doc.save(), "membership-form.pdf")];
}

export async function plainSample(): Promise<File[]> {
  const L = await loadPdfLib();
  const doc = await L.PDFDocument.create();
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  for (let i = 1; i <= 4; i++) {
    const page = doc.addPage(i === 3 ? [842, 595] : [595, 842]);
    page.drawText(`Page ${i}`, { x: 50, y: page.getHeight() - 80, size: 28, font });
  }
  return [file(await doc.save(), "four-pages.pdf")];
}

export async function redactionSample(): Promise<File[]> {
  const L = await loadPdfLib();
  const doc = await L.PDFDocument.create();
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const lines = ["CONFIDENTIAL SETTLEMENT SUMMARY", "", "Claimant: Jane Example", "Account number: 4111 2222 3333 4444", "Settlement amount: $48,500", "Contact: jane.example@mail.test", "", "This summary is shared with the review board only."];
  lines.forEach((s, i) => page.drawText(s, { x: 60, y: 760 - i * 24, size: i === 0 ? 16 : 12, font }));
  // "Redacted" by drawing black boxes on top: the text is still in the file.
  page.drawRectangle({ x: 158, y: 685, width: 150, height: 16, color: L.rgb(0, 0, 0) });
  page.drawRectangle({ x: 168, y: 661, width: 75, height: 16, color: L.rgb(0, 0, 0) });
  // White text: invisible on the page but still searchable.
  page.drawText("Internal note: approved by M. Smith", { x: 60, y: 560, size: 11, font, color: L.rgb(1, 1, 1) });
  return [file(await doc.save(), "badly-redacted.pdf")];
}
