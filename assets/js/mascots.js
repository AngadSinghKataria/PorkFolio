/**
 * PorkFolio — Expressive Cartoon Woodcut / Linocut SVG Art & Icon Library
 * Hand-inked curved cartoon proportions, bold lampblack (#1D1510) relief outlines,
 * engraved gouge & cross-hatch shading, and limited vintage block-print ink fills.
 * Zero external image dependencies; zero raw system emojis.
 */

/**
 * Custom hand-inked cartoon-woodcut UI icons (replaces all raw system emojis).
 */
export function getWoodcutIcon(name = 'star', size = 18) {
  const s = Number(size) || 18;
  const wrap = (inner) =>
    `<svg class="wc-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true" focusable="false">${inner}</svg>`;

  const icons = {
    magnifier: wrap(`
      <circle cx="10.5" cy="10.5" r="6.5" fill="#F7EEDB" stroke="currentColor" stroke-width="2.4"/>
      <path d="M8 8.5 Q10 6.5 12.5 8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M15.4 15.4 L21 21" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
    `),
    barn: wrap(`
      <path d="M2 11 L6 5 L12 2 L18 5 L22 11 Z" fill="#9E2B1C" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
      <rect x="4" y="11" width="16" height="11" fill="#F7EEDB" stroke="currentColor" stroke-width="2"/>
      <rect x="8.5" y="14" width="7" height="8" fill="#9E2B1C" stroke="currentColor" stroke-width="1.8"/>
      <path d="M8.5 14 L15.5 22 M15.5 14 L8.5 22" stroke="#F7EEDB" stroke-width="1.4"/>
    `),
    'pig-seal': wrap(`
      <circle cx="12" cy="12" r="9.5" fill="#9E2B1C" stroke="currentColor" stroke-width="2"/>
      <ellipse cx="12" cy="12.5" rx="5.5" ry="4" fill="#F7EEDB" stroke="currentColor" stroke-width="1.8"/>
      <ellipse cx="10.2" cy="12.5" rx="1.1" ry="1.6" fill="currentColor"/>
      <ellipse cx="13.8" cy="12.5" rx="1.1" ry="1.6" fill="currentColor"/>
    `),
    folder: wrap(`
      <path d="M2.5 6.5 H9 L11 9 H21.5 V19.5 H2.5 Z" fill="#D69E3B" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>
      <line x1="5" y1="13" x2="19" y2="13" stroke="currentColor" stroke-width="1.4"/>
      <line x1="5" y1="16.2" x2="15" y2="16.2" stroke="currentColor" stroke-width="1.4"/>
    `),
    hay: wrap(`
      <rect x="3" y="6" width="18" height="12" rx="1.5" fill="#D69E3B" stroke="currentColor" stroke-width="2.1"/>
      <line x1="8.5" y1="6" x2="8.5" y2="18" stroke="#9E2B1C" stroke-width="2.2"/>
      <line x1="15.5" y1="6" x2="15.5" y2="18" stroke="#9E2B1C" stroke-width="2.2"/>
      <path d="M5 10 H7 M10.5 14 H13.5 M17 10 H19" stroke="currentColor" stroke-width="1.4"/>
    `),
    star: wrap(`
      <path d="M12 2 L14.7 8.4 L21.5 9.2 L16.4 13.8 L17.9 20.6 L12 17.1 L6.1 20.6 L7.6 13.8 L2.5 9.2 L9.3 8.4 Z" fill="#D69E3B" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    `),
    door: wrap(`
      <rect x="4" y="3" width="16" height="18" rx="1" fill="#9E2B1C" stroke="currentColor" stroke-width="2.2"/>
      <line x1="12" y1="3" x2="12" y2="21" stroke="currentColor" stroke-width="2"/>
      <path d="M4 3 L12 21 M12 3 L4 21 M12 3 L20 21 M20 3 L12 21" stroke="#F7EEDB" stroke-width="1.3"/>
      <circle cx="10" cy="12" r="1.2" fill="currentColor"/>
      <circle cx="14" cy="12" r="1.2" fill="currentColor"/>
    `),
    stamp: wrap(`
      <path d="M9.5 4 C9.5 2, 14.5 2, 14.5 4 L13.5 12 H10.5 Z" fill="#5C3A21" stroke="currentColor" stroke-width="2"/>
      <rect x="4" y="12" width="16" height="6" rx="1" fill="#9E2B1C" stroke="currentColor" stroke-width="2"/>
      <rect x="5" y="18" width="14" height="3" fill="currentColor"/>
    `),
    download: wrap(`
      <path d="M12 3 V14.5 M7.5 10.5 L12 15.2 L16.5 10.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M4 17.5 V20 H20 V17.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    `),
    signpost: wrap(`
      <line x1="11" y1="3" x2="11" y2="22" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M4 6 H17 L21 9 L17 12 H4 Z" fill="#D69E3B" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
      <path d="M20 14 H7 L3.5 16.5 L7 19 H20 Z" fill="#F7EEDB" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    `),
    question: wrap(`
      <rect x="3" y="3" width="18" height="18" rx="2" fill="#EEDCB4" stroke="currentColor" stroke-width="2.1"/>
      <path d="M9.2 9.2 C9.2 7.2 14.8 7.2 14.8 9.6 C14.8 11.4 12 11.6 12 13.6" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>
      <circle cx="12" cy="17" r="1.4" fill="currentColor"/>
    `),
    steps: wrap(`
      <path d="M4 19 H9 V14 H14 V9 H20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="6.5" cy="15.5" r="1.3" fill="#9E2B1C"/>
      <circle cx="11.5" cy="10.5" r="1.3" fill="#9E2B1C"/>
      <circle cx="17" cy="5.5" r="1.3" fill="#9E2B1C"/>
    `),
    check: wrap(`
      <rect x="3" y="3" width="18" height="18" rx="2" fill="#3E5C3A" stroke="currentColor" stroke-width="2.1"/>
      <path d="M7.5 12.2 L10.8 15.5 L17 8.5" fill="none" stroke="#F7EEDB" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    `),
    alert: wrap(`
      <path d="M12 3 L21.5 19.5 H2.5 Z" fill="#D69E3B" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>
      <line x1="12" y1="9.2" x2="12" y2="14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="12" cy="16.8" r="1.3" fill="currentColor"/>
    `),
    menu: wrap(`
      <line x1="3" y1="6.5" x2="21" y2="6.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
      <line x1="3" y1="12" x2="21" y2="12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
      <line x1="3" y1="17.5" x2="21" y2="17.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
    `),
    scroll: wrap(`
      <path d="M5 4 H17 C18.8 4 19.5 5.2 19.5 6.8 V18.5 C19.5 19.8 18.5 20.5 17 20.5 H6.5 C5 20.5 4.2 19.5 4.2 18 V6 C4.2 4.8 4.5 4 5 4 Z" fill="#F7EEDB" stroke="currentColor" stroke-width="2.1"/>
      <line x1="8" y1="9" x2="16" y2="9" stroke="#9E2B1C" stroke-width="2"/>
      <line x1="8" y1="12.8" x2="15.5" y2="12.8" stroke="currentColor" stroke-width="1.6"/>
      <line x1="8" y1="16.2" x2="13.5" y2="16.2" stroke="currentColor" stroke-width="1.6"/>
    `),
    ribbon: wrap(`
      <path d="M2 7 H22 L19.5 12 L22 17 H2 L4.5 12 Z" fill="#9E2B1C" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
      <line x1="7" y1="12" x2="17" y2="12" stroke="#F7EEDB" stroke-width="1.8"/>
    `),
  };

  return icons[name] || icons.star;
}

/**
 * Woodcut Almanac wheat-and-star horizontal divider flourish.
 */
export function getWoodcutDivider() {
  return `
    <div class="woodcut-divider" aria-hidden="true">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 26" width="320" height="24">
        <line x1="8" y1="13" x2="136" y2="13" stroke="#1D1510" stroke-width="2.2"/>
        <line x1="224" y1="13" x2="352" y2="13" stroke="#1D1510" stroke-width="2.2"/>
        <path d="M136 13 C144 6, 152 6, 158 13 C152 20, 144 20, 136 13 Z" fill="#C48829" stroke="#1D1510" stroke-width="1.8"/>
        <path d="M224 13 C216 6, 208 6, 202 13 C208 20, 216 20, 224 13 Z" fill="#C48829" stroke="#1D1510" stroke-width="1.8"/>
        <path d="M180 3 L183 10 L190 13 L183 16 L180 23 L177 16 L170 13 L177 10 Z" fill="#9E2B1C" stroke="#1D1510" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>
    </div>
  `;
}

const PROP_SVGS = {
  wave: `
    <g transform="translate(103, 78)">
      <!-- Lively waving piglet arm + rolled parchment scroll -->
      <path d="M2 24 C10 14, 16 4, 24 6 C30 8, 29 19, 20 26 C14 31, 6 33, 0 29 Z" fill="#DF9684" stroke="#1D1510" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M22 8 L27 12" stroke="#1D1510" stroke-width="2" stroke-linecap="round"/>
      <path d="M28 -2 L33 -9 M33 5 L41 3 M31 13 L38 16" stroke="#1D1510" stroke-width="2.4" stroke-linecap="round"/>
    </g>
  `,
  merge: `
    <g transform="translate(96, 76)">
      <path d="M2 10 L26 6 L30 34 L6 38 Z" fill="#F7EEDB" stroke="#1D1510" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M8 5 L32 9 L28 37 L4 33 Z" fill="#EEDCB4" stroke="#1D1510" stroke-width="2.8" stroke-linejoin="round"/>
      <line x1="12" y1="14" x2="26" y2="16.5" stroke="#9E2B1C" stroke-width="2.5"/>
      <line x1="11" y1="20" x2="25" y2="22.5" stroke="#1D1510" stroke-width="1.8"/>
      <line x1="10" y1="26" x2="22" y2="28" stroke="#1D1510" stroke-width="1.8"/>
      <!-- Red twine bow -->
      <path d="M5 19 Q18 23 30 22" fill="none" stroke="#9E2B1C" stroke-width="2.6"/>
    </g>
  `,
  scissors: `
    <g transform="translate(96, 76)">
      <path d="M8 26 L32 4" stroke="#1D1510" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M8 10 L32 32" stroke="#1D1510" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M12 22 L30 6" stroke="#F7EEDB" stroke-width="1.4" stroke-linecap="round"/>
      <circle cx="7" cy="27" r="6.5" fill="#F7EEDB" stroke="#9E2B1C" stroke-width="3.2"/>
      <circle cx="7" cy="9" r="6.5" fill="#F7EEDB" stroke="#9E2B1C" stroke-width="3.2"/>
    </g>
  `,
  paint: `
    <g transform="translate(96, 74)">
      <rect x="3" y="3" width="26" height="11" rx="2" fill="#1D1510" stroke="#1D1510" stroke-width="2"/>
      <line x1="7" y1="7" x2="25" y2="7" stroke="#F7EEDB" stroke-width="1.5"/>
      <path d="M29 8 H35 V20 H17 V35" fill="none" stroke="#5C3A21" stroke-width="3.8" stroke-linejoin="round"/>
      <rect x="12" y="29" width="10" height="13" rx="2" fill="#C48829" stroke="#1D1510" stroke-width="2.5"/>
      <line x1="14" y1="33" x2="20" y2="33" stroke="#1D1510" stroke-width="1.4"/>
      <line x1="14" y1="37" x2="20" y2="37" stroke="#1D1510" stroke-width="1.4"/>
    </g>
  `,
  stamp: `
    <g transform="translate(96, 78)">
      <path d="M12 4 C12 -3, 24 -3, 24 4 L21 18 H15 Z" fill="#5C3A21" stroke="#1D1510" stroke-width="2.8"/>
      <path d="M16 5 L16 15" stroke="#E5D2B0" stroke-width="1.4"/>
      <rect x="3" y="18" width="30" height="10" rx="2" fill="#9E2B1C" stroke="#1D1510" stroke-width="2.8"/>
      <rect x="5" y="28" width="26" height="5" fill="#1D1510"/>
    </g>
  `,
  quill: `
    <g transform="translate(95, 68)">
      <path d="M31 2 C13 8, 5 24, 4 42 C18 36, 30 24, 31 2 Z" fill="#F7EEDB" stroke="#1D1510" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M14 18 L24 14 M11 25 L22 21 M9 32 L18 29" stroke="#1D1510" stroke-width="1.6"/>
      <line x1="26" y1="8" x2="2" y2="44" stroke="#9E2B1C" stroke-width="2.8" stroke-linecap="round"/>
    </g>
  `,
  baler: `
    <g transform="translate(94, 80)">
      <rect x="0" y="6" width="34" height="24" rx="2" fill="#D69E3B" stroke="#1D1510" stroke-width="3"/>
      <path d="M4 12 H8 M14 16 H20 M26 13 H30 M5 23 H9 M15 24 H21 M25 22 H30" stroke="#1D1510" stroke-width="1.6"/>
      <line x1="10" y1="6" x2="10" y2="30" stroke="#9E2B1C" stroke-width="3.2"/>
      <line x1="24" y1="6" x2="24" y2="30" stroke="#9E2B1C" stroke-width="3.2"/>
    </g>
  `,
  detective: `
    <g transform="translate(94, 74)">
      <circle cx="15" cy="15" r="12" fill="#DDE4D0" stroke="#1D1510" stroke-width="3.4"/>
      <path d="M9 10 Q13 7 18 9" fill="none" stroke="#F7EEDB" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="24" y1="24" x2="36" y2="36" stroke="#5C3A21" stroke-width="6" stroke-linecap="round"/>
      <line x1="24" y1="24" x2="36" y2="36" stroke="#1D1510" stroke-width="1.6" stroke-linecap="round"/>
    </g>
  `,
  lock: `
    <g transform="translate(97, 76)">
      <path d="M7 15 V10 A9 9 0 0 1 25 10 V15" fill="none" stroke="#1D1510" stroke-width="4" stroke-linecap="round"/>
      <rect x="2" y="15" width="28" height="21" rx="2" fill="#C48829" stroke="#1D1510" stroke-width="3"/>
      <line x1="5" y1="20" x2="27" y2="20" stroke="#1D1510" stroke-width="1.4"/>
      <line x1="5" y1="31" x2="27" y2="31" stroke="#1D1510" stroke-width="1.4"/>
      <circle cx="16" cy="25.5" r="3" fill="#1D1510"/>
    </g>
  `,
  lantern: `
    <g transform="translate(97, 72)">
      <path d="M8 9 Q15 0 22 9" fill="none" stroke="#1D1510" stroke-width="2.8"/>
      <rect x="6" y="9" width="18" height="22" rx="2" fill="#D69E3B" stroke="#1D1510" stroke-width="2.8"/>
      <line x1="15" y1="9" x2="15" y2="31" stroke="#1D1510" stroke-width="1.6"/>
      <circle cx="15" cy="20" r="4.8" fill="#F7EEDB" stroke="#1D1510" stroke-width="1.6"/>
      <rect x="4" y="31" width="22" height="6" rx="1.5" fill="#9E2B1C" stroke="#1D1510" stroke-width="2.6"/>
    </g>
  `,
};

/**
 * Expressive Cartoon Woodcut Barnaby the Pig (organic storybook curves + woodcut gouge shading).
 */
export function getPigMascot(pose = 'wave', { size = 116, label = 'Barnaby the Cartoon Woodcut Pig' } = {}) {
  const prop = PROP_SVGS[pose] || PROP_SVGS.wave;
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 148 140" width="${size}" height="${Math.round(size * 0.95)}" role="img" aria-label="${label}" class="anim-pig-bob">
      <!-- Springy Curly Pig Tail -->
      <path class="pig-tail" d="M24 102 C10 99, 8 83, 19 85 C25 86, 23 95, 16 95" fill="none" stroke="#1D1510" stroke-width="4.6" stroke-linecap="round"/>
      <path class="pig-tail" d="M24 102 C10 99, 8 83, 19 85 C25 86, 23 95, 16 95" fill="none" stroke="#DF9684" stroke-width="2" stroke-linecap="round"/>

      <!-- Chubby Cartoon Torso & Patched Heritage Sage Overalls -->
      <path d="M28 104 C28 80, 46 76, 66 76 C86 76, 104 82, 104 104 C104 124, 88 131, 66 131 C44 131, 28 124, 28 104 Z" fill="#DF9684" stroke="#1D1510" stroke-width="3.6"/>
      <!-- Left Arm & Cloven Hoof -->
      <path d="M33 93 C20 96, 18 108, 28 112 C34 114, 40 109, 41 103" fill="#DF9684" stroke="#1D1510" stroke-width="3.2" stroke-linecap="round"/>
      <!-- Sage Overalls -->
      <path d="M36 93 Q66 105 96 93 L93 125 Q66 134 39 125 Z" fill="#3E5C3A" stroke="#1D1510" stroke-width="3.4" stroke-linejoin="round"/>
      <!-- Pocket & Woodcut Engraving Hatch Lines -->
      <rect x="54" y="103" width="24" height="16" rx="2" fill="#2F4A2C" stroke="#1D1510" stroke-width="2.2"/>
      <path d="M58 108 H74 M58 113 H71" stroke="#F7EEDB" stroke-width="1.4" stroke-dasharray="3 2"/>
      <g stroke="#1D1510" stroke-width="1.4" opacity="0.65">
        <line x1="42" y1="104" x2="49" y2="123"/>
        <line x1="48" y1="105" x2="53" y2="124"/>
        <line x1="81" y1="105" x2="86" y2="123"/>
        <line x1="87" y1="103" x2="91" y2="120"/>
      </g>
      <!-- Overall Straps & Brass Buttons -->
      <path d="M46 80 L55 80 L57 101 L48 101 Z" fill="#3E5C3A" stroke="#1D1510" stroke-width="2.8"/>
      <path d="M77 80 L86 80 L84 101 L75 101 Z" fill="#3E5C3A" stroke="#1D1510" stroke-width="2.8"/>
      <circle cx="52.5" cy="96" r="3.4" fill="#D69E3B" stroke="#1D1510" stroke-width="1.8"/>
      <circle cx="79.5" cy="96" r="3.4" fill="#D69E3B" stroke="#1D1510" stroke-width="1.8"/>

      <!-- Expressive Floppy Cartoon Pig Ears (Curved & Folded) -->
      <path class="pig-ear-left" d="M36 44 C20 26, 28 12, 46 22 C52 25, 55 33, 52 40 Z" fill="#C86D5B" stroke="#1D1510" stroke-width="3.5" stroke-linejoin="round"/>
      <path class="pig-ear-left" d="M34 32 Q42 26 48 34 M37 37 Q44 33 49 38" fill="none" stroke="#1D1510" stroke-width="1.6"/>
      <path class="pig-ear-right" d="M96 44 C112 26, 104 12, 86 22 C80 25, 77 33, 80 40 Z" fill="#C86D5B" stroke="#1D1510" stroke-width="3.5" stroke-linejoin="round"/>
      <path class="pig-ear-right" d="M98 32 Q90 26 84 34 M95 37 Q88 33 83 38" fill="none" stroke="#1D1510" stroke-width="1.6"/>

      <!-- Organic Chubby Cartoon Pig Head -->
      <path d="M31 61 C31 38, 46 28, 66 28 C86 28, 101 38, 101 61 C101 80, 88 92, 66 92 C44 92, 31 80, 31 61 Z" fill="#DF9684" stroke="#1D1510" stroke-width="3.6"/>
      <!-- Carved Linocut Brow Highlight Gouge -->
      <path d="M40 46 Q50 35 64 35" fill="none" stroke="#F7EEDB" stroke-width="2.4" stroke-linecap="round" opacity="0.8"/>
      <!-- Cheek Cross-Hatch Rosy Shading -->
      <g stroke="#9E2B1C" stroke-width="1.5" opacity="0.7">
        <line x1="36" y1="64" x2="45" y2="62"/>
        <line x1="37" y1="68" x2="46" y2="66"/>
        <line x1="39" y1="72" x2="46" y2="70"/>
        <line x1="87" y1="62" x2="96" y2="64"/>
        <line x1="86" y1="66" x2="95" y2="68"/>
        <line x1="86" y1="70" x2="93" y2="72"/>
      </g>

      <!-- Jaunty Hand-Woven Cartoon Straw Hat -->
      <g transform="rotate(-4 66 28)">
        <path d="M25 30 Q66 19 107 30 Q66 39 25 30 Z" fill="#C48829" stroke="#1D1510" stroke-width="3.2" stroke-linejoin="round"/>
        <path d="M43 27 C45 6, 87 6, 89 27 Z" fill="#D69E3B" stroke="#1D1510" stroke-width="3.2" stroke-linejoin="round"/>
        <!-- Woodcut Straw Weave Lines -->
        <g stroke="#1D1510" stroke-width="1.4">
          <line x1="53" y1="13" x2="50" y2="24"/>
          <line x1="62" y1="10" x2="61" y2="24"/>
          <line x1="70" y1="10" x2="71" y2="24"/>
          <line x1="79" y1="13" x2="82" y2="24"/>
        </g>
        <!-- Red Hatband -->
        <path d="M44 25 Q66 30 88 25" fill="none" stroke="#9E2B1C" stroke-width="5.2" stroke-linecap="round"/>
        <path d="M44 22.5 Q66 27.5 88 22.5" fill="none" stroke="#1D1510" stroke-width="1.5"/>
      </g>

      <!-- Joyful Expressive Cartoon Eyes & Brows -->
      <path d="M46 44 Q52 40 58 44" fill="none" stroke="#1D1510" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M74 44 Q80 40 86 44" fill="none" stroke="#1D1510" stroke-width="2.2" stroke-linecap="round"/>
      <ellipse cx="52.5" cy="53" rx="4.2" ry="4.8" fill="#1D1510"/>
      <ellipse cx="79.5" cy="53" rx="4.2" ry="4.8" fill="#1D1510"/>
      <circle cx="51" cy="51.2" r="1.6" fill="#F7EEDB"/>
      <circle cx="78" cy="51.2" r="1.6" fill="#F7EEDB"/>

      <!-- Big Expressive Woodcut Pig Snout -->
      <g class="pig-snout">
        <path d="M49 67 C49 59, 56 56, 66 56 C76 56, 83 59, 83 67 C83 74, 76 78, 66 78 C56 78, 49 74, 49 67 Z" fill="#EBC0B3" stroke="#1D1510" stroke-width="3.2"/>
        <path d="M55 60 Q66 58 76 60" fill="none" stroke="#F7EEDB" stroke-width="1.8" stroke-linecap="round"/>
        <ellipse cx="60.5" cy="67.5" rx="3" ry="4.5" fill="#1D1510" transform="rotate(-8 60.5 67.5)"/>
        <ellipse cx="71.5" cy="67.5" rx="3" ry="4.5" fill="#1D1510" transform="rotate(8 71.5 67.5)"/>
      </g>

      <!-- Big Friendly Cartoon Grin -->
      <path d="M55 81 Q66 89 77 81" fill="none" stroke="#1D1510" stroke-width="3.2" stroke-linecap="round"/>
      ${prop}
    </svg>
  `;
}

/**
 * Hand-Carved Woodcut Crest Medallion for the Barn-Beam Marquee & Speech Tips.
 */
export function getMiniPigAvatar(size = 48) {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 68" width="${size}" height="${size}" aria-hidden="true">
      <!-- Notched Woodcut Stamp Crest -->
      <path d="M10 4 H58 L64 10 V58 L58 64 H10 L4 58 V10 Z" fill="#9E2B1C" stroke="#1D1510" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M13 8 H55 L60 13 V55 L55 60 H13 L8 55 V13 Z" fill="none" stroke="#F7EEDB" stroke-width="1.6" stroke-dasharray="4 3"/>
      <!-- Carved Barn Gable Arch -->
      <path d="M12 28 L34 11 L56 28" fill="none" stroke="#F7EEDB" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Floppy Ears -->
      <path class="pig-ear-left" d="M18 28 C11 18, 20 14, 26 23 Z" fill="#C86D5B" stroke="#1D1510" stroke-width="2.6" stroke-linejoin="round"/>
      <path class="pig-ear-right" d="M50 28 C57 18, 48 14, 42 23 Z" fill="#C86D5B" stroke="#1D1510" stroke-width="2.6" stroke-linejoin="round"/>
      <!-- Expressive Cartoon Pig Head -->
      <path d="M16 40 C16 28, 24 22, 34 22 C44 22, 52 28, 52 40 C52 50, 44 56, 34 56 C24 56, 16 50, 16 40 Z" fill="#DF9684" stroke="#1D1510" stroke-width="2.8"/>
      <!-- Eyes -->
      <circle cx="26.5" cy="34.5" r="2.8" fill="#1D1510"/>
      <circle cx="41.5" cy="34.5" r="2.8" fill="#1D1510"/>
      <circle cx="25.6" cy="33.5" r="1" fill="#F7EEDB"/>
      <circle cx="40.6" cy="33.5" r="1" fill="#F7EEDB"/>
      <!-- Snout -->
      <ellipse cx="34" cy="42.5" rx="9" ry="6.2" fill="#EBC0B3" stroke="#1D1510" stroke-width="2.4"/>
      <ellipse cx="30.8" cy="42.5" rx="1.7" ry="2.6" fill="#1D1510"/>
      <ellipse cx="37.2" cy="42.5" rx="1.7" ry="2.6" fill="#1D1510"/>
      <path d="M28 50.5 Q34 54.5 40 50.5" fill="none" stroke="#1D1510" stroke-width="2.3" stroke-linecap="round"/>
    </svg>
  `;
}

/**
 * Miniature Woodcut Trotting Piglet for the Hoof-Print Progress Trough.
 */
export function getTrottingPigSvg() {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 44" width="44" height="37" aria-hidden="true">
      <path d="M7 22 C1 20, 2 13, 8 15" fill="none" stroke="#1D1510" stroke-width="2.8" stroke-linecap="round"/>
      <ellipse cx="23" cy="24" rx="15" ry="11.5" fill="#DF9684" stroke="#1D1510" stroke-width="2.8"/>
      <!-- Woodcut belly hatch marks -->
      <path d="M13 21 L18 29 M19 20 L24 29 M25 20 L29 28" stroke="#1D1510" stroke-width="1.3"/>
      <!-- Trotting legs -->
      <path d="M15 34 L10 41 M21 34 L19 41 M29 33 L35 40 M33 32 L39 38" stroke="#1D1510" stroke-width="3" stroke-linecap="round"/>
      <!-- Head -->
      <circle cx="36" cy="19" r="9.8" fill="#DF9684" stroke="#1D1510" stroke-width="2.8"/>
      <path d="M30 11 C26 4, 34 3, 36 10 Z" fill="#C86D5B" stroke="#1D1510" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="38.5" cy="16.5" r="1.9" fill="#1D1510"/>
      <ellipse cx="45.5" cy="20.5" rx="4.5" ry="3.4" fill="#EBC0B3" stroke="#1D1510" stroke-width="2.2"/>
      <circle cx="45.5" cy="20.5" r="1.2" fill="#1D1510"/>
    </svg>
  `;
}

/**
 * Full-Bleed Cartoon Woodcut Farmstead Panorama for the Homepage Hero.
 * Integrates directly into the page (NO boxed card container!).
 */
export function getHomePanoramaSvg() {
  return `
    <svg class="panorama-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 500" preserveAspectRatio="xMidYMax slice" role="img" aria-label="Full-bleed cartoon woodcut farmstead panorama with red timber barn, spinning wooden windmill, smiling engraved sun, and Barnaby the pig waving">
      <defs>
        <pattern id="wc-sky-hatch" width="16" height="16" patternUnits="userSpaceOnUse">
          <line x1="0" y1="8" x2="16" y2="8" stroke="#1D1510" stroke-width="0.9" opacity="0.1"/>
        </pattern>
        <pattern id="wc-hill-hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
          <line x1="0" y1="0" x2="0" y2="14" stroke="#1D1510" stroke-width="1.2" opacity="0.22"/>
        </pattern>
      </defs>

      <!-- Aged Parchment Woodblock Sky -->
      <rect width="1440" height="500" fill="#F2E4C8"/>
      <rect width="1440" height="330" fill="url(#wc-sky-hatch)"/>

      <!-- Cheerful Smiling Cartoon Woodcut Sun with Stepped Rotating Beams -->
      <g transform="translate(1295, 92)">
        <g class="woodcut-sun-rays" stroke="#1D1510" stroke-width="3.2" stroke-linecap="round">
          <line x1="0" y1="-68" x2="0" y2="-48"/>
          <line x1="0" y1="48" x2="0" y2="68"/>
          <line x1="-68" y1="0" x2="-48" y2="0"/>
          <line x1="48" y1="0" x2="68" y2="0"/>
          <line x1="-48" y1="-48" x2="-34" y2="-34"/>
          <line x1="34" y1="34" x2="48" y2="48"/>
          <line x1="48" y1="-48" x2="34" y2="-34"/>
          <line x1="-34" y1="34" x2="-48" y2="48"/>
          <line x1="-25" y1="-62" x2="-18" y2="-46"/>
          <line x1="25" y1="-62" x2="18" y2="-46"/>
          <line x1="62" y1="-25" x2="46" y2="-18"/>
          <line x1="62" y1="25" x2="46" y2="18"/>
          <line x1="-62" y1="25" x2="-46" y2="18"/>
          <line x1="-62" y1="-25" x2="-46" y2="-18"/>
        </g>
        <circle cx="0" cy="0" r="39" fill="#D69E3B" stroke="#1D1510" stroke-width="3.8"/>
        <circle cx="0" cy="0" r="31" fill="none" stroke="#1D1510" stroke-width="1.5" stroke-dasharray="5 4"/>
        <!-- Friendly engraved sun smile -->
        <circle cx="-11" cy="-5" r="3" fill="#1D1510"/>
        <circle cx="11" cy="-5" r="3" fill="#1D1510"/>
        <path d="M-11 7 Q0 16 11 7" fill="none" stroke="#1D1510" stroke-width="2.8" stroke-linecap="round"/>
      </g>

      <!-- Puffy Hand-Inked Cartoon Woodcut Clouds -->
      <g class="barn-cloud" fill="#FBF6EA" stroke="#1D1510" stroke-width="3.2" stroke-linejoin="round">
        <path d="M775 72 C775 52, 804 49, 814 60 C825 42, 860 47, 864 67 C880 69, 883 87, 864 89 H782 C766 87, 764 75, 775 72 Z"/>
        <line x1="786" y1="81" x2="858" y2="81" stroke="#1D1510" stroke-width="1.6"/>
      </g>
      <g class="barn-cloud" style="animation-delay:-2.5s" fill="#FBF6EA" stroke="#1D1510" stroke-width="3" stroke-linejoin="round">
        <path d="M1065 64 C1065 48, 1090 45, 1098 55 C1108 40, 1138 45, 1140 61 C1154 62, 1156 78, 1140 80 H1070 C1056 78, 1055 66, 1065 64 Z"/>
        <line x1="1074" y1="73" x2="1134" y2="73" stroke="#1D1510" stroke-width="1.4"/>
      </g>

      <!-- Distant Soft Woodcut Pasture Ridge -->
      <path d="M0 365 Q240 318 520 356 T1040 332 T1440 348 L1440 500 L0 500 Z" fill="#789268" stroke="#1D1510" stroke-width="3.5"/>
      <path d="M0 365 Q240 318 520 356 T1040 332 T1440 348 L1440 500 L0 500 Z" fill="url(#wc-hill-hatch)"/>

      <!-- Chunky Hand-Carved Wooden Windmill (Center-Right Ridge) -->
      <g transform="translate(888, 148)">
        <polygon points="24,34 8,215 58,215 42,34" fill="#E5D2B0" stroke="#1D1510" stroke-width="3.6" stroke-linejoin="round"/>
        <!-- Timber X-bracing -->
        <line x1="17" y1="78" x2="49" y2="78" stroke="#1D1510" stroke-width="2.6"/>
        <line x1="13" y1="126" x2="53" y2="126" stroke="#1D1510" stroke-width="2.6"/>
        <line x1="10" y1="174" x2="56" y2="174" stroke="#1D1510" stroke-width="2.6"/>
        <line x1="17" y1="78" x2="53" y2="126" stroke="#1D1510" stroke-width="2.2"/>
        <line x1="49" y1="78" x2="13" y2="126" stroke="#1D1510" stroke-width="2.2"/>
        <line x1="13" y1="126" x2="56" y2="174" stroke="#1D1510" stroke-width="2.2"/>
        <line x1="53" y1="126" x2="10" y2="174" stroke="#1D1510" stroke-width="2.2"/>
        <!-- Spinning Slatted Wooden Sails -->
        <g class="woodcut-windmill-blades" transform="translate(33, 34)">
          <g stroke="#1D1510" stroke-width="2.8" fill="#D69E3B">
            <rect x="-7" y="-56" width="14" height="48" rx="1"/>
            <rect x="-7" y="8" width="14" height="48" rx="1"/>
            <rect x="-56" y="-7" width="48" height="14" rx="1"/>
            <rect x="8" y="-7" width="48" height="14" rx="1"/>
          </g>
          <g stroke="#1D1510" stroke-width="1.4">
            <line x1="-7" y1="-42" x2="7" y2="-42"/><line x1="-7" y1="-26" x2="7" y2="-26"/>
            <line x1="-7" y1="26" x2="7" y2="26"/><line x1="-7" y1="42" x2="7" y2="42"/>
            <line x1="-42" y1="-7" x2="-42" y2="7"/><line x1="-26" y1="-7" x2="-26" y2="7"/>
            <line x1="26" y1="-7" x2="26" y2="7"/><line x1="42" y1="-7" x2="42" y2="7"/>
          </g>
          <circle cx="0" cy="0" r="8" fill="#9E2B1C" stroke="#1D1510" stroke-width="3"/>
        </g>
      </g>

      <!-- Big Expressive Cartoon Woodcut Red Barn (Right Panorama Anchor) -->
      <g transform="translate(972, 118)">
        <!-- Stone Foundation -->
        <rect x="26" y="254" width="286" height="24" fill="#A99983" stroke="#1D1510" stroke-width="3.6"/>
        <line x1="78" y1="254" x2="78" y2="278" stroke="#1D1510" stroke-width="2.4"/>
        <line x1="142" y1="254" x2="142" y2="278" stroke="#1D1510" stroke-width="2.4"/>
        <line x1="210" y1="254" x2="210" y2="278" stroke="#1D1510" stroke-width="2.4"/>
        <line x1="266" y1="254" x2="266" y2="278" stroke="#1D1510" stroke-width="2.4"/>

        <!-- Slightly Jaunty Storybook Gambrel Roof -->
        <path d="M168 0 L38 74 L2 146 H336 L300 74 Z" fill="#5C3A21" stroke="#1D1510" stroke-width="4.5" stroke-linejoin="round"/>
        <!-- Woodcut Roof Shingle Lines -->
        <g stroke="#F7EEDB" stroke-width="1.5" opacity="0.38">
          <line x1="92" y1="45" x2="244" y2="45"/>
          <line x1="58" y1="74" x2="278" y2="74"/>
          <line x1="36" y1="102" x2="300" y2="102"/>
          <line x1="18" y1="126" x2="318" y2="126"/>
        </g>
        <!-- Roof Peak Hay-Beam Hoist -->
        <path d="M168 0 L168 -16 H184" fill="none" stroke="#1D1510" stroke-width="4" stroke-linecap="round"/>

        <!-- Red Plank Barn Body -->
        <path d="M26 142 H312 L310 256 H28 Z" fill="#9E2B1C" stroke="#1D1510" stroke-width="4.5" stroke-linejoin="round"/>
        <!-- Vertical Timber Plank Grooves -->
        <g stroke="#1D1510" stroke-width="1.8" opacity="0.55">
          <line x1="54" y1="142" x2="54" y2="256"/>
          <line x1="80" y1="142" x2="80" y2="256"/>
          <line x1="258" y1="142" x2="258" y2="256"/>
          <line x1="284" y1="142" x2="284" y2="256"/>
        </g>
        <!-- Crisp Cream Roof Eaves Trim -->
        <path d="M4 146 L40 74 L168 6 L298 74 L334 146" fill="none" stroke="#F7EEDB" stroke-width="6" stroke-linejoin="round"/>

        <!-- Hayloft Window with Peeking Straw -->
        <rect x="132" y="70" width="72" height="54" rx="2" fill="#1D1510"/>
        <rect x="138" y="76" width="60" height="42" fill="#D69E3B"/>
        <path d="M142 118 L152 104 L162 118 L174 102 L188 118" fill="#C48829" stroke="#1D1510" stroke-width="2"/>
        <line x1="168" y1="76" x2="168" y2="118" stroke="#1D1510" stroke-width="3.5"/>
        <line x1="138" y1="97" x2="198" y2="97" stroke="#1D1510" stroke-width="3.5"/>

        <!-- Big Double X-Braced Red Barn Doors + Wrought-Iron Strap Hinges -->
        <rect x="98" y="156" width="142" height="100" fill="#2A170E" stroke="#1D1510" stroke-width="4"/>
        <rect x="104" y="162" width="62" height="90" fill="#B8422A" stroke="#F7EEDB" stroke-width="3.6"/>
        <rect x="172" y="162" width="62" height="90" fill="#B8422A" stroke="#F7EEDB" stroke-width="3.6"/>
        <line x1="104" y1="162" x2="166" y2="252" stroke="#F7EEDB" stroke-width="3.2"/>
        <line x1="166" y1="162" x2="104" y2="252" stroke="#F7EEDB" stroke-width="3.2"/>
        <line x1="172" y1="162" x2="234" y2="252" stroke="#F7EEDB" stroke-width="3.2"/>
        <line x1="234" y1="162" x2="172" y2="252" stroke="#F7EEDB" stroke-width="3.2"/>
        <!-- Iron Hinges & Ring Latches -->
        <rect x="104" y="176" width="22" height="7" fill="#1D1510"/>
        <rect x="104" y="230" width="22" height="7" fill="#1D1510"/>
        <rect x="212" y="176" width="22" height="7" fill="#1D1510"/>
        <rect x="212" y="230" width="22" height="7" fill="#1D1510"/>
        <circle cx="158" cy="208" r="5" fill="none" stroke="#1D1510" stroke-width="3"/>
        <circle cx="180" cy="208" r="5" fill="none" stroke="#1D1510" stroke-width="3"/>
      </g>

      <!-- Foreground Rolling Cross-Hatched Pasture -->
      <path d="M0 412 Q360 368 780 398 T1440 382 L1440 500 L0 500 Z" fill="#4D6E47" stroke="#1D1510" stroke-width="4"/>
      <path d="M0 412 Q360 368 780 398 T1440 382 L1440 500 L0 500 Z" fill="url(#wc-hill-hatch)"/>

      <!-- Split-Rail Timber Fence Across Foreground -->
      <g fill="#8A5E3B" stroke="#1D1510" stroke-width="3.2">
        <rect x="0" y="430" width="1440" height="12"/>
        <rect x="0" y="460" width="1440" height="12"/>
        <rect x="44" y="416" width="18" height="78" rx="1"/>
        <rect x="280" y="416" width="18" height="78" rx="1"/>
        <rect x="560" y="416" width="18" height="78" rx="1"/>
        <rect x="860" y="416" width="18" height="78" rx="1"/>
        <rect x="1370" y="416" width="18" height="78" rx="1"/>
      </g>

      <!-- Stacked Carved Hay Bales (Right Foreground) -->
      <g transform="translate(1258, 376)">
        <rect x="0" y="28" width="94" height="52" rx="2" fill="#D69E3B" stroke="#1D1510" stroke-width="3.6"/>
        <line x1="28" y1="28" x2="28" y2="80" stroke="#9E2B1C" stroke-width="4"/>
        <line x1="66" y1="28" x2="66" y2="80" stroke="#9E2B1C" stroke-width="4"/>
        <path d="M8 42 H20 M38 48 H56 M74 44 H86 M10 64 H22 M40 66 H58 M72 62 H86" stroke="#1D1510" stroke-width="2"/>
        <rect x="16" y="-14" width="76" height="44" rx="2" fill="#C48829" stroke="#1D1510" stroke-width="3.6" transform="rotate(-4 54 8)"/>
        <line x1="38" y1="-15" x2="36" y2="30" stroke="#9E2B1C" stroke-width="3.6"/>
        <line x1="68" y1="-14" x2="66" y2="30" stroke="#9E2B1C" stroke-width="3.6"/>
      </g>

      <!-- Large Expressive Cartoon Woodcut Barnaby Waving Beside the Barn -->
      <g transform="translate(778, 226) scale(1.68)">
        ${getPigMascot('wave', { size: 148 }).replace(/^<svg[^>]*>|<\/svg>$/g, '')}
      </g>

      <!-- Engraved Meadow Grass Tufts & Wildflowers -->
      <g stroke="#1D1510" stroke-width="2.4" fill="none" stroke-linecap="round">
        <path d="M740 462 L734 448 M740 462 L742 444 M740 462 L750 450"/>
        <path d="M1060 472 L1054 458 M1060 472 L1063 455 M1060 472 L1070 460"/>
        <path d="M1220 466 L1214 454 M1220 466 L1223 450 M1220 466 L1230 456"/>
      </g>
    </svg>
  `;
}

// Keep backward-compatible alias in case any module calls getBarnHeroScene
export function getBarnHeroScene() {
  return getHomePanoramaSvg();
}
