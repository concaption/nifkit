// A small EPUB 3 made in code (original text, no rights issues) for "Try a sample" and the tests. It exercises
// the parts that matter: cover image, nav + NCX contents, CSS text-indent, emphasis, a list, a quote, a table,
// a footnote link, a rule and an inline figure.
import type JSZip from "jszip";

const P = (s: string) => `<p>${s}</p>`;
const doc = (title: string, body: string) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en"><head><title>${title}</title><link rel="stylesheet" type="text/css" href="../css/book.css"/></head><body>${body}</body></html>`;

const CH1 = [
  "Every lighthouse begins as an argument with the sea. Someone notices that ships keep breaking on the same reef, and someone else decides that a light, placed high enough and kept burning long enough, will win that argument night after night.",
  "The first lights were simply fires on hills. They were cheap and they were bright, but they were also <em>unreliable</em>: rain put them out, wind blew them sideways, and a keeper who fell asleep could undo a whole year of good work.",
  "By the time towers of stone replaced the hill fires, the job had changed. A keeper now trimmed wicks, polished brass and, above all, <strong>kept time</strong>. A light that flashed at the wrong rhythm was almost as dangerous as no light at all, because sailors read the pattern to know which coast they were looking at.",
];
const CH2 = [
  "A lens is a way of refusing to waste light. Instead of letting a flame glow in every direction, the prisms of a lighthouse lens bend it into a few narrow beams that reach far across the water.",
  "The keeper's log recorded what mattered each night:",
];

export async function makeSampleEpub(Zip: typeof JSZip, coverPng?: Uint8Array): Promise<Uint8Array> {
  const z = new Zip();
  z.file("mimetype", "application/epub+zip", { compression: "STORE" });
  z.file(
    "META-INF/container.xml",
    `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  );
  const hasCover = !!coverPng;
  z.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:5b0c3c1e-nifkit-sample</dc:identifier>
<dc:title>Keepers of the Light</dc:title><dc:creator>Nifkit Sample Press</dc:creator><dc:language>en</dc:language>
${hasCover ? '<meta name="cover" content="cover-img"/>' : ""}
</metadata>
<manifest>
<item id="nav" href="text/nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="css/book.css" media-type="text/css"/>
${hasCover ? '<item id="cover-img" href="images/cover.png" media-type="image/png" properties="cover-image"/><item id="cover" href="text/cover.xhtml" media-type="application/xhtml+xml"/>' : ""}
<item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
<item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
<item id="notes" href="text/notes.xhtml" media-type="application/xhtml+xml"/>
</manifest>
<spine toc="ncx">${hasCover ? '<itemref idref="cover"/>' : ""}<itemref idref="c1"/><itemref idref="c2"/><itemref idref="notes"/></spine>
</package>`,
  );
  z.file("OEBPS/css/book.css", `p { margin: 0; text-indent: 1.4em; } h1 { text-align: center; margin: 2em 0 1em; } .first { text-indent: 0; } .center { text-align: center; } blockquote { font-style: italic; } td, th { padding: 0 1em; }`);
  if (coverPng) {
    z.file("OEBPS/images/cover.png", coverPng);
    z.file("OEBPS/text/cover.xhtml", doc("Cover", `<div class="center"><img src="../images/cover.png" alt="Cover"/></div>`));
  }
  z.file(
    "OEBPS/text/nav.xhtml",
    doc("Contents", `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol><li><a href="ch1.xhtml">1. Fire on the Hill</a><ol><li><a href="ch1.xhtml#keepers">The Keepers</a></li></ol></li><li><a href="ch2.xhtml">2. Bending Light</a></li><li><a href="notes.xhtml">Notes</a></li></ol></nav>`),
  );
  z.file(
    "OEBPS/toc.ncx",
    `<?xml version="1.0" encoding="UTF-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap><navPoint id="n1"><navLabel><text>1. Fire on the Hill</text></navLabel><content src="text/ch1.xhtml"/></navPoint><navPoint id="n2"><navLabel><text>2. Bending Light</text></navLabel><content src="text/ch2.xhtml"/></navPoint></navMap></ncx>`,
  );
  const repeat = (ps: string[], n: number) => Array.from({ length: n }, () => ps).flat();
  z.file(
    "OEBPS/text/ch1.xhtml",
    doc(
      "Fire on the Hill",
      `<h1>1. Fire on the Hill</h1><p class="first">${CH1[0]}</p>${CH1.slice(1).map(P).join("")}<h2 id="keepers">The Keepers</h2>${repeat(CH1, 3).map(P).join("")}<blockquote><p>A good light is one nobody talks about.</p></blockquote>${P(`Most keepers never wrote memoirs, which is why their logs matter so much.<a href="notes.xhtml#n1"><sup>1</sup></a>`)}`,
    ),
  );
  z.file(
    "OEBPS/text/ch2.xhtml",
    doc(
      "Bending Light",
      `<h1>2. Bending Light</h1><p class="first">${CH2[0]}</p>${P(CH2[1])}<ul><li>the time the lamp was lit and put out</li><li>the weather, every four hours</li><li>ships seen, and any in trouble</li></ul><table><tr><th>Order</th><th>Focal length</th><th>Typical use</th></tr><tr><td>First</td><td>920 mm</td><td>Major coastal lights</td></tr><tr><td>Fourth</td><td>250 mm</td><td>Harbours and bays</td></tr><tr><td>Sixth</td><td>150 mm</td><td>Piers and channels</td></tr></table><hr/>${repeat(CH2.slice(0, 1).concat(CH1.slice(1)), 4).map(P).join("")}${coverPng ? `<div class="center"><img src="../images/cover.png" alt="Figure" style="width:40%"/></div>` : ""}<p class="center"><em>The end of the sample.</em></p>`,
    ),
  );
  z.file("OEBPS/text/notes.xhtml", doc("Notes", `<h1>Notes</h1><p id="n1" class="first">1. Logs were usually kept in ink, one page per day, and inspected by a district superintendent.</p>`));
  return z.generateAsync({ type: "uint8array", mimeType: "application/epub+zip" });
}
