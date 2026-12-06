// Print a standalone HTML document without the site chrome: a hidden iframe, print, then remove it.
export function printHtml(doc: string): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  const w = frame.contentWindow;
  if (!w) return frame.remove();
  w.document.open();
  w.document.write(doc);
  w.document.close();
  const done = () => setTimeout(() => frame.remove(), 1000);
  w.addEventListener("afterprint", done);
  setTimeout(() => {
    w.focus();
    w.print();
    // Safari and some Chromium builds never fire afterprint inside iframes.
    setTimeout(done, 60_000);
  }, 50);
}

/** True when the key event comes from a field where typing should not trigger shortcuts. */
export function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}
