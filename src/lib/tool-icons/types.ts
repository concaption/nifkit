import type * as Icons from "@/components/icons";
import type { IconComponent } from "@/components/icons";

/** Any icon exported from @/components/icons (drawn set or a brand logo). */
export type IconName = { [K in keyof typeof Icons]: (typeof Icons)[K] extends IconComponent ? K : never }[keyof typeof Icons];

/** slug -> icon. Tools not listed fall back to their category icon. */
export type ToolIconMap = Partial<Record<string, IconName>>;
