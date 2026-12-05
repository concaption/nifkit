// Bundled reference lists for the outreach-2 tools. All offline. English-language word lists.

/** Free / consumer mailbox providers (not company domains). */
export const FREE_MAIL = new Set(
  (
    "gmail.com googlemail.com yahoo.com yahoo.co.uk yahoo.co.in yahoo.ca yahoo.com.au yahoo.fr yahoo.de yahoo.es yahoo.it yahoo.co.jp yahoo.com.br yahoo.com.mx ymail.com rocketmail.com " +
    "hotmail.com hotmail.co.uk hotmail.fr hotmail.de hotmail.es hotmail.it outlook.com outlook.fr outlook.de outlook.es outlook.co.uk live.com live.co.uk live.fr live.ca live.com.au msn.com passport.com windowslive.com " +
    "icloud.com me.com mac.com aol.com aim.com verizon.net att.net sbcglobal.net bellsouth.net comcast.net cox.net charter.net earthlink.net optonline.net frontier.com juno.com netzero.net " +
    "protonmail.com proton.me pm.me protonmail.ch tutanota.com tutanota.de tuta.io tutamail.com mailfence.com hushmail.com fastmail.com fastmail.fm posteo.de posteo.net runbox.com startmail.com zohomail.com zoho.com " +
    "gmx.com gmx.net gmx.de gmx.at gmx.ch gmx.fr gmx.co.uk web.de t-online.de freenet.de arcor.de mail.de " +
    "yandex.com yandex.ru ya.ru mail.ru inbox.ru list.ru bk.ru rambler.ru ukr.net " +
    "qq.com 163.com 126.com sina.com sina.cn sohu.com yeah.net 139.com aliyun.com foxmail.com naver.com daum.net hanmail.net nate.com " +
    "rediffmail.com rediff.com libero.it virgilio.it tiscali.it alice.it laposte.net orange.fr wanadoo.fr free.fr sfr.fr neuf.fr bbox.fr " +
    "btinternet.com sky.com talktalk.net virginmedia.com ntlworld.com blueyonder.co.uk shaw.ca rogers.com sympatico.ca telus.net bigpond.com bigpond.net.au optusnet.com.au " +
    "seznam.cz centrum.cz wp.pl o2.pl onet.pl interia.pl op.pl uol.com.br bol.com.br terra.com.br ig.com.br hotmail.com.br outlook.com.br " +
    "mail.com email.com usa.com myself.com consultant.com engineer.com post.com inbox.com lycos.com excite.com rocketmail.com hey.com duck.com skiff.com"
  ).split(/\s+/),
);

/** Mailbox prefixes that point at a team or function rather than a person. */
export const ROLE_PREFIXES = new Set(
  (
    "abuse accounting accounts admin administrator admissions advertising affiliates alerts all analytics api apply billing bookings booking bounce bounces business careers ceo cfo clients community compliance contact contactus contracts cs customercare customerservice customersuccess cto daemon dev developer developers devnull dmarc dns donations editor editorial enquiries enquiry events everyone feedback finance ftp general hello help helpdesk hiring hostmaster hr info information inquiries inquiry investor investors invoice invoices it jobs legal list listserv mail mailer-daemon mailerdaemon management marketing media members membership news newsletter no-reply noc noreply notifications office operations ops orders partners partnerships payments payroll postmaster pr press privacy procurement purchasing reception recruiting recruitment register registrar reservations returns root sales security service services shop social spam staff store students subscribe support sysadmin team tech technical test training unsubscribe usenet uucp webmaster welcome www"
  ).split(/\s+/),
);

/** Common misspellings of popular mail domains -> the intended domain. */
export const DOMAIN_TYPOS: Record<string, string> = {
  "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gmal.com": "gmail.com", "gmaill.com": "gmail.com", "gamil.com": "gmail.com", "gnail.com": "gmail.com", "gmail.co": "gmail.com", "gmail.cm": "gmail.com", "gmail.om": "gmail.com", "gmail.con": "gmail.com", "gmail.cmo": "gmail.com", "gmail.comm": "gmail.com", "gmail.c": "gmail.com", "gmail.cpm": "gmail.com", "gmail.coom": "gmail.com", "gmail.ocm": "gmail.com", "gmail.net": "gmail.com", "gmali.com": "gmail.com", "gmaio.com": "gmail.com", "gmeil.com": "gmail.com", "gmil.com": "gmail.com", "gimail.com": "gmail.com", "gemail.com": "gmail.com", "gmail.vom": "gmail.com", "gmail.xom": "gmail.com", "gmsil.com": "gmail.com", "fmail.com": "gmail.com", "hmail.com": "gmail.com", "gmail.co.uk": "gmail.com", "googlemail.co": "googlemail.com",
  "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yhoo.com": "yahoo.com", "yahoo.co": "yahoo.com", "yahoo.cm": "yahoo.com", "yahoo.con": "yahoo.com", "yaoo.com": "yahoo.com", "yahho.com": "yahoo.com", "yaboo.com": "yahoo.com", "uahoo.com": "yahoo.com", "tahoo.com": "yahoo.com", "yahoo.om": "yahoo.com", "yahoo.comm": "yahoo.com", "yhaoo.com": "yahoo.com",
  "hotmial.com": "hotmail.com", "hotmal.com": "hotmail.com", "hotmai.com": "hotmail.com", "hotmil.com": "hotmail.com", "hotamil.com": "hotmail.com", "hotmail.co": "hotmail.com", "hotmail.cm": "hotmail.com", "hotmail.con": "hotmail.com", "hotmaill.com": "hotmail.com", "hotnail.com": "hotmail.com", "hptmail.com": "hotmail.com", "htmail.com": "hotmail.com", "homail.com": "hotmail.com", "hormail.com": "hotmail.com", "hotmsil.com": "hotmail.com", "hotmail.om": "hotmail.com",
  "outlok.com": "outlook.com", "outllok.com": "outlook.com", "outlool.com": "outlook.com", "otlook.com": "outlook.com", "outlook.co": "outlook.com", "outlook.cm": "outlook.com", "outlook.con": "outlook.com", "outloo.com": "outlook.com", "oulook.com": "outlook.com", "outlokk.com": "outlook.com", "putlook.com": "outlook.com",
  "icloud.co": "icloud.com", "iclod.com": "icloud.com", "icoud.com": "icloud.com", "iclould.com": "icloud.com", "icloud.cm": "icloud.com", "icloud.con": "icloud.com", "iclodu.com": "icloud.com", "icluod.com": "icloud.com",
  "aol.co": "aol.com", "aol.cm": "aol.com", "aol.con": "aol.com", "aoll.com": "aol.com", "ao.com": "aol.com",
  "live.co": "live.com", "live.cm": "live.com", "live.con": "live.com", "msn.co": "msn.com", "comcast.com": "comcast.net", "comcat.net": "comcast.net", "comcast.nte": "comcast.net", "verizon.com": "verizon.net", "sbcgloabl.net": "sbcglobal.net", "sbcglobal.com": "sbcglobal.net", "att.com": "att.net", "bellsouth.com": "bellsouth.net",
  "protonmail.co": "protonmail.com", "protonmal.com": "protonmail.com", "protonmail.con": "protonmail.com", "proton.com": "proton.me",
};

/** TLD typos that apply to any domain (".con" -> ".com"). */
export const TLD_TYPOS: Record<string, string> = { con: "com", cmo: "com", ocm: "com", cpm: "com", vom: "com", xom: "com", comm: "com", coom: "com", cm: "com", om: "com", "co.uk.": "co.uk", nte: "net", ner: "net", nett: "net", ogr: "org", orgg: "org" };

/** Legal / corporate suffixes per country, lowercase without dots. Matched at the end of a company name. */
export const COMPANY_SUFFIXES: Record<string, string[]> = {
  us: ["inc", "incorporated", "llc", "l l c", "llp", "lp", "ltd", "limited", "corp", "corporation", "co", "pllc", "pc", "pa", "plc", "dba"],
  uk: ["ltd", "limited", "plc", "llp", "cic", "lp"],
  de: ["gmbh", "gmbh & co kg", "gmbh & co", "ag", "kg", "ohg", "ug", "ug haftungsbeschrankt", "ev", "gbr", "kgaa", "se"],
  fr: ["sa", "sas", "sasu", "sarl", "eurl", "sci", "snc", "sca"],
  nl: ["bv", "nv", "vof", "cv"],
  be: ["bvba", "sprl", "nv", "sa", "bv", "srl"],
  es: ["sl", "sa", "slu", "sociedad limitada", "sociedad anonima"],
  it: ["srl", "spa", "sas", "snc", "srls"],
  pt: ["lda", "sa", "unipessoal lda"],
  br: ["ltda", "sa", "eireli", "me", "epp"],
  mx: ["sa de cv", "s de rl de cv", "sapi de cv", "sc"],
  nordic: ["ab", "as", "asa", "a/s", "aps", "oy", "oyj", "hf", "ehf"],
  ch: ["ag", "sa", "gmbh", "sarl"],
  at: ["gmbh", "ag", "kg", "og"],
  pl: ["sp z oo", "sp zoo", "sa", "sp k", "spj"],
  cz: ["sro", "as", "spol s ro"],
  au: ["pty ltd", "pty", "ltd", "limited", "nl"],
  nz: ["ltd", "limited"],
  in: ["pvt ltd", "private limited", "pvt", "ltd", "llp", "opc"],
  sg: ["pte ltd", "pte", "ltd"],
  jp: ["kk", "kabushiki kaisha", "gk", "godo kaisha", "co ltd"],
  cn: ["co ltd", "ltd", "limited"],
  ca: ["inc", "ltd", "ltee", "corp", "ulc"],
  za: ["pty ltd", "pty", "cc", "soc ltd"],
  ae: ["fze", "fzco", "fz llc", "llc", "dmcc"],
  other: ["holdings", "holding", "group", "international", "intl", "worldwide", "global", "enterprises", "solutions"],
};
/** Suffixes that are words too ("Group", "Solutions"): only stripped in aggressive mode. */
export const SOFT_SUFFIXES = new Set(COMPANY_SUFFIXES.other);

export type SpamCat = "urgency" | "money" | "overpromise" | "shady" | "pushy" | "free" | "spammy";
export type SpamWord = { w: string; cat: SpamCat; alt?: string };

const S = (cat: SpamCat, list: string) =>
  list
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const [w, alt] = x.split("=").map((s) => s.trim());
      return { w: w.toLowerCase(), cat, alt } as SpamWord;
    });

/** Phrases that spam filters and readers associate with junk mail. "phrase=safer alternative". */
export const SPAM_WORDS: SpamWord[] = [
  ...S(
    "urgency",
    "act now=when you have a minute; act immediately=when it suits you; apply now=happy to share details; urgent=time-sensitive; urgently=soon; immediately=soon; limited time=this month; limited time offer=offer for this month; offer expires=available until; expires today=available until today; last chance=final note; only a few left=limited spots; don't delete=; do not delete=; hurry=when you can; now or never=; once in a lifetime=rare; while supplies last=; while stocks last=; deadline=timeline; time is running out=; final notice=final note; instant=quick; instantly=quickly; asap=soon; right now=this week; today only=today; don't miss out=worth a look; what are you waiting for=; get it now=; order now=; buy now=; call now=happy to chat; click now=; sign up now=; expires=ends; exclusive deal=; ends soon=ends on [date]; top urgent=",
  ),
  ...S(
    "money",
    "$$$=; cash=budget; cash bonus=; extra cash=extra revenue; earn money=increase revenue; make money=grow revenue; make $=; double your income=grow revenue; double your money=; money back=refund policy; money-back guarantee=refund policy; best price=fair price; lowest price=competitive price; cheap=affordable; cheapest=most affordable; discount=reduced rate; huge discount=; save big=save time; save up to=; affordable=fair; bargain=good value; credit card=payment; no credit check=; loans=financing; refinance=; debt=; income=revenue; profits=results; investment=; million dollars=; billion=; earn per week=; extra income=; financial freedom=; pure profit=; serious cash=; big bucks=; additional income=; fast cash=; f r e e=; price=pricing; prices=pricing; per month=monthly; full refund=refund policy; hidden charges=; no hidden fees=transparent pricing; no fees=; unsecured=; wire transfer=; beneficiary=; bonus=added; commission=",
  ),
  ...S(
    "overpromise",
    "guaranteed=proven; guarantee=commitment; 100% guaranteed=reliable; 100%=fully; risk-free=low commitment; risk free=low commitment; no risk=low commitment; no obligation=no pressure; no strings attached=no pressure; miracle=; amazing=strong; incredible=notable; unbelievable=; revolutionary=new; breakthrough=new approach; life-changing=meaningful; best ever=; number one=leading; #1=leading; world's best=; mind-blowing=; secret=little-known; magic=; effortless=simple; overnight=quickly; instant results=quick results; satisfaction guaranteed=; you will not believe=; you won't believe=; once in a lifetime opportunity=; zero risk=; lose weight=; cure=; dramatically=noticeably; skyrocket=grow; explode=grow; 10x=noticeably; guaranteed results=typical results; never before=new; perfect=good fit; the best=a good",
  ),
  ...S(
    "shady",
    "dear friend=hi [name]; dear sir=hi [name]; dear madam=hi [name]; to whom it may concern=hi [name]; congratulations=; you have been selected=; you've been selected=; you are a winner=; winner=; you won=; prize=; claim your=; claim now=; verify your account=; confirm your account=; account suspended=; password=; social security=; this is not spam=; not spam=; remove me=; unsubscribe=; opt in=; opt-in=; no catch=; nigerian=; inheritance=; casino=; viagra=; pharmacy=; meds=; hidden=; undisclosed=; confidential offer=; legal=; lawsuit=; ira=; increase your sales=help with sales; mlm=; multi-level marketing=; work from home=remote; be your own boss=; online biz opportunity=",
  ),
  ...S(
    "pushy",
    "click here=see this; click below=see below; click the link=see the link; buy=get; buy direct=; order today=; call free=; call today=open to a call; sign up free=; subscribe now=; join millions=join others; visit our website=see our site; meet singles=; while you sleep=automatically; you need this=this may help; don't hesitate=feel free; do it today=; take action=next step; get started now=get started; special promotion=; promotion=; deal=option; sale=; super deal=; offer=idea; special offer=idea; exclusive offer=idea; limited offer=; trial=pilot; free trial=pilot; sample=example; demo=walkthrough; book a demo=open to a quick look; schedule a demo=open to a quick look; check this out=thought you might find this useful; see for yourself=; increase traffic=more visitors; more leads=new conversations; boost your=improve your",
  ),
  ...S("free", "free=complimentary; for free=at no cost; 100% free=no cost; totally free=no cost; absolutely free=no cost; free access=open access; free gift=small thank-you; free consultation=short call; free quote=quote; free info=details; free membership=; free money=; free offer=; free preview=preview; free sample=example; free website=; gift card=; giveaway=; get paid="),
  ...S(
    "spammy",
    "viagra=; earn=gain; spam=; junk=; weight loss=; online marketing=marketing; mass email=email; bulk email=email; email marketing=email; seo services=search visibility; web traffic=visitors; marketing solution=marketing help; lead generation=pipeline; increase revenue=grow revenue; increase sales=grow sales; growth hacking=growth; synergy=fit; leverage=use; cutting-edge=modern; best-in-class=strong; state of the art=modern; world class=strong; game changer=helpful; disruptive=new; paradigm=approach; touch base=talk; circle back=follow up; quick call=short chat; hope this email finds you well=; i hope you are doing well=; just checking in=following up; just following up=following up; bumping this=following up; reaching out=writing; per my last email=; as per=as",
  ),
];

/** Category -> badge tone. */
export const CAT_TONE: Record<SpamCat, "error" | "warning" | "info" | "brand" | "default" | "success"> = {
  urgency: "warning",
  money: "error",
  overpromise: "brand",
  shady: "error",
  pushy: "warning",
  free: "info",
  spammy: "default",
};
export const CAT_WEIGHT: Record<SpamCat, number> = { urgency: 3, money: 3, overpromise: 3, shady: 5, pushy: 2, free: 3, spammy: 1 };
export const CAT_ORDER: SpamCat[] = ["shady", "money", "urgency", "overpromise", "free", "pushy", "spammy"];
