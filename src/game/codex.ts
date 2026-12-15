import { isDebugSandboxActive } from './debugSandbox';
import type { ArenaBestStat, CareerRecord, CodexStore, EnemyKind, SpawnArenaId, WeaponId } from './types';

const CAREER_KEY = 'hyperplan_monolith_career_v1';
const CODEX_KEY = 'hyperplan_monolith_codex_v2';

const VALID_ARENA_IDS: SpawnArenaId[] = [
  'base',
  'fog_desert',
  'columns_zone',
  'abyss',
  'colossal_island',
];

export function sanitizeArenaBest(
  raw: unknown
): Partial<Record<SpawnArenaId, ArenaBestStat>> {
  const out: Partial<Record<SpawnArenaId, ArenaBestStat>> = {};
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  for (const arenaId of VALID_ARENA_IDS) {
    const entry = obj[arenaId];
    if (!entry || typeof entry !== 'object') continue;
    const s = entry as Record<string, unknown>;
    out[arenaId] = {
      bestKills: Math.max(0, Math.min(10_000_000, Math.floor(Number(s.bestKills) || 0))),
      bestTimeSec: Math.max(0, Math.min(86_400, Math.floor(Number(s.bestTimeSec) || 0))),
      bestBosses: Math.max(0, Math.min(10_000, Math.floor(Number(s.bestBosses) || 0))),
      bestLevel: Math.max(1, Math.min(1000, Math.floor(Number(s.bestLevel) || 1))),
    };
  }
  return out;
}

export function mergeArenaBest(
  a?: Partial<Record<SpawnArenaId, ArenaBestStat>>,
  b?: Partial<Record<SpawnArenaId, ArenaBestStat>>
): Partial<Record<SpawnArenaId, ArenaBestStat>> {
  const out: Partial<Record<SpawnArenaId, ArenaBestStat>> = {};
  for (const arenaId of VALID_ARENA_IDS) {
    const sa = a?.[arenaId];
    const sb = b?.[arenaId];
    if (!sa && !sb) continue;
    out[arenaId] = {
      bestKills: Math.max(0, Math.min(10_000_000, Math.floor(Math.max(sa?.bestKills ?? 0, sb?.bestKills ?? 0)))),
      bestTimeSec: Math.max(0, Math.min(86_400, Math.floor(Math.max(sa?.bestTimeSec ?? 0, sb?.bestTimeSec ?? 0)))),
      bestBosses: Math.max(0, Math.min(10_000, Math.floor(Math.max(sa?.bestBosses ?? 0, sb?.bestBosses ?? 0)))),
      bestLevel: Math.max(1, Math.min(1000, Math.floor(Math.max(sa?.bestLevel ?? 1, sb?.bestLevel ?? 1)))),
    };
  }
  return out;
}

export function loadCareer(): CareerRecord {
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    if (!raw) {
      return {
        bestTimeSec: 0,
        bestKills: 0,
        bestLevel: 1,
        bestBosses: 0,
        totalRuns: 0,
        totalKills: 0,
        totalPlayTimeSec: 0,
        totalBosses: 0,
        arenaBest: {},
      };
    }
    const parsed = JSON.parse(raw) as Partial<CareerRecord>;
    const bestTimeSec = Math.max(0, Number(parsed.bestTimeSec) || 0);
    const bestKills = Math.max(0, Number(parsed.bestKills) || 0);
    const bestBosses = Math.max(0, Number(parsed.bestBosses) || 0);
    return {
      bestTimeSec,
      bestKills,
      bestLevel: Math.max(1, Number(parsed.bestLevel) || 1),
      bestBosses,
      totalRuns: Math.max(0, Number(parsed.totalRuns) || 0),
      totalKills: Math.max(bestKills, Number(parsed.totalKills) || 0),
      totalPlayTimeSec: Math.max(bestTimeSec, Number(parsed.totalPlayTimeSec) || 0),
      totalBosses: Math.max(bestBosses, Number(parsed.totalBosses) || 0),
      arenaBest: sanitizeArenaBest(parsed.arenaBest),
    };
  } catch {
    return {
      bestTimeSec: 0,
      bestKills: 0,
      bestLevel: 1,
      bestBosses: 0,
      totalRuns: 0,
      totalKills: 0,
      totalPlayTimeSec: 0,
      totalBosses: 0,
      arenaBest: {},
    };
  }
}

export function saveCareer(record: CareerRecord): void {
  if (isDebugSandboxActive()) return;
  try {
    localStorage.setItem(CAREER_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCodex(): CodexStore {
  try {
    const raw = localStorage.getItem(CODEX_KEY);
    if (!raw) {
      return {
        discoveredEnemies: ['tetra_dart'],
        claimedEnemies: [],
        awakenedWeapons: [],
        discoveredSynergies: [],
        recentDimensions: ['INFINITY', 'PRISM', 'MANIFOLD'],
      };
    }
    const parsed = JSON.parse(raw) as Partial<CodexStore>;
    return {
      discoveredEnemies: parsed.discoveredEnemies ?? ['tetra_dart'],
      claimedEnemies: parsed.claimedEnemies ?? [],
      awakenedWeapons: parsed.awakenedWeapons ?? [],
      discoveredSynergies: parsed.discoveredSynergies ?? [],
      recentDimensions: parsed.recentDimensions?.length
        ? parsed.recentDimensions
        : ['INFINITY', 'PRISM', 'MANIFOLD'],
    };
  } catch {
    return {
      discoveredEnemies: ['tetra_dart'],
      claimedEnemies: [],
      awakenedWeapons: [],
      discoveredSynergies: [],
      recentDimensions: ['INFINITY', 'PRISM', 'MANIFOLD'],
    };
  }
}

export function saveCodex(codex: CodexStore): void {
  if (isDebugSandboxActive()) return;
  try {
    localStorage.setItem(CODEX_KEY, JSON.stringify(codex));
  } catch {
    // Ignore storage quota errors
  }
}

export function claimCodexEnemyReward(
  current: CodexStore,
  kind: EnemyKind
): { codex: CodexStore; newlyClaimed: boolean } {
  const discovered = current.discoveredEnemies ?? ['tetra_dart'];
  const claimed = current.claimedEnemies ?? [];
  if (!discovered.includes(kind) || claimed.includes(kind)) {
    return { codex: current, newlyClaimed: false };
  }
  const next: CodexStore = {
    ...current,
    claimedEnemies: [...claimed, kind],
  };
  saveCodex(next);
  return { codex: next, newlyClaimed: true };
}

export function mergeCodexDiscovery(
  current: CodexStore,
  enemies: EnemyKind[],
  awakened: WeaponId[],
  synergyIds: string[],
  dimensionWord: string
): CodexStore {
  const next: CodexStore = {
    discoveredEnemies: Array.from(new Set([...current.discoveredEnemies, ...enemies])),
    claimedEnemies: current.claimedEnemies ?? [],
    awakenedWeapons: Array.from(new Set([...current.awakenedWeapons, ...awakened])),
    discoveredSynergies: Array.from(new Set([...current.discoveredSynergies, ...synergyIds])),
    recentDimensions: Array.from(new Set([dimensionWord, ...current.recentDimensions])).slice(0, 6),
  };

  saveCodex(next);

  return next;
}
