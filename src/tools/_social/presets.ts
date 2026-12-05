// Platform canvas sizes and safe-zone guides for the social image tools.
// Sizes follow each platform's current upload recommendations (checked 2026-12).
// Guides are approximations of where the platform UI covers or crops the image.

/** A guide shape in canvas pixels. "keep" = visible area (outlined), "avoid" = covered by UI (tinted). */
export type Shape =
  | { type: "rect"; x: number; y: number; w: number; h: number; mode: "keep" | "avoid" }
  | { type: "circle"; cx: number; cy: number; r: number; mode: "keep" | "avoid" };

/** One toggleable guide. `key` is a t-string key for its label. */
export type Guide = { key: string; shapes: Shape[]; on?: boolean };

export type Preset = {
  id: string;
  /** t-string key for the label. */
  key: string;
  /** Plain-text platform name (no logos). */
  platform: string;
  w: number;
  h: number;
  guides?: Guide[];
};

/** Centered rect of the given aspect ratio that fits inside w x h. */
function centerCrop(w: number, h: number, aw: number, ah: number, mode: "keep" | "avoid" = "keep"): Shape {
  const r = aw / ah;
  let cw = w;
  let ch = w / r;
  if (ch > h) {
    ch = h;
    cw = h * r;
  }
  return { type: "rect", x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch, mode };
}

const gridCrop = (w: number, h: number): Guide => ({ key: "gGridCrop", shapes: [centerCrop(w, h, 3, 4)], on: true });

const storyUi: Guide = {
  key: "gStoryUi",
  on: true,
  shapes: [
    { type: "rect", x: 0, y: 0, w: 1080, h: 250, mode: "avoid" },
    { type: "rect", x: 0, y: 1920 - 340, w: 1080, h: 340, mode: "avoid" },
  ],
};
const reelsUi: Guide = {
  key: "gReelsUi",
  shapes: [
    { type: "rect", x: 0, y: 0, w: 1080, h: 220, mode: "avoid" },
    { type: "rect", x: 0, y: 1920 - 420, w: 1080, h: 420, mode: "avoid" },
    { type: "rect", x: 1080 - 160, y: 220, w: 160, h: 1920 - 640, mode: "avoid" },
  ],
};
const tiktokUi: Guide = {
  key: "gTiktokUi",
  on: true,
  shapes: [
    { type: "rect", x: 0, y: 0, w: 1080, h: 160, mode: "avoid" },
    { type: "rect", x: 0, y: 1920 - 480, w: 1080, h: 480, mode: "avoid" },
    { type: "rect", x: 1080 - 150, y: 160, w: 150, h: 1920 - 640, mode: "avoid" },
  ],
};

export const PRESETS: Preset[] = [
  // Instagram
  { id: "ig-square", key: "pIgSquare", platform: "Instagram", w: 1080, h: 1080, guides: [gridCrop(1080, 1080)] },
  { id: "ig-portrait", key: "pIgPortrait", platform: "Instagram", w: 1080, h: 1350, guides: [gridCrop(1080, 1350)] },
  { id: "ig-tall", key: "pIgTall", platform: "Instagram", w: 1080, h: 1440, guides: [{ key: "gFeedCrop", shapes: [centerCrop(1080, 1440, 4, 5)] }] },
  { id: "ig-landscape", key: "pIgLandscape", platform: "Instagram", w: 1080, h: 566, guides: [gridCrop(1080, 566)] },
  {
    id: "ig-story",
    key: "pIgStory",
    platform: "Instagram",
    w: 1080,
    h: 1920,
    guides: [storyUi, reelsUi, { key: "gGridCrop", shapes: [centerCrop(1080, 1920, 3, 4)] }, { key: "gFeedCrop", shapes: [centerCrop(1080, 1920, 4, 5)] }],
  },
  // X
  { id: "x-post", key: "pXPost", platform: "X", w: 1600, h: 900, guides: [{ key: "gTwoUp", shapes: [centerCrop(1600, 900, 7, 8)] }] },
  { id: "x-square", key: "pXSquare", platform: "X", w: 1080, h: 1080 },
  { id: "x-portrait", key: "pXPortrait", platform: "X", w: 1080, h: 1350 },
  {
    id: "x-header",
    key: "pXHeader",
    platform: "X",
    w: 1500,
    h: 500,
    guides: [
      { key: "gAvatar", on: true, shapes: [{ type: "circle", cx: 207, cy: 500, r: 172, mode: "avoid" }] },
      {
        key: "gMobileCrop",
        on: true,
        shapes: [
          { type: "rect", x: 0, y: 0, w: 1500, h: 60, mode: "avoid" },
          { type: "rect", x: 0, y: 440, w: 1500, h: 60, mode: "avoid" },
        ],
      },
    ],
  },
  // LinkedIn
  { id: "li-post", key: "pLiPost", platform: "LinkedIn", w: 1200, h: 627 },
  { id: "li-square", key: "pLiSquare", platform: "LinkedIn", w: 1200, h: 1200 },
  { id: "li-portrait", key: "pLiPortrait", platform: "LinkedIn", w: 1080, h: 1350 },
  { id: "li-article", key: "pLiArticle", platform: "LinkedIn", w: 1920, h: 1080, guides: [{ key: "gFeedCrop", shapes: [centerCrop(1920, 1080, 1.91, 1)] }] },
  {
    id: "li-banner",
    key: "pLiBanner",
    platform: "LinkedIn",
    w: 1584,
    h: 396,
    guides: [
      { key: "gAvatar", on: true, shapes: [{ type: "circle", cx: 230, cy: 396, r: 160, mode: "avoid" }] },
      { key: "gMobileCrop", shapes: [centerCrop(1584, 396, 3, 1)] },
    ],
  },
  { id: "li-company", key: "pLiCompany", platform: "LinkedIn", w: 1128, h: 191, guides: [{ key: "gLogo", on: true, shapes: [{ type: "rect", x: 24, y: 95, w: 160, h: 96, mode: "avoid" }] }] },
  // YouTube
  {
    id: "yt-thumb",
    key: "pYtThumb",
    platform: "YouTube",
    w: 1280,
    h: 720,
    guides: [{ key: "gDuration", on: true, shapes: [{ type: "rect", x: 1280 - 16 - 150, y: 720 - 16 - 56, w: 150, h: 56, mode: "avoid" }] }],
  },
  {
    id: "yt-banner",
    key: "pYtBanner",
    platform: "YouTube",
    w: 2560,
    h: 1440,
    guides: [
      { key: "gAllDevices", on: true, shapes: [{ type: "rect", x: (2560 - 1546) / 2, y: (1440 - 423) / 2, w: 1546, h: 423, mode: "keep" }] },
      { key: "gTablet", shapes: [{ type: "rect", x: (2560 - 1855) / 2, y: (1440 - 423) / 2, w: 1855, h: 423, mode: "keep" }] },
      { key: "gDesktop", on: true, shapes: [{ type: "rect", x: 0, y: (1440 - 423) / 2, w: 2560, h: 423, mode: "keep" }] },
    ],
  },
  { id: "yt-shorts", key: "pYtShorts", platform: "YouTube", w: 1080, h: 1920, guides: [tiktokUi] },
  // Facebook
  { id: "fb-post", key: "pFbPost", platform: "Facebook", w: 1200, h: 630 },
  { id: "fb-square", key: "pFbSquare", platform: "Facebook", w: 1080, h: 1080 },
  { id: "fb-story", key: "pFbStory", platform: "Facebook", w: 1080, h: 1920, guides: [storyUi] },
  { id: "fb-cover", key: "pFbCover", platform: "Facebook", w: 1640, h: 624, guides: [{ key: "gMobileCrop", on: true, shapes: [centerCrop(1640, 624, 16, 9)] }] },
  // Others
  { id: "pin", key: "pPin", platform: "Pinterest", w: 1000, h: 1500 },
  { id: "tiktok", key: "pTiktok", platform: "TikTok", w: 1080, h: 1920, guides: [tiktokUi] },
  { id: "threads", key: "pThreads", platform: "Threads", w: 1080, h: 1350 },
  { id: "bluesky", key: "pBluesky", platform: "Bluesky", w: 1200, h: 675 },
  // Avatars
  { id: "av-400", key: "pAv400", platform: "", w: 400, h: 400 },
  { id: "av-800", key: "pAv800", platform: "", w: 800, h: 800 },
  { id: "av-1080", key: "pAv1080", platform: "", w: 1080, h: 1080 },
];

export const byId = (id: string) => PRESETS.find((p) => p.id === id) ?? PRESETS[0];
export const ids = (prefix: string) => PRESETS.filter((p) => p.id.startsWith(prefix)).map((p) => p.id);
/** All platform presets (not the generic avatar sizes). */
export const ALL_PLATFORM = PRESETS.filter((p) => !p.id.startsWith("av-")).map((p) => p.id);
