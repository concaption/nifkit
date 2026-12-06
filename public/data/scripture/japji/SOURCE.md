# Japji Sahib (Gurmukhi)

Text: Sri Guru Granth Sahib, ang 1 to 8 (Japji Sahib), 385 lines, from the Shabad OS database
(https://github.com/shabados/database, collections/lines, bani JAPJ), downloaded 2026-12-05.

Licence: the Shabad OS README marks Gurbani texts in its data folder with the Creative Commons
Public Domain Mark 1.0 (https://creativecommons.org/publicdomain/mark/1.0/), and asks that the honour of the
original work is kept: no adding to, deleting from or altering the words. The repository code is MIT.

What we changed: only the vishraam (pause) marks `;` `.` `,` that Shabad OS adds from the Damdami Taksal
vishraam pothi were removed, so only the Gurbani words and the ॥ ॥N॥ marks remain. Lines are grouped into
Mool Mantar, Jap, the opening Salok, pauris 1 to 38 and the closing Salok by their ॥N॥ endings. No word was changed.

Not shipped:
- Any translation. The database also holds the SGPC (Manmohan Singh) and Sant Singh Khalsa English
  translations; neither is openly licensed, so neither is used.
- Macauliffe's 1909 English (public domain) was considered, but the only digital copies are uncorrected OCR
  with footnotes interleaved; it needs a careful hand-proofed edition before it can be shown next to Gurbani.

Transliteration shown in the tool is generated at run time by src/tools/_faith/translit.ts (rule-based).
