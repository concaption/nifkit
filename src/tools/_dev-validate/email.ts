// Offline email checks: syntax (RFC 5321/5322 practical subset), disposable domains, role accounts, typos.
export const DISPOSABLE = new Set(
  (
    "10minutemail.com 10minutemail.net 20minutemail.com 33mail.com anonbox.net anonymbox.com binkmail.com bobmail.info burnermail.io byom.de chacuo.net clrmail.com cool.fr.nf courriel.fr.nf deadaddress.com despam.it discard.email discardmail.com disposableemailaddresses.com dispostable.com dodgit.com dropmail.me duck2.club e4ward.com easytrashmail.com emailondeck.com emailtemporanea.com emailtemporario.com.br emltmp.com fakeinbox.com fakemail.net filzmail.com getairmail.com getnada.com gishpuppy.com guerrillamail.biz guerrillamail.com guerrillamail.de guerrillamail.info guerrillamail.net guerrillamail.org guerrillamailblock.com harakirimail.com hidemail.de incognitomail.org inboxbear.com inboxkitten.com jetable.fr.nf jetable.org kasmail.com killmail.net klzlk.com koszmail.pl kurzepost.de linshiyouxiang.net mail-temp.com mail.tm mail7.io mailcatch.com maildrop.cc mailexpire.com mailforspam.com mailinator.com mailinator.net mailinator2.com mailmoat.com mailnesia.com mailnull.com mailpoof.com mailsac.com mailtemp.info mailtothis.com meltmail.com mintemail.com moakt.com mohmal.com mt2015.com mytemp.email mytrashmail.com nada.email no-spam.ws nowmymail.com objectmail.com onewaymail.com owlymail.com pookmail.com proxymail.eu rcpt.at receiveee.com rmqkr.net safetymail.info sharklasers.com shieldemail.com sneakemail.com sofort-mail.de spam4.me spamavert.com spambog.com spambox.us spamex.com spamfree24.org spamgourmet.com spamhole.com spaml.de spammotel.com spamspot.com tempail.com tempemail.net tempinbox.com tempmail.dev tempmail.net tempmail.plus temp-mail.io temp-mail.org tempmailo.com tempr.email tempymail.com throwam.com throwawaymail.com tmail.ws tmpmail.net tmpmail.org trash-mail.com trashmail.com trashmail.de trashmail.me trashmail.net trbvm.com wegwerfmail.de wegwerfmail.net wh4f.org yepmail.net yopmail.com yopmail.fr yopmail.net zetmail.com zoemail.org mailinater.com spambox.xyz emailfake.com fakemailgenerator.com tempmailaddress.com 1secmail.com 1secmail.net 1secmail.org dropmail.me mailto.plus fexpost.com fexbox.org rover.info inboxalias.com tmails.net minutemail.com"
  ).split(" "),
);

const ROLE = new Set("admin administrator billing contact help hello hi info inquiries jobs mail marketing media news newsletter no-reply noreply office postmaster press privacy sales security support team webmaster abuse careers enquiries accounts hr".split(" "));

const COMMON = ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com", "aol.com", "live.com", "msn.com", "protonmail.com", "proton.me", "gmx.com", "gmx.de", "yandex.com", "mail.ru", "zoho.com", "me.com", "comcast.net", "web.de", "hotmail.co.uk", "yahoo.co.uk"];

function lev(a: string, b: string) {
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) m[i][j] = Math.min(m[i][j], m[i - 2][j - 2] + 1);
    }
  return m[a.length][b.length];
}

export type EmailCheck = { address: string; ok: boolean; code?: string; local: string; domain: string; disposable: boolean; role: boolean; typo: string };

/** "Name <a@b.c>" -> "a@b.c"; strips mailto: and surrounding punctuation. */
export function extractAddress(s: string) {
  const m = /<([^<>]+)>/.exec(s);
  let a = (m ? m[1] : s).trim().replace(/^mailto:/i, "");
  a = a.replace(/^["'(\[]+|["')\].,;:]+$/g, "");
  return a;
}

export function checkEmail(raw: string): EmailCheck {
  const address = extractAddress(raw);
  const base = { address, local: "", domain: "", disposable: false, role: false, typo: "" };
  const at = address.lastIndexOf("@");
  if (at < 0) return { ...base, ok: false, code: "e_noAt" };
  const local = address.slice(0, at);
  const domain = address.slice(at + 1);
  const r = { ...base, local, domain };
  if (!local) return { ...r, ok: false, code: "e_noLocal" };
  if (!domain) return { ...r, ok: false, code: "e_noDomain" };
  const quoted = /^"(?:[^"\\\r\n]|\\.)*"$/.test(local);
  if (!quoted && local.includes("@")) return { ...r, ok: false, code: "e_multiAt" };
  if (address.length > 254) return { ...r, ok: false, code: "e_tooLong" };
  if (local.length > 64) return { ...r, ok: false, code: "e_localLong" };
  if (!quoted) {
    if (/\s/.test(local)) return { ...r, ok: false, code: "e_space" };
    if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return { ...r, ok: false, code: "e_dots" };
    if (!/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.\-\u0080-￿]+$/.test(local)) return { ...r, ok: false, code: "e_localChars" };
  }
  if (/^\[.*\]$/.test(domain)) {
    const ip = domain.slice(1, -1);
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(ip) && ip.split(".").every((n) => +n <= 255)) return { ...r, ok: true, code: "e_ipLiteral" };
    if (/^IPv6:[0-9a-f:.]+$/i.test(ip)) return { ...r, ok: true, code: "e_ipLiteral" };
    return { ...r, ok: false, code: "e_badDomain" };
  }
  const d = domain.toLowerCase().replace(/\.$/, "");
  const labels = d.split(".");
  if (labels.length < 2) return { ...r, ok: false, code: "e_noTld" };
  for (const l of labels) {
    if (!l) return { ...r, ok: false, code: "e_dotsDomain" };
    if (l.length > 63) return { ...r, ok: false, code: "e_labelLong" };
    if (!/^[a-z0-9\u0080-￿](?:[a-z0-9\u0080-￿-]*[a-z0-9\u0080-￿])?$/.test(l)) return { ...r, ok: false, code: "e_badDomain" };
  }
  const tld = labels[labels.length - 1];
  if (!/^([a-z\u0080-￿]{2,63}|xn--[a-z0-9-]{2,59})$/.test(tld)) return { ...r, ok: false, code: "e_badTld" };
  const disposable = DISPOSABLE.has(d) || DISPOSABLE.has(labels.slice(-2).join("."));
  const role = ROLE.has(local.toLowerCase().replace(/\+.*$/, ""));
  let typo = "";
  if (!COMMON.includes(d)) {
    for (const cmn of COMMON) {
      const dist = lev(d, cmn);
      if (dist > 0 && dist <= (cmn.length > 9 ? 2 : 1)) {
        typo = cmn;
        break;
      }
    }
  }
  return { ...r, ok: true, disposable, role, typo };
}
