// Gitmoji search and commit message composer. Data: gitmoji-data.ts (MIT, gitmoji project).
import { GITMOJIS, type Gitmoji } from "./gitmoji-data";

export { GITMOJIS, type Gitmoji };

/** Extra words people search with (our own list), keyed by gitmoji code. */
const KEYWORDS: Record<string, string> = {
  art: "format style structure prettier tidy",
  zap: "performance speed fast optimize perf",
  fire: "remove delete clean dead code",
  bug: "fix bugfix issue error broken",
  ambulance: "hotfix critical urgent production",
  sparkles: "feature feat new add",
  memo: "docs documentation readme comment",
  rocket: "deploy release ship",
  lipstick: "ui style css design look",
  tada: "init initial first begin start",
  white_check_mark: "test tests passing spec unit",
  lock: "security vulnerability privacy",
  closed_lock_with_key: "secret secrets env key token",
  bookmark: "release tag version",
  rotating_light: "lint warning compiler eslint",
  construction: "wip work in progress",
  green_heart: "ci build pipeline fix ci",
  arrow_down: "downgrade dependency deps",
  arrow_up: "upgrade dependency deps bump",
  pushpin: "pin dependency lock version",
  construction_worker: "ci build system github actions",
  chart_with_upwards_trend: "analytics tracking metrics",
  recycle: "refactor restructure cleanup",
  heavy_plus_sign: "add dependency install",
  heavy_minus_sign: "remove dependency uninstall",
  wrench: "config configuration settings",
  hammer: "script scripts tooling dev",
  globe_with_meridians: "i18n l10n translation locale internationalization",
  pencil2: "typo spelling",
  poop: "bad code hack smell",
  rewind: "revert undo rollback",
  twisted_rightwards_arrows: "merge branch",
  package: "build compiled package",
  alien: "external api change",
  truck: "move rename path",
  page_facing_up: "license",
  boom: "breaking change major",
  bento: "assets images icons",
  wheelchair: "accessibility a11y aria",
  bulb: "comment comments source",
  beers: "drunk",
  speech_balloon: "text copy strings literals",
  card_file_box: "database db migration schema sql",
  loud_sound: "logs logging add log",
  mute: "remove logs logging",
  busts_in_silhouette: "contributors authors",
  children_crossing: "ux usability user experience",
  building_construction: "architecture structure",
  iphone: "responsive mobile",
  clown_face: "mock mocks",
  egg: "easter egg",
  see_no_evil: "gitignore ignore",
  camera_flash: "snapshot snapshots",
  alembic: "experiment experimental",
  mag: "seo search",
  label: "types typescript type",
  seedling: "seed seeds data",
  triangular_flag_on_post: "feature flag flags toggle",
  goal_net: "catch errors error handling",
  dizzy: "animation animations transition",
  wastebasket: "deprecate deprecated cleanup",
  passport_control: "auth authorization roles permissions",
  adhesive_bandage: "simple fix small patch",
  monocle_face: "data exploration inspect",
  coffin: "dead code remove",
  test_tube: "failing test",
  necktie: "business logic",
  stethoscope: "healthcheck health",
  bricks: "infrastructure infra",
  technologist: "developer experience dx",
  money_with_wings: "sponsor sponsorship funding",
  thread: "concurrency async threads workers",
  safety_vest: "validation validate",
  airplane: "offline support",
};

/** Conventional Commits type that fits a gitmoji (our mapping; used only when the person asks for a type). */
export const CONVENTIONAL: Record<string, string> = {
  sparkles: "feat", tada: "feat", triangular_flag_on_post: "feat", airplane: "feat", alien: "feat", children_crossing: "feat", iphone: "feat", wheelchair: "feat", globe_with_meridians: "feat", loud_sound: "feat", chart_with_upwards_trend: "feat", passport_control: "feat", safety_vest: "feat", dizzy: "feat", mag: "feat", stethoscope: "feat", money_with_wings: "chore",
  bug: "fix", ambulance: "fix", adhesive_bandage: "fix", pencil2: "fix", lock: "fix", closed_lock_with_key: "fix", goal_net: "fix", green_heart: "ci", rotating_light: "fix",
  memo: "docs", bulb: "docs", page_facing_up: "docs", busts_in_silhouette: "docs", speech_balloon: "docs",
  art: "style", lipstick: "style",
  recycle: "refactor", truck: "refactor", building_construction: "refactor", fire: "refactor", coffin: "refactor", wastebasket: "refactor", poop: "refactor", label: "refactor", necktie: "refactor", thread: "refactor", mute: "refactor",
  zap: "perf",
  white_check_mark: "test", test_tube: "test", clown_face: "test", camera_flash: "test",
  construction_worker: "ci",
  package: "build", heavy_plus_sign: "build", heavy_minus_sign: "build", arrow_up: "build", arrow_down: "build", pushpin: "build", bricks: "build",
  rocket: "chore", bookmark: "chore", wrench: "chore", hammer: "chore", see_no_evil: "chore", seedling: "chore", card_file_box: "chore", bento: "chore", construction: "chore", technologist: "chore", egg: "chore", beers: "chore", monocle_face: "chore", alembic: "chore",
  rewind: "revert", twisted_rightwards_arrows: "chore", boom: "feat",
};

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** Rank gitmojis for a query: exact code, code prefix, then words in description and keywords. */
export function search(q: string, list: Gitmoji[] = GITMOJIS): Gitmoji[] {
  const s = q.trim().toLowerCase().replace(/^:|:$/g, "");
  if (!s) return list;
  if ([...s].some((ch) => ch.codePointAt(0)! > 0x2000)) {
    const hit = list.filter((g) => g[0].replace(/\uFE0F/g, "") === s.replace(/\uFE0F/g, ""));
    if (hit.length) return hit;
  }
  const qs = words(s);
  const scored: [number, Gitmoji][] = [];
  for (const g of list) {
    const [, code, desc] = g;
    let score = 0;
    if (code === s) score += 100;
    else if (code.startsWith(s)) score += 50;
    else if (s.length >= 3 && code.includes(s)) score += 25;
    const dw = words(desc);
    const kw = words(KEYWORDS[code] ?? "");
    let all = true;
    for (const w of qs) {
      const kwExact = kw.includes(w);
      const kwPre = !kwExact && kw.some((x) => x.startsWith(w) || (w.length >= 4 && w.startsWith(x) && x.length >= 4));
      const inDesc = dw.some((x) => x.startsWith(w));
      const inCode = w.length >= 3 && code.includes(w);
      if (kwExact) score += 12;
      if (kwPre) score += 7;
      if (inDesc) score += 6;
      if (inCode) score += 4;
      if (!kwExact && !kwPre && !inDesc && !inCode) all = false;
    }
    if (score && (all || code.includes(s))) scored.push([score, g]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}

// How many gitmojis share each keyword, so rare words ("typo") outweigh common ones ("fix").
const DF = new Map<string, number>();
for (const g of GITMOJIS) for (const w of new Set(words(KEYWORDS[g[1]] ?? ""))) DF.set(w, (DF.get(w) ?? 0) + 1);

/** Best gitmoji for a commit message the person is typing ("fix typo in docs" gives pencil2). */
export function suggestFor(message: string): Gitmoji[] {
  const ws = words(message).filter((w) => w.length > 2 || ["ci", "ui", "ux", "db", "dx"].includes(w));
  if (!ws.length) return [];
  const score = new Map<string, number>();
  for (const g of GITMOJIS) {
    const kw = words(KEYWORDS[g[1]] ?? "");
    const dw = words(g[2]);
    let s = 0;
    ws.forEach((w, i) => {
      const weight = i === 0 ? 1.5 : 1; // the first word ("fix", "add", "remove") says a lot
      const k = kw.find((x) => x === w || (w.length >= 5 && x.length >= 4 && (w.startsWith(x) || x.startsWith(w))));
      if (k) s += (6 / (DF.get(k) ?? 1)) * weight;
      else if (dw.includes(w)) s += 0.5 * weight;
    });
    if (s) score.set(g[1], s);
  }
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([code]) => GITMOJIS.find((g) => g[1] === code)!);
}

export type ComposeOpts = { style: "emoji" | "code"; type: boolean; scope: string; subject: string; body: string; breaking: boolean };
export function compose(g: Gitmoji | null, o: ComposeOpts): string {
  const mark = g ? (o.style === "code" ? `:${g[1]}:` : g[0]) : "";
  let head = "";
  if (o.type && g) {
    const ty = CONVENTIONAL[g[1]] ?? "chore";
    head = `${ty}${o.scope.trim() ? `(${o.scope.trim()})` : ""}${o.breaking ? "!" : ""}: `;
  } else if (o.scope.trim()) head = `(${o.scope.trim()}) `;
  const subject = o.subject.trim();
  const first = [mark, head + subject].filter(Boolean).join(" ").trim();
  const body = o.body.trim();
  const footer = o.breaking && body.indexOf("BREAKING CHANGE") < 0 ? "BREAKING CHANGE: describe what breaks and how to migrate." : "";
  return [first, body, footer].filter(Boolean).join("\n\n");
}

/** Shell-safe `git commit` command for the message (single quotes, one -m per paragraph). */
export function gitCommand(message: string): string {
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  return "git commit " + message.split(/\n{2,}/).map((p) => `-m ${q(p)}`).join(" ");
}
