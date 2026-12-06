// Category icons by name, imported one by one so client bundles that draw a category badge or chip carry
// these 15 icons only (a namespace import with a dynamic lookup pulls in the whole icon set).
import { AtSign, Braces, Briefcase, CalendarDays, Cpu, FileText, FolderOpen, Image, PenTool, PlayCircle, ShieldCheck, SquarePen, Table2, Type, Wrench, type IconComponent } from "@/components/icons";
import { CATEGORY_STYLE } from "./categories";
import type { Category } from "./tools";

const BY_NAME: Record<string, IconComponent> = { AtSign, Braces, Briefcase, CalendarDays, Cpu, FileText, FolderOpen, Image, PenTool, PlayCircle, ShieldCheck, SquarePen, Table2, Type, Wrench };

/** The icon component for a category (CATEGORY_STYLE[c].icon). */
export const categoryIcon = (c: Category): IconComponent => BY_NAME[CATEGORY_STYLE[c].icon] ?? Wrench;
