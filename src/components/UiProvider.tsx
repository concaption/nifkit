"use client";
// Site strings for small client widgets used deep inside server components (favourite stars on cards).
import { createContext, useContext } from "react";
import type { Messages } from "@/lib/messages";

type Ui = Pick<Messages["ui"], "addFavourite" | "removeFavourite"> & { web: string; cloud: string; paid: string; deviceOnly: string; deviceBest: string };
const Ctx = createContext<Ui>({ addFavourite: "Add {name} to favourites", removeFavourite: "Remove {name} from favourites", web: "Uses the web", cloud: "Cloud", paid: "Paid", deviceOnly: "Desktop only", deviceBest: "Best on desktop" });

export function UiProvider({ ui, children }: { ui: Ui; children: React.ReactNode }) {
  return <Ctx.Provider value={ui}>{children}</Ctx.Provider>;
}
export const useUi = () => useContext(Ctx);
