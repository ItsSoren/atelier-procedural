import {
  ENCHANTMENT_COLORS,
  ENERGY_COLORS,
  TESSERACT_COLORS,
  TESSERACT_MATERIALS,
} from './progression';
import { WEAPON_ORDER } from './catalog';
import { isDebugSandboxActive } from './debugSandbox';
import { recordTurboWarpReceive, recordTurboWarpSend } from './firebaseQuota';
import type {
  BossKind,
  CoopHostBossState,
  CoopPlayerStatus,
  EnchantmentColorId,
  EnergyColorId,
  EnemyKind,
  RemotePlayerState,
  SpawnArenaId,
  TesseractColorId,
  WeaponId,
} from './types';

export type TurboWarpStatus = 'offline' | 'connecting' | 'connected' | 'reconnecting';

export interface TurboWarpPulse {
  slot: number;
  tag: string;
  level: number;
  kills: number;
  durationSec: number;
  arenaId: SpawnArenaId;
  timestampSec: number;
}

export interface TurboWarpV2LobbyBeacon {
  slot: number;
  roomCode: string;
  hostTag: string;
  arenaId: SpawnArenaId;
  playerCount: number;
  status: 'open' | 'in_game';
  timestampSec: number;
}

export interface TurboWarpLiveScore {
  slot: number;
  uidTag: string;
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
  arenaId: SpawnArenaId;
  arenaBestKills: number;
  arenaBestTimeSec: number;
  arenaBestBosses: number;
  arenaBestLevel: number;
  timestampSec: number;
}

export interface TurboWarpSnapshot {
  status: TurboWarpStatus;
  activeBeacons: TurboWarpPulse[];
  v2Lobbies: TurboWarpV2LobbyBeacon[];
  liveScores: TurboWarpLiveScore[];
  lastPacketAtMs: number;
}

export interface CoopRemoteFireEvent {
  player: RemotePlayerState;
  weaponId: WeaponId;
  rank: number;
  tier: 0 | 1 | 2;
  angle: number;
  targetDist: number;
}

export interface CoopLocalPacketInput {
  slot: number;
  pseudo: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  level: number;
  hpPct: number;
  status: CoopPlayerStatus;
  ghostRemainSec: number;
  tesseractColorId: string;
  energyColorId: string;
  tesseractMaterialId: string;
  lastWeaponId: WeaponId;
  lastWeaponRank?: number;
  lastWeaponTier?: 0 | 1 | 2;
  fireSeq: number;
  fireAngle: number;
  fireTargetDist?: number;
  secondWeaponId?: WeaponId;
  secondWeaponRank?: number;
  secondFireSeq?: number;
  secondFireAngle?: number;
  orbitRank?: number;
  shieldRank?: number;
  auraRank?: number;
  pendulumRank?: number;
  minkowskiRank?: number;
  inLobby?: boolean;
  lobbyReady?: boolean;
  enchantEnabled?: boolean;
  enchantColorId?: string;
  accountLevel?: number;
  lobbyEmote?: number;
  bossDmgSeq?: number;
  bossDmgDelta?: number;
  bossDmgTargetSyncId?: number;
  killSyncId1?: number;
  killSyncId2?: number;
  killSeq: number;
  killX: number;
  killZ: number;
  killTier: 1 | 2 | 3;
}

export interface CoopHostSignal {
  runState: 'lobby' | 'in_game' | 'ended';
  seed: number;
  arenaId: SpawnArenaId;
  elapsedSec: number;
  tsModMs: number;
  bosses?: CoopHostBossState[];
}

export const BOSS_KIND_ORDER: BossKind[] = [
  'boss_architect',
  'boss_seraph',
  'boss_leviathan',
  'boss_mirage',
  'boss_dunespire',
  'boss_sirocco',
  'boss_caryatid',
  'boss_keystone',
  'boss_architrave',
  'boss_eclipse',
  'boss_abyssal_bell',
  'boss_null_hydra',
  'boss_bridgebreaker',
  'boss_maelstrom',
  'boss_sovereign',
];

const TW_ENDPOINT = 'wss://clouddata.turbowarp.org';
const TW_PROJECT_ID = 'magic-geometry-4d-global';
const ARENA_CODE_ORDER: SpawnArenaId[] = [
  'base',
  'fog_desert',
  'columns_zone',
  'abyss',
  'colossal_island',
];

function clampDigits(val: number, len: number): string {
  const maxVal = Math.pow(10, len) - 1;
  const n = Math.max(0, Math.min(maxVal, Math.floor(Number.isFinite(val) ? val : 0)));
  return String(n).padStart(len, '0');
}

function encodeAsciiToDigits(text: string, maxChars: number): string {
  const ascii = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '?')
    .slice(0, maxChars)
    .padEnd(maxChars, ' ');
  let out = '';
  for (let i = 0; i < ascii.length; i++) {
    const code = Math.max(32, Math.min(126, ascii.charCodeAt(i)));
    out += String(code).padStart(3, '0');
  }
  return out;
}

function decodeDigitsToAscii(digits: string, maxChars: number): string {
  let out = '';
  for (let i = 0; i < maxChars; i++) {
    const chunk = digits.slice(i * 3, i * 3 + 3);
    if (chunk.length < 3) break;
    const code = Number(chunk);
    if (!Number.isFinite(code) || code < 32 || code > 126) continue;
    out += String.fromCharCode(code);
  }
  return out.trim();
}

function encodeArenaIdx(arenaId: SpawnArenaId): string {
  const idx = ARENA_CODE_ORDER.indexOf(arenaId);
  return String(idx >= 0 ? idx : 0);
}

function decodeArenaIdx(ch: string): SpawnArenaId {
  const idx = Number(ch);
  return ARENA_CODE_ORDER[idx] ?? 'base';
}

function hashSlot(seed: string, mod: number): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h) % mod) + 1;
}

function wrapDeg(rad: number): number {
  const tau = Math.PI * 2;
  const norm = ((rad % tau) + tau) % tau;
  return Math.round((norm / tau) * 359);
}

function degToRad(deg: number): number {
  return ((deg % 360) / 360) * Math.PI * 2;
}

function findColorIdx(id: string): number {
  const idx = TESSERACT_COLORS.findIndex((c) => c.id === id);
  return idx >= 0 ? idx : 0;
}

function findEnergyIdx(id: string): number {
  const idx = ENERGY_COLORS.findIndex((c) => c.id === id);
  return idx >= 0 ? idx : 0;
}

function findMatIdx(id: string): number {
  const idx = TESSERACT_MATERIALS.findIndex((m) => m.id === id);
  return idx >= 0 ? idx : 0;
}

function findWeaponIdx(id: WeaponId): number {
  const idx = WEAPON_ORDER.indexOf(id);
  return idx >= 0 ? idx : 0;
}

function findEnchantIdx(id?: string): number {
  if (!id) return 0;
  const idx = ENCHANTMENT_COLORS.findIndex((e) => e.id === id);
  return idx >= 0 ? idx : 0;
}

export const COOP_PLAYER_PACKET_DIGITS = 169;

export function encodeCoopPlayerPacket(input: CoopLocalPacketInput): string {
  const tsModMs = Date.now() % 10_000_000;
  const xEnc = Math.round((Math.max(-999, Math.min(999, input.x)) + 1000) * 20);
  const zEnc = Math.round((Math.max(-999, Math.min(999, input.z)) + 1000) * 20);
  const vxEnc = Math.round((Math.max(-49, Math.min(49, input.vx)) + 50) * 9);
  const vzEnc = Math.round((Math.max(-49, Math.min(49, input.vz)) + 50) * 9);
  const headingEnc = wrapDeg(input.heading);
  const statusDigit = input.status === 'ghost' ? '2' : input.status === 'shield' ? '1' : '0';
  const kxEnc = Math.round((Math.max(-999, Math.min(999, input.killX)) + 1000) * 4);
  const kzEnc = Math.round((Math.max(-999, Math.min(999, input.killZ)) + 1000) * 4);
  const cleanPseudo = (input.pseudo || 'Geometer').trim().slice(0, 18);
  const lobbyFlag = input.inLobby ? (input.lobbyReady ? '2' : '1') : '0';
  const enchColorIdx = findEnchantIdx(input.enchantColorId);
  const enchEnabledDigit = input.enchantEnabled ? '1' : '0';
  const accLevelDigits = clampDigits(input.accountLevel ?? input.level, 3);
  const emoteDigit = clampDigits(input.lobbyEmote ?? 0, 2);
  const bossDmgSeqDigit = clampDigits((input.bossDmgSeq ?? 0) % 100, 2);
  const bossDmgDeltaDigit = clampDigits(Math.min(9999, input.bossDmgDelta ?? 0), 4);
  const bossTargetSyncDigit = clampDigits((input.bossDmgTargetSyncId ?? 0) % 10000, 4);
  const killSync1Digit = clampDigits((input.killSyncId1 ?? 0) % 1_000_000, 6);
  const killSync2Digit = clampDigits((input.killSyncId2 ?? 0) % 1_000_000, 6);

  return (
    clampDigits(tsModMs, 7) +
    clampDigits(xEnc, 5) +
    clampDigits(zEnc, 5) +
    clampDigits(vxEnc, 3) +
    clampDigits(vzEnc, 3) +
    clampDigits(headingEnc, 3) +
    clampDigits(input.level, 2) +
    clampDigits(Math.round(input.hpPct), 2) +
    statusDigit +
    clampDigits(Math.ceil(input.ghostRemainSec), 2) +
    clampDigits(findColorIdx(input.tesseractColorId), 2) +
    clampDigits(findEnergyIdx(input.energyColorId), 2) +
    clampDigits(findMatIdx(input.tesseractMaterialId), 2) +
    clampDigits(findWeaponIdx(input.lastWeaponId), 2) +
    clampDigits(input.fireSeq % 1000, 3) +
    clampDigits(wrapDeg(input.fireAngle), 3) +
    clampDigits(input.killSeq % 1000, 3) +
    clampDigits(kxEnc, 4) +
    clampDigits(kzEnc, 4) +
    clampDigits(input.killTier, 1) +
    encodeAsciiToDigits(cleanPseudo, 18) +
    clampDigits(input.lastWeaponRank ?? 1, 2) +
    clampDigits(input.lastWeaponTier ?? 0, 1) +
    clampDigits(Math.round(input.fireTargetDist ?? 10), 2) +
    clampDigits(findWeaponIdx(input.secondWeaponId ?? input.lastWeaponId), 2) +
    clampDigits(input.secondWeaponRank ?? 0, 2) +
    clampDigits((input.secondFireSeq ?? 0) % 1000, 3) +
    clampDigits(wrapDeg(input.secondFireAngle ?? input.fireAngle), 3) +
    clampDigits(input.orbitRank ?? 0, 2) +
    clampDigits(input.shieldRank ?? 0, 2) +
    clampDigits(input.auraRank ?? 0, 2) +
    clampDigits(input.pendulumRank ?? 0, 2) +
    clampDigits(input.minkowskiRank ?? 0, 2) +
    lobbyFlag +
    clampDigits(enchColorIdx, 2) +
    enchEnabledDigit +
    accLevelDigits +
    emoteDigit +
    bossDmgSeqDigit +
    bossDmgDeltaDigit +
    bossTargetSyncDigit +
    killSync1Digit +
    killSync2Digit
  );
}

export function decodeCoopPlayerPacket(
  digits: string,
  slot: number,
  localSlot: number,
  nowMs: number,
  prev?: RemotePlayerState
): RemotePlayerState | null {
  if (digits === '0' || digits.length < 59 + 54) return null;

  const x = Number(digits.slice(7, 12)) / 20 - 1000;
  const z = Number(digits.slice(12, 17)) / 20 - 1000;
  const vx = Number(digits.slice(17, 20)) / 9 - 50;
  const vz = Number(digits.slice(20, 23)) / 9 - 50;
  const heading = degToRad(Number(digits.slice(23, 26)));
  const level = Math.max(1, Number(digits.slice(26, 28)) || 1);
  const hpPct = Math.max(0, Math.min(100, Number(digits.slice(28, 30))));
  const stChar = digits.slice(30, 31);
  const status: CoopPlayerStatus = stChar === '2' ? 'ghost' : stChar === '1' ? 'shield' : 'alive';
  const ghostRemainSec = Number(digits.slice(31, 33));
  const colorDef = TESSERACT_COLORS[Number(digits.slice(33, 35))] ?? TESSERACT_COLORS[0];
  const energyDef = ENERGY_COLORS[Number(digits.slice(35, 37))] ?? ENERGY_COLORS[0];
  const matDef = TESSERACT_MATERIALS[Number(digits.slice(37, 39))] ?? TESSERACT_MATERIALS[0];
  const lastWeaponId = WEAPON_ORDER[Number(digits.slice(39, 41))] ?? 'lance';
  const fireSeq = Number(digits.slice(41, 44));
  const fireAngle = degToRad(Number(digits.slice(44, 47)));
  const killSeq = Number(digits.slice(47, 50));
  const killX = Number(digits.slice(50, 54)) / 4 - 1000;
  const killZ = Number(digits.slice(54, 58)) / 4 - 1000;
  const killTierRaw = Number(digits.slice(58, 59));
  const killTier: 1 | 2 | 3 = killTierRaw === 3 ? 3 : killTierRaw === 2 ? 2 : 1;
  const pseudo = decodeDigitsToAscii(digits.slice(59, 113), 18) || `Cube ${slot}`;

  const hasExt = digits.length >= 139;
  const lastWeaponRank = hasExt ? Math.max(1, Number(digits.slice(113, 115)) || 1) : 1;
  const tierRaw = hasExt ? Number(digits.slice(115, 116)) : 0;
  const lastWeaponTier: 0 | 1 | 2 = tierRaw === 2 ? 2 : tierRaw === 1 ? 1 : 0;
  const fireTargetDist = hasExt ? Math.max(2, Math.min(60, Number(digits.slice(116, 118)) || 10)) : 10;
  const secondWeaponId = hasExt ? (WEAPON_ORDER[Number(digits.slice(118, 120))] ?? lastWeaponId) : lastWeaponId;
  const secondWeaponRank = hasExt ? Math.max(0, Number(digits.slice(120, 122)) || 0) : 0;
  const secondFireSeq = hasExt ? Number(digits.slice(122, 125)) || 0 : 0;
  const secondFireAngle = hasExt ? degToRad(Number(digits.slice(125, 128))) : fireAngle;
  const orbitRank = hasExt ? Math.max(0, Number(digits.slice(128, 130)) || 0) : 0;
  const shieldRank = hasExt ? Math.max(0, Number(digits.slice(130, 132)) || 0) : 0;
  const auraRank = hasExt ? Math.max(0, Number(digits.slice(132, 134)) || 0) : 0;
  const pendulumRank = hasExt ? Math.max(0, Number(digits.slice(134, 136)) || 0) : 0;
  const minkowskiRank = hasExt ? Math.max(0, Number(digits.slice(136, 138)) || 0) : 0;
  const lobbyFlag = hasExt ? digits.slice(138, 139) : '0';
  const inLobby = lobbyFlag === '1' || lobbyFlag === '2';
  const lobbyReady = lobbyFlag === '2';

  const hasExt2 = digits.length >= 147;
  const enchDef = hasExt2 ? (ENCHANTMENT_COLORS[Number(digits.slice(139, 141))] ?? ENCHANTMENT_COLORS[0]) : undefined;
  const enchantEnabled = hasExt2 ? digits.slice(141, 142) === '1' : false;
  const accountLevel = hasExt2 ? Math.max(1, Number(digits.slice(142, 145)) || 1) : level;
  const lobbyEmote = hasExt2 ? Number(digits.slice(145, 147)) || 0 : 0;

  const hasBossDmg = digits.length >= 157;
  const bossDmgSeq = hasBossDmg ? Number(digits.slice(147, 149)) || 0 : 0;
  const bossDmgTotal = hasBossDmg ? Number(digits.slice(149, 153)) || 0 : 0;
  const bossDmgTargetSyncId = hasBossDmg ? Number(digits.slice(153, 157)) || 0 : 0;

  const hasKillSync = digits.length >= 169;
  const killSyncId1 = hasKillSync ? Number(digits.slice(157, 163)) || 0 : 0;
  const killSyncId2 = hasKillSync ? Number(digits.slice(163, 169)) || 0 : 0;

  return {
    slot,
    pseudo,
    x,
    z,
    vx,
    vz,
    prevX: prev ? prev.x : x,
    prevZ: prev ? prev.z : z,
    prevVx: prev ? prev.vx : vx,
    prevVz: prev ? prev.vz : vz,
    prevPacketAtMs: prev ? prev.lastPacketAtMs : nowMs - 110,
    smoothVx: prev ? prev.smoothVx : vx,
    smoothVz: prev ? prev.smoothVz : vz,
    renderX: prev ? prev.renderX : x,
    renderZ: prev ? prev.renderZ : z,
    renderHeading: prev ? prev.renderHeading : heading,
    heading,
    level,
    hpPct,
    status,
    ghostRemainSec,
    tesseractColorId: colorDef.id,
    energyColorId: energyDef.id,
    tesseractMaterialId: matDef.id,
    enchantColorId: enchDef?.id,
    enchantEnabled,
    accountLevel,
    isHost: slot === 1,
    lastWeaponId,
    lastWeaponRank,
    lastWeaponTier,
    fireSeq,
    fireAngle,
    fireTargetDist,
    secondWeaponId,
    secondWeaponRank,
    secondFireSeq,
    secondFireAngle,
    orbitRank,
    shieldRank,
    auraRank,
    pendulumRank,
    minkowskiRank,
    inLobby,
    lobbyReady,
    lobbyEmote,
    bossDmgSeq,
    bossDmgTotal,
    bossDmgTargetSyncId,
    killSyncId1,
    killSyncId2,
    killSeq,
    killX,
    killZ,
    killTier,
    lastPacketAtMs: nowMs,
    connected: true,
  };
}

export function encodeCoopHostPacket(params: {
  runState: 'lobby' | 'in_game' | 'ended';
  seed: number;
  arenaId: SpawnArenaId;
  elapsedSec: number;
  bosses?: CoopHostBossState[];
}): string {
  const tsModMs = Date.now() % 10_000_000;
  const stateDigit = params.runState === 'in_game' ? '1' : params.runState === 'ended' ? '2' : '0';
  let out =
    clampDigits(tsModMs, 7) +
    stateDigit +
    clampDigits(params.seed, 9) +
    encodeArenaIdx(params.arenaId) +
    clampDigits(params.elapsedSec, 5);

  const bList = params.bosses ?? [];
  const bCount = Math.min(2, bList.length);
  out += String(bCount);

  for (let i = 0; i < 2; i++) {
    if (i < bCount) {
      const b = bList[i];
      const kindIdx = BOSS_KIND_ORDER.indexOf(b.kind as BossKind);
      const kVal = kindIdx >= 0 ? kindIdx : 0;
      const bxEnc = Math.round((Math.max(-999, Math.min(999, b.x)) + 1000) * 20);
      const bzEnc = Math.round((Math.max(-999, Math.min(999, b.z)) + 1000) * 20);
      const hpPerm = Math.max(0, Math.min(1000, Math.round(b.hpPermille)));
      const phaseVal = Math.max(1, Math.min(4, Math.round(b.phase)));
      const atkKind = Math.max(0, Math.min(7, Math.round(b.attackKind)));
      const atkSeq = Math.max(0, Math.min(15, Math.round(b.attackSeq)));
      const invulnDigit = b.invuln ? '1' : '0';
      const dirDeg = wrapDeg(b.dirRad);

      out +=
        clampDigits(b.syncId % 100_000, 5) +
        clampDigits(kVal, 2) +
        clampDigits(bxEnc, 5) +
        clampDigits(bzEnc, 5) +
        clampDigits(hpPerm, 4) +
        String(phaseVal) +
        String(atkKind) +
        clampDigits(atkSeq, 2) +
        invulnDigit +
        clampDigits(dirDeg, 3) +
        '0000';
    } else {
      out += '0'.repeat(33);
    }
  }
  return out;
}

export function decodeCoopHostPacket(digits: string): CoopHostSignal | null {
  if (digits.length < 23) return null;
  const tsModMs = Number(digits.slice(0, 7));
  const stateDigit = digits.slice(7, 8);
  const runState: CoopHostSignal['runState'] =
    stateDigit === '1' ? 'in_game' : stateDigit === '2' ? 'ended' : 'lobby';
  const seed = Number(digits.slice(8, 17));
  const arenaId = decodeArenaIdx(digits.slice(17, 18));
  const elapsedSec = Number(digits.slice(18, 23));

  const bosses: CoopHostBossState[] = [];
  if (digits.length >= 24) {
    const bCount = Math.min(2, Number(digits.slice(23, 24)) || 0);
    for (let i = 0; i < bCount; i++) {
      const offset = 24 + i * 33;
      if (digits.length >= offset + 29) {
        const syncId = Number(digits.slice(offset, offset + 5));
        const kindIdx = Number(digits.slice(offset + 5, offset + 7));
        const kind = BOSS_KIND_ORDER[kindIdx] ?? BOSS_KIND_ORDER[0];
        const x = Number(digits.slice(offset + 7, offset + 12)) / 20 - 1000;
        const z = Number(digits.slice(offset + 12, offset + 17)) / 20 - 1000;
        const hpPermille = Number(digits.slice(offset + 17, offset + 21));
        const phase = Number(digits.slice(offset + 21, offset + 22));
        const attackKind = Number(digits.slice(offset + 22, offset + 23));
        const attackSeq = Number(digits.slice(offset + 23, offset + 25));
        const invuln = digits.slice(offset + 25, offset + 26) === '1';
        const dirRad = degToRad(Number(digits.slice(offset + 26, offset + 29)));
        bosses.push({
          syncId,
          kind,
          x,
          z,
          hpPermille,
          phase,
          attackKind,
          attackSeq,
          invuln,
          dirRad,
        });
      }
    }
  }

  return {
    runState,
    seed,
    arenaId,
    elapsedSec,
    tsModMs,
    bosses,
  };
}

/**
 * Global TurboWarp cloud beacon relay (run pulses & discovery).
 */
export class TurboWarpCloudRelay {
  private ws: WebSocket | null = null;
  private status: TurboWarpStatus = 'offline';
  private userTag = 'Geometer';
  private reconnectTimer: number | null = null;
  private retryDelayMs = 4000;
  private disposed = false;
  private pulses = new Map<number, TurboWarpPulse>();
  private lobbies = new Map<number, TurboWarpV2LobbyBeacon>();
  private liveScores = new Map<string, TurboWarpLiveScore>();
  private pendingSets = new Map<string, string>();
  private lastPacketAtMs = 0;
  private listeners = new Set<(snap: TurboWarpSnapshot) => void>();

  public subscribe(cb: (snap: TurboWarpSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.getSnapshot());
    return () => {
      this.listeners.delete(cb);
    };
  }

  public getSnapshot(): TurboWarpSnapshot {
    const nowSec = Math.floor(Date.now() / 1000);
    const activeBeacons = Array.from(this.pulses.values())
      .filter((p) => p.timestampSec > 0 && nowSec - p.timestampSec <= 86400 * 7)
      .sort((a, b) => b.timestampSec - a.timestampSec);
    const v2Lobbies = Array.from(this.lobbies.values())
      .filter((l) => l.timestampSec > 0 && nowSec - l.timestampSec <= 3600)
      .sort((a, b) => b.timestampSec - a.timestampSec);
    const liveScores = Array.from(this.liveScores.values())
      .filter((s) => s.timestampSec > 0 && nowSec - s.timestampSec <= 86400 * 7)
      .sort((a, b) => b.timestampSec - a.timestampSec);
    return {
      status: this.status,
      activeBeacons,
      v2Lobbies,
      liveScores,
      lastPacketAtMs: this.lastPacketAtMs,
    };
  }

  public connect(userTag?: string): void {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    if (userTag) {
      this.userTag = userTag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 18) || 'Geometer';
    }
    this.disposed = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.status = 'connecting';
    this.emit();

    try {
      const ws = new WebSocket(TW_ENDPOINT);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed || this.ws !== ws) return;
        this.retryDelayMs = 4000;
        ws.send(
          JSON.stringify({
            method: 'handshake',
            project_id: TW_PROJECT_ID,
            user: this.userTag,
          })
        );
        this.status = 'connected';
        if (this.pendingSets.size > 0) {
          for (const [varName, val] of this.pendingSets.entries()) {
            try {
              ws.send(JSON.stringify({ method: 'set', name: varName, value: val }));
            } catch {
              // Ignore transient send errors
            }
          }
          this.pendingSets.clear();
        }
        this.emit();
      };

      ws.onmessage = (evt) => {
        if (typeof evt.data !== 'string') return;
        const lines = evt.data.split('\n');
        let updated = false;
        for (const rawLine of lines) {
          const trimmed = rawLine.trim();
          if (!trimmed) continue;
          try {
            const msg = JSON.parse(trimmed) as { method?: string; name?: string; value?: string | number };
            if (msg.method === 'set' && typeof msg.name === 'string' && msg.value !== undefined) {
              if (this.ingestVariable(msg.name, String(msg.value))) {
                updated = true;
              }
            }
          } catch {
            // Ignore malformed relay frames
          }
        }
        if (updated) {
          this.lastPacketAtMs = Date.now();
          this.emit();
        }
      };

      ws.onerror = () => {
        // Handled cleanly on close
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
        }
        if (this.disposed) {
          this.status = 'offline';
          this.emit();
          return;
        }
        this.status = 'reconnecting';
        this.emit();
        const delay = this.retryDelayMs;
        this.retryDelayMs = Math.min(45000, Math.round(this.retryDelayMs * 1.6));
        this.reconnectTimer = window.setTimeout(() => {
          this.connect();
        }, delay);
      };
    } catch {
      this.status = 'offline';
      this.emit();
    }
  }

  public disconnect(): void {
    this.disposed = true;
    if (this.reconnectTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.status = 'offline';
    this.emit();
  }

  public publishRunPulse(params: {
    uid: string;
    tag: string;
    level: number;
    kills: number;
    durationSec: number;
    arenaId: SpawnArenaId;
  }): boolean {
    if (isDebugSandboxActive()) return false;
    const slot = hashSlot(params.uid, 8);
    const tsSec = Math.floor(Date.now() / 1000);
    const packet =
      clampDigits(tsSec, 10) +
      clampDigits(params.level, 3) +
      clampDigits(params.kills, 7) +
      clampDigits(params.durationSec, 5) +
      encodeArenaIdx(params.arenaId) +
      encodeAsciiToDigits(params.tag, 12);

    const varName = `☁ MG_PULSE_${slot}`;
    this.pulses.set(slot, {
      slot,
      tag: params.tag.slice(0, 12) || 'Geometer',
      level: params.level,
      kills: params.kills,
      durationSec: Math.floor(params.durationSec),
      arenaId: params.arenaId,
      timestampSec: tsSec,
    });
    this.lastPacketAtMs = Date.now();
    this.emit();

    return this.sendSet(varName, packet);
  }

  public publishV2LobbyBeacon(params: {
    slot?: number;
    roomCode: string;
    hostTag: string;
    arenaId: SpawnArenaId;
    playerCount: number;
    status: 'open' | 'in_game';
  }): boolean {
    const slot = params.slot ?? hashSlot(params.roomCode, 8);
    const tsSec = Math.floor(Date.now() / 1000);
    const packet =
      clampDigits(tsSec, 10) +
      (params.status === 'in_game' ? '2' : '1') +
      clampDigits(params.playerCount, 1) +
      encodeArenaIdx(params.arenaId) +
      encodeAsciiToDigits(params.roomCode, 6) +
      encodeAsciiToDigits(params.hostTag, 12);

    const varName = `☁ MG_V2_LOBBY_${slot}`;
    this.lobbies.set(slot, {
      slot,
      roomCode: params.roomCode.slice(0, 6).toUpperCase(),
      hostTag: params.hostTag.slice(0, 12) || 'Host',
      arenaId: params.arenaId,
      playerCount: params.playerCount,
      status: params.status,
      timestampSec: tsSec,
    });
    this.lastPacketAtMs = Date.now();
    this.emit();

    return this.sendSet(varName, packet);
  }

  public publishLiveScore(params: {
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
    arenaId: SpawnArenaId;
    arenaBestKills: number;
    arenaBestTimeSec: number;
    arenaBestBosses: number;
    arenaBestLevel: number;
  }): boolean {
    if (isDebugSandboxActive()) return false;
    const slot = hashSlot(params.uid, 8);
    const uidHashNum = hashSlot(params.uid, 89_999_999) + 10_000_000;
    const uidTag = clampDigits(uidHashNum, 8);
    const tsSec = Math.floor(Date.now() / 1000);
    const cleanName = (params.displayName || 'Geometer').trim().slice(0, 16) || 'Geometer';

    const packet =
      clampDigits(tsSec, 10) +
      uidTag +
      clampDigits(params.accountLevel, 3) +
      clampDigits(params.totalXp, 10) +
      clampDigits(params.totalKills, 9) +
      clampDigits(params.totalPlayTimeSec, 8) +
      clampDigits(params.totalRuns, 6) +
      clampDigits(params.bestTimeSec, 5) +
      clampDigits(params.bestKills, 7) +
      clampDigits(params.bestLevel, 3) +
      clampDigits(params.bestBosses, 4) +
      encodeArenaIdx(params.arenaId) +
      clampDigits(params.arenaBestKills, 7) +
      clampDigits(params.arenaBestTimeSec, 5) +
      clampDigits(params.arenaBestBosses, 4) +
      clampDigits(params.arenaBestLevel, 3) +
      clampDigits(findColorIdx(params.tesseractColorId), 2) +
      clampDigits(findEnergyIdx(params.energyColorId), 2) +
      encodeAsciiToDigits(cleanName, 16);

    const varName = `☁ MG_SCORE_${slot}`;
    const entry: TurboWarpLiveScore = {
      slot,
      uidTag,
      displayName: cleanName,
      tesseractColorId: params.tesseractColorId,
      energyColorId: params.energyColorId,
      accountLevel: Math.max(1, params.accountLevel),
      totalXp: Math.max(0, Math.floor(params.totalXp)),
      totalKills: Math.max(0, Math.floor(params.totalKills)),
      totalPlayTimeSec: Math.max(0, Math.floor(params.totalPlayTimeSec)),
      totalRuns: Math.max(0, Math.floor(params.totalRuns)),
      bestTimeSec: Math.max(0, Math.floor(params.bestTimeSec)),
      bestKills: Math.max(0, Math.floor(params.bestKills)),
      bestLevel: Math.max(1, Math.floor(params.bestLevel)),
      bestBosses: Math.max(0, Math.floor(params.bestBosses)),
      arenaId: params.arenaId,
      arenaBestKills: Math.max(0, Math.floor(params.arenaBestKills)),
      arenaBestTimeSec: Math.max(0, Math.floor(params.arenaBestTimeSec)),
      arenaBestBosses: Math.max(0, Math.floor(params.arenaBestBosses)),
      arenaBestLevel: Math.max(1, Math.floor(params.arenaBestLevel)),
      timestampSec: tsSec,
    };
    this.liveScores.set(`${uidTag}:${params.arenaId}`, entry);
    this.lastPacketAtMs = Date.now();
    this.emit();

    return this.sendSet(varName, packet);
  }

  private sendSet(name: string, numericValue: string): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.pendingSets.set(name, numericValue);
      return false;
    }
    try {
      this.ws.send(
        JSON.stringify({
          method: 'set',
          name,
          value: numericValue,
        })
      );
      return true;
    } catch {
      this.pendingSets.set(name, numericValue);
      return false;
    }
  }

  private ingestVariable(name: string, rawVal: string): boolean {
    const digits = rawVal.replace(/[^0-9]/g, '');
    if (name.startsWith('☁ MG_PULSE_')) {
      const slot = Number(name.replace('☁ MG_PULSE_', ''));
      if (!Number.isInteger(slot) || slot < 1 || slot > 8 || digits.length < 26 + 36) return false;
      const timestampSec = Number(digits.slice(0, 10));
      const level = Number(digits.slice(10, 13));
      const kills = Number(digits.slice(13, 20));
      const durationSec = Number(digits.slice(20, 25));
      const arenaId = decodeArenaIdx(digits.slice(25, 26));
      const tag = decodeDigitsToAscii(digits.slice(26, 62), 12) || `Node-${slot}`;
      this.pulses.set(slot, { slot, tag, level, kills, durationSec, arenaId, timestampSec });
      return true;
    }
    if (name.startsWith('☁ MG_SCORE_')) {
      const slot = Number(name.replace('☁ MG_SCORE_', ''));
      if (!Number.isInteger(slot) || slot < 1 || slot > 8 || digits.length < 97 + 48) return false;
      const timestampSec = Number(digits.slice(0, 10));
      const uidTag = digits.slice(10, 18);
      const accountLevel = Math.max(1, Number(digits.slice(18, 21)) || 1);
      const totalXp = Number(digits.slice(21, 31)) || 0;
      const totalKills = Number(digits.slice(31, 40)) || 0;
      const totalPlayTimeSec = Number(digits.slice(40, 48)) || 0;
      const totalRuns = Number(digits.slice(48, 54)) || 0;
      const bestTimeSec = Number(digits.slice(54, 59)) || 0;
      const bestKills = Number(digits.slice(59, 66)) || 0;
      const bestLevel = Math.max(1, Number(digits.slice(66, 69)) || 1);
      const bestBosses = Number(digits.slice(69, 73)) || 0;
      const arenaId = decodeArenaIdx(digits.slice(73, 74));
      const arenaBestKills = Number(digits.slice(74, 81)) || 0;
      const arenaBestTimeSec = Number(digits.slice(81, 86)) || 0;
      const arenaBestBosses = Number(digits.slice(86, 90)) || 0;
      const arenaBestLevel = Math.max(1, Number(digits.slice(90, 93)) || 1);
      const colorDef = TESSERACT_COLORS[Number(digits.slice(93, 95))] ?? TESSERACT_COLORS[0];
      const energyDef = ENERGY_COLORS[Number(digits.slice(95, 97))] ?? ENERGY_COLORS[0];
      const displayName = decodeDigitsToAscii(digits.slice(97, 145), 16) || `Geometer-${slot}`;
      this.liveScores.set(`${uidTag}:${arenaId}`, {
        slot,
        uidTag,
        displayName,
        tesseractColorId: colorDef.id,
        energyColorId: energyDef.id,
        accountLevel,
        totalXp,
        totalKills,
        totalPlayTimeSec,
        totalRuns,
        bestTimeSec,
        bestKills,
        bestLevel,
        bestBosses,
        arenaId,
        arenaBestKills,
        arenaBestTimeSec,
        arenaBestBosses,
        arenaBestLevel,
        timestampSec,
      });
      return true;
    }
    if (name.startsWith('☁ MG_V2_LOBBY_')) {
      const slot = Number(name.replace('☁ MG_V2_LOBBY_', ''));
      if (!Number.isInteger(slot) || slot < 1 || slot > 8 || digits.length < 13 + 54) return false;
      const timestampSec = Number(digits.slice(0, 10));
      const status = digits.slice(10, 11) === '2' ? 'in_game' : 'open';
      const playerCount = Math.max(1, Math.min(9, Number(digits.slice(11, 12)) || 1));
      const arenaId = decodeArenaIdx(digits.slice(12, 13));
      const roomCode = (decodeDigitsToAscii(digits.slice(13, 31), 6) || `4D${slot}000`).toUpperCase();
      const hostTag = decodeDigitsToAscii(digits.slice(31, 67), 12) || 'Geometer';
      this.lobbies.set(slot, {
        slot,
        roomCode,
        hostTag,
        arenaId,
        playerCount,
        status,
        timestampSec,
      });
      return true;
    }
    return false;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }
}

export const turboWarpRelay = new TurboWarpCloudRelay();

/**
 * Dedicated 9-slot ultra-low-latency TurboWarp Room Channel (`magic-geometry-4d-room-<6digit>`).
 * Uses `☁ P1..☁ P9` + `☁ HOST` + BroadcastChannel zero-latency local bridge.
 */
export class CoopTurboWarpSession {
  readonly roomCode: string;
  readonly twChannelId: string;
  readonly localSlot: number;
  readonly userTag: string;

  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private status: TurboWarpStatus = 'offline';
  private disposed = false;
  private reconnectTimer: number | null = null;
  private flushTimer: number | null = null;
  private retryDelayMs = 1500;
  private remotes = new Map<number, RemotePlayerState>();
  private hostSignal: CoopHostSignal | null = null;
  private pendingVars = new Map<string, string>();
  private lastSentAtMs = new Map<string, number>();
  private onKillDropCb: ((x: number, z: number, tier: 1 | 2 | 3) => void) | null = null;
  private onHostSignalCb: ((sig: CoopHostSignal) => void) | null = null;
  private onRemoteFireCb: ((evt: CoopRemoteFireEvent) => void) | null = null;
  private onStatusChangeCb: ((status: TurboWarpStatus) => void) | null = null;
  private onLobbyPeerUpdateCb: ((peers: RemotePlayerState[]) => void) | null = null;
  private onRemoteKillSyncCb: ((killSyncId1: number, killSyncId2: number, slot: number) => void) | null = null;
  private onRemoteBossDamageCb: ((syncId: number, dmgDelta: number, slot: number) => void) | null = null;
  private onLobbyEmoteCb: ((slot: number, emoteId: number) => void) | null = null;

  public static readonly MIN_SEND_INTERVAL_MS = 135;

  constructor(params: {
    roomCode: string;
    twChannelId: string;
    localSlot: number;
    userTag: string;
  }) {
    this.roomCode = params.roomCode;
    this.twChannelId = params.twChannelId || `magic-geometry-4d-room-${params.roomCode}`;
    this.localSlot = Math.max(1, Math.min(9, params.localSlot));
    // TurboWarp strictly rejects usernames > 20 chars with close code 4002; keep userTag <= 15 so `${userTag}_S${slot}` <= 18
    const asciiTag = params.userTag
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 15);
    this.userTag = asciiTag.length >= 2 ? asciiTag : 'Geometer';
  }

  public setCallbacks(cbs: {
    onKillDrop?: (x: number, z: number, tier: 1 | 2 | 3) => void;
    onHostSignal?: (sig: CoopHostSignal) => void;
    onRemoteFire?: (evt: CoopRemoteFireEvent) => void;
    onStatusChange?: (status: TurboWarpStatus) => void;
    onLobbyPeerUpdate?: (peers: RemotePlayerState[]) => void;
    onRemoteKillSync?: (killSyncId1: number, killSyncId2: number, slot: number) => void;
    onRemoteBossDamage?: (syncId: number, dmgDelta: number, slot: number) => void;
    onLobbyEmote?: (slot: number, emoteId: number) => void;
  }): void {
    this.onKillDropCb = cbs.onKillDrop ?? null;
    this.onHostSignalCb = cbs.onHostSignal ?? null;
    this.onRemoteFireCb = cbs.onRemoteFire ?? null;
    this.onStatusChangeCb = cbs.onStatusChange ?? null;
    this.onLobbyPeerUpdateCb = cbs.onLobbyPeerUpdate ?? null;
    this.onRemoteKillSyncCb = cbs.onRemoteKillSync ?? null;
    this.onRemoteBossDamageCb = cbs.onRemoteBossDamage ?? null;
    this.onLobbyEmoteCb = cbs.onLobbyEmote ?? null;
  }

  private setStatus(next: TurboWarpStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.onStatusChangeCb?.(next);
  }

  public getStatus(): TurboWarpStatus {
    return this.status;
  }

  public getRemotePlayers(maxAgeMs = 12_000): RemotePlayerState[] {
    const now = Date.now();
    const out: RemotePlayerState[] = [];
    for (const p of this.remotes.values()) {
      if (p.slot === this.localSlot) continue;
      if (now - p.lastPacketAtMs <= maxAgeMs) {
        p.connected = true;
        out.push(p);
      } else {
        p.connected = false;
      }
    }
    return out;
  }

  public getHostSignal(): CoopHostSignal | null {
    return this.hostSignal;
  }

  public connect(): void {
    if (typeof window === 'undefined') return;
    this.disposed = false;

    if (typeof BroadcastChannel !== 'undefined' && !this.bc) {
      try {
        this.bc = new BroadcastChannel(`mg_v2_room_${this.roomCode}`);
        this.bc.onmessage = (evt) => {
          const msg = evt.data as { name?: string; value?: string };
          if (msg && typeof msg.name === 'string' && typeof msg.value === 'string') {
            this.ingestRoomVar(msg.name, msg.value);
          }
        };
      } catch {
        this.bc = null;
      }
    }

    if (typeof WebSocket === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.setStatus('connecting');
    try {
      const ws = new WebSocket(TW_ENDPOINT);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed || this.ws !== ws) return;
        this.retryDelayMs = 1500;
        const handshakeUser = `${this.userTag}_S${this.localSlot}`.slice(0, 20);
        ws.send(
          JSON.stringify({
            method: 'handshake',
            project_id: this.twChannelId,
            user: handshakeUser,
          })
        );
        this.setStatus('connected');
        this.flushPendingVars();
      };

      ws.onmessage = (evt) => {
        if (typeof evt.data !== 'string') return;
        const lines = evt.data.split('\n');
        for (const rawLine of lines) {
          const trimmed = rawLine.trim();
          if (!trimmed) continue;
          try {
            const msg = JSON.parse(trimmed) as { method?: string; name?: string; value?: string | number };
            if (msg.method === 'set' && typeof msg.name === 'string' && msg.value !== undefined) {
              this.ingestRoomVar(msg.name, String(msg.value));
            }
          } catch {
            // Ignore malformed TurboWarp frames
          }
        }
      };

      ws.onerror = () => {
        // Reconnect handled in onclose
      };

      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (this.disposed) {
          this.setStatus('offline');
          return;
        }
        this.setStatus('reconnecting');
        const delay = this.retryDelayMs;
        this.retryDelayMs = Math.min(12_000, Math.round(this.retryDelayMs * 1.5));
        this.reconnectTimer = window.setTimeout(() => {
          this.connect();
        }, delay);
      };
    } catch {
      this.setStatus('offline');
    }
  }

  public disconnect(): void {
    this.disposed = true;
    if (this.reconnectTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.flushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.pendingVars.clear();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // Ignore
      }
      this.bc = null;
    }
    this.setStatus('offline');
  }

  public sendLocalState(input: CoopLocalPacketInput, urgent = false): void {
    const slot = Math.max(1, Math.min(9, input.slot));
    const packet = encodeCoopPlayerPacket(input);
    const varName = `☁ P${slot}`;
    this.broadcastAndSend(varName, packet, urgent);
  }

  public sendLobbyPresence(params: {
    slot: number;
    pseudo: string;
    tesseractColorId: string;
    energyColorId: string;
    tesseractMaterialId?: string;
    enchantEnabled?: boolean;
    enchantColorId?: string;
    accountLevel?: number;
    ready: boolean;
  }): void {
    this.sendLocalState(
      {
        slot: params.slot,
        pseudo: params.pseudo,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        heading: 0,
        level: params.accountLevel ?? 1,
        hpPct: 100,
        status: 'alive',
        ghostRemainSec: 0,
        tesseractColorId: params.tesseractColorId,
        energyColorId: params.energyColorId,
        tesseractMaterialId: params.tesseractMaterialId ?? 'matte_clay',
        enchantEnabled: params.enchantEnabled,
        enchantColorId: params.enchantColorId,
        accountLevel: params.accountLevel,
        lastWeaponId: 'lance',
        fireSeq: 0,
        fireAngle: 0,
        killSeq: 0,
        killX: 0,
        killZ: 0,
        killTier: 1,
        inLobby: true,
        lobbyReady: params.ready,
      },
      true
    );
  }

  public sendLobbyMovement(params: {
    slot: number;
    pseudo: string;
    x: number;
    z: number;
    vx: number;
    vz: number;
    heading: number;
    accountLevel: number;
    ready: boolean;
    tesseractColorId: string;
    energyColorId: string;
    tesseractMaterialId?: string;
    enchantEnabled?: boolean;
    enchantColorId?: string;
    lobbyEmote?: number;
  }): void {
    this.sendLocalState(
      {
        slot: params.slot,
        pseudo: params.pseudo,
        x: params.x,
        z: params.z,
        vx: params.vx,
        vz: params.vz,
        heading: params.heading,
        level: params.accountLevel,
        hpPct: 100,
        status: 'alive',
        ghostRemainSec: 0,
        tesseractColorId: params.tesseractColorId,
        energyColorId: params.energyColorId,
        tesseractMaterialId: params.tesseractMaterialId ?? 'matte_clay',
        enchantEnabled: params.enchantEnabled,
        enchantColorId: params.enchantColorId,
        accountLevel: params.accountLevel,
        lastWeaponId: 'lance',
        fireSeq: 0,
        fireAngle: 0,
        killSeq: 0,
        killX: 0,
        killZ: 0,
        killTier: 1,
        inLobby: true,
        lobbyReady: params.ready,
        lobbyEmote: params.lobbyEmote ?? 0,
      },
      false
    );
  }

  public clearLobbyPresence(slot: number): void {
    const s = Math.max(1, Math.min(9, slot));
    this.broadcastAndSend(`☁ P${s}`, '0', true);
  }

  public sendHostSignal(params: {
    runState: 'lobby' | 'in_game' | 'ended';
    seed: number;
    arenaId: SpawnArenaId;
    elapsedSec: number;
    bosses?: CoopHostBossState[];
  }): void {
    const packet = encodeCoopHostPacket(params);
    this.hostSignal = {
      runState: params.runState,
      seed: params.seed,
      arenaId: params.arenaId,
      elapsedSec: params.elapsedSec,
      tsModMs: Date.now() % 10_000_000,
      bosses: params.bosses,
    };
    this.broadcastAndSend('☁ HOST', packet, true);
  }

  private broadcastAndSend(name: string, numericValue: string, urgent = false): void {
    if (this.bc) {
      try {
        this.bc.postMessage({ name, value: numericValue });
      } catch {
        // Ignore
      }
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.pendingVars.set(name, numericValue);
      return;
    }
    const now = Date.now();
    const lastSent = this.lastSentAtMs.get(name) ?? 0;
    const waitMs = CoopTurboWarpSession.MIN_SEND_INTERVAL_MS - (now - lastSent);
    if (!urgent && waitMs > 0) {
      this.pendingVars.set(name, numericValue);
      this.scheduleFlush(waitMs + 4);
      return;
    }
    this.sendNow(name, numericValue, now);
  }

  private sendNow(name: string, numericValue: string, nowMs: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.pendingVars.set(name, numericValue);
      return;
    }
    try {
      this.ws.send(
        JSON.stringify({
          method: 'set',
          name,
          value: numericValue,
        })
      );
      recordTurboWarpSend(name, numericValue.length);
      this.lastSentAtMs.set(name, nowMs);
      this.pendingVars.delete(name);
    } catch {
      this.pendingVars.set(name, numericValue);
    }
  }

  private scheduleFlush(delayMs: number): void {
    if (this.flushTimer !== null || typeof window === 'undefined' || this.disposed) return;
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = null;
      this.flushPendingVars();
    }, Math.max(10, delayMs));
  }

  private flushPendingVars(): void {
    if (this.disposed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    let nextWaitMs = Infinity;
    for (const [name, val] of Array.from(this.pendingVars.entries())) {
      const lastSent = this.lastSentAtMs.get(name) ?? 0;
      const waitMs = CoopTurboWarpSession.MIN_SEND_INTERVAL_MS - (now - lastSent);
      if (waitMs <= 0) {
        this.sendNow(name, val, now);
      } else if (waitMs < nextWaitMs) {
        nextWaitMs = waitMs;
      }
    }
    if (Number.isFinite(nextWaitMs)) {
      this.scheduleFlush(nextWaitMs + 4);
    }
  }

  private ingestRoomVar(name: string, rawVal: string): void {
    const digits = rawVal.replace(/[^0-9]/g, '');
    recordTurboWarpReceive(name, digits.length);

    if (name === '☁ HOST') {
      const sig = decodeCoopHostPacket(digits);
      if (!sig) return;
      this.hostSignal = sig;
      this.onHostSignalCb?.(sig);
      return;
    }

    if (name.startsWith('☁ P')) {
      const slot = Number(name.slice(3));
      if (!Number.isInteger(slot) || slot < 1 || slot > 9 || slot === this.localSlot) return;
      if (digits === '0' || digits.length < 10) {
        if (this.remotes.delete(slot)) {
          this.onLobbyPeerUpdateCb?.(this.getRemotePlayers(25_000));
        }
        return;
      }

      const prev = this.remotes.get(slot);
      const nowMs = Date.now();
      const state = decodeCoopPlayerPacket(digits, slot, this.localSlot, nowMs, prev);
      if (!state) return;

      this.remotes.set(slot, state);

      if (this.onLobbyPeerUpdateCb) {
        this.onLobbyPeerUpdateCb(this.getRemotePlayers(25_000));
      }

      // Check lobby emote
      if (state.inLobby && state.lobbyEmote && (!prev || prev.lobbyEmote !== state.lobbyEmote)) {
        this.onLobbyEmoteCb?.(slot, state.lobbyEmote);
      }

      // Check remote weapons fire
      if (prev && !state.inLobby && state.status !== 'ghost') {
        if (state.fireSeq !== prev.fireSeq) {
          this.onRemoteFireCb?.({
            player: state,
            weaponId: state.lastWeaponId,
            rank: state.lastWeaponRank,
            tier: state.lastWeaponTier,
            angle: state.fireAngle,
            targetDist: state.fireTargetDist,
          });
        }
        if (state.secondWeaponRank > 0 && state.secondFireSeq !== prev.secondFireSeq) {
          this.onRemoteFireCb?.({
            player: state,
            weaponId: state.secondWeaponId,
            rank: state.secondWeaponRank,
            tier: state.secondWeaponRank >= 15 ? 2 : state.secondWeaponRank >= 8 ? 1 : 0,
            angle: state.secondFireAngle,
            targetDist: state.fireTargetDist,
          });
        }
      }

      // Check remote kill drops & sync kills
      if (prev && !state.inLobby && state.killSeq !== prev.killSeq) {
        this.onKillDropCb?.(state.killX, state.killZ, state.killTier);
      }
      if (state.killSyncId1 && (!prev || prev.killSyncId1 !== state.killSyncId1 || prev.killSyncId2 !== state.killSyncId2)) {
        this.onRemoteKillSyncCb?.(state.killSyncId1, state.killSyncId2 || 0, slot);
      }

      // Check remote boss damage
      if (state.bossDmgSeq && state.bossDmgTotal && (!prev || prev.bossDmgSeq !== state.bossDmgSeq)) {
        const delta = prev ? Math.max(0, state.bossDmgTotal - (prev.bossDmgTotal || 0)) : state.bossDmgTotal;
        if (delta > 0 && state.bossDmgTargetSyncId) {
          this.onRemoteBossDamageCb?.(state.bossDmgTargetSyncId, delta, slot);
        }
      }
    }
  }
}

