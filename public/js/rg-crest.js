/**
 * Custom Roland-Garros Inspired Fast Calafate Circular Crest & Broadcast Icons
 */

export function renderFastCalafateCrest(size = 54, uid = "fc") {
  return `
    <svg viewBox="0 0 120 120" width="${size}" height="${size}" class="rg-crest-svg" aria-label="Fast Calafate">
      <defs>
        <path id="${uid}-topArc" d="M 19,60 A 41,41 0 1,1 101,60" />
        <path id="${uid}-botArc" d="M 14,62 A 46,46 0 0,0 106,62" />
      </defs>
      <!-- Outer white trim & deep RG pine ring -->
      <circle cx="60" cy="60" r="58" fill="#004E38" stroke="#FFFFFF" stroke-width="2.6" />
      <circle cx="60" cy="60" r="53.5" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="0.9" />

      <!-- Inner Terre Battue clay circle -->
      <circle cx="60" cy="60" r="34" fill="#D15422" stroke="#FFFFFF" stroke-width="2.4" />

      <!-- Iconic diagonal white double lines crossing clay circle (RG homage) -->
      <g clip-path="url(#${uid}-clip)">
        <clipPath id="${uid}-clip">
          <circle cx="60" cy="60" r="32.8" />
        </clipPath>
        <line x1="25" y1="82" x2="72" y2="26" stroke="#FFFFFF" stroke-width="4.2" opacity="0.92" />
        <line x1="36" y1="90" x2="83" y2="34" stroke="#FFFFFF" stroke-width="4.2" opacity="0.92" />
        <!-- Clean clay badge backing behind FC monogram for crisp readability -->
        <circle cx="60" cy="60" r="19" fill="#D15422" />
      </g>

      <!-- Bold Classic Serif FC Monogram -->
      <text x="60" y="68" text-anchor="middle" fill="#FFFFFF" font-family="Cinzel, Georgia, serif" font-weight="800" font-size="23" letter-spacing="1">FC</text>

      <!-- Curved Upper Text: FAST CALAFATE -->
      <text fill="#FFFFFF" font-family="Cinzel, Georgia, serif" font-weight="700" font-size="11.2" letter-spacing="2.4">
        <textPath href="#${uid}-topArc" startOffset="50%" text-anchor="middle">FAST CALAFATE</textPath>
      </text>

      <!-- Curved Lower Text: TÊNIS -->
      <text fill="#FFFFFF" font-family="Cinzel, Georgia, serif" font-weight="700" font-size="9.5" letter-spacing="6.5">
        <textPath href="#${uid}-botArc" startOffset="50%" text-anchor="middle">T Ê N I S</textPath>
      </text>
    </svg>
  `;
}

/**
 * The iconic Roland-Garros "//" double diagonal slash serving marker
 */
export function renderServeSlash(active = true) {
  if (!active) return `<span class="rg-serve-slot" aria-hidden="true"></span>`;
  return `
    <span class="rg-serve-slot is-serving" aria-label="Sacando" title="Sacando">
      <svg viewBox="0 0 24 22" width="1em" height="0.9em" fill="none" aria-hidden="true">
        <polygon points="6,21 1,21 8,1 13,1" fill="currentColor" />
        <polygon points="16,21 11,21 18,1 23,1" fill="currentColor" />
      </svg>
    </span>
  `;
}
