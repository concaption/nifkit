// Start page home designs (2026-12-06): ready-made modes for different people and tastes. Each design is a full
// mode preset (layout template, widgets including tool icons / cards / category sections / dock, background or
// wallpaper, effect, clock, cards, corners, accent, typeface, sound mix, timer). The gallery
// (components/start/modes/DesignGallery.tsx) previews them, and "Use" adds one as a new custom mode.
// Names and one-line descriptions are UI strings: ui.startDz_<id> and ui.startDzP_<id> (English in en.json).
// Tool slugs are checked against the registry when a design is used (unknown ones are dropped at render), and
// scripts can verify them: every `tool:` and dock slug here exists in src/lib/registry (checked 2026-12-06).
import { WIDGETS, type BaseWidgetId, type WidgetSlot, type WidgetSize } from "@/lib/start";
import type { ModeData } from "@/lib/focus/modes";

export type DesignGroup = "work" | "creative" | "study" | "money" | "life" | "faith" | "style";
export const DESIGN_GROUPS: DesignGroup[] = ["work", "creative", "study", "money", "life", "faith", "style"];

export type Design = {
  id: string;
  group: DesignGroup;
  /** English search words (persona, tasks, style); not shown. Colour words go in `colors`. */
  tags: string;
  colors: string;
  data: Partial<ModeData>;
};

type Extra = `tool:${string}` | `tool:${string}@${WidgetSize}` | `cat:${string}` | `cat:${string}@${WidgetSize}`;

/** Visible base widgets in order, extra tool/category widgets after them (or interleaved via `at`), then every
 *  other base widget switched off, so the design is complete without relying on defaults. */
function slots(on: BaseWidgetId[], extra: Extra[] = [], dock?: string[]): WidgetSlot[] {
  const out: WidgetSlot[] = on.map((id) => (id === "dock" && dock ? { id, on: true, tools: dock } : { id, on: true }));
  for (const e of extra) {
    const [id, size] = e.split("@") as [WidgetSlot["id"], WidgetSize | undefined];
    out.push(size ? { id, on: true, size } : { id, on: true });
  }
  for (const id of WIDGETS) if (!on.includes(id)) out.push(id === "dock" && dock ? { id, on: false, tools: dock } : { id, on: false });
  return out;
}

const D = (id: string, group: DesignGroup, tags: string, colors: string, data: Partial<ModeData>): Design => ({ id, group, tags, colors, data });

export const DESIGNS: Design[] = [
  // ---------------------------------------------------------------- work
  D("developer", "work", "developer coder programmer engineer json regex code dev", "dark green terminal", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "doodle-terminal", cards: "glass", radius: "rounded", accent: "emerald", font: "mono", clockStyle: "digital",
    widgets: slots(["clock", "search", "todo", "pomodoro", "dock"], ["tool:json-formatter@m", "tool:regex-explainer", "tool:diff-checker", "tool:base64", "tool:jwt-decoder", "tool:uuid-generator", "cat:developer"], ["json-formatter", "regex-explainer", "diff-checker", "jwt-decoder", "base64", "uuid-generator", "cron-helper"]),
    sound: { brown: 30, keyboard: 15 }, timer: { focus: 50, short: 10, long: 20, every: 3 },
  }),
  D("devops", "work", "devops sre ops cloud kubernetes docker cron dns ip subnet", "navy blue dark", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "blueprint", cards: "glass", radius: "sharp", accent: "blue", font: "mono", clockStyle: "digital",
    widgets: slots(["clock", "search", "worldclocks", "todo", "dock"], ["tool:docker-compose-generator", "tool:kubernetes-deployment-generator", "tool:cron-helper", "tool:dns-lookup", "tool:ip-lookup", "tool:subnet-calculator", "tool:chmod-calculator", "tool:http-status"], ["docker-compose-generator", "kubernetes-yaml-validator", "cron-helper", "dns-lookup", "whois-lookup", "subnet-calculator"]),
    sound: { fan: 30 },
  }),
  D("designer", "creative", "designer ui ux color palette gradient font css svg mockup", "pastel violet pink", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "pastel-rainbow", cards: "glass", radius: "round", accent: "fuchsia", font: "sans", clockStyle: "digital",
    widgets: slots(["clock", "search", "onething", "favourites", "dock"], ["tool:palette-generator@m", "tool:color-converter", "tool:gradient-generator", "tool:font-pairing", "tool:svg-editor", "tool:css-shadow", "cat:design"], ["palette-generator", "color-converter", "gradient-generator", "font-pairing", "svg-editor", "image-palette"]),
    sound: { cafe: 25 },
  }),
  D("photographer", "creative", "photographer photo image exif resize compress watermark collage editor", "warm sunset orange", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "mountain-sunset", cards: "glass", radius: "rounded", accent: "amber", font: "sans", clockStyle: "digital",
    widgets: slots(["clock", "search", "todo", "dock"], ["tool:photo-editor@m", "tool:image-compressor", "tool:image-resizer", "tool:exif-viewer", "tool:exif-remover", "tool:image-watermark", "tool:photo-collage", "cat:image"], ["photo-editor", "image-compressor", "image-resizer", "image-crop", "exif-remover", "heic-to-jpg"]),
  }),
  D("video", "creative", "video creator youtuber editor youtube thumbnail trim gif captions", "red dark", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "ember", cards: "glass", radius: "rounded", accent: "rose", font: "sans",
    widgets: slots(["clock", "search", "todo", "countdowns", "dock"], ["tool:video-trim@m", "tool:youtube-thumbnail-grabber", "tool:video-thumbnails", "tool:gif-maker", "tool:add-caption", "tool:youtube-timestamp-link", "cat:media"], ["video-trim", "gif-maker", "video-resize", "mute-video", "add-audio-to-video", "youtube-thumbnail-image"]),
  }),
  D("podcaster", "creative", "podcaster podcast audio voice recorder trim equalizer show notes", "purple dark", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "doodle-music-night", cards: "glass", radius: "round", accent: "violet", font: "sans",
    widgets: slots(["clock", "search", "todo", "note", "dock"], ["tool:voice-recorder@m", "tool:audio-trimmer", "tool:audio-equalizer", "tool:audio-converter", "tool:audio-fade", "tool:ai-meeting-notes"], ["voice-recorder", "audio-editor", "audio-trimmer", "audio-converter", "audio-fade"]),
  }),
  D("musician", "creative", "musician music band guitar piano tempo bpm metronome chords", "dark music violet", {
    layout: "focus", width: "wide", bg: "wallpaper", wallpaper: "doodle-music", cards: "glass", radius: "round", accent: "violet", font: "rounded", clockStyle: "flip",
    widgets: slots(["clock", "onething", "pomodoro", "note", "dock"], ["tool:metronome@m", "tool:tap-tempo", "tool:chord-finder", "tool:bpm-delay-calculator", "tool:audio-pitch"], ["metronome", "tap-tempo", "chord-finder", "voice-recorder", "audio-pitch"]),
    timer: { focus: 30, short: 5, long: 15, every: 4 },
  }),
  D("writer", "creative", "writer author blogger novelist words grammar reading time markdown", "paper cream serif", {
    layout: "focus", width: "wide", bg: "wallpaper", wallpaper: "paper", cards: "outline", radius: "sharp", accent: "graphite", font: "serif", clockStyle: "digital",
    widgets: slots(["clock", "onething", "pomodoro", "note", "quote", "stats", "sounds"], ["tool:word-counter", "tool:grammar-checker", "tool:reading-time", "tool:markdown-editor", "tool:paragraph-rewriter"]),
    sound: { rain: 30, fire: 20 }, timer: { focus: 45, short: 10, long: 20, every: 3 },
  }),
  // ---------------------------------------------------------------- study
  D("student", "study", "student school college homework gpa grade calculator flashcards", "blue sky", {
    layout: "study", cols: 2, bg: "wallpaper", wallpaper: "doodle-school", cards: "glass", radius: "rounded", accent: "blue", font: "rounded",
    widgets: slots(["clock", "pomodoro", "todo", "countdowns", "flashcards", "note", "sounds"], ["tool:gpa-calculator", "tool:scientific-calculator", "tool:citation-generator", "tool:word-counter", "tool:percentage-calculator"]),
    sound: { rain: 35, brown: 15 }, timer: { focus: 50, short: 10, long: 20, every: 3 },
  }),
  D("exam", "study", "exam prep revision test countdown flashcards focus", "chalkboard green dark", {
    layout: "study", cols: 2, bg: "wallpaper", wallpaper: "doodle-chalkboard", cards: "solid", radius: "rounded", accent: "emerald", font: "sans",
    widgets: slots(["clock", "pomodoro", "countdowns", "flashcards", "onething", "stats", "sounds"], ["tool:final-grade-calculator", "tool:periodic-table"]),
    sound: { library: 35, brown: 20 }, timer: { focus: 50, short: 10, long: 25, every: 3 },
  }),
  D("teacher", "study", "teacher classroom grading lesson quiz timer random", "warm yellow", {
    layout: "dashboard", cols: 3, bg: "wallpaper", wallpaper: "citrus", cards: "solid", radius: "round", accent: "amber", font: "rounded",
    widgets: slots(["clock", "search", "todo", "countdowns", "note", "dock"], ["tool:weighted-grade-calculator@m", "tool:test-grade-calculator", "tool:countdown-timer", "tool:stopwatch", "tool:qr-code-generator", "tool:crossword-puzzle"], ["countdown-timer", "stopwatch", "qr-code-generator", "test-grade-calculator", "lorem-ipsum"]),
  }),
  D("researcher", "study", "researcher academic phd paper citation pdf summarize csv data", "slate grey", {
    layout: "focus", width: "wide", bg: "wallpaper", wallpaper: "linen", cards: "outline", radius: "rounded", accent: "indigo", font: "serif",
    widgets: slots(["clock", "search", "onething", "pomodoro", "todo", "note"], ["tool:citation-generator", "tool:chat-with-pdf", "tool:text-summarizer", "tool:csv-analyzer", "tool:pdf-word-counter"]),
    sound: { library: 30 }, timer: { focus: 50, short: 10, long: 20, every: 3 },
  }),
  D("language", "study", "language learner vocabulary dictionary translate typing flashcards", "mint fresh", {
    layout: "study", cols: 2, bg: "wallpaper", wallpaper: "mint", cards: "glass", radius: "round", accent: "teal", font: "rounded",
    widgets: slots(["clock", "flashcards", "pomodoro", "todo", "habits", "sounds"], ["tool:dictionary", "tool:ai-translator", "tool:typing-test"]),
    sound: { cafe: 30 }, timer: { focus: 25, short: 5, long: 15, every: 4 },
  }),
  D("reader", "study", "reader books reading list book lookup library quotes", "paper sepia serif", {
    layout: "relax", bg: "wallpaper", wallpaper: "sand", cards: "bare", radius: "rounded", accent: "amber", font: "serif", clockStyle: "digital", valign: "center",
    widgets: slots(["clock", "quote", "search", "sounds"], ["tool:book-lookup@m", "tool:reading-time"]),
    sound: { fire: 30, rain: 20 },
  }),
  // ---------------------------------------------------------------- money and business
  D("analyst", "money", "data analyst csv chart sql excel spreadsheet numbers", "cool blue", {
    layout: "dashboard", cols: 3, width: "wide", bg: "mesh", cards: "solid", radius: "rounded", accent: "indigo", font: "sans",
    widgets: slots(["clock", "search", "todo", "dock"], ["tool:csv-analyzer@m", "tool:csv-chart", "tool:ai-sql-generator", "tool:csv-cleaner", "tool:excel-to-json", "tool:percentage-change", "cat:data"], ["csv-analyzer", "csv-chart", "ask-your-csv", "csv-to-json", "json-formatter"]),
  }),
  D("marketer", "money", "marketer seo keywords meta tags utm open graph sitemap", "orange bright", {
    layout: "dashboard", cols: 3, width: "wide", bg: "aurora", cards: "glass", radius: "rounded", accent: "orange", font: "sans",
    widgets: slots(["clock", "search", "todo", "news", "dock"], ["tool:on-page-seo-checker@m", "tool:keyword-density-checker", "tool:meta-tag-generator", "tool:utm-builder", "tool:open-graph-generator", "tool:sitemap-generator", "tool:robots-txt-generator"], ["on-page-seo-checker", "utm-builder", "meta-tag-generator", "keyword-extractor", "open-graph-generator"]),
  }),
  D("social", "money", "social media manager instagram hashtags captions emoji resize schedule", "pink pop", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "cotton-candy", cards: "glass", radius: "round", accent: "rose", font: "rounded",
    widgets: slots(["clock", "search", "todo", "countdowns", "dock"], ["tool:hashtag-generator", "tool:social-character-counter", "tool:caption-formatter", "tool:social-image-resizer", "tool:emoji-picker", "tool:instagram-font-generator", "cat:social"], ["hashtag-generator", "social-image-resizer", "caption-formatter", "emoji-picker", "engagement-rate-calculator"]),
  }),
  D("founder", "money", "founder startup ceo metrics roi churn okr pitch planning", "dark indigo", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "midnight", cards: "glass", radius: "rounded", accent: "violet", font: "sans",
    widgets: slots(["clock", "search", "onething", "todo", "news", "worldclocks", "dock"], ["tool:roi-calculator", "tool:churn-rate-calculator", "tool:profit-margin", "tool:meeting-planner"], ["roi-calculator", "churn-rate-calculator", "profit-margin", "invoice-generator", "ai-chat"]),
  }),
  D("freelancer", "money", "freelancer invoice rate time clients contract receipt", "sage calm green", {
    layout: "dashboard", cols: 3, bg: "wallpaper", wallpaper: "sage", cards: "solid", radius: "round", accent: "emerald", font: "sans",
    widgets: slots(["clock", "search", "todo", "pomodoro", "worldclocks", "dock"], ["tool:invoice-generator@m", "tool:freelance-rate-calculator", "tool:invoice-hours", "tool:receipt-generator", "tool:timezone-converter"], ["invoice-generator", "invoice-hours", "freelance-rate-calculator", "timezone-converter", "currency-converter"]),
  }),
  D("accountant", "money", "accountant bookkeeping tax vat depreciation salary paycheck invoice", "graphite neutral", {
    layout: "dashboard", cols: 3, bg: "plain", cards: "outline", radius: "sharp", accent: "graphite", font: "sans",
    widgets: slots(["clock", "search", "todo", "countdowns", "dock"], ["tool:vat-calculator", "tool:income-tax-calculator", "tool:depreciation-calculator", "tool:salary-calculator", "tool:paycheck-calculator", "tool:expense-report", "cat:business@m"], ["vat-calculator", "percentage-calculator", "invoice-generator", "currency-converter", "expense-report"]),
  }),
  D("lawyer", "money", "lawyer legal paralegal documents pdf sign redact dates", "navy serif", {
    layout: "focus", width: "wide", bg: "wallpaper", wallpaper: "solid-navy", cards: "solid", radius: "sharp", accent: "indigo", font: "serif",
    widgets: slots(["clock", "search", "onething", "todo", "countdowns"], ["tool:pdf-redact", "tool:merge-pdf", "tool:signature-maker", "tool:date-difference", "tool:word-counter", "tool:pdf-watermark"]),
  }),
  D("realestate", "money", "real estate agent realtor mortgage rent square footage area loan", "warm terracotta", {
    layout: "dashboard", cols: 3, bg: "wallpaper", wallpaper: "duo-diagonal-clay", cards: "solid", radius: "rounded", accent: "amber", font: "sans",
    widgets: slots(["clock", "search", "todo", "countdowns", "dock"], ["tool:mortgage-calculator@m", "tool:rent-affordability-calculator", "tool:rent-vs-buy-calculator", "tool:square-footage-calculator", "tool:area-converter", "tool:loan-calculator"], ["mortgage-calculator", "square-footage-calculator", "loan-calculator", "qr-code-generator"]),
  }),
  D("healthcare", "money", "healthcare admin clinic nurse bmi due date calendar forms pdf", "teal clinical", {
    layout: "dashboard", cols: 3, bg: "wallpaper", wallpaper: "seafoam", cards: "solid", radius: "rounded", accent: "teal", font: "sans",
    widgets: slots(["clock", "search", "todo", "worldclocks", "dock"], ["tool:bmi-calculator", "tool:pregnancy-due-date", "tool:calorie-calculator", "tool:age-calculator", "tool:pdf-form-filler", "tool:merge-pdf"], ["bmi-calculator", "age-calculator", "pdf-form-filler", "merge-pdf"]),
  }),
  D("ecommerce", "money", "ecommerce seller shop store barcode product price margin packing slip", "fresh green", {
    layout: "dashboard", cols: 3, width: "wide", bg: "mesh", cards: "glass", radius: "round", accent: "emerald", font: "sans",
    widgets: slots(["clock", "search", "todo", "dock"], ["tool:barcode-generator", "tool:profit-margin", "tool:unit-price", "tool:packing-slip", "tool:invoice-generator", "tool:image-resizer", "tool:stock-photo-search"], ["barcode-generator", "profit-margin", "packing-slip", "image-compressor", "currency-converter"]),
  }),
  D("trader", "money", "trader investor crypto stocks quotes currency forex compound interest", "black green dark", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "solid-black-green", cards: "outline", radius: "sharp", accent: "emerald", font: "mono",
    widgets: slots(["clock", "search", "worldclocks", "news", "dock"], ["tool:crypto-prices@m", "tool:stock-quotes@m", "tool:currency-converter", "tool:compound-interest", "tool:crypto-profit-calculator", "tool:stock-average-calculator"], ["crypto-prices", "stock-quotes", "currency-converter", "compound-interest"]),
  }),
  // ---------------------------------------------------------------- life
  D("traveller", "life", "traveller travel trip world clocks currency timezone weather packing", "ocean sky blue", {
    layout: "dashboard", cols: 3, bg: "wallpaper", wallpaper: "beach-sunset", cards: "glass", radius: "round", accent: "blue", font: "rounded",
    widgets: slots(["clock", "search", "worldclocks", "countdowns", "todo", "dock"], ["tool:currency-converter", "tool:timezone-converter", "tool:weather-forecast", "tool:unit-converter"], ["currency-converter", "timezone-converter", "weather-forecast", "world-clock", "unit-converter"]),
  }),
  D("cook", "life", "cook chef kitchen recipe scaler timer calories units", "warm peach", {
    layout: "dashboard", cols: 2, bg: "wallpaper", wallpaper: "doodle-food", cards: "solid", radius: "round", accent: "orange", font: "rounded", clockStyle: "flip",
    widgets: slots(["clock", "search", "todo", "note", "dock"], ["tool:recipe-scaler@m", "tool:countdown-timer@m", "tool:unit-converter", "tool:calorie-calculator"], ["recipe-scaler", "countdown-timer", "unit-converter", "stopwatch"]),
  }),
  D("fitness", "life", "fitness gym workout running pace heart rate bmi calories water habits", "energetic red", {
    layout: "dashboard", cols: 3, bg: "wallpaper", wallpaper: "sunrise", cards: "glass", radius: "round", accent: "rose", font: "sans",
    widgets: slots(["clock", "habits", "countdowns", "todo", "dock"], ["tool:pace-calculator", "tool:heart-rate-zones", "tool:bmi-calculator", "tool:calories-burned-calculator", "tool:water-intake-calculator", "tool:stopwatch"], ["stopwatch", "pace-calculator", "heart-rate-zones", "water-intake-calculator"]),
  }),
  D("family", "life", "parent family home kids chores calendar countdowns notes", "soft warm", {
    layout: "dashboard", cols: 3, bg: "wallpaper", wallpaper: "peach", cards: "solid", radius: "round", accent: "amber", font: "rounded",
    widgets: slots(["clock", "search", "todo", "countdowns", "note", "habits", "shortcuts"], ["tool:age-calculator", "tool:budget-calculator", "tool:recipe-scaler"]),
  }),
  D("kids", "life", "kids children games learning typing tic tac toe memory fun", "rainbow bright", {
    layout: "dashboard", cols: 2, bg: "wallpaper", wallpaper: "confetti", cards: "solid", radius: "round", accent: "fuchsia", font: "rounded", clockStyle: "analog",
    widgets: slots(["clock", "dock"], ["tool:tic-tac-toe@m", "tool:memory-match@m", "tool:typing-test", "tool:hangman", "tool:maze-game", "tool:periodic-table"], ["tic-tac-toe", "memory-match", "hangman", "maze-game", "typing-test"]),
  }),
  D("gamer", "life", "gamer games play arcade chess sudoku solitaire minesweeper 2048 snake", "neon dark", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "neon", cards: "glass", radius: "round", accent: "fuchsia", font: "rounded", effect: "stars",
    widgets: slots(["clock", "search", "radio", "dock"], ["tool:chess@m", "tool:sudoku", "tool:number-merge-2048", "tool:snake-game", "tool:minesweeper", "tool:klondike-solitaire", "tool:space-shooter", "tool:maze-chomper"], ["chess", "sudoku", "number-merge-2048", "snake-game", "minesweeper", "space-shooter"]),
  }),
  D("remote", "life", "remote worker home office meetings timezones focus team", "lagoon calm", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "lagoon", cards: "glass", radius: "rounded", accent: "teal", font: "sans",
    widgets: slots(["clock", "search", "worldclocks", "todo", "pomodoro", "shortcuts", "dock"], ["tool:meeting-planner", "tool:timezone-converter"], ["meeting-planner", "timezone-converter", "ai-meeting-notes", "kanban-board", "notepad"]),
    sound: { cafe: 20, rain: 15 },
  }),
  D("morning", "life", "morning routine sunrise habits gratitude one thing quote breathing", "sunrise warm", {
    layout: "relax", bg: "wallpaper", wallpaper: "morning", cards: "glass", radius: "round", accent: "amber", font: "rounded", clockStyle: "flip", valign: "center",
    widgets: slots(["clock", "quote", "onething", "habits", "breathing", "sounds"]),
    sound: { birds: 35, stream: 20 },
  }),
  D("nightowl", "life", "night owl late night dark sleep calculator moon stars", "dark night", {
    layout: "night", bg: "wallpaper", wallpaper: "starry-mountains", cards: "bare", radius: "round", accent: "indigo", font: "sans", clockStyle: "analog", effect: "stars", night: true,
    widgets: slots(["clock", "search", "sounds"], ["tool:sleep-calculator", "tool:moon-phase-calendar"]),
    sound: { crickets: 30, wind: 15 },
  }),
  // ---------------------------------------------------------------- faith
  D("muslim", "faith", "muslim islam daily prayer times quran hijri qibla dua tasbih ramadan zakat", "emerald green", {
    layout: "dashboard", cols: 3, bg: "wallpaper", wallpaper: "forest", cards: "glass", radius: "round", accent: "emerald", font: "serif",
    widgets: slots(["clock", "search", "todo", "habits", "dock"], ["tool:prayer-times@l", "tool:quran@m", "tool:hijri-calendar", "tool:qibla-finder", "tool:quranic-duas", "tool:tasbih-counter", "tool:ramadan-timetable", "tool:zakat-calculator"], ["prayer-times", "quran", "hijri-calendar", "qibla-finder", "tasbih-counter"]),
  }),
  D("christian", "faith", "christian bible verse of the day reading plan rosary saint liturgical easter", "soft blue", {
    layout: "dashboard", cols: 3, bg: "wallpaper", wallpaper: "sky", cards: "glass", radius: "round", accent: "blue", font: "serif",
    widgets: slots(["clock", "search", "todo", "quote", "dock"], ["tool:bible-verse-of-the-day@m", "tool:bible-reader", "tool:bible-reading-plan", "tool:liturgical-calendar", "tool:saint-of-the-day", "tool:rosary-guide", "tool:easter-date-calculator"], ["bible-reader", "bible-verse-of-the-day", "bible-reading-plan", "liturgical-calendar"]),
  }),
  D("hindu", "faith", "hindu panchang festival dates calendar bhagavad gita vikram samvat", "saffron orange", {
    layout: "dashboard", cols: 3, bg: "wallpaper", wallpaper: "sunset", cards: "glass", radius: "round", accent: "orange", font: "serif",
    widgets: slots(["clock", "search", "todo", "countdowns", "dock"], ["tool:panchang@m", "tool:hindu-festival-dates@m", "tool:bhagavad-gita", "tool:vikram-samvat-converter", "tool:moon-phase-calendar"], ["panchang", "hindu-festival-dates", "bhagavad-gita", "moon-phase-calendar"]),
  }),
  D("mindful", "faith", "mindful meditation calm breathing gratitude zen spiritual", "lavender soft", {
    layout: "relax", bg: "wallpaper", wallpaper: "lavender", cards: "glass", radius: "round", accent: "violet", font: "serif", clockStyle: "digital", valign: "center",
    widgets: slots(["clock", "quote", "breathing", "sounds"], ["tool:meditation-timer"]),
    sound: { ocean: 35, wind: 15 },
  }),
  // ---------------------------------------------------------------- styles
  D("zen", "style", "zen minimal clean empty simple calm", "white plain", {
    layout: "minimal", bg: "plain", cards: "bare", radius: "round", accent: "graphite", font: "sans", clockStyle: "digital", valign: "center",
    widgets: slots(["clock", "search"]),
  }),
  D("terminal", "style", "retro terminal hacker green screen monospace command line crt", "black green", {
    layout: "minimal", bg: "wallpaper", wallpaper: "solid-black-green", cards: "outline", radius: "sharp", accent: "emerald", font: "mono", clockStyle: "digital", valign: "center",
    widgets: slots(["clock", "search", "todo"], ["tool:terminal-mockup", "tool:ascii-banner"]),
    sound: { keyboard: 25, fan: 20 },
  }),
  D("newspaper", "style", "newspaper editorial news headlines serif print reading", "paper black and white", {
    layout: "dashboard", cols: 3, width: "wide", bg: "wallpaper", wallpaper: "solid-paper", cards: "outline", radius: "sharp", accent: "graphite", font: "serif", clockStyle: "digital",
    widgets: slots(["clock", "search", "news", "quote", "worldclocks", "recent"]),
  }),
  D("aurora", "style", "glass aurora frosted blur colourful modern", "aurora teal violet", {
    layout: "focus", width: "wide", bg: "aurora", cards: "glass", radius: "round", accent: "teal", font: "sans", clockStyle: "digital",
    widgets: slots(["clock", "search", "onething", "todo", "favourites", "recent"]),
  }),
  D("cosy", "style", "cosy cozy fireplace rain lofi warm evening radio", "warm brown dark", {
    layout: "relax", bg: "wallpaper", wallpaper: "doodle-coffee-night", cards: "glass", radius: "round", accent: "amber", font: "rounded", clockStyle: "flip", effect: "fireflies", valign: "center",
    widgets: slots(["clock", "quote", "radio", "sounds"]),
    sound: { fire: 35, rain: 25 },
  }),
  D("snowday", "style", "winter snow cold holiday christmas cosy", "icy blue white", {
    layout: "relax", bg: "wallpaper", wallpaper: "snow-peaks", cards: "glass", radius: "round", accent: "blue", font: "rounded", clockStyle: "analog", effect: "snow", valign: "center",
    widgets: slots(["clock", "quote", "search", "sounds"]),
    sound: { wind: 30, fire: 20 },
  }),
  D("space", "style", "space cosmic galaxy stars astronomy night", "deep purple black", {
    layout: "minimal", bg: "wallpaper", wallpaper: "cosmic", cards: "bare", radius: "round", accent: "violet", font: "sans", clockStyle: "analog", effect: "stars", valign: "center",
    widgets: slots(["clock", "search"]),
  }),
  D("bento", "style", "bento grid dashboard everything productivity power user", "neutral modern", {
    layout: "dashboard", cols: 4, width: "full", bg: "dots", cards: "solid", radius: "round", accent: "site", font: "sans",
    widgets: slots(["clock", "search", "todo", "worldclocks", "countdowns", "habits", "note", "favourites", "recent", "news", "stats", "dock"]),
  }),
];

export const designById = (id: string) => DESIGNS.find((d) => d.id === id);

/** Every tool slug a design references (widgets and dock), for verification. */
export function designSlugs(d: Design): string[] {
  const out: string[] = [];
  for (const w of d.data.widgets ?? []) {
    if (w.id.startsWith("tool:")) out.push(w.id.slice(5));
    if (w.tools) out.push(...w.tools);
  }
  return out;
}
