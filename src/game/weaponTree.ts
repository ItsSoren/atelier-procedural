import { WEAPON_DEFS, WEAPON_ORDER } from './catalog';
import { isDebugSandboxActive } from './debugSandbox';
import { saveMeritStore } from './merits';
import type {
  AbilityRarity,
  MeritStore,
  UltimateVariantId,
  WeaponId,
  WeaponMasteryBonus,
  WeaponTreeStore,
  WeaponVariantDef,
  WeaponVariantId,
} from './types';

export const WEAPON_TREE_STORAGE_KEY = 'magic_geometry_weapon_tree_v1';
export const MAX_WEAPON_MASTERY_RANK = 10;

// Every weapon starts with its 1st (signature) ultimate unlocked AND the matching parent variant
// that leads to that ultimate — so every weapon logically starts at 2/X.
export const DEFAULT_UNLOCKED_VARIANTS: readonly WeaponVariantId[] = (() => {
  const list: WeaponVariantId[] = [];
  for (const w of WEAPON_ORDER) {
    const def = WEAPON_DEFS[w];
    const vars = def.variants ?? [];
    if (vars.length === 0) continue;
    const firstUltId = def.ultimates[0]?.id;
    const parentVar =
      (firstUltId ? vars.find((v) => v.ultimateIds.includes(firstUltId)) : undefined) ?? vars[0];
    if (parentVar && !list.includes(parentVar.id)) {
      list.push(parentVar.id);
    }
  }
  return list;
})();

// Every weapon has its 1st (signature) ultimate unlocked by default;
// remaining ultimates require unlocking their parent variant first and spending Polygons.
export function getDefaultUnlockedUltimates(): UltimateVariantId[] {
  const list: UltimateVariantId[] = [];
  for (const w of WEAPON_ORDER) {
    const firstUlt = WEAPON_DEFS[w].ultimates[0];
    if (firstUlt) list.push(firstUlt.id);
  }
  return list;
}

export function isDefaultUnlockedVariant(variantId: WeaponVariantId): boolean {
  return DEFAULT_UNLOCKED_VARIANTS.includes(variantId);
}

export function isDefaultUnlockedUltimate(
  weaponId: WeaponId,
  ultimateId: UltimateVariantId
): boolean {
  return WEAPON_DEFS[weaponId].ultimates[0]?.id === ultimateId;
}

export function getPrerequisiteVariantsForUltimate(
  weaponId: WeaponId,
  ultimateId: UltimateVariantId
): WeaponVariantDef[] {
  const vars = WEAPON_DEFS[weaponId].variants ?? [];
  return vars.filter((v) => v.ultimateIds.includes(ultimateId));
}

export function hasUltimatePrerequisiteMet(
  store: WeaponTreeStore | undefined,
  weaponId: WeaponId,
  ultimateId: UltimateVariantId
): boolean {
  if (isDefaultUnlockedUltimate(weaponId, ultimateId)) return true;
  const parents = getPrerequisiteVariantsForUltimate(weaponId, ultimateId);
  if (parents.length === 0) return true;
  return parents.some((v) => isVariantUnlocked(store, v.id));
}

// Economy calibrated to ~4-5 hours total gameplay to 100%:
// - ~18,500 Polygons (kills) to unlock ALL remaining Variants & Ultimates (~1.5-2h)
// - ~34,000 Polygons for all 65 Merit Orbs (~2-2.5h)
// - ~195,000 Polygons across 19 weapons x 10 permanent mastery ranks -> ~247,500 Polygons total (4.5h)!
const VARIANT_COST_BY_RARITY: Record<AbilityRarity, number> = {
  common: 120,
  rare: 200,
  epic: 280,
};

const ULTIMATE_COST_BY_RARITY: Record<AbilityRarity, number> = {
  common: 180,
  rare: 260,
  epic: 360,
};

// Base 10-rank mastery curve calibrated to ~10,500 Polygons per weapon (~4-5h completion)
const BASE_MASTERY_RANK_COSTS: readonly number[] = [
  35,
  75,
  150,
  280,
  480,
  780,
  1200,
  1750,
  2450,
  3300,
];

const MASTERY_RARITY_SCALE: Record<AbilityRarity, number> = {
  common: 0.85,
  rare: 1.0,
  epic: 1.15,
};

export function getVariantCost(weaponId: WeaponId, variantId: WeaponVariantId): number {
  if (isDefaultUnlockedVariant(variantId)) return 0;
  const rarity: AbilityRarity = WEAPON_DEFS[weaponId].rarity ?? 'common';
  return VARIANT_COST_BY_RARITY[rarity];
}

export function getUltimateCost(weaponId: WeaponId, ultimateId: UltimateVariantId): number {
  if (isDefaultUnlockedUltimate(weaponId, ultimateId)) return 0;
  const rarity: AbilityRarity = WEAPON_DEFS[weaponId].rarity ?? 'common';
  return ULTIMATE_COST_BY_RARITY[rarity];
}

export function getWeaponMasteryRankCost(weaponId: WeaponId, currentRank: number): number {
  if (currentRank >= MAX_WEAPON_MASTERY_RANK) return 0;
  const base = BASE_MASTERY_RANK_COSTS[Math.max(0, Math.min(MAX_WEAPON_MASTERY_RANK - 1, currentRank))];
  const rarity: AbilityRarity = WEAPON_DEFS[weaponId].rarity ?? 'common';
  return Math.round((base * MASTERY_RARITY_SCALE[rarity]) / 10) * 10;
}

function createZeroWeaponRanks(): Record<WeaponId, number> {
  const ranks = {} as Record<WeaponId, number>;
  for (const w of WEAPON_ORDER) {
    ranks[w] = 0;
  }
  return ranks;
}

export function createDefaultWeaponTreeStore(): WeaponTreeStore {
  return {
    unlockedVariants: [...DEFAULT_UNLOCKED_VARIANTS],
    unlockedUltimates: getDefaultUnlockedUltimates(),
    weaponRanks: createZeroWeaponRanks(),
  };
}

export function sanitizeWeaponTreeStore(raw: Partial<WeaponTreeStore> | null | undefined): WeaponTreeStore {
  const defaults = createDefaultWeaponTreeStore();
  if (!raw) return defaults;

  const validVariants = new Set<WeaponVariantId>(defaults.unlockedVariants);
  const allVariantIds = new Set<WeaponVariantId>();
  const allUltimateIds = new Set<UltimateVariantId>();
  for (const w of WEAPON_ORDER) {
    const def = WEAPON_DEFS[w];
    if (def.variants) {
      for (const v of def.variants) allVariantIds.add(v.id);
    }
    for (const u of def.ultimates) allUltimateIds.add(u.id);
  }

  if (Array.isArray(raw.unlockedVariants)) {
    for (const v of raw.unlockedVariants) {
      if (allVariantIds.has(v as WeaponVariantId)) {
        validVariants.add(v as WeaponVariantId);
      }
    }
  }

  const validUltimates = new Set<UltimateVariantId>(defaults.unlockedUltimates);
  if (Array.isArray(raw.unlockedUltimates)) {
    for (const u of raw.unlockedUltimates) {
      if (allUltimateIds.has(u as UltimateVariantId)) {
        validUltimates.add(u as UltimateVariantId);
      }
    }
  }

  const ranks = createZeroWeaponRanks();
  if (raw.weaponRanks && typeof raw.weaponRanks === 'object') {
    for (const w of WEAPON_ORDER) {
      const n = Math.floor(Number(raw.weaponRanks[w]) || 0);
      ranks[w] = Math.max(0, Math.min(MAX_WEAPON_MASTERY_RANK, n));
    }
  }

  return {
    unlockedVariants: Array.from(validVariants),
    unlockedUltimates: Array.from(validUltimates),
    weaponRanks: ranks,
  };
}

export function loadWeaponTreeStore(): WeaponTreeStore {
  try {
    const raw = localStorage.getItem(WEAPON_TREE_STORAGE_KEY);
    if (!raw) return createDefaultWeaponTreeStore();
    return sanitizeWeaponTreeStore(JSON.parse(raw) as Partial<WeaponTreeStore>);
  } catch {
    return createDefaultWeaponTreeStore();
  }
}

export function saveWeaponTreeStore(store: WeaponTreeStore): WeaponTreeStore {
  const clean = sanitizeWeaponTreeStore(store);
  if (isDebugSandboxActive()) return clean;
  try {
    localStorage.setItem(WEAPON_TREE_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
  return clean;
}

export function isVariantUnlocked(store: WeaponTreeStore | undefined, variantId: WeaponVariantId): boolean {
  if (isDefaultUnlockedVariant(variantId)) return true;
  if (!store) return false;
  return store.unlockedVariants.includes(variantId);
}

export function isUltimateUnlocked(
  store: WeaponTreeStore | undefined,
  weaponId: WeaponId,
  ultimateId: UltimateVariantId
): boolean {
  if (isDefaultUnlockedUltimate(weaponId, ultimateId)) return true;
  if (!store) return false;
  return store.unlockedUltimates.includes(ultimateId);
}

export function getWeaponMasteryBonus(
  store: WeaponTreeStore | undefined,
  weaponId: WeaponId
): WeaponMasteryBonus {
  const rank = store ? Math.max(0, Math.min(MAX_WEAPON_MASTERY_RANK, store.weaponRanks[weaponId] ?? 0)) : 0;
  return {
    rank,
    damageMult: 1 + rank * 0.04,
    reloadBonus: rank * 0.02,
    areaMult: 1 + rank * 0.015,
  };
}

export function purchaseWeaponVariant(
  tree: WeaponTreeStore,
  meritStore: MeritStore,
  weaponId: WeaponId,
  variantId: WeaponVariantId
): { tree: WeaponTreeStore; meritStore: MeritStore; bought: boolean } {
  if (isVariantUnlocked(tree, variantId)) {
    return { tree, meritStore, bought: false };
  }
  const cost = getVariantCost(weaponId, variantId);
  if (meritStore.killBank < cost) {
    return { tree, meritStore, bought: false };
  }
  const nextMerit = saveMeritStore({
    ...meritStore,
    killBank: meritStore.killBank - cost,
  });
  const nextTree = saveWeaponTreeStore({
    ...tree,
    unlockedVariants: [...tree.unlockedVariants, variantId],
  });
  return { tree: nextTree, meritStore: nextMerit, bought: true };
}

export function purchaseWeaponUltimate(
  tree: WeaponTreeStore,
  meritStore: MeritStore,
  weaponId: WeaponId,
  ultimateId: UltimateVariantId
): { tree: WeaponTreeStore; meritStore: MeritStore; bought: boolean } {
  if (isUltimateUnlocked(tree, weaponId, ultimateId)) {
    return { tree, meritStore, bought: false };
  }
  if (!hasUltimatePrerequisiteMet(tree, weaponId, ultimateId)) {
    return { tree, meritStore, bought: false };
  }
  const cost = getUltimateCost(weaponId, ultimateId);
  if (meritStore.killBank < cost) {
    return { tree, meritStore, bought: false };
  }
  const nextMerit = saveMeritStore({
    ...meritStore,
    killBank: meritStore.killBank - cost,
  });
  const nextTree = saveWeaponTreeStore({
    ...tree,
    unlockedUltimates: [...tree.unlockedUltimates, ultimateId],
  });
  return { tree: nextTree, meritStore: nextMerit, bought: true };
}

export function purchaseWeaponMasteryRank(
  tree: WeaponTreeStore,
  meritStore: MeritStore,
  weaponId: WeaponId
): { tree: WeaponTreeStore; meritStore: MeritStore; bought: boolean } {
  const curr = tree.weaponRanks[weaponId] ?? 0;
  if (curr >= MAX_WEAPON_MASTERY_RANK) {
    return { tree, meritStore, bought: false };
  }
  const cost = getWeaponMasteryRankCost(weaponId, curr);
  if (meritStore.killBank < cost) {
    return { tree, meritStore, bought: false };
  }
  const nextMerit = saveMeritStore({
    ...meritStore,
    killBank: meritStore.killBank - cost,
  });
  const nextTree = saveWeaponTreeStore({
    ...tree,
    weaponRanks: {
      ...tree.weaponRanks,
      [weaponId]: curr + 1,
    },
  });
  return { tree: nextTree, meritStore: nextMerit, bought: true };
}

export function getWeaponNodeUnlockStats(
  tree: WeaponTreeStore,
  weaponId: WeaponId
): {
  unlockedVariants: number;
  totalVariants: number;
  unlockedUltimates: number;
  totalUltimates: number;
  rank: number;
  maxRank: number;
  hasAffordable: boolean;
} {
  const def = WEAPON_DEFS[weaponId];
  const variants = def.variants ?? [];
  const unlockedVariants = variants.filter((v) => isVariantUnlocked(tree, v.id)).length;
  const unlockedUltimates = def.ultimates.filter((u) => isUltimateUnlocked(tree, weaponId, u.id)).length;
  return {
    unlockedVariants,
    totalVariants: variants.length,
    unlockedUltimates,
    totalUltimates: def.ultimates.length,
    rank: tree.weaponRanks[weaponId] ?? 0,
    maxRank: MAX_WEAPON_MASTERY_RANK,
    hasAffordable: false,
  };
}

export function getWeaponTreeSummary(tree: WeaponTreeStore): {
  unlockedVariants: number;
  totalVariants: number;
  unlockedUltimates: number;
  totalUltimates: number;
  totalRanks: number;
  maxTotalRanks: number;
  unlockCompletionPct: number;
  grandCompletionPct: number;
} {
  let unlockedVariants = 0;
  let totalVariants = 0;
  let unlockedUltimates = 0;
  let totalUltimates = 0;
  let totalRanks = 0;
  const maxTotalRanks = WEAPON_ORDER.length * MAX_WEAPON_MASTERY_RANK;

  for (const w of WEAPON_ORDER) {
    const def = WEAPON_DEFS[w];
    const vars = def.variants ?? [];
    totalVariants += vars.length;
    unlockedVariants += vars.filter((v) => isVariantUnlocked(tree, v.id)).length;
    totalUltimates += def.ultimates.length;
    unlockedUltimates += def.ultimates.filter((u) => isUltimateUnlocked(tree, w, u.id)).length;
    totalRanks += tree.weaponRanks[w] ?? 0;
  }

  const unlockTotal = totalVariants + totalUltimates;
  const unlockDone = unlockedVariants + unlockedUltimates;
  const grandTotal = unlockTotal + maxTotalRanks;
  const grandDone = unlockDone + totalRanks;

  return {
    unlockedVariants,
    totalVariants,
    unlockedUltimates,
    totalUltimates,
    totalRanks,
    maxTotalRanks,
    unlockCompletionPct: unlockTotal > 0 ? Math.round((unlockDone / unlockTotal) * 100) : 100,
    grandCompletionPct: grandTotal > 0 ? Math.round((grandDone / grandTotal) * 100) : 100,
  };
}

export interface SanctuaryWeaponNode {
  weaponId: WeaponId;
  worldX: number;
  worldZ: number;
  tier: 'common' | 'rare' | 'epic';
  stage: 1 | 2 | 3 | 4;
}

// East Wing of the 3D Sanctuary (X > +15 -> +84):
// Grand directional "Tree of Trees" progressing cleanly from Common roots -> Rare specialists -> Epic arcs -> Apex Singularities
export const SANCTUARY_WEAPON_NODES: readonly SanctuaryWeaponNode[] = [
  // Stage 1 — Common Trunk & Canopy (6 Common weapons interconnected at base)
  { weaponId: 'lance', worldX: 16.5, worldZ: 0.0, tier: 'common', stage: 1 },
  { weaponId: 'disc', worldX: 25.0, worldZ: -12.0, tier: 'common', stage: 1 },
  { weaponId: 'star_boomerang', worldX: 26.0, worldZ: 0.0, tier: 'common', stage: 1 },
  { weaponId: 'whip', worldX: 25.0, worldZ: 12.0, tier: 'common', stage: 1 },
  { weaponId: 'quake', worldX: 34.0, worldZ: -22.5, tier: 'common', stage: 1 },
  { weaponId: 'trail', worldX: 34.0, worldZ: 22.5, tier: 'common', stage: 1 },

  // Stage 2 — Rare Specialists (6 Rare weapons)
  { weaponId: 'tesseract_mines', worldX: 47.0, worldZ: -26.0, tier: 'rare', stage: 2 },
  { weaponId: 'laser', worldX: 46.5, worldZ: -15.5, tier: 'rare', stage: 2 },
  { weaponId: 'orbit', worldX: 46.5, worldZ: -5.2, tier: 'rare', stage: 2 },
  { weaponId: 'arc', worldX: 46.5, worldZ: 5.2, tier: 'rare', stage: 2 },
  { weaponId: 'scythe', worldX: 46.5, worldZ: 15.5, tier: 'rare', stage: 2 },
  { weaponId: 'guillotine', worldX: 47.0, worldZ: 26.0, tier: 'rare', stage: 2 },

  // Stage 3 — Epic Powerhouses (4 Epic weapons)
  { weaponId: 'familiar', worldX: 65.5, worldZ: -19.5, tier: 'epic', stage: 3 },
  { weaponId: 'mortar', worldX: 65.5, worldZ: -6.5, tier: 'epic', stage: 3 },
  { weaponId: 'pylon', worldX: 65.5, worldZ: 6.5, tier: 'epic', stage: 3 },
  { weaponId: 'vortex', worldX: 65.5, worldZ: 19.5, tier: 'epic', stage: 3 },

  // Stage 4 — Apex Singularities (3 endgame pinnacle Epic weapons)
  { weaponId: 'pendulum', worldX: 83.5, worldZ: -13.0, tier: 'epic', stage: 4 },
  { weaponId: 'diapason', worldX: 83.5, worldZ: 0.0, tier: 'epic', stage: 4 },
  { weaponId: 'minkowski', worldX: 83.5, worldZ: 13.0, tier: 'epic', stage: 4 },
];

export const SANCTUARY_WEAPON_TIER_ANCHORS: ReadonlyArray<{
  stage: 1 | 2 | 3 | 4;
  worldX: number;
  worldZ: number;
  labelFr: string;
  labelEn: string;
  accentHex: string;
}> = [
  { stage: 1, worldX: 25.0, worldZ: -29.0, labelFr: 'I · COMMUNES', labelEn: 'I · COMMON', accentHex: '#3F3F46' },
  { stage: 2, worldX: 46.5, worldZ: -31.5, labelFr: 'II · RARES', labelEn: 'II · RARE', accentHex: '#0284C7' },
  { stage: 3, worldX: 65.5, worldZ: -27.5, labelFr: 'III · ÉPIQUES', labelEn: 'III · EPIC', accentHex: '#7C3AED' },
  { stage: 4, worldX: 83.5, worldZ: -21.5, labelFr: 'IV · APEX', labelEn: 'IV · APEX', accentHex: '#D97706' },
];

export const SANCTUARY_WEAPON_NODE_MAP: Record<WeaponId, SanctuaryWeaponNode> = (() => {
  const m = {} as Record<WeaponId, SanctuaryWeaponNode>;
  for (const n of SANCTUARY_WEAPON_NODES) {
    m[n.weaponId] = n;
  }
  return m;
})();

// Directional macro Tree-of-Trees conduits: Common cluster interconnected -> Rare tier -> Epic tier -> Apex pinnacle
export const SANCTUARY_WEAPON_EDGES: ReadonlyArray<[WeaponId, WeaponId]> = [
  // Stage 1: Common weapons linked together at the base trunk
  ['lance', 'disc'],
  ['lance', 'star_boomerang'],
  ['lance', 'whip'],
  ['disc', 'star_boomerang'],
  ['star_boomerang', 'whip'],
  ['disc', 'quake'],
  ['whip', 'trail'],

  // Stage 1 -> Stage 2: Common branches feeding Rare specialists
  ['quake', 'tesseract_mines'],
  ['quake', 'laser'],
  ['disc', 'laser'],
  ['disc', 'orbit'],
  ['star_boomerang', 'orbit'],
  ['star_boomerang', 'arc'],
  ['whip', 'arc'],
  ['whip', 'scythe'],
  ['trail', 'scythe'],
  ['trail', 'guillotine'],

  // Stage 2 -> Stage 3: Rare branches converging into Epic powerhouses
  ['tesseract_mines', 'familiar'],
  ['laser', 'familiar'],
  ['laser', 'mortar'],
  ['orbit', 'mortar'],
  ['orbit', 'pylon'],
  ['arc', 'pylon'],
  ['scythe', 'pylon'],
  ['scythe', 'vortex'],
  ['guillotine', 'vortex'],

  // Stage 3 -> Stage 4: Epic pillars ascending to Apex singularities
  ['familiar', 'pendulum'],
  ['mortar', 'pendulum'],
  ['mortar', 'diapason'],
  ['pylon', 'diapason'],
  ['pylon', 'minkowski'],
  ['vortex', 'minkowski'],
];
