# World English Bible (with Deuterocanon)

- Language: en (ltr)
- Licence: Public domain
- Source: https://ebible.org/find/show.php?id=eng-web (VPL text file, retrieved 2026-12-05)
- Books: 81, verses: 38029, size: 5.43 MB in 82 files

World English Bible with the Deuterocanon (eng-web), a modern public-domain translation by Michael Paul Johnson and volunteers. The text is dedicated to the public domain; "World English Bible" is a trademark of eBible.org, so changed texts must not use the name.

Format: index.json lists the books with verse counts per chapter (`c` gives chapter ids when they are not 1..n); <book>.json is a ScriptureDoc with one section per chapter. Text is kept exactly as published; it was converted by a script outside the repo (faith-tests/christian/build/scripture.mjs), with no edits to wording.

Used by: bible-reader, random-bible-verse, bible-verse-of-the-day (via votd/), bible-reading-plan (web index only, for chapter lengths).
