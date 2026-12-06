# Country flags

250 SVG flags, one per country, named by ISO 3166-1 alpha-3 code in lower case (pak.svg).
From the `world-countries` npm package 5.1.0 (`data/*.svg`), unmodified. The package data is ODbL 1.0 (attribution shown on country-facts); the flag artwork itself is from Wikimedia Commons, mostly public domain.
Loaded one at a time by `src/tools/country-facts.tsx` (lazy `<img>`), so a visitor downloads only the flags on screen.
