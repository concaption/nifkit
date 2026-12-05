import type { Category } from "./tools";
import type { IconName } from "./tool-icons/types";

/** Category look: icon, accent colour and a second hue for gradients (used for tool thumbnails and chips). Fixed hues, readable on light and dark. */
export const CATEGORY_STYLE: Record<Category, { icon: IconName; color: string; color2: string }> = {
  pdf: { icon: "FileText", color: "#e5484d", color2: "#f76b15" },
  image: { icon: "Image", color: "#8e4ec6", color2: "#d6409f" },
  data: { icon: "Table2", color: "#30a46c", color2: "#0891b2" },
  developer: { icon: "Braces", color: "#64748b", color2: "#0ea5e9" },
  text: { icon: "Type", color: "#d97706", color2: "#e5484d" },
  security: { icon: "ShieldCheck", color: "#0f766e", color2: "#30a46c" },
  utilities: { icon: "Wrench", color: "#0891b2", color2: "#2563eb" },
  design: { icon: "PenTool", color: "#d6409f", color2: "#8e4ec6" },
  business: { icon: "Briefcase", color: "#5b5bd6", color2: "#8e4ec6" },
  editors: { icon: "SquarePen", color: "#0d9488", color2: "#2563eb" },
  files: { icon: "FolderOpen", color: "#a0785a", color2: "#d97706" },
  media: { icon: "PlayCircle", color: "#f76b15", color2: "#e5484d" },
  social: { icon: "AtSign", color: "#2563eb", color2: "#0891b2" },
  engineering: { icon: "Cpu", color: "#c2410c", color2: "#0f766e" },
  faith: { icon: "CalendarDays", color: "#b45309", color2: "#4f46e5" },
};

/** Brand colours for platform logos (Simple Icons hex), shown inside tool thumbnails. */
export const BRAND_COLOR: Partial<Record<IconName, string>> = {
  Instagram: "#E4405F",
  Linkedin: "#0A66C2",
  XLogo: "currentColor",
  Youtube: "#FF0000",
  Facebook: "#0866FF",
  Tiktok: "currentColor",
  Pinterest: "#BD081C",
  Threads: "currentColor",
  Bluesky: "#1185FE",
  Reddit: "#FF4500",
  Whatsapp: "#25D366",
  Telegram: "#26A5E4",
  Twitch: "#9146FF",
  Discord: "#5865F2",
  Mastodon: "#6364FF",
  Github: "currentColor",
};
