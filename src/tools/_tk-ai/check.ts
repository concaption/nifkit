// Local checks for AI-written code: nothing here calls a model, so a reply can be trusted only as far as it passes.

/** Spreadsheet functions common to Excel and Google Sheets (plus a few app-specific ones), for an "unknown function" warning. */
const FUNCS = new Set(
  (
    "ABS AND AVERAGE AVERAGEIF AVERAGEIFS CEILING CHAR CHOOSE CLEAN CODE COLUMN COLUMNS CONCAT CONCATENATE COUNT COUNTA COUNTBLANK COUNTIF COUNTIFS " +
    "DATE DATEDIF DATEVALUE DAY DAYS EDATE EOMONTH EXACT FALSE FILTER FIND FLOOR FORMAT HLOOKUP HOUR IF IFERROR IFNA IFS INDEX INDIRECT INT ISBLANK " +
    "ISERROR ISNUMBER ISTEXT ISOWEEKNUM LARGE LEFT LEN LET LOWER LOOKUP MATCH MAX MAXIFS MEDIAN MID MIN MINIFS MINUTE MOD MONTH NETWORKDAYS NOT NOW " +
    "OFFSET OR PMT PROPER RAND RANDBETWEEN RANK REPLACE REPT RIGHT ROUND ROUNDDOWN ROUNDUP ROW ROWS SEARCH SECOND SEQUENCE SMALL SORT SORTBY SQRT " +
    "STDEV SUBSTITUTE SUBTOTAL SUM SUMIF SUMIFS SUMPRODUCT SWITCH TEXT TEXTJOIN TEXTBEFORE TEXTAFTER TEXTSPLIT TIME TODAY TRANSPOSE TRIM TRUE " +
    "UNIQUE UPPER VALUE VLOOKUP WEEKDAY WEEKNUM WORKDAY XLOOKUP XMATCH XOR YEAR YEARFRAC LAMBDA MAP REDUCE BYROW BYCOL TAKE DROP CHOOSECOLS " +
    "CHOOSEROWS VSTACK HSTACK WRAPROWS WRAPCOLS TOCOL TOROW EXPAND ARRAYFORMULA QUERY IMPORTRANGE SPLIT JOIN REGEXMATCH REGEXEXTRACT REGEXREPLACE " +
    "GOOGLEFINANCE GOOGLETRANSLATE IMAGE SPARKLINE FLATTEN COUNTUNIQUE IFERROR AVERAGEA MAXA MINA PRODUCT POWER EXP LN LOG LOG10 PI TRUNC SIGN " +
    "NPV IRR FV PV RATE NPER XNPV XIRR CORREL FORECAST TREND SLOPE INTERCEPT PERCENTILE QUARTILE MODE STDEVP VAR VARP HYPERLINK ADDRESS CELL " +
    "ISEVEN ISODD ISFORMULA ISLOGICAL ISNA ISREF N NA T TYPE UNICHAR UNICODE DOLLAR FIXED NUMBERVALUE BASE DECIMAL GCD LCM FACT COMBIN PERMUT " +
    "SUMSQ MMULT FREQUENCY RANK.EQ RANK.AVG STDEV.S STDEV.P VAR.S VAR.P PERCENTILE.INC QUARTILE.INC MODE.SNGL CEILING.MATH FLOOR.MATH WORKDAY.INTL NETWORKDAYS.INTL"
  ).split(" "),
);

export type FormulaCheck = { issues: ("paren" | "quote" | "equals")[]; fns: string[]; unknown: string[] };

export function checkFormula(f: string): FormulaCheck {
  const issues: FormulaCheck["issues"] = [];
  const s = f.trim();
  if (!s.startsWith("=")) issues.push("equals");
  let depth = 0;
  let inStr = false;
  let bad = false;
  const fns = new Set<string>();
  // Strip strings while counting parentheses.
  let code = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') {
      if (inStr && s[i + 1] === '"') {
        i++;
        continue;
      }
      inStr = !inStr;
      code += " ";
      continue;
    }
    if (inStr) continue;
    code += ch;
    if (ch === "(") depth++;
    else if (ch === ")" && --depth < 0) bad = true;
  }
  if (inStr) issues.push("quote");
  if (bad || depth !== 0) issues.push("paren");
  for (const m of code.matchAll(/(?<![A-Za-z0-9_.!$])([A-Za-z][A-Za-z0-9_.]*)\s*\(/g)) fns.add(m[1].toUpperCase());
  const list = [...fns];
  return { issues, fns: list, unknown: list.filter((n) => !FUNCS.has(n) && !n.startsWith("_XLFN.")) };
}

/** Pull a pattern and flags out of "/abc/gi" or a bare pattern. */
export function splitRegex(code: string, flags = ""): { pattern: string; flags: string } {
  const m = /^\/([\s\S]+)\/([dgimsuvy]*)$/.exec(code.trim());
  if (m) return { pattern: m[1], flags: m[2] || flags };
  return { pattern: code.trim(), flags };
}

export function regexError(pattern: string, flags: string): string | null {
  try {
    new RegExp(pattern, flags);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Full-string match test for one example (whether the pattern finds a match anywhere in it). */
export function regexFinds(pattern: string, flags: string, s: string): boolean | null {
  try {
    return new RegExp(pattern, flags.replace(/[gy]/g, "")).test(s);
  } catch {
    return null;
  }
}
