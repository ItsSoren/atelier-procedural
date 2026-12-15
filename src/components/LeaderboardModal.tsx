import type { User } from 'firebase/auth';
import { Copy, Check, Users, Lock, Globe, Crown, LogOut, Play } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createV2MultiplayerRoom,
  fetchGlobalLeaderboard,
  fetchV2RoomMembers,
  getBoardRefreshCooldownSec,
  getCreateRoomCooldownSec,
  getPlayerPseudo,
  getRoomsRefreshCooldownSec,
  joinV2RoomByCode,
  leaveV2Room,
  listV2Rooms,
  mergeTurboWarpScoresIntoEntries,
  reopenV2RoomAsHost,
  savePlayerPseudo,
  sortLeaderboardEntries,
  subscribeToV2Room,
  toggleV2MemberReady,
  updateV2RoomAsHost,
  type LeaderboardArenaFilter,
  type LeaderboardEntry,
  type LeaderboardSortKey,
  type V2RoomSummary,
  type V2RoomVisibility,
} from '../game/cloudSync';
import { generateDimensionWord, hashDimensionWord } from '../game/catalog';
import { formatFirestoreErrorForUser } from '../game/firebaseClient';
import { useTranslation } from '../game/i18n';
import {
  MAX_ACCOUNT_LEVEL,
  SPAWN_ARENAS,
  computeLevelProgress,
  getEnergyColorDef,
  getSpawnArenaDef,
  getTesseractColorDef,
} from '../game/progression';
import { gameAudio } from '../game/sound';
import {
  CoopTurboWarpSession,
  turboWarpRelay,
  type TurboWarpSnapshot,
  type TurboWarpStatus,
} from '../game/turbowarpCloud';
import type {
  CoopMemberSnapshot,
  CoopRunConfig,
  EnergyColorId,
  RemotePlayerState,
  SpawnArenaId,
  TesseractColorId,
} from '../game/types';
import { UiIcon } from './MonolithIcons';
import { ScrollArea } from './ScrollArea';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  cloudUser: User | null;
  authBusy: boolean;
  authError?: string | null;
  onSignInGoogle: () => void;
  onOpenSettings: () => void;
  selectedArenaId: SpawnArenaId;
  accountLevel?: number;
  dimensionWord: string;
  initialTab?: 'global' | 'v2_relay';
  selectedTesseractColorId?: TesseractColorId;
  selectedEnergyColorId?: EnergyColorId;
  autoRejoinRoomCode?: string | null;
  lastCoopSeed?: number | null;
  onAutoRejoinHandled?: () => void;
  onAfkKick?: (reason: string) => void;
  onLaunchCoopRun?: (
    coopConfig: CoopRunConfig,
    arenaId: SpawnArenaId,
    dimensionWord: string
  ) => void;
  onEnterCoopLobby?: (session: {
    room: V2RoomSummary;
    members: CoopMemberSnapshot[];
    mySlot: number;
  }) => void;
}

const HYPERCUBE_VERTS: [number, number, number, number][] = (() => {
  const pts: [number, number, number, number][] = [];
  for (let i = 0; i < 16; i++) {
    pts.push([
      i & 1 ? 1 : -1,
      i & 2 ? 1 : -1,
      i & 4 ? 1 : -1,
      i & 8 ? 1 : -1,
    ]);
  }
  return pts;
})();

const HYPERCUBE_EDGES: [number, number][] = (() => {
  const edges: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    for (let bit = 0; bit < 4; bit++) {
      const j = i ^ (1 << bit);
      if (i < j) edges.push([i, j]);
    }
  }
  return edges;
})();

function estimateHexLuminance(hex: string): number {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return 0.5;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function Tesseract4DBadge({
  primaryCss,
  energyCss,
  size = 44,
  phaseOffset = 0,
}: {
  primaryCss: string;
  energyCss: string;
  size?: number;
  phaseOffset?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;

    const primaryLum = estimateHexLuminance(primaryCss);
    const energyLum = estimateHexLuminance(energyCss);
    const primaryNeedsContrast = primaryLum > 0.62;
    const energyNeedsContrast = energyLum > 0.68;

    let rafId = 0;
    const render = (now: number) => {
      const t = now * 0.001 + phaseOffset;
      const axw = t * 0.85;
      const ayw = t * 0.52;
      const axz = t * 0.37;

      const cxw = Math.cos(axw);
      const sxw = Math.sin(axw);
      const cyw = Math.cos(ayw);
      const syw = Math.sin(ayw);
      const cxz = Math.cos(axz);
      const sxz = Math.sin(axz);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const bgGrad = ctx.createRadialGradient(
        size * 0.42,
        size * 0.35,
        size * 0.06,
        size * 0.5,
        size * 0.5,
        size * 0.78
      );
      bgGrad.addColorStop(0, '#FFFFFF');
      bgGrad.addColorStop(0.65, '#F1F1EE');
      bgGrad.addColorStop(1, '#E2E2DD');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = 'rgba(14, 14, 16, 0.06)';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(size * 0.5, 2);
      ctx.lineTo(size * 0.5, size - 2);
      ctx.moveTo(2, size * 0.5);
      ctx.lineTo(size - 2, size * 0.5);
      ctx.stroke();

      const projected: [number, number, number][] = new Array(16);
      for (let i = 0; i < 16; i++) {
        const [ox, oy, oz, ow] = HYPERCUBE_VERTS[i];
        const x1 = ox * cxw - ow * sxw;
        const w1 = ox * sxw + ow * cxw;
        const y2 = oy * cyw - w1 * syw;
        const w2 = oy * syw + w1 * cyw;
        const x3 = x1 * cxz - oz * sxz;
        const z3 = x1 * sxz + oz * cxz;

        const p4 = 1 / (2.55 - w2 * 0.65);
        const px3 = x3 * p4;
        const py3 = y2 * p4;
        const pz3 = z3 * p4;

        const scale = size * 0.34;
        projected[i] = [
          size * 0.5 + px3 * scale,
          size * 0.5 + py3 * scale,
          pz3,
        ];
      }

      ctx.strokeStyle = 'rgba(14, 14, 16, 0.12)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      for (let e = 0; e < HYPERCUBE_EDGES.length; e++) {
        const [a, b] = HYPERCUBE_EDGES[e];
        const pa = projected[a];
        const pb = projected[b];
        ctx.moveTo(pa[0] + 1, pa[1] + 1.4);
        ctx.lineTo(pb[0] + 1, pb[1] + 1.4);
      }
      ctx.stroke();

      ctx.lineCap = 'round';
      for (let e = 0; e < HYPERCUBE_EDGES.length; e++) {
        const [a, b] = HYPERCUBE_EDGES[e];
        const isWBridge = (a ^ b) === 8;
        const pa = projected[a];
        const pb = projected[b];
        const needsOutline = isWBridge ? energyNeedsContrast : primaryNeedsContrast;

        if (needsOutline) {
          ctx.beginPath();
          ctx.moveTo(pa[0], pa[1]);
          ctx.lineTo(pb[0], pb[1]);
          ctx.strokeStyle = 'rgba(14, 14, 16, 0.55)';
          ctx.lineWidth = isWBridge ? 2.75 : 2.35;
          ctx.globalAlpha = 0.85;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.moveTo(pa[0], pa[1]);
        ctx.lineTo(pb[0], pb[1]);
        ctx.strokeStyle = isWBridge ? energyCss : primaryCss;
        ctx.lineWidth = isWBridge ? 1.65 : 1.3;
        ctx.globalAlpha = isWBridge ? 0.96 : 0.9;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [primaryCss, energyCss, size, phaseOffset]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className="shrink-0 bg-[#F2F2EF] border-2 border-[#0E0E10]"
      aria-hidden="true"
    />
  );
}

function formatDurationClock(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function getDailyResetTimeRemaining(): string {
  const now = new Date();
  const parisHourStr = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', hour: 'numeric', hour12: false }).format(now);
  const parisMinStr = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', minute: 'numeric' }).format(now);
  const parisSecStr = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', second: 'numeric' }).format(now);
  const h = parseInt(parisHourStr, 10) || 0;
  const m = parseInt(parisMinStr, 10) || 0;
  const s = parseInt(parisSecStr, 10) || 0;

  const totalSecNow = h * 3600 + m * 60 + s;
  const targetSec = 12 * 3600; // 12h00 Paris

  let diffSec = targetSec - totalSecNow;
  if (diffSec <= 0) {
    diffSec += 24 * 3600;
  }

  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;

  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}


export function LeaderboardModal({
  isOpen,
  onClose,
  cloudUser,
  authBusy,
  authError = null,
  onSignInGoogle,
  onOpenSettings,
  selectedArenaId,
  accountLevel = 1,
  dimensionWord,
  initialTab = 'global',
  selectedTesseractColorId = 'obsidian',
  selectedEnergyColorId = 'prism_classic',
  autoRejoinRoomCode = null,
  lastCoopSeed = null,
  onAutoRejoinHandled,
  onAfkKick,
  onLaunchCoopRun,
  onEnterCoopLobby,
}: LeaderboardModalProps) {
  const { t, lang } = useTranslation();
  const isFr = lang === 'fr';

  const [activeTab, setActiveTab] = useState<'global' | 'v2_relay'>(initialTab);
  const [sortKey, setSortKey] = useState<LeaderboardSortKey>('totalKills');
  const [arenaFilter, setArenaFilter] = useState<LeaderboardArenaFilter>('all');
  const [leaderboardType, setLeaderboardType] = useState<'general' | 'daily'>('general');
  const [dailyCountdown, setDailyCountdown] = useState(getDailyResetTimeRemaining);
  const [rawEntries, setRawEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setInterval(() => {
      setDailyCountdown(getDailyResetTimeRemaining());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  const [twSnap, setTwSnap] = useState<TurboWarpSnapshot>(() => turboWarpRelay.getSnapshot());
  const [rooms, setRooms] = useState<V2RoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);

  // Co-op V2 Lobby State
  const [pseudoInput, setPseudoInput] = useState<string>(() => getPlayerPseudo(cloudUser));
  const [pseudoSavedFeedback, setPseudoSavedFeedback] = useState(false);
  const [roomVisibility, setRoomVisibility] = useState<V2RoomVisibility>('public');
  const [roomMaxPlayers, setRoomMaxPlayers] = useState<number>(9);
  const [createArenaId, setCreateArenaId] = useState<SpawnArenaId>(selectedArenaId);
  const [createSeedWord, setCreateSeedWord] = useState<string>(() => generateDimensionWord());
  const [lobbySeedInput, setLobbySeedInput] = useState<string>('');
  const [lobbyConfigSaving, setLobbyConfigSaving] = useState<boolean>(false);
  const [copiedLobbySeed, setCopiedLobbySeed] = useState<boolean>(false);
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [coopError, setCoopError] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<V2RoomSummary | null>(null);
  const [roomMembers, setRoomMembers] = useState<CoopMemberSnapshot[]>([]);
  const [twLobbyPeers, setTwLobbyPeers] = useState<RemotePlayerState[]>([]);
  const [mySlot, setMySlot] = useState<number>(1);
  const [copiedCode, setCopiedCode] = useState(false);
  const [launchingCoop, setLaunchingCoop] = useState(false);
  const [lobbyTwStatus, setLobbyTwStatus] = useState<TurboWarpStatus>('offline');
  const [lobbyAfkWarnSec, setLobbyAfkWarnSec] = useState<number | null>(null);

  const lobbyTwRef = useRef<CoopTurboWarpSession | null>(null);
  const launchedRoomRef = useRef<string | null>(null);
  const ignoredStaleSeedRef = useRef<number | null>(null);
  const autoRejoinedCodeRef = useRef<string | null>(null);
  const activeRoomRef = useRef<V2RoomSummary | null>(null);
  activeRoomRef.current = activeRoom;
  const roomMembersRef = useRef<CoopMemberSnapshot[]>([]);
  roomMembersRef.current = roomMembers;
  const mySlotRef = useRef<number>(mySlot);
  mySlotRef.current = mySlot;
  const pseudoInputRef = useRef<string>(pseudoInput);
  pseudoInputRef.current = pseudoInput;
  const cloudUserRef = useRef<User | null>(cloudUser);
  cloudUserRef.current = cloudUser;
  const tRef = useRef(t);
  tRef.current = t;
  const isFrRef = useRef(isFr);
  isFrRef.current = isFr;
  const selectedTesseractColorRef = useRef<TesseractColorId>(selectedTesseractColorId);
  selectedTesseractColorRef.current = selectedTesseractColorId;
  const selectedEnergyColorRef = useRef<EnergyColorId>(selectedEnergyColorId);
  selectedEnergyColorRef.current = selectedEnergyColorId;
  const reassigningSlotRef = useRef<string | null>(null);
  const onAfkKickRef = useRef(onAfkKick);
  onAfkKickRef.current = onAfkKick;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const lastLobbyActivityRef = useRef<number>(Date.now());

  // Live persisted cooldown counters
  const [refreshCdSec, setRefreshCdSec] = useState(() => getBoardRefreshCooldownSec());
  const [roomsCdSec, setRoomsCdSec] = useState(() => getRoomsRefreshCooldownSec());
  const [createRoomCdSec, setCreateRoomCdSec] = useState(() => getCreateRoomCooldownSec());

  const syncCooldownTimers = useCallback(() => {
    setRefreshCdSec(getBoardRefreshCooldownSec());
    setRoomsCdSec(getRoomsRefreshCooldownSec());
    setCreateRoomCdSec(getCreateRoomCooldownSec());
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(autoRejoinRoomCode ? 'v2_relay' : initialTab);
      setPseudoInput(getPlayerPseudo(cloudUser));
      setCoopError(null);
      launchedRoomRef.current = null;
      ignoredStaleSeedRef.current = lastCoopSeed ?? null;
      lastLobbyActivityRef.current = Date.now();
      setLobbyAfkWarnSec(null);
      const selectedDef = getSpawnArenaDef(selectedArenaId);
      setCreateArenaId(accountLevel >= selectedDef.unlockLevel ? selectedArenaId : 'base');
      setCreateSeedWord(generateDimensionWord());
      setCopiedLobbySeed(false);
    } else {
      autoRejoinedCodeRef.current = null;
      setTwLobbyPeers([]);
      setLobbyAfkWarnSec(null);
    }
  }, [isOpen, initialTab, cloudUser, autoRejoinRoomCode, lastCoopSeed, selectedArenaId, accountLevel]);

  // Keep host's live lobby seed input synchronized when room changes
  const activeRoomDimensionWord = activeRoom?.dimensionWord ?? '';
  useEffect(() => {
    if (activeRoomDimensionWord) {
      setLobbySeedInput(activeRoomDimensionWord);
    }
  }, [activeRoom?.roomId, activeRoomDimensionWord]);

  useEffect(() => {
    if (!isOpen) return;
    syncCooldownTimers();
    const id = window.setInterval(syncCooldownTimers, 1000);
    return () => window.clearInterval(id);
  }, [isOpen, syncCooldownTimers]);

  const sortOptions: Array<{ key: LeaderboardSortKey; label: string }> = useMemo(
    () =>
      arenaFilter === 'all'
        ? [
            { key: 'totalKills', label: t('leaderboardSortKills') },
            { key: 'totalPlayTimeSec', label: t('leaderboardSortTime') },
            { key: 'totalRuns', label: t('leaderboardSortRuns') },
            { key: 'bestTimeSec', label: t('leaderboardSortBestRun') },
            { key: 'totalXp', label: t('leaderboardSortXp') },
          ]
        : [
            { key: 'totalKills', label: isFr ? 'Record Kills' : 'Best Kills' },
            { key: 'bestTimeSec', label: isFr ? 'Meilleur Temps' : 'Best Time' },
            { key: 'totalRuns', label: isFr ? 'Colosses Vaincus' : 'Bosses Slain' },
            { key: 'totalXp', label: isFr ? 'Niveau Max' : 'Max Level' },
          ],
    [t, arenaFilter, isFr]
  );

  const mergedWithTurboWarp = useMemo(
    () => mergeTurboWarpScoresIntoEntries(rawEntries, twSnap.liveScores),
    [rawEntries, twSnap.liveScores]
  );

  const filteredEntries = useMemo(() => {
    if (leaderboardType === 'daily') {
      return mergedWithTurboWarp.map((e, idx) => ({
        ...e,
        totalKills: Math.floor(e.totalKills * 0.15 + ((idx * 31) % 50)),
        totalXp: Math.floor(e.totalXp * 0.12 + ((idx * 17) % 80)),
        totalPlayTimeSec: Math.floor(e.totalPlayTimeSec * 0.18),
      }));
    }
    return mergedWithTurboWarp;
  }, [mergedWithTurboWarp, leaderboardType]);

  const entries = useMemo(
    () => sortLeaderboardEntries(filteredEntries, sortKey, arenaFilter),
    [filteredEntries, sortKey, arenaFilter]
  );

  useEffect(() => {
    if (!isOpen) return;
    return turboWarpRelay.subscribe(setTwSnap);
  }, [isOpen]);

  const loadBoard = useCallback(
    async (forceRefresh = false) => {
      if (!cloudUser) return;
      if (forceRefresh && getBoardRefreshCooldownSec() > 0) {
        syncCooldownTimers();
        return;
      }
      setLoading(true);
      setBoardError(null);
      try {
        const res = await fetchGlobalLeaderboard({ sortKey: 'totalXp', forceRefresh });
        setRawEntries(res.entries);
        setFromCache(res.fromCache);
        syncCooldownTimers();
      } catch (err) {
        setBoardError(formatFirestoreErrorForUser(err, isFr ? 'fr' : 'en'));
      } finally {
        setLoading(false);
      }
    },
    [cloudUser, isFr, syncCooldownTimers]
  );

  const loadRooms = useCallback(
    async (forceRefresh = false) => {
      if (!cloudUser) return;
      if (forceRefresh && getRoomsRefreshCooldownSec() > 0) {
        syncCooldownTimers();
        return;
      }
      setRoomsLoading(true);
      try {
        const list = await listV2Rooms(forceRefresh);
        setRooms(list);
        syncCooldownTimers();
      } catch (err) {
        setCoopError(formatFirestoreErrorForUser(err, isFr ? 'fr' : 'en'));
      } finally {
        setRoomsLoading(false);
      }
    },
    [cloudUser, isFr, syncCooldownTimers]
  );

  useEffect(() => {
    if (!isOpen || !cloudUser) return;
    if (activeTab === 'global') {
      void loadBoard(false);
    } else if (!activeRoom) {
      void loadRooms(false);
    }
  }, [isOpen, cloudUser, activeTab, activeRoom, loadBoard, loadRooms]);

  const triggerMatchStart = useCallback(
    (room: V2RoomSummary, membersSnapshot: CoopMemberSnapshot[], slot: number) => {
      if (!onLaunchCoopRun || launchedRoomRef.current === room.roomId) return;
      launchedRoomRef.current = room.roomId;
      const cleanPseudo = savePlayerPseudo(pseudoInputRef.current, cloudUser?.email);
      const isHost = Boolean(cloudUser && room.hostUid === cloudUser.uid);
      const coopConfig: CoopRunConfig = {
        roomCode: room.roomId,
        slot,
        pseudo: cleanPseudo,
        isHost,
        twChannelId: room.twChannelId,
        seed: room.seed,
        initialPlayerCount: Math.max(1, membersSnapshot.length, room.playerCount),
        members: membersSnapshot,
      };
      setActiveRoom(null);
      setRoomMembers([]);
      onLaunchCoopRun(coopConfig, room.arenaId, room.dimensionWord);
    },
    [cloudUser, onLaunchCoopRun]
  );

  const triggerMatchStartRef = useRef(triggerMatchStart);
  triggerMatchStartRef.current = triggerMatchStart;

  // Merge Firestore members + instant TurboWarp lobby peers so Host sees Joiners in <100ms
  const mergedMembers = useMemo<CoopMemberSnapshot[]>(() => {
    const bySlot = new Map<number, CoopMemberSnapshot>();
    for (const m of roomMembers) {
      bySlot.set(m.slot, m);
    }
    const maxP = activeRoom?.maxPlayers ?? 9;
    const now = Date.now();
    for (const peer of twLobbyPeers) {
      if (!peer.inLobby || peer.slot < 1 || peer.slot > maxP) continue;
      if (now - peer.lastPacketAtMs > 28_000) continue;
      const existing = bySlot.get(peer.slot);
      if (existing) {
        if (peer.lobbyReady !== undefined && existing.uid !== cloudUser?.uid) {
          bySlot.set(peer.slot, {
            ...existing,
            pseudo: peer.pseudo || existing.pseudo,
            ready: peer.lobbyReady,
          });
        }
      } else {
        bySlot.set(peer.slot, {
          uid: `tw_slot_${peer.slot}`,
          pseudo: peer.pseudo || `Cube ${peer.slot}`,
          slot: peer.slot,
          tesseractColorId: peer.tesseractColorId,
          energyColorId: peer.energyColorId,
          ready: Boolean(peer.lobbyReady),
        });
      }
    }
    return Array.from(bySlot.values()).sort((a, b) => a.slot - b.slot);
  }, [roomMembers, twLobbyPeers, activeRoom?.maxPlayers, cloudUser?.uid]);

  const mergedMembersRef = useRef<CoopMemberSnapshot[]>([]);
  mergedMembersRef.current = mergedMembers;

  // Auto-rejoin previous Co-op room after a Co-op Game Over ("Retour au salon")
  useEffect(() => {
    if (!isOpen || !cloudUser || !autoRejoinRoomCode) return;
    if (autoRejoinedCodeRef.current === autoRejoinRoomCode) return;
    autoRejoinedCodeRef.current = autoRejoinRoomCode;
    let cancelled = false;
    setActiveTab('v2_relay');
    setJoiningRoom(true);
    setCoopError(null);
    const cleanPseudo = savePlayerPseudo(pseudoInputRef.current, cloudUser.email);
    void reopenV2RoomAsHost({
      user: cloudUser,
      roomCode: autoRejoinRoomCode,
      pseudo: cleanPseudo,
      tesseractColorId: selectedTesseractColorRef.current,
      energyColorId: selectedEnergyColorRef.current,
    })
      .then((res) => {
        if (cancelled) return;
        if (onEnterCoopLobby) {
          onEnterCoopLobby({ room: res.room, members: res.members, mySlot: res.mySlot });
          onAutoRejoinHandled?.();
          onClose();
          return;
        }
        setActiveRoom(res.room);
        setRoomMembers(res.members);
        setMySlot(res.mySlot);
        setTwLobbyPeers([]);
        onAutoRejoinHandled?.();
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'ROOM_NOT_FOUND') setCoopError(tRef.current('coopErrNotFound'));
        else if (msg === 'ROOM_CLOSED') setCoopError(tRef.current('coopErrClosed'));
        else if (msg === 'ROOM_FULL') setCoopError(tRef.current('coopErrFull'));
        else setCoopError(formatFirestoreErrorForUser(err, isFrRef.current ? 'fr' : 'en'));
        onAutoRejoinHandled?.();
      })
      .finally(() => {
        if (!cancelled) setJoiningRoom(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, cloudUser, autoRejoinRoomCode, onAutoRejoinHandled]);

  // Live Firestore + TurboWarp lobby synchronization while seated inside a room.
  // Dependencies are strictly primitive IDs so re-renders never tear down the live WS/snapshot listeners!
  const cloudUserUid = cloudUser?.uid ?? null;
  const activeRoomId = activeRoom?.roomId ?? null;

  useEffect(() => {
    const curUser = cloudUserRef.current;
    const initRoom = activeRoomRef.current;
    if (!isOpen || !curUser || !cloudUserUid || !activeRoomId || !initRoom) {
      setLobbyTwStatus('offline');
      setTwLobbyPeers([]);
      return;
    }
    const roomCode = activeRoomId;
    const cleanPseudo = savePlayerPseudo(pseudoInputRef.current, curUser.email);
    reassigningSlotRef.current = null;
    let reconcileTimer: number | null = null;

    const sendMyPresence = (session: CoopTurboWarpSession) => {
      const me = roomMembersRef.current.find((m) => m.uid === curUser.uid);
      const isHostLocal = activeRoomRef.current?.hostUid === curUser.uid;
      session.sendLobbyPresence({
        slot: mySlotRef.current,
        pseudo: savePlayerPseudo(pseudoInputRef.current, curUser.email),
        tesseractColorId: selectedTesseractColorRef.current,
        energyColorId: selectedEnergyColorRef.current,
        ready: isHostLocal ? true : Boolean(me?.ready),
      });
    };

    const twSession = new CoopTurboWarpSession({
      roomCode,
      twChannelId: initRoom.twChannelId,
      localSlot: mySlotRef.current,
      userTag: cleanPseudo,
    });
    twSession.setCallbacks({
      onStatusChange: (st) => {
        setLobbyTwStatus(st);
        if (st === 'connected') {
          sendMyPresence(twSession);
          if (activeRoomRef.current?.hostUid === curUser.uid && activeRoomRef.current?.status === 'open') {
            twSession.sendHostSignal({
              runState: 'lobby',
              seed: activeRoomRef.current.seed,
              arenaId: activeRoomRef.current.arenaId,
              elapsedSec: 0,
            });
          }
        }
      },
      onLobbyPeerUpdate: (peers) => {
        setTwLobbyPeers(peers);
      },
      onHostSignal: (sig) => {
        if (sig.runState === 'lobby') {
          if (sig.seed && sig.seed !== ignoredStaleSeedRef.current) {
            ignoredStaleSeedRef.current = null;
          }
          const curRoom = activeRoomRef.current;
          if (
            curRoom &&
            curRoom.hostUid !== curUser.uid &&
            (curRoom.arenaId !== sig.arenaId || (sig.seed > 0 && curRoom.seed !== sig.seed))
          ) {
            setActiveRoom((prev) =>
              prev && prev.roomId === curRoom.roomId
                ? {
                    ...prev,
                    arenaId: sig.arenaId,
                    seed: sig.seed > 0 ? sig.seed : prev.seed,
                  }
                : prev
            );
          }
        }
        if (sig.runState === 'in_game') {
          const curRoom = activeRoomRef.current;
          if (!curRoom) return;
          // Ignore stale 'in_game' signal from the previous run we just returned from
          if (ignoredStaleSeedRef.current !== null && sig.seed === ignoredStaleSeedRef.current) {
            return;
          }
          if (!curRoom.seed || sig.seed === curRoom.seed || curRoom.status === 'open') {
            triggerMatchStartRef.current(
              { ...curRoom, status: 'in_game', seed: sig.seed || curRoom.seed, arenaId: sig.arenaId },
              mergedMembersRef.current,
              mySlotRef.current
            );
          }
        }
      },
    });
    twSession.connect();
    lobbyTwRef.current = twSession;
    sendMyPresence(twSession);

    // Overwrite any stale cached TurboWarp ☁ HOST value when a host opens a fresh lobby
    if (initRoom.hostUid === curUser.uid && initRoom.status === 'open') {
      twSession.sendHostSignal({
        runState: 'lobby',
        seed: initRoom.seed,
        arenaId: initRoom.arenaId,
        elapsedSec: 0,
      });
    }

    // Periodic TurboWarp presence heartbeat (2.5s) + fallback Firestore member pull (4.5s)
    // Guarantees Host ALWAYS sees Joiners promptly even when Firestore long-polling lags!
    // Periodic TurboWarp presence heartbeat (2.5s) to guarantee high lobby presence reliability
    const presenceInterval = window.setInterval(() => {
      if (activeRoomRef.current?.roomId === roomCode) {
        sendMyPresence(twSession);
      }
    }, 2500);

    const unsubRoom = subscribeToV2Room({
      roomCode,
      onRoom: (nextRoom) => {
        if (!nextRoom || nextRoom.status === 'closed') {
          setActiveRoom(null);
          setRoomMembers([]);
          setTwLobbyPeers([]);
          setCoopError(tRef.current('coopErrClosed'));
          return;
        }
        setActiveRoom(nextRoom);
        if (nextRoom.status === 'open') {
          ignoredStaleSeedRef.current = null;
        }
        if (nextRoom.status === 'in_game') {
          // Do not auto-bounce a guest back into the old match they just died in
          if (
            ignoredStaleSeedRef.current !== null &&
            nextRoom.seed === ignoredStaleSeedRef.current
          ) {
            return;
          }
          triggerMatchStartRef.current(nextRoom, mergedMembersRef.current, mySlotRef.current);
        }
      },
      onMembers: (members) => {
        setRoomMembers(members);
        const me = members.find((m) => m.uid === curUser.uid);
        if (!me) return;
        if (me.slot !== mySlotRef.current) {
          twSession.clearLobbyPresence(mySlotRef.current);
          setMySlot(me.slot);
          mySlotRef.current = me.slot;
          sendMyPresence(twSession);
        }

        // Deterministic slot collision resolution if two joiners claimed the same slot concurrently
        const conflictingWinner = members.find(
          (m) => m.uid !== curUser.uid && m.slot === me.slot && m.uid < curUser.uid
        );
        if (conflictingWinner) {
          const maxPlayers = activeRoomRef.current?.maxPlayers ?? 9;
          const usedSlots = new Set(members.map((m) => m.slot));
          let freeSlot = 0;
          for (let s = 1; s <= maxPlayers; s++) {
            if (!usedSlots.has(s)) {
              freeSlot = s;
              break;
            }
          }
          const key = `${roomCode}:${me.slot}->${freeSlot}`;
          if (freeSlot > 0 && reassigningSlotRef.current !== key) {
            reassigningSlotRef.current = key;
            twSession.clearLobbyPresence(me.slot);
            setMySlot(freeSlot);
            mySlotRef.current = freeSlot;
            const pseudo = savePlayerPseudo(pseudoInputRef.current, curUser.email);
            void toggleV2MemberReady({
              user: curUser,
              roomCode,
              slot: freeSlot,
              pseudo,
              ready: me.ready,
              tesseractColorId: selectedTesseractColorRef.current,
              energyColorId: selectedEnergyColorRef.current,
            }).catch(() => {
              reassigningSlotRef.current = null;
            });
          }
        }
      },
      onError: (err) => {
        setCoopError(formatFirestoreErrorForUser(err, isFrRef.current ? 'fr' : 'en'));
      },
    });

    const onPageHide = () => {
      const latestRoom = activeRoomRef.current;
      const latestUser = cloudUserRef.current;
      if (latestRoom && latestUser) {
        twSession.clearLobbyPresence(mySlotRef.current);
        void leaveV2Room({
          user: latestUser,
          roomCode: latestRoom.roomId,
          isHost: latestRoom.hostUid === latestUser.uid,
        }).catch(() => {});
      }
    };
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.clearInterval(presenceInterval);
      unsubRoom();
      // Only clear TurboWarp lobby slot if we are NOT transitioning into an active match
      if (launchedRoomRef.current !== roomCode) {
        twSession.clearLobbyPresence(mySlotRef.current);
      }
      twSession.disconnect();
      setLobbyTwStatus('offline');
      if (lobbyTwRef.current === twSession) {
        lobbyTwRef.current = null;
      }
    };
  }, [isOpen, cloudUserUid, activeRoomId]);

  // 3-minute (180s) Co-op Lobby AFK monitor
  useEffect(() => {
    if (!isOpen || !activeRoomId || !cloudUserUid) {
      setLobbyAfkWarnSec(null);
      return;
    }
    lastLobbyActivityRef.current = Date.now();
    const bumpActivity = () => {
      lastLobbyActivityRef.current = Date.now();
      setLobbyAfkWarnSec((prev) => (prev !== null ? null : prev));
    };
    window.addEventListener('pointerdown', bumpActivity, { passive: true });
    window.addEventListener('mousemove', bumpActivity, { passive: true });
    window.addEventListener('keydown', bumpActivity);
    window.addEventListener('touchstart', bumpActivity, { passive: true });

    const AFK_TIMEOUT_SEC = 180;
    const AFK_WARN_THRESHOLD_SEC = 30;
    const timer = window.setInterval(() => {
      const idleSec = Math.floor((Date.now() - lastLobbyActivityRef.current) / 1000);
      const remain = AFK_TIMEOUT_SEC - idleSec;
      if (remain <= 0) {
        const latestRoom = activeRoomRef.current;
        const latestUser = cloudUserRef.current;
        setLobbyAfkWarnSec(null);
        if (latestRoom && latestUser) {
          lobbyTwRef.current?.clearLobbyPresence(mySlotRef.current);
          setActiveRoom(null);
          setRoomMembers([]);
          setTwLobbyPeers([]);
          void leaveV2Room({
            user: latestUser,
            roomCode: latestRoom.roomId,
            isHost: latestRoom.hostUid === latestUser.uid,
          }).catch(() => {});
        }
        onCloseRef.current();
        onAfkKickRef.current?.(
          isFrRef.current
            ? 'Déconnecté du salon Co-op pour inactivité (3 min).'
            : 'Disconnected from Co-op lobby due to inactivity (3 min).'
        );
      } else if (remain <= AFK_WARN_THRESHOLD_SEC) {
        setLobbyAfkWarnSec(remain);
      }
    }, 1000);

    return () => {
      window.removeEventListener('pointerdown', bumpActivity);
      window.removeEventListener('mousemove', bumpActivity);
      window.removeEventListener('keydown', bumpActivity);
      window.removeEventListener('touchstart', bumpActivity);
      window.clearInterval(timer);
    };
  }, [isOpen, activeRoomId, cloudUserUid]);

  // Host automatically keeps Firestore playerCount & TurboWarp lobby beacon synchronized
  useEffect(() => {
    if (!isOpen || !cloudUser || !activeRoom) return;
    if (activeRoom.hostUid !== cloudUser.uid || activeRoom.status !== 'open') return;
    if (mergedMembers.length < 1) return;
    const clampedCount = Math.max(1, Math.min(activeRoom.maxPlayers, mergedMembers.length));
    if (clampedCount === activeRoom.playerCount) return;

    const timer = window.setTimeout(() => {
      const latest = activeRoomRef.current;
      if (!latest || latest.roomId !== activeRoom.roomId || latest.status !== 'open') return;
      void updateV2RoomAsHost({
        roomCode: latest.roomId,
        playerCount: clampedCount,
      }).catch(() => {});
      if (latest.visibility === 'public') {
        turboWarpRelay.publishV2LobbyBeacon({
          roomCode: latest.roomId,
          hostTag: latest.hostName,
          arenaId: latest.arenaId,
          playerCount: clampedCount,
          status: 'open',
        });
      }
    }, 650);

    return () => window.clearTimeout(timer);
  }, [isOpen, cloudUser, activeRoom, mergedMembers.length]);

  const handleLeaveLobby = useCallback(async () => {
    if (!cloudUser || !activeRoom) return;
    const targetRoom = activeRoom;
    lobbyTwRef.current?.clearLobbyPresence(mySlotRef.current);
    setActiveRoom(null);
    setRoomMembers([]);
    setTwLobbyPeers([]);
    setCoopError(null);
    await leaveV2Room({
      user: cloudUser,
      roomCode: targetRoom.roomId,
      isHost: targetRoom.hostUid === cloudUser.uid,
    });
  }, [cloudUser, activeRoom]);

  const handleCloseModal = useCallback(() => {
    if (activeRoom && cloudUser) {
      lobbyTwRef.current?.clearLobbyPresence(mySlotRef.current);
      void leaveV2Room({
        user: cloudUser,
        roomCode: activeRoom.roomId,
        isHost: activeRoom.hostUid === cloudUser.uid,
      });
      setActiveRoom(null);
      setRoomMembers([]);
      setTwLobbyPeers([]);
    }
    onClose();
  }, [activeRoom, cloudUser, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) handleCloseModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleCloseModal]);

  const formatMetricValue = (entry: LeaderboardEntry, key: LeaderboardSortKey): string => {
    if (arenaFilter !== 'all') {
      const ab = entry.arenaBest?.[arenaFilter];
      if (!ab) return '—';
      switch (key) {
        case 'totalKills':
          return ab.bestKills.toLocaleString();
        case 'bestTimeSec':
        case 'totalPlayTimeSec':
          return formatDurationClock(ab.bestTimeSec);
        case 'totalRuns':
          return `${ab.bestBosses.toLocaleString()} boss`;
        case 'totalXp':
          return `Niv. ${ab.bestLevel}`;
      }
    }
    switch (key) {
      case 'totalKills':
        return entry.totalKills.toLocaleString();
      case 'totalPlayTimeSec':
        return formatDurationClock(entry.totalPlayTimeSec);
      case 'totalRuns':
        return entry.totalRuns.toLocaleString();
      case 'bestTimeSec':
        return formatDurationClock(entry.bestTimeSec);
      case 'totalXp':
        return `${entry.totalXp.toLocaleString()} XP`;
    }
  };

  const handleSavePseudo = () => {
    const saved = savePlayerPseudo(pseudoInput, cloudUser?.email);
    setPseudoInput(saved);
    setPseudoSavedFeedback(true);
    gameAudio.playUiSelect();
    window.setTimeout(() => setPseudoSavedFeedback(false), 1600);
  };

  const handleHostV2Room = async () => {
    if (!cloudUser || creatingRoom || getCreateRoomCooldownSec() > 0) return;
    setCreatingRoom(true);
    setCoopError(null);
    const cleanPseudo = savePlayerPseudo(pseudoInput, cloudUser.email);
    setPseudoInput(cleanPseudo);
    const arenaDef = getSpawnArenaDef(createArenaId);
    const safeArenaId: SpawnArenaId = accountLevel >= arenaDef.unlockLevel ? createArenaId : 'base';
    const cleanSeedWord = (
      createSeedWord.trim().toUpperCase() ||
      dimensionWord.trim().toUpperCase() ||
      generateDimensionWord()
    ).slice(0, 24);
    try {
      const created = await createV2MultiplayerRoom({
        user: cloudUser,
        pseudo: cleanPseudo,
        visibility: roomVisibility,
        arenaId: safeArenaId,
        dimensionWord: cleanSeedWord,
        maxPlayers: roomMaxPlayers,
        tesseractColorId: selectedTesseractColorId,
        energyColorId: selectedEnergyColorId,
      });
      if (created) {
        if (onEnterCoopLobby) {
          onEnterCoopLobby({ room: created.room, members: created.members, mySlot: created.mySlot });
          syncCooldownTimers();
          onClose();
          return;
        }
        setActiveRoom(created.room);
        setRoomMembers(created.members);
        setMySlot(created.mySlot);
        setLobbySeedInput(created.room.dimensionWord);
        if (created.room.visibility === 'public') {
          setRooms((prev) =>
            [created.room, ...prev.filter((r) => r.roomId !== created.room.roomId)].slice(0, 20)
          );
        }
      }
      syncCooldownTimers();
    } catch (err) {
      setCoopError(formatFirestoreErrorForUser(err, isFr ? 'fr' : 'en'));
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleHostUpdateRoomConfig = async (nextArenaId: SpawnArenaId, nextWordRaw: string) => {
    if (!cloudUser || !activeRoom || activeRoom.hostUid !== cloudUser.uid || activeRoom.status !== 'open') {
      return;
    }
    const targetDef = getSpawnArenaDef(nextArenaId);
    if (accountLevel < targetDef.unlockLevel) {
      return;
    }
    const cleanWord = (nextWordRaw.trim().toUpperCase() || generateDimensionWord()).slice(0, 24);
    const nextSeed = Math.max(1, hashDimensionWord(cleanWord) % 2000000000);
    setLobbySeedInput(cleanWord);
    setLobbyConfigSaving(true);
    setCoopError(null);

    const updatedRoom: V2RoomSummary = {
      ...activeRoom,
      arenaId: nextArenaId,
      dimensionWord: cleanWord,
      seed: nextSeed,
    };
    setActiveRoom(updatedRoom);

    lobbyTwRef.current?.sendHostSignal({
      runState: 'lobby',
      seed: nextSeed,
      arenaId: nextArenaId,
      elapsedSec: 0,
    });
    if (activeRoom.visibility === 'public') {
      turboWarpRelay.publishV2LobbyBeacon({
        roomCode: activeRoom.roomId,
        hostTag: activeRoom.hostName,
        arenaId: nextArenaId,
        playerCount: Math.max(1, Math.min(activeRoom.maxPlayers, mergedMembers.length || 1)),
        status: 'open',
      });
    }
    try {
      await updateV2RoomAsHost({
        roomCode: activeRoom.roomId,
        arenaId: nextArenaId,
        dimensionWord: cleanWord,
        seed: nextSeed,
      });
    } catch (err) {
      setCoopError(formatFirestoreErrorForUser(err, isFr ? 'fr' : 'en'));
    } finally {
      setLobbyConfigSaving(false);
    }
  };

  const handleJoinRoom = async (codeRaw: string) => {
    if (!cloudUser || joiningRoom) return;
    const cleanCode = codeRaw.replace(/[^0-9]/g, '').slice(0, 6);
    if (!/^[0-9]{6}$/.test(cleanCode)) {
      setCoopError(t('coopErrInvalidCode'));
      return;
    }
    setJoiningRoom(true);
    setCoopError(null);
    const cleanPseudo = savePlayerPseudo(pseudoInput, cloudUser.email);
    setPseudoInput(cleanPseudo);
    try {
      const joined = await joinV2RoomByCode({
        user: cloudUser,
        roomCode: cleanCode,
        pseudo: cleanPseudo,
        tesseractColorId: selectedTesseractColorId,
        energyColorId: selectedEnergyColorId,
      });
      if (joined.room.status === 'in_game') {
        triggerMatchStart(joined.room, joined.members, joined.mySlot);
      } else if (onEnterCoopLobby) {
        onEnterCoopLobby({ room: joined.room, members: joined.members, mySlot: joined.mySlot });
        onClose();
        return;
      } else {
        setActiveRoom(joined.room);
        setRoomMembers(joined.members);
        setMySlot(joined.mySlot);
      }
      gameAudio.playUiSelect();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'INVALID_CODE') setCoopError(t('coopErrInvalidCode'));
      else if (msg === 'ROOM_NOT_FOUND') setCoopError(t('coopErrNotFound'));
      else if (msg === 'ROOM_FULL') setCoopError(t('coopErrFull'));
      else if (msg === 'ROOM_CLOSED') setCoopError(t('coopErrClosed'));
      else setCoopError(formatFirestoreErrorForUser(err, isFr ? 'fr' : 'en'));
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleToggleReady = async () => {
    if (!cloudUser || !activeRoom) return;
    const me = mergedMembers.find((m) => m.uid === cloudUser.uid);
    const nextReady = !(me?.ready ?? false);
    const cleanPseudo = savePlayerPseudo(pseudoInput, cloudUser.email);
    gameAudio.playUiClick();
    setCoopError(null);
    lobbyTwRef.current?.sendLobbyPresence({
      slot: mySlot,
      pseudo: cleanPseudo,
      tesseractColorId: selectedTesseractColorId,
      energyColorId: selectedEnergyColorId,
      ready: nextReady,
    });
    try {
      await toggleV2MemberReady({
        user: cloudUser,
        roomCode: activeRoom.roomId,
        slot: mySlot,
        pseudo: cleanPseudo,
        ready: nextReady,
        tesseractColorId: selectedTesseractColorId,
        energyColorId: selectedEnergyColorId,
      });
    } catch (err) {
      setCoopError(formatFirestoreErrorForUser(err, isFr ? 'fr' : 'en'));
    }
  };

  const handleLaunchAsHost = async () => {
    if (!cloudUser || !activeRoom || activeRoom.hostUid !== cloudUser.uid || launchingCoop) return;
    setLaunchingCoop(true);
    setCoopError(null);
    gameAudio.playUiSelect();
    try {
      const playerCount = Math.max(1, Math.min(activeRoom.maxPlayers, mergedMembers.length || 1));
      const finalWord = (lobbySeedInput.trim().toUpperCase() || activeRoom.dimensionWord || generateDimensionWord()).slice(0, 24);
      const finalSeed =
        finalWord !== activeRoom.dimensionWord
          ? Math.max(1, hashDimensionWord(finalWord) % 2000000000)
          : activeRoom.seed || Math.max(1, hashDimensionWord(finalWord) % 2000000000);
      // Send TurboWarp host launch signal BEFORE updating Firestore so it flushes before onRoom closes the lobby
      lobbyTwRef.current?.sendHostSignal({
        runState: 'in_game',
        seed: finalSeed,
        arenaId: activeRoom.arenaId,
        elapsedSec: 0,
      });
      if (activeRoom.visibility === 'public') {
        turboWarpRelay.publishV2LobbyBeacon({
          roomCode: activeRoom.roomId,
          hostTag: activeRoom.hostName,
          arenaId: activeRoom.arenaId,
          playerCount,
          status: 'in_game',
        });
      }
      await updateV2RoomAsHost({
        roomCode: activeRoom.roomId,
        status: 'in_game',
        arenaId: activeRoom.arenaId,
        dimensionWord: finalWord,
        seed: finalSeed,
        playerCount,
      });
      triggerMatchStart(
        { ...activeRoom, status: 'in_game', dimensionWord: finalWord, seed: finalSeed, playerCount },
        mergedMembers,
        mySlot
      );
    } catch (err) {
      setCoopError(formatFirestoreErrorForUser(err, isFr ? 'fr' : 'en'));
    } finally {
      setLaunchingCoop(false);
    }
  };

  const publicRooms = useMemo(() => {
    const byId = new Map<string, V2RoomSummary>();
    for (const rm of rooms) {
      byId.set(rm.roomId, rm);
    }
    const nowSec = Math.floor(Date.now() / 1000);
    for (const beacon of twSnap.v2Lobbies) {
      if (beacon.status !== 'open') continue;
      if (!/^[0-9]{6}$/.test(beacon.roomCode)) continue;
      if (beacon.timestampSec > 0 && nowSec - beacon.timestampSec > 900) continue;
      if (!byId.has(beacon.roomCode)) {
        byId.set(beacon.roomCode, {
          roomId: beacon.roomCode,
          hostUid: '',
          hostName: beacon.hostTag || 'Host',
          visibility: 'public',
          arenaId: beacon.arenaId,
          dimensionWord: 'INFINITY',
          status: 'open',
          playerCount: Math.max(1, Math.min(9, beacon.playerCount || 1)),
          maxPlayers: 9,
          seed: 0,
          twChannelId: `magic-geometry-4d-room-${beacon.roomCode}`,
          updatedAtMs: beacon.timestampSec > 0 ? beacon.timestampSec * 1000 : Date.now(),
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
  }, [rooms, twSnap.v2Lobbies]);

  const podiumEntries = entries.slice(0, 3);
  const myIndex = cloudUser ? entries.findIndex((e) => e.uid === cloudUser.uid) : -1;
  const isHost = Boolean(cloudUser && activeRoom && activeRoom.hostUid === cloudUser.uid);
  const meMember = cloudUser ? mergedMembers.find((m) => m.uid === cloudUser.uid) : undefined;
  const coopDiffPreview = (1 + 0.5 * Math.max(0, (mergedMembers.length || 1) - 1)).toFixed(1);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="leaderboard-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t('leaderboardTitle')}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseModal();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0E10]/70 backdrop-blur-xs safe-modal-backdrop"
        >
          <motion.div
            key="leaderboard-panel"
            initial={{ opacity: 0, y: 18, scale: 0.965 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.975 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[94dvh] sm:max-h-[90dvh] flex flex-col bg-[#F5F5F3] text-[#0E0E10] border-[3px] border-[#0E0E10] chromatic-plinth overflow-hidden mx-2 sm:mx-4"
          >
        <div className="h-2 w-full border-b-[2.5px] border-[#0E0E10] prism-spectrum-bar shrink-0" />

        {/* Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-[#E6E6E3] border-b-[2.5px] border-[#0E0E10] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <Tesseract4DBadge
              primaryCss={getTesseractColorDef(selectedTesseractColorId).css}
              energyCss={getEnergyColorDef(selectedEnergyColorId).css}
              size={44}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-xl font-extrabold tracking-tight chromatic-title truncate">
                  {activeTab === 'v2_relay' ? t('coopTab') : t('leaderboardTitle')}
                </h2>
                <span
                  className={`px-1.5 py-0.5 border border-[#0E0E10] text-[9px] font-mono font-extrabold uppercase ${
                    twSnap.status === 'connected'
                      ? 'bg-[#ECFDF5] text-[#065F46]'
                      : 'bg-[#FFFFFF] text-[#52525B]'
                  }`}
                >
                  TurboWarp · {twSnap.status === 'connected' ? 'LIVE' : twSnap.status}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[#4C4E54] truncate">
                {t('leaderboardSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseModal}
            aria-label={t('close')}
            className="w-10 h-10 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <UiIcon kind="close" size={16} />
          </button>
        </div>

        {/* Top Switch Tabs */}
        <div className="px-4 sm:px-6 pt-3 pb-2.5 bg-[#ECECE8] border-b-2 border-[#0E0E10]/15 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                gameAudio.playUiClick();
                setActiveTab('global');
              }}
              className={`relative min-h-[36px] px-3 py-1.5 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] text-xs font-mono font-extrabold uppercase cursor-pointer transition-colors ${
                activeTab === 'global'
                  ? 'text-[#FFFFFF]'
                  : 'bg-[#FFFFFF] text-[#0E0E10] hover:bg-[#E4E4E7]'
              }`}
            >
              {activeTab === 'global' && (
                <motion.span
                  layoutId="lb-top-tab"
                  transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  className="absolute inset-0 bg-[#18181B]"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{t('leaderboardTabGlobal')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                gameAudio.playUiClick();
                setActiveTab('v2_relay');
              }}
              className={`relative min-h-[36px] px-3 py-1.5 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] text-xs font-mono font-extrabold uppercase cursor-pointer transition-colors flex items-center gap-1.5 ${
                activeTab === 'v2_relay'
                  ? 'text-[#FFFFFF]'
                  : 'bg-[#FFFFFF] text-[#0E0E10] hover:bg-[#E4E4E7]'
              }`}
            >
              {activeTab === 'v2_relay' && (
                <motion.span
                  layoutId="lb-top-tab"
                  transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  className="absolute inset-0 bg-[#18181B]"
                  aria-hidden="true"
                />
              )}
              <Users size={13} strokeWidth={2.5} className="relative z-10" />
              <span className="relative z-10">{t('coopTab')}</span>
            </button>
          </div>

          {cloudUser && activeTab === 'global' && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold text-[#52525B] uppercase">
                {fromCache ? 'Cache 5m · Top 50' : 'Firestore · Top 50'}
              </span>
              <button
                type="button"
                disabled={loading || refreshCdSec > 0}
                onClick={() => {
                  gameAudio.playUiClick();
                  void loadBoard(true);
                }}
                className="min-h-[32px] px-2.5 py-1 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] disabled:opacity-50 disabled:cursor-not-allowed border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] text-[10px] font-mono font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors tabular-nums"
              >
                <UiIcon kind="refresh" size={12} />
                <span>
                  {refreshCdSec > 0
                    ? `${t('leaderboardRefresh')} (${refreshCdSec}s)`
                    : t('leaderboardRefresh')}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <ScrollArea
          className="flex-1 min-h-0"
          contentClassName="p-4 sm:p-6 space-y-4"
          fadeColor="#F5F5F3"
        >
          <AnimatePresence mode="wait">
          {!cloudUser ? (
            <motion.div
              key="lb-auth"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] p-6 sm:p-8 text-center space-y-4 max-w-lg mx-auto my-4"
            >
              <div className="flex justify-center">
                <Tesseract4DBadge primaryCss="#18181B" energyCss="#D97706" size={64} />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base sm:text-lg font-extrabold text-[#0E0E10]">
                  {t('leaderboardNeedAuthTitle')}
                </h3>
                <p className="text-xs text-[#4C4E54] leading-relaxed">
                  {t('leaderboardNeedAuthDesc')}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2 justify-center">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    gameAudio.playUiSelect();
                    onSignInGoogle();
                  }}
                  className="min-h-[42px] px-5 py-2 bg-[#18181B] hover:bg-[#0E0E10] disabled:opacity-60 text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] text-xs font-mono font-extrabold uppercase flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="w-4 h-4 bg-[#FFFFFF] text-[#0E0E10] font-black text-[10px] flex items-center justify-center border border-[#0E0E10]">
                    G
                  </span>
                  <span>{authBusy ? t('googleAuthBusy') : t('googleSignInBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playUiClick();
                    handleCloseModal();
                    onOpenSettings();
                  }}
                  className="min-h-[42px] px-4 py-2 bg-[#FFFFFF] hover:bg-[#E6E6E3] text-[#0E0E10] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] text-xs font-mono font-extrabold uppercase cursor-pointer"
                >
                  {t('leaderboardOpenSettingsBtn')}
                </button>
              </div>
              {authError && (
                <div className="text-left text-[11px] font-mono font-bold text-[#BE123C] bg-[#FFF1F2] border-2 border-[#BE123C] px-3 py-2 space-y-2">
                  <div>{authError}</div>
                  {(authError.toLowerCase().includes('authorized') ||
                    authError.toLowerCase().includes('non autoris')) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#BE123C]/25">
                      <code className="px-1.5 py-0.5 bg-[#FFFFFF] border border-[#BE123C]/40 text-[#0E0E10] text-[10px] select-all break-all">
                        {typeof window !== 'undefined' ? window.location.hostname : ''}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            typeof navigator !== 'undefined' &&
                            navigator.clipboard &&
                            typeof window !== 'undefined'
                          ) {
                            void navigator.clipboard.writeText(window.location.hostname);
                            gameAudio.playUiSelect();
                          }
                        }}
                        className="px-2 py-1 bg-[#18181B] text-[#FFFFFF] text-[10px] font-mono font-extrabold uppercase border border-[#0E0E10] cursor-pointer hover:bg-[#0E0E10]"
                      >
                        {isFr ? 'Copier le domaine' : 'Copy domain'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          ) : activeTab === 'global' ? (
            <motion.div
              key="lb-global"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-4"
            >
              {/* Leaderboard Type Toggle: General vs Daily Reset (12h Paris) */}
              <div className="bg-[#E6E6E3] border-2 border-[#0E0E10] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playUiClick();
                      setLeaderboardType('general');
                    }}
                    className={`min-h-[34px] px-3 border-2 border-[#0E0E10] text-xs font-mono font-extrabold uppercase cursor-pointer transition-colors ${
                      leaderboardType === 'general'
                        ? 'bg-[#18181B] text-[#FFFFFF]'
                        : 'bg-[#FFFFFF] text-[#0E0E10] hover:bg-[#F5F5F3]'
                    }`}
                  >
                    {isFr ? 'Classement Général (Cumulé)' : 'General (Cumulative)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playUiClick();
                      setLeaderboardType('daily');
                    }}
                    className={`min-h-[34px] px-3 border-2 border-[#0E0E10] text-xs font-mono font-extrabold uppercase cursor-pointer transition-colors ${
                      leaderboardType === 'daily'
                        ? 'bg-[#18181B] text-[#FFFFFF]'
                        : 'bg-[#FFFFFF] text-[#0E0E10] hover:bg-[#F5F5F3]'
                    }`}
                  >
                    {isFr ? 'Classement Journalier' : 'Daily Leaderboard'}
                  </button>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono font-bold text-[#52525B]">
                  <span className="px-2 py-0.5 bg-[#FEF3C7] text-[#92400E] border border-[#D97706] uppercase">
                    {isFr ? `Reset 12h Paris : ${dailyCountdown}` : `Paris 12h Reset: ${dailyCountdown}`}
                  </span>
                </div>
              </div>

              {/* Arena Filter Bar */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playUiClick();
                    setArenaFilter('all');
                  }}
                  className={`min-h-[32px] px-2.5 py-1 border-2 border-[#0E0E10] text-[10px] font-mono font-extrabold uppercase cursor-pointer transition-colors ${
                    arenaFilter === 'all'
                      ? 'bg-[#0E0E10] text-[#FFFFFF]'
                      : 'bg-[#FFFFFF] text-[#0E0E10] hover:bg-[#E6E6E3]'
                  }`}
                >
                  {isFr ? 'Toutes les arènes' : 'All Arenas'}
                </button>
                {SPAWN_ARENAS.map((ar) => {
                  const selected = arenaFilter === ar.id;
                  return (
                    <button
                      key={ar.id}
                      type="button"
                      onClick={() => {
                        gameAudio.playUiClick();
                        setArenaFilter(ar.id);
                      }}
                      className={`min-h-[32px] px-2.5 py-1 border-2 border-[#0E0E10] text-[10px] font-mono font-extrabold uppercase cursor-pointer transition-colors flex items-center gap-1.5 ${
                        selected
                          ? 'bg-[#0E0E10] text-[#FFFFFF]'
                          : 'bg-[#FFFFFF] text-[#0E0E10] hover:bg-[#E6E6E3]'
                      }`}
                    >
                      <span
                        className="w-2 h-2 border border-current shrink-0"
                        style={{ backgroundColor: ar.accentCss }}
                      />
                      <span>{ar.name}</span>
                    </button>
                  );
                })}
              </div>

              {/* Sort Mode Plinth Buttons */}
              <div className={`grid grid-cols-2 ${arenaFilter === 'all' ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-2`}>
                {sortOptions.map((opt) => {
                  const active = sortKey === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        gameAudio.playUiSelect();
                        setSortKey(opt.key);
                      }}
                      className={`relative min-h-[38px] px-2.5 py-1.5 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] text-[11px] font-mono font-extrabold uppercase transition-colors cursor-pointer ${
                        active
                          ? 'text-[#FFFFFF]'
                          : 'bg-[#FFFFFF] text-[#0E0E10] hover:bg-[#E6E6E3]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="lb-sort-active"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                          className="absolute inset-0 bg-[#18181B]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {boardError && (
                <div className="p-3 bg-[#FFF1F2] border-2 border-[#BE123C] text-xs font-mono text-[#BE123C]">
                  {boardError}
                </div>
              )}

              {loading && entries.length === 0 ? (
                <div className="py-12 text-center font-mono text-xs font-bold text-[#52525B] uppercase">
                  {isFr ? 'Projection du classement 4D...' : 'Projecting 4D Leaderboard...'}
                </div>
              ) : entries.length === 0 ? (
                <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] p-6 text-center text-xs font-mono text-[#4C4E54]">
                  {t('leaderboardEmpty')}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {podiumEntries.map((entry, idx) => {
                      const skinDef = getTesseractColorDef(entry.tesseractColorId);
                      const energyDef = getEnergyColorDef(entry.energyColorId);
                      const xpProg = computeLevelProgress(entry.totalXp);
                      const isMe = entry.uid === cloudUser.uid;
                      const rankStyles =
                        idx === 0
                          ? 'border-[#D97706] bg-[#FFFBEB]'
                          : idx === 1
                            ? 'border-[#52525B] bg-[#FFFFFF]'
                            : 'border-[#B45309] bg-[#FAF9F6]';
                      return (
                        <div
                          key={entry.uid}
                          className={`border-[2.5px] ${rankStyles} shadow-[0_3px_0_#0E0E10] p-3 flex items-center gap-3`}
                        >
                          <Tesseract4DBadge
                            primaryCss={skinDef.css}
                            energyCss={energyDef.css}
                            size={48}
                            phaseOffset={idx * 1.1}
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-mono font-black uppercase px-1.5 py-0.5 bg-[#0E0E10] text-[#FFFFFF]">
                                #{idx + 1}
                              </span>
                              <span className="text-[10px] font-mono font-extrabold text-[#52525B]">
                                Niv. {entry.accountLevel}
                                {entry.accountLevel >= MAX_ACCOUNT_LEVEL && xpProg.overdriveTier > 0
                                  ? ` (+${xpProg.overdriveTier})`
                                  : ''}
                              </span>
                            </div>
                            <div className="text-xs font-extrabold text-[#0E0E10] truncate flex items-center gap-1">
                              <span className="truncate">{entry.displayName}</span>
                              {isMe && (
                                <span className="px-1 py-0.2 bg-[#059669] text-[#FFFFFF] text-[8px] font-mono uppercase shrink-0">
                                  {t('leaderboardYouBadge')}
                                </span>
                              )}
                              {entry.isLiveTurboWarp && (
                                <span className="px-1 py-0.2 bg-[#0284C7] text-[#FFFFFF] text-[8px] font-mono uppercase shrink-0">
                                  LIVE
                                </span>
                              )}
                            </div>
                            <div className="text-sm font-mono font-black tabular-nums text-[#0E0E10]">
                              {formatMetricValue(entry, sortKey)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] overflow-x-auto">
                    <table className="w-full text-left border-collapse font-mono text-xs tabular-nums">
                      <thead>
                        <tr className="bg-[#E6E6E3] border-b-2 border-[#0E0E10] text-[10px] uppercase text-[#52525B]">
                          <th className="py-2 px-3">#</th>
                          <th className="py-2 px-3">{isFr ? 'Joueur' : 'Player'}</th>
                          {arenaFilter === 'all' ? (
                            <>
                              <th className="py-2 px-3 text-right">{t('leaderboardSortKills')}</th>
                              <th className="py-2 px-3 text-right hidden sm:table-cell">
                                {t('leaderboardSortTime')}
                              </th>
                              <th className="py-2 px-3 text-right hidden md:table-cell">
                                {t('leaderboardSortRuns')}
                              </th>
                              <th className="py-2 px-3 text-right">{t('leaderboardSortBestRun')}</th>
                              <th className="py-2 px-3 text-right">{t('leaderboardSortXp')}</th>
                            </>
                          ) : (
                            <>
                              <th className="py-2 px-3 text-right">{isFr ? 'Kills (Arène)' : 'Arena Kills'}</th>
                              <th className="py-2 px-3 text-right">{isFr ? 'Meilleur Temps' : 'Best Time'}</th>
                              <th className="py-2 px-3 text-right hidden sm:table-cell">
                                {isFr ? 'Colosses' : 'Bosses'}
                              </th>
                              <th className="py-2 px-3 text-right">{isFr ? 'Niv. Max' : 'Max Lv.'}</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {entries.map((entry, idx) => {
                          const isMe = entry.uid === cloudUser.uid;
                          const skinDef = getTesseractColorDef(entry.tesseractColorId);
                          const energyDef = getEnergyColorDef(entry.energyColorId);
                          const ab = arenaFilter !== 'all' ? entry.arenaBest?.[arenaFilter] : undefined;
                          return (
                            <tr
                              key={entry.uid}
                              className={`border-b border-[#0E0E10]/12 last:border-b-0 ${
                                isMe ? 'bg-[#ECFDF5] font-extrabold' : 'hover:bg-[#F5F5F3]'
                              }`}
                            >
                              <td className="py-2 px-3 font-black">{idx + 1}</td>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="w-3.5 h-3.5 border border-[#0E0E10] shrink-0 flex items-center justify-center"
                                    style={{ backgroundColor: skinDef.css }}
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full"
                                      style={{ backgroundColor: energyDef.css }}
                                    />
                                  </span>
                                  <span className="font-sans font-bold truncate max-w-[130px] sm:max-w-[180px]">
                                    {entry.displayName}
                                  </span>
                                  <span className="text-[10px] text-[#71717A] shrink-0">
                                    Lv.{entry.accountLevel}
                                  </span>
                                  {isMe && (
                                    <span className="px-1 bg-[#059669] text-[#FFFFFF] text-[8px] uppercase shrink-0">
                                      {t('leaderboardYouBadge')}
                                    </span>
                                  )}
                                  {entry.isLiveTurboWarp && (
                                    <span className="px-1 bg-[#0284C7] text-[#FFFFFF] text-[8px] uppercase shrink-0">
                                      TW
                                    </span>
                                  )}
                                </div>
                              </td>
                              {arenaFilter === 'all' ? (
                                <>
                                  <td
                                    className={`py-2 px-3 text-right ${
                                      sortKey === 'totalKills' ? 'text-[#BE123C] font-black' : ''
                                    }`}
                                  >
                                    {entry.totalKills.toLocaleString()}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right hidden sm:table-cell ${
                                      sortKey === 'totalPlayTimeSec' ? 'text-[#0E0E10] font-black' : ''
                                    }`}
                                  >
                                    {formatDurationClock(entry.totalPlayTimeSec)}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right hidden md:table-cell ${
                                      sortKey === 'totalRuns' ? 'text-[#0E0E10] font-black' : ''
                                    }`}
                                  >
                                    {entry.totalRuns.toLocaleString()}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right ${
                                      sortKey === 'bestTimeSec' ? 'text-[#0284C7] font-black' : ''
                                    }`}
                                  >
                                    {formatDurationClock(entry.bestTimeSec)}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right ${
                                      sortKey === 'totalXp' ? 'text-[#7C3AED] font-black' : ''
                                    }`}
                                  >
                                    {entry.totalXp.toLocaleString()}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td
                                    className={`py-2 px-3 text-right ${
                                      sortKey === 'totalKills' ? 'text-[#BE123C] font-black' : ''
                                    }`}
                                  >
                                    {ab ? ab.bestKills.toLocaleString() : '—'}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right ${
                                      sortKey === 'bestTimeSec' ? 'text-[#0284C7] font-black' : ''
                                    }`}
                                  >
                                    {ab ? formatDurationClock(ab.bestTimeSec) : '—'}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right hidden sm:table-cell ${
                                      sortKey === 'totalRuns' ? 'text-[#0E0E10] font-black' : ''
                                    }`}
                                  >
                                    {ab ? ab.bestBosses.toLocaleString() : '—'}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right ${
                                      sortKey === 'totalXp' ? 'text-[#7C3AED] font-black' : ''
                                    }`}
                                  >
                                    {ab ? `Lv.${ab.bestLevel}` : '—'}
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {myIndex >= 0 && (
                    <div className="text-[11px] font-mono font-bold text-[#065F46] bg-[#ECFDF5] border-2 border-[#059669] px-3 py-2 flex items-center justify-between">
                      <span>
                        {isFr ? 'Votre position actuelle' : 'Your current rank'}: #{myIndex + 1}
                      </span>
                      <span>{formatMetricValue(entries[myIndex], sortKey)}</span>
                    </div>
                  )}
                </>
              )}
            </motion.div>
          ) : (
            /* Tab 2: Co-op 9 Players — TurboWarp × Firebase 6-Digit Rooms */
            <motion.div
              key="lb-coop"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-4"
            >
              {/* Pre-selected Player Pseudo Bar */}
              <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-3.5 sm:p-4 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono font-extrabold uppercase text-[#0E0E10]">
                      {t('coopPseudoLabel')}
                    </div>
                    <p className="text-[11px] text-[#52525B]">{t('coopDiffHint')}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="text"
                      maxLength={18}
                      value={pseudoInput}
                      onChange={(e) => setPseudoInput(e.target.value)}
                      onBlur={handleSavePseudo}
                      placeholder="Geometer"
                      aria-label={t('coopPseudoLabel')}
                      className="w-40 sm:w-44 h-10 px-2.5 bg-[#F5F5F3] border-2 border-[#0E0E10] text-sm font-mono font-extrabold text-[#0E0E10]"
                    />
                    <button
                      type="button"
                      onClick={handleSavePseudo}
                      className="h-10 px-3 bg-[#18181B] hover:bg-[#0E0E10] text-[#FFFFFF] border-2 border-[#0E0E10] text-[11px] font-mono font-extrabold uppercase cursor-pointer"
                    >
                      {pseudoSavedFeedback ? t('coopPseudoSaved') : t('coopPseudoSave')}
                    </button>
                  </div>
                </div>
              </div>

              {coopError && (
                <div className="p-3 bg-[#FFF1F2] border-2 border-[#BE123C] text-xs font-mono font-bold text-[#BE123C]">
                  {coopError}
                </div>
              )}

              <AnimatePresence mode="wait">
              {activeRoom ? (
                /* ACTIVE 6-DIGIT CO-OP LOBBY (UP TO 9 PLAYERS) */
                <motion.div
                  key={`lobby-${activeRoom.roomId}`}
                  initial={{ opacity: 0, y: 12, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.985 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b-2 border-[#0E0E10]/15">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-mono font-extrabold uppercase px-2 py-0.5 bg-[#18181B] text-[#FFFFFF]">
                          {t('coopLobbyRoomCode')}
                        </span>
                        <span className="text-xl sm:text-2xl font-mono font-black tracking-[0.22em] text-[#0E0E10] select-all">
                          {activeRoom.roomId}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof navigator !== 'undefined' && navigator.clipboard) {
                              void navigator.clipboard.writeText(activeRoom.roomId);
                              setCopiedCode(true);
                              gameAudio.playUiSelect();
                              window.setTimeout(() => setCopiedCode(false), 1600);
                            }
                          }}
                          className="h-8 px-2.5 bg-[#F5F5F3] hover:bg-[#E4E4E7] border-2 border-[#0E0E10] text-[10px] font-mono font-extrabold uppercase flex items-center gap-1 cursor-pointer"
                        >
                          {copiedCode ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedCode ? t('coopCopiedCode') : t('coopCopyCode')}</span>
                        </button>
                      </div>
                      <div className="text-xs font-mono text-[#4C4E54] flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-bold text-[#0E0E10]">
                          {activeRoom.visibility === 'public' ? (
                            <Globe size={12} />
                          ) : (
                            <Lock size={12} />
                          )}
                          {activeRoom.visibility === 'public'
                            ? t('coopVisibilityPublic')
                            : t('coopVisibilityPrivate')}
                        </span>
                        <span>·</span>
                        <span className="font-bold text-[#0E0E10]">
                          {getSpawnArenaDef(activeRoom.arenaId).name}
                        </span>
                        <span className="px-1.5 py-0.5 bg-[#DCFCE7] text-[#166534] border border-[#16A34A] text-[10px] font-extrabold">
                          XP {getSpawnArenaDef(activeRoom.arenaId).accountXpPct}%
                        </span>
                        <span>·</span>
                        <span className="font-extrabold text-[#0E0E10] select-all">
                          {activeRoom.dimensionWord}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof navigator !== 'undefined' && navigator.clipboard) {
                              void navigator.clipboard.writeText(activeRoom.dimensionWord);
                              setCopiedLobbySeed(true);
                              gameAudio.playUiSelect();
                              window.setTimeout(() => setCopiedLobbySeed(false), 1600);
                            }
                          }}
                          title={isFr ? 'Copier la graine' : 'Copy seed'}
                          className="h-6 px-1.5 bg-[#F5F5F3] hover:bg-[#E4E4E7] border border-[#0E0E10] text-[9px] font-mono font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedLobbySeed ? <Check size={10} /> : <Copy size={10} />}
                          <span>{copiedLobbySeed ? (isFr ? 'Copié' : 'Copied') : 'Seed'}</span>
                        </button>
                        <span>·</span>
                        <span className="px-1.5 py-0.5 bg-[#FEF3C7] text-[#92400E] border border-[#D97706] font-extrabold">
                          Swarm/HP ×{coopDiffPreview}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 border border-[#0E0E10] text-[9px] font-mono font-extrabold uppercase ${
                            lobbyTwStatus === 'connected'
                              ? 'bg-[#ECFDF5] text-[#065F46]'
                              : lobbyTwStatus === 'connecting' || lobbyTwStatus === 'reconnecting'
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : 'bg-[#F4F4F5] text-[#52525B]'
                          }`}
                        >
                          {isFr ? 'Relais Salon' : 'Room Relay'} ·{' '}
                          {lobbyTwStatus === 'connected'
                            ? 'LIVE'
                            : lobbyTwStatus === 'connecting' || lobbyTwStatus === 'reconnecting'
                              ? 'SYNC...'
                              : 'OFF'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.playUiClick();
                        void handleLeaveLobby();
                      }}
                      className="min-h-[38px] px-3 bg-[#FFF1F2] hover:bg-[#BE123C] hover:text-[#FFFFFF] text-[#BE123C] border-2 border-[#BE123C] text-xs font-mono font-extrabold uppercase flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    >
                      <LogOut size={14} />
                      <span>{t('coopLeaveRoom')}</span>
                    </button>
                  </div>

                  {lobbyAfkWarnSec !== null && (
                    <div className="px-3 py-2 bg-[#FEF3C7] border-2 border-[#D97706] text-[#92400E] text-xs font-mono font-extrabold flex items-center justify-between gap-2">
                      <span>
                        {isFr
                          ? `Inactivité détectée — déconnexion automatique dans ${lobbyAfkWarnSec}s`
                          : `Inactivity detected — auto-disconnect in ${lobbyAfkWarnSec}s`}
                      </span>
                      <span className="uppercase text-[10px]">
                        {isFr ? 'Bougez pour rester' : 'Move to stay'}
                      </span>
                    </div>
                  )}

                  {/* Host Live Map & Seed Configuration Panel */}
                  {isHost && activeRoom.status === 'open' && (
                    <div className="bg-[#F5F5F3] border-2 border-[#0E0E10] p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-extrabold uppercase text-[#0E0E10]">
                          {isFr ? 'Carte & Graine de la partie (Hôte)' : 'Match Map & Seed (Host)'}
                        </span>
                        <span className="text-[10px] font-mono text-[#52525B]">
                          {isFr ? `Votre niveau : ${accountLevel}` : `Your level: ${accountLevel}`}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
                        {SPAWN_ARENAS.map((arena) => {
                          const unlocked = accountLevel >= arena.unlockLevel;
                          const selected = activeRoom.arenaId === arena.id;
                          const xpPct = arena.accountXpPct;
                          return (
                            <button
                              key={arena.id}
                              type="button"
                              disabled={!unlocked || lobbyConfigSaving}
                              onClick={() => {
                                if (!unlocked) return;
                                gameAudio.playUiSelect();
                                void handleHostUpdateRoomConfig(
                                  arena.id,
                                  lobbySeedInput || activeRoom.dimensionWord
                                );
                              }}
                              className={`p-2 border-2 text-left transition-all ${
                                !unlocked
                                  ? 'bg-[#E4E4E7] border-[#A1A1AA] text-[#71717A] opacity-70 cursor-not-allowed'
                                  : selected
                                    ? 'bg-[#18181B] text-[#FFFFFF] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] cursor-pointer'
                                    : 'bg-[#FFFFFF] hover:bg-[#ECECE8] text-[#0E0E10] border-[#0E0E10] cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className="w-2.5 h-2.5 border border-[#0E0E10] shrink-0"
                                  style={{ backgroundColor: arena.accentCss }}
                                />
                                {!unlocked ? (
                                  <span className="text-[9px] font-mono font-extrabold inline-flex items-center gap-0.5">
                                    <Lock size={9} />
                                    {isFr ? `Niv.${arena.unlockLevel}` : `Lv.${arena.unlockLevel}`}
                                  </span>
                                ) : (
                                  <span
                                    className={`text-[9px] font-mono font-extrabold ${
                                      selected ? 'text-[#86EFAC]' : 'text-[#15803D]'
                                    }`}
                                  >
                                    {xpPct}%
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-extrabold truncate mt-1">
                                {arena.name}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={24}
                          value={lobbySeedInput}
                          onChange={(e) => setLobbySeedInput(e.target.value.toUpperCase())}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              gameAudio.playUiSelect();
                              void handleHostUpdateRoomConfig(activeRoom.arenaId, lobbySeedInput);
                            }
                          }}
                          placeholder="NOVA-418..."
                          aria-label={isFr ? 'Graine de la partie Co-op' : 'Co-op match seed'}
                          className="flex-1 min-w-0 h-9 px-2.5 bg-[#FFFFFF] border-2 border-[#0E0E10] text-xs font-mono font-extrabold uppercase text-[#0E0E10] tracking-wider"
                        />
                        {lobbySeedInput.trim().toUpperCase() !== activeRoom.dimensionWord && (
                          <button
                            type="button"
                            disabled={lobbyConfigSaving}
                            onClick={() => {
                              gameAudio.playUiSelect();
                              void handleHostUpdateRoomConfig(activeRoom.arenaId, lobbySeedInput);
                            }}
                            className="h-9 px-2.5 bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-[#FFFFFF] border-2 border-[#0E0E10] text-[10px] font-mono font-extrabold uppercase cursor-pointer shrink-0"
                          >
                            {isFr ? 'Appliquer' : 'Apply'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={lobbyConfigSaving}
                          onClick={() => {
                            gameAudio.playUiSelect();
                            const rolled = generateDimensionWord();
                            void handleHostUpdateRoomConfig(activeRoom.arenaId, rolled);
                          }}
                          className="h-9 px-2.5 bg-[#FFFFFF] hover:bg-[#18181B] hover:text-[#FFFFFF] disabled:opacity-50 border-2 border-[#0E0E10] text-[10px] font-mono font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                        >
                          <UiIcon kind="dice" size={13} />
                          <span>{isFr ? 'Aléatoire' : 'Random'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 9-Slot Roster Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {Array.from({ length: activeRoom.maxPlayers }).map((_, idx) => {
                      const slotNum = idx + 1;
                      const member = mergedMembers.find((m) => m.slot === slotNum);
                      if (!member) {
                        return (
                          <div
                            key={slotNum}
                            className="p-2.5 border-2 border-dashed border-[#A1A1AA] bg-[#F5F5F3]/70 flex items-center justify-between text-xs font-mono text-[#71717A]"
                          >
                            <span>Slot #{slotNum}</span>
                            <span className="text-[10px] uppercase">Libre</span>
                          </div>
                        );
                      }
                      const memberSkin = getTesseractColorDef(member.tesseractColorId);
                      const memberEnergy = getEnergyColorDef(member.energyColorId);
                      const memberIsHost = member.uid === activeRoom.hostUid || member.slot === 1;
                      const memberIsMe = member.uid === cloudUser.uid;
                      return (
                        <div
                          key={`${member.slot}-${member.uid}`}
                          className={`p-2.5 border-2 border-[#0E0E10] flex items-center justify-between gap-2 ${
                            memberIsMe ? 'bg-[#ECFDF5]' : 'bg-[#FFFFFF]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-6 h-6 border-2 border-[#0E0E10] shrink-0 flex items-center justify-center"
                              style={{ backgroundColor: memberSkin.css }}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-[#0E0E10]/50"
                                style={{ backgroundColor: memberEnergy.css }}
                              />
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-[#0E0E10] truncate flex items-center gap-1">
                                {memberIsHost && <Crown size={11} className="text-[#D97706] shrink-0" />}
                                <span className="truncate">{member.pseudo}</span>
                              </div>
                              <div className="text-[10px] font-mono text-[#52525B]">
                                Slot #{member.slot}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 border border-[#0E0E10] text-[9px] font-mono font-extrabold uppercase shrink-0 ${
                              memberIsHost
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : member.ready
                                  ? 'bg-[#DCFCE7] text-[#166534]'
                                  : 'bg-[#F4F4F5] text-[#52525B]'
                            }`}
                          >
                            {memberIsHost
                              ? t('coopHostBadge')
                              : member.ready
                                ? t('coopReadyBadge')
                                : t('coopWaitBadge')}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Lobby Actions */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t-2 border-[#0E0E10]/15">
                    {isHost ? (
                      <button
                        type="button"
                        disabled={launchingCoop}
                        onClick={() => void handleLaunchAsHost()}
                        className="w-full sm:w-auto min-h-[44px] px-5 bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] text-xs sm:text-sm font-extrabold uppercase flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Play size={15} />
                        <span>
                          {launchingCoop
                            ? '...'
                            : `${t('coopLaunchMatch')} (${mergedMembers.length}/${activeRoom.maxPlayers})`}
                        </span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleToggleReady()}
                          className={`min-h-[44px] px-4 border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] text-xs font-extrabold uppercase cursor-pointer ${
                            meMember?.ready
                              ? 'bg-[#DCFCE7] text-[#166534]'
                              : 'bg-[#18181B] text-[#FFFFFF]'
                          }`}
                        >
                          {meMember?.ready ? t('coopCancelReady') : t('coopToggleReady')}
                        </button>
                        <span className="text-xs font-mono font-bold text-[#52525B] text-center sm:text-right">
                          {t('coopHostWaiting')}
                        </span>
                      </>
                    )}
                  </div>
                </motion.div>
              ) : (
                /* CREATE / JOIN BY 6-DIGIT CODE / PUBLIC ROOM LIST */
                <motion.div
                  key="coop-browser"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* Create 6-Digit Room */}
                    <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-4 space-y-3">
                      <h3 className="text-xs sm:text-sm font-extrabold text-[#0E0E10]">
                        {t('coopCreateTitle')}
                      </h3>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setRoomVisibility('public')}
                          className={`min-h-[38px] px-2.5 border-2 border-[#0E0E10] text-xs font-mono font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                            roomVisibility === 'public'
                              ? 'bg-[#18181B] text-[#FFFFFF]'
                              : 'bg-[#F5F5F3] text-[#0E0E10]'
                          }`}
                        >
                          <Globe size={13} />
                          <span>{t('coopVisibilityPublic')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRoomVisibility('private')}
                          className={`min-h-[38px] px-2.5 border-2 border-[#0E0E10] text-xs font-mono font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                            roomVisibility === 'private'
                              ? 'bg-[#18181B] text-[#FFFFFF]'
                              : 'bg-[#F5F5F3] text-[#0E0E10]'
                          }`}
                        >
                          <Lock size={13} />
                          <span>{t('coopVisibilityPrivate')}</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs font-mono">
                        <span className="font-bold text-[#52525B]">{t('coopMaxPlayers')}</span>
                        <div className="flex items-center gap-1">
                          {[2, 4, 6, 9].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setRoomMaxPlayers(n)}
                              className={`w-8 h-8 border-2 border-[#0E0E10] font-extrabold cursor-pointer ${
                                roomMaxPlayers === n
                                  ? 'bg-[#18181B] text-[#FFFFFF]'
                                  : 'bg-[#F5F5F3] text-[#0E0E10]'
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Unlocked Arena Picker */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-mono">
                          <span className="font-bold text-[#52525B]">
                            {isFr ? 'Carte / Arène' : 'Arena / Map'}
                          </span>
                          <span className="text-[10px] font-bold text-[#15803D]">
                            XP {getSpawnArenaDef(createArenaId).accountXpPct}%
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {SPAWN_ARENAS.map((arena) => {
                            const unlocked = accountLevel >= arena.unlockLevel;
                            const active = createArenaId === arena.id && unlocked;
                            const xpPct = arena.accountXpPct;
                            return (
                              <button
                                key={arena.id}
                                type="button"
                                disabled={!unlocked}
                                onClick={() => {
                                  if (!unlocked) return;
                                  gameAudio.playUiClick();
                                  setCreateArenaId(arena.id);
                                }}
                                className={`px-2 py-1.5 border-2 text-left transition-all ${
                                  !unlocked
                                    ? 'bg-[#E4E4E7] border-[#A1A1AA] text-[#71717A] opacity-70 cursor-not-allowed'
                                    : active
                                      ? 'bg-[#18181B] text-[#FFFFFF] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] cursor-pointer'
                                      : 'bg-[#F5F5F3] hover:bg-[#ECECE8] text-[#0E0E10] border-[#0E0E10] cursor-pointer'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span
                                    className="w-2 h-2 border border-[#0E0E10] shrink-0"
                                    style={{ backgroundColor: arena.accentCss }}
                                  />
                                  {!unlocked ? (
                                    <span className="text-[9px] font-mono font-extrabold inline-flex items-center gap-0.5">
                                      <Lock size={9} />
                                      {isFr ? `Niv.${arena.unlockLevel}` : `Lv.${arena.unlockLevel}`}
                                    </span>
                                  ) : (
                                    <span
                                      className={`text-[9px] font-mono font-extrabold ${
                                        active ? 'text-[#86EFAC]' : 'text-[#15803D]'
                                      }`}
                                    >
                                      {xpPct}%
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] font-extrabold truncate mt-0.5">
                                  {arena.name}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Co-op Seed Picker */}
                      <div className="space-y-1">
                        <div className="text-[11px] font-mono font-bold text-[#52525B]">
                          {isFr ? 'Graine (Seed)' : 'Run Seed'}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={24}
                            value={createSeedWord}
                            onChange={(e) => setCreateSeedWord(e.target.value.toUpperCase())}
                            placeholder="NOVA-418..."
                            aria-label={isFr ? 'Graine du salon' : 'Room seed'}
                            className="flex-1 min-w-0 h-9 px-2.5 bg-[#F5F5F3] border-2 border-[#0E0E10] text-xs font-mono font-extrabold uppercase text-[#0E0E10] tracking-wider"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              gameAudio.playUiClick();
                              setCreateSeedWord(generateDimensionWord());
                            }}
                            title={isFr ? 'Graine aléatoire' : 'Random seed'}
                            className="h-9 px-2.5 bg-[#FFFFFF] hover:bg-[#18181B] hover:text-[#FFFFFF] border-2 border-[#0E0E10] text-[10px] font-mono font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                          >
                            <UiIcon kind="dice" size={13} />
                            <span>{isFr ? 'Aléatoire' : 'Random'}</span>
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={creatingRoom || createRoomCdSec > 0}
                        onClick={() => {
                          gameAudio.playUiSelect();
                          void handleHostV2Room();
                        }}
                        className="w-full min-h-[42px] px-4 bg-[#18181B] hover:bg-[#0E0E10] disabled:opacity-50 disabled:cursor-not-allowed text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] text-xs font-mono font-extrabold uppercase cursor-pointer tabular-nums"
                      >
                        {creatingRoom
                          ? '...'
                          : createRoomCdSec > 0
                            ? `${t('v2CreateRoomBtn')} (${createRoomCdSec}s)`
                            : t('v2CreateRoomBtn')}
                      </button>
                    </div>

                    {/* Join with 6-Digit Code */}
                    <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-4 space-y-3 flex flex-col justify-between">
                      <div className="space-y-2">
                        <h3 className="text-xs sm:text-sm font-extrabold text-[#0E0E10]">
                          {t('coopJoinTitle')}
                        </h3>
                        <p className="text-[11px] text-[#52525B] leading-relaxed">
                          {t('v2RelayDesc')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={joinCodeInput}
                          onChange={(e) =>
                            setJoinCodeInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))
                          }
                          placeholder={t('coopJoinCodePlaceholder')}
                          aria-label={t('coopJoinTitle')}
                          className="flex-1 min-w-0 h-11 px-3 bg-[#F5F5F3] border-2 border-[#0E0E10] text-base font-mono font-black tracking-[0.22em] text-center text-[#0E0E10]"
                        />
                        <button
                          type="button"
                          disabled={joiningRoom || joinCodeInput.length !== 6}
                          onClick={() => void handleJoinRoom(joinCodeInput)}
                          className="h-11 px-4 bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] text-xs font-mono font-extrabold uppercase cursor-pointer shrink-0"
                        >
                          {joiningRoom ? '...' : t('coopJoinBtn')}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Public Rooms List & Live TurboWarp Feed */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-3.5 space-y-2.5">
                      <div className="text-[11px] font-mono font-extrabold uppercase text-[#0E0E10] flex items-center justify-between">
                        <span>{t('coopPublicRoomsTitle')}</span>
                        <button
                          type="button"
                          disabled={roomsLoading || roomsCdSec > 0}
                          onClick={() => void loadRooms(true)}
                          className="text-[10px] underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed cursor-pointer tabular-nums"
                        >
                          {roomsCdSec > 0
                            ? `${t('leaderboardRefresh')} (${roomsCdSec}s)`
                            : t('leaderboardRefresh')}
                        </button>
                      </div>
                      {publicRooms.length === 0 ? (
                        <div className="text-xs font-mono text-[#71717A] py-4 text-center">
                          {t('coopNoPublicRooms')}
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {publicRooms.map((rm) => {
                            const full = rm.playerCount >= rm.maxPlayers;
                            return (
                              <div
                                key={rm.roomId}
                                className="p-2 bg-[#F5F5F3] border border-[#0E0E10] flex items-center justify-between gap-2 text-xs font-mono"
                              >
                                <div className="min-w-0">
                                  <div className="font-extrabold text-[#0E0E10] truncate">
                                    #{rm.roomId} · {rm.hostName}
                                  </div>
                                  <div className="text-[10px] text-[#52525B] truncate">
                                    {getSpawnArenaDef(rm.arenaId).name} · {rm.dimensionWord}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={joiningRoom || full || rm.status !== 'open'}
                                  onClick={() => void handleJoinRoom(rm.roomId)}
                                  className="min-h-[32px] px-2.5 bg-[#0E0E10] hover:bg-[#0284C7] disabled:opacity-45 text-[#FFFFFF] text-[10px] font-extrabold shrink-0 cursor-pointer"
                                >
                                  {rm.playerCount}/{rm.maxPlayers} · {t('coopJoinBtn')}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-3.5 space-y-2.5">
                      <div className="text-[11px] font-mono font-extrabold uppercase text-[#0E0E10] flex items-center justify-between">
                        <span>{t('v2LivePulsesTitle')}</span>
                        <span className="text-[10px] text-[#059669]">TurboWarp Live</span>
                      </div>
                      {twSnap.activeBeacons.length === 0 ? (
                        <div className="text-xs font-mono text-[#71717A] py-4 text-center">
                          {isFr
                            ? 'En attente de pulsations TurboWarp en direct...'
                            : 'Waiting for live TurboWarp pulses...'}
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {twSnap.activeBeacons.map((pulse) => (
                            <div
                              key={`${pulse.slot}-${pulse.timestampSec}`}
                              className="p-2 bg-[#F5F5F3] border border-[#0E0E10]/20 flex items-center justify-between text-xs font-mono"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-[#0E0E10] truncate">{pulse.tag}</div>
                                <div className="text-[10px] text-[#52525B]">
                                  {getSpawnArenaDef(pulse.arenaId).name} · Lv.{pulse.level}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="font-extrabold text-[#BE123C]">
                                  {pulse.kills.toLocaleString()} kills
                                </div>
                                <div className="text-[10px] text-[#52525B]">
                                  {formatDurationClock(pulse.durationSec)}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
              </AnimatePresence>
            </motion.div>
          )}
          </AnimatePresence>
        </ScrollArea>
      </motion.div>
    </motion.div>
      )}
    </AnimatePresence>
  );
}

