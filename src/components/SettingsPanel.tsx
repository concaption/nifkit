"use client";
// The Settings page body: appearance, history switches and the data Nifkit keeps in this browser.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Check, Trash2 } from "@/components/icons";
import { Segmented } from "@/components/ui/Segmented";
import { Switch } from "@/components/ui/Switch";
import { setSoundOn, useSoundOn } from "@/lib/ui-sound";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { applyPalette, FontChips, StyleGrid } from "@/components/ThemePicker";
import { applyFont, applyStyle, readFont, readStyle, type FontId, type StyleId } from "@/lib/styles";
import { readRecentTools } from "@/lib/palette";
import { LOCALES, type Locale } from "@/lib/i18n";
import { DEFAULT_PALETTE, PALETTES, type PaletteId } from "@/lib/palettes";
import { KEYS, setPref, usePrefs } from "@/lib/prefs";
import { useFavourites } from "@/lib/favourites";
import { clearCopies, clearRecentFiles, fmtBytes, useRecentFiles } from "@/lib/recent-files";
import { cn } from "@/lib/utils";
import { eraseAllLocalData } from "@/lib/erase";
import StartSettings from "@/components/StartSettings";
import { ANALYTICS_KEY, setAnalytics } from "@/lib/analytics";
import { disableOffline, enableOffline, useOfflineManifest, useOfflineMode } from "@/lib/offline";
import { applyNamePattern, storeDialogStrings, type FileNamePattern, type SaveDialogStrings } from "@/lib/save-file";
import { VaultManager } from "@/tools/kit-vault";

type Ui = Record<string, string>;
type Theme = "system" | "light" | "dark";

function Row({ id, title, desc, children }: { id: string; title: string; desc: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
      <div className="min-w-0 max-w-xl">
        <h3 id={id} className="text-[15px] font-semibold text-text-primary">
          {title}
        </h3>
        <p className="mt-1 text-[13px] leading-6 text-text-secondary">{desc}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{children}</div>
    </div>
  );
}
function Group({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 pt-8">
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-tertiary">{title}</h2>
      <div className="divide-y divide-border rounded-2xl border border-border bg-surface-card px-5 shadow-xs">{children}</div>
    </section>
  );
}

/** A button that shows "Cleared" for a moment after it runs. */
function ClearButton({ label, done, disabled, onClear }: { label: string; done: string; disabled?: boolean; onClear: () => unknown }) {
  const [ok, setOk] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      className="gap-1.5"
      disabled={disabled || ok}
      onClick={async () => {
        await onClear();
        setOk(true);
        setTimeout(() => setOk(false), 1600);
      }}
    >
      {ok ? <Check size={14} aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
      {ok ? done : label}
    </Button>
  );
}

type UsageDetails = { indexedDB?: number; caches?: number; serviceWorkerRegistrations?: number };
/** The browser's own per-area byte counts (Chromium), or null. Cheap: nothing is read into memory. */
async function usageDetails(): Promise<UsageDetails | null> {
  try {
    const e = (await navigator.storage?.estimate?.()) as (StorageEstimate & { usageDetails?: UsageDetails }) | undefined;
    return e?.usageDetails ?? null;
  } catch {
    return null;
  }
}

async function cacheBytes(): Promise<number> {
  if (!("caches" in window)) return 0;
  const d = await usageDetails();
  if (d && typeof d.caches === "number") return d.caches + (d.serviceWorkerRegistrations ?? 0);
  let n = 0;
  for (const k of await caches.keys()) {
    const c = await caches.open(k);
    for (const req of await c.keys()) {
      const r = await c.match(req);
      const len = Number(r?.headers.get("content-length") || 0);
      n += len || (r ? (await r.clone().blob()).size : 0);
    }
  }
  return n;
}

/** Offline mode: download every tool so all of them work without a connection (see public/sw.js). */
function OfflineMode({ ui, locale, onChange }: { ui: Ui; locale: Locale; onChange: () => void }) {
  const st = useOfflineMode();
  const man = useOfflineManifest();
  const [video, setVideo] = useState(false);
  const enabled = !!st && st.enabled;
  const busy = !!st && st.busy;
  useEffect(() => {
    if (st) setVideo(st.video);
  }, [st]);
  useEffect(() => {
    if (st && !st.busy) onChange();
  }, [st, onChange]);
  const size = (n?: number) => (n ? fmtBytes(n, locale) : "...");
  const pct = st && st.total ? Math.floor((st.done / st.total) * 100) : 0;
  let status: ReactNode = null;
  if (st === false) status = ui.offlineNoWorker;
  else if (busy)
    status = (
      <span className="mt-2 block">
        <span className="block text-text-primary">{ui.offlineDownloading.replace("{pct}", String(pct))}</span>
        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-section">
          <span className="block h-full rounded-full bg-brand-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </span>
      </span>
    );
  else if (st && st.error) status = <span className="mt-1 block text-semantic-error">{ui.offlineFailed}</span>;
  else if (enabled)
    status = (
      <span className="mt-1 flex items-center gap-1 text-semantic-success">
        <Check size={14} aria-hidden="true" />
        {ui.offlineReady}
      </span>
    );
  return (
    <>
      <Row
        id="s-offline-mode"
        title={ui.setOfflineMode}
        desc={
          <>
            {ui.setOfflineModeDesc.replace("{size}", size(man?.bytes))}
            {status}
          </>
        }
      >
        {enabled && !busy && !st?.error ? (
          <Button variant="secondary" size="sm" onClick={() => disableOffline()}>
            {ui.offlineTurnOff}
          </Button>
        ) : (
          <Button variant="primary" size="sm" isLoading={busy} disabled={st === false || busy} onClick={() => enableOffline(locale, video)}>
            {st && st.error ? ui.offlineRetry : ui.offlineDownload}
          </Button>
        )}
      </Row>
      <Row id="s-offline-video" title={ui.setOfflineVideo} desc={ui.setOfflineVideoDesc.replace("{size}", size(man?.videoBytes))}>
        <Switch
          checked={video}
          disabled={st === false || busy}
          onChange={(v) => {
            setVideo(v);
            if (enabled && v) enableOffline(locale, true);
          }}
          aria-label={ui.setOfflineVideo}
        />
      </Row>
    </>
  );
}

/** Every bring-your-own-key secret in the key vault (src/lib/key-vault.ts): list, remove one or all, lock, import. */
function ApiKeysRow({ ui }: { ui: Ui }) {
  return (
    <div className="space-y-3 py-5">
      <div className="max-w-xl">
        <h3 id="s-keys" className="text-[15px] font-semibold text-text-primary">
          {ui.setApiKeys}
        </h3>
        <p className="mt-1 text-[13px] leading-6 text-text-secondary">{ui.setApiKeysDesc}</p>
      </div>
      <VaultManager />
    </div>
  );
}

/** Usage analytics opt-out (lib/analytics.ts). Saved per browser; Do Not Track / GPC turn it off regardless. */
function AnalyticsRow({ ui, onOff }: { ui: Ui; onOff: (v: boolean) => ReactNode }) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    try {
      setOn(localStorage.getItem(ANALYTICS_KEY) !== "off");
    } catch {}
  }, []);
  return (
    <Row id="s-analytics" title={ui.setAnalytics} desc={ui.setAnalyticsDesc}>
      {onOff(on)}
      <Switch
        checked={on}
        onChange={(v) => {
          setOn(v);
          setAnalytics(v);
        }}
        aria-label={ui.setAnalytics}
      />
    </Row>
  );
}

export default function SettingsPanel({ ui, clearLabel, locale, paletteNames }: { ui: Ui; clearLabel: string; locale: Locale; paletteNames: Record<string, string> }) {
  const prefs = usePrefs();
  const { favs } = useFavourites();
  const files = useRecentFiles();
  const router = useRouter();
  const path = usePathname() || "/";
  const [theme, setTheme] = useState<Theme>("system");
  const [palette, setPalette] = useState<PaletteId>(DEFAULT_PALETTE);
  const [look, setLook] = useState<{ style: StyleId; font: FontId }>({ style: "default", font: "auto" });
  const [toolCount, setToolCount] = useState(0);
  const [stored, setStored] = useState<number | null>(null);
  const [offline, setOffline] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [erased, setErased] = useState(false);
  // Example date for the file name row; set after mount so the prerendered page and the browser agree.
  const [today, setToday] = useState("YYYY-MM-DD");

  const measure = useCallback(async () => {
    let ls = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!;
        ls += (k.length + (localStorage.getItem(k)?.length ?? 0)) * 2;
      }
    } catch {}
    // IndexedDB holds saved copies, editor documents, the Start page photo, focus history and the key vault.
    // Where the browser reports it, count all of it; elsewhere count the saved copies we know the size of.
    const copies = files.filter((f) => f.stored).reduce((n, f) => n + f.size, 0);
    const d = await usageDetails();
    setStored(ls + (d && typeof d.indexedDB === "number" ? Math.max(d.indexedDB, copies) : copies));
    setOffline(await cacheBytes().catch(() => 0));
  }, [files]);

  useEffect(() => {
    try {
      const t = localStorage.getItem(KEYS.theme);
      setTheme(t === "dark" || t === "light" ? t : "system");
      setPalette((localStorage.getItem(KEYS.palette) as PaletteId) || DEFAULT_PALETTE);
      setLook({ style: readStyle(), font: readFont() });
    } catch {}
    setToolCount(readRecentTools().length);
    // The download rename prompt runs outside this page, so it reads its strings (in this language) from storage.
    storeDialogStrings((ui as unknown as Record<string, SaveDialogStrings>).saveDialog);
    setToday(applyNamePattern("x.pdf", "date").slice(2, -4));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    measure();
  }, [measure, favs, prefs]);

  const pickTheme = (t: Theme) => {
    setTheme(t);
    try {
      if (t === "system") localStorage.removeItem(KEYS.theme);
      else localStorage.setItem(KEYS.theme, t);
    } catch {}
    const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  };

  const sound = useSoundOn();
  const onOff = (v: boolean) => <span className="text-[13px] text-text-secondary">{v ? ui.on : ui.off}</span>;
  const copies = files.filter((f) => f.stored);

  async function eraseAll() {
    await eraseAllLocalData();
    setErased(true);
    setConfirm(false);
    // Reload so every part of the page forgets what it had in memory.
    setTimeout(() => location.reload(), 900);
  }

  return (
    <div className="pb-8">
      <Group title={ui.setAppearance}>
        <Row id="s-theme" title={ui.setTheme} desc={ui.setThemeDesc}>
          <Segmented
            value={theme}
            onChange={pickTheme}
            label={ui.setTheme}
            options={[
              { value: "system", label: ui.themeSystem },
              { value: "light", label: ui.themeLight },
              { value: "dark", label: ui.themeDark },
            ]}
          />
        </Row>
        <Row id="s-style" title={ui.setStyle} desc={ui.setStyleDesc}>
          <div className="w-full sm:w-[320px]">
            <StyleGrid label={ui.setStyle} names={(ui as unknown as Record<string, Record<string, string>>).styles} value={look.style} onPick={(id) => (setLook((l) => ({ ...l, style: id })), applyStyle(id))} showLabel={false} />
          </div>
        </Row>
        <Row id="s-font" title={ui.setFont} desc={ui.setFontDesc}>
          <FontChips labelledBy="s-font" names={(ui as unknown as Record<string, Record<string, string>>).fonts} value={look.font} onPick={(id) => (setLook((l) => ({ ...l, font: id })), applyFont(id))} />
        </Row>
        <Row id="s-palette" title={ui.setPalette} desc={ui.setPaletteDesc}>
          <div role="radiogroup" aria-labelledby="s-palette" className="flex max-w-[200px] flex-wrap gap-1.5 sm:justify-end">
            {PALETTES.map((p) => {
              const on = p.id === palette;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={paletteNames[p.id] ?? p.id}
                  title={paletteNames[p.id] ?? p.id}
                  onClick={() => {
                    setPalette(p.id);
                    applyPalette(p.id);
                  }}
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-full text-white shadow-[inset_0_0_0_1px_rgb(127_127_127/0.35)] ring-offset-2 ring-offset-surface-card transition-shadow focus-visible:shadow-focus focus-visible:outline-none",
                    on ? "ring-2 ring-text-primary" : "hover:ring-2 hover:ring-border-hover",
                  )}
                  style={{ background: p.swatch }}
                >
                  {on && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </Row>
        <Row id="s-sound" title={ui.setSound} desc={ui.setSoundDesc}>
          {onOff(sound)}
          <Switch checked={sound} onChange={setSoundOn} aria-label={ui.setSound} />
        </Row>
        <Row id="s-lang" title={ui.language} desc={ui.setLanguageDesc}>
          {/* Same width as the Start page selects in this card (StartSettings), so the column lines up. */}
          <div className="w-full sm:w-[220px]">
            <Select
              size="sm"
              className="w-full"
              containerClassName="block w-full"
              aria-label={ui.language}
              value={locale}
              options={LOCALES.map((l) => ({ value: l.code, label: l.name }))}
              onChange={(code) => router.push(`/${code}/${path.split("/").slice(2).join("/")}`)}
            />
          </div>
        </Row>
      </Group>

      <Group id="s-start" title={ui.startGroup}>
        <StartSettings ui={ui} locale={locale} Row={Row} />
      </Group>

      <Group title={ui.setHistory}>
        <Row id="s-tools" title={ui.setRecentTools} desc={ui.setRecentToolsDesc}>
          {onOff(prefs.recentTools)}
          <Switch checked={prefs.recentTools} onChange={(v) => setPref("recentTools", v)} aria-label={ui.setRecentTools} />
          <ClearButton
            label={clearLabel}
            done={ui.cleared}
            disabled={toolCount === 0}
            onClear={() => {
              try {
                localStorage.removeItem(KEYS.recentTools);
              } catch {}
              setToolCount(0);
            }}
          />
        </Row>
        <Row id="s-favs" title={ui.favourites} desc={ui.setFavouritesDesc.replace("{count}", String(favs.length))}>
          <ClearButton
            label={clearLabel}
            done={ui.cleared}
            disabled={favs.length === 0}
            onClear={() => {
              try {
                localStorage.removeItem(KEYS.favourites);
              } catch {}
              window.dispatchEvent(new Event("toolkit:favs"));
            }}
          />
        </Row>
        <Row id="s-files" title={ui.setRecentFiles} desc={ui.setRecentFilesDesc}>
          {onOff(prefs.recentFiles)}
          <Switch
            checked={prefs.recentFiles}
            onChange={(v) => {
              setPref("recentFiles", v);
              if (!v) {
                setPref("keepCopies", false);
                setPref("restoreInputs", false);
              }
            }}
            aria-label={ui.setRecentFiles}
          />
          <ClearButton label={clearLabel} done={ui.cleared} disabled={files.length === 0} onClear={clearRecentFiles} />
        </Row>
        <Row
          id="s-copies"
          title={ui.setKeepCopies}
          desc={
            <>
              {ui.setKeepCopiesDesc}
              {copies.length > 0 && <> {ui.setCopiesUsed.replace("{count}", String(copies.length)).replace("{size}", fmtBytes(copies.reduce((n, f) => n + f.size, 0), locale))}</>}
            </>
          }
        >
          {onOff(prefs.keepCopies)}
          <Switch
            checked={prefs.keepCopies}
            disabled={!prefs.recentFiles}
            onChange={(v) => {
              setPref("keepCopies", v);
              if (!v) {
                setPref("restoreInputs", false);
                clearCopies();
              }
            }}
            aria-label={ui.setKeepCopies}
          />
        </Row>
      </Group>

      <Group id="s-downloads" title={ui.setDownloads}>
        <Row id="s-ask-save" title={ui.setAskSave} desc={ui.setAskSaveDesc}>
          {onOff(prefs.askSave)}
          <Switch checked={prefs.askSave} onChange={(v) => setPref("askSave", v)} aria-label={ui.setAskSave} />
        </Row>
        <Row id="s-file-names" title={ui.setFileNames} desc={ui.setFileNamesDesc.replace("{date}", today)}>
          <Segmented<FileNamePattern>
            value={prefs.fileNames}
            onChange={(v) => setPref("fileNames", v)}
            label={ui.setFileNames}
            options={[
              { value: "original", label: ui.fileNamesOriginal },
              { value: "tool", label: ui.fileNamesTool },
              { value: "date", label: ui.fileNamesDate },
            ]}
          />
        </Row>
        <Row id="s-restore" title={ui.setRestoreInputs} desc={ui.setRestoreInputsDesc}>
          {onOff(prefs.restoreInputs)}
          <Switch
            checked={prefs.restoreInputs}
            onChange={(v) => {
              setPref("restoreInputs", v);
              if (v) {
                setPref("recentFiles", true);
                setPref("keepCopies", true);
              }
            }}
            aria-label={ui.setRestoreInputs}
          />
        </Row>
      </Group>

      <Group title={ui.setData}>
        <AnalyticsRow ui={ui} onOff={onOff} />
        <ApiKeysRow ui={ui} />
        <Row id="s-stored" title={ui.setStorage} desc={ui.setStorageDesc.replace("{size}", stored === null ? "..." : fmtBytes(stored, locale))}>
          <span />
        </Row>
        <OfflineMode ui={ui} locale={locale} onChange={measure} />
        <Row id="s-offline" title={ui.setOffline} desc={ui.setOfflineDesc.replace("{size}", offline === null ? "..." : fmtBytes(offline, locale))}>
          <ClearButton
            label={clearLabel}
            done={ui.cleared}
            disabled={!offline}
            onClear={async () => {
              for (const k of await caches.keys()) await caches.delete(k);
              setOffline(0);
            }}
          />
        </Row>
        <Row id="s-erase" title={ui.setErase} desc={erased ? ui.erased : ui.setEraseDesc}>
          {confirm ? (
            <>
              <Button variant="secondary" size="sm" onClick={() => setConfirm(false)}>
                {ui.cancel}
              </Button>
              <Button variant="danger" size="sm" className="gap-1.5" onClick={eraseAll}>
                <Trash2 size={14} aria-hidden="true" />
                {ui.eraseConfirm}
              </Button>
            </>
          ) : (
            <Button variant="danger" size="sm" className="gap-1.5" disabled={erased} onClick={() => setConfirm(true)}>
              <Trash2 size={14} aria-hidden="true" />
              {ui.setErase}
            </Button>
          )}
        </Row>
      </Group>
      <p className="mx-auto mt-8 max-w-2xl text-center text-[13px] leading-6 text-text-secondary">{ui.setPrivacy}</p>
    </div>
  );
}
