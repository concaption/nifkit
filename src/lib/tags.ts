// Tags: cross-category labels (formats, tasks, subjects, faiths, audiences), several per tool, derived at build
// time so every tool, including future ones, is tagged without hand edits. Sources, strongest first:
//   1. hand overrides (OVERRIDES below)        4. the tool's English name (src/messages/tools/<pack>/en.json)
//   2. the tool's pack and category            5. its extra search keywords (KEYWORDS below)
//   3. the words of its slug ("jpg-to-pdf")
// Display names live in src/messages/<locale>.json "tags" (English is the fallback for every locale).
// Server only: reads the English tool strings from disk.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Messages } from "./messages";
import { PACKS, TOOLS, type Category } from "./tools";
import { ATTR_TAGS, attrTagsOf, isAttrTag } from "./tool-meta";

type Rule = {
  id: string;
  /** Words (slug, English name or keyword words) or "two word" phrases (English name or keywords) that earn the tag. */
  words?: string[];
  packs?: string[];
  cats?: Category[];
  /** Only tools in these categories can earn it through words. */
  only?: Category[];
};

const w = (s: string) => s.split(" ");

/** Display order on a tool = rule order: formats, then tasks, then subjects and audiences. */
const RULES: Rule[] = [
  // Formats
  { id: "pdf", words: w("pdf pdfs"), cats: ["pdf"] },
  { id: "image", words: w("image images photo photos picture pictures screenshot png jpg jpeg webp gif svg heic bmp ico favicon avif tiff img"), cats: ["image"] },
  { id: "jpg", words: w("jpg jpeg") },
  { id: "png", words: w("png") },
  { id: "webp", words: w("webp") },
  { id: "svg", words: w("svg") },
  { id: "gif", words: w("gif") },
  { id: "heic", words: w("heic heif") },
  { id: "word", words: w("docx doc word-document"), packs: ["docs"] },
  { id: "excel", words: w("excel xlsx xls spreadsheet") },
  { id: "powerpoint", words: w("pptx ppt powerpoint slides") },
  { id: "json", words: w("json jsonl ndjson") },
  { id: "csv", words: w("csv tsv") },
  { id: "xml", words: w("xml") },
  { id: "yaml", words: w("yaml yml") },
  { id: "html", words: w("html") },
  { id: "css", words: w("css scss sass less tailwind") },
  { id: "javascript", words: w("js javascript typescript ts jsx tsx node") },
  { id: "python", words: w("python py pip") },
  { id: "sql", words: w("sql sqlite postgres postgresql mysql") },
  { id: "markdown", words: w("markdown md") },
  { id: "latex", words: w("latex tex bibtex katex"), packs: ["latex"] },
  { id: "audio", words: w("audio mp3 wav sound voice music ogg flac m4a aac metronome binaural tone radio") },
  { id: "video", words: w("video videos mp4 webm mov avi mkv youtube"), packs: ["subtitles"] },
  { id: "subtitles", words: w("subtitle subtitles srt vtt captions caption"), packs: ["subtitles"] },
  { id: "zip", words: w("zip gzip tar archive unzip") },
  { id: "base64", words: w("base64") },
  { id: "url", words: w("url urls link links utm slug uri") },
  { id: "qr", words: w("qr") },
  { id: "barcode", words: w("barcode ean upc") },
  { id: "regex", words: w("regex regexp") },
  { id: "color", words: w("color colors colour palette gradient hex rgb hsl cmyk pantone eyedropper") },
  { id: "font", words: w("font fonts typography typeface") },
  { id: "emoji", words: w("emoji emojis emoticon kaomoji") },
  { id: "text", words: w("text txt words word-counter characters paragraph sentence"), cats: ["text"] },
  // Tasks
  { id: "convert", words: w("converter convert conversion transliterate transliteration") },
  { id: "merge", words: w("merge merger combine join joiner concat stitch interleave") },
  { id: "split", words: w("split splitter") },
  { id: "compress", words: w("compress compressor compression optimizer optimize shrink minimize") },
  { id: "resize", words: w("resize resizer scale upscale") },
  { id: "crop", words: w("crop cropper trim trimmer") },
  { id: "rotate", words: w("rotate flip") },
  { id: "edit", words: w("editor edit studio"), cats: ["editors"] },
  { id: "generate", words: w("generator maker builder creator") },
  { id: "calculate", words: w("calculator calc estimator") },
  { id: "format", words: w("formatter beautifier prettify beautify prettier") },
  { id: "minify", words: w("minifier minify uglify") },
  { id: "validate", words: w("validator checker linter tester") },
  { id: "extract", words: w("extract extractor") },
  { id: "remove", words: w("remove remover cleaner delete strip eraser") },
  { id: "encode", words: w("encode encoder decode decoder escape unescape") },
  { id: "compare", words: w("diff compare comparison") },
  { id: "count", words: w("counter count") },
  { id: "random", words: w("random shuffle picker dice coin lottery spinner randomizer spin playing-card") },
  { id: "view", words: w("viewer inspector preview reader analyzer visualizer lookup detector finder reference") },
  { id: "device-test", words: w("webcam microphone mic speaker dead-pixel camera-test keyboard-tester click-speed speed-test leak-test gamepad touchscreen") },
  { id: "batch", words: w("batch bulk") },
  { id: "record", words: w("recorder record") },
  { id: "ocr", words: w("ocr scan scanner"), packs: ["ocr"] },
  { id: "timer", words: w("timer stopwatch countdown pomodoro") },
  { id: "calendar", words: w("calendar calendars almanac panchang hijri planner-calendar") },
  { id: "planner", words: w("planner plan timetable schedule scheduler tracker routine") },
  { id: "game", words: w("game games sudoku chess puzzle crossword wordle tetris snake minesweeper solitaire 2048 tic-tac-toe memory-game trivia"), packs: ["games-sc", "arcade-sc"] },
  { id: "quiz", words: w("quiz trivia personality") , packs: ["party-sc"] },
  // Subjects
  { id: "effects", words: w("filter effect grain sepia vignette hue gamma blur sharpen noise grayscale invert pixelate tint duotone glitch posterize edge halftone emboss"), only: ["image", "design", "media"] },
  { id: "mockup", words: w("mockup frame window"), packs: ["mockups"] },
  { id: "case", words: w("case lowercase uppercase") },
  { id: "fancy-text", words: w("upside strikethrough small bubble fancy bold italic cursive zalgo mirror wide vaporwave") },
  { id: "lines", words: w("lines line sort whitespace duplicate replace") },
  { id: "web-dev", words: w("http browser user-agent mime query headers htaccess cookie cors meta favicon webhook") },
  { id: "seo", words: w("seo serp sitemap robots meta-tags keyword keywords schema canonical") },
  { id: "api", words: w("api rest graphql openapi swagger endpoint webhook curl postman") },
  { id: "network", words: w("dns ip network subnet cidr whois mx ping port ipv4 ipv6 mac"), packs: ["network", "network-2"] },
  { id: "devops", words: w("docker kubernetes k8s nginx ci yaml-pipeline terraform ansible cron systemd helm"), packs: ["devops"] },
  { id: "git", words: w("git commit semver gitignore github") },
  { id: "documents", words: w("invoice receipt order note slip report quotation quote letter certificate resume contract estimate") },
  { id: "password", words: w("password passwords passphrase pin totp 2fa") },
  { id: "security", words: w("encrypt decrypt hash jwt hmac md5 sha bcrypt unlock protect redact cipher"), cats: ["security"] },
  { id: "time", words: w("time timer date clock stopwatch countdown timestamp timezone age calendar cron days week duration leap weekday"), packs: ["tk-dates"] },
  { id: "money", words: w("loan mortgage interest tax vat profit margin invoice salary currency discount tip price budget roi bill payroll savings amount expense compound investment retirement inflation emi sip paycheck debt stock dividend bitcoin satoshi"), packs: ["finance", "finance-2", "tk-finance", "tk-saas"] },
  { id: "cryptocurrency", words: w("bitcoin btc satoshi ethereum crypto-currency cryptocurrency blockchain") },
  { id: "health", words: w("bmi calorie calories bmr pregnancy ovulation water sleep heart pace body fasting bac egfr protein macro fitness"), packs: ["health"] },
  { id: "math", words: w("math percentage percent fraction equation prime factorial matrix scientific average statistics gcd lcm roman binary number numbers quadratic deviation ratio golden algebra geometry graphing calculus root derivative integral rounding significant"), packs: ["tk-math", "math-2", "eng-math"] },
  { id: "units", words: w("unit units pressure energy angle torque force frequency temperature length metric imperial fahrenheit celsius shoe-size") },
  { id: "physics", words: w("physics velocity acceleration momentum projectile kinematics density gravity pendulum newton"), packs: ["eng-thermofluids"] },
  { id: "chemistry", words: w("chemistry molarity molar periodic element elements stoichiometry molecular ph") },
  { id: "electrical", words: w("electrical ohm voltage resistor capacitor inductor ampere circuit led wattage"), packs: ["eng-electrical"] },
  { id: "social", words: w("instagram youtube linkedin twitter tiktok facebook pinterest social hashtag hashtags thread reddit whatsapp threads"), packs: ["social", "social-2", "creator", "tk-social"] },
  { id: "email", words: w("email emails mail smtp spf dkim dmarc inbox newsletter mx") },
  { id: "marketing", words: w("utm campaign ads marketing outreach cold lead leads funnel ctr cpc cpm roas landing copywriting"), packs: ["outreach", "outreach-2"] },
  { id: "ai", words: w("ai gpt chatgpt prompt llm openai claude gemini"), packs: ["ai-writing", "tk-ai", "tk-ai-dev", "tk-ai-data", "tk-ai-pdf", "tk-ai-image", "tk-byok"] },
  { id: "writing", words: w("writing essay paraphrase paraphraser grammar rewrite rewriter summarizer story poem blog headline readability"), packs: ["ai-writing"] },
  { id: "typing", words: w("typing wpm keyboard"), packs: ["typing"] },
  { id: "music", words: w("music metronome tuner chord chords bpm piano guitar drum drums binaural radio") },
  { id: "productivity", words: w("pomodoro focus todo habit kanban timesheet"), packs: ["focus", "tk-productivity"] },
  { id: "home", words: w("paint flooring tile concrete square-footage mulch gravel fence roof wallpaper carpet drywall") },
  { id: "cooking", words: w("cooking recipe kitchen baking oven grams cups tablespoons ingredient"), packs: ["tk-kitchen"] },
  { id: "pets", words: w("dog cat pet puppy kitten") },
  { id: "party", words: w("party"), packs: ["party-sc"] },
  { id: "astronomy", words: w("moon moonrise moonset sun sunrise sunset solstice equinox eclipse planet planets sky"), packs: ["sky-calendar"] },
  { id: "astrology", words: w("zodiac horoscope astrology numerology kundli rashi nakshatra bazi tarot kua omikuji i-ching") },
  // Faiths (pack first, then words so faith tools in other packs are found too)
  { id: "islamic", words: w("islamic muslim quran quranic hijri qibla namaz salah salat ramadan zakat tasbih dua duas hajj umrah eid surah adhan azan"), packs: ["islamic", "islamic-2", "quran"] },
  { id: "quran", words: w("quran quranic surah ayah koran"), packs: ["quran"] },
  { id: "prayer", words: w("prayer prayers namaz salah salat qibla rosary adhan azan novena") },
  { id: "hindu", words: w("hindu panchang tithi rahu choghadiya diwali navratri ekadashi muhurat vedic"), packs: ["hindu", "hindu-2"] },
  { id: "jewish", words: w("jewish hebrew shabbat torah parsha omer passover yom kosher"), packs: ["jewish"] },
  { id: "christian", words: w("christian bible easter rosary lent advent liturgical saint saints psalm gospel catholic orthodox"), packs: ["christian"] },
  { id: "bible", words: w("bible biblical psalm gospel scripture") , only: ["faith"] },
  { id: "buddhist", words: w("buddhist buddha uposatha poya dharma tibetan"), packs: ["buddhist"] },
  { id: "sikh", words: w("sikh gurmukhi nanakshahi gurpurab"), packs: ["sikh"] },
  { id: "east-asian", words: w("chinese lunar korean japanese vietnamese"), packs: ["east-asian"], only: ["faith"] },
  // Audiences
  { id: "developer", cats: ["developer"], packs: ["dev-format", "dev-validate", "codegen", "database", "data-2", "data-3"] },
  { id: "student", words: w("gpa grade grades flashcard flashcards exam school homework citation bibliography study student cgpa sgpa"), packs: ["tk-study", "study"] },
  { id: "engineering", cats: ["engineering"] },
];

/** Hand overrides: tags to add to or drop from a tool when the rules get it wrong. */
const OVERRIDES: Record<string, { add?: string[]; remove?: string[] }> = {
  "countdown-timer": { add: ["calendar"] },
  "prayer-times": { add: ["time"] },
  "qibla-finder": { add: ["prayer"] },
  "tasbih-counter": { add: ["prayer"] },
  "invoice-generator": { add: ["money"] },
  "word-counter": { add: ["text", "writing"] },
  "character-counter": { add: ["text", "writing"] },
  "image-to-text": { add: ["ocr"] },
  "ocr-pdf": { add: ["ocr"] },
  "public-holidays": { add: ["calendar"] },
  "hebrew-calendar": { add: ["calendar"] },
  // "lead acid" is a battery type, not a sales lead
  "battery-calculator": { remove: ["marketing"] },
};

/**
 * Extra English search words per tool (everyday names, spellings and abbreviations people type that are not in
 * the tool's name). They go into the search index and also feed the tag rules above.
 */
export const KEYWORDS: Record<string, string> = {
  "ai-model-prices": "ai model prices, llm pricing, token cost calculator, openrouter models, gpt price, claude price, gemini price, compare llm, cost per million tokens, context window",
  "favicon-grabber": "favicon, favicon grabber, get favicon, website icon, site logo, download favicon, ico, apple touch icon, domain icon, bulk favicons",
  "book-lookup": "book lookup isbn lookup isbn scanner book search open library book citation barcode book finder reading list",
  "domain-availability-checker": "domain availability domain checker domain search is domain available domain name ideas bulk domain check rdap tld",
  "wayback-machine": "wayback machine internet archive archive.org archived page old version of website dead link snapshot",
  "discord-timestamp": "discord timestamp hammertime discord time unix discord time zone event time <t:> relative time",
  "snippet-stash": "code snippets snippet manager gist code stash snippet library save code",
  "remove-formatting": "markdown to plain text md to txt strip markdown remove markdown markdown to text html to text clear formatting",
  "crypto-prices": "crypto prices bitcoin price ethereum price coin market cap cryptocurrency tracker watchlist coingecko",
  "chord-finder": "chord chords guitar chords ukulele chords piano chords chord finder chord namer capo tab fingering music theory",
  "large-type": "large type big text fullscreen text sign display marquee led banner show text big letters spell password qr",
  "tap-tempo": "tap tempo bpm beats per minute tempo finder beat detector song bpm counter",
  "icon-search": "icon icons svg iconify lucide tabler material heroicons phosphor open source react",
  "brand-logos": "logo logos brand brands svg icon simple icons social trademark",
  "year-progress": "year progress percent complete how much of the year left life in weeks life calendar memento mori countdown days left month week day",
  "printable-calendar": "calendar printable print month year 2026 2027 2028 week numbers holidays wall desk planner pdf",
  "dictionary": "dictionary define definition meaning thesaurus synonym synonyms antonym antonyms rhyme rhymes rhyming pronunciation crossword word",
  "todo-list": "todo checklist task list tasks due date priority subtasks",
  "kanban-board": "kanban trello board cards columns project tasks",
  "sticky-notes": "sticky notes post-it whiteboard board ideas",
  "daily-planner": "planner printable schedule day agenda hourly",
  "vision-board-maker": "vision board mood board moodboard dream board goals 2027 new year collage wallpaper manifestation",
  "year-planner": "year planner yearly goals new year resolutions 2027 annual printable",
  "party-planner": "party planner birthday wedding baby shower event checklist guest list rsvp budget",
  "greeting-card-maker": "greeting card birthday card new year card christmas eid diwali valentine printable foldable",
  "invitation-maker": "invitation invite birthday party wedding rsvp save the date printable",
  "secret-santa-generator": "secret santa gift exchange draw names white elephant kris kringle",
  "weekly-planner": "planner printable schedule week agenda hourly",
  "goal-tracker": "goal tracker progress target milestones okr habit",
  "mind-map-maker": "mind map mindmap brainstorm outline diagram ideas",
  "serp-snippet-preview": "seo google search result snippet title meta description pixel width preview",
  "on-page-seo-checker": "seo audit html meta tags headings alt text canonical",
  "redirect-generator": "seo 301 redirect htaccess nginx caddy vercel netlify cloudflare",
  "hreflang-generator": "seo international language country alternate sitemap",
  "llms-txt-generator": "seo ai llm assistants markdown site map",
  "merge-pdf": "join combine pdfs",
  "split-pdf": "separate pages",
  "pdf-compress": "shrink reduce size smaller",
  "image-compressor": "shrink reduce size smaller photo",
  "pdf-to-word": "doc docx",
  "docx-to-pdf": "word doc to pdf",
  "excel-to-csv": "xls xlsx",
  "jpg-to-pdf": "jpeg photo to pdf",
  "image-to-text": "ocr scan extract text",
  "password-generator": "strong random pass",
  "qr-code-generator": "qr code maker",
  "invoice-generator": "bill receipt",
  "emi-calculator": "loan installment",
  "battery-calculator": "mah to wh, wh to mah, ah to wh, milliamp hours, watt hours, amp hours, battery life, battery runtime, ups runtime, charging, power bank, airline limit, lithium, lifepo4, lead acid, 18650, series parallel pack, inverter",
  "remove-duplicate-lines": "dedupe unique remove duplicates",
  "hash-generator": "md5 sha1 sha256 sha512 checksum",
  "typing-test": "typing speed wpm",
  "stopwatch": "stop watch lap",
  "timer": "countdown alarm",
  "prayer-times": "namaz salah salat azan adhan fajr dhuhr asr maghrib isha",
  "qada-prayer-calculator": "namaz qaza missed prayers",
  "qibla-finder": "kaaba mecca makkah direction compass kibla",
  "quran": "koran quran mushaf read holy book",
  "quran-search": "koran verse ayah",
  "ramadan-timetable": "ramzan ramadhan sehri suhoor iftar fasting roza",
  "tasbih-counter": "tasbeeh dhikr zikr misbaha prayer beads",
  "zakat-calculator": "zakah charity nisab",
  "hijri-calendar": "islamic calendar muslim calendar",
  "panchang": "panchangam hindu almanac tithi nakshatra yoga karana",
  "tithi-today": "hindu lunar day",
  "hebrew-calendar": "jewish calendar",
  "shabbat-times": "sabbath candle lighting havdalah",
  "easter-date-calculator": "easter sunday",
  "bible-reader": "holy bible scripture",
  "rosary-guide": "catholic prayer beads mysteries",
  "chinese-zodiac-calculator": "chinese horoscope animal year",
  "nakshatra-rashi-finder": "birth star moon sign",
  "unit-converter": "units measurement metric imperial",
  "currency-converter": "exchange rate forex money",
  "age-calculator": "birthday how old",
  "bmi-calculator": "body mass index weight",
  "pomodoro-timer": "focus timer",
  "remove-background": "background remover transparent",
  "heic-to-jpg": "iphone photo",
};

/** Tag ids that need at least this many tools to exist (avoids one-tool tag pages). */
const MIN_TOOLS = 3;
/** Tags kept per tool (search uses them all; tool pages show the first few). */
const MAX_PER_TOOL = 8;

/** Lowercase English words, plus "two word" phrases, for rule matching. */
function wordsOf(...texts: string[]) {
  const out = new Set<string>();
  for (const text of texts) {
    const ws = text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
    for (let i = 0; i < ws.length; i++) {
      out.add(ws[i]);
      if (i + 1 < ws.length) out.add(`${ws[i]}-${ws[i + 1]}`);
    }
  }
  return out;
}

/** English tool names, read once from the pack string files (build time). */
function englishNames(): Map<string, string> {
  const out = new Map<string, string>();
  for (const { pack } of PACKS) {
    const file = join(process.cwd(), "src", "messages", "tools", pack, "en.json");
    if (!existsSync(file)) continue;
    try {
      for (const [slug, v] of Object.entries(JSON.parse(readFileSync(file, "utf8")) as Record<string, { name?: string }>)) if (v?.name) out.set(slug, v.name);
    } catch {}
  }
  return out;
}

const ORDER = new Map(RULES.map((r, i) => [r.id, i]));
const raw = new Map<string, string[]>();
const attrs = new Map<string, string[]>();
const NAMES = englishNames();
for (const t of TOOLS) {
  const slugW = t.slug.split("-");
  const ws = wordsOf(t.slug.replace(/-/g, " "), NAMES.get(t.slug) ?? "", KEYWORDS[t.slug] ?? "");
  const ids = new Set<string>();
  for (const r of RULES) {
    if (r.cats?.includes(t.category) || r.packs?.includes(t.pack)) ids.add(r.id);
    else if (r.words && (!r.only || r.only.includes(t.category)) && r.words.some((x) => ws.has(x))) ids.add(r.id);
  }
  // "x-to-y" slugs convert, whatever the English name says ("Countdown to a Date" does not).
  if (/^[a-z0-9]+(-[a-z0-9]+)?-to-[a-z0-9]+/.test(t.slug) && !/^(countdown|time|how|back|days|road)-/.test(t.slug)) ids.add("convert");
  if (slugW.includes("to") && t.category === "image") ids.add("convert");
  const o = OVERRIDES[t.slug];
  for (const id of o?.add ?? []) ids.add(id);
  for (const id of o?.remove ?? []) ids.delete(id);
  raw.set(t.slug, [...ids].sort((a, b) => (ORDER.get(a) ?? 999) - (ORDER.get(b) ?? 999)));
  attrs.set(t.slug, attrTagsOf(t.slug));
}
const count = new Map<string, number>();
for (const ids of [...raw.values(), ...attrs.values()]) for (const id of ids) count.set(id, (count.get(id) ?? 0) + 1);

/** Every tag with enough tools, in display order. */
// Attribute tags (free/paid, local/cloud) exist as soon as one tool has them.
export const TAGS: string[] = [...ATTR_TAGS.filter((id) => count.has(id)), ...RULES.map((r) => r.id).filter((id) => (count.get(id) ?? 0) >= MIN_TOOLS)];
const LIVE = new Set(TAGS);

const BY_TOOL = new Map<string, string[]>();
for (const [slug, ids] of raw) BY_TOOL.set(slug, ids.filter((id) => LIVE.has(id)).slice(0, MAX_PER_TOOL));

/** Topic tags (formats, tasks, subjects, audiences). */
export const tagsOf = (slug: string) => BY_TOOL.get(slug) ?? [];
/** Attribute tags (pricing, runtime) followed by topic tags. */
export const allTagsOf = (slug: string) => [...(attrs.get(slug) ?? []), ...tagsOf(slug)];
export const toolsTagged = (tag: string) => TOOLS.filter((t) => allTagsOf(t.slug).includes(tag));
export const tagCount = (tag: string) => (LIVE.has(tag) ? count.get(tag)! : 0);
/** Most-used tags first, for "popular tags" rows. */
export const POPULAR_TAGS = TAGS.filter((t) => !isAttrTag(t)).sort((a, b) => tagCount(b) - tagCount(a));
/** Tags so broad that sharing one says little about two tools being related. */
export const BROAD_TAGS = new Set(["convert", "generate", "calculate", "view", "edit", "validate", "developer", "engineering", "text", "time", "math", "image", "pdf"]);
/** Extra English search words for a tool ("" if none). */
export const keywordsOf = (slug: string) => KEYWORDS[slug] ?? "";

/** Localised tag name (English when the locale has none yet). */
export const tagName = (m: Pick<Messages, "tags">, id: string) => (m.tags as Record<string, string>)[id] ?? id;
