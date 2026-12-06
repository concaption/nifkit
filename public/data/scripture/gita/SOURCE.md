# Bhagavad Gita

## sa.json: Sanskrit text

- Content: the Devanagari text of the Bhagavad Gita, 18 chapters, 701 verse entries (13.1 counted as in the source).
- Licence: the Sanskrit text is public domain. The digital copy is from the `gita/gita` repository (https://github.com/gita/gita), released under the Unlicense.
- Only the `text` field (Devanagari) and the chapter names were taken. The repository's transliterations, word meanings, translations and commentaries were NOT used (they come from modern, copyrighted editions).
- Transliteration shown by the tool is generated on the device with `devanagariToLatin` (src/tools/_faith/translit.ts).

## arnold.json: English verse translation

- Edition: Sir Edwin Arnold, "The Song Celestial, or Bhagavad-Gita" (1885). Public domain.
- Source: Project Gutenberg eBook #2388 (https://www.gutenberg.org/ebooks/2388). Gutenberg header, footer and licence text removed; the translation text is unchanged.
- Stored per chapter as stanzas (paragraphs). Arnold does not number verses, so verses are not aligned one to one with the Sanskrit.

No Gita Press, ISKCON (Bhaktivedanta) or other modern copyrighted translation is included.
