// Small sample files drawn locally, so a first-time visitor can see a file tool work without
// picking a file. Nothing is fetched.

/** A 320x200 PNG with a gradient and a label: real magic bytes, chunks and compressed data. */
export async function samplePng(name = "sample.png"): Promise<File> {
  const cv = document.createElement("canvas");
  cv.width = 320;
  cv.height = 200;
  const g = cv.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 320, 200);
  grad.addColorStop(0, "#2f6fb3");
  grad.addColorStop(1, "#f7b267");
  g.fillStyle = grad;
  g.fillRect(0, 0, 320, 200);
  g.fillStyle = "#ffffff";
  g.font = "bold 28px sans-serif";
  g.fillText("Nifkit sample", 60, 110);
  const blob = await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/png"));
  return new File([blob], name, { type: "image/png", lastModified: Date.now() });
}

/** A 1024x1024 app-icon style PNG (transparent corners, gradient, simple glyph). */
export async function sampleIcon(name = "sample-icon.png"): Promise<File> {
  const s = 1024;
  const cv = document.createElement("canvas");
  cv.width = cv.height = s;
  const g = cv.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, s, s);
  grad.addColorStop(0, "#7c3aed");
  grad.addColorStop(1, "#f97316");
  g.fillStyle = grad;
  g.beginPath();
  g.roundRect(64, 64, s - 128, s - 128, 200);
  g.fill();
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.moveTo(560, 220);
  g.lineTo(330, 560);
  g.lineTo(500, 560);
  g.lineTo(460, 804);
  g.lineTo(700, 440);
  g.lineTo(530, 440);
  g.closePath();
  g.fill();
  const blob = await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/png"));
  return new File([blob], name, { type: "image/png", lastModified: Date.now() });
}
