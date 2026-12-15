import { isConstellationSkillUnlocked } from './progression';
import { isDebugSandboxActive } from './debugSandbox';
import type { MeritBonuses, MeritSkillDef, MeritSkillId, MeritStore, MeritTier } from './types';

const MERIT_STORAGE_KEY = 'hyperplan_merits_v1';

export const MERIT_KILLS_COST = 200;
export const MERIT_POWERFUL_COST = 6;
export const MERIT_ULTIMATE_COST = 2;

export const MERIT_MAX_CAPS: Record<MeritTier, number> = {
  normal: 50,
  powerful: 10,
  ultimate: 5,
};

export const MERIT_TIER_WEIGHT: Record<MeritTier, number> = {
  normal: 1, // 2^0
  powerful: 4, // 2^2
  ultimate: 8, // 2^3
};

export const MERIT_TIER_META: Record<
  MeritTier,
  {
    label: string;
    shortLabel: string;
    multiplierText: string;
    coreHex: string;
    glowHex: string;
  }
> = {
  normal: {
    label: 'Normal Merit',
    shortLabel: 'Normal',
    multiplierText: '×1',
    coreHex: '#2DD4BF',
    glowHex: '#10B981',
  },
  powerful: {
    label: 'Powerful Merit',
    shortLabel: 'Powerful',
    multiplierText: '×4',
    coreHex: '#38BDF8',
    glowHex: '#0EA5E9',
  },
  ultimate: {
    label: 'Ultimate Merit',
    shortLabel: 'Ultimate',
    multiplierText: '×8',
    coreHex: '#D946EF',
    glowHex: '#A855F7',
  },
};

export const MERIT_SKILL_ORDER: MeritSkillId[] = [
  'vitality',
  'might',
  'haste',
  'velocity',
  'amplitude',
  'compression',
  'siphon',
  'pact_swarm',
  'pact_ascension',
  'pact_void',
];

// 10 Luminous Astral Stars positioned cleanly on the West Wing (X < -10) of the 3D Sanctuary
export const MERIT_SKILLS: Record<MeritSkillId, MeritSkillDef> = {
  vitality: {
    id: 'vitality',
    name: 'Étoile de Vie',
    shortName: 'PV Max',
    category: 'core',
    maxSlots: 5,
    unitLabel: '+8% PV Max',
    description: 'Plus de PV max pour survivre plus longtemps.',
    perUnitSummary: '+8% PV max / unité (×1 · ×4 · ×8)',
    accentHex: '#16A34A',
    glowHex: '#22C55E',
    posX: 50,
    posY: 22,
    worldX: -19.5,
    worldZ: -11.5,
  },
  might: {
    id: 'might',
    name: 'Étoile de Force',
    shortName: 'Dégâts',
    category: 'core',
    maxSlots: 5,
    unitLabel: '+6% Dégâts',
    description: 'Booste les dégâts de toutes vos armes.',
    perUnitSummary: '+6% dégâts globaux / unité',
    accentHex: '#E11D48',
    glowHex: '#FB7185',
    posX: 29,
    posY: 30,
    worldX: -27.5,
    worldZ: -6.5,
  },
  haste: {
    id: 'haste',
    name: 'Étoile de Cadence',
    shortName: 'Cadence',
    category: 'core',
    maxSlots: 5,
    unitLabel: '+4% Cadence',
    description: 'Toutes vos armes tirent et frappent plus vite.',
    perUnitSummary: '+4% vitesse d’attaque / unité',
    accentHex: '#CA8A04',
    glowHex: '#FACC15',
    posX: 71,
    posY: 30,
    worldX: -12.0,
    worldZ: -6.5,
  },
  velocity: {
    id: 'velocity',
    name: 'Étoile Cinétique',
    shortName: 'Vitesse',
    category: 'core',
    maxSlots: 4,
    unitLabel: '+4% Vitesse',
    description: 'Accélère vos déplacements pour esquiver et collecter.',
    perUnitSummary: '+4% vitesse / unité',
    accentHex: '#3F3F46',
    glowHex: '#94A3B8',
    posX: 15,
    posY: 48,
    worldX: -31.5,
    worldZ: 0.5,
  },
  amplitude: {
    id: 'amplitude',
    name: 'Étoile d’Amplitude',
    shortName: 'Zone',
    category: 'core',
    maxSlots: 4,
    unitLabel: '+4.5% Zone',
    description: 'Agrandit rayons, fouets, ondes et explosions.',
    perUnitSummary: '+4.5% portée & rayon / unité',
    accentHex: '#0284C7',
    glowHex: '#38BDF8',
    posX: 85,
    posY: 48,
    worldX: -9.5,
    worldZ: 0.5,
  },
  compression: {
    id: 'compression',
    name: 'Compression 4D',
    shortName: 'Taille',
    category: 'core',
    maxSlots: 3,
    unitLabel: '-4% Taille',
    description: 'Réduit votre taille et hitbox pour passer entre les tirs.',
    perUnitSummary: '-4% taille & hitbox / unité (cap -45%)',
    accentHex: '#18181B',
    glowHex: '#64748B',
    posX: 36,
    posY: 49,
    worldX: -24.0,
    worldZ: 0.5,
  },
  siphon: {
    id: 'siphon',
    name: 'Siphon & Aimant',
    shortName: 'Régen',
    category: 'core',
    maxSlots: 4,
    unitLabel: '+0.3 PV/s · +6% Aimant',
    description: 'Régénère vos PV en continu et aspire l’XP de loin.',
    perUnitSummary: '+0.3 PV/s +6% aimant / unité',
    accentHex: '#059669',
    glowHex: '#34D399',
    posX: 64,
    posY: 49,
    worldX: -15.5,
    worldZ: 0.5,
  },
  pact_swarm: {
    id: 'pact_swarm',
    name: 'Pacte de la Nuée',
    shortName: 'Nuée & XP',
    category: 'pact',
    maxSlots: 3,
    unitLabel: '+12% Ennemis · +16% XP',
    description: 'Fait apparaître plus d’ennemis = plus d’XP et de Polygones.',
    perUnitSummary: '+12% ennemis · +16% XP / unité',
    accentHex: '#D97706',
    glowHex: '#FBBF24',
    posX: 24,
    posY: 66,
    worldX: -27.5,
    worldZ: 8.5,
  },
  pact_ascension: {
    id: 'pact_ascension',
    name: 'Pacte d’Ascension',
    shortName: 'Élites & Relances',
    category: 'pact',
    maxSlots: 2,
    unitLabel: '+8% Élites · +Relances',
    description: 'Plus d’élites, plus d’XP et des relances bonus en partie.',
    perUnitSummary: '+8% élites · +12% XP · +1/+2/+3 relances',
    accentHex: '#DB2777',
    glowHex: '#F472B6',
    posX: 50,
    posY: 67,
    worldX: -19.5,
    worldZ: 11.5,
  },
  pact_void: {
    id: 'pact_void',
    name: 'Pacte du Prisme Noir',
    shortName: 'Risque & Force',
    category: 'pact',
    maxSlots: 3,
    unitLabel: '+10% Dégâts · +12% PV Ennemis',
    description: 'Enormes dégâts et zone contre des ennemis plus tenaces.',
    perUnitSummary: '+10% DMG, +8% zone · +12% PV ennemis',
    accentHex: '#7C3AED',
    glowHex: '#A78BFA',
    posX: 76,
    posY: 66,
    worldX: -12.0,
    worldZ: 8.5,
  },
};

export const CONSTELLATION_EDGES: Array<[MeritSkillId, MeritSkillId]> = [
  ['vitality', 'might'],
  ['vitality', 'haste'],
  ['might', 'velocity'],
  ['might', 'compression'],
  ['haste', 'amplitude'],
  ['haste', 'siphon'],
  ['compression', 'siphon'],
  ['velocity', 'pact_swarm'],
  ['compression', 'pact_swarm'],
  ['compression', 'pact_ascension'],
  ['siphon', 'pact_ascension'],
  ['siphon', 'pact_void'],
  ['amplitude', 'pact_void'],
  ['pact_swarm', 'pact_ascension'],
  ['pact_ascension', 'pact_void'],
];

function createEmptySockets(): Record<MeritSkillId, MeritTier[]> {
  return {
    vitality: [],
    might: [],
    haste: [],
    velocity: [],
    amplitude: [],
    compression: [],
    siphon: [],
    pact_swarm: [],
    pact_ascension: [],
    pact_void: [],
  };
}

export function createDefaultMeritStore(): MeritStore {
  return {
    killBank: 0,
    reserve: {
      normal: 0,
      powerful: 0,
      ultimate: 0,
    },
    sockets: createEmptySockets(),
  };
}

function sanitizeTierArray(arr: unknown, maxLen: number): MeritTier[] {
  if (!Array.isArray(arr)) return [];
  const valid: MeritTier[] = [];
  for (const item of arr) {
    if (item === 'normal' || item === 'powerful' || item === 'ultimate') {
      valid.push(item);
      if (valid.length >= maxLen) break;
    }
  }
  return valid;
}

export function getTotalMeritCounts(store: MeritStore): Record<MeritTier, number> {
  const counts: Record<MeritTier, number> = {
    normal: store.reserve.normal,
    powerful: store.reserve.powerful,
    ultimate: store.reserve.ultimate,
  };
  for (const id of MERIT_SKILL_ORDER) {
    for (const tier of store.sockets[id]) {
      counts[tier]++;
    }
  }
  return counts;
}

export function clampMeritStoreToCaps(store: MeritStore): MeritStore {
  const used: Record<MeritTier, number> = { normal: 0, powerful: 0, ultimate: 0 };
  const clampedSockets = createEmptySockets();

  for (const id of MERIT_SKILL_ORDER) {
    const kept: MeritTier[] = [];
    for (const tier of store.sockets[id]) {
      if (kept.length >= MERIT_SKILLS[id].maxSlots) break;
      if (used[tier] < MERIT_MAX_CAPS[tier]) {
        kept.push(tier);
        used[tier]++;
      }
    }
    clampedSockets[id] = kept;
  }

  return {
    killBank: Math.max(0, Math.floor(store.killBank)),
    reserve: {
      normal: Math.max(0, Math.min(store.reserve.normal, MERIT_MAX_CAPS.normal - used.normal)),
      powerful: Math.max(
        0,
        Math.min(store.reserve.powerful, MERIT_MAX_CAPS.powerful - used.powerful)
      ),
      ultimate: Math.max(
        0,
        Math.min(store.reserve.ultimate, MERIT_MAX_CAPS.ultimate - used.ultimate)
      ),
    },
    sockets: clampedSockets,
  };
}

export function loadMeritStore(): MeritStore {
  try {
    const raw = localStorage.getItem(MERIT_STORAGE_KEY);
    if (!raw) return createDefaultMeritStore();
    const parsed = JSON.parse(raw) as Partial<MeritStore>;
    const sockets = createEmptySockets();
    for (const id of MERIT_SKILL_ORDER) {
      sockets[id] = sanitizeTierArray(parsed.sockets?.[id], MERIT_SKILLS[id].maxSlots);
    }
    return clampMeritStoreToCaps({
      killBank: Math.max(0, Math.floor(Number(parsed.killBank) || 0)),
      reserve: {
        normal: Math.max(0, Math.floor(Number(parsed.reserve?.normal) || 0)),
        powerful: Math.max(0, Math.floor(Number(parsed.reserve?.powerful) || 0)),
        ultimate: Math.max(0, Math.floor(Number(parsed.reserve?.ultimate) || 0)),
      },
      sockets,
    });
  } catch {
    return createDefaultMeritStore();
  }
}

export function saveMeritStore(store: MeritStore): MeritStore {
  const clamped = clampMeritStoreToCaps(store);
  if (isDebugSandboxActive()) return clamped;
  try {
    localStorage.setItem(MERIT_STORAGE_KEY, JSON.stringify(clamped));
  } catch {
    // Ignore storage quota errors
  }
  return clamped;
}

export function addKillsToMeritBank(store: MeritStore, kills: number): MeritStore {
  const safeKills = Math.max(0, Math.floor(kills));
  if (safeKills <= 0) return store;
  return saveMeritStore({
    ...store,
    killBank: store.killBank + safeKills,
  });
}

export function forgeNormalMerit(store: MeritStore): MeritStore {
  const totals = getTotalMeritCounts(store);
  if (store.killBank < MERIT_KILLS_COST || totals.normal >= MERIT_MAX_CAPS.normal) return store;
  return saveMeritStore({
    ...store,
    killBank: store.killBank - MERIT_KILLS_COST,
    reserve: {
      ...store.reserve,
      normal: store.reserve.normal + 1,
    },
  });
}

export function forgePowerfulMerit(store: MeritStore): MeritStore {
  const totals = getTotalMeritCounts(store);
  if (store.reserve.normal < MERIT_POWERFUL_COST || totals.powerful >= MERIT_MAX_CAPS.powerful) {
    return store;
  }
  return saveMeritStore({
    ...store,
    reserve: {
      ...store.reserve,
      normal: store.reserve.normal - MERIT_POWERFUL_COST,
      powerful: store.reserve.powerful + 1,
    },
  });
}

export function forgeUltimateMerit(store: MeritStore): MeritStore {
  const totals = getTotalMeritCounts(store);
  if (store.reserve.powerful < MERIT_ULTIMATE_COST || totals.ultimate >= MERIT_MAX_CAPS.ultimate) {
    return store;
  }
  return saveMeritStore({
    ...store,
    reserve: {
      ...store.reserve,
      powerful: store.reserve.powerful - MERIT_ULTIMATE_COST,
      ultimate: store.reserve.ultimate + 1,
    },
  });
}

export function socketMeritOrb(
  store: MeritStore,
  skillId: MeritSkillId,
  tier: MeritTier
): MeritStore {
  if (store.reserve[tier] <= 0) return store;
  const current = store.sockets[skillId];
  if (current.length >= MERIT_SKILLS[skillId].maxSlots) return store;
  return saveMeritStore({
    ...store,
    reserve: {
      ...store.reserve,
      [tier]: store.reserve[tier] - 1,
    },
    sockets: {
      ...store.sockets,
      [skillId]: [...current, tier],
    },
  });
}

export function unsocketMeritOrb(
  store: MeritStore,
  skillId: MeritSkillId,
  slotIdx: number
): MeritStore {
  const current = store.sockets[skillId];
  if (slotIdx < 0 || slotIdx >= current.length) return store;
  const tier = current[slotIdx];
  const nextSlots = current.filter((_, i) => i !== slotIdx);
  return saveMeritStore({
    ...store,
    reserve: {
      ...store.reserve,
      [tier]: store.reserve[tier] + 1,
    },
    sockets: {
      ...store.sockets,
      [skillId]: nextSlots,
    },
  });
}

export function moveSocketedMeritOrb(
  store: MeritStore,
  fromSkillId: MeritSkillId,
  fromIdx: number,
  toSkillId: MeritSkillId
): MeritStore {
  if (fromSkillId === toSkillId) return store;
  const sourceSlots = store.sockets[fromSkillId];
  const targetSlots = store.sockets[toSkillId];
  if (fromIdx < 0 || fromIdx >= sourceSlots.length) return store;
  if (targetSlots.length >= MERIT_SKILLS[toSkillId].maxSlots) return store;

  const movedTier = sourceSlots[fromIdx];
  return saveMeritStore({
    ...store,
    sockets: {
      ...store.sockets,
      [fromSkillId]: sourceSlots.filter((_, i) => i !== fromIdx),
      [toSkillId]: [...targetSlots, movedTier],
    },
  });
}

export function unsocketAllMerits(store: MeritStore): MeritStore {
  let normal = store.reserve.normal;
  let powerful = store.reserve.powerful;
  let ultimate = store.reserve.ultimate;

  for (const id of MERIT_SKILL_ORDER) {
    for (const tier of store.sockets[id]) {
      if (tier === 'normal') normal++;
      else if (tier === 'powerful') powerful++;
      else ultimate++;
    }
  }

  return saveMeritStore({
    ...store,
    reserve: { normal, powerful, ultimate },
    sockets: createEmptySockets(),
  });
}

export function getSkillPowerUnits(slots: MeritTier[]): number {
  let total = 0;
  for (const t of slots) {
    total += MERIT_TIER_WEIGHT[t];
  }
  return total;
}

export function countSocketedByTier(slots: MeritTier[]): Record<MeritTier, number> {
  const counts: Record<MeritTier, number> = { normal: 0, powerful: 0, ultimate: 0 };
  for (const t of slots) counts[t]++;
  return counts;
}

export function formatSkillLiveEffect(
  skillId: MeritSkillId,
  slots: MeritTier[],
  lang: 'fr' | 'en' = 'fr'
): string {
  const p = getSkillPowerUnits(slots);
  if (p === 0) return lang === 'fr' ? 'Aucun orbe serti' : 'No orb socketed';

  switch (skillId) {
    case 'vitality':
      return lang === 'fr' ? `+${p * 8}% PV max` : `+${p * 8}% max HP`;
    case 'might':
      return lang === 'fr' ? `+${p * 6}% dégâts` : `+${p * 6}% damage`;
    case 'haste':
      return lang === 'fr' ? `+${p * 4}% cadence` : `+${p * 4}% cadence`;
    case 'velocity':
      return lang === 'fr' ? `+${p * 4}% vitesse` : `+${p * 4}% speed`;
    case 'amplitude': {
      const val = (p * 4.5).toFixed(1).replace(/\.0$/, '');
      return lang === 'fr' ? `+${val}% zone` : `+${val}% radius`;
    }
    case 'compression': {
      const pct = Math.min(45, p * 4);
      return lang === 'fr' ? `-${pct}% taille & hitbox` : `-${pct}% scale & hitbox`;
    }
    case 'siphon': {
      const reg = (p * 0.3).toFixed(2).replace(/\.?0+$/, '');
      return lang === 'fr'
        ? `+${reg} PV/s · +${p * 6}% aimant`
        : `+${reg} HP/s · +${p * 6}% magnet`;
    }
    case 'pact_swarm':
      return lang === 'fr'
        ? `+${p * 12}% ennemis · +${p * 16}% XP`
        : `+${p * 12}% enemies · +${p * 16}% XP`;
    case 'pact_ascension': {
      const rerolls = slots.reduce(
        (acc, t) => acc + (t === 'ultimate' ? 3 : t === 'powerful' ? 2 : 1),
        0
      );
      return lang === 'fr'
        ? `+${p * 8}% élites · +${p * 12}% XP · +${rerolls} relance${rerolls > 1 ? 's' : ''}`
        : `+${p * 8}% elites · +${p * 12}% XP · +${rerolls} reroll${rerolls > 1 ? 's' : ''}`;
    }
    case 'pact_void':
      return lang === 'fr'
        ? `+${p * 10}% dégâts · +${p * 8}% zone (+${p * 12}% PV ennemis)`
        : `+${p * 10}% damage · +${p * 8}% radius (+${p * 12}% enemy HP)`;
  }
}

export function formatSkillShortBadge(
  skillId: MeritSkillId,
  slots: MeritTier[],
  lang: 'fr' | 'en' = 'fr'
): string {
  const p = getSkillPowerUnits(slots);
  if (p === 0) return `0/${MERIT_SKILLS[skillId].maxSlots}`;

  switch (skillId) {
    case 'vitality':
      return lang === 'fr' ? `+${p * 8}% PV` : `+${p * 8}% HP`;
    case 'might':
      return `+${p * 6}% DMG`;
    case 'haste':
      return lang === 'fr' ? `+${p * 4}% Cad.` : `+${p * 4}% Rate`;
    case 'velocity':
      return lang === 'fr' ? `+${p * 4}% Vit.` : `+${p * 4}% Spd`;
    case 'amplitude':
      return lang === 'fr'
        ? `+${Math.round(p * 4.5)}% Zone`
        : `+${Math.round(p * 4.5)}% Area`;
    case 'compression':
      return lang === 'fr'
        ? `-${Math.min(45, p * 4)}% Taille`
        : `-${Math.min(45, p * 4)}% Size`;
    case 'siphon':
      return lang === 'fr'
        ? `+${(p * 0.3).toFixed(1)} PV/s`
        : `+${(p * 0.3).toFixed(1)} HP/s`;
    case 'pact_swarm':
      return `+${p * 16}% XP`;
    case 'pact_ascension':
      return `+${p * 12}% XP`;
    case 'pact_void':
      return `+${p * 10}% DMG`;
  }
}

export function computeMeritBonuses(store: MeritStore, accountLevel = 100): MeritBonuses {
  const units = (id: MeritSkillId) =>
    isConstellationSkillUnlocked(id, accountLevel) ? getSkillPowerUnits(store.sockets[id]) : 0;

  const pVit = units('vitality');
  const pMight = units('might');
  const pHaste = units('haste');
  const pVel = units('velocity');
  const pAmp = units('amplitude');
  const pComp = units('compression');
  const pSiphon = units('siphon');
  const pSwarm = units('pact_swarm');
  const pAsc = units('pact_ascension');
  const pVoid = units('pact_void');

  const extraRerolls = isConstellationSkillUnlocked('pact_ascension', accountLevel)
    ? store.sockets.pact_ascension.reduce(
        (acc, t) => acc + (t === 'ultimate' ? 3 : t === 'powerful' ? 2 : 1),
        0
      )
    : 0;

  return {
    hpMult: 1 + pVit * 0.08,
    damageMult: 1 + pMight * 0.06 + pVoid * 0.1,
    reloadBonus: pHaste * 0.04,
    speedMult: 1 + pVel * 0.04,
    areaMult: 1 + pAmp * 0.045 + pVoid * 0.08,
    playerScale: Math.max(0.55, 1 - Math.min(0.45, pComp * 0.04)),
    regenPerSec: pSiphon * 0.3,
    magnetMult: 1 + pSiphon * 0.06,
    enemySpawnMult: 1 + pSwarm * 0.12,
    xpMult: 1 + pSwarm * 0.16 + pAsc * 0.12,
    eliteChanceBonus: pAsc * 0.08,
    extraRerolls,
    enemyHpMult: 1 + pVoid * 0.12,
    enemySpeedMult: 1 + pVoid * 0.05,
  };
}
