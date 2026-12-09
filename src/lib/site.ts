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
  /** Public source code (MIT). Every tool is `src/tools/<slug>.tsx` there. */
  repo: "https://github.com/concaption/nifkit",
  /** Nifkit New Tab on the Chrome Web Store (also installs in Edge and Brave). Source: extension/new-tab/. */
  chromeExtension: "https://chromewebstore.google.com/detail/cgdaakaaipddolemjenblmaddglbnchd",
  /** Footer profile links. Add a row per account (icon = any brand logo in @/components/icons). */
  social: [
    { name: "Nifkit on GitHub", href: "https://github.com/concaption/nifkit", icon: "Github" },
    { name: "X", href: "https://x.com/concaption/", icon: "XLogo" },
  ] as { name: string; href: string; icon: IconName }[],
};

/** GitHub link to one tool's source file. */
export const toolSourceUrl = (slug: string) => `${SITE.repo}/blob/main/src/tools/${slug}.tsx`;
