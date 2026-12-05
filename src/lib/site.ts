import type { IconName } from "./tool-icons/types";

// Single place to rename the product.
export const SITE = {
  name: "Nifkit",
  url: "https://nifkit.com",
  /**
   * Contact address in pieces. It is never written into page HTML: links carry `data-mail` (see mailLink) and
   * MailHandler joins the address only when one is clicked, which keeps it away from address-harvesting bots.
   */
  mail: ["concaption", "gmail", "com"] as const,
  /** Footer profile links. Add a row per account (icon = any brand logo in @/components/icons). */
  social: [
    { name: "GitHub", href: "https://github.com/concaption", icon: "Github" },
    { name: "X", href: "https://x.com/concaption/", icon: "XLogo" },
  ] as { name: string; href: string; icon: IconName }[],
};
