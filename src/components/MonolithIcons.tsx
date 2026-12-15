import type { AbilityId, EnemyKind } from '../game/types';

export function MonolithMark({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Subtle chromatic diffraction twin edges */}
      <rect x="4" y="5" width="26" height="26" stroke="#EF4444" strokeOpacity="0.45" strokeWidth="1.5" />
      <rect x="6" y="5" width="26" height="26" stroke="#06B6D4" strokeOpacity="0.45" strokeWidth="1.5" />
      {/* Outer hollow cube wireframe */}
      <rect x="5" y="5" width="26" height="26" stroke="#0E0E10" strokeWidth="2.6" />
      {/* Inner hollow cube wireframe */}
      <rect x="12" y="12" width="12" height="12" fill="#FFFFFF" fillOpacity="0.4" stroke="#0E0E10" strokeWidth="2.2" />
      {/* 4D connecting struts */}
      <line x1="5" y1="5" x2="12" y2="12" stroke="#0E0E10" strokeWidth="2.2" />
      <line x1="31" y1="5" x2="24" y2="12" stroke="#0E0E10" strokeWidth="2.2" />
      <line x1="5" y1="31" x2="12" y2="24" stroke="#0E0E10" strokeWidth="2.2" />
      <line x1="31" y1="31" x2="24" y2="24" stroke="#0E0E10" strokeWidth="2.2" />
      {/* Corner joints */}
      <rect x="3.5" y="3.5" width="3.2" height="3.2" fill="#0E0E10" />
      <rect x="29.3" y="3.5" width="3.2" height="3.2" fill="#0E0E10" />
      <rect x="3.5" y="29.3" width="3.2" height="3.2" fill="#0E0E10" />
      <rect x="29.3" y="29.3" width="3.2" height="3.2" fill="#0E0E10" />
    </svg>
  );
}

interface WeaponIconProps {
  id: AbilityId;
  size?: number;
  tone?: 'dark' | 'light';
  isAwakened?: boolean;
  detailed?: boolean;
  className?: string;
}

export function WeaponIcon({
  id,
  size = 24,
  tone = 'dark',
  isAwakened = false,
  detailed = false,
  className = '',
}: WeaponIconProps) {
  const ink = tone === 'light' ? '#F8F8F6' : '#0E0E10';
  const facetBright = tone === 'light' ? '#EAEAE6' : '#F4F4F0';
  const facetMid = tone === 'light' ? '#A1A1AA' : '#B8BAC0';
  const facetDark = tone === 'light' ? '#52525B' : isAwakened ? '#27272A' : '#64666E';
  const energyGold = isAwakened ? '#FACC15' : '#F59E0B';
  const prismRed = '#EF4444';
  const prismCyan = '#06B6D4';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {detailed && (
        <g opacity={isAwakened ? '0.92' : '0.55'}>
          {/* Precision architectural drafting ring & cardinal ticks */}
          <circle
            cx="16"
            cy="16"
            r="14.2"
            stroke={isAwakened ? '#D97706' : ink}
            strokeWidth={isAwakened ? '0.85' : '0.6'}
            strokeDasharray={isAwakened ? '3 1.8' : '2 2.4'}
            opacity={isAwakened ? '0.7' : '0.32'}
          />
          <path
            d="M16 0.8V2.8M16 29.2V31.2M0.8 16H2.8M29.2 16H31.2"
            stroke={isAwakened ? '#B45309' : ink}
            strokeWidth="0.9"
            opacity="0.55"
          />
          {isAwakened && (
            <>
              <polygon
                points="16,2.2 29.8,16 16,29.8 2.2,16"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="0.85"
                opacity="0.5"
              />
              <circle cx="16" cy="16" r="11.5" fill="#FEF08A" fillOpacity="0.22" />
            </>
          )}
        </g>
      )}
      {id === 'lance' && (
        <>
          {/* Cast shadow + chromatic edge */}
          <polygon points="27,6 15,21 11,17" fill="#0E0E10" fillOpacity="0.18" transform="translate(1.5, 2)" />
          <path d="M5 27L16 16" stroke={ink} strokeWidth="2.8" strokeLinecap="square" />
          {/* 3D 2-facet spearhead */}
          <polygon points="27,5 16,16 11,11" fill={facetBright} stroke={ink} strokeWidth="2" strokeLinejoin="miter" />
          <polygon points="27,5 21,21 16,16" fill={facetDark} stroke={ink} strokeWidth="2" strokeLinejoin="miter" />
          <polygon points="8,24 4,28 8,28" fill={ink} />
          <circle cx="27" cy="5" r="1.8" fill="#FFFFFF" />
        </>
      )}

      {id === 'laser' && (
        <>
          {/* Prism emitter block */}
          <polygon points="4,10 11,6 11,26 4,22" fill={facetMid} stroke={ink} strokeWidth="2" />
          <polygon points="7.5,8 11,6 11,26 7.5,24" fill={facetDark} stroke={ink} strokeWidth="1.6" />
          {/* Prismatic optical dispersion beam (red/cyan fringes + incandescent white spine) */}
          <polygon points="12,11 30,8 30,14 12,14" fill={prismRed} fillOpacity="0.82" />
          <polygon points="12,18 30,18 30,24 12,21" fill={prismCyan} fillOpacity="0.82" />
          <rect x="11" y="13" width="19" height="6" fill="#FFFFFF" stroke={ink} strokeWidth="1.8" />
          <circle cx="11" cy="16" r="2.6" fill="#FFFFFF" stroke={ink} strokeWidth="1.8" />
        </>
      )}

      {id === 'orbit' && (
        <>
          <ellipse
            cx="16"
            cy="16"
            rx="12"
            ry="5.5"
            transform="rotate(-28 16 16)"
            stroke={ink}
            strokeWidth="2.2"
          />
          {/* Sculpted central diamond core */}
          <polygon points="16,10 21,16 16,22 11,16" fill={facetBright} stroke={ink} strokeWidth="2" />
          <polygon points="16,10 21,16 16,22" fill={facetMid} stroke={ink} strokeWidth="1.6" />
          {/* Two 3D orbiting octahedron satellites */}
          <polygon points="25,6 29,10 25,14 21,10" fill={facetBright} stroke={ink} strokeWidth="1.8" />
          <polygon points="25,6 29,10 25,14" fill={facetDark} stroke={ink} strokeWidth="1.5" />
          <polygon points="7,18 11,22 7,26 3,22" fill={facetMid} stroke={ink} strokeWidth="1.8" />
        </>
      )}

      {id === 'familiar' && (
        <>
          {/* Orbiting spirit sentinel + aiming sky-cyan dart */}
          <path d="M5 24C4 16 8 9 15 7" stroke={prismCyan} strokeWidth="2" strokeLinecap="round" strokeDasharray="3 2" />
          <polygon points="14,5 21,15 14,25 7,15" fill={facetBright} stroke={ink} strokeWidth="2.1" />
          <polygon points="14,5 21,15 14,25" fill={facetMid} stroke={ink} strokeWidth="1.7" />
          <circle cx="14" cy="15" r="2.2" fill="#38BDF8" stroke={ink} strokeWidth="1.3" />
          {/* Fired projectile bolt */}
          <polygon points="29,12 22,15 24,10" fill="#38BDF8" stroke={ink} strokeWidth="1.6" />
          <line x1="19" y1="14" x2="24" y2="12" stroke={ink} strokeWidth="1.8" />
        </>
      )}

      {id === 'disc' && (
        <>
          {/* Motion trail arc */}
          <path d="M5 10C8 5 15 3 21 5" stroke={prismCyan} strokeWidth="2" strokeLinecap="round" />
          <path d="M27 22C24 27 17 29 11 27" stroke={prismRed} strokeWidth="2" strokeLinecap="round" />
          {/* Octagonal beveled blade */}
          <polygon
            points="16,4 24.5,7.5 28,16 24.5,24.5 16,28 7.5,24.5 4,16 7.5,7.5"
            fill={facetBright}
            stroke={ink}
            strokeWidth="2.1"
          />
          <polygon points="16,4 24.5,7.5 28,16 16,16" fill={facetMid} stroke={ink} strokeWidth="1.6" />
          <polygon points="16,10 22,16 16,22 10,16" fill={facetDark} stroke={ink} strokeWidth="2" />
          <circle cx="16" cy="16" r="2.2" fill="#FFFFFF" />
        </>
      )}

      {id === 'arc' && (
        <>
          {/* Electric plasma halo behind bolt */}
          <path
            d="M19 3L7 17H14.5L12 29L25 14H17.5L19 3Z"
            stroke={energyGold}
            strokeWidth="4.5"
            strokeLinejoin="miter"
            strokeOpacity="0.45"
          />
          <path
            d="M19 3L7 17H14.5L12 29L25 14H17.5L19 3Z"
            fill="#FFFFFF"
            stroke={ink}
            strokeWidth="2.1"
            strokeLinejoin="miter"
          />
          {/* Secondary fork spark */}
          <path d="M23 7L27 4M6 23L3 26" stroke={ink} strokeWidth="2" strokeLinecap="square" />
        </>
      )}

      {id === 'quake' && (
        <>
          {/* Chromatic outer diffraction halo */}
          <circle cx="16" cy="16" r="12.5" stroke={prismRed} strokeWidth="2" strokeOpacity="0.65" />
          <circle cx="16" cy="16" r="10.5" stroke={prismCyan} strokeWidth="2" strokeOpacity="0.7" />
          <polygon points="16,4 28,16 16,28 4,16" fill={facetBright} fillOpacity="0.35" stroke={ink} strokeWidth="2" />
          <polygon points="16,9 23,16 16,23 9,16" fill={facetMid} stroke={ink} strokeWidth="2" />
          <rect x="13" y="13" width="6" height="6" transform="rotate(45 16 16)" fill="#FFFFFF" stroke={ink} strokeWidth="1.8" />
        </>
      )}

      {id === 'mortar' && (
        <>
          {/* Falling isometric heavy monolith cube */}
          <polygon points="16,4 25,9 16,14 7,9" fill={facetBright} stroke={ink} strokeWidth="2" />
          <polygon points="7,9 16,14 16,23 7,18" fill={facetMid} stroke={ink} strokeWidth="2" />
          <polygon points="25,9 16,14 16,23 25,18" fill={facetDark} stroke={ink} strokeWidth="2" />
          {/* Ground shock crater rings */}
          <ellipse cx="16" cy="26.5" rx="11" ry="2.8" stroke={ink} strokeWidth="2" />
          <path d="M6 23L4 21M26 23L28 21" stroke={ink} strokeWidth="2" strokeLinecap="square" />
        </>
      )}

      {id === 'pylon' && (
        <>
          {/* Ground gravity well */}
          <ellipse cx="16" cy="25.5" rx="11" ry="3" fill={facetMid} stroke={ink} strokeWidth="2" />
          {/* 2-facet obelisk spire */}
          <polygon points="16,3 21,24 16,25" fill={facetDark} stroke={ink} strokeWidth="2" />
          <polygon points="16,3 11,24 16,25" fill={facetBright} stroke={ink} strokeWidth="2" />
          {/* Inward pull chevrons */}
          <path d="M4 11L8 14L4 17M28 11L24 14L28 17" stroke={ink} strokeWidth="2.1" strokeLinecap="square" />
        </>
      )}

      {id === 'passive_damage' && (
        <>
          <polygon points="16,4 26,23 16,23" fill={facetDark} stroke={ink} strokeWidth="2" />
          <polygon points="16,4 6,23 16,23" fill={facetBright} stroke={ink} strokeWidth="2" />
          <polygon points="16,12 21,22 11,22" fill={energyGold} stroke={ink} strokeWidth="1.8" />
          <rect x="6" y="25" width="20" height="3" fill={ink} />
        </>
      )}

      {id === 'passive_reload' && (
        <>
          <polygon points="6,7 14,16 6,25 4,22 10,16 4,10" fill={facetMid} stroke={ink} strokeWidth="1.8" />
          <polygon points="14,7 22,16 14,25 12,22 18,16 12,10" fill={facetBright} stroke={ink} strokeWidth="1.8" />
          <polygon points="22,7 29,16 22,25 20,22 25.5,16 20,10" fill={energyGold} stroke={ink} strokeWidth="1.8" />
        </>
      )}

      {id === 'passive_area' && (
        <>
          <rect x="4" y="4" width="24" height="24" stroke={ink} strokeWidth="2" strokeDasharray="4 3" />
          <polygon points="16,8 24,16 16,24 8,16" fill={facetMid} stroke={ink} strokeWidth="2" />
          <rect x="13" y="13" width="6" height="6" fill="#FFFFFF" stroke={ink} strokeWidth="2" />
          <path d="M4 4L9 9M28 4L23 9M4 28L9 23M28 28L23 23" stroke={ink} strokeWidth="1.8" />
        </>
      )}

      {id === 'scythe' && (
        <>
          {/* Curved prismatic crescent blade + diagonal shaft */}
          <path d="M7 26L21 12" stroke={ink} strokeWidth="2.6" strokeLinecap="square" />
          <path
            d="M8 8C15 3 25 6 28 16C23 11 16 10 10 13L8 8Z"
            fill={facetBright}
            stroke={ink}
            strokeWidth="2.1"
            strokeLinejoin="miter"
          />
          <path
            d="M14 6C21 5 26 9 28 16C24 12 19 10 14 11Z"
            fill={prismCyan}
            fillOpacity="0.65"
          />
          <circle cx="21" cy="12" r="2.2" fill="#FFFFFF" stroke={ink} strokeWidth="1.6" />
        </>
      )}

      {id === 'vortex' && (
        <>
          {/* Swirl rift outer arms + dark singularity core */}
          <circle cx="16" cy="16" r="12" stroke={prismCyan} strokeWidth="1.8" strokeDasharray="5 3" />
          <path
            d="M16 4C23 4 27 10 25 16C23 22 17 26 11 24"
            stroke={ink}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <path
            d="M16 28C9 28 5 22 7 16C9 10 15 6 21 8"
            stroke={prismRed}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <polygon points="16,10 22,16 16,22 10,16" fill="#0E0E10" stroke="#FFFFFF" strokeWidth="1.6" />
          <circle cx="16" cy="16" r="2.4" fill="#FFFFFF" />
        </>
      )}

      {id === 'whip' && (
        <>
          {/* Snapping geometric prism energy lash */}
          <path
            d="M4 24C9 23 11 16 16 14C21 12 24 16 28 8"
            stroke={prismRed}
            strokeWidth="4.2"
            strokeOpacity="0.45"
            strokeLinecap="round"
          />
          <path
            d="M4 24C9 23 11 16 16 14C21 12 24 16 28 8"
            stroke={ink}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <polygon points="29,6 25,12 22,8" fill={facetBright} stroke={ink} strokeWidth="1.7" />
          <polygon points="3,25 8,22 7,27" fill={facetDark} stroke={ink} strokeWidth="1.7" />
          <path d="M13 10L16 6M22 18L26 20" stroke={prismCyan} strokeWidth="1.8" strokeLinecap="square" />
        </>
      )}

      {id === 'trail' && (
        <>
          {/* Stepping luminous geometric prism tiles trailing behind */}
          <polygon points="8,24 14,20 20,24 14,28" fill={energyGold} stroke={ink} strokeWidth="1.8" />
          <polygon points="13,17 19,13 25,17 19,21" fill={prismRed} fillOpacity="0.82" stroke={ink} strokeWidth="1.9" />
          <polygon points="17,10 23,6 29,10 23,14" fill={facetBright} stroke={ink} strokeWidth="2" />
          <path d="M14 20V16M19 13V9M23 6V3" stroke={ink} strokeWidth="1.7" strokeLinecap="square" />
        </>
      )}

      {id === 'star_boomerang' && (
        <>
          {/* 5-pointed sharp star with beveled facets and curved return arc */}
          <path d="M6 22C10 27 22 27 26 21" stroke={prismCyan} strokeWidth="1.8" strokeDasharray="3 2" />
          <polygon
            points="16,3 19.5,12 29,12 21.5,18 24.5,27 16,21.5 7.5,27 10.5,18 3,12 12.5,12"
            fill={facetBright}
            stroke={ink}
            strokeWidth="2.1"
            strokeLinejoin="miter"
          />
          <polygon points="16,3 19.5,12 16,21.5 12.5,12" fill={energyGold} stroke={ink} strokeWidth="1.2" />
          <circle cx="16" cy="14" r="2.2" fill={prismRed} />
        </>
      )}

      {id === 'tesseract_mines' && (
        <>
          {/* Nested isometric tesseract hypercube with corner pulses */}
          <polygon points="16,4 26,10 26,22 16,28 6,22 6,10" fill={facetBright} stroke={ink} strokeWidth="2.2" />
          <polygon points="16,4 26,10 16,16 6,10" fill={facetMid} stroke={ink} strokeWidth="1.6" />
          <polygon points="16,16 26,10 26,22 16,28" fill={facetDark} stroke={ink} strokeWidth="1.6" />
          <rect x="11.5" y="11.5" width="9" height="9" fill="none" stroke={energyGold} strokeWidth="2" transform="rotate(45 16 16)" />
          <circle cx="16" cy="16" r="2.2" fill={prismRed} />
        </>
      )}

      {id === 'pendulum' && (
        <>
          {/* Foucault Pendulum: zenithal anchor, rosette sweep arc, and faceted bipyramid counterweight */}
          <path d="M5 24C10 29 22 29 27 24" stroke={prismCyan} strokeWidth="1.9" strokeDasharray="3 2" />
          <line x1="16" y1="3" x2="20" y2="14" stroke={ink} strokeWidth="2.1" strokeLinecap="square" />
          <circle cx="16" cy="4" r="2.2" fill={energyGold} stroke={ink} strokeWidth="1.5" />
          <polygon points="20,12 26,19 20,28 14,19" fill={facetBright} stroke={ink} strokeWidth="2.1" strokeLinejoin="miter" />
          <polygon points="20,12 26,19 20,28" fill={facetDark} fillOpacity="0.65" />
          <line x1="14" y1="19" x2="26" y2="19" stroke={energyGold} strokeWidth="1.6" />
        </>
      )}

      {id === 'diapason' && (
        <>
          {/* Fractal Diapason: geometric tuning fork with concentric harmonic ripples */}
          <path d="M5 10C3 14 3 18 5 22M27 10C29 14 29 18 27 22" stroke={prismCyan} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M10 5V15C10 18.5 12.6 21 16 21C19.4 21 22 18.5 22 15V5" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="square" />
          <path d="M10 5V15C10 18.5 12.6 21 16 21C19.4 21 22 18.5 22 15V5" fill="none" stroke={facetBright} strokeWidth="1.1" strokeLinecap="square" />
          <line x1="16" y1="21" x2="16" y2="29" stroke={ink} strokeWidth="2.6" strokeLinecap="square" />
          <polygon points="16,9 19,13 16,17 13,13" fill={energyGold} stroke={ink} strokeWidth="1.4" />
        </>
      )}

      {id === 'guillotine' && (
        <>
          {/* Orthogonal Guillotine: architectural corner frame + twin converging blades + cut line */}
          <path d="M4 10V4H10M22 4H28V10M28 22V28H22M10 28H4V22" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="square" />
          <line x1="16" y1="4" x2="16" y2="28" stroke={prismRed} strokeWidth="1.8" strokeDasharray="3 2" />
          <polygon points="6,8 13,12 13,20 6,24" fill={facetBright} stroke={ink} strokeWidth="1.9" />
          <polygon points="26,8 19,12 19,20 26,24" fill={facetMid} stroke={ink} strokeWidth="1.9" />
          <circle cx="16" cy="16" r="2.1" fill={energyGold} />
        </>
      )}

      {id === 'minkowski' && (
        <>
          {/* Minkowski Mirror: staggered translucent temporal tesseract reflections */}
          <line x1="7" y1="24" x2="23" y2="9" stroke={prismCyan} strokeWidth="1.7" strokeDasharray="2.5 2.5" />
          <polygon points="9,17 15,20.5 15,27 9,30 3,27 3,20.5" fill={facetDark} fillOpacity="0.4" stroke={ink} strokeWidth="1.6" />
          <polygon points="16,11 22,14.5 22,21 16,24.5 10,21 10,14.5" fill={prismCyan} fillOpacity="0.35" stroke={ink} strokeWidth="1.8" />
          <polygon points="22,4 29,8 29,16 22,20 15,16 15,8" fill={facetBright} stroke={ink} strokeWidth="2.1" />
          <polygon points="22,8 25.5,10 25.5,14 22,16 18.5,14 18.5,10" fill={energyGold} stroke={ink} strokeWidth="1.3" />
        </>
      )}

      {id === 'passive_reactive_armor' && (
        <>
          {/* Nanocomposite composite armor crest with outward deflection spikes */}
          <polygon points="16,3 27,8 27,19 16,29 5,19 5,8" fill={facetDark} stroke={ink} strokeWidth="2.2" />
          <polygon points="16,7 23,11 23,18 16,25 9,18 9,11" fill={facetBright} stroke={ink} strokeWidth="1.8" />
          <path d="M16 11V21M11 16H21" stroke={prismCyan} strokeWidth="2.4" strokeLinecap="square" />
          <path d="M2 13L5 14M30 13L27 14M2 18L5 17M30 18L27 17" stroke={energyGold} strokeWidth="2" strokeLinecap="square" />
        </>
      )}

      {id === 'passive_hull' && (
        <>
          <polygon
            points="16,3 26,8.5 26,20.5 16,29 6,20.5 6,8.5"
            fill={facetMid}
            stroke={ink}
            strokeWidth="2.2"
          />
          <polygon points="16,3 26,8.5 26,20.5 16,29" fill={facetDark} fillOpacity="0.45" />
          <path d="M16 10V22M10 16H22" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="square" />
          <path d="M16 10V22M10 16H22" stroke={ink} strokeWidth="1.6" strokeLinecap="square" />
        </>
      )}

      {id === 'passive_crit' && (
        <>
          {/* 4-point sharp critical prism star */}
          <polygon
            points="16,2 20,12 30,16 20,20 16,30 12,20 2,16 12,12"
            fill={energyGold}
            stroke={ink}
            strokeWidth="2"
            strokeLinejoin="miter"
          />
          <polygon points="16,8 19,16 16,24 13,16" fill="#FFFFFF" />
          <circle cx="16" cy="16" r="2.4" fill={prismRed} />
        </>
      )}

      {id === 'passive_vampirism' && (
        <>
          {/* Kinetic crimson siphon drop + speed chevrons */}
          <path
            d="M16 4C16 4 24 13.5 24 19.5C24 24 20.4 27.5 16 27.5C11.6 27.5 8 24 8 19.5C8 13.5 16 4 16 4Z"
            fill={prismRed}
            stroke={ink}
            strokeWidth="2.1"
          />
          <path d="M16 12V22M12 17H20" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="square" />
        </>
      )}

      {id === 'passive_echo' && (
        <>
          {/* Twin offset ghost diamonds representing temporal echo */}
          <polygon
            points="12,6 20,14 12,22 4,14"
            fill={prismCyan}
            fillOpacity="0.45"
            stroke={prismCyan}
            strokeWidth="2"
          />
          <polygon
            points="20,10 28,18 20,26 12,18"
            fill={facetBright}
            stroke={ink}
            strokeWidth="2.1"
          />
          <circle cx="20" cy="18" r="2.2" fill={ink} />
        </>
      )}

      {id === 'passive_thorns' && (
        <>
          {/* Spiked reactive hexagon shield */}
          <polygon
            points="16,4 26,10 26,22 16,28 6,22 6,10"
            fill={facetBright}
            stroke={ink}
            strokeWidth="2.1"
          />
          <path
            d="M16 1V5M16 27V31M3 10L6 11M29 10L26 11M3 22L6 21M29 22L26 21"
            stroke={prismCyan}
            strokeWidth="2.3"
            strokeLinecap="square"
          />
          <polygon points="16,10 21,16 16,22 11,16" fill={energyGold} stroke={ink} strokeWidth="1.6" />
        </>
      )}
    </svg>
  );
}

export function EnemySculptIcon({
  kind,
  unlocked = true,
  size = 34,
}: {
  kind: EnemyKind;
  unlocked?: boolean;
  size?: number;
}) {
  const light = unlocked ? '#D4D5DA' : '#D4D4D0';
  const mid = unlocked ? '#8B8D96' : '#BDBDC0';
  const dark = unlocked ? '#484A52' : '#9C9CA0';
  const ink = '#0E0E10';

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      {kind === 'tetra_dart' && (
        <>
          <polygon points="16,4 27,25 16,21" fill={dark} stroke={ink} strokeWidth="2" strokeLinejoin="miter" />
          <polygon points="16,4 5,25 16,21" fill={light} stroke={ink} strokeWidth="2" strokeLinejoin="miter" />
        </>
      )}
      {kind === 'octa_drone' && (
        <>
          <polygon points="16,2 24,16 16,16" fill={mid} stroke={ink} strokeWidth="2" />
          <polygon points="16,2 8,16 16,16" fill={light} stroke={ink} strokeWidth="2" />
          <polygon points="16,30 24,16 16,16" fill={dark} stroke={ink} strokeWidth="2" />
          <polygon points="16,30 8,16 16,16" fill={mid} stroke={ink} strokeWidth="2" />
        </>
      )}
      {kind === 'cube_heavy' && (
        <>
          <polygon points="16,5 26,10.5 16,16 6,10.5" fill={light} stroke={ink} strokeWidth="2" />
          <polygon points="6,10.5 16,16 16,27 6,21.5" fill={mid} stroke={ink} strokeWidth="2" />
          <polygon points="26,10.5 16,16 16,27 26,21.5" fill={dark} stroke={ink} strokeWidth="2" />
        </>
      )}
      {kind === 'prism_turret' && (
        <>
          <polygon points="16,4 26,25 16,27" fill={dark} stroke={ink} strokeWidth="2" />
          <polygon points="16,4 6,25 16,27" fill={light} stroke={ink} strokeWidth="2" />
          <circle cx="16" cy="17" r="2.5" fill="#E11D48" stroke={ink} strokeWidth="1.6" />
        </>
      )}
      {kind === 'orb_caster' && (
        <>
          <polygon
            points="16,3 27,10 27,22 16,29 5,22 5,10"
            fill={mid}
            stroke={ink}
            strokeWidth="2"
          />
          <polygon points="16,3 27,10 16,16 5,10" fill={light} stroke={ink} strokeWidth="1.6" />
          <circle cx="16" cy="17" r="3.4" fill="#F43F5E" stroke={ink} strokeWidth="1.6" />
          <circle cx="16" cy="17" r="1.2" fill="#FFFFFF" />
        </>
      )}
      {kind === 'spike_star' && (
        <>
          <polygon points="16,3 26,21 6,21" fill={mid} stroke={ink} strokeWidth="2" />
          <polygon points="16,29 26,11 6,11" fill={light} fillOpacity="0.85" stroke={ink} strokeWidth="2" />
        </>
      )}
      {kind === 'dodeca_guard' && (
        <>
          <polygon
            points="16,4 26,9.5 26,22.5 16,28 6,22.5 6,9.5"
            fill={mid}
            stroke={ink}
            strokeWidth="2"
          />
          <polygon points="16,4 26,9.5 16,15 6,9.5" fill={light} stroke={ink} strokeWidth="1.8" />
          <polygon points="16,15 26,9.5 26,22.5 16,28" fill={dark} stroke={ink} strokeWidth="1.8" />
        </>
      )}
      {kind === 'obelisk_colossus' && (
        <>
          <polygon points="16,3 21,9 23,28 16,28" fill={dark} stroke={ink} strokeWidth="2" />
          <polygon points="16,3 11,9 9,28 16,28" fill={light} stroke={ink} strokeWidth="2" />
        </>
      )}
      {kind === 'torus_weaver' && (
        <>
          <polygon
            points="16,3 25,7 29,16 25,25 16,29 7,25 3,16 7,7"
            fill={mid}
            stroke={ink}
            strokeWidth="2"
          />
          <polygon points="16,3 25,7 21,11 16,9 11,11 7,7" fill={light} stroke={ink} strokeWidth="1.5" />
          <polygon points="16,29 25,25 21,21 16,23 11,21 7,25" fill={dark} stroke={ink} strokeWidth="1.5" />
          <polygon
            points="16,10 21,12.5 22,16 21,19.5 16,22 11,19.5 10,16 11,12.5"
            fill="#F5F5F3"
            stroke={ink}
            strokeWidth="1.8"
          />
          <circle cx="16" cy="16" r="2.2" fill="#E11D48" stroke={ink} strokeWidth="1.3" />
        </>
      )}
      {kind === 'chrono_sentinel' && (
        <>
          <polygon points="7,4 25,4 16,16" fill={light} stroke={ink} strokeWidth="2" strokeLinejoin="miter" />
          <polygon points="16,4 25,4 16,16" fill={mid} stroke={ink} strokeWidth="1.8" strokeLinejoin="miter" />
          <polygon points="16,16 25,28 7,28" fill={mid} stroke={ink} strokeWidth="2" strokeLinejoin="miter" />
          <polygon points="16,16 25,28 16,28" fill={dark} stroke={ink} strokeWidth="1.8" strokeLinejoin="miter" />
          <circle cx="16" cy="16" r="2.4" fill="#38BDF8" stroke={ink} strokeWidth="1.5" />
        </>
      )}
      {kind === 'boss_architect' && (
        <>
          <ellipse cx="16" cy="17" rx="12" ry="4.5" stroke={ink} strokeWidth="2.4" />
          <polygon points="16,4 22,15 16,26 10,15" fill={dark} stroke={ink} strokeWidth="2" />
          <polygon points="16,4 16,26 10,15" fill={light} stroke={ink} strokeWidth="2" />
          <circle cx="16" cy="15" r="3" fill="#FFFFFF" stroke={ink} strokeWidth="1.8" />
        </>
      )}
      {kind === 'boss_seraph' && (
        <>
          <ellipse cx="16" cy="16" rx="12.5" ry="5.5" transform="rotate(-24 16 16)" stroke={ink} strokeWidth="2" />
          <ellipse cx="16" cy="16" rx="12.5" ry="5.5" transform="rotate(24 16 16)" stroke={ink} strokeWidth="2" />
          <polygon points="2,14 8,12 7,19" fill={light} stroke={ink} strokeWidth="1.6" />
          <polygon points="30,14 24,12 25,19" fill={dark} stroke={ink} strokeWidth="1.6" />
          <polygon points="16,6 22,16 16,26 10,16" fill={mid} stroke={ink} strokeWidth="2" />
          <polygon points="16,6 16,26 10,16" fill={light} stroke={ink} strokeWidth="1.8" />
          <circle cx="16" cy="16" r="2.8" fill="#F59E0B" stroke={ink} strokeWidth="1.6" />
        </>
      )}
      {kind === 'boss_leviathan' && (
        <>
          <rect x="3" y="9" width="3.5" height="14" fill={dark} stroke={ink} strokeWidth="1.7" />
          <rect x="25.5" y="9" width="3.5" height="14" fill={dark} stroke={ink} strokeWidth="1.7" />
          <polygon points="16,3 23,7 23,12 16,15 9,12 9,7" fill={light} stroke={ink} strokeWidth="1.9" />
          <polygon points="16,12 24,16 22,25 16,29 10,25 8,16" fill={mid} stroke={ink} strokeWidth="2" />
          <polygon points="16,12 24,16 22,25 16,29" fill={dark} stroke={ink} strokeWidth="1.8" />
          <polygon points="16,15 19,19 16,23 13,19" fill="#EF4444" stroke={ink} strokeWidth="1.4" />
        </>
      )}
      {kind === 'boss_mirage' && (
        <>
          {/* Shimmering diamond prism flanked by twin mirage phantom shards */}
          <polygon points="7,8 11,16 7,24 3,16" fill={light} fillOpacity="0.6" stroke={ink} strokeWidth="1.6" />
          <polygon points="25,8 29,16 25,24 21,16" fill={mid} fillOpacity="0.6" stroke={ink} strokeWidth="1.6" />
          <polygon points="16,3 23,16 16,29 9,16" fill={light} stroke={ink} strokeWidth="2" />
          <polygon points="16,3 23,16 16,29" fill={dark} stroke={ink} strokeWidth="1.8" />
          <circle cx="16" cy="16" r="2.6" fill="#06B6D4" stroke={ink} strokeWidth="1.5" />
        </>
      )}
      {kind === 'boss_dunespire' && (
        <>
          {/* Inverted buried obelisk rising from concentric sand-sink rings */}
          <ellipse cx="16" cy="26" rx="11.5" ry="3" fill={mid} stroke={ink} strokeWidth="1.8" />
          <polygon points="8,5 24,5 20,25 12,25" fill={light} stroke={ink} strokeWidth="2" />
          <polygon points="16,5 24,5 20,25 16,25" fill={dark} stroke={ink} strokeWidth="1.8" />
          <polygon points="16,10 19,15 16,20 13,15" fill="#F59E0B" stroke={ink} strokeWidth="1.5" />
        </>
      )}
      {kind === 'boss_sirocco' && (
        <>
          {/* Cross-blade wind turbine colossus */}
          <polygon points="16,2 20,12 16,16 12,12" fill={light} stroke={ink} strokeWidth="1.8" />
          <polygon points="30,16 20,20 16,16 20,12" fill={dark} stroke={ink} strokeWidth="1.8" />
          <polygon points="16,30 12,20 16,16 20,20" fill={mid} stroke={ink} strokeWidth="1.8" />
          <polygon points="2,16 12,12 16,16 12,20" fill={light} stroke={ink} strokeWidth="1.8" />
          <circle cx="16" cy="16" r="4" fill="#FFFFFF" stroke={ink} strokeWidth="2" />
          <circle cx="16" cy="16" r="1.6" fill="#EF4444" />
        </>
      )}
      {kind === 'boss_caryatid' && (
        <>
          {/* Fluted Doric monolith column supporting heavy entablature */}
          <rect x="5" y="4" width="22" height="5" fill={light} stroke={ink} strokeWidth="2" />
          <rect x="8" y="9" width="16" height="15" fill={mid} stroke={ink} strokeWidth="2" />
          <line x1="12.5" y1="9" x2="12.5" y2="24" stroke={ink} strokeWidth="1.5" />
          <line x1="16" y1="9" x2="16" y2="24" stroke={ink} strokeWidth="1.5" />
          <line x1="19.5" y1="9" x2="19.5" y2="24" stroke={ink} strokeWidth="1.5" />
          <rect x="6" y="24" width="20" height="4" fill={dark} stroke={ink} strokeWidth="2" />
        </>
      )}
      {kind === 'boss_keystone' && (
        <>
          {/* Heavy trapezoidal arch keystone with twin cleaving wings */}
          <polygon points="4,13 10,11 9,21 3,19" fill={dark} stroke={ink} strokeWidth="1.7" />
          <polygon points="28,13 22,11 23,21 29,19" fill={dark} stroke={ink} strokeWidth="1.7" />
          <polygon points="9,5 23,5 20,27 12,27" fill={light} stroke={ink} strokeWidth="2" />
          <polygon points="16,5 23,5 20,27 16,27" fill={mid} stroke={ink} strokeWidth="1.8" />
          <rect x="13.5" y="13" width="5" height="6" fill="#EF4444" stroke={ink} strokeWidth="1.5" />
        </>
      )}
      {kind === 'boss_architrave' && (
        <>
          {/* Hovering lintel beam with three suspended prism emitters */}
          <rect x="3" y="6" width="26" height="6" fill={light} stroke={ink} strokeWidth="2" />
          <rect x="16" y="6" width="13" height="6" fill={mid} stroke={ink} strokeWidth="1.8" />
          <polygon points="7,12 10,25 4,25" fill={dark} stroke={ink} strokeWidth="1.7" />
          <polygon points="16,12 19,27 13,27" fill={light} stroke={ink} strokeWidth="1.7" />
          <polygon points="25,12 28,25 22,25" fill={dark} stroke={ink} strokeWidth="1.7" />
          <line x1="6" y1="22" x2="26" y2="22" stroke="#E11D48" strokeWidth="1.6" strokeDasharray="3 2" />
        </>
      )}
      {kind === 'boss_eclipse' && (
        <>
          {/* Dark occluded sphere inside a glowing coronal ring */}
          <circle cx="16" cy="16" r="11.5" stroke="#F59E0B" strokeWidth="2.4" />
          <circle cx="16" cy="16" r="9.2" stroke={ink} strokeWidth="2" fill={dark} />
          <circle cx="16" cy="16" r="5.4" fill="#0E0E10" stroke="#FFFFFF" strokeWidth="1.5" />
        </>
      )}
      {kind === 'boss_abyssal_bell' && (
        <>
          {/* Monolithic acoustic bell + resonant clapper + sonar wave */}
          <path d="M16 4C11 4 8 8 7 21H25C24 8 21 4 16 4Z" fill={mid} stroke={ink} strokeWidth="2" />
          <path d="M16 4C21 4 24 8 25 21H16V4Z" fill={dark} stroke={ink} strokeWidth="1.8" />
          <circle cx="16" cy="24" r="2.6" fill="#06B6D4" stroke={ink} strokeWidth="1.6" />
          <path d="M4 25C8 29 24 29 28 25" stroke={ink} strokeWidth="1.8" strokeDasharray="3 2" />
        </>
      )}
      {kind === 'boss_null_hydra' && (
        <>
          {/* Tri-headed laser tetrahedron triangle */}
          <polygon points="16,6 26,24 6,24" fill="none" stroke="#E11D48" strokeWidth="1.8" />
          <polygon points="16,3 20,10 12,10" fill={light} stroke={ink} strokeWidth="1.8" />
          <polygon points="26,20 30,27 22,27" fill={dark} stroke={ink} strokeWidth="1.8" />
          <polygon points="6,20 10,27 2,27" fill={mid} stroke={ink} strokeWidth="1.8" />
          <circle cx="16" cy="18" r="2.4" fill="#0E0E10" stroke="#FFFFFF" strokeWidth="1.4" />
        </>
      )}
      {kind === 'boss_bridgebreaker' && (
        <>
          {/* Massive armored truss juggernaut spanning the chasm */}
          <rect x="3" y="10" width="26" height="12" fill={mid} stroke={ink} strokeWidth="2" />
          <polygon points="3,10 10,6 22,6 29,10" fill={light} stroke={ink} strokeWidth="2" />
          <line x1="6" y1="10" x2="12" y2="22" stroke={ink} strokeWidth="1.7" />
          <line x1="12" y1="10" x2="6" y2="22" stroke={ink} strokeWidth="1.7" />
          <line x1="20" y1="10" x2="26" y2="22" stroke={ink} strokeWidth="1.7" />
          <line x1="26" y1="10" x2="20" y2="22" stroke={ink} strokeWidth="1.7" />
          <rect x="13" y="13" width="6" height="6" fill="#EF4444" stroke={ink} strokeWidth="1.5" />
          <rect x="5" y="22" width="5" height="6" fill={dark} stroke={ink} strokeWidth="1.8" />
          <rect x="22" y="22" width="5" height="6" fill={dark} stroke={ink} strokeWidth="1.8" />
        </>
      )}
      {kind === 'boss_maelstrom' && (
        <>
          {/* Twin counter-rotating void gyre rings around gravity eye */}
          <circle cx="16" cy="16" r="12" stroke={ink} strokeWidth="2" strokeDasharray="6 3" />
          <ellipse cx="16" cy="16" rx="10" ry="4.5" transform="rotate(-35 16 16)" stroke="#06B6D4" strokeWidth="1.9" />
          <ellipse cx="16" cy="16" rx="10" ry="4.5" transform="rotate(35 16 16)" stroke="#E11D48" strokeWidth="1.9" />
          <polygon points="16,11 21,16 16,21 11,16" fill="#0E0E10" stroke="#FFFFFF" strokeWidth="1.5" />
        </>
      )}
      {kind === 'boss_sovereign' && (
        <>
          {/* Apex Manifold Sovereign: crowned nested tesseract with 4 diagonal pillars */}
          <rect x="5" y="6" width="22" height="22" fill={mid} fillOpacity="0.45" stroke={ink} strokeWidth="2.1" />
          <polygon points="16,2 20,6 12,6" fill="#F59E0B" stroke={ink} strokeWidth="1.5" />
          <polygon points="16,9 23,17 16,25 9,17" fill={light} stroke={ink} strokeWidth="2" />
          <polygon points="16,9 23,17 16,25" fill={dark} stroke={ink} strokeWidth="1.8" />
          <circle cx="16" cy="17" r="2.6" fill="#FFFFFF" stroke={ink} strokeWidth="1.6" />
        </>
      )}
    </svg>
  );
}

export type UiIconKind =
  | 'play'
  | 'pause'
  | 'sound_on'
  | 'sound_off'
  | 'codex'
  | 'dice'
  | 'refresh'
  | 'close'
  | 'settings'
  | 'check'
  | 'lock'
  | 'target'
  | 'filter';

export function UiIcon({
  kind,
  id,
  size = 18,
  className = '',
}: {
  kind?: UiIconKind;
  id?: UiIconKind;
  size?: number;
  className?: string;
}) {
  const iconKind = kind ?? id ?? 'play';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {iconKind === 'play' && <polygon points="7,5 19,12 7,19" fill="currentColor" />}
      {iconKind === 'pause' && (
        <>
          <rect x="6.5" y="5" width="4" height="14" fill="currentColor" />
          <rect x="13.5" y="5" width="4" height="14" fill="currentColor" />
        </>
      )}
      {iconKind === 'sound_on' && (
        <>
          <polygon points="4,9 8.5,9 14,5 14,19 8.5,15 4,15" fill="currentColor" />
          <path d="M17 8.5C18.5 10.5 18.5 13.5 17 15.5" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
          <path d="M19.8 6.5C22 9.8 22 14.2 19.8 17.5" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
        </>
      )}
      {iconKind === 'sound_off' && (
        <>
          <polygon points="4,9 8.5,9 14,5 14,19 8.5,15 4,15" fill="currentColor" />
          <path d="M17 9L21 15M21 9L17 15" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
        </>
      )}
      {iconKind === 'codex' && (
        <>
          <polygon points="12,4 20,8 20,19 12,16 4,19 4,8" stroke="currentColor" strokeWidth="2" strokeLinejoin="miter" />
          <line x1="12" y1="4" x2="12" y2="16" stroke="currentColor" strokeWidth="1.9" />
        </>
      )}
      {iconKind === 'dice' && (
        <>
          <polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" stroke="currentColor" strokeWidth="2" />
          <path d="M12 12L20 7.5M12 12L4 7.5M12 12V21" stroke="currentColor" strokeWidth="1.7" />
        </>
      )}
      {iconKind === 'refresh' && (
        <>
          <path d="M19 8A7.5 7.5 0 1 0 19.5 14" stroke="currentColor" strokeWidth="2.1" strokeLinecap="square" />
          <polygon points="19,3.5 20.5,8.5 15.5,8.5" fill="currentColor" />
        </>
      )}
      {iconKind === 'close' && (
        <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2.3" strokeLinecap="square" />
      )}
      {iconKind === 'settings' && (
        <>
          <polygon
            points="10.4,2.5 13.6,2.5 14.1,5.4 15.9,6.1 17.7,4.1 19.9,6.3 17.9,8.1 18.6,9.9 21.5,10.4 21.5,13.6 18.6,14.1 17.9,15.9 19.9,17.7 17.7,19.9 15.9,17.9 14.1,18.6 13.6,21.5 10.4,21.5 9.9,18.6 8.1,17.9 6.3,19.9 4.1,17.7 6.1,15.9 5.4,14.1 2.5,13.6 2.5,10.4 5.4,9.9 6.1,8.1 4.1,6.3 6.3,4.1 8.1,6.1 9.9,5.4"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="miter"
          />
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
        </>
      )}
      {iconKind === 'check' && (
        <polyline points="4,12 9,17 20,6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" strokeLinejoin="miter" />
      )}
      {iconKind === 'lock' && (
        <>
          <rect x="5" y="11" width="14" height="10" stroke="currentColor" strokeWidth="2" />
          <path d="M8 11V7A4 4 0 0 1 16 7V11" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
          <circle cx="12" cy="16" r="1.5" fill="currentColor" />
        </>
      )}
      {iconKind === 'target' && (
        <>
          <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="12" r="2.5" fill="currentColor" />
          <line x1="12" y1="2" x2="12" y2="5" stroke="currentColor" strokeWidth="2" />
          <line x1="12" y1="19" x2="12" y2="22" stroke="currentColor" strokeWidth="2" />
          <line x1="2" y1="12" x2="5" y2="12" stroke="currentColor" strokeWidth="2" />
          <line x1="19" y1="12" x2="22" y2="12" stroke="currentColor" strokeWidth="2" />
        </>
      )}
      {iconKind === 'filter' && (
        <polygon points="4,5 20,5 14,13 14,19 10,21 10,13" stroke="currentColor" strokeWidth="2" strokeLinejoin="miter" />
      )}
    </svg>
  );
}
