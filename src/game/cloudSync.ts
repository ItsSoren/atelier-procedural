import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type FieldValue,
} from 'firebase/firestore';
import { generateDimensionWord, hashDimensionWord } from './catalog';
import { mergeArenaBest, sanitizeArenaBest, saveCareer } from './codex';
import { isDebugSandboxActive } from './debugSandbox';
import {
  OperationType,
  auth,
  db,
  ensureFreshAuthToken,
  handleFirestoreError,
} from './firebaseClient';
import {
  MAX_ACCOUNT_LEVEL,
  computeLevelProgress,
  saveProgressionStore,
} from './progression';
import { turboWarpRelay, type TurboWarpLiveScore } from './turbowarpCloud';
import type {
  ArenaBestStat,
  CareerRecord,
  CoopMemberSnapshot,
  EnergyColorId,
  PlayerProgressionStore,
  SpawnArenaId,
  TesseractColorId,
  TesseractMaterialId,
} from './types';

export type LeaderboardSortKey =
  | 'totalKills'
  | 'totalPlayTimeSec'
  | 'totalRuns'
  | 'bestTimeSec'
  | 'totalXp';

export type LeaderboardArenaFilter = 'all' | SpawnArenaId;

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  tesseractColorId: TesseractColorId;
  energyColorId: EnergyColorId;
  accountLevel: number;
  totalXp: number;
  totalKills: number;
  totalPlayTimeSec: number;
  totalRuns: number;
  bestTimeSec: number;
  bestKills: number;
  bestLevel: number;
  bestBosses: number;
  arenaBest?: Partial<Record<SpawnArenaId, ArenaBestStat>>;
  isLiveTurboWarp?: boolean;
}

export type V2RoomVisibility = 'public' | 'private';

export interface V2RoomSummary {
  roomId: string;
  hostUid: string;
  hostName: string;
  visibility: V2RoomVisibility;
  arenaId: SpawnArenaId;
  dimensionWord: string;
  status: 'open' | 'in_game' | 'closed';
  playerCount: number;
  maxPlayers: number;
  seed: number;
  twChannelId: string;
  updatedAtMs?: number;
}

export interface SyncCloudResult {
  synced: boolean;
  reason: 'ok' | 'unchanged' | 'cooldown' | 'skipped';
  cooldownRemainingSec: number;
}

// Anti-spam & Spark Free-Tier Quota Constants
const LEADERBOARD_LIMIT = 50;
const LEADERBOARD_TTL_MS = 300_000; // 5-minute shared cache
const ROOMS_TTL_MS = 10_000; // 10s fast room discovery cache
export const QUOTA_COOLDOWN_MS = 60_000; // 60s persisted client cooldown on manual leaderboard refresh/sync
const ROOMS_REFRESH_COOLDOWN_MS = 5_000; // 5s cooldown for Co-op public room refresh
const CREATE_ROOM_COOLDOWN_MS = 8_000; // 8s cooldown for Co-op room creation
const MIN_SERVER_WRITE_SPACING_MS = 6_000; // Hard floor above firestore.rules 3s throttle to eliminate races

const SHARED_BOARD_CACHE_KEY = 'mg_leaderboard_shared_v4';
const LAST_BOARD_FETCH_TS_KEY = 'mg_cd_board_refresh_ts';
const LAST_SYNC_TS_KEY = 'mg_cd_cloud_sync_ts';
const LAST_ROOMS_FETCH_TS_KEY = 'mg_cd_rooms_refresh_ts';
const LAST_CREATE_ROOM_TS_KEY = 'mg_cd_create_room_ts';
const LAST_SYNC_HASH_KEY = 'mg_last_sync_hash_v4';
const USERS_COL = 'users_v3';
const LEADERBOARD_COL = 'leaderboard_v3';
const ROOMS_COL = 'rooms_v2';

interface CachedBoard {
  fetchedAt: number;
  entries: LeaderboardEntry[];
}

let memorySharedBoard: CachedBoard | null = null;
let memoryRoomsCache: { fetchedAt: number; rooms: V2RoomSummary[] } | null = null;
let inFlightBoardFetch: Promise<{
  entries: LeaderboardEntry[];
  fromCache: boolean;
  fetchedAt: number;
}> | null = null;
let inFlightRoomsFetch: Promise<V2RoomSummary[]> | null = null;
let inFlightSync: Promise<SyncCloudResult> | null = null;
let lastServerWriteMs = 0;

const knownExistingUsers = new Set<string>();
const knownExistingBoardEntries = new Set<string>();

export function resetCloudSyncSessionState(): void {
  knownExistingUsers.clear();
  knownExistingBoardEntries.clear();
  memoryRoomsCache = null;
  lastServerWriteMs = 0;
  try {
    localStorage.removeItem(LAST_SYNC_HASH_KEY);
  } catch {
    // Ignore storage errors
  }
}

function resolveUserEmail(user: User): string {
  const direct = (user.email ?? '').trim();
  if (direct.length >= 3) return direct.slice(0, 160);
  const fromProvider = (user.providerData?.find((p) => p.email)?.email ?? '').trim();
  if (fromProvider.length >= 3) return fromProvider.slice(0, 160);
  return '';
}

function clampRuleInt(val: unknown, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function safeRuleId(val: unknown, fallback: string, maxLen = 40): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return s.length >= 1 ? s.slice(0, maxLen) : fallback;
}

function extractFirestoreCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '').toLowerCase();
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return msg.toLowerCase();
}

async function upsertCloudDoc(params: {
  docRef: ReturnType<typeof doc>;
  path: string;
  uid: string;
  knownSet: Set<string>;
  payload: Record<string, unknown>;
}): Promise<void> {
  const { docRef, path, uid, knownSet, payload } = params;

  if (!knownSet.has(uid)) {
    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) knownSet.add(uid);
    } catch (error) {
      const code = extractFirestoreCode(error);
      // If getDoc fails with permission-denied or offline, surface clean error
      if (!code.includes('not-found')) {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  }

  const { uid: _omitUid, ...updateFields } = payload;

  if (knownSet.has(uid)) {
    try {
      await updateDoc(docRef, updateFields as Record<string, FieldValue | string | number | object>);
      return;
    } catch (error) {
      const code = extractFirestoreCode(error);
      if (code.includes('not-found')) {
        // Document was removed or reset — create it cleanly once
        knownSet.delete(uid);
        try {
          await setDoc(docRef, { ...payload, createdAt: serverTimestamp() });
          knownSet.add(uid);
          return;
        } catch (retryErr) {
          handleFirestoreError(retryErr, OperationType.CREATE, path);
        }
      }
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(docRef, { ...payload, createdAt: serverTimestamp() });
      knownSet.add(uid);
      return;
    } catch (error) {
      const code = extractFirestoreCode(error);
      if (code.includes('permission-denied') || code.includes('already-exists')) {
        // Check if doc actually already exists (createdAt immutability rejects setDoc on existing doc)
        try {
          const checkSnap = await getDoc(docRef);
          if (checkSnap.exists()) {
            knownSet.add(uid);
            await updateDoc(docRef, updateFields as Record<string, FieldValue | string | number | object>);
            return;
          }
        } catch (retryErr) {
          handleFirestoreError(retryErr, OperationType.UPDATE, path);
        }
      }
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

function readTimestamp(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    const val = raw ? Number(raw) : 0;
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

function writeTimestamp(key: string, ts: number): void {
  try {
    localStorage.setItem(key, String(ts));
  } catch {
    // Ignore storage quota errors
  }
}

function computeRemainingCooldownSec(key: string, cooldownMs = QUOTA_COOLDOWN_MS): number {
  const lastTs = readTimestamp(key);
  if (lastTs <= 0) return 0;
  const remaining = cooldownMs - (Date.now() - lastTs);
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

export function getBoardRefreshCooldownSec(): number {
  return computeRemainingCooldownSec(LAST_BOARD_FETCH_TS_KEY);
}

export function getSyncCooldownSec(): number {
  return computeRemainingCooldownSec(LAST_SYNC_TS_KEY);
}

export function getRoomsRefreshCooldownSec(): number {
  return computeRemainingCooldownSec(LAST_ROOMS_FETCH_TS_KEY, ROOMS_REFRESH_COOLDOWN_MS);
}

export function getCreateRoomCooldownSec(): number {
  return computeRemainingCooldownSec(LAST_CREATE_ROOM_TS_KEY, CREATE_ROOM_COOLDOWN_MS);
}

export function getEntrySortMetric(
  entry: LeaderboardEntry,
  sortKey: LeaderboardSortKey,
  arenaFilter: LeaderboardArenaFilter = 'all'
): number {
  if (arenaFilter !== 'all') {
    const ab = entry.arenaBest?.[arenaFilter];
    if (!ab) return -1;
    switch (sortKey) {
      case 'totalKills':
        return ab.bestKills;
      case 'bestTimeSec':
      case 'totalPlayTimeSec':
        return ab.bestTimeSec;
      case 'totalRuns':
        return ab.bestBosses;
      case 'totalXp':
        return ab.bestLevel;
    }
  }
  return entry[sortKey] ?? 0;
}

export function sortLeaderboardEntries(
  entries: LeaderboardEntry[],
  sortKey: LeaderboardSortKey,
  arenaFilter: LeaderboardArenaFilter = 'all'
): LeaderboardEntry[] {
  return [...entries].sort((a, b) => {
    const va = getEntrySortMetric(a, sortKey, arenaFilter);
    const vb = getEntrySortMetric(b, sortKey, arenaFilter);
    if (vb !== va) return vb - va;
    if (arenaFilter !== 'all') {
      const ba = a.arenaBest?.[arenaFilter];
      const bb = b.arenaBest?.[arenaFilter];
      const timeDiff = (bb?.bestTimeSec ?? -1) - (ba?.bestTimeSec ?? -1);
      if (timeDiff !== 0) return timeDiff;
      const killDiff = (bb?.bestKills ?? -1) - (ba?.bestKills ?? -1);
      if (killDiff !== 0) return killDiff;
    }
    if (b.totalXp !== a.totalXp) return b.totalXp - a.totalXp;
    return b.totalKills - a.totalKills;
  });
}

function hashUidTag(uid: string): string {
  let h = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const num = (Math.abs(h) % 89_999_999) + 10_000_000;
  return String(num).padStart(8, '0');
}

export function mergeTurboWarpScoresIntoEntries(
  entries: LeaderboardEntry[],
  liveScores: TurboWarpLiveScore[]
): LeaderboardEntry[] {
  if (!liveScores.length) return entries;
  const merged = entries.map((e) => ({
    ...e,
    arenaBest: e.arenaBest ? { ...e.arenaBest } : {},
  }));

  for (const live of liveScores) {
    const idx = merged.findIndex(
      (e) =>
        hashUidTag(e.uid) === live.uidTag ||
        e.displayName.trim().toLowerCase() === live.displayName.trim().toLowerCase()
    );

    const liveArenaStat: ArenaBestStat = {
      bestKills: live.arenaBestKills,
      bestTimeSec: live.arenaBestTimeSec,
      bestBosses: live.arenaBestBosses,
      bestLevel: live.arenaBestLevel,
    };
    const hasArenaStat =
      liveArenaStat.bestKills > 0 ||
      liveArenaStat.bestTimeSec > 0 ||
      liveArenaStat.bestBosses > 0;

    if (idx >= 0) {
      const cur = merged[idx];
      const nextArenaBest = hasArenaStat
        ? mergeArenaBest(cur.arenaBest, { [live.arenaId]: liveArenaStat })
        : cur.arenaBest;
      merged[idx] = {
        ...cur,
        accountLevel: Math.max(cur.accountLevel, live.accountLevel),
        totalXp: Math.max(cur.totalXp, live.totalXp),
        totalKills: Math.max(cur.totalKills, live.totalKills),
        totalPlayTimeSec: Math.max(cur.totalPlayTimeSec, live.totalPlayTimeSec),
        totalRuns: Math.max(cur.totalRuns, live.totalRuns),
        bestTimeSec: Math.max(cur.bestTimeSec, live.bestTimeSec),
        bestKills: Math.max(cur.bestKills, live.bestKills),
        bestLevel: Math.max(cur.bestLevel, live.bestLevel),
        bestBosses: Math.max(cur.bestBosses, live.bestBosses),
        arenaBest: nextArenaBest,
        isLiveTurboWarp: true,
      };
    } else {
      merged.push({
        uid: `tw_${live.uidTag}`,
        displayName: live.displayName,
        tesseractColorId: live.tesseractColorId,
        energyColorId: live.energyColorId,
        accountLevel: live.accountLevel,
        totalXp: live.totalXp,
        totalKills: live.totalKills,
        totalPlayTimeSec: live.totalPlayTimeSec,
        totalRuns: live.totalRuns,
        bestTimeSec: live.bestTimeSec,
        bestKills: live.bestKills,
        bestLevel: live.bestLevel,
        bestBosses: live.bestBosses,
        arenaBest: hasArenaStat ? { [live.arenaId]: liveArenaStat } : {},
        isLiveTurboWarp: true,
      });
    }
  }
  return merged;
}

const PLAYER_PSEUDO_STORAGE_KEY = 'magic_geometry_pseudo_v2';

export function sanitizePlayerPseudo(rawName: string | null | undefined, fallbackEmail?: string | null): string {
  const emailBase = fallbackEmail ? fallbackEmail.split('@')[0] : 'Geometer';
  const cleaned = (rawName || emailBase || 'Geometer')
    .replace(/[^\p{L}\p{N}_\- ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned.length >= 2 ? cleaned : 'Geometer';
}

export function getPlayerPseudo(fallbackUser?: User | null): string {
  try {
    const saved = localStorage.getItem(PLAYER_PSEUDO_STORAGE_KEY);
    if (saved && saved.trim().length >= 2) {
      return sanitizePlayerPseudo(saved, fallbackUser?.email);
    }
  } catch {
    // Ignore storage errors
  }
  return sanitizePlayerPseudo(fallbackUser?.displayName, fallbackUser?.email);
}

export function savePlayerPseudo(rawName: string, fallbackEmail?: string | null): string {
  const clean = sanitizePlayerPseudo(rawName, fallbackEmail);
  try {
    localStorage.setItem(PLAYER_PSEUDO_STORAGE_KEY, clean);
  } catch {
    // Ignore storage errors
  }
  return clean;
}

function sanitizeDisplayName(rawName: string | null | undefined, email?: string | null): string {
  const saved = (() => {
    try {
      return localStorage.getItem(PLAYER_PSEUDO_STORAGE_KEY);
    } catch {
      return null;
    }
  })();
  const fallback = email ? email.split('@')[0] : 'Geometer';
  const base = (saved || rawName || fallback || 'Geometer').trim().replace(/\s+/g, ' ');
  return base.slice(0, 36) || 'Geometer';
}

function readLocalSharedBoardCache(): CachedBoard | null {
  try {
    const raw = localStorage.getItem(SHARED_BOARD_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedBoard;
    if (!Array.isArray(parsed.entries) || typeof parsed.fetchedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalSharedBoardCache(cache: CachedBoard): void {
  try {
    localStorage.setItem(SHARED_BOARD_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

function upsertEntryInLocalSharedCache(entry: LeaderboardEntry): void {
  const existing = memorySharedBoard ?? readLocalSharedBoardCache();
  if (!existing) return;
  const idx = existing.entries.findIndex((e) => e.uid === entry.uid);
  const nextEntries =
    idx >= 0
      ? existing.entries.map((e, i) => (i === idx ? entry : e))
      : [...existing.entries, entry];
  const updated: CachedBoard = {
    fetchedAt: existing.fetchedAt,
    entries: nextEntries.slice(0, LEADERBOARD_LIMIT + 1),
  };
  memorySharedBoard = updated;
  writeLocalSharedBoardCache(updated);
}

function serializeArenaBestFingerprint(
  arenaBest?: Partial<Record<SpawnArenaId, ArenaBestStat>>
): string {
  if (!arenaBest) return '';
  const keys = (Object.keys(arenaBest) as SpawnArenaId[]).sort();
  return keys
    .map((k) => {
      const s = arenaBest[k];
      if (!s) return '';
      return `${k}:${s.bestKills},${s.bestTimeSec},${s.bestBosses},${s.bestLevel}`;
    })
    .filter(Boolean)
    .join(';');
}

function computeSyncFingerprint(params: {
  uid: string;
  displayName: string;
  progression: PlayerProgressionStore;
  career: CareerRecord;
}): string {
  const { uid, displayName, progression, career } = params;
  return [
    uid,
    displayName,
    Math.floor(progression.totalXp),
    progression.level,
    progression.selectedTesseractColor,
    progression.selectedTesseractMaterial,
    progression.selectedEnergyColor,
    progression.selectedArena,
    Math.floor(Math.max(career.bestKills, career.totalKills ?? 0)),
    Math.floor(Math.max(career.bestTimeSec, career.totalPlayTimeSec ?? 0)),
    Math.floor(career.totalRuns),
    Math.floor(career.bestTimeSec),
    Math.floor(career.bestKills),
    Math.floor(career.bestLevel),
    Math.floor(career.bestBosses),
    serializeArenaBestFingerprint(career.arenaBest),
  ].join('|');
}

export async function hydrateFromCloudOnLogin(params: {
  user: User;
  localProgression: PlayerProgressionStore;
  localCareer: CareerRecord;
}): Promise<{
  progression: PlayerProgressionStore;
  career: CareerRecord;
}> {
  const { user, localProgression, localCareer } = params;
  if (isDebugSandboxActive()) {
    return { progression: localProgression, career: localCareer };
  }
  const tokenReady = await ensureFreshAuthToken(user);
  if (!tokenReady) {
    return { progression: localProgression, career: localCareer };
  }

  let cloudData: Record<string, unknown> | null = null;

  try {
    const snap = await getDoc(doc(db, USERS_COL, user.uid));
    if (snap.exists()) {
      cloudData = snap.data() as Record<string, unknown>;
      knownExistingUsers.add(user.uid);
    }
  } catch (error) {
    console.warn('Hydration cloud fetch warning (falling back to local state):', error);
  }

  const cloudTotalXp = Math.max(0, Math.floor(Number(cloudData?.totalXp) || 0));
  const mergedTotalXp = Math.max(localProgression.totalXp, cloudTotalXp);
  const { level: mergedLevel } = computeLevelProgress(mergedTotalXp);

  const mergedProgression: PlayerProgressionStore = saveProgressionStore({
    ...localProgression,
    totalXp: mergedTotalXp,
    level: Math.min(MAX_ACCOUNT_LEVEL, mergedLevel),
    selectedTesseractColor:
      localProgression.totalXp >= cloudTotalXp
        ? localProgression.selectedTesseractColor
        : ((cloudData?.selectedTesseractColor as TesseractColorId) ??
            localProgression.selectedTesseractColor),
    selectedTesseractMaterial:
      localProgression.totalXp >= cloudTotalXp
        ? localProgression.selectedTesseractMaterial
        : ((cloudData?.selectedTesseractMaterial as TesseractMaterialId) ??
            localProgression.selectedTesseractMaterial),
    selectedEnergyColor:
      localProgression.totalXp >= cloudTotalXp
        ? localProgression.selectedEnergyColor
        : ((cloudData?.selectedEnergyColor as EnergyColorId) ??
            localProgression.selectedEnergyColor),
    selectedArena:
      localProgression.totalXp >= cloudTotalXp
        ? localProgression.selectedArena
        : ((cloudData?.selectedArena as SpawnArenaId) ?? localProgression.selectedArena),
  });

  const localTotalKills = Math.max(localCareer.bestKills, localCareer.totalKills ?? 0);
  const localTotalPlayTime = Math.max(localCareer.bestTimeSec, localCareer.totalPlayTimeSec ?? 0);
  const localTotalBosses = Math.max(localCareer.bestBosses, localCareer.totalBosses ?? 0);

  const cloudArenaBest = sanitizeArenaBest(cloudData?.arenaBest);
  const mergedArenaBest = mergeArenaBest(localCareer.arenaBest, cloudArenaBest);

  const mergedCareer: CareerRecord = {
    bestTimeSec: Math.max(localCareer.bestTimeSec, Number(cloudData?.bestTimeSec) || 0),
    bestKills: Math.max(localCareer.bestKills, Number(cloudData?.bestKills) || 0),
    bestLevel: Math.max(localCareer.bestLevel, Number(cloudData?.bestLevel) || 1),
    bestBosses: Math.max(localCareer.bestBosses, Number(cloudData?.bestBosses) || 0),
    totalRuns: Math.max(localCareer.totalRuns, Number(cloudData?.totalRuns) || 0),
    totalKills: Math.max(localTotalKills, Number(cloudData?.totalKills) || 0),
    totalPlayTimeSec: Math.max(localTotalPlayTime, Number(cloudData?.totalPlayTimeSec) || 0),
    totalBosses: localTotalBosses,
    arenaBest: mergedArenaBest,
  };
  saveCareer(mergedCareer);

  // Only write on login if user has no cloud record yet or local had strictly higher progress
  const needsSyncWrite =
    !cloudData ||
    mergedTotalXp > cloudTotalXp ||
    (mergedCareer.totalKills ?? 0) > (Number(cloudData?.totalKills) || 0) ||
    mergedCareer.totalRuns > (Number(cloudData?.totalRuns) || 0) ||
    serializeArenaBestFingerprint(mergedArenaBest) !==
      serializeArenaBestFingerprint(cloudArenaBest);

  if (needsSyncWrite) {
    try {
      await syncProfileAndLeaderboard({
        user,
        progression: mergedProgression,
        career: mergedCareer,
        allowInitialCreate: !cloudData,
        bypassCooldown: true,
      });
    } catch (error) {
      console.warn('Initial cloud sync deferred (local state preserved):', error);
    }
  } else {
    // Record fingerprint so we don't redundantly re-write unchanged data
    const displayName = sanitizeDisplayName(user.displayName, user.email);
    try {
      localStorage.setItem(
        LAST_SYNC_HASH_KEY,
        computeSyncFingerprint({
          uid: user.uid,
          displayName,
          progression: mergedProgression,
          career: mergedCareer,
        })
      );
    } catch {
      // Ignore
    }
  }

  return { progression: mergedProgression, career: mergedCareer };
}

export function publishLiveScoreToTurboWarp(params: {
  uid: string;
  displayName: string;
  progression: PlayerProgressionStore;
  career: CareerRecord;
  arenaId?: SpawnArenaId;
}): void {
  if (isDebugSandboxActive()) return;
  const { uid, displayName, progression, career } = params;
  const arenaId = params.arenaId ?? progression.selectedArena ?? 'base';
  const totalKills = Math.max(career.bestKills, career.totalKills ?? 0);
  const totalPlayTimeSec = Math.max(career.bestTimeSec, career.totalPlayTimeSec ?? 0);
  const arenaStat = career.arenaBest?.[arenaId];
  turboWarpRelay.publishLiveScore({
    uid,
    displayName,
    tesseractColorId: progression.selectedTesseractColor,
    energyColorId: progression.selectedEnergyColor,
    accountLevel: Math.max(1, Math.min(MAX_ACCOUNT_LEVEL, progression.level)),
    totalXp: Math.max(0, Math.floor(progression.totalXp)),
    totalKills,
    totalPlayTimeSec,
    totalRuns: Math.max(0, Math.floor(career.totalRuns)),
    bestTimeSec: Math.max(0, Math.floor(career.bestTimeSec)),
    bestKills: Math.max(0, Math.floor(career.bestKills)),
    bestLevel: Math.max(1, Math.min(MAX_ACCOUNT_LEVEL, Math.floor(career.bestLevel))),
    bestBosses: Math.max(0, Math.floor(career.bestBosses)),
    arenaId,
    arenaBestKills: arenaStat?.bestKills ?? 0,
    arenaBestTimeSec: arenaStat?.bestTimeSec ?? 0,
    arenaBestBosses: arenaStat?.bestBosses ?? 0,
    arenaBestLevel: arenaStat?.bestLevel ?? 1,
  });
}

export async function syncProfileAndLeaderboard(params: {
  user: User;
  progression: PlayerProgressionStore;
  career: CareerRecord;
  allowInitialCreate?: boolean;
  bypassCooldown?: boolean;
  arenaId?: SpawnArenaId;
}): Promise<SyncCloudResult> {
  if (isDebugSandboxActive()) {
    return { synced: false, reason: 'skipped', cooldownRemainingSec: 0 };
  }
  if (inFlightSync) return inFlightSync;

  const { user, progression, career, allowInitialCreate = false, bypassCooldown = false } = params;
  const resolvedEmail = resolveUserEmail(user);
  if (!user.uid || !resolvedEmail) {
    return { synced: false, reason: 'skipped', cooldownRemainingSec: 0 };
  }

  const displayName = sanitizeDisplayName(user.displayName, resolvedEmail);
  // Always broadcast fast real-time score over TurboWarp WebSocket
  publishLiveScoreToTurboWarp({
    uid: user.uid,
    displayName,
    progression,
    career,
    arenaId: params.arenaId,
  });

  const fingerprint = computeSyncFingerprint({
    uid: user.uid,
    displayName,
    progression,
    career,
  });

  // Skip Firestore write completely if nothing changed since last sync
  let lastHash = '';
  try {
    lastHash = localStorage.getItem(LAST_SYNC_HASH_KEY) ?? '';
  } catch {
    lastHash = '';
  }
  if (
    !allowInitialCreate &&
    lastHash === fingerprint &&
    knownExistingUsers.has(user.uid) &&
    knownExistingBoardEntries.has(user.uid)
  ) {
    return {
      synced: false,
      reason: 'unchanged',
      cooldownRemainingSec: getSyncCooldownSec(),
    };
  }

  // Hard minimum floor above firestore.rules server write throttle (3s -> 6s client floor)
  const lastWriteTs = Math.max(lastServerWriteMs, readTimestamp(LAST_SYNC_TS_KEY));
  const sinceLastWriteMs = Date.now() - lastWriteTs;
  if (
    lastWriteTs > 0 &&
    sinceLastWriteMs < MIN_SERVER_WRITE_SPACING_MS &&
    (knownExistingUsers.has(user.uid) || knownExistingBoardEntries.has(user.uid))
  ) {
    return {
      synced: false,
      reason: 'cooldown',
      cooldownRemainingSec: Math.max(1, Math.ceil((MIN_SERVER_WRITE_SPACING_MS - sinceLastWriteMs) / 1000)),
    };
  }

  // Enforce 60s anti-spam cooldown for manual clicks unless bypassed (periodic 5m / game over / pagehide)
  const cooldownRemainingSec = getSyncCooldownSec();
  if (!allowInitialCreate && !bypassCooldown && cooldownRemainingSec > 0) {
    return {
      synced: false,
      reason: 'cooldown',
      cooldownRemainingSec,
    };
  }

  const exec = (async (): Promise<SyncCloudResult> => {
    const tokenOk = await ensureFreshAuthToken(user);
    if (!tokenOk) {
      return { synced: false, reason: 'skipped', cooldownRemainingSec: 0 };
    }

    const totalXp = clampRuleInt(progression.totalXp, 0, 10_000_000_000);
    const boundedAccountLevel = clampRuleInt(progression.level, 1, MAX_ACCOUNT_LEVEL);
    const bestTimeSec = clampRuleInt(career.bestTimeSec, 0, 86_400);
    const bestKills = clampRuleInt(career.bestKills, 0, 10_000_000);
    const bestLevel = clampRuleInt(career.bestLevel, 1, 1000);
    const bestBosses = clampRuleInt(career.bestBosses, 0, 10_000);
    const totalKills = clampRuleInt(Math.max(bestKills, career.totalKills ?? 0), 0, 1_000_000_000);
    const totalPlayTimeSec = clampRuleInt(
      Math.max(bestTimeSec, career.totalPlayTimeSec ?? 0),
      0,
      1_000_000_000
    );
    const totalRuns = clampRuleInt(career.totalRuns, 0, 10_000_000);
    const cleanArenaBest = sanitizeArenaBest(career.arenaBest);
    const tesseractColorId = safeRuleId(progression.selectedTesseractColor, 'obsidian') as TesseractColorId;
    const tesseractMaterialId = safeRuleId(progression.selectedTesseractMaterial, 'matte') as TesseractMaterialId;
    const energyColorId = safeRuleId(progression.selectedEnergyColor, 'prism_classic') as EnergyColorId;
    const arenaId = safeRuleId(progression.selectedArena, 'base') as SpawnArenaId;

    const userDocRef = doc(db, USERS_COL, user.uid);
    const userPath = `${USERS_COL}/${user.uid}`;
    const boardDocRef = doc(db, LEADERBOARD_COL, user.uid);
    const boardPath = `${LEADERBOARD_COL}/${user.uid}`;

    const profilePayload: Record<string, unknown> = {
      uid: user.uid,
      email: resolvedEmail,
      displayName,
      totalXp,
      level: boundedAccountLevel,
      totalKills,
      totalPlayTimeSec,
      totalRuns,
      bestTimeSec,
      bestKills,
      bestLevel,
      bestBosses,
      selectedTesseractColor: tesseractColorId,
      selectedTesseractMaterial: tesseractMaterialId,
      selectedEnergyColor: energyColorId,
      selectedArena: arenaId,
      arenaBest: cleanArenaBest,
      updatedAt: serverTimestamp(),
    };

    await upsertCloudDoc({
      docRef: userDocRef,
      path: userPath,
      uid: user.uid,
      knownSet: knownExistingUsers,
      payload: profilePayload,
    });

    const boardPayload: Record<string, unknown> = {
      uid: user.uid,
      displayName,
      tesseractColorId,
      energyColorId,
      accountLevel: boundedAccountLevel,
      totalXp,
      totalKills,
      totalPlayTimeSec,
      totalRuns,
      bestTimeSec,
      bestKills,
      bestLevel,
      bestBosses,
      arenaBest: cleanArenaBest,
      updatedAt: serverTimestamp(),
    };

    await upsertCloudDoc({
      docRef: boardDocRef,
      path: boardPath,
      uid: user.uid,
      knownSet: knownExistingBoardEntries,
      payload: boardPayload,
    });

    // Update local shared cache optimistically (saves a full leaderboard re-read!)
    upsertEntryInLocalSharedCache({
      uid: user.uid,
      displayName,
      tesseractColorId,
      energyColorId,
      accountLevel: boundedAccountLevel,
      totalXp,
      totalKills,
      totalPlayTimeSec,
      totalRuns,
      bestTimeSec,
      bestKills,
      bestLevel,
      bestBosses,
      arenaBest: cleanArenaBest,
    });

    const nowTs = Date.now();
    lastServerWriteMs = nowTs;
    writeTimestamp(LAST_SYNC_TS_KEY, nowTs);
    try {
      localStorage.setItem(LAST_SYNC_HASH_KEY, fingerprint);
    } catch {
      // Ignore
    }
    return {
      synced: true,
      reason: 'ok',
      cooldownRemainingSec: Math.ceil(QUOTA_COOLDOWN_MS / 1000),
    };
  })();

  inFlightSync = exec;
  try {
    return await exec;
  } finally {
    inFlightSync = null;
  }
}

/**
 * Quota-hardened shared leaderboard fetch:
 * Performs ONE bounded Top-50 query ordered by totalXp, caches it in memory & localStorage
 * for 5 minutes, enforces a 60s persisted manual refresh cooldown, and lets the UI sort all
 * 5 tabs locally with 0 additional Firestore reads.
 */
export async function fetchGlobalLeaderboard(params?: {
  sortKey?: LeaderboardSortKey;
  forceRefresh?: boolean;
}): Promise<{ entries: LeaderboardEntry[]; fromCache: boolean; fetchedAt: number }> {
  const sortKey = params?.sortKey ?? 'totalXp';
  const forceRefresh = params?.forceRefresh ?? false;
  const now = Date.now();
  const cached = memorySharedBoard ?? readLocalSharedBoardCache();

  if (cached) {
    memorySharedBoard = cached;
    const age = now - cached.fetchedAt;
    if (!forceRefresh && age < LEADERBOARD_TTL_MS) {
      return {
        entries: sortLeaderboardEntries(cached.entries, sortKey),
        fromCache: true,
        fetchedAt: cached.fetchedAt,
      };
    }
    if (forceRefresh && getBoardRefreshCooldownSec() > 0) {
      return {
        entries: sortLeaderboardEntries(cached.entries, sortKey),
        fromCache: true,
        fetchedAt: cached.fetchedAt,
      };
    }
  }

  if (inFlightBoardFetch) {
    const res = await inFlightBoardFetch;
    return {
      entries: sortLeaderboardEntries(res.entries, sortKey),
      fromCache: res.fromCache,
      fetchedAt: res.fetchedAt,
    };
  }

  if (!auth.currentUser) {
    return {
      entries: sortLeaderboardEntries(cached?.entries ?? [], sortKey),
      fromCache: true,
      fetchedAt: cached?.fetchedAt ?? now,
    };
  }

  const colPath = LEADERBOARD_COL;
  inFlightBoardFetch = (async () => {
    try {
      await ensureFreshAuthToken(auth.currentUser);
      const q = query(
        collection(db, colPath),
        orderBy('totalXp', 'desc'),
        limit(LEADERBOARD_LIMIT)
      );
      const snap = await getDocs(q);
      const entries: LeaderboardEntry[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid ?? d.id),
          displayName: String(data.displayName ?? 'Geometer'),
          tesseractColorId: (data.tesseractColorId as TesseractColorId) ?? 'obsidian',
          energyColorId: (data.energyColorId as EnergyColorId) ?? 'prism_classic',
          accountLevel: Math.max(1, Number(data.accountLevel) || 1),
          totalXp: Math.max(0, Number(data.totalXp) || 0),
          totalKills: Math.max(0, Number(data.totalKills) || 0),
          totalPlayTimeSec: Math.max(0, Number(data.totalPlayTimeSec) || 0),
          totalRuns: Math.max(0, Number(data.totalRuns) || 0),
          bestTimeSec: Math.max(0, Number(data.bestTimeSec) || 0),
          bestKills: Math.max(0, Number(data.bestKills) || 0),
          bestLevel: Math.max(1, Number(data.bestLevel) || 1),
          bestBosses: Math.max(0, Number(data.bestBosses) || 0),
          arenaBest: sanitizeArenaBest(data.arenaBest),
        };
      });
      const fetchedAt = Date.now();
      const nextCache: CachedBoard = { fetchedAt, entries };
      memorySharedBoard = nextCache;
      writeLocalSharedBoardCache(nextCache);
      writeTimestamp(LAST_BOARD_FETCH_TS_KEY, fetchedAt);
      return { entries, fromCache: false, fetchedAt };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  })();

  try {
    const res = await inFlightBoardFetch;
    return {
      entries: sortLeaderboardEntries(res.entries, sortKey),
      fromCache: res.fromCache,
      fetchedAt: res.fetchedAt,
    };
  } finally {
    inFlightBoardFetch = null;
  }
}

function mapRoomDoc(id: string, data: Record<string, unknown>): V2RoomSummary {
  const tsVal = data.updatedAt as { toMillis?: () => number } | undefined;
  return {
    roomId: String(data.roomId ?? id),
    hostUid: String(data.hostUid ?? ''),
    hostName: String(data.hostName ?? 'Host'),
    visibility: data.visibility === 'private' ? 'private' : 'public',
    arenaId: (data.arenaId as SpawnArenaId) ?? 'base',
    dimensionWord: String(data.dimensionWord ?? 'INFINITY'),
    status: (data.status as V2RoomSummary['status']) ?? 'open',
    playerCount: Math.max(1, Math.min(9, Number(data.playerCount) || 1)),
    maxPlayers: Math.max(2, Math.min(9, Number(data.maxPlayers) || 9)),
    seed: Math.max(0, Number(data.seed) || 104729),
    twChannelId: String(data.twChannelId ?? `magic-geometry-4d-room-${id}`),
    updatedAtMs: typeof tsVal?.toMillis === 'function' ? tsVal.toMillis() : Date.now(),
  };
}

function generateSixDigitRoomCode(): string {
  const num = 100000 + Math.floor(Math.random() * 900000);
  return String(num);
}

export async function listV2Rooms(forceRefresh = false): Promise<V2RoomSummary[]> {
  const now = Date.now();
  if (memoryRoomsCache) {
    if (!forceRefresh && now - memoryRoomsCache.fetchedAt < ROOMS_TTL_MS) {
      return memoryRoomsCache.rooms;
    }
    if (forceRefresh && getRoomsRefreshCooldownSec() > 0) {
      return memoryRoomsCache.rooms;
    }
  }
  if (inFlightRoomsFetch) return inFlightRoomsFetch;

  if (!auth.currentUser) {
    return memoryRoomsCache?.rooms ?? [];
  }

  const colPath = ROOMS_COL;
  inFlightRoomsFetch = (async () => {
    try {
      await ensureFreshAuthToken(auth.currentUser);
      // Single-field where('visibility', '==', 'public') needs zero composite index and enforces Firestore list rules!
      const q = query(
        collection(db, colPath),
        where('visibility', '==', 'public'),
        limit(20)
      );
      const snap = await getDocs(q);
      const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
      const rooms: V2RoomSummary[] = snap.docs
        .map((d) => mapRoomDoc(d.id, d.data() as Record<string, unknown>))
        .filter((r) => r.status !== 'closed' && (r.updatedAtMs ?? Date.now()) >= twoHoursAgo)
        .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));

      const fetchedAt = Date.now();
      memoryRoomsCache = { fetchedAt, rooms };
      writeTimestamp(LAST_ROOMS_FETCH_TS_KEY, fetchedAt);
      return rooms;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  })();

  try {
    return await inFlightRoomsFetch;
  } finally {
    inFlightRoomsFetch = null;
  }
}

export async function createV2MultiplayerRoom(params: {
  user: User;
  pseudo: string;
  visibility: V2RoomVisibility;
  arenaId: SpawnArenaId;
  dimensionWord: string;
  maxPlayers?: number;
  tesseractColorId: TesseractColorId;
  energyColorId: EnergyColorId;
}): Promise<{ room: V2RoomSummary; members: CoopMemberSnapshot[]; mySlot: number } | null> {
  if (getCreateRoomCooldownSec() > 0) {
    return null;
  }

  const {
    user,
    pseudo,
    visibility,
    arenaId,
    dimensionWord,
    maxPlayers = 9,
    tesseractColorId,
    energyColorId,
  } = params;
  const hostName = sanitizePlayerPseudo(pseudo, user.email).slice(0, 24);
  const boundedMax = Math.max(2, Math.min(9, Math.floor(maxPlayers)));
  const cleanWord = (dimensionWord.trim().toUpperCase() || generateDimensionWord()).slice(0, 32);
  const safeTesseractColor = safeRuleId(tesseractColorId, 'obsidian') as TesseractColorId;
  const safeEnergyColor = safeRuleId(energyColorId, 'prism_classic') as EnergyColorId;
  const seed = Math.max(1, hashDimensionWord(cleanWord) % 2000000000);

  await ensureFreshAuthToken(user);

  // Pick an unused 6-digit code (retry up to 3 times if collision)
  let roomId = generateSixDigitRoomCode();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const existingSnap = await getDoc(doc(db, ROOMS_COL, roomId));
      if (!existingSnap.exists()) break;
      roomId = generateSixDigitRoomCode();
    } catch {
      break;
    }
  }

  const twChannelId = `magic-geometry-4d-room-${roomId}`;
  const path = `${ROOMS_COL}/${roomId}`;

  try {
    await setDoc(doc(db, ROOMS_COL, roomId), {
      roomId,
      hostUid: user.uid,
      hostName,
      visibility,
      arenaId,
      dimensionWord: cleanWord,
      status: 'open',
      playerCount: 1,
      maxPlayers: boundedMax,
      seed,
      twChannelId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, ROOMS_COL, roomId, 'members', user.uid), {
      uid: user.uid,
      roomId,
      pseudo: hostName.slice(0, 18),
      slot: 1,
      tesseractColorId: safeTesseractColor,
      energyColorId: safeEnergyColor,
      ready: true,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    writeTimestamp(LAST_CREATE_ROOM_TS_KEY, Date.now());

    const createdRoom: V2RoomSummary = {
      roomId,
      hostUid: user.uid,
      hostName,
      visibility,
      arenaId,
      dimensionWord: cleanWord,
      status: 'open',
      playerCount: 1,
      maxPlayers: boundedMax,
      seed,
      twChannelId,
      updatedAtMs: Date.now(),
    };

    const members: CoopMemberSnapshot[] = [
      {
        uid: user.uid,
        pseudo: hostName.slice(0, 18),
        slot: 1,
        tesseractColorId: safeTesseractColor,
        energyColorId: safeEnergyColor,
        ready: true,
      },
    ];

    if (visibility === 'public') {
      memoryRoomsCache = {
        fetchedAt: Date.now(),
        rooms: [createdRoom, ...(memoryRoomsCache?.rooms ?? [])].slice(0, 20),
      };
      turboWarpRelay.publishV2LobbyBeacon({
        roomCode: roomId,
        hostTag: hostName,
        arenaId,
        playerCount: 1,
        status: 'open',
      });
    }

    return { room: createdRoom, members, mySlot: 1 };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinV2RoomByCode(params: {
  user: User;
  roomCode: string;
  pseudo: string;
  tesseractColorId: TesseractColorId;
  energyColorId: EnergyColorId;
}): Promise<{ room: V2RoomSummary; members: CoopMemberSnapshot[]; mySlot: number }> {
  const cleanCode = params.roomCode.replace(/[^0-9]/g, '').slice(0, 6);
  if (!/^[0-9]{6}$/.test(cleanCode)) {
    throw new Error('INVALID_CODE');
  }

  await ensureFreshAuthToken(params.user);

  const roomRef = doc(db, ROOMS_COL, cleanCode);
  let roomSnap;
  try {
    roomSnap = await getDoc(roomRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${ROOMS_COL}/${cleanCode}`);
  }

  if (!roomSnap.exists()) {
    throw new Error('ROOM_NOT_FOUND');
  }

  const room = mapRoomDoc(cleanCode, roomSnap.data() as Record<string, unknown>);
  if (room.status === 'closed') {
    throw new Error('ROOM_CLOSED');
  }

  const membersCol = collection(db, ROOMS_COL, cleanCode, 'members');
  let membersSnap;
  try {
    membersSnap = await getDocs(
      query(membersCol, where('roomId', '==', cleanCode), limit(9))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${ROOMS_COL}/${cleanCode}/members`);
  }

  const existingMembers: CoopMemberSnapshot[] = membersSnap.docs.map((d) => {
    const m = d.data();
    return {
      uid: String(m.uid ?? d.id),
      pseudo: String(m.pseudo ?? 'Geometer'),
      slot: Math.max(1, Math.min(9, Number(m.slot) || 1)),
      tesseractColorId: (m.tesseractColorId as TesseractColorId) ?? 'obsidian',
      energyColorId: (m.energyColorId as EnergyColorId) ?? 'prism_classic',
      ready: Boolean(m.ready),
    };
  });

  const existingMe = existingMembers.find((m) => m.uid === params.user.uid);
  const takenSlots = new Set(existingMembers.map((m) => m.slot));
  let assignedSlot = existingMe?.slot ?? 0;
  if (!assignedSlot) {
    for (let s = 1; s <= room.maxPlayers; s++) {
      if (!takenSlots.has(s)) {
        assignedSlot = s;
        break;
      }
    }
  }
  if (!assignedSlot || assignedSlot > room.maxPlayers) {
    throw new Error('ROOM_FULL');
  }

  const cleanPseudo = sanitizePlayerPseudo(params.pseudo, params.user.email).slice(0, 18);
  const safeTesseractColor = safeRuleId(params.tesseractColorId, 'obsidian') as TesseractColorId;
  const safeEnergyColor = safeRuleId(params.energyColorId, 'prism_classic') as EnergyColorId;
  const myMemberRef = doc(db, ROOMS_COL, cleanCode, 'members', params.user.uid);
  try {
    if (existingMe) {
      await updateDoc(myMemberRef, {
        pseudo: cleanPseudo,
        slot: assignedSlot,
        tesseractColorId: safeTesseractColor,
        energyColorId: safeEnergyColor,
        ready: room.hostUid === params.user.uid ? true : existingMe.ready,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(myMemberRef, {
        uid: params.user.uid,
        roomId: cleanCode,
        pseudo: cleanPseudo,
        slot: assignedSlot,
        tesseractColorId: safeTesseractColor,
        energyColorId: safeEnergyColor,
        ready: room.hostUid === params.user.uid,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existingMe ? OperationType.UPDATE : OperationType.CREATE,
      `${ROOMS_COL}/${cleanCode}/members/${params.user.uid}`
    );
  }

  const nextMembers = [
    ...existingMembers.filter((m) => m.uid !== params.user.uid),
    {
      uid: params.user.uid,
      pseudo: cleanPseudo,
      slot: assignedSlot,
      tesseractColorId: safeTesseractColor,
      energyColorId: safeEnergyColor,
      ready: room.hostUid === params.user.uid ? true : existingMe?.ready ?? false,
    },
  ].sort((a, b) => a.slot - b.slot);

  return { room, members: nextMembers, mySlot: assignedSlot };
}

export function subscribeToV2Room(params: {
  roomCode: string;
  onRoom: (room: V2RoomSummary | null) => void;
  onMembers: (members: CoopMemberSnapshot[]) => void;
  onError?: (err: Error) => void;
}): () => void {
  const { roomCode, onRoom, onMembers, onError } = params;
  const unsubRoom = onSnapshot(
    doc(db, ROOMS_COL, roomCode),
    (snap) => {
      if (!snap.exists()) {
        onRoom(null);
        return;
      }
      onRoom(mapRoomDoc(roomCode, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (onError) onError(error);
    }
  );

  const unsubMembers = onSnapshot(
    query(
      collection(db, ROOMS_COL, roomCode, 'members'),
      where('roomId', '==', roomCode),
      limit(9)
    ),
    (snap) => {
      const members: CoopMemberSnapshot[] = snap.docs
        .map((d) => {
          const m = d.data();
          return {
            uid: String(m.uid ?? d.id),
            pseudo: String(m.pseudo ?? 'Geometer'),
            slot: Math.max(1, Math.min(9, Number(m.slot) || 1)),
            tesseractColorId: (m.tesseractColorId as TesseractColorId) ?? 'obsidian',
            energyColorId: (m.energyColorId as EnergyColorId) ?? 'prism_classic',
            ready: Boolean(m.ready),
          };
        })
        .sort((a, b) => a.slot - b.slot);
      onMembers(members);
    },
    (error) => {
      if (onError) onError(error);
    }
  );

  return () => {
    unsubRoom();
    unsubMembers();
  };
}

export async function toggleV2MemberReady(params: {
  user: User;
  roomCode: string;
  slot: number;
  pseudo: string;
  ready: boolean;
  tesseractColorId: TesseractColorId;
  energyColorId: EnergyColorId;
}): Promise<void> {
  await ensureFreshAuthToken(params.user);
  const path = `${ROOMS_COL}/${params.roomCode}/members/${params.user.uid}`;
  try {
    await updateDoc(doc(db, ROOMS_COL, params.roomCode, 'members', params.user.uid), {
      pseudo: sanitizePlayerPseudo(params.pseudo, params.user.email).slice(0, 18),
      slot: Math.max(1, Math.min(9, params.slot)),
      tesseractColorId: safeRuleId(params.tesseractColorId, 'obsidian'),
      energyColorId: safeRuleId(params.energyColorId, 'prism_classic'),
      ready: params.ready,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateV2RoomAsHost(params: {
  roomCode: string;
  hostName?: string;
  visibility?: V2RoomVisibility;
  arenaId?: SpawnArenaId;
  dimensionWord?: string;
  status?: 'open' | 'in_game' | 'closed';
  playerCount?: number;
  maxPlayers?: number;
  seed?: number;
}): Promise<void> {
  if (auth.currentUser) {
    await ensureFreshAuthToken(auth.currentUser);
  }
  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (params.hostName !== undefined) updates.hostName = params.hostName.slice(0, 24);
  if (params.visibility !== undefined) updates.visibility = params.visibility;
  if (params.arenaId !== undefined) updates.arenaId = params.arenaId;
  if (params.dimensionWord !== undefined) {
    updates.dimensionWord = (params.dimensionWord.trim().toUpperCase() || 'INFINITY').slice(0, 32);
  }
  if (params.status !== undefined) updates.status = params.status;
  if (params.playerCount !== undefined) {
    updates.playerCount = Math.max(1, Math.min(9, Math.floor(params.playerCount)));
  }
  if (params.maxPlayers !== undefined) {
    updates.maxPlayers = Math.max(2, Math.min(9, Math.floor(params.maxPlayers)));
  }
  if (params.seed !== undefined) updates.seed = Math.max(0, Math.floor(params.seed));

  const path = `${ROOMS_COL}/${params.roomCode}`;
  try {
    await updateDoc(doc(db, ROOMS_COL, params.roomCode), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveV2Room(params: {
  user: User;
  roomCode: string;
  isHost: boolean;
}): Promise<void> {
  try {
    await ensureFreshAuthToken(params.user);
  } catch {
    // Best-effort token refresh during leave/pagehide
  }
  try {
    await deleteDoc(doc(db, ROOMS_COL, params.roomCode, 'members', params.user.uid));
  } catch {
    // Ignore if already deleted
  }
  if (params.isHost) {
    if (memoryRoomsCache) {
      memoryRoomsCache = {
        ...memoryRoomsCache,
        rooms: memoryRoomsCache.rooms.filter((r) => r.roomId !== params.roomCode),
      };
    }
    try {
      await deleteDoc(doc(db, ROOMS_COL, params.roomCode));
    } catch {
      // Ignore if already deleted
    }
  }
}

export async function fetchV2RoomMembers(roomCode: string): Promise<CoopMemberSnapshot[]> {
  if (!auth.currentUser) return [];
  const cleanCode = roomCode.replace(/[^0-9]/g, '').slice(0, 6);
  if (!/^[0-9]{6}$/.test(cleanCode)) return [];
  try {
    await ensureFreshAuthToken(auth.currentUser);
    const snap = await getDocs(
      query(
        collection(db, ROOMS_COL, cleanCode, 'members'),
        where('roomId', '==', cleanCode),
        limit(9)
      )
    );
    return snap.docs
      .map((d) => {
        const m = d.data();
        return {
          uid: String(m.uid ?? d.id),
          pseudo: String(m.pseudo ?? 'Geometer'),
          slot: Math.max(1, Math.min(9, Number(m.slot) || 1)),
          tesseractColorId: (m.tesseractColorId as TesseractColorId) ?? 'obsidian',
          energyColorId: (m.energyColorId as EnergyColorId) ?? 'prism_classic',
          ready: Boolean(m.ready),
        };
      })
      .sort((a, b) => a.slot - b.slot);
  } catch {
    return [];
  }
}

export async function reopenV2RoomAsHost(params: {
  user: User;
  roomCode: string;
  pseudo: string;
  tesseractColorId: TesseractColorId;
  energyColorId: EnergyColorId;
}): Promise<{ room: V2RoomSummary; members: CoopMemberSnapshot[]; mySlot: number }> {
  const cleanCode = params.roomCode.replace(/[^0-9]/g, '').slice(0, 6);
  if (!/^[0-9]{6}$/.test(cleanCode)) {
    throw new Error('INVALID_CODE');
  }
  await ensureFreshAuthToken(params.user);
  const roomRef = doc(db, ROOMS_COL, cleanCode);
  const snap = await getDoc(roomRef);
  if (!snap.exists()) {
    throw new Error('ROOM_NOT_FOUND');
  }
  const existing = mapRoomDoc(cleanCode, snap.data() as Record<string, unknown>);
  if (existing.status === 'closed') {
    throw new Error('ROOM_CLOSED');
  }

  const nextWord = generateDimensionWord().slice(0, 32);
  let nextSeed = Math.max(1, hashDimensionWord(nextWord) % 2000000000);
  if (nextSeed === existing.seed) {
    nextSeed = ((nextSeed + 7919) % 2000000000) + 1;
  }
  if (existing.hostUid === params.user.uid) {
    await updateDoc(roomRef, {
      status: 'open',
      dimensionWord: nextWord,
      seed: nextSeed,
      updatedAt: serverTimestamp(),
    });
    if (existing.visibility === 'public') {
      turboWarpRelay.publishV2LobbyBeacon({
        roomCode: cleanCode,
        hostTag: existing.hostName,
        arenaId: existing.arenaId,
        playerCount: Math.max(1, existing.playerCount),
        status: 'open',
      });
    }
  }

  const joined = await joinV2RoomByCode({
    user: params.user,
    roomCode: cleanCode,
    pseudo: params.pseudo,
    tesseractColorId: params.tesseractColorId,
    energyColorId: params.energyColorId,
  });
  return {
    ...joined,
    room:
      existing.hostUid === params.user.uid
        ? { ...joined.room, status: 'open', dimensionWord: nextWord, seed: nextSeed }
        : joined.room,
  };
}

