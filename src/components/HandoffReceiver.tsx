"use client";
// On a tool page opened from the home page's "paste or drop anything" panel, or from the Nifkit browser
// extension (#nk=<token>): fill the tool's own file input (as if the user picked the file) or its main text
// box with what was handed over.
import { useEffect, useRef, useState } from "react";
import { accepts, extensionHandoffRequest, takeExtensionHandoff, takeHandoff } from "@/lib/handoff";

const setNative = (el: HTMLTextAreaElement | HTMLInputElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};

function fileTarget(panel: Element, files: File[]) {
  const inputs = [...panel.querySelectorAll<HTMLInputElement>('input[type="file"]')].filter((i) => !i.disabled && !i.hasAttribute("webkitdirectory"));
  return inputs.find((i) => files.every((f) => accepts(i.accept ?? "", f)));
}
function textTarget(panel: Element) {
  return (
    panel.querySelector<HTMLTextAreaElement>("textarea:not([readonly]):not([disabled])") ??
    panel.querySelector<HTMLElement>('[contenteditable="true"]') ??
    panel.querySelector<HTMLInputElement>('input:not([type]):not([readonly]), input[type="text"]:not([readonly]), input[type="url"]:not([readonly]), input[type="search"]:not([readonly])')
  );
}

function fillText(el: HTMLElement, text: string) {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) setNative(el, text);
  else {
    el.focus();
    document.execCommand("selectAll");
    document.execCommand("insertText", false, text);
  }
}
const currentText = (el: HTMLElement) => (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement ? el.value : el.innerText);

export default function HandoffReceiver({ slug }: { slug: string }) {
  // Taken once per mount; the ref keeps it across React's development double-run of effects.
  const got = useRef<ReturnType<typeof takeHandoff> | undefined>(undefined);
  const [fromExt, setFromExt] = useState<ReturnType<typeof takeHandoff>>(null);
  useEffect(() => {
    const req = extensionHandoffRequest();
    if (!req) return;
    let live = true;
    takeExtensionHandoff(slug, req).then((p) => live && p && setFromExt(p));
    return () => {
      live = false;
    };
  }, [slug]);
  useEffect(() => {
    if (got.current === undefined) got.current = takeHandoff(slug);
    if (fromExt) got.current = fromExt;
    const p = got.current;
    const panel = document.querySelector("[data-tool-panel]");
    if (!p || !panel) return;
    let done = false;
    let timer = 0;
    const tryFill = () => {
      if (done || timer) return;
      const files = p.files;
      const target = files?.length ? fileTarget(panel, files) : textTarget(panel);
      if (!target) return;
      // Let the tool finish mounting (its own effects may set a starting value) before filling.
      timer = window.setTimeout(() => {
        timer = 0;
        if (done || !target.isConnected) return;
        done = true;
        got.current = null;
        mo.disconnect();
        if (files?.length && target instanceof HTMLInputElement) {
          const dt = new DataTransfer();
          for (const f of target.multiple ? files : files.slice(0, 1)) dt.items.add(f);
          target.files = dt.files;
          target.dispatchEvent(new Event("change", { bubbles: true }));
        } else if (p.text != null) {
          fillText(target, p.text);
          // A late effect can reset the box once; put the text back.
          window.setTimeout(() => target.isConnected && currentText(target).trim() !== p.text!.trim() && fillText(target, p.text!), 400);
          target.focus({ preventScroll: true });
        }
      }, 150);
    };
    const mo = new MutationObserver(tryFill);
    mo.observe(panel, { childList: true, subtree: true });
    tryFill();
    const stop = window.setTimeout(() => mo.disconnect(), 15000);
    return () => {
      mo.disconnect();
      clearTimeout(stop);
      clearTimeout(timer);
    };
  }, [slug, fromExt]);
  return null;
}
