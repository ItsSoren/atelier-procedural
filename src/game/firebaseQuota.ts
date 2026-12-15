export interface FirebaseQuotaSnapshot {
  sessionStartMs: number;
  reads: number;
  writes: number;
  deletes: number;
  realtimePushes: number;
  activeListeners: number;
  byCategory: {
    profile: { reads: number; writes: number };
    leaderboard: { reads: number; writes: number };
    rooms: { reads: number; writes: number; deletes: number };
    members: { reads: number; writes: number; deletes: number };
  };
  twPacketsSent: number;
  twPacketsReceived: number;
  twPlayerDigitsUsed: number;
  twHostDigitsUsed: number;
  twMaxDigits: number;
}

export type FirebaseTelemetryCategory = 'profile' | 'leaderboard' | 'rooms' | 'members';

export const SPARK_ENTERPRISE_LIMITS = {
  dailyReadUnits: 50_000,
  dailyWriteUnits: 40_000,
  dailyRealtimeUpdates: 50_000,
} as const;

export interface QuotaProjectionInput {
  dailyActiveUsers: number;
  avgRunsPerUser: number;
  /** Fraction of runs played in Co-op (0..1) */
  coopShare: number;
  /** Average minutes spent waiting in a Co-op lobby per Co-op match */
  avgCoopLobbyMin: number;
  /** Average players per Co-op room (2..9) */
  avgPartySize: number;
  /** Compare against legacy 4.5s lobby polling + packet-triggered reconciles */
  useLegacyPolling?: boolean;
}

export interface QuotaProjectionResult {
  dailyReads: number;
  dailyWrites: number;
  dailyRealtimeUpdates: number;
  readPct: number;
  writePct: number;
  realtimePct: number;
  bottleneck: 'reads' | 'writes' | 'realtime';
  maxSafeDau: number;
  readsPerCoopLobby: number;
  writesPerCoopLobby: number;
}

const state: FirebaseQuotaSnapshot = {
  sessionStartMs: Date.now(),
  reads: 0,
  writes: 0,
  deletes: 0,
  realtimePushes: 0,
  activeListeners: 0,
  byCategory: {
    profile: { reads: 0, writes: 0 },
    leaderboard: { reads: 0, writes: 0 },
    rooms: { reads: 0, writes: 0, deletes: 0 },
    members: { reads: 0, writes: 0, deletes: 0 },
  },
  twPacketsSent: 0,
  twPacketsReceived: 0,
  twPlayerDigitsUsed: 0,
  twHostDigitsUsed: 0,
  twMaxDigits: 256,
};

export function recordFirestoreRead(
  category: FirebaseTelemetryCategory,
  docCount = 1
): void {
  const n = Math.max(1, Math.floor(docCount));
  state.reads += n;
  state.byCategory[category].reads += n;
}

export function recordFirestoreWrite(
  category: FirebaseTelemetryCategory,
  writeCount = 1
): void {
  const n = Math.max(1, Math.floor(writeCount));
  state.writes += n;
  state.byCategory[category].writes += n;
}

export function recordFirestoreDelete(
  category: 'rooms' | 'members',
  deleteCount = 1
): void {
  const n = Math.max(1, Math.floor(deleteCount));
  state.deletes += n;
  state.writes += n; // Deletes count as write units on Firestore Enterprise
  state.byCategory[category].deletes += n;
}

export function recordFirestoreRealtimePush(docCount = 1): void {
  state.realtimePushes += Math.max(1, Math.floor(docCount));
}

export function trackFirestoreListenerDelta(delta: 1 | -1): void {
  state.activeListeners = Math.max(0, state.activeListeners + delta);
}

export function recordTurboWarpSend(varName: string, digitCount: number): void {
  state.twPacketsSent += 1;
  if (varName === '☁ HOST') {
    state.twHostDigitsUsed = digitCount;
  } else if (varName.startsWith('☁ P')) {
    state.twPlayerDigitsUsed = digitCount;
  }
}

export function recordTurboWarpReceive(varName: string, digitCount: number): void {
  state.twPacketsReceived += 1;
  if (varName === '☁ HOST' && digitCount > 0) {
    state.twHostDigitsUsed = digitCount;
  } else if (varName.startsWith('☁ P') && digitCount > 10) {
    state.twPlayerDigitsUsed = digitCount;
  }
}

export function getFirebaseQuotaSnapshot(): FirebaseQuotaSnapshot {
  return {
    ...state,
    byCategory: {
      profile: { ...state.byCategory.profile },
      leaderboard: { ...state.byCategory.leaderboard },
      rooms: { ...state.byCategory.rooms },
      members: { ...state.byCategory.members },
    },
  };
}

export function resetFirebaseQuotaTelemetry(): void {
  state.sessionStartMs = Date.now();
  state.reads = 0;
  state.writes = 0;
  state.deletes = 0;
  state.realtimePushes = 0;
  state.byCategory.profile = { reads: 0, writes: 0 };
  state.byCategory.leaderboard = { reads: 0, writes: 0 };
  state.byCategory.rooms = { reads: 0, writes: 0, deletes: 0 };
  state.byCategory.members = { reads: 0, writes: 0, deletes: 0 };
  state.twPacketsSent = 0;
  state.twPacketsReceived = 0;
}

/**
 * Deterministic daily quota projection model for Magic Geometry on Firestore Enterprise Spark tier.
 * Accounts for:
 * - Login profile hydration (1 read/user) + periodic leaderboard browse (cached 2 min, ~12 docs avg)
 * - End-of-run profile + leaderboard sync (2 writes/run, deduped on no-op)
 * - Co-op room lifecycle: create (1 check + 2 writes), join (1 room read + P member reads + 1 write + 1 rule get),
 *   ready toggle (1 write + 1 rule get), host config/launch (2 writes), leave/close (P+1 deletes)
 * - Optimized architecture: 0 lobby polling (TurboWarp handles 3D lobby movement, cosmetics, boss & attacks).
 * - Legacy architecture comparison: 4.5s reconcileInterval + TurboWarp packet-triggered member reads.
 */
export function estimateDailyFirebaseQuota(
  input: QuotaProjectionInput
): QuotaProjectionResult {
  const dau = Math.max(1, Math.floor(input.dailyActiveUsers));
  const runsPerUser = Math.max(0.5, input.avgRunsPerUser);
  const coopShare = Math.max(0, Math.min(1, input.coopShare));
  const lobbyMin = Math.max(0.5, input.avgCoopLobbyMin);
  const partySize = Math.max(2, Math.min(9, Math.round(input.avgPartySize)));
  const legacy = Boolean(input.useLegacyPolling);

  const totalPlayerRuns = dau * runsPerUser;
  const totalCoopPlayerRuns = totalPlayerRuns * coopShare;
  const totalCoopRooms = totalCoopPlayerRuns / partySize;

  // 1. Account & Leaderboard baseline per DAU
  const loginReads = dau * 1;
  // Average user checks leaderboard 0.6 times/day (top 25 cached), plus 0.4 room list fetches (~6 open rooms)
  const browseReads = dau * (0.6 * 25 + 0.4 * 6);
  // End-of-run writes (profile + leaderboard = 2 writes per run, ~15% saved by no-op dedupe in optimized mode)
  const runSyncWrites = totalPlayerRuns * (legacy ? 2.4 : 1.85);

  // 2. Per Co-op Room lifecycle (P players in one room)
  // Optimized:
  // - Host create: 1 collision check read + 2 writes (room + host member)
  // - (P-1) Guests join: (P-1) * (1 room read + avg P/2 member reads + 1 member write + 1 rule get)
  // - Ready toggles: (P-1) * (1 write + 1 rule get)
  // - Host map/seed + launch + playerCount: 3 writes
  // - Leave/close: P member deletes + 1 room delete
  const guests = partySize - 1;
  const joinReadsPerRoom = 1 + guests * (1 + Math.ceil(partySize * 0.6));
  const ruleEvalReadsPerRoom = legacy
    ? (guests * 2 + 1) * 3 // exists + 2x get()
    : (guests * 2 + 1) * 2; // exists + 1x get()

  // Legacy polling leak: every player polled fetchV2RoomMembers every 4.5s + every 2.5s on TurboWarp peer packets
  const lobbySec = lobbyMin * 60;
  const legacyPollReadsPerRoom = legacy
    ? partySize * (Math.floor(lobbySec / 4.5) + Math.floor(lobbySec / 3.0)) * partySize
    : 0;

  // Initial onSnapshot attach for P players (1 room doc + P member docs)
  const listenerInitReadsPerRoom = partySize * (1 + partySize);

  const readsPerCoopLobby = Math.round(
    joinReadsPerRoom + ruleEvalReadsPerRoom + listenerInitReadsPerRoom + legacyPollReadsPerRoom
  );

  // Writes per Co-op room: create(2) + joins(P-1) + readies(P-1) + host updates(3) + deletes(P+1)
  const writesPerCoopLobby = Math.round(2 + guests + guests + 3 + (partySize + 1));

  // Real-time snapshot pushes per Co-op room:
  // Each member join/ready/leave pushes 1 doc to ~P listeners; each room status/config change pushes 1 doc to P listeners
  const realtimePushesPerRoom = Math.round((guests * 2 + 4 + partySize) * partySize);

  const dailyReads = Math.round(loginReads + browseReads + totalCoopRooms * readsPerCoopLobby);
  const dailyWrites = Math.round(runSyncWrites + totalCoopRooms * writesPerCoopLobby);
  const dailyRealtimeUpdates = Math.round(totalCoopRooms * realtimePushesPerRoom);

  const readPct = (dailyReads / SPARK_ENTERPRISE_LIMITS.dailyReadUnits) * 100;
  const writePct = (dailyWrites / SPARK_ENTERPRISE_LIMITS.dailyWriteUnits) * 100;
  const realtimePct = (dailyRealtimeUpdates / SPARK_ENTERPRISE_LIMITS.dailyRealtimeUpdates) * 100;

  let bottleneck: QuotaProjectionResult['bottleneck'] = 'reads';
  let maxPct = readPct;
  if (writePct > maxPct) {
    bottleneck = 'writes';
    maxPct = writePct;
  }
  if (realtimePct > maxPct) {
    bottleneck = 'realtime';
    maxPct = realtimePct;
  }

  // Keep 15% safety headroom under Spark daily cap
  const maxSafeDau = maxPct > 0 ? Math.max(1, Math.floor((dau * 85) / maxPct)) : 9999;

  return {
    dailyReads,
    dailyWrites,
    dailyRealtimeUpdates,
    readPct,
    writePct,
    realtimePct,
    bottleneck,
    maxSafeDau,
    readsPerCoopLobby,
    writesPerCoopLobby,
  };
}
