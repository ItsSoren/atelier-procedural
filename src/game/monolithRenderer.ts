import * as THREE from 'three';
import {
  type ColumnObstacle,
  getColossalHoleSeedOffset,
  getColumnsAround,
  isOnColossalTerrain,
} from './arenaTopology';
import type { MonolithEngine } from './monolithEngine';
import {
  getEnchantmentColorDef,
  getEnergyColorDef,
  getTesseractColorDef,
  getTesseractMaterialDef,
} from './progression';
import {
  INTRO_AMBIENT_4D_FORMS,
  INTRO_SLASH_EVENTS,
  INTRO_SPATIAL_RIFTS,
  ORTHOPLEX_EDGES,
  ORTHOPLEX_VERTS_4D,
  clamp01,
  lerp,
  smoothstep,
} from './introCinematic';
import { isBossKind } from './catalog';
import {
  GRAPHICS_QUALITY_CONFIGS,
  detectDefaultGraphicsQuality,
  type GraphicsQualityConfig,
  type GraphicsQualityPreset,
} from './graphicsQuality';
import type {
  BossKind,
  ChimeraCrownKind,
  ClayBiome,
  EnchantmentColorId,
  EnergyColorId,
  PlayerFormTier,
  ProjectedPlayerLabel,
  ShardShape,
  SpawnArenaId,
  StandardEnemyKind,
  TesseractColorId,
  TesseractMaterialId,
} from './types';

const MAX_COOP_ALLIES = 8;
const MAX_COOP_TETHER_PARTICLES = 420;
const _tetherColA = new THREE.Color();
const _tetherColB = new THREE.Color();
const _tetherPtA = new THREE.Vector3();
const _tetherPtB = new THREE.Vector3();

const MAX_ABYSS_LIGHTS = 16;
const abyssLightUniforms = {
  uAbyssMode: { value: 0 },
  uAbyssLightCount: { value: 0 },
  uAbyssLights: {
    value: Array.from({ length: MAX_ABYSS_LIGHTS }, () => new THREE.Vector4(0, 0, 1, 0)),
  },
  uAbyssLightColors: {
    value: Array.from({ length: MAX_ABYSS_LIGHTS }, () => new THREE.Vector3(1, 1, 1)),
  },
};
const _abyssColTmp = new THREE.Color();

interface BossRigInstance {
  kind: BossKind;
  group: THREE.Group;
  primary: THREE.Group;
  ringA?: THREE.Group;
  ringB?: THREE.Group;
  ringC?: THREE.Group;
  orbiters: THREE.Group[];
  sigil: THREE.Mesh;
  shadowSize: number;
  baseY: number;
  assignedId: number;
}

const CHIMERA_CROWN_KINDS: ChimeraCrownKind[] = ['torus', 'halo', 'crown', 'blades'];
const MAX_CHIMERA_CROWNS = 96;

// Pre-allocated Zero-GC math helpers
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _quatSpin = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);
const _forward = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();
const _introBgCol = new THREE.Color();
const _introCrimsonCol = new THREE.Color(0x4c1624);
const _introTargetCol = new THREE.Color();
const _introWhiteCol = new THREE.Color(0xffffff);
const _introRiftCrimson = new THREE.Color(0xf43f5e);
const _introRiftCyan = new THREE.Color(0x67e8f9);
const _introCamRight = new THREE.Vector3();
const _introCamUp = new THREE.Vector3();
const _introCamFwd = new THREE.Vector3();
const _introLookVec = new THREE.Vector3();
const _introFormOrigins = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

// 16 vertices of a 4D Tesseract (+/-1, +/-1, +/-1, +/-1) & 32 edges
const TESSERACT_VERTS_4D: readonly [number, number, number, number][] = Array.from(
  { length: 16 },
  (_, i) => [
    i & 1 ? 1 : -1,
    i & 2 ? 1 : -1,
    i & 4 ? 1 : -1,
    i & 8 ? 1 : -1,
  ]
);

const TESSERACT_EDGES: readonly [number, number][] = (() => {
  const edges: [number, number][] = [];
  for (let a = 0; a < 16; a++) {
    for (let bit = 0; bit < 4; bit++) {
      const b = a ^ (1 << bit);
      if (a < b) edges.push([a, b]);
    }
  }
  return edges;
})();

// High-contrast monochrome cartoon palette for classic 3D enemies
const TOON_SLATE = new THREE.Color(0x90939b);
const TOON_CONCRETE = new THREE.Color(0xc8cad0);
const TOON_GRAPHITE = new THREE.Color(0x52555e);
const TOON_ELITE = new THREE.Color(0x16171d);
const TOON_FLASH = new THREE.Color(0xffffff);
// Distinct dark amethyst identity for Torus Weaver (Donut) so it never blends with grey slates/concrete
const TOON_TORUS_AMETHYST = new THREE.Color(0x6d28d9);

// Prismatic shard and dust puff tints
const SHARD_DARK = new THREE.Color(0x3a3c42);
const SHARD_MID = new THREE.Color(0x9a9ca3);
const SHARD_LIGHT = new THREE.Color(0xf2f2f0);
const SHARD_DUST = new THREE.Color(0xdadce2);
const SHARD_GLITCH_DARK = new THREE.Color(0x050507);
const SHARD_GLITCH_LIGHT = new THREE.Color(0xfafafa);
const SHARD_EMBER = new THREE.Color(0xffa928);
const SHARD_GOLD = new THREE.Color(0xffd700);
const SHARD_CRIMSON = new THREE.Color(0xff1e38);

// Pure jet-black unlit faceless liquid drops + colored mini-tesseract powerup tints
const LIQUID_BLACK = new THREE.Color(0x070709);
const RELIC_WHITE = new THREE.Color(0xffffff);
const RELIC_RED = new THREE.Color(0xef4444);
const RELIC_GREEN = new THREE.Color(0x22c55e);
const RELIC_YELLOW = new THREE.Color(0xfacc15);
const RELIC_CYAN = new THREE.Color(0x06b6d4);
const RELIC_VIOLET = new THREE.Color(0xa855f7);

const MAX_ENEMY_PER_TYPE = 140;
const MAX_LANCES = 72;
const MAX_LANCE_TRAILS = 144;
const MAX_SCYTHES = 48;
const MAX_SCYTHE_GHOSTS = MAX_SCYTHES * 5;
const MAX_WHIPS = 24;
const MAX_PENDULUM_BREACHES = 20;
const MAX_TRAIL_TILES = 48;
const MAX_DISCS = 24;
const MAX_STAR_BOOMERANGS = 36;
const MAX_TESSERACT_MINES = 36;
const MAX_MORTARS = 24;
const MAX_ENEMY_ORBS = 48;
const MAX_CRYSTALS = 820;
const MAX_RELICS = 28;
const MAX_SHARDS_PER_SHAPE = 120;
const MAX_SHADOWS = 380;
const MAX_BEAMS = 180;
const MAX_ARCS = 110;
const MAX_FLARES = 320;
const MAX_RINGS = 56;
const MAX_PYLONS = 16;
const MAX_VORTEX = 16;
const MAX_ORBITS = 8;
const MAX_FAMILIARS = 8;
const MAX_FAMILIAR_BOLTS = 72;
const MAX_PROPS = 84;
const MAX_PENDULUMS = 8;
const MAX_PENDULUM_CHAIN_LINKS = MAX_PENDULUMS * 300;
const MAX_RESONANCE = 32;
const MAX_GUILLOTINES = 16;
const MAX_MINKOWSKI = 16;

const STANDARD_ENEMY_KINDS: readonly StandardEnemyKind[] = [
  'tetra_dart',
  'octa_drone',
  'cube_heavy',
  'prism_turret',
  'orb_caster',
  'spike_star',
  'dodeca_guard',
  'obelisk_colossus',
  'torus_weaver',
  'chrono_sentinel',
];

const SHARD_SHAPES: readonly ShardShape[] = ['cube', 'wedge', 'slab', 'prism'];

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = Math.max(0, Math.min(1, t));
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) ?? '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function toFlatGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = source.index ? source.toNonIndexed() : source.clone();
  flat.computeVertexNormals();
  return flat;
}

function mergeFlatGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flatParts = parts.map((p) => {
    const f = p.index ? p.toNonIndexed() : p.clone();
    p.dispose();
    return f;
  });
  let totalVerts = 0;
  for (let i = 0; i < flatParts.length; i++) {
    totalVerts += (flatParts[i].getAttribute('position') as THREE.BufferAttribute).count;
  }
  const mergedPos = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (let i = 0; i < flatParts.length; i++) {
    const arr = (flatParts[i].getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
    mergedPos.set(arr, offset);
    offset += arr.length;
    flatParts[i].dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Monumental 4-sided faceted 3D Diamond (Losange 3D) mega-structure for Foucault Pendulum:
 * Elongated lethal blade below, beveled equatorial collar, tapered upper pyramid, and forged top shackle.
 */
function createPendulumDiamondGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const upper = new THREE.CylinderGeometry(0.02, 0.96, 1.38, 4);
  upper.rotateY(Math.PI / 4);
  upper.translate(0, 0.76, 0);
  parts.push(upper);

  const collar = new THREE.CylinderGeometry(1.06, 1.06, 0.24, 4);
  collar.rotateY(Math.PI / 4);
  collar.translate(0, 0.04, 0);
  parts.push(collar);

  const lower = new THREE.CylinderGeometry(0.96, 0.015, 1.88, 4);
  lower.rotateY(Math.PI / 4);
  lower.translate(0, -1.0, 0);
  parts.push(lower);

  const shackle = new THREE.BoxGeometry(0.38, 0.34, 0.22);
  shackle.translate(0, 1.52, 0);
  parts.push(shackle);

  return mergeFlatGeometries(parts);
}

/**
 * Monumental Obsidian Architectural Arch for Orthogonal Guillotine:
 * Grounded at y = 0, spans x in [-1, +1] so scaling X by z.radius frames the exact execution zone.
 */
function createGuillotineArchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  for (const side of [-1, 1]) {
    // Stepped obsidian pedestal base
    const base = new THREE.BoxGeometry(0.32, 0.24, 0.62);
    base.translate(side * 0.96, 0.12, 0);
    parts.push(base);

    const plinth = new THREE.BoxGeometry(0.26, 0.18, 0.52);
    plinth.translate(side * 0.96, 0.33, 0);
    parts.push(plinth);

    // Tall monumental column
    const col = new THREE.BoxGeometry(0.20, 2.18, 0.38);
    col.translate(side * 0.96, 1.48, 0);
    parts.push(col);

    // Inner grooved guide rail for the descending blade
    const rail = new THREE.BoxGeometry(0.06, 2.08, 0.14);
    rail.translate(side * 0.84, 1.42, 0);
    parts.push(rail);

    // Column capital cap
    const cap = new THREE.BoxGeometry(0.30, 0.16, 0.48);
    cap.translate(side * 0.96, 2.48, 0);
    parts.push(cap);
  }

  // Massive cantilevered obsidian lintel beam
  const lintel = new THREE.BoxGeometry(2.44, 0.32, 0.54);
  lintel.translate(0, 2.66, 0);
  parts.push(lintel);

  // Stepped architectural pediment & central diamond keystone
  const pediment = new THREE.BoxGeometry(1.36, 0.22, 0.42);
  pediment.translate(0, 2.91, 0);
  parts.push(pediment);

  const keystone = new THREE.CylinderGeometry(0.14, 0.34, 0.28, 4);
  keystone.rotateY(Math.PI / 4);
  keystone.translate(0, 3.14, 0);
  parts.push(keystone);

  return mergeFlatGeometries(parts);
}

/**
 * Heavy Beveled Asymmetric Guillotine Cleaver Blade:
 * Spans x in [-0.82, +0.82] with a sharp diagonal edge and heavy weighted upper counterweight beam.
 */
function createGuillotineCleaverGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.82, 0.46);
  bladeShape.lineTo(0.82, 0.46);
  bladeShape.lineTo(0.82, -0.14);
  bladeShape.lineTo(-0.82, -0.62);
  bladeShape.closePath();

  const blade = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 1,
  });
  blade.translate(0, 0, -0.04);
  parts.push(blade);

  // Thick upper counterweight crossbar
  const spine = new THREE.BoxGeometry(1.68, 0.18, 0.22);
  spine.translate(0, 0.52, 0);
  parts.push(spine);

  return mergeFlatGeometries(parts);
}

/**
 * Progressive architectural 3D Tesla Pylon turret geometry (Tiers 1 -> 5):
 * Base sits flush at y = 0; each rank grows taller, wider, and adds Tesla coils, fins & crown prongs.
 */
function createTeslaPylonGeometry(tier: 1 | 2 | 3 | 4 | 5): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const sides = tier >= 3 ? 8 : 6;
  const baseR = 0.72 + (tier - 1) * 0.14;
  const spireH = 2.02 + (tier - 1) * 0.42;

  // Lower foundation plinth
  const plinthH = 0.34 + (tier - 1) * 0.05;
  const plinth = new THREE.CylinderGeometry(baseR * 0.92, baseR * 1.08, plinthH, sides);
  plinth.translate(0, plinthH * 0.5, 0);
  parts.push(plinth);

  // Secondary stepped pedestal from Tier 3+
  if (tier >= 3) {
    const stepH = 0.32;
    const step = new THREE.CylinderGeometry(baseR * 0.7, baseR * 0.86, stepH, sides);
    step.translate(0, plinthH + stepH * 0.5, 0);
    parts.push(step);
  }

  // Central tapered architectural spire
  const spireTopR = 0.24 + (tier - 1) * 0.035;
  const spireBotR = 0.52 + (tier - 1) * 0.08;
  const spire = new THREE.CylinderGeometry(spireTopR, spireBotR, spireH, sides);
  spire.translate(0, spireH * 0.5, 0);
  parts.push(spire);

  // Stacked Tesla induction coil rings (Tier 2: 1 coil, Tier 3: 2, Tier 4: 3, Tier 5: 4)
  const coilCount = tier - 1;
  for (let c = 0; c < coilCount; c++) {
    const frac = 0.42 + (c / Math.max(1, coilCount)) * 0.44;
    const cy = spireH * frac;
    const coilR = (0.56 + (tier - 1) * 0.07) * (1.06 - c * 0.08);
    const coil = new THREE.TorusGeometry(coilR, 0.085 + tier * 0.008, 5, sides);
    coil.rotateX(Math.PI / 2);
    coil.translate(0, cy, 0);
    parts.push(coil);
  }

  // Radiating vertical armored stabilizer fins (Tier 3: 3 fins, Tier 4: 4 fins, Tier 5: 6 fins)
  const finCount = tier === 3 ? 3 : tier === 4 ? 4 : tier === 5 ? 6 : 0;
  for (let f = 0; f < finCount; f++) {
    const ang = (f / finCount) * Math.PI * 2;
    const finH = spireH * 0.58;
    const fin = new THREE.BoxGeometry(0.14, finH, 0.44 + tier * 0.04);
    fin.translate(0, finH * 0.5 + 0.16, baseR * 0.72);
    fin.rotateY(ang);
    parts.push(fin);
  }

  // Top collector emitter collar & upward Tesla crown prongs (Tier 2+ collar, Tier 4+ prongs)
  if (tier >= 2) {
    const collar = new THREE.CylinderGeometry(spireTopR * 1.45, spireTopR * 1.15, 0.24, sides);
    collar.translate(0, spireH - 0.08, 0);
    parts.push(collar);
  }
  const prongCount = tier === 4 ? 4 : tier === 5 ? 6 : 0;
  for (let p = 0; p < prongCount; p++) {
    const ang = (p / prongCount) * Math.PI * 2 + Math.PI / prongCount;
    const prongH = 0.62 + (tier - 4) * 0.18;
    const prong = new THREE.ConeGeometry(0.095, prongH, 4);
    prong.rotateX(0.32);
    prong.translate(0, spireH + prongH * 0.34, spireTopR * 1.55);
    prong.rotateY(ang);
    parts.push(prong);
  }

  return mergeFlatGeometries(parts);
}

/**
 * Subdivided 3D twin-sheet V-curtain standing vertically along local +Z (z in [-0.5, +0.5], y in [0, 1])
 * so the volumetric god-ray light stream rises directly out of the sinuous Whip Fracture ground crack.
 */
function createWhipLightCurtainGeometry(): THREE.BufferGeometry {
  const lenSegs = 72;
  const hSegs = 4;
  const positions: number[] = [];
  const uvs: number[] = [];

  // Narrow crisp V-tilt so scaling by scarW never splays panels meters apart
  const tilts = [-0.032, 0.032];
  for (let s = 0; s < tilts.length; s++) {
    const tilt = tilts[s];
    for (let iz = 0; iz < lenSegs; iz++) {
      const u0 = iz / lenSegs;
      const u1 = (iz + 1) / lenSegs;
      const z0 = u0 - 0.5;
      const z1 = u1 - 0.5;
      for (let iy = 0; iy < hSegs; iy++) {
        const v0 = iy / hSegs;
        const v1 = (iy + 1) / hSegs;
        const x0 = tilt * v0;
        const x1 = tilt * v1;

        // Two triangles per quad
        positions.push(
          x0, v0, z0,
          x0, v0, z1,
          x1, v1, z1,
          x0, v0, z0,
          x1, v1, z1,
          x1, v1, z0
        );
        uvs.push(
          u0, v0,
          u1, v0,
          u1, v1,
          u0, v0,
          u1, v1,
          u0, v1
        );
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createMerkabaStarGeometry(radius: number): THREE.BufferGeometry {
  const raw1 = new THREE.TetrahedronGeometry(radius, 0);
  const raw2 = new THREE.TetrahedronGeometry(radius, 0);
  const t1 = raw1.index ? raw1.toNonIndexed() : raw1;
  const t2 = raw2.index ? raw2.toNonIndexed() : raw2;
  t2.rotateX(Math.PI);
  t2.rotateY(Math.PI * 0.333333);

  const p1 = t1.getAttribute('position') as THREE.BufferAttribute;
  const p2 = t2.getAttribute('position') as THREE.BufferAttribute;
  const merged = new Float32Array((p1.count + p2.count) * 3);
  merged.set(p1.array as Float32Array, 0);
  merged.set(p2.array as Float32Array, p1.count * 3);

  t1.dispose();
  t2.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(merged, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Architectural twin-pyramid hourglass sentinel (chrono_sentinel) with crisp hexagonal facets.
 */
function createHourglassGeometry(): THREE.BufferGeometry {
  const rawTop = new THREE.CylinderGeometry(0.84, 0.22, 1.02, 6);
  const top = rawTop.index ? rawTop.toNonIndexed() : rawTop;
  top.translate(0, 0.51, 0);
  const rawBot = new THREE.CylinderGeometry(0.22, 0.84, 1.02, 6);
  const bot = rawBot.index ? rawBot.toNonIndexed() : rawBot;
  bot.translate(0, -0.51, 0);

  const p1 = top.getAttribute('position') as THREE.BufferAttribute;
  const p2 = bot.getAttribute('position') as THREE.BufferAttribute;
  const merged = new Float32Array((p1.count + p2.count) * 3);
  merged.set(p1.array as Float32Array, 0);
  merged.set(p2.array as Float32Array, p1.count * 3);
  top.dispose();
  bot.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(merged, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 6-sided faceted elongated crystal gem shaped like a spear/lance pointing along +Z.
 */
function createHexGemLanceGeometry(): THREE.BufferGeometry {
  const tipZ = 1.08;
  const girdleZ = 0.2;
  const tailZ = -0.82;
  const radius = 0.21;
  const sides = 6;

  const verts: number[] = [];
  const ring: Array<[number, number]> = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    ring.push([Math.cos(a) * radius, Math.sin(a) * radius * 0.88]);
  }

  for (let i = 0; i < sides; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % sides];
    // Outward-facing CCW winding so normals point cleanly outward (not inside-out!)
    verts.push(0, 0, tipZ, x0, y0, girdleZ, x1, y1, girdleZ);
    verts.push(0, 0, tailZ, x1, y1, girdleZ, x0, y0, girdleZ);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

function createFamiliarDroneGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Central tall diamond sentinel core
  const rawCore = new THREE.OctahedronGeometry(0.46, 0);
  const core = rawCore.index ? rawCore.toNonIndexed() : rawCore;
  core.scale(0.68, 1.48, 0.72);
  parts.push(core);

  // Twin swept-back architectural wing fins (gives a clear drone silhouette vs Satellites)
  for (const side of [-1, 1]) {
    const rawWing = new THREE.BoxGeometry(0.14, 0.72, 0.42);
    const wing = rawWing.index ? rawWing.toNonIndexed() : rawWing;
    wing.rotateZ(side * 0.28);
    wing.rotateY(side * 0.22);
    wing.translate(side * 0.56, 0.04, -0.14);
    parts.push(wing);
  }

  // Dorsal halo crest
  const rawCrest = new THREE.ConeGeometry(0.22, 0.44, 4);
  const crest = rawCrest.index ? rawCrest.toNonIndexed() : rawCrest;
  crest.translate(0, 0.72, 0);
  parts.push(crest);

  let totalVerts = 0;
  for (const p of parts) totalVerts += p.attributes.position.count;
  const merged = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const p of parts) {
    merged.set(p.attributes.position.array as Float32Array, offset);
    offset += p.attributes.position.count * 3;
    p.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(merged, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted 3D faceted crystalline energy-shield barrier (90° arc in XZ, +Z leading prow)
 * featuring a tall beveled vertical shield wall, 5 stepped armor chevron plates,
 * a raised central diamond crest, and razor-tapered outer wing tips.
 */
function createCrescentBladeGeometry(): THREE.BufferGeometry {
  const segs = 12; // Crisp architectural facets instead of soft smooth curve
  const positions: number[] = [];

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  const outerMid: THREE.Vector3[] = [];
  const innerTop: THREE.Vector3[] = [];
  const innerBot: THREE.Vector3[] = [];
  const crestTop: THREE.Vector3[] = [];
  const crestBot: THREE.Vector3[] = [];

  const halfSpan = Math.PI * 0.25; // Exact 90° (1/4 circle)
  const rMidBase = 1.24;
  const zOffset = 1.12;

  for (let i = 0; i <= segs; i++) {
    const u = (i / segs) * 2 - 1; // -1 -> +1 across the 90° arc
    const ang = u * halfSpan;
    const sinA = Math.sin(ang);
    const cosA = Math.cos(ang);

    // Stepped battlement / faceted armor height profile (tall sculpted center + wing steps)
    const endTaper = Math.pow(Math.max(0, 1 - u * u), 0.58);
    const absU = Math.abs(u);
    const stepBoost = absU < 0.28 ? 1.22 : absU < 0.65 ? 1.0 : 0.78;
    const wallTopH = (0.34 * endTaper * stepBoost) + 0.03;
    const wallBotH = -(0.22 * endTaper * stepBoost) - 0.02;

    // Sharp beveled prow extending forward (+radial) with stepped thickness
    const prowThick = (0.20 * endTaper * stepBoost) + 0.025;
    const innerThick = (0.12 * endTaper) + 0.015;
    const rProw = rMidBase + prowThick;
    const rCrest = rMidBase + prowThick * 0.25;
    const rIn = rMidBase - innerThick;

    outerMid.push(new THREE.Vector3(sinA * rProw, 0.06 * endTaper, cosA * rProw - zOffset));
    crestTop.push(new THREE.Vector3(sinA * rCrest, wallTopH, cosA * rCrest - zOffset));
    crestBot.push(new THREE.Vector3(sinA * rCrest, wallBotH, cosA * rCrest - zOffset));
    innerTop.push(new THREE.Vector3(sinA * rIn, wallTopH * 0.72, cosA * rIn - zOffset));
    innerBot.push(new THREE.Vector3(sinA * rIn, wallBotH * 0.72, cosA * rIn - zOffset));
  }

  for (let i = 0; i < segs; i++) {
    // Upper front beveled prow face (catches key light + Fresnel brightly)
    pushTri(outerMid[i], outerMid[i + 1], crestTop[i + 1]);
    pushTri(outerMid[i], crestTop[i + 1], crestTop[i]);
    // Lower front beveled prow face (angled into shadow for strong 3D depth)
    pushTri(outerMid[i], crestBot[i], crestBot[i + 1]);
    pushTri(outerMid[i], crestBot[i + 1], outerMid[i + 1]);
    // Top beveled armor lip
    pushTri(crestTop[i], crestTop[i + 1], innerTop[i + 1]);
    pushTri(crestTop[i], innerTop[i + 1], innerTop[i]);
    // Bottom beveled armor lip
    pushTri(crestBot[i], innerBot[i], innerBot[i + 1]);
    pushTri(crestBot[i], innerBot[i + 1], crestBot[i + 1]);
    // Inner concave shield back wall
    pushTri(innerTop[i], innerTop[i + 1], innerBot[i + 1]);
    pushTri(innerTop[i], innerBot[i + 1], innerBot[i]);
  }

  // Watertight faceted end caps at both wing tips
  pushTri(outerMid[0], crestTop[0], innerTop[0]);
  pushTri(outerMid[0], innerTop[0], innerBot[0]);
  pushTri(outerMid[0], innerBot[0], crestBot[0]);
  pushTri(outerMid[segs], innerTop[segs], crestTop[segs]);
  pushTri(outerMid[segs], innerBot[segs], innerTop[segs]);
  pushTri(outerMid[segs], crestBot[segs], innerBot[segs]);

  const baseGeo = new THREE.BufferGeometry();
  baseGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  baseGeo.computeVertexNormals();

  // Add 5 sculpted vertical crystalline chevron ribs + raised central diamond prism core!
  const parts: THREE.BufferGeometry[] = [baseGeo];
  const ribAngles = [-0.52, -0.26, 0, 0.26, 0.52];
  for (let r = 0; r < ribAngles.length; r++) {
    const a = ribAngles[r];
    const isCenter = r === 2;
    const ribH = isCenter ? 0.62 : r === 1 || r === 3 ? 0.46 : 0.34;
    const ribW = isCenter ? 0.16 : 0.095;
    const ribD = isCenter ? 0.24 : 0.16;
    const rib = isCenter
      ? new THREE.OctahedronGeometry(0.24, 0)
      : new THREE.BoxGeometry(ribW, ribH, ribD);
    if (isCenter) {
      rib.scale(0.85, 1.45, 0.72);
    }
    rib.rotateY(a);
    const rad = rMidBase + (isCenter ? 0.16 : 0.11);
    rib.translate(Math.sin(a) * rad, isCenter ? 0.08 : 0.05, Math.cos(a) * rad - zOffset);
    parts.push(rib);
  }

  return mergeFlatGeometries(parts);
}

/**
 * True 3D double-beveled faceted 5-pointed crystal shuriken with raised central apex ridges
 * tapering razor-sharp to every star tip (replaces flat 2D extruded pancake).
 */
function createStarGeometry(outerR = 0.82, innerR = 0.34, halfHeight = 0.24): THREE.BufferGeometry {
  const positions: number[] = [];
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  const topApex = new THREE.Vector3(0, halfHeight, 0);
  const botApex = new THREE.Vector3(0, -halfHeight, 0);
  const ring: THREE.Vector3[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 5;
    ring.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }
  for (let i = 0; i < 10; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % 10];
    pushTri(topApex, p1, p0);
    pushTri(botApex, p0, p1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Faceted 8-tooth geometric sawblade disc with beveled blade teeth & raised octagonal central hub.
 */
/**
 * Sleek, watertight 3D beveled architectural throwing Disc (16-sided razor-edged chakram).
 * Single closed manifold with crisp bevel facets so the ink outline stays razor-clean with zero artifacts.
 */
function createSawDiscGeometry(): THREE.BufferGeometry {
  const segs = 16;
  const rOut = 0.92;
  const rMid = 0.66;
  const yMid = 0.11;
  const yCenter = 0.145;

  const positions: number[] = [];
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  const topCenter = new THREE.Vector3(0, yCenter, 0);
  const botCenter = new THREE.Vector3(0, -yCenter, 0);
  const outer: THREE.Vector3[] = [];
  const topMid: THREE.Vector3[] = [];
  const botMid: THREE.Vector3[] = [];

  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    outer.push(new THREE.Vector3(ca * rOut, 0, sa * rOut));
    topMid.push(new THREE.Vector3(ca * rMid, yMid, sa * rMid));
    botMid.push(new THREE.Vector3(ca * rMid, -yMid, sa * rMid));
  }

  for (let i = 0; i < segs; i++) {
    const next = (i + 1) % segs;
    // Top outer razor bevel (+Y outward)
    pushTri(outer[i], topMid[i], outer[next]);
    pushTri(topMid[i], topMid[next], outer[next]);
    // Top central face (+Y outward)
    pushTri(topMid[i], topCenter, topMid[next]);

    // Bottom outer razor bevel (-Y outward)
    pushTri(outer[i], outer[next], botMid[i]);
    pushTri(botMid[i], outer[next], botMid[next]);
    // Bottom central face (-Y outward)
    pushTri(botMid[i], botMid[next], botCenter);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Iconic towering brutalist Monolith slab (tall 1:3:6 architectural stele with stepped plinth,
 * flush flank ribs, and chiseled crown bevel — never a squat cube).
 */
function createSteppedMortarGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Grounded stepped plinth base
  const plinth = new THREE.BoxGeometry(1.26, 0.28, 0.70);
  plinth.translate(0, -1.48, 0);
  parts.push(plinth);
  // Tall rectangular monolith shaft
  const shaft = new THREE.BoxGeometry(1.06, 2.86, 0.50);
  shaft.translate(0, 0.05, 0);
  parts.push(shaft);
  // Recessed central spine plate (adds bold silhouette depth in isometric view)
  const coreFace = new THREE.BoxGeometry(0.64, 2.52, 0.58);
  coreFace.translate(0, 0.04, 0);
  parts.push(coreFace);
  // Two crisp vertical flank bevel ribs
  for (const sx of [-0.54, 0.54]) {
    const flank = new THREE.BoxGeometry(0.11, 2.62, 0.42);
    flank.translate(sx, 0.02, 0);
    parts.push(flank);
  }
  // Chiseled two-tier monolith crown cap
  const crownBase = new THREE.BoxGeometry(0.92, 0.22, 0.42);
  crownBase.translate(0, 1.56, 0);
  parts.push(crownBase);
  const crownApex = new THREE.BoxGeometry(0.72, 0.14, 0.30);
  crownApex.translate(0, 1.72, 0);
  parts.push(crownApex);
  return mergeFlatGeometries(parts);
}

function createTesseractMineGeometry(): THREE.BufferGeometry {
  // Crisp tactical hypercube silhouette: outer frame shell + angled inner core prism
  const parts: THREE.BufferGeometry[] = [];
  const bar = 0.11;
  const span = 0.72;
  const half = span * 0.5 - bar * 0.5;
  // 12 crisp outer hypercube frame struts
  for (const sy of [-half, half]) {
    for (const sz of [-half, half]) {
      const gx = new THREE.BoxGeometry(span, bar, bar);
      gx.translate(0, sy, sz);
      parts.push(gx);
    }
    for (const sx of [-half, half]) {
      const gz = new THREE.BoxGeometry(bar, bar, span);
      gz.translate(sx, sy, 0);
      parts.push(gz);
    }
  }
  for (const sx of [-half, half]) {
    for (const sz of [-half, half]) {
      const gy = new THREE.BoxGeometry(bar, span, bar);
      gy.translate(sx, 0, sz);
      parts.push(gy);
    }
  }
  const core = new THREE.OctahedronGeometry(0.24, 0);
  parts.push(core);
  return mergeFlatGeometries(parts);
}

const weaponChromaticUniforms = {
  uTime: { value: 0 },
  uEnergyColor: { value: new THREE.Color(0xffffff) },
  uHasTint: { value: 0 },
};

function injectChromaticRefraction(mat: THREE.MeshToonMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = weaponChromaticUniforms.uTime;
    shader.uniforms.uEnergyColor = weaponChromaticUniforms.uEnergyColor;
    shader.uniforms.uHasTint = weaponChromaticUniforms.uHasTint;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `
      #include <common>
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      #include <dithering_fragment>
      vec3 viewDir = normalize(vViewPosition);
      // In Three.js vViewPosition points surface -> camera; dot with vNormal directly (no minus sign!)
      float NdotV = clamp(abs(dot(normalize(vNormal), viewDir)), 0.0, 1.0);
      float fresnel = pow(1.0 - NdotV, 2.2);

      // Rainbow spectral dispersion (mode normal arc-en-ciel multicolore):
      vec3 rainbow = 0.5 + 0.5 * cos(6.28318 * (fresnel * 1.8 + uTime * 0.4 + vec3(0.0, 0.33, 0.67)));

      // Palette harmonique adaptée si une couleur d'énergie est choisie:
      vec3 harmonicPalette = mix(uEnergyColor, vec3(1.0), fresnel * 0.55);
      vec3 chosenRefract = mix(rainbow, harmonicPalette, uHasTint);

      // Franges et éclats prismatiques vifs uniquement le long des arêtes:
      gl_FragColor.rgb += chosenRefract * fresnel * 0.58;
      `
    );
  };
}

function createInvertedHullGeometry(
  source: THREE.BufferGeometry,
  thickness: number
): THREE.BufferGeometry {
  const hull = source.clone();
  const posAttr = hull.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = hull.getAttribute('normal') as THREE.BufferAttribute;

  const accum = new Map<string, THREE.Vector3>();
  const keyFor = (i: number) =>
    `${Math.round(posAttr.getX(i) * 1000)}_${Math.round(posAttr.getY(i) * 1000)}_${Math.round(posAttr.getZ(i) * 1000)}`;

  for (let i = 0; i < posAttr.count; i++) {
    const key = keyFor(i);
    let sum = accum.get(key);
    if (!sum) {
      sum = new THREE.Vector3();
      accum.set(key, sum);
    }
    sum.x += normAttr.getX(i);
    sum.y += normAttr.getY(i);
    sum.z += normAttr.getZ(i);
  }

  accum.forEach((v) => {
    if (v.lengthSq() > 0.000001) v.normalize();
    else v.set(0, 1, 0);
  });

  for (let i = 0; i < posAttr.count; i++) {
    const avg = accum.get(keyFor(i))!;
    posAttr.setXYZ(
      i,
      posAttr.getX(i) + avg.x * thickness,
      posAttr.getY(i) + avg.y * thickness,
      posAttr.getZ(i) + avg.z * thickness
    );
  }
  posAttr.needsUpdate = true;
  return hull;
}

/**
 * Brutalist Magic Geometry architectural cluster of flat-shaded faceted crystal obelisks & fractured plinth wedges.
 * Uses strictly outward CCW triangle winding + closed bases so createInvertedHullGeometry produces crisp #0E0E10 ink outlines.
 * Pivoted flush at y = 0 with uv.y ∈ [0, 1] from fractured stone base to razor bevel tip.
 */
function createTrailWakeCrystalsGeometry(): THREE.BufferGeometry {
  // 3 staggered thin vertical shimmer veils rising gently from the fractured ground seams
  const ribbons: Array<{
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    h: number;
  }> = [
    { x0: -0.14, z0: -0.78, x1: 0.16, z1: 0.82, h: 1.15 },
    { x0: -0.46, z0: -0.22, x1: 0.24, z1: 0.48, h: 0.86 },
    { x0: 0.42, z0: -0.52, x1: -0.18, z1: 0.34, h: 0.78 },
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const segX = 4;
  const segY = 5;

  for (let r = 0; r < ribbons.length; r++) {
    const rb = ribbons[r];
    for (let ix = 0; ix < segX; ix++) {
      const u0 = ix / segX;
      const u1 = (ix + 1) / segX;
      const px0 = rb.x0 + (rb.x1 - rb.x0) * u0;
      const pz0 = rb.z0 + (rb.z1 - rb.z0) * u0;
      const px1 = rb.x0 + (rb.x1 - rb.x0) * u1;
      const pz1 = rb.z0 + (rb.z1 - rb.z0) * u1;
      for (let iy = 0; iy < segY; iy++) {
        const v0 = iy / segY;
        const v1 = (iy + 1) / segY;
        const y0 = v0 * rb.h;
        const y1 = v1 * rb.h;
        positions.push(
          px0, y0, pz0,
          px1, y0, pz1,
          px1, y1, pz1,
          px0, y0, pz0,
          px1, y1, pz1,
          px0, y1, pz0
        );
        uvs.push(
          u0, v0,
          u1, v0,
          u1, v1,
          u0, v0,
          u1, v1,
          u0, v1
        );
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createToonGradientTexture(): THREE.DataTexture {
  const bands = new Uint8Array([74, 166, 255]);
  const tex = new THREE.DataTexture(bands, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createSlabFloorTexture(
  biome: ClayBiome,
  arenaId: SpawnArenaId = 'base'
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(biome.floorHex);
  if (arenaId === 'abyss') {
    base.setHex(0x232838);
  } else if (arenaId === 'fog_desert') {
    base.lerp(new THREE.Color(0xe5dfd1), 0.35);
  } else if (arenaId === 'colossal_island') {
    base.lerp(new THREE.Color(0xd7dad8), 0.25);
  }
  const darker = base.clone().multiplyScalar(arenaId === 'abyss' ? 0.84 : 0.935);
  const deepSeam = base.clone().multiplyScalar(arenaId === 'abyss' ? 0.62 : 0.84);
  const lighter = base.clone().lerp(new THREE.Color(0xffffff), arenaId === 'abyss' ? 0.16 : 0.22);
  const line = new THREE.Color(biome.gridHex);
  if (arenaId === 'abyss') {
    line.setHex(0x495370);
  }

  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  const step = size / 4;

  // Brutalist sculpted architectural slabs with subtle ashlar tonal shift + chamfered bevels
  for (let gz = 0; gz < 4; gz++) {
    const rowOffset = gz % 2 === 1 ? step * 0.5 : 0;
    for (let gx = -1; gx < 5; gx++) {
      const sx = gx * step + rowOffset;
      const sy = gz * step;
      const toneShift = ((gx * 7 + gz * 13) & 3);
      if (toneShift === 0) {
        ctx.fillStyle = `#${darker.getHexString()}`;
        ctx.fillRect(sx, sy, step, step);
      } else if (toneShift === 2) {
        ctx.fillStyle = `rgba(255,255,255,0.065)`;
        ctx.fillRect(sx, sy, step, step);
      }

      // Recessed top-left bevel shadow & bottom-right stone edge highlight
      ctx.strokeStyle = `rgba(0,0,0,0.08)`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx + 2, sy + step - 2);
      ctx.lineTo(sx + 2, sy + 2);
      ctx.lineTo(sx + step - 2, sy + 2);
      ctx.stroke();

      ctx.strokeStyle = `#${lighter.getHexString()}`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx + 4, sy + step - 3);
      ctx.lineTo(sx + step - 3, sy + step - 3);
      ctx.lineTo(sx + step - 3, sy + 4);
      ctx.stroke();

      // Subtle inner architectural hairline inset
      ctx.strokeStyle = `rgba(0,0,0,0.045)`;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx + 18, sy + 18, step - 36, step - 36);
    }
  }

  // Fine stone & travertine mineral grain + subtle horizontal weathering striations
  for (let i = 0; i < 6500; i++) {
    const x = (i * 173 + (i % 19) * 31) % size;
    const y = (i * 293 + (i % 13) * 47) % size;
    const w = i % 9 === 0 ? 5 : 2;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.032)' : 'rgba(255,255,255,0.045)';
    ctx.fillRect(x, y, w, 2);
  }

  // Style-specific incised neutral architectural geometry (zero blue dots)
  ctx.strokeStyle = `rgba(${Math.round(line.r * 255)}, ${Math.round(line.g * 255)}, ${Math.round(line.b * 255)}, 0.42)`;
  if (biome.floorStyle === 'circuit_matrix') {
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      const c = i * step + step * 0.5;
      ctx.beginPath();
      ctx.moveTo(c, 0);
      ctx.lineTo(c, size);
      ctx.moveTo(0, c);
      ctx.lineTo(size, c);
      ctx.stroke();
    }
  } else if (biome.floorStyle === 'hex_mosaic') {
    ctx.lineWidth = 2.5;
    for (let gx = 0; gx < 4; gx++) {
      for (let gz = 0; gz < 4; gz++) {
        const cx = gx * step + step * 0.5;
        const cy = gz * step + step * 0.5;
        const r = step * 0.36;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
  } else if (biome.floorStyle === 'strata_plates') {
    ctx.lineWidth = 2.2;
    for (let i = 1; i < 16; i++) {
      const p = i * (size / 16);
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  } else if (biome.floorStyle === 'concentric_rings') {
    ctx.lineWidth = 2.4;
    const cx = size * 0.5;
    const cy = size * 0.5;
    for (const r of [110, 220, 340, 460]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Primary deep ashlar stone joints
  ctx.strokeStyle = `#${deepSeam.getHexString()}`;
  ctx.lineWidth = 4;
  for (let gz = 0; gz <= 4; gz++) {
    const py = gz * step;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(size, py);
    ctx.stroke();

    if (gz < 4) {
      const rowOffset = gz % 2 === 1 ? step * 0.5 : 0;
      for (let gx = 0; gx <= 4; gx++) {
        const px = (gx * step + rowOffset) % size;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, py + step);
        ctx.stroke();
      }
    }
  }

  // Fine neutral intersection hairlines (subtle monochrome architectural marks)
  ctx.strokeStyle = `#${line.getHexString()}`;
  ctx.lineWidth = 2;
  for (let gz = 0; gz < 4; gz++) {
    const rowOffset = gz % 2 === 1 ? step * 0.5 : 0;
    for (let gx = 0; gx < 4; gx++) {
      const cx = (gx * step + rowOffset + step * 0.5) % size;
      const cy = gz * step + step * 0.5;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy);
      ctx.lineTo(cx + 8, cy);
      ctx.moveTo(cx, cy - 8);
      ctx.lineTo(cx, cy + 8);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(10, 10, 14, 0.34)';
  ctx.beginPath();
  ctx.arc(32, 32, 26, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHollowShadowRingTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = 'rgba(14, 14, 16, 0.28)';
  ctx.lineWidth = 7;
  ctx.strokeRect(12, 12, 40, 40);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface FloorHoleUniforms {
  uHolesEnabled: { value: number };
  uHoleOffset: { value: THREE.Vector2 };
  uHoleTime: { value: number };
  uFloorDetail: { value: number };
  uGlitchIntensity: { value: number };
}

function attachGroundBiomeShader(
  mat: THREE.MeshLambertMaterial | THREE.MeshToonMaterial,
  holeUniforms?: FloorHoleUniforms
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAbyssMode = abyssLightUniforms.uAbyssMode;
    shader.uniforms.uAbyssLightCount = abyssLightUniforms.uAbyssLightCount;
    shader.uniforms.uAbyssLights = abyssLightUniforms.uAbyssLights;
    shader.uniforms.uAbyssLightColors = abyssLightUniforms.uAbyssLightColors;
    if (holeUniforms) {
      shader.uniforms.uHolesEnabled = holeUniforms.uHolesEnabled;
      shader.uniforms.uHoleOffset = holeUniforms.uHoleOffset;
      shader.uniforms.uHoleTime = holeUniforms.uHoleTime;
      shader.uniforms.uFloorDetail = holeUniforms.uFloorDetail;
      shader.uniforms.uGlitchIntensity = holeUniforms.uGlitchIntensity;
    }

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBiomeWorldPos;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 biomeWp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            biomeWp = instanceMatrix * biomeWp;
          #endif
          biomeWp = modelMatrix * biomeWp;
          vBiomeWorldPos = biomeWp.xyz;
        }`
      );

    const holeUniformDecl = holeUniforms
      ? `
uniform float uHolesEnabled;
uniform vec2 uHoleOffset;
uniform float uHoleTime;
uniform float uFloorDetail;
uniform float uGlitchIntensity;

float colossalHoleField(vec2 p, vec2 off) {
  vec2 q = p + off;
  vec2 warp = vec2(
    sin(q.y * 0.031 + q.x * 0.017) * 9.5 + cos(q.x * 0.023 - q.y * 0.039) * 6.2,
    cos(q.x * 0.029 - q.y * 0.019) * 9.5 + sin(q.y * 0.021 + q.x * 0.037) * 6.2
  );
  vec2 w = q + warp;
  float organic =
    sin(w.x * 0.043 + w.y * 0.019) * 0.34 +
    cos(w.x * 0.021 - w.y * 0.047) * 0.30 +
    sin(w.x * 0.056 - w.y * 0.041 + 1.3) * 0.19 +
    cos(w.x * 0.034 + w.y * 0.062 - 0.8) * 0.13 +
    sin(w.x * 0.082 + w.y * 0.051 + 2.1) * 0.06 -
    0.17;
  vec2 orgP = vec2(p.x + sin(p.y * 0.09) * 2.2, p.y + cos(p.x * 0.09) * 2.2);
  float originSafe = smoothstep(14.5, 27.0, length(orgP));
  return mix(-0.52, organic, originSafe);
}
`
      : '';

    const biomeFragFns = `
varying vec3 vBiomeWorldPos;
uniform float uAbyssMode;
uniform int uAbyssLightCount;
uniform vec4 uAbyssLights[16];
uniform vec3 uAbyssLightColors[16];
${holeUniformDecl}

float biomeHash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float biomeNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(biomeHash21(i), biomeHash21(i + vec2(1.0, 0.0)), u.x),
    mix(biomeHash21(i + vec2(0.0, 1.0)), biomeHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float biomeFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * biomeNoise2(p);
    p = p * 2.03 + vec2(17.1, 9.4);
    a *= 0.5;
  }
  return v;
}
`;

    const holeFragLogic = holeUniforms
      ? `
        if (uHolesEnabled > 0.5) {
          const float HOLE_TH = -0.02;
          vec2 p0 = vBiomeWorldPos.xz;
          float f0 = colossalHoleField(p0, uHoleOffset);
          float eps = 0.25;
          vec2 grad0 = vec2(
            colossalHoleField(p0 + vec2(eps, 0.0), uHoleOffset) - colossalHoleField(p0 - vec2(eps, 0.0), uHoleOffset),
            colossalHoleField(p0 + vec2(0.0, eps), uHoleOffset) - colossalHoleField(p0 - vec2(0.0, eps), uHoleOffset)
          ) / (2.0 * eps);
          float gLen0 = max(0.045, length(grad0));
          float sd0 = (f0 - HOLE_TH) / gLen0;

          if (sd0 <= 0.0) {
            // Crisp dark architectural ink outline along the solid rim of each carved hole
            float rimMask = 1.0 - smoothstep(0.06, 0.24, -sd0);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.045, 0.05, 0.07), rimMask * 0.92);
          } else if (uFloorDetail < 0.5) {
            // Fast surface cliff lip + void path for Very Low / Medium hardware
            float edgeLip = 1.0 - smoothstep(0.0, 0.45, sd0);
            gl_FragColor.rgb = mix(vec3(0.045, 0.055, 0.085), vec3(0.24, 0.26, 0.31), edgeLip * 0.72);
          } else {
            // Isometric 3D cliff extrusion raymarch down into the cut slab thickness!
            // Camera sits at (+42, +38, +42) -> ray going downward shifts XZ by (-42/38, -42/38) per meter of depth
            vec2 rayXZPerMeter = vec2(-1.10526, -1.10526);
            float slabDepth = 3.8;
            bool hitWall = false;
            float hitFrac = 1.0;
            vec2 hitP = p0;

            for (int stepIdx = 1; stepIdx <= 14; stepIdx++) {
              float frac = float(stepIdx) / 14.0;
              vec2 pStep = p0 + rayXZPerMeter * (frac * slabDepth);
              if (colossalHoleField(pStep, uHoleOffset) <= HOLE_TH) {
                // 4-step binary bisection for smooth stair-free 3D cliff depth
                float lo = float(stepIdx - 1) / 14.0;
                float hi = frac;
                for (int b = 0; b < 4; b++) {
                  float mid = 0.5 * (lo + hi);
                  if (colossalHoleField(p0 + rayXZPerMeter * (mid * slabDepth), uHoleOffset) <= HOLE_TH) {
                    hi = mid;
                  } else {
                    lo = mid;
                  }
                }
                hitWall = true;
                hitFrac = hi;
                hitP = p0 + rayXZPerMeter * (hi * slabDepth);
                break;
              }
            }

            if (hitWall) {
              vec2 wg = vec2(
                colossalHoleField(hitP + vec2(eps, 0.0), uHoleOffset) - colossalHoleField(hitP - vec2(eps, 0.0), uHoleOffset),
                colossalHoleField(hitP + vec2(0.0, eps), uHoleOffset) - colossalHoleField(hitP - vec2(0.0, eps), uHoleOffset)
              );
              vec2 wn = normalize(wg + vec2(0.0001));
              float sunDot = dot(wn, normalize(vec2(0.68, 0.73))) * 0.5 + 0.5;
              float strata = 0.92 + 0.08 * sin(hitFrac * 24.0);
              vec3 wallLight = vec3(0.56, 0.58, 0.62);
              vec3 wallDark = vec3(0.24, 0.26, 0.31);
              vec3 wallCol = mix(wallDark, wallLight, sunDot) * strata;
              // Darken wall progressively as it plunges into the chasm
              wallCol = mix(wallCol, vec3(0.06, 0.07, 0.11), pow(hitFrac, 1.35) * 0.78);
              // Crisp dark ink lip right at the top rim and bottom ledge
              float lip = 1.0 - smoothstep(0.04, 0.16, hitFrac);
              wallCol = mix(wallCol, vec3(0.04, 0.045, 0.06), lip * 0.55);
              gl_FragColor.rgb = wallCol;
            } else {
              // Deep dark chasm void beneath the cutout floor with subtle drifting dark mist
              float abyssMist = biomeFbm(p0 * 0.055 + vec2(uHoleTime * 0.04, -uHoleTime * 0.03));
              vec3 voidDeep = vec3(0.045, 0.055, 0.085);
              vec3 voidMist = vec3(0.11, 0.13, 0.18);
              gl_FragColor.rgb = mix(voidDeep, voidMist, smoothstep(0.32, 0.78, abyssMist) * 0.55);
            }
          }
        }
      `
      : '';

    const glitchFragLogic = holeUniforms
      ? `
        if (uGlitchIntensity > 0.01) {
          float gx = floor(vBiomeWorldPos.x * 1.45);
          float gz = floor(vBiomeWorldPos.z * 1.45);
          float gCell = biomeHash21(vec2(gx, gz) + floor(uHoleTime * 5.0));
          float scan = step(0.88 - uGlitchIntensity * 0.22, gCell);
          float stripe = step(0.84, sin(vBiomeWorldPos.z * 3.6 + uHoleTime * 13.0) * 0.5 + 0.5);
          float lumaG = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(lumaG), uGlitchIntensity * 0.52);
          vec3 glitchCol = gCell > 0.945 ? vec3(0.08, 0.92, 0.98) : (gCell > 0.905 ? vec3(0.95, 0.12, 0.58) : vec3(0.05, 0.06, 0.08));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, glitchCol, scan * (0.28 + stripe * 0.35) * uGlitchIntensity);
        }
      `
      : '';

    const floorDetailExpr = holeUniforms ? 'if (uFloorDetail > 0.5) {' : '{';

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${biomeFragFns}`)
      .replace(
        '#include <fog_fragment>',
        `
        {
          ${floorDetailExpr}
            float bn = biomeFbm(vBiomeWorldPos.xz * 0.026);
            float bpatch = smoothstep(0.25, 0.75, bn);
            gl_FragColor.rgb *= mix(0.84, 1.13, bpatch);
          }
          ${holeFragLogic}
          ${glitchFragLogic}
          if (uAbyssMode > 0.01) {
            vec3 abyssAccum = vec3(0.0);
            for (int li = 0; li < 16; li++) {
              if (li >= uAbyssLightCount) break;
              vec4 lData = uAbyssLights[li];
              vec2 ld = vBiomeWorldPos.xz - lData.xy;
              float distSq = dot(ld, ld);
              float radSq = lData.z * lData.z;
              if (distSq < radSq) {
                float normD = sqrt(distSq) / max(0.01, lData.z);
                float falloff = pow(1.0 - normD, 1.85) * lData.w;
                abyssAccum += uAbyssLightColors[li] * falloff;
              }
            }
            vec3 litFloor = gl_FragColor.rgb * (vec3(0.07, 0.085, 0.12) + abyssAccum * 6.5) + abyssAccum * 0.14;
            gl_FragColor.rgb = mix(gl_FragColor.rgb, litFloor, uAbyssMode);
          }
        }
        #include <fog_fragment>
        `
      );
  };
}

function attachFractureShader(
  mat: THREE.MeshToonMaterial,
  options: {
    instanced: boolean;
    bossFractureUniform?: { value: number };
    bossGlitchUniform?: { value: number };
    timeUniform: { value: number };
  }
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFractureTime = options.timeUniform;
    shader.uniforms.uAbyssMode = abyssLightUniforms.uAbyssMode;
    shader.uniforms.uAbyssLightCount = abyssLightUniforms.uAbyssLightCount;
    shader.uniforms.uAbyssLights = abyssLightUniforms.uAbyssLights;
    shader.uniforms.uAbyssLightColors = abyssLightUniforms.uAbyssLightColors;
    if (options.bossFractureUniform) {
      shader.uniforms.uBossFracture = options.bossFractureUniform;
    }
    if (options.bossGlitchUniform) {
      shader.uniforms.uBossGlitch = options.bossGlitchUniform;
    }

    const vertHeader = options.instanced
      ? `uniform float uFractureTime;\nattribute float aFracture;\nattribute float aGlitch;\nvarying float vFracture;\nvarying float vGlitch;\nvarying vec3 vFracturePos;\nvarying vec3 vAbyssWorldPos;\n`
      : `uniform float uFractureTime;\nuniform float uBossFracture;\n${options.bossGlitchUniform ? 'uniform float uBossGlitch;\n' : ''}varying float vFracture;\nvarying float vGlitch;\nvarying vec3 vFracturePos;\nvarying vec3 vAbyssWorldPos;\n`;

    const glitchExpr = options.instanced
      ? 'aGlitch'
      : options.bossGlitchUniform
        ? 'uBossGlitch'
        : '0.0';

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertHeader}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vFracture = ${options.instanced ? 'aFracture' : 'uBossFracture'};
  vGlitch = ${glitchExpr};
  vFracturePos = position;
  if (vGlitch > 0.5) {
    float gStep = floor(uFractureTime * 14.0);
    float sliceId = floor(position.y * 6.5 + fract(sin(gStep * 3.17) * 43758.5453) * 4.0);
    float sliceRand = fract(sin(sliceId * 19.7 + gStep * 13.3) * 43758.5453);
    float sliceRand2 = fract(sin(sliceId * 31.1 + gStep * 7.9) * 43758.5453);
    float activeSlice = step(0.32, sliceRand);
    float shiftAmt = (sliceRand - 0.5) * 0.72 * activeSlice;
    float shiftZ = (sliceRand2 - 0.5) * 0.42 * activeSlice;
    transformed.x += shiftAmt;
    transformed.z += shiftZ;
  }`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 abyssWp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            abyssWp = instanceMatrix * abyssWp;
          #endif
          abyssWp = modelMatrix * abyssWp;
          vAbyssWorldPos = abyssWp.xyz;
        }`
      );

    const fragFns = `
varying float vFracture;
varying float vGlitch;
varying vec3 vFracturePos;
varying vec3 vAbyssWorldPos;
uniform float uFractureTime;
uniform float uAbyssMode;
uniform int uAbyssLightCount;
uniform vec4 uAbyssLights[16];
uniform vec3 uAbyssLightColors[16];

float glitchHash(float n) {
  return fract(sin(n) * 43758.5453123);
}

float glassCutLine(vec3 p, vec3 n, float off, float width) {
  float d = abs(dot(p, normalize(n)) - off);
  return 1.0 - smoothstep(width * 0.35, width, d);
}

float glassCutRim(vec3 p, vec3 n, float off, float width) {
  float sd = dot(p, normalize(n)) - off;
  float edge = 1.0 - smoothstep(width, width + 0.032, abs(sd));
  return edge * step(0.0, sd);
}
`;

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragFns}`)
      .replace(
        '#include <fog_fragment>',
        `
        if (vGlitch > 0.5) {
          // Pure monochrome B&W glitch (ZERO colors): hard horizontal shifted slices + static blocks
          float tStep = floor(uFractureTime * 16.0);
          float rowBand = floor(vFracturePos.y * 12.0 + glitchHash(tStep * 2.3) * 5.0);
          float rowFine = floor(vFracturePos.y * 30.0 + glitchHash(tStep * 4.1) * 9.0);
          float bandSeed = glitchHash(rowBand * 17.1 + tStep * 11.3);
          float fineSeed = glitchHash(rowFine * 9.7 + tStep * 23.1);
          float sliceShift = (bandSeed - 0.5) * 5.2;
          float xCoord = (vFracturePos.x + vFracturePos.z * 0.75) + sliceShift;
          float blockFreq = mix(2.8, 11.0, bandSeed);
          float blockCell = glitchHash(floor(xCoord * blockFreq) * 13.7 + rowBand * 7.3 + tStep * 5.9);
          float barFlash = step(0.76, fineSeed);
          float bw = step(0.47, mix(blockCell, barFlash, 0.34));
          gl_FragColor.rgb = mix(vec3(0.02, 0.02, 0.024), vec3(0.98, 0.98, 0.985), bw);
        }

        if (vFracture > 0.14) {
          float dmg = clamp((vFracture - 0.14) / 0.86, 0.0, 1.0);
          float lw = mix(0.024, 0.072, dmg);
          float crack = 0.0;
          float rim = 0.0;

          if (dmg > 0.05) {
            vec3 n1 = vec3(0.78, 0.54, 0.31);
            crack = max(crack, glassCutLine(vFracturePos, n1, 0.04, lw));
            rim = max(rim, glassCutRim(vFracturePos, n1, 0.04, lw));
          }
          if (dmg > 0.22) {
            vec3 n2 = vec3(-0.62, 0.71, 0.33);
            crack = max(crack, glassCutLine(vFracturePos, n2, -0.11, lw * 0.96));
            rim = max(rim, glassCutRim(vFracturePos, n2, -0.11, lw * 0.96));
          }
          if (dmg > 0.38) {
            vec3 n3 = vec3(0.28, -0.84, 0.46);
            crack = max(crack, glassCutLine(vFracturePos, n3, 0.18, lw * 0.92));
            rim = max(rim, glassCutRim(vFracturePos, n3, 0.18, lw * 0.92));
          }
          if (dmg > 0.54) {
            vec3 n4 = vec3(-0.74, -0.22, 0.63);
            crack = max(crack, glassCutLine(vFracturePos, n4, -0.07, lw * 0.88));
            rim = max(rim, glassCutRim(vFracturePos, n4, -0.07, lw * 0.88));
          }
          if (dmg > 0.68) {
            vec3 n5 = vec3(0.42, 0.26, -0.87);
            crack = max(crack, glassCutLine(vFracturePos, n5, 0.16, lw * 0.82));
            rim = max(rim, glassCutRim(vFracturePos, n5, 0.16, lw * 0.82));
          }
          if (dmg > 0.80) {
            vec3 n6 = vec3(-0.35, 0.48, -0.80);
            crack = max(crack, glassCutLine(vFracturePos, n6, -0.22, lw * 0.78));
            vec3 n7 = vec3(0.88, -0.40, -0.25);
            crack = max(crack, glassCutLine(vFracturePos, n7, -0.14, lw * 0.76));
          }

          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb + vec3(0.24), rim * (1.0 - crack) * 0.55);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.03, 0.03, 0.04), crack * 0.97);
        }
        if (uAbyssMode > 0.01) {
          vec3 abyssAccum = vec3(0.0);
          for (int li = 0; li < 16; li++) {
            if (li >= uAbyssLightCount) break;
            vec4 lData = uAbyssLights[li];
            vec2 ld = vAbyssWorldPos.xz - lData.xy;
            float distSq = dot(ld, ld);
            float radSq = lData.z * lData.z;
            if (distSq < radSq) {
              float normD = sqrt(distSq) / max(0.01, lData.z);
              float falloff = pow(1.0 - normD, 1.7) * lData.w;
              abyssAccum += uAbyssLightColors[li] * falloff;
            }
          }
          // Pitch-dark Abyss body illumination driven ONLY by players, projectiles, and lasers
          vec3 abyssLit = gl_FragColor.rgb * (vec3(0.22, 0.25, 0.34) + abyssAccum * 8.2) + abyssAccum * 0.16;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, abyssLit, uAbyssMode);
        }
        #include <fog_fragment>
        `
      );
  };
}

function opticalSpectrum(t: number): string {
  return `
    vec3 spectrumColor(float u) {
      vec3 violet = vec3(0.45, 0.14, 0.98);
      vec3 blue   = vec3(0.08, 0.58, 1.00);
      vec3 cyan   = vec3(0.04, 0.96, 0.88);
      vec3 green  = vec3(0.42, 0.98, 0.32);
      vec3 yellow = vec3(1.00, 0.92, 0.14);
      vec3 orange = vec3(1.00, 0.44, 0.06);
      vec3 red    = vec3(0.98, 0.10, 0.22);
      float x = fract(u) * 7.0;
      vec3 c = mix(violet, blue, smoothstep(0.0, 1.0, x));
      c = mix(c, cyan,   smoothstep(1.0, 2.0, x));
      c = mix(c, green,  smoothstep(2.0, 3.0, x));
      c = mix(c, yellow, smoothstep(3.0, 4.0, x));
      c = mix(c, orange, smoothstep(4.0, 5.0, x));
      c = mix(c, red,    smoothstep(5.0, 6.0, x));
      c = mix(c, violet, smoothstep(6.0, 7.0, x));
      return c;
    }
    // Reference t: ${t}
  `;
}

function createPrismaticBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      ${opticalSpectrum(0)}

      void main() {
        float isEnemy = step(vColor.r, 0.55);
        float isEcho = step(vColor.b, 0.6) * (1.0 - isEnemy);
        // True rounded elliptical cap scaled to beam width/length ratio (vColor.g) so huge lasers never clip flat
        float capLen = clamp(vColor.g, 0.04, 0.24);
        float startT = clamp(vUv.y / capLen, 0.0, 1.0);
        float endT = clamp((1.0 - vUv.y) / capLen, 0.0, 1.0);
        float capCurve = min(
          sqrt(max(0.0, 1.0 - pow(1.0 - startT, 2.0))),
          sqrt(max(0.0, 1.0 - pow(1.0 - endT, 2.0)))
        );
        float tipTaper = smoothstep(0.0, capLen * 0.42, vUv.y) * smoothstep(1.0, 1.0 - capLen * 0.42, vUv.y);
        float halfW = mix(0.08, 1.0, capCurve);
        float across = abs(vUv.x - 0.5) * 2.0 / max(0.08, halfW);

        float wave = 0.88 + 0.12 * sin(vUv.y * 34.0 - uTime * 28.0);
        float radialGlow = exp(-across * across * 3.1) * smoothstep(1.12, 0.72, across);
        float hotSpine = exp(-across * across * 38.0);
        float alpha = radialGlow * tipTaper;

        float fringeU = clamp((vUv.x - 0.5) * 1.12 + 0.5 + sin(vUv.y * 14.0 - uTime * 8.0) * 0.03, 0.0, 1.0);
        vec3 whiteEdge = mix(vec3(0.88, 0.92, 0.98), vec3(1.0), exp(-across * across * 6.0));
        vec3 tintedEdge = uEnergyColor * 1.12;
        vec3 baseBeam = mix(whiteEdge, tintedEdge, uHasTint);
        float contrastCushion = exp(-across * across * 2.1) * 0.34;
        vec3 playerCol = mix(baseBeam * wave, vec3(0.07, 0.08, 0.13), contrastCushion * (1.0 - radialGlow));
        playerCol = mix(playerCol, vec3(1.0, 0.995, 0.99), clamp(hotSpine * 1.15, 0.0, 1.0));
        // Vivid multicolor prismatic refraction fringes positioned where radialGlow is still bright
        float fringeBand = smoothstep(0.08, 0.52, across) * (1.0 - hotSpine);
        playerCol = mix(playerCol, spectrumColor(fringeU), (1.0 - uHasTint) * 0.62 * fringeBand);

        // Crystal transparent blue Echo beam
        vec3 echoCol = mix(vec3(0.18, 0.70, 0.98) * wave, vec3(0.84, 0.96, 1.0), clamp(hotSpine * 1.25 + 0.18, 0.0, 1.0));
        playerCol = mix(playerCol, echoCol, isEcho);

        float eWave = 0.82 + 0.18 * sin(vUv.y * 44.0 - uTime * 46.0);
        float eHelix = 0.5 + 0.5 * sin(vUv.y * 28.0 + across * 7.0 - uTime * 36.0);
        float eCore = exp(-across * across * 13.5);
        float eBody = exp(-across * across * 3.0);
        float eDarkEdge = smoothstep(0.62, 0.96, across) * smoothstep(1.12, 0.92, across);
        vec3 eOuter = mix(vec3(0.68, 0.02, 0.12), vec3(1.0, 0.34, 0.06), clamp(eBody * 0.85 + eHelix * 0.25, 0.0, 1.0));
        vec3 enemyCol = mix(eOuter * eWave, vec3(1.0, 0.98, 0.95), clamp(eCore * 1.35, 0.0, 1.0));
        enemyCol = mix(enemyCol, vec3(0.14, 0.01, 0.04), eDarkEdge * 0.72);
        float eAlpha = clamp((eBody * 1.15 + eDarkEdge * 0.55) * tipTaper, 0.0, 1.0);

        vec3 col = mix(playerCol, enemyCol, isEnemy);
        float playerAlpha = clamp(alpha * mix(0.97, 0.64, isEcho), 0.0, 1.0);
        float finalAlpha = mix(playerAlpha, eAlpha, isEnemy);
        gl_FragColor = vec4(col, finalAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createLanceTrailMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      void main() {
        // vUv.y = 0 at front (behind gem), 1 at rear tail tip
        float along = 1.0 - vUv.y;
        float halfW = mix(0.12, 1.0, pow(along, 0.65));
        float across = abs(vUv.x - 0.5) * 2.0 / max(0.08, halfW);
        float ribbon = exp(-across * across * 4.5) * smoothstep(1.0, 0.25, across);
        float fade = pow(along, 1.7) * smoothstep(0.0, 0.08, vUv.y);
        float shimmer = 0.88 + 0.12 * sin(vUv.y * 18.0 - uTime * 22.0);
        vec3 baseCol = mix(vec3(0.92, 0.95, 1.0), uEnergyColor, uHasTint);
        vec3 col = mix(baseCol, vec3(1.0), exp(-across * across * 16.0) * 0.65) * shimmer;
        float alpha = clamp(ribbon * fade * 0.52, 0.0, 0.56);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createLuminousOrbMaterial(
  defaultOuterHex = 0xbae6fd,
  forcedTint = false
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(defaultOuterHex) },
      uHasTint: { value: forcedTint ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(instanceMatrix) * normal);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normal;
        #endif
        vNormal = normalize(normalMatrix * n);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      ${opticalSpectrum(0)}

      void main() {
        float ndotv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
        // Subtle animated energy wisp perturbation so the silhouette feels gaseous, never hard-spherical
        float wisp =
          sin(vLocalPos.x * 7.5 + uTime * 5.2) *
          cos(vLocalPos.y * 8.2 - uTime * 4.4) *
          sin(vLocalPos.z * 7.0 + uTime * 3.8);
        float softN = clamp(ndotv + wisp * 0.065 * (1.0 - ndotv), 0.0, 1.0);
        float pulse = 0.94 + 0.06 * sin(uTime * 8.0);
        float core = pow(softN, 2.75);
        float mid = pow(softN, 1.45);
        // Smooth radial falloff all the way to alpha = 0.0 at the outer rim
        float edgeFade = smoothstep(0.02, 0.88, pow(softN, 1.55));
        // Vivid multicolor prismatic refraction corona around the luminous pylon core
        float prismT = fract(atan(vLocalPos.z, vLocalPos.x) / 6.28318 + vLocalPos.y * 0.35 + uTime * 0.25);
        vec3 prismRim = mix(vec3(0.84, 0.93, 1.0), spectrumColor(prismT), 0.70 * (1.0 - core));
        vec3 outerCol = mix(prismRim, uEnergyColor * 1.22, uHasTint);
        vec3 col = mix(outerCol, vec3(1.0), core) * pulse;
        float alpha = clamp(edgeFade * (0.18 + mid * 0.82), 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createEnemyEnergyOrbMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(instanceMatrix) * normal);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normal;
        #endif
        vNormal = normalize(normalMatrix * n);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      uniform float uTime;

      void main() {
        float ndotv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
        // Subtle swirling plasma turbulence so the orb reads as pure hostile energy
        float wisp =
          sin(vLocalPos.x * 8.5 + uTime * 6.0) *
          cos(vLocalPos.y * 8.0 - uTime * 5.2) *
          sin(vLocalPos.z * 7.8 + uTime * 4.6);
        float softN = clamp(ndotv + wisp * 0.06 * (1.0 - ndotv), 0.0, 1.0);
        float pulse = 0.94 + 0.06 * sin(uTime * 9.5);

        float core = pow(softN, 3.1);
        float mid = pow(softN, 1.6);
        // Extra-soft radial translucent gradient fading gracefully to zero on the perimeter
        float edgeFade = smoothstep(0.01, 0.94, pow(softN, 1.85));

        vec3 outerCrimson = vec3(0.74, 0.12, 0.36);
        vec3 vividRose = vec3(1.0, 0.34, 0.46);
        vec3 hotCore = vec3(1.0, 0.96, 0.97);

        vec3 col = mix(outerCrimson, vividRose, smoothstep(0.14, 0.72, mid));
        col = mix(col, hotCore, core) * pulse;
        float alpha = clamp(edgeFade * (0.10 + mid * 0.84), 0.0, 0.90);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createScytheSlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSlashColor: { value: new THREE.Color(0x09090b) },
      uAccentColor: { value: new THREE.Color(0xe0f2fe) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.5, 1.0, 1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uSlashColor;
      uniform vec3 uAccentColor;

      void main() {
        // Map plane UV into local XZ (+X right, +Z forward)
        vec2 p = vec2(vUv.x - 0.5, 0.5 - vUv.y) * 2.0;
        float r = length(p);
        if (r > 1.0 || r < 0.08) discard;

        float prog = clamp(vColor.r, 0.0, 1.0);
        float dir = vColor.g > 0.5 ? 1.0 : -1.0;
        float boost = max(0.8, vColor.b);

        // Angle around +Z forward axis, flipped by sweep direction
        float ang = atan(p.x, p.y) * dir;

        // Rapid sweeping crescent slash arc whipping out of the Tesseract
        float ease = 1.0 - pow(1.0 - prog, 2.35);
        float headAng = mix(-1.42, 1.48, ease);
        float tailAng = mix(-1.62, 1.02, pow(prog, 1.55));
        float span = max(0.22, headAng - tailAng);

        if (ang < tailAng || ang > headAng) discard;

        // arcT = 0 at fading tail, 1 at razor leading tip
        float arcT = clamp((ang - tailAng) / span, 0.0, 1.0);
        float tipTaper = sin(pow(arcT, 0.72) * 3.14159265);

        // Expanding crescent radius emerging outward from the Tesseract core
        float rCenter = mix(0.36, 0.78, ease) + (arcT - 0.5) * 0.07;
        float halfThick = mix(0.025, 0.175, tipTaper) * (1.0 - prog * 0.34);
        float dist = abs(r - rCenter);
        float band = smoothstep(halfThick, halfThick * 0.12, dist);

        // Sharp inner dimensional slash streaks
        float streak = 0.84 + 0.16 * sin(r * 42.0 - prog * 24.0 + ang * 3.0);
        // Subtle hairline crystalline glint on the outer razor lip so dark slashes stay crisp in Abyss
        float outerLip = exp(-pow((r - (rCenter + halfThick * 0.42)) * 24.0, 2.0)) * smoothstep(0.42, 1.0, arcT);

        float tailFade = pow(arcT, 1.28) * smoothstep(1.0, 0.88, arcT * 0.96);
        float lifeFade = smoothstep(0.0, 0.10, prog) * smoothstep(1.0, 0.54, prog);

        vec3 col = mix(uSlashColor * streak, uAccentColor, outerLip * 0.34);
        float alpha = clamp((band * tailFade * 0.94 + outerLip * 0.24) * lifeFade * boost, 0.0, 0.95);
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createWhipSlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uEnergyColor: { value: new THREE.Color(0xec4899) },
        uHasTint: { value: 0 },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.5, 1.0, 0.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      ${opticalSpectrum(0)}

      void main() {
        // After rotateX(-PI/2), vUv.y = 1 is origin (back), vUv.y = 0 is tip (forward +Z)
        float along = 1.0 - vUv.y;
        float prog = clamp(vColor.r, 0.0, 1.0);
        float signDir = vColor.g > 0.5 ? 1.0 : -1.0;
        float isEcho = step(0.25, vColor.b) * step(vColor.b, 0.75);
        float isBlood = step(0.75, vColor.b);

        // Fast taut snap extension across the full lash reach
        float maxTip = 0.92;
        float crackFront = min(maxTip, pow(prog, 0.56) * 2.15);
        if (along > crackFront + 0.09) discard;
        float t = clamp(along / maxTip, 0.0, 1.0);

        // Taut, razor-sharp whip geometry: tight high-tension arc with crisp travelling snap kink
        float env = smoothstep(0.0, 0.12, t) * sin(t * 3.14159265);
        float snapTravel = exp(-pow((t - clamp(prog * 1.45, 0.0, 1.0)) * 5.2, 2.0));
        float waveA = sin(t * 4.4 - prog * 5.2) * 0.052;
        float waveB = sin(t * 9.5 - prog * 9.2) * 0.016 * snapTravel;
        float sweepShift = (prog - 0.30) * 0.045 * t;
        float centerX = 0.5 + signDir * (env * (waveA + waveB) + sweepShift);

        float dEnv = 3.14159265 * cos(t * 3.14159265) * smoothstep(0.0, 0.12, t);
        float dWave = cos(t * 4.4 - prog * 5.2) * 4.4 * 0.052;
        float slope = signDir * (dEnv * waveA + env * dWave + (prog - 0.30) * 0.045) * 0.35;
        float invNorm = 1.0 / sqrt(1.0 + slope * slope);
        float signedDist = (vUv.x - centerX) * invNorm;
        float perpDist = abs(signedDist);
        float aa = max(0.0022, fwidth(perpDist) * 1.35);

        // Sleek tapered blade-whip profile: razor filament core + tight ink edge + disciplined glow
        float baseRamp = smoothstep(0.0, 0.06, t);
        float tipTaper = pow(max(0.0, 1.0 - t * 0.88), 1.15);
        float profile = baseRamp * tipTaper;
        float tensionThin = 1.0 - prog * 0.28;
        float coreW = max(aa * 1.1, 0.017 * profile * tensionThin);
        float haloW = max(aa * 2.1, 0.050 * profile * tensionThin);
        float inkW = haloW + 0.014 * profile;

        float bodyMask = smoothstep(crackFront + 0.018, crackFront - 0.04, along);
        float core = smoothstep(coreW + aa, coreW * 0.12, perpDist) * bodyMask;
        float halo = smoothstep(haloW + aa, coreW * 0.45, perpDist) * bodyMask;
        float inkBorder = smoothstep(inkW + aa, haloW * 0.84, perpDist) * (1.0 - halo * 0.88) * bodyMask;

        // Crisp subtle cut-wake blade glint trailing tightly behind the snap side
        float behindSide = step(0.0, -signedDist * signDir);
        float smearW = 0.095 * profile * (0.45 + 0.55 * prog);
        float smear = behindSide * smoothstep(smearW, 0.0, perpDist) * 0.26 * bodyMask * smoothstep(0.04, 0.38, prog);

        // Fine razor-cross supersonic spark at the whip tip apex
        float tipDx = (vUv.x - centerX) * 2.6;
        float tipDy = (along - crackFront) * 5.4;
        float tipR = length(vec2(tipDx, tipDy));
        float snapWindow = smoothstep(0.14, 0.34, prog) * smoothstep(0.88, 0.38, prog);
        float tipCore = exp(-tipR * tipR * 52.0) * snapWindow;
        float tipSlash = (exp(-abs(tipDx) * 22.0 - abs(tipDy) * 4.5) + exp(-abs(tipDy) * 24.0 - abs(tipDx) * 5.0)) * snapWindow * 0.65;

        float edgeGuard = smoothstep(0.99, 0.91, along) * smoothstep(0.0, 0.025, along);
        float lifeFade = smoothstep(1.0, 0.44, prog) * smoothstep(0.0, 0.03, prog);

        float prismU = fract(t * 1.15 + signedDist * 2.8 - prog * 0.65);
        vec3 prismHalo = spectrumColor(prismU);
        vec3 baseHalo = mix(prismHalo, uEnergyColor * 1.2, uHasTint);
        vec3 finalHalo = mix(baseHalo, vec3(0.96, 0.16, 0.32), isBlood);
        finalHalo = mix(finalHalo, vec3(0.24, 0.78, 1.0), isEcho);
        vec3 inkCol = mix(vec3(0.045, 0.048, 0.065), vec3(0.26, 0.02, 0.08), isBlood);
        inkCol = mix(inkCol, vec3(0.08, 0.28, 0.52), isEcho);

        vec3 col = mix(inkCol, finalHalo, clamp(halo * 1.15 + smear * 1.35, 0.0, 1.0));
        vec3 coreTarget = mix(vec3(1.0, 0.99, 0.98), vec3(0.78, 0.96, 1.0), isEcho);
        col = mix(col, coreTarget, clamp(core * 0.98 + tipCore * 1.2 + tipSlash * 0.85, 0.0, 1.0));

        float echoOpacity = mix(1.0, 0.56, isEcho);
        float alpha = clamp((inkBorder * 0.78 + smear + halo * 0.82 + core * 0.96 + tipCore + tipSlash) * lifeFade * edgeGuard * echoOpacity, 0.0, 0.94);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

function createWhipScarGroundMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uEnergyColor: { value: new THREE.Color(0xffffff) },
        uHasTint: { value: 0 },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 1.0, 0.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      float scarHash(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      float scarNoise(float x) {
        float i = floor(x);
        float f = fract(x);
        return mix(scarHash(i), scarHash(i + 1.0), f * f * (3.0 - 2.0 * f));
      }

      void main() {
        float along = 1.0 - vUv.y;
        float lifeRatio = clamp(vColor.r, 0.0, 1.0);
        float signDir = vColor.g > 0.5 ? 1.0 : -1.0;
        float seed = vColor.b * 23.7;

        // Synchronized with the taut razor whip curve + crisp irregular ground fracture jag
        float t = clamp(along / 0.92, 0.0, 1.0);
        float waveAmp = smoothstep(0.0, 0.12, t) * sin(t * 3.14159265) * 0.052;
        float centerX = 0.5 + signDir * (waveAmp * sin(t * 4.4 - 4.2));
        float jagged = (scarNoise(along * 26.0 + seed) - 0.5) * 0.042
                     + (scarNoise(along * 58.0 - seed * 1.7) - 0.5) * 0.016;
        float dist = abs(vUv.x - (centerX + jagged));

        float baseRamp = smoothstep(0.0, 0.07, along);
        float fineTip = pow(max(0.0, 1.0 - along), 1.15);
        float profile = baseRamp * fineTip;

        // ZERO thick black ground smear: ONLY a razor-sharp carved slash + thin ink edge + glowing core
        float brightSeamW = 0.019 * profile;
        float inkLipW = 0.042 * profile;
        float glowBleedW = 0.095 * profile;

        float crackCore = brightSeamW > 0.0005 ? smoothstep(brightSeamW, brightSeamW * 0.12, dist) : 0.0;
        float inkRim = smoothstep(inkLipW, brightSeamW * 0.65, dist) * (1.0 - crackCore * 0.85);
        float glowBleed = smoothstep(glowBleedW, brightSeamW * 0.5, dist) * 0.34;

        // Delicate asymmetric side splinters splitting obliquely off the main razor cut
        float signedSide = vUv.x - (centerX + jagged);
        float branchCoord = along * 24.0 - abs(signedSide) * 28.0;
        float branchNoise = scarNoise(branchCoord + seed * 1.9);
        float sideCrack = smoothstep(0.80, 0.94, branchNoise) * smoothstep(inkLipW * 3.2, brightSeamW * 0.4, dist) * profile;
        float fineSpark = smoothstep(0.84, 0.97, scarNoise(along * 52.0 - uTime * 3.8 + seed)) * crackCore;

        float shimmer = 0.88 + 0.14 * sin(uTime * 7.2 - along * 16.0 + seed);
        float edgeGuard = smoothstep(0.98, 0.87, along) * smoothstep(0.0, 0.035, along);
        float lifeFade = smoothstep(0.0, 0.24, lifeRatio) * smoothstep(1.0, 0.94, lifeRatio);

        vec3 inkBlack = vec3(0.045, 0.046, 0.055);
        vec3 seamTint = mix(vec3(0.96, 0.97, 1.0), mix(vec3(1.0), uEnergyColor, 0.68), uHasTint);

        vec3 col = mix(seamTint, inkBlack, clamp(inkRim * 0.92 + sideCrack * 0.45, 0.0, 1.0));
        col = mix(col, seamTint * shimmer, clamp(crackCore * 1.15 + sideCrack * 0.55, 0.0, 1.0));
        col += vec3(1.0, 0.99, 0.97) * (crackCore * 0.55 + fineSpark * 0.85);

        float alpha = clamp((inkRim * 0.72 + crackCore * 0.88 + sideCrack * 0.52 + glowBleed) * lifeFade * edgeGuard, 0.0, 0.90);
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

function createWhipLightStreamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uEnergyColor: { value: new THREE.Color(0xffffff) },
        uHasTint: { value: 0 },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 1.0, 0.0);
        #endif
        float along = uv.x;
        float signDir = vColor.g > 0.5 ? 1.0 : -1.0;
        // Follow the EXACT same synchronized taut whip centerline as the ground slash
        float t = clamp(along / 0.92, 0.0, 1.0);
        float waveAmp = smoothstep(0.0, 0.12, t) * sin(t * 3.14159265) * 0.052;
        float waveX = signDir * (waveAmp * sin(t * 4.4 - 4.2));
        vec3 pos = position;
        pos.x += waveX;
        float heightProfile = smoothstep(0.0, 0.10, along) * pow(max(0.0, 1.0 - along), 0.62);
        pos.y *= heightProfile;
        #ifdef USE_INSTANCING
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
        #else
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      float rayHash(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      float rayNoise(float x) {
        float i = floor(x);
        float f = fract(x);
        return mix(rayHash(i), rayHash(i + 1.0), f * f * (3.0 - 2.0 * f));
      }

      void main() {
        float along = clamp(vUv.x, 0.0, 1.0);
        float h = clamp(vUv.y, 0.0, 1.0);
        float lifeRatio = clamp(vColor.r, 0.0, 1.0);

        float jagBase = 0.02 + 0.045 * rayNoise(along * 32.0);
        if (h < jagBase * 0.6) discard;
        float hNorm = clamp((h - jagBase * 0.6) / max(0.01, 1.0 - jagBase * 0.6), 0.0, 1.0);

        float shaftA = 0.5 + 0.5 * sin(along * 52.0 + rayNoise(along * 14.0) * 2.6);
        float shaftB = 0.5 + 0.5 * sin(along * 118.0 - uTime * 1.6);
        float shafts = pow(clamp(shaftA * 0.60 + shaftB * 0.50, 0.0, 1.0), 1.45);

        float crackBlaze = exp(-hNorm * 7.2) * 1.05;
        float streamBody = pow(1.0 - hNorm, 1.65) * (0.28 + shafts * 0.65);

        float moteX = sin(along * 98.0 + uTime * 1.4);
        float moteY = sin((hNorm * 6.5 - uTime * 2.8) * 3.14159);
        float motes = smoothstep(0.84, 0.97, moteX * moteY) * pow(1.0 - hNorm, 0.85) * 0.62;

        float endFade = smoothstep(0.0, 0.06, along) * smoothstep(1.0, 0.86, along);
        float lifeFade = smoothstep(0.0, 0.24, lifeRatio) * smoothstep(1.0, 0.93, lifeRatio);

        vec3 rayTint = mix(vec3(0.95, 0.96, 1.0), mix(vec3(0.98, 0.99, 1.0), uEnergyColor, 0.52), uHasTint);
        vec3 col = mix(rayTint, vec3(1.0, 0.99, 0.97), clamp(crackBlaze + motes, 0.0, 1.0));
        float alpha = clamp((crackBlaze * 0.72 + streamBody * 0.44 + motes * 0.48) * endFade * lifeFade, 0.0, 0.78);
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

function createPendulumBreachGroundMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uEnergyColor: { value: new THREE.Color(0xffffff) },
        uHasTint: { value: 0 },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 1.0, 0.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      float pbHash(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      float pbNoise(float x) {
        float i = floor(x);
        float f = fract(x);
        return mix(pbHash(i), pbHash(i + 1.0), f * f * (3.0 - 2.0 * f));
      }

      void main() {
        float along = 1.0 - vUv.y;
        float carveT = clamp(vColor.r, 0.0, 1.0);
        float openAmt = clamp(vColor.g, 0.0, 1.0);
        float isUlt = vColor.b > 0.5 ? 1.0 : 0.0;

        // Progressive slice reveal synchronized behind the swinging pendulum diamond
        float cutReveal = smoothstep(carveT + 0.035, carveT - 0.035, along);
        float tipEnvelope = smoothstep(0.0, 0.045, along) * smoothstep(1.0, 0.945, along);
        if (cutReveal * tipEnvelope < 0.005) discard;

        // Sharp geometric razor jagged fissure along straight chord
        float jag = (pbNoise(along * 46.0 + isUlt * 7.3) - 0.5) * 0.028
                  + (pbNoise(along * 108.0) - 0.5) * 0.012;
        float signedX = vUv.x - (0.5 + jag);
        float dist = abs(signedX);

        float belly = pow(sin(along * 3.14159265), 0.68);
        float voidHalfW = mix(0.018, isUlt > 0.5 ? 0.255 : 0.165, openAmt) * belly;
        float lipHalfW = voidHalfW + (0.048 + openAmt * (isUlt > 0.5 ? 0.072 : 0.046)) * belly;
        float inkBorderW = lipHalfW + (0.026 + openAmt * 0.022) * belly;

        // Blazing cutting spark head right at the razor leading edge
        float headDist = abs(along - carveT);
        float headMask = smoothstep(0.09, 0.0, headDist) * (1.0 - smoothstep(0.95, 1.0, carveT));
        float headSlash = exp(-dist * 14.0) * headMask;

        float voidCore = smoothstep(voidHalfW + 0.008, max(0.001, voidHalfW * 0.42), dist);
        float lipMask = smoothstep(lipHalfW, max(0.002, voidHalfW * 0.84), dist) * (1.0 - voidCore * 0.88);
        float inkEdge = smoothstep(inkBorderW, lipHalfW * 0.9, dist) * (1.0 - lipMask * 0.7) * (1.0 - voidCore);
        float scratchHairline = smoothstep(0.024, 0.003, dist) * (1.0 - voidCore) * 0.72;

        // Sharp angular side-fissure fracture branches tearing outward from both rift lips
        float branchPhase = along * 34.0 - dist * 16.0;
        float branchNoise = pbNoise(floor(branchPhase) * 1.7 + step(0.0, signedX) * 13.7);
        float branchLine = smoothstep(0.24, 0.04, abs(fract(branchPhase) - 0.5)) * step(0.54, branchNoise);
        float branchReach = smoothstep(inkBorderW + 0.16 * belly * openAmt, voidHalfW * 0.7, dist);
        float sideCracks = branchLine * branchReach * (0.45 + 0.55 * openAmt);

        // Internal dimensional energy crackle snapping inside the void core
        float innerArcOffset = (pbNoise(along * 42.0 - uTime * 7.0) - 0.5) * voidHalfW * 1.15;
        float innerArc = smoothstep(0.024, 0.004, abs(signedX - innerArcOffset)) * voidCore * openAmt;

        vec3 inkCol = vec3(0.045, 0.046, 0.054);
        vec3 voidCol = isUlt > 0.5 ? vec3(0.012, 0.012, 0.026) : vec3(0.024, 0.026, 0.038);
        vec3 baseGlow = isUlt > 0.5 ? vec3(1.0, 0.84, 0.36) : vec3(0.95, 0.97, 1.0);
        vec3 rimTint = mix(baseGlow, mix(baseGlow, uEnergyColor, 0.58), uHasTint);
        float shimmer = 0.88 + 0.18 * sin(uTime * 10.0 - along * 22.0);

        vec3 col = mix(voidCol, inkCol, clamp(inkEdge + sideCracks * 0.65, 0.0, 1.0));
        col = mix(col, rimTint, clamp(lipMask * 1.05 + headSlash * 1.25 + sideCracks * 0.55 + innerArc * 1.15 + scratchHairline, 0.0, 1.0));
        col += vec3(1.0, 0.99, 0.94) * (headSlash * 1.05 + lipMask * 0.36 + innerArc * 0.72) * shimmer;

        float visFade = mix(0.32, 1.0, openAmt);
        float alpha = clamp((voidCore * (isUlt > 0.5 ? 0.94 : 0.80) * openAmt + lipMask * 0.92 + inkEdge * 0.78 + headSlash * 0.98 + sideCracks * 0.74 + innerArc * 0.85 + scratchHairline * 0.62) * cutReveal * tipEnvelope * visFade, 0.0, 0.98);
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

function createPendulumBreachSlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 1.0, 0.0);
        #endif
        float along = clamp(uv.x, 0.0, 1.0);
        float openAmt = clamp(vColor.g, 0.0, 1.0);
        float isUlt = vColor.b > 0.5 ? 1.0 : 0.0;
        vec3 pos = position;
        // Curtain height surges sharply during slash and follows open/close breach state
        float archProfile = smoothstep(0.0, 0.11, along) * smoothstep(1.0, 0.89, along);
        float hScale = mix(0.34, isUlt > 0.5 ? 1.05 : 0.62, openAmt);
        pos.y *= archProfile * hScale;
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      float pRayHash(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      float pRayNoise(float x) {
        float i = floor(x);
        float f = fract(x);
        return mix(pRayHash(i), pRayHash(i + 1.0), f * f * (3.0 - 2.0 * f));
      }

      void main() {
        float along = clamp(vUv.x, 0.0, 1.0);
        float h = clamp(vUv.y, 0.0, 1.0);
        float carveT = clamp(vColor.r, 0.0, 1.0);
        float openAmt = clamp(vColor.g, 0.0, 1.0);
        float isUlt = vColor.b > 0.5 ? 1.0 : 0.0;

        float cutReveal = smoothstep(carveT + 0.04, carveT - 0.03, along);
        float endFade = smoothstep(0.0, 0.06, along) * smoothstep(1.0, 0.9, along);
        if (cutReveal * endFade < 0.005) discard;

        // Sharp sweeping kinetic blade crest moving with carveT
        float crest = exp(-abs(along - carveT) * 14.0) * (1.0 - smoothstep(0.95, 1.0, carveT));
        float crestBody = crest * pow(max(0.0, 1.0 - h), 0.64) * 1.32;

        // Crisp vertical geometric energy shafts + ascending shard streaks rising out of the open rift
        float shaft = pow(0.5 + 0.5 * sin(along * 72.0 + pRayNoise(along * 18.0) * 2.8 - uTime * 1.6), 1.38);
        float riftGlow = exp(-h * 4.2) * (isUlt > 0.5 ? 0.98 : 0.58) * openAmt;
        float streamCurtain = pow(max(0.0, 1.0 - h), 1.35) * (0.28 + shaft * 0.78) * openAmt * (isUlt > 0.5 ? 0.78 : 0.36);

        float sparkX = sin(along * 124.0 + uTime * 1.9);
        float sparkY = sin((h * 8.0 - uTime * 3.4) * 3.14159);
        float sparkStreaks = smoothstep(0.82, 0.97, sparkX * sparkY) * pow(max(0.0, 1.0 - h), 0.7) * openAmt * (isUlt > 0.5 ? 0.85 : 0.45);

        vec3 tint = mix(
          isUlt > 0.5 ? vec3(1.0, 0.85, 0.40) : vec3(0.94, 0.97, 1.0),
          uEnergyColor,
          uHasTint * 0.52
        );
        vec3 col = mix(tint, vec3(1.0), clamp(crestBody + riftGlow * 0.65 + sparkStreaks * 0.8, 0.0, 1.0));
        float alpha = clamp((crestBody + riftGlow + streamCurtain + sparkStreaks * 0.7) * cutReveal * endFade, 0.0, 0.94);
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Purely visual radial architectural ground fractures radiating from planted Monolith walls (mortar_citadel / mortar_barricade).
 * Crisp #0E0E10 ink cracks + shattered stone slab lips, zero gameplay effect.
 */
function createMonolithCrackMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uEnergyColor: { value: new THREE.Color(0xffffff) },
        uHasTint: { value: 0 },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 1.0, 0.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      float mcHash(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      float mcNoise(float x) {
        float i = floor(x);
        float f = fract(x);
        return mix(mcHash(i), mcHash(i + 1.0), f * f * (3.0 - 2.0 * f));
      }

      // Distance from point p to a jagged organic fracture ray starting near origin with angle a & length len
      vec2 jaggedArmField(vec2 p, float a, float len, float armSeed, float bossAmt) {
        vec2 dir = vec2(cos(a), sin(a));
        vec2 perp = vec2(-dir.y, dir.x);
        float along = dot(p, dir);
        float across = dot(p, perp);
        float t = clamp(along / max(0.08, len), 0.0, 1.0);

        // Piecewise angular tectonic kinks so every fracture bends naturally instead of forming spokes
        float kink1 = (mcNoise(along * 7.2 + armSeed * 13.1) - 0.5) * mix(0.22, 0.28, bossAmt);
        float kink2 = (mcNoise(along * 18.5 + armSeed * 29.7) - 0.5) * 0.085;
        float drift = (mcHash(armSeed + 4.2) - 0.5) * 0.26 * t * t;
        float bend = (kink1 + kink2) * smoothstep(0.0, 0.16, along) + drift;
        float dMain = abs(across - bend);

        float inSpan = smoothstep(-0.03, 0.02, along) * smoothstep(len + 0.03, len - 0.04, along);
        float w = mix(mix(0.034, 0.006, pow(t, 0.82)), mix(0.048, 0.008, pow(t, 0.80)), bossAmt);
        float mainMask = smoothstep(w, w * 0.18, dMain) * inSpan;
        float coreMask = smoothstep(w * 0.48, w * 0.08, dMain) * inSpan;
        float lipMask = smoothstep(w * 2.15, w * 0.82, dMain) * inSpan * (1.0 - mainMask);

        // Asymmetric branching splinter snapping off mid-arm at a sharp natural angle
        float forkStart = len * (0.28 + mcHash(armSeed + 9.3) * 0.34);
        float forkSide = mcHash(armSeed + 17.1) > 0.5 ? 1.0 : -1.0;
        float forkAng = a + forkSide * (0.48 + mcHash(armSeed + 21.7) * 0.42);
        vec2 forkOrigin = dir * forkStart + perp * ((mcNoise(forkStart * 7.2 + armSeed * 13.1) - 0.5) * mix(0.22, 0.28, bossAmt));
        vec2 fp = p - forkOrigin;
        vec2 fDir = vec2(cos(forkAng), sin(forkAng));
        vec2 fPerp = vec2(-fDir.y, fDir.x);
        float fAlong = dot(fp, fDir);
        float fAcross = dot(fp, fPerp);
        float fLen = len * (0.28 + mcHash(armSeed + 31.4) * 0.26);
        float fT = clamp(fAlong / max(0.06, fLen), 0.0, 1.0);
        float fBend = (mcNoise(fAlong * 15.0 + armSeed * 7.7) - 0.5) * 0.07 * smoothstep(0.0, 0.12, fAlong);
        float fSpan = smoothstep(0.0, 0.02, fAlong) * smoothstep(fLen + 0.02, fLen - 0.03, fAlong);
        float fW = mix(0.020, 0.004, fT) * mix(1.0, 1.25, bossAmt);
        float forkMask = smoothstep(fW, fW * 0.2, abs(fAcross - fBend)) * fSpan * step(0.25, mcHash(armSeed + 41.0));

        return vec2(max(mainMask, forkMask * 0.88), max(coreMask, forkMask * 0.52) + lipMask * 0.001);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        if (abs(p.x) > 0.99 || abs(p.y) > 0.99) discard;

        float lifeFade = clamp(vColor.r, 0.0, 1.0);
        float impactFlash = clamp(vColor.g, 0.0, 1.0);
        float isBoss = step(0.5, vColor.b);
        float seed = fract(vColor.b * 2.0) * 53.7 + 1.3;

        // Slight non-uniform stretch per instance so fracture footprint is never a circle!
        float stretchAng = mcHash(seed + 1.1) * 6.2831853;
        float ca = cos(stretchAng);
        float sa = sin(stretchAng);
        vec2 pr = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
        pr.x *= 0.88 + mcHash(seed + 2.3) * 0.28;
        pr.y *= 1.02 + mcHash(seed + 3.7) * 0.34;

        // Evaluate 8 strongly randomized, asymmetric radial fault rays (no uniform spokes, no concentric circles!)
        float crackMask = 0.0;
        float coreMask = 0.0;
        float lipMask = 0.0;
        for (int i = 0; i < 8; i++) {
          float fi = float(i);
          float armSeed = seed + fi * 11.37;
          // Skip 1-2 rays randomly on non-boss impacts for truly uneven, shattered silhouettes
          float activeArm = max(isBoss, step(0.18, mcHash(armSeed + 5.1)));
          if (activeArm < 0.5) continue;

          // Non-uniform angular spacing with large irregular gaps + clustered splinters
          float baseAng = (fi / 8.0) * 6.2831853 + (mcHash(armSeed + 1.9) - 0.5) * 0.72;
          // 2-3 dominant long faults, rest shorter broken splinters -> organic non-circular outline
          float isMajor = step(0.58, mcHash(armSeed + 7.4));
          float armLen = mix(
            0.34 + mcHash(armSeed + 2.8) * 0.34,
            0.72 + mcHash(armSeed + 2.8) * 0.25,
            isMajor
          ) * mix(0.92, 1.04, isBoss);

          vec2 dir = vec2(cos(baseAng), sin(baseAng));
          vec2 perp = vec2(-dir.y, dir.x);
          // Slight origin jitter so cracks meet in a broken tectonic junction rather than a single geometric dot
          vec2 jitterOrigin = vec2(mcHash(armSeed + 12.0) - 0.5, mcHash(armSeed + 15.0) - 0.5) * 0.10;
          vec2 q = pr - jitterOrigin;

          vec2 res = jaggedArmField(q, baseAng, armLen, armSeed, isBoss);
          crackMask = max(crackMask, res.x);
          coreMask = max(coreMask, floor(res.y * 100.0) / 100.0);

          float along = dot(q, dir);
          float across = dot(q, perp);
          float bend = (mcNoise(along * 7.2 + armSeed * 13.1) - 0.5) * mix(0.22, 0.28, isBoss) * smoothstep(0.0, 0.16, along);
          float inSpan = smoothstep(-0.02, 0.02, along) * smoothstep(armLen, armLen - 0.05, along);
          float lip = smoothstep(0.085, 0.028, abs(across - bend)) * inSpan * (1.0 - res.x);
          lipMask = max(lipMask, lip * 0.45);
        }

        // Irregular broken central core junction (angular, NOT a round dark puddle!)
        float r = length(pr);
        float ang = atan(pr.y, pr.x);
        float brokenCoreR = (0.09 + mcNoise(ang * 4.0 + seed) * 0.08) * mix(0.85, 1.28, isBoss);
        float centerSplit = smoothstep(brokenCoreR, brokenCoreR * 0.35, r);
        crackMask = clamp(max(crackMask, centerSplit * 0.85), 0.0, 1.0);
        coreMask = clamp(max(coreMask, centerSplit * 0.65), 0.0, 1.0);

        vec3 inkBlack = vec3(0.042, 0.043, 0.050);
        vec3 stoneLip = mix(vec3(0.86, 0.87, 0.90), vec3(0.78, 0.74, 0.72), isBoss);
        vec3 seamFlash = mix(vec3(0.96, 0.97, 1.0), uEnergyColor, uHasTint * 0.65);

        // Boss fractures glow molten crimson-gold deep inside the jagged seams and cool gradually
        float emberPulse = 0.76 + 0.24 * sin(uTime * 6.8 + r * 7.5 + seed);
        vec3 bossLava = mix(vec3(0.94, 0.14, 0.22), vec3(1.0, 0.80, 0.54), clamp(impactFlash * 1.15 + coreMask * 0.45, 0.0, 1.0));

        vec3 col = mix(stoneLip, inkBlack, clamp(crackMask * 1.05, 0.0, 1.0));
        col = mix(col, seamFlash, coreMask * impactFlash * 0.78 * (1.0 - isBoss));
        float moltenMask = clamp(coreMask * 0.92 + crackMask * impactFlash * 0.78, 0.0, 1.0);
        col = mix(col, bossLava, moltenMask * isBoss * clamp(impactFlash * 0.95 + lifeFade * 0.46 * emberPulse, 0.0, 1.0));

        // Zero dark circular base stain: alpha exists ONLY on the jagged fracture lines & crisp stone lips!
        float alpha = clamp((crackMask * 0.92 + lipMask * 0.44) * lifeFade, 0.0, 0.94);
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

/**
 * Architectural lethal telegraph shader for Boss Slams, Donut Coronas, and Gravity Wells.
 * PlaneGeometry(2, 2) flat XZ -> local radius 1.0 maps 1:1 to world damage radius.
 * instanceColor channels:
 *   r = charge progress (0 -> 1)
 *   g = innerSafeRatio (0 = solid slam, >0 = safe inner circle cutout for donut attacks)
 *   b = mode (0.0 = standard enemy slam, 0.45 = devastating boss slam, 0.85 = pull well, 1.0 = push gale)
 */
function createBossSlamTelegraphMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.5, 0.0, 0.45);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;

      float btHash(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float prog = clamp(vColor.r, 0.0, 1.0);
        float innerSafe = clamp(vColor.g, 0.0, 0.92);
        float mode = vColor.b;

        // Gravity pull / repel vortex well mode (distinct architectural concentric rings)
        if (mode > 0.7) {
          float isPush = step(0.92, mode);
          float dirSign = mix(1.0, -1.0, isPush);
          float wave = fract(r * 3.5 + uTime * 1.15 * dirSign);
          float ringLine = smoothstep(0.11, 0.02, abs(wave - 0.5));
          float outerBorder = smoothstep(0.038, 0.01, abs(r - 0.96));
          float fill = (1.0 - r) * 0.14;
          vec3 wellCol = mix(vec3(0.88, 0.24, 0.34), vec3(0.96, 0.54, 0.18), isPush);
          vec3 col = mix(wellCol, vec3(0.055, 0.055, 0.065), outerBorder * 0.65);
          float alpha = clamp((fill + ringLine * 0.44 + outerBorder * 0.72) * (0.65 + 0.35 * sin(uTime * 5.0)), 0.0, 0.72);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
          return;
        }

        // Donut safe inner circle cutout with crisp safe boundary indicator
        if (innerSafe > 0.02 && r < innerSafe - 0.024) discard;
        float isDonut = step(0.02, innerSafe);
        float isDev = step(0.25, mode);

        float ang = atan(p.y, p.x);

        // Bold #0E0E10 architectural outer ink frame + crimson lethal boundary
        float outerInk = smoothstep(0.042, 0.012, abs(r - 0.972));
        float outerCrimson = smoothstep(0.052, 0.014, abs(r - 0.926));
        float innerInk = isDonut * smoothstep(0.036, 0.01, abs(r - innerSafe));

        // Expanding inner danger sweep charging from innerSafe -> 1.0 as impact approaches!
        float bandT = clamp((r - innerSafe) / max(0.08, 1.0 - innerSafe), 0.0, 1.0);
        float sweepFill = smoothstep(prog + 0.025, prog - 0.025, bandT);
        float sweepFront = smoothstep(0.038, 0.008, abs(bandT - prog)) * step(0.02, prog);

        // Architectural hazard drafting crosshairs & 8 radial ticks
        float sector8 = abs(fract(((ang + 3.14159265) / 6.2831853) * 8.0) - 0.5);
        float ticks = smoothstep(0.032, 0.008, sector8 * r) * step(0.76, r) * step(r, 0.96);
        float crossAxis = (smoothstep(0.014, 0.004, abs(p.x)) + smoothstep(0.014, 0.004, abs(p.y))) * (1.0 - isDonut) * step(r, 0.92) * 0.42;

        // Pre-impact ground tremor fracture hairlines emerging in the final 40% of windup!
        float crackOnset = smoothstep(0.55, 0.96, prog) * isDev;
        float secIdx = floor(((ang + 3.14159265) / 6.2831853) * 10.0);
        float localA = fract(((ang + 3.14159265) / 6.2831853) * 10.0) - 0.5;
        float jag = (btHash(secIdx + floor(r * 9.0)) - 0.5) * 0.22;
        float preCrack = smoothstep(0.024, 0.005, abs(localA - jag) * max(0.2, r)) * crackOnset * step(r, 0.92);

        // High-urgency final countdown strobe (< 25% remaining)
        float urgent = smoothstep(0.72, 1.0, prog);
        float strobe = 0.5 + 0.5 * sin(uTime * mix(16.0, 44.0, urgent));

        vec3 inkBlack = vec3(0.055, 0.055, 0.063);
        vec3 crimsonBase = vec3(0.88, 0.09, 0.22);
        vec3 crimsonHot = vec3(1.0, 0.28, 0.34);
        vec3 flashWhite = vec3(1.0, 0.92, 0.88);

        float baseAlpha = mix(0.11, 0.16, isDev) * step(innerSafe, r);
        float fillAlpha = sweepFill * mix(0.24, 0.42 + urgent * 0.22 * strobe, isDev);

        vec3 col = mix(crimsonBase, crimsonHot, sweepFill * 0.65 + urgent * 0.35);
        col = mix(col, flashWhite, clamp(sweepFront * 0.85 + urgent * strobe * isDev * 0.38, 0.0, 1.0));
        col = mix(col, inkBlack, clamp(outerInk + innerInk + preCrack * 0.85 + ticks * 0.55, 0.0, 1.0));
        col = mix(col, crimsonHot, outerCrimson * 0.72 * (1.0 - outerInk));

        float alpha = clamp(
          baseAlpha +
          fillAlpha +
          outerInk * 0.92 +
          outerCrimson * 0.78 +
          innerInk * 0.88 +
          sweepFront * 0.92 +
          ticks * 0.62 +
          crossAxis * 0.55 +
          preCrack * 0.88,
          0.0,
          0.95
        );
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

/**
 * Magic Geometry DA Ground Fractures (Sillage):
 * Zero darkened ground blotch — ONLY fine irregular carved fractures & slashes glowing from within,
 * with crisp #0E0E10 crevice lips and a gentle animated thermal heat-shimmer wobble.
 */
function createTrailTileMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uEnergyColor: { value: new THREE.Color(0xffffff) },
        uHasTint: { value: 0 },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vColor;
      varying vec2 vWorldXZ;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 0.0, 0.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
        #endif
        vWorldXZ = worldPos.xz;
        vec4 mvPosition = viewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec2 vUv;
      varying vec3 vColor;
      varying vec2 vWorldXZ;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      float trHash(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      float trNoise(float x) {
        float i = floor(x);
        float f = fract(x);
        return mix(trHash(i), trHash(i + 1.0), f * f * (3.0 - 2.0 * f));
      }

      // Evaluate a single jagged ground gash in local tile space (-1..1)
      vec3 gashField(vec2 p, vec2 a, vec2 b, float wBase, float gSeed) {
        vec2 ab = b - a;
        float segLen = max(0.08, length(ab));
        vec2 dir = ab / segLen;
        vec2 perp = vec2(-dir.y, dir.x);
        vec2 rel = p - a;
        float along = dot(rel, dir);
        float t = clamp(along / segLen, 0.0, 1.0);
        float across = dot(rel, perp);

        // Jagged fracture path + subtle gentle heat shimmer tremble
        float jag = (trNoise(t * 7.5 + gSeed * 11.3) - 0.5) * 0.16 * sin(t * 3.14159)
                  + (trNoise(t * 19.0 + gSeed * 23.7) - 0.5) * 0.045;
        float heatTremble = sin(uTime * 5.2 + t * 14.0 + gSeed * 6.0) * 0.011;
        float d = abs(across - jag - heatTremble);

        float taper = smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.82, t);
        float inSeg = smoothstep(-0.04, 0.02, along) * smoothstep(segLen + 0.04, segLen - 0.03, along);
        float coreW = wBase * 0.48 * taper;
        float inkW = wBase * 1.12 * taper;
        float glowW = wBase * 2.85 * taper;

        float core = coreW > 0.001 ? smoothstep(coreW, coreW * 0.12, d) * inSeg : 0.0;
        float ink = inkW > 0.001 ? smoothstep(inkW, coreW * 0.62, d) * inSeg * (1.0 - core * 0.88) : 0.0;
        float glow = glowW > 0.002 ? smoothstep(glowW, coreW * 0.4, d) * inSeg : 0.0;
        return vec3(core, ink, glow);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        if (abs(p.x) > 0.99 || abs(p.y) > 0.99) discard;

        float lifeRatio = clamp(vColor.r, 0.0, 1.0);
        float isInferno = vColor.g;
        float isDetonate = step(0.5, vColor.b);
        float seed = fract(vColor.b * 2.0) * 47.3 + 2.1;

        // Subtle animated thermal shimmer distortion applied softly to the fracture light
        vec2 shimmerOffset = vec2(
          sin(uTime * 4.6 + vWorldXZ.y * 2.7 + seed) * 0.014,
          cos(uTime * 3.9 + vWorldXZ.x * 2.5 - seed) * 0.014
        );
        vec2 ps = p + shimmerOffset;

        // 4 asymmetric irregular fractures & diagonal slashes per tile (unique shape per tile, zero dark circle!)
        float o1 = (trHash(seed + 1.1) - 0.5) * 0.42;
        float o2 = (trHash(seed + 2.3) - 0.5) * 0.46;
        vec3 g1 = gashField(
          ps,
          vec2(o1 - 0.18, -0.82 + trHash(seed + 3.1) * 0.22),
          vec2(o2 + 0.16, 0.84 - trHash(seed + 4.7) * 0.22),
          mix(0.056, 0.072, isInferno),
          seed + 1.0
        );
        vec3 g2 = gashField(
          ps,
          vec2(-0.62 + trHash(seed + 5.9) * 0.35, -0.35 + trHash(seed + 6.3) * 0.35),
          vec2(0.45 + trHash(seed + 7.1) * 0.32, 0.48 - trHash(seed + 8.3) * 0.30),
          mix(0.042, 0.054, isInferno),
          seed + 7.4
        );
        vec3 g3 = gashField(
          ps,
          vec2(0.58 - trHash(seed + 9.2) * 0.30, -0.58 + trHash(seed + 10.4) * 0.30),
          vec2(-0.34 - trHash(seed + 11.1) * 0.30, 0.36 + trHash(seed + 12.7) * 0.30),
          mix(0.036, 0.046, isInferno),
          seed + 15.2
        );
        vec3 g4 = gashField(
          ps,
          vec2((trHash(seed + 13.5) - 0.5) * 0.7, (trHash(seed + 14.8) - 0.5) * 0.7),
          vec2((trHash(seed + 16.2) - 0.5) * 1.15, (trHash(seed + 17.6) - 0.5) * 1.15),
          0.030,
          seed + 24.8
        );

        float coreMask = clamp(max(max(g1.x, g2.x), max(g3.x, g4.x)), 0.0, 1.0);
        float inkMask = clamp(max(max(g1.y, g2.y), max(g3.y, g4.y)), 0.0, 1.0);
        float glowMask = clamp(max(max(g1.z, g2.z), max(g3.z, g4.z)), 0.0, 1.0);

        // Soft undulating thermal breath pulsing through the glowing seams
        float heatBreath = 0.84 + 0.16 * sin(uTime * 4.8 + vWorldXZ.x * 1.7 - vWorldXZ.y * 1.4 + seed);
        float detFlash = isDetonate * smoothstep(0.36, 0.0, lifeRatio) * (0.5 + 0.5 * sin(uTime * 26.0));

        vec3 inkBlack = vec3(0.048, 0.050, 0.058);
        vec3 energyAccent = mix(vec3(0.96, 0.72, 0.42), uEnergyColor, uHasTint * 0.86);
        energyAccent = mix(energyAccent, vec3(1.0, 0.34, 0.22), isInferno * 0.78);
        vec3 whiteHot = mix(vec3(1.0, 0.98, 0.94), vec3(1.0, 0.92, 0.78), isInferno * 0.5);

        vec3 col = energyAccent * heatBreath;
        col = mix(col, inkBlack, clamp(inkMask * 0.88 * (1.0 - coreMask * 0.7), 0.0, 1.0));
        col = mix(col, whiteHot, clamp(coreMask * 0.94 + detFlash * 0.65 * glowMask, 0.0, 1.0));

        float fadeIn = smoothstep(1.0, 0.90, lifeRatio);
        float fadeOut = smoothstep(0.0, 0.22, lifeRatio);
        float lifeFade = fadeIn * fadeOut;

        // ZERO dark puddle fill! Only the glowing fissures, crisp ink bevels, and subtle light bleed!
        float alpha = clamp((glowMask * 0.32 + inkMask * 0.74 + coreMask * 0.94 + detFlash * glowMask * 0.35) * lifeFade, 0.0, 0.92);
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

function createScytheGhostMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0x67e8f9) },
      uHasTint: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      varying vec3 vColor;
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.4, 1.0, 1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(instanceMatrix) * normal);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normal;
        #endif
        vViewNormal = normalize(normalMatrix * n);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      void main() {
        float alphaBase = clamp(vColor.r, 0.0, 0.95);
        if (alphaBase < 0.01) discard;
        float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 1.65);
        vec3 baseTint = mix(vec3(0.76, 0.94, 1.0), uEnergyColor, uHasTint);
        vec3 col = mix(baseTint, vec3(1.0), clamp(0.32 + fresnel * 0.58, 0.0, 1.0));
        float alpha = clamp(alphaBase * (0.58 + fresnel * 0.55), 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Delicate Rising Thermal Heat-Shimmer Veils (Sillage):
 * Translucent, softly trembling luminous convection wisps rising gently out of the fractured floor seams.
 */
function createTrailHeatMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uEnergyColor: { value: new THREE.Color(0xffffff) },
        uHasTint: { value: 0 },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 0.0, 0.0);
        #endif
        float seed = fract(vColor.b * 2.0) * 31.4;
        vec3 pos = position;
        // Gentle rising heat-haze horizontal tremble growing softly with height
        float sway = pos.y * 0.14;
        pos.x += sin(uTime * 4.4 + pos.y * 4.8 + seed) * sway;
        pos.z += cos(uTime * 3.7 + pos.y * 4.1 - seed) * sway * 0.85;
        #ifdef USE_INSTANCING
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
        #else
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      void main() {
        float lifeRatio = clamp(vColor.r, 0.0, 1.0);
        float isInferno = vColor.g;
        float isDetonate = step(0.5, vColor.b);
        float seed = fract(vColor.b * 2.0) * 31.4;

        float h = clamp(vUv.y, 0.0, 1.0);
        float u = vUv.x;

        // Soft undulating thermal convection filaments ascending gently from the fracture
        float waveU = u + sin(h * 7.5 - uTime * 3.4 + seed) * 0.08 + cos(h * 13.0 - uTime * 5.1) * 0.03;
        float wispA = pow(0.5 + 0.5 * sin(waveU * 14.0 + seed), 2.4);
        float wispB = pow(0.5 + 0.5 * sin(waveU * 25.0 - h * 4.5 + uTime * 2.2), 3.0);
        float shimmerWave = 0.55 + 0.45 * sin(h * 11.0 - uTime * 4.6 + seed);

        float endFade = smoothstep(0.0, 0.18, u) * smoothstep(1.0, 0.82, u);
        float vertFade = smoothstep(0.0, 0.10, h) * pow(1.0 - h, 1.75);
        float baseGlow = exp(-h * 5.8) * 0.65;
        float lifeFade = smoothstep(1.0, 0.88, lifeRatio) * smoothstep(0.0, 0.22, lifeRatio);
        float detPulse = isDetonate * smoothstep(0.36, 0.0, lifeRatio) * (0.5 + 0.5 * sin(uTime * 24.0));

        vec3 tint = mix(vec3(1.0, 0.86, 0.68), mix(vec3(0.96, 0.98, 1.0), uEnergyColor, 0.72), uHasTint);
        tint = mix(tint, vec3(1.0, 0.42, 0.24), isInferno * 0.72);
        vec3 col = mix(tint, vec3(1.0, 0.99, 0.96), clamp(baseGlow * 0.7 + detPulse * 0.5, 0.0, 1.0));

        float alpha = clamp(((wispA * 0.24 + wispB * 0.18) * shimmerWave + baseGlow * 0.28 + detPulse * 0.18) * endFade * vertFade * lifeFade, 0.0, 0.42);
        if (alpha < 0.008) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

function createVortexRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      ${opticalSpectrum(0)}

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0 || r < 0.14) discard;
        float ang = atan(p.y, p.x);
        float dir = vColor.b > 0.5 ? 1.0 : -1.0;
        float spiral = 0.5 + 0.5 * sin(ang * 3.0 + r * 11.0 * dir - uTime * 4.6);
        float fineSwirl = 0.5 + 0.5 * sin(ang * 6.0 - r * 18.0 * dir + uTime * 2.9);

        // Opaque dense accretion belt between center and outer edge, fading softly to transparent at outer rim
        float midBelt = exp(-pow((r - 0.52) * 4.3, 2.0));
        float innerEdge = smoothstep(0.16, 0.34, r);
        float outerSoftFade = pow(smoothstep(1.0, 0.56, r), 1.75);
        float innerPhoton = exp(-pow((r - 0.32) * 10.5, 2.0)) * 0.45;
        float beltDensity = (midBelt * (0.76 + 0.24 * spiral) + fineSwirl * midBelt * 0.22 + innerPhoton) * innerEdge * outerSoftFade;

        // Dynamic relativistic chromatic Doppler spectrum swirling around the event horizon (seamless 360° periodic loop)
        float normAng = (ang < 0.0 ? ang + 6.2831853 : ang) / 6.2831853;
        float dopplerPhase = fract(normAng * 1.0 + r * 1.25 * dir - uTime * 0.38);
        vec3 chromaticDoppler = spectrumColor(dopplerPhase);

        // vColor.r: 0=singularity (energy tint), 0.5=wormhole_in (cyan), 1.0=wormhole_out (violet-amber)
        vec3 baseTint = mix(vec3(0.84, 0.88, 1.0), uEnergyColor, uHasTint);
        vec3 portalIn = vec3(0.08, 0.85, 0.98);
        vec3 portalOut = vec3(0.82, 0.36, 0.98);
        vec3 tint = vColor.r < 0.25 ? baseTint : (vColor.r < 0.75 ? portalIn : portalOut);

        // Harmonic fusion: iridescent Doppler rainbow infused with player energy & portal accents
        vec3 accretionFlow = mix(chromaticDoppler, tint, 0.35);
        vec3 col = mix(accretionFlow, vec3(1.0), clamp(innerPhoton * 0.85 + spiral * midBelt * 0.22, 0.0, 1.0));
        float alpha = clamp(beltDensity * 0.94, 0.0, 0.90);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createGuillotineFrameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      void main() {
        // vColor.r = lock progress [0..1], vColor.g = isGrid (0 or 1), vColor.b = snap flash [0..1]
        float lockProg = clamp(vColor.r, 0.0, 1.0);
        float isGrid = step(0.5, vColor.g);
        float snapFlash = clamp(vColor.b, 0.0, 1.0);

        vec2 p = (vUv - 0.5) * 2.0; // [-1..1]
        vec2 ap = abs(p);
        float edgeDist = max(ap.x, ap.y);

        // Subtle ground architectural corner brackets + razor impact scar on snap
        float inCorner = step(0.72, min(ap.x, ap.y));
        float bracket = smoothstep(0.92, 0.965, edgeDist) * inCorner * (1.0 - smoothstep(0.99, 1.0, edgeDist));

        // Very subtle floor shadow tint ramping up right before blade drop
        float interiorFill = (0.03 + lockProg * 0.075 + snapFlash * 0.28) * step(edgeDist, 0.96);

        // Razor impact line on the floor along the cutting axis (sharpens dramatically on snap)
        float cutX = smoothstep(0.025 + snapFlash * 0.085, 0.003, ap.y) * mix(0.25 + 0.35 * lockProg, 1.0, snapFlash);
        float cutZ = isGrid * smoothstep(0.025 + snapFlash * 0.085, 0.003, ap.x) * mix(0.25 + 0.35 * lockProg, 1.0, snapFlash);

        float shape = clamp(bracket * 1.1 + max(cutX, cutZ) * (0.6 + snapFlash * 0.75) + interiorFill, 0.0, 1.0);
        if (shape < 0.01) discard;

        vec3 darkInk = vec3(0.11, 0.11, 0.14);
        vec3 tint = mix(vec3(0.96, 0.98, 1.0), uEnergyColor, uHasTint * 0.85);
        vec3 baseCol = mix(darkInk, tint, clamp(max(cutX, cutZ) * 0.85 + snapFlash * 0.9, 0.0, 1.0));
        vec3 col = mix(baseCol, vec3(1.0), snapFlash * 0.72);
        float alpha = clamp(shape * (0.48 + lockProg * 0.3 + snapFlash * 0.3), 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createResonanceHaloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      void main() {
        // vColor.r = crescendo intensity [0..1], vColor.g = life ratio [0..1]
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);
        float harmonicRipple = sin(r * 18.0 - uTime * 9.5 + vColor.r * 4.0) * 0.5 + 0.5;
        float outerRing = smoothstep(0.84, 0.92, r) * (1.0 - smoothstep(0.95, 1.0, r));
        float midRing = smoothstep(0.48, 0.54, r) * (1.0 - smoothstep(0.58, 0.64, r)) * (0.65 + 0.35 * sin(angle * 6.0 + uTime * 6.0));
        float waves = harmonicRipple * smoothstep(1.0, 0.25, r) * 0.38;

        float mask = clamp(outerRing * 1.15 + midRing * 0.8 + waves, 0.0, 1.0);
        if (mask < 0.02) discard;

        // Colorful fractal spectral diffraction along harmonic ripples and angular interference
        float diffPhase = r * 2.4 + angle * 0.48 - uTime * 0.85 + vColor.r * 0.65;
        vec3 spectrum = 0.54 + 0.46 * cos(6.28318 * (diffPhase + vec3(0.0, 0.33, 0.67)));
        vec3 baseTint = mix(spectrum, mix(spectrum, uEnergyColor, 0.52), uHasTint);
        vec3 col = mix(baseTint, vec3(1.0, 0.96, 0.84), vColor.r * 0.35 + outerRing * 0.25);
        float alpha = mask * (0.55 + 0.35 * vColor.g);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createFractalDiffractionMirrorMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vInstData;
      void main() {
        vLocalPos = position;
        #ifdef USE_INSTANCING_COLOR
          vInstData = instanceColor;
        #else
          vInstData = vec3(1.0, 0.0, 0.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
        #endif
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vInstData;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      void main() {
        // vInstData: r = hpRatio [0..1], g = pulseFlash [0..1], b = per-clone spectral phase
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 1.75);

        // Multi-octave 3D fractal folding for crisp kaleidoscopic diffraction bands across mirror facets
        vec3 p = vLocalPos * 2.15;
        float f1 = abs(fract(p.x + p.y - p.z + uTime * 0.22 + vInstData.b) - 0.5) * 2.0;
        float f2 = abs(fract((p.x * 2.1 - p.z * 1.9 + p.y * 1.6) - uTime * 0.34) - 0.5) * 2.0;
        float f3 = abs(fract((f1 + f2) * 2.4 + ndotv * 1.2) - 0.5) * 2.0;
        float fractalPattern = f1 * 0.45 + f2 * 0.35 + f3 * 0.20;

        // Sharp geometric cube-edge bezel glow
        vec3 aPos = abs(vLocalPos);
        float edgeMetric = max(min(aPos.x, aPos.y), max(min(aPos.y, aPos.z), min(aPos.x, aPos.z)));
        float edgeBezel = smoothstep(0.56, 0.72, edgeMetric);

        // Vivid full-spectrum chromatic diffraction (magenta, gold, emerald, cyan, violet, rose)
        float phase = fractalPattern * 1.45 + fresnel * 1.15 + uTime * 0.38 + vInstData.b * 1.7;
        vec3 rainbow = 0.52 + 0.48 * cos(6.28318 * (phase + vec3(0.0, 0.33, 0.67)));
        vec3 rainbowHi = 0.58 + 0.42 * cos(6.28318 * (phase * 1.6 + 0.22 + vec3(0.15, 0.48, 0.82)));

        // Keep vivid multi-color fractal diffraction primary, gently harmonizing with custom energy skin if set
        vec3 spectral = mix(rainbow, rainbowHi, f3 * 0.55 + edgeBezel * 0.45);
        vec3 col = mix(spectral, mix(spectral, uEnergyColor, 0.32), uHasTint);

        // Bright prismatic specular shimmer along facets & bezels + pulse flash on taunt/fire
        float facetSpark = pow(clamp(1.0 - abs(f2 - 0.5) * 2.0, 0.0, 1.0), 3.0);
        col += vec3(1.0) * (edgeBezel * 0.48 + facetSpark * 0.26 + vInstData.g * 0.38);

        // Subtle glass translucency that stays crisp & luminous over light or dark arenas
        float hpDim = 0.74 + vInstData.r * 0.26;
        float alpha = clamp((0.36 + fresnel * 0.42 + edgeBezel * 0.36 + vInstData.g * 0.16) * hpDim, 0.28, 0.94);

        gl_FragColor = vec4(col * hpDim, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createEnemyTelegraphMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;

      void main() {
        // Tactical thin dashed targeting sightline — unmistakably distinct from the thick solid fired beam!
        // vColor.r = charge [0..1], vColor.g = pattern style (0=standard/sniper, 0.5=sweep, 1=burst), vColor.b = sweep sign
        float charge = clamp(vColor.r, 0.0, 1.0);
        float patternCode = vColor.g;
        float sweepSign = vColor.b > 0.5 ? 1.0 : -1.0;

        float across = abs(vUv.x - 0.5) * 2.0;
        float signedX = (vUv.x - 0.5) * 2.0;
        float ends = smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.94, vUv.y);

        // Razor-thin dashed center sightline (NO glowing white plasma core!)
        float isSweep = step(0.28, patternCode) * step(patternCode, 0.72);
        float isBurst = step(0.75, patternCode);
        float dashFreq = mix(26.0, 44.0, isBurst);
        float dashPhase = vUv.y * dashFreq - uTime * mix(6.5, 14.0, charge);
        // Directional chevron offset on sweeping telegraphs so player sees sweep direction before firing
        dashPhase += isSweep * signedX * sweepSign * 0.55;
        float dashMask = smoothstep(0.28, 0.42, fract(dashPhase));
        float centerThread = smoothstep(0.28, 0.06, across) * dashMask;

        // Bright converging outer calibration brackets that close inward as charge -> 1
        float railPos = mix(0.88, 0.22, charge);
        float railLine = smoothstep(0.14, 0.03, abs(across - railPos));
        float railTicks = smoothstep(0.38, 0.54, fract(vUv.y * 14.0 - uTime * 4.5));
        float rails = railLine * mix(0.56, 0.96, railTicks);

        // Urgency strobe only in final locked lock-on window
        float locked = smoothstep(0.66, 0.78, charge);
        float blink = mix(0.92, 0.65 + 0.35 * sin(uTime * 34.0), locked);

        vec3 aimAmber = vec3(1.0, 0.68, 0.14);
        vec3 sweepOrange = vec3(1.0, 0.48, 0.08);
        vec3 lockCrimson = vec3(1.0, 0.14, 0.26);
        vec3 baseCol = mix(aimAmber, sweepOrange, isSweep);
        vec3 col = mix(baseCol, lockCrimson, clamp(locked * 0.85 + isBurst * 0.45, 0.0, 1.0));

        float patternAlpha = clamp(centerThread * 0.96 + rails * 0.68, 0.0, 1.0);
        float alpha = patternAlpha * ends * blink * mix(0.68, 0.96, charge);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createLightningShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      float hash1(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      float zigOffset(float y, float seed, float freq) {
        float t = y * freq;
        float i = floor(t);
        float f = fract(t);
        float a = hash1(i + seed) * 2.0 - 1.0;
        float b = hash1(i + 1.0 + seed) * 2.0 - 1.0;
        return mix(a, b, f);
      }

      void main() {
        float seed = vColor.r * 57.0 + floor(uTime * 26.0) * 13.7;
        float endPin = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
        float mainPath = 0.5
          + zigOffset(vUv.y, seed, 9.0) * 0.24 * endPin
          + zigOffset(vUv.y, seed * 1.7, 23.0) * 0.09 * endPin;
        float forkPath = 0.5
          + zigOffset(vUv.y, seed + 41.3, 12.0) * 0.34 * endPin;

        float dMain = abs(vUv.x - mainPath);
        float dFork = abs(vUv.x - forkPath);

        // vUv.y = 1.0 is start (x1,z1), vUv.y = 0.0 is far tip (x2,z2)
        float isSpasm = 1.0 - step(0.7, vColor.g);
        float tipTaper = mix(smoothstep(0.0, 0.20, vUv.y), smoothstep(0.0, 0.55, vUv.y), isSpasm);
        float widthScale = mix(0.32, 1.0, tipTaper);
        float dMainTapered = dMain / widthScale;
        float dForkTapered = dFork / max(0.42, widthScale);

        float core = exp(-dMainTapered * dMainTapered * 420.0);
        float corona = exp(-dMainTapered * dMainTapered * 42.0) * 0.78 + exp(-dForkTapered * dForkTapered * 130.0) * 0.46;
        float contrastHalo = exp(-dMainTapered * dMainTapered * 18.0) * 0.52;
        float startFade = smoothstep(1.0, 0.94, vUv.y);
        float tipFade = mix(smoothstep(0.0, 0.14, vUv.y), pow(smoothstep(0.0, 0.42, vUv.y), 1.15), isSpasm);
        float ends = startFade * tipFade;

        // Dark cobalt/indigo outer contrast corona in Prism Classic so lightning pops crisply on light concrete!
        float isEchoArc = 1.0 - step(0.65, vColor.b);
        vec3 echoOuter = vec3(0.10, 0.32, 0.62);
        vec3 echoMid = vec3(0.45, 0.88, 1.0);
        vec3 outerDark = mix(mix(vec3(0.09, 0.14, 0.36), uEnergyColor * 0.35, uHasTint), echoOuter, isEchoArc);
        vec3 midArc = mix(mix(vec3(0.32, 0.68, 1.0), uEnergyColor * 1.15, uHasTint), echoMid, isEchoArc);
        vec3 col = mix(outerDark, midArc, clamp(corona * 1.15, 0.0, 1.0));
        col = mix(col, vec3(1.0, 0.99, 1.0), clamp(core * 1.35, 0.0, 1.0));
        float alpha = clamp((core + corona + contrastHalo) * ends, 0.0, 1.0) * mix(1.0, 0.72, isEchoArc);

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createFlareMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float core = exp(-r * r * 14.0);
        float halo = exp(-r * r * 3.5) * 0.55;
        float rays = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.2)
                   + exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.2);
        float mask = smoothstep(1.0, 0.35, r);

        float isEnemy = step(vColor.g, 0.45) * step(0.6, vColor.r);
        float isEcho = step(0.7, vColor.b) * step(vColor.r, 0.45);
        vec3 baseTint = mix(vec3(0.95, 0.97, 1.0), uEnergyColor, uHasTint);
        vec3 prismCol = mix(baseTint, vec3(1.0), clamp(core + rays * 0.5, 0.0, 1.0));
        vec3 echoCol = mix(vec3(0.24, 0.78, 1.0), vec3(0.82, 0.96, 1.0), clamp(core + rays * 0.5, 0.0, 1.0));
        vec3 enemyCol = mix(vec3(0.95, 0.14, 0.22), vec3(1.0, 0.94, 0.9), clamp(core + rays * 0.4, 0.0, 1.0));
        vec3 col = mix(mix(prismCol, echoCol, isEcho), enemyCol, isEnemy);
        float alpha = clamp((core + halo + rays * 0.55) * mask * mix(1.0, 0.68, isEcho), 0.0, 1.0);

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createConstellationStarMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      uniform float uTime;

      ${opticalSpectrum(0)}

      float sdHex(vec2 p, float r) {
        const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
        p = abs(p);
        p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
        p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
        return length(p) * sign(p.y);
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float isLit = vColor.r;
        float power = vColor.g;
        float seed = vColor.b * 12.56;

        // Pure luminous white orb with wide white surface and soft borderless glow
        float whiteCore = smoothstep(0.56, 0.22, r);
        float innerBloom = exp(-r * r * 5.4);
        float outerGlow = exp(-r * r * 3.1) * (0.46 + power * 0.16 + isLit * 0.22);

        // Subtle optical lens flare & translucent hexagonal bokeh ghosts (lightweight, borderless)
        float flareAng = 0.62 + seed * 0.12 + uTime * 0.04;
        float cf = cos(flareAng), sf = sin(flareAng);
        vec2 q = vec2(p.x * cf - p.y * sf, p.x * sf + p.y * cf);
        float diagStreak = exp(-abs(q.y) * 9.5) * exp(-abs(q.x) * 2.4) * (0.18 + isLit * 0.16);
        float hex1 = smoothstep(0.03, -0.02, sdHex(q - vec2(0.46, 0.06), 0.14)) * (0.14 + isLit * 0.12);
        float hex2 = smoothstep(0.025, -0.02, sdHex(q + vec2(0.52, 0.05), 0.10)) * (0.12 + isLit * 0.10);

        float ang = atan(p.y, p.x) / 6.28318 + 0.5;
        vec3 prismHalo = mix(vec3(1.0), spectrumColor(fract(ang + seed * 0.08 + uTime * 0.05)), 0.40);
        vec3 bokehCol = mix(vec3(0.42, 0.96, 0.84), vec3(0.88, 0.65, 1.0), 0.35);
        vec3 col = mix(prismHalo, bokehCol, clamp((hex1 + hex2) * 2.2, 0.0, 0.65));
        col = mix(col, vec3(1.0), clamp(whiteCore + innerBloom * 0.86 + diagStreak * 0.6, 0.0, 1.0));

        float radialClip = smoothstep(1.0, 0.42, r);
        float alpha = clamp((whiteCore * 0.98 + innerBloom * 0.72 + outerGlow + diagStreak + hex1 + hex2) * radialClip, 0.0, 1.0);

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createPrismaticRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vColor;
      void main() {
        vLocalPos = position;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vLocalPos;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      ${opticalSpectrum(0)}

      void main() {
        float rDist = length(vLocalPos.xz);
        float ang = atan(vLocalPos.z, vLocalPos.x);
        // Subtle organic angular breakup so shockwaves never look like flat sterile radar rings
        float angJitter = 0.016 * sin(ang * 7.0 + uTime * 4.0) + 0.010 * cos(ang * 13.0 - uTime * 6.5);
        float rNorm = clamp((rDist - 0.16) / 0.84 + angJitter, 0.0, 1.0);
        float lifeFade = smoothstep(0.0, 0.30, clamp(vColor.g, 0.0, 1.0));

        float frontCrest = exp(-pow((rNorm - 0.89) * 20.0, 2.0));
        float outerInkRim = exp(-pow((rNorm - 0.95) * 26.0, 2.0));
        float vacuumTrough = exp(-pow((rNorm - 0.78) * 14.0, 2.0));
        float midWave = exp(-pow((rNorm - 0.60) * 11.0, 2.0)) * 0.62;
        float ripples = (0.5 + 0.5 * sin(rNorm * 34.0 - uTime * 20.0 + ang * 2.0))
          * smoothstep(0.10, 0.45, rNorm)
          * smoothstep(0.90, 0.56, rNorm) * 0.30;

        float waveEnvelope = clamp(frontCrest + midWave + ripples, 0.0, 1.2);

        float isEchoRing = step(vColor.r, 0.12);
        float isEnemyBlast = step(0.32, vColor.r) * step(vColor.r, 0.56);
        float isVermilion = step(0.85, vColor.r);
        float isBrass = step(0.55, vColor.r) * (1.0 - isVermilion);
        // High-contrast prismatic rainbow dispersion without double-whitening wash-out (seamless 360° periodic loop)
        float normAng = (ang < 0.0 ? ang + 6.2831853 : ang) / 6.2831853;
        float prismU = fract(rNorm * 1.45 + normAng * 1.0 - uTime * 0.22);
        vec3 prismCol = spectrumColor(prismU);
        vec3 whiteRing = mix(prismCol, vec3(1.0), frontCrest * 0.42);
        vec3 tintedRing = mix(uEnergyColor * 0.92, uEnergyColor * 1.22, frontCrest);
        vec3 playerTint = mix(whiteRing, tintedRing, uHasTint);
        vec3 echoShock = mix(vec3(0.24, 0.78, 1.0), vec3(0.82, 0.96, 1.0), frontCrest);
        vec3 enemyBlastShock = mix(vec3(0.88, 0.08, 0.22), vec3(1.0, 0.52, 0.14), frontCrest);
        vec3 goldShock = mix(vec3(0.98, 0.72, 0.12), vec3(1.0, 0.95, 0.65), frontCrest);
        vec3 vermilionShock = mix(vec3(0.95, 0.12, 0.26), vec3(1.0, 0.68, 0.22), frontCrest);
        vec3 waveTint = mix(mix(playerTint, goldShock, isBrass), vermilionShock, isVermilion);
        waveTint = mix(waveTint, enemyBlastShock, isEnemyBlast);
        waveTint = mix(waveTint, echoShock, isEchoRing);

        float causticLobes = pow(abs(cos(ang * 3.0 + uTime * 1.4)), 8.0) * frontCrest;
        vec3 col = mix(waveTint, vec3(1.0, 0.99, 0.98), clamp(frontCrest * 0.26 + causticLobes * 0.48, 0.0, 0.72) * (1.0 - isEnemyBlast * 0.5));
        // Crisp dark architectural ink trough & leading edge (intense black-crimson contrast for enemy blasts)
        vec3 inkRimCol = mix(vec3(0.05, 0.055, 0.09), vec3(0.04, 0.01, 0.02), isEnemyBlast);
        col = mix(col, inkRimCol, clamp(vacuumTrough * mix(0.62, 0.88, isEnemyBlast) + outerInkRim * mix(0.55, 0.92, isEnemyBlast), 0.0, 0.92));

        float edgeFade = smoothstep(0.0, 0.08, rNorm) * smoothstep(1.0, 0.92, rNorm);
        float extFade = clamp(vColor.b, 0.0, 1.0);
        float alpha = clamp((waveEnvelope * 0.92 + vacuumTrough * 0.36 + outerInkRim * 0.42 + causticLobes * 0.38) * edgeFade * lifeFade * extFade * mix(1.0, 0.62, isEchoRing), 0.0, 1.0);

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createSphereWaveMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergyColor: { value: new THREE.Color(0xffffff) },
      uHasTint: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    vertexShader: `
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      varying vec3 vColor;
      void main() {
        vLocalPos = position;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(instanceMatrix) * normal);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normal;
        #endif
        vViewNormal = normalize(normalMatrix * n);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      varying vec3 vColor;
      uniform float uTime;
      uniform vec3 uEnergyColor;
      uniform float uHasTint;

      ${opticalSpectrum(0)}

      void main() {
        float lifeFade = smoothstep(0.0, 0.36, clamp(vColor.g, 0.0, 1.0));
        vec3 viewDir = normalize(vViewPos);
        float ndotv = abs(dot(normalize(vViewNormal), viewDir));
        float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 1.65);
        float outerDarkEdge = smoothstep(0.76, 0.96, 1.0 - clamp(ndotv, 0.0, 1.0));
        float baseSoft = smoothstep(0.0, 0.12, vLocalPos.y);
        float band = 0.86 + 0.14 * sin(vLocalPos.y * 18.0 - uTime * 14.0);

        float isEchoDome = step(vColor.r, 0.12);
        float isEnemyDome = step(0.32, vColor.r) * step(vColor.r, 0.56);
        float specU = fract(ndotv * 1.35 + vLocalPos.y * 0.65 + uTime * 0.25);
        vec3 prismDome = mix(vec3(0.92, 0.95, 1.0), spectrumColor(specU), 0.74 * fresnel);
        vec3 baseCol = mix(prismDome, uEnergyColor * 1.15, uHasTint);
        vec3 echoDome = mix(vec3(0.24, 0.78, 1.0), vec3(0.84, 0.97, 1.0), fresnel);
        vec3 enemyDome = mix(vec3(0.88, 0.08, 0.20), vec3(0.18, 0.02, 0.04), fresnel * 0.5);
        baseCol = mix(baseCol, enemyDome, isEnemyDome);
        baseCol = mix(baseCol, echoDome, isEchoDome);
        vec3 col = mix(baseCol, vec3(1.0), fresnel * 0.28 * (1.0 - isEnemyDome)) * band;
        // Crisp dark architectural contour right on the outer silhouette so 3D domes read sharply on light floors
        col = mix(col, mix(vec3(0.06, 0.07, 0.11), vec3(0.03, 0.01, 0.02), isEnemyDome), outerDarkEdge * mix(0.48, 0.85, isEnemyDome));
        float extFade = clamp(vColor.b, 0.0, 1.0);
        float alpha = clamp((0.06 + fresnel * 0.48 + outerDarkEdge * 0.16) * baseSoft * lifeFade * extFade * mix(1.0, 0.64, isEchoDome), 0.0, 0.58);

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createPerlinFogOverlayMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCamOffset: { value: new THREE.Vector2(0, 0) },
      uDensity: { value: 0 },
      uFogReveal: { value: 0 },
      uNoiseScale: { value: 0.055 },
      uWindSpeed: { value: 1.0 },
      uDetail: { value: 0.35 },
      uMinAlpha: { value: 0.0 },
      uMaxAlpha: { value: 0.54 },
      uFogColor: { value: new THREE.Color(0xdad4c6) },
      uLowQuality: { value: 0.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vWorldXZ;
      uniform vec2 uCamOffset;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldXZ = worldPos.xz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      varying vec2 vWorldXZ;
      uniform float uTime;
      uniform vec2 uCamOffset;
      uniform float uDensity;
      uniform float uFogReveal;
      uniform float uNoiseScale;
      uniform float uWindSpeed;
      uniform float uDetail;
      uniform float uMinAlpha;
      uniform float uMaxAlpha;
      uniform vec3 uFogColor;
      uniform float uLowQuality;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p = p * 2.08 + vec2(13.4, 7.1);
          a *= 0.5;
        }
        return v;
      }

      float fbmFast(vec2 p) {
        return 0.66 * noise2(p) + 0.34 * noise2(p * 2.08 + vec2(13.4, 7.1));
      }

      void main() {
        if (uDensity <= 0.001 || uFogReveal <= 0.001) discard;
        float wt = uTime * uWindSpeed;
        vec2 baseUv = vWorldXZ * uNoiseScale;
        float fineGrain;
        float n;
        if (uLowQuality > 0.5) {
          vec2 uvFast = baseUv + vec2(wt * 0.17, -wt * 0.11);
          fineGrain = noise2(vWorldXZ * (uNoiseScale * 3.6) + vec2(wt * 0.32, -wt * 0.22));
          n = fbmFast(uvFast) * 0.78 + fineGrain * 0.22;
        } else {
          // Domain-warped circulating wind streams for huge macro drifting cloud banks
          vec2 warp = vec2(
            fbm(baseUv * 0.78 + vec2(wt * 0.11, -wt * 0.07)),
            fbm(baseUv * 0.78 + vec2(-wt * 0.09, wt * 0.10) + vec2(5.2, 1.3))
          );
          vec2 uv1 = baseUv + (warp - 0.5) * 1.25 + vec2(wt * 0.19, -wt * 0.12);
          vec2 uv2 = baseUv * 1.85 - (warp - 0.5) * 0.65 + vec2(-wt * 0.14, wt * 0.16);
          fineGrain = noise2(vWorldXZ * (uNoiseScale * 5.8) + vec2(wt * 0.45, -wt * 0.32));
          n = fbm(uv1) * 0.58 + fbm(uv2) * 0.30 + fineGrain * (0.12 + uDetail * 0.20);
        }
        float distCenter = length(vWorldXZ - uCamOffset);
        float innerR = mix(34.0, 2.2, uFogReveal);
        float outerR = mix(54.0, 11.5, uFogReveal);
        float playerClear = smoothstep(innerR, outerR, distCenter);
        float useRange = step(0.001, uMinAlpha);
        float cloud = smoothstep(mix(0.45, 0.32, useRange), mix(0.84, 0.74, useRange), n);
        float wispBreakup = mix(1.0, mix(0.62, 0.84, useRange) + mix(0.38, 0.16, useRange) * fineGrain, uDetail);
        float shaped = clamp(cloud * wispBreakup, 0.0, 1.0);

        // Periodic massive blinding sand-fog mega-banks in Fog Desert reaching 90-95% opacity
        float macroBank = fbm(vWorldXZ * (uNoiseScale * 0.46) + vec2(wt * 0.085, -wt * 0.055));
        float bankSurge = smoothstep(0.46, 0.74, macroBank);
        float desertShaped = clamp(max(shaped, bankSurge * 0.98), 0.0, 1.0);

        float legacyAlpha = shaped * uDensity * mix(0.24 * uFogReveal, 1.0, playerClear);
        float rangedAlpha = mix(uMinAlpha, uMaxAlpha, desertShaped) * uFogReveal;
        float clearFactor = mix(mix(0.46, 0.90, bankSurge), 1.0, playerClear);
        float desertAlpha = mix(uMinAlpha * uFogReveal, rangedAlpha, clearFactor);
        float alpha = mix(legacyAlpha, desertAlpha, useRange);
        gl_FragColor = vec4(uFogColor, clamp(alpha, 0.0, uMaxAlpha));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createPostDistortionMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uAspect: { value: 1 },
      uChronos: { value: 0 },
      uWhiteFlash: { value: 0 },
      uGrain: { value: 0 },
      uAstigmatism: { value: 1.0 },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uPulse;
      uniform float uAspect;
      uniform float uChronos;
      uniform float uWhiteFlash;
      uniform float uGrain;
      uniform float uAstigmatism;

      void main() {
        vec2 centered = vUv - 0.5;
        vec2 aspectCorr = vec2(centered.x * uAspect, centered.y);
        float dist = length(aspectCorr);
        vec2 dir = dist > 0.0001 ? centered / dist : vec2(0.0);

        float wave = sin(dist * 26.0 - uTime * 17.0) * uPulse * 0.004 * smoothstep(0.18, 0.65, dist);
        vec2 baseUv = clamp(vUv + dir * wave, 0.001, 0.999);

        float ca = uPulse * 0.0015 * smoothstep(0.24, 0.78, dist);
        vec2 rUv = clamp(baseUv + dir * ca, 0.001, 0.999);
        vec2 bUv = clamp(baseUv - dir * ca, 0.001, 0.999);

        float r = texture2D(tDiffuse, rUv).r;
        float g = texture2D(tDiffuse, baseUv).g;
        float b = texture2D(tDiffuse, bUv).b;
        vec3 col = vec3(r, g, b);

        // Subtle astigmatic diagonal light-halo streaks on luminous elements only (keeps geometry 100% sharp)
        if (uAstigmatism > 0.001) {
          float safeAspect = max(0.5, uAspect);
          vec2 astigStep = vec2(0.84 / safeAspect, 0.54) * 0.0034 * uAstigmatism;

          vec3 sP1 = texture2D(tDiffuse, clamp(baseUv + astigStep, 0.001, 0.999)).rgb;
          vec3 sN1 = texture2D(tDiffuse, clamp(baseUv - astigStep, 0.001, 0.999)).rgb;
          vec3 sP2 = texture2D(tDiffuse, clamp(baseUv + astigStep * 2.4, 0.001, 0.999)).rgb;
          vec3 sN2 = texture2D(tDiffuse, clamp(baseUv - astigStep * 2.4, 0.001, 0.999)).rgb;
          vec3 sP3 = texture2D(tDiffuse, clamp(baseUv + astigStep * 4.2, 0.001, 0.999)).rgb;
          vec3 sN3 = texture2D(tDiffuse, clamp(baseUv - astigStep * 4.2, 0.001, 0.999)).rgb;

          vec3 gP1 = sP1 * smoothstep(0.76, 0.98, max(sP1.r, max(sP1.g, sP1.b)));
          vec3 gN1 = sN1 * smoothstep(0.76, 0.98, max(sN1.r, max(sN1.g, sN1.b)));
          vec3 gP2 = sP2 * smoothstep(0.78, 0.99, max(sP2.r, max(sP2.g, sP2.b)));
          vec3 gN2 = sN2 * smoothstep(0.78, 0.99, max(sN2.r, max(sN2.g, sN2.b)));
          vec3 gP3 = sP3 * smoothstep(0.82, 1.00, max(sP3.r, max(sP3.g, sP3.b)));
          vec3 gN3 = sN3 * smoothstep(0.82, 1.00, max(sN3.r, max(sN3.g, sN3.b)));

          vec3 streakHalo =
            (gP1 + gN1) * 0.24 +
            (gP2 + gN2) * 0.16 +
            (gP3 + gN3) * 0.10;
          col = min(vec3(1.0), col + streakHalo * (1.0 - col * 0.78) * 0.26);
        }

        // Subtle cool desaturated cyan time-freeze atmosphere & edge vignette during Chronos Stasis
        if (uChronos > 0.005) {
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          vec3 cooled = mix(col, vec3(luma) * vec3(0.86, 0.97, 1.08), uChronos * 0.36);
          float vig = smoothstep(0.38, 0.92, dist) * uChronos;
          col = mix(cooled, vec3(0.06, 0.62, 0.78), vig * 0.24);
        }

        if (uWhiteFlash > 0.001) {
          col = mix(col, vec3(1.0), clamp(uWhiteFlash, 0.0, 1.0));
        }

        // Animated 35mm cinema film grain (active during the opening cinematic)
        if (uGrain > 0.001) {
          float gSeed = dot(
            gl_FragCoord.xy + vec2(fract(uTime * 19.31) * 113.0, fract(uTime * 27.73) * 97.0),
            vec2(12.9898, 78.233)
          );
          float grain = fract(sin(gSeed) * 43758.5453) - 0.5;
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          float grainEnv = mix(0.95, 0.35, clamp(luma * luma, 0.0, 1.0));
          col = clamp(col + grain * uGrain * grainEnv, 0.0, 1.0);
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

interface OutlinedInstancedPool {
  main: THREE.InstancedMesh;
  outline: THREE.InstancedMesh;
}

export class MonolithSceneRenderer {
  readonly isSoftwareGl: boolean;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;
  public screenShakeEnabled = true;

  private qualityPreset: GraphicsQualityPreset = 'high';
  private qualityConfig: GraphicsQualityConfig = GRAPHICS_QUALITY_CONFIGS.high;
  // Smooth continuous visual quality transition state (eliminates mid-frame resize/shader-recompile flicker)
  private smoothDpr = 1;
  private targetDpr = 1;
  private dprStepCooldown = 0;
  private frameCount = 0;
  private fpsSampleTime = 0;
  private measuredFps = 60;
  private measuredFrameMs = 16.6;
  private shadowSkipCounter = 0;
  private lastShadowCamX = 0;
  private lastShadowCamZ = 0;
  private smoothShadowFactor = 1;
  private smoothFogQualityFactor = 1;
  private smoothAstigmatismFactor = 1;
  private smoothEnemyOutlineFactor = 1;
  private smoothShardOutlineFactor = 1;
  private lastFrustumHalfH = -1;
  private lastFrustumW = -1;
  private lastFrustumH = -1;
  private lastPlinthX = Number.NaN;
  private lastPlinthZ = Number.NaN;
  private lastPlinthArena: SpawnArenaId | '' = '';
  private lastPlinthSeed = -1;
  private lastPlinthCull = false;
  private plinthCacheDirty = true;
  private lastGpuRenderMs = 0;

  private container: HTMLElement;
  private keyLight: THREE.DirectionalLight;
  private floorMesh: THREE.Mesh;
  private floorTex: THREE.CanvasTexture;
  private shadowTex: THREE.CanvasTexture;
  private hollowShadowTex: THREE.CanvasTexture;
  private toonGradient: THREE.DataTexture;
  private outlineMat: THREE.MeshBasicMaterial;

  // Post-process chromatic distortion & ripple target (Hardware GPU)
  private rtScene: THREE.WebGLRenderTarget | null = null;
  private postScene: THREE.Scene | null = null;
  private postCamera: THREE.OrthographicCamera | null = null;
  private postMat: THREE.ShaderMaterial | null = null;

  private hemiLight!: THREE.HemisphereLight;
  private pillarPool: OutlinedInstancedPool;
  private spirePool: OutlinedInstancedPool;
  private anchorPool: OutlinedInstancedPool;
  private anchorMat: THREE.MeshToonMaterial;

  // Arena-specific pools, procedural floor holes & fog layer
  private tallColumnPool: OutlinedInstancedPool;
  private floorHoleUniforms: FloorHoleUniforms = {
    uHolesEnabled: { value: 0 },
    uHoleOffset: { value: new THREE.Vector2(0, 0) },
    uHoleTime: { value: 0 },
    uFloorDetail: { value: 1 },
    uGlitchIntensity: { value: 0 },
  };
  private fogOverlayMesh: THREE.Mesh;
  private fogOverlayMat: THREE.ShaderMaterial;
  private abyssLight: THREE.PointLight;

  // Craters, Barriers, Monolith Ground Fissures, Locked Constellation Spheres & 0 HP Tesseract Death Spikes
  private craterPool: THREE.InstancedMesh;
  private barrierPool: OutlinedInstancedPool;
  private monolithCrackPool: THREE.InstancedMesh;
  private lockedSpherePool: OutlinedInstancedPool;
  private weaponPlinthPool: OutlinedInstancedPool;
  private weaponPylonSpirePool: OutlinedInstancedPool;
  private weaponPylonHaloPool: THREE.InstancedMesh;
  private weaponCrystalPool: OutlinedInstancedPool;
  private deathSpikePool: THREE.InstancedMesh;

  // Hollow Wireframe-Border 4D Tesseract Player + X-Ray Occlusion Silhouette + Enchantment Aura
  private tesseractGroup: THREE.Group;
  private tesseractEdgeInst: THREE.InstancedMesh;
  private tesseractInnerEdgeInst: THREE.InstancedMesh;
  private tesseractJointInst: THREE.InstancedMesh;
  private tesseractXrayInst: THREE.InstancedMesh;
  private tesseractEnchantAuraInst: THREE.InstancedMesh;
  private tesseractEdgeMat: THREE.MeshPhysicalMaterial;
  private tesseractEnchantUniforms = {
    uEnchantActive: { value: 0 },
    uEnchantTime: { value: 0 },
    uEnchantColor: { value: new THREE.Color(0xa855f7) },
    uEnchantRainbow: { value: 0 },
    uEnchantIsBiColor: { value: 0 },
    uEnchantSecondaryColor: { value: new THREE.Color(0xffffff) },
  };
  private tesseractEnchantAuraMat: THREE.ShaderMaterial;
  private tesseractEnvMap: THREE.Texture | null = null;
  private tesseractInnerMat: THREE.MeshBasicMaterial;
  private tesseractXrayMat: THREE.MeshBasicMaterial;
  private tesseractShadowMesh: THREE.Mesh;
  private projected4D: THREE.Vector3[] = Array.from({ length: 16 }, () => new THREE.Vector3());

  // Player-tinted attack materials (never tint enemies!)
  private playerLanceMat: THREE.MeshToonMaterial;
  private playerScytheMat: THREE.MeshPhysicalMaterial;
  private scytheOutlineMat: THREE.MeshBasicMaterial;
  private playerDiscMat: THREE.MeshToonMaterial;
  private playerOrbitMat: THREE.MeshToonMaterial;
  private playerFamiliarMat: THREE.MeshToonMaterial;
  private playerFamiliarBoltMat: THREE.MeshBasicMaterial;
  private playerPylonMat: THREE.MeshToonMaterial;
  private playerPylonOrbMat: THREE.MeshBasicMaterial;

  // Borderless Colored Mini-Tesseract Powerups (White=Nova, Red=Magnet, Green=Heal, Yellow=Cadence)
  private relicEdgeInst: THREE.InstancedMesh;
  private relicCoreInst: THREE.InstancedMesh;
  private relicColoredMat: THREE.MeshBasicMaterial;
  private relicProjected4D: THREE.Vector3[] = Array.from(
    { length: 16 },
    () => new THREE.Vector3()
  );

  // Translucent 4D Mirror Clone (True Full-Scale Player Tesseract Double)
  private cloneGroup!: THREE.Group;
  private cloneEdgeInst!: THREE.InstancedMesh;
  private cloneInnerEdgeInst!: THREE.InstancedMesh;
  private cloneJointInst!: THREE.InstancedMesh;
  private cloneShadowMesh!: THREE.Mesh;
  private cloneEdgeMat!: THREE.MeshStandardMaterial;
  private cloneInnerMat!: THREE.MeshBasicMaterial;
  private cloneProjected4D: THREE.Vector3[] = Array.from(
    { length: 16 },
    () => new THREE.Vector3()
  );

  // Dynamic Recycled Composite Boss Rig Pool (supports all 15 Arena Colossi & multi-boss fights)
  private bossLightMat!: THREE.MeshToonMaterial;
  private bossRigPool: BossRigInstance[] = [];

  private bossWhiteMat: THREE.MeshToonMaterial;
  private bossBodyMat: THREE.MeshToonMaterial;
  private bossFractureUniform = { value: 0 };
  private bossGlitchUniform = { value: 0 };
  private fractureTimeUniform = { value: 0 };
  private bossAccentMat: THREE.MeshBasicMaterial;

  // Instanced Pools with Inverted Hulls, HP Fracture & Glitch Scanline Buffers
  private enemyPools: Record<StandardEnemyKind, OutlinedInstancedPool>;
  private enemyFractureAttrs: Record<StandardEnemyKind, THREE.InstancedBufferAttribute>;
  private enemyGlitchAttrs: Record<StandardEnemyKind, THREE.InstancedBufferAttribute>;
  private chimeraCrownPools: Record<ChimeraCrownKind, OutlinedInstancedPool>;
  private chimeraCrownCounts: Record<ChimeraCrownKind, number> = {
    torus: 0,
    halo: 0,
    crown: 0,
    blades: 0,
  };
  private shadowPool: THREE.InstancedMesh;
  private lancePool: OutlinedInstancedPool;
  private lanceTrailPool: THREE.InstancedMesh;
  private scythePool: OutlinedInstancedPool;
  private scytheGhostPool: THREE.InstancedMesh;
  private scytheSlashPool: THREE.InstancedMesh;
  private whipPool: THREE.InstancedMesh;
  private whipScarGroundPool: THREE.InstancedMesh;
  private whipScarLightPool: THREE.InstancedMesh;
  private pendulumBreachGroundPool: THREE.InstancedMesh;
  private pendulumBreachSlashPool: THREE.InstancedMesh;
  private trailTilePool: THREE.InstancedMesh;
  private trailHeatPool: THREE.InstancedMesh;
  private discPool: OutlinedInstancedPool;
  private starBoomerangPool: OutlinedInstancedPool;
  private tesseractMinePool: OutlinedInstancedPool;
  private mortarPool: OutlinedInstancedPool;
  private starBoomerangMat: THREE.MeshToonMaterial;
  private tesseractMineMat: THREE.MeshToonMaterial;
  private enemyOrbPool: THREE.InstancedMesh;
  private orbitPool: OutlinedInstancedPool;
  private familiarPool: OutlinedInstancedPool;
  private familiarBoltPool: OutlinedInstancedPool;
  private crystalPool: OutlinedInstancedPool;
  private shardPools: Record<ShardShape, OutlinedInstancedPool>;
  private pylonPools: OutlinedInstancedPool[];
  private pylonOrbPool: THREE.InstancedMesh;
  private vortexCorePool: OutlinedInstancedPool;
  private vortexRingPool: THREE.InstancedMesh;
  private shieldRingMesh: THREE.Mesh;
  private shieldAegisInst: THREE.InstancedMesh;
  private shieldAegisJointInst: THREE.InstancedMesh;
  private shieldAegisMat: THREE.MeshPhysicalMaterial;

  private liquidMat: THREE.MeshBasicMaterial;
  private beamShaderMat: THREE.ShaderMaterial;
  private lanceTrailMat: THREE.ShaderMaterial;
  private scytheGhostMat: THREE.ShaderMaterial;
  private scytheSlashMat: THREE.ShaderMaterial;
  private whipSlashMat: THREE.ShaderMaterial;
  private whipScarGroundMat: THREE.ShaderMaterial;
  private whipScarLightMat: THREE.ShaderMaterial;
  private pendulumBreachGroundMat: THREE.ShaderMaterial;
  private pendulumBreachSlashMat: THREE.ShaderMaterial;
  private trailTileMat: THREE.ShaderMaterial;
  private trailHeatMat: THREE.ShaderMaterial;
  private monolithCrackMat: THREE.ShaderMaterial;
  private enemyOrbShaderMat: THREE.ShaderMaterial;
  private luminousOrbMat: THREE.ShaderMaterial;
  private vortexRingMat: THREE.ShaderMaterial;
  private ringShaderMat: THREE.ShaderMaterial;
  private sphereWaveShaderMat: THREE.ShaderMaterial;
  private arcShaderMat: THREE.ShaderMaterial;
  private telegraphShaderMat: THREE.ShaderMaterial;
  private flareShaderMat: THREE.ShaderMaterial;
  private constellationStarMat: THREE.ShaderMaterial;
  private guillotineFrameMat: THREE.ShaderMaterial;
  private resonanceHaloMat: THREE.ShaderMaterial;
  private shieldRingMat: THREE.MeshBasicMaterial;

  // 4 New 4D Weapons Instanced Pools & Materials
  private playerPendulumMat: THREE.MeshToonMaterial;
  private pendulumChainMat: THREE.MeshStandardMaterial;
  private resonancePrismMat: THREE.MeshToonMaterial;
  private guillotineArchMat: THREE.MeshStandardMaterial;
  private guillotineBladeMat: THREE.MeshToonMaterial;
  private minkowskiOuterMat: THREE.ShaderMaterial;
  private minkowskiInnerMat: THREE.MeshBasicMaterial;
  private minkowskiRingMat: THREE.MeshBasicMaterial;
  private pendulumBobPool: OutlinedInstancedPool;
  private pendulumChainPool: OutlinedInstancedPool;
  private resonanceHaloPool: THREE.InstancedMesh;
  private resonancePrismPool: OutlinedInstancedPool;
  private guillotineFramePool: THREE.InstancedMesh;
  private guillotineArchPool: OutlinedInstancedPool;
  private guillotineBladePool: OutlinedInstancedPool;
  private minkowskiOuterPool: THREE.InstancedMesh;
  private minkowskiInnerPool: THREE.InstancedMesh;
  private minkowskiRingPool: THREE.InstancedMesh;

  private beamInnerPool: THREE.InstancedMesh;
  private arcPool: THREE.InstancedMesh;
  private beamFlarePool: THREE.InstancedMesh;
  private constellationStarPool: THREE.InstancedMesh;
  private telegraphPool: THREE.InstancedMesh;
  private slamTelegraphPool: THREE.InstancedMesh;
  private slamTelegraphMat: THREE.ShaderMaterial;
  private mortarTelegraphPool: THREE.InstancedMesh;
  private mortarTelegraphMat: THREE.MeshBasicMaterial;
  private readonly _invulnBosses: { x: number; y: number; z: number; r: number }[] = Array.from(
    { length: 8 },
    () => ({ x: 0, y: 0, z: 0, r: 2.5 })
  );
  private ringPool: THREE.InstancedMesh;
  private sphereWavePool: THREE.InstancedMesh;

  // Co-op Multi-Tesseract Allies (up to 8) + Chromatic Resonance Chain Particles (Zero-GC)
  private coopAllyEdgeInst!: THREE.InstancedMesh;
  private coopAllyInnerInst!: THREE.InstancedMesh;
  private coopAllyShieldInst!: THREE.InstancedMesh;
  private coopAllyEdgeMat!: THREE.MeshStandardMaterial;
  private coopAllyInnerMat!: THREE.MeshBasicMaterial;
  private coopAllyShieldMat!: THREE.MeshBasicMaterial;
  private coopAllyProjected4D: THREE.Vector3[] = Array.from({ length: 16 }, () => new THREE.Vector3());
  private coopTetherParticleInst!: THREE.InstancedMesh;
  private coopTetherParticleMat!: THREE.MeshBasicMaterial;

  // Pre-allocated Opening Cinematic 4D wireframe hyper-shapes & 3D shockwave (Zero-GC)
  private introHyperEdgeInst: THREE.InstancedMesh;
  private introHyperEdgeMat: THREE.MeshBasicMaterial;
  private introShockSphereMesh: THREE.Mesh;
  private introShockSphereMat: THREE.MeshBasicMaterial;
  private introShockOuterMesh: THREE.Mesh;
  private introShockOuterMat: THREE.MeshBasicMaterial;
  private introVerts4DBuf: THREE.Vector3[] = Array.from({ length: 16 }, () => new THREE.Vector3());

  private disposableGeos: THREE.BufferGeometry[] = [];
  private disposableMats: THREE.Material[] = [];
  private allSimplePools: THREE.InstancedMesh[] = [];
  private allOutlinedPools: OutlinedInstancedPool[] = [];
  private isMobileDevice = false;
  private overlayDirty = false;

  private camX = 0;
  private camZ = 0;
  private currentBiomeId = '';
  private currentArenaId: SpawnArenaId = 'base';
  private targetFogDensity = 0.08;
  private targetFogNear = 76;
  private targetFogFar = 168;
  private fogBlend = 0;
  private dynamicResScale = 1.0;
  private baseHemiHex = 0xffffff;
  private baseHemiGroundHex = 0x5c5e66;
  private baseHemiIntensity = 0.86;
  private baseKeyIntensity = 1.56;
  private baseFogBgHex = 0xded9cf;
  private baseFogOverlayHex = 0xded9cf;
  private hadAtmosphericEvent = false;
  private _atmoColorA = new THREE.Color();
  private _atmoColorB = new THREE.Color();
  private lastTitleTimeSec = 0;
  private runTimeOffset = 0;
  private constellationPulse = 0;
  private lastConstellationTimeSec = 0;
  private constellationSpawnTimer = 0.8;
  private constellationPassers: Array<{
    kind: StandardEnemyKind;
    x: number;
    z: number;
    vx: number;
    vz: number;
    radius: number;
    rotX: number;
    rotY: number;
  }> = [];
  private contextLost = false;
  private rafOrTimerId = 0;
  private destroyed = false;
  private tesseractPhase = 0;
  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D | null;

  // Per-frame zero-allocation scratch pools
  private _mortarDropShadows: Array<{ x: number; z: number; radius: number; prog: number }> = [];
  private _donutChargeFlares: Array<{ x: number; y: number; z: number; charge: number }> = [];
  private _enemyCounts: Record<StandardEnemyKind, number> = {
    tetra_dart: 0,
    octa_drone: 0,
    cube_heavy: 0,
    prism_turret: 0,
    orb_caster: 0,
    spike_star: 0,
    dodeca_guard: 0,
    obelisk_colossus: 0,
    torus_weaver: 0,
    chrono_sentinel: 0,
  };
  private _shardCounts: Record<ShardShape, number> = { cube: 0, wedge: 0, slab: 0, prism: 0 };
  private _shardOutlineCounts: Record<ShardShape, number> = { cube: 0, wedge: 0, slab: 0, prism: 0 };
  private _pylonTierCounts = [0, 0, 0, 0, 0];
  private _columnsScratch: ColumnObstacle[] = [];

  constructor(
    container: HTMLElement,
    initialBiome: ClayBiome,
    initialQuality?: GraphicsQualityPreset
  ) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobileDevice =
      typeof window !== 'undefined' &&
      (Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
        Math.min(window.innerWidth, window.innerHeight) < 768);

    this.qualityPreset =
      initialQuality ?? detectDefaultGraphicsQuality(this.isSoftwareGl, this.isMobileDevice);
    this.qualityConfig = GRAPHICS_QUALITY_CONFIGS[this.qualityPreset];
    this.floorHoleUniforms.uFloorDetail.value = this.qualityConfig.simpleFloorShader ? 0 : 1;

    const dpr = this.computeEffectiveDpr();
    this.smoothDpr = dpr;
    this.targetDpr = dpr;
    this.smoothShadowFactor = !this.isSoftwareGl && this.qualityConfig.shadowsEnabled ? 1 : 0;
    this.smoothFogQualityFactor = this.qualityConfig.fogOverlayAllArenas ? 1 : 0;
    this.smoothAstigmatismFactor = this.qualityConfig.astigmatism ? 1 : 0;
    this.smoothEnemyOutlineFactor = this.qualityConfig.enemyOutlines ? 1 : 0;
    this.smoothShardOutlineFactor = this.qualityConfig.shardOutlines ? 1 : 0;

    this.renderer = new THREE.WebGLRenderer({
      antialias:
        !this.isSoftwareGl &&
        !this.isMobileDevice &&
        this.qualityPreset !== 'ultra_low' &&
        this.qualityPreset !== 'low',
      powerPreference: 'high-performance',
      alpha: false,
      stencil: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.qualityConfig.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(initialBiome.fogHex, 1);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.position = 'absolute';
    this.renderer.domElement.style.top = '0';
    this.renderer.domElement.style.left = '0';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Lightweight 2D HUD overlay canvas for vivid golden critical hit popups
    this.overlayCanvas = document.createElement('canvas');
    this.overlayCanvas.style.position = 'absolute';
    this.overlayCanvas.style.inset = '0';
    this.overlayCanvas.style.width = '100%';
    this.overlayCanvas.style.height = '100%';
    this.overlayCanvas.style.pointerEvents = 'none';
    this.overlayCanvas.style.zIndex = '2';
    container.appendChild(this.overlayCanvas);
    this.overlayCtx = this.overlayCanvas.getContext('2d');
    const initialSize = this.getEffectiveViewportSize();
    this.overlayCanvas.width = Math.floor(initialSize.w * dpr);
    this.overlayCanvas.height = Math.floor(initialSize.h * dpr);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(initialBiome.fogHex);
    this.scene.fog = new THREE.Fog(initialBiome.fogHex, 76, 168);

    const w = initialSize.w;
    const h = initialSize.h;
    const aspect = w / h;
    const halfH = 18.5;
    this.camera = new THREE.OrthographicCamera(
      -halfH * aspect,
      halfH * aspect,
      halfH,
      -halfH,
      0.1,
      240
    );
    this.camera.position.set(42, 36, 42);
    this.camera.lookAt(0, 0, 0);
    this.renderer.setSize(w, h, false);

    // Hardware GPU post-process prismatic chromatic distortion & ripple target
    if (!this.isSoftwareGl) {
      this.rtScene = new THREE.WebGLRenderTarget(Math.floor(w * dpr), Math.floor(h * dpr), {
        type: this.isMobileDevice ? THREE.UnsignedByteType : THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        stencilBuffer: true,
      });
      this.postScene = new THREE.Scene();
      this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const postGeo = new THREE.PlaneGeometry(2, 2);
      this.disposableGeos.push(postGeo);
      this.postMat = createPostDistortionMaterial();
      this.postMat.uniforms.tDiffuse.value = this.rtScene.texture;
      this.postMat.uniforms.uAspect.value = aspect;
      this.disposableMats.push(this.postMat);
      this.postScene.add(new THREE.Mesh(postGeo, this.postMat));
    }

    // High-contrast studio lighting for sculpted cartoon shapes
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x5c5e66, 0.86);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.56);
    this.keyLight.position.set(22, 38, 16);
    this.keyLight.castShadow = !this.isSoftwareGl && this.qualityConfig.shadowsEnabled;
    const shadowSize = this.isMobileDevice
      ? Math.min(512, this.qualityConfig.shadowMapSize)
      : this.qualityConfig.shadowMapSize;
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    const d = 36;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 100;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.keyLight.shadow.intensity = this.smoothShadowFactor;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Soft radiant lantern hovering above the player in Abyss so the dark arena stays legible & atmospheric
    this.abyssLight = new THREE.PointLight(0xdbeafe, 0, 42, 1.25);
    this.abyssLight.position.set(0, 6.8, 0);
    this.scene.add(this.abyssLight);

    this.toonGradient = createToonGradientTexture();
    this.outlineMat = new THREE.MeshBasicMaterial({
      color: 0x070709,
      side: THREE.BackSide,
    });

    // Architectural Detailed Slab Floor + 3-Layer Sculptural Props
    this.floorTex = createSlabFloorTexture(initialBiome, 'base');
    this.floorTex.anisotropy = Math.min(
      this.qualityConfig.floorAnisotropy,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    const floorGeo = new THREE.PlaneGeometry(240, 240);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshLambertMaterial({ map: this.floorTex });
    attachGroundBiomeShader(floorMat, this.floorHoleUniforms);
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);
    this.disposableGeos.push(floorGeo);
    this.disposableMats.push(floorMat);

    const pillarGeo = toFlatGeometry(new THREE.BoxGeometry(2.6, 0.56, 2.6));
    const pillarMat = new THREE.MeshToonMaterial({
      color: initialBiome.pillarHex,
      gradientMap: this.toonGradient,
    });
    this.pillarPool = this.createOutlinedPool(pillarGeo, pillarMat, MAX_PROPS, 0.14, true);

    const spireGeo = toFlatGeometry(new THREE.CylinderGeometry(0.42, 0.78, 3.1, 4));
    const spireMat = new THREE.MeshToonMaterial({
      color: 0x4b4e57,
      gradientMap: this.toonGradient,
    });
    this.spirePool = this.createOutlinedPool(spireGeo, spireMat, MAX_PROPS, 0.15, true);

    const anchorGeo = toFlatGeometry(new THREE.OctahedronGeometry(0.45, 0));
    this.anchorMat = new THREE.MeshToonMaterial({
      color: initialBiome.accentHex,
      gradientMap: this.toonGradient,
    });
    this.anchorPool = this.createOutlinedPool(anchorGeo, this.anchorMat, MAX_PROPS, 0.11, false);
    this.currentBiomeId = initialBiome.id;

    // Arena-specific architectural pools (Tall Columns mark Stencil=1 so X-ray ONLY reveals the tesseract behind columns)
    const tallColGeo = toFlatGeometry(new THREE.BoxGeometry(1, 1, 1));
    const tallColMat = new THREE.MeshToonMaterial({
      color: 0x9ca0aa,
      gradientMap: this.toonGradient,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilFail: THREE.KeepStencilOp,
      stencilZFail: THREE.KeepStencilOp,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    this.tallColumnPool = this.createOutlinedPool(tallColGeo, tallColMat, 144, 0.08, true);
    this.tallColumnPool.main.renderOrder = 1;
    this.tallColumnPool.outline.renderOrder = 1;

    const fogPlaneGeo = new THREE.PlaneGeometry(180, 180);
    fogPlaneGeo.rotateX(-Math.PI / 2);
    this.fogOverlayMat = createPerlinFogOverlayMaterial();
    this.fogOverlayMesh = new THREE.Mesh(fogPlaneGeo, this.fogOverlayMat);
    this.fogOverlayMesh.position.y = 3.8;
    this.fogOverlayMesh.renderOrder = 14;
    this.fogOverlayMesh.visible = true;
    this.scene.add(this.fogOverlayMesh);
    this.disposableGeos.push(fogPlaneGeo);
    this.disposableMats.push(tallColMat, this.fogOverlayMat);

    // Craters, Barriers, and Monolith/Boss Organic Ground Fractures
    this.monolithCrackMat = createMonolithCrackMaterial();
    const monolithCrackGeo = new THREE.PlaneGeometry(1, 1);
    monolithCrackGeo.rotateX(-Math.PI / 2);
    this.monolithCrackPool = this.createSimplePool(monolithCrackGeo, this.monolithCrackMat, 64);
    this.monolithCrackPool.setColorAt(0, new THREE.Color(0xffffff));
    this.monolithCrackPool.renderOrder = 3;

    const craterGeo = new THREE.PlaneGeometry(2, 2);
    craterGeo.rotateX(-Math.PI / 2);
    this.craterPool = this.createSimplePool(craterGeo, this.monolithCrackMat, 24);
    this.craterPool.setColorAt(0, new THREE.Color(0xffffff));
    this.craterPool.renderOrder = 3;

    const barrierGeo = createSteppedMortarGeometry();
    const barrierMat = new THREE.MeshToonMaterial({ color: 0x3f3f46, gradientMap: this.toonGradient });
    this.barrierPool = this.createOutlinedPool(barrierGeo, barrierMat, 48, 0.14, true);

    const lockedSphereGeo = new THREE.SphereGeometry(0.92, 18, 14);
    const lockedSphereMat = new THREE.MeshToonMaterial({
      color: 0x71717a,
      gradientMap: this.toonGradient,
    });
    this.lockedSpherePool = this.createOutlinedPool(lockedSphereGeo, lockedSphereMat, 32, 0.15, true);

    const weaponPlinthGeo = toFlatGeometry(new THREE.CylinderGeometry(1.05, 1.32, 0.56, 8));
    const weaponPlinthMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: this.toonGradient,
    });
    this.weaponPlinthPool = this.createOutlinedPool(weaponPlinthGeo, weaponPlinthMat, 28, 0.12, true);
    this.weaponPlinthPool.main.setColorAt(0, new THREE.Color(0x27272a));

    const weaponSpireGeo = toFlatGeometry(new THREE.CylinderGeometry(0.28, 0.68, 1.5, 8));
    const weaponSpireMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: this.toonGradient,
    });
    this.weaponPylonSpirePool = this.createOutlinedPool(weaponSpireGeo, weaponSpireMat, 28, 0.11, true);
    this.weaponPylonSpirePool.main.setColorAt(0, new THREE.Color(0x3f3f46));

    const weaponHaloGeo = toFlatGeometry(new THREE.TorusGeometry(1.16, 0.08, 4, 8));
    const weaponHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
    });
    this.weaponPylonHaloPool = this.createSimplePool(weaponHaloGeo, weaponHaloMat, 48);
    this.weaponPylonHaloPool.setColorAt(0, new THREE.Color(0x38bdf8));

    const weaponCrystalGeo = toFlatGeometry(new THREE.OctahedronGeometry(0.68, 0));
    const weaponCrystalMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: this.toonGradient,
    });
    this.weaponCrystalPool = this.createOutlinedPool(weaponCrystalGeo, weaponCrystalMat, 96, 0.14, true);
    this.weaponCrystalPool.main.setColorAt(0, new THREE.Color(0xf4f4f5));

    this.disposableMats.push(
      barrierMat,
      lockedSphereMat,
      weaponPlinthMat,
      weaponSpireMat,
      weaponHaloMat,
      weaponCrystalMat
    );

    // Materials
    const instancedToonMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: this.toonGradient,
    });
    const enemyFractureMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: this.toonGradient,
    });
    attachFractureShader(enemyFractureMat, {
      instanced: true,
      timeUniform: this.fractureTimeUniform,
    });

    this.bossWhiteMat = new THREE.MeshToonMaterial({
      color: 0xf4f4f2,
      gradientMap: this.toonGradient,
    });
    this.bossBodyMat = new THREE.MeshToonMaterial({
      color: 0x2c2e34,
      gradientMap: this.toonGradient,
    });
    attachFractureShader(this.bossBodyMat, {
      instanced: false,
      bossFractureUniform: this.bossFractureUniform,
      bossGlitchUniform: this.bossGlitchUniform,
      timeUniform: this.fractureTimeUniform,
    });

    this.bossAccentMat = new THREE.MeshBasicMaterial({
      color: initialBiome.accentHex,
    });
    const darkGraphiteMat = new THREE.MeshToonMaterial({
      color: 0x2c2e34,
      gradientMap: this.toonGradient,
    });
    const vortexBlackHoleMat = new THREE.MeshStandardMaterial({
      color: 0x050508,
      emissive: 0x090812,
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.82,
      flatShading: true,
    });
    const lightSteelMat = new THREE.MeshToonMaterial({
      color: 0xd4d5d8,
      gradientMap: this.toonGradient,
    });
    this.enemyOrbShaderMat = createEnemyEnergyOrbMaterial();

    this.playerLanceMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: this.toonGradient });
    this.playerScytheMat = new THREE.MeshPhysicalMaterial({
      color: 0xeef8ff,
      emissive: 0x67e8f9,
      emissiveIntensity: 0.28,
      roughness: 0.14,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 0.95,
      transparent: true,
      opacity: 0.88,
      flatShading: true,
      envMapIntensity: 1.6,
    });
    this.scytheOutlineMat = new THREE.MeshBasicMaterial({
      color: 0x09090b,
      side: THREE.BackSide,
    });
    this.playerDiscMat = new THREE.MeshToonMaterial({ color: 0xe4e4e7, gradientMap: this.toonGradient });
    this.starBoomerangMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: this.toonGradient });
    this.tesseractMineMat = new THREE.MeshToonMaterial({ color: 0xf4f4f5, gradientMap: this.toonGradient });
    this.playerOrbitMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: this.toonGradient });

    injectChromaticRefraction(this.playerLanceMat);
    injectChromaticRefraction(this.playerDiscMat);
    injectChromaticRefraction(this.playerOrbitMat);
    injectChromaticRefraction(this.starBoomerangMat);
    injectChromaticRefraction(this.tesseractMineMat);
    this.playerFamiliarMat = new THREE.MeshToonMaterial({ color: 0xf4f4f2, gradientMap: this.toonGradient });
    this.playerFamiliarBoltMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.playerPylonMat = new THREE.MeshToonMaterial({ color: 0x3f3f46, gradientMap: this.toonGradient });
    this.playerPylonOrbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // Pure unlit faceless reflectionless liquid material (no specular, no face shading)
    this.liquidMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.beamShaderMat = createPrismaticBeamMaterial();
    this.lanceTrailMat = createLanceTrailMaterial();
    this.scytheGhostMat = createScytheGhostMaterial();
    this.scytheSlashMat = createScytheSlashMaterial();
    this.whipSlashMat = createWhipSlashMaterial();
    this.whipScarGroundMat = createWhipScarGroundMaterial();
    this.whipScarLightMat = createWhipLightStreamMaterial();
    this.pendulumBreachGroundMat = createPendulumBreachGroundMaterial();
    this.pendulumBreachSlashMat = createPendulumBreachSlashMaterial();
    this.trailTileMat = createTrailTileMaterial();
    this.trailHeatMat = createTrailHeatMaterial();
    this.luminousOrbMat = createLuminousOrbMaterial();
    this.vortexRingMat = createVortexRingMaterial();
    this.ringShaderMat = createPrismaticRingMaterial();
    this.sphereWaveShaderMat = createSphereWaveMaterial();
    this.arcShaderMat = createLightningShaderMaterial();
    this.telegraphShaderMat = createEnemyTelegraphMaterial();
    this.flareShaderMat = createFlareMaterial();
    this.constellationStarMat = createConstellationStarMaterial();
    this.guillotineFrameMat = createGuillotineFrameMaterial();
    this.resonanceHaloMat = createResonanceHaloMaterial();

    this.playerPendulumMat = new THREE.MeshToonMaterial({ color: 0xf4f4f5, gradientMap: this.toonGradient });
    injectChromaticRefraction(this.playerPendulumMat);
    this.pendulumChainMat = new THREE.MeshStandardMaterial({
      color: 0x22242c,
      roughness: 0.42,
      metalness: 0.62,
      flatShading: true,
    });
    this.resonancePrismMat = new THREE.MeshToonMaterial({ color: 0xeef8ff, gradientMap: this.toonGradient });
    injectChromaticRefraction(this.resonancePrismMat);
    this.guillotineArchMat = new THREE.MeshStandardMaterial({
      color: 0x17181e,
      roughness: 0.44,
      metalness: 0.36,
      flatShading: true,
    });
    this.guillotineBladeMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: this.toonGradient });
    injectChromaticRefraction(this.guillotineBladeMat);
    this.minkowskiOuterMat = createFractalDiffractionMirrorMaterial();
    this.minkowskiInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.minkowskiRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.shieldRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.slamTelegraphMat = createBossSlamTelegraphMaterial();

    this.mortarTelegraphMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.shadowTex = createContactShadowTexture();
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.hollowShadowTex = createHollowShadowRingTexture();
    const hollowShadowMat = new THREE.MeshBasicMaterial({
      map: this.hollowShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0xc8cbd2);
    const envTop = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
    );
    envTop.position.set(0, 8, 0);
    envTop.rotation.x = Math.PI / 2;
    const envRim = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 12),
      new THREE.MeshBasicMaterial({ color: 0xf4f4f2, side: THREE.DoubleSide })
    );
    envRim.position.set(10, 4, 10);
    envRim.lookAt(0, 0, 0);
    envScene.add(envTop, envRim);
    const envRt = pmrem.fromScene(envScene, 0.04);
    this.tesseractEnvMap = envRt.texture;
    this.playerScytheMat.envMap = this.tesseractEnvMap;
    envTop.geometry.dispose();
    (envTop.material as THREE.Material).dispose();
    envRim.geometry.dispose();
    (envRim.material as THREE.Material).dispose();
    pmrem.dispose();

    this.tesseractEdgeMat = new THREE.MeshPhysicalMaterial({
      color: 0x09090b,
      metalness: 0.04,
      roughness: 0.94,
      clearcoat: 0,
      clearcoatRoughness: 0.2,
      iridescence: 0,
      iridescenceIOR: 1.3,
      sheen: 0,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(0xffffff),
      envMap: this.tesseractEnvMap,
      envMapIntensity: 1.55,
    });
    this.tesseractEdgeMat.customProgramCacheKey = () => 'tesseract_enchant_pbr_v1';
    this.tesseractEdgeMat.onBeforeCompile = (shader) => {
      shader.uniforms.uEnchantActive = this.tesseractEnchantUniforms.uEnchantActive;
      shader.uniforms.uEnchantTime = this.tesseractEnchantUniforms.uEnchantTime;
      shader.uniforms.uEnchantColor = this.tesseractEnchantUniforms.uEnchantColor;
      shader.uniforms.uEnchantRainbow = this.tesseractEnchantUniforms.uEnchantRainbow;
      shader.uniforms.uEnchantIsBiColor = this.tesseractEnchantUniforms.uEnchantIsBiColor;
      shader.uniforms.uEnchantSecondaryColor = this.tesseractEnchantUniforms.uEnchantSecondaryColor;

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `
          #include <common>
          uniform float uEnchantActive;
          uniform float uEnchantTime;
          uniform vec3 uEnchantColor;
          uniform float uEnchantRainbow;
          uniform float uEnchantIsBiColor;
          uniform vec3 uEnchantSecondaryColor;
          `
        )
        .replace(
          '#include <dithering_fragment>',
          `
          #include <dithering_fragment>
          if (uEnchantActive > 0.5) {
            vec3 eViewDir = normalize(vViewPosition);
            float eNdotV = clamp(abs(dot(normalize(vNormal), eViewDir)), 0.0, 1.0);
            float eFresnel = pow(1.0 - eNdotV, 1.65);

            // Dual diagonal scrolling Minecraft-inspired enchantment glint bands
            vec2 gCoord = vViewPosition.xy * 1.18 + vec2(vViewPosition.z * 0.42, -vViewPosition.z * 0.31);
            float bandA = 0.5 + 0.5 * sin(gCoord.x * 5.2 + gCoord.y * 2.8 - uEnchantTime * 3.1);
            float bandB = 0.5 + 0.5 * sin(gCoord.x * -3.6 + gCoord.y * 5.8 + uEnchantTime * 2.25);
            float streakA = pow(bandA, 3.8);
            float streakB = pow(bandB, 4.2);
            float crossSparkle = pow(clamp(bandA * bandB * 1.15, 0.0, 1.0), 2.8);

            // Vivid multi-spectral rainbow prism
            vec3 rainbowTint = clamp(1.15 * (0.5 + 0.5 * cos(6.28318 * (gCoord.x * 0.35 + gCoord.y * 0.30 - uEnchantTime * 0.35 + vec3(0.0, 0.33, 0.67)))), 0.0, 1.0);

            // Smooth bi-color diagonal wave shimmer
            float biWave = 0.5 + 0.5 * sin(gCoord.x * 3.4 + gCoord.y * 2.2 - uEnchantTime * 2.2);
            vec3 biColorHue = mix(uEnchantColor, uEnchantSecondaryColor, smoothstep(0.25, 0.75, biWave));

            vec3 baseHue = mix(uEnchantColor, biColorHue, uEnchantIsBiColor);
            vec3 glintHue = mix(baseHue, rainbowTint, uEnchantRainbow);

            float waveShimmer = streakA * 0.62 + streakB * 0.52 + crossSparkle * 1.1;
            float rimGlow = 0.28 + eFresnel * 0.95;
            float glintMask = clamp(waveShimmer * 0.88 + rimGlow * 0.52, 0.0, 1.45);

            // Preserve rich hue even over bright alabaster/platinum skins
            float surfaceLuma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
            vec3 baseTinted = mix(gl_FragColor.rgb, glintHue * 0.95, clamp(surfaceLuma * 0.5 * glintMask, 0.0, 0.65));
            gl_FragColor.rgb = baseTinted + glintHue * (waveShimmer * 0.72 + eFresnel * 0.55) + vec3(1.0) * crossSparkle * 0.32;
          }
          `
        );
    };

    this.tesseractEnchantAuraMat = new THREE.ShaderMaterial({
      uniforms: {
        uEnchantTime: this.tesseractEnchantUniforms.uEnchantTime,
        uEnchantColor: this.tesseractEnchantUniforms.uEnchantColor,
        uEnchantRainbow: this.tesseractEnchantUniforms.uEnchantRainbow,
        uEnchantIsBiColor: this.tesseractEnchantUniforms.uEnchantIsBiColor,
        uEnchantSecondaryColor: this.tesseractEnchantUniforms.uEnchantSecondaryColor,
      },
      vertexShader: `
        varying vec3 vAuraNormal;
        varying vec3 vAuraViewPos;
        void main() {
          vec4 mvPos = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            mvPos = instanceMatrix * mvPos;
            vAuraNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
          #else
            vAuraNormal = normalize(normalMatrix * normal);
          #endif
          mvPos = modelViewMatrix * mvPos;
          vAuraViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uEnchantTime;
        uniform vec3 uEnchantColor;
        uniform float uEnchantRainbow;
        uniform float uEnchantIsBiColor;
        uniform vec3 uEnchantSecondaryColor;
        varying vec3 vAuraNormal;
        varying vec3 vAuraViewPos;
        void main() {
          vec3 vDir = normalize(vAuraViewPos);
          float ndv = clamp(abs(dot(normalize(vAuraNormal), vDir)), 0.0, 1.0);
          float rim = pow(1.0 - ndv, 1.45);
          vec2 gUv = vAuraViewPos.xy * 1.1 + vec2(vAuraViewPos.z * 0.35, -vAuraViewPos.z * 0.28);
          float w1 = 0.5 + 0.5 * sin(gUv.x * 5.0 + gUv.y * 2.9 - uEnchantTime * 3.1);
          float w2 = 0.5 + 0.5 * sin(gUv.x * -3.5 + gUv.y * 5.5 + uEnchantTime * 2.25);
          float shimmer = pow(w1, 3.5) * 0.65 + pow(w2, 3.8) * 0.55 + 0.25;

          vec3 rainbow = clamp(1.15 * (0.5 + 0.5 * cos(6.28318 * (gUv.x * 0.32 + gUv.y * 0.28 - uEnchantTime * 0.35 + vec3(0.0, 0.33, 0.67)))), 0.0, 1.0);
          float biW = 0.5 + 0.5 * sin(gUv.x * 3.4 + gUv.y * 2.2 - uEnchantTime * 2.2);
          vec3 biHue = mix(uEnchantColor, uEnchantSecondaryColor, smoothstep(0.25, 0.75, biW));

          vec3 baseH = mix(uEnchantColor, biHue, uEnchantIsBiColor);
          vec3 hue = mix(baseH, rainbow, uEnchantRainbow);
          float alpha = clamp((0.14 + rim * 0.42) * shimmer, 0.0, 0.60);
          gl_FragColor = vec4(hue * (0.95 + shimmer * 0.65), alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });

    this.tesseractInnerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    // Stencil-gated X-ray: ONLY renders where a tall column/tower wrote stencil=1 AND depth is occluded (never self-occludes in open air!)
    this.tesseractXrayMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthFunc: THREE.GreaterDepth,
      depthWrite: false,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.EqualStencilFunc,
      stencilFail: THREE.KeepStencilOp,
      stencilZFail: THREE.KeepStencilOp,
      stencilZPass: THREE.KeepStencilOp,
    });

    this.disposableMats.push(
      this.outlineMat,
      instancedToonMat,
      enemyFractureMat,
      this.bossWhiteMat,
      this.bossBodyMat,
      this.bossAccentMat,
      darkGraphiteMat,
      vortexBlackHoleMat,
      lightSteelMat,
      this.enemyOrbShaderMat,
      this.playerLanceMat,
      this.playerScytheMat,
      this.scytheOutlineMat,
      this.playerDiscMat,
      this.playerOrbitMat,
      this.playerFamiliarMat,
      this.playerFamiliarBoltMat,
      this.playerPylonMat,
      this.playerPylonOrbMat,
      this.anchorMat,
      spireMat,
      this.liquidMat,
      this.beamShaderMat,
      this.lanceTrailMat,
      this.scytheGhostMat,
      this.scytheSlashMat,
      this.whipSlashMat,
      this.whipScarGroundMat,
      this.whipScarLightMat,
      this.pendulumBreachGroundMat,
      this.pendulumBreachSlashMat,
      this.trailTileMat,
      this.trailHeatMat,
      this.monolithCrackMat,
      this.luminousOrbMat,
      this.vortexRingMat,
      this.ringShaderMat,
      this.sphereWaveShaderMat,
      this.arcShaderMat,
      this.telegraphShaderMat,
      this.flareShaderMat,
      this.constellationStarMat,
      this.guillotineFrameMat,
      this.resonanceHaloMat,
      this.playerPendulumMat,
      this.pendulumChainMat,
      this.resonancePrismMat,
      this.guillotineArchMat,
      this.guillotineBladeMat,
      this.minkowskiOuterMat,
      this.minkowskiInnerMat,
      this.minkowskiRingMat,
      this.shieldRingMat,
      this.slamTelegraphMat,
      this.mortarTelegraphMat,
      contactShadowMat,
      hollowShadowMat,
      this.tesseractEdgeMat,
      this.tesseractEnchantAuraMat,
      this.tesseractInnerMat,
      this.tesseractXrayMat,
      pillarMat
    );

    // Hollow Wireframe-Only 4D Tesseract Player
    this.tesseractGroup = new THREE.Group();
    const strutGeo = new THREE.BoxGeometry(1, 1, 1);
    const jointGeo = new THREE.BoxGeometry(1, 1, 1);
    this.disposableGeos.push(strutGeo, jointGeo);

    this.tesseractEdgeInst = new THREE.InstancedMesh(strutGeo, this.tesseractEdgeMat, 32);
    this.tesseractEdgeInst.castShadow = true;
    this.tesseractEdgeInst.frustumCulled = false;
    this.tesseractEdgeInst.renderOrder = 3;

    this.tesseractInnerEdgeInst = new THREE.InstancedMesh(strutGeo, this.tesseractInnerMat, 32);
    this.tesseractInnerEdgeInst.frustumCulled = false;
    this.tesseractInnerEdgeInst.renderOrder = 3;

    this.tesseractJointInst = new THREE.InstancedMesh(jointGeo, this.tesseractEdgeMat, 16);
    this.tesseractJointInst.castShadow = true;
    this.tesseractJointInst.frustumCulled = false;
    this.tesseractJointInst.renderOrder = 3;

    this.tesseractXrayInst = new THREE.InstancedMesh(strutGeo, this.tesseractXrayMat, 32);
    this.tesseractXrayInst.frustumCulled = false;
    this.tesseractXrayInst.renderOrder = 2;
    this.tesseractXrayInst.count = 0;

    this.tesseractEnchantAuraInst = new THREE.InstancedMesh(
      strutGeo,
      this.tesseractEnchantAuraMat,
      32
    );
    this.tesseractEnchantAuraInst.frustumCulled = false;
    this.tesseractEnchantAuraInst.renderOrder = 4;
    this.tesseractEnchantAuraInst.count = 0;

    // 3D Reactive Aegis Outer Hypercube Second Skin (pure white, 15% opacity in waiting state)
    this.shieldAegisMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.15,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.disposableMats.push(this.shieldAegisMat);
    this.shieldAegisInst = new THREE.InstancedMesh(strutGeo, this.shieldAegisMat, 32);
    this.shieldAegisInst.frustumCulled = false;
    this.shieldAegisInst.renderOrder = 5;
    this.shieldAegisInst.count = 0;

    this.shieldAegisJointInst = new THREE.InstancedMesh(jointGeo, this.shieldAegisMat, 16);
    this.shieldAegisJointInst.frustumCulled = false;
    this.shieldAegisJointInst.renderOrder = 5;
    this.shieldAegisJointInst.count = 0;

    const pShadowGeo = new THREE.PlaneGeometry(2.6, 2.6);
    pShadowGeo.rotateX(-Math.PI / 2);
    this.disposableGeos.push(pShadowGeo);
    this.tesseractShadowMesh = new THREE.Mesh(pShadowGeo, hollowShadowMat);
    this.tesseractShadowMesh.position.y = 0.02;

    this.tesseractGroup.add(
      this.tesseractShadowMesh,
      this.tesseractXrayInst,
      this.tesseractEdgeInst,
      this.tesseractInnerEdgeInst,
      this.tesseractJointInst,
      this.tesseractEnchantAuraInst,
      this.shieldAegisInst,
      this.shieldAegisJointInst
    );
    this.scene.add(this.tesseractGroup);

    // Borderless Colored Mini-Tesseract Powerup Pools
    this.relicColoredMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const relicCoreGeo = new THREE.OctahedronGeometry(0.24, 0);
    this.disposableMats.push(this.relicColoredMat);
    this.disposableGeos.push(relicCoreGeo);

    this.relicEdgeInst = new THREE.InstancedMesh(
      strutGeo,
      this.relicColoredMat,
      MAX_RELICS * 32
    );
    this.relicEdgeInst.count = 0;
    this.relicEdgeInst.frustumCulled = false;
    this.relicEdgeInst.setColorAt(0, RELIC_WHITE);

    this.relicCoreInst = new THREE.InstancedMesh(
      relicCoreGeo,
      this.relicColoredMat,
      MAX_RELICS
    );
    this.relicCoreInst.count = 0;
    this.relicCoreInst.frustumCulled = false;
    this.relicCoreInst.setColorAt(0, RELIC_WHITE);

    this.scene.add(this.relicEdgeInst, this.relicCoreInst);

    // Pooled Co-op Ally 4D Tesseracts (3 batched InstancedMeshes for up to 8 simultaneous allies)
    this.coopAllyEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.25,
      transparent: true,
      opacity: 0.92,
    });
    this.coopAllyInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
    });
    this.coopAllyShieldMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.coopAllyEdgeInst = new THREE.InstancedMesh(
      strutGeo,
      this.coopAllyEdgeMat,
      MAX_COOP_ALLIES * 32
    );
    this.coopAllyEdgeInst.count = 0;
    this.coopAllyEdgeInst.frustumCulled = false;
    this.coopAllyEdgeInst.renderOrder = 3;
    this.coopAllyEdgeInst.setColorAt(0, new THREE.Color(0xffffff));

    this.coopAllyInnerInst = new THREE.InstancedMesh(
      strutGeo,
      this.coopAllyInnerMat,
      MAX_COOP_ALLIES * 32
    );
    this.coopAllyInnerInst.count = 0;
    this.coopAllyInnerInst.frustumCulled = false;
    this.coopAllyInnerInst.renderOrder = 3;
    this.coopAllyInnerInst.setColorAt(0, new THREE.Color(0xffffff));

    this.coopAllyShieldInst = new THREE.InstancedMesh(
      strutGeo,
      this.coopAllyShieldMat,
      MAX_COOP_ALLIES * 32
    );
    this.coopAllyShieldInst.count = 0;
    this.coopAllyShieldInst.frustumCulled = false;
    this.coopAllyShieldInst.renderOrder = 5;
    this.coopAllyShieldInst.setColorAt(0, new THREE.Color(0xffffff));

    // Pooled Dual-Strand Braided Plasma-Lightning Tether Filaments along Co-op MST Links
    const tetherGeo = new THREE.BoxGeometry(0.095, 1.0, 0.095);
    this.coopTetherParticleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coopTetherParticleInst = new THREE.InstancedMesh(
      tetherGeo,
      this.coopTetherParticleMat,
      MAX_COOP_TETHER_PARTICLES
    );
    this.coopTetherParticleInst.count = 0;
    this.coopTetherParticleInst.frustumCulled = false;
    this.coopTetherParticleInst.renderOrder = 6;
    this.coopTetherParticleInst.setColorAt(0, new THREE.Color(0xffffff));

    this.disposableGeos.push(tetherGeo);
    this.disposableMats.push(
      this.coopAllyEdgeMat,
      this.coopAllyInnerMat,
      this.coopAllyShieldMat,
      this.coopTetherParticleMat
    );
    this.scene.add(
      this.coopAllyEdgeInst,
      this.coopAllyInnerInst,
      this.coopAllyShieldInst,
      this.coopTetherParticleInst
    );

    // Translucent Holographic 4D Mirror Double (Full-Scale Player Tesseract Copy)
    this.cloneEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.42,
      roughness: 0.35,
      metalness: 0.25,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.cloneInnerMat = new THREE.MeshBasicMaterial({
      color: 0xf3e8ff,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.disposableMats.push(this.cloneEdgeMat, this.cloneInnerMat);

    this.cloneGroup = new THREE.Group();
    this.cloneGroup.visible = false;
    this.cloneEdgeInst = new THREE.InstancedMesh(strutGeo, this.cloneEdgeMat, 32);
    this.cloneEdgeInst.frustumCulled = false;
    this.cloneEdgeInst.renderOrder = 3;
    this.cloneInnerEdgeInst = new THREE.InstancedMesh(strutGeo, this.cloneInnerMat, 32);
    this.cloneInnerEdgeInst.frustumCulled = false;
    this.cloneInnerEdgeInst.renderOrder = 4;
    this.cloneJointInst = new THREE.InstancedMesh(jointGeo, this.cloneEdgeMat, 16);
    this.cloneJointInst.frustumCulled = false;
    this.cloneJointInst.renderOrder = 3;
    this.cloneShadowMesh = new THREE.Mesh(pShadowGeo, hollowShadowMat);
    this.cloneShadowMesh.position.y = 0.02;
    this.cloneGroup.add(
      this.cloneShadowMesh,
      this.cloneEdgeInst,
      this.cloneInnerEdgeInst,
      this.cloneJointInst
    );
    this.scene.add(this.cloneGroup);

    // Dynamic Recycled Boss Rig Pool (pre-seed 1 rig for shader warm-up; remaining 14 build on demand)
    this.bossLightMat = lightSteelMat;
    const seedBossRig = this.buildBossRig('boss_architect');
    seedBossRig.group.visible = false;
    this.bossRigPool.push(seedBossRig);

    // 4 Procedural Chimera Architectural Crown Pools (zero-GC instanced secondary layer)
    const chimeraCrownMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: this.toonGradient,
    });
    this.disposableMats.push(chimeraCrownMat);
    const crownTorusGeo = toFlatGeometry(new THREE.TorusGeometry(0.76, 0.14, 5, 10));
    crownTorusGeo.rotateX(Math.PI / 2);
    const crownHaloGeo = toFlatGeometry(new THREE.CylinderGeometry(0.82, 0.82, 0.2, 6, 1, true));
    const crownSpireGeo = toFlatGeometry(new THREE.OctahedronGeometry(0.54, 0));
    crownSpireGeo.scale(1.25, 0.65, 1.25);
    const crownBladesGeo = createMerkabaStarGeometry(0.68);
    this.chimeraCrownPools = {
      torus: this.createOutlinedPool(crownTorusGeo, chimeraCrownMat, MAX_CHIMERA_CROWNS, 0.1, false),
      halo: this.createOutlinedPool(crownHaloGeo, chimeraCrownMat, MAX_CHIMERA_CROWNS, 0.1, false),
      crown: this.createOutlinedPool(crownSpireGeo, chimeraCrownMat, MAX_CHIMERA_CROWNS, 0.1, false),
      blades: this.createOutlinedPool(crownBladesGeo, chimeraCrownMat, MAX_CHIMERA_CROWNS, 0.1, false),
    };

    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowPool = this.createSimplePool(shadowGeo, contactShadowMat, MAX_SHADOWS);

    // 10 Recognizable Symmetrical Architectural 3D Enemy Polyhedra
    const tetraGeo = toFlatGeometry(new THREE.TetrahedronGeometry(0.72, 0));
    const gemRaw = new THREE.OctahedronGeometry(0.72, 0);
    gemRaw.scale(0.84, 1.32, 0.84);
    const octaGeo = toFlatGeometry(gemRaw);
    const cubeGeo = toFlatGeometry(new THREE.BoxGeometry(1.26, 1.26, 1.26));
    const prismGeo = toFlatGeometry(new THREE.ConeGeometry(0.92, 1.78, 4));
    const orbCasterGeo = toFlatGeometry(new THREE.IcosahedronGeometry(0.76, 0));
    const starGeo = createMerkabaStarGeometry(0.78);
    const dodecaGeo = toFlatGeometry(new THREE.CylinderGeometry(0.95, 0.95, 1.12, 6));
    const obeliskGeo = toFlatGeometry(new THREE.CylinderGeometry(0.46, 0.96, 2.75, 4));
    const torusGeo = toFlatGeometry(new THREE.TorusGeometry(0.84, 0.27, 5, 8));
    const hourglassGeo = createHourglassGeometry();

    this.enemyPools = {
      tetra_dart: this.createOutlinedPool(tetraGeo, enemyFractureMat, MAX_ENEMY_PER_TYPE, 0.16, true),
      octa_drone: this.createOutlinedPool(octaGeo, enemyFractureMat, MAX_ENEMY_PER_TYPE, 0.16, true),
      cube_heavy: this.createOutlinedPool(cubeGeo, enemyFractureMat, MAX_ENEMY_PER_TYPE, 0.17, true),
      prism_turret: this.createOutlinedPool(prismGeo, enemyFractureMat, MAX_ENEMY_PER_TYPE, 0.17, true),
      orb_caster: this.createOutlinedPool(orbCasterGeo, enemyFractureMat, MAX_ENEMY_PER_TYPE, 0.16, true),
      spike_star: this.createOutlinedPool(starGeo, enemyFractureMat, MAX_ENEMY_PER_TYPE, 0.15, true),
      dodeca_guard: this.createOutlinedPool(dodecaGeo, enemyFractureMat, MAX_ENEMY_PER_TYPE, 0.17, true),
      obelisk_colossus: this.createOutlinedPool(obeliskGeo, enemyFractureMat, MAX_ENEMY_PER_TYPE, 0.19, true),
      torus_weaver: this.createOutlinedPool(torusGeo, enemyFractureMat, MAX_ENEMY_PER_TYPE, 0.14, true),
      chrono_sentinel: this.createOutlinedPool(hourglassGeo, enemyFractureMat, MAX_ENEMY_PER_TYPE, 0.17, true),
    };

    const attachAttr = (
      pool: OutlinedInstancedPool,
      attrName: string
    ): THREE.InstancedBufferAttribute => {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ENEMY_PER_TYPE), 1);
      attr.setUsage(THREE.DynamicDrawUsage);
      pool.main.geometry.setAttribute(attrName, attr);
      return attr;
    };
    this.enemyFractureAttrs = {
      tetra_dart: attachAttr(this.enemyPools.tetra_dart, 'aFracture'),
      octa_drone: attachAttr(this.enemyPools.octa_drone, 'aFracture'),
      cube_heavy: attachAttr(this.enemyPools.cube_heavy, 'aFracture'),
      prism_turret: attachAttr(this.enemyPools.prism_turret, 'aFracture'),
      orb_caster: attachAttr(this.enemyPools.orb_caster, 'aFracture'),
      spike_star: attachAttr(this.enemyPools.spike_star, 'aFracture'),
      dodeca_guard: attachAttr(this.enemyPools.dodeca_guard, 'aFracture'),
      obelisk_colossus: attachAttr(this.enemyPools.obelisk_colossus, 'aFracture'),
      torus_weaver: attachAttr(this.enemyPools.torus_weaver, 'aFracture'),
      chrono_sentinel: attachAttr(this.enemyPools.chrono_sentinel, 'aFracture'),
    };
    this.enemyGlitchAttrs = {
      tetra_dart: attachAttr(this.enemyPools.tetra_dart, 'aGlitch'),
      octa_drone: attachAttr(this.enemyPools.octa_drone, 'aGlitch'),
      cube_heavy: attachAttr(this.enemyPools.cube_heavy, 'aGlitch'),
      prism_turret: attachAttr(this.enemyPools.prism_turret, 'aGlitch'),
      orb_caster: attachAttr(this.enemyPools.orb_caster, 'aGlitch'),
      spike_star: attachAttr(this.enemyPools.spike_star, 'aGlitch'),
      dodeca_guard: attachAttr(this.enemyPools.dodeca_guard, 'aGlitch'),
      obelisk_colossus: attachAttr(this.enemyPools.obelisk_colossus, 'aGlitch'),
      torus_weaver: attachAttr(this.enemyPools.torus_weaver, 'aGlitch'),
      chrono_sentinel: attachAttr(this.enemyPools.chrono_sentinel, 'aGlitch'),
    };

    const lanceGeo = createHexGemLanceGeometry();
    this.lancePool = this.createOutlinedPool(
      lanceGeo,
      this.playerLanceMat,
      MAX_LANCES,
      0.085,
      true
    );

    const lanceTrailGeo = new THREE.PlaneGeometry(1, 1);
    lanceTrailGeo.rotateX(-Math.PI / 2);
    this.lanceTrailPool = this.createSimplePool(lanceTrailGeo, this.lanceTrailMat, MAX_LANCE_TRAILS);

    const scytheGeo = createCrescentBladeGeometry();
    this.scythePool = this.createOutlinedPool(
      scytheGeo,
      this.playerScytheMat,
      MAX_SCYTHES,
      0.024,
      true,
      this.scytheOutlineMat
    );
    this.scytheGhostPool = this.createSimplePool(
      scytheGeo.clone(),
      this.scytheGhostMat,
      MAX_SCYTHE_GHOSTS
    );
    this.scytheGhostPool.setColorAt(0, new THREE.Color(0xffffff));
    this.scytheGhostPool.renderOrder = 6;

    const scytheSlashGeo = new THREE.PlaneGeometry(2.8, 2.8);
    scytheSlashGeo.rotateX(-Math.PI / 2);
    this.scytheSlashPool = this.createSimplePool(scytheSlashGeo, this.scytheSlashMat, MAX_SCYTHES);
    this.scytheSlashPool.setColorAt(0, new THREE.Color(0xffffff));
    this.scytheSlashPool.renderOrder = 7;

    // Blazing pure-white 3D faceted spikes erupting from the Tesseract during 0 HP agony/detonation
    const deathSpikeGeo = new THREE.ConeGeometry(0.18, 1.0, 4);
    deathSpikeGeo.translate(0, 0.5, 0); // Base at origin, razor tip at +Y
    const deathSpikeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.disposableMats.push(deathSpikeMat);
    this.deathSpikePool = this.createSimplePool(deathSpikeGeo, deathSpikeMat, 32);
    this.deathSpikePool.renderOrder = 10;

    const whipGeo = new THREE.PlaneGeometry(1, 1);
    whipGeo.rotateX(-Math.PI / 2);
    this.whipPool = this.createSimplePool(whipGeo, this.whipSlashMat, MAX_WHIPS);
    this.whipPool.setColorAt(0, new THREE.Color(0xffffff));
    this.whipPool.renderOrder = 8;

    const whipScarGroundGeo = new THREE.PlaneGeometry(1, 1);
    whipScarGroundGeo.rotateX(-Math.PI / 2);
    this.whipScarGroundPool = this.createSimplePool(
      whipScarGroundGeo,
      this.whipScarGroundMat,
      MAX_WHIPS
    );
    this.whipScarGroundPool.setColorAt(0, new THREE.Color(0xffffff));
    this.whipScarGroundPool.renderOrder = 3;

    const whipLightGeo = createWhipLightCurtainGeometry();
    this.whipScarLightPool = this.createSimplePool(
      whipLightGeo,
      this.whipScarLightMat,
      MAX_WHIPS
    );
    this.whipScarLightPool.setColorAt(0, new THREE.Color(0xffffff));
    this.whipScarLightPool.renderOrder = 7;

    const pendulumBreachGroundGeo = new THREE.PlaneGeometry(1, 1);
    pendulumBreachGroundGeo.rotateX(-Math.PI / 2);
    this.pendulumBreachGroundPool = this.createSimplePool(
      pendulumBreachGroundGeo,
      this.pendulumBreachGroundMat,
      MAX_PENDULUM_BREACHES
    );
    this.pendulumBreachGroundPool.setColorAt(0, new THREE.Color(0xffffff));
    this.pendulumBreachGroundPool.renderOrder = 3;

    const pendulumBreachSlashGeo = createWhipLightCurtainGeometry();
    this.pendulumBreachSlashPool = this.createSimplePool(
      pendulumBreachSlashGeo,
      this.pendulumBreachSlashMat,
      MAX_PENDULUM_BREACHES
    );
    this.pendulumBreachSlashPool.setColorAt(0, new THREE.Color(0xffffff));
    this.pendulumBreachSlashPool.renderOrder = 7;

    const trailTileGeo = new THREE.PlaneGeometry(2.2, 2.2);
    trailTileGeo.rotateX(-Math.PI / 2);
    this.trailTilePool = this.createSimplePool(trailTileGeo, this.trailTileMat, MAX_TRAIL_TILES);
    this.trailTilePool.setColorAt(0, new THREE.Color(0xffffff));
    this.trailTilePool.renderOrder = 3;

    const trailHeatGeo = createTrailWakeCrystalsGeometry();
    this.trailHeatPool = this.createSimplePool(
      trailHeatGeo,
      this.trailHeatMat,
      MAX_TRAIL_TILES
    );
    this.trailHeatPool.setColorAt(0, new THREE.Color(0xffffff));
    this.trailHeatPool.renderOrder = 6;

    const discGeo = createSawDiscGeometry();
    this.discPool = this.createOutlinedPool(discGeo, this.playerDiscMat, MAX_DISCS, 0.048, true);

    const boomerangStarGeo = createStarGeometry();
    this.starBoomerangPool = this.createOutlinedPool(
      boomerangStarGeo,
      this.starBoomerangMat,
      MAX_STAR_BOOMERANGS,
      0.075,
      true
    );

    const mineGeo = createTesseractMineGeometry();
    this.tesseractMinePool = this.createOutlinedPool(
      mineGeo,
      this.tesseractMineMat,
      MAX_TESSERACT_MINES,
      0.042,
      true
    );

    const mortarGeo = createSteppedMortarGeometry();
    this.mortarPool = this.createOutlinedPool(mortarGeo, darkGraphiteMat, MAX_MORTARS, 0.14, true);

    const enemyOrbGeo = new THREE.SphereGeometry(0.42, 18, 14);
    this.enemyOrbPool = this.createSimplePool(enemyOrbGeo, this.enemyOrbShaderMat, MAX_ENEMY_ORBS);
    this.enemyOrbPool.castShadow = false;
    this.enemyOrbPool.renderOrder = 6;

    const orbitGeo = toFlatGeometry(new THREE.OctahedronGeometry(0.58, 0));
    this.orbitPool = this.createOutlinedPool(orbitGeo, this.playerOrbitMat, MAX_ORBITS, 0.06, true);

    const famGeo = createFamiliarDroneGeometry();

    this.familiarPool = this.createOutlinedPool(
      famGeo,
      this.playerFamiliarMat,
      MAX_FAMILIARS,
      0.085,
      true
    );
    // Familiars shoot the exact same faceted arrow model as Pointe, scaled proportionally to the familiar
    this.familiarBoltPool = this.createOutlinedPool(
      lanceGeo.clone(),
      this.playerLanceMat,
      MAX_FAMILIAR_BOLTS,
      0.085,
      true
    );

    // Pure unlit jet-black liquid drops (no outline pass, no reflections, no polygon faces)
    const liquidGeo = new THREE.SphereGeometry(0.28, 12, 8);
    this.crystalPool = this.createOutlinedPool(liquidGeo, this.liquidMat, MAX_CRYSTALS, 0.0, false);
    this.crystalPool.main.setColorAt(0, LIQUID_BLACK);

    // Multi-shape physical disassembly shard pools (cube, wedge, slab, prism)
    this.shardPools = {
      cube: this.createOutlinedPool(
        toFlatGeometry(new THREE.BoxGeometry(1, 1, 1)),
        instancedToonMat,
        MAX_SHARDS_PER_SHAPE,
        0.13,
        true
      ),
      wedge: this.createOutlinedPool(
        toFlatGeometry(new THREE.TetrahedronGeometry(1, 0)),
        instancedToonMat,
        MAX_SHARDS_PER_SHAPE,
        0.13,
        true
      ),
      slab: this.createOutlinedPool(
        toFlatGeometry(new THREE.BoxGeometry(1.42, 0.36, 1.02)),
        instancedToonMat,
        MAX_SHARDS_PER_SHAPE,
        0.12,
        true
      ),
      prism: this.createOutlinedPool(
        toFlatGeometry(new THREE.CylinderGeometry(0.18, 0.84, 1.32, 3)),
        instancedToonMat,
        MAX_SHARDS_PER_SHAPE,
        0.13,
        true
      ),
    };

    // 5 Progressive Larger & More Detailed Architectural Tesla Pylon Tiers (Ranks 1 -> 5+)
    this.pylonPools = ([1, 2, 3, 4, 5] as const).map((tier) => {
      const geo = createTeslaPylonGeometry(tier);
      return this.createOutlinedPool(geo, this.playerPylonMat, MAX_PYLONS, 0.11 + tier * 0.008, true);
    });

    // Borderless luminous energy sphere with smooth radial fade to transparent
    const pylonOrbGeo = new THREE.SphereGeometry(0.78, 22, 16);
    this.pylonOrbPool = this.createSimplePool(pylonOrbGeo, this.luminousOrbMat, MAX_PYLONS);
    this.pylonOrbPool.renderOrder = 5;

    // Singularity Black Hole (high-subdivision spinning near-sphere) & lifted equatorial accretion ring
    const vortexCoreGeo = toFlatGeometry(new THREE.IcosahedronGeometry(0.62, 2));
    this.vortexCorePool = this.createOutlinedPool(
      vortexCoreGeo,
      vortexBlackHoleMat,
      MAX_VORTEX,
      0.055,
      false
    );
    const vortexRingGeo = new THREE.PlaneGeometry(2, 2);
    vortexRingGeo.rotateX(-Math.PI / 2);
    this.vortexRingPool = this.createSimplePool(vortexRingGeo, this.vortexRingMat, MAX_VORTEX);
    this.vortexRingPool.setColorAt(0, new THREE.Color(0xffffff));
    this.vortexRingPool.renderOrder = 6;

    // Reactive Prism Shield (Égide Réactive) floating halo around player when charged
    const shieldRingGeo = new THREE.RingGeometry(1.44, 1.64, 6);
    shieldRingGeo.rotateX(-Math.PI / 2);
    const shieldBorderGeo = new THREE.RingGeometry(1.37, 1.71, 6);
    shieldBorderGeo.rotateX(-Math.PI / 2);
    const shieldBorderMat = new THREE.MeshBasicMaterial({
      color: 0x18181b,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.disposableGeos.push(shieldRingGeo, shieldBorderGeo);
    this.disposableMats.push(shieldBorderMat);
    this.shieldRingMesh = new THREE.Mesh(shieldRingGeo, this.shieldRingMat);
    const shieldBorderMesh = new THREE.Mesh(shieldBorderGeo, shieldBorderMat);
    shieldBorderMesh.position.y = -0.015;
    shieldBorderMesh.renderOrder = 3;
    this.shieldRingMesh.add(shieldBorderMesh);
    this.shieldRingMesh.visible = false;
    this.shieldRingMesh.renderOrder = 4;
    this.scene.add(this.shieldRingMesh);

    // Borderless optical prismatic beams, jagged electric lightning, start/end flares, and diffraction rings
    const beamRibbonGeo = new THREE.PlaneGeometry(1, 1);
    beamRibbonGeo.rotateX(-Math.PI / 2);
    this.beamInnerPool = this.createSimplePool(beamRibbonGeo, this.beamShaderMat, MAX_BEAMS);
    this.beamInnerPool.setColorAt(0, new THREE.Color(0xffffff));

    this.arcPool = this.createSimplePool(beamRibbonGeo.clone(), this.arcShaderMat, MAX_ARCS);
    this.arcPool.setColorAt(0, new THREE.Color(0xffffff));

    this.telegraphPool = this.createSimplePool(beamRibbonGeo.clone(), this.telegraphShaderMat, MAX_BEAMS);
    this.telegraphPool.setColorAt(0, new THREE.Color(0xffffff));

    const flareGeo = new THREE.PlaneGeometry(1, 1);
    flareGeo.rotateX(-Math.PI / 2);
    this.beamFlarePool = this.createSimplePool(flareGeo, this.flareShaderMat, MAX_FLARES);
    this.beamFlarePool.setColorAt(0, new THREE.Color(0xffffff));

    const starBillboardGeo = new THREE.PlaneGeometry(1, 1);
    this.constellationStarPool = this.createSimplePool(
      starBillboardGeo,
      this.constellationStarMat,
      32
    );
    this.constellationStarPool.renderOrder = 10;
    this.constellationStarPool.setColorAt(0, new THREE.Color(0xffffff));

    const bossSlamPlaneGeo = new THREE.PlaneGeometry(2, 2);
    bossSlamPlaneGeo.rotateX(-Math.PI / 2);
    this.slamTelegraphPool = this.createSimplePool(bossSlamPlaneGeo, this.slamTelegraphMat, 32);
    this.slamTelegraphPool.setColorAt(0, new THREE.Color(0xffffff));
    this.slamTelegraphPool.renderOrder = 4;

    const slamGeo = new THREE.RingGeometry(0.86, 1.0, 40);
    slamGeo.rotateX(-Math.PI / 2);
    this.mortarTelegraphPool = this.createSimplePool(slamGeo, this.mortarTelegraphMat, 24);

    const ringGeo = new THREE.RingGeometry(0.18, 1.0, 64);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringPool = this.createSimplePool(ringGeo, this.ringShaderMat, MAX_RINGS);
    this.ringPool.setColorAt(0, new THREE.Color(0xffffff));

    const sphereWaveGeo = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.52);
    this.sphereWavePool = this.createSimplePool(sphereWaveGeo, this.sphereWaveShaderMat, MAX_RINGS);
    this.sphereWavePool.renderOrder = 6;
    this.sphereWavePool.setColorAt(0, new THREE.Color(0xffffff));

    // 4 New 4D Weapons Instanced Pools
    // 1. Foucault Pendulum: monumental 4-sided 3D diamond mega-structure + forged interlocking 3D chain (no ground track line)
    const pendBobGeo = createPendulumDiamondGeometry();
    this.pendulumBobPool = this.createOutlinedPool(pendBobGeo, this.playerPendulumMat, MAX_PENDULUMS, 0.08, true);

    const pendChainGeo = toFlatGeometry(new THREE.TorusGeometry(0.48, 0.044, 6, 14));
    pendChainGeo.scale(0.72, 2.05, 0.72);
    this.pendulumChainPool = this.createOutlinedPool(
      pendChainGeo,
      this.pendulumChainMat,
      MAX_PENDULUM_CHAIN_LINKS,
      0.036,
      false
    );

    // 2. Fractal Diapason: ground harmonic ripple halo + floating diamond tuning prism
    const resHaloGeo = new THREE.PlaneGeometry(2, 2);
    resHaloGeo.rotateX(-Math.PI / 2);
    this.resonanceHaloPool = this.createSimplePool(resHaloGeo, this.resonanceHaloMat, MAX_RESONANCE);
    this.resonanceHaloPool.renderOrder = 5;
    this.resonanceHaloPool.setColorAt(0, new THREE.Color(0xffffff));

    const resPrismGeo = toFlatGeometry(new THREE.OctahedronGeometry(0.42, 0));
    resPrismGeo.scale(0.68, 1.48, 0.68);
    this.resonancePrismPool = this.createOutlinedPool(resPrismGeo, this.resonancePrismMat, MAX_RESONANCE, 0.08, false);

    // 3. Orthogonal Guillotine: monumental obsidian execution arch + heavy beveled descending cleaver blade + subtle floor brackets
    const guilFrameGeo = new THREE.PlaneGeometry(2, 2);
    guilFrameGeo.rotateX(-Math.PI / 2);
    this.guillotineFramePool = this.createSimplePool(guilFrameGeo, this.guillotineFrameMat, MAX_GUILLOTINES);
    this.guillotineFramePool.renderOrder = 4;
    this.guillotineFramePool.setColorAt(0, new THREE.Color(0xffffff));

    const guilArchGeo = createGuillotineArchGeometry();
    this.guillotineArchPool = this.createOutlinedPool(
      guilArchGeo,
      this.guillotineArchMat,
      MAX_GUILLOTINES * 2,
      0.065,
      true
    );

    const guilBladeGeo = createGuillotineCleaverGeometry();
    this.guillotineBladePool = this.createOutlinedPool(
      guilBladeGeo,
      this.guillotineBladeMat,
      MAX_GUILLOTINES * 2,
      0.07,
      true
    );

    // 4. Minkowski Mirror: autonomous rolling tesseract doubles (up to 10+ active) + ground taunt/HP ring
    const minkOuterGeo = toFlatGeometry(new THREE.BoxGeometry(1.48, 1.48, 1.48));
    this.minkowskiOuterPool = this.createSimplePool(minkOuterGeo, this.minkowskiOuterMat, MAX_MINKOWSKI);
    this.minkowskiOuterPool.renderOrder = 6;
    this.minkowskiOuterPool.setColorAt(0, new THREE.Color(0xffffff));

    const minkInnerGeo = new THREE.BoxGeometry(0.86, 0.86, 0.86);
    this.minkowskiInnerPool = this.createSimplePool(minkInnerGeo, this.minkowskiInnerMat, MAX_MINKOWSKI);
    this.minkowskiInnerPool.renderOrder = 7;
    this.minkowskiInnerPool.setColorAt(0, new THREE.Color(0xffffff));

    const minkRingGeo = new THREE.RingGeometry(0.76, 1.0, 24);
    minkRingGeo.rotateX(-Math.PI / 2);
    this.minkowskiRingPool = this.createSimplePool(minkRingGeo, this.minkowskiRingMat, MAX_MINKOWSKI);
    this.minkowskiRingPool.renderOrder = 4;
    this.minkowskiRingPool.setColorAt(0, new THREE.Color(0xffffff));

    // Pre-allocated 4D hyper-shape wireframe edge pool & full-3D explosion shockwave for Opening Cinematic
    this.introHyperEdgeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.introHyperEdgeInst = new THREE.InstancedMesh(strutGeo, this.introHyperEdgeMat, 256);
    this.introHyperEdgeInst.count = 0;
    this.introHyperEdgeInst.frustumCulled = false;
    this.introHyperEdgeInst.renderOrder = 5;
    this.introHyperEdgeInst.setColorAt(0, new THREE.Color(0xffffff));
    this.scene.add(this.introHyperEdgeInst);

    const introShockGeo = new THREE.SphereGeometry(1, 32, 20);
    this.introShockSphereMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.introShockSphereMesh = new THREE.Mesh(introShockGeo, this.introShockSphereMat);
    this.introShockSphereMesh.visible = false;
    this.introShockSphereMesh.renderOrder = 9;
    this.scene.add(this.introShockSphereMesh);

    this.introShockOuterMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0,
      wireframe: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.introShockOuterMesh = new THREE.Mesh(introShockGeo, this.introShockOuterMat);
    this.introShockOuterMesh.visible = false;
    this.introShockOuterMesh.renderOrder = 10;
    this.scene.add(this.introShockOuterMesh);

    this.disposableGeos.push(introShockGeo);
    this.disposableMats.push(
      this.introHyperEdgeMat,
      this.introShockSphereMat,
      this.introShockOuterMat
    );

    if (!this.isSoftwareGl) {
      this.prewarmAllMaterials();
    }
  }

  /**
   * Forces WebGL / ANGLE / mobile GPU drivers to compile and pipeline-link every pooled
   * InstancedMesh & hidden Mesh shader up front during boot, eliminating runtime stutters
   * when lightning (6s), 3D shards/shockwaves (8.5s), slashes (10.5s), or floor (19.5s) appear.
   */
  private prewarmAllMaterials(): void {
    _pos.set(0, -120, 0);
    _quat.identity();
    _scale.setScalar(0.0001);
    _mat4.compose(_pos, _quat, _scale);

    for (const pool of this.allSimplePools) {
      pool.setMatrixAt(0, _mat4);
      pool.instanceMatrix.needsUpdate = true;
      pool.count = 1;
    }
    for (const pool of this.allOutlinedPools) {
      pool.main.setMatrixAt(0, _mat4);
      pool.outline.setMatrixAt(0, _mat4);
      pool.main.instanceMatrix.needsUpdate = true;
      pool.outline.instanceMatrix.needsUpdate = true;
      pool.main.count = 1;
      pool.outline.count = 1;
    }

    const extraInsts: THREE.InstancedMesh[] = [
      this.tesseractEnchantAuraInst,
      this.tesseractXrayInst,
      this.shieldAegisInst,
      this.shieldAegisJointInst,
      this.cloneEdgeInst,
      this.cloneInnerEdgeInst,
      this.cloneJointInst,
      this.relicEdgeInst,
      this.relicCoreInst,
      this.coopAllyEdgeInst,
      this.coopAllyInnerInst,
      this.coopAllyShieldInst,
      this.coopTetherParticleInst,
      this.introHyperEdgeInst,
    ];
    for (const inst of extraInsts) {
      inst.setMatrixAt(0, _mat4);
      inst.instanceMatrix.needsUpdate = true;
      inst.count = 1;
    }

    this.introShockSphereMesh.visible = true;
    this.introShockOuterMesh.visible = true;
    this.shieldRingMesh.visible = true;
    this.cloneGroup.visible = true;
    for (let i = 0; i < this.bossRigPool.length; i++) {
      this.bossRigPool[i].group.visible = true;
    }
    this.floorMesh.visible = true;
    this.fogOverlayMesh.visible = true;

    this.renderer.compile(this.scene, this.camera);
    if (this.rtScene && this.postScene && this.postCamera) {
      this.renderer.compile(this.postScene, this.postCamera);
      this.renderer.setRenderTarget(this.rtScene);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.postScene, this.postCamera);
      this.renderer.setClearColor(0x050508, 1);
      this.renderer.clear(true, true, false);
    }

    for (const pool of this.allSimplePools) {
      pool.count = 0;
    }
    for (const pool of this.allOutlinedPools) {
      pool.main.count = 0;
      pool.outline.count = 0;
    }
    for (const inst of extraInsts) {
      inst.count = 0;
    }
    this.introShockSphereMesh.visible = false;
    this.introShockOuterMesh.visible = false;
    this.shieldRingMesh.visible = false;
    this.cloneGroup.visible = false;
    for (let i = 0; i < this.bossRigPool.length; i++) {
      this.bossRigPool[i].group.visible = false;
    }
  }

  private clearOverlayIfNeeded(): void {
    if (this.overlayDirty && this.overlayCtx) {
      this.overlayCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
      this.overlayDirty = false;
    }
  }

  private createSimplePool(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    maxCount: number
  ): THREE.InstancedMesh {
    this.disposableGeos.push(geo);
    const mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.allSimplePools.push(mesh);
    return mesh;
  }

  private createOutlinedPool(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    maxCount: number,
    outlineThickness: number,
    castShadow: boolean,
    customOutlineMat?: THREE.Material
  ): OutlinedInstancedPool {
    const hullGeo = createInvertedHullGeometry(geo, outlineThickness);
    this.disposableGeos.push(geo, hullGeo);

    const main = new THREE.InstancedMesh(geo, mat, maxCount);
    main.count = 0;
    main.frustumCulled = false;
    main.castShadow = castShadow;
    main.receiveShadow = castShadow;

    const outline = new THREE.InstancedMesh(hullGeo, customOutlineMat ?? this.outlineMat, maxCount);
    outline.count = 0;
    outline.frustumCulled = false;
    outline.castShadow = false;
    outline.receiveShadow = false;

    this.scene.add(main);
    this.scene.add(outline);
    const pool = { main, outline };
    this.allOutlinedPools.push(pool);
    return pool;
  }

  private createOutlinedMesh(
    sourceGeo: THREE.BufferGeometry,
    mat: THREE.Material,
    outlineThickness: number,
    castShadow = true
  ): THREE.Group {
    const flatGeo = toFlatGeometry(sourceGeo);
    const hullGeo = createInvertedHullGeometry(flatGeo, outlineThickness);
    this.disposableGeos.push(flatGeo, hullGeo);

    const group = new THREE.Group();
    const main = new THREE.Mesh(flatGeo, mat);
    main.castShadow = castShadow;
    main.receiveShadow = castShadow;

    const hull = new THREE.Mesh(hullGeo, this.outlineMat);
    hull.castShadow = false;
    hull.receiveShadow = false;

    group.add(main, hull);
    return group;
  }

  private acquireBossRig(kind: BossKind, entityId: number): BossRigInstance {
    // 1. Prefer an unassigned rig of the exact same BossKind
    for (let i = 0; i < this.bossRigPool.length; i++) {
      const rig = this.bossRigPool[i];
      if (rig.kind === kind && rig.assignedId === -1) {
        rig.assignedId = entityId;
        return rig;
      }
    }
    // 2. Otherwise build a new composite rig for this BossKind (cached in pool for reuse)
    const fresh = this.buildBossRig(kind);
    fresh.assignedId = entityId;
    this.bossRigPool.push(fresh);
    return fresh;
  }

  private buildBossRig(kind: BossKind): BossRigInstance {
    const darkMat = this.bossBodyMat;
    const lightMat = this.bossLightMat;
    const accentMat = this.bossAccentMat;
    const group = new THREE.Group();
    const orbiters: THREE.Group[] = [];
    let primary: THREE.Group;
    let ringA: THREE.Group | undefined;
    let ringB: THREE.Group | undefined;
    let ringC: THREE.Group | undefined;
    let sigil: THREE.Mesh;
    let shadowSize = 5.6;
    let baseY = 0.42;

    const addSigil = (innerR: number, outerR: number, segs: number): THREE.Mesh => {
      const sigilGeo = new THREE.RingGeometry(innerR, outerR, segs);
      sigilGeo.rotateX(-Math.PI / 2);
      this.disposableGeos.push(sigilGeo);
      const mesh = new THREE.Mesh(sigilGeo, accentMat);
      mesh.position.y = 0.05;
      group.add(mesh);
      return mesh;
    };

    switch (kind) {
      case 'boss_architect': {
        const core = this.createOutlinedMesh(new THREE.OctahedronGeometry(1.75, 0), darkMat, 0.24);
        core.position.y = 2.45;
        core.scale.set(1.05, 1.45, 1.05);
        group.add(core);
        primary = this.createOutlinedMesh(new THREE.IcosahedronGeometry(0.95, 0), accentMat, 0.16, false);
        primary.position.y = 2.45;
        group.add(primary);
        const rGeo = new THREE.TorusGeometry(2.75, 0.18, 6, 32);
        rGeo.rotateX(Math.PI / 2);
        ringA = this.createOutlinedMesh(rGeo, lightMat, 0.14, false);
        ringA.position.y = 2.15;
        group.add(ringA);
        const oGeo = new THREE.TorusGeometry(3.45, 0.12, 6, 36);
        oGeo.rotateX(Math.PI / 3);
        ringB = this.createOutlinedMesh(oGeo, accentMat, 0.11, false);
        ringB.position.y = 2.45;
        group.add(ringB);
        ringC = this.createOutlinedMesh(new THREE.ConeGeometry(0.92, 1.65, 4), lightMat, 0.17);
        ringC.position.y = 5.05;
        group.add(ringC);
        const colGeo = new THREE.CylinderGeometry(0.32, 0.54, 2.75, 4);
        for (let i = 0; i < 4; i++) {
          const col = this.createOutlinedMesh(colGeo, darkMat, 0.15);
          orbiters.push(col);
          group.add(col);
        }
        sigil = addSigil(2.8, 3.25, 32);
        shadowSize = 5.6;
        baseY = 0.42;
        break;
      }

      case 'boss_seraph': {
        primary = this.createOutlinedMesh(new THREE.OctahedronGeometry(1.38, 0), accentMat, 0.18, true);
        primary.position.y = 2.85;
        group.add(primary);
        ringA = this.createOutlinedMesh(new THREE.TorusGeometry(2.15, 0.17, 6, 28), lightMat, 0.13, false);
        ringA.position.y = 2.85;
        group.add(ringA);
        ringB = this.createOutlinedMesh(new THREE.TorusGeometry(2.85, 0.15, 6, 32), darkMat, 0.13, false);
        ringB.position.y = 2.85;
        group.add(ringB);
        ringC = this.createOutlinedMesh(new THREE.TorusGeometry(3.45, 0.11, 6, 36), accentMat, 0.1, false);
        ringC.position.y = 2.85;
        group.add(ringC);
        const wingGeo = new THREE.OctahedronGeometry(0.72, 0);
        wingGeo.scale(0.38, 1.85, 0.65);
        for (let i = 0; i < 6; i++) {
          const w = this.createOutlinedMesh(wingGeo, i % 2 === 0 ? lightMat : darkMat, 0.14);
          orbiters.push(w);
          group.add(w);
        }
        sigil = addSigil(2.7, 3.15, 6);
        shadowSize = 5.4;
        baseY = 0.55;
        break;
      }

      case 'boss_leviathan': {
        const baseTier = this.createOutlinedMesh(new THREE.CylinderGeometry(2.35, 2.75, 1.35, 6), darkMat, 0.24);
        baseTier.position.y = 1.05;
        group.add(baseTier);
        const midTier = this.createOutlinedMesh(new THREE.CylinderGeometry(1.72, 2.08, 1.45, 6), lightMat, 0.2);
        midTier.position.y = 2.45;
        group.add(midTier);
        primary = this.createOutlinedMesh(new THREE.CylinderGeometry(0.95, 1.15, 1.35, 6), accentMat, 0.16, false);
        primary.position.y = 3.7;
        group.add(primary);
        const spireGeo = new THREE.ConeGeometry(1.05, 2.25, 6);
        spireGeo.rotateX(Math.PI);
        ringA = this.createOutlinedMesh(spireGeo, darkMat, 0.18);
        ringA.position.y = 5.4;
        group.add(ringA);
        const shieldGeo = new THREE.BoxGeometry(0.55, 2.35, 1.42);
        for (let i = 0; i < 6; i++) {
          const slab = this.createOutlinedMesh(shieldGeo, i % 2 === 0 ? darkMat : lightMat, 0.16);
          orbiters.push(slab);
          group.add(slab);
        }
        sigil = addSigil(3.2, 3.75, 6);
        shadowSize = 6.4;
        baseY = 0.2;
        break;
      }

      case 'boss_mirage': {
        // Split obsidian needle obelisk hovering around pulsing crimson prism
        const lowerNeedle = this.createOutlinedMesh(new THREE.CylinderGeometry(0.95, 0.25, 2.4, 4), darkMat, 0.2);
        lowerNeedle.position.y = 1.45;
        group.add(lowerNeedle);
        const upperNeedle = this.createOutlinedMesh(new THREE.ConeGeometry(1.05, 2.9, 4), lightMat, 0.2);
        upperNeedle.position.y = 4.95;
        ringA = upperNeedle;
        group.add(upperNeedle);
        primary = this.createOutlinedMesh(new THREE.OctahedronGeometry(0.92, 0), accentMat, 0.15, false);
        primary.position.y = 3.1;
        group.add(primary);
        const shardGeo = new THREE.BoxGeometry(0.28, 2.1, 0.72);
        for (let i = 0; i < 4; i++) {
          const sh = this.createOutlinedMesh(shardGeo, i % 2 === 0 ? darkMat : lightMat, 0.13);
          orbiters.push(sh);
          group.add(sh);
        }
        sigil = addSigil(2.5, 2.95, 4);
        shadowSize = 5.0;
        baseY = 0.45;
        break;
      }

      case 'boss_dunespire': {
        // Monumental rotating hourglass double-pyramid + sandstone halo
        const botPyr = this.createOutlinedMesh(new THREE.ConeGeometry(2.35, 2.4, 4), darkMat, 0.24);
        botPyr.position.y = 1.3;
        group.add(botPyr);
        const topPyrGeo = new THREE.ConeGeometry(2.15, 2.6, 4);
        topPyrGeo.rotateX(Math.PI);
        ringA = this.createOutlinedMesh(topPyrGeo, lightMat, 0.22);
        ringA.position.y = 4.35;
        group.add(ringA);
        primary = this.createOutlinedMesh(new THREE.OctahedronGeometry(1.05, 0), accentMat, 0.15, false);
        primary.position.y = 2.85;
        group.add(primary);
        const haloGeo = new THREE.TorusGeometry(3.15, 0.2, 5, 4);
        haloGeo.rotateX(Math.PI / 2);
        ringB = this.createOutlinedMesh(haloGeo, darkMat, 0.14, false);
        ringB.position.y = 2.85;
        group.add(ringB);
        const spikeGeo = new THREE.ConeGeometry(0.42, 1.9, 4);
        for (let i = 0; i < 4; i++) {
          const sp = this.createOutlinedMesh(spikeGeo, lightMat, 0.14);
          orbiters.push(sp);
          group.add(sp);
        }
        sigil = addSigil(3.0, 3.55, 4);
        shadowSize = 6.0;
        baseY = 0.28;
        break;
      }

      case 'boss_sirocco': {
        // Twin counter-rotating 4-blade cyclotron turbines around central spindle
        primary = this.createOutlinedMesh(new THREE.CylinderGeometry(0.75, 0.75, 4.4, 8), darkMat, 0.2);
        primary.position.y = 2.6;
        group.add(primary);
        const makeTurbine = (mat: THREE.Material, yPos: number) => {
          const tGroup = new THREE.Group();
          tGroup.position.y = yPos;
          const b1 = this.createOutlinedMesh(new THREE.BoxGeometry(5.8, 0.34, 0.85), mat, 0.15);
          const b2 = this.createOutlinedMesh(new THREE.BoxGeometry(0.85, 0.34, 5.8), mat, 0.15);
          tGroup.add(b1, b2);
          group.add(tGroup);
          return tGroup;
        };
        ringA = makeTurbine(lightMat, 2.0);
        ringB = makeTurbine(darkMat, 3.45);
        const capGeo = new THREE.TorusGeometry(3.25, 0.14, 6, 24);
        capGeo.rotateX(Math.PI / 2);
        ringC = this.createOutlinedMesh(capGeo, accentMat, 0.1, false);
        ringC.position.y = 2.7;
        group.add(ringC);
        sigil = addSigil(2.9, 3.4, 16);
        shadowSize = 5.8;
        baseY = 0.4;
        break;
      }

      case 'boss_caryatid': {
        // Floating temple pediment canopy + 4 stately fluted stone columns
        const canopy = this.createOutlinedMesh(new THREE.BoxGeometry(4.4, 0.85, 4.4), lightMat, 0.22);
        canopy.position.y = 4.6;
        ringA = canopy;
        group.add(canopy);
        const roof = this.createOutlinedMesh(new THREE.ConeGeometry(3.15, 1.45, 4), darkMat, 0.2);
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 5.75;
        group.add(roof);
        primary = this.createOutlinedMesh(new THREE.CylinderGeometry(0.85, 0.85, 2.4, 8), accentMat, 0.16, false);
        primary.position.y = 2.6;
        group.add(primary);
        const colGeo = new THREE.CylinderGeometry(0.46, 0.56, 3.8, 8);
        for (let i = 0; i < 4; i++) {
          const col = this.createOutlinedMesh(colGeo, i % 2 === 0 ? lightMat : darkMat, 0.16);
          orbiters.push(col);
          group.add(col);
        }
        sigil = addSigil(3.0, 3.5, 4);
        shadowSize = 6.2;
        baseY = 0.22;
        break;
      }

      case 'boss_keystone': {
        // Suspended monumental stone arch framing a heavy swinging pendulum axe
        const leftPier = this.createOutlinedMesh(new THREE.BoxGeometry(0.95, 4.6, 1.15), darkMat, 0.2);
        leftPier.position.set(-2.2, 2.4, 0);
        const rightPier = this.createOutlinedMesh(new THREE.BoxGeometry(0.95, 4.6, 1.15), darkMat, 0.2);
        rightPier.position.set(2.2, 2.4, 0);
        const archTop = this.createOutlinedMesh(new THREE.BoxGeometry(5.6, 1.05, 1.35), lightMat, 0.22);
        archTop.position.set(0, 5.05, 0);
        group.add(leftPier, rightPier, archTop);
        primary = new THREE.Group();
        primary.position.set(0, 4.65, 0);
        const rod = this.createOutlinedMesh(new THREE.CylinderGeometry(0.16, 0.16, 2.8, 6), lightMat, 0.1);
        rod.position.y = -1.4;
        const axeHead = this.createOutlinedMesh(new THREE.BoxGeometry(1.9, 1.45, 0.55), accentMat, 0.16);
        axeHead.position.y = -3.05;
        primary.add(rod, axeHead);
        group.add(primary);
        sigil = addSigil(2.8, 3.3, 12);
        shadowSize = 5.8;
        baseY = 0.2;
        break;
      }

      case 'boss_architrave': {
        // Massive horizontal monumental lintel + twin counterweights + 4 orbiting lattice cubes
        const lintel = this.createOutlinedMesh(new THREE.BoxGeometry(6.2, 1.25, 1.85), darkMat, 0.24);
        lintel.position.y = 3.85;
        ringA = lintel;
        group.add(lintel);
        primary = this.createOutlinedMesh(new THREE.BoxGeometry(1.45, 1.45, 1.45), accentMat, 0.16, false);
        primary.position.y = 2.05;
        group.add(primary);
        const cubeGeo = new THREE.BoxGeometry(0.92, 0.92, 0.92);
        for (let i = 0; i < 4; i++) {
          const cb = this.createOutlinedMesh(cubeGeo, lightMat, 0.15);
          orbiters.push(cb);
          group.add(cb);
        }
        sigil = addSigil(3.1, 3.65, 4);
        shadowSize = 6.2;
        baseY = 0.35;
        break;
      }

      case 'boss_eclipse': {
        // Pitch-obsidian icosahedron sphere + blazing solar corona ring + 2 crescent arcs
        primary = this.createOutlinedMesh(new THREE.IcosahedronGeometry(1.85, 1), darkMat, 0.22);
        primary.position.y = 2.85;
        group.add(primary);
        ringA = this.createOutlinedMesh(new THREE.TorusGeometry(2.75, 0.2, 6, 28), accentMat, 0.13, false);
        ringA.position.y = 2.85;
        group.add(ringA);
        ringB = this.createOutlinedMesh(new THREE.TorusGeometry(3.4, 0.14, 6, 32), lightMat, 0.12, false);
        ringB.position.y = 2.85;
        group.add(ringB);
        const cresGeo = new THREE.BoxGeometry(0.42, 2.2, 1.15);
        for (let i = 0; i < 4; i++) {
          const cr = this.createOutlinedMesh(cresGeo, i % 2 === 0 ? accentMat : lightMat, 0.14);
          orbiters.push(cr);
          group.add(cr);
        }
        sigil = addSigil(2.8, 3.35, 32);
        shadowSize = 5.8;
        baseY = 0.45;
        break;
      }

      case 'boss_abyssal_bell': {
        // Giant inverted stepped cathedral bell + oscillating glowing clapper + dual sonar rings
        const bellCrown = this.createOutlinedMesh(new THREE.CylinderGeometry(1.15, 2.05, 2.2, 8), darkMat, 0.22);
        bellCrown.position.y = 3.85;
        const bellRim = this.createOutlinedMesh(new THREE.CylinderGeometry(2.05, 2.85, 1.45, 8), lightMat, 0.22);
        bellRim.position.y = 2.1;
        group.add(bellCrown, bellRim);
        primary = this.createOutlinedMesh(new THREE.OctahedronGeometry(0.98, 0), accentMat, 0.16, false);
        primary.position.y = 1.55;
        group.add(primary);
        const sr1 = new THREE.TorusGeometry(3.15, 0.14, 6, 28);
        sr1.rotateX(Math.PI / 2);
        ringA = this.createOutlinedMesh(sr1, accentMat, 0.1, false);
        ringA.position.y = 1.1;
        group.add(ringA);
        const sr2 = new THREE.TorusGeometry(3.85, 0.1, 6, 32);
        sr2.rotateX(Math.PI / 2);
        ringB = this.createOutlinedMesh(sr2, lightMat, 0.1, false);
        ringB.position.y = 0.65;
        group.add(ringB);
        sigil = addSigil(3.1, 3.65, 24);
        shadowSize = 6.2;
        baseY = 0.35;
        break;
      }

      case 'boss_null_hydra': {
        // Central void nexus ring + 3 large tethered orbiting octahedral hydra cores
        primary = this.createOutlinedMesh(new THREE.TorusGeometry(1.45, 0.22, 6, 18), accentMat, 0.14, false);
        primary.position.y = 2.65;
        group.add(primary);
        const ringGeo = new THREE.TorusGeometry(2.85, 0.12, 5, 3);
        ringGeo.rotateX(Math.PI / 2);
        ringA = this.createOutlinedMesh(ringGeo, lightMat, 0.12, false);
        ringA.position.y = 2.65;
        group.add(ringA);
        const headGeo = new THREE.OctahedronGeometry(1.18, 0);
        for (let i = 0; i < 3; i++) {
          const head = this.createOutlinedMesh(headGeo, i === 0 ? lightMat : darkMat, 0.18);
          orbiters.push(head);
          group.add(head);
        }
        sigil = addSigil(2.8, 3.3, 3);
        shadowSize = 5.8;
        baseY = 0.45;
        break;
      }

      case 'boss_bridgebreaker': {
        // Twin-hulled brutalist basalt catamaran + central ram prism + 4 swept wing-fins
        const leftHull = this.createOutlinedMesh(new THREE.BoxGeometry(1.25, 2.2, 4.8), darkMat, 0.22);
        leftHull.position.set(-2.1, 1.85, 0);
        const rightHull = this.createOutlinedMesh(new THREE.BoxGeometry(1.25, 2.2, 4.8), darkMat, 0.22);
        rightHull.position.set(2.1, 1.85, 0);
        const deck = this.createOutlinedMesh(new THREE.BoxGeometry(4.6, 0.72, 2.8), lightMat, 0.2);
        deck.position.set(0, 2.75, 0);
        group.add(leftHull, rightHull, deck);
        primary = this.createOutlinedMesh(new THREE.ConeGeometry(1.15, 2.6, 4), accentMat, 0.18);
        primary.position.y = 4.2;
        group.add(primary);
        const finGeo = new THREE.BoxGeometry(1.6, 0.32, 0.85);
        for (let i = 0; i < 4; i++) {
          const fin = this.createOutlinedMesh(finGeo, lightMat, 0.14);
          orbiters.push(fin);
          group.add(fin);
        }
        sigil = addSigil(3.2, 3.75, 8);
        shadowSize = 6.5;
        baseY = 0.24;
        break;
      }

      case 'boss_maelstrom': {
        // 3 nested counter-spinning tilted vortex toroids + singularity octahedron + 6 needles
        primary = this.createOutlinedMesh(new THREE.OctahedronGeometry(1.25, 0), accentMat, 0.16, false);
        primary.position.y = 2.85;
        group.add(primary);
        ringA = this.createOutlinedMesh(new THREE.TorusGeometry(2.1, 0.24, 6, 20), darkMat, 0.15, false);
        ringA.position.y = 2.85;
        group.add(ringA);
        ringB = this.createOutlinedMesh(new THREE.TorusGeometry(2.95, 0.2, 6, 24), lightMat, 0.14, false);
        ringB.position.y = 2.85;
        group.add(ringB);
        ringC = this.createOutlinedMesh(new THREE.TorusGeometry(3.7, 0.14, 6, 28), accentMat, 0.11, false);
        ringC.position.y = 2.85;
        group.add(ringC);
        const ndGeo = new THREE.ConeGeometry(0.28, 1.45, 4);
        for (let i = 0; i < 6; i++) {
          const nd = this.createOutlinedMesh(ndGeo, i % 2 === 0 ? lightMat : darkMat, 0.12);
          orbiters.push(nd);
          group.add(nd);
        }
        sigil = addSigil(3.0, 3.6, 24);
        shadowSize = 6.2;
        baseY = 0.45;
        break;
      }

      case 'boss_sovereign':
      default: {
        // Apex 4D nested hyper-octahedron + dual orthogonal rings + 8 crown blades
        const outerPoly = this.createOutlinedMesh(new THREE.OctahedronGeometry(2.05, 0), darkMat, 0.24);
        outerPoly.position.y = 3.1;
        group.add(outerPoly);
        primary = this.createOutlinedMesh(new THREE.IcosahedronGeometry(1.18, 0), accentMat, 0.16, false);
        primary.position.y = 3.1;
        group.add(primary);
        ringA = this.createOutlinedMesh(new THREE.TorusGeometry(2.85, 0.18, 6, 32), lightMat, 0.14, false);
        ringA.position.y = 3.1;
        group.add(ringA);
        ringB = this.createOutlinedMesh(new THREE.TorusGeometry(3.65, 0.15, 6, 36), accentMat, 0.12, false);
        ringB.position.y = 3.1;
        group.add(ringB);
        const crownBladeGeo = new THREE.OctahedronGeometry(0.55, 0);
        crownBladeGeo.scale(0.45, 2.0, 0.45);
        for (let i = 0; i < 8; i++) {
          const bl = this.createOutlinedMesh(crownBladeGeo, i % 2 === 0 ? lightMat : darkMat, 0.13);
          orbiters.push(bl);
          group.add(bl);
        }
        sigil = addSigil(3.3, 3.9, 8);
        shadowSize = 6.8;
        baseY = 0.5;
        break;
      }
    }

    this.scene.add(group);
    return {
      kind,
      group,
      primary,
      ringA,
      ringB,
      ringC,
      orbiters,
      sigil,
      shadowSize,
      baseY,
      assignedId: -1,
    };
  }

  private animateBossRig(
    rig: BossRigInstance,
    t: number,
    phaseOffset: number
  ): void {
    const tt = t + phaseOffset;
    rig.sigil.rotation.z = tt * 0.65;

    switch (rig.kind) {
      case 'boss_architect':
        rig.primary.rotation.set(tt * 1.4, tt * 2.2, 0);
        if (rig.ringA) rig.ringA.rotation.z = tt * 1.3;
        if (rig.ringB) {
          rig.ringB.rotation.y = -tt * 1.1;
          rig.ringB.rotation.z = tt * 0.8;
        }
        if (rig.ringC) rig.ringC.rotation.y = -tt * 1.8;
        for (let p = 0; p < rig.orbiters.length; p++) {
          const ang = tt * 0.9 + (p / 4) * Math.PI * 2;
          rig.orbiters[p].position.set(Math.cos(ang) * 2.45, 1.9 + Math.sin(tt * 2.4 + p) * 0.3, Math.sin(ang) * 2.45);
          rig.orbiters[p].rotation.y = -ang;
        }
        break;

      case 'boss_seraph':
        rig.primary.rotation.set(tt * 1.6, tt * 2.6, 0);
        if (rig.ringA) rig.ringA.rotation.set(tt * 1.5, tt * 0.8, 0);
        if (rig.ringB) rig.ringB.rotation.set(-tt * 1.1, tt * 1.4, Math.PI * 0.25);
        if (rig.ringC) rig.ringC.rotation.set(Math.PI * 0.35, -tt * 1.7, tt * 0.9);
        for (let w = 0; w < rig.orbiters.length; w++) {
          const ang = tt * 1.15 + (w / 6) * Math.PI * 2;
          const rad = 3.0 + Math.sin(tt * 3.0 + w) * 0.35;
          rig.orbiters[w].position.set(Math.cos(ang) * rad, 2.85 + Math.cos(tt * 2.4 + w) * 0.45, Math.sin(ang) * rad);
          rig.orbiters[w].rotation.set(0.35, -ang + Math.PI * 0.5, Math.sin(tt * 2 + w) * 0.25);
        }
        break;

      case 'boss_leviathan':
        rig.primary.rotation.y = tt * 1.2;
        if (rig.ringA) {
          rig.ringA.rotation.y = -tt * 1.9;
          rig.ringA.position.y = 5.4 + Math.sin(tt * 2.6) * 0.22;
        }
        for (let sh = 0; sh < rig.orbiters.length; sh++) {
          const ang = -tt * 0.72 + (sh / 6) * Math.PI * 2;
          rig.orbiters[sh].position.set(Math.cos(ang) * 3.15, 2.05 + Math.sin(tt * 2.0 + sh * 1.1) * 0.18, Math.sin(ang) * 3.15);
          rig.orbiters[sh].rotation.y = -ang;
        }
        break;

      case 'boss_mirage':
        rig.primary.rotation.set(tt * 1.8, tt * 2.6, 0);
        if (rig.ringA) {
          rig.ringA.position.y = 4.95 + Math.sin(tt * 2.8) * 0.32;
          rig.ringA.rotation.y = -tt * 0.9;
        }
        for (let i = 0; i < rig.orbiters.length; i++) {
          const ang = tt * 1.45 + (i / 4) * Math.PI * 2;
          rig.orbiters[i].position.set(Math.cos(ang) * 2.35, 3.0 + Math.sin(tt * 3.2 + i) * 0.4, Math.sin(ang) * 2.35);
          rig.orbiters[i].rotation.y = -ang;
        }
        break;

      case 'boss_dunespire':
        rig.primary.rotation.y = tt * 2.4;
        if (rig.ringA) rig.ringA.rotation.y = -tt * 1.1;
        if (rig.ringB) rig.ringB.rotation.z = tt * 1.3;
        for (let i = 0; i < rig.orbiters.length; i++) {
          const ang = tt * 0.85 + (i / 4) * Math.PI * 2;
          rig.orbiters[i].position.set(Math.cos(ang) * 2.85, 2.5 + Math.sin(tt * 2.2 + i) * 0.35, Math.sin(ang) * 2.85);
          rig.orbiters[i].rotation.y = -ang;
        }
        break;

      case 'boss_sirocco':
        rig.primary.rotation.y = tt * 1.5;
        if (rig.ringA) rig.ringA.rotation.y = tt * 3.8;
        if (rig.ringB) rig.ringB.rotation.y = -tt * 4.2;
        if (rig.ringC) rig.ringC.rotation.z = tt * 1.8;
        break;

      case 'boss_caryatid':
        rig.primary.rotation.y = tt * 1.4;
        if (rig.ringA) rig.ringA.position.y = 4.6 + Math.sin(tt * 2.0) * 0.16;
        for (let i = 0; i < rig.orbiters.length; i++) {
          const ang = tt * 0.55 + (i / 4) * Math.PI * 2 + Math.PI / 4;
          rig.orbiters[i].position.set(Math.cos(ang) * 2.4, 2.25, Math.sin(ang) * 2.4);
          rig.orbiters[i].rotation.y = -ang;
        }
        break;

      case 'boss_keystone':
        rig.primary.rotation.z = Math.sin(tt * 2.4) * 0.65;
        rig.group.rotation.y = tt * 0.42;
        break;

      case 'boss_architrave':
        rig.primary.rotation.set(tt * 1.2, tt * 1.6, 0);
        if (rig.ringA) rig.ringA.rotation.y = Math.sin(tt * 0.7) * 0.55;
        for (let i = 0; i < rig.orbiters.length; i++) {
          const ang = tt * 1.0 + (i / 4) * Math.PI * 2;
          rig.orbiters[i].position.set(Math.cos(ang) * 2.9, 2.1 + Math.cos(tt * 2.4 + i) * 0.4, Math.sin(ang) * 2.9);
          rig.orbiters[i].rotation.set(tt * 1.1, tt * 1.5, 0);
        }
        break;

      case 'boss_eclipse':
        rig.primary.rotation.y = tt * 0.75;
        if (rig.ringA) rig.ringA.rotation.set(0.65, tt * 1.6, tt * 0.9);
        if (rig.ringB) rig.ringB.rotation.set(-0.55, -tt * 1.2, tt * 0.6);
        for (let i = 0; i < rig.orbiters.length; i++) {
          const ang = tt * 1.25 + (i / 4) * Math.PI * 2;
          rig.orbiters[i].position.set(Math.cos(ang) * 3.1, 2.85 + Math.sin(tt * 2.5 + i) * 0.35, Math.sin(ang) * 3.1);
          rig.orbiters[i].rotation.y = -ang;
        }
        break;

      case 'boss_abyssal_bell':
        rig.primary.position.set(Math.sin(tt * 3.1) * 0.42, 1.55, Math.cos(tt * 3.1) * 0.42);
        rig.primary.rotation.y = tt * 2.2;
        if (rig.ringA) {
          const s1 = 0.9 + Math.sin(tt * 3.0) * 0.14;
          rig.ringA.scale.setScalar(s1);
        }
        if (rig.ringB) {
          const s2 = 0.9 + Math.cos(tt * 3.0) * 0.14;
          rig.ringB.scale.setScalar(s2);
        }
        break;

      case 'boss_null_hydra':
        rig.primary.rotation.set(tt * 1.5, tt * 1.8, 0);
        if (rig.ringA) rig.ringA.rotation.z = tt * 1.1;
        for (let i = 0; i < rig.orbiters.length; i++) {
          const ang = tt * 1.35 + (i / 3) * Math.PI * 2;
          rig.orbiters[i].position.set(Math.cos(ang) * 2.65, 2.65 + Math.sin(tt * 2.8 + i * 2) * 0.35, Math.sin(ang) * 2.65);
          rig.orbiters[i].rotation.set(tt * 1.6, -ang, tt * 1.2);
        }
        break;

      case 'boss_bridgebreaker':
        rig.primary.rotation.y = tt * 1.9;
        rig.group.rotation.y = Math.sin(tt * 0.65) * 0.35;
        for (let i = 0; i < rig.orbiters.length; i++) {
          const side = i < 2 ? -1 : 1;
          const zOff = i % 2 === 0 ? -1.35 : 1.35;
          rig.orbiters[i].position.set(side * 3.35, 2.6 + Math.sin(tt * 3.0 + i) * 0.22, zOff);
          rig.orbiters[i].rotation.z = side * (0.25 + Math.sin(tt * 2.5 + i) * 0.18);
        }
        break;

      case 'boss_maelstrom':
        rig.primary.rotation.set(tt * 2.4, tt * 3.1, 0);
        if (rig.ringA) rig.ringA.rotation.set(tt * 2.0, tt * 1.2, 0);
        if (rig.ringB) rig.ringB.rotation.set(-tt * 1.4, tt * 2.2, 0.7);
        if (rig.ringC) rig.ringC.rotation.set(0.8, -tt * 1.8, tt * 1.6);
        for (let i = 0; i < rig.orbiters.length; i++) {
          const ang = tt * 2.1 + (i / 6) * Math.PI * 2;
          rig.orbiters[i].position.set(Math.cos(ang) * 3.25, 2.85 + Math.sin(tt * 3.5 + i) * 0.55, Math.sin(ang) * 3.25);
          rig.orbiters[i].rotation.set(tt * 2.0, -ang, 0);
        }
        break;

      case 'boss_sovereign':
      default:
        rig.primary.rotation.set(tt * 1.8, tt * 2.5, tt * 1.1);
        if (rig.ringA) rig.ringA.rotation.set(tt * 1.3, tt * 0.9, 0.4);
        if (rig.ringB) rig.ringB.rotation.set(-tt * 0.9, -tt * 1.5, 0.9);
        for (let i = 0; i < rig.orbiters.length; i++) {
          const ang = tt * 1.2 + (i / 8) * Math.PI * 2;
          const rad = 3.45 + Math.sin(tt * 2.4 + i) * 0.35;
          rig.orbiters[i].position.set(Math.cos(ang) * rad, 3.1 + Math.cos(tt * 2.2 + i * 0.9) * 0.45, Math.sin(ang) * rad);
          rig.orbiters[i].rotation.set(0.28, -ang, Math.sin(tt * 1.8 + i) * 0.25);
        }
        break;
    }
  }

  private updateMirrorCloneTesseract(
    cx: number,
    cz: number,
    timeSec: number,
    heading: number,
    tier: PlayerFormTier,
    playerScale: number
  ): void {
    this.cloneGroup.visible = true;
    this.cloneGroup.position.set(cx, 0, cz);
    this.cloneGroup.scale.setScalar(playerScale);
    this.cloneShadowMesh.rotation.y = -timeSec * 0.45;

    const aXW = timeSec * (0.75 + tier * 0.14) + 0.9;
    const aZW = timeSec * (0.52 + tier * 0.1) + 0.6;
    const aXY = heading * 0.35 + timeSec * 0.32;

    const cXW = Math.cos(aXW);
    const sXW = Math.sin(aXW);
    const cZW = Math.cos(aZW);
    const sZW = Math.sin(aZW);
    const cXY = Math.cos(aXY);
    const sXY = Math.sin(aXY);

    const d4 = 2.75;
    const baseScale = tier === 4 ? 0.72 : tier === 3 ? 0.68 : tier === 2 ? 0.65 : 0.62;
    const centerY = 1.28 + Math.sin(timeSec * 3.8) * 0.09;

    for (let i = 0; i < 16; i++) {
      const v = TESSERACT_VERTS_4D[i];
      let x = v[0];
      let y = v[1];
      let z = v[2];
      let w = v[3];

      const x1 = x * cXW - w * sXW;
      const w1 = x * sXW + w * cXW;
      x = x1;
      w = w1;

      const z1 = z * cZW - w * sZW;
      const w2 = z * sZW + w * cZW;
      z = z1;
      w = w2;

      const x2 = x * cXY - y * sXY;
      const y2 = x * sXY + y * cXY;
      x = x2;
      y = y2;

      const persp = (d4 / (d4 - w * 0.85)) * baseScale;
      this.cloneProjected4D[i].set(x * persp, centerY + y * persp * 0.92, z * persp);
    }

    const edgeThickness = tier >= 3 ? 0.114 : 0.098;
    for (let e = 0; e < 32; e++) {
      const [ia, ib] = TESSERACT_EDGES[e];
      const va = this.cloneProjected4D[ia];
      const vb = this.cloneProjected4D[ib];

      _pos.addVectors(va, vb).multiplyScalar(0.5);
      _dir.subVectors(vb, va);
      const len = _dir.length() || 0.01;
      _dir.divideScalar(len);
      _quat.setFromUnitVectors(_up, _dir);

      _scale.set(edgeThickness, len + edgeThickness * 0.45, edgeThickness);
      _mat4.compose(_pos, _quat, _scale);
      this.cloneEdgeInst.setMatrixAt(e, _mat4);

      _scale.set(edgeThickness * 0.34, len + edgeThickness * 0.08, edgeThickness * 0.34);
      _mat4.compose(_pos, _quat, _scale);
      this.cloneInnerEdgeInst.setMatrixAt(e, _mat4);
    }
    this.cloneEdgeInst.count = 32;
    this.cloneEdgeInst.instanceMatrix.needsUpdate = true;
    this.cloneInnerEdgeInst.count = 32;
    this.cloneInnerEdgeInst.instanceMatrix.needsUpdate = true;

    const jointSize = edgeThickness * 1.16;
    _quat.identity();
    _scale.setScalar(jointSize);
    for (let i = 0; i < 16; i++) {
      _mat4.compose(this.cloneProjected4D[i], _quat, _scale);
      this.cloneJointInst.setMatrixAt(i, _mat4);
    }
    this.cloneJointInst.count = 16;
    this.cloneJointInst.instanceMatrix.needsUpdate = true;
  }

  private updateHollowTesseract(
    px: number,
    pz: number,
    timeSec: number,
    heading: number,
    tier: PlayerFormTier,
    hitFlashing = false,
    playerScale = 1,
    colorId: TesseractColorId = 'obsidian',
    materialId: TesseractMaterialId = 'matte_clay',
    energyColorId: EnergyColorId = 'prism_classic',
    enableXray = false,
    agonyRatio = 0,
    spasmIntensity = 0,
    dt = 0.016,
    enchantEnabled = false,
    enchantColorId: EnchantmentColorId = 'arcane_violet',
    shieldReady = false,
    shieldHitTimer = 0,
    shieldReloadFlashTimer = 0,
    agonyGhost = false
  ): void {
    const colorDef = getTesseractColorDef(colorId);
    const matDef = getTesseractMaterialDef(materialId);
    const eColor = getEnergyColorDef(energyColorId);
    const enchDef = getEnchantmentColorDef(enchantColorId);

    // Health-proportional rotation acceleration & vibration + intense 0 HP hyperdimensional spasm
    const rotMult = 1 + agonyRatio * 2.4 + spasmIntensity * 14.0;
    this.tesseractPhase += Math.max(0.001, dt) * rotMult;
    const tRot = this.tesseractPhase;

    const vibAmp =
      spasmIntensity > 0
        ? 0.14 + spasmIntensity * 0.36
        : agonyRatio * agonyRatio * 0.13;
    const vibFreq = spasmIntensity > 0 ? 68 : 26 + agonyRatio * 28;
    const vibX = vibAmp > 0.001 ? Math.sin(timeSec * vibFreq * 1.13) * vibAmp : 0;
    const vibY = vibAmp > 0.001 ? Math.cos(timeSec * vibFreq * 1.47) * vibAmp * 0.7 : 0;
    const vibZ = vibAmp > 0.001 ? Math.sin(timeSec * vibFreq * 0.91 + 1.4) * vibAmp : 0;

    this.tesseractGroup.position.set(px + vibX, vibY, pz + vibZ);
    this.tesseractGroup.rotation.set(0, 0, 0);
    const spasmPulse = spasmIntensity > 0 ? 1 + Math.sin(timeSec * 52) * 0.14 * spasmIntensity : 1;
    this.tesseractGroup.scale.setScalar(playerScale * spasmPulse);
    this.tesseractShadowMesh.visible = true;
    this.tesseractShadowMesh.rotation.y = tRot * 0.4;

    const spasmWhite = spasmIntensity > 0.25 && Math.sin(timeSec * 46) > 0;
    this.tesseractEdgeMat.color.setHex(hitFlashing || spasmWhite ? 0xffffff : colorDef.hex);
    this.scytheOutlineMat.color.setHex(colorDef.hex);
    this.scytheSlashMat.uniforms.uSlashColor.value.setHex(colorDef.hex);
    this.tesseractEdgeMat.metalness = matDef.metalness;
    this.tesseractEdgeMat.roughness = matDef.roughness;
    const matOpacity = agonyGhost ? 0.34 : matDef.opacity;
    const wantTransparent = agonyGhost || matDef.transparent;
    this.tesseractEdgeMat.opacity = matOpacity;
    this.tesseractEdgeMat.clearcoat = matDef.clearcoat ?? 0;
    this.tesseractEdgeMat.clearcoatRoughness = matDef.clearcoatRoughness ?? 0.2;
    this.tesseractEdgeMat.iridescence = matDef.iridescence ?? 0;
    this.tesseractEdgeMat.iridescenceIOR = matDef.iridescenceIOR ?? 1.3;
    this.tesseractEdgeMat.sheen = matDef.sheen ?? 0;
    this.tesseractEdgeMat.sheenRoughness = matDef.sheenRoughness ?? 0.5;
    this.tesseractEdgeMat.sheenColor.setHex(colorDef.hex).lerp(_color.setHex(0xffffff), 0.45);
    if (this.tesseractEdgeMat.transparent !== wantTransparent) {
      this.tesseractEdgeMat.transparent = wantTransparent;
      this.tesseractEdgeMat.needsUpdate = true;
    }

    this.tesseractEnchantUniforms.uEnchantActive.value = enchantEnabled ? 1.0 : 0.0;
    this.tesseractEnchantUniforms.uEnchantTime.value = timeSec;
    this.tesseractEnchantUniforms.uEnchantColor.value.setHex(enchDef.hex);
    this.tesseractEnchantUniforms.uEnchantRainbow.value = enchDef.isRainbow ? 1.0 : 0.0;
    this.tesseractEnchantUniforms.uEnchantIsBiColor.value = enchDef.isBiColor ? 1.0 : 0.0;
    if (enchDef.secondaryHex) {
      this.tesseractEnchantUniforms.uEnchantSecondaryColor.value.setHex(enchDef.secondaryHex);
    }

    if (hitFlashing) {
      this.tesseractInnerMat.color.setHex(0x111115);
    } else if (spasmIntensity > 0.15) {
      this.tesseractInnerMat.color.setHex(0xffffff);
    } else if (energyColorId === 'prism_classic') {
      this.tesseractInnerMat.color.setHex(0xffffff);
    } else {
      _color.setHex(eColor.hex);
      const pulse = 0.88 + Math.sin(timeSec * 4.0) * 0.12;
      this.tesseractInnerMat.color.copy(_color).multiplyScalar(pulse);
    }
    this.tesseractXrayMat.color.setHex(eColor.hex);

    const aXW = tRot * (0.75 + tier * 0.14);
    const aZW = tRot * (0.52 + tier * 0.1);
    const aXY = heading * 0.35 + tRot * 0.32;

    const cXW = Math.cos(aXW);
    const sXW = Math.sin(aXW);
    const cZW = Math.cos(aZW);
    const sZW = Math.sin(aZW);
    const cXY = Math.cos(aXY);
    const sXY = Math.sin(aXY);

    const d4 = 2.75;
    const baseScale = tier === 4 ? 0.72 : tier === 3 ? 0.68 : tier === 2 ? 0.65 : 0.62;
    const centerY = 1.28;

    for (let i = 0; i < 16; i++) {
      const v = TESSERACT_VERTS_4D[i];
      let x = v[0];
      let y = v[1];
      let z = v[2];
      let w = v[3];

      const x1 = x * cXW - w * sXW;
      const w1 = x * sXW + w * cXW;
      x = x1;
      w = w1;

      const z1 = z * cZW - w * sZW;
      const w2 = z * sZW + w * cZW;
      z = z1;
      w = w2;

      const x2 = x * cXY - y * sXY;
      const y2 = x * sXY + y * cXY;
      x = x2;
      y = y2;

      const persp = (d4 / (d4 - w * 0.85)) * baseScale;
      this.projected4D[i].set(x * persp, centerY + y * persp * 0.92, z * persp);
    }

    const edgeThickness = tier >= 3 ? 0.118 : 0.102;

    for (let e = 0; e < 32; e++) {
      const [ia, ib] = TESSERACT_EDGES[e];
      const va = this.projected4D[ia];
      const vb = this.projected4D[ib];

      _pos.addVectors(va, vb).multiplyScalar(0.5);
      _dir.subVectors(vb, va);
      const len = _dir.length() || 0.01;
      _dir.divideScalar(len);
      _quat.setFromUnitVectors(_up, _dir);

      _scale.set(edgeThickness, len + edgeThickness * 0.45, edgeThickness);
      _mat4.compose(_pos, _quat, _scale);
      this.tesseractEdgeInst.setMatrixAt(e, _mat4);
      if (enableXray) {
        // Finer precision X-ray silhouette lines (~56% thickness) so occluded wireframe clearly distinguishes itself
        const xrayT = edgeThickness * 0.56;
        _scale.set(xrayT, len + xrayT * 0.32, xrayT);
        _mat4.compose(_pos, _quat, _scale);
        this.tesseractXrayInst.setMatrixAt(e, _mat4);
      }
      if (enchantEnabled) {
        _scale.set(edgeThickness * 1.36, len + edgeThickness * 0.65, edgeThickness * 1.36);
        _mat4.compose(_pos, _quat, _scale);
        this.tesseractEnchantAuraInst.setMatrixAt(e, _mat4);
      }

      _scale.set(edgeThickness * 0.34, len + edgeThickness * 0.08, edgeThickness * 0.34);
      _mat4.compose(_pos, _quat, _scale);
      this.tesseractInnerEdgeInst.setMatrixAt(e, _mat4);
    }
    this.tesseractEdgeInst.count = 32;
    this.tesseractEdgeInst.instanceMatrix.needsUpdate = true;
    this.tesseractInnerEdgeInst.count = 32;
    this.tesseractInnerEdgeInst.instanceMatrix.needsUpdate = true;

    if (enchantEnabled) {
      this.tesseractEnchantAuraInst.count = 32;
      this.tesseractEnchantAuraInst.instanceMatrix.needsUpdate = true;
    } else {
      this.tesseractEnchantAuraInst.count = 0;
    }

    if (enableXray) {
      this.tesseractXrayInst.count = 32;
      this.tesseractXrayInst.instanceMatrix.needsUpdate = true;
    } else {
      this.tesseractXrayInst.count = 0;
    }

    const jointSize = edgeThickness * 1.18;
    _quat.identity();
    _scale.setScalar(jointSize);
    for (let i = 0; i < 16; i++) {
      _mat4.compose(this.projected4D[i], _quat, _scale);
      this.tesseractJointInst.setMatrixAt(i, _mat4);
    }
    this.tesseractJointInst.count = 16;
    this.tesseractJointInst.instanceMatrix.needsUpdate = true;

    // 3D Reactive Aegis Second Skin (concentrically hugs the Tesseract; white 15% waiting, 60% thicker hit pulse, 1s neon flicker on reload completion)
    const isReloadFlashing = shieldReady && shieldReloadFlashTimer > 0 && shieldHitTimer <= 0;
    let neonVisible = true;
    let neonBoost = 0;
    if (isReloadFlashing) {
      const t = 1.0 - Math.max(0, Math.min(1, shieldReloadFlashTimer));
      neonVisible =
        (t >= 0.0 && t < 0.07) ||
        (t >= 0.15 && t < 0.22) ||
        (t >= 0.31 && t < 0.40) ||
        (t >= 0.47 && t < 0.62) ||
        (t >= 0.68 && t < 0.76) ||
        t >= 0.81;
      neonBoost = t < 0.81 ? 0.40 : Math.max(0, 1 - (t - 0.81) / 0.19) * 0.28;
    }

    if ((shieldReady || shieldHitTimer > 0) && neonVisible) {
      const hitRatio = Math.max(0, Math.min(1, shieldHitTimer / 0.55));
      const hitPulse = Math.sin(hitRatio * Math.PI);
      const aegisExpansion = 1.05 + hitPulse * 0.16;
      const aegisOpacity = Math.min(0.65, 0.15 + hitPulse * 0.45 + neonBoost);
      const thicknessMult = 1.38 + hitPulse * 0.85 + neonBoost * 0.45;
      this.shieldAegisMat.opacity = aegisOpacity;
      this.shieldAegisMat.emissiveIntensity = 0.28 + hitPulse * 1.65 + neonBoost * 2.4;
      this.shieldAegisMat.color.setHex(0xffffff);
      this.shieldAegisMat.emissive.setHex(0xffffff);

      for (let e = 0; e < 32; e++) {
        const [ia, ib] = TESSERACT_EDGES[e];
        const va = this.projected4D[ia];
        const vb = this.projected4D[ib];

        _pos.addVectors(va, vb).multiplyScalar(0.5);
        _pos.y -= centerY;
        _pos.multiplyScalar(aegisExpansion);
        _pos.y += centerY;

        _dir.subVectors(vb, va);
        const rawLen = _dir.length() || 0.01;
        const len = rawLen * aegisExpansion;
        _dir.divideScalar(rawLen);
        _quat.setFromUnitVectors(_up, _dir);

        _scale.set(edgeThickness * thicknessMult, len + edgeThickness * 0.45, edgeThickness * thicknessMult);
        _mat4.compose(_pos, _quat, _scale);
        this.shieldAegisInst.setMatrixAt(e, _mat4);
      }
      this.shieldAegisInst.count = 32;
      this.shieldAegisInst.instanceMatrix.needsUpdate = true;

      for (let j = 0; j < 16; j++) {
        const v = this.projected4D[j];
        _pos.copy(v);
        _pos.y -= centerY;
        _pos.multiplyScalar(aegisExpansion);
        _pos.y += centerY;
        _quat.identity();
        _scale.setScalar(edgeThickness * thicknessMult * 1.24);
        _mat4.compose(_pos, _quat, _scale);
        this.shieldAegisJointInst.setMatrixAt(j, _mat4);
      }
      this.shieldAegisJointInst.count = 16;
      this.shieldAegisJointInst.instanceMatrix.needsUpdate = true;
    } else {
      this.shieldAegisInst.count = 0;
      this.shieldAegisJointInst.count = 0;
    }
  }

  private applyEnergyColor(
    energyColorId: EnergyColorId,
    tesseractColorId?: TesseractColorId,
    enchantColorId?: EnchantmentColorId,
    enchantEnabled?: boolean
  ): void {
    const def = getEnergyColorDef(energyColorId);
    const hasTint = energyColorId === 'prism_classic' ? 0.0 : 1.0;
    const tessDef = tesseractColorId ? getTesseractColorDef(tesseractColorId) : undefined;
    const enchDef = (enchantEnabled && enchantColorId) ? getEnchantmentColorDef(enchantColorId) : undefined;

    // Harmonic multi-tone palette: primary energy + secondary blend with skin + glow from enchant/palette
    const primaryCol = new THREE.Color(def.palette.primaryHex);
    const secondaryCol = new THREE.Color(def.palette.secondaryHex);
    if (tessDef) {
      secondaryCol.lerp(new THREE.Color(tessDef.hex), 0.22);
    }
    const glowCol = enchDef ? new THREE.Color(enchDef.hex) : new THREE.Color(def.palette.glowHex);

    _color.copy(primaryCol);
    this.beamShaderMat.uniforms.uEnergyColor.value.copy(_color);
    this.beamShaderMat.uniforms.uHasTint.value = hasTint;
    this.lanceTrailMat.uniforms.uEnergyColor.value.copy(_color);
    this.lanceTrailMat.uniforms.uHasTint.value = hasTint;
    this.scytheGhostMat.uniforms.uEnergyColor.value.copy(_color);
    this.scytheGhostMat.uniforms.uHasTint.value = hasTint;
    this.whipSlashMat.uniforms.uEnergyColor.value.copy(_color);
    this.whipSlashMat.uniforms.uHasTint.value = hasTint;
    this.whipScarGroundMat.uniforms.uEnergyColor.value.copy(_color);
    this.whipScarGroundMat.uniforms.uHasTint.value = hasTint;
    this.whipScarLightMat.uniforms.uEnergyColor.value.copy(_color);
    this.whipScarLightMat.uniforms.uHasTint.value = hasTint;
    this.pendulumBreachGroundMat.uniforms.uEnergyColor.value.copy(_color);
    this.pendulumBreachGroundMat.uniforms.uHasTint.value = hasTint;
    this.pendulumBreachSlashMat.uniforms.uEnergyColor.value.copy(_color);
    this.pendulumBreachSlashMat.uniforms.uHasTint.value = hasTint;
    this.trailTileMat.uniforms.uEnergyColor.value.copy(_color);
    this.trailTileMat.uniforms.uHasTint.value = hasTint;
    this.trailHeatMat.uniforms.uEnergyColor.value.copy(_color);
    this.trailHeatMat.uniforms.uHasTint.value = hasTint;
    this.monolithCrackMat.uniforms.uEnergyColor.value.copy(_color);
    this.monolithCrackMat.uniforms.uHasTint.value = hasTint;
    this.luminousOrbMat.uniforms.uEnergyColor.value.copy(_color);
    this.luminousOrbMat.uniforms.uHasTint.value = hasTint;
    this.vortexRingMat.uniforms.uEnergyColor.value.copy(_color);
    this.vortexRingMat.uniforms.uHasTint.value = hasTint;
    this.ringShaderMat.uniforms.uEnergyColor.value.copy(_color);
    this.ringShaderMat.uniforms.uHasTint.value = hasTint;
    this.sphereWaveShaderMat.uniforms.uEnergyColor.value.copy(_color);
    this.sphereWaveShaderMat.uniforms.uHasTint.value = hasTint;
    this.arcShaderMat.uniforms.uEnergyColor.value.copy(_color);
    this.arcShaderMat.uniforms.uHasTint.value = hasTint;
    this.flareShaderMat.uniforms.uEnergyColor.value.copy(_color);
    this.flareShaderMat.uniforms.uHasTint.value = hasTint;
    this.guillotineFrameMat.uniforms.uEnergyColor.value.copy(_color);
    this.guillotineFrameMat.uniforms.uHasTint.value = hasTint;
    this.resonanceHaloMat.uniforms.uEnergyColor.value.copy(_color);
    this.resonanceHaloMat.uniforms.uHasTint.value = hasTint;
    this.minkowskiOuterMat.uniforms.uEnergyColor.value.copy(_color);
    this.minkowskiOuterMat.uniforms.uHasTint.value = hasTint;

    weaponChromaticUniforms.uEnergyColor.value.copy(_color);
    weaponChromaticUniforms.uHasTint.value = hasTint;

    if (energyColorId === 'prism_classic') {
      this.playerLanceMat.color.setHex(0xffffff);
      this.playerScytheMat.color.setHex(0xeef8ff);
      this.playerScytheMat.emissive.copy(glowCol);
      this.playerScytheMat.emissiveIntensity = 0.35;
      this.scytheSlashMat.uniforms.uAccentColor.value.setHex(0xe0f2fe);
      this.playerDiscMat.color.setHex(0xe4e4e7);
      this.starBoomerangMat.color.setHex(0xffffff);
      this.tesseractMineMat.color.setHex(0xf4f4f5);
      this.playerOrbitMat.color.setHex(0xffffff);
      this.playerFamiliarMat.color.setHex(0xf4f4f2);
      this.playerFamiliarBoltMat.color.setHex(0xffffff);
      this.playerPylonMat.color.setHex(0x3f3f46);
      this.playerPylonOrbMat.color.setHex(0xffffff);
      this.playerPendulumMat.color.setHex(0xf4f4f5);
      this.pendulumChainMat.color.setHex(0x22242c);
      this.resonancePrismMat.color.setHex(0xffffff);
      this.guillotineArchMat.color.setHex(0x17181e);
      this.guillotineBladeMat.color.setHex(0xffffff);
      this.minkowskiInnerMat.color.setHex(0xffffff);
      this.shieldRingMat.color.setHex(0xffffff);
    } else {
      this.playerLanceMat.color.copy(secondaryCol).lerp(new THREE.Color(0xffffff), 0.35);
      this.playerScytheMat.color.copy(secondaryCol).lerp(new THREE.Color(0xffffff), 0.52);
      this.playerScytheMat.emissive.copy(glowCol);
      this.playerScytheMat.emissiveIntensity = 0.42;
      this.scytheSlashMat.uniforms.uAccentColor.value.copy(primaryCol).lerp(new THREE.Color(0xffffff), 0.35);
      this.playerDiscMat.color.copy(secondaryCol).lerp(new THREE.Color(0xd4d5d8), 0.35);
      this.starBoomerangMat.color.copy(primaryCol).lerp(new THREE.Color(0xffffff), 0.35);
      this.tesseractMineMat.color.copy(secondaryCol).lerp(new THREE.Color(0xf4f4f5), 0.42);
      this.playerOrbitMat.color.copy(primaryCol).lerp(new THREE.Color(0xffffff), 0.30);
      this.playerFamiliarMat.color.copy(secondaryCol).lerp(new THREE.Color(0xf4f4f2), 0.45);
      this.playerFamiliarBoltMat.color.copy(primaryCol);
      this.playerPylonMat.color.copy(secondaryCol).lerp(new THREE.Color(0x2c2e34), 0.55);
      this.playerPylonOrbMat.color.copy(primaryCol);
      this.playerPendulumMat.color.copy(secondaryCol).lerp(new THREE.Color(0xf4f4f5), 0.4);
      this.pendulumChainMat.color.copy(primaryCol).lerp(new THREE.Color(0x1b1d24), 0.78);
      this.resonancePrismMat.color.copy(primaryCol).lerp(new THREE.Color(0xffffff), 0.4);
      this.guillotineArchMat.color.copy(primaryCol).lerp(new THREE.Color(0x15161b), 0.86);
      this.guillotineBladeMat.color.copy(secondaryCol).lerp(new THREE.Color(0xffffff), 0.45);
      this.minkowskiInnerMat.color.setHex(0xffffff);
      this.shieldRingMat.color.copy(glowCol);
    }
  }

  private setSceneFogAndBg(bgHex: number, near: number, far: number): void {
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(bgHex);
    } else {
      this.scene.background = new THREE.Color(bgHex);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(bgHex);
      this.scene.fog.near = near;
      this.scene.fog.far = far;
    } else {
      this.scene.fog = new THREE.Fog(bgHex, near, far);
    }
  }

  applyBiome(biome: ClayBiome, arenaId: SpawnArenaId = 'base'): void {
    if (this.currentBiomeId === biome.id && this.currentArenaId === arenaId) return;
    this.currentBiomeId = biome.id;
    this.currentArenaId = arenaId;

    if (arenaId === 'abyss') {
      // Ultra-dark Abyssal Void: minimal ambient light; ONLY players, projectiles, and lasers illuminate the scene!
      this.targetFogNear = 54;
      this.targetFogFar = 134;
      this.targetFogDensity = 0.24;
      this.setSceneFogAndBg(0x03050a, this.targetFogNear, this.targetFogFar);
      this.hemiLight.color.setHex(0x1f2b44);
      this.hemiLight.groundColor.setHex(0x05070e);
      this.hemiLight.intensity = 0.14;
      this.keyLight.intensity = 0.12;
      this.abyssLight.intensity = 0;
      abyssLightUniforms.uAbyssMode.value = 1.0;
      this.floorMesh.visible = true;
      this.floorHoleUniforms.uHolesEnabled.value = 0;
      this.fogOverlayMesh.visible = true;
      this.fogOverlayMat.uniforms.uFogColor.value.setHex(0x040710);
      this.fogOverlayMat.uniforms.uNoiseScale.value = 0.068;
      this.fogOverlayMat.uniforms.uWindSpeed.value = 1.1;
      this.fogOverlayMat.uniforms.uDetail.value = 0.45;
      this.fogOverlayMat.uniforms.uMinAlpha.value = 0.0;
      this.baseFogBgHex = 0x03050a;
      this.baseFogOverlayHex = 0x040710;
      this.baseHemiHex = 0x1f2b44;
      this.baseHemiGroundHex = 0x05070e;
      this.baseHemiIntensity = 0.14;
      this.baseKeyIntensity = 0.12;
    } else if (arenaId === 'fog_desert') {
      abyssLightUniforms.uAbyssMode.value = 0.0;
      this.targetFogNear = 80;
      this.targetFogFar = 184;
      this.targetFogDensity = 0.75;
      this.setSceneFogAndBg(0xdad4c6, this.targetFogNear, this.targetFogFar);
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0x5c5e66);
      this.hemiLight.intensity = 0.88;
      this.keyLight.intensity = 1.5;
      this.abyssLight.intensity = 0;
      this.floorMesh.visible = true;
      this.floorHoleUniforms.uHolesEnabled.value = 0;
      this.fogOverlayMesh.visible = true;
      this.fogOverlayMat.uniforms.uFogColor.value.setHex(0xebe5d7);
      this.fogOverlayMat.uniforms.uNoiseScale.value = 0.022;
      this.fogOverlayMat.uniforms.uWindSpeed.value = 0.72;
      this.fogOverlayMat.uniforms.uDetail.value = 0.72;
      this.fogOverlayMat.uniforms.uMinAlpha.value = 0.22;
      this.fogOverlayMat.uniforms.uMaxAlpha.value = 0.94;
      this.baseFogBgHex = 0xdad4c6;
      this.baseFogOverlayHex = 0xebe5d7;
      this.baseHemiHex = 0xffffff;
      this.baseHemiGroundHex = 0x5c5e66;
      this.baseHemiIntensity = 0.88;
      this.baseKeyIntensity = 1.5;
    } else if (arenaId === 'colossal_island') {
      abyssLightUniforms.uAbyssMode.value = 0.0;
      // Exact Base Map floor & lighting with procedural 3D holes carved right out of the slabs
      this.targetFogNear = 78;
      this.targetFogFar = 172;
      this.targetFogDensity = 0.09;
      this.setSceneFogAndBg(biome.fogHex, this.targetFogNear, this.targetFogFar);
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0x5c5e66);
      this.hemiLight.intensity = 0.86;
      this.keyLight.intensity = 1.56;
      this.abyssLight.intensity = 0;
      this.floorMesh.visible = true;
      this.floorHoleUniforms.uHolesEnabled.value = 1;
      this.fogOverlayMesh.visible = true;
      this.fogOverlayMat.uniforms.uFogColor.value.setHex(biome.fogHex);
      this.fogOverlayMat.uniforms.uNoiseScale.value = 0.055;
      this.fogOverlayMat.uniforms.uWindSpeed.value = 1.0;
      this.fogOverlayMat.uniforms.uDetail.value = 0.35;
      this.fogOverlayMat.uniforms.uMinAlpha.value = 0.0;
      this.fogOverlayMat.uniforms.uMaxAlpha.value = 0.54;
      this.baseFogBgHex = biome.fogHex;
      this.baseFogOverlayHex = biome.fogHex;
      this.baseHemiHex = 0xffffff;
      this.baseHemiGroundHex = 0x5c5e66;
      this.baseHemiIntensity = 0.86;
      this.baseKeyIntensity = 1.56;
    } else if (arenaId === 'columns_zone') {
      abyssLightUniforms.uAbyssMode.value = 0.0;
      this.targetFogNear = 78;
      this.targetFogFar = 172;
      this.targetFogDensity = 0.1;
      this.setSceneFogAndBg(biome.fogHex, this.targetFogNear, this.targetFogFar);
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0x5c5e66);
      this.hemiLight.intensity = 0.86;
      this.keyLight.intensity = 1.56;
      this.abyssLight.intensity = 0;
      this.floorMesh.visible = true;
      this.floorHoleUniforms.uHolesEnabled.value = 0;
      this.fogOverlayMesh.visible = true;
      this.fogOverlayMat.uniforms.uFogColor.value.setHex(biome.fogHex);
      this.fogOverlayMat.uniforms.uNoiseScale.value = 0.055;
      this.fogOverlayMat.uniforms.uWindSpeed.value = 1.0;
      this.fogOverlayMat.uniforms.uDetail.value = 0.35;
      this.fogOverlayMat.uniforms.uMinAlpha.value = 0.0;
      this.fogOverlayMat.uniforms.uMaxAlpha.value = 0.54;
      this.baseFogBgHex = biome.fogHex;
      this.baseFogOverlayHex = biome.fogHex;
      this.baseHemiHex = 0xffffff;
      this.baseHemiGroundHex = 0x5c5e66;
      this.baseHemiIntensity = 0.86;
      this.baseKeyIntensity = 1.56;
    } else {
      abyssLightUniforms.uAbyssMode.value = 0.0;
      this.targetFogNear = 78;
      this.targetFogFar = 172;
      this.targetFogDensity = 0.08;
      this.setSceneFogAndBg(biome.fogHex, this.targetFogNear, this.targetFogFar);
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0x5c5e66);
      this.hemiLight.intensity = 0.86;
      this.keyLight.intensity = 1.56;
      this.abyssLight.intensity = 0;
      this.floorMesh.visible = true;
      this.floorHoleUniforms.uHolesEnabled.value = 0;
      this.fogOverlayMesh.visible = true;
      this.fogOverlayMat.uniforms.uFogColor.value.setHex(biome.fogHex);
      this.fogOverlayMat.uniforms.uNoiseScale.value = 0.055;
      this.fogOverlayMat.uniforms.uWindSpeed.value = 1.0;
      this.fogOverlayMat.uniforms.uDetail.value = 0.35;
      this.fogOverlayMat.uniforms.uMinAlpha.value = 0.0;
      this.fogOverlayMat.uniforms.uMaxAlpha.value = 0.54;
      this.baseFogBgHex = biome.fogHex;
      this.baseFogOverlayHex = biome.fogHex;
      this.baseHemiHex = 0xffffff;
      this.baseHemiGroundHex = 0x5c5e66;
      this.baseHemiIntensity = 0.86;
      this.baseKeyIntensity = 1.56;
    }
    this.hadAtmosphericEvent = false;
    this.applyFogBlend(this.fogBlend);

    const nextTex = createSlabFloorTexture(biome, arenaId);
    nextTex.anisotropy = Math.min(
      this.qualityConfig.floorAnisotropy,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    const mat = this.floorMesh.material as THREE.MeshLambertMaterial;
    mat.map = nextTex;
    mat.needsUpdate = true;
    this.floorTex.dispose();
    this.floorTex = nextTex;

    const pMat = this.pillarPool.main.material as THREE.MeshToonMaterial;
    pMat.color.setHex(arenaId === 'abyss' ? 0x4b556b : biome.pillarHex);
    this.anchorMat.color.setHex(biome.accentHex);
    this.bossAccentMat.color.setHex(biome.accentHex);
    this.fogOverlayMesh.visible =
      this.qualityConfig.fogOverlayAllArenas || arenaId === 'fog_desert';
    this.plinthCacheDirty = true;
  }

  public setDynamicResolutionScale(scale: number): void {
    const clamped = Math.max(0.50, Math.min(1.0, scale));
    if (Math.abs(clamped - this.dynamicResScale) < 0.005) return;
    this.dynamicResScale = clamped;
    this.targetDpr = this.computeEffectiveDpr();
  }

  public getDynamicResolutionScale(): number {
    return this.dynamicResScale;
  }

  private computeEffectiveDpr(): number {
    const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const cap = this.isMobileDevice
      ? this.qualityConfig.maxDprMobile
      : this.qualityConfig.maxDprDesktop;
    const base = this.isSoftwareGl ? Math.min(1, cap) : Math.min(nativeDpr, cap);
    return Math.max(0.48, base * this.dynamicResScale);
  }

  public getGraphicsQuality(): GraphicsQualityPreset {
    return this.qualityPreset;
  }

  public setGraphicsQuality(preset: GraphicsQualityPreset): void {
    const cfg = GRAPHICS_QUALITY_CONFIGS[preset];
    this.qualityPreset = preset;
    this.qualityConfig = cfg;
    this.targetDpr = this.computeEffectiveDpr();

    // Only enable shadowMap lazily if user manually upgrades from a no-shadow boot preset;
    // never toggle shadowMap.enabled off mid-session (avoids jarring multi-frame shader recompilation flash).
    const shadowsOn = !this.isSoftwareGl && cfg.shadowsEnabled;
    if (shadowsOn && !this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = true;
      this.keyLight.castShadow = true;
      const targetShadowSize = this.isMobileDevice
        ? Math.min(512, cfg.shadowMapSize)
        : cfg.shadowMapSize;
      this.keyLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      this.renderer.shadowMap.autoUpdate = true;
      this.renderer.shadowMap.needsUpdate = true;
    }

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const targetAniso = Math.min(cfg.floorAnisotropy, maxAniso);
    if (this.floorTex.anisotropy !== targetAniso) {
      this.floorTex.anisotropy = targetAniso;
      this.floorTex.needsUpdate = true;
    }

    this.fogOverlayMat.uniforms.uLowQuality.value = cfg.fogLowOctave ? 1.0 : 0.0;
    this.floorHoleUniforms.uFloorDetail.value = cfg.simpleFloorShader ? 0 : 1;
    this.plinthCacheDirty = true;
    // Note: DPR, shadows, fog, astigmatism, and outlines transition smoothly inside advanceQualitySmoothing()
    // right before rendering on the next animation frame — zero blank-canvas flash!
  }

  private applyCanvasDprForCurrentFrame(dpr: number): void {
    const { w, h } = this.getEffectiveViewportSize();
    if (Math.abs(this.renderer.getPixelRatio() - dpr) > 0.002) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      const nextOw = Math.max(1, Math.floor(w * dpr));
      const nextOh = Math.max(1, Math.floor(h * dpr));
      if (this.overlayCanvas.width !== nextOw || this.overlayCanvas.height !== nextOh) {
        this.overlayCanvas.width = nextOw;
        this.overlayCanvas.height = nextOh;
        this.overlayDirty = false;
      }
      if (this.rtScene && this.postMat) {
        this.rtScene.setSize(nextOw, nextOh);
        this.postMat.uniforms.uAspect.value = w / h;
      }
    }
  }

  private advanceQualitySmoothing(dt: number, arenaId: SpawnArenaId): void {
    const safeDt = dt > 0 ? Math.min(0.05, dt) : 0;
    this.targetDpr = this.computeEffectiveDpr();

    // Gently step pixel ratio in small imperceptible increments BEFORE drawing the frame
    if (Math.abs(this.smoothDpr - this.targetDpr) > 0.005) {
      this.dprStepCooldown -= safeDt;
      if (this.dprStepCooldown <= 0) {
        const diff = this.targetDpr - this.smoothDpr;
        if (Math.abs(diff) <= 0.055) {
          this.smoothDpr = this.targetDpr;
        } else {
          this.smoothDpr += Math.sign(diff) * 0.055;
        }
        this.dprStepCooldown = 0.22;
        this.applyCanvasDprForCurrentFrame(this.smoothDpr);
      }
    }

    const cfg = this.qualityConfig;
    const dampSlow = safeDt > 0 ? 1 - Math.exp(-safeDt * 3.2) : 0;
    const dampMed = safeDt > 0 ? 1 - Math.exp(-safeDt * 4.2) : 0;

    // 1. Smooth shadow fade (pauses shadowMap.autoUpdate at 0 -> zero GPU shadow pass cost, zero shader recompile!)
    const targetShadow = !this.isSoftwareGl && cfg.shadowsEnabled ? 1 : 0;
    if (safeDt > 0) {
      this.smoothShadowFactor += (targetShadow - this.smoothShadowFactor) * dampSlow;
      if (Math.abs(this.smoothShadowFactor - targetShadow) < 0.01) {
        this.smoothShadowFactor = targetShadow;
      }
    }
    if (this.renderer.shadowMap.enabled) {
      this.keyLight.shadow.intensity = this.smoothShadowFactor;
      const shouldRenderShadows = this.smoothShadowFactor > 0.015;
      if (shouldRenderShadows) {
        this.shadowSkipCounter++;
        const dCam = Math.hypot(this.camX - this.lastShadowCamX, this.camZ - this.lastShadowCamZ);
        const isCamMoving = dCam > 0.04;
        if (isCamMoving || this.shadowSkipCounter % 2 === 0) {
          this.renderer.shadowMap.autoUpdate = true;
          this.lastShadowCamX = this.camX;
          this.lastShadowCamZ = this.camZ;
        } else {
          this.renderer.shadowMap.autoUpdate = false;
        }
      } else {
        this.renderer.shadowMap.autoUpdate = false;
      }
    }

    // 2. Smooth Perlin fog overlay fade
    const targetFogQ = cfg.fogOverlayAllArenas || arenaId === 'fog_desert' ? 1 : 0;
    if (safeDt > 0) {
      this.smoothFogQualityFactor += (targetFogQ - this.smoothFogQualityFactor) * dampSlow;
      if (Math.abs(this.smoothFogQualityFactor - targetFogQ) < 0.01) {
        this.smoothFogQualityFactor = targetFogQ;
      }
    }
    this.fogOverlayMat.uniforms.uLowQuality.value = cfg.fogLowOctave ? 1.0 : 0.0;
    this.fogOverlayMesh.visible = this.smoothFogQualityFactor > 0.015;

    // 3. Smooth astigmatism post-effect fade
    const targetAstig = cfg.postProcessing && cfg.astigmatism ? 1 : 0;
    if (safeDt > 0) {
      this.smoothAstigmatismFactor += (targetAstig - this.smoothAstigmatismFactor) * dampSlow;
      if (Math.abs(this.smoothAstigmatismFactor - targetAstig) < 0.01) {
        this.smoothAstigmatismFactor = targetAstig;
      }
    }

    // 4. Smooth ink outline dissolve for enemies & shards
    const targetEnemyOut = cfg.enemyOutlines ? 1 : 0;
    const targetShardOut = cfg.shardOutlines ? 1 : 0;
    if (safeDt > 0) {
      this.smoothEnemyOutlineFactor += (targetEnemyOut - this.smoothEnemyOutlineFactor) * dampMed;
      if (Math.abs(this.smoothEnemyOutlineFactor - targetEnemyOut) < 0.01) {
        this.smoothEnemyOutlineFactor = targetEnemyOut;
      }
      this.smoothShardOutlineFactor += (targetShardOut - this.smoothShardOutlineFactor) * dampMed;
      if (Math.abs(this.smoothShardOutlineFactor - targetShardOut) < 0.01) {
        this.smoothShardOutlineFactor = targetShardOut;
      }
    }
  }

  private getEffectiveViewportSize(): { w: number; h: number } {
    const docEl = typeof document !== 'undefined' ? document.documentElement : null;
    const vp = typeof window !== 'undefined' ? window.visualViewport : null;
    const w = Math.max(
      1,
      this.container.clientWidth || 0,
      docEl?.clientWidth || 0,
      typeof window !== 'undefined' ? window.innerWidth : 0
    );
    let h = Math.max(
      1,
      this.container.clientHeight || 0,
      docEl?.clientHeight || 0,
      typeof window !== 'undefined' ? window.innerHeight : 0,
      vp ? Math.round(vp.height) : 0
    );
    if (typeof window !== 'undefined' && window.screen) {
      const nav = window.navigator as Navigator & { standalone?: boolean };
      const isStandalone =
        nav.standalone === true ||
        (typeof window.matchMedia === 'function' &&
          (window.matchMedia('(display-mode: standalone)').matches ||
            window.matchMedia('(display-mode: fullscreen)').matches));
      const isIOS =
        /iphone|ipad|ipod/i.test(nav.userAgent || '') ||
        (nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1);
      if (isStandalone && isIOS) {
        const isLandscape = window.innerWidth > window.innerHeight;
        const sw = window.screen.width || 0;
        const sh = window.screen.height || 0;
        const expectedW = isLandscape ? Math.max(sw, sh) : Math.min(sw, sh);
        const expectedH = isLandscape ? Math.min(sw, sh) : Math.max(sw, sh);
        if (Math.abs(expectedW - window.innerWidth) <= 6 && expectedH > h && expectedH - h <= 120) {
          h = expectedH;
        }
      }
    }
    return { w, h };
  }

  resize(): void {
    const { w, h } = this.getEffectiveViewportSize();
    this.targetDpr = this.computeEffectiveDpr();
    const dpr = this.smoothDpr;
    if (Math.abs(this.renderer.getPixelRatio() - dpr) > 0.002) {
      this.renderer.setPixelRatio(dpr);
    }
    this.renderer.setSize(w, h, false);
    this.overlayCanvas.width = Math.max(1, Math.floor(w * dpr));
    this.overlayCanvas.height = Math.max(1, Math.floor(h * dpr));
    this.overlayDirty = false;
    if (this.rtScene && this.postMat) {
      this.rtScene.setSize(Math.max(1, Math.floor(w * dpr)), Math.max(1, Math.floor(h * dpr)));
      this.postMat.uniforms.uAspect.value = w / h;
    }
    this.lastFrustumHalfH = -1;
    this.updateFrustum(18.5);
  }

  private computeGameplayHalfH(): number {
    const { w, h } = this.getEffectiveViewportSize();
    const aspect = w / h;
    const mobileCompensation = aspect < 1.05 ? (1.05 - aspect) * 11.5 : 0;
    const ultrawideBalance = aspect > 2.05 ? Math.min(3.5, (aspect - 2.05) * 2.8) : 0;
    return 18.5 + mobileCompensation + ultrawideBalance;
  }

  private applyFogBlend(rawBlend: number): void {
    const t = Math.max(0, Math.min(1, rawBlend));
    const eased = t * t * (3 - 2 * t);
    const qFog = this.smoothFogQualityFactor;
    this.fogOverlayMat.uniforms.uDensity.value = this.targetFogDensity * eased * qFog;
    this.fogOverlayMat.uniforms.uFogReveal.value = eased * qFog;
    if (this.scene.fog instanceof THREE.Fog) {
      const clearNear = 135;
      const clearFar = 230;
      this.scene.fog.near = clearNear + (this.targetFogNear - clearNear) * eased;
      this.scene.fog.far = clearFar + (this.targetFogFar - clearFar) * eased;
    }
  }

  private applyAtmosphericEventVisuals(engine: MonolithEngine): void {
    const kind = engine.atmosphericEventKind;
    const blend = kind ? engine.atmosphericEventBlend : 0;

    if (!kind || blend <= 0.001) {
      if (this.hadAtmosphericEvent) {
        this.hadAtmosphericEvent = false;
        this.hemiLight.color.setHex(this.baseHemiHex);
        this.hemiLight.groundColor.setHex(this.baseHemiGroundHex);
        this.hemiLight.intensity = this.baseHemiIntensity;
        this.keyLight.intensity = this.baseKeyIntensity;
        if (this.scene.background instanceof THREE.Color) {
          this.scene.background.setHex(this.baseFogBgHex);
        }
        if (this.scene.fog instanceof THREE.Fog) {
          this.scene.fog.color.setHex(this.baseFogBgHex);
        }
        this.fogOverlayMat.uniforms.uFogColor.value.setHex(this.baseFogOverlayHex);
        this.applyFogBlend(this.fogBlend);
      }
      return;
    }

    this.hadAtmosphericEvent = true;
    const eased = blend * blend * (3 - 2 * blend);

    if (kind === 'fog') {
      // Dense cool mist creeping across the isometric plane
      this._atmoColorA.setHex(this.baseFogBgHex);
      this._atmoColorB.setHex(this.currentArenaId === 'abyss' ? 0x263147 : 0xdce2e8);
      this._atmoColorA.lerp(this._atmoColorB, eased * 0.65);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this._atmoColorA);
      }
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.copy(this._atmoColorA);
        this.scene.fog.near = this.targetFogNear + (30 - this.targetFogNear) * eased;
        this.scene.fog.far = this.targetFogFar + (94 - this.targetFogFar) * eased;
      }
      this.fogOverlayMesh.visible = true;
      this.fogOverlayMat.uniforms.uFogColor.value.copy(this._atmoColorA);
      this.fogOverlayMat.uniforms.uDensity.value = Math.min(0.95, this.targetFogDensity + 0.56 * eased);
      this.fogOverlayMat.uniforms.uFogReveal.value = Math.max(this.smoothFogQualityFactor, 0.85 * eased);
      this.hemiLight.color.setHex(this.baseHemiHex);
      this.hemiLight.groundColor.setHex(this.baseHemiGroundHex);
      this.hemiLight.intensity = this.baseHemiIntensity * (1 + 0.06 * eased);
      this.keyLight.intensity = this.baseKeyIntensity * (1 - 0.16 * eased);
    } else if (kind === 'eclipse') {
      // High-contrast silver-indigo solar eclipse — glowing weapons & XP shards pop vividly
      this._atmoColorA.setHex(this.baseFogBgHex);
      this._atmoColorB.setHex(0x1f2538);
      this._atmoColorA.lerp(this._atmoColorB, eased * 0.68);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this._atmoColorA);
      }
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.copy(this._atmoColorA);
        this.scene.fog.near = this.targetFogNear + (52 - this.targetFogNear) * eased;
        this.scene.fog.far = this.targetFogFar + (132 - this.targetFogFar) * eased;
      }
      this.fogOverlayMat.uniforms.uFogColor.value.copy(this._atmoColorA);
      this._atmoColorA.setHex(this.baseHemiHex);
      this._atmoColorB.setHex(0x8fa7d6);
      this.hemiLight.color.copy(this._atmoColorA).lerp(this._atmoColorB, eased * 0.72);
      this._atmoColorA.setHex(this.baseHemiGroundHex);
      this._atmoColorB.setHex(0x21273b);
      this.hemiLight.groundColor.copy(this._atmoColorA).lerp(this._atmoColorB, eased * 0.78);
      this.hemiLight.intensity = this.baseHemiIntensity * (1 - 0.34 * eased);
      this.keyLight.intensity = this.baseKeyIntensity * (1 - 0.56 * eased);
    } else if (kind === 'sand_gust') {
      // Warm ochre desert wind gust
      this._atmoColorA.setHex(this.baseFogBgHex);
      this._atmoColorB.setHex(0xd6b478);
      this._atmoColorA.lerp(this._atmoColorB, eased * 0.56);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this._atmoColorA);
      }
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.copy(this._atmoColorA);
        this.scene.fog.near = this.targetFogNear + (44 - this.targetFogNear) * eased;
        this.scene.fog.far = this.targetFogFar + (116 - this.targetFogFar) * eased;
      }
      this.fogOverlayMesh.visible = true;
      this.fogOverlayMat.uniforms.uFogColor.value.copy(this._atmoColorA);
      this.fogOverlayMat.uniforms.uDensity.value = Math.min(0.92, this.targetFogDensity + 0.34 * eased);
      this._atmoColorA.setHex(this.baseHemiHex);
      this._atmoColorB.setHex(0xf6d594);
      this.hemiLight.color.copy(this._atmoColorA).lerp(this._atmoColorB, eased * 0.55);
      this.hemiLight.groundColor.setHex(this.baseHemiGroundHex);
      this.hemiLight.intensity = this.baseHemiIntensity * (1 + 0.14 * eased);
      this.keyLight.intensity = this.baseKeyIntensity * (1 + 0.12 * eased);
    } else if (kind === 'pillar_resonance') {
      // Resonant golden-brass aura radiating from the colossal columns
      this._atmoColorA.setHex(this.baseFogBgHex);
      this._atmoColorB.setHex(0xf3d48c);
      this._atmoColorA.lerp(this._atmoColorB, eased * 0.42);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this._atmoColorA);
      }
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.copy(this._atmoColorA);
        this.scene.fog.near = this.targetFogNear + (54 - this.targetFogNear) * eased;
        this.scene.fog.far = this.targetFogFar + (140 - this.targetFogFar) * eased;
      }
      this.fogOverlayMat.uniforms.uFogColor.value.copy(this._atmoColorA);
      this._atmoColorA.setHex(this.baseHemiHex);
      this._atmoColorB.setHex(0xffe6a3);
      this.hemiLight.color.copy(this._atmoColorA).lerp(this._atmoColorB, eased * 0.62);
      this.hemiLight.groundColor.setHex(this.baseHemiGroundHex);
      this.hemiLight.intensity = this.baseHemiIntensity * (1 + 0.22 * eased);
      this.keyLight.intensity = this.baseKeyIntensity * (1 + 0.18 * eased);
    } else if (kind === 'abyss_surge') {
      // Deep bioluminescent cyan-slate surge
      this._atmoColorA.setHex(this.baseFogBgHex);
      this._atmoColorB.setHex(0x1b3a4b);
      this._atmoColorA.lerp(this._atmoColorB, eased * 0.64);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this._atmoColorA);
      }
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.copy(this._atmoColorA);
        this.scene.fog.near = this.targetFogNear + (48 - this.targetFogNear) * eased;
        this.scene.fog.far = this.targetFogFar + (126 - this.targetFogFar) * eased;
      }
      this.fogOverlayMat.uniforms.uFogColor.value.copy(this._atmoColorA);
      this._atmoColorA.setHex(this.baseHemiHex);
      this._atmoColorB.setHex(0x5eead4);
      this.hemiLight.color.copy(this._atmoColorA).lerp(this._atmoColorB, eased * 0.66);
      this.hemiLight.groundColor.setHex(this.baseHemiGroundHex);
      this.hemiLight.intensity = this.baseHemiIntensity * (1 + 0.12 * eased);
      this.keyLight.intensity = this.baseKeyIntensity * (1 - 0.18 * eased);
    } else if (kind === 'void_tides') {
      // Indigo-violet astral tidal shift
      this._atmoColorA.setHex(this.baseFogBgHex);
      this._atmoColorB.setHex(0x2e1f4d);
      this._atmoColorA.lerp(this._atmoColorB, eased * 0.58);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this._atmoColorA);
      }
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.copy(this._atmoColorA);
        this.scene.fog.near = this.targetFogNear + (50 - this.targetFogNear) * eased;
        this.scene.fog.far = this.targetFogFar + (130 - this.targetFogFar) * eased;
      }
      this.fogOverlayMat.uniforms.uFogColor.value.copy(this._atmoColorA);
      this._atmoColorA.setHex(this.baseHemiHex);
      this._atmoColorB.setHex(0xa78bfa);
      this.hemiLight.color.copy(this._atmoColorA).lerp(this._atmoColorB, eased * 0.6);
      this.hemiLight.groundColor.setHex(this.baseHemiGroundHex);
      this.hemiLight.intensity = this.baseHemiIntensity * (1 + 0.08 * eased);
      this.keyLight.intensity = this.baseKeyIntensity * (1 - 0.14 * eased);
    } else {
      // Prismatic Storm: shifting spectral sky tint + soft ambient flashes on lightning strikes
      const hue = (engine.elapsedSec * 0.075) % 1;
      const flash = engine.atmosphericStormFlash * eased;
      this._atmoColorB.setHSL(hue, 0.34, this.currentArenaId === 'abyss' ? 0.24 : 0.8);
      this._atmoColorA.setHex(this.baseFogBgHex).lerp(this._atmoColorB, eased * 0.36);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this._atmoColorA);
      }
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.copy(this._atmoColorA);
        this.scene.fog.near = this.targetFogNear + (56 - this.targetFogNear) * eased;
        this.scene.fog.far = this.targetFogFar + (142 - this.targetFogFar) * eased;
      }
      this.fogOverlayMat.uniforms.uFogColor.value.copy(this._atmoColorA);
      this._atmoColorB.setHSL((hue + 0.12) % 1, 0.42, 0.88);
      this._atmoColorA.setHex(this.baseHemiHex).lerp(this._atmoColorB, eased * 0.4);
      this.hemiLight.color.copy(this._atmoColorA);
      this.hemiLight.groundColor.setHex(this.baseHemiGroundHex);
      this.hemiLight.intensity = this.baseHemiIntensity * (1 + 0.1 * eased + flash * 0.25);
      this.keyLight.intensity = this.baseKeyIntensity * (1 - 0.06 * eased + flash * 0.38);
    }
  }

  beginSeamlessGameTransition(initialFogBlend = 0): void {
    this.runTimeOffset = this.lastTitleTimeSec;
    this.camX = 0;
    this.camZ = 0;
    this.fogBlend = initialFogBlend;
    this.applyFogBlend(initialFogBlend);
  }

  private updateFrustum(halfH: number): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (
      Math.abs(halfH - this.lastFrustumHalfH) < 0.0005 &&
      w === this.lastFrustumW &&
      h === this.lastFrustumH
    ) {
      return;
    }
    this.lastFrustumHalfH = halfH;
    this.lastFrustumW = w;
    this.lastFrustumH = h;
    const aspect = w / h;
    this.camera.left = -halfH * aspect;
    this.camera.right = halfH * aspect;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
  };

  private isWorldVisible(
    x: number,
    z: number,
    radius: number,
    maxH = 2.5,
    minY = 0
  ): boolean {
    const dx = x - this.camX;
    const dz = z - this.camZ;
    const pad = 3.5;
    const sx = (dx - dz) * 0.70710678;
    const halfW = this.camera.right;
    if (sx < -(halfW + radius + pad) || sx > halfW + radius + pad) return false;
    const baseY = -(dx + dz) * 0.3810688;
    const rVert = radius * 0.54 + pad;
    const halfH = this.camera.top;
    if (baseY + maxH * 0.84236 + rVert < -halfH) return false;
    if (baseY + minY * 0.84236 - rVert > halfH) return false;
    return true;
  }

  private syncInstancedMesh(mesh: THREE.InstancedMesh, count: number, updateColor = false): void {
    mesh.count = count;
    if (count > 0) {
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, count * 16);
      mesh.instanceMatrix.needsUpdate = true;
      if (updateColor && mesh.instanceColor) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, count * 3);
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private syncPoolCounts(pool: OutlinedInstancedPool, count: number, updateColor = false): void {
    this.syncInstancedMesh(pool.main, count, updateColor);
    this.syncInstancedMesh(pool.outline, count, false);
  }

  private presentFrame(
    timeSec: number,
    distortionPulse: number,
    chronosStrength = 0,
    whiteFlash = 0,
    grainStrength = 0
  ): void {
    // Deterministic per-preset render path so Medium never flickers back and forth across pulse thresholds
    const wantsPost =
      (this.qualityConfig.postProcessing || this.smoothAstigmatismFactor > 0.015) &&
      Boolean(this.rtScene && this.postScene && this.postCamera && this.postMat);

    const tStart = typeof performance !== 'undefined' ? performance.now() : 0;
    if (wantsPost && this.rtScene && this.postScene && this.postCamera && this.postMat) {
      this.postMat.uniforms.uTime.value = timeSec;
      this.postMat.uniforms.uPulse.value = distortionPulse;
      this.postMat.uniforms.uChronos.value = chronosStrength;
      this.postMat.uniforms.uWhiteFlash.value = whiteFlash;
      this.postMat.uniforms.uGrain.value = grainStrength;
      this.postMat.uniforms.uAstigmatism.value = this.smoothAstigmatismFactor;
      this.renderer.setRenderTarget(this.rtScene);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.postScene, this.postCamera);
    } else {
      this.renderer.render(this.scene, this.camera);
      if (whiteFlash > 0.01 && this.overlayCtx) {
        this.overlayCtx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, whiteFlash).toFixed(3)})`;
        this.overlayCtx.fillRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
        this.overlayDirty = true;
      }
    }
    const tEnd = typeof performance !== 'undefined' ? performance.now() : 0;
    const dur = tEnd - tStart;
    this.measuredFrameMs = this.measuredFrameMs * 0.9 + dur * 0.1;
    this.frameCount++;
    if (typeof performance !== 'undefined') {
      const now = performance.now();
      if (now - this.fpsSampleTime >= 500) {
        this.measuredFps = (this.frameCount * 1000) / (now - this.fpsSampleTime);
        this.frameCount = 0;
        this.fpsSampleTime = now;
      }
    }
  }

  public getRenderStats(): {
    fps: number;
    frameMs: number;
    effectiveDpr: number;
    dynamicScale: number;
    drawCalls: number;
    triangles: number;
    geometries: number;
    textures: number;
    qualityPreset: GraphicsQualityPreset;
  } {
    return {
      fps: Math.round(this.measuredFps || 60),
      frameMs: Number((this.measuredFrameMs || 16.6).toFixed(2)),
      effectiveDpr: Number((this.smoothDpr || 1.0).toFixed(2)),
      dynamicScale: Math.round(this.dynamicResScale * 100),
      drawCalls: this.renderer.info.render.calls || 0,
      triangles: this.renderer.info.render.triangles || 0,
      geometries: this.renderer.info.memory.geometries || 0,
      textures: this.renderer.info.memory.textures || 0,
      qualityPreset: this.qualityPreset,
    };
  }

  triggerConstellationPulse(strength = 0.65): void {
    this.constellationPulse = Math.max(this.constellationPulse, strength);
  }

  projectConstellationNodes(
    nodes: ReadonlyArray<{ worldX: number; worldZ: number; worldY?: number }>,
    outPx: Array<{ x: number; y: number }>
  ): boolean {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return false;
    this.camera.updateMatrixWorld();
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const wy = n.worldY ?? 0.28;
      _pos.set(n.worldX, wy, n.worldZ).project(this.camera);
      outPx[i] = {
        x: (_pos.x * 0.5 + 0.5) * w,
        y: (-_pos.y * 0.5 + 0.5) * h,
      };
    }
    return true;
  }

  public projectWorldToScreen(
    wx: number,
    wy: number,
    wz: number
  ): { x: number; y: number; w: number; h: number } | null {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return null;
    this.camera.updateMatrixWorld();
    _pos.set(wx, wy, wz).project(this.camera);
    return {
      x: (_pos.x * 0.5 + 0.5) * w,
      y: (-_pos.y * 0.5 + 0.5) * h,
      w,
      h,
    };
  }

  private clearGameplayWorldPools(): void {
    for (let i = 0; i < this.bossRigPool.length; i++) {
      this.bossRigPool[i].group.visible = false;
      this.bossRigPool[i].assignedId = -1;
    }
    for (let c = 0; c < CHIMERA_CROWN_KINDS.length; c++) {
      this.syncPoolCounts(this.chimeraCrownPools[CHIMERA_CROWN_KINDS[c]], 0);
    }
    this.cloneGroup.visible = false;
    this.shieldRingMesh.visible = false;
    this.shadowPool.count = 0;
    this.beamInnerPool.count = 0;
    this.lanceTrailPool.count = 0;
    this.scytheGhostPool.count = 0;
    this.scytheSlashPool.count = 0;
    this.whipPool.count = 0;
    this.whipScarGroundPool.count = 0;
    this.whipScarLightPool.count = 0;
    this.pendulumBreachGroundPool.count = 0;
    this.pendulumBreachSlashPool.count = 0;
    this.trailTilePool.count = 0;
    this.trailHeatPool.count = 0;
    this.monolithCrackPool.count = 0;
    this.vortexRingPool.count = 0;
    this.arcPool.count = 0;
    this.telegraphPool.count = 0;
    this.slamTelegraphPool.count = 0;
    this.mortarTelegraphPool.count = 0;
    this.ringPool.count = 0;
    this.sphereWavePool.count = 0;
    this.beamFlarePool.count = 0;
    this.pylonOrbPool.count = 0;
    this.enemyOrbPool.count = 0;
    this.deathSpikePool.count = 0;
    this.relicEdgeInst.count = 0;
    this.relicCoreInst.count = 0;
    this.craterPool.count = 0;
    this.crystalPool.main.count = 0;
    this.crystalPool.outline.count = 0;
    this.syncPoolCounts(this.lancePool, 0);
    this.syncPoolCounts(this.scythePool, 0);
    this.syncPoolCounts(this.discPool, 0);
    this.syncPoolCounts(this.mortarPool, 0);
    this.syncPoolCounts(this.orbitPool, 0);
    this.syncPoolCounts(this.familiarPool, 0);
    this.syncPoolCounts(this.familiarBoltPool, 0);
    this.syncPoolCounts(this.starBoomerangPool, 0);
    this.syncPoolCounts(this.tesseractMinePool, 0);
    for (let t = 0; t < this.pylonPools.length; t++) {
      this.syncPoolCounts(this.pylonPools[t], 0);
    }
    this.syncPoolCounts(this.vortexCorePool, 0);
    this.syncPoolCounts(this.barrierPool, 0);
    this.syncPoolCounts(this.pendulumBobPool, 0);
    this.syncPoolCounts(this.pendulumChainPool, 0);
    this.resonanceHaloPool.count = 0;
    this.syncPoolCounts(this.resonancePrismPool, 0);
    this.guillotineFramePool.count = 0;
    this.syncPoolCounts(this.guillotineArchPool, 0);
    this.syncPoolCounts(this.guillotineBladePool, 0);
    this.minkowskiOuterPool.count = 0;
    this.minkowskiInnerPool.count = 0;
    this.minkowskiRingPool.count = 0;
    this.coopAllyEdgeInst.count = 0;
    this.coopAllyInnerInst.count = 0;
    this.coopAllyShieldInst.count = 0;
    this.coopTetherParticleInst.count = 0;
    this.introHyperEdgeInst.count = 0;
    this.introShockSphereMesh.visible = false;
    this.introShockOuterMesh.visible = false;
    (Object.keys(this.shardPools) as ShardShape[]).forEach((s) =>
      this.syncPoolCounts(this.shardPools[s], 0)
    );
  }

  renderConstellationShowcase(
    timeSec: number,
    dt: number,
    biome: ClayBiome,
    nodes: ReadonlyArray<{
      worldX: number;
      worldZ: number;
      powerUnits: number;
      isActive?: boolean;
      isUnlocked?: boolean;
      kind?: 'merit' | 'weapon';
      progress?: number;
      tierHex?: number;
      rankNorm?: number;
      satelliteCount?: number;
    }>,
    _arenaId: SpawnArenaId = 'base',
    arenaSeed = 1337,
    avatar?: {
      x: number;
      z: number;
      vx: number;
      vz: number;
      heading: number;
      moveAmt: number;
      colorId: TesseractColorId;
      materialId: TesseractMaterialId;
      energyColorId: EnergyColorId;
      playerScale: number;
      enchantEnabled: boolean;
      enchantColorId: EnchantmentColorId;
    }
  ): void {
    if (this.contextLost || this.destroyed) return;
    this.clearOverlayIfNeeded();
    // Always force the clean flat 'base' arena in the 3D Sanctuary for effortless navigation
    const effectiveArena: SpawnArenaId = 'base';
    this.applyBiome(biome, effectiveArena);
    if (avatar) {
      this.applyEnergyColor(
        avatar.energyColorId,
        avatar.colorId,
        avatar.enchantColorId,
        avatar.enchantEnabled
      );
    }
    const cw = Math.max(1, this.container.clientWidth);
    const ch = Math.max(1, this.container.clientHeight);
    const aspect = cw / ch;
    const constHalfH = aspect < 1.15 ? Math.min(25, 14.2 / Math.max(0.56, aspect * 0.9)) : 14.2;
    this.updateFrustum(constHalfH);
    this.lastConstellationTimeSec = timeSec;

    this.fractureTimeUniform.value = timeSec;
    this.beamShaderMat.uniforms.uTime.value = timeSec;
    this.ringShaderMat.uniforms.uTime.value = timeSec;
    this.arcShaderMat.uniforms.uTime.value = timeSec;
    this.telegraphShaderMat.uniforms.uTime.value = timeSec;
    this.flareShaderMat.uniforms.uTime.value = timeSec;
    this.constellationStarMat.uniforms.uTime.value = timeSec;
    weaponChromaticUniforms.uTime.value = timeSec;
    this.applyFogBlend(0.32);

    const avX = avatar?.x ?? 0;
    const avZ = avatar?.z ?? 0;
    this.camX = THREE.MathUtils.damp(this.camX, avX, 8.5, Math.min(0.05, Math.max(0.001, dt)));
    this.camZ = THREE.MathUtils.damp(this.camZ, avZ, 8.5, Math.min(0.05, Math.max(0.001, dt)));

    // Fixed isometric camera angle (no rotation!) smoothly tracking the player's Tesseract
    this.camera.position.set(this.camX + 42, 38, this.camZ + 42);
    this.camera.lookAt(this.camX, 0.35, this.camZ);
    this.camera.updateMatrixWorld();

    this.keyLight.position.set(this.camX + 22, 38, this.camZ + 16);
    this.keyLight.target.position.set(this.camX, 0, this.camZ);
    this.abyssLight.position.set(avX, 8.5, avZ);

    this.advanceQualitySmoothing(dt, effectiveArena);
    this.floorMesh.visible = true;
    this.floorMesh.position.set(this.camX, 0, this.camZ);
    const tileWorldSize = 240 / 14;
    this.floorTex.offset.set(this.camX / tileWorldSize, -this.camZ / tileWorldSize);
    this.floorHoleUniforms.uHolesEnabled.value = 0;
    this.floorHoleUniforms.uHoleTime.value = timeSec;
    this.fogOverlayMat.uniforms.uTime.value = timeSec;
    this.fogOverlayMat.uniforms.uCamOffset.value.set(this.camX, this.camZ);
    this.fogOverlayMesh.position.set(this.camX, 3.8, this.camZ);
    this.fogOverlayMesh.visible = this.smoothFogQualityFactor > 0.015;
    // Keep the 4D Sanctuary floor clean & readable — no random combat obstacle pillars
    this.syncPoolCounts(this.pillarPool, 0);
    this.syncPoolCounts(this.spirePool, 0);
    this.syncPoolCounts(this.anchorPool, 0);
    this.syncPoolCounts(this.tallColumnPool, 0);

    // Zero enemies in the Sanctuary — calm geometric exploration space
    this.constellationPassers.length = 0;
    this.clearGameplayWorldPools();
    (Object.keys(this.enemyPools) as StandardEnemyKind[]).forEach((kind) => {
      this.syncPoolCounts(this.enemyPools[kind], 0);
    });

    let ambShadowIdx = 0;

    // Show the player's actual customized 3D Tesseract moving freely across the Sanctuary
    this.tesseractGroup.visible = true;
    this.updateHollowTesseract(
      avX,
      avZ,
      timeSec,
      avatar?.heading ?? 0,
      1,
      false,
      avatar?.playerScale ?? 1,
      avatar?.colorId ?? 'obsidian',
      avatar?.materialId ?? 'matte_clay',
      avatar?.energyColorId ?? 'prism_classic',
      false,
      0,
      0,
      dt,
      avatar?.enchantEnabled ?? false,
      avatar?.enchantColorId ?? 'arcane_violet',
      false,
      0,
      0,
      false
    );
    if (ambShadowIdx < MAX_SHADOWS) {
      const pScale = avatar?.playerScale ?? 1;
      _pos.set(avX, 0.025, avZ);
      _quat.identity();
      _scale.set(2.35 * pScale, 1, 2.35 * pScale);
      _mat4.compose(_pos, _quat, _scale);
      this.shadowPool.setMatrixAt(ambShadowIdx++, _mat4);
    }

    // West Wing = Merit Stars (luminous white points / matte locked spheres)
    // East Wing = Weapon Skill Tree (stepped octagonal plinths + floating geometric crystal beacons)
    const STAR_Y = 0.28;
    let starIdx = 0;
    let lockedIdx = 0;
    let plinthIdx = 0;
    let spireIdx = 0;
    let haloIdx = 0;
    let crystalIdx = 0;

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.kind === 'weapon') {
        if (plinthIdx >= 28) continue;
        const activeBoost = node.isActive ? 1.0 : 0.0;
        const prog = Math.max(0, Math.min(1, node.progress ?? 0));
        const rankNorm = Math.max(0, Math.min(1, node.rankNorm ?? 0));
        const evoLevel = Math.max(prog, prog * 0.65 + rankNorm * 0.35);
        const hoverScale = 1.0 + activeBoost * 0.14;
        const accentHex =
          node.tierHex ?? (prog >= 0.99 ? 0xf59e0b : prog > 0.35 ? 0x38bdf8 : 0xd4d4d8);

        // 1. Octagonal stepped plinth on the floor — grows wider & darker anodized metallic with progress
        const plinthHeightScale = 0.95 + evoLevel * 0.48;
        _pos.set(node.worldX, 0.28 * plinthHeightScale, node.worldZ);
        _euler.set(0, Math.PI * 0.125, 0);
        _quat.setFromEuler(_euler);
        _scale.set(hoverScale * (1 + evoLevel * 0.08), plinthHeightScale, hoverScale * (1 + evoLevel * 0.08));
        _mat4.compose(_pos, _quat, _scale);
        this.weaponPlinthPool.main.setMatrixAt(plinthIdx, _mat4);
        this.weaponPlinthPool.outline.setMatrixAt(plinthIdx, _mat4);
        _color.setHex(node.isActive ? 0x0e0e10 : evoLevel > 0.72 ? 0x18181b : evoLevel > 0.2 ? 0x27272a : 0x3f3f46);
        this.weaponPlinthPool.main.setColorAt(plinthIdx, _color);
        plinthIdx++;

        // 2. Evolving stone pylon obelisk emerging cleanly from the plinth as upgrades unlock
        const spireHeight = 0.22 + evoLevel * 1.15 + rankNorm * 0.45;
        if (spireIdx < 28) {
          _pos.set(node.worldX, 0.48 + spireHeight * 0.55, node.worldZ);
          _euler.set(0, Math.PI * 0.125 + timeSec * (0.15 * evoLevel), 0);
          _quat.setFromEuler(_euler);
          _scale.set(0.68 + evoLevel * 0.32, spireHeight, 0.68 + evoLevel * 0.32);
          _mat4.compose(_pos, _quat, _scale);
          this.weaponPylonSpirePool.main.setMatrixAt(spireIdx, _mat4);
          this.weaponPylonSpirePool.outline.setMatrixAt(spireIdx, _mat4);
          _color.setHex(evoLevel >= 0.96 ? 0xd97706 : evoLevel > 0.35 ? accentHex : 0x52525b);
          this.weaponPylonSpirePool.main.setColorAt(spireIdx, _color);
          spireIdx++;
        }

        // 3. Tilted geometric halo rings around evolved pylons
        const crystalBaseY = 1.48 + evoLevel * 1.15 + rankNorm * 0.42;
        if (haloIdx < 48 && (evoLevel > 0.28 || activeBoost > 0.5)) {
          const ringScale = (0.78 + evoLevel * 0.34) * hoverScale;
          _pos.set(node.worldX, crystalBaseY, node.worldZ);
          _euler.set(
            Math.PI * 0.36 + Math.sin(timeSec * 1.3 + i) * 0.14,
            timeSec * (0.8 + evoLevel * 0.9) + i,
            0.25
          );
          _quat.setFromEuler(_euler);
          _scale.setScalar(ringScale);
          _mat4.compose(_pos, _quat, _scale);
          this.weaponPylonHaloPool.setMatrixAt(haloIdx, _mat4);
          _color.setHex(accentHex);
          this.weaponPylonHaloPool.setColorAt(haloIdx, _color);
          haloIdx++;

          if (haloIdx < 48 && evoLevel >= 0.68) {
            _pos.set(node.worldX, crystalBaseY + 0.14, node.worldZ);
            _euler.set(
              -Math.PI * 0.36 + Math.cos(timeSec * 1.1 + i) * 0.14,
              -timeSec * 1.15 + i * 0.7,
              -0.25
            );
            _quat.setFromEuler(_euler);
            _scale.setScalar(ringScale * 0.82);
            _mat4.compose(_pos, _quat, _scale);
            this.weaponPylonHaloPool.setMatrixAt(haloIdx, _mat4);
            _color.setHex(evoLevel >= 0.96 ? 0xfacc15 : 0xffffff);
            this.weaponPylonHaloPool.setColorAt(haloIdx, _color);
            haloIdx++;
          }
        }

        // 4. Floating main crystal beacon above pylon apex
        if (crystalIdx < 96) {
          const bobY = crystalBaseY + Math.sin(timeSec * 2.1 + i * 0.85) * 0.14 + activeBoost * 0.16;
          const cScale = 0.72 + evoLevel * 0.38 + activeBoost * 0.18;
          _pos.set(node.worldX, bobY, node.worldZ);
          _euler.set(
            Math.sin(timeSec * 0.9 + i) * 0.18,
            timeSec * (0.7 + evoLevel * 0.85) + i * 0.6,
            Math.cos(timeSec * 0.7 + i) * 0.12
          );
          _quat.setFromEuler(_euler);
          _scale.set(cScale, cScale * 1.38, cScale);
          _mat4.compose(_pos, _quat, _scale);
          this.weaponCrystalPool.main.setMatrixAt(crystalIdx, _mat4);
          this.weaponCrystalPool.outline.setMatrixAt(crystalIdx, _mat4);
          _color.setHex(accentHex);
          this.weaponCrystalPool.main.setColorAt(crystalIdx, _color);
          crystalIdx++;
        }

        // 5. Orbiting satellite shards reflecting unlocked branches / mastery
        const satCount = Math.min(3, Math.max(0, node.satelliteCount ?? Math.floor(evoLevel * 3.1)));
        for (let s = 0; s < satCount && crystalIdx < 96; s++) {
          const ang = timeSec * (1.35 + evoLevel * 0.7) + (s * Math.PI * 2) / satCount + i * 0.5;
          const orbR = 1.28 + evoLevel * 0.28;
          const sx = node.worldX + Math.cos(ang) * orbR;
          const sz = node.worldZ + Math.sin(ang) * orbR;
          const sy = crystalBaseY - 0.1 + Math.sin(timeSec * 2.6 + s * 1.8) * 0.16;
          _pos.set(sx, sy, sz);
          _euler.set(timeSec * 1.4, ang, 0.35);
          _quat.setFromEuler(_euler);
          _scale.set(0.28, 0.42, 0.28);
          _mat4.compose(_pos, _quat, _scale);
          this.weaponCrystalPool.main.setMatrixAt(crystalIdx, _mat4);
          this.weaponCrystalPool.outline.setMatrixAt(crystalIdx, _mat4);
          _color.setHex(evoLevel >= 0.96 ? 0xfef08a : accentHex);
          this.weaponCrystalPool.main.setColorAt(crystalIdx, _color);
          crystalIdx++;
        }

        if (ambShadowIdx < MAX_SHADOWS) {
          _pos.set(node.worldX, 0.02, node.worldZ);
          _quat.identity();
          _scale.set((3.0 + evoLevel * 0.65) * hoverScale, 1, (3.0 + evoLevel * 0.65) * hoverScale);
          _mat4.compose(_pos, _quat, _scale);
          this.shadowPool.setMatrixAt(ambShadowIdx++, _mat4);
        }
        continue;
      }

      const unlocked = node.isUnlocked !== false;
      if (unlocked) {
        if (starIdx >= 32) continue;
        const powerNorm = Math.min(1, node.powerUnits / 6);
        const activeBoost = node.isActive ? 1.0 : 0.0;
        const pulseScale = 2.35 + powerNorm * 0.45 + activeBoost * 0.35;

        _pos.set(node.worldX, STAR_Y, node.worldZ);
        _quat.copy(this.camera.quaternion);
        _scale.setScalar(pulseScale);
        _mat4.compose(_pos, _quat, _scale);
        this.constellationStarPool.setMatrixAt(starIdx, _mat4);
        _color.setRGB(activeBoost, powerNorm, (i + 1) / 11);
        this.constellationStarPool.setColorAt(starIdx, _color);
        starIdx++;
      } else {
        if (lockedIdx >= 32) continue;
        const hover = node.isActive ? 1.15 : 1.0;
        _pos.set(node.worldX, 0.92 * hover, node.worldZ);
        _quat.identity();
        _scale.setScalar(hover);
        _mat4.compose(_pos, _quat, _scale);
        this.lockedSpherePool.main.setMatrixAt(lockedIdx, _mat4);
        this.lockedSpherePool.outline.setMatrixAt(lockedIdx, _mat4);
        lockedIdx++;

        if (ambShadowIdx < MAX_SHADOWS) {
          _pos.set(node.worldX, 0.02, node.worldZ);
          _quat.identity();
          _scale.set(2.2 * hover, 1, 2.2 * hover);
          _mat4.compose(_pos, _quat, _scale);
          this.shadowPool.setMatrixAt(ambShadowIdx++, _mat4);
        }
      }
    }

    this.constellationStarPool.count = starIdx;
    this.constellationStarPool.instanceMatrix.needsUpdate = true;
    if (this.constellationStarPool.instanceColor) {
      this.constellationStarPool.instanceColor.needsUpdate = true;
    }
    this.syncPoolCounts(this.lockedSpherePool, lockedIdx);
    this.syncPoolCounts(this.weaponPlinthPool, plinthIdx, true);
    this.syncPoolCounts(this.weaponPylonSpirePool, spireIdx, true);
    this.syncInstancedMesh(this.weaponPylonHaloPool, haloIdx, true);
    this.syncPoolCounts(this.weaponCrystalPool, crystalIdx, true);

    this.shadowPool.count = ambShadowIdx;
    this.shadowPool.instanceMatrix.needsUpdate = true;

    this.constellationPulse = Math.max(0, this.constellationPulse - dt * 1.4);
    this.presentFrame(timeSec, 0.05 + this.constellationPulse);
  }

  renderCoopLobbyShowcase(
    timeSec: number,
    dt: number,
    biome: ClayBiome,
    avatar: {
      x: number;
      z: number;
      vx: number;
      vz: number;
      heading: number;
      moveAmt: number;
      colorId: TesseractColorId;
      materialId: TesseractMaterialId;
      energyColorId: EnergyColorId;
      playerScale: number;
      enchantEnabled: boolean;
      enchantColorId: EnchantmentColorId;
      slot: number;
      isReady: boolean;
      isHost: boolean;
      accountLevel: number;
    },
    remoteMembers: ReadonlyArray<{
      slot: number;
      pseudo: string;
      accountLevel: number;
      isHost: boolean;
      isReady: boolean;
      connected: boolean;
      colorId: TesseractColorId;
      materialId: TesseractMaterialId;
      energyColorId: EnergyColorId;
      enchantEnabled?: boolean;
      enchantColorId?: EnchantmentColorId;
      renderX: number;
      renderZ: number;
      renderHeading: number;
      pingPulse?: number;
    }>,
    _arenaId: SpawnArenaId = 'base'
  ): void {
    if (this.contextLost || this.destroyed) return;
    this.clearOverlayIfNeeded();

    // Force flat clean 'base' arena in 3D Waiting Lobby
    const effectiveArena: SpawnArenaId = 'base';
    this.applyBiome(biome, effectiveArena);
    this.applyEnergyColor(
      avatar.energyColorId,
      avatar.colorId,
      avatar.enchantColorId,
      avatar.enchantEnabled
    );

    const cw = Math.max(1, this.container.clientWidth);
    const ch = Math.max(1, this.container.clientHeight);
    const aspect = cw / ch;
    const lobbyHalfH = aspect < 1.15 ? Math.min(26, 15.5 / Math.max(0.56, aspect * 0.9)) : 15.5;
    this.updateFrustum(lobbyHalfH);

    this.fractureTimeUniform.value = timeSec;
    this.beamShaderMat.uniforms.uTime.value = timeSec;
    this.ringShaderMat.uniforms.uTime.value = timeSec;
    this.arcShaderMat.uniforms.uTime.value = timeSec;
    this.telegraphShaderMat.uniforms.uTime.value = timeSec;
    this.flareShaderMat.uniforms.uTime.value = timeSec;
    this.constellationStarMat.uniforms.uTime.value = timeSec;
    weaponChromaticUniforms.uTime.value = timeSec;
    this.applyFogBlend(0.32);

    const avX = avatar.x;
    const avZ = avatar.z;
    this.camX = THREE.MathUtils.damp(this.camX, avX, 8.5, Math.min(0.05, Math.max(0.001, dt)));
    this.camZ = THREE.MathUtils.damp(this.camZ, avZ, 8.5, Math.min(0.05, Math.max(0.001, dt)));

    this.camera.position.set(this.camX + 42, 38, this.camZ + 42);
    this.camera.lookAt(this.camX, 0.35, this.camZ);
    this.camera.updateMatrixWorld();

    this.keyLight.position.set(this.camX + 22, 38, this.camZ + 16);
    this.keyLight.target.position.set(this.camX, 0, this.camZ);
    this.abyssLight.position.set(avX, 8.5, avZ);

    this.advanceQualitySmoothing(dt, effectiveArena);
    this.floorMesh.visible = true;
    this.floorMesh.position.set(this.camX, 0, this.camZ);
    const tileWorldSize = 240 / 14;
    this.floorTex.offset.set(this.camX / tileWorldSize, -this.camZ / tileWorldSize);
    this.floorHoleUniforms.uHolesEnabled.value = 0;
    this.floorHoleUniforms.uHoleTime.value = timeSec;
    this.fogOverlayMat.uniforms.uTime.value = timeSec;
    this.fogOverlayMat.uniforms.uCamOffset.value.set(this.camX, this.camZ);
    this.fogOverlayMesh.position.set(this.camX, 3.8, this.camZ);
    this.fogOverlayMesh.visible = this.smoothFogQualityFactor > 0.015;

    // Clear combat spires and monsters in the waiting lobby
    this.syncPoolCounts(this.pillarPool, 0);
    this.syncPoolCounts(this.spirePool, 0);
    this.syncPoolCounts(this.anchorPool, 0);
    this.syncPoolCounts(this.tallColumnPool, 0);
    this.clearGameplayWorldPools();
    (Object.keys(this.enemyPools) as StandardEnemyKind[]).forEach((kind) => {
      this.syncPoolCounts(this.enemyPools[kind], 0);
    });

    let ambShadowIdx = 0;
    let plinthIdx = 0;
    let crystalIdx = 0;
    let haloIdx = 0;

    // 1. Central Launch Dais at (0, 0)
    _pos.set(0, 0.08, 0);
    _quat.identity();
    _scale.set(3.8, 0.28, 3.8);
    _mat4.compose(_pos, _quat, _scale);
    this.weaponPlinthPool.main.setMatrixAt(plinthIdx, _mat4);
    this.weaponPlinthPool.outline.setMatrixAt(plinthIdx, _mat4);
    _color.setHex(0x1e293b);
    this.weaponPlinthPool.main.setColorAt(plinthIdx++, _color);

    // Apex spinning monolith crystal hovering above the dais
    const apexHoverY = 2.45 + Math.sin(timeSec * 2.2) * 0.18;
    _pos.set(0, apexHoverY, 0);
    _quat.setFromAxisAngle(_up, timeSec * 0.8);
    _scale.set(1.4, 2.8, 1.4);
    _mat4.compose(_pos, _quat, _scale);
    this.weaponCrystalPool.main.setMatrixAt(crystalIdx, _mat4);
    this.weaponCrystalPool.outline.setMatrixAt(crystalIdx, _mat4);
    _color.setHex(0x38bdf8);
    this.weaponCrystalPool.main.setColorAt(crystalIdx++, _color);

    // Center pulsating launch halo rings
    const ringRadius = 2.4 + (timeSec % 2.0) * 1.8;
    _pos.set(0, 0.14, 0);
    _quat.identity();
    _scale.set(ringRadius, 1, ringRadius);
    _mat4.compose(_pos, _quat, _scale);
    this.weaponPylonHaloPool.setMatrixAt(haloIdx, _mat4);
    _color.setHex(0x60a5fa);
    this.weaponPylonHaloPool.setColorAt(haloIdx++, _color);

    // Dais shadow
    if (ambShadowIdx < MAX_SHADOWS) {
      _pos.set(0, 0.02, 0);
      _quat.identity();
      _scale.set(4.2, 1, 4.2);
      _mat4.compose(_pos, _quat, _scale);
      this.shadowPool.setMatrixAt(ambShadowIdx++, _mat4);
    }

    // 2. 9 Member Slot Pedestals on an 8.5m perimeter circle
    for (let slot = 1; slot <= 9; slot++) {
      const ang = ((slot - 1) / 9) * Math.PI * 2;
      const px = Math.cos(ang) * 8.5;
      const pz = Math.sin(ang) * 8.5;

      const isMe = avatar.slot === slot;
      const peer = remoteMembers.find((m) => m.slot === slot);
      const isOccupied = isMe || Boolean(peer?.connected);
      const isReady = isMe ? avatar.isReady : Boolean(peer?.isReady);
      const isHost = isMe ? avatar.isHost : Boolean(peer?.isHost);

      const pedestalHex = !isOccupied
        ? 0x334155
        : isHost
          ? 0xfbbf24
          : isReady
            ? 0x10b981
            : 0x38bdf8;

      const pScale = isOccupied ? 1.55 : 1.25;
      _pos.set(px, 0.06, pz);
      _quat.identity();
      _scale.set(pScale, 0.22, pScale);
      _mat4.compose(_pos, _quat, _scale);
      this.weaponPlinthPool.main.setMatrixAt(plinthIdx, _mat4);
      this.weaponPlinthPool.outline.setMatrixAt(plinthIdx, _mat4);
      _color.setHex(pedestalHex);
      this.weaponPlinthPool.main.setColorAt(plinthIdx++, _color);

      if (ambShadowIdx < MAX_SHADOWS) {
        _pos.set(px, 0.02, pz);
        _quat.identity();
        _scale.set(pScale * 1.3, 1, pScale * 1.3);
        _mat4.compose(_pos, _quat, _scale);
        this.shadowPool.setMatrixAt(ambShadowIdx++, _mat4);
      }
    }

    // 3. Local Player 4D Tesseract
    this.tesseractGroup.visible = true;
    this.updateHollowTesseract(
      avX,
      avZ,
      timeSec,
      avatar.heading,
      1,
      false,
      avatar.playerScale,
      avatar.colorId,
      avatar.materialId,
      avatar.energyColorId,
      false,
      0,
      0,
      dt,
      avatar.enchantEnabled,
      avatar.enchantColorId,
      false,
      0,
      0,
      false
    );

    // 4. Remote Allies 4D Tesseracts & Proximity Plasma
    let allyEdgeIdx = 0;
    let allyShieldIdx = 0;
    const maxRemotes = Math.min(MAX_COOP_ALLIES, remoteMembers.length);

    for (let rIdx = 0; rIdx < maxRemotes; rIdx++) {
      const rp = remoteMembers[rIdx];
      if (!rp.connected) continue;

      const aXW = timeSec * 0.85 + rp.slot * 0.7;
      const aZW = timeSec * 0.58 + rp.slot * 0.45;
      const aXY = rp.renderHeading * 0.35 + timeSec * 0.32;
      const cXW = Math.cos(aXW);
      const sXW = Math.sin(aXW);
      const cZW = Math.cos(aZW);
      const sZW = Math.sin(aZW);
      const cXY = Math.cos(aXY);
      const sXY = Math.sin(aXY);
      const baseScale = 0.68;
      const bobY = 1.32 + Math.sin(timeSec * 3.1 + rp.slot) * 0.08;

      for (let vIdx = 0; vIdx < 16; vIdx++) {
        const v = TESSERACT_VERTS_4D[vIdx];
        let x = v[0];
        let y = v[1];
        let z = v[2];
        let w = v[3];
        const x1 = x * cXW - w * sXW;
        w = x * sXW + w * cXW;
        x = x1;
        const z1 = z * cZW - w * sZW;
        w = z * sZW + w * cZW;
        z = z1;
        const x2 = x * cXY - y * sXY;
        y = x * sXY + y * cXY;
        x = x2;
        const persp = (2.75 / (2.75 - w * 0.85)) * baseScale;
        this.coopAllyProjected4D[vIdx].set(
          rp.renderX + x * persp,
          bobY + y * persp * 0.92,
          rp.renderZ + z * persp
        );
      }

      const outerHex = getTesseractColorDef(rp.colorId).hex;
      const energyHex = getEnergyColorDef(rp.energyColorId).palette.primaryHex;
      const edgeT = 0.10;

      for (let eIdx = 0; eIdx < 32; eIdx++) {
        const [ia, ib] = TESSERACT_EDGES[eIdx];
        const va = this.coopAllyProjected4D[ia];
        const vb = this.coopAllyProjected4D[ib];
        _pos.addVectors(va, vb).multiplyScalar(0.5);
        _dir.subVectors(vb, va);
        const len = _dir.length() || 0.01;
        _dir.divideScalar(len);
        _quat.setFromUnitVectors(_up, _dir);

        _scale.set(edgeT, len + edgeT * 0.45, edgeT);
        _mat4.compose(_pos, _quat, _scale);
        this.coopAllyEdgeInst.setMatrixAt(allyEdgeIdx, _mat4);
        _color.setHex(outerHex);
        this.coopAllyEdgeInst.setColorAt(allyEdgeIdx, _color);

        _scale.set(edgeT * 0.36, len + edgeT * 0.08, edgeT * 0.36);
        _mat4.compose(_pos, _quat, _scale);
        this.coopAllyInnerInst.setMatrixAt(allyEdgeIdx, _mat4);
        _color.setHex(energyHex);
        this.coopAllyInnerInst.setColorAt(allyEdgeIdx, _color);
        allyEdgeIdx++;

        if (rp.enchantEnabled) {
          _scale.set(edgeT * 1.35, len + edgeT * 0.45, edgeT * 1.35);
          _mat4.compose(_pos, _quat, _scale);
          this.coopAllyShieldInst.setMatrixAt(allyShieldIdx, _mat4);
          _color.setHex(getEnchantmentColorDef(rp.enchantColorId ?? 'arcane_violet').hex);
          this.coopAllyShieldInst.setColorAt(allyShieldIdx, _color);
          allyShieldIdx++;
        }
      }

      if (ambShadowIdx < MAX_SHADOWS) {
        _pos.set(rp.renderX, 0.02, rp.renderZ);
        _quat.identity();
        _scale.set(2.3, 1, 2.3);
        _mat4.compose(_pos, _quat, _scale);
        this.shadowPool.setMatrixAt(ambShadowIdx++, _mat4);
      }
    }

    this.syncInstancedMesh(this.coopAllyEdgeInst, allyEdgeIdx, true);
    this.syncInstancedMesh(this.coopAllyInnerInst, allyEdgeIdx, true);
    this.syncInstancedMesh(this.coopAllyShieldInst, allyShieldIdx, true);

    this.syncPoolCounts(this.weaponPlinthPool, plinthIdx, true);
    this.syncPoolCounts(this.weaponCrystalPool, crystalIdx, true);
    this.syncInstancedMesh(this.weaponPylonHaloPool, haloIdx, true);

    this.shadowPool.count = ambShadowIdx;
    this.shadowPool.instanceMatrix.needsUpdate = true;

    this.presentFrame(timeSec, 0.05);
  }

  public projectCoopLobbyLabels(
    localMember: {
      slot: number;
      pseudo: string;
      accountLevel: number;
      isHost: boolean;
      isReady: boolean;
      x: number;
      z: number;
      energyColorId: EnergyColorId;
    },
    remoteMembers: ReadonlyArray<{
      slot: number;
      pseudo: string;
      accountLevel: number;
      isHost: boolean;
      isReady: boolean;
      connected: boolean;
      renderX: number;
      renderZ: number;
      energyColorId: EnergyColorId;
    }>,
    outLabels: ProjectedPlayerLabel[]
  ): number {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return 0;
    this.camera.updateMatrixWorld();

    let count = 0;
    const writeEntry = (
      slot: number,
      pseudo: string,
      wx: number,
      wy: number,
      wz: number,
      energyCss: string,
      isLocal: boolean,
      accountLevel: number,
      isHost: boolean,
      isReady: boolean
    ) => {
      _pos.set(wx, wy, wz).project(this.camera);
      const sx = (_pos.x * 0.5 + 0.5) * w;
      const sy = (-_pos.y * 0.5 + 0.5) * h;
      const visible = _pos.z <= 1 && sx >= -80 && sx <= w + 80 && sy >= -50 && sy <= h + 50;
      let target = outLabels[count];
      if (!target) {
        target = {
          slot,
          pseudo,
          screenX: sx,
          screenY: sy,
          visible,
          status: 'alive',
          ghostRemainSec: 0,
          hpPct: 100,
          tetherPct: 0,
          energyCss,
          isLocal,
          accountLevel,
          isHost,
          isReady,
        };
        outLabels[count] = target;
      } else {
        target.slot = slot;
        target.pseudo = pseudo;
        target.screenX = sx;
        target.screenY = sy;
        target.visible = visible;
        target.status = 'alive';
        target.ghostRemainSec = 0;
        target.hpPct = 100;
        target.tetherPct = 0;
        target.energyCss = energyCss;
        target.isLocal = isLocal;
        target.accountLevel = accountLevel;
        target.isHost = isHost;
        target.isReady = isReady;
      }
      count++;
    };

    // 1. Local member
    writeEntry(
      localMember.slot,
      localMember.pseudo,
      localMember.x,
      2.65,
      localMember.z,
      getEnergyColorDef(localMember.energyColorId).css,
      true,
      localMember.accountLevel,
      localMember.isHost,
      localMember.isReady
    );

    // 2. Remote members
    for (let i = 0; i < remoteMembers.length && count < 9; i++) {
      const rm = remoteMembers[i];
      if (!rm.connected) continue;
      writeEntry(
        rm.slot,
        rm.pseudo,
        rm.renderX,
        2.65,
        rm.renderZ,
        getEnergyColorDef(rm.energyColorId).css,
        false,
        rm.accountLevel,
        rm.isHost,
        rm.isReady
      );
    }

    return count;
  }

  renderTitleShowcase(
    timeSec: number,
    dt: number,
    colorId: TesseractColorId = 'obsidian',
    materialId: TesseractMaterialId = 'matte_clay',
    energyColorId: EnergyColorId = 'prism_classic',
    arenaId: SpawnArenaId = 'base',
    arenaSeed = 1337,
    playerScale = 1,
    enchantEnabled = false,
    enchantColorId: EnchantmentColorId = 'arcane_violet'
  ): void {
    if (this.contextLost || this.destroyed) return;
    this.clearOverlayIfNeeded();
    this.lastTitleTimeSec = timeSec;
    this.updateFrustum(this.computeGameplayHalfH());
    this.applyEnergyColor(energyColorId, colorId, enchantColorId, enchantEnabled);

    this.fractureTimeUniform.value = timeSec;
    this.beamShaderMat.uniforms.uTime.value = timeSec;
    this.ringShaderMat.uniforms.uTime.value = timeSec;
    this.arcShaderMat.uniforms.uTime.value = timeSec;
    this.telegraphShaderMat.uniforms.uTime.value = timeSec;
    this.flareShaderMat.uniforms.uTime.value = timeSec;
    this.fogOverlayMat.uniforms.uTime.value = timeSec;
    this.fogOverlayMat.uniforms.uCamOffset.value.set(0, 0);
    this.fogOverlayMesh.position.set(0, 3.8, 0);
    this.constellationStarPool.count = 0;
    this.syncPoolCounts(this.lockedSpherePool, 0);
    this.syncPoolCounts(this.weaponPlinthPool, 0);
    this.syncPoolCounts(this.weaponPylonSpirePool, 0);
    this.syncInstancedMesh(this.weaponPylonHaloPool, 0);
    this.syncPoolCounts(this.weaponCrystalPool, 0);
    weaponChromaticUniforms.uTime.value = timeSec;

    // Smoothly clear fog when returning to the main menu
    this.fogBlend = Math.max(0, this.fogBlend - dt * 1.4);
    this.applyFogBlend(this.fogBlend);

    // Exact in-game isometric camera framing & lighting at origin so Play transition has zero snap
    this.camX = 0;
    this.camZ = 0;
    this.camera.position.set(42, 38, 42);
    this.camera.lookAt(0, 0, 0);

    this.keyLight.position.set(22, 38, 16);
    this.keyLight.target.position.set(0, 0, 0);
    this.abyssLight.position.set(0, 6.8, 0);

    if (arenaId === 'abyss') {
      const pPal = getEnergyColorDef(energyColorId).palette;
      _abyssColTmp.setHex(pPal.primaryHex).lerp(_introWhiteCol, 0.42);
      abyssLightUniforms.uAbyssMode.value = 1.0;
      abyssLightUniforms.uAbyssLights.value[0].set(0, 0, 15.0, 1.38);
      abyssLightUniforms.uAbyssLightColors.value[0].set(_abyssColTmp.r, _abyssColTmp.g, _abyssColTmp.b);
      abyssLightUniforms.uAbyssLightCount.value = 1;
    } else {
      abyssLightUniforms.uAbyssMode.value = 0.0;
      abyssLightUniforms.uAbyssLightCount.value = 0;
    }

    this.advanceQualitySmoothing(dt, arenaId);
    this.floorMesh.visible = true;
    this.fogOverlayMesh.visible = this.smoothFogQualityFactor > 0.015;
    this.floorMesh.position.set(0, 0, 0);
    this.floorTex.offset.set(0, 0);
    this.floorHoleUniforms.uHolesEnabled.value = arenaId === 'colossal_island' ? 1 : 0;
    this.floorHoleUniforms.uHoleTime.value = timeSec;
    if (arenaId === 'colossal_island') {
      const hOff = getColossalHoleSeedOffset(arenaSeed);
      this.floorHoleUniforms.uHoleOffset.value.set(hOff.ox, hOff.oz);
    }
    this.updateArchitecturalPlinths(0, 0, arenaId, arenaSeed);

    this.tesseractGroup.visible = true;
    this.updateHollowTesseract(
      0,
      0,
      timeSec,
      0,
      1,
      false,
      playerScale,
      colorId,
      materialId,
      energyColorId,
      false,
      0,
      0,
      dt,
      enchantEnabled,
      enchantColorId,
      false,
      0,
      0,
      false
    );
    this.clearGameplayWorldPools();

    // No orbiting shapes or black drops around the central Tesseract
    (Object.keys(this.enemyPools) as StandardEnemyKind[]).forEach((kind) => {
      this.syncPoolCounts(this.enemyPools[kind], 0);
    });

    this.presentFrame(timeSec, 0.0);
  }

  /**
   * Renders a pure dark void curtain (#050508) before the player clicks "Commencer".
   */
  renderVoidCurtain(): void {
    if (this.contextLost || this.destroyed) return;
    this.clearOverlayIfNeeded();
    this.currentBiomeId = '';
    // Keep scene.fog as a persistent THREE.Fog instance (far past frustum) so Three.js never recompiles USE_FOG shaders mid-cinematic
    this.setSceneFogAndBg(0x050508, 9000, 10000);
    this.floorMesh.visible = false;
    this.fogOverlayMesh.visible = false;
    this.tesseractGroup.visible = false;
    this.constellationStarPool.count = 0;
    this.syncPoolCounts(this.lockedSpherePool, 0);
    this.syncPoolCounts(this.weaponPlinthPool, 0);
    this.syncPoolCounts(this.weaponCrystalPool, 0);
    this.syncPoolCounts(this.pillarPool, 0);
    this.syncPoolCounts(this.spirePool, 0);
    this.syncPoolCounts(this.anchorPool, 0);
    this.syncPoolCounts(this.tallColumnPool, 0);
    this.clearGameplayWorldPools();
    (Object.keys(this.enemyPools) as StandardEnemyKind[]).forEach((kind) => {
      this.syncPoolCounts(this.enemyPools[kind], 0);
    });
    this.presentFrame(0, 0, 0);
  }

  /**
   * Renders the continuous Tesseract Opening Cinematic on the main WebGL canvas,
   * ending cleanly locked to exact isometric gameplay framing at t = 27.6..29.4s.
   */
  renderIntroCinematic(
    elapsedSec: number,
    dt: number,
    biome: ClayBiome,
    colorId: TesseractColorId = 'obsidian',
    materialId: TesseractMaterialId = 'matte_clay',
    energyColorId: EnergyColorId = 'prism_classic',
    arenaId: SpawnArenaId = 'base',
    arenaSeed = 1337,
    enchantEnabled = false,
    enchantColorId: EnchantmentColorId = 'arcane_violet'
  ): void {
    if (this.contextLost || this.destroyed) return;
    const t = Math.max(0, Math.min(29.4, elapsedSec));
    this.clearOverlayIfNeeded();

    this.currentBiomeId = '';
    this.lastTitleTimeSec = t;
    this.applyEnergyColor(energyColorId, colorId, enchantColorId, enchantEnabled);
    this.fractureTimeUniform.value = t;
    this.beamShaderMat.uniforms.uTime.value = t;
    this.ringShaderMat.uniforms.uTime.value = t;
    this.sphereWaveShaderMat.uniforms.uTime.value = t;
    this.arcShaderMat.uniforms.uTime.value = t;
    this.whipSlashMat.uniforms.uTime.value = t;
    this.flareShaderMat.uniforms.uTime.value = t;
    weaponChromaticUniforms.uTime.value = t;

    this.constellationStarPool.count = 0;
    this.syncPoolCounts(this.lockedSpherePool, 0);
    this.syncPoolCounts(this.weaponPlinthPool, 0);
    this.syncPoolCounts(this.weaponCrystalPool, 0);
    this.clearGameplayWorldPools();
    const enemyCounts: Record<StandardEnemyKind, number> = {
      tetra_dart: 0,
      octa_drone: 0,
      cube_heavy: 0,
      prism_turret: 0,
      orb_caster: 0,
      spike_star: 0,
      dodeca_guard: 0,
      obelisk_colossus: 0,
      torus_weaver: 0,
      chrono_sentinel: 0,
    };
    const shardCounts: Record<ShardShape, number> = { cube: 0, wedge: 0, slab: 0, prism: 0 };

    // -------------------------------------------------------------------------
    // 1. Background, Persistent Fog, Lighting, Floor Visibility & Camera Framing
    // -------------------------------------------------------------------------
    const voidReveal = smoothstep(0.0, 1.1, t);
    const freezeWindow = t >= 6.0 && t < 6.52;
    const joltWindow = t >= 6.32 && t < 6.66;
    const crimsonIn = smoothstep(9.35, 11.4, t) * (1 - smoothstep(18.0, 18.6, t));

    // Desperate outnumbered last-stand impact flashes right up to 18s core detonation
    let lastStandFlash = 0;
    if (t >= 15.0 && t < 18.0) {
      for (let i = 0; i < INTRO_SLASH_EVENTS.length; i++) {
        const ev = INTRO_SLASH_EVENTS[i];
        if (!ev.hasImpactFlash) continue;
        if (t >= ev.startSec && t <= ev.startSec + ev.duration) {
          const p = (t - ev.startSec) / ev.duration;
          const pulse = Math.sin(p * Math.PI);
          lastStandFlash = Math.max(lastStandFlash, pulse * (ev.startSec >= 17.0 ? 0.92 : 0.65));
        }
      }
    }

    // ~4.45-second white explosion flash (18.0 -> 22.45s): holds pure white peak then fades smoothly onto the broken Tesseract
    const explosionWhiteFlash =
      smoothstep(18.02, 18.28, t) * (1 - smoothstep(19.65, 22.45, t));
    const whiteFlash = clamp01(lastStandFlash * 0.46 + explosionWhiteFlash);
    // Reveal arena world right behind the peak of the pure white flash
    const worldReveal = smoothstep(19.05, 20.4, t);

    // Zero-GC color interpolation: void -> crimson menace -> white detonation -> gameplay biome
    _introBgCol.setRGB(
      lerp(0.0, 0.02, voidReveal),
      lerp(0.0, 0.02, voidReveal),
      lerp(0.0, 0.032, voidReveal)
    );
    if (crimsonIn > 0.001) {
      _introBgCol.lerp(_introCrimsonCol, crimsonIn * 0.94);
    }
    if (worldReveal > 0.001) {
      _introTargetCol.setHex(arenaId === 'abyss' ? 0x131722 : biome.fogHex);
      _introBgCol.lerp(_introTargetCol, worldReveal);
    }
    if (whiteFlash > 0.001) {
      _introBgCol.lerp(_introWhiteCol, whiteFlash);
    }

    const bgHex = _introBgCol.getHex();
    if (worldReveal > 0.05) {
      this.setSceneFogAndBg(bgHex, lerp(95, 78, worldReveal), lerp(200, 172, worldReveal));
    } else {
      this.setSceneFogAndBg(bgHex, 9000, 10000);
    }

    // Reveal the real arena floor directly behind the pure white flash (t >= 19.1s)
    if (t >= 19.1) {
      this.floorMesh.visible = true;
      this.floorMesh.position.set(0, 0, 0);
      this.floorTex.offset.set(0, 0);
      this.floorHoleUniforms.uHolesEnabled.value = arenaId === 'colossal_island' ? 1 : 0;
      this.floorHoleUniforms.uHoleTime.value = t;
      this.updateArchitecturalPlinths(0, 0, arenaId, arenaSeed);
    } else {
      this.floorMesh.visible = false;
      this.syncPoolCounts(this.pillarPool, 0);
      this.syncPoolCounts(this.spirePool, 0);
      this.syncPoolCounts(this.anchorPool, 0);
      this.syncPoolCounts(this.tallColumnPool, 0);
    }

    this.fogOverlayMesh.visible = t >= 19.2;
    this.fogBlend = worldReveal * 0.25;
    this.applyFogBlend(this.fogBlend);

    // Lighting: subtle rim void -> gently lifted crimson combat lighting -> full studio rig behind white flash
    const lightWake = smoothstep(19.05, 20.4, t);
    this.hemiLight.color.setHex(0xffffff);
    if (t < 19.1) {
      _color.setHex(0x1a1a26).lerp(_introCrimsonCol, crimsonIn * 0.85);
      this.hemiLight.groundColor.copy(_color);
    } else {
      this.hemiLight.groundColor.setHex(0x5c5e66);
    }
    this.hemiLight.intensity =
      lerp(0.58 + voidReveal * 0.42 + crimsonIn * 0.28, 0.86, lightWake) + whiteFlash * 1.25;
    this.keyLight.intensity = lerp(0.88 + crimsonIn * 0.45, 1.56, lightWake) + whiteFlash * 0.9;
    this.keyLight.position.set(22, 38, 16);
    this.keyLight.target.position.set(0, 0, 0);
    this.abyssLight.position.set(0, 6.8, 0);
    this.abyssLight.intensity = arenaId === 'abyss' && t >= 19.15 ? 28 * lightWake : 0;

    // Camera choreography:
    // 00–19.1s: centered void framing (zooming subtly during combat)
    // 19.1–22.4s: 4.45s white flash fade-out + smooth zoom directly onto the broken Tesseract
    // 22.4–26.2s: 4s heartbeat & reanimation close-up
    // 26.2–27.55s: smooth pull-back during omnidirectional lightning storm to exact gameplay isometric view
    const targetGameplayHalfH = this.computeGameplayHalfH();
    let halfH = 14.5;
    let camPosX = 34;
    let camPosY = 30;
    let camPosZ = 34;
    const lookX = 0;
    let lookY = 1.05;
    const lookZ = 0;

    if (t < 19.1) {
      const combatZoom = smoothstep(9.8, 17.5, t);
      halfH = 14.2 - combatZoom * 2.8;
      const panAngle = Math.sin(t * 0.24) * 0.08;
      const rCam = 48;
      camPosX = Math.cos(Math.PI * 0.25 + panAngle) * rCam;
      camPosY = 30;
      camPosZ = Math.sin(Math.PI * 0.25 + panAngle) * rCam;
      lookY = 1.15;
    } else if (t < 22.4) {
      const zoomIn = smoothstep(19.1, 22.4, t);
      halfH = lerp(8.4, 4.7, zoomIn);
      camPosX = lerp(19.5, 12.2, zoomIn);
      camPosY = lerp(9.2, 5.1, zoomIn);
      camPosZ = lerp(21.5, 13.8, zoomIn);
      lookY = lerp(0.95, 0.72, zoomIn);
    } else if (t < 26.2) {
      const liftBack = smoothstep(23.0, 26.2, t);
      halfH = lerp(4.7, 6.4, liftBack);
      camPosX = lerp(12.2, 14.8, liftBack);
      camPosY = lerp(5.1, 7.6, liftBack);
      camPosZ = lerp(13.8, 16.5, liftBack);
      lookY = lerp(0.72, 0.92, liftBack);
    } else {
      const glide = smoothstep(26.2, 27.55, t);
      halfH = lerp(6.4, targetGameplayHalfH, glide);
      camPosX = lerp(14.8, 42, glide);
      camPosY = lerp(7.6, 38, glide);
      camPosZ = lerp(16.5, 42, glide);
      lookY = lerp(0.92, 0.0, glide);
    }

    // Screen shakes (6.32s jolt, 8.45s 3D fracture, last-stand hits, 18s core blast, 26.2s lightning storm)
    let shakeAmp = 0;
    if (joltWindow) {
      shakeAmp = Math.sin(((t - 6.32) / 0.34) * Math.PI) * 0.85;
    } else if (t >= 8.45 && t < 9.1) {
      shakeAmp = (1 - (t - 8.45) / 0.65) * 0.65;
    } else if (t >= 18.0 && t < 18.75) {
      shakeAmp = (1 - (t - 18.0) / 0.75) * 1.35;
    } else if (t >= 26.2 && t < 26.88) {
      shakeAmp = (1 - (t - 26.2) / 0.68) * 1.05;
    } else if (lastStandFlash > 0.15) {
      shakeAmp = lastStandFlash * 0.34;
    }
    const shakeX = shakeAmp > 0 ? Math.sin(t * 73) * shakeAmp : 0;
    const shakeZ = shakeAmp > 0 ? Math.cos(t * 61) * shakeAmp : 0;

    this.updateFrustum(halfH);
    this.camera.position.set(camPosX + shakeX, camPosY, camPosZ + shakeZ);
    this.camera.lookAt(lookX, lookY, lookZ);
    this.camera.updateMatrixWorld();
    this.camX = 0;
    this.camZ = 0;

    // Extract viewport orthonormal camera basis for aspect-aware edge entry
    const cw = Math.max(1, this.container.clientWidth);
    const ch = Math.max(1, this.container.clientHeight);
    const aspect = cw / ch;
    const halfW = halfH * aspect;
    _introCamRight.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
    _introCamUp.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();
    _introCamFwd.setFromMatrixColumn(this.camera.matrixWorld, 2).normalize();
    _introLookVec.set(lookX, lookY, lookZ);

    for (let f = 0; f < INTRO_AMBIENT_4D_FORMS.length; f++) {
      const form = INTRO_AMBIENT_4D_FORMS[f];
      const frozenTime = Math.min(t, 6.0);
      const travel = clamp01((frozenTime - form.appearSec) / form.travelDurationSec);
      const padU = form.edgePadding / Math.max(4, halfW);
      const padV = form.edgePadding / Math.max(4, halfH);
      const startU =
        form.startEdge[0] <= -0.99
          ? -1 - padU
          : form.startEdge[0] >= 0.99
            ? 1 + padU
            : form.startEdge[0];
      const startV =
        form.startEdge[1] <= -0.99
          ? -1 - padV
          : form.startEdge[1] >= 0.99
            ? 1 + padV
            : form.startEdge[1];
      const endU =
        form.endEdge[0] <= -0.99
          ? -1 - padU
          : form.endEdge[0] >= 0.99
            ? 1 + padU
            : form.endEdge[0];
      const endV =
        form.endEdge[1] <= -0.99
          ? -1 - padV
          : form.endEdge[1] >= 0.99
            ? 1 + padV
            : form.endEdge[1];

      const u = lerp(startU, endU, travel) * halfW;
      const v = lerp(startV, endV, travel) * halfH;
      _introFormOrigins[f]
        .copy(_introLookVec)
        .addScaledVector(_introCamRight, u)
        .addScaledVector(_introCamUp, v)
        .addScaledVector(_introCamFwd, form.depthOffset);
    }

    // -------------------------------------------------------------------------
    // 2. Player Tesseract Animation (00-28s)
    // -------------------------------------------------------------------------
    this.tesseractGroup.visible = true;
    let px = 0;
    let pz = 0;
    let pyOffset = 0;
    let tiltX = 0;
    let tiltZ = 0;
    let scaleMult = 1.0;
    let edgeGlowMult = 1.0;
    let rotAdvance = dt;

    if (t < 1.0) {
      edgeGlowMult = lerp(0.45, 1.34, t);
      rotAdvance = dt * 0.55;
    } else if (t < 6.0) {
      edgeGlowMult = 1.3 + 0.08 * Math.sin(t * 2.2);
      rotAdvance = dt * 0.62;
    } else if (freezeWindow) {
      rotAdvance = 0;
      edgeGlowMult = 0.95;
    } else if (t < 7.55) {
      rotAdvance = dt * 0.9;
      if (t >= 6.6 && t <= 7.25) {
        px = Math.sin(t * 95) * 0.08;
        pz = Math.cos(t * 82) * 0.08;
      }
    } else if (t < 8.45) {
      // Tilts toward disintegrating shape, hesitates, then panics!
      const pT = t - 7.55;
      if (pT < 0.32) {
        tiltZ = 0.24 * (pT / 0.32);
        rotAdvance = dt * 0.25;
      } else if (pT < 0.5) {
        tiltZ = 0.24;
        rotAdvance = 0.0; // brief hesitation
      } else {
        tiltZ = 0.24 * (1 - (pT - 0.5) / 0.4);
        rotAdvance = dt * lerp(0.8, 3.6, (pT - 0.5) / 0.4);
      }
    } else if (t < 10.4) {
      rotAdvance = dt * 2.85;
    } else if (t < 17.95) {
      // Fights desperately while outnumbered & buried, with dodge offsets + flash bursts right until 18s detonation
      const crowdPress = smoothstep(15.2, 17.45, t);
      rotAdvance = dt * (3.2 + (t - 10.4) * 1.65);
      for (let i = 0; i < INTRO_SLASH_EVENTS.length; i++) {
        const ev = INTRO_SLASH_EVENTS[i];
        const dtEv = t - ev.startSec;
        if (dtEv >= -0.14 && dtEv <= 0.42) {
          const env = Math.sin(clamp01((dtEv + 0.14) / 0.56) * Math.PI);
          px += ev.dodgeX * env;
          pz += ev.dodgeZ * env;
        }
      }
      if (t >= 17.45) {
        const contract = smoothstep(17.45, 17.95, t);
        scaleMult = lerp(1.0, 0.72, contract);
      }
      edgeGlowMult = lerp(1.05, 0.62, crowdPress * 0.6) + lastStandFlash * 1.45;
    } else if (t < 19.1) {
      // Explosion rebound right into the 4.45-second blinding white flash
      const rebound = clamp01((t - 17.95) / 0.45);
      scaleMult = lerp(1.28, 1.0, rebound);
      rotAdvance = dt * lerp(14.0, 1.5, rebound);
      edgeGlowMult = 2.0;
    } else if (t < 22.2) {
      // 19.1–22.2s: Zoomed reveal under fading white flash onto the visibly BROKEN Tesseract on the slab
      pyOffset = -0.68;
      tiltX = 0.48;
      tiltZ = -0.32;
      rotAdvance = dt * lerp(0.24, 0.04, smoothstep(19.1, 20.4, t));
      edgeGlowMult = lerp(1.1, 0.18, smoothstep(19.1, 20.8, t));
    } else if (t < 26.2) {
      // 22.2–26.2s: 4-second living heartbeat ("lub-dub") & seized mechanical reanimation
      const reanimProg = smoothstep(22.2, 26.2, t);
      const liftProg = smoothstep(23.05, 25.85, t);
      const lubDub = (c: number) =>
        Math.exp(-Math.pow((t - c) / 0.09, 2)) +
        0.72 * Math.exp(-Math.pow((t - (c + 0.22)) / 0.11, 2));
      const hb = Math.min(1.25, lubDub(22.3) + lubDub(23.4) + lubDub(24.5));
      const jerkWave =
        Math.exp(-Math.pow((t - 23.45) * 11, 2)) +
        Math.exp(-Math.pow((t - 24.0) * 11, 2)) +
        Math.exp(-Math.pow((t - 24.6) * 11, 2));

      scaleMult = 1.0 + hb * 0.11;
      pyOffset = lerp(-0.68, 0.0, liftProg) + hb * 0.04;
      tiltX = lerp(0.48, 0.0, liftProg);
      tiltZ = lerp(-0.32, 0.0, liftProg) + hb * 0.05;
      rotAdvance = dt * (lerp(0.16, 3.2, reanimProg * reanimProg) + hb * 1.45 + jerkWave * 2.6);
      edgeGlowMult = lerp(0.22, 1.85, reanimProg) + hb * 1.1;
    } else if (t < 27.45) {
      // 26.2s Awakening: full lightning rain storm in all directions & crisp lock into hover
      const burstEnv = Math.sin(clamp01((t - 26.2) / 0.36) * Math.PI);
      scaleMult = 1.0 + burstEnv * 0.16;
      rotAdvance = dt * lerp(4.4, 1.0, smoothstep(26.2, 27.35, t));
      edgeGlowMult = lerp(1.95, 1.0, smoothstep(26.2, 27.2, t));
    } else {
      // Locked in exact gameplay pose
      rotAdvance = dt * 1.0;
      edgeGlowMult = 1.0;
    }

    // Apply Tesseract pose & 4D projection
    this.tesseractPhase += rotAdvance;
    const tRot = this.tesseractPhase;
    this.tesseractGroup.position.set(px, pyOffset, pz);
    this.tesseractGroup.rotation.set(tiltX, 0, tiltZ);
    this.tesseractGroup.scale.setScalar(scaleMult);
    this.tesseractShadowMesh.visible = t >= 19.1;
    this.tesseractShadowMesh.rotation.y = tRot * 0.4;

    const introNeonOpening = 1 - smoothstep(5.8, 8.6, t);
    const baseTessCol = getTesseractColorDef(colorId);
    const matDef = getTesseractMaterialDef(materialId);
    const eCol = getEnergyColorDef(energyColorId);
    this.tesseractEdgeMat.color
      .setHex(t >= 17.95 && t < 19.15 ? 0xffffff : baseTessCol.hex)
      .lerp(_introRiftCyan, introNeonOpening * 0.38)
      .lerp(_color.setHex(0xffffff), clamp01((edgeGlowMult - 0.95) * 0.45));
    if (edgeGlowMult < 0.75) {
      this.tesseractEdgeMat.color.multiplyScalar(Math.max(0.22, edgeGlowMult));
    }
    this.tesseractEdgeMat.metalness = matDef.metalness;
    this.tesseractEdgeMat.roughness = matDef.roughness;
    this.tesseractEdgeMat.opacity = matDef.opacity;
    this.tesseractEnchantAuraInst.count = 0;
    this.tesseractXrayInst.count = 0;
    this.shieldAegisInst.count = 0;
    this.shieldAegisJointInst.count = 0;

    if (edgeGlowMult < 0.25) {
      this.tesseractInnerMat.color.setHex(0x18181b);
    } else if (t >= 17.1 && t < 19.8) {
      this.tesseractInnerMat.color.setHex(0xffffff);
    } else {
      this.tesseractInnerMat.color
        .setHex(energyColorId === 'prism_classic' ? 0xffffff : eCol.hex)
        .lerp(_introRiftCyan, introNeonOpening * 0.42)
        .multiplyScalar(Math.min(1.55, edgeGlowMult));
    }

    const aXW = tRot * 0.89;
    const aZW = tRot * 0.62;
    const aXY = tRot * 0.32;
    const cXW = Math.cos(aXW);
    const sXW = Math.sin(aXW);
    const cZW = Math.cos(aZW);
    const sZW = Math.sin(aZW);
    const cXY = Math.cos(aXY);
    const sXY = Math.sin(aXY);
    const d4 = 2.75;
    const baseScale = 0.62;
    const centerY = 1.28;

    for (let i = 0; i < 16; i++) {
      const v = TESSERACT_VERTS_4D[i];
      let x = v[0];
      let y = v[1];
      let z = v[2];
      let w = v[3];
      const x1 = x * cXW - w * sXW;
      const w1 = x * sXW + w * cXW;
      x = x1;
      w = w1;
      const z1 = z * cZW - w * sZW;
      const w2 = z * sZW + w * cZW;
      z = z1;
      w = w2;
      const x2 = x * cXY - y * sXY;
      const y2 = x * sXY + y * cXY;
      x = x2;
      y = y2;
      const persp = (d4 / (d4 - w * 0.85)) * baseScale;
      this.projected4D[i].set(x * persp, centerY + y * persp * 0.92, z * persp);
    }

    const edgeThickness = 0.102;
    const isBrokenPhase = t >= 19.1 && t < 25.6;
    const restoreIntegrity = t < 22.3 ? 0 : smoothstep(22.3, 25.6, t);
    for (let e = 0; e < 32; e++) {
      const [ia, ib] = TESSERACT_EDGES[e];
      const va = this.projected4D[ia];
      const vb = this.projected4D[ib];
      _pos.addVectors(va, vb).multiplyScalar(0.5);
      _dir.subVectors(vb, va);
      const len = _dir.length() || 0.01;
      _dir.divideScalar(len);

      let edgeW = edgeThickness;
      let edgeL = len + edgeThickness * 0.45;
      let innerL = len + edgeThickness * 0.08;

      // Broken Tesseract state (18.45–24.4s): missing edges & crooked snapped stumps gradually re-knitted during 4s heartbeat
      if (isBrokenPhase && e % 4 === 1) {
        const slot = Math.floor(e / 4); // 0..7
        const restoreThreshold = slot / 8;
        if (restoreIntegrity < restoreThreshold) {
          if (slot % 3 === 0) {
            // Snapped crooked stump hanging off vertex
            const stumpProg = clamp01(restoreIntegrity / Math.max(0.1, restoreThreshold));
            _pos.lerpVectors(va, vb, 0.25 + stumpProg * 0.25);
            _pos.y -= 0.09 * (1 - stumpProg);
            _euler.set(0.24 * (1 - stumpProg), 0, -0.32 * (1 - stumpProg));
            _dir.applyEuler(_euler).normalize();
            edgeL = len * (0.42 + stumpProg * 0.58);
            innerL = edgeL * 0.82;
          } else {
            // Completely shattered/missing edge until reanimation reconnects it
            edgeW = 0.0001;
            edgeL = 0.0001;
            innerL = 0.0001;
          }
        }
      }
      _quat.setFromUnitVectors(_up, _dir);

      _scale.set(edgeW, edgeL, edgeW);
      _mat4.compose(_pos, _quat, _scale);
      this.tesseractEdgeInst.setMatrixAt(e, _mat4);

      _scale.set(edgeW * 0.34, innerL, edgeW * 0.34);
      _mat4.compose(_pos, _quat, _scale);
      this.tesseractInnerEdgeInst.setMatrixAt(e, _mat4);
    }
    this.tesseractEdgeInst.count = 32;
    this.tesseractEdgeInst.instanceMatrix.needsUpdate = true;
    this.tesseractInnerEdgeInst.count = 32;
    this.tesseractInnerEdgeInst.instanceMatrix.needsUpdate = true;

    _quat.identity();
    for (let i = 0; i < 16; i++) {
      const jointMissing = isBrokenPhase && (i === 3 || i === 7 || i === 11) && restoreIntegrity < 0.55;
      _scale.setScalar(jointMissing ? 0.0001 : edgeThickness * 1.18);
      _mat4.compose(this.projected4D[i], _quat, _scale);
      this.tesseractJointInst.setMatrixAt(i, _mat4);
    }
    this.tesseractJointInst.count = 16;
    this.tesseractJointInst.instanceMatrix.needsUpdate = true;

    // -------------------------------------------------------------------------
    // 3. Ambient 4D Hyper-Shapes (1.65–8.85s: real border entry -> 6.0s freeze -> glitch -> dissolve)
    //    + 3D Spatial Reality Rupture Rays (8.45–9.75s, replaces 2D glass overlay)
    // -------------------------------------------------------------------------
    let hyperEdgeIdx = 0;
    if (t >= 1.65 && t < 8.85) {
      const frozenTime = Math.min(t, 6.0);
      const glitchPhase = clamp01((t - 6.6) / 1.8);
      const dissolvePhase = smoothstep(7.35, 8.65, t);

      for (let f = 0; f < INTRO_AMBIENT_4D_FORMS.length; f++) {
        const form = INTRO_AMBIENT_4D_FORMS[f];
        if (t < form.appearSec) continue;

        const origin = _introFormOrigins[f];
        const fx = origin.x;
        const fy = origin.y;
        const fz = origin.z;

        const rT = frozenTime * form.rotSpeed + f * 1.3;
        const ca = Math.cos(rT);
        const sa = Math.sin(rT);
        const cb = Math.cos(rT * 0.71);
        const sb = Math.sin(rT * 0.71);

        const verts = form.kind === 'orthoplex' ? ORTHOPLEX_VERTS_4D : TESSERACT_VERTS_4D;
        const edges = form.kind === 'orthoplex' ? ORTHOPLEX_EDGES : TESSERACT_EDGES;
        const vCount = verts.length;

        for (let vi = 0; vi < vCount; vi++) {
          const vv = verts[vi];
          const x1 = vv[0] * ca - vv[3] * sa;
          const w1 = vv[0] * sa + vv[3] * ca;
          const z1 = vv[2] * cb - w1 * sb;
          const w2 = vv[2] * sb + w1 * cb;
          const p4 = (2.6 / (2.6 - w2 * 0.75)) * form.scale * 1.15;
          this.introVerts4DBuf[vi].set(fx + x1 * p4, fy + vv[1] * p4, fz + z1 * p4);
        }

        _color.setHex(form.tintHex);
        _color.lerp(_introRiftCyan, 0.35 * (1 - crimsonIn));
        if (crimsonIn > 0) _color.lerp(_introRiftCrimson, crimsonIn);

        for (let ei = 0; ei < edges.length && hyperEdgeIdx < 190; ei++) {
          const hash = ((ei * 37 + f * 13) % 11) / 11;
          if (glitchPhase > 0.1 && hash < dissolvePhase * 0.88) continue;

          const [ia, ib] = edges[ei];
          const va = this.introVerts4DBuf[ia];
          const vb = this.introVerts4DBuf[ib];
          _pos.addVectors(va, vb).multiplyScalar(0.5);
          _dir.subVectors(vb, va);
          const len = _dir.length() || 0.01;
          _dir.divideScalar(len);
          _quat.setFromUnitVectors(_up, _dir);

          const thick = 0.068 * form.scale * (1 - dissolvePhase * 0.45);
          _scale.set(thick, len, thick);
          _mat4.compose(_pos, _quat, _scale);
          this.introHyperEdgeInst.setMatrixAt(hyperEdgeIdx, _mat4);
          this.introHyperEdgeInst.setColorAt(hyperEdgeIdx, _color);
          hyperEdgeIdx++;

          // Edge ghost doubling during 6.6–8.4s
          if (glitchPhase > 0.05 && ei % 3 === 0 && hyperEdgeIdx < 190) {
            const jx = Math.sin(t * 48 + ei) * 0.24 * glitchPhase;
            const jy = Math.cos(t * 39 + ei) * 0.2 * glitchPhase;
            _pos.x += jx;
            _pos.y += jy;
            _scale.set(thick * 0.65, len * 0.92, thick * 0.65);
            _mat4.compose(_pos, _quat, _scale);
            this.introHyperEdgeInst.setMatrixAt(hyperEdgeIdx, _mat4);
            this.introHyperEdgeInst.setColorAt(hyperEdgeIdx, _introWhiteCol);
            hyperEdgeIdx++;
          }
        }
      }
    }

    // 3D Spatial Reality Rupture (08.45–09.75s): sharp 3D fracture rays bursting from the collapsing forms & center
    if (t >= 8.45 && t < 9.75) {
      const rAge = t - 8.45;
      for (let i = 0; i < INTRO_SPATIAL_RIFTS.length && hyperEdgeIdx < 254; i++) {
        const r = INTRO_SPATIAL_RIFTS[i];
        const localT = rAge - r.delay;
        if (localT <= 0) continue;
        const burst = smoothstep(0.0, 0.22, localT);
        const fade = 1 - smoothstep(0.55, 1.22, localT);
        if (fade <= 0.02) continue;

        const baseOrigin =
          r.sourceFormIdx >= 0 ? _introFormOrigins[r.sourceFormIdx] : _introLookVec;
        const dist = localT * r.speed;
        const beamLen = lerp(r.baseLen, r.maxLen, burst) * fade;
        const thick = r.thickness * (0.4 + 0.85 * fade);

        _dir.set(
          r.dirX + r.spinAxisX * localT * 0.35,
          r.dirY,
          r.dirZ + r.spinAxisZ * localT * 0.35
        ).normalize();
        _pos
          .copy(baseOrigin)
          .addScaledVector(_dir, dist);
        _quat.setFromUnitVectors(_up, _dir);
        _scale.set(thick, beamLen, thick);
        _mat4.compose(_pos, _quat, _scale);
        this.introHyperEdgeInst.setMatrixAt(hyperEdgeIdx, _mat4);

        if (i % 4 === 0) {
          _color.copy(_introRiftCrimson);
        } else if (i % 3 === 0) {
          _color.copy(_introRiftCyan);
        } else {
          _color.copy(_introWhiteCol);
        }
        this.introHyperEdgeInst.setColorAt(hyperEdgeIdx, _color);
        hyperEdgeIdx++;
      }
    }

    this.introHyperEdgeInst.count = hyperEdgeIdx;
    this.introHyperEdgeInst.instanceMatrix.needsUpdate = true;
    if (this.introHyperEdgeInst.instanceColor) {
      this.introHyperEdgeInst.instanceColor.needsUpdate = true;
    }

    // -------------------------------------------------------------------------
    // 4. Lightning Bolt (6.60–7.25s), Combat Slashes (10.5–17.95s) & Awakening Lightning Storm (25.0–26.38s)
    // -------------------------------------------------------------------------
    let arcIdx = 0;
    if (t >= 6.6 && t <= 7.26) {
      this.setBeamTransform(this.arcPool, arcIdx, -24, -14, 24, 14, 1.85, 4.2, 0.8);
      _color.setRGB(0.35, 1.0, 1.0);
      this.arcPool.setColorAt(arcIdx++, _color);
    }

    // 26.2–27.58s: Awakening rain of lightning ("pluie de foudre dans tous les sens à des distances et tailles différentes")
    let whipIdx = 0;
    let flareIdx = 0;
    // Gentle ambient neon aura around the Tesseract during the opening void (0.15 -> 6.0s)
    if (t >= 0.15 && t < 6.0 && flareIdx < MAX_FLARES) {
      const auraEnv = smoothstep(0.15, 1.35, t) * (1 - smoothstep(5.4, 6.0, t));
      if (auraEnv > 0.01) {
        _pos.set(0, 1.28, 0);
        _quat.identity();
        _scale.setScalar(1.75 * auraEnv);
        _mat4.compose(_pos, _quat, _scale);
        this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
        _color.setRGB(0.16, 0.78, 0.95);
        this.beamFlarePool.setColorAt(flareIdx++, _color);
      }
    }
    if (t >= 26.2 && t < 27.58) {
      const lAge = t - 26.2;
      const lFade = 1 - smoothstep(0.78, 1.38, lAge);
      const tickStep = Math.floor(lAge * 18);
      const boltCount = this.isMobileDevice ? 20 : 28;
      for (let i = 0; i < boltCount && arcIdx < MAX_ARCS; i++) {
        const h1 = Math.abs(Math.sin(i * 12.9898 + tickStep * 78.233) * 43758.5453) % 1;
        const h2 = Math.abs(Math.sin(i * 93.989 + tickStep * 41.13) * 24634.6345) % 1;
        const h3 = Math.abs(Math.sin(i * 47.123 + tickStep * 19.37) * 19432.2719) % 1;
        const h4 = Math.abs(Math.sin(i * 67.531 + tickStep * 53.71) * 31947.8123) % 1;
        const ang = (i / boltCount) * Math.PI * 2 + (h1 - 0.5) * 0.65;

        let x1 = 0;
        let z1 = 0;
        let x2 = 0;
        let z2 = 0;
        let yStart = 1.25;
        let yEnd = 1.0;
        let width = 1.0;

        if (i % 3 === 0) {
          // Sky-to-ground lightning rain bolts hitting varied spots across the arena
          const strikeDist = 3.5 + h2 * 26.0;
          x2 = Math.cos(ang) * strikeDist;
          z2 = Math.sin(ang) * strikeDist;
          x1 = x2 + (h3 - 0.5) * 5.2;
          z1 = z2 + (h4 - 0.5) * 5.2;
          yStart = 9.5 + h3 * 7.5;
          yEnd = 0.12 + h4 * 1.25;
          width = (0.55 + h2 * 2.15) * lFade;
        } else if (i % 3 === 1) {
          // Omnidirectional 360° radial & upward diagonal bolts bursting from the Tesseract at varied distances & sizes
          const reach = (4.2 + h2 * 25.0) * (0.68 + 0.32 * lFade);
          const startR = 0.72;
          x1 = Math.cos(ang) * startR;
          z1 = Math.sin(ang) * startR;
          x2 = Math.cos(ang) * reach;
          z2 = Math.sin(ang) * reach;
          yStart = 1.26 + (h3 - 0.5) * 0.5;
          yEnd = 0.28 + h3 * 8.4;
          width = (0.45 + h4 * 2.35) * lFade;
        } else {
          // Mid-air chaotic cross-bolts across varied distances and sizes
          const dist1 = 3.0 + h1 * 18.0;
          const dist2 = dist1 + 3.5 + h2 * 11.0;
          const ang2 = ang + (h3 - 0.5) * 1.15;
          x1 = Math.cos(ang) * dist1;
          z1 = Math.sin(ang) * dist1;
          x2 = Math.cos(ang2) * dist2;
          z2 = Math.sin(ang2) * dist2;
          yStart = 1.2 + h3 * 7.5;
          yEnd = 0.35 + h4 * 6.5;
          width = (0.5 + h2 * 1.9) * lFade;
        }

        this.setBeamTransform(this.arcPool, arcIdx, x1, z1, x2, z2, width, yStart, yEnd);
        _color.setRGB(h1, i % 3 === 0 ? 0.45 : 0.85, 1.0);
        this.arcPool.setColorAt(arcIdx++, _color);
      }
      if (lFade > 0.08 && flareIdx < MAX_FLARES) {
        _pos.set(0, 1.32, 0);
        _quat.identity();
        _scale.setScalar(4.8 * lFade);
        _mat4.compose(_pos, _quat, _scale);
        this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
        _color.setRGB(0.85, 0.98, 1.0);
        this.beamFlarePool.setColorAt(flareIdx++, _color);
      }
    }

    this.arcPool.count = arcIdx;
    this.arcPool.instanceMatrix.needsUpdate = true;
    if (this.arcPool.instanceColor) this.arcPool.instanceColor.needsUpdate = true;

    if (t >= 10.35 && t < 17.95) {
      for (let i = 0; i < INTRO_SLASH_EVENTS.length && whipIdx < MAX_WHIPS; i++) {
        const ev = INTRO_SLASH_EVENTS[i];
        if (t < ev.startSec || t > ev.startSec + ev.duration) continue;
        const prog = (t - ev.startSec) / ev.duration;
        const cosA = Math.cos(ev.angle);
        const sinA = Math.sin(ev.angle);
        const sx = px + ev.dodgeX * 0.4;
        const sz = pz + ev.dodgeZ * 0.4;
        _pos.set(sx + cosA * ev.length * 0.5, 1.12, sz + sinA * ev.length * 0.5);
        _euler.set(0, Math.atan2(cosA, sinA), 0);
        _quat.setFromEuler(_euler);
        _scale.set(4.8, 1, ev.length);
        _mat4.compose(_pos, _quat, _scale);
        this.whipPool.setMatrixAt(whipIdx, _mat4);
        _color.setRGB(prog, i % 2 === 0 ? 1.0 : 0.0, 0.0);
        this.whipPool.setColorAt(whipIdx++, _color);

        if (flareIdx < MAX_FLARES) {
          _pos.set(ev.enemyHitX, 1.18, ev.enemyHitZ);
          _quat.identity();
          _scale.setScalar((ev.hasImpactFlash ? 3.8 : 2.4) * Math.sin(prog * Math.PI));
          _mat4.compose(_pos, _quat, _scale);
          this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
          _color.setRGB(1.0, 0.96, 1.0);
          this.beamFlarePool.setColorAt(flareIdx++, _color);
        }
      }
    }
    this.whipPool.count = whipIdx;
    this.whipPool.instanceMatrix.needsUpdate = true;
    if (this.whipPool.instanceColor) this.whipPool.instanceColor.needsUpdate = true;
    this.beamFlarePool.count = flareIdx;
    this.beamFlarePool.instanceMatrix.needsUpdate = true;
    if (this.beamFlarePool.instanceColor) this.beamFlarePool.instanceColor.needsUpdate = true;

    // -------------------------------------------------------------------------
    // 5. Shards: 3D Geometric Fracture Burst (08.45–11.6s), Severed Enemy Halves (10.5–16s), Fallen Debris (20–25s)
    // -------------------------------------------------------------------------
    const addShard = (
      shape: ShardShape,
      sx: number,
      sy: number,
      sz: number,
      rx: number,
      ry: number,
      rz: number,
      wx: number,
      wy: number,
      wz: number,
      col: THREE.Color
    ) => {
      const idx = shardCounts[shape];
      if (idx >= MAX_SHARDS_PER_SHAPE) return;
      const pool = this.shardPools[shape];
      _pos.set(sx, sy, sz);
      _euler.set(rx, ry, rz);
      _quat.setFromEuler(_euler);
      _scale.set(wx, wy, wz);
      _mat4.compose(_pos, _quat, _scale);
      pool.main.setMatrixAt(idx, _mat4);
      pool.outline.setMatrixAt(idx, _mat4);
      pool.main.setColorAt(idx, col);
      shardCounts[shape] = idx + 1;
    };

    // 08.45–11.65s: 3D triangles (wedge), rhombi/diamonds (prism), and cubes erupting from the 3 collapsing 4D shapes
    if (t >= 8.45 && t < 11.65) {
      const sAge = t - 8.45;
      const sFade = 1 - smoothstep(2.1, 3.15, sAge);
      if (sFade > 0.02) {
        const shapes: ShardShape[] = ['wedge', 'prism', 'cube'];
        for (let i = 0; i < 36; i++) {
          const origin = _introFormOrigins[i % 3];
          const ang = (i / 36) * Math.PI * 2 + Math.sin(i * 3.1) * 0.45;
          const speed = 3.8 + (i % 7) * 1.35;
          const d = sAge * speed;
          const yLift = Math.sin(i * 2.3) * 2.6 + sAge * ((i % 3) - 1) * 1.45;
          const sz = (0.34 + (i % 4) * 0.14) * sFade;
          const sh = shapes[i % 3];
          _color.setHex(i % 5 === 0 ? 0xe11d48 : i % 2 === 0 ? 0xe2e8f0 : 0x94a3b8);
          addShard(
            sh,
            origin.x + Math.cos(ang) * d,
            origin.y + yLift,
            origin.z + Math.sin(ang) * d,
            t * (1.8 + (i % 3)),
            t * 2.1 + i,
            i,
            sz,
            sz,
            sz,
            _color
          );
        }
      }
    }

    // 10.5–18.0s: Cleanly sliced halves flying apart on both sides of the blade cut
    if (t >= 10.5 && t < 18.05) {
      for (let i = 0; i < INTRO_SLASH_EVENTS.length; i++) {
        const ev = INTRO_SLASH_EVENTS[i];
        const age = t - ev.startSec;
        if (age <= 0 || age > 1.8) continue;
        const fade = 1 - smoothstep(1.1, 1.8, age);
        const perpX = -Math.sin(ev.angle);
        const perpZ = Math.cos(ev.angle);
        const fwdX = Math.cos(ev.angle);
        const fwdZ = Math.sin(ev.angle);
        const halfShape: ShardShape =
          ev.kind === 'cube_heavy' ? 'cube' : ev.kind === 'octa_drone' ? 'prism' : 'wedge';
        for (const side of [-1, 1]) {
          const hx = ev.enemyHitX + (perpX * side * 3.2 + fwdX * 1.8) * age;
          const hz = ev.enemyHitZ + (perpZ * side * 3.2 + fwdZ * 1.8) * age;
          const hy = Math.max(0.3, 1.2 + side * 0.35 * age - 0.8 * age * age);
          const sc = 0.72 * fade;
          _color.copy(SHARD_DARK).lerp(TOON_SLATE, 0.55);
          addShard(
            halfShape,
            hx,
            hy,
            hz,
            age * 5.2 * side,
            age * 3.8,
            side * 0.9,
            sc,
            sc * 0.55,
            sc * 1.1,
            _color
          );
        }
      }
    }

    // 19.1–26.3s: Broken edge shards resting on the floor around the shattered/reanimating Tesseract
    if (t >= 19.1 && t < 26.3) {
      const debrisFade = 1 - smoothstep(25.1, 26.3, t);
      for (let i = 0; i < 11; i++) {
        const ang = (i / 11) * Math.PI * 2 + 0.35;
        const rad = 1.45 + (i % 3) * 0.7;
        const sz = (0.3 + (i % 2) * 0.13) * debrisFade;
        addShard(
          i % 2 === 0 ? 'slab' : 'wedge',
          Math.cos(ang) * rad,
          0.14,
          Math.sin(ang) * rad,
          0.1,
          ang,
          0.25,
          sz * 1.4,
          sz * 0.45,
          sz * 0.55,
          SHARD_DARK
        );
      }
    }

    // -------------------------------------------------------------------------
    // 6. Enemy Swarm, Burial Pile & Explosion Disintegration (09.8–20s)
    // -------------------------------------------------------------------------
    const addEnemy = (
      kind: StandardEnemyKind,
      ex: number,
      ey: number,
      ez: number,
      scale: number,
      rotY: number,
      col: THREE.Color,
      fracture = 0,
      glitch = 0
    ) => {
      const idx = enemyCounts[kind];
      if (idx >= MAX_ENEMY_PER_TYPE) return;
      const pool = this.enemyPools[kind];
      _pos.set(ex, ey, ez);
      _euler.set(0.15, rotY, 0);
      _quat.setFromEuler(_euler);
      _scale.setScalar(Math.max(0.01, scale));
      _mat4.compose(_pos, _quat, _scale);
      pool.main.setMatrixAt(idx, _mat4);
      pool.outline.setMatrixAt(idx, _mat4);
      pool.main.setColorAt(idx, col);
      this.enemyFractureAttrs[kind].setX(idx, fracture);
      this.enemyGlitchAttrs[kind].setX(idx, glitch);
      enemyCounts[kind] = idx + 1;
    };

    // Choreographed attackers before being sliced (including desperate outnumbered waves up to 17.85s)
    if (t >= 9.75 && t < 17.85) {
      _color.copy(TOON_ELITE).lerp(TOON_SLATE, 0.58);
      for (let i = 0; i < INTRO_SLASH_EVENTS.length; i++) {
        const ev = INTRO_SLASH_EVENTS[i];
        if (t >= ev.enemySpawnSec && t < ev.startSec) {
          const p = (t - ev.enemySpawnSec) / Math.max(0.1, ev.startSec - ev.enemySpawnSec);
          const ex = lerp(ev.enemyStartX, ev.enemyHitX, p);
          const ez = lerp(ev.enemyStartZ, ev.enemyHitZ, p);
          addEnemy(
            ev.kind,
            ex,
            1.18,
            ez,
            1.05,
            Math.atan2(-ex, -ez),
            _color,
            0,
            0
          );
        }
      }
    }

    // Background wave -> converging horde -> pile burial -> blast outward & clear cleanly behind white flash (11.7 -> 19.15s)
    if (t >= 11.7 && t < 19.15) {
      const hordeCount = this.isMobileDevice ? 36 : 46;
      const kinds: StandardEnemyKind[] = ['tetra_dart', 'octa_drone', 'cube_heavy', 'spike_star'];
      const blastT = Math.max(0, t - 18.0);
      const contractT = t >= 17.45 && t < 18.0 ? smoothstep(17.45, 18.0, t) : 0;

      for (let i = 0; i < hordeCount; i++) {
        const spawnT = 11.7 + (i % 12) * 0.22;
        if (t < spawnT) continue;
        const kind = kinds[i % kinds.length];
        const baseAng = (i / hordeCount) * Math.PI * 2 + Math.sin(i * 4.3) * 0.22;
        const approachProg = smoothstep(spawnT, 16.45 + (i % 5) * 0.08, Math.min(t, 17.45));
        const innerClusterR = 0.25 + (i % 7) * 0.28;
        let dist = lerp(22.0 + (i % 6) * 2.2, innerClusterR, approachProg);
        let yHeight = lerp(1.2, 0.75 + (i % 5) * 0.46, approachProg);

        if (contractT > 0) {
          dist = lerp(dist, 0.15 + (i % 4) * 0.12, contractT);
          yHeight = lerp(yHeight, 1.15, contractT);
        }
        if (blastT > 0) {
          dist += blastT * (18.5 + (i % 5) * 4.2);
          yHeight += blastT * ((i % 3) - 0.5) * 3.5;
        }

        const dissolveOut = blastT > 0 ? smoothstep(0.15, 1.65, blastT) : 0;
        const sc = (0.78 + (i % 3) * 0.18) * (1 - dissolveOut);
        if (sc <= 0.03) continue;

        const isFlashing = lastStandFlash > 0.35;
        if (isFlashing) {
          _color.copy(TOON_FLASH);
        } else {
          _color.copy(TOON_ELITE).lerp(TOON_SLATE, 0.56);
          if (blastT > 0) {
            _color.lerp(TOON_FLASH, smoothstep(0.0, 0.4, blastT));
          }
        }
        addEnemy(
          kind,
          Math.cos(baseAng) * dist,
          Math.max(0.4, yHeight),
          Math.sin(baseAng) * dist,
          sc,
          baseAng + Math.PI + t * 0.8,
          _color,
          blastT > 0 ? clamp01(blastT * 1.4) : 0,
          0
        );
      }
    }

    // 27.6–29.4s fallback visuals (used during Settings Replay; First Launch transitions straight to live engine at 27.6s)
    if (t >= 27.6) {
      const tinyFade = smoothstep(27.6, 28.3, t);
      for (let i = 0; i < 4; i++) {
        const ang = i * Math.PI * 0.5 + 0.6;
        const dist = lerp(23.0, 17.5, smoothstep(27.6, 29.4, t));
        addEnemy(
          'tetra_dart',
          Math.cos(ang) * dist,
          1.15,
          Math.sin(ang) * dist,
          0.92 * tinyFade,
          ang + Math.PI,
          TOON_SLATE,
          0,
          0
        );
      }
    }

    // -------------------------------------------------------------------------
    // 7. 3D Rupture Shockwave (8.45–9.55s) + 3D Core Explosion Shockwave (18–20s)
    // -------------------------------------------------------------------------
    let ringIdx = 0;
    let sphereIdx = 0;
    let postPulse = 0;

    // 3D Spatial Reality Rupture dome + crisp radial shock ring (replaces 2D glass overlay)
    if (t >= 8.45 && t < 9.55) {
      const rAge = t - 8.45;
      const rRad = 2.0 + rAge * 21.0;
      const rFade = 1 - smoothstep(0.25, 1.05, rAge);
      if (rFade > 0.02) {
        _pos.set(0, 0.9, 0);
        _quat.identity();
        _scale.set(rRad, 1, rRad);
        _mat4.compose(_pos, _quat, _scale);
        this.ringPool.setMatrixAt(ringIdx, _mat4);
        _color.setRGB(0.22, 0.95, rFade * 0.9);
        this.ringPool.setColorAt(ringIdx++, _color);

        _pos.set(0, 1.05, 0);
        _scale.setScalar(rRad * 0.42);
        _mat4.compose(_pos, _quat, _scale);
        this.sphereWavePool.setMatrixAt(sphereIdx, _mat4);
        _color.setRGB(0.35, 0.88, rFade * 0.72);
        this.sphereWavePool.setColorAt(sphereIdx++, _color);

        postPulse = Math.max(postPulse, rFade * 1.45);
      }
    }

    if (t >= 18.0 && t < 18.7) {
      const wAge = t - 18.0;
      const waveR = wAge * 19.5;
      const waveFade = 1 - smoothstep(0.25, 0.68, wAge);
      if (waveFade > 0.01) {
        this.introShockSphereMesh.visible = true;
        this.introShockSphereMesh.position.set(0, 1.2, 0);
        this.introShockSphereMesh.scale.setScalar(Math.max(0.2, waveR * 0.75));
        this.introShockSphereMat.opacity = waveFade * 0.82;

        this.introShockOuterMesh.visible = true;
        this.introShockOuterMesh.position.set(0, 1.2, 0);
        this.introShockOuterMesh.scale.setScalar(Math.max(0.2, waveR * 0.82));
        this.introShockOuterMesh.rotation.set(t * 0.9, t * 1.2, 0);
        this.introShockOuterMat.color.setHSL((t * 1.4) % 1, 0.85, 0.72);
        this.introShockOuterMat.opacity = waveFade * 0.48;

        _pos.set(0, 0.9, 0);
        _quat.identity();
        _scale.set(waveR, 1, waveR);
        _mat4.compose(_pos, _quat, _scale);
        this.ringPool.setMatrixAt(ringIdx, _mat4);
        _color.setRGB(0.2, 1.0 - wAge * 0.35, waveFade);
        this.ringPool.setColorAt(ringIdx++, _color);

        postPulse = waveFade * 2.2;
      }
    }

    // 26.2–27.25s: Electric radial shockwave accompanying the awakening lightning storm
    if (t >= 26.2 && t < 27.25) {
      const eAge = t - 26.2;
      const eRad = 1.6 + eAge * 26.0;
      const eFade = 1 - smoothstep(0.22, 1.02, eAge);
      if (eFade > 0.02) {
        _pos.set(0, 0.9, 0);
        _quat.identity();
        _scale.set(eRad, 1, eRad);
        _mat4.compose(_pos, _quat, _scale);
        this.ringPool.setMatrixAt(ringIdx, _mat4);
        _color.setRGB(0.28, 0.96, eFade);
        this.ringPool.setColorAt(ringIdx++, _color);

        postPulse = Math.max(postPulse, eFade * 1.75);
      }
    }

    this.ringPool.count = ringIdx;
    this.ringPool.instanceMatrix.needsUpdate = true;
    if (this.ringPool.instanceColor) this.ringPool.instanceColor.needsUpdate = true;
    this.sphereWavePool.count = sphereIdx;
    this.sphereWavePool.instanceMatrix.needsUpdate = true;
    if (this.sphereWavePool.instanceColor) this.sphereWavePool.instanceColor.needsUpdate = true;

    // Sync enemy & shard pools
    (Object.keys(this.enemyPools) as StandardEnemyKind[]).forEach((k) => {
      const cnt = enemyCounts[k];
      this.syncPoolCounts(this.enemyPools[k], cnt, true);
      if (cnt > 0) {
        this.enemyFractureAttrs[k].needsUpdate = true;
        this.enemyGlitchAttrs[k].needsUpdate = true;
      }
    });
    (Object.keys(this.shardPools) as ShardShape[]).forEach((s) => {
      this.syncPoolCounts(this.shardPools[s], shardCounts[s], true);
    });

    if (t >= 6.6 && t < 7.2) postPulse = Math.max(postPulse, 0.8);
    if (lastStandFlash > 0.05) postPulse = Math.max(postPulse, lastStandFlash * 0.95);

    const detonateScreenFlash = clamp01(lastStandFlash * 0.45 + explosionWhiteFlash);
    const introGrain = 0.028 * (1 - smoothstep(27.3, 28.5, t));
    this.presentFrame(t, postPulse, 0, detonateScreenFlash, introGrain);
  }

  renderGame(engine: MonolithEngine, dt: number): void {
    if (this.contextLost || this.destroyed) return;
    if (this.qualityConfig.minRenderIntervalMs > 0 && dt > 0 && engine.deathPhase === 'none') {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowMs - this.lastGpuRenderMs < this.qualityConfig.minRenderIntervalMs) {
        return;
      }
      this.lastGpuRenderMs = nowMs;
    }
    this.advanceQualitySmoothing(dt, engine.config.arenaId);
    this.floorMesh.visible = true;
    this.fogOverlayMesh.visible = this.smoothFogQualityFactor > 0.015;
    this.introHyperEdgeInst.count = 0;
    this.introShockSphereMesh.visible = false;
    this.introShockOuterMesh.visible = false;
    this.floorHoleUniforms.uGlitchIntensity.value =
      engine.deathPhase === 'none' ? engine.getOverflowIntensity() : 0;
    this.applyBiome(engine.config.biome, engine.config.arenaId);
    this.applyEnergyColor(
      engine.config.energyColorId,
      engine.config.tesseractColorId,
      engine.config.enchantColorId,
      engine.config.enchantEnabled
    );
    const deathZoom =
      engine.deathPhase === 'freeze'
        ? 1 - Math.min(1, engine.deathTimer / 0.55) * 0.08
        : engine.deathPhase === 'spasm'
          ? 0.92 - Math.min(1, (engine.deathTimer - 0.55) / 0.8) * 0.06
          : 1.0;
    this.updateFrustum(engine.frustumHalfH * deathZoom);

    // Smooth atmospheric fog gradient fade-in as the run begins
    if (dt > 0 && this.fogBlend < 1) {
      this.fogBlend = Math.min(1, this.fogBlend + dt * 0.62);
    }
    this.applyFogBlend(this.fogBlend);

    // Keep VFX shader time advancing smoothly during the 0 HP Tesseract death cinematic!
    const vfxTime = engine.elapsedSec + (engine.deathPhase !== 'none' ? engine.deathTimer : 0);

    this.fractureTimeUniform.value = vfxTime;
    this.beamShaderMat.uniforms.uTime.value = vfxTime;
    this.lanceTrailMat.uniforms.uTime.value = vfxTime;
    this.scytheGhostMat.uniforms.uTime.value = vfxTime;
    this.scytheSlashMat.uniforms.uTime.value = vfxTime;
    this.whipSlashMat.uniforms.uTime.value = vfxTime;
    this.whipScarGroundMat.uniforms.uTime.value = vfxTime;
    this.whipScarLightMat.uniforms.uTime.value = vfxTime;
    this.pendulumBreachGroundMat.uniforms.uTime.value = vfxTime;
    this.pendulumBreachSlashMat.uniforms.uTime.value = vfxTime;
    this.trailTileMat.uniforms.uTime.value = vfxTime;
    this.trailHeatMat.uniforms.uTime.value = vfxTime;
    this.monolithCrackMat.uniforms.uTime.value = vfxTime;
    this.enemyOrbShaderMat.uniforms.uTime.value = vfxTime;
    this.luminousOrbMat.uniforms.uTime.value = vfxTime;
    this.vortexRingMat.uniforms.uTime.value = vfxTime;
    this.ringShaderMat.uniforms.uTime.value = vfxTime;
    this.sphereWaveShaderMat.uniforms.uTime.value = vfxTime;
    this.arcShaderMat.uniforms.uTime.value = vfxTime;
    this.telegraphShaderMat.uniforms.uTime.value = vfxTime;
    this.slamTelegraphMat.uniforms.uTime.value = vfxTime;
    this.flareShaderMat.uniforms.uTime.value = vfxTime;
    this.guillotineFrameMat.uniforms.uTime.value = vfxTime;
    this.resonanceHaloMat.uniforms.uTime.value = vfxTime;
    this.minkowskiOuterMat.uniforms.uTime.value = vfxTime;
    weaponChromaticUniforms.uTime.value = vfxTime;
    this.constellationStarPool.count = 0;
    this.syncPoolCounts(this.lockedSpherePool, 0);
    this.syncPoolCounts(this.weaponPlinthPool, 0);
    this.syncPoolCounts(this.weaponPylonSpirePool, 0);
    this.syncInstancedMesh(this.weaponPylonHaloPool, 0);
    this.syncPoolCounts(this.weaponCrystalPool, 0);

    const camAlpha = 1 - Math.exp(-10 * dt);
    this.camX += (engine.playerX - this.camX) * camAlpha;
    this.camZ += (engine.playerZ - this.camZ) * camAlpha;

    const shake = this.screenShakeEnabled && engine.screenShake > 0.05 ? (Math.random() - 0.5) * engine.screenShake * 0.14 : 0;
    const shakeZ = this.screenShakeEnabled && engine.screenShake > 0.05 ? (Math.random() - 0.5) * engine.screenShake * 0.14 : 0;

    this.camera.position.set(this.camX + 42 + shake, 38, this.camZ + 42 + shakeZ);
    this.camera.lookAt(this.camX + shake * 0.4, 0, this.camZ + shakeZ * 0.4);

    this.keyLight.position.set(this.camX + 22, 38, this.camZ + 16);
    this.keyLight.target.position.set(this.camX, 0, this.camZ);
    this.abyssLight.position.set(engine.playerX, 6.8, engine.playerZ);

    // Populate optimized 16-source analytic dynamic light pool in Abyss (works identically across ultra_low -> high!)
    if (engine.config.arenaId === 'abyss') {
      abyssLightUniforms.uAbyssMode.value = 1.0;
      let lIdx = 0;
      const lights = abyssLightUniforms.uAbyssLights.value;
      const lCols = abyssLightUniforms.uAbyssLightColors.value;

      // 1. Local Player luminous halo
      const pPal = getEnergyColorDef(engine.config.energyColorId).palette;
      _abyssColTmp.setHex(pPal.primaryHex).lerp(_introWhiteCol, 0.42);
      lights[lIdx].set(engine.playerX, engine.playerZ, 13.8, 1.28);
      lCols[lIdx].set(_abyssColTmp.r, _abyssColTmp.g, _abyssColTmp.b);
      lIdx++;

      // 2. Co-op Remote Players
      const coopRemotes = engine.getRemotePlayers();
      for (let r = 0; r < coopRemotes.length && lIdx < 6; r++) {
        const rp = coopRemotes[r];
        if (!rp.connected || rp.status === 'ghost') continue;
        const rPal = getEnergyColorDef(rp.energyColorId).palette;
        _abyssColTmp.setHex(rPal.primaryHex).lerp(_introWhiteCol, 0.35);
        lights[lIdx].set(rp.renderX, rp.renderZ, 11.5, 1.05);
        lCols[lIdx].set(_abyssColTmp.r, _abyssColTmp.g, _abyssColTmp.b);
        lIdx++;
      }

      // 3. Active Lasers & Beams (bright light streaks)
      for (let bIdx = 0; bIdx < engine.beams.length && lIdx < 11; bIdx++) {
        const bm = engine.beams[bIdx];
        const mx = (bm.x1 + bm.x2) * 0.5;
        const mz = (bm.z1 + bm.z2) * 0.5;
        if (!this.isWorldVisible(mx, mz, 14, 4)) continue;
        const isEnemy = bm.kind === 'enemy_laser';
        _abyssColTmp.setHex(isEnemy ? 0xff2b55 : bm.visualColorHex ?? pPal.glowHex).lerp(_introWhiteCol, 0.3);
        const fade = Math.max(0.25, bm.life / Math.max(0.05, bm.maxLife));
        lights[lIdx].set(mx, mz, isEnemy ? 11.5 : 10.2, 1.15 * fade);
        lCols[lIdx].set(_abyssColTmp.r, _abyssColTmp.g, _abyssColTmp.b);
        lIdx++;
      }

      // 4. Active Projectiles (player shots + crimson enemy orbs)
      const projStep = Math.max(1, Math.floor(engine.projectiles.length / Math.max(1, MAX_ABYSS_LIGHTS - lIdx)));
      for (let pIdx = 0; pIdx < engine.projectiles.length && lIdx < MAX_ABYSS_LIGHTS; pIdx += projStep) {
        const pr = engine.projectiles[pIdx];
        if (pr.kind === 'mortar_shell' && pr.y > 14) continue;
        if (!this.isWorldVisible(pr.x, pr.z, 10, 4)) continue;
        const isOrb = pr.kind === 'enemy_orb';
        _abyssColTmp.setHex(isOrb ? 0xff3055 : pr.visualColorHex ?? pPal.primaryHex).lerp(_introWhiteCol, isOrb ? 0.15 : 0.36);
        lights[lIdx].set(pr.x, pr.z, isOrb ? 7.8 : 8.6, isOrb ? 0.96 : 0.92);
        lCols[lIdx].set(_abyssColTmp.r, _abyssColTmp.g, _abyssColTmp.b);
        lIdx++;
      }
      abyssLightUniforms.uAbyssLightCount.value = lIdx;
    } else {
      abyssLightUniforms.uAbyssMode.value = 0.0;
      abyssLightUniforms.uAbyssLightCount.value = 0;
    }

    this.floorMesh.position.set(this.camX, 0, this.camZ);
    const tileWorldSize = 240 / 14;
    this.floorTex.offset.set(this.camX / tileWorldSize, -this.camZ / tileWorldSize);
    this.floorHoleUniforms.uHolesEnabled.value =
      engine.config.arenaId === 'colossal_island' ? 1 : 0;
    this.floorHoleUniforms.uHoleTime.value = engine.elapsedSec;
    if (engine.config.arenaId === 'colossal_island') {
      const hOff = getColossalHoleSeedOffset(engine.arenaSeed);
      this.floorHoleUniforms.uHoleOffset.value.set(hOff.ox, hOff.oz);
    }
    this.fogOverlayMesh.position.set(this.camX, 3.8, this.camZ);
    this.fogOverlayMat.uniforms.uTime.value = engine.elapsedSec;
    this.fogOverlayMat.uniforms.uCamOffset.value.set(this.camX, this.camZ);
    this.applyAtmosphericEventVisuals(engine);

    this.updateArchitecturalPlinths(
      this.camX,
      this.camZ,
      engine.config.arenaId,
      engine.arenaSeed,
      true
    );

    const hpLossRatio = 1 - Math.max(0, engine.hp) / Math.max(1, engine.maxHp);
    const spasmIntensity =
      engine.deathPhase === 'spasm'
        ? Math.min(1, Math.max(0.15, (engine.deathTimer - 0.6) / 0.8))
        : 0;
    const enableColumnXray = engine.config.arenaId === 'columns_zone';
    const localCoopStatus = engine.getLocalCoopStatus();
    const isLocalGhost = localCoopStatus === 'ghost';
    const shieldReady =
      ((engine.passiveRanks.passive_thorns ?? 0) > 0 && engine.shieldCooldown <= 0) ||
      engine.coopLevelUpShield;

    const tesseractVisible = engine.deathPhase !== 'flash' && engine.deathPhase !== 'done';
    this.tesseractGroup.visible = tesseractVisible;
    if (tesseractVisible) {
      this.updateHollowTesseract(
        engine.playerX,
        engine.playerZ,
        engine.elapsedSec + this.runTimeOffset + (engine.deathPhase !== 'none' ? engine.deathTimer : 0),
        engine.playerHeading,
        engine.getFormTier(),
        engine.invulnTimer > 0.14 && engine.deathPhase === 'none' && !isLocalGhost && !engine.coopLevelUpShield,
        engine.playerScale,
        engine.config.tesseractColorId,
        engine.config.tesseractMaterialId,
        engine.config.energyColorId,
        enableColumnXray,
        hpLossRatio,
        spasmIntensity,
        dt,
        engine.config.enchantEnabled,
        engine.config.enchantColorId,
        shieldReady,
        engine.shieldHitTimer,
        engine.shieldReloadFlashTimer,
        isLocalGhost
      );
    }

    // Deactivate 2D floor hex ring in favor of the 3D Aegis outer hypercube shell
    this.shieldRingMesh.visible = false;

    let shadowIdx = 0;

    const counts = this._enemyCounts;
    for (let k = 0; k < STANDARD_ENEMY_KINDS.length; k++) {
      counts[STANDARD_ENEMY_KINDS[k]] = 0;
    }
    for (let c = 0; c < CHIMERA_CROWN_KINDS.length; c++) {
      this.chimeraCrownCounts[CHIMERA_CROWN_KINDS[c]] = 0;
    }
    for (let r = 0; r < this.bossRigPool.length; r++) {
      this.bossRigPool[r].assignedId = -1;
      this.bossRigPool[r].group.visible = false;
    }

    let activeBossVisible = false;

    let invulnBossCount = 0;
    for (let i = 0; i < engine.enemies.length; i++) {
      const e = engine.enemies[i];
      const spawnScale = Math.min(1, e.spawnAnim / 0.3);

      if (e.isBoss || isBossKind(e.kind)) {
        const bKind = e.kind as BossKind;
        const rig = this.acquireBossRig(bKind, e.id);
        const isInvuln = !!(e.invulnTimer && e.invulnTimer > 0);
        const invulnPulse = isInvuln ? 1 + Math.sin(vfxTime * 20) * 0.028 : 1;
        const bossScale = spawnScale * (e.scaleMult ?? 1) * invulnPulse;
        const jumpY = e.jumpHeight ?? 0;
        const jumpShadowScale = Math.max(0.42, 1 - jumpY * 0.08);
        if (!activeBossVisible) {
          this.bossFractureUniform.value = Math.max(0, Math.min(1, 1 - e.hp / Math.max(1, e.maxHp)));
          this.bossGlitchUniform.value = e.modifier === 'glitch' ? 1 : 0;
        }
        activeBossVisible = true;
        rig.group.visible = true;
        rig.group.rotation.y = 0;
        const bossY = rig.baseY + jumpY + Math.sin(engine.elapsedSec * 1.9 + e.id * 0.7) * 0.16;
        rig.group.position.set(e.x, bossY, e.z);
        rig.group.scale.setScalar(bossScale);
        this.animateBossRig(rig, engine.elapsedSec, (e.id % 17) * 0.37);

        if (isInvuln && invulnBossCount < this._invulnBosses.length) {
          const slot = this._invulnBosses[invulnBossCount++];
          slot.x = e.x;
          slot.y = Math.max(0.25, jumpY * 0.85);
          slot.z = e.z;
          slot.r = Math.max(2.6, e.radius * 1.65);
        }

        if (shadowIdx < MAX_SHADOWS) {
          _pos.set(e.x, 0.02, e.z);
          _quat.identity();
          _scale.set(
            rig.shadowSize * bossScale * jumpShadowScale,
            1,
            rig.shadowSize * bossScale * jumpShadowScale
          );
          _mat4.compose(_pos, _quat, _scale);
          this.shadowPool.setMatrixAt(shadowIdx++, _mat4);
        }
        continue;
      }

      if (!this.isWorldVisible(e.x, e.z, e.radius * 1.45 * spawnScale + 0.5, e.radius * 3.5)) {
        continue;
      }

      const stdKind = e.kind as StandardEnemyKind;
      const pool = this.enemyPools[stdKind];
      const idx = counts[stdKind];
      if (idx >= MAX_ENEMY_PER_TYPE) continue;
      counts[stdKind] = idx + 1;

      const cSpec = e.chimeraSpec;
      const s = e.radius * 1.25 * spawnScale;
      const yMult = cSpec ? cSpec.sy : 1;
      const yBob =
        (stdKind === 'obelisk_colossus'
          ? 1.62 * s + Math.sin(engine.elapsedSec * 1.8 + e.id) * 0.08
          : stdKind === 'prism_turret' || stdKind === 'chrono_sentinel'
            ? 1.18 * s + Math.sin(engine.elapsedSec * 2.2 + e.id) * 0.08
            : stdKind === 'torus_weaver'
              ? 1.22 * s + Math.sin(engine.elapsedSec * 3.4 + e.id) * 0.14
              : 1.04 * s + Math.sin(engine.elapsedSec * 2.8 + e.id) * 0.1) *
        (cSpec ? 0.55 + 0.45 * yMult : 1);

      _pos.set(e.x, yBob, e.z);
      if (stdKind === 'obelisk_colossus' || stdKind === 'prism_turret' || stdKind === 'chrono_sentinel') {
        _euler.set(0, e.rotY, 0);
      } else if (stdKind === 'torus_weaver') {
        _euler.set(e.rotX * 1.6, e.rotY * 1.3, e.rotZ * 0.9);
      } else {
        _euler.set(e.rotX, e.rotY, e.rotZ);
      }
      _quat.setFromEuler(_euler);
      if (cSpec) {
        if (cSpec.isOverflowAnomaly) {
          const glitchStep = Math.floor(engine.elapsedSec * 9.0 + e.id * 1.7);
          const jitterX = 1 + (((glitchStep * 13) % 7) - 3) * 0.045;
          const jitterY = 1 + (((glitchStep * 17) % 7) - 3) * 0.045;
          _scale.set(s * cSpec.sx * jitterX, s * cSpec.sy * jitterY, s * cSpec.sz);
        } else {
          _scale.set(s * cSpec.sx, s * cSpec.sy, s * cSpec.sz);
        }
      } else {
        _scale.setScalar(s);
      }
      _mat4.compose(_pos, _quat, _scale);
      pool.main.setMatrixAt(idx, _mat4);
      if (this.smoothEnemyOutlineFactor > 0.02) {
        if (this.smoothEnemyOutlineFactor < 0.99) {
          const outMul = 0.91 + 0.09 * this.smoothEnemyOutlineFactor;
          _scale.multiplyScalar(outMul);
          _mat4.compose(_pos, _quat, _scale);
        }
        pool.outline.setMatrixAt(idx, _mat4);
      }

      const fractureRatio = Math.max(0, Math.min(1, 1 - e.hp / Math.max(1, e.maxHp)));
      this.enemyFractureAttrs[stdKind].setX(idx, fractureRatio);
      this.enemyGlitchAttrs[stdKind].setX(
        idx,
        e.modifier === 'glitch' || cSpec?.isOverflowAnomaly ? 1 : 0
      );

      if (e.flashTimer > 0) {
        _color.copy(TOON_FLASH);
      } else if (cSpec) {
        _color.setHex(cSpec.tintHex);
      } else if (e.modifier === 'nemesis') {
        _color.setHex(0xe11d48);
      } else if (e.modifier === 'siphon') {
        _color.setHex(0x06b6d4);
      } else if (e.modifier === 'big') {
        _color.setHex(0xf59e0b);
      } else if (e.modifier === 'glitch') {
        _color.copy(TOON_SLATE);
      } else if (e.modifier === 'aegis' && !e.shieldBroken) {
        _color.setHex(0x64748b);
      } else if (e.modifier === 'volatile') {
        _color.setHex(0xf43f5e);
      } else if (e.modifier === 'phase') {
        _color.setHex(0x8b5cf6);
      } else if (e.waveTintHex !== undefined) {
        _color.setHex(e.waveTintHex);
      } else if (e.isElite) {
        _color.copy(TOON_ELITE);
      } else if (stdKind === 'torus_weaver') {
        _color.copy(TOON_TORUS_AMETHYST);
      } else if (stdKind === 'cube_heavy' || stdKind === 'dodeca_guard' || stdKind === 'chrono_sentinel') {
        _color.copy(TOON_CONCRETE);
      } else if (stdKind === 'obelisk_colossus') {
        _color.copy(TOON_GRAPHITE);
      } else {
        _color.copy(TOON_SLATE);
      }
      pool.main.setColorAt(idx, _color);

      // Render secondary composite architectural crown for silent procedural Chimeras
      if (cSpec) {
        const cIdx = this.chimeraCrownCounts[cSpec.crownKind];
        if (cIdx < MAX_CHIMERA_CROWNS) {
          const cPool = this.chimeraCrownPools[cSpec.crownKind];
          _pos.set(e.x, yBob + cSpec.crownYOffset * s * 0.58, e.z);
          _euler.set(
            cSpec.crownKind === 'torus' ? 0.25 : 0,
            engine.elapsedSec * cSpec.spinRate + e.id,
            cSpec.crownKind === 'blades' ? 0.35 : 0
          );
          _quat.setFromEuler(_euler);
          const cs = s * cSpec.crownScale;
          _scale.setScalar(cs);
          _mat4.compose(_pos, _quat, _scale);
          cPool.main.setMatrixAt(cIdx, _mat4);
          if (this.smoothEnemyOutlineFactor > 0.02) {
            if (this.smoothEnemyOutlineFactor < 0.99) {
              _scale.multiplyScalar(0.91 + 0.09 * this.smoothEnemyOutlineFactor);
              _mat4.compose(_pos, _quat, _scale);
            }
            cPool.outline.setMatrixAt(cIdx, _mat4);
          }
          if (e.flashTimer > 0) {
            _color.copy(TOON_FLASH);
          } else {
            _color.setHex(cSpec.tintHex).offsetHSL(0, 0.08, 0.16);
          }
          cPool.main.setColorAt(cIdx, _color);
          this.chimeraCrownCounts[cSpec.crownKind] = cIdx + 1;
        }
      }

      if (
        shadowIdx < MAX_SHADOWS &&
        (this.qualityConfig.minorContactShadows || e.isElite || Boolean(cSpec))
      ) {
        _pos.set(e.x, 0.02, e.z);
        _quat.identity();
        _scale.set(
          e.radius * 2.15 * spawnScale * (cSpec ? cSpec.sx * 0.85 : 1),
          1,
          e.radius * 2.15 * spawnScale * (cSpec ? cSpec.sz * 0.85 : 1)
        );
        _mat4.compose(_pos, _quat, _scale);
        this.shadowPool.setMatrixAt(shadowIdx++, _mat4);
      }
    }

    if (!activeBossVisible) {
      this.bossFractureUniform.value = 0;
      this.bossGlitchUniform.value = 0;
    }

    const drawEnemyOutlines = this.smoothEnemyOutlineFactor > 0.02;
    for (let k = 0; k < STANDARD_ENEMY_KINDS.length; k++) {
      const kind = STANDARD_ENEMY_KINDS[k];
      const cnt = counts[kind];
      const ePool = this.enemyPools[kind];
      this.syncInstancedMesh(ePool.main, cnt, true);
      this.syncInstancedMesh(ePool.outline, drawEnemyOutlines ? cnt : 0, false);
      if (cnt > 0) {
        const fracAttr = this.enemyFractureAttrs[kind];
        fracAttr.clearUpdateRanges();
        fracAttr.addUpdateRange(0, cnt);
        fracAttr.needsUpdate = true;
        const glitchAttr = this.enemyGlitchAttrs[kind];
        glitchAttr.clearUpdateRanges();
        glitchAttr.addUpdateRange(0, cnt);
        glitchAttr.needsUpdate = true;
      }
    }
    for (let c = 0; c < CHIMERA_CROWN_KINDS.length; c++) {
      const ck = CHIMERA_CROWN_KINDS[c];
      const cPool = this.chimeraCrownPools[ck];
      const cCnt = this.chimeraCrownCounts[ck];
      this.syncInstancedMesh(cPool.main, cCnt, true);
      this.syncInstancedMesh(cPool.outline, drawEnemyOutlines ? cCnt : 0, false);
    }

    const orbits = engine.getOrbitVisuals();
    let orbCount = Math.min(MAX_ORBITS, orbits.length);
    for (let i = 0; i < orbCount; i++) {
      const o = orbits[i];
      _pos.set(o.x, Math.max(1.18, 0.58 * o.scale + 0.16), o.z);
      _euler.set(engine.elapsedSec * 2.4, o.angle, engine.elapsedSec * 1.6);
      _quat.setFromEuler(_euler);
      _scale.setScalar(o.scale);
      _mat4.compose(_pos, _quat, _scale);
      this.orbitPool.main.setMatrixAt(i, _mat4);
      this.orbitPool.outline.setMatrixAt(i, _mat4);
    }
    // Also display Co-op allies' continuous orbiting satellites scaled by their synced orbitRank
    const coopForOrbits = engine.getRemotePlayers();
    for (let r = 0; r < coopForOrbits.length && orbCount < MAX_ORBITS; r++) {
      const rp = coopForOrbits[r];
      if (!rp.connected || rp.status === 'ghost' || rp.orbitRank <= 0) continue;
      if (!this.isWorldVisible(rp.renderX, rp.renderZ, 6.5, 3.5)) continue;
      const satCount = Math.min(4, 1 + Math.floor(rp.orbitRank / 3));
      const satR = 2.6 + Math.min(1.4, rp.orbitRank * 0.1);
      const satScale = 0.72 + Math.min(0.42, rp.orbitRank * 0.03);
      for (let s = 0; s < satCount && orbCount < MAX_ORBITS; s++) {
        const ang = engine.elapsedSec * 2.7 + rp.slot * 0.8 + (s / satCount) * Math.PI * 2;
        _pos.set(rp.renderX + Math.cos(ang) * satR, 1.18, rp.renderZ + Math.sin(ang) * satR);
        _euler.set(engine.elapsedSec * 2.4, ang, engine.elapsedSec * 1.6);
        _quat.setFromEuler(_euler);
        _scale.setScalar(satScale);
        _mat4.compose(_pos, _quat, _scale);
        this.orbitPool.main.setMatrixAt(orbCount, _mat4);
        this.orbitPool.outline.setMatrixAt(orbCount, _mat4);
        orbCount++;
      }
    }
    this.syncPoolCounts(this.orbitPool, orbCount);

    const familiars = engine.getFamiliarVisuals();
    const famCount = Math.min(MAX_FAMILIARS, familiars.length);
    for (let i = 0; i < famCount; i++) {
      const f = familiars[i];
      _pos.set(f.x, f.y, f.z);
      _euler.set(0.28, -f.angle + engine.elapsedSec * 2.1, 0);
      _quat.setFromEuler(_euler);
      _scale.setScalar(f.scale);
      _mat4.compose(_pos, _quat, _scale);
      this.familiarPool.main.setMatrixAt(i, _mat4);
      this.familiarPool.outline.setMatrixAt(i, _mat4);
    }
    this.syncPoolCounts(this.familiarPool, famCount);

    // 1. Foucault Pendulum — Chained 3D Diamond Mega-Structure sweeping from off-screen to off-screen with a finer forged chain
    const pendulums = engine.getPendulumVisuals();
    let pendBobIdx = 0;
    let pendChainIdx = 0;
    for (let i = 0; i < pendulums.length; i++) {
      const p = pendulums[i];
      if (pendBobIdx < MAX_PENDULUMS && this.isWorldVisible(p.bobX, p.bobZ, 30.0 + p.bobScale * 3.0, 48.0)) {
        // Vector from diamond center up to the high off-screen anchor so the 3D diamond aligns cleanly with its taut chain
        const toAncX = p.anchorX - p.bobX;
        const toAncY = p.anchorY - p.bobY;
        const toAncZ = p.anchorZ - p.bobZ;
        const totalLen = Math.hypot(toAncX, toAncY, toAncZ) || 1;
        _dir.set(toAncX / totalLen, toAncY / totalLen, toAncZ / totalLen);

        // Orient 3D diamond along chain axis + slow axial spin
        _quat.setFromUnitVectors(_up, _dir);
        _quatSpin.setFromAxisAngle(_up, engine.elapsedSec * 1.45 + i * 1.1);
        _quat.multiply(_quatSpin);
        _pos.set(p.bobX, p.bobY, p.bobZ);
        // Monumental ~2x wider diamond stone horizontally for unmistakable sweeping presence
        _scale.set(p.bobScale * 1.9, p.bobScale * 1.08, p.bobScale * 1.9);
        _mat4.compose(_pos, _quat, _scale);
        this.pendulumBobPool.main.setMatrixAt(pendBobIdx, _mat4);
        this.pendulumBobPool.outline.setMatrixAt(pendBobIdx, _mat4);
        pendBobIdx++;

        // Forged 2x larger interlocking 3D chain links climbing seamlessly well past the top edge of the screen
        const startDist = p.bobScale * 1.54;
        const linkScale = 0.72 + Math.min(0.62, p.bobScale * 0.24);
        const linkStep = Math.max(0.95, 1.34 * linkScale);
        const usableLen = Math.max(0, totalLen - startDist);
        const linkCount = Math.min(290, Math.ceil(usableLen / linkStep));
        for (let k = 0; k < linkCount && pendChainIdx < MAX_PENDULUM_CHAIN_LINKS; k++) {
          const dAlong = startDist + (k + 0.5) * linkStep;
          _pos.set(
            p.bobX + _dir.x * dAlong,
            p.bobY + _dir.y * dAlong,
            p.bobZ + _dir.z * dAlong
          );
          _quat.setFromUnitVectors(_up, _dir);
          _quatSpin.setFromAxisAngle(_up, (k & 1) === 0 ? 0 : Math.PI * 0.5);
          _quat.multiply(_quatSpin);
          _scale.setScalar(linkScale);
          _mat4.compose(_pos, _quat, _scale);
          this.pendulumChainPool.main.setMatrixAt(pendChainIdx, _mat4);
          this.pendulumChainPool.outline.setMatrixAt(pendChainIdx, _mat4);
          pendChainIdx++;
        }

        // Articulated secondary diamond for Chaotic Double Pendulum / Whip Counterweight
        if (p.hasSubBob && pendBobIdx < MAX_PENDULUMS) {
          const sdx = p.bobX - p.subBobX;
          const sdy = p.bobY - p.subBobY;
          const sdz = p.bobZ - p.subBobZ;
          const sLen = Math.hypot(sdx, sdy, sdz) || 1;
          _dir.set(sdx / sLen, sdy / sLen, sdz / sLen);

          _pos.set(p.subBobX, p.subBobY, p.subBobZ);
          _quat.setFromUnitVectors(_up, _dir);
          _quatSpin.setFromAxisAngle(_up, -engine.elapsedSec * 3.4);
          _quat.multiply(_quatSpin);
          _scale.set(p.bobScale * 1.15, p.bobScale * 0.72, p.bobScale * 1.15);
          _mat4.compose(_pos, _quat, _scale);
          this.pendulumBobPool.main.setMatrixAt(pendBobIdx, _mat4);
          this.pendulumBobPool.outline.setMatrixAt(pendBobIdx, _mat4);
          pendBobIdx++;

          const subLinkScale = linkScale * 0.78;
          const subStep = Math.max(0.32, 0.38 * subLinkScale);
          const subLinks = Math.min(12, Math.floor(sLen / subStep));
          for (let k = 0; k < subLinks && pendChainIdx < MAX_PENDULUM_CHAIN_LINKS; k++) {
            const dAlong = (k + 0.5) * subStep;
            _pos.set(
              p.subBobX + _dir.x * dAlong,
              p.subBobY + _dir.y * dAlong,
              p.subBobZ + _dir.z * dAlong
            );
            _quat.setFromUnitVectors(_up, _dir);
            _quatSpin.setFromAxisAngle(_up, (k & 1) === 0 ? 0 : Math.PI * 0.5);
            _quat.multiply(_quatSpin);
            _scale.setScalar(subLinkScale);
            _mat4.compose(_pos, _quat, _scale);
            this.pendulumChainPool.main.setMatrixAt(pendChainIdx, _mat4);
            this.pendulumChainPool.outline.setMatrixAt(pendChainIdx, _mat4);
            pendChainIdx++;
          }
        }
      }
    }
    this.syncPoolCounts(this.pendulumBobPool, pendBobIdx);
    this.syncPoolCounts(this.pendulumChainPool, pendChainIdx);

    // 2. Minkowski Mirror — Colorful Fractal-Diffraction Autonomous Doubles (no circular ground base!)
    const minkowskis = engine.getMinkowskiVisuals();
    let minkIdx = 0;
    for (let i = 0; i < minkowskis.length && minkIdx < MAX_MINKOWSKI; i++) {
      const m = minkowskis[i];
      if (!this.isWorldVisible(m.x, m.z, 2.5, 3.0)) continue;
      const hoverY = 1.15 + Math.abs(Math.sin(m.rollPhase * 2.0)) * 0.22;
      const flashScale = 1.0 + m.pulseFlash * 0.2 + (m.converging ? 0.14 : 0);
      _pos.set(m.x, hoverY, m.z);
      // Roll smoothly along heading
      _euler.set(m.rollPhase * 0.85, -m.heading, Math.sin(m.rollPhase * 0.65 + i) * 0.35);
      _quat.setFromEuler(_euler);
      _scale.setScalar(m.scale * flashScale);
      _mat4.compose(_pos, _quat, _scale);
      this.minkowskiOuterPool.setMatrixAt(minkIdx, _mat4);
      // Pack per-clone shader attributes: R = hpRatio, G = pulseFlash/taunt, B = unique diffraction phase
      _color.setRGB(
        Math.max(0.15, Math.min(1.0, m.hpRatio)),
        Math.min(1.0, m.pulseFlash + m.tauntPulse * 0.45 + (m.converging ? 0.35 : 0)),
        (i * 0.27) % 1.0
      );
      this.minkowskiOuterPool.setColorAt(minkIdx, _color);

      // Inner 4D hypercube wireframe shimmering with colorful spectral diffraction hue
      _euler.set(
        -m.rollPhase * 1.4 + i,
        m.heading - engine.elapsedSec * 2.2,
        m.rollPhase * 1.05
      );
      _quat.setFromEuler(_euler);
      _scale.setScalar(m.scale * (0.94 + m.pulseFlash * 0.24));
      _mat4.compose(_pos, _quat, _scale);
      this.minkowskiInnerPool.setMatrixAt(minkIdx, _mat4);
      const specHue = (engine.elapsedSec * 0.26 + i * 0.19) % 1.0;
      _color.setHSL(specHue, 0.92, 0.64 + m.pulseFlash * 0.2);
      this.minkowskiInnerPool.setColorAt(minkIdx, _color);
      minkIdx++;
    }
    this.syncInstancedMesh(this.minkowskiOuterPool, minkIdx, true);
    this.syncInstancedMesh(this.minkowskiInnerPool, minkIdx, true);
    this.syncInstancedMesh(this.minkowskiRingPool, 0, false);

    // 3. Fractal Diapason resonant enemy halos & floating tuning prisms (synced with tightened frequency radius)
    let resIdx = 0;
    for (let i = 0; i < engine.enemies.length && resIdx < MAX_RESONANCE; i++) {
      const e = engine.enemies[i];
      if (!e.resonanceTimer || e.resonanceTimer <= 0) continue;
      if (!this.isWorldVisible(e.x, e.z, e.radius + 2.4, e.radius * 3.0 + 2.0)) continue;
      const stacks = Math.min(5, e.resonanceStacks ?? 0);
      const lifeRatio = Math.max(0, Math.min(1, e.resonanceTimer / Math.max(0.1, e.resonanceMaxTimer ?? 3.8)));
      const haloR = (e.radius * 1.48 + 0.68 + stacks * 0.18) * (0.94 + Math.sin(engine.elapsedSec * 9.0 + e.id) * 0.08);
      _pos.set(e.x, 0.11, e.z);
      _quat.identity();
      _scale.set(haloR, 1, haloR);
      _mat4.compose(_pos, _quat, _scale);
      this.resonanceHaloPool.setMatrixAt(resIdx, _mat4);
      _color.setRGB(stacks / 5, lifeRatio, 1.0);
      this.resonanceHaloPool.setColorAt(resIdx, _color);

      const prismY = e.radius * 1.95 + 1.15 + Math.sin(engine.elapsedSec * 6.5 + e.id) * 0.18;
      _pos.set(e.x, prismY, e.z);
      _euler.set(0, engine.elapsedSec * 4.2 + e.id, 0);
      _quat.setFromEuler(_euler);
      _scale.setScalar(0.85 + stacks * 0.1);
      _mat4.compose(_pos, _quat, _scale);
      this.resonancePrismPool.main.setMatrixAt(resIdx, _mat4);
      this.resonancePrismPool.outline.setMatrixAt(resIdx, _mat4);
      resIdx++;
    }
    this.syncInstancedMesh(this.resonanceHaloPool, resIdx, true);
    this.syncPoolCounts(this.resonancePrismPool, resIdx);

    let mortarDropCount = 0;
    let lanceIdx = 0;
    let lanceTrailIdx = 0;
    let scytheIdx = 0;
    let scytheGhostIdx = 0;
    let scytheSlashIdx = 0;
    let discIdx = 0;
    let mortarIdx = 0;
    let enemyOrbIdx = 0;
    let famBoltIdx = 0;
    let starBoomerangIdx = 0;
    let tesseractMineIdx = 0;
    for (let i = 0; i < engine.projectiles.length; i++) {
      const p = engine.projectiles[i];
      if (p.kind === 'lance' && lanceIdx < MAX_LANCES) {
        if (!this.isWorldVisible(p.x, p.z, p.radius + 3.5, 2.0)) continue;
        const age = Math.max(0, p.maxLife - p.life);
        const emerge = easeOutBack(age / 0.18);
        const yaw = Math.atan2(p.vx, p.vz);
        const wScale = 0.92 * (p.scaleX ?? 1) * emerge;
        const lScale = 0.92 * (p.scaleZ ?? 1) * emerge;
        _pos.set(p.x, p.y, p.z);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(wScale, wScale, lScale);
        _mat4.compose(_pos, _quat, _scale);
        this.lancePool.main.setMatrixAt(lanceIdx, _mat4);
        this.lancePool.outline.setMatrixAt(lanceIdx, _mat4);
        lanceIdx++;

        // Discreet translucent energy trail scaled to Pointe's width & length
        if (lanceTrailIdx < MAX_LANCE_TRAILS) {
          const spd = Math.hypot(p.vx, p.vz) || 1;
          const nx = p.vx / spd;
          const nz = p.vz / spd;
          const trailLen = 1.95 * lScale;
          _pos.set(
            p.x - nx * (trailLen * 0.5 + 0.35 * lScale),
            p.y,
            p.z - nz * (trailLen * 0.5 + 0.35 * lScale)
          );
          _euler.set(0, yaw, 0);
          _quat.setFromEuler(_euler);
          _scale.set(0.36 * wScale, 1, trailLen);
          _mat4.compose(_pos, _quat, _scale);
          this.lanceTrailPool.setMatrixAt(lanceTrailIdx++, _mat4);
        }
      } else if (p.kind === 'scythe_wave') {
        if (!this.isWorldVisible(p.x, p.z, p.radius + 3.2, 2.2)) continue;
        const age = Math.max(0, p.maxLife - p.life);
        const sweepDir = (p.id & 1) === 0 ? 1 : -1;
        const baseYaw = Math.atan2(p.vx, p.vz);
        const spd = Math.hypot(p.vx, p.vz) || 1;
        const nx = p.vx / spd;
        const nz = p.vz / spd;
        const sScale =
          p.variant === 'scythe_whirl'
            ? Math.min(1.55, Math.max(0.95, p.radius * 0.85))
            : Math.max(0.92, p.radius * 0.92);

        // Smooth fade-out over the final 0.34s instead of abrupt pop-out
        const fadeOutWindow = p.variant === 'scythe_whirl' ? 0.36 : 0.34;
        const fadeOutT = Math.max(0, Math.min(1, p.life / fadeOutWindow));

        // Rapid whip-out emergence animation directly out of the Tesseract
        const emergeT = Math.min(1, age / 0.16);
        const easeOut = 1 - Math.pow(1 - emergeT, 3);
        const whipOffset = p.variant === 'scythe_whirl' ? 0 : sweepDir * (1 - easeOut) * 0.85;
        const pullback = p.variant === 'scythe_whirl' ? 0 : (1 - easeOut) * 0.45;

        const sx = sScale * (0.34 + 0.66 * easeOut);
        const sy = (0.92 + 0.08 * easeOut) * (0.45 + 0.55 * fadeOutT);
        const sz = sScale * (0.38 + 0.62 * easeOut);

        _pos.set(p.x - nx * pullback, p.y, p.z - nz * pullback);
        _euler.set(0, baseYaw + whipOffset, 0);
        _quat.setFromEuler(_euler);
        _scale.set(sx, sy, sz);
        _mat4.compose(_pos, _quat, _scale);

        if (fadeOutT > 0.72 && scytheIdx < MAX_SCYTHES) {
          this.scythePool.main.setMatrixAt(scytheIdx, _mat4);
          this.scythePool.outline.setMatrixAt(scytheIdx, _mat4);
          scytheIdx++;
        } else if (scytheGhostIdx < MAX_SCYTHE_GHOSTS) {
          // Smooth translucent fade-out during final 0.25s of life
          this.scytheGhostPool.setMatrixAt(scytheGhostIdx, _mat4);
          _color.setRGB(fadeOutT * 0.88, 1.0, 1.0);
          this.scytheGhostPool.setColorAt(scytheGhostIdx++, _color);
        }

        // Progressively more transparent afterimage ghost copies trailing behind the barrier
        if (p.trailHistory && p.trailHistory.length > 0) {
          const histLen = p.trailHistory.length;
          for (let h = 0; h < histLen && scytheGhostIdx < MAX_SCYTHE_GHOSTS; h++) {
            const snap = p.trailHistory[h];
            // h = 0 is oldest (most transparent), histLen - 1 is newest (most visible)
            const recency = (h + 1) / (histLen + 1);
            const ghostAlpha = (0.09 + recency * 0.34) * fadeOutT;
            if (ghostAlpha < 0.025) continue;
            _pos.set(snap.x, p.y - 0.02 * (histLen - h), snap.z);
            _euler.set(0, snap.yaw, 0);
            _quat.setFromEuler(_euler);
            const ghostShrink = 0.92 + recency * 0.07;
            _scale.set(sScale * ghostShrink, 0.86 * ghostShrink, sScale * ghostShrink);
            _mat4.compose(_pos, _quat, _scale);
            this.scytheGhostPool.setMatrixAt(scytheGhostIdx, _mat4);
            _color.setRGB(ghostAlpha, recency, 1.0);
            this.scytheGhostPool.setColorAt(scytheGhostIdx++, _color);
          }
        }

        // Contour-colored Tesseract-exit slash arc flaring on spawn
        if (age < 0.24 && scytheSlashIdx < MAX_SCYTHES) {
          const slashProg = Math.min(1, age / 0.24);
          const anchorDist = p.variant === 'scythe_whirl' ? 0 : age * spd * 0.78;
          _pos.set(p.x - nx * anchorDist, p.y + 0.04, p.z - nz * anchorDist);
          _euler.set(0, baseYaw, 0);
          _quat.setFromEuler(_euler);
          const slashScale = Math.max(1.05, p.radius * 1.15) * (0.72 + slashProg * 0.48);
          _scale.set(slashScale, 1, slashScale);
          _mat4.compose(_pos, _quat, _scale);
          this.scytheSlashPool.setMatrixAt(scytheSlashIdx, _mat4);
          _color.setRGB(slashProg, sweepDir > 0 ? 1.0 : 0.0, p.isAwakened ? 1.15 : 1.0);
          this.scytheSlashPool.setColorAt(scytheSlashIdx, _color);
          scytheSlashIdx++;
        }
      } else if (p.kind === 'familiar_bolt' && famBoltIdx < MAX_FAMILIAR_BOLTS) {
        if (!this.isWorldVisible(p.x, p.z, p.radius + 3.0, 2.2)) continue;
        const yaw = Math.atan2(p.vx, p.vz);
        const famScale = (p.visualScale ?? (p.isAwakened ? 0.72 : 0.58)) * 0.88;
        _pos.set(p.x, p.y, p.z);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.setScalar(famScale);
        _mat4.compose(_pos, _quat, _scale);
        this.familiarBoltPool.main.setMatrixAt(famBoltIdx, _mat4);
        this.familiarBoltPool.outline.setMatrixAt(famBoltIdx, _mat4);
        famBoltIdx++;

        if (lanceTrailIdx < MAX_LANCE_TRAILS) {
          const spd = Math.hypot(p.vx, p.vz) || 1;
          const nx = p.vx / spd;
          const nz = p.vz / spd;
          const trailLen = 1.65 * famScale;
          _pos.set(
            p.x - nx * (trailLen * 0.5 + 0.28 * famScale),
            p.y,
            p.z - nz * (trailLen * 0.5 + 0.28 * famScale)
          );
          _euler.set(0, yaw, 0);
          _quat.setFromEuler(_euler);
          _scale.set(0.3 * famScale, 1, trailLen);
          _mat4.compose(_pos, _quat, _scale);
          this.lanceTrailPool.setMatrixAt(lanceTrailIdx++, _mat4);
        }
      } else if (p.kind === 'disc' && discIdx < MAX_DISCS) {
        if (!this.isWorldVisible(p.x, p.z, p.radius + 1.0, 1.5)) continue;
        // Elastic emergence from Tesseract center (0 -> 1 in 0.35s with subtle overshoot bounce)
        const age = Math.max(0, p.maxLife - p.life);
        const emerge = age < 0.35 ? easeOutBack(age / 0.35) : 1.0;
        _pos.set(p.x, p.y, p.z);
        _euler.set(0, p.spin, 0);
        _quat.setFromEuler(_euler);
        const discScale = (p.isMini ? 0.62 : p.isAwakened ? 1.28 : 0.95) * emerge;
        _scale.setScalar(discScale);
        _mat4.compose(_pos, _quat, _scale);
        this.discPool.main.setMatrixAt(discIdx, _mat4);
        this.discPool.outline.setMatrixAt(discIdx, _mat4);
        discIdx++;
      } else if (p.kind === 'mortar_shell' && mortarIdx < MAX_MORTARS) {
        const tx = p.targetX ?? p.x;
        const tz = p.targetZ ?? p.z;
        const shellVis = this.isWorldVisible(p.x, p.z, 2.5, p.y + 2.0, Math.max(0, p.y - 2.0));
        const targetVis = this.isWorldVisible(tx, tz, p.radius + 1.0, 1.0);
        if (shellVis) {
          const shellScale =
            p.visualScale ?? (p.variant === 'mortar_titan' ? 1.52 : p.isAwakened ? 1.12 : 1.0);
          _pos.set(p.x, p.y + 1.15 * shellScale, p.z);
          _euler.set(0, p.variant === 'mortar_citadel' ? p.spin : p.spin * 0.18, 0);
          _quat.setFromEuler(_euler);
          _scale.setScalar(shellScale);
          _mat4.compose(_pos, _quat, _scale);
          this.mortarPool.main.setMatrixAt(mortarIdx, _mat4);
          this.mortarPool.outline.setMatrixAt(mortarIdx, _mat4);
          mortarIdx++;
        }
        if (targetVis) {
          // Record falling drop shadow indicator for the exact ground landing zone (0.8s fall)
          const fallProg = Math.max(0, Math.min(1, 1 - (p.y - 0.45) / 24.0));
          let ds = this._mortarDropShadows[mortarDropCount];
          if (!ds) {
            ds = { x: tx, z: tz, radius: p.radius, prog: fallProg };
            this._mortarDropShadows[mortarDropCount] = ds;
          } else {
            ds.x = tx;
            ds.z = tz;
            ds.radius = p.radius;
            ds.prog = fallProg;
          }
          mortarDropCount++;
        }
      } else if (p.kind === 'enemy_orb' && enemyOrbIdx < MAX_ENEMY_ORBS) {
        if (!this.isWorldVisible(p.x, p.z, p.radius + 1.0, 2.2)) continue;
        _pos.set(p.x, p.y, p.z);
        _euler.set(p.spin * 0.35, p.spin * 0.55, 0);
        _quat.setFromEuler(_euler);
        const orbS = Math.max(0.95, p.radius * 2.25);
        _scale.setScalar(orbS);
        _mat4.compose(_pos, _quat, _scale);
        this.enemyOrbPool.setMatrixAt(enemyOrbIdx++, _mat4);
      } else if (p.kind === 'star_boomerang' && starBoomerangIdx < MAX_STAR_BOOMERANGS) {
        if (!this.isWorldVisible(p.x, p.z, p.radius + 1.2, 2.0)) continue;
        const age = Math.max(0, p.maxLife - p.life);
        const emerge = age < 0.28 ? easeOutBack(age / 0.28) : 1.0;
        _pos.set(p.x, p.y, p.z);
        _euler.set(0, p.spin, 0);
        _quat.setFromEuler(_euler);
        const starS = Math.max(0.85, p.radius * 1.5) * emerge;
        _scale.setScalar(starS);
        _mat4.compose(_pos, _quat, _scale);
        this.starBoomerangPool.main.setMatrixAt(starBoomerangIdx, _mat4);
        this.starBoomerangPool.outline.setMatrixAt(starBoomerangIdx, _mat4);
        starBoomerangIdx++;
      } else if (p.kind === 'tesseract_mine' && tesseractMineIdx < MAX_TESSERACT_MINES) {
        if (!this.isWorldVisible(p.x, p.z, 1.8, 2.0)) continue;
        // Crisp tactical hypercube (2.5x smaller than old giant cubes, independent of blast radius)
        const age = Math.max(0, p.maxLife - p.life);
        const emerge = age < 0.28 ? easeOutBack(age / 0.28) : 1.0;
        const bob = Math.sin(engine.elapsedSec * 4.2 + p.id) * 0.08;
        _pos.set(p.x, p.y + bob, p.z);
        _euler.set(engine.elapsedSec * 1.4, engine.elapsedSec * 2.0, engine.elapsedSec * 0.7);
        _quat.setFromEuler(_euler);
        const pulse = p.armed ? 1.0 + Math.sin(engine.elapsedSec * 11.0 + p.id) * 0.1 : 0.88;
        const mineS = (p.variant === 'mine_supernova' ? 1.08 : p.isAwakened ? 0.94 : 0.78) * emerge * pulse;
        _scale.setScalar(mineS);
        _mat4.compose(_pos, _quat, _scale);
        this.tesseractMinePool.main.setMatrixAt(tesseractMineIdx, _mat4);
        this.tesseractMinePool.outline.setMatrixAt(tesseractMineIdx, _mat4);
        tesseractMineIdx++;
      }
    }

    // Torus Weaver (Donut) 1.0s visible center energy charge sphere right inside the ring!
    let donutFlareCount = 0;
    for (let i = 0; i < engine.enemies.length && enemyOrbIdx < MAX_ENEMY_ORBS; i++) {
      const e = engine.enemies[i];
      if (e.kind === 'torus_weaver' && e.orbChargeTimer && e.orbChargeTimer > 0) {
        if (!this.isWorldVisible(e.x, e.z, 2.2, 4.0)) continue;
        const charge = 1 - Math.max(0, Math.min(1, e.orbChargeTimer / (e.orbChargeMax ?? 1.0)));
        const s = e.radius * 1.25 * Math.min(1, e.spawnAnim / 0.3);
        const yBob = 1.22 * s + Math.sin(engine.elapsedSec * 3.4 + e.id) * 0.14;
        _pos.set(e.x, yBob, e.z);
        _euler.set(engine.elapsedSec * 4.0, engine.elapsedSec * 5.2, 0);
        _quat.setFromEuler(_euler);
        _scale.setScalar(0.32 + charge * 1.35);
        _mat4.compose(_pos, _quat, _scale);
        this.enemyOrbPool.setMatrixAt(enemyOrbIdx++, _mat4);
        let df = this._donutChargeFlares[donutFlareCount];
        if (!df) {
          df = { x: e.x, y: yBob, z: e.z, charge };
          this._donutChargeFlares[donutFlareCount] = df;
        } else {
          df.x = e.x;
          df.y = yBob;
          df.z = e.z;
          df.charge = charge;
        }
        donutFlareCount++;
      }
    }

    // Ground drop-shadow indicators for falling Bloc (mortar) projectiles (0.8s advance warning)
    for (let m = 0; m < mortarDropCount; m++) {
      const ds = this._mortarDropShadows[m];
      if (shadowIdx < MAX_SHADOWS) {
        _pos.set(ds.x, 0.03, ds.z);
        _quat.identity();
        const shadowDiam = ds.radius * (0.45 + ds.prog * 1.35);
        _scale.set(shadowDiam, 1, shadowDiam);
        _mat4.compose(_pos, _quat, _scale);
        this.shadowPool.setMatrixAt(shadowIdx++, _mat4);
      }
    }
    this.syncPoolCounts(this.lancePool, lanceIdx);
    this.syncInstancedMesh(this.lanceTrailPool, lanceTrailIdx);
    this.syncPoolCounts(this.scythePool, scytheIdx);
    this.syncInstancedMesh(this.scytheGhostPool, scytheGhostIdx, true);
    this.syncInstancedMesh(this.scytheSlashPool, scytheSlashIdx, true);
    this.syncPoolCounts(this.familiarBoltPool, famBoltIdx);
    this.syncPoolCounts(this.discPool, discIdx);
    this.syncPoolCounts(this.mortarPool, mortarIdx);
    this.syncPoolCounts(this.starBoomerangPool, starBoomerangIdx);
    this.syncPoolCounts(this.tesseractMinePool, tesseractMineIdx);
    this.syncInstancedMesh(this.enemyOrbPool, enemyOrbIdx);

    const pylonTierCounts = this._pylonTierCounts;
    pylonTierCounts.fill(0);
    let pylonOrbIdx = 0;
    let vortexIdx = 0;
    let trailTileIdx = 0;
    let trailHeatIdx = 0;
    let whipScarIdx = 0;
    let pendulumBreachIdx = 0;
    let teleIdx = 0;
    let slamTeleIdx = 0;
    let flareIdx = 0;
    let craterIdx = 0;
    let barrierIdx = 0;
    let monolithCrackIdx = 0;
    let beamInnerIdx = 0;
    let arcIdx = 0;
    let guilFrameIdx = 0;
    let guilArchIdx = 0;
    let guilBladeIdx = 0;

    for (let i = 0; i < engine.zones.length; i++) {
      const z = engine.zones[i];
      if (z.kind === 'guillotine_frame') {
        if (!this.isWorldVisible(z.x, z.z, z.radius * 1.6 + 1.5, 9.0)) continue;
        const lockDur = Math.max(0.05, z.lockDuration ?? 0.55);
        const elapsed = Math.max(0, z.maxLife - z.life);
        const lockProg = Math.min(1, elapsed / lockDur);
        const postSnap = Math.max(0, elapsed - lockDur);
        const snapDur = Math.max(0.1, z.maxLife - lockDur);
        const snapFade = z.snapped ? Math.max(0, 1 - postSnap / snapDur) : 0;
        const ang = z.dirAngle ?? 0;

        // Subtle architectural corner brackets & floor impact scar
        if (guilFrameIdx < MAX_GUILLOTINES) {
          _pos.set(z.x, 0.09, z.z);
          _euler.set(0, -ang, 0);
          _quat.setFromEuler(_euler);
          const frameS = z.radius * (z.snapped ? 1.0 + (1 - snapFade) * 0.06 : 1.02 - lockProg * 0.02);
          _scale.set(frameS, 1, frameS);
          _mat4.compose(_pos, _quat, _scale);
          this.guillotineFramePool.setMatrixAt(guilFrameIdx, _mat4);
          _color.setRGB(lockProg, z.isGrid ? 1.0 : 0.0, snapFade);
          this.guillotineFramePool.setColorAt(guilFrameIdx++, _color);
        }

        // Monumental Obsidian Arch emerging from the floor + Heavy Beveled Blade slamming straight down!
        const emergeScale = z.snapped
          ? Math.min(1, snapFade * 2.4)
          : easeOutBack(Math.min(1, lockProg * 1.75));
        const archHalfSpan = z.radius * 0.96;
        const archHeightScale = (2.15 + Math.min(0.85, z.radius * 0.11)) * Math.max(0.01, emergeScale);
        const archDepthScale = Math.max(0.9, z.radius * 0.24);
        const archTopY = 2.52 * archHeightScale;

        // Blade hovers trembling inside the upper arch during lock, then plummets vertically at snap!
        const dropProg = z.snapped ? Math.min(1, postSnap / 0.075) : 0;
        const dropEase = dropProg * dropProg * dropProg;
        const bladeHighY = Math.max(1.2, archTopY * 0.78);
        const bladeLowY = 0.62 * (0.85 + Math.min(0.45, z.radius * 0.05));
        const tremble = !z.snapped ? Math.sin(engine.elapsedSec * 58.0 + z.id) * 0.055 * lockProg : 0;
        const bladeY = (bladeHighY + (bladeLowY - bladeHighY) * dropEase + tremble) * Math.max(0.01, emergeScale);
        const bladeScaleY = (1.15 + Math.min(0.55, z.radius * 0.08)) * Math.max(0.01, emergeScale);
        const bladeScaleZ = (1.05 + (z.snapped ? 0.28 * snapFade : 0)) * Math.max(0.01, emergeScale);

        const axes = z.isGrid ? 2 : 1;
        for (let ax = 0; ax < axes; ax++) {
          const cutAng = ang + ax * (Math.PI * 0.5);
          if (guilArchIdx < MAX_GUILLOTINES * 2) {
            _pos.set(z.x, 0, z.z);
            _euler.set(0, -cutAng, 0);
            _quat.setFromEuler(_euler);
            _scale.set(archHalfSpan, archHeightScale, archDepthScale);
            _mat4.compose(_pos, _quat, _scale);
            this.guillotineArchPool.main.setMatrixAt(guilArchIdx, _mat4);
            this.guillotineArchPool.outline.setMatrixAt(guilArchIdx, _mat4);
            guilArchIdx++;
          }
          if (guilBladeIdx < MAX_GUILLOTINES * 2) {
            _pos.set(z.x, bladeY, z.z);
            _euler.set(0, -cutAng, 0);
            _quat.setFromEuler(_euler);
            _scale.set(archHalfSpan * 0.98, bladeScaleY, bladeScaleZ);
            _mat4.compose(_pos, _quat, _scale);
            this.guillotineBladePool.main.setMatrixAt(guilBladeIdx, _mat4);
            this.guillotineBladePool.outline.setMatrixAt(guilBladeIdx, _mat4);
            guilBladeIdx++;
          }
        }
        continue;
      }
      if (z.kind === 'pylon') {
        if (!this.isWorldVisible(z.x, z.z, 2.5, 6.0)) continue;
        const pylonRank = Math.max(1, Math.min(6, z.rank ?? (z.isAwakened ? 6 : 1)));
        const tierIdx = Math.min(4, pylonRank - 1);
        const tCount = pylonTierCounts[tierIdx];
        const pylonAge = Math.max(0, z.maxLife - z.life);
        const pylonEmerge = pylonAge < 0.35 ? easeOutBack(pylonAge / 0.35) : 1.0;
        if (tCount < MAX_PYLONS) {
          // Smooth ground-emergence (< 0.35s) rising cleanly into place
          const towerScale = (pylonRank >= 6 ? 1.16 : 1.0) * pylonEmerge;
          _pos.set(z.x, 0, z.z);
          _euler.set(0, (z.id * 1.618) % (Math.PI * 2), 0);
          _quat.setFromEuler(_euler);
          _scale.setScalar(towerScale);
          _mat4.compose(_pos, _quat, _scale);
          const tPool = this.pylonPools[tierIdx];
          tPool.main.setMatrixAt(tCount, _mat4);
          tPool.outline.setMatrixAt(tCount, _mat4);
          pylonTierCounts[tierIdx] = tCount + 1;
        }

        // Elevated luminous energy sphere hovering clearly above the tiered Tesla spire!
        if (pylonOrbIdx < MAX_PYLONS) {
          const orbY = (2.55 + pylonRank * 0.36) * pylonEmerge + Math.sin(engine.elapsedSec * 4.5 + z.id) * 0.16;
          _pos.set(z.x, orbY, z.z);
          _quat.identity();
          const pulseS =
            ((0.86 + pylonRank * 0.1) + Math.sin(engine.elapsedSec * 7.0 + z.id) * 0.08) * pylonEmerge;
          _scale.setScalar(pulseS);
          _mat4.compose(_pos, _quat, _scale);
          this.pylonOrbPool.setMatrixAt(pylonOrbIdx++, _mat4);

          if (flareIdx < MAX_FLARES) {
            _pos.set(z.x, orbY, z.z);
            _quat.identity();
            _scale.setScalar((1.2 + pylonRank * 0.14) * pylonEmerge);
            _mat4.compose(_pos, _quat, _scale);
            this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
            _color.setRGB(1, 1, 1);
            this.beamFlarePool.setColorAt(flareIdx++, _color);
          }
        }
      } else if (z.kind === 'whip_scar' && whipScarIdx < MAX_WHIPS) {
        const lifeRatio = Math.max(0, Math.min(1, z.life / Math.max(0.01, z.maxLife)));
        const len = Math.min(24.0, z.length ?? 14);
        const scarW = Math.min(4.8, Math.max(2.2, (z.width ?? 5.0) * 0.45));
        const cosA = z.tx;
        const sinA = z.tz;
        const midX = z.x + cosA * (len * 0.5);
        const midZ = z.z + sinA * (len * 0.5);
        if (!this.isWorldVisible(midX, midZ, len * 0.5 + scarW * 0.5, 4.0)) continue;
        const yaw = Math.atan2(cosA, sinA);
        const scarSeed = ((z.id * 37) % 100) / 100;

        // 1. Fine carved luminous ground gash (zero thick black stain)
        _pos.set(midX, 0.08, midZ);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(scarW, 1, len);
        _mat4.compose(_pos, _quat, _scale);
        this.whipScarGroundPool.setMatrixAt(whipScarIdx, _mat4);
        _color.setRGB(lifeRatio, (z.sweepSign ?? 1) > 0 ? 1.0 : 0.0, scarSeed);
        this.whipScarGroundPool.setColorAt(whipScarIdx, _color);

        // 2. Crisp slim vertical light veil rising directly from the carved ground slash
        _pos.set(midX, 0.06, midZ);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(scarW, 2.55, len);
        _mat4.compose(_pos, _quat, _scale);
        this.whipScarLightPool.setMatrixAt(whipScarIdx, _mat4);
        this.whipScarLightPool.setColorAt(whipScarIdx, _color);
        whipScarIdx++;
      } else if (z.kind === 'pendulum_breach' && pendulumBreachIdx < MAX_PENDULUM_BREACHES) {
        const age = Math.max(0, z.maxLife - z.life);
        const lifeRatio = Math.max(0, Math.min(1, z.life / Math.max(0.01, z.maxLife)));
        const carveDur = Math.max(0.15, z.beamDuration ?? 0.65);
        const carveT = Math.max(0, Math.min(1, age / carveDur));
        const len = z.length ?? 40;
        const breachW = z.width ?? 2.6;
        const cosA = z.tx;
        const sinA = z.tz;
        const midX = z.x + cosA * (len * 0.5);
        const midZ = z.z + sinA * (len * 0.5);
        if (!this.isWorldVisible(midX, midZ, len * 0.5 + breachW * 0.5, 5.0)) continue;
        const yaw = Math.atan2(cosA, sinA);

        // Open -> hold -> close back cleanly into a thin spatial scratch
        let openAmt = 0;
        if (z.isAwakened) {
          const openEnv = Math.min(1, age / Math.max(0.15, carveDur * 0.55));
          const closeEnv = Math.min(1, lifeRatio / 0.24);
          openAmt = openEnv * closeEnv;
        } else {
          const openEnv = Math.min(1, age / Math.max(0.12, carveDur * 0.45));
          const closeEnv = Math.min(1, lifeRatio / 0.56);
          openAmt = openEnv * closeEnv;
        }

        _pos.set(midX, 0.085, midZ);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(breachW * 1.15, 1, len);
        _mat4.compose(_pos, _quat, _scale);
        this.pendulumBreachGroundPool.setMatrixAt(pendulumBreachIdx, _mat4);
        _color.setRGB(carveT, openAmt, z.isAwakened ? 1.0 : 0.0);
        this.pendulumBreachGroundPool.setColorAt(pendulumBreachIdx, _color);

        _pos.set(midX, 0.07, midZ);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(breachW, z.isAwakened ? 4.35 : 2.75, len);
        _mat4.compose(_pos, _quat, _scale);
        this.pendulumBreachSlashPool.setMatrixAt(pendulumBreachIdx, _mat4);
        this.pendulumBreachSlashPool.setColorAt(pendulumBreachIdx, _color);
        pendulumBreachIdx++;
      } else if (
        (z.kind === 'vortex_rift' || z.kind === 'wormhole_in' || z.kind === 'wormhole_out') &&
        vortexIdx < MAX_VORTEX
      ) {
        if (!this.isWorldVisible(z.x, z.z, z.radius * 1.5 + 1.0, 4.0)) continue;
        // Spinning near-sphere black hole with elastic emergence (< 0.32s)
        const vAge = Math.max(0, z.maxLife - z.life);
        const vEmerge = vAge < 0.32 ? easeOutBack(vAge / 0.32) : 1.0;
        const baseGrowth = Math.max(0, z.radius - 1.55) * 0.32;
        const coreScale =
          Math.max(
            0.84,
            Math.min(2.15, 0.85 * engine.playerScale + baseGrowth + (z.absorbedCount ?? 0) * 0.03)
          ) * vEmerge;
        const haloRad = Math.max(coreScale * 2.75, z.radius * 1.42);
        const coreY = Math.max(1.25, coreScale * 0.72 + 0.42, haloRad * 0.14 + 0.36);

        _pos.set(z.x, coreY, z.z);
        _euler.set(
          engine.elapsedSec * 0.95,
          engine.elapsedSec * 2.35 + z.id,
          engine.elapsedSec * 0.65
        );
        _quat.setFromEuler(_euler);
        _scale.setScalar(coreScale);
        _mat4.compose(_pos, _quat, _scale);
        this.vortexCorePool.main.setMatrixAt(vortexIdx, _mat4);
        this.vortexCorePool.outline.setMatrixAt(vortexIdx, _mat4);

        // Equatorial accretion belt: mid-band sits around r=0.52 so plane scales 1.42x radius for full imposing spread
        _pos.set(z.x, coreY, z.z);
        _euler.set(0.10, engine.elapsedSec * 0.75 + z.id, 0.06);
        _quat.setFromEuler(_euler);
        _scale.set(haloRad, 1, haloRad);
        _mat4.compose(_pos, _quat, _scale);
        this.vortexRingPool.setMatrixAt(vortexIdx, _mat4);
        const typeCode = z.kind === 'wormhole_in' ? 0.5 : z.kind === 'wormhole_out' ? 1.0 : 0.0;
        const spinDir = z.kind === 'wormhole_out' ? 0.0 : 1.0;
        _color.setRGB(typeCode, 1.0, spinDir);
        this.vortexRingPool.setColorAt(vortexIdx, _color);
        vortexIdx++;
      } else if (z.kind === 'trail_tile' && trailTileIdx < MAX_TRAIL_TILES) {
        if (!this.isWorldVisible(z.x, z.z, z.radius + 1.0, 2.0)) continue;
        const lifeRatio = Math.max(0, Math.min(1, z.life / Math.max(0.01, z.maxLife)));
        const age = Math.max(0, z.maxLife - z.life);
        const yaw = Math.atan2(z.tx, z.tz) + (((z.id * 19) % 100) / 100 - 0.5) * 0.42;
        const emergeT = Math.min(1, age / 0.32);
        const widthPop = 0.55 + 0.45 * easeOutBack(emergeT);
        const stretchPop = 0.35 + 0.65 * (1 - Math.pow(1 - emergeT, 3));
        const sinkScale = Math.min(1, lifeRatio / 0.22);
        const tileSeed = ((z.id * 29) % 48) / 100;
        const packedBlue = tileSeed + (z.variant === 'trail_detonate' ? 0.5 : 0.0);

        _pos.set(z.x, 0.062 + (z.id % 5) * 0.004, z.z);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(z.radius * 0.94 * widthPop, 1, z.radius * 1.12 * stretchPop);
        _mat4.compose(_pos, _quat, _scale);
        this.trailTilePool.setMatrixAt(trailTileIdx, _mat4);
        _color.setRGB(lifeRatio, z.variant === 'trail_inferno' ? 1.0 : 0.0, packedBlue);
        this.trailTilePool.setColorAt(trailTileIdx++, _color);

        // Subtle translucent rising thermal heat-shimmer veils emerging softly from the glowing fissures
        if (trailHeatIdx < MAX_TRAIL_TILES && sinkScale > 0.04) {
          _pos.set(z.x, 0.06, z.z);
          _euler.set(0, yaw, 0);
          _quat.setFromEuler(_euler);
          const veilR = z.radius * 0.78 * Math.min(1.04, widthPop);
          const veilH = (z.variant === 'trail_inferno' ? 1.48 : 1.12) * Math.min(1, age / 0.28) * sinkScale;
          _scale.set(veilR, veilH, veilR);
          _mat4.compose(_pos, _quat, _scale);
          this.trailHeatPool.setMatrixAt(trailHeatIdx, _mat4);
          this.trailHeatPool.setColorAt(trailHeatIdx, _color);
          trailHeatIdx++;
        }
      } else if (z.kind === 'mortar_crater' && craterIdx < 24) {
        if (!this.isWorldVisible(z.x, z.z, z.radius + 0.5, 0.5)) continue;
        const lifeRatio = Math.max(0.05, Math.min(1, z.life / Math.max(0.01, z.maxLife)));
        const age = Math.max(0, z.maxLife - z.life);
        const snap = Math.min(1, age / 0.12);
        const flash = Math.max(0, 1 - age / 0.48);
        _pos.set(z.x, 0.052 + (z.id % 4) * 0.003, z.z);
        _euler.set(0, ((z.id * 1.618) % 1) * Math.PI * 2, 0);
        _quat.setFromEuler(_euler);
        const rad = z.radius * (0.62 + 0.38 * snap);
        _scale.set(rad, 1, rad);
        _mat4.compose(_pos, _quat, _scale);
        this.craterPool.setMatrixAt(craterIdx, _mat4);
        _color.setRGB(lifeRatio, flash, ((z.id * 23) % 46) / 100);
        this.craterPool.setColorAt(craterIdx++, _color);
      } else if (z.kind === 'mortar_barrier' && barrierIdx < 48) {
        if (!this.isWorldVisible(z.x, z.z, 4.2, 4.8)) continue;
        const wallScale = z.width ?? 1.0;
        const sinkRatio = Math.min(1, z.life / 0.42);
        const age = Math.max(0, z.maxLife - z.life);
        const wallYaw = z.dirAngle ?? 0;
        // Slight crisp settle punch on impact, then rock-solid vertical wall until sinking cleanly
        const slamSquash = age < 0.14 ? 1 - Math.sin((age / 0.14) * Math.PI) * 0.08 : 1;
        _pos.set(z.x, 1.52 * wallScale * sinkRatio * slamSquash, z.z);
        _euler.set(0, wallYaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(wallScale * sinkRatio, wallScale * sinkRatio * slamSquash, wallScale * sinkRatio);
        _mat4.compose(_pos, _quat, _scale);
        this.barrierPool.main.setMatrixAt(barrierIdx, _mat4);
        this.barrierPool.outline.setMatrixAt(barrierIdx, _mat4);
        barrierIdx++;

        // Purely visual radial ground fractures around the base of the planted monolith wall
        if (monolithCrackIdx < 64) {
          const crackSnap = Math.min(1, age / 0.14);
          const crackRadius = (z.variant === 'mortar_citadel' ? 6.2 : 5.4) * wallScale * (0.45 + 0.55 * crackSnap);
          const impactFlash = Math.max(0, 1 - age / 0.55);
          _pos.set(z.x, 0.055 + (z.id % 5) * 0.003, z.z);
          _euler.set(0, wallYaw + (z.id % 7) * 0.37, 0);
          _quat.setFromEuler(_euler);
          _scale.set(crackRadius, 1, crackRadius);
          _mat4.compose(_pos, _quat, _scale);
          this.monolithCrackPool.setMatrixAt(monolithCrackIdx, _mat4);
          _color.setRGB(sinkRatio, impactFlash, ((z.id * 17) % 46) / 100);
          this.monolithCrackPool.setColorAt(monolithCrackIdx, _color);
          monolithCrackIdx++;
        }
      } else if (z.kind === 'pylon_wall' && beamInnerIdx < MAX_BEAMS) {
        const wallLen = Math.hypot(z.tx - z.x, z.tz - z.z) || 1;
        if (!this.isWorldVisible((z.x + z.tx) * 0.5, (z.z + z.tz) * 0.5, wallLen * 0.5 + 1.5, 2.5)) {
          continue;
        }
        this.setBeamTransform(this.beamInnerPool, beamInnerIdx, z.x, z.z, z.tx, z.tz, 1.25, 1.4, 1.4);
        _color.setRGB(1.0, Math.min(0.22, Math.max(0.04, 0.65 / wallLen)), 1.0);
        this.beamInnerPool.setColorAt(beamInnerIdx++, _color);
      } else if (z.kind === 'tesla_wire' && arcIdx < MAX_ARCS) {
        const wireHalf = Math.hypot(z.tx - z.x, z.tz - z.z) * 0.5 + 1.5;
        if (!this.isWorldVisible((z.x + z.tx) * 0.5, (z.z + z.tz) * 0.5, wireHalf, 2.0)) continue;
        this.setBeamTransform(this.arcPool, arcIdx, z.x, z.z, z.tx, z.tz, 1.35);
        _color.setRGB(((z.id * 17) % 100) / 100, 1, 1);
        this.arcPool.setColorAt(arcIdx++, _color);
      } else if (z.kind === 'enemy_laser_telegraph' && teleIdx < MAX_BEAMS) {
        const segHalf = Math.hypot(z.tx - z.x, z.tz - z.z) * 0.5 + 2.0;
        if (!this.isWorldVisible((z.x + z.tx) * 0.5, (z.z + z.tz) * 0.5, segHalf, 2.5)) continue;
        const lockWindow = z.lockDuration ?? 1.0;
        const isLocked = z.life <= lockWindow;
        const rawCharge = 1 - Math.max(0, Math.min(1, z.life / Math.max(0.01, z.maxLife)));
        // Visual charge jumps cleanly into the locked crimson band (>= 0.74) during the full 1.0s aim-lock pause
        const charge = isLocked
          ? 0.76 + (1 - Math.max(0, z.life) / Math.max(0.01, lockWindow)) * 0.24
          : rawCharge * 0.65;
        // Widened bright readable telegraph projected at exact enemy emitter height (sourceY)
        const teleY = z.sourceY ?? 1.18;
        const teleW = (z.isAwakened ? 2.25 : 1.95) * (1.1 - charge * 0.14);
        this.setBeamTransform(this.telegraphPool, teleIdx, z.x, z.z, z.tx, z.tz, teleW, teleY, teleY);
        const patternCode =
          z.laserPattern === 'sweep'
            ? 0.5
            : z.laserPattern === 'burst_rail'
              ? 1.0
              : 0.0;
        const sweepDirCode = (z.beamAngularVel ?? z.sweepRate ?? 1) >= 0 ? 1.0 : 0.0;
        _color.setRGB(charge, patternCode, sweepDirCode);
        this.telegraphPool.setColorAt(teleIdx, _color);
        teleIdx++;
        if (flareIdx < MAX_FLARES) {
          _pos.set(z.x, teleY, z.z);
          _quat.identity();
          _scale.setScalar(0.8 + charge * 0.95);
          _mat4.compose(_pos, _quat, _scale);
          this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
          _color.setRGB(0.98, isLocked ? 0.12 : 0.52 - charge * 0.32, isLocked ? 0.2 : 0.14);
          this.beamFlarePool.setColorAt(flareIdx++, _color);
        }
      } else if (z.kind === 'boss_fracture_scar' && monolithCrackIdx < 64) {
        if (!this.isWorldVisible(z.x, z.z, z.radius + 1.5, 0.8)) continue;
        const age = Math.max(0, z.maxLife - z.life);
        const snap = Math.min(1, age / 0.11);
        const fade = Math.min(1, z.life / 1.4);
        const moltenFlash = Math.max(0, 1 - age / 1.35);
        const diameter = z.radius * 2.0 * (0.65 + 0.35 * snap);
        _pos.set(z.x, 0.058 + (z.id % 5) * 0.003, z.z);
        _euler.set(0, (z.id % 13) * 0.48, 0);
        _quat.setFromEuler(_euler);
        _scale.set(diameter, 1, diameter);
        _mat4.compose(_pos, _quat, _scale);
        this.monolithCrackPool.setMatrixAt(monolithCrackIdx, _mat4);
        // b >= 0.52 activates volcanic crimson-obsidian Boss Ground Fracture mode in createMonolithCrackMaterial!
        _color.setRGB(fade, moltenFlash, 0.52 + ((z.id * 19) % 46) / 100);
        this.monolithCrackPool.setColorAt(monolithCrackIdx, _color);
        monolithCrackIdx++;
      } else if (z.kind === 'boss_slam_telegraph' && slamTeleIdx < 32) {
        if (!this.isWorldVisible(z.x, z.z, z.radius + 1.2, 0.8)) continue;
        const prog = Math.max(0, Math.min(1, 1 - z.life / Math.max(0.01, z.maxLife)));
        const innerRatio =
          z.innerSafeRadius && z.innerSafeRadius > 0
            ? Math.min(0.9, z.innerSafeRadius / Math.max(0.1, z.radius))
            : 0.0;
        _pos.set(z.x, 0.075 + (z.id % 4) * 0.004, z.z);
        _quat.identity();
        _scale.setScalar(z.radius);
        _mat4.compose(_pos, _quat, _scale);
        this.slamTelegraphPool.setMatrixAt(slamTeleIdx, _mat4);
        _color.setRGB(prog, innerRatio, z.isDevastating ? 0.45 : 0.0);
        this.slamTelegraphPool.setColorAt(slamTeleIdx++, _color);
      } else if (z.kind === 'boss_cleave_telegraph' && teleIdx < MAX_BEAMS) {
        const segHalf = Math.hypot(z.tx - z.x, z.tz - z.z) * 0.5 + 2.0;
        if (!this.isWorldVisible((z.x + z.tx) * 0.5, (z.z + z.tz) * 0.5, segHalf, 1.5)) continue;
        const charge = 0.6 + (1 - Math.max(0, Math.min(1, z.life / Math.max(0.01, z.maxLife)))) * 0.4;
        const cleaveW = (z.width ?? 3.4) * (z.isDevastating ? 1.14 : 1.05);
        this.setBeamTransform(this.telegraphPool, teleIdx, z.x, z.z, z.tx, z.tz, cleaveW, 0.16, 0.16);
        _color.setRGB(charge, 0.0, 1.0);
        this.telegraphPool.setColorAt(teleIdx++, _color);
      } else if (z.kind === 'boss_pull_well' && slamTeleIdx < 32) {
        if (!this.isWorldVisible(z.x, z.z, z.radius + 1.0, 0.8)) continue;
        const isPush = (z.pullStrength ?? 1) < 0;
        _pos.set(z.x, 0.06, z.z);
        _quat.identity();
        _scale.setScalar(z.radius);
        _mat4.compose(_pos, _quat, _scale);
        this.slamTelegraphPool.setMatrixAt(slamTeleIdx, _mat4);
        _color.setRGB(0.5, 0.0, isPush ? 1.0 : 0.85);
        this.slamTelegraphPool.setColorAt(slamTeleIdx++, _color);
      } else if (z.kind === 'boss_pillar_obstacle' && barrierIdx < 48) {
        if (!this.isWorldVisible(z.x, z.z, 2.5, 4.5)) continue;
        const rise = Math.min(1, (z.maxLife - z.life) / 0.35);
        const fade = Math.min(1, z.life / 0.35);
        const hScale = Math.min(rise, fade);
        _pos.set(z.x, 1.9 * hScale, z.z);
        _quat.identity();
        _scale.set(1.18, 1.18 * hScale, 1.55);
        _mat4.compose(_pos, _quat, _scale);
        this.barrierPool.main.setMatrixAt(barrierIdx, _mat4);
        this.barrierPool.outline.setMatrixAt(barrierIdx, _mat4);
        barrierIdx++;
      }
    }
    // Friendly player-tinted impact target ring under falling Monolith (mortar) shells — distinct from enemy red slam rings!
    let mortarTeleIdx = 0;
    if (mortarDropCount > 0) {
      this._atmoColorA.setHex(engine.config.energyHex);
      this._atmoColorB.setHex(0xf8fafc);
      this.mortarTelegraphMat.color.copy(this._atmoColorA).lerp(this._atmoColorB, 0.45);
    }
    for (let m = 0; m < mortarDropCount && mortarTeleIdx < 24; m++) {
      const ds = this._mortarDropShadows[m];
      _pos.set(ds.x, 0.07, ds.z);
      _quat.identity();
      _scale.setScalar(ds.radius * (0.35 + ds.prog * 0.65));
      _mat4.compose(_pos, _quat, _scale);
      this.mortarTelegraphPool.setMatrixAt(mortarTeleIdx++, _mat4);
    }

    // Render Donut center charge starburst flares (horizontal XZ flareGeo -> _quat.identity()!)
    for (let d = 0; d < donutFlareCount && flareIdx < MAX_FLARES; d++) {
      const df = this._donutChargeFlares[d];
      _pos.set(df.x, df.y, df.z);
      _quat.identity();
      _scale.setScalar(1.0 + df.charge * 1.9);
      _mat4.compose(_pos, _quat, _scale);
      this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
      _color.setRGB(0.96, 0.18, 0.34);
      this.beamFlarePool.setColorAt(flareIdx++, _color);
    }

    // Blazing pure-white 3D crystalline spikes erupting radially out of the Tesseract during 0 HP spasm & detonation!
    let spikeIdx = 0;
    if (engine.deathPhase === 'spasm' || engine.deathPhase === 'flash') {
      const isSpasm = engine.deathPhase === 'spasm';
      const phaseT = isSpasm
        ? Math.min(1, Math.max(0, (engine.deathTimer - 0.55) / 0.8))
        : Math.min(1, Math.max(0, (engine.deathTimer - 1.35) / 0.55));
      const totalSpikes = isSpasm ? Math.min(28, 6 + Math.floor(phaseT * 24)) : 28;
      for (let sp = 0; sp < totalSpikes && spikeIdx < 32; sp++) {
        // Golden-angle Fibonacci 3D sphere distribution for dramatic omnidirectional star-burst
        const phi = Math.acos(1 - (2 * (sp + 0.5)) / 28);
        const theta = sp * 2.3999632 + vfxTime * (isSpasm ? 1.8 : 0.4);
        const dx = Math.sin(phi) * Math.cos(theta);
        const dy = Math.abs(Math.cos(phi)) * 0.85 + 0.12; // Bias slightly upward so spikes soar dramatically above floor
        const dz = Math.sin(phi) * Math.sin(theta);
        const dLen = Math.hypot(dx, dy, dz) || 1;
        _dir.set(dx / dLen, dy / dLen, dz / dLen);
        _quat.setFromUnitVectors(_up, _dir);

        const stagger = (sp % 5) * 0.08;
        const localT = Math.max(0, Math.min(1, (phaseT - stagger * (isSpasm ? 1 : 0)) / (1 - stagger * (isSpasm ? 1 : 0) + 0.01)));
        const pulse = 0.82 + 0.24 * Math.sin(vfxTime * 22 + sp * 1.9);
        const spikeLen = isSpasm
          ? (1.2 + Math.pow(localT, 1.35) * 8.2) * pulse
          : (9.5 + phaseT * 22.0) * (1 - phaseT * 0.65);
        const spikeWidth = isSpasm
          ? (0.55 + localT * 0.95)
          : Math.max(0.05, 1.55 * (1 - phaseT));

        if (spikeLen > 0.2 && spikeWidth > 0.06) {
          const offsetOut = isSpasm ? 0.15 : phaseT * 3.5;
          _pos.set(
            engine.playerX + _dir.x * offsetOut,
            1.28 + _dir.y * offsetOut,
            engine.playerZ + _dir.z * offsetOut
          );
          _scale.set(spikeWidth, spikeLen, spikeWidth);
          _mat4.compose(_pos, _quat, _scale);
          this.deathSpikePool.setMatrixAt(spikeIdx++, _mat4);
        }
      }
    }
    this.syncInstancedMesh(this.deathSpikePool, spikeIdx);

    // Tesseract 0 HP death overcharge core flare during freeze & spasm
    if (
      (engine.deathPhase === 'freeze' || engine.deathPhase === 'spasm') &&
      flareIdx < MAX_FLARES
    ) {
      const coreScale =
        engine.deathPhase === 'freeze'
          ? 1.4 + Math.min(1, engine.deathTimer / 0.55) * 2.2
          : 3.6 + Math.min(1, (engine.deathTimer - 0.55) / 0.8) * 6.5;
      _pos.set(engine.playerX, 1.32, engine.playerZ);
      _quat.identity();
      _scale.setScalar(coreScale);
      _mat4.compose(_pos, _quat, _scale);
      this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
      _color.setRGB(1, 1, 1);
      this.beamFlarePool.setColorAt(flareIdx++, _color);
    }

    // Arc static charge buildup around Tesseract (< 0.25s before chain lightning discharge)
    if (engine.arcChargeTimer > 0 && engine.deathPhase === 'none') {
      const chargeProg = 1 - Math.max(0, Math.min(1, engine.arcChargeTimer / Math.max(0.01, engine.arcChargeMax)));
      if (flareIdx < MAX_FLARES) {
        _pos.set(engine.playerX, 1.32, engine.playerZ);
        _quat.identity();
        _scale.setScalar(1.3 + chargeProg * 2.2);
        _mat4.compose(_pos, _quat, _scale);
        this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
        _color.setRGB(0.85, 0.94, 1.0);
        this.beamFlarePool.setColorAt(flareIdx++, _color);
      }
      for (let sp = 0; sp < 3 && arcIdx < MAX_ARCS; sp++) {
        const ang = engine.elapsedSec * 14 + (sp / 3) * Math.PI * 2;
        const rIn = 0.55;
        const rOut = 1.15 + chargeProg * 1.35;
        this.setBeamTransform(
          this.arcPool,
          arcIdx,
          engine.playerX + Math.cos(ang) * rIn,
          engine.playerZ + Math.sin(ang) * rIn,
          engine.playerX + Math.cos(ang + 0.5) * rOut,
          engine.playerZ + Math.sin(ang + 0.5) * rOut,
          0.95 + chargeProg * 0.55,
          1.28,
          1.05 + (sp % 2) * 0.45
        );
        _color.setRGB(((sp * 31 + Math.floor(engine.elapsedSec * 30)) % 100) / 100, 1, 1);
        this.arcPool.setColorAt(arcIdx++, _color);
      }
    }

    for (let t = 0; t < this.pylonPools.length; t++) {
      this.syncPoolCounts(this.pylonPools[t], pylonTierCounts[t]);
    }
    this.syncInstancedMesh(this.pylonOrbPool, pylonOrbIdx);
    this.syncInstancedMesh(this.whipScarGroundPool, whipScarIdx, true);
    this.syncInstancedMesh(this.whipScarLightPool, whipScarIdx, true);
    this.syncInstancedMesh(this.pendulumBreachGroundPool, pendulumBreachIdx, true);
    this.syncInstancedMesh(this.pendulumBreachSlashPool, pendulumBreachIdx, true);
    this.syncPoolCounts(this.vortexCorePool, vortexIdx);
    this.syncInstancedMesh(this.vortexRingPool, vortexIdx, true);
    this.syncInstancedMesh(this.craterPool, craterIdx, true);
    this.syncPoolCounts(this.barrierPool, barrierIdx);
    this.syncInstancedMesh(this.monolithCrackPool, monolithCrackIdx, true);
    this.syncInstancedMesh(this.telegraphPool, teleIdx, true);
    this.syncInstancedMesh(this.slamTelegraphPool, slamTeleIdx, true);
    this.syncInstancedMesh(this.mortarTelegraphPool, mortarTeleIdx);
    this.syncInstancedMesh(this.trailTilePool, trailTileIdx, true);
    this.syncInstancedMesh(this.trailHeatPool, trailHeatIdx, true);
    this.syncInstancedMesh(this.guillotineFramePool, guilFrameIdx, true);
    this.syncPoolCounts(this.guillotineArchPool, guilArchIdx);
    this.syncPoolCounts(this.guillotineBladePool, guilBladeIdx);

    // Auto-Targeted Taut Razor Whip Slashes (Fouet) with disciplined max-rank visual width cap
    let whipIdx = 0;
    for (let i = 0; i < engine.whipSlashes.length && whipIdx < MAX_WHIPS; i++) {
      const ws = engine.whipSlashes[i];
      const cosA = Math.cos(ws.angle);
      const sinA = Math.sin(ws.angle);
      const clampedLen = Math.min(24.0, ws.length);
      const clampedW = Math.min(4.9, Math.max(1.85, ws.width * 0.40));
      const midX = ws.x + cosA * (clampedLen * 0.5);
      const midZ = ws.z + sinA * (clampedLen * 0.5);
      if (!this.isWorldVisible(midX, midZ, clampedLen * 0.5 + clampedW * 0.5, 2.0)) continue;
      const prog = Math.max(0, Math.min(1, 1 - ws.life / Math.max(0.01, ws.maxLife)));
      _pos.set(midX, 0.92, midZ);
      _euler.set(0, Math.atan2(cosA, sinA), 0);
      _quat.setFromEuler(_euler);
      _scale.set(clampedW, 1, clampedLen);
      _mat4.compose(_pos, _quat, _scale);
      this.whipPool.setMatrixAt(whipIdx, _mat4);
      _color.setRGB(prog, ws.sweepSign > 0 ? 1.0 : 0.0, ws.isEcho ? 0.5 : ws.isBlood ? 1.0 : 0.0);
      this.whipPool.setColorAt(whipIdx++, _color);

      // Crisp razor glint at the supersonic whip-crack tip
      if (prog > 0.14 && prog < 0.64 && flareIdx < MAX_FLARES) {
        const apexFrac = Math.min(0.92, Math.pow(prog, 0.56) * 2.15);
        const apexX = ws.x + cosA * (clampedLen * apexFrac);
        const apexZ = ws.z + sinA * (clampedLen * apexFrac);
        const crackIntensity = Math.sin(((prog - 0.14) / 0.50) * Math.PI);
        _pos.set(apexX, 0.96, apexZ);
        _quat.identity();
        _scale.setScalar((1.15 + clampedW * 0.12) * crackIntensity);
        _mat4.compose(_pos, _quat, _scale);
        this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
        _color.setRGB(
          ws.isEcho ? 0.28 : 1.0,
          ws.isEcho ? 0.82 : ws.isBlood ? 0.24 : 0.96,
          ws.isEcho ? 1.0 : ws.isBlood ? 0.34 : 1.0
        );
        this.beamFlarePool.setColorAt(flareIdx++, _color);
      }
    }
    this.syncInstancedMesh(this.whipPool, whipIdx, true);

    // Separate Optical Prismatic Lasers / Tethers vs Jagged High-Voltage Lightning Arcs + Width-Matched Start/End Flares
    for (let i = 0; i < engine.beams.length; i++) {
      const b = engine.beams[i];
      const y1 = b.y1 ?? 0.72;
      const y2 = b.y2 ?? 0.72;
      const segHalf = Math.hypot(b.x2 - b.x1, b.z2 - b.z1) * 0.5 + b.width * 2.0 + 1.5;
      if (!this.isWorldVisible((b.x1 + b.x2) * 0.5, (b.z1 + b.z2) * 0.5, segHalf, Math.max(y1, y2) + 1.0)) {
        continue;
      }
      const lifeRatio = Math.max(0.15, b.life / Math.max(0.01, b.maxLife));
      const w = b.width * (0.5 + 0.5 * lifeRatio);

      if (b.kind === 'arc') {
        if (arcIdx < MAX_ARCS) {
          const isSpasmArc = engine.deathPhase === 'spasm';
          this.setBeamTransform(
            this.arcPool,
            arcIdx,
            b.x1,
            b.z1,
            b.x2,
            b.z2,
            Math.max(1.25, w * 4.5),
            y1,
            y2
          );
          _color.setRGB(((b.id * 17) % 100) / 100, isSpasmArc ? 0.35 : 1.0, b.isEcho ? 0.4 : 1.0);
          this.arcPool.setColorAt(arcIdx++, _color);
          if (flareIdx < MAX_FLARES) {
            _pos.set(b.x2, y2 + 0.06, b.z2);
            _quat.identity();
            _scale.setScalar((isSpasmArc ? 3.2 : 2.35) * lifeRatio);
            _mat4.compose(_pos, _quat, _scale);
            this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
            _color.setRGB(b.isEcho ? 0.38 : 0.85, b.isEcho ? 0.88 : 0.93, 1.0);
            this.beamFlarePool.setColorAt(flareIdx++, _color);
          }
        }
        continue;
      }

      if (beamInnerIdx >= MAX_BEAMS) continue;
      const isEnemyLaser = b.kind === 'enemy_laser';
      const renderedW = isEnemyLaser
        ? w * 2.75
        : b.kind === 'tether' ||
            b.kind === 'orbit_link' ||
            b.kind === 'vortex_link' ||
            b.kind === 'resonance_link'
          ? w * 1.55
          : w * 2.0;
      const segLen = Math.hypot(b.x2 - b.x1, y2 - y1, b.z2 - b.z1) || 1;
      const capFrac = Math.min(0.24, Math.max(0.04, (renderedW * 0.52) / segLen));

      this.setBeamTransform(
        this.beamInnerPool,
        beamInnerIdx,
        b.x1,
        b.z1,
        b.x2,
        b.z2,
        renderedW,
        y1,
        y2
      );
      _color.setRGB(isEnemyLaser ? 0.2 : 1.0, capFrac, b.isEcho && !isEnemyLaser ? 0.25 : 1.0);
      this.beamInnerPool.setColorAt(beamInnerIdx++, _color);

      // Width-matched optical starburst flares so giant lasers have proportional rounded emitter & tip flares!
      if (b.kind !== 'orbit_link') {
        const flareScale =
          (isEnemyLaser ? Math.max(2.1, renderedW * 1.32) : Math.max(1.55, renderedW * 1.15)) *
          lifeRatio;
        if (flareIdx < MAX_FLARES) {
          _pos.set(b.x1, y1 + 0.04, b.z1);
          _quat.identity();
          _scale.setScalar(flareScale);
          _mat4.compose(_pos, _quat, _scale);
          this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
          _color.setRGB(
            b.isEcho && !isEnemyLaser ? 0.28 : 1,
            isEnemyLaser ? 0.14 : b.isEcho ? 0.82 : 1,
            isEnemyLaser ? 0.22 : 1
          );
          this.beamFlarePool.setColorAt(flareIdx++, _color);
        }
        if (flareIdx < MAX_FLARES) {
          _pos.set(b.x2, y2 + 0.04, b.z2);
          _quat.identity();
          _scale.setScalar(flareScale * 0.88);
          _mat4.compose(_pos, _quat, _scale);
          this.beamFlarePool.setMatrixAt(flareIdx, _mat4);
          _color.setRGB(
            b.isEcho && !isEnemyLaser ? 0.28 : 1,
            isEnemyLaser ? 0.14 : b.isEcho ? 0.82 : 1,
            isEnemyLaser ? 0.22 : 1
          );
          this.beamFlarePool.setColorAt(flareIdx++, _color);
        }
      }
    }
    this.syncInstancedMesh(this.beamInnerPool, beamInnerIdx, true);
    this.syncInstancedMesh(this.arcPool, arcIdx, true);
    this.syncInstancedMesh(
      this.beamFlarePool,
      Math.min(flareIdx, this.qualityConfig.maxFlares),
      true
    );

    // Multi-wave Seismic Shockwaves & Translucent 3D Sphere Under-Layer
    let ringIdx = 0;
    let sphereIdx = 0;
    const maxRingsBudget = Math.min(MAX_RINGS, this.qualityConfig.maxRings);
    for (let i = 0; i < engine.rings.length && ringIdx < maxRingsBudget; i++) {
      const r = engine.rings[i];
      if (!this.isWorldVisible(r.x, r.z, r.radius + 1.0, r.showSphere ? r.radius * 0.7 : 0.4)) {
        continue;
      }
      _pos.set(r.x, 0.09, r.z);
      _quat.identity();
      _scale.set(r.radius, 1, r.radius);
      _mat4.compose(_pos, _quat, _scale);
      this.ringPool.setMatrixAt(ringIdx, _mat4);
      const inFadeOut = r.life <= 0 && !!r.fadeOutDuration && r.fadeOutDuration > 0;
      const lifeRatio = inFadeOut
        ? 1.0
        : r.fadeOutDuration && r.fadeOutDuration > 0
          ? 1.0
          : Math.max(0, Math.min(1, r.life / Math.max(0.01, r.maxLife)));
      const fadeMult = inFadeOut
        ? Math.pow(
            Math.max(0, Math.min(1, (r.fadeOutTimer ?? 0) / Math.max(0.01, r.fadeOutDuration!))),
            1.35
          )
        : 1.0;
      _color.setRGB(
        r.isEcho || r.tone === 'echo'
          ? 0.06
          : r.tone === 'enemy_blast'
            ? 0.44
            : r.tone === 'vermilion'
              ? 1.0
              : r.tone === 'brass'
                ? 0.65
                : 0.22,
        lifeRatio,
        fadeMult
      );
      this.ringPool.setColorAt(ringIdx, _color);
      ringIdx++;

      if (r.showSphere && sphereIdx < MAX_RINGS) {
        _pos.set(r.x, 0.04, r.z);
        _quat.identity();
        _scale.set(r.radius * 0.96, r.radius * 0.62, r.radius * 0.96);
        _mat4.compose(_pos, _quat, _scale);
        this.sphereWavePool.setMatrixAt(sphereIdx, _mat4);
        this.sphereWavePool.setColorAt(sphereIdx, _color);
        sphereIdx++;
      }
    }
    // Boss Temporary Invulnerability Aegis Dome + Radiant Golden-White Halo (zero extra draw calls!)
    for (let ib = 0; ib < invulnBossCount; ib++) {
      const b = this._invulnBosses[ib];
      const pulse = 0.94 + 0.08 * Math.sin(vfxTime * 16 + ib * 1.7);
      if (ringIdx < maxRingsBudget) {
        _pos.set(b.x, 0.14 + b.y * 0.15, b.z);
        _quat.identity();
        _scale.set(b.r * pulse, 1, b.r * pulse);
        _mat4.compose(_pos, _quat, _scale);
        this.ringPool.setMatrixAt(ringIdx, _mat4);
        _color.setRGB(0.65, 0.95, 0.95);
        this.ringPool.setColorAt(ringIdx++, _color);
      }
      if (sphereIdx < MAX_RINGS) {
        _pos.set(b.x, 0.06 + b.y, b.z);
        _quat.identity();
        _scale.set(b.r * 0.98 * pulse, b.r * 0.92 * pulse, b.r * 0.98 * pulse);
        _mat4.compose(_pos, _quat, _scale);
        this.sphereWavePool.setMatrixAt(sphereIdx, _mat4);
        _color.setRGB(0.65, 0.88, 0.86);
        this.sphereWavePool.setColorAt(sphereIdx++, _color);
      }
    }
    this.syncInstancedMesh(this.ringPool, ringIdx, true);
    this.syncInstancedMesh(this.sphereWavePool, sphereIdx, true);

    // Pure jet-black unlit faceless liquid droplets + bigger borderless 4D colored mini-tesseracts
    let crysIdx = 0;
    let relicCount = 0;
    let relicEdgeIdx = 0;
    for (let i = 0; i < engine.crystals.length; i++) {
      const c = engine.crystals[i];

      if (c.relicType) {
        if (!this.isWorldVisible(c.x, c.z, 2.2, 2.5)) continue;
        if (relicCount < MAX_RELICS) {
          const t4 = engine.elapsedSec * 1.45 + c.phase;
          const cXW = Math.cos(t4 * 0.9);
          const sXW = Math.sin(t4 * 0.9);
          const cZW = Math.cos(t4 * 0.65);
          const sZW = Math.sin(t4 * 0.65);
          const cXY = Math.cos(t4 * 0.45);
          const sXY = Math.sin(t4 * 0.45);
          const d4 = 2.75;
          const miniScale = 0.42;
          // Elevated collectible mini-Tesseract (center cleanly above y = 0.85 + clearance) so it never clips the floor
          const floatY = 1.36 + Math.sin(engine.elapsedSec * 2.6 + c.phase) * 0.14;

          for (let vIdx = 0; vIdx < 16; vIdx++) {
            const v = TESSERACT_VERTS_4D[vIdx];
            let x = v[0];
            let y = v[1];
            let z = v[2];
            let w = v[3];

            const x1 = x * cXW - w * sXW;
            const w1 = x * sXW + w * cXW;
            x = x1;
            w = w1;

            const z1 = z * cZW - w * sZW;
            const w2 = z * sZW + w * cZW;
            z = z1;
            w = w2;

            const x2 = x * cXY - y * sXY;
            const y2 = x * sXY + y * cXY;
            x = x2;
            y = y2;

            const persp = (d4 / (d4 - w * 0.85)) * miniScale;
            this.relicProjected4D[vIdx].set(
              c.x + x * persp,
              Math.max(0.24, floatY + y * persp * 0.92),
              c.z + z * persp
            );
          }

          _color.copy(
            c.relicType === 'nova'
              ? RELIC_WHITE
              : c.relicType === 'magnet'
                ? RELIC_RED
                : c.relicType === 'heal'
                  ? RELIC_GREEN
                  : c.relicType === 'chronos'
                    ? RELIC_CYAN
                    : c.relicType === 'mirror_clone'
                      ? RELIC_VIOLET
                      : RELIC_YELLOW
          );

          const edgeThick = 0.068;
          for (let eIdx = 0; eIdx < 32; eIdx++) {
            const [ia, ib] = TESSERACT_EDGES[eIdx];
            const va = this.relicProjected4D[ia];
            const vb = this.relicProjected4D[ib];

            _pos.addVectors(va, vb).multiplyScalar(0.5);
            _dir.subVectors(vb, va);
            const len = _dir.length() || 0.01;
            _dir.divideScalar(len);
            _quat.setFromUnitVectors(_up, _dir);

            _scale.set(edgeThick, len + edgeThick * 0.45, edgeThick);
            _mat4.compose(_pos, _quat, _scale);
            this.relicEdgeInst.setMatrixAt(relicEdgeIdx, _mat4);
            this.relicEdgeInst.setColorAt(relicEdgeIdx, _color);
            relicEdgeIdx++;
          }

          _pos.set(c.x, floatY, c.z);
          _euler.set(t4 * 0.9, t4 * 1.3, 0);
          _quat.setFromEuler(_euler);
          _scale.setScalar(1.0 + Math.sin(engine.elapsedSec * 4.5 + c.phase) * 0.14);
          _mat4.compose(_pos, _quat, _scale);
          this.relicCoreInst.setMatrixAt(relicCount, _mat4);
          this.relicCoreInst.setColorAt(relicCount, _color);
          relicCount++;

          if (shadowIdx < MAX_SHADOWS) {
            _pos.set(c.x, 0.02, c.z);
            _quat.identity();
            _scale.set(2.05, 1, 2.05);
            _mat4.compose(_pos, _quat, _scale);
            this.shadowPool.setMatrixAt(shadowIdx++, _mat4);
          }
        }
        continue;
      }

      if (crysIdx >= MAX_CRYSTALS) continue;
      if (!this.isWorldVisible(c.x, c.z, 1.6, 1.5)) continue;
      const baseSize =
        (c.tier === 3 ? 0.84 : c.tier === 2 ? 0.72 : 0.58) * (c.visualScale ?? 1);

      if (c.magnetized) {
        const spd = Math.hypot(c.vx, c.vz);
        const yaw = Math.atan2(c.vx, c.vz);
        const stretch = 1.05 + Math.min(2.2, spd * 0.062);
        const yRise = 0.14 + c.suckProgress * 0.96;
        _pos.set(c.x, yRise, c.z);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(baseSize * 0.62, baseSize * 0.42, baseSize * stretch);
      } else {
        const wobble = Math.sin(c.phase) * 0.08;
        _pos.set(c.x, 0.05, c.z);
        _quat.identity();
        _scale.set(
          baseSize * (1.16 + wobble),
          baseSize * 0.16,
          baseSize * (1.16 - wobble * 0.7)
        );
      }

      _mat4.compose(_pos, _quat, _scale);
      this.crystalPool.main.setMatrixAt(crysIdx, _mat4);
      this.crystalPool.main.setColorAt(crysIdx, c.isCoopShare ? SHARD_GLITCH_DARK : LIQUID_BLACK);
      crysIdx++;
    }

    // Active 4D Mirror Clone: true full-scale translucent holographic 4D Tesseract copy of the player!
    if (engine.cloneTimer > 0) {
      this.updateMirrorCloneTesseract(
        engine.cloneX,
        engine.cloneZ,
        engine.elapsedSec + this.runTimeOffset,
        engine.cloneHeading,
        engine.getFormTier(),
        engine.playerScale
      );
    } else {
      this.cloneGroup.visible = false;
    }

    // Co-op Allies (up to 8 remote 4D Tesseracts) + Chromatic Proximity Resonance Particle Chain
    const remotePlayers = engine.getRemotePlayers();
    let allyEdgeIdx = 0;
    let allyShieldIdx = 0;
    const tCoop = engine.elapsedSec + this.runTimeOffset;
    const maxRemotes = Math.min(MAX_COOP_ALLIES, remotePlayers.length);

    for (let rIdx = 0; rIdx < maxRemotes; rIdx++) {
      const rp = remotePlayers[rIdx];
      if (!rp.connected || !this.isWorldVisible(rp.renderX, rp.renderZ, 2.8, 3.2)) continue;

      const isGhost = rp.status === 'ghost';
      const isShield = rp.status === 'shield';
      const tier: PlayerFormTier =
        rp.level >= 16 ? 4 : rp.level >= 10 ? 3 : rp.level >= 5 ? 2 : 1;
      const aXW = tCoop * (0.75 + tier * 0.14) + rp.slot * 0.7;
      const aZW = tCoop * (0.52 + tier * 0.1) + rp.slot * 0.45;
      const aXY = rp.renderHeading * 0.35 + tCoop * 0.32;
      const cXW = Math.cos(aXW);
      const sXW = Math.sin(aXW);
      const cZW = Math.cos(aZW);
      const sZW = Math.sin(aZW);
      const cXY = Math.cos(aXY);
      const sXY = Math.sin(aXY);
      const baseScale = (tier === 4 ? 0.72 : tier === 3 ? 0.68 : tier === 2 ? 0.65 : 0.62) * (isGhost ? 0.88 : 1.0);
      const bobY = 1.28 + Math.sin(tCoop * 3.1 + rp.slot) * 0.08;

      for (let vIdx = 0; vIdx < 16; vIdx++) {
        const v = TESSERACT_VERTS_4D[vIdx];
        let x = v[0];
        let y = v[1];
        let z = v[2];
        let w = v[3];
        const x1 = x * cXW - w * sXW;
        w = x * sXW + w * cXW;
        x = x1;
        const z1 = z * cZW - w * sZW;
        w = z * sZW + w * cZW;
        z = z1;
        const x2 = x * cXY - y * sXY;
        y = x * sXY + y * cXY;
        x = x2;
        const persp = (2.75 / (2.75 - w * 0.85)) * baseScale;
        this.coopAllyProjected4D[vIdx].set(
          rp.renderX + x * persp,
          bobY + y * persp * 0.92,
          rp.renderZ + z * persp
        );
      }

      const outerHex = isGhost ? 0x94a3b8 : getTesseractColorDef(rp.tesseractColorId).hex;
      const energyHex = isGhost ? 0x67e8f9 : getEnergyColorDef(rp.energyColorId).palette.primaryHex;
      const edgeT = tier >= 3 ? 0.11 : 0.096;

      for (let eIdx = 0; eIdx < 32; eIdx++) {
        const [ia, ib] = TESSERACT_EDGES[eIdx];
        const va = this.coopAllyProjected4D[ia];
        const vb = this.coopAllyProjected4D[ib];
        _pos.addVectors(va, vb).multiplyScalar(0.5);
        _dir.subVectors(vb, va);
        const len = _dir.length() || 0.01;
        _dir.divideScalar(len);
        _quat.setFromUnitVectors(_up, _dir);

        _scale.set(edgeT, len + edgeT * 0.45, edgeT);
        _mat4.compose(_pos, _quat, _scale);
        this.coopAllyEdgeInst.setMatrixAt(allyEdgeIdx, _mat4);
        _color.setHex(outerHex);
        this.coopAllyEdgeInst.setColorAt(allyEdgeIdx, _color);

        _scale.set(edgeT * 0.36, len + edgeT * 0.08, edgeT * 0.36);
        _mat4.compose(_pos, _quat, _scale);
        this.coopAllyInnerInst.setMatrixAt(allyEdgeIdx, _mat4);
        _color.setHex(energyHex);
        this.coopAllyInnerInst.setColorAt(allyEdgeIdx, _color);
        allyEdgeIdx++;

        if (isShield || isGhost) {
          _scale.set(edgeT * 1.48, len + edgeT * 0.56, edgeT * 1.48);
          _mat4.compose(_pos, _quat, _scale);
          this.coopAllyShieldInst.setMatrixAt(allyShieldIdx, _mat4);
          _color.setHex(isGhost ? 0x38bdf8 : 0xffffff);
          this.coopAllyShieldInst.setColorAt(allyShieldIdx, _color);
          allyShieldIdx++;
        }
      }

      if (!isGhost && shadowIdx < MAX_SHADOWS) {
        _pos.set(rp.renderX, 0.02, rp.renderZ);
        _quat.identity();
        _scale.set(2.3, 1, 2.3);
        _mat4.compose(_pos, _quat, _scale);
        this.shadowPool.setMatrixAt(shadowIdx++, _mat4);
      }
    }
    this.syncInstancedMesh(this.coopAllyEdgeInst, allyEdgeIdx, true);
    this.syncInstancedMesh(this.coopAllyInnerInst, allyEdgeIdx, true);
    this.syncInstancedMesh(this.coopAllyShieldInst, allyShieldIdx, true);

    // Dual-Strand Braided Harmonic Plasma-Lightning Co-op Tether (distinct from the single-bolt jagged 'arc' weapon)
    const tetherLinks = engine.getCoopTetherLinks();
    let tetherPIdx = 0;
    const crackleTick = Math.floor(tCoop * 24);
    for (let lIdx = 0; lIdx < tetherLinks.length && tetherPIdx < MAX_COOP_TETHER_PARTICLES; lIdx++) {
      const link = tetherLinks[lIdx];
      _tetherColA.setHex(link.colorHexA);
      _tetherColB.setHex(link.colorHexB);
      const dx = link.x2 - link.x1;
      const dz = link.z2 - link.z1;
      const len = Math.hypot(dx, dz) || 1;
      const perpX = -dz / len;
      const perpZ = dx / len;
      const segsPerStrand = Math.max(8, Math.min(18, Math.round(len * 1.35)));
      const braidRadius = (0.14 + (1 - link.strength) * 0.12) * Math.min(1.25, len * 0.14);
      const thicknessBase = 0.72 + link.strength * 0.78;

      // Two counter-phased braided electric plasma filaments twisting gently between linked players
      for (let strand = 0; strand < 2; strand++) {
        const phaseOff = strand * Math.PI;
        const strandDir = strand === 0 ? 1 : -1;
        for (let s = 0; s < segsPerStrand && tetherPIdx < MAX_COOP_TETHER_PARTICLES; s++) {
          const u0 = s / segsPerStrand;
          const u1 = (s + 1) / segsPerStrand;

          const env0 = Math.sin(u0 * Math.PI);
          const env1 = Math.sin(u1 * Math.PI);
          const jitter0 =
            s === 0
              ? 0
              : Math.sin(crackleTick * 17.3 + s * 9.1 + strand * 5.7 + lIdx * 3.1) * 0.11 * env0;
          const jitter1 =
            s + 1 === segsPerStrand
              ? 0
              : Math.sin(crackleTick * 17.3 + (s + 1) * 9.1 + strand * 5.7 + lIdx * 3.1) * 0.11 * env1;

          const helix0 = u0 * Math.PI * 4.0 - tCoop * 7.5 * strandDir + phaseOff;
          const helix1 = u1 * Math.PI * 4.0 - tCoop * 7.5 * strandDir + phaseOff;
          const offLat0 = Math.sin(helix0) * braidRadius * env0 + jitter0;
          const offLat1 = Math.sin(helix1) * braidRadius * env1 + jitter1;
          const offY0 = 1.24 + Math.cos(helix0) * braidRadius * 0.75 * env0 + env0 * 0.18;
          const offY1 = 1.24 + Math.cos(helix1) * braidRadius * 0.75 * env1 + env1 * 0.18;

          _tetherPtA.set(link.x1 + dx * u0 + perpX * offLat0, offY0, link.z1 + dz * u0 + perpZ * offLat0);
          _tetherPtB.set(link.x1 + dx * u1 + perpX * offLat1, offY1, link.z1 + dz * u1 + perpZ * offLat1);

          _pos.addVectors(_tetherPtA, _tetherPtB).multiplyScalar(0.5);
          _dir.subVectors(_tetherPtB, _tetherPtA);
          const segLen = _dir.length() || 0.01;
          _dir.divideScalar(segLen);
          _quat.setFromUnitVectors(_up, _dir);

          const uMid = (u0 + u1) * 0.5;
          const pulse = 0.78 + 0.35 * Math.sin(uMid * 14.0 - tCoop * 14.0 * strandDir);
          const thick = thicknessBase * (0.65 + Math.sin(uMid * Math.PI) * 0.48) * pulse;
          _scale.set(thick, segLen * 1.08, thick);
          _mat4.compose(_pos, _quat, _scale);
          this.coopTetherParticleInst.setMatrixAt(tetherPIdx, _mat4);

          _color.copy(_tetherColA).lerp(_tetherColB, uMid);
          // Luminous plasma-white electric core highlight along the braided filaments
          _color.lerp(_introWhiteCol, strand === 0 ? 0.38 : 0.52);
          this.coopTetherParticleInst.setColorAt(tetherPIdx, _color);
          tetherPIdx++;
        }
      }

      // 3 traveling plasma-charge nodes gliding along the electric centerline
      for (let n = 0; n < 3 && tetherPIdx < MAX_COOP_TETHER_PARTICLES; n++) {
        const uNode = (n / 3 + tCoop * (0.72 + link.strength * 0.65)) % 1;
        const envN = Math.sin(uNode * Math.PI);
        _pos.set(link.x1 + dx * uNode, 1.24 + envN * 0.2, link.z1 + dz * uNode);
        _euler.set(tCoop * 6 + n, tCoop * 5, tCoop * 4);
        _quat.setFromEuler(_euler);
        const nodeSz = (1.55 + link.strength * 1.1) * (0.65 + envN * 0.45);
        _scale.set(nodeSz, nodeSz * 0.24, nodeSz);
        _mat4.compose(_pos, _quat, _scale);
        this.coopTetherParticleInst.setMatrixAt(tetherPIdx, _mat4);
        _color.copy(_tetherColA).lerp(_tetherColB, uNode).lerp(_introWhiteCol, 0.72);
        this.coopTetherParticleInst.setColorAt(tetherPIdx, _color);
        tetherPIdx++;
      }
    }
    this.syncInstancedMesh(this.coopTetherParticleInst, tetherPIdx, true);

    this.crystalPool.outline.count = 0;
    this.syncInstancedMesh(this.crystalPool.main, crysIdx, true);

    this.syncInstancedMesh(this.relicEdgeInst, relicEdgeIdx, true);
    this.syncInstancedMesh(this.relicCoreInst, relicCount, true);

    this.syncInstancedMesh(this.shadowPool, shadowIdx);

    // Multi-shape Physical Disassembly Shards & Teleport Dust Puffs
    const shardCounts = this._shardCounts;
    const shardOutlineCounts = this._shardOutlineCounts;
    const maxShardsPerShape = Math.min(MAX_SHARDS_PER_SHAPE, this.qualityConfig.maxShardsPerShape);
    const drawShardOutlines = this.smoothShardOutlineFactor > 0.02;
    for (let s = 0; s < SHARD_SHAPES.length; s++) {
      const shape = SHARD_SHAPES[s];
      shardCounts[shape] = 0;
      shardOutlineCounts[shape] = 0;
    }
    for (let i = 0; i < engine.shards.length; i++) {
      const s = engine.shards[i];
      if (!this.isWorldVisible(s.x, s.z, 1.2, s.y + 1.5, Math.min(0, s.y - 1.0))) continue;
      const idx = shardCounts[s.shape];
      if (idx >= maxShardsPerShape) continue;
      shardCounts[s.shape] = idx + 1;
      const pool = this.shardPools[s.shape];
      const fade = s.life < 0.28 ? Math.max(0.02, s.life / 0.28) : 1;
      _pos.set(s.x, s.y, s.z);
      _euler.set(s.rx, s.ry, s.rz);
      _quat.setFromEuler(_euler);
      const isGlowingSpark = s.tone === 'gold' || s.tone === 'ember' || s.tone === 'crimson';
      const isCrimsonCrit = s.tone === 'crimson';
      _scale.set(
        s.sx * fade * (isCrimsonCrit ? 0.65 : isGlowingSpark ? 0.82 : 1),
        s.sy * fade * (isCrimsonCrit ? 1.95 : isGlowingSpark ? 1.35 : 1),
        s.sz * fade * (isCrimsonCrit ? 0.65 : isGlowingSpark ? 0.82 : 1)
      );
      _mat4.compose(_pos, _quat, _scale);
      pool.main.setMatrixAt(idx, _mat4);
      if (drawShardOutlines && !isGlowingSpark) {
        const oIdx = shardOutlineCounts[s.shape]++;
        pool.outline.setMatrixAt(oIdx, _mat4);
      }
      _color.copy(
        s.tone === 'crimson'
          ? SHARD_CRIMSON
          : s.tone === 'gold'
            ? SHARD_GOLD
            : s.tone === 'glitch_dark'
              ? SHARD_GLITCH_DARK
              : s.tone === 'glitch_light'
                ? SHARD_GLITCH_LIGHT
                : s.tone === 'ember'
                  ? SHARD_EMBER
                  : s.tone === 'dust'
                    ? SHARD_DUST
                    : s.tone === 'vermilion'
                      ? SHARD_LIGHT
                      : s.tone === 'brass'
                        ? SHARD_MID
                        : SHARD_DARK
      );
      pool.main.setColorAt(idx, _color);
    }
    for (let s = 0; s < SHARD_SHAPES.length; s++) {
      const shape = SHARD_SHAPES[s];
      const pool = this.shardPools[shape];
      this.syncInstancedMesh(pool.main, shardCounts[shape], true);
      this.syncInstancedMesh(pool.outline, drawShardOutlines ? shardOutlineCounts[shape] : 0, false);
    }

    const chronosVisual = engine.chronosTimer > 0 ? Math.min(1, engine.chronosTimer / 0.8) : 0;
    this.presentFrame(vfxTime, engine.distortionPulse, chronosVisual);

    // Lightweight 2D HUD overlay canvas:
    // 1) Crisp red critical lightning beams + flowing crimson spark bursts (NO floating crit text!)
    // 2) Intentional 12m+ Pac-Man 256 kill-screen edge overflow artifacts (clean, readable, non-intrusive)
    if (this.overlayCtx) {
      const overflowIntensity = engine.getOverflowIntensity();
      const hasCritBolts = engine.critBolts.length > 0 && engine.deathPhase === 'none';
      const showOverflow = overflowIntensity > 0 && engine.deathPhase === 'none';

      if (hasCritBolts || showOverflow) {
        const ctx = this.overlayCtx;
        const cw = this.overlayCanvas.width;
        const ch = this.overlayCanvas.height;
        ctx.clearRect(0, 0, cw, ch);
        this.overlayDirty = true;
        const dpr = this.renderer.getPixelRatio();
        this.camera.updateMatrixWorld();
        ctx.save();

        // A. Red Critical Lightning Bolts — lighter, taller, shooting skyward and dissolving cleanly upward
        if (hasCritBolts) {
          const maxBolts = Math.min(engine.critBolts.length, Math.max(8, this.qualityConfig.maxCritPopups));
          const startIdx = engine.critBolts.length - maxBolts;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          for (let i = startIdx; i < engine.critBolts.length; i++) {
            const bolt = engine.critBolts[i];
            _pos.set(bolt.x, bolt.y, bolt.z).project(this.camera);
            if (_pos.z > 1) continue;
            const tx = (_pos.x * 0.5 + 0.5) * cw;
            const ty = (-_pos.y * 0.5 + 0.5) * ch;

            const seed = bolt.seed;
            const leanX = Math.sin(seed * 3.17) * 44 * dpr;
            // Much taller vertical reach (~1.85x) so lightning rises cleanly into the sky
            const boltHeight = (275 + (seed % 115)) * dpr;
            const sx = tx + leanX;
            const sy = ty - boltHeight;

            const lifeFrac = Math.max(0, Math.min(1, bolt.life / bolt.maxLife));
            const progress = 1 - lifeFrac;

            // Smooth upward launch (0..0.20) then smooth bottom-to-top detachment & upward vanish (0.15..1.0)
            const headT = Math.min(1, progress / 0.2);
            const headU = headT * headT * (3 - 2 * headT);
            const tailT = Math.max(0, Math.min(1, (progress - 0.15) / 0.85));
            const tailU = tailT * tailT * (3 - 2 * tailT);
            const span = Math.max(0.001, headU - tailU);
            const alpha = Math.pow(lifeFrac, 0.72) * Math.min(1, span * 3.2);
            if (alpha <= 0.015) continue;

            // Build deterministic 8-segment lightning polyline from impact (u=0) upward to sky (u=1)
            const segs = 8;
            const samplePoint = (u: number): [number, number] => {
              const env = Math.sin(u * Math.PI);
              const jag =
                (Math.sin(seed * 11.3 + u * segs * 5.7) * 14 +
                  Math.cos(seed * 7.1 + u * segs * 9.3) * 5.5) *
                dpr *
                env;
              return [tx + (sx - tx) * u + jag, ty + (sy - ty) * u];
            };

            const ptsX: number[] = [];
            const ptsY: number[] = [];
            const activeSteps = 7;
            for (let k = 0; k <= activeSteps; k++) {
              const u = tailU + (headU - tailU) * (k / activeSteps);
              const [px, py] = samplePoint(u);
              ptsX.push(px);
              ptsY.push(py);
            }

            const startX = ptsX[0];
            const startY = ptsY[0];
            const endX = ptsX[activeSteps];
            const endY = ptsY[activeSteps];

            // Vertical gradient along the visible rising segment: soft tail -> bright core -> seamless fade toward top
            const glowGrad = ctx.createLinearGradient(startX, startY, endX, endY);
            glowGrad.addColorStop(0.0, 'rgba(220, 38, 38, 0.0)');
            glowGrad.addColorStop(0.18, 'rgba(220, 38, 38, 0.92)');
            glowGrad.addColorStop(0.62, 'rgba(220, 38, 38, 0.55)');
            glowGrad.addColorStop(1.0, 'rgba(220, 38, 38, 0.0)');

            const boltGrad = ctx.createLinearGradient(startX, startY, endX, endY);
            boltGrad.addColorStop(0.0, 'rgba(255, 30, 56, 0.0)');
            boltGrad.addColorStop(0.16, 'rgba(255, 30, 56, 1.0)');
            boltGrad.addColorStop(0.66, 'rgba(255, 45, 72, 0.65)');
            boltGrad.addColorStop(1.0, 'rgba(255, 45, 72, 0.0)');

            const coreGrad = ctx.createLinearGradient(startX, startY, endX, endY);
            coreGrad.addColorStop(0.0, 'rgba(255, 241, 242, 0.0)');
            coreGrad.addColorStop(0.15, 'rgba(255, 241, 242, 1.0)');
            coreGrad.addColorStop(0.55, 'rgba(255, 241, 242, 0.55)');
            coreGrad.addColorStop(1.0, 'rgba(255, 241, 242, 0.0)');

            // 1. Light crimson electric aura
            ctx.globalAlpha = alpha * 0.36;
            ctx.strokeStyle = glowGrad;
            ctx.lineWidth = (4.2 * lifeFrac + 1.0) * dpr;
            ctx.beginPath();
            ctx.moveTo(ptsX[0], ptsY[0]);
            for (let k = 1; k <= activeSteps; k++) ctx.lineTo(ptsX[k], ptsY[k]);
            ctx.stroke();

            // 2. Crisp scarlet primary filament
            ctx.globalAlpha = alpha * 0.86;
            ctx.strokeStyle = boltGrad;
            ctx.lineWidth = (2.0 * lifeFrac + 0.65) * dpr;
            ctx.beginPath();
            ctx.moveTo(ptsX[0], ptsY[0]);
            for (let k = 1; k <= activeSteps; k++) ctx.lineTo(ptsX[k], ptsY[k]);
            ctx.stroke();

            // 3. Fine white-rose core filament
            ctx.globalAlpha = alpha * 0.9;
            ctx.strokeStyle = coreGrad;
            ctx.lineWidth = (0.85 * lifeFrac + 0.35) * dpr;
            ctx.beginPath();
            ctx.moveTo(ptsX[0], ptsY[0]);
            for (let k = 1; k <= activeSteps; k++) ctx.lineTo(ptsX[k], ptsY[k]);
            ctx.stroke();

            // 4. Delicate upward forked spark off mid-bolt (only while mid-bolt is visible)
            const forkU = 0.44;
            if (forkU > tailU + 0.05 && forkU < headU - 0.05) {
              const [fx0, fy0] = samplePoint(forkU);
              const forkDir = (bolt.id & 1) === 0 ? 1 : -1;
              const fx1 = fx0 + forkDir * 14 * dpr;
              const fy1 = fy0 - 24 * dpr;
              const fx2 = fx1 + forkDir * 10 * dpr;
              const fy2 = fy1 - 28 * dpr;
              const forkGrad = ctx.createLinearGradient(fx0, fy0, fx2, fy2);
              forkGrad.addColorStop(0, 'rgba(255, 30, 56, 0.85)');
              forkGrad.addColorStop(1, 'rgba(255, 30, 56, 0.0)');
              ctx.globalAlpha = alpha * 0.58;
              ctx.strokeStyle = forkGrad;
              ctx.lineWidth = 1.15 * dpr;
              ctx.beginPath();
              ctx.moveTo(fx0, fy0);
              ctx.lineTo(fx1, fy1);
              ctx.lineTo(fx2, fy2);
              ctx.stroke();
            }

            // 5. Crisp brief impact diamond (fades early as the bolt rises away)
            const impactFade = Math.max(0, 1 - progress * 2.2);
            if (impactFade > 0.02) {
              const starR = (7.5 + progress * 9) * dpr * impactFade;
              ctx.globalAlpha = impactFade * 0.85;
              ctx.fillStyle = '#FFF1F2';
              ctx.beginPath();
              ctx.moveTo(tx, ty - starR * 1.25);
              ctx.lineTo(tx + starR * 0.32, ty);
              ctx.lineTo(tx, ty + starR * 0.75);
              ctx.lineTo(tx - starR * 0.32, ty);
              ctx.closePath();
              ctx.fill();
            }

            // Light rising crimson sparks drifting upward
            const pCount = 5;
            ctx.strokeStyle = '#FF2A48';
            ctx.lineWidth = 1.25 * dpr;
            for (let p = 0; p < pCount; p++) {
              const spreadX = (Math.sin(seed * 1.9 + p * 2.4) * 26) * dpr;
              const riseDist = (16 + progress * (78 + (p % 3) * 26)) * dpr;
              const trailLen = (8 + lifeFrac * 9) * dpr;
              const px = tx + spreadX * (0.35 + progress * 0.85);
              const py2 = ty - riseDist;
              const py1 = py2 + trailLen;
              ctx.globalAlpha = alpha * (p % 2 === 0 ? 0.68 : 0.45);
              ctx.beginPath();
              ctx.moveTo(px, py1);
              ctx.lineTo(px, py2);
              ctx.stroke();
            }
          }
        }

        // B. Intentional Pac-Man 256 / Dimensional Overflow Right-Edge Kill-Screen Artifacts (12m+)
        if (showOverflow) {
          const reducedMotion =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          const stepTick = Math.floor(vfxTime * (reducedMotion ? 1.5 : 5.5));
          const cellSize = Math.round(13 * dpr);
          const colCount = Math.max(2, Math.min(6, Math.round(2 + overflowIntensity * 4)));
          const blockCount = Math.round((reducedMotion ? 8 : 16) + overflowIntensity * (reducedMotion ? 10 : 28));
          const palette = ['#00E5FF', '#FF0099', '#FACC15', '#D9F99D', '#0E0E10', '#FFFFFF'];
          const glyphs = ['0xFF', '256', '▓', '▒', '▀', '▄', '§', 'Ø', 'A9', '7F'];

          ctx.font = `900 ${Math.round(9 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          for (let b = 0; b < blockCount; b++) {
            const h1 = Math.abs(Math.sin((b + 1) * 12.9898 + stepTick * 0.73) * 43758.5453);
            const r1 = h1 - Math.floor(h1);
            const h2 = Math.abs(Math.sin((b + 3) * 78.233 + stepTick * 0.41) * 19341.123);
            const r2 = h2 - Math.floor(h2);

            const col = Math.floor(r1 * colCount);
            const bx = cw - (col + 1) * cellSize - 4 * dpr;
            const by = Math.floor((r2 * ch) / cellSize) * cellSize;
            const color = palette[(b + stepTick) % palette.length];

            ctx.globalAlpha = (0.14 + overflowIntensity * 0.34) * (1 - col / (colCount + 1.2));
            if ((b + stepTick) % 3 === 0) {
              ctx.fillStyle = color;
              ctx.fillRect(bx, by, cellSize - 2 * dpr, cellSize - 2 * dpr);
            } else {
              ctx.fillStyle = color;
              ctx.fillText(glyphs[(b + stepTick) % glyphs.length], bx + cellSize * 0.5, by + cellSize * 0.5);
            }
          }

          // Rare crisp horizontal chromatic tear hairline during high overflow (>35%)
          if (!reducedMotion && overflowIntensity > 0.35 && stepTick % 11 === 0) {
            const bandY = ((stepTick * 97) % Math.max(100, ch - 80)) + 40;
            ctx.globalAlpha = 0.22 * overflowIntensity;
            ctx.fillStyle = '#00E5FF';
            ctx.fillRect(cw * 0.55, bandY, cw * 0.45, 2 * dpr);
            ctx.fillStyle = '#FF0099';
            ctx.fillRect(cw * 0.58, bandY + 2 * dpr, cw * 0.42, 1.5 * dpr);
          }
        }

        ctx.restore();
      } else {
        this.clearOverlayIfNeeded();
      }
    }
  }

  private setBeamTransform(
    pool: THREE.InstancedMesh,
    index: number,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    width: number,
    y1 = 0.72,
    y2 = 0.72
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dy, dz) || 0.01;
    _pos.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    _dir.set(dx / len, dy / len, dz / len);
    _quat.setFromUnitVectors(_forward, _dir);
    _scale.set(width, 1, len);
    _mat4.compose(_pos, _quat, _scale);
    pool.setMatrixAt(index, _mat4);
  }

  private updateArchitecturalPlinths(
    cx: number,
    cz: number,
    arenaId: SpawnArenaId = 'base',
    arenaSeed = 1337,
    cullToIsoViewport = false
  ): void {
    if (
      !this.plinthCacheDirty &&
      arenaId === this.lastPlinthArena &&
      arenaSeed === this.lastPlinthSeed &&
      cullToIsoViewport === this.lastPlinthCull &&
      Math.abs(cx - this.lastPlinthX) < 0.25 &&
      Math.abs(cz - this.lastPlinthZ) < 0.25
    ) {
      return;
    }
    this.plinthCacheDirty = false;
    this.lastPlinthX = cx;
    this.lastPlinthZ = cz;
    this.lastPlinthArena = arenaId;
    this.lastPlinthSeed = arenaSeed;
    this.lastPlinthCull = cullToIsoViewport;

    const spacing = 19;
    const baseGx = Math.floor(cx / spacing);
    const baseGz = Math.floor(cz / spacing);
    let plinthIdx = 0;
    let spireIdx = 0;
    let anchorIdx = 0;
    const propMode = this.qualityConfig.decorativeProps;
    const drawOutlines = this.qualityConfig.enemyOutlines;

    if (propMode !== 'off') {
      const minHash =
        arenaId === 'fog_desert'
          ? 10
          : arenaId === 'abyss'
            ? 7
            : arenaId === 'columns_zone'
              ? 8
              : 5;

      const cellRand = (gx: number, gz: number, salt: number): number => {
        let h = (gx * 374761393 + gz * 668265263 + (arenaSeed ^ salt) * 1442695041) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      };

      for (let gx = baseGx - 3; gx <= baseGx + 3; gx++) {
        for (let gz = baseGz - 3; gz <= baseGz + 3; gz++) {
          if (plinthIdx >= MAX_PROPS) break;
          const hash = Math.abs(Math.imul(gx * 73856093 ^ gz * 19349663, 2654435761)) % 12;
          if (hash < minHash) continue;

          const rOffX = cellRand(gx, gz, 11);
          const rOffZ = cellRand(gx, gz, 23);
          const wx = gx * spacing + (rOffX - 0.5) * 12.5;
          const wz = gz * spacing + (rOffZ - 0.5) * 12.5;
          if (cullToIsoViewport && !this.isWorldVisible(wx, wz, 4.5, 8.5)) {
            continue;
          }
          if (arenaId === 'colossal_island' && !isOnColossalTerrain(wx, wz, 2.4, arenaSeed)) {
            continue;
          }

          const rRot = cellRand(gx, gz, 37);
          const rSx = cellRand(gx, gz, 53);
          const rSz = cellRand(gx, gz, 71);
          const rSy = cellRand(gx, gz, 89);

          const yaw = rRot * Math.PI * 2;
          const sx = 0.58 + rSx * 1.05;
          const sz = 0.58 + rSz * 1.05;
          const sy = 0.48 + rSy * 1.15;

          _pos.set(wx, 0.22 * sy, wz);
          _euler.set(0, yaw, 0);
          _quat.setFromEuler(_euler);
          _scale.set(sx, sy, sz);
          _mat4.compose(_pos, _quat, _scale);
          this.pillarPool.main.setMatrixAt(plinthIdx, _mat4);
          if (drawOutlines) {
            this.pillarPool.outline.setMatrixAt(plinthIdx, _mat4);
          }
          plinthIdx++;

          if (propMode === 'full' && hash >= 8 && spireIdx < MAX_PROPS) {
            const rSpireH = cellRand(gx, gz, 107);
            const rSpireW = cellRand(gx, gz, 131);
            const rSpireRot = cellRand(gx, gz, 149);
            const spireH = 0.65 + rSpireH * 1.05;
            const spireW = 0.56 + rSpireW * 0.68;
            _pos.set(wx, 1.52 * spireH + 0.14 * sy, wz);
            _euler.set(0, rSpireRot * Math.PI * 2, 0);
            _quat.setFromEuler(_euler);
            _scale.set(spireW, spireH, spireW);
            _mat4.compose(_pos, _quat, _scale);
            this.spirePool.main.setMatrixAt(spireIdx, _mat4);
            if (drawOutlines) {
              this.spirePool.outline.setMatrixAt(spireIdx, _mat4);
            }
            spireIdx++;

            if (hash >= 10 && anchorIdx < MAX_PROPS) {
              const rAnchS = cellRand(gx, gz, 173);
              const rAnchRot = cellRand(gx, gz, 197);
              const anchS = 0.65 + rAnchS * 0.72;
              _pos.set(wx, 3.55 * spireH + 0.14 * sy, wz);
              _euler.set(0.25 + rAnchS * 0.5, rAnchRot * Math.PI * 2, 0.2 + rSpireW * 0.4);
              _quat.setFromEuler(_euler);
              _scale.setScalar(anchS);
              _mat4.compose(_pos, _quat, _scale);
              this.anchorPool.main.setMatrixAt(anchorIdx, _mat4);
              if (drawOutlines) {
                this.anchorPool.outline.setMatrixAt(anchorIdx, _mat4);
              }
              anchorIdx++;
            }
          }
        }
      }
    }
    this.syncInstancedMesh(this.pillarPool.main, plinthIdx);
    this.syncInstancedMesh(this.pillarPool.outline, drawOutlines ? plinthIdx : 0);
    this.syncInstancedMesh(this.spirePool.main, spireIdx);
    this.syncInstancedMesh(this.spirePool.outline, drawOutlines ? spireIdx : 0);
    this.syncInstancedMesh(this.anchorPool.main, anchorIdx);
    this.syncInstancedMesh(this.anchorPool.outline, drawOutlines ? anchorIdx : 0);

    // Tall Monumental Column Clusters (Columns Zone — gameplay obstacles, ALWAYS rendered)
    if (arenaId === 'columns_zone') {
      const cols = getColumnsAround(cx, cz, 95, arenaSeed, this._columnsScratch);
      let colWrite = 0;
      for (let i = 0; i < cols.length && colWrite < 144; i++) {
        const c = cols[i];
        if (cullToIsoViewport && !this.isWorldVisible(c.x, c.z, c.halfSize * 1.6 + 1.0, c.height + 1.0)) {
          continue;
        }
        _pos.set(c.x, c.height * 0.5, c.z);
        _quat.identity();
        _scale.set(c.halfSize * 2, c.height, c.halfSize * 2);
        _mat4.compose(_pos, _quat, _scale);
        this.tallColumnPool.main.setMatrixAt(colWrite, _mat4);
        if (drawOutlines) {
          this.tallColumnPool.outline.setMatrixAt(colWrite, _mat4);
        }
        colWrite++;
      }
      this.syncInstancedMesh(this.tallColumnPool.main, colWrite);
      this.syncInstancedMesh(this.tallColumnPool.outline, drawOutlines ? colWrite : 0);
    } else {
      this.syncPoolCounts(this.tallColumnPool, 0);
    }
  }

  scheduleNextTick(cb: () => void): void {
    if (this.destroyed) return;
    if (!this.isSoftwareGl) {
      this.rafOrTimerId = requestAnimationFrame(cb);
      return;
    }

    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.rafOrTimerId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.rafOrTimerId = window.setTimeout(cb, 80);
      }
    };
    this.rafOrTimerId = window.setTimeout(poll, 5);
  }

  public projectCoopLabels(engine: MonolithEngine, outLabels: ProjectedPlayerLabel[]): number {
    const coop = engine.config.coop;
    if (!coop) return 0;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return 0;
    this.camera.updateMatrixWorld();

    let count = 0;
    const writeEntry = (
      slot: number,
      pseudo: string,
      wx: number,
      wy: number,
      wz: number,
      status: ProjectedPlayerLabel['status'],
      ghostRemainSec: number,
      hpPct: number,
      tetherPct: number,
      energyCss: string,
      isLocal: boolean
    ) => {
      _pos.set(wx, wy, wz).project(this.camera);
      const sx = (_pos.x * 0.5 + 0.5) * w;
      const sy = (-_pos.y * 0.5 + 0.5) * h;
      const visible = _pos.z <= 1 && sx >= -60 && sx <= w + 60 && sy >= -40 && sy <= h + 40;
      let target = outLabels[count];
      if (!target) {
        target = {
          slot,
          pseudo,
          screenX: sx,
          screenY: sy,
          visible,
          status,
          ghostRemainSec,
          hpPct,
          tetherPct,
          energyCss,
          isLocal,
        };
        outLabels[count] = target;
      } else {
        target.slot = slot;
        target.pseudo = pseudo;
        target.screenX = sx;
        target.screenY = sy;
        target.visible = visible;
        target.status = status;
        target.ghostRemainSec = ghostRemainSec;
        target.hpPct = hpPct;
        target.tetherPct = tetherPct;
        target.energyCss = energyCss;
        target.isLocal = isLocal;
      }
      count++;
    };

    const localHpPct = engine.maxHp > 0 ? Math.round((engine.hp / engine.maxHp) * 100) : 0;
    writeEntry(
      coop.slot,
      coop.pseudo,
      engine.playerX,
      2.65 * engine.playerScale,
      engine.playerZ,
      engine.getLocalCoopStatus(),
      engine.coopGhostTimer,
      localHpPct,
      Math.round(engine.coopTetherStrength * 25),
      getEnergyColorDef(engine.config.energyColorId).css,
      true
    );

    const remotes = engine.getRemotePlayers();
    for (let i = 0; i < remotes.length && count < 9; i++) {
      const r = remotes[i];
      if (!r.connected) continue;
      writeEntry(
        r.slot,
        r.pseudo,
        r.renderX,
        2.65,
        r.renderZ,
        r.status,
        r.ghostRemainSec,
        Math.round(r.hpPct),
        0,
        getEnergyColorDef(r.energyColorId).css,
        false
      );
    }
    return count;
  }

  dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafOrTimerId);
    clearTimeout(this.rafOrTimerId);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.rtScene?.dispose();
    this.tesseractEnvMap?.dispose();
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
    this.floorTex.dispose();
    this.shadowTex.dispose();
    this.hollowShadowTex.dispose();
    this.toonGradient.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    if (this.overlayCanvas.parentNode === this.container) {
      this.container.removeChild(this.overlayCanvas);
    }
  }
}
