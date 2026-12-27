/**
 * PorkFolio — Hand-Carved Woodcut & Linocut Pig Mascots & Barn Scenes
 * Bold lampblack ink outlines (#1D1510), engraved gouge/hatch shading lines,
 * and limited vintage block-print ink fills. Zero external image dependencies.
 */

const PROP_SVGS = {
  wave: `
    <g transform="translate(105, 84)">
      <path d="M0 11 C8 -3, 17 -3, 14 9 C12 17, 4 19, 0 15 Z" fill="#D88977" stroke="#1D1510" stroke-width="3.2"/>
      <path d="M17 -2 L23 -10 M23 5 L31 2 M21 12 L28 14" stroke="#1D1510" stroke-width="2.6" stroke-linecap="square"/>
    </g>
  `,
  merge: `
    <g transform="translate(94, 80)">
      <rect x="0" y="7" width="24" height="28" rx="1" fill="#F7EEDB" stroke="#1D1510" stroke-width="2.8" transform="rotate(-8 12 21)"/>
      <rect x="6" y="3" width="24" height="28" rx="1" fill="#EEDCB4" stroke="#1D1510" stroke-width="2.8" transform="rotate(6 18 17)"/>
      <line x1="11" y1="11" x2="25" y2="11" stroke="#9E2B1C" stroke-width="2.4"/>
      <line x1="11" y1="16" x2="24" y2="16" stroke="#1D1510" stroke-width="1.9"/>
      <line x1="11" y1="21" x2="22" y2="21" stroke="#1D1510" stroke-width="1.9"/>
      <line x1="11" y1="26" x2="20" y2="26" stroke="#1D1510" stroke-width="1.6"/>
    </g>
  `,
  scissors: `
    <g transform="translate(95, 80)">
      <line x1="8" y1="23" x2="29" y2="4" stroke="#1D1510" stroke-width="4" stroke-linecap="square"/>
      <line x1="8" y1="11" x2="29" y2="29" stroke="#1D1510" stroke-width="4" stroke-linecap="square"/>
      <line x1="12" y1="19" x2="27" y2="6" stroke="#F7EEDB" stroke-width="1.1"/>
      <circle cx="6" cy="24" r="6" fill="#F7EEDB" stroke="#9E2B1C" stroke-width="3.2"/>
      <circle cx="6" cy="10" r="6" fill="#F7EEDB" stroke="#9E2B1C" stroke-width="3.2"/>
    </g>
  `,
  paint: `
    <g transform="translate(95, 79)">
      <rect x="4" y="2" width="23" height="10" rx="1" fill="#1D1510" stroke="#1D1510" stroke-width="2"/>
      <line x1="8" y1="5" x2="23" y2="5" stroke="#F7EEDB" stroke-width="1.3"/>
      <path d="M27 7 L32 7 L32 18 L15 18 L15 32" fill="none" stroke="#5C3A21" stroke-width="3.8" stroke-linejoin="miter"/>
      <rect x="11" y="26" width="9" height="12" rx="1" fill="#C48829" stroke="#1D1510" stroke-width="2.4"/>
      <line x1="13" y1="29" x2="18" y2="29" stroke="#1D1510" stroke-width="1.3"/>
      <line x1="13" y1="33" x2="18" y2="33" stroke="#1D1510" stroke-width="1.3"/>
    </g>
  `,
  stamp: `
    <g transform="translate(95, 82)">
      <path d="M12 2 C12 -3, 22 -3, 22 2 L20 16 L14 16 Z" fill="#5C3A21" stroke="#1D1510" stroke-width="2.6"/>
      <line x1="16" y1="4" x2="16" y2="14" stroke="#E5D2B0" stroke-width="1.2"/>
      <rect x="4" y="16" width="26" height="9" rx="1" fill="#9E2B1C" stroke="#1D1510" stroke-width="2.6"/>
      <rect x="6" y="25" width="22" height="5" fill="#1D1510"/>
    </g>
  `,
  quill: `
    <g transform="translate(95, 75)">
      <path d="M27 2 C11 6, 4 20, 4 36 C16 32, 27 22, 27 2 Z" fill="#F7EEDB" stroke="#1D1510" stroke-width="2.6" stroke-linejoin="miter"/>
      <path d="M13 15 L22 12 M10 21 L20 18 M8 27 L17 24" stroke="#1D1510" stroke-width="1.4"/>
      <line x1="23" y1="7" x2="2" y2="39" stroke="#9E2B1C" stroke-width="2.6"/>
    </g>
  `,
  baler: `
    <g transform="translate(94, 84)">
      <rect x="0" y="6" width="31" height="22" rx="1" fill="#D69E3B" stroke="#1D1510" stroke-width="2.8"/>
      <path d="M3 11 L7 11 M13 15 L18 15 M24 12 L28 12 M4 22 L8 22 M13 23 L19 23 M23 20 L28 20" stroke="#1D1510" stroke-width="1.4"/>
      <line x1="9" y1="6" x2="9" y2="28" stroke="#9E2B1C" stroke-width="3"/>
      <line x1="22" y1="6" x2="22" y2="28" stroke="#9E2B1C" stroke-width="3"/>
    </g>
  `,
  detective: `
    <g transform="translate(94, 79)">
      <circle cx="14" cy="14" r="11" fill="#DDE4D0" stroke="#1D1510" stroke-width="3.2"/>
      <path d="M9 9 L14 7 M8 14 L11 12" stroke="#F7EEDB" stroke-width="2"/>
      <line x1="22" y1="22" x2="33" y2="33" stroke="#5C3A21" stroke-width="5.5" stroke-linecap="square"/>
      <line x1="22" y1="22" x2="33" y2="33" stroke="#1D1510" stroke-width="1.5"/>
    </g>
  `,
  lock: `
    <g transform="translate(97, 80)">
      <path d="M6 14 V9 A8 8 0 0 1 22 9 V14" fill="none" stroke="#1D1510" stroke-width="3.8"/>
      <rect x="2" y="14" width="24" height="19" rx="1" fill="#C48829" stroke="#1D1510" stroke-width="2.8"/>
      <line x1="5" y1="18" x2="23" y2="18" stroke="#1D1510" stroke-width="1.3"/>
      <line x1="5" y1="29" x2="23" y2="29" stroke="#1D1510" stroke-width="1.3"/>
      <circle cx="14" cy="23.5" r="2.6" fill="#1D1510"/>
    </g>
  `,
  lantern: `
    <g transform="translate(97, 77)">
      <path d="M8 8 Q14 0 20 8" fill="none" stroke="#1D1510" stroke-width="2.6"/>
      <rect x="6" y="8" width="16" height="20" rx="1" fill="#D69E3B" stroke="#1D1510" stroke-width="2.6"/>
      <line x1="14" y1="8" x2="14" y2="28" stroke="#1D1510" stroke-width="1.4"/>
      <circle cx="14" cy="18" r="4.2" fill="#F7EEDB" stroke="#1D1510" stroke-width="1.5"/>
      <rect x="4" y="28" width="20" height="5" rx="1" fill="#9E2B1C" stroke="#1D1510" stroke-width="2.4"/>
    </g>
  `,
};

/**
 * Returns a hand-carved woodcut/linocut SVG of Barnaby the Pig in a specific pose.
 */
export function getPigMascot(pose = 'wave', { size = 108, label = 'Woodcut Barnaby the PorkFolio Pig' } = {}) {
  const prop = PROP_SVGS[pose] || PROP_SVGS.wave;
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 132" width="${size}" height="${Math.round(size * 0.94)}" role="img" aria-label="${label}" class="anim-pig-bob">
      <!-- Curly Carved Tail -->
      <path class="pig-tail" d="M23 96 C10 92, 10 80, 19 82 C24 83, 21 90, 15 90" fill="none" stroke="#1D1510" stroke-width="4.4" stroke-linecap="square"/>
      <path class="pig-tail" d="M23 96 C10 92, 10 80, 19 82 C24 83, 21 90, 15 90" fill="none" stroke="#D88977" stroke-width="1.8" stroke-linecap="round"/>

      <!-- Body & Heritage Sage Overalls with Woodcut Hatching -->
      <ellipse cx="64" cy="99" rx="37" ry="26" fill="#D88977" stroke="#1D1510" stroke-width="3.4"/>
      <path d="M34 91 Q64 102 94 91 L91 120 Q64 128 37 120 Z" fill="#3E5C3A" stroke="#1D1510" stroke-width="3.4"/>
      <!-- Engraved cross-hatch lines on overalls -->
      <g stroke="#1D1510" stroke-width="1.35" opacity="0.65">
        <line x1="41" y1="104" x2="51" y2="119"/>
        <line x1="49" y1="104" x2="59" y2="121"/>
        <line x1="70" y1="104" x2="79" y2="121"/>
        <line x1="78" y1="103" x2="86" y2="118"/>
      </g>
      <rect x="46" y="79" width="9" height="22" fill="#3E5C3A" stroke="#1D1510" stroke-width="2.8"/>
      <rect x="73" y="79" width="9" height="22" fill="#3E5C3A" stroke="#1D1510" stroke-width="2.8"/>
      <rect x="48" y="94" width="5" height="5" fill="#D69E3B" stroke="#1D1510" stroke-width="1.6"/>
      <rect x="75" y="94" width="5" height="5" fill="#D69E3B" stroke="#1D1510" stroke-width="1.6"/>

      <!-- Woodcut Ears with Gouge Lines -->
      <path class="pig-ear-left" d="M34 40 C23 18, 44 14, 51 34 Z" fill="#C86D5B" stroke="#1D1510" stroke-width="3.4" stroke-linejoin="miter"/>
      <path class="pig-ear-left" d="M34 31 L42 25 M37 35 L45 30" stroke="#1D1510" stroke-width="1.4"/>
      <path class="pig-ear-right" d="M94 40 C105 18, 84 14, 77 34 Z" fill="#C86D5B" stroke="#1D1510" stroke-width="3.4" stroke-linejoin="miter"/>
      <path class="pig-ear-right" d="M94 31 L86 25 M91 35 L83 30" stroke="#1D1510" stroke-width="1.4"/>

      <!-- Head with Engraved Cheek Hatching -->
      <circle cx="64" cy="57" r="33" fill="#D88977" stroke="#1D1510" stroke-width="3.4"/>
      <!-- Linocut highlight gouge along left brow -->
      <path d="M39 46 A27 27 0 0 1 54 32" fill="none" stroke="#F7EEDB" stroke-width="2.2" stroke-linecap="square" opacity="0.75"/>
      <!-- Engraved cheek shading lines -->
      <g stroke="#1D1510" stroke-width="1.45" opacity="0.75">
        <line x1="36" y1="62" x2="44" y2="60"/>
        <line x1="37" y1="66" x2="45" y2="64"/>
        <line x1="84" y1="60" x2="92" y2="62"/>
        <line x1="83" y1="64" x2="91" y2="66"/>
      </g>

      <!-- Woodblock Straw Hat with Carved Weave Marks -->
      <ellipse cx="64" cy="27" rx="39" ry="8.5" fill="#C48829" stroke="#1D1510" stroke-width="3.2"/>
      <path d="M43 26 Q64 2 85 26 Z" fill="#D69E3B" stroke="#1D1510" stroke-width="3.2"/>
      <g stroke="#1D1510" stroke-width="1.35">
        <line x1="53" y1="13" x2="50" y2="23"/>
        <line x1="60" y1="9" x2="59" y2="23"/>
        <line x1="68" y1="9" x2="69" y2="23"/>
        <line x1="75" y1="13" x2="78" y2="23"/>
      </g>
      <path d="M44 23.5 Q64 28 84 23.5" fill="none" stroke="#9E2B1C" stroke-width="4.8"/>
      <path d="M44 21 Q64 25.5 84 21" fill="none" stroke="#1D1510" stroke-width="1.4"/>

      <!-- Expressive Carved Eyes -->
      <circle cx="51" cy="51" r="4" fill="#1D1510"/>
      <circle cx="77" cy="51" r="4" fill="#1D1510"/>
      <rect x="49" y="48.8" width="2" height="2" fill="#F7EEDB"/>
      <rect x="75" y="48.8" width="2" height="2" fill="#F7EEDB"/>

      <!-- Carved Snout -->
      <g class="pig-snout">
        <ellipse cx="64" cy="64" rx="15" ry="10.2" fill="#E5B0A1" stroke="#1D1510" stroke-width="3"/>
        <ellipse cx="59" cy="64" rx="2.7" ry="4.2" fill="#1D1510"/>
        <ellipse cx="69" cy="64" rx="2.7" ry="4.2" fill="#1D1510"/>
      </g>

      <!-- Warm Smile -->
      <path d="M55 77 Q64 84 73 77" fill="none" stroke="#1D1510" stroke-width="3" stroke-linecap="square"/>
      ${prop}
    </svg>
  `;
}

/**
 * Compact Hand-Carved Woodblock Pig Seal for navbar and speech tips.
 */
export function getMiniPigAvatar(size = 44) {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
      <rect x="2" y="2" width="60" height="60" rx="3" fill="#9E2B1C" stroke="#1D1510" stroke-width="3.5"/>
      <rect x="6" y="6" width="52" height="52" rx="1" fill="none" stroke="#F7EEDB" stroke-width="1.5" stroke-dasharray="4 3"/>
      <!-- Carved Barn Roof Trim -->
      <path d="M10 27 L32 10 L54 27" fill="none" stroke="#F7EEDB" stroke-width="3.5" stroke-linejoin="miter"/>
      <!-- Pig Ears -->
      <path class="pig-ear-left" d="M16 26 C11 16, 20 14, 24 22 Z" fill="#C86D5B" stroke="#1D1510" stroke-width="2.5" stroke-linejoin="miter"/>
      <path class="pig-ear-right" d="M48 26 C53 16, 44 14, 40 22 Z" fill="#C86D5B" stroke="#1D1510" stroke-width="2.5" stroke-linejoin="miter"/>
      <!-- Pig Face -->
      <circle cx="32" cy="37" r="17.5" fill="#D88977" stroke="#1D1510" stroke-width="2.8"/>
      <!-- Hatch cheeks -->
      <line x1="17" y1="39" x2="21" y2="38" stroke="#1D1510" stroke-width="1.3"/>
      <line x1="18" y1="42" x2="22" y2="41" stroke="#1D1510" stroke-width="1.3"/>
      <line x1="43" y1="38" x2="47" y2="39" stroke="#1D1510" stroke-width="1.3"/>
      <line x1="42" y1="41" x2="46" y2="42" stroke="#1D1510" stroke-width="1.3"/>
      <!-- Eyes -->
      <circle cx="25" cy="32" r="2.6" fill="#1D1510"/>
      <circle cx="39" cy="32" r="2.6" fill="#1D1510"/>
      <rect x="23.8" y="30.6" width="1.3" height="1.3" fill="#F7EEDB"/>
      <rect x="37.8" y="30.6" width="1.3" height="1.3" fill="#F7EEDB"/>
      <!-- Snout -->
      <ellipse cx="32" cy="40" rx="8.4" ry="5.9" fill="#E5B0A1" stroke="#1D1510" stroke-width="2.4"/>
      <ellipse cx="29" cy="40" rx="1.6" ry="2.4" fill="#1D1510"/>
      <ellipse cx="35" cy="40" rx="1.6" ry="2.4" fill="#1D1510"/>
      <path d="M27 48 Q32 52 37 48" fill="none" stroke="#1D1510" stroke-width="2.2" stroke-linecap="square"/>
    </svg>
  `;
}

/**
 * Miniature Woodcut Trotting Pig for the progress trough.
 */
export function getTrottingPigSvg() {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 44" width="40" height="36" aria-hidden="true">
      <path d="M6 22 C1 20, 2 14, 7 16" fill="none" stroke="#1D1510" stroke-width="2.8" stroke-linecap="square"/>
      <ellipse cx="22" cy="24" rx="14" ry="11" fill="#D88977" stroke="#1D1510" stroke-width="2.8"/>
      <path d="M13 21 L18 28 M18 20 L23 28 M23 20 L27 27" stroke="#1D1510" stroke-width="1.2"/>
      <line x1="14" y1="33" x2="10" y2="40" stroke="#1D1510" stroke-width="3.2" stroke-linecap="square"/>
      <line x1="29" y1="33" x2="35" y2="39" stroke="#1D1510" stroke-width="3.2" stroke-linecap="square"/>
      <circle cx="34" cy="19" r="9.5" fill="#D88977" stroke="#1D1510" stroke-width="2.8"/>
      <path d="M28 11 C25 5, 32 4, 34 10 Z" fill="#C86D5B" stroke="#1D1510" stroke-width="2.2"/>
      <circle cx="36" cy="16.5" r="1.8" fill="#1D1510"/>
      <ellipse cx="42.5" cy="20.5" rx="4.2" ry="3.2" fill="#E5B0A1" stroke="#1D1510" stroke-width="2.2"/>
      <circle cx="42.5" cy="20.5" r="1.1" fill="#1D1510"/>
    </svg>
  `;
}

/**
 * Full Woodcut / Linocut Farmstead Barn & Barnaby Engraving for the Homepage Hero.
 */
export function getBarnHeroScene() {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 310" role="img" aria-label="Woodcut engraving of a timber barn, spinning wooden windmill, and Barnaby the pig waving">
      <!-- Aged Parchment Sky Plate -->
      <rect x="0" y="0" width="440" height="310" fill="#F7EEDB"/>
      <!-- Engraved Sky Horizontal Ruling Lines -->
      <g stroke="#1D1510" stroke-width="0.9" opacity="0.16">
        <line x1="8" y1="22" x2="432" y2="22"/>
        <line x1="8" y1="36" x2="432" y2="36"/>
        <line x1="8" y1="50" x2="432" y2="50"/>
        <line x1="8" y1="64" x2="432" y2="64"/>
        <line x1="8" y1="78" x2="432" y2="78"/>
      </g>

      <!-- Woodcut Radiating Sun -->
      <g transform="translate(378, 56)">
        <g stroke="#1D1510" stroke-width="2.2">
          <line x1="0" y1="-40" x2="0" y2="-30"/>
          <line x1="0" y1="30" x2="0" y2="40"/>
          <line x1="-40" y1="0" x2="-30" y2="0"/>
          <line x1="30" y1="0" x2="40" y2="0"/>
          <line x1="-28" y1="-28" x2="-21" y2="-21"/>
          <line x1="21" y1="21" x2="28" y2="28"/>
          <line x1="28" y1="-28" x2="21" y2="-21"/>
          <line x1="-21" y1="21" x2="-28" y2="28"/>
        </g>
        <circle cx="0" cy="0" r="24" fill="#D69E3B" stroke="#1D1510" stroke-width="3.2"/>
        <circle cx="0" cy="0" r="16" fill="none" stroke="#1D1510" stroke-width="1.4" stroke-dasharray="3 3"/>
      </g>

      <!-- Stepped Engraved Cloud -->
      <g class="barn-cloud" fill="#FBF6EA" stroke="#1D1510" stroke-width="2.8">
        <path d="M28 66 C28 52 48 50 54 59 C62 48 86 52 88 65 C98 66 100 78 88 79 L34 79 C22 78 22 68 28 66 Z"/>
        <line x1="36" y1="73" x2="84" y2="73" stroke="#1D1510" stroke-width="1.4"/>
      </g>

      <!-- Wooden Windmill Tower behind Barn Left -->
      <g transform="translate(106, 98)">
        <polygon points="16,24 6,134 38,134 28,24" fill="#E5D2B0" stroke="#1D1510" stroke-width="2.8"/>
        <line x1="12" y1="54" x2="32" y2="54" stroke="#1D1510" stroke-width="2"/>
        <line x1="10" y1="84" x2="34" y2="84" stroke="#1D1510" stroke-width="2"/>
        <line x1="12" y1="54" x2="34" y2="84" stroke="#1D1510" stroke-width="1.8"/>
        <line x1="32" y1="54" x2="10" y2="84" stroke="#1D1510" stroke-width="1.8"/>
        <!-- Animated Notched Woodcut Windmill Blades -->
        <g class="woodcut-windmill-blades" transform="translate(22, 24)">
          <g stroke="#1D1510" stroke-width="2.4" fill="#C48829">
            <rect x="-4" y="-32" width="8" height="28"/>
            <rect x="-4" y="4" width="8" height="28"/>
            <rect x="-32" y="-4" width="28" height="8"/>
            <rect x="4" y="-4" width="28" height="8"/>
          </g>
          <circle cx="0" cy="0" r="5" fill="#9E2B1C" stroke="#1D1510" stroke-width="2.4"/>
        </g>
      </g>

      <!-- Rolling Engraved Pasture Hills -->
      <path d="M0 242 Q125 202 250 234 T440 224 L440 310 L0 310 Z" fill="#5C7B54" stroke="#1D1510" stroke-width="3.5"/>
      <g stroke="#1D1510" stroke-width="1.5" opacity="0.45">
        <path d="M18 258 Q80 246 138 258" fill="none"/>
        <path d="M180 278 Q250 264 320 278" fill="none"/>
        <path d="M320 250 Q380 240 430 250" fill="none"/>
        <path d="M40 292 Q120 282 200 292" fill="none"/>
      </g>

      <!-- Hand-Carved Timber Barn -->
      <g transform="translate(158, 52)">
        <!-- Shingled Gambrel Roof -->
        <polygon points="116,0 24,56 0,112 232,112 208,56" fill="#5C3A21" stroke="#1D1510" stroke-width="4" stroke-linejoin="miter"/>
        <!-- Woodcut Roof Hatching -->
        <g stroke="#F7EEDB" stroke-width="1.2" opacity="0.35">
          <line x1="56" y1="38" x2="176" y2="38"/>
          <line x1="36" y1="58" x2="196" y2="58"/>
          <line x1="20" y1="78" x2="212" y2="78"/>
          <line x1="10" y1="96" x2="222" y2="96"/>
        </g>
        <!-- Barn Walls with Plank Seams -->
        <rect x="18" y="108" width="196" height="112" fill="#9E2B1C" stroke="#1D1510" stroke-width="4"/>
        <g stroke="#1D1510" stroke-width="1.4" opacity="0.5">
          <line x1="36" y1="108" x2="36" y2="220"/>
          <line x1="54" y1="108" x2="54" y2="220"/>
          <line x1="178" y1="108" x2="178" y2="220"/>
          <line x1="196" y1="108" x2="196" y2="220"/>
        </g>
        <!-- Parchment Roof Trim -->
        <polyline points="2,112 25,56 116,5 207,56 230,112" fill="none" stroke="#F7EEDB" stroke-width="4.5" stroke-linejoin="miter"/>
        <!-- Hayloft Window -->
        <rect x="92" y="56" width="48" height="36" fill="#1D1510"/>
        <rect x="97" y="61" width="38" height="26" fill="#D69E3B"/>
        <line x1="116" y1="61" x2="116" y2="87" stroke="#1D1510" stroke-width="3"/>
        <line x1="97" y1="74" x2="135" y2="74" stroke="#1D1510" stroke-width="3"/>
        <!-- Double X-Braced Barn Doors with Iron Hinges -->
        <rect x="64" y="130" width="104" height="90" fill="#2C1B12" stroke="#1D1510" stroke-width="3.5"/>
        <rect x="69" y="135" width="45" height="80" fill="#B8422A" stroke="#F7EEDB" stroke-width="3"/>
        <rect x="118" y="135" width="45" height="80" fill="#B8422A" stroke="#F7EEDB" stroke-width="3"/>
        <line x1="69" y1="135" x2="114" y2="215" stroke="#F7EEDB" stroke-width="2.6"/>
        <line x1="114" y1="135" x2="69" y2="215" stroke="#F7EEDB" stroke-width="2.6"/>
        <line x1="118" y1="135" x2="163" y2="215" stroke="#F7EEDB" stroke-width="2.6"/>
        <line x1="163" y1="135" x2="118" y2="215" stroke="#F7EEDB" stroke-width="2.6"/>
        <!-- Wrought Iron Hinges -->
        <rect x="69" y="146" width="14" height="5" fill="#1D1510"/>
        <rect x="69" y="198" width="14" height="5" fill="#1D1510"/>
        <rect x="149" y="146" width="14" height="5" fill="#1D1510"/>
        <rect x="149" y="198" width="14" height="5" fill="#1D1510"/>
      </g>

      <!-- Engraved Hay Bale -->
      <g transform="translate(338, 224)">
        <rect x="0" y="8" width="66" height="40" rx="2" fill="#D69E3B" stroke="#1D1510" stroke-width="3.4"/>
        <path d="M6 16 L15 16 M25 22 L40 22 M49 18 L60 18 M7 36 L16 36 M26 38 L39 38 M50 34 L60 34" stroke="#1D1510" stroke-width="1.6"/>
        <line x1="20" y1="8" x2="20" y2="48" stroke="#9E2B1C" stroke-width="3.5"/>
        <line x1="46" y1="8" x2="46" y2="48" stroke="#9E2B1C" stroke-width="3.5"/>
      </g>

      <!-- Woodcut Barnaby waving out front -->
      <g transform="translate(22, 134)">
        ${getPigMascot('wave', { size: 158 }).replace(/^<svg[^>]*>|<\/svg>$/g, '')}
      </g>

      <!-- Split-Rail Timber Fence Posts Foreground -->
      <g fill="#8A5E3B" stroke="#1D1510" stroke-width="3">
        <rect x="12" y="262" width="13" height="42"/>
        <rect x="415" y="262" width="13" height="42"/>
      </g>

      <!-- Woodcut Inner Almanac Frame -->
      <rect x="4" y="4" width="432" height="302" fill="none" stroke="#1D1510" stroke-width="2.5"/>
    </svg>
  `;
}
