// The "Try a sample" drawing: gradients, groups with transforms, arcs, curves, a star, text and opacity, so every
// panel has something to show.
export const SAMPLE_NAME = "sample-postcard.svg";

export const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2b3a8c"/>
      <stop offset="0.55" stop-color="#f08a5d"/>
      <stop offset="1" stop-color="#fcd29f"/>
    </linearGradient>
    <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#fff7d6"/>
      <stop offset="0.6" stop-color="#ffd166"/>
      <stop offset="1" stop-color="#ffb347" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect id="background" width="800" height="500" fill="url(#sky)"/>
  <circle id="sun-disc" cx="560" cy="250" r="110" fill="url(#sun)"/>
  <g id="clouds" fill="#ffffff" opacity="0.85">
    <g id="cloud-left" transform="translate(120 90)">
      <ellipse cx="0" cy="20" rx="60" ry="22"/>
      <ellipse cx="35" cy="5" rx="40" ry="28"/>
      <ellipse cx="-30" cy="10" rx="30" ry="20"/>
    </g>
    <g id="cloud-right" transform="translate(640 70) scale(0.7)">
      <ellipse cx="0" cy="20" rx="60" ry="22"/>
      <ellipse cx="35" cy="5" rx="40" ry="28"/>
    </g>
  </g>
  <path id="far-hills" d="M0 330 C120 270 220 300 320 280 S520 240 620 290 S760 300 800 280 V500 H0 Z" fill="#6d4c8f" opacity="0.8"/>
  <path id="near-hills" d="M0 400 Q150 330 300 380 T600 370 Q700 350 800 390 V500 H0 Z" fill="#3a2a5d"/>
  <path id="lake" d="M260 470 a140 26 0 1 0 280 0 a140 26 0 1 0 -280 0 Z" fill="#9ad1d4" opacity="0.7"/>
  <polygon id="star" points="120,190 127.1,205.3 143.8,207.3 131.4,218.7 134.7,235.2 120,227 105.3,235.2 108.6,218.7 96.2,207.3 112.9,205.3" fill="#fff2b3"/>
  <text id="title" x="400" y="140" font-family="Georgia, serif" font-size="56" font-weight="700" text-anchor="middle" fill="#ffffff">Hello, SVG</text>
  <text id="caption" x="400" y="178" font-family="Inter, Arial, sans-serif" font-size="18" text-anchor="middle" fill="#ffffff" opacity="0.85">Double-click text to edit. Drag anything.</text>
</svg>`;
