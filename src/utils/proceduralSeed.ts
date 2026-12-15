export interface ProceduralSpell {
  name: string;
  formula: string;
  damage: number;
  cooldownSec: string;
  projectiles: number;
  behavior: string;
}

export interface ProceduralRunBlueprint {
  dimension: string;
  biome: {
    name: string;
    layout: string;
    hazard: string;
  };
  worldLaw: {
    title: string;
    effect: string;
    tradeoff: string;
  };
  enemyMutation: {
    archetype: string;
    trait: string;
    densityCurve: string;
  };
  boss: {
    name: string;
    phaseOne: string;
    phaseTwo: string;
  };
  starterSpells: ProceduralSpell[];
}

function hashDimension(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(val: number): () => number {
  let a = val >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)];
}

const BIOMES = [
  {
    name: 'Astrolabe Observatory',
    layout: 'Rotating celestial brass rings forming concentric orbits around the center',
    hazard: 'Periodic gravity wells that bend trajectories and pull in shards',
  },
  {
    name: 'Kaleidoscope Nebula',
    layout: '8-axis symmetric prismatic floors whose tessellations pulse with each wave',
    hazard: 'Spectral refractions that double any projectile crossing a mirror axis',
  },
  {
    name: 'Penrose Tessellation',
    layout: 'Aperiodic mathematical tiling without repetition, bordered by golden spirals',
    hazard: 'Overcharged geometric vertices that trigger laser rosettes when crossed',
  },
  {
    name: 'Astral Archipelago',
    layout: 'Pastel polyhedral islets linked by unstable energy bridges across the void',
    hazard: 'Slow drift of platforms requiring constant navigation of chokepoints',
  },
  {
    name: 'Op-Art Moire Chamber',
    layout: 'Black-and-silver hyperbolic grids creating corridors of optical distortion',
    hazard: 'Kinetic acceleration zones boosting both fire rate and swarm velocity',
  },
  {
    name: 'Singularity Clockwork',
    layout: 'Colossal astronomical gears rotating slowly around a central singularity',
    hazard: 'Gear conjunction every 45 s unleashing a temporal shockwave',
  },
  {
    name: 'Fractured Necropolis',
    layout: 'Shattered monolith pillars arranged in an irregular grid of tactical chokepoints',
    hazard: 'Energy fissures opening every 45 s that repel nearby swarms',
  },
  {
    name: 'Brutalist Sector 09',
    layout: 'Modular concrete slabs, ventilation grids, and dormant prism turrets',
    hazard: 'Sector power surges allowing you to hijack a turret on contact',
  },
] as const;

const WORLD_LAWS = [
  {
    title: 'Law of Resonance',
    effect: 'Every 4th cast duplicates the weapon pulse with +35% radius',
    tradeoff: 'Elites gain a reactive shield that detonates on death',
  },
  {
    title: 'Inverted Gravity',
    effect: 'Projectiles curve their trajectory toward the densest enemy cluster',
    tradeoff: 'Waves encircle 25% faster starting at minute 3',
  },
  {
    title: 'Unstable Alchemy',
    effect: 'Uncollected XP shards fuse into supercharged geometric crystals',
    tradeoff: 'Enemies passing through a crystal become frenzied',
  },
  {
    title: 'Temporal Echo',
    effect: 'Standing still for 1.2 s leaves a phantom that recasts your weapons',
    tradeoff: 'Telegraphed impact zones appear beneath your position',
  },
  {
    title: 'Kinetic Overclock',
    effect: 'Continuous movement charges a cadence multiplier up to ×1.6',
    tradeoff: 'Passive regeneration is converted into radial shock discharges',
  },
] as const;

const SPELL_CORES = [
  { name: 'Geodesic Arc', baseDmg: 28, cd: 1.4, proj: 2 },
  { name: 'Secant Blade', baseDmg: 22, cd: 1.1, proj: 3 },
  { name: 'Polyhedral Orb', baseDmg: 34, cd: 1.9, proj: 2 },
  { name: 'Axiom Sigil', baseDmg: 24, cd: 1.2, proj: 4 },
  { name: 'Vector Lance', baseDmg: 42, cd: 1.7, proj: 1 },
  { name: 'Simplex Shard', baseDmg: 19, cd: 0.9, proj: 3 },
  { name: 'Collimated Prism', baseDmg: 31, cd: 1.5, proj: 2 },
] as const;

const SPELL_VECTORS = [
  { label: 'Orbital', desc: 'orbits the tesseract at variable angular velocity' },
  { label: 'Ricochet', desc: 'bounces between 3 nearby targets' },
  { label: 'Singularity', desc: 'pulls enemies toward the point of impact' },
  { label: 'Fracture', desc: 'splits into 3 shards after the first hit' },
  { label: 'Collimated', desc: 'pierces the entire line across the plane' },
  { label: 'Boomerang', desc: 'returns to the player with doubled critical chance' },
] as const;

const SPELL_MODS = [
  { label: 'Cinder', bonusDmg: 1.2, extraProj: 0, effect: 'ignites the floor for 2 s' },
  { label: 'Echo', bonusDmg: 0.95, extraProj: 2, effect: 'triggers a delayed twin cast' },
  { label: 'Stasis', bonusDmg: 1.05, extraProj: 1, effect: 'slows targets by 35%' },
  { label: 'Siphon', bonusDmg: 1.1, extraProj: 0, effect: 'pulls in nearby XP shards' },
  { label: 'Overload', bonusDmg: 1.35, extraProj: 0, effect: 'detonates if the target is destroyed' },
] as const;

const ENEMY_MUTATIONS = [
  {
    archetype: 'Fission Swarms',
    trait: 'Medium polyhedra split into 2 swift scouts upon destruction',
    densityCurve: 'Exponential surge at 02:30 and 06:00',
  },
  {
    archetype: 'Telegraphed Phalanxes',
    trait: 'Squads charge in a straight vector after a 0.8 s visual warning',
    densityCurve: 'Rhythmic waves every 40 s',
  },
  {
    archetype: 'Phase Predators',
    trait: 'Turn translucent for 1 s before materializing on your flanks',
    densityCurve: 'Steady pressure with elite spikes',
  },
  {
    archetype: 'Harmonic Bearers',
    trait: 'Certain enemies project a velocity aura onto nearby units',
    densityCurve: 'Dense hordes with priority targets',
  },
] as const;

const BOSS_PREFIXES = ['Warden', 'Archon', 'Matrix', 'Leviathan', 'Sovereign', 'Sentinel'] as const;
const BOSS_SUFFIXES = ['of Ash', 'of the Prism', 'of Obsidian', 'of Sector Zero', 'of Eclipses', 'of the Void'] as const;
const BOSS_PHASES = [
  'Crossed laser sweep spanning the entire arena plane',
  'Summons a contracting ring of polyhedral drones',
  'Barrage of 6 telegraphed sigils with a shifting safe zone',
  'Triple charge followed by a concentric shockwave',
  'Spiral orb barrage shatterable by player projectiles',
] as const;

const WORDS = [
  'INFINITY',
  'EUCLID',
  'TESSELLATION',
  'PARALLAX',
  'HYPERCUBE',
  'GEODESIC',
  'MANIFOLD',
  'TORUS',
  'SYMMETRY',
  'VERTEX',
  'POLYHEDRON',
  'PRISM',
  'OCTAHEDRON',
  'VORONOI',
] as const;

export function generateRandomDimensionWord(): string {
  return WORDS[Math.floor(Math.random() * WORDS.length)];
}

export function buildRunFromDimension(rawWord: string): ProceduralRunBlueprint {
  const normalized = rawWord.trim().toUpperCase() || 'INFINITY';
  const rng = mulberry32(hashDimension(normalized));

  const biome = pick(rng, BIOMES);
  const worldLaw = pick(rng, WORLD_LAWS);
  const enemyMutation = pick(rng, ENEMY_MUTATIONS);

  const usedCores = new Set<string>();
  const starterSpells: ProceduralSpell[] = [];
  while (starterSpells.length < 3) {
    const core = pick(rng, SPELL_CORES);
    if (usedCores.has(core.name)) continue;
    usedCores.add(core.name);
    const vec = pick(rng, SPELL_VECTORS);
    const mod = pick(rng, SPELL_MODS);
    starterSpells.push({
      name: `${core.name} · ${vec.label}`,
      formula: `${core.name} + ${vec.label} + ${mod.label}`,
      damage: Math.round(core.baseDmg * mod.bonusDmg),
      cooldownSec: `${core.cd.toFixed(1)} s`,
      projectiles: core.proj + mod.extraProj,
      behavior: `${vec.desc}, and ${mod.effect}.`,
    });
  }

  const phaseOne = pick(rng, BOSS_PHASES);
  let phaseTwo = pick(rng, BOSS_PHASES);
  if (phaseTwo === phaseOne) {
    phaseTwo = BOSS_PHASES[(BOSS_PHASES.indexOf(phaseOne) + 1) % BOSS_PHASES.length];
  }

  return {
    dimension: normalized,
    biome: { ...biome },
    worldLaw: { ...worldLaw },
    enemyMutation: { ...enemyMutation },
    boss: {
      name: `${pick(rng, BOSS_PREFIXES)} ${pick(rng, BOSS_SUFFIXES)}`,
      phaseOne,
      phaseTwo,
    },
    starterSpells,
  };
}
