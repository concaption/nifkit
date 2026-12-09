// Fantasy name engine: original syllable tables per invented culture, phrase templates for places,
// taverns, ships and guilds, and a character-level Markov model trained on the user's own names.
// No list here is copied from any book, game or website; a blocklist rejects well-known franchise
// names (and a few rude words) that a random combination could land on by chance.
import { type Rng, between, chance, pick, seeded } from "./rng";

export type Gender = "any" | "m" | "f" | "n";
export type NameKind = "character" | "place" | "tavern" | "ship" | "guild";
export type NameLength = "short" | "medium" | "long";
export type GuildType = "any" | "merchants" | "thieves" | "mages" | "mercenaries" | "crafters" | "explorers" | "adventurers";

const w = (s: string) => s.split(" ").map((x) => (x === "_" ? "" : x));

type Culture = {
  id: string;
  onsets: string[];
  nuclei: string[];
  codas: string[];
  coda: number; // chance a stem syllable closes with a coda
  end: { m: string[]; f: string[]; n: string[] };
  apostrophe?: number;
  familyFirst?: boolean;
  surname: (r: Rng, g: "m" | "f" | "n", c: Culture, len: NameLength) => string;
  place: (r: Rng, c: Culture) => string;
};

const VOWELS = "aeiouyáéíóúäöü";
const isV = (ch: string) => VOWELS.includes(ch.toLowerCase());
const cap = (s: string) => s.replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
const capFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Join two name parts, smoothing vowel-vowel and heavy consonant junctions. */
export function join(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  const la = a[a.length - 1],
    fb = b[0];
  if (isV(la) && isV(fb)) {
    const stripped = a.replace(/[aeiouy]+$/i, "");
    return (stripped.length >= 2 ? stripped : a.slice(0, -1) || a) + b;
  }
  if (!isV(la) && !isV(fb)) {
    const tail = a.match(/[^aeiouy]+$/i)?.[0] ?? "";
    const head = b.match(/^[^aeiouy]+/i)?.[0] ?? "";
    if (tail.length + head.length > 3 || tail === head) return a.slice(0, a.length - tail.length) + b;
  }
  return a + b;
}

function syllable(r: Rng, c: Culture, first: boolean, last: boolean) {
  let on = pick(r, c.onsets);
  if (!first && !on) on = pick(r, c.onsets) || pick(r, c.onsets);
  const nu = pick(r, c.nuclei);
  const co = !last && chance(r, c.coda) ? pick(r, c.codas) : "";
  return on + nu + co;
}

const SYL: Record<NameLength, [number, number]> = { short: [1, 1], medium: [1, 2], long: [2, 3] };

/** A stem of n syllables in the culture's sound. */
function stem(r: Rng, c: Culture, n: number) {
  let s = "";
  for (let i = 0; i < n; i++) {
    const part = syllable(r, c, i === 0, i === n - 1);
    s = s && c.apostrophe && chance(r, c.apostrophe) ? s + "'" + part : join(s, part);
  }
  return s;
}

/** Rude words a random roll must never spell, inside or as a whole word. */
const RUDE = /fuck|fuk|shit|cunt|nigg|fag|rape|cock|dick|piss|twat|slut|whore|kkk|nazi|hitler|^(anus|tit|tits|cum|ass|arse|poo|wank)$/i;
/** Shapes that read badly in a syllabic name: a letter three times, four consonants or vowels in a row. */
const SHAPE = /(.)\1\1|[^aeiouy'\s-]{4}|[aeiou]{4}/i;
const BAD = { test: (s: string) => RUDE.test(s) || SHAPE.test(s) };

/** Names from books, films and games that a random roll could reproduce; never shown. */
const BLOCK = new Set(
  (
    "alduin paarthurnax smaug tiamat bahamut drogon viserion rhaegal glaurung ancalagon deathwing alexstrasza nefarian onyxia ysera saphira toothless spyro falkor vermithrax " +
    "azazel asmodeus mephisto beelzebub baal lilith belial mammon moloch abaddon lucifer diablo baphomet mephistopheles astaroth belphegor leviathan samael pazuzu " +
    "legolas galadriel elrond arwen thranduil gandalf frodo bilbo samwise aragorn gimli thorin balin dwalin durin sauron saruman gollum elendil isildur feanor luthien " +
    "thrall garrosh grommash durotan orgrim gul'dan ganondorf zelda link drizzt elminster raistlin tanis geralt ciri yennefer triss dovahkiin ulfric tyrion daenerys " +
    "ironforge bronzebeard oakenshield ironfoot firebeard stonefoot longbeard broadbeam wildhammer battlehammer doomhammer hellscream bloodhoof blackrock " +
    "greenhill underhill baggins brandybuck took proudfoot burrows bracegirdle hornblower gamgee"
  ).split(" "),
);
const BLOCK_PHRASE = [
  "prancing pony", "leaky cauldron", "green dragon", "drunken clam", "winking skeever", "bannered mare", "sleeping giant", "yawning portal", "hog's head", "three broomsticks",
  "slaughtered lamb", "mended drum", "broken drum", "salty spitoon", "black pearl", "flying dutchman", "going merry", "thousand sunny", "jolly roger", "dawn treader",
  "dark brotherhood", "silver hand", "golden company", "iron bank", "faceless men", "black company", "second sons", "night's watch", "order of the phoenix", "companions",
];

export function blocked(name: string): boolean {
  const low = name.toLowerCase().replace(/^the /, "");
  if (low.split(/[\s-]+/).some((p) => BLOCK.has(p))) return true;
  if (BLOCK_PHRASE.some((p) => low.includes(p))) return true;
  return low.split(/[\s'-]+/).some((p) => RUDE.test(p));
}

/** A given name: a stem plus a gendered ending, re-rolled until it reads well. */
export function givenName(r: Rng, c: Culture, g: Gender, len: NameLength): string {
  const gg: "m" | "f" | "n" = g === "any" ? pick(r, ["m", "f", "m", "f", "n"] as const) : g;
  for (let i = 0; i < 40; i++) {
    const [lo, hi] = SYL[len];
    const st = stem(r, c, between(r, lo, hi));
    const name = join(st, pick(r, c.end[gg]));
    const core = name.replace(/'/g, "");
    const maxLen = len === "short" ? 7 : len === "medium" ? 10 : 13;
    if (core.length < 3 || core.length > maxLen) continue;
    if (BAD.test(core) || blocked(name) || /^[iuy][aeiouy]/i.test(core)) continue;
    return capFirst(name);
  }
  return capFirst(join(stem(r, c, 1), c.end[gg][0]));
}

function compound(r: Rng, pre: string[], suf: string[]) {
  for (let i = 0; i < 20; i++) {
    const p = pick(r, pre),
      s = pick(r, suf);
    if (p.toLowerCase().endsWith(s.toLowerCase().slice(0, 2))) continue;
    const name = p + s;
    if (!blocked(name)) return name;
  }
  return pick(r, pre) + pick(r, suf);
}

function epithet(r: Rng, list: string[]) {
  return pick(r, list);
}

const placeOf = (feature: string[], featureFirst = false) => (r: Rng, c: Culture) => {
  const root = capFirst(join(stem(r, c, between(r, 1, 2)), pick(r, c.end.n)));
  if (!feature.length || chance(r, 0.55)) {
    const suf = (c as Culture & { placeSuffix?: string[] }).placeSuffix;
    return suf?.length ? capFirst(join(stem(r, c, between(r, 1, 2)), pick(r, suf))) : root;
  }
  const f = pick(r, feature);
  return featureFirst ? `${f} ${root}` : `${root} ${f}`;
};

type CultureDef = Omit<Culture, "place"> & { placeSuffix: string[]; features: string[]; featureFirst?: boolean };

function make(d: CultureDef): Culture {
  const c = d as Culture & CultureDef;
  c.place = placeOf(d.features, d.featureFirst);
  return c;
}

const ELF_PRE = w("Moon Star Dawn Silver Leaf Mist Sun Willow Dusk Night Wind Brook Thorn Frost River Ash Fern Glimmer");
const ELF_SUF = w("whisper song bloom shade weaver runner glade fall breeze gleam bough petal light sky crown veil");
const DWARF_PRE = w("Iron Stone Ember Anvil Granite Deep Coal Copper Flint Hammer Rune Ash Slate Gem Cinder Bronze Boulder Grey Steel Bright Torch Lode Barrel Mountain");
const DWARF_SUF = w("beard fist forge shield helm delver breaker mantle brow hand axe vein braid hewer born bellow grip mason keeper maul");
const ORC_PRE = w("Skull Blood Bone Iron Tusk Ash Gore Black Broken Red Rot Grim Spine Bile Scar Ember Rust Mud Gut Fang");
const ORC_SUF = w("splitter fang maw render tooth crusher eye hide howl gnasher ripper biter grinder snarl cleaver jaw");
const ORC_EPI = ["the Cruel", "the Unbroken", "Red-Hand", "the Loud", "the Hungry", "the Scarred", "Twice-Born", "the Grinning", "Iron-Jaw", "the Last", "One-Ear", "the Patient"];
const NORSE_EPI = ["the Bold", "the Tall", "the Fair", "the Unyielding", "Far-Traveller", "the Quiet", "Shield-Breaker", "Wolf-Friend", "the Red", "Sea-Born", "Raven-Eyed", "Frost-Beard", "the Wise"];
const HALF_PRE = w("Thistle Butter Honey Apple Tea Hedge Burrow Green Moss Barley Clover Fern Bramble Pipe Plum Puddle Mug Bun Pickle Copper Hazel Sweet Warm Brook");
const HALF_SUF = w("bottom foot hill bank dale wick kettle brook leaf cup button toes bottle gather hearth sock field pot whistle");
const DRAGON_EPI = ["the Ashen", "the Gilded", "the Eternal", "the Scaled", "the Unsleeping", "Storm-Wing", "Ember-Eye", "the Hoard-Keeper", "the Pale", "the Thrice-Crowned", "Sky-Render", "the Ancient", "the Sunderer", "the Verdant", "the Obsidian", "Tide-Born"];
const FIEND_EPI = ["the Unbound", "the Hollow-Voiced", "of the Ninth Gate", "the Smouldering", "the Pale", "the Forsworn", "the Hungering", "the Chain-Bound", "the Whispering", "Cinder-Crowned", "the Thousand-Eyed", "of the Ashen Court"];

export const CULTURES: Culture[] = [
  make({
    id: "elvish",
    onsets: w("l l th f n s r r v m c g sh y h _ _ _"),
    nuclei: w("a a e e i i ae ia ie ea ei o ai y"),
    codas: w("l n r th s nd ll nn"),
    coda: 0.35,
    end: { m: w("ion as ir oth andel eron aril ien orin ethor ilas andar"), f: w("iel wyn ara ielle yra esse ithe ia ena elle iwen aleth"), n: w("ae is eth ael ys ian il") },
    surname: (r, _g, c) => (chance(r, 0.45) ? compound(r, ELF_PRE, ELF_SUF) : capFirst(join(stem(r, c, 2), pick(r, w("thas vael sorin ellan yth aris ennor alis ithar ovel"))))),
    placeSuffix: w("ithas aleth valen ora ethil andra essar ilien oril"),
    features: w("Vale Glade Reach Spire Woods Haven Falls"),
  }),
  make({
    id: "dwarvish",
    onsets: w("b d g k t th br dr gr kr thr bl gl h m n r st"),
    nuclei: w("a a o o u u i e au ai"),
    codas: w("r n k m rn ld nd rk rd l g th st"),
    coda: 0.55,
    end: { m: w("in ur ek or grim dak bur rik ain ond rum gar ok"), f: w("a ra dis hild ka una ryn ira bera gret va"), n: w("in ur ek a ryn") },
    surname: (r, _g, c) => (chance(r, 0.8) ? compound(r, DWARF_PRE, DWARF_SUF) : "of Clan " + capFirst(join(stem(r, c, 1), pick(r, w("dun grim rak bek"))))),
    placeSuffix: w("dun gard mar thrum bek dar grun"),
    features: w("Hold Deep Halls Delve Mines Anvil Gate"),
  }),
  make({
    id: "orcish",
    onsets: w("g gr k kr z zg sh th r m b d n gh dr br"),
    nuclei: w("a a o o u u u i au"),
    codas: w("k g sh z rg rz kh th r m x rk sk b"),
    coda: 0.7,
    apostrophe: 0.22,
    end: { m: w("ak ug ash rok gor nak uk ruk gash dush mog zag bur"), f: w("a ga sha ka ra ul ush ogga ikka zha"), n: w("ug ak a ush") },
    surname: (r) => (chance(r, 0.6) ? compound(r, ORC_PRE, ORC_SUF) : epithet(r, ORC_EPI)),
    placeSuffix: w("gash ruk mok dush zog grub"),
    features: w("Pit Fang Maw Camp Crag Warren Wallow"),
  }),
  make({
    id: "nordic",
    onsets: w("b br d f g h hr k kj l r s sk sv t th v j sn st _ _"),
    nuclei: w("a a e i o u ei au y"),
    codas: w("r n l rn ld lf nd rg st k g ng"),
    coda: 0.5,
    end: { m: w("ar ulf mund ald geir rik stein vald orn bjorn grim ir laf var"), f: w("hild dis run frid veig ja laug borg ny ga rid heid vor"), n: w("ar run ir ey") },
    surname: (r, g, c, len) => {
      if (chance(r, 0.25)) return epithet(r, NORSE_EPI);
      const parent = givenName(r, c, chance(r, 0.8) ? "m" : "f", len === "long" ? "medium" : len);
      return parent + (parent.endsWith("s") ? "" : "s") + (g === "f" ? "dottir" : g === "n" ? "bur" : "son");
    },
    placeSuffix: w("vik heim stad by holm fjord nes dal gard havn"),
    features: [],
  }),
  make({
    id: "desert",
    onsets: w("k kh z s sh r m n d f h j q t b y dh _ _"),
    nuclei: w("a a a aa i i u e o ai ou"),
    codas: w("r n m l s sh d z f rr b"),
    coda: 0.45,
    end: { m: w("ir ad an ek oud ar esh im ul eem ib"), f: w("a ara ina ira eh isa ya ani eema ouna iya"), n: w("ai esh ir a") },
    surname: (r, _g, c) => (chance(r, 0.6) ? capFirst(join(stem(r, c, between(r, 1, 2)), pick(r, w("esh ani oun ari eem adi oush")))) : "of " + c.place(r, c)),
    placeSuffix: w("abad ara esh oum ir assa aan"),
    features: w("Oasis Wells Dunes Gate Bazaar"),
  }),
  make({
    id: "eastern",
    onsets: w("k s sh t ch n h m y r w j l z f g d b p ts _ _"),
    nuclei: w("a a i u e o ai ao ei ou ya yu io"),
    codas: w("n ng"),
    coda: 0.3,
    familyFirst: true,
    end: { m: w("ro shin ten kai jun ren to ji zan gen ryu"), f: w("mi ka ra yu na lin sei ri ko hua mei ne"), n: w("ren yu sei ai kai") },
    surname: (r, _g, c) => capFirst(stem(r, c, 2)),
    placeSuffix: w("shan zan ten hai lan ji po ra"),
    features: w("Temple Gardens Pass Bay Peaks"),
  }),
  make({
    id: "highland",
    onsets: w("b br c d f g gw l m n r s t dh bh rh cr gl _"),
    nuclei: w("a e i o u ae ai ei ia ow ao"),
    codas: w("n r l dd th ch s nn rr g"),
    coda: 0.45,
    end: { m: w("an ach och in al as ric en wyn aig"), f: w("wen ith a yn eth enna ia ra isse aith"), n: w("en an ith") },
    surname: (r, _g, c) => (chance(r, 0.55) ? capFirst(join(stem(r, c, between(r, 1, 2)), pick(r, w("ach ane ow in och rick agh")))) : "of " + c.place(r, c)),
    placeSuffix: w("more beg och inn ach aird wyth"),
    features: w("Glen Moor Loch Crag Barrow Isle"),
    featureFirst: true,
  }),
  make({
    id: "halfling",
    onsets: w("b d f h l m n p r t w g c"),
    nuclei: w("a e i o u o a ie ee"),
    codas: w("l n m s b p t ll dd ck"),
    coda: 0.4,
    end: { m: w("o bert wick ric an ias bo mo lin rey ald"), f: w("ie a belle ina y osa ella ly mae ora sy etta"), n: w("o y ie an") },
    surname: (r) => compound(r, HALF_PRE, HALF_SUF),
    placeSuffix: [],
    features: [],
  }),
  make({
    id: "draconic",
    onsets: w("v vr k kr th s sz x z dr rh y gh sv n _"),
    nuclei: w("a ae i o y u ei ia ou"),
    codas: w("x th r s n ss rn k l z"),
    coda: 0.55,
    apostrophe: 0.1,
    end: { m: w("rax ion yth oros axis eth ondrex ryx agor ithar"), f: w("ara ys ixa essa ira yssa athra yne ivex"), n: w("ax yth or is") },
    surname: (r) => epithet(r, DRAGON_EPI),
    placeSuffix: w("xis thar oros yrn eth"),
    features: w("Peak Roost Spire Caldera Lair"),
  }),
  make({
    id: "infernal",
    onsets: w("b z m az x v n l gh th mal bel as ur k sh _ _"),
    nuclei: w("a e o u ae ia i y"),
    codas: w("l th r z x s m g ch st n"),
    coda: 0.55,
    end: { m: w("oth azar ael oz ith ub agon eus oroth ax elech ezar"), f: w("ith ara esh yx isa ira ahel ysse othra"), n: w("oth ax ith ez") },
    surname: (r) => epithet(r, FIEND_EPI),
    placeSuffix: w("oth ax azar ul"),
    features: w("Abyss Pit Court Furnace Gate Wastes"),
  }),
  make({
    id: "imperial",
    onsets: w("c m l v t s p d f g qu r n cl fl pr tr st _ _"),
    nuclei: w("a e i o u ae au a i"),
    codas: w("n r s l x nt st rn m"),
    coda: 0.4,
    end: { m: w("us ius an or ix eon anus ilus ian o ens"), f: w("a ia ina ella ilia ana essa illa ora"), n: w("is ia en ax") },
    surname: (r, g, c) => {
      const base = capFirst(join(stem(r, c, between(r, 1, 2)), pick(r, w("ius anus ellus onius ex ian"))));
      return g === "f" ? base.replace(/ius$/, "ia").replace(/anus$/, "ana").replace(/ellus$/, "ella").replace(/onius$/, "onia") : base;
    },
    placeSuffix: w("ium ana ora entum ia anum"),
    features: w("Port Bastion Forum Gate"),
    featureFirst: true,
  }),
];

export const CULTURE_IDS = CULTURES.map((c) => c.id);
export const cultureById = (id: string) => CULTURES.find((c) => c.id === id) ?? CULTURES[0];

/** Halfling places are cosy English compounds; everyone else uses their own sounds. */
function placeName(r: Rng, c: Culture) {
  if (c.id === "halfling") return compound(r, HALF_PRE, w("combe by ford wick stead ton burrow bottom field"));
  for (let i = 0; i < 20; i++) {
    const p = c.place(r, c);
    if (!blocked(p) && p.replace(/[^a-z]/gi, "").length >= 4) return p;
  }
  return c.place(r, c);
}

export function characterName(r: Rng, c: Culture, g: Gender, len: NameLength, surname: boolean) {
  const gg: "m" | "f" | "n" = g === "any" ? pick(r, ["m", "f", "m", "f", "n"] as const) : g;
  const first = givenName(r, c, gg, len);
  if (!surname) return first;
  const last = c.surname(r, gg, c, len);
  if (c.familyFirst) return `${last} ${first}`;
  return `${first} ${last}`;
}

/* ------------------------------------------------------------- phrases */

const T_ADJ = w("Gilded Rusty Drunken Sleeping Laughing Crooked Golden Silver Wandering Merry Salty Howling Hungry Lonely Jolly Weary Broken Cracked Velvet Lucky Copper Thirsty Winking Muddy Blind Painted Hidden Burning Frozen Dancing Red Black Sly Tipsy Brass Prancing Leaky Green Sleepy Singing");
const T_NOUN = w("Dragon Griffin Stag Boar Goose Fox Kettle Tankard Lantern Anvil Barrel Hound Raven Owl Mermaid Unicorn Wyvern Toad Goat Badger Crown Compass Cauldron Hearth Mule Horn Oak Pig Rooster Wheel Bell Moon Candle Swan Pony Kraken Troll Ogre Gnome Sword Shield Spoon Ladle Wolf Ox");
const T_PART = w("Rest Head Tail Den Horn Respite Hearth Nest Folly Reward Retreat Welcome");
const T_PLACE = w("Rest Taproom Alehouse Lodge Inn Tavern Cellar Brewhouse Hall Table Hideaway");
const NUM = w("Two Three Four Five Seven Nine Twelve");

const IRREG: Record<string, string> = { Goose: "Geese", Wolf: "Wolves", Ox: "Oxen", Mouse: "Mice", Fox: "Foxes", Thief: "Thieves", Knife: "Knives", Elf: "Elves", Dwarf: "Dwarves" };
export function plural(n: string): string {
  const parts = n.split(" ");
  const last = parts.pop()!;
  let p = IRREG[last];
  if (!p) p = /(s|x|z|ch|sh)$/.test(last) ? last + "es" : /[^aeiou]y$/.test(last) ? last.slice(0, -1) + "ies" : last + "s";
  return [...parts, p].join(" ");
}

function tavern(r: Rng, c: Culture) {
  const k = r();
  if (k < 0.38) return `The ${pick(r, T_ADJ)} ${pick(r, T_NOUN)}`;
  if (k < 0.56) {
    const a = pick(r, T_NOUN);
    let b = pick(r, T_NOUN);
    if (b === a) b = pick(r, T_NOUN);
    return `The ${a} and ${b}`;
  }
  if (k < 0.7) return `The ${pick(r, T_NOUN)}'s ${pick(r, T_PART)}`;
  if (k < 0.84) return `${givenName(r, c, "any", "short")}'s ${pick(r, T_PLACE)}`;
  if (k < 0.94) return `The ${pick(r, NUM)} ${plural(pick(r, T_NOUN))}`;
  return `The ${pick(r, T_ADJ)} ${pick(r, T_NOUN)} Inn`;
}

const S_ADJ = w("Restless Silver Crimson Golden Wandering Defiant Swift Black Gilded Iron Lucky Northern Silent Fearless Midnight Bold Errant Grey Salt Scarlet Distant Merciful");
const S_NOUN = w("Gull Serpent Tide Maiden Wind Star Wave Fortune Promise Dawn Horizon Leviathan Albatross Corsair Marlin Siren Tempest Current Reef Compass Lantern Heron Dolphin Kestrel Mistral Petrel Squall Pearl Oath Vow Gambit Mercy");
const S_PRE = w("Wave Storm Sea Tide Wind Salt Foam Gale Star Cloud Mist Spray Brine Reef Sun Moon Night");
const S_SUF = w("cutter runner chaser breaker rider dancer singer strider seeker born wake song ward caller hunter");

function ship(r: Rng, c: Culture) {
  const k = r();
  if (k < 0.34) return `The ${pick(r, S_ADJ)} ${pick(r, S_NOUN)}`;
  if (k < 0.58) return capFirst(compound(r, S_PRE, S_SUF));
  if (k < 0.74) return `${givenName(r, c, chance(r, 0.6) ? "f" : "any", "short")}'s ${pick(r, S_NOUN)}`;
  if (k < 0.88) return `${pick(r, S_NOUN)} of ${placeName(r, c)}`;
  return `${pick(r, S_ADJ)} ${pick(r, S_NOUN)}`;
}

const G_ADJ = w("Silver Iron Crimson Hidden Golden Black Gilded Silent Ivory Azure Verdant Ashen Twin Seventh Broken Burning Copper Velvet Midnight Honest Wandering Grey");
const GUILDS: Record<Exclude<GuildType, "any">, { groups: string[]; symbols: string[]; jobs: string[] }> = {
  merchants: { groups: ["Consortium", "Company", "League", "Exchange", "Trading House", "Compact"], symbols: w("Scale Coin Ledger Caravan Lantern Key Purse Anchor"), jobs: ["Merchant", "Trader", "Chandler", "Spice Trader", "Cartographer"] },
  thieves: { groups: ["Syndicate", "Brotherhood", "Band", "Circle", "Hand", "Kin", "Network"], symbols: ["Shadow", "Knife", "Mask", "Rat", "Lockpick", "Whisper", "Crow", "Alley", "Velvet Glove"], jobs: ["Thief", "Cutpurse", "Smuggler", "Fence"] },
  mages: { groups: ["Conclave", "Circle", "Order", "Collegium", "Society", "Assembly", "Tower"], symbols: w("Star Eye Flame Sigil Rune Veil Moon Quill Prism Comet"), jobs: ["Arcanist", "Scribe", "Alchemist", "Diviner", "Enchanter"] },
  mercenaries: { groups: ["Company", "Band", "Legion", "Free Company", "Blades", "Watch", "Host"], symbols: w("Wolf Banner Spear Shield Lion Hawk Boar Thorn"), jobs: ["Sellsword", "Crossbowman", "Pikeman", "Outrider"] },
  crafters: { groups: ["Guild", "Union", "Lodge", "Hall", "Fellowship", "Workshop"], symbols: w("Anvil Hammer Loom Chisel Kiln Needle Bellows Plane"), jobs: ["Smith", "Mason", "Weaver", "Glassblower", "Tanner", "Carpenter", "Brewer", "Potter"] },
  explorers: { groups: ["Society", "League", "Expedition", "Company", "Fellowship"], symbols: w("Compass Map Horizon Sextant Lantern Trail Star"), jobs: ["Explorer", "Cartographer", "Delver", "Navigator", "Wayfarer"] },
  adventurers: { groups: ["Company", "Band", "League", "Fellowship", "Lodge"], symbols: w("Sword Dragon Torch Griffin Crown Gauntlet"), jobs: ["Adventurer", "Monster Hunter", "Dungeon Delver", "Treasure Seeker"] },
};
export const GUILD_TYPES = ["any", ...Object.keys(GUILDS)] as GuildType[];

function guild(r: Rng, c: Culture, type: GuildType) {
  const g = GUILDS[type === "any" ? (pick(r, Object.keys(GUILDS)) as Exclude<GuildType, "any">) : type];
  const k = r();
  if (k < 0.2) return `The ${pick(r, G_ADJ)} ${pick(r, g.symbols)}`;
  if (k < 0.36) return `The ${pick(r, G_ADJ)} ${pick(r, g.groups)}`;
  if (k < 0.54) return `The ${pick(r, g.groups)} of the ${pick(r, G_ADJ)} ${pick(r, g.symbols)}`;
  if (k < 0.68) return `The ${pick(r, g.symbols)} ${pick(r, g.groups)}`;
  if (k < 0.8) return `${placeName(r, c)} ${plural(pick(r, g.jobs))}' Guild`;
  if (k < 0.9) return `The ${pick(r, g.groups)} of ${plural(pick(r, g.jobs))}`;
  return `The ${pick(r, G_ADJ)} ${pick(r, g.symbols)} ${pick(r, g.groups)}`;
}

/* ------------------------------------------------------------- Markov */

export type Markov = { order: number; table: Map<string, Map<string, number>>; words: Set<string>; minLen: number; maxLen: number };

/** Split pasted text into training words: newlines, commas and semicolons separate names; spaces split full names. */
export function trainingWords(text: string): string[] {
  return text
    .split(/[\n,;\t]+/)
    .flatMap((l) => l.trim().split(/\s+/))
    .map((x) => x.toLowerCase().replace(/[^\p{L}'-]/gu, ""))
    .filter((x) => x.length >= 2);
}

export function trainMarkov(words: string[], order: number): Markov {
  const table = new Map<string, Map<string, number>>();
  let minLen = Infinity,
    maxLen = 0;
  for (const word of words) {
    minLen = Math.min(minLen, word.length);
    maxLen = Math.max(maxLen, word.length);
    const s = "^".repeat(order) + word + "$";
    for (let i = 0; i + order < s.length; i++) {
      const key = s.slice(i, i + order);
      const next = s[i + order];
      let m = table.get(key);
      if (!m) table.set(key, (m = new Map()));
      m.set(next, (m.get(next) ?? 0) + 1);
    }
  }
  return { order, table, words: new Set(words), minLen: Number.isFinite(minLen) ? minLen : 3, maxLen: maxLen || 10 };
}

/** One new word from the model, not in the training list, length within the training range (+-2). */
export function markovWord(r: Rng, m: Markov): string | null {
  const lo = Math.max(3, m.minLen - 1),
    hi = m.maxLen + 2;
  for (let tries = 0; tries < 200; tries++) {
    let key = "^".repeat(m.order),
      out = "";
    for (;;) {
      const opts = m.table.get(key);
      if (!opts) break;
      let total = 0;
      for (const n of opts.values()) total += n;
      let x = r() * total,
        ch = "$";
      for (const [k, n] of opts) {
        x -= n;
        if (x < 0) {
          ch = k;
          break;
        }
      }
      if (ch === "$" || out.length > hi) break;
      out += ch;
      key = key.slice(1) + ch;
    }
    if (out.length < lo || out.length > hi) continue;
    if (m.words.has(out) || blocked(out) || BAD.test(out)) continue;
    return cap(out);
  }
  return null;
}

/* ------------------------------------------------------------- batch */

export type NameSettings = {
  kind: NameKind;
  culture: string; // a culture id or "custom"
  gender: Gender;
  length: NameLength;
  surname: boolean;
  guildType: GuildType;
  markov?: Markov | null;
};

/** One name for slot `i` of the list made from `seed`. Same seed + settings + slot = same name. */
export function nameAt(seed: string, i: number, s: NameSettings): string | null {
  const r = seeded(seed, i, s.kind, s.culture, s.gender, s.length, s.surname ? 1 : 0, s.guildType);
  if (s.culture === "custom") {
    if (!s.markov) return null;
    const first = markovWord(r, s.markov);
    if (!first) return null;
    if (s.kind === "character" && s.surname) {
      const last = markovWord(r, s.markov);
      return last ? `${first} ${last}` : first;
    }
    if (s.kind === "character" || s.kind === "place") return first;
    // Phrases still work: the learned word stands in for a person or place name.
    return phrase(r, CULTURES[0], s, first);
  }
  const c = cultureById(s.culture);
  if (s.kind === "character") return characterName(r, c, s.gender, s.length, s.surname);
  if (s.kind === "place") return placeName(r, c);
  return phrase(r, c, s);
}

function phrase(r: Rng, c: Culture, s: NameSettings, override?: string) {
  if (override) {
    const k = r();
    if (s.kind === "tavern") return k < 0.5 ? `${override}'s ${pick(r, T_PLACE)}` : `The ${pick(r, T_ADJ)} ${pick(r, T_NOUN)} of ${override}`;
    if (s.kind === "ship") return k < 0.5 ? `${override}'s ${pick(r, S_NOUN)}` : `The ${override}`;
    return k < 0.5 ? `${override} ${plural(pick(r, GUILDS.merchants.jobs.concat(GUILDS.crafters.jobs)))}' Guild` : `The ${pick(r, G_ADJ)} ${pick(r, GUILDS.mages.groups)} of ${override}`;
  }
  if (s.kind === "tavern") return tavern(r, c);
  if (s.kind === "ship") return ship(r, c);
  return guild(r, c, s.guildType);
}

/**
 * Fill a list of `count` names. Locked names keep their slot; other slots are filled from the seed,
 * skipping duplicates. Returns names in slot order.
 */
export function makeNames(seed: string, count: number, s: NameSettings, locked: (string | null)[] = []): string[] {
  const out: string[] = [];
  const seen = new Set(locked.filter(Boolean).map((x) => x!.toLowerCase()));
  let slot = 0;
  for (let i = 0; i < count; i++) {
    const keep = locked[i];
    if (keep) {
      out.push(keep);
      continue;
    }
    let name: string | null = null;
    for (let tries = 0; tries < 12 && !name; tries++) {
      const n = nameAt(seed, slot++, s);
      if (n && !seen.has(n.toLowerCase())) name = n;
    }
    if (!name) break;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

/** Original sample names for the "learn from your names" box (made with this engine, not from any book). */
export const SAMPLE_TRAINING = ["Aelith", "Branoc", "Caedwyn", "Dorvaen", "Elunet", "Faelor", "Gwerin", "Haldric", "Isvelle", "Jorvin", "Kestrin", "Lirien", "Maelis", "Norwen", "Orlane", "Pellin", "Quennel", "Rhoswen", "Saelor", "Tamvyn", "Ulmar", "Vaedric", "Wrenna", "Ysara"].join("\n");
