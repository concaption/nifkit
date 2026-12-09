// Command and tool system. CONTRACT (day 1, lane D owns this file; plan 2.7).
// Commands are registered by the lane that implements them (lane B: commands/tools/sketch-*; lane D: features,
// view, file, edit) and looked up by the toolbar, shortcut map and command palette.
import type { IconName } from "@/lib/tool-icons/types";
import type { NifCad } from "../core/doc/schema";
import type { Viewport } from "../render/viewport";
import type { KernelClient } from "../kernel/client";

export type Mode = "model" | "sketch" | "draft" | "drawing" | "assembly";
export type CommandGroup = "sketch" | "feature" | "view" | "draft" | "edit" | "file" | "inspect";

/** One undoable change: inverse patches applied by core/doc/history.ts (lane D). */
export type Patch = { path: (string | number)[]; before: unknown; after: unknown };
export type Txn = { label: string; patches: Patch[] };

/** Everything a command or tool may read or call. Provided by the app shell (lane D). */
export type CommandCtx = {
  doc: () => NifCad;
  mode: () => Mode;
  setMode: (m: Mode) => void;
  /** Current selection as TopoRef-ready picks. */
  selection: () => readonly { body: string; kind: "face" | "edge" | "vertex"; name: string }[];
  apply: (txn: Txn) => void;
  viewport: Viewport;
  kernel: KernelClient;
  /** Translated string lookup for this tool's strings (kit-cad/en.json "t"). */
  t: (key: string, vars?: Record<string, string | number>) => string;
  /** Open a feature dialog, toast or prompt (lane D). */
  ui: { toast: (msg: string, kind?: "info" | "error") => void; openDialog: (id: string, props?: unknown) => void; prompt: (msg: string) => void };
};

/** An overlay description the viewport/sketch overlay can draw for a tool preview. Kept opaque here. */
export type Overlay = unknown;

export interface Tool {
  onPointer(e: PointerEvent, ctx: CommandCtx): void;
  onKey(e: KeyboardEvent, ctx: CommandCtx): boolean | void;
  /** Drafting command-line input (phase 3). */
  onInput?(text: string, ctx: CommandCtx): void;
  preview(ctx: CommandCtx): Overlay | null;
  /** Finish: return a transaction to apply, or null when nothing changed. */
  commit(ctx: CommandCtx): Txn | null;
  cancel(): void;
}

export type Command = {
  id: string;
  /** Key into kit-cad/en.json "t". */
  labelKey: string;
  icon: IconName;
  group: CommandGroup;
  modes: Mode[];
  /** e.g. "Mod+Z", "L", "Shift+E". `Mod` = Ctrl on Windows/Linux, Cmd on macOS. */
  shortcut?: string;
  /** Drafting aliases ("L", "PL", "TR"). */
  alias?: string[];
  enabled(ctx: CommandCtx): boolean;
  /** Run once, or return a Tool that takes over pointer/key input until commit or cancel. */
  start(ctx: CommandCtx): Tool | void;
};

const commands = new Map<string, Command>();

export function registerCommand(c: Command): void {
  if (commands.has(c.id)) throw new Error(`duplicate CAD command ${c.id}`);
  commands.set(c.id, c);
}
export function getCommand(id: string): Command | undefined {
  return commands.get(id);
}
export function listCommands(mode?: Mode): Command[] {
  return [...commands.values()].filter((c) => !mode || c.modes.includes(mode));
}
