/**
 * PorkFolio — Handcrafted Inline SVG Pig Mascots & Barn Scenes
 * Zero external image dependencies. Motion classes respect prefers-reduced-motion.
 */

const PROP_SVGS = {
  wave: `
    <g transform="translate(106, 86)">
      <path d="M0 10 C8 -4, 16 -4, 14 8 C12 16, 4 18, 0 14 Z" fill="#F6B4C4" stroke="#3B2820" stroke-width="3"/>
      <path d="M16 -2 L21 -9 M22 4 L29 1" stroke="#E6A832" stroke-width="3" stroke-linecap="round"/>
    </g>
  `,
  merge: `
    <g transform="translate(94, 82)">
      <rect x="0" y="6" width="24" height="28" rx="3" fill="#FFFDF8" stroke="#3B2820" stroke-width="2.6" transform="rotate(-8 12 20)"/>
      <rect x="6" y="3" width="24" height="28" rx="3" fill="#FFF5D8" stroke="#3B2820" stroke-width="2.6" transform="rotate(6 18 17)"/>
      <line x1="11" y1="12" x2="25" y2="12" stroke="#C23B2B" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="11" y1="18" x2="23" y2="18" stroke="#3B2820" stroke-width="2" stroke-linecap="round"/>
    </g>
  `,
  scissors: `
    <g transform="translate(96, 82)">
      <line x1="8" y1="22" x2="28" y2="4" stroke="#6B4E40" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="8" y1="12" x2="28" y2="28" stroke="#6B4E40" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="6" cy="24" r="6" fill="none" stroke="#C23B2B" stroke-width="3"/>
      <circle cx="6" cy="10" r="6" fill="none" stroke="#C23B2B" stroke-width="3"/>
    </g>
  `,
  paint: `
    <g transform="translate(96, 80)">
      <rect x="4" y="2" width="22" height="10" rx="3" fill="#3B2820" stroke="#3B2820" stroke-width="2"/>
      <path d="M26 7 L31 7 L31 18 L15 18 L15 32" fill="none" stroke="#8B5E3C" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="11" y="26" width="8" height="12" rx="3" fill="#E6A832" stroke="#3B2820" stroke-width="2.2"/>
    </g>
  `,
  stamp: `
    <g transform="translate(96, 84)">
      <path d="M12 2 C12 -3, 22 -3, 22 2 L20 16 L14 16 Z" fill="#8B5E3C" stroke="#3B2820" stroke-width="2.5"/>
      <rect x="4" y="16" width="26" height="9" rx="3" fill="#C23B2B" stroke="#3B2820" stroke-width="2.5"/>
      <rect x="6" y="25" width="22" height="4" fill="#3B2820"/>
    </g>
  `,
  quill: `
    <g transform="translate(96, 76)">
      <path d="M26 2 C10 6, 4 20, 4 36 C16 32, 26 22, 26 2 Z" fill="#FFFDF8" stroke="#3B2820" stroke-width="2.5" stroke-linejoin="round"/>
      <line x1="22" y1="7" x2="2" y2="38" stroke="#C23B2B" stroke-width="2.5" stroke-linecap="round"/>
    </g>
  `,
  baler: `
    <g transform="translate(95, 86)">
      <rect x="0" y="6" width="30" height="22" rx="4" fill="#F4C44E" stroke="#3B2820" stroke-width="2.6"/>
      <line x1="9" y1="6" x2="9" y2="28" stroke="#C23B2B" stroke-width="2.6"/>
      <line x1="21" y1="6" x2="21" y2="28" stroke="#C23B2B" stroke-width="2.6"/>
    </g>
  `,
  detective: `
    <g transform="translate(94, 80)">
      <circle cx="14" cy="14" r="11" fill="#E7F4E8" stroke="#3B2820" stroke-width="3"/>
      <circle cx="11" cy="11" r="3" fill="#FFFDF8" opacity="0.85"/>
      <line x1="22" y1="22" x2="32" y2="33" stroke="#8B5E3C" stroke-width="5" stroke-linecap="round"/>
    </g>
  `,
  lock: `
    <g transform="translate(98, 82)">
      <path d="M6 14 V9 A8 8 0 0 1 22 9 V14" fill="none" stroke="#3B2820" stroke-width="3.5" stroke-linecap="round"/>
      <rect x="2" y="14" width="24" height="19" rx="4" fill="#F4C44E" stroke="#3B2820" stroke-width="2.8"/>
      <circle cx="14" cy="23" r="2.8" fill="#3B2820"/>
    </g>
  `,
  lantern: `
    <g transform="translate(98, 78)">
      <path d="M8 8 Q14 0 20 8" fill="none" stroke="#3B2820" stroke-width="2.5"/>
      <rect x="6" y="8" width="16" height="20" rx="4" fill="#F4C44E" stroke="#3B2820" stroke-width="2.6"/>
      <circle cx="14" cy="18" r="4.5" fill="#FFFDF8"/>
      <rect x="4" y="28" width="20" height="5" rx="2" fill="#C23B2B" stroke="#3B2820" stroke-width="2.2"/>
    </g>
  `,
};

/**
 * Returns an expressive inline SVG of Barnaby the Pig in a specific pose.
 */
export function getPigMascot(pose = 'wave', { size = 108, label = 'Barnaby the PorkFolio Pig' } = {}) {
  const prop = PROP_SVGS[pose] || PROP_SVGS.wave;
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 132" width="${size}" height="${Math.round(size * 0.94)}" role="img" aria-label="${label}" class="anim-pig-bob">
      <!-- Curly Tail -->
      <path class="pig-tail" d="M22 96 C10 92, 10 80, 19 82 C24 83, 21 90, 15 90" fill="none" stroke="#E5839C" stroke-width="4" stroke-linecap="round"/>
      <!-- Body & Overalls -->
      <ellipse cx="64" cy="99" rx="37" ry="26" fill="#F6B4C4" stroke="#3B2820" stroke-width="3.2"/>
      <path d="M34 91 Q64 102 94 91 L91 120 Q64 128 37 120 Z" fill="#3A7D44" stroke="#3B2820" stroke-width="3.2"/>
      <rect x="46" y="79" width="9" height="22" fill="#3A7D44" stroke="#3B2820" stroke-width="2.6"/>
      <rect x="73" y="79" width="9" height="22" fill="#3A7D44" stroke="#3B2820" stroke-width="2.6"/>
      <circle cx="50.5" cy="97" r="3" fill="#F4C44E" stroke="#3B2820" stroke-width="1.6"/>
      <circle cx="77.5" cy="97" r="3" fill="#F4C44E" stroke="#3B2820" stroke-width="1.6"/>
      <!-- Ears -->
      <path class="pig-ear-left" d="M34 40 C24 18, 44 15, 51 34 Z" fill="#F4A7B9" stroke="#3B2820" stroke-width="3.2" stroke-linejoin="round"/>
      <path class="pig-ear-right" d="M94 40 C104 18, 84 15, 77 34 Z" fill="#F4A7B9" stroke="#3B2820" stroke-width="3.2" stroke-linejoin="round"/>
      <!-- Head -->
      <circle cx="64" cy="57" r="33" fill="#F6B4C4" stroke="#3B2820" stroke-width="3.2"/>
      <!-- Straw Hat -->
      <ellipse cx="64" cy="27" rx="38" ry="8.5" fill="#E6A832" stroke="#3B2820" stroke-width="3"/>
      <path d="M43 26 Q64 3 85 26 Z" fill="#F4C44E" stroke="#3B2820" stroke-width="3"/>
      <path d="M45 24 Q64 28 83 24" fill="none" stroke="#C23B2B" stroke-width="4.5"/>
      <!-- Cheeks -->
      <circle cx="42" cy="63" r="5" fill="#E5839C" opacity="0.6"/>
      <circle cx="86" cy="63" r="5" fill="#E5839C" opacity="0.6"/>
      <!-- Eyes -->
      <circle cx="51" cy="51" r="3.8" fill="#3B2820"/>
      <circle cx="77" cy="51" r="3.8" fill="#3B2820"/>
      <circle cx="49.7" cy="49.7" r="1.3" fill="#FFFDF8"/>
      <circle cx="75.7" cy="49.7" r="1.3" fill="#FFFDF8"/>
      <!-- Snout -->
      <g class="pig-snout">
        <ellipse cx="64" cy="64" rx="15" ry="10.2" fill="#FBD3DD" stroke="#3B2820" stroke-width="2.8"/>
        <ellipse cx="59" cy="64" rx="2.7" ry="4" fill="#3B2820"/>
        <ellipse cx="69" cy="64" rx="2.7" ry="4" fill="#3B2820"/>
      </g>
      <!-- Smile -->
      <path d="M55 77 Q64 84 73 77" fill="none" stroke="#3B2820" stroke-width="2.8" stroke-linecap="round"/>
      ${prop}
    </svg>
  `;
}

/**
 * Compact Pig Face emblem for navbar, tool cards, and speech-bubble helper tips.
 */
export function getMiniPigAvatar(size = 44) {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#C23B2B" stroke="#3B2820" stroke-width="3"/>
      <path d="M9 27 L32 10 L55 27" fill="none" stroke="#FFFDF8" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
      <path class="pig-ear-left" d="M16 26 C11 16, 20 14, 24 22 Z" fill="#F4A7B9" stroke="#3B2820" stroke-width="2.4" stroke-linejoin="round"/>
      <path class="pig-ear-right" d="M48 26 C53 16, 44 14, 40 22 Z" fill="#F4A7B9" stroke="#3B2820" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="32" cy="37" r="17.5" fill="#F6B4C4" stroke="#3B2820" stroke-width="2.5"/>
      <circle cx="20" cy="40" r="3" fill="#E5839C" opacity="0.65"/>
      <circle cx="44" cy="40" r="3" fill="#E5839C" opacity="0.65"/>
      <circle cx="25" cy="32" r="2.5" fill="#3B2820"/>
      <circle cx="39" cy="32" r="2.5" fill="#3B2820"/>
      <circle cx="24.2" cy="31.2" r="0.85" fill="#FFFDF8"/>
      <circle cx="38.2" cy="31.2" r="0.85" fill="#FFFDF8"/>
      <ellipse cx="32" cy="40" rx="8.4" ry="5.9" fill="#FBD3DD" stroke="#3B2820" stroke-width="2.2"/>
      <ellipse cx="29" cy="40" rx="1.6" ry="2.4" fill="#3B2820"/>
      <ellipse cx="35" cy="40" rx="1.6" ry="2.4" fill="#3B2820"/>
      <path d="M27 48 Q32 52 37 48" fill="none" stroke="#3B2820" stroke-width="2.1" stroke-linecap="round"/>
    </svg>
  `;
}

/**
 * Miniature trotting piglet for the progress trough.
 */
export function getTrottingPigSvg() {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 44" width="38" height="35" aria-hidden="true">
      <path d="M6 22 C1 20, 2 14, 7 16" fill="none" stroke="#E5839C" stroke-width="2.5" stroke-linecap="round"/>
      <ellipse cx="22" cy="24" rx="14" ry="11" fill="#F6B4C4" stroke="#3B2820" stroke-width="2.6"/>
      <line x1="14" y1="33" x2="11" y2="40" stroke="#3B2820" stroke-width="3" stroke-linecap="round"/>
      <line x1="29" y1="33" x2="34" y2="39" stroke="#3B2820" stroke-width="3" stroke-linecap="round"/>
      <circle cx="34" cy="19" r="9.5" fill="#F6B4C4" stroke="#3B2820" stroke-width="2.6"/>
      <path d="M28 11 C25 5, 32 4, 34 10 Z" fill="#F4A7B9" stroke="#3B2820" stroke-width="2"/>
      <circle cx="36" cy="16.5" r="1.7" fill="#3B2820"/>
      <ellipse cx="42.5" cy="20.5" rx="4.2" ry="3.2" fill="#FBD3DD" stroke="#3B2820" stroke-width="2"/>
      <circle cx="42.5" cy="20.5" r="1" fill="#3B2820"/>
    </svg>
  `;
}

/**
 * Full illustrated Barn & Barnaby Hero Scene for the Homepage.
 */
export function getBarnHeroScene() {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 310" role="img" aria-label="Cartoon red barn with Barnaby the pig waving beside wooden fences">
      <!-- Sun -->
      <circle cx="378" cy="54" r="30" fill="#F4C44E" stroke="#3B2820" stroke-width="3.5"/>
      <!-- Drifting clouds -->
      <g class="barn-cloud" fill="#FFFDF8" stroke="#3B2820" stroke-width="3">
        <path d="M32 62 C32 48 52 46 58 55 C66 44 90 48 92 61 C102 62 104 75 92 76 L38 76 C26 75 26 64 32 62 Z"/>
      </g>
      <!-- Rolling Pasture Hill -->
      <path d="M0 245 Q130 202 250 236 T440 226 L440 310 L0 310 Z" fill="#64A46B" stroke="#3B2820" stroke-width="3.5"/>
      <!-- Wooden Barn -->
      <g transform="translate(154, 48)">
        <polygon points="118,0 24,58 0,114 236,114 212,58" fill="#8D281D" stroke="#3B2820" stroke-width="4" stroke-linejoin="round"/>
        <rect x="18" y="110" width="200" height="114" fill="#C23B2B" stroke="#3B2820" stroke-width="4"/>
        <polyline points="2,114 25,58 118,5 211,58 234,114" fill="none" stroke="#FFFDF8" stroke-width="5.5" stroke-linejoin="round"/>
        <!-- Loft Window -->
        <rect x="94" y="56" width="48" height="38" rx="4" fill="#3B2820"/>
        <rect x="99" y="61" width="38" height="28" fill="#F4C44E"/>
        <line x1="118" y1="61" x2="118" y2="89" stroke="#3B2820" stroke-width="3"/>
        <line x1="99" y1="75" x2="137" y2="75" stroke="#3B2820" stroke-width="3"/>
        <!-- Double Barn Doors -->
        <rect x="65" y="132" width="106" height="92" fill="#7D2016" stroke="#3B2820" stroke-width="3.5"/>
        <rect x="70" y="137" width="46" height="82" fill="#D94A38" stroke="#FFFDF8" stroke-width="3.5"/>
        <rect x="120" y="137" width="46" height="82" fill="#D94A38" stroke="#FFFDF8" stroke-width="3.5"/>
        <line x1="70" y1="137" x2="116" y2="219" stroke="#FFFDF8" stroke-width="2.8"/>
        <line x1="116" y1="137" x2="70" y2="219" stroke="#FFFDF8" stroke-width="2.8"/>
        <line x1="120" y1="137" x2="166" y2="219" stroke="#FFFDF8" stroke-width="2.8"/>
        <line x1="166" y1="137" x2="120" y2="219" stroke="#FFFDF8" stroke-width="2.8"/>
      </g>
      <!-- Hay Bale -->
      <g transform="translate(334, 224)">
        <rect x="0" y="8" width="66" height="40" rx="8" fill="#F4C44E" stroke="#3B2820" stroke-width="3.5"/>
        <line x1="20" y1="8" x2="20" y2="48" stroke="#C23B2B" stroke-width="3.5"/>
        <line x1="46" y1="8" x2="46" y2="48" stroke="#C23B2B" stroke-width="3.5"/>
      </g>
      <!-- Barnaby waving in front left -->
      <g transform="translate(26, 136)">
        ${getPigMascot('wave', { size: 158 }).replace(/^<svg[^>]*>|<\/svg>$/g, '')}
      </g>
      <!-- Fence Posts Foreground -->
      <g fill="#C6986B" stroke="#3B2820" stroke-width="3">
        <rect x="14" y="264" width="12" height="40" rx="3"/>
        <rect x="414" y="264" width="12" height="40" rx="3"/>
      </g>
    </svg>
  `;
}
