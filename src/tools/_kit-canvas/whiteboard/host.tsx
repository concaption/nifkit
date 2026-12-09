"use client";
// The Excalidraw canvas (MIT) with our menu and welcome screen. Loaded with `import()` by the whiteboard tool only, so
// no other page pays for it (about 2 MB of script plus its stylesheet). Fonts come from /data/fonts/excalidraw/
// (self-hosted copies, see public/data/fonts/excalidraw/SOURCE.md): the tool sets window.EXCALIDRAW_ASSET_PATH
// before this module loads.
import "@excalidraw/excalidraw/index.css";
import { Excalidraw, MainMenu, WelcomeScreen } from "@excalidraw/excalidraw";

export {
  convertToExcalidrawElements,
  exportToBlob,
  exportToSvg,
  getSceneVersion,
  loadFromBlob,
  loadLibraryFromBlob,
  serializeAsJSON,
  serializeLibraryAsJSON,
} from "@excalidraw/excalidraw";

// Loose shapes of the parts we touch. The package types pull in internal workspace packages that do not always
// resolve from node_modules, so the tool talks to Excalidraw through these.
export type XElement = { id: string; type: string; isDeleted?: boolean; fileId?: string | null } & Record<string, unknown>;
export type XFile = { id: string; mimeType: string; dataURL: string; created: number; lastRetrieved?: number };
export type XFiles = Record<string, XFile>;
export type XAppState = Record<string, unknown> & { viewBackgroundColor?: string; selectedElementIds?: Record<string, boolean> };
export type XLibraryItem = Record<string, unknown>;
export type XApi = {
  getSceneElements: () => readonly XElement[];
  getSceneElementsIncludingDeleted: () => readonly XElement[];
  getAppState: () => XAppState;
  getFiles: () => XFiles;
  updateScene: (s: { elements?: readonly XElement[]; appState?: XAppState }) => void;
  updateLibrary: (o: { libraryItems: XLibraryItem[] | Blob; merge?: boolean; openLibraryMenu?: boolean }) => Promise<unknown>;
  addFiles: (f: XFile[]) => void;
  scrollToContent: (target?: unknown, opts?: { fitToContent?: boolean; animate?: boolean }) => void;
  history: { clear: () => void };
  setToast: (t: { message: string; closable?: boolean; duration?: number } | null) => void;
};
export type InitialScene = { elements: readonly XElement[]; appState?: XAppState; files?: XFiles; libraryItems?: XLibraryItem[] };

export type HostLabels = {
  welcome: string;
  welcomeHint: string;
};

/** Excalidraw locale for a site language (falls back to English). */
export function excalidrawLang(lang: string): string {
  const base = lang.split("-")[0];
  const map: Record<string, string> = {
    ar: "ar-SA",
    de: "de-DE",
    es: "es-ES",
    fr: "fr-FR",
    hi: "hi-IN",
    bho: "hi-IN",
    mai: "hi-IN",
    ja: "ja-JP",
    ko: "ko-KR",
    pl: "pl-PL",
    pt: "pt-BR",
    ta: "ta-IN",
    vi: "vi-VN",
    zh: "zh-CN",
  };
  return map[base] ?? "en";
}

export default function Host({
  initial,
  dark,
  lang,
  labels,
  onApi,
  onChange,
  onLibraryChange,
}: {
  initial: InitialScene;
  dark: boolean;
  lang: string;
  labels: HostLabels;
  onApi: (api: XApi) => void;
  onChange: (elements: readonly XElement[], appState: XAppState, files: XFiles) => void;
  onLibraryChange: (items: XLibraryItem[]) => void;
}) {
  type P = React.ComponentProps<typeof Excalidraw>;
  return (
    <Excalidraw
      initialData={{ ...initial, scrollToContent: initial.elements.length > 0 } as P["initialData"]}
      excalidrawAPI={((api: unknown) => onApi(api as XApi)) as P["excalidrawAPI"]}
      onChange={onChange as unknown as P["onChange"]}
      onLibraryChange={onLibraryChange as unknown as P["onLibraryChange"]}
      theme={dark ? "dark" : "light"}
      langCode={excalidrawLang(lang)}
      aiEnabled={false}
      autoFocus={false}
      handleKeyboardGlobally={false}
      UIOptions={{
        canvasActions: {
          // The tool's own bar handles boards, import and export; the canvas menu keeps the drawing actions.
          loadScene: false,
          saveToActiveFile: false,
          export: false,
          saveAsImage: false,
          toggleTheme: null,
          changeViewBackgroundColor: true,
          clearCanvas: true,
        },
      }}
    >
      <MainMenu>
        <MainMenu.DefaultItems.CommandPalette />
        <MainMenu.DefaultItems.SearchMenu />
        <MainMenu.DefaultItems.Help />
        <MainMenu.DefaultItems.ClearCanvas />
        <MainMenu.Separator />
        <MainMenu.DefaultItems.ChangeCanvasBackground />
      </MainMenu>
      <WelcomeScreen>
        <WelcomeScreen.Center>
          <WelcomeScreen.Center.Heading>{labels.welcome}</WelcomeScreen.Center.Heading>
          <p className="max-w-xs text-center text-sm opacity-70">{labels.welcomeHint}</p>
        </WelcomeScreen.Center>
        <WelcomeScreen.Hints.MenuHint />
        <WelcomeScreen.Hints.ToolbarHint />
        <WelcomeScreen.Hints.HelpHint />
      </WelcomeScreen>
    </Excalidraw>
  );
}
