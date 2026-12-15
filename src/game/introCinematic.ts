import { gameAudio } from './sound';

export const INTRO_DURATION_SEC = 29.4;
export const INTRO_HANDOFF_SEC = 27.6;
export const INTRO_CONTROL_UNLOCK_SEC = 28.5;

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Deterministic audio cue scheduler aligned with the Tesseract opening cinematic.
 */
export class IntroAudioDirector {
  private fired = new Set<string>();

  reset(): void {
    this.fired.clear();
  }

  update(elapsedSec: number): void {
    const fire = (id: string, threshold: number, fn: () => void) => {
      if (elapsedSec >= threshold && !this.fired.has(id)) {
        this.fired.add(id);
        fn();
      }
    };

    fire('rumble', 1.0, () => gameAudio.playIntroSubRumble());
    fire('freeze', 6.0, () => gameAudio.playIntroFreezeDrop());
    fire('jolt', 6.32, () => gameAudio.playIntroJolt());
    fire('glitch', 6.62, () => gameAudio.playIntroLightningGlitch());
    fire('panic', 7.55, () => gameAudio.playIntroPanicPulse());
    fire('shatter', 8.45, () => gameAudio.playIntroGlassShatter());
    fire('crimson', 9.45, () => gameAudio.playIntroCrimsonRise());

    fire('slash0', 10.55, () => gameAudio.playIntroLuminousSlash(0));
    fire('slash1', 11.4, () => gameAudio.playIntroLuminousSlash(1));
    fire('slash2', 11.75, () => gameAudio.playIntroLuminousSlash(2));
    fire('slash3', 12.7, () => gameAudio.playIntroLuminousSlash(3));
    fire('slash4', 13.45, () => gameAudio.playIntroLuminousSlash(4));
    fire('slash5', 14.25, () => gameAudio.playIntroLuminousSlash(5));

    // Desperate outnumbered last-stand slashes + flashes until 18s detonation
    fire('slash6', 15.05, () => gameAudio.playIntroLuminousSlash(6));
    fire('slash7', 15.75, () => gameAudio.playIntroLuminousSlash(7));
    fire('slash8', 16.45, () => gameAudio.playIntroLuminousSlash(8));
    fire('slash9', 17.1, () => gameAudio.playIntroLuminousSlash(9));
    fire('slash10', 17.55, () => gameAudio.playIntroLuminousSlash(10));

    fire('muffle', 16.1, () => gameAudio.playIntroSwarmMuffle());
    fire('detonate', 18.0, () => gameAudio.playIntroCoreDetonation());

    // 4s heartbeat & reanimation after the 4.4s white flash (22.2 -> 26.2s)
    fire('hb1', 22.3, () => gameAudio.playIntroHeartbeat(false));
    fire('hb2', 23.4, () => gameAudio.playIntroHeartbeat(true));
    fire('scrape', 23.75, () => gameAudio.playIntroMechanicalScrape());
    fire('hb3', 24.5, () => gameAudio.playIntroHeartbeat(true));

    // 26.2s awakening: omnidirectional lightning storm
    fire('reanimateLightning', 26.2, () => gameAudio.playIntroReanimationLightning());
    fire('lock', 27.15, () => gameAudio.playIntroAwakeningLock());
  }
}

export interface IntroHyperFormDef {
  id: number;
  appearSec: number;
  /**
   * Normalized viewport-edge anchor coordinates relative to orthographic camera frustum.
   * Values outside [-1, 1] guarantee the entire 4D body enters strictly from off-screen
   * on both mobile portrait and desktop widescreen aspect ratios.
   */
  startEdge: readonly [number, number];
  /** Target screen-space normalized coordinates reached smoothly over travelDurationSec */
  endEdge: readonly [number, number];
  /** Extra world-space padding outside screen edge so geometry is 100% hidden on entry */
  edgePadding: number;
  /** Depth offset along camera view axis (>0 closer to camera, <0 further in background) */
  depthOffset: number;
  travelDurationSec: number;
  scale: number;
  kind: 'orthoplex' | 'tesseract' | 'prism4d';
  rotSpeed: number;
  tintHex: number;
}

/**
 * Three distinct 4D hyper-shapes entering cleanly from screen borders (1.65s -> 6.00s freeze).
 * +1 full second of calm multi-depth drifting compared to the previous timing.
 */
export const INTRO_AMBIENT_4D_FORMS: readonly IntroHyperFormDef[] = [
  {
    id: 0,
    appearSec: 1.65,
    startEdge: [-1.0, 0.24],
    endEdge: [1.0, -0.1],
    edgePadding: 2.9,
    depthOffset: -11.5,
    travelDurationSec: 5.8,
    scale: 0.78,
    kind: 'orthoplex',
    rotSpeed: 0.52,
    tintHex: 0x94a3b8,
  },
  {
    id: 1,
    appearSec: 2.25,
    startEdge: [1.0, 0.42],
    endEdge: [-1.0, -0.34],
    edgePadding: 3.3,
    depthOffset: 9.5,
    travelDurationSec: 5.4,
    scale: 0.96,
    kind: 'tesseract',
    rotSpeed: 0.42,
    tintHex: 0xcbd5e1,
  },
  {
    id: 2,
    appearSec: 2.75,
    startEdge: [-0.42, 1.0],
    endEdge: [0.68, -0.78],
    edgePadding: 2.7,
    depthOffset: -17.5,
    travelDurationSec: 5.2,
    scale: 0.62,
    kind: 'prism4d',
    rotSpeed: 0.66,
    tintHex: 0x64748b,
  },
];

// 4D 16-cell (Orthoplex): 8 vertices (+/-1 on each axis), 24 edges
export const ORTHOPLEX_VERTS_4D: readonly [number, number, number, number][] = [
  [1, 0, 0, 0],
  [-1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, -1, 0, 0],
  [0, 0, 1, 0],
  [0, 0, -1, 0],
  [0, 0, 0, 1],
  [0, 0, 0, -1],
];

export const ORTHOPLEX_EDGES: readonly [number, number][] = (() => {
  const edges: [number, number][] = [];
  for (let a = 0; a < 8; a++) {
    for (let b = a + 1; b < 8; b++) {
      // Connect all non-opposite pairs
      if ((a ^ 1) !== b) edges.push([a, b]);
    }
  }
  return edges;
})();

export interface IntroSpatialRiftDef {
  dirX: number;
  dirY: number;
  dirZ: number;
  spinAxisX: number;
  spinAxisZ: number;
  baseLen: number;
  maxLen: number;
  speed: number;
  delay: number;
  sourceFormIdx: number;
  thickness: number;
}

/** Precomputed 3D geometric spatial rupture vectors for WebGL fracture burst (08.45–09.75s) */
export const INTRO_SPATIAL_RIFTS: readonly IntroSpatialRiftDef[] = Array.from(
  { length: 40 },
  (_, i) => {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / 40);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const dx = Math.sin(phi) * Math.cos(theta);
    const dy = Math.cos(phi) * 0.72;
    const dz = Math.sin(phi) * Math.sin(theta);
    const len = Math.hypot(dx, dy, dz) || 1;
    return {
      dirX: dx / len,
      dirY: dy / len,
      dirZ: dz / len,
      spinAxisX: Math.sin(i * 2.17) * 0.45,
      spinAxisZ: Math.cos(i * 1.93) * 0.45,
      baseLen: 1.4 + (i % 5) * 0.45,
      maxLen: 5.5 + (i % 6) * 1.35,
      speed: 11.5 + (i % 7) * 2.6,
      delay: (i % 6) * 0.028,
      sourceFormIdx: i < 24 ? i % 3 : -1,
      thickness: 0.055 + (i % 3) * 0.022,
    };
  }
);

export interface IntroSlashEvent {
  startSec: number;
  duration: number;
  angle: number;
  length: number;
  dodgeX: number;
  dodgeZ: number;
  enemySpawnSec: number;
  enemyStartX: number;
  enemyStartZ: number;
  enemyHitX: number;
  enemyHitZ: number;
  kind: 'tetra_dart' | 'octa_drone' | 'cube_heavy';
  hasImpactFlash?: boolean;
}

/** Choreographed combat slashes during 10.5–17.9s (including desperate outnumbered last-stand flashes) */
export const INTRO_SLASH_EVENTS: readonly IntroSlashEvent[] = [
  {
    startSec: 10.55,
    duration: 0.44,
    angle: 0.25,
    length: 7.4,
    dodgeX: -1.35,
    dodgeZ: 0.65,
    enemySpawnSec: 9.95,
    enemyStartX: 11.5,
    enemyStartZ: -1.4,
    enemyHitX: 2.3,
    enemyHitZ: 0.5,
    kind: 'tetra_dart',
  },
  {
    startSec: 11.4,
    duration: 0.36,
    angle: 2.55,
    length: 7.0,
    dodgeX: 0.85,
    dodgeZ: -0.95,
    enemySpawnSec: 10.72,
    enemyStartX: -11.0,
    enemyStartZ: 4.5,
    enemyHitX: -2.2,
    enemyHitZ: 1.2,
    kind: 'octa_drone',
  },
  {
    startSec: 11.75,
    duration: 0.36,
    angle: -1.35,
    length: 7.2,
    dodgeX: -0.45,
    dodgeZ: 0.5,
    enemySpawnSec: 10.85,
    enemyStartX: 2.4,
    enemyStartZ: -11.8,
    enemyHitX: 0.5,
    enemyHitZ: -2.5,
    kind: 'tetra_dart',
  },
  {
    startSec: 12.7,
    duration: 0.35,
    angle: 1.25,
    length: 7.6,
    dodgeX: 0.75,
    dodgeZ: 0.7,
    enemySpawnSec: 12.0,
    enemyStartX: -1.0,
    enemyStartZ: 11.5,
    enemyHitX: 0.9,
    enemyHitZ: 2.6,
    kind: 'cube_heavy',
  },
  {
    startSec: 13.45,
    duration: 0.33,
    angle: -2.65,
    length: 7.8,
    dodgeX: -0.75,
    dodgeZ: -0.45,
    enemySpawnSec: 12.75,
    enemyStartX: -12.0,
    enemyStartZ: -5.2,
    enemyHitX: -2.4,
    enemyHitZ: -1.1,
    kind: 'tetra_dart',
  },
  {
    startSec: 14.25,
    duration: 0.48,
    angle: -0.22,
    length: 10.2,
    dodgeX: 1.9,
    dodgeZ: -0.5,
    enemySpawnSec: 13.45,
    enemyStartX: 11.5,
    enemyStartZ: -3.2,
    enemyHitX: 3.6,
    enemyHitZ: -0.7,
    kind: 'octa_drone',
  },
  // Desperate outnumbered combat flashes right up until 18s core detonation
  {
    startSec: 15.05,
    duration: 0.34,
    angle: 1.9,
    length: 8.6,
    dodgeX: -1.1,
    dodgeZ: -0.9,
    enemySpawnSec: 14.3,
    enemyStartX: -4.0,
    enemyStartZ: 9.0,
    enemyHitX: -1.3,
    enemyHitZ: 2.1,
    kind: 'cube_heavy',
    hasImpactFlash: true,
  },
  {
    startSec: 15.75,
    duration: 0.32,
    angle: -0.95,
    length: 8.4,
    dodgeX: 0.9,
    dodgeZ: 0.8,
    enemySpawnSec: 15.0,
    enemyStartX: 7.5,
    enemyStartZ: -8.0,
    enemyHitX: 1.8,
    enemyHitZ: -1.9,
    kind: 'tetra_dart',
    hasImpactFlash: true,
  },
  {
    startSec: 16.45,
    duration: 0.3,
    angle: 2.95,
    length: 8.8,
    dodgeX: -0.65,
    dodgeZ: 0.45,
    enemySpawnSec: 15.7,
    enemyStartX: -7.5,
    enemyStartZ: 2.0,
    enemyHitX: -1.7,
    enemyHitZ: 0.5,
    kind: 'octa_drone',
    hasImpactFlash: true,
  },
  {
    startSec: 17.1,
    duration: 0.28,
    angle: 0.65,
    length: 9.2,
    dodgeX: 0.45,
    dodgeZ: -0.4,
    enemySpawnSec: 16.3,
    enemyStartX: 5.5,
    enemyStartZ: 4.5,
    enemyHitX: 1.4,
    enemyHitZ: 1.1,
    kind: 'tetra_dart',
    hasImpactFlash: true,
  },
  {
    startSec: 17.55,
    duration: 0.26,
    angle: -2.1,
    length: 9.6,
    dodgeX: -0.25,
    dodgeZ: -0.25,
    enemySpawnSec: 16.8,
    enemyStartX: -4.5,
    enemyStartZ: -5.5,
    enemyHitX: -1.1,
    enemyHitZ: -1.3,
    kind: 'cube_heavy',
    hasImpactFlash: true,
  },
];
