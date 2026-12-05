// Local password strength estimator in the spirit of zxcvbn (Wheeler, USENIX Security 2016):
// it finds dictionary words (with l33t and reversal), keyboard walks, sequences, repeats and dates,
// then takes the cheapest way to cover the password to estimate how many guesses an attacker needs.

const COMMON = `123456 password 12345678 qwerty 123456789 12345 1234 111111 1234567 dragon 123123 baseball abc123 football monkey letmein 696969 shadow master 666666 qwertyuiop 123321 mustang 1234567890 michael 654321 superman 1qaz2wsx 7777777 121212 000000 qazwsx 123qwe killer trustno1 jordan jennifer zxcvbnm asdfgh hunter buster soccer harley batman andrew tigger sunshine iloveyou 2000 charlie robert thomas hockey ranger daniel starwars klaster 112233 george computer michelle jessica pepper 1111 zxcvbn 555555 11111111 131313 freedom 777777 pass maggie 159753 aaaaaa ginger princess joshua cheese amanda summer love ashley nicole chelsea biteme matthew access yankees 987654321 dallas austin thunder taylor matrix mobilemail mom monitor monitoring montana moon moscow welcome welcome1 password1 password123 admin admin123 root toor login passw0rd p@ssw0rd p@ssword qwerty123 qwerty1 1q2w3e4r 1q2w3e 1q2w3e4r5t zaq12wsx abcd1234 secret secret123 changeme default guest test test123 hello hello123 whatever flower football1 baseball1 iloveyou1 princess1 sunshine1 shadow1 master1 superman1 letmein1 monkey1 dragon1 lovely loveme angel angels babygirl blink182 butterfly chocolate cookie corvette cowboy dakota diamond eagle eagles falcon fender ferrari golfer hammer hannah heather jackson jasmine jasper jordan23 justin killer1 lakers lauren liverpool london lucky maverick mercedes merlin mickey midnight miller minecraft morgan mother naruto nirvana orange packers panther peanut phoenix player pokemon purple qwer1234 rabbit rachel rainbow redsox richard samantha samsung scooter silver slipknot snoopy spider spiderman steelers sparky sophie tennis tigers toyota trustme victoria viking warrior william winner winter yellow zxcvbnm1 asdf asdf1234 asdfghjkl qwertz azerty 123abc a1b2c3 abc12345 password12 passport letmein123 iloveu ihateyou fuckyou fuckoff 0987654321 147258369 123654 159357 147258 789456 456789 987654 7654321 88888888 99999999 1234qwer qweasd qweasdzxc 1qazxsw2 zxc123 aa123456 qwe123 123qweasd 1password password! Password1 Password123 Summer2024 Winter2024 Spring2024 Autumn2024 Summer2025 Winter2025 Welcome123 Company123 Qwerty123 Admin@123 india123 pakistan123 bismillah allah`.split(/\s+/);

const WORDS = `the love you time life world baby angel blue black white green red pink gold silver star sun moon sky fire water earth wind dark light king queen prince lord god jesus christ devil heaven hell money cash rich happy smile sweet honey sugar candy cute pretty beauty girl boy man woman lady friend family mother father sister brother son daughter home house city town country school college music dance rock metal punk jazz guitar piano game games play player gamer winner team club sport ball soccer football hockey tennis golf boxer fighter ninja dragon tiger lion wolf bear eagle hawk falcon shark snake horse dog cat puppy kitty kitten bunny monkey mouse rabbit spider butterfly flower rose lily daisy tree forest ocean river beach island summer winter spring autumn fall january february march april may june july august september october november december monday tuesday friday sunday morning night magic dream heart soul spirit power energy master hunter killer shadow ghost zombie pirate knight warrior soldier captain doctor teacher student secret private hidden mystery freedom liberty peace war battle victory hero super mega ultra cool crazy wild free fast speed racer turbo rocket space planet galaxy cosmic alpha beta omega delta gamma sigma apple banana orange cherry lemon mango peach coffee pizza chocolate cookie cheese bacon butter computer internet google facebook apple microsoft windows linux android iphone samsung nokia sony nintendo xbox playstation steam minecraft pokemon naruto batman superman spiderman ironman starwars matrix hello welcome thanks please sorry forever always never nothing everything someone anything summer password secret letmein admin login user test guest office work company business london paris berlin tokyo newyork chicago boston texas california florida america canada mexico brazil india china japan korea russia germany france italy spain england ireland scotland australia africa john james robert michael william david richard joseph thomas charles daniel matthew anthony mark paul steven andrew kevin brian george edward ronald timothy jason jeffrey ryan jacob gary nicholas eric jonathan stephen larry justin scott brandon benjamin samuel frank gregory raymond alexander patrick jack dennis jerry tyler aaron jose adam henry nathan douglas zachary peter kyle walter ethan jeremy harold keith christian roger noah gerald carl terry sean austin arthur lawrence jesse dylan bryan joe jordan billy bruce albert willie gabriel logan alan juan wayne roy ralph randy eugene vincent russell elijah louis bobby philip johnny mary patricia jennifer linda elizabeth barbara susan jessica sarah karen nancy lisa betty margaret sandra ashley kimberly emily donna michelle dorothy carol amanda melissa deborah stephanie rebecca sharon laura cynthia kathleen amy shirley angela helen anna brenda pamela nicole emma samantha katherine christine debra rachel catherine carolyn janet ruth maria heather diane virginia julie joyce victoria olivia kelly christina lauren joan evelyn judith megan cheryl andrea hannah martha jacqueline frances gloria ann teresa kathryn sara janice jean alice madison doris abigail julia judy grace denise amber marilyn beverly danielle theresa sophia marie diana brittany natalie isabella charlotte rose alexis kayla ali ahmed muhammad usman fatima ayesha hassan hussain omar zain sara correct battery staple horse table chair window door paper pencil orange purple yellow brown little big small long short good great best better first last new old young high low right left open close start stop end begin under over after before about again people thing place point number water sound word letter line give take make come go look find think know want need feel tell say ask call work keep turn help show hear play run move live believe bring happen write sit stand lose pay meet include continue set learn change lead understand watch follow create speak read spend grow offer remember consider appear buy wait serve die send build stay fall cut reach kill raise pass sell decide return explain hope develop carry break receive agree support hit produce eat cover catch draw choose`.split(/\s+/);

const RANK = new Map<string, number>();
COMMON.forEach((w, i) => RANK.set(w.toLowerCase(), i + 1));
WORDS.forEach((w, i) => !RANK.has(w) && RANK.set(w, COMMON.length + 50 + i * 3));

const L33T: Record<string, string> = { "4": "a", "@": "a", "8": "b", "(": "c", "3": "e", "6": "g", "1": "i", "!": "i", "|": "l", "0": "o", "5": "s", $: "s", "7": "t", "+": "t", "2": "z", "9": "g" };
const ROWS = ["`1234567890-=", "qwertyuiop[]\\", "asdfghjkl;'", "zxcvbnm,./", "1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik,9ol.0p;/", "qazwsxedcrfvtgbyhnujmikolp", "azertyuiop", "qwertzuiop", "7894561230", "0123456789"];

export type MatchKind = "dictionary" | "common" | "l33t" | "reversed" | "keyboard" | "sequence" | "repeat" | "date" | "year" | "bruteforce";
export type Match = { kind: MatchKind; i: number; j: number; token: string; guesses: number; word?: string };

function charset(pw: string) {
  let n = 0;
  if (/[a-z]/.test(pw)) n += 26;
  if (/[A-Z]/.test(pw)) n += 26;
  if (/[0-9]/.test(pw)) n += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) n += 33;
  if (/[^\x00-\x7f]/.test(pw)) n += 100;
  return Math.max(n, 10);
}

function upperVariations(token: string) {
  if (token === token.toLowerCase()) return 1;
  if (/^[A-Z][^A-Z]+$/.test(token) || /^[^A-Z]+[A-Z]$/.test(token) || token === token.toUpperCase()) return 2;
  const up = [...token].filter((ch) => /[A-Z]/.test(ch)).length;
  const low = [...token].filter((ch) => /[a-z]/.test(ch)).length;
  let v = 0;
  for (let k = 1; k <= Math.min(up, low); k++) v += binom(up + low, k);
  return Math.max(v, 2);
}
function binom(n: number, k: number) {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

function dictMatches(pw: string): Match[] {
  const out: Match[] = [];
  const lower = pw.toLowerCase();
  const subbed = [...lower].map((ch) => L33T[ch] ?? ch).join("");
  const rev = [...lower].reverse().join("");
  const n = pw.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < Math.min(n, i + 24); j++) {
      const tok = pw.slice(i, j + 1);
      const w = lower.slice(i, j + 1);
      const r = RANK.get(w);
      if (r) out.push({ kind: r <= COMMON.length ? "common" : "dictionary", i, j, token: tok, word: w, guesses: r * upperVariations(tok) });
      const s = subbed.slice(i, j + 1);
      const rs = RANK.get(s);
      if (rs && s !== w) out.push({ kind: "l33t", i, j, token: tok, word: s, guesses: rs * upperVariations(tok) * 4 });
      const rv = rev.slice(n - 1 - j, n - i);
      const rr = RANK.get(rv);
      if (rr && rv !== w && rv.length > 3) out.push({ kind: "reversed", i, j, token: tok, word: rv, guesses: rr * upperVariations(tok) * 2 });
    }
  return out;
}

function walkMatches(pw: string): Match[] {
  const out: Match[] = [];
  const lower = pw.toLowerCase();
  for (const row of ROWS)
    for (const r of [row, [...row].reverse().join("")]) {
      for (let i = 0; i < lower.length; i++) {
        let len = 0;
        let k = r.indexOf(lower[i]);
        if (k < 0) continue;
        while (i + len < lower.length && r[k + len] === lower[i + len]) len++;
        if (len >= 4) {
          const tok = pw.slice(i, i + len);
          out.push({ kind: "keyboard", i, j: i + len - 1, token: tok, guesses: 50 * len * len * upperVariations(tok) });
        }
      }
    }
  return out;
}

function seqMatches(pw: string): Match[] {
  const out: Match[] = [];
  let i = 0;
  while (i < pw.length - 2) {
    const d = pw.charCodeAt(i + 1) - pw.charCodeAt(i);
    if (Math.abs(d) !== 1 && Math.abs(d) !== 2) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j + 1 < pw.length && pw.charCodeAt(j + 1) - pw.charCodeAt(j) === d) j++;
    if (j - i + 1 >= 3) {
      const tok = pw.slice(i, j + 1);
      const start = /[a0z9]/.test(tok[0]) ? 4 : /\d/.test(tok[0]) ? 10 : 26;
      out.push({ kind: "sequence", i, j, token: tok, guesses: start * tok.length * (d < 0 ? 2 : 1) });
      i = j;
    } else i++;
  }
  return out;
}

function repeatMatches(pw: string): Match[] {
  const out: Match[] = [];
  const re = /(.+?)\1+/g;
  for (const m of pw.matchAll(re)) {
    if (m[0].length < 3) continue;
    const base = m[1];
    const count = m[0].length / base.length;
    const baseG = base.length === 1 ? charset(base) : Math.min(Math.pow(charset(base), base.length), estimate(base).guesses);
    out.push({ kind: "repeat", i: m.index!, j: m.index! + m[0].length - 1, token: m[0], guesses: Math.max(baseG * count, 12) });
  }
  return out;
}

function dateMatches(pw: string): Match[] {
  const out: Match[] = [];
  for (const m of pw.matchAll(/(19[0-9]{2}|20[0-4][0-9])/g)) out.push({ kind: "year", i: m.index!, j: m.index! + 3, token: m[0], guesses: Math.max(Math.abs(Number(m[0]) - 2025), 20) });
  const re = /(\d{1,2})([\s/._-]?)(\d{1,2})\2(\d{4}|\d{2})/g;
  for (const m of pw.matchAll(re)) {
    const a = Number(m[1]);
    const b = Number(m[3]);
    if ((a <= 31 && b <= 12) || (a <= 12 && b <= 31)) out.push({ kind: "date", i: m.index!, j: m.index! + m[0].length - 1, token: m[0], guesses: 365 * (m[4].length === 4 ? 120 : 100) * (m[2] ? 4 : 1) });
  }
  return out;
}

export type Estimate = { guesses: number; log10: number; bits: number; sequence: Match[]; score: 0 | 1 | 2 | 3 | 4; charsetBits: number };

export function estimate(pw: string): Estimate {
  const n = pw.length;
  if (!n) return { guesses: 1, log10: 0, bits: 0, sequence: [], score: 0, charsetBits: 0 };
  const matches = [...dictMatches(pw), ...walkMatches(pw), ...seqMatches(pw), ...(n < 64 ? repeatMatches(pw) : []), ...dateMatches(pw)];
  const card = charset(pw);
  // DP over end positions: best[k] = min guesses to cover pw[0..k-1]; segments multiply, each extra segment adds a small factor.
  const best: number[] = new Array(n + 1).fill(Infinity);
  const back: (Match | null)[] = new Array(n + 1).fill(null);
  best[0] = 1;
  const byEnd: Match[][] = Array.from({ length: n }, () => []);
  for (const m of matches) byEnd[m.j].push(m);
  for (let k = 1; k <= n; k++) {
    // brute-force one character
    const bf = best[k - 1] * card;
    if (bf < best[k]) {
      best[k] = bf;
      back[k] = null;
    }
    for (const m of byEnd[k - 1]) {
      const g = best[m.i] * Math.max(m.guesses, 1) * (m.i === 0 ? 1 : 2);
      if (g < best[k]) {
        best[k] = g;
        back[k] = m;
      }
    }
  }
  const seq: Match[] = [];
  let k = n;
  let bfEnd = -1;
  while (k > 0) {
    const m = back[k];
    if (m) {
      if (bfEnd >= 0) seq.unshift({ kind: "bruteforce", i: k, j: bfEnd, token: pw.slice(k, bfEnd + 1), guesses: Math.pow(card, bfEnd - k + 1) });
      bfEnd = -1;
      seq.unshift(m);
      k = m.i;
    } else {
      if (bfEnd < 0) bfEnd = k - 1;
      k--;
    }
  }
  if (bfEnd >= 0) seq.unshift({ kind: "bruteforce", i: 0, j: bfEnd, token: pw.slice(0, bfEnd + 1), guesses: Math.pow(card, bfEnd + 1) });
  const guesses = Math.max(best[n], 1);
  const log10 = Math.log10(guesses);
  const score = (log10 < 3 ? 0 : log10 < 6 ? 1 : log10 < 8 ? 2 : log10 < 10 ? 3 : 4) as Estimate["score"];
  return { guesses, log10, bits: Math.log2(guesses), sequence: seq, score, charsetBits: n * Math.log2(card) };
}

export const SCENARIOS = [
  { key: "online", rate: 100 / 3600 },
  { key: "onlineFast", rate: 10 },
  { key: "offlineSlow", rate: 1e4 },
  { key: "offlineFast", rate: 1e10 },
  { key: "cluster", rate: 1e12 },
] as const;

export function weaknesses(pw: string, e: Estimate): string[] {
  const w: string[] = [];
  if (pw.length < 8) w.push("short");
  else if (pw.length < 12) w.push("medium");
  if (/^\d+$/.test(pw)) w.push("digits");
  if (/^[a-z]+$/i.test(pw)) w.push("letters");
  const kinds = new Set(e.sequence.map((m) => m.kind));
  if (kinds.has("common")) w.push("common");
  if (kinds.has("dictionary")) w.push("dictionary");
  if (kinds.has("l33t")) w.push("l33t");
  if (kinds.has("reversed")) w.push("reversed");
  if (kinds.has("keyboard")) w.push("keyboard");
  if (kinds.has("sequence")) w.push("sequence");
  if (kinds.has("repeat")) w.push("repeat");
  if (kinds.has("date") || kinds.has("year")) w.push("date");
  if (/^[A-Z][a-z]+\d+[!@#$%^&*.]?$/.test(pw)) w.push("pattern");
  return w;
}

/** Seconds to a human string using the given unit words. */
export function humanTime(sec: number, u: Record<string, string>): string {
  if (!isFinite(sec)) return u.forever;
  if (sec < 1) return u.instant;
  const steps: [number, string][] = [
    [60, "seconds"],
    [60, "minutes"],
    [24, "hours"],
    [30.44, "days"],
    [12, "months"],
    [100, "years"],
  ];
  let v = sec;
  for (const [div, name] of steps) {
    if (v < div) return `${Math.round(v)} ${u[name]}`;
    v /= div;
  }
  // centuries and beyond
  if (v < 1e6) return `${Math.round(v).toLocaleString()} ${u.centuries}`;
  return `${(v * 100).toExponential(1)} ${u.years}`;
}
