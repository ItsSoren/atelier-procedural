import { AnimatePresence, motion } from 'motion/react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Check, ChevronLeft, ChevronRight, Copy, Lock, Trophy, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ARENA_LABELS,
  ENEMY_CATALOG,
  PASSIVE_DEFS,
  WEAPON_DEFS,
  WEAPON_ORDER,
  WEAPON_VARIANTS_MAP,
  buildRunConfig,
  evaluateSynergies,
  generateDimensionWord,
  hashDimensionWord,
  ULTIMATE_VARIANTS_MAP,
  getAbilityStatsLine,
  getUltimatesForWeapon,
  getWeaponBaseText,
  getWeaponUltimateText,
  getWeaponVariantText,
  isCrossBranchUltimate,
} from '../game/catalog';
import {
  hydrateFromCloudOnLogin,
  leaveV2Room,
  resetCloudSyncSessionState,
  syncProfileAndLeaderboard,
} from '../game/cloudSync';
import {
  claimCodexEnemyReward,
  loadCareer,
  loadCodex,
  mergeCodexDiscovery,
  saveCareer,
} from '../game/codex';
import { activateDebugSandbox, isDebugSandboxActive } from '../game/debugSandbox';
import {
  auth,
  formatFirestoreErrorForUser,
  parseFirebaseAuthError,
  signInWithGooglePopup,
  signOutGoogle,
} from '../game/firebaseClient';
import {
  CoopTurboWarpSession,
  turboWarpRelay,
  type CoopHostSignal,
  type TurboWarpStatus,
} from '../game/turbowarpCloud';
import { GAME_VERSION } from '../game/version';
import {
  MERIT_KILLS_COST,
  MERIT_MAX_CAPS,
  MERIT_SKILLS,
  MERIT_SKILL_ORDER,
  addKillsToMeritBank,
  computeMeritBonuses,
  getSkillPowerUnits,
  getTotalMeritCounts,
  loadMeritStore,
  saveMeritStore,
} from '../game/merits';
import { MonolithEngine } from '../game/monolithEngine';
import { MonolithSceneRenderer } from '../game/monolithRenderer';
import {
  GRAPHICS_QUALITY_CONFIGS,
  getHigherGraphicsQuality,
  getLowerGraphicsQuality,
  loadAutoDowngradeEnabled,
  loadSavedGraphicsQuality,
  saveAutoDowngradeEnabled,
  saveGraphicsQuality,
  type GraphicsQualityPreset,
} from '../game/graphicsQuality';
import {
  ENCHANTMENT_COLORS,
  ENERGY_COLORS,
  FIVE_STARTER_WEAPONS,
  MAX_ACCOUNT_LEVEL,
  SPAWN_ARENAS,
  STARTER_UNLOCK_LEVELS,
  TESSERACT_COLORS,
  TESSERACT_MATERIALS,
  awardCodexBonusXp,
  awardRunXp,
  clearAllAccountDataStorage,
  computeLevelProgress,
  computeUnseenUnlockInfo,
  getEnchantmentColorDef,
  getEnergyColorDef,
  getSpawnArenaDef,
  getTesseractColorDef,
  getTesseractMaterialDef,
  getUnlockKey,
  grantLevel100Progression,
  hasCompletedIntro,
  isConstellationSkillUnlocked,
  isStarterWeaponUnlocked,
  loadProgressionStore,
  markIntroCompleted,
  markUnlockKeysSeen,
  saveProgressionStore,
} from '../game/progression';
import {
  INTRO_CONTROL_UNLOCK_SEC,
  INTRO_DURATION_SEC,
  INTRO_HANDOFF_SEC,
  IntroAudioDirector,
  smoothstep,
} from '../game/introCinematic';
import { gameAudio } from '../game/sound';
import {
  MAX_WEAPON_MASTERY_RANK,
  SANCTUARY_WEAPON_NODES,
  getUltimateCost,
  getVariantCost,
  getWeaponNodeUnlockStats,
  hasUltimatePrerequisiteMet,
  isDefaultUnlockedUltimate,
  isUltimateUnlocked,
  isVariantUnlocked,
  loadWeaponTreeStore,
  saveWeaponTreeStore,
} from '../game/weaponTree';
import type {
  ArenaBestStat,
  CareerRecord,
  CodexStore,
  CoopRunConfig,
  DimensionRegime,
  EnemyKind,
  GameStatus,
  HudSnapshot,
  MeritStore,
  PassiveId,
  PendingEvolution,
  PlayerProgressionStore,
  ProjectedPlayerLabel,
  RemotePlayerState,
  RunConfig,
  RunXpBreakdown,
  SpawnArenaId,
  UltimateVariantId,
  UpgradeChoice,
  WeaponId,
  WeaponTreeStore,
  WeaponVariantId,
} from '../game/types';
import { MeritOrbVisual } from './AstralIcons';
import {
  ChromeTiltButton,
  ChromeTiltCard,
  type ChromeCardTier,
  type ChromeCardTint,
} from './ChromeTiltCard';
import { CodexModal } from './CodexModal';
import { CoopLobbyOverlay, type CoopLobbySessionData } from './CoopLobbyOverlay';
import { DebugPanelModal, type CustomDebugRunConfig } from './DebugPanelModal';
import { LeaderboardModal } from './LeaderboardModal';
import { LevelRoadmapModal } from './LevelRoadmapModal';
import { MeritConstellationModal, type SanctuaryAvatarState } from './MeritConstellationModal';
import { SettingsModal } from './SettingsModal';
import { t as translate, useTranslation } from '../game/i18n';
import { UiIcon, WeaponIcon } from './MonolithIcons';
import { NotifyBadge, ScrollArea } from './ScrollArea';

const VARIANT_CHROME_TINT: ChromeCardTint = {
  baseBg: '#EEF2FF',
  tintA: 'rgba(99, 102, 241, 0.3)',
  tintB: 'rgba(56, 189, 248, 0.24)',
  accent: '#4338CA',
  tier: 'variant',
};

const ULTIMATE_CHROME_TINT: ChromeCardTint = {
  baseBg: '#FFFBEB',
  tintA: 'rgba(245, 158, 11, 0.36)',
  tintB: 'rgba(244, 63, 94, 0.24)',
  accent: '#B45309',
  tier: 'ultimate',
};

function getChromeTintForChoice(choice: UpgradeChoice): ChromeCardTint {
  if (choice.isAwakening) return ULTIMATE_CHROME_TINT;
  if (choice.isVariantTier) return VARIANT_CHROME_TINT;

  const rarity = choice.rarity ?? 'common';
  if (rarity === 'epic') {
    return {
      baseBg: '#F5F3FF',
      tintA: 'rgba(139, 92, 246, 0.32)',
      tintB: 'rgba(236, 72, 153, 0.22)',
      accent: '#7C3AED',
      tier: 'epic',
    };
  }
  if (rarity === 'rare') {
    return {
      baseBg: '#EFF8FF',
      tintA: 'rgba(14, 165, 233, 0.26)',
      tintB: 'rgba(99, 102, 241, 0.2)',
      accent: '#0369A1',
      tier: 'rare',
    };
  }
  // Common: refined brushed silver-chrome with subtle warm/cool architectural tint
  if (choice.category === 'passive') {
    return {
      baseBg: '#F6FBF9',
      tintA: 'rgba(16, 185, 129, 0.14)',
      tintB: 'rgba(203, 213, 225, 0.28)',
      accent: '#047857',
      tier: 'common',
    };
  }
  return {
    baseBg: '#F8F8F6',
    tintA: 'rgba(148, 163, 184, 0.22)',
    tintB: 'rgba(203, 213, 225, 0.32)',
    accent: '#3F3F46',
    tier: 'common',
  };
}

function getRarityPillMeta(
  tier: ChromeCardTier,
  lang: 'en' | 'fr'
): { label: string; className: string } {
  if (tier === 'ultimate') {
    return {
      label: lang === 'fr' ? 'ULTIME' : 'ULTIMATE',
      className: 'bg-[#FEF08A] text-[#92400E] border-[#B45309]',
    };
  }
  if (tier === 'variant') {
    return {
      label: lang === 'fr' ? 'VARIANTE' : 'VARIANT',
      className: 'bg-[#E0E7FF] text-[#3730A3] border-[#4338CA]',
    };
  }
  if (tier === 'epic') {
    return {
      label: lang === 'fr' ? 'ÉPIQUE' : 'EPIC',
      className: 'bg-[#EDE9FE] text-[#6D28D9] border-[#7C3AED]',
    };
  }
  if (tier === 'rare') {
    return {
      label: 'RARE',
      className: 'bg-[#E0F2FE] text-[#0369A1] border-[#0284C7]',
    };
  }
  return {
    label: lang === 'fr' ? 'COMMUN' : 'COMMON',
    className: 'bg-[#F4F4F5] text-[#3F3F46] border-[#A1A1AA]',
  };
}

const STARTER_COLORS: Record<WeaponId, string> = {
  lance: '#18181B',
  laser: '#3F3F46',
  orbit: '#B45309',
  familiar: '#0284C7',
  disc: '#52525B',
  arc: '#CA8A04',
  quake: '#BE123C',
  mortar: '#27272A',
  pylon: '#404040',
  scythe: '#0F766E',
  vortex: '#7C3AED',
  whip: '#DB2777',
  trail: '#EA580C',
  star_boomerang: '#0284C7',
  tesseract_mines: '#7C3AED',
  pendulum: '#B45309',
  diapason: '#0EA5E9',
  guillotine: '#E11D48',
  minkowski: '#6366F1',
};

const MOBILE_STARTER_LABELS: Record<WeaponId, string> = {
  lance: 'Lance',
  laser: 'Laser',
  orbit: 'Orbits',
  familiar: 'Sentinels',
  disc: 'Chakram',
  arc: 'Arc',
  quake: 'Pulse',
  mortar: 'Monolith',
  pylon: 'Pylon',
  scythe: 'Aegis',
  vortex: 'Vortex',
  whip: 'Lash',
  trail: 'Wake',
  star_boomerang: 'Shuriken',
  tesseract_mines: 'Mines',
  pendulum: 'Pendulum',
  diapason: 'Diapason',
  guillotine: 'Guillotine',
  minkowski: 'Mirrors',
};

function getStatTagColor(tag: string): string {
  const lower = tag.toLowerCase();
  if (lower.includes('awaken') || lower.includes('ultim') || lower.includes('éveil'))
    return 'bg-[#FEF3C7] text-[#92400E] border-[#D97706]';
  if (lower.includes('+weapon') || lower.includes('+arme'))
    return 'bg-[#18181B] text-[#FFFFFF] border-[#0E0E10]';
  if (lower.includes('dmg') || lower.includes('damage') || lower.includes('dégât'))
    return 'bg-[#FFE4E6] text-[#9F1239] border-[#E11D48]';
  if (
    lower.includes('hp') ||
    lower.includes('regen') ||
    lower.includes('pv') ||
    lower.includes('régén')
  )
    return 'bg-[#DCFCE7] text-[#166534] border-[#16A34A]';
  if (
    lower.includes('proj') ||
    lower.includes('bounce') ||
    lower.includes('chain') ||
    lower.includes('jump') ||
    lower.includes('block') ||
    lower.includes('sat') ||
    lower.includes('beam') ||
    lower.includes('radius') ||
    lower.includes('ray') ||
    lower.includes('rebond') ||
    lower.includes('saut') ||
    lower.includes('bloc') ||
    lower.includes('rayon')
  ) {
    return 'bg-[#F4F4F5] text-[#18181B] border-[#52525B]';
  }
  return 'bg-[#F4F4F5] text-[#27272A] border-[#71717A]';
}

function formatClock(sec: number): string {
  const whole = Math.max(0, Math.floor(sec));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function ArenaPreviewGlyph({
  arenaId,
  accentCss,
  locked = false,
  compact = false,
}: {
  arenaId: SpawnArenaId;
  accentCss: string;
  locked?: boolean;
  compact?: boolean;
}) {
  const w = compact ? 38 : 48;
  const h = compact ? 30 : 38;
  return (
    <div
      style={{ width: w, height: h }}
      className={`relative shrink-0 border-2 border-[#0E0E10] overflow-hidden flex items-center justify-center ${
        locked ? 'grayscale opacity-70' : ''
      }`}
    >
      <svg viewBox="0 0 48 38" className="w-full h-full block" aria-hidden="true">
        {arenaId === 'base' && (
          <>
            <rect width="48" height="38" fill="#E6E6E2" />
            <path d="M0 19H48M16 0V38M32 0V38M0 9.5H48M0 28.5H48" stroke="#0E0E10" strokeOpacity="0.16" strokeWidth="1" />
            <rect x="14" y="10" width="20" height="18" fill="#FFFFFF" stroke="#0E0E10" strokeWidth="2" />
            <rect x="20" y="15" width="8" height="8" fill={accentCss} stroke="#0E0E10" strokeWidth="1.5" />
          </>
        )}
        {arenaId === 'fog_desert' && (
          <>
            <rect width="48" height="38" fill="#E8DFD1" />
            <path d="M0 24 Q12 16 24 22 Q36 28 48 19 L48 38 L0 38 Z" fill={accentCss} fillOpacity="0.45" stroke="#0E0E10" strokeWidth="1.5" />
            <path d="M0 13 Q14 9 28 13 Q38 16 48 12" fill="none" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="2.2" />
            <path d="M4 30 Q20 26 44 31" fill="none" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="1.8" />
          </>
        )}
        {arenaId === 'columns_zone' && (
          <>
            <rect width="48" height="38" fill="#DCDCE0" />
            <path d="M0 29H48" stroke="#0E0E10" strokeOpacity="0.22" strokeWidth="1.5" />
            <rect x="5" y="10" width="8" height="22" fill="#FFFFFF" stroke="#0E0E10" strokeWidth="2" />
            <rect x="20" y="5" width="8" height="27" fill={accentCss} stroke="#0E0E10" strokeWidth="2" />
            <rect x="35" y="12" width="8" height="20" fill="#FFFFFF" stroke="#0E0E10" strokeWidth="2" />
          </>
        )}
        {arenaId === 'abyss' && (
          <>
            <rect width="48" height="38" fill="#07070D" />
            <circle cx="24" cy="19" r="13" fill={accentCss} fillOpacity="0.22" />
            <circle cx="24" cy="19" r="7" fill={accentCss} fillOpacity="0.55" />
            <path d="M24 6V32M11 19H37" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.2" />
            <rect x="20.5" y="15.5" width="7" height="7" fill="#FFFFFF" stroke="#0E0E10" strokeWidth="1.2" />
          </>
        )}
        {arenaId === 'colossal_island' && (
          <>
            <rect width="48" height="38" fill="#1E293B" />
            <path d="M4,24 Q12,10 24,13 Q36,15 43,23 Q37,33 23,32 Q9,31 4,24 Z" fill="#E5E7EB" stroke="#0E0E10" strokeWidth="2" />
            <circle cx="23" cy="21" r="5" fill={accentCss} stroke="#0E0E10" strokeWidth="1.5" />
            <ellipse cx="11" cy="10" rx="5" ry="2.6" fill="#CBD5E1" stroke="#0E0E10" strokeWidth="1.3" />
          </>
        )}
      </svg>
      {locked && (
        <span className="absolute inset-0 bg-[#0E0E10]/45 flex items-center justify-center text-[#FFFFFF]">
          <Lock size={compact ? 12 : 14} strokeWidth={2.5} />
        </span>
      )}
    </div>
  );
}

export function GameView() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const deathFlashRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<MonolithSceneRenderer | null>(null);
  const engineRef = useRef<MonolithEngine | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const [status, setStatus] = useState<GameStatus>(() =>
    hasCompletedIntro() ? 'TITLE_MENU' : 'INTRO_CURTAIN'
  );
  const statusRef = useRef<GameStatus>(status);
  const [menuExiting, setMenuExiting] = useState<boolean>(false);
  const menuExitTimerRef = useRef<number | null>(null);

  const introModeRef = useRef<'first_launch' | 'settings_replay'>('first_launch');
  const introStartMsRef = useRef<number>(0);
  const introAudioDirectorRef = useRef<IntroAudioDirector>(new IntroAudioDirector());
  const introHandoffStartedRef = useRef<boolean>(false);
  const introControlUnlockedRef = useRef<boolean>(false);
  const hudWrapperRef = useRef<HTMLDivElement | null>(null);
  const lastHasMovedRef = useRef<boolean>(false);
  const [activeGuidedRun, setActiveGuidedRun] = useState<boolean>(false);
  const [guidedControlStartMs, setGuidedControlStartMs] = useState<number>(0);
  const [showMoveHint, setShowMoveHint] = useState<boolean>(false);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(false);

  const [progression, setProgression] = useState<PlayerProgressionStore>(() =>
    loadProgressionStore()
  );
  const progressionRef = useRef<PlayerProgressionStore>(progression);
  progressionRef.current = progression;

  const [initialAutoSeed] = useState<string>(() => generateDimensionWord());
  const [dimensionInput, setDimensionInput] = useState<string>(initialAutoSeed);
  const [isCustomSeed, setIsCustomSeed] = useState<boolean>(false);
  const isCustomSeedRef = useRef<boolean>(false);
  isCustomSeedRef.current = isCustomSeed;
  const seedConsumedRef = useRef<boolean>(false);
  const [copiedRunSeed, setCopiedRunSeed] = useState<boolean>(false);
  const [regimeOverride, setRegimeOverride] = useState<DimensionRegime>('auto');
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>('lance');
  const [activeConfig, setActiveConfig] = useState<RunConfig>(() => {
    const p = loadProgressionStore();
    return buildRunConfig(initialAutoSeed, 'lance', 'auto', undefined, {
      arenaId: p.selectedArena,
      tesseractColorId: p.selectedTesseractColor,
      tesseractMaterialId: p.selectedTesseractMaterial,
      energyColorId: p.selectedEnergyColor,
      enchantEnabled: p.enchantEnabled,
      enchantColorId: p.selectedEnchantColor,
    });
  });

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [choices, setChoices] = useState<UpgradeChoice[]>([]);
  const [pendingEvolution, setPendingEvolution] = useState<PendingEvolution | null>(null);
  const pendingEvolutionRef = useRef<PendingEvolution | null>(null);
  const [rerollsLeft, setRerollsLeft] = useState<number>(2);
  const rerollsRef = useRef<number>(2);

  const { t, lang } = useTranslation();
  const [muted, setMuted] = useState<boolean>(() => gameAudio.isMuted());
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [settingsOpenCredits, setSettingsOpenCredits] = useState<boolean>(false);
  const [screenShakeEnabled, setScreenShakeEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('magic_geometry_screenshake') !== 'false';
    }
    return true;
  });
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQualityPreset>(() =>
    loadSavedGraphicsQuality()
  );
  const graphicsQualityRef = useRef<GraphicsQualityPreset>(graphicsQuality);
  graphicsQualityRef.current = graphicsQuality;
  const userQualityCeilingRef = useRef<GraphicsQualityPreset>(graphicsQuality);
  const [autoDowngradeEnabled, setAutoDowngradeEnabled] = useState<boolean>(() =>
    loadAutoDowngradeEnabled()
  );
  const autoDowngradeRef = useRef<boolean>(autoDowngradeEnabled);
  autoDowngradeRef.current = autoDowngradeEnabled;

  // Ctrl+Alt+S Debug Sandbox state
  const [debugPanelOpen, setDebugPanelOpen] = useState<boolean>(false);
  const debugPanelOpenRef = useRef<boolean>(false);
  debugPanelOpenRef.current = debugPanelOpen;
  const [debugSandbox, setDebugSandbox] = useState<boolean>(() => isDebugSandboxActive());
  const debugSandboxRef = useRef<boolean>(debugSandbox);
  debugSandboxRef.current = debugSandbox;
  const [gameSpeed, setGameSpeed] = useState<number>(1);
  const gameSpeedRef = useRef<number>(1);
  gameSpeedRef.current = gameSpeed;
  const [godMode, setGodMode] = useState<boolean>(false);
  const godModeRef = useRef<boolean>(false);
  godModeRef.current = godMode;
  const [queuedCardPicks, setQueuedCardPicks] = useState<number>(0);
  const queuedCardPicksRef = useRef<number>(0);
  const [queuedCardTotal, setQueuedCardTotal] = useState<number>(0);

  const [codexOpen, setCodexOpen] = useState<boolean>(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState<boolean>(false);
  const [leaderboardInitialTab, setLeaderboardInitialTab] = useState<'global' | 'v2_relay'>('global');
  const [customOpen, setCustomOpen] = useState<boolean>(false);
  const [customTab, setCustomTab] = useState<'arena' | 'tesseract'>('arena');
  const [forgePeek3D, setForgePeek3D] = useState<boolean>(false);
  const [roadmapOpen, setRoadmapOpen] = useState<boolean>(false);
  const [mobileDimOpen, setMobileDimOpen] = useState<boolean>(false);
  const [runXpBreakdown, setRunXpBreakdown] = useState<RunXpBreakdown | null>(null);
  const [devToast, setDevToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const cloudUserRef = useRef<User | null>(null);
  cloudUserRef.current = cloudUser;
  const effectiveCloudUser = debugSandbox ? null : cloudUser;
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const activeCoopRef = useRef<{ roomCode: string; isHost: boolean; seed: number } | null>(null);
  const [lastCoopRoom, setLastCoopRoom] = useState<{ roomCode: string; isHost: boolean; seed: number } | null>(null);
  const [autoRejoinRoomCode, setAutoRejoinRoomCode] = useState<string | null>(null);
  const [lastCoopSeed, setLastCoopSeed] = useState<number | null>(null);
  const [coopAfkWarnSec, setCoopAfkWarnSec] = useState<number | null>(null);
  const lastCoopInputMsRef = useRef<number>(Date.now());

  // 3D Playable Waiting Lobby State
  const [coopLobbySession, setCoopLobbySession] = useState<CoopLobbySessionData | null>(null);
  const [coopLobbyRemotes, setCoopLobbyRemotes] = useState<RemotePlayerState[]>([]);
  const [coopLobbyTwStatus, setCoopLobbyTwStatus] = useState<TurboWarpStatus>('offline');
  const [coopLobbyReady, setCoopLobbyReady] = useState<boolean>(false);
  const coopLobbyReadyRef = useRef<boolean>(false);
  coopLobbyReadyRef.current = coopLobbyReady;
  const [coopLaunchCountdown, setCoopLaunchCountdown] = useState<number | null>(null);
  const [coopLobbyProjectedLabels, setCoopLobbyProjectedLabels] = useState<ProjectedPlayerLabel[]>([]);
  const coopLobbyTwRef = useRef<CoopTurboWarpSession | null>(null);
  const coopLobbyAvatarRef = useRef({
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    heading: 0,
    moveAmt: 0,
    lastSentMs: 0,
  });
  const coopLobbyLabelsScratchRef = useRef<ProjectedPlayerLabel[]>([]);
  const coopLobbyJoystickRef = useRef<{ dx: number; dy: number; active: boolean }>({
    dx: 0,
    dy: 0,
    active: false,
  });
  const coopLobbyKeysRef = useRef<Set<string>>(new Set());
  const coopLaunchTimerRef = useRef<number | null>(null);

  const [carouselArenaIdx, setCarouselArenaIdx] = useState<number>(() => {
    const idx = SPAWN_ARENAS.findIndex((a) => a.id === progression.selectedArena);
    return idx >= 0 ? idx : 0;
  });

  useEffect(() => {
    const idx = SPAWN_ARENAS.findIndex((a) => a.id === progression.selectedArena);
    if (idx >= 0) setCarouselArenaIdx(idx);
  }, [progression.selectedArena]);

  const coopLabelsScratchRef = useRef<ProjectedPlayerLabel[]>(
    Array.from({ length: 9 }, (_, slot) => ({
      slot,
      pseudo: '',
      screenX: 0,
      screenY: 0,
      visible: false,
      status: 'alive',
      ghostRemainSec: 0,
      hpPct: 100,
      tetherPct: 0,
      energyCss: '#06B6D4',
      isLocal: false,
    }))
  );
  const coopLabelElsRef = useRef<(HTMLDivElement | null)[]>([]);
  const bossArrowElsRef = useRef<(HTMLDivElement | null)[]>([]);

  const cleanupActiveCoop = useCallback((leaveRoom = true) => {
    engineRef.current?.disposeCoopSession();
    if (coopLobbyTwRef.current) {
      try {
        coopLobbyTwRef.current.disconnect();
      } catch {}
      coopLobbyTwRef.current = null;
    }
    if (coopLaunchTimerRef.current !== null) {
      window.clearInterval(coopLaunchTimerRef.current);
      coopLaunchTimerRef.current = null;
    }
    setCoopLaunchCountdown(null);
    setCoopAfkWarnSec(null);
    if (leaveRoom) {
      const activeCoop = activeCoopRef.current;
      if (activeCoop) {
        activeCoopRef.current = null;
        const u = cloudUserRef.current;
        if (u) {
          void leaveV2Room({
            user: u,
            roomCode: activeCoop.roomCode,
            isHost: activeCoop.isHost,
          }).catch(() => {});
        }
      }
      setLastCoopRoom(null);
    }
    for (let i = 0; i < coopLabelElsRef.current.length; i++) {
      const el = coopLabelElsRef.current[i];
      if (el) el.style.display = 'none';
    }
  }, []);

  const showTimedToast = useCallback((msg: string, ms = 2600) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setDevToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setDevToast(null);
      toastTimerRef.current = null;
    }, ms);
  }, []);

  const enterDebugSandbox = useCallback(() => {
    const newlyActivated = activateDebugSandbox();
    if (newlyActivated || !debugSandboxRef.current) {
      debugSandboxRef.current = true;
      setDebugSandbox(true);
      turboWarpRelay.disconnect();
      showTimedToast(
        'Debug activé · Compte déconnecté & anonymisé (F5 pour rejouer normalement)',
        4200
      );
    }
  }, [showTimedToast]);

  const applyLiveGraphicsQuality = useCallback(
    (preset: GraphicsQualityPreset, persistUserChoice: boolean) => {
      graphicsQualityRef.current = preset;
      setGraphicsQuality(preset);
      if (persistUserChoice) {
        userQualityCeilingRef.current = preset;
        saveGraphicsQuality(preset);
        rendererRef.current?.setDynamicResolutionScale(1.0);
      }
      rendererRef.current?.setGraphicsQuality(preset);
      if (engineRef.current) {
        engineRef.current.shardBudgetScale = GRAPHICS_QUALITY_CONFIGS[preset].engineShardScale;
      }
    },
    []
  );

  const handleChangeGraphicsQuality = useCallback(
    (preset: GraphicsQualityPreset) => {
      applyLiveGraphicsQuality(preset, true);
    },
    [applyLiveGraphicsQuality]
  );

  const handleToggleAutoDowngrade = useCallback((enabled: boolean) => {
    autoDowngradeRef.current = enabled;
    setAutoDowngradeEnabled(enabled);
    saveAutoDowngradeEnabled(enabled);
    if (!enabled) {
      rendererRef.current?.setDynamicResolutionScale(1.0);
    }
  }, []);

  const constellationReturnRef = useRef<'TITLE_MENU' | 'GAME_OVER'>('TITLE_MENU');
  const [career, setCareer] = useState<CareerRecord>(() => loadCareer());
  const careerRef = useRef<CareerRecord>(career);
  careerRef.current = career;
  const [codex, setCodex] = useState<CodexStore>(() => loadCodex());
  const codexRef = useRef<CodexStore>(codex);
  codexRef.current = codex;
  const [merits, setMerits] = useState<MeritStore>(() => loadMeritStore());
  const meritsRef = useRef<MeritStore>(merits);
  meritsRef.current = merits;
  const [weaponTree, setWeaponTree] = useState<WeaponTreeStore>(() => loadWeaponTreeStore());
  const weaponTreeRef = useRef<WeaponTreeStore>(weaponTree);
  weaponTreeRef.current = weaponTree;
  const handleChangeWeaponTree = useCallback((next: WeaponTreeStore) => {
    setWeaponTree(saveWeaponTreeStore(next));
  }, []);
  const handleClaimCodexEnemyReward = useCallback(
    (kind: EnemyKind) => {
      const { codex: nextCodex, newlyClaimed } = claimCodexEnemyReward(codexRef.current, kind);
      if (!newlyClaimed) return;
      codexRef.current = nextCodex;
      setCodex(nextCodex);
      const isBoss = kind.startsWith('boss_');
      const bonusXp = isBoss ? 240 : 75;
      const bonusKills = isBoss ? 30 : 12;
      setProgression((prev) => awardCodexBonusXp(prev, bonusXp));
      setMerits((prev) => addKillsToMeritBank(prev, bonusKills));
      gameAudio.playUiSelect();
      showTimedToast(
        lang === 'fr'
          ? `Codex débloqué · +${bonusXp} XP & +${bonusKills} kills !`
          : `Codex unlocked · +${bonusXp} XP & +${bonusKills} kills!`,
        2400
      );
    },
    [lang, showTimedToast]
  );
  const runKillsBankedRef = useRef<boolean>(false);
  const runXpAwardedRef = useRef<boolean>(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      cloudUserRef.current = user;
      if (isDebugSandboxActive()) return;
      if (user) {
        turboWarpRelay.connect(user.displayName || user.email?.split('@')[0] || 'Geometer');
        void hydrateFromCloudOnLogin({
          user,
          localProgression: progressionRef.current,
          localCareer: careerRef.current,
        })
          .then(({ progression: mergedProg, career: mergedCareer }) => {
            if (isDebugSandboxActive()) return;
            setProgression(mergedProg);
            setCareer(mergedCareer);
          })
          .catch(() => {
            // Handled via handleFirestoreError / non-blocking offline retry
          });
      } else {
        resetCloudSyncSessionState();
        turboWarpRelay.connect('Geometer');
      }
    });
    return () => {
      unsubAuth();
      turboWarpRelay.disconnect();
    };
  }, []);

  useEffect(() => {
    const flushCloudSync = (bypassCooldown: boolean) => {
      if (isDebugSandboxActive()) return;
      const u = cloudUserRef.current;
      if (!u) return;
      void syncProfileAndLeaderboard({
        user: u,
        progression: progressionRef.current,
        career: careerRef.current,
        arenaId: progressionRef.current.selectedArena,
        bypassCooldown,
      }).catch(() => {});
    };

    const intervalId = window.setInterval(() => {
      flushCloudSync(true);
    }, 5 * 60 * 1000);

    const onPageHide = () => {
      flushCloudSync(true);
      const activeCoop = activeCoopRef.current;
      const u = cloudUserRef.current;
      if (activeCoop && u) {
        void leaveV2Room({
          user: u,
          roomCode: activeCoop.roomCode,
          isHost: activeCoop.isHost,
        }).catch(() => {});
      }
    };

    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  const handleSignInGoogle = useCallback(async () => {
    if (isDebugSandboxActive()) {
      showTimedToast('Rechargez la page (F5) pour quitter le mode Debug et vous reconnecter.', 3000);
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGooglePopup();
      showTimedToast(translate('googleSyncedToast'), 2400);
    } catch (err) {
      const parsed = parseFirebaseAuthError(err, lang);
      setAuthError(parsed.message);
    } finally {
      setAuthBusy(false);
    }
  }, [lang, showTimedToast]);

  const handleSignOutGoogle = useCallback(async () => {
    setAuthError(null);
    resetCloudSyncSessionState();
    try {
      await signOutGoogle();
    } catch {
      // Ignore sign out errors
    }
  }, []);

  const handleSyncCloudNow = useCallback(async () => {
    if (isDebugSandboxActive()) {
      showTimedToast('Synchronisation désactivée en mode Debug (F5 pour rejouer normalement).', 2800);
      return;
    }
    const user = cloudUserRef.current;
    if (!user) return;
    try {
      const res = await syncProfileAndLeaderboard({
        user,
        progression: progressionRef.current,
        career: careerRef.current,
        arenaId: progressionRef.current.selectedArena,
      });
      if (res.synced) {
        setAuthError(null);
        showTimedToast(translate('googleSyncedToast'), 2200);
      } else if (res.reason === 'cooldown') {
        showTimedToast(
          lang === 'fr'
            ? `Anti-spam actif · Patientez ${res.cooldownRemainingSec}s`
            : `Quota guard · Wait ${res.cooldownRemainingSec}s`,
          2000
        );
      } else if (res.reason === 'unchanged') {
        setAuthError(null);
        showTimedToast(
          lang === 'fr' ? 'Profil déjà à jour sur le Cloud' : 'Cloud profile already up to date',
          1800
        );
      }
    } catch (err) {
      setAuthError(formatFirestoreErrorForUser(err, lang));
    }
  }, [showTimedToast, lang]);

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      setIsTouchDevice(window.matchMedia('(pointer: coarse)').matches);
    }
  }, []);

  useEffect(() => {
    if (!activeGuidedRun || guidedControlStartMs <= 0 || hud?.hasMoved) {
      setShowMoveHint(false);
      return;
    }
    const elapsedSinceControl = performance.now() - guidedControlStartMs;
    const remaining = Math.max(0, 4000 - elapsedSinceControl);
    const timer = window.setTimeout(() => {
      if (engineRef.current && !engineRef.current.hasPlayerMoved) {
        setShowMoveHint(true);
      }
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [activeGuidedRun, guidedControlStartMs, hud?.hasMoved]);

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.screenShakeEnabled = screenShakeEnabled;
    }
  }, [screenShakeEnabled]);

  const handleResetAccount = useCallback(() => {
    cleanupActiveCoop();
    clearAllAccountDataStorage();
    activePointerIdRef.current = null;
    engineRef.current?.clearKeys();
    engineRef.current?.endPointer();
    engineRef.current = null;
    setHud(null);
    setChoices([]);
    setPendingEvolution(null);
    pendingEvolutionRef.current = null;
    setActiveGuidedRun(false);
    setGuidedControlStartMs(0);
    setShowMoveHint(false);
    lastHasMovedRef.current = false;
    introHandoffStartedRef.current = false;
    introControlUnlockedRef.current = false;
    introAudioDirectorRef.current.reset();

    const freshProg = loadProgressionStore();
    setProgression(freshProg);
    setCareer(loadCareer());
    setCodex(loadCodex());
    setMerits(loadMeritStore());
    setWeaponTree(loadWeaponTreeStore());
    setScreenShakeEnabled(true);
    const freshSeed = generateDimensionWord();
    setDimensionInput(freshSeed);
    setIsCustomSeed(false);
    seedConsumedRef.current = false;
    setCopiedRunSeed(false);
    setSelectedWeapon('lance');
    if (rendererRef.current) {
      rendererRef.current.screenShakeEnabled = true;
    }
    setActiveConfig(
      buildRunConfig(freshSeed, 'lance', 'auto', undefined, {
        arenaId: freshProg.selectedArena,
        tesseractColorId: freshProg.selectedTesseractColor,
        tesseractMaterialId: freshProg.selectedTesseractMaterial,
        energyColorId: freshProg.selectedEnergyColor,
        enchantEnabled: freshProg.enchantEnabled,
        enchantColorId: freshProg.selectedEnchantColor,
      })
    );
    setSettingsOpen(false);
    setCustomOpen(false);
    setCodexOpen(false);
    setRoadmapOpen(false);
    setMenuExiting(false);
    if (deathFlashRef.current) deathFlashRef.current.style.opacity = '0';
    statusRef.current = 'INTRO_CURTAIN';
    setStatus('INTRO_CURTAIN');
    gameAudio.playUiModal(false);
  }, [cleanupActiveCoop]);

  const meritBonuses = useMemo(
    () => computeMeritBonuses(merits, progression.level),
    [merits, progression.level]
  );
  const levelProgress = useMemo(
    () => computeLevelProgress(progression.totalXp),
    [progression.totalXp]
  );
  const unseenInfo = useMemo(
    () => computeUnseenUnlockInfo(progression, codex),
    [progression, codex]
  );

  const acknowledgeUnlockKeys = useCallback((keys: string[]) => {
    if (keys.length === 0) return;
    setProgression((prev) => markUnlockKeysSeen(prev, keys));
  }, []);

  const previewConfig = useMemo(
    () =>
      buildRunConfig(dimensionInput, selectedWeapon, regimeOverride, meritBonuses, {
        arenaId: progression.selectedArena,
        tesseractColorId: progression.selectedTesseractColor,
        tesseractMaterialId: progression.selectedTesseractMaterial,
        energyColorId: progression.selectedEnergyColor,
        enchantEnabled: progression.enchantEnabled,
        enchantColorId: progression.selectedEnchantColor,
      }),
    [
      dimensionInput,
      selectedWeapon,
      regimeOverride,
      meritBonuses,
      progression.selectedArena,
      progression.selectedTesseractColor,
      progression.selectedTesseractMaterial,
      progression.selectedEnergyColor,
      progression.enchantEnabled,
      progression.selectedEnchantColor,
    ]
  );

  const previewBiomeRef = useRef(previewConfig.biome);
  previewBiomeRef.current = previewConfig.biome;
  const previewArenaSeedRef = useRef(hashDimensionWord(previewConfig.dimensionWord));
  previewArenaSeedRef.current = hashDimensionWord(previewConfig.dimensionWord);
  const previewPlayerScaleRef = useRef(meritBonuses.playerScale);
  previewPlayerScaleRef.current = meritBonuses.playerScale;

  const activeConstellationSkillRef = useRef<string | null>(null);
  const activeConstellationWeaponRef = useRef<WeaponId | null>(null);
  const sanctuaryAvatarRef = useRef<SanctuaryAvatarState>({
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    heading: 0,
    moveAmt: 0,
  });

  const constellationNodesRef = useRef<
    Array<{
      worldX: number;
      worldZ: number;
      powerUnits: number;
      isActive?: boolean;
      isUnlocked?: boolean;
    }>
  >([]);
  constellationNodesRef.current = useMemo(
    () =>
      MERIT_SKILL_ORDER.map((id) => ({
        worldX: MERIT_SKILLS[id].worldX,
        worldZ: MERIT_SKILLS[id].worldZ,
        powerUnits: getSkillPowerUnits(merits.sockets[id]),
        isActive: activeConstellationSkillRef.current === id,
        isUnlocked: isConstellationSkillUnlocked(id, progression.level),
      })),
    [merits.sockets, progression.level]
  );

  const updateProgression = useCallback((patch: Partial<PlayerProgressionStore>) => {
    setProgression((prev) => saveProgressionStore({ ...prev, ...patch }));
  }, []);

  const setStatusSynced = useCallback((next: GameStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const openConstellation = useCallback(
    (returnTo: 'TITLE_MENU' | 'GAME_OVER') => {
      gameAudio.playUiModal(true);
      constellationReturnRef.current = returnTo;
      setCustomOpen(false);
      setRoadmapOpen(false);
      setForgePeek3D(false);
      setMobileDimOpen(false);
      setStatusSynced('CONSTELLATION');
    },
    [setStatusSynced]
  );

  const closeConstellation = useCallback(() => {
    gameAudio.playUiModal(false);
    setStatusSynced(constellationReturnRef.current);
  }, [setStatusSynced]);

  const bankActiveRunKills = useCallback((engine: MonolithEngine | null) => {
    if (isDebugSandboxActive()) return;
    if (!engine || runKillsBankedRef.current || engine.kills <= 0) return;
    runKillsBankedRef.current = true;
    const runKills = engine.kills;
    setMerits((prev) => addKillsToMeritBank(prev, runKills));
  }, []);

  const recordRunCompletion = useCallback(
    (engine: MonolithEngine) => {
      if (isDebugSandboxActive()) {
        setRunXpBreakdown(null);
        return;
      }
      bankActiveRunKills(engine);
      const snap = engine.getHudSnapshot();

      let nextProg = progressionRef.current;
      if (!runXpAwardedRef.current) {
        runXpAwardedRef.current = true;
        const { nextStore, breakdown } = awardRunXp(progressionRef.current, {
          kills: snap.kills,
          elapsedSec: snap.elapsedSec,
          bossesDefeated: snap.bossesDefeated,
          inRunLevel: snap.level,
          difficultyStars: engine.config.dimension.difficultyStars,
          arenaId: engine.config.arenaId,
        });
        nextProg = nextStore;
        setProgression(nextStore);
        setRunXpBreakdown(breakdown);
      }

      const prevCareer = careerRef.current;
      const arenaId = engine.config.arenaId;
      const prevArena = prevCareer.arenaBest?.[arenaId];
      const nextArenaBest: Partial<Record<SpawnArenaId, ArenaBestStat>> = {
        ...(prevCareer.arenaBest ?? {}),
        [arenaId]: {
          bestKills: Math.max(prevArena?.bestKills ?? 0, snap.kills),
          bestTimeSec: Math.max(prevArena?.bestTimeSec ?? 0, Math.floor(snap.elapsedSec)),
          bestBosses: Math.max(prevArena?.bestBosses ?? 0, snap.bossesDefeated),
          bestLevel: Math.max(1, Math.max(prevArena?.bestLevel ?? 1, snap.level)),
        },
      };
      const updatedCareer: CareerRecord = {
        bestTimeSec: Math.max(prevCareer.bestTimeSec, Math.floor(snap.elapsedSec)),
        bestKills: Math.max(prevCareer.bestKills, snap.kills),
        bestLevel: Math.max(prevCareer.bestLevel, snap.level),
        bestBosses: Math.max(prevCareer.bestBosses, snap.bossesDefeated),
        totalRuns: prevCareer.totalRuns + 1,
        totalKills: Math.max(prevCareer.bestKills, prevCareer.totalKills ?? 0) + snap.kills,
        totalPlayTimeSec:
          Math.max(prevCareer.bestTimeSec, prevCareer.totalPlayTimeSec ?? 0) +
          Math.floor(snap.elapsedSec),
        totalBosses: Math.max(prevCareer.bestBosses, prevCareer.totalBosses ?? 0) + snap.bossesDefeated,
        arenaBest: nextArenaBest,
      };
      saveCareer(updatedCareer);
      careerRef.current = updatedCareer;
      setCareer(updatedCareer);

      // Broadcast run pulse over TurboWarp WebSocket (0 Firestore cost)
      const activeUser = cloudUserRef.current;
      turboWarpRelay.publishRunPulse({
        uid: activeUser?.uid ?? `anon_${updatedCareer.totalRuns}`,
        tag: activeUser?.displayName || activeUser?.email?.split('@')[0] || 'Geometer',
        level: nextProg.level,
        kills: snap.kills,
        durationSec: snap.elapsedSec,
        arenaId,
      });

      // Sync once at GAME_OVER to Firestore when linked to a Google account (strict quota conservation)
      if (activeUser) {
        void syncProfileAndLeaderboard({
          user: activeUser,
          progression: nextProg,
          career: updatedCareer,
          arenaId,
          bypassCooldown: true,
        }).catch(() => {
          // Non-blocking fallback
        });
      }

      const awakened = snap.weapons.filter((w) => w.isAwakened).map((w) => w.id);
      const activeSynIds = snap.synergies.filter((s) => s.active).map((s) => s.id);
      setCodex((prev) =>
        mergeCodexDiscovery(
          prev,
          snap.encounteredEnemies,
          awakened,
          activeSynIds,
          engine.config.dimensionWord
        )
      );
    },
    [bankActiveRunKills]
  );

  const startIntroCinematic = useCallback(
    (mode: 'first_launch' | 'settings_replay') => {
      bankActiveRunKills(engineRef.current);
      cleanupActiveCoop();
      gameAudio.unlock();
      if (menuExitTimerRef.current !== null) {
        window.clearTimeout(menuExitTimerRef.current);
        menuExitTimerRef.current = null;
      }
      activePointerIdRef.current = null;
      engineRef.current?.clearKeys();
      engineRef.current?.endPointer();
      engineRef.current = null;
      setHud(null);
      setChoices([]);
      setPendingEvolution(null);
      pendingEvolutionRef.current = null;
      setSettingsOpen(false);
      setCustomOpen(false);
      setCodexOpen(false);
      setRoadmapOpen(false);
      setMobileDimOpen(false);
      setMenuExiting(false);
      setActiveGuidedRun(false);
      setGuidedControlStartMs(0);
      setShowMoveHint(false);
      lastHasMovedRef.current = false;

      introModeRef.current = mode;
      introHandoffStartedRef.current = false;
      introControlUnlockedRef.current = false;
      introAudioDirectorRef.current.reset();
      introStartMsRef.current = performance.now();
      if (deathFlashRef.current) deathFlashRef.current.style.opacity = '0';
      setStatusSynced('INTRO_CINEMATIC');
    },
    [bankActiveRunKills, cleanupActiveCoop, setStatusSynced]
  );

  const startRun = useCallback(
    (
      wordOverride?: string,
      weaponOverride?: WeaponId,
      nextRegime?: DimensionRegime,
      coopOverride?: { coop: CoopRunConfig; arenaId?: SpawnArenaId; word?: string }
    ) => {
      bankActiveRunKills(engineRef.current);
      // Only leave an old Firestore Co-op room if starting a Solo run or switching to a different room
      const switchingAwayFromRoom =
        !coopOverride?.coop ||
        (activeCoopRef.current !== null &&
          activeCoopRef.current.roomCode !== coopOverride.coop.roomCode);
      cleanupActiveCoop(switchingAwayFromRoom);
      gameAudio.unlock();
      const prog = progressionRef.current;
      const explicitWord = (coopOverride?.word ?? wordOverride ?? '').trim().toUpperCase();
      const inputWord = dimensionInput.trim().toUpperCase();
      const chosenWord =
        explicitWord ||
        (isCustomSeedRef.current && inputWord ? inputWord : '') ||
        (!seedConsumedRef.current && inputWord ? inputWord : '') ||
        generateDimensionWord();
      seedConsumedRef.current = true;
      setIsCustomSeed(false);
      setCopiedRunSeed(false);
      const candidateWeapon = weaponOverride ?? selectedWeapon;
      const chosenWeapon = isStarterWeaponUnlocked(candidateWeapon, prog.level)
        ? candidateWeapon
        : 'lance';
      const chosenRegime = nextRegime ?? regimeOverride;
      const cfg: RunConfig = {
        ...buildRunConfig(chosenWord, chosenWeapon, chosenRegime, meritBonuses, {
          arenaId: coopOverride?.arenaId ?? prog.selectedArena,
          tesseractColorId: prog.selectedTesseractColor,
          tesseractMaterialId: prog.selectedTesseractMaterial,
          energyColorId: prog.selectedEnergyColor,
          enchantEnabled: prog.enchantEnabled,
          enchantColorId: prog.selectedEnchantColor,
        }),
        weaponTree: weaponTreeRef.current,
        coop: coopOverride?.coop,
      };
      if (coopOverride?.coop) {
        const roomCtx = {
          roomCode: coopOverride.coop.roomCode,
          isHost: coopOverride.coop.isHost,
          seed: coopOverride.coop.seed,
        };
        activeCoopRef.current = roomCtx;
        setLastCoopRoom(roomCtx);
        setLastCoopSeed(coopOverride.coop.seed);
        setAutoRejoinRoomCode(null);
        setLeaderboardOpen(false);
      } else {
        setLastCoopRoom(null);
        setLastCoopSeed(null);
      }

      setDimensionInput(cfg.dimensionWord);
      setActiveConfig(cfg);
      setCustomOpen(false);
      setRoadmapOpen(false);
      setForgePeek3D(false);
      setMobileDimOpen(false);
      setRunXpBreakdown(null);
      setPendingEvolution(null);
      pendingEvolutionRef.current = null;
      setActiveGuidedRun(false);
      setGuidedControlStartMs(0);
      setShowMoveHint(false);
      lastHasMovedRef.current = false;
      queuedCardPicksRef.current = 0;
      setQueuedCardPicks(0);
      setQueuedCardTotal(0);
      gameSpeedRef.current = 1;
      setGameSpeed(1);
      godModeRef.current = false;
      setGodMode(false);

      const fromTitleMenu = statusRef.current === 'TITLE_MENU';
      if (menuExitTimerRef.current !== null) {
        window.clearTimeout(menuExitTimerRef.current);
        menuExitTimerRef.current = null;
      }

      const engine = new MonolithEngine(cfg);
      engine.shardBudgetScale =
        GRAPHICS_QUALITY_CONFIGS[graphicsQualityRef.current].engineShardScale;
      engineRef.current = engine;
      runKillsBankedRef.current = false;
      runXpAwardedRef.current = false;
      const totalRerolls = 2 + meritBonuses.extraRerolls;
      rerollsRef.current = totalRerolls;
      setRerollsLeft(totalRerolls);
      setChoices([]);
      if (deathFlashRef.current) deathFlashRef.current.style.opacity = '0';
      if (hudWrapperRef.current) hudWrapperRef.current.style.opacity = '1';
      setHud(engine.getHudSnapshot());
      setCodex((prev) => mergeCodexDiscovery(prev, ['tetra_dart'], [], [], cfg.dimensionWord));

      rendererRef.current?.beginSeamlessGameTransition();
      if (fromTitleMenu) {
        setMenuExiting(true);
        menuExitTimerRef.current = window.setTimeout(() => {
          setMenuExiting(false);
          menuExitTimerRef.current = null;
        }, 440);
      } else {
        setMenuExiting(false);
      }
      setStatusSynced('PLAYING');
      gameAudio.playUiSelect();
    },
    [
      bankActiveRunKills,
      cleanupActiveCoop,
      dimensionInput,
      meritBonuses,
      regimeOverride,
      selectedWeapon,
      setStatusSynced,
    ]
  );

  const startCoopCountdownAndLaunch = useCallback(
    (room: CoopLobbySessionData['room'], mySlot: number, seed?: number, arenaId?: SpawnArenaId) => {
      const effectiveSeed = seed ?? room.seed;
      const effectiveArena = arenaId ?? room.arenaId;
      setCoopLaunchCountdown(3);
      gameAudio.playUiClick();

      let cd = 3;
      if (coopLaunchTimerRef.current !== null) {
        window.clearInterval(coopLaunchTimerRef.current);
      }
      coopLaunchTimerRef.current = window.setInterval(() => {
        cd -= 1;
        if (cd > 0) {
          setCoopLaunchCountdown(cd);
          gameAudio.playUiSelect();
        } else {
          if (coopLaunchTimerRef.current !== null) {
            window.clearInterval(coopLaunchTimerRef.current);
            coopLaunchTimerRef.current = null;
          }
          setCoopLaunchCountdown(null);
          if (coopLobbyTwRef.current) {
            try {
              coopLobbyTwRef.current.disconnect();
            } catch {}
            coopLobbyTwRef.current = null;
          }
          setCoopLobbySession(null);
          const isHost = Boolean(effectiveCloudUser && room.hostUid === effectiveCloudUser.uid);
          const coopConfig: CoopRunConfig = {
            roomCode: room.roomId,
            isHost,
            seed: effectiveSeed,
            slot: mySlot,
            pseudo: effectiveCloudUser?.displayName || `Voyageur-${mySlot}`,
            twChannelId: room.roomId,
            initialPlayerCount: room.playerCount,
            members: [],
          };
          startRun(room.dimensionWord || 'COOP', selectedWeapon, 'auto', {
            coop: coopConfig,
            arenaId: effectiveArena,
            word: room.dimensionWord || 'COOP',
          });
        }
      }, 1000);
    },
    [effectiveCloudUser, selectedWeapon, startRun]
  );

  const enterCoopLobby = useCallback(
    (session: CoopLobbySessionData) => {
      cleanupActiveCoop(false);
      if (coopLaunchTimerRef.current !== null) {
        window.clearInterval(coopLaunchTimerRef.current);
        coopLaunchTimerRef.current = null;
      }
      setCoopLaunchCountdown(null);
      setCoopLobbyReady(false);
      coopLobbyReadyRef.current = false;
      setCoopLobbyRemotes([]);
      coopLobbyAvatarRef.current = {
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        heading: 0,
        moveAmt: 0,
        lastSentMs: 0,
      };

      const roomCtx = {
        roomCode: session.room.roomId,
        isHost: Boolean(effectiveCloudUser && session.room.hostUid === effectiveCloudUser.uid),
        seed: session.room.seed,
      };
      activeCoopRef.current = roomCtx;
      setLastCoopRoom(roomCtx);
      setLastCoopSeed(session.room.seed);
      setCoopLobbySession(session);
      setStatusSynced('COOP_LOBBY');

      const tw = new CoopTurboWarpSession({
        roomCode: session.room.roomId,
        twChannelId: session.room.roomId,
        localSlot: session.mySlot,
        userTag: effectiveCloudUser?.displayName || `Voyageur-${session.mySlot}`,
      });
      tw.connect();
      tw.setCallbacks({
        onStatusChange: (st) => setCoopLobbyTwStatus(st),
        onLobbyPeerUpdate: (peers) => setCoopLobbyRemotes([...peers]),
        onLobbyEmote: (_slot, _emoteId) => {
          gameAudio.playUiSelect();
        },
        onHostSignal: (sig) => {
          if (sig.runState === 'in_game') {
            startCoopCountdownAndLaunch(session.room, session.mySlot, sig.seed, sig.arenaId);
          } else if (sig.seed && sig.arenaId) {
            setCoopLobbySession((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                room: {
                  ...prev.room,
                  seed: sig.seed,
                  arenaId: sig.arenaId,
                },
              };
            });
          }
        },
      });
      coopLobbyTwRef.current = tw;

      if (roomCtx.isHost) {
        tw.sendHostSignal({
          runState: 'lobby',
          seed: session.room.seed,
          arenaId: session.room.arenaId,
          elapsedSec: 0,
        });
      }
    },
    [cleanupActiveCoop, effectiveCloudUser, setStatusSynced, startCoopCountdownAndLaunch]
  );

  const handleToggleCoopLobbyReady = useCallback(() => {
    if (!coopLobbySession) return;
    const next = !coopLobbyReadyRef.current;
    coopLobbyReadyRef.current = next;
    setCoopLobbyReady(next);
    gameAudio.playUiSelect();
    const prog = progressionRef.current;
    const av = coopLobbyAvatarRef.current;
    coopLobbyTwRef.current?.sendLobbyMovement({
      slot: coopLobbySession.mySlot,
      pseudo: effectiveCloudUser?.displayName || `Voyageur-${coopLobbySession.mySlot}`,
      x: av.x,
      z: av.z,
      vx: av.vx,
      vz: av.vz,
      heading: av.heading,
      accountLevel: prog.level,
      ready: next,
      tesseractColorId: prog.selectedTesseractColor,
      energyColorId: prog.selectedEnergyColor,
      tesseractMaterialId: prog.selectedTesseractMaterial,
      enchantEnabled: prog.enchantEnabled,
      enchantColorId: prog.selectedEnchantColor,
    });
  }, [coopLobbySession, effectiveCloudUser]);

  const handleLeaveCoopLobby = useCallback(() => {
    if (!coopLobbySession) return;
    gameAudio.playUiModal(false);
    if (coopLaunchTimerRef.current !== null) {
      window.clearInterval(coopLaunchTimerRef.current);
      coopLaunchTimerRef.current = null;
    }
    setCoopLaunchCountdown(null);
    coopLobbyTwRef.current?.clearLobbyPresence(coopLobbySession.mySlot);
    if (coopLobbyTwRef.current) {
      try {
        coopLobbyTwRef.current.disconnect();
      } catch {}
      coopLobbyTwRef.current = null;
    }
    if (effectiveCloudUser) {
      void leaveV2Room({
        user: effectiveCloudUser,
        roomCode: coopLobbySession.room.roomId,
        isHost: coopLobbySession.room.hostUid === effectiveCloudUser.uid,
      }).catch(() => {});
    }
    activeCoopRef.current = null;
    setCoopLobbySession(null);
    setStatusSynced('TITLE_MENU');
  }, [coopLobbySession, effectiveCloudUser, setStatusSynced]);

  const handleHostUpdateArena = useCallback(
    (arenaId: SpawnArenaId) => {
      if (!coopLobbySession || !effectiveCloudUser) return;
      const isHost = coopLobbySession.room.hostUid === effectiveCloudUser.uid;
      if (!isHost) return;
      gameAudio.playUiSelect();
      setCoopLobbySession((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          room: {
            ...prev.room,
            arenaId,
          },
        };
      });
      coopLobbyTwRef.current?.sendHostSignal({
        runState: 'lobby',
        seed: coopLobbySession.room.seed,
        arenaId,
        elapsedSec: 0,
      });
    },
    [coopLobbySession, effectiveCloudUser]
  );

  const handleHostRandomizeSeed = useCallback(() => {
    if (!coopLobbySession || !effectiveCloudUser) return;
    const isHost = coopLobbySession.room.hostUid === effectiveCloudUser.uid;
    if (!isHost) return;
    gameAudio.playUiClick();
    const freshSeed = Math.floor(Math.random() * 899999) + 100000;
    setCoopLobbySession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        room: {
          ...prev.room,
          seed: freshSeed,
        },
      };
    });
    coopLobbyTwRef.current?.sendHostSignal({
      runState: 'lobby',
      seed: freshSeed,
      arenaId: coopLobbySession.room.arenaId,
      elapsedSec: 0,
    });
  }, [coopLobbySession, effectiveCloudUser]);

  const handleHostLaunchMatch = useCallback(() => {
    if (!coopLobbySession || !effectiveCloudUser) return;
    const isHost = coopLobbySession.room.hostUid === effectiveCloudUser.uid;
    if (!isHost) return;
    coopLobbyTwRef.current?.sendHostSignal({
      runState: 'in_game',
      seed: coopLobbySession.room.seed,
      arenaId: coopLobbySession.room.arenaId,
      elapsedSec: 0,
    });
    startCoopCountdownAndLaunch(
      coopLobbySession.room,
      coopLobbySession.mySlot,
      coopLobbySession.room.seed,
      coopLobbySession.room.arenaId
    );
  }, [coopLobbySession, effectiveCloudUser, startCoopCountdownAndLaunch]);

  const handleTriggerLobbyEmote = useCallback(
    (emoteId: number) => {
      if (!coopLobbySession) return;
      gameAudio.playUiSelect();
      const prog = progressionRef.current;
      const av = coopLobbyAvatarRef.current;
      coopLobbyTwRef.current?.sendLobbyMovement({
        slot: coopLobbySession.mySlot,
        pseudo: effectiveCloudUser?.displayName || `Voyageur-${coopLobbySession.mySlot}`,
        x: av.x,
        z: av.z,
        vx: av.vx,
        vz: av.vz,
        heading: av.heading,
        accountLevel: prog.level,
        ready: coopLobbyReadyRef.current,
        tesseractColorId: prog.selectedTesseractColor,
        energyColorId: prog.selectedEnergyColor,
        tesseractMaterialId: prog.selectedTesseractMaterial,
        enchantEnabled: prog.enchantEnabled,
        enchantColorId: prog.selectedEnchantColor,
        lobbyEmote: emoteId,
      });
    },
    [coopLobbySession, effectiveCloudUser]
  );

  const advanceQueuedCardsOrResume = useCallback(
    (engine: MonolithEngine) => {
      if (queuedCardPicksRef.current > 0) {
        const nextRemaining = queuedCardPicksRef.current - 1;
        queuedCardPicksRef.current = nextRemaining;
        setQueuedCardPicks(nextRemaining);
        if (!engine.config.coop) {
          engine.debugIncrementLevel();
        }
        const nextRolled = engine.rollChoices();
        if (nextRolled.length > 0) {
          setChoices(nextRolled);
          setHud(engine.getHudSnapshot());
          setStatusSynced('LEVEL_UP');
          return;
        }
        // Arsenal completely maxed out — finish cascade cleanly
        queuedCardPicksRef.current = 0;
        setQueuedCardPicks(0);
        setQueuedCardTotal(0);
      } else {
        setQueuedCardTotal(0);
      }
      engine.setCoopLevelUpShield(false);
      setHud(engine.getHudSnapshot());
      setStatusSynced('PLAYING');
    },
    [setStatusSynced]
  );

  const handleSelectChoice = useCallback(
    (choice: UpgradeChoice) => {
      const engine = engineRef.current;
      if (!engine || statusRef.current !== 'LEVEL_UP' || pendingEvolutionRef.current) return;
      gameAudio.playUiSelect();
      engine.applyUpgrade(choice);
      setChoices([]);
      if (engine.pendingEvolution) {
        const nextEvo: PendingEvolution = { ...engine.pendingEvolution };
        pendingEvolutionRef.current = nextEvo;
        setPendingEvolution(nextEvo);
        setHud(engine.getHudSnapshot());
        return;
      }
      advanceQueuedCardsOrResume(engine);
    },
    [advanceQueuedCardsOrResume]
  );

  const handleSelectVariant = useCallback(
    (variantId: WeaponVariantId) => {
      const engine = engineRef.current;
      const pending = pendingEvolutionRef.current ?? engine?.pendingEvolution;
      if (!engine || !pending || pending.tier !== 'variant' || statusRef.current !== 'LEVEL_UP') return;
      if (!isVariantUnlocked(weaponTreeRef.current, variantId)) return;
      engine.selectWeaponVariant(pending.weaponId, variantId);
      pendingEvolutionRef.current = null;
      setPendingEvolution(null);
      gameAudio.playUiSelect();
      advanceQueuedCardsOrResume(engine);
    },
    [advanceQueuedCardsOrResume]
  );

  const handleSkipVariant = useCallback(() => {
    const engine = engineRef.current;
    const pending = pendingEvolutionRef.current ?? engine?.pendingEvolution;
    if (!engine || !pending || pending.tier !== 'variant' || statusRef.current !== 'LEVEL_UP') return;
    engine.skipWeaponVariant(pending.weaponId);
    pendingEvolutionRef.current = null;
    setPendingEvolution(null);
    gameAudio.playUiSelect();
    advanceQueuedCardsOrResume(engine);
  }, [advanceQueuedCardsOrResume]);

  const handleSelectUltimate = useCallback(
    (variantId: UltimateVariantId) => {
      const engine = engineRef.current;
      const pending = pendingEvolutionRef.current ?? engine?.pendingEvolution;
      if (!engine || !pending || pending.tier !== 'ultimate' || statusRef.current !== 'LEVEL_UP') return;
      if (!isUltimateUnlocked(weaponTreeRef.current, pending.weaponId, variantId)) return;
      engine.selectUltimateVariant(pending.weaponId, variantId);
      pendingEvolutionRef.current = null;
      setPendingEvolution(null);
      gameAudio.playUiSelect();
      advanceQueuedCardsOrResume(engine);
    },
    [advanceQueuedCardsOrResume]
  );

  const handleAutoPickRemainingCards = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || statusRef.current !== 'LEVEL_UP') return;
    const resolvePendingAuto = () => {
      const evo = engine.pendingEvolution;
      if (!evo) return;
      if (evo.tier === 'variant') {
        const unlockedVar = (WEAPON_DEFS[evo.weaponId].variants ?? []).find((v) =>
          isVariantUnlocked(weaponTreeRef.current, v.id)
        );
        if (unlockedVar) engine.selectWeaponVariant(evo.weaponId, unlockedVar.id);
        else engine.skipWeaponVariant(evo.weaponId);
      } else {
        const activeVar = engine.weaponVariants[evo.weaponId];
        const branchUlts = getUltimatesForWeapon(evo.weaponId, activeVar);
        const unlockedBranch = branchUlts.find((u) =>
          isUltimateUnlocked(weaponTreeRef.current, evo.weaponId, u.id)
        );
        const fallbackDefault = WEAPON_DEFS[evo.weaponId].ultimates?.[0];
        const chosen = unlockedBranch ?? fallbackDefault;
        if (chosen) engine.selectUltimateVariant(evo.weaponId, chosen.id);
      }
    };

    let remaining = queuedCardPicksRef.current + (choices.length > 0 ? 1 : 0);
    let safety = 0;
    while (remaining > 0 && safety < 120) {
      safety++;
      if (engine.pendingEvolution) {
        resolvePendingAuto();
        continue;
      }
      const rolled = engine.rollChoices();
      if (rolled.length === 0) break;
      engine.applyUpgrade(rolled[0]);
      remaining--;
      if (remaining > 0 && !engine.config.coop) {
        engine.debugIncrementLevel();
      }
    }
    if (engine.pendingEvolution) {
      resolvePendingAuto();
    }
    pendingEvolutionRef.current = null;
    setPendingEvolution(null);
    queuedCardPicksRef.current = 0;
    setQueuedCardPicks(0);
    setQueuedCardTotal(0);
    setChoices([]);
    engine.setCoopLevelUpShield(false);
    setHud(engine.getHudSnapshot());
    setStatusSynced('PLAYING');
    gameAudio.playUiSelect();
  }, [choices.length, setStatusSynced]);

  const handleQueueDebugCards = useCallback(
    (count: number) => {
      const engine = engineRef.current;
      if (!engine || count <= 0) return;
      enterDebugSandbox();
      setDebugPanelOpen(false);
      if (statusRef.current === 'LEVEL_UP') {
        queuedCardPicksRef.current += count;
        setQueuedCardPicks(queuedCardPicksRef.current);
        setQueuedCardTotal((prev) => Math.max(prev + count, queuedCardPicksRef.current + 1));
        return;
      }
      const firstChoices = engine.rollChoices();
      if (firstChoices.length === 0) {
        showTimedToast('Arsenal déjà au maximum !', 2000);
        return;
      }
      engine.debugIncrementLevel();
      queuedCardPicksRef.current = Math.max(0, count - 1);
      setQueuedCardPicks(queuedCardPicksRef.current);
      setQueuedCardTotal(count);
      activePointerIdRef.current = null;
      engine.clearKeys();
      engine.endPointer();
      engine.setCoopLevelUpShield(true);
      setChoices(firstChoices);
      setHud(engine.getHudSnapshot());
      setStatusSynced('LEVEL_UP');
    },
    [enterDebugSandbox, setStatusSynced, showTimedToast]
  );

  const handleLaunchCustomDebugRun = useCallback(
    (customCfg: CustomDebugRunConfig) => {
      enterDebugSandbox();
      bankActiveRunKills(engineRef.current);
      cleanupActiveCoop();
      const prog = progressionRef.current;
      const chosenWord = dimensionInput.trim() || 'CUSTOM';
      const cfg: RunConfig = {
        ...buildRunConfig(chosenWord, customCfg.startingWeapon, regimeOverride, meritBonuses, {
          arenaId: customCfg.arenaId,
          tesseractColorId: prog.selectedTesseractColor,
          tesseractMaterialId: prog.selectedTesseractMaterial,
          energyColorId: prog.selectedEnergyColor,
          enchantEnabled: prog.enchantEnabled,
          enchantColorId: prog.selectedEnchantColor,
        }),
        weaponTree: weaponTreeRef.current,
      };

      setDebugPanelOpen(false);
      setDimensionInput(cfg.dimensionWord);
      setSelectedWeapon(customCfg.startingWeapon);
      setActiveConfig(cfg);
      setCustomOpen(false);
      setRoadmapOpen(false);
      setForgePeek3D(false);
      setMobileDimOpen(false);
      setRunXpBreakdown(null);
      setPendingEvolution(null);
      pendingEvolutionRef.current = null;
      setActiveGuidedRun(false);
      setGuidedControlStartMs(0);
      setShowMoveHint(false);
      lastHasMovedRef.current = false;

      if (menuExitTimerRef.current !== null) {
        window.clearTimeout(menuExitTimerRef.current);
        menuExitTimerRef.current = null;
      }
      setMenuExiting(false);

      const engine = new MonolithEngine(cfg);
      engine.shardBudgetScale =
        GRAPHICS_QUALITY_CONFIGS[graphicsQualityRef.current].engineShardScale;
      engine.godMode = customCfg.godMode;
      if (customCfg.startMinute > 0) {
        engine.jumpToMinute(customCfg.startMinute);
      }

      gameSpeedRef.current = customCfg.gameSpeed;
      setGameSpeed(customCfg.gameSpeed);
      godModeRef.current = customCfg.godMode;
      setGodMode(customCfg.godMode);

      engineRef.current = engine;
      runKillsBankedRef.current = false;
      runXpAwardedRef.current = false;
      const totalRerolls = 2 + meritBonuses.extraRerolls;
      rerollsRef.current = totalRerolls;
      setRerollsLeft(totalRerolls);
      if (deathFlashRef.current) deathFlashRef.current.style.opacity = '0';
      if (hudWrapperRef.current) hudWrapperRef.current.style.opacity = '1';

      rendererRef.current?.beginSeamlessGameTransition(customCfg.startMinute > 0 ? 1 : 0);

      if (customCfg.startLevel > 1) {
        const totalCards = customCfg.startLevel;
        engine.debugIncrementLevel();
        const firstRolled = engine.rollChoices();
        if (firstRolled.length > 0) {
          queuedCardPicksRef.current = Math.max(0, totalCards - 1);
          setQueuedCardPicks(queuedCardPicksRef.current);
          setQueuedCardTotal(totalCards);
          setChoices(firstRolled);
          setHud(engine.getHudSnapshot());
          setStatusSynced('LEVEL_UP');
          gameAudio.playUiSelect();
          return;
        }
      }

      queuedCardPicksRef.current = 0;
      setQueuedCardPicks(0);
      setQueuedCardTotal(0);
      setChoices([]);
      setHud(engine.getHudSnapshot());
      setStatusSynced('PLAYING');
      gameAudio.playUiSelect();
    },
    [bankActiveRunKills, cleanupActiveCoop, dimensionInput, enterDebugSandbox, meritBonuses, regimeOverride, setStatusSynced]
  );

  const handleReroll = useCallback(() => {
    const engine = engineRef.current;
    if (
      !engine ||
      rerollsRef.current <= 0 ||
      statusRef.current !== 'LEVEL_UP' ||
      pendingEvolutionRef.current
    ) {
      return;
    }
    rerollsRef.current -= 1;
    setRerollsLeft(rerollsRef.current);
    setChoices(engine.rollChoices());
    gameAudio.playReroll();
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      gameAudio.setMuted(next);
      return next;
    });
  }, []);

  const handleTogglePause = useCallback(() => {
    if (statusRef.current === 'PLAYING') {
      if (engineRef.current && engineRef.current.deathPhase !== 'none') return;
      activePointerIdRef.current = null;
      engineRef.current?.clearKeys();
      engineRef.current?.endPointer();
      gameAudio.playUiModal(true);
      setStatusSynced('PAUSED');
    } else if (statusRef.current === 'PAUSED') {
      activePointerIdRef.current = null;
      gameAudio.playUiModal(false);
      setStatusSynced('PLAYING');
      gameAudio.playUiSelect();
    }
  }, [setStatusSynced]);

  const handleReturnToTitle = useCallback(() => {
    if (menuExitTimerRef.current !== null) {
      window.clearTimeout(menuExitTimerRef.current);
      menuExitTimerRef.current = null;
    }
    setMenuExiting(false);
    if (deathFlashRef.current) deathFlashRef.current.style.opacity = '0';
    bankActiveRunKills(engineRef.current);
    cleanupActiveCoop();
    activePointerIdRef.current = null;
    engineRef.current?.clearKeys();
    engineRef.current?.endPointer();
    queuedCardPicksRef.current = 0;
    setQueuedCardPicks(0);
    setQueuedCardTotal(0);
    setChoices([]);
    const nextAutoSeed = generateDimensionWord();
    setDimensionInput(nextAutoSeed);
    setIsCustomSeed(false);
    seedConsumedRef.current = false;
    setCopiedRunSeed(false);
    setStatusSynced('TITLE_MENU');
  }, [bankActiveRunKills, cleanupActiveCoop, setStatusSynced]);

  // 3-minute (180s) In-Game Co-op AFK Auto-Disconnect Monitor
  useEffect(() => {
    const isCoopActiveMatch =
      Boolean(activeConfig?.coop) &&
      (status === 'PLAYING' || status === 'LEVEL_UP' || status === 'PAUSED');
    if (!isCoopActiveMatch) {
      setCoopAfkWarnSec(null);
      return;
    }

    lastCoopInputMsRef.current = Date.now();
    const bumpInput = () => {
      lastCoopInputMsRef.current = Date.now();
      setCoopAfkWarnSec((prev) => (prev !== null ? null : prev));
    };

    window.addEventListener('keydown', bumpInput);
    window.addEventListener('pointerdown', bumpInput, { passive: true });
    window.addEventListener('pointermove', bumpInput, { passive: true });
    window.addEventListener('touchstart', bumpInput, { passive: true });
    window.addEventListener('touchmove', bumpInput, { passive: true });
    window.addEventListener('wheel', bumpInput, { passive: true });

    const AFK_TIMEOUT_SEC = 180;
    const AFK_WARN_SEC = 30;
    const interval = window.setInterval(() => {
      const idleSec = Math.floor((Date.now() - lastCoopInputMsRef.current) / 1000);
      const remain = AFK_TIMEOUT_SEC - idleSec;
      if (remain <= 0) {
        setCoopAfkWarnSec(null);
        bankActiveRunKills(engineRef.current);
        cleanupActiveCoop(true);
        activePointerIdRef.current = null;
        engineRef.current?.clearKeys();
        engineRef.current?.endPointer();
        queuedCardPicksRef.current = 0;
        setQueuedCardPicks(0);
        setQueuedCardTotal(0);
        setChoices([]);
        setStatusSynced('TITLE_MENU');
        showTimedToast(
          lang === 'fr'
            ? 'Déconnecté de la partie Co-op pour inactivité (3 min).'
            : 'Disconnected from Co-op match due to inactivity (3 min).',
          4800
        );
      } else if (remain <= AFK_WARN_SEC) {
        setCoopAfkWarnSec(remain);
      }
    }, 1000);

    return () => {
      window.removeEventListener('keydown', bumpInput);
      window.removeEventListener('pointerdown', bumpInput);
      window.removeEventListener('pointermove', bumpInput);
      window.removeEventListener('touchstart', bumpInput);
      window.removeEventListener('touchmove', bumpInput);
      window.removeEventListener('wheel', bumpInput);
      window.clearInterval(interval);
    };
  }, [
    activeConfig?.coop,
    status,
    bankActiveRunKills,
    cleanupActiveCoop,
    setStatusSynced,
    showTimedToast,
    lang,
  ]);

  useEffect(() => {
    if ((status === 'TITLE_MENU' || status === 'CONSTELLATION') && rendererRef.current) {
      rendererRef.current.applyBiome(
        previewConfig.biome,
        status === 'CONSTELLATION' ? 'base' : progression.selectedArena
      );
    }
  }, [status, previewConfig.biome, progression.selectedArena]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const renderer = new MonolithSceneRenderer(
      mount,
      previewConfig.biome,
      graphicsQualityRef.current
    );
    renderer.screenShakeEnabled = screenShakeEnabled;
    rendererRef.current = renderer;

    const handleWindowResize = () => {
      renderer.resize();
    };
    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('orientationchange', handleWindowResize);
    window.addEventListener('pageshow', handleWindowResize);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleWindowResize);
    }
    const postLaunchResizeTimers = [
      window.setTimeout(handleWindowResize, 150),
      window.setTimeout(handleWindowResize, 500),
      window.setTimeout(handleWindowResize, 1000),
    ];

    const ro = new ResizeObserver(() => {
      renderer.resize();
    });
    ro.observe(mount);

    let lastTime = performance.now();
    const titleStart = lastTime;
    let lastHudSync = 0;
    const fpsWindowSeconds: number[] = [];
    let fpsBucketFrames = 0;
    let fpsBucketSec = 0;
    let autoDowngradeCooldownSec = 6.0;
    let lastMonitoredQuality: GraphicsQualityPreset = graphicsQualityRef.current;
    let disposed = false;

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawFrameMs = now - lastTime;
      const dt = Math.min(0.05, Math.max(0.001, rawFrameMs / 1000));
      lastTime = now;

      const curStatus = statusRef.current;
      const engine = engineRef.current;
      const prog = progressionRef.current;

      if (curStatus !== 'PLAYING' && (fpsWindowSeconds.length > 0 || fpsBucketFrames > 0)) {
        fpsWindowSeconds.length = 0;
        fpsBucketFrames = 0;
        fpsBucketSec = 0;
      }

      if (curStatus === 'INTRO_CURTAIN') {
        renderer.renderVoidCurtain();
      } else if (curStatus === 'INTRO_CINEMATIC') {
        const elapsedIntro = (now - introStartMsRef.current) / 1000;
        introAudioDirectorRef.current.update(elapsedIntro);

        if (introModeRef.current === 'first_launch' && elapsedIntro >= INTRO_HANDOFF_SEC) {
          if (!introHandoffStartedRef.current) {
            const guidedBonuses = computeMeritBonuses(meritsRef.current, prog.level);
            const cfg: RunConfig = {
              ...buildRunConfig('INFINITY', 'lance', 'auto', guidedBonuses, {
                arenaId: 'base',
                tesseractColorId: prog.selectedTesseractColor,
                tesseractMaterialId: prog.selectedTesseractMaterial,
                energyColorId: prog.selectedEnergyColor,
                enchantEnabled: prog.enchantEnabled,
                enchantColorId: prog.selectedEnchantColor,
              }),
              weaponTree: weaponTreeRef.current,
              firstRunGuided: true,
            };
            const guidedEngine = new MonolithEngine(cfg);
            guidedEngine.shardBudgetScale =
              GRAPHICS_QUALITY_CONFIGS[graphicsQualityRef.current].engineShardScale;
            guidedEngine.suppressPlayerInput = true;
            engineRef.current = guidedEngine;
            setDimensionInput(cfg.dimensionWord);
            setSelectedWeapon('lance');
            setActiveConfig(cfg);
            setRunXpBreakdown(null);
            setPendingEvolution(null);
            pendingEvolutionRef.current = null;
            runKillsBankedRef.current = false;
            runXpAwardedRef.current = false;
            const totalRerolls = 2 + guidedBonuses.extraRerolls;
            rerollsRef.current = totalRerolls;
            setRerollsLeft(totalRerolls);
            setChoices([]);
            setActiveGuidedRun(true);
            setGuidedControlStartMs(0);
            setShowMoveHint(false);
            lastHasMovedRef.current = false;
            setHud(guidedEngine.getHudSnapshot());
            setCodex((prev) =>
              mergeCodexDiscovery(prev, ['tetra_dart'], [], [], cfg.dimensionWord)
            );
            renderer.beginSeamlessGameTransition(0.25);
            introHandoffStartedRef.current = true;
          }

          const guidedEngine = engineRef.current;
          if (guidedEngine) {
            const aspect =
              mount.clientHeight > 0 ? mount.clientWidth / mount.clientHeight : 16 / 9;
            guidedEngine.step(dt, aspect);
            renderer.renderGame(guidedEngine, dt);

            if (hudWrapperRef.current) {
              hudWrapperRef.current.style.opacity = smoothstep(
                INTRO_HANDOFF_SEC,
                INTRO_HANDOFF_SEC + 0.9,
                elapsedIntro
              ).toFixed(3);
            }

            if (!introControlUnlockedRef.current && elapsedIntro >= INTRO_CONTROL_UNLOCK_SEC) {
              introControlUnlockedRef.current = true;
              guidedEngine.suppressPlayerInput = false;
              markIntroCompleted();
              setGuidedControlStartMs(now);
            }

            const movedFlipped = guidedEngine.hasPlayerMoved && !lastHasMovedRef.current;
            if (movedFlipped || now - lastHudSync >= 90) {
              lastHudSync = now;
              lastHasMovedRef.current = guidedEngine.hasPlayerMoved;
              setHud(guidedEngine.getHudSnapshot());
            }

            if (elapsedIntro >= INTRO_DURATION_SEC) {
              if (hudWrapperRef.current) hudWrapperRef.current.style.opacity = '1';
              setStatusSynced('PLAYING');
            }
          }
        } else {
          renderer.renderIntroCinematic(
            elapsedIntro,
            dt,
            previewBiomeRef.current,
            prog.selectedTesseractColor,
            prog.selectedTesseractMaterial,
            prog.selectedEnergyColor,
            introModeRef.current === 'first_launch' ? 'base' : prog.selectedArena,
            previewArenaSeedRef.current,
            prog.enchantEnabled,
            prog.selectedEnchantColor
          );
          if (introModeRef.current === 'settings_replay' && elapsedIntro >= INTRO_DURATION_SEC) {
            setStatusSynced('TITLE_MENU');
          }
        }
      } else if (curStatus === 'CONSTELLATION') {
        const activeId = activeConstellationSkillRef.current;
        const activeWpn = activeConstellationWeaponRef.current;
        const treeSnap = weaponTreeRef.current;
        const meritNodes = MERIT_SKILL_ORDER.map((id, idx) => ({
          ...constellationNodesRef.current[idx],
          isActive: activeId === id,
          isUnlocked: isConstellationSkillUnlocked(id, prog.level),
          kind: 'merit' as const,
        }));
        const weaponNodes = SANCTUARY_WEAPON_NODES.map((wn) => {
          const stats = getWeaponNodeUnlockStats(treeSnap, wn.weaponId);
          const totalItems = stats.totalVariants + stats.totalUltimates + MAX_WEAPON_MASTERY_RANK;
          const ownedItems = stats.unlockedVariants + stats.unlockedUltimates + stats.rank;
          const progress = totalItems > 0 ? ownedItems / totalItems : 0;
          const rankNorm = MAX_WEAPON_MASTERY_RANK > 0 ? stats.rank / MAX_WEAPON_MASTERY_RANK : 0;
          const unlockRatio =
            (stats.unlockedVariants + stats.unlockedUltimates) /
            Math.max(1, stats.totalVariants + stats.totalUltimates);
          const satelliteCount = Math.min(3, Math.floor((unlockRatio * 0.7 + rankNorm * 0.3) * 3.2));
          const allBranchDone =
            stats.unlockedVariants >= stats.totalVariants &&
            stats.unlockedUltimates >= stats.totalUltimates;
          const tierHex =
            allBranchDone && stats.rank >= MAX_WEAPON_MASTERY_RANK
              ? 0xf59e0b
              : allBranchDone
                ? 0x38bdf8
                : stats.unlockedVariants > 0 || stats.rank > 0
                  ? 0x818cf8
                  : 0xd4d4d8;
          return {
            worldX: wn.worldX,
            worldZ: wn.worldZ,
            powerUnits: stats.rank,
            isActive: activeWpn === wn.weaponId,
            isUnlocked: true,
            kind: 'weapon' as const,
            progress,
            tierHex,
            rankNorm,
            satelliteCount,
          };
        });
        const av = sanctuaryAvatarRef.current;
        renderer.renderConstellationShowcase(
          (now - titleStart) / 1000,
          dt,
          previewBiomeRef.current,
          [...meritNodes, ...weaponNodes],
          'base',
          previewArenaSeedRef.current,
          {
            x: av.x,
            z: av.z,
            vx: av.vx,
            vz: av.vz,
            heading: av.heading,
            moveAmt: av.moveAmt,
            colorId: prog.selectedTesseractColor,
            materialId: prog.selectedTesseractMaterial,
            energyColorId: prog.selectedEnergyColor,
            playerScale: previewPlayerScaleRef.current,
            enchantEnabled: prog.enchantEnabled,
            enchantColorId: prog.selectedEnchantColor,
          }
        );
      } else if (curStatus === 'COOP_LOBBY') {
        const sess = coopLobbySession;
        if (sess) {
          const av = coopLobbyAvatarRef.current;
          const keys = coopLobbyKeysRef.current;
          let sx = 0;
          let sy = 0;
          if (keys.has('w') || keys.has('z') || keys.has('arrowup')) sy -= 1;
          if (keys.has('s') || keys.has('arrowdown')) sy += 1;
          if (keys.has('a') || keys.has('q') || keys.has('arrowleft')) sx -= 1;
          if (keys.has('d') || keys.has('arrowright')) sx += 1;

          const joy = coopLobbyJoystickRef.current;
          if (sx === 0 && sy === 0 && joy.active) {
            sx = joy.dx;
            sy = joy.dy;
          }

          let wx = 0;
          let wz = 0;
          if (Math.abs(sx) > 0.01 || Math.abs(sy) > 0.01) {
            const len = Math.hypot(sx, sy);
            const nx = len > 1 ? sx / len : sx;
            const ny = len > 1 ? sy / len : sy;
            const compY = ny * 1.55;
            wx = (nx + compY) * 0.70710678;
            wz = (compY - nx) * 0.70710678;
            av.heading = Math.atan2(wx, wz);
            av.moveAmt = Math.min(1, len);
          } else {
            av.moveAmt = 0;
          }

          const speed = 9.5;
          const targetVx = wx * speed;
          const targetVz = wz * speed;
          const smooth = 1 - Math.exp(-14 * dt);
          av.vx += (targetVx - av.vx) * smooth;
          av.vz += (targetVz - av.vz) * smooth;
          av.x += av.vx * dt;
          av.z += av.vz * dt;

          const maxR = 15.5;
          const dist = Math.hypot(av.x, av.z);
          if (dist > maxR) {
            av.x = (av.x / dist) * maxR;
            av.z = (av.z / dist) * maxR;
          }

          if (now - av.lastSentMs >= 135) {
            av.lastSentMs = now;
            coopLobbyTwRef.current?.sendLobbyMovement({
              slot: sess.mySlot,
              pseudo: effectiveCloudUser?.displayName || `Voyageur-${sess.mySlot}`,
              x: av.x,
              z: av.z,
              vx: av.vx,
              vz: av.vz,
              heading: av.heading,
              accountLevel: prog.level,
              ready: coopLobbyReadyRef.current,
              tesseractColorId: prog.selectedTesseractColor,
              energyColorId: prog.selectedEnergyColor,
              tesseractMaterialId: prog.selectedTesseractMaterial,
              enchantEnabled: prog.enchantEnabled,
              enchantColorId: prog.selectedEnchantColor,
            });
          }

          const localAvatar = {
            x: av.x,
            z: av.z,
            vx: av.vx,
            vz: av.vz,
            heading: av.heading,
            moveAmt: av.moveAmt,
            colorId: prog.selectedTesseractColor,
            materialId: prog.selectedTesseractMaterial,
            energyColorId: prog.selectedEnergyColor,
            playerScale: previewPlayerScaleRef.current,
            enchantEnabled: prog.enchantEnabled,
            enchantColorId: prog.selectedEnchantColor,
            slot: sess.mySlot,
            isReady: coopLobbyReadyRef.current,
            isHost: Boolean(effectiveCloudUser && sess.room.hostUid === effectiveCloudUser.uid),
            accountLevel: prog.level,
            pseudo: effectiveCloudUser?.displayName || `Voyageur-${sess.mySlot}`,
          };

          const mappedRemotes = coopLobbyRemotes.map((rp) => ({
            slot: rp.slot,
            pseudo: rp.pseudo,
            accountLevel: rp.accountLevel ?? rp.level ?? 1,
            isHost: Boolean(rp.isHost || rp.slot === 1),
            isReady: Boolean(rp.lobbyReady),
            connected: rp.connected,
            colorId: rp.tesseractColorId,
            materialId: rp.tesseractMaterialId ?? 'matte_clay',
            energyColorId: rp.energyColorId,
            enchantEnabled: rp.enchantEnabled,
            enchantColorId: rp.enchantColorId,
            renderX: rp.renderX,
            renderZ: rp.renderZ,
            renderHeading: rp.renderHeading,
          }));

          renderer.renderCoopLobbyShowcase(
            (now - titleStart) / 1000,
            dt,
            previewBiomeRef.current,
            localAvatar,
            mappedRemotes,
            sess.room.arenaId
          );

          const count = renderer.projectCoopLobbyLabels(
            localAvatar,
            mappedRemotes,
            coopLobbyLabelsScratchRef.current
          );
          const labels = coopLobbyLabelsScratchRef.current.slice(0, count);
          setCoopLobbyProjectedLabels(labels);
        } else {
          renderer.renderVoidCurtain();
        }
      } else if (curStatus === 'TITLE_MENU' || !engine) {
        renderer.renderTitleShowcase(
          (now - titleStart) / 1000,
          dt,
          prog.selectedTesseractColor,
          prog.selectedTesseractMaterial,
          prog.selectedEnergyColor,
          prog.selectedArena,
          previewArenaSeedRef.current,
          previewPlayerScaleRef.current,
          prog.enchantEnabled,
          prog.selectedEnchantColor
        );
      } else if (
        engine &&
        (curStatus === 'PLAYING' ||
          ((curStatus === 'LEVEL_UP' || curStatus === 'PAUSED') && Boolean(engine.config.coop)))
      ) {
        if (debugPanelOpenRef.current && !engine.config.coop) {
          fpsWindowSeconds.length = 0;
          fpsBucketFrames = 0;
          fpsBucketSec = 0;
          renderer.renderGame(engine, 0);
        } else {
          const aspect =
            mount.clientHeight > 0 ? mount.clientWidth / mount.clientHeight : 16 / 9;

          // Support custom debug game speed (0.5x..4x) using safe sub-steps so physics never tunnel
          const spd = engine.config.coop ? 1 : Math.max(0.25, Math.min(5, gameSpeedRef.current));
          let remainingStep = dt * spd;
          let outcome = { leveledUp: false, gameOver: false };
          let subGuard = 0;
          while (remainingStep > 0.0001 && subGuard < 6) {
            const subDt = Math.min(0.034, remainingStep);
            remainingStep -= subDt;
            subGuard++;
            outcome = engine.step(subDt, aspect);
            if (outcome.gameOver || (!engine.config.coop && outcome.leveledUp)) break;
          }

          // Smooth zero-jump adaptive performance controller:
          // 1) Continuously adjusts dynamic render resolution (0.65..1.0) in tiny imperceptible steps FIRST
          //    without toggling shadows, outlines, or props.
          // 2) Only drops a discrete preset after 12s sustained < 24 FPS at minimum dynamic resolution (45s lockout),
          //    and only recovers a preset after 28s sustained >= 57 FPS at full resolution (60s lockout).
          if (graphicsQualityRef.current !== lastMonitoredQuality) {
            lastMonitoredQuality = graphicsQualityRef.current;
            fpsWindowSeconds.length = 0;
            fpsBucketFrames = 0;
            fpsBucketSec = 0;
            autoDowngradeCooldownSec = Math.max(autoDowngradeCooldownSec, 15.0);
          }
          if (
            !renderer.isSoftwareGl &&
            autoDowngradeRef.current &&
            document.visibilityState === 'visible' &&
            rawFrameMs > 0 &&
            rawFrameMs < 250
          ) {
            if (autoDowngradeCooldownSec > 0) {
              autoDowngradeCooldownSec = Math.max(0, autoDowngradeCooldownSec - dt);
            }
            fpsBucketFrames += 1;
            fpsBucketSec += rawFrameMs / 1000;
            if (fpsBucketSec >= 1.0) {
              const secFps = fpsBucketFrames / fpsBucketSec;
              fpsBucketFrames = 0;
              fpsBucketSec = 0;
              fpsWindowSeconds.push(secFps);
              if (fpsWindowSeconds.length > 28) {
                fpsWindowSeconds.shift();
              }

              // Continuous dynamic resolution smoothing (targeting stable 40 FPS, floor 0.50x)
              if (fpsWindowSeconds.length >= 4) {
                let sum4 = 0;
                const start4 = fpsWindowSeconds.length - 4;
                for (let i = start4; i < fpsWindowSeconds.length; i++) sum4 += fpsWindowSeconds[i];
                const avg4s = sum4 / 4;
                const curScale = renderer.getDynamicResolutionScale();
                if (avg4s < 40 && curScale > 0.50) {
                  renderer.setDynamicResolutionScale(curScale - 0.04);
                } else if (avg4s >= 48 && curScale < 1.0) {
                  renderer.setDynamicResolutionScale(curScale + 0.025);
                }
              }

              // Discrete preset downgrade only after 10s sustained < 32 FPS AND already at min dynamic resolution
              if (
                autoDowngradeCooldownSec <= 0 &&
                fpsWindowSeconds.length >= 10 &&
                renderer.getDynamicResolutionScale() <= 0.54
              ) {
                let sum10 = 0;
                let low10 = 0;
                const start10 = fpsWindowSeconds.length - 10;
                for (let i = start10; i < fpsWindowSeconds.length; i++) {
                  const v = fpsWindowSeconds[i];
                  sum10 += v;
                  if (v < 32) low10++;
                }
                if (sum10 / 10 < 32 && low10 >= 8) {
                  const lower = getLowerGraphicsQuality(graphicsQualityRef.current);
                  if (lower) {
                    applyLiveGraphicsQuality(lower, false);
                    renderer.setDynamicResolutionScale(0.92);
                    lastMonitoredQuality = lower;
                    const lowerLabel =
                      lower === 'ultra_low'
                        ? translate('qualityUltraLow')
                        : lower === 'low'
                          ? translate('qualityLow')
                          : translate('qualityMedium');
                    showTimedToast(`${translate('autoDowngradeToast')} · ${lowerLabel}`, 2600);
                    fpsWindowSeconds.length = 0;
                    autoDowngradeCooldownSec = 45.0;
                  }
                }
              }

              // Discrete preset recovery only after 28s sustained >= 57 FPS at full resolution
              if (
                autoDowngradeCooldownSec <= 0 &&
                fpsWindowSeconds.length === 28 &&
                renderer.getDynamicResolutionScale() >= 0.99 &&
                graphicsQualityRef.current !== userQualityCeilingRef.current
              ) {
                let sum28 = 0;
                let high28 = 0;
                for (let i = 0; i < 28; i++) {
                  const v = fpsWindowSeconds[i];
                  sum28 += v;
                  if (v >= 55) high28++;
                }
                if (sum28 / 28 >= 57 && high28 >= 25) {
                  const higher = getHigherGraphicsQuality(
                    graphicsQualityRef.current,
                    userQualityCeilingRef.current
                  );
                  if (higher) {
                    applyLiveGraphicsQuality(higher, false);
                    lastMonitoredQuality = higher;
                    fpsWindowSeconds.length = 0;
                    autoDowngradeCooldownSec = 60.0;
                  }
                }
              }
            }
          } else if (document.visibilityState !== 'visible') {
            fpsWindowSeconds.length = 0;
            fpsBucketFrames = 0;
            fpsBucketSec = 0;
          }

          renderer.renderGame(engine, dt);

          // Project lightweight zero-GC floating co-op player labels above cubes
          if (engine.config.coop) {
            const labelCount = renderer.projectCoopLabels(engine, coopLabelsScratchRef.current);
            const els = coopLabelElsRef.current;
            for (let i = 0; i < els.length; i++) {
              const el = els[i];
              if (!el) continue;
              const lbl = i < labelCount ? coopLabelsScratchRef.current[i] : null;
              if (lbl && lbl.visible) {
                el.style.display = 'flex';
                el.style.transform = `translate3d(${lbl.screenX.toFixed(1)}px, ${lbl.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
                const isGhost = lbl.status === 'ghost';
                const isShield = lbl.status === 'shield';
                const textEl = el.firstElementChild as HTMLElement | null;
                if (textEl) {
                  const nextText = isGhost
                    ? `${lbl.pseudo} (${Math.max(0, Math.ceil(lbl.ghostRemainSec))}s)`
                    : isShield
                      ? `${lbl.pseudo} ★`
                      : lbl.pseudo;
                  if (textEl.textContent !== nextText) {
                    textEl.textContent = nextText;
                  }
                }
                const barTrack = el.lastElementChild as HTMLElement | null;
                const barFill = barTrack?.firstElementChild as HTMLElement | null;
                if (barFill) {
                  const wPct = `${Math.round(Math.max(0, Math.min(100, lbl.hpPct)))}%`;
                  if (barFill.style.width !== wPct) barFill.style.width = wPct;
                  const bgCol = isGhost ? '#71717A' : isShield ? '#F59E0B' : lbl.energyCss;
                  if (barFill.style.backgroundColor !== bgCol) barFill.style.backgroundColor = bgCol;
                }
              } else {
                el.style.display = 'none';
              }
            }
          }

          // Project zero-GC off-screen Boss Edge Arrows
          const bossEls = bossArrowElsRef.current;
          let bossArrowIdx = 0;
          if (curStatus === 'PLAYING' && (!engine.deathPhase || engine.deathPhase === 'none')) {
            const cw = canvasMountRef.current?.clientWidth || window.innerWidth;
            const ch = canvasMountRef.current?.clientHeight || window.innerHeight;
            const halfW = cw * 0.5;
            const halfH = ch * 0.5;
            const pad = 34;
            for (let i = 0; i < engine.enemies.length && bossArrowIdx < bossEls.length; i++) {
              const b = engine.enemies[i];
              if (!b.isBoss) continue;
              const proj = renderer.projectWorldToScreen(b.x, 2, b.z);
              if (!proj) continue;
              const inBounds =
                proj.x >= 28 && proj.x <= proj.w - 28 && proj.y >= 28 && proj.y <= proj.h - 28;
              if (inBounds) continue;
              const dx = proj.x - proj.w * 0.5;
              const dy = proj.y - proj.h * 0.5;
              const absDx = Math.max(0.001, Math.abs(dx));
              const absDy = Math.max(0.001, Math.abs(dy));
              const scale = Math.min((halfW - pad) / absDx, (halfH - pad) / absDy);
              const edgeX = halfW + dx * scale;
              const edgeY = halfH + dy * scale;
              const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
              const distMeters = Math.max(
                1,
                Math.round(Math.hypot(b.x - engine.playerX, b.z - engine.playerZ))
              );
              const el = bossEls[bossArrowIdx++];
              if (el) {
                el.style.display = 'flex';
                el.style.transform = `translate3d(${edgeX.toFixed(1)}px, ${edgeY.toFixed(1)}px, 0) translate(-50%, -50%)`;
                const arrowEl = el.firstElementChild as HTMLElement | null;
                if (arrowEl) {
                  arrowEl.style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
                }
                const distEl = el.lastElementChild as HTMLElement | null;
                if (distEl) {
                  const txt = `${distMeters}m`;
                  if (distEl.textContent !== txt) distEl.textContent = txt;
                }
              }
            }
          }
          for (let i = bossArrowIdx; i < bossEls.length; i++) {
            const el = bossEls[i];
            if (el && el.style.display !== 'none') el.style.display = 'none';
          }

          if (hudWrapperRef.current && hudWrapperRef.current.style.opacity !== '1') {
            hudWrapperRef.current.style.opacity = '1';
          }

          if (deathFlashRef.current) {
            deathFlashRef.current.style.opacity =
              engine.deathFlashAlpha > 0.002 ? engine.deathFlashAlpha.toFixed(3) : '0';
          }

          const hudSyncInterval = GRAPHICS_QUALITY_CONFIGS[graphicsQualityRef.current].hudSyncMs;
          if (outcome.gameOver) {
            if (deathFlashRef.current) deathFlashRef.current.style.opacity = '0';
            activePointerIdRef.current = null;
            engine.clearKeys();
            engine.endPointer();
            setHud(engine.getHudSnapshot());
            // Keep the Co-op room alive on Game Over so players can return to the lobby and replay together!
            cleanupActiveCoop(false);
            recordRunCompletion(engine);
            setStatusSynced('GAME_OVER');
          } else if (outcome.leveledUp) {
            if (curStatus === 'LEVEL_UP' && engine.config.coop) {
              queuedCardPicksRef.current += 1;
              setQueuedCardPicks(queuedCardPicksRef.current);
              setQueuedCardTotal((prev) => Math.max(prev + 1, queuedCardPicksRef.current + 1));
              setHud(engine.getHudSnapshot());
            } else {
              const rolled = engine.rollChoices();
              setHud(engine.getHudSnapshot());
              if (rolled.length > 0) {
                activePointerIdRef.current = null;
                engine.clearKeys();
                engine.endPointer();
                if (engine.config.coop) {
                  engine.setCoopLevelUpShield(true);
                }
                setChoices(rolled);
                setStatusSynced('LEVEL_UP');
              }
            }
          } else if (
            (engine.hasPlayerMoved && !lastHasMovedRef.current) ||
            now - lastHudSync >= hudSyncInterval
          ) {
            lastHudSync = now;
            lastHasMovedRef.current = engine.hasPlayerMoved;
            setHud(engine.getHudSnapshot());
          }
        }
      } else {
        fpsWindowSeconds.length = 0;
        fpsBucketFrames = 0;
        fpsBucketSec = 0;
        const bossEls = bossArrowElsRef.current;
        for (let i = 0; i < bossEls.length; i++) {
          const el = bossEls[i];
          if (el && el.style.display !== 'none') el.style.display = 'none';
        }
        renderer.renderGame(engine, 0);
      }

      renderer.scheduleNextTick(tick);
    };

    renderer.scheduleNextTick(tick);

    return () => {
      disposed = true;
      cleanupActiveCoop();
      if (menuExitTimerRef.current !== null) {
        window.clearTimeout(menuExitTimerRef.current);
        menuExitTimerRef.current = null;
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      for (const tid of postLaunchResizeTimers) {
        window.clearTimeout(tid);
      }
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('orientationchange', handleWindowResize);
      window.removeEventListener('pageshow', handleWindowResize);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleWindowResize);
      }
      ro.disconnect();
      renderer.dispose();
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        engineRef.current?.clearKeys();
        engineRef.current?.endPointer();
        const willOpen = !debugPanelOpenRef.current;
        if (willOpen) {
          enterDebugSandbox();
        }
        setDebugPanelOpen(willOpen);
        return;
      }

      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        if (e.key === 'Escape' && debugPanelOpenRef.current) {
          setDebugPanelOpen(false);
        }
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'm') {
        handleToggleMute();
        return;
      }

      if (k === 'p' || e.key === 'Escape') {
        if (debugPanelOpenRef.current) {
          setDebugPanelOpen(false);
          return;
        }
        if (roadmapOpen) {
          setRoadmapOpen(false);
          return;
        }
        if (customOpen) {
          acknowledgeUnlockKeys(
            customTab === 'arena' ? unseenInfo.arenaKeys : unseenInfo.hypercubeKeys
          );
          setForgePeek3D(false);
          setCustomOpen(false);
          return;
        }
        if (codexOpen) {
          setCodexOpen(false);
          return;
        }
        if (statusRef.current === 'PLAYING' || statusRef.current === 'PAUSED') {
          handleTogglePause();
          return;
        }
      }

      if (statusRef.current === 'LEVEL_UP') {
        const pending = pendingEvolutionRef.current;
        if (pending) {
          const idx = k === '1' ? 0 : k === '2' ? 1 : k === '3' ? 2 : k === '4' ? 3 : -1;
          if (pending.tier === 'variant') {
            const variants = WEAPON_DEFS[pending.weaponId].variants ?? [];
            const unlockedVars = variants.filter((v) =>
              isVariantUnlocked(weaponTreeRef.current, v.id)
            );
            if (unlockedVars.length === 0 && (k === '1' || k === 'enter' || k === ' ')) {
              handleSkipVariant();
              return;
            }
            if (idx >= 0 && variants[idx] && isVariantUnlocked(weaponTreeRef.current, variants[idx].id)) {
              handleSelectVariant(variants[idx].id);
              return;
            }
          } else if (idx >= 0) {
            const activeVarId = engineRef.current?.weaponVariants[pending.weaponId];
            const branchUlts = getUltimatesForWeapon(pending.weaponId, activeVarId);
            const allUlts = WEAPON_DEFS[pending.weaponId].ultimates ?? [];
            const rawVisibleUlts = activeVarId && branchUlts.length > 0 ? branchUlts : allUlts;
            const anyPickableInBranch = rawVisibleUlts.some(
              (u) =>
                isUltimateUnlocked(weaponTreeRef.current, pending.weaponId, u.id) &&
                hasUltimatePrerequisiteMet(weaponTreeRef.current, pending.weaponId, u.id)
            );
            const defaultUlt = allUlts[0];
            const visibleUlts =
              anyPickableInBranch || !defaultUlt || rawVisibleUlts.some((u) => u.id === defaultUlt.id)
                ? rawVisibleUlts
                : [defaultUlt, ...rawVisibleUlts];
            const chosen = visibleUlts[idx];
            if (chosen) {
              const isUnlockedTree = isUltimateUnlocked(
                weaponTreeRef.current,
                pending.weaponId,
                chosen.id
              );
              const prereqMet = hasUltimatePrerequisiteMet(
                weaponTreeRef.current,
                pending.weaponId,
                chosen.id
              );
              if (isUnlockedTree && prereqMet) {
                handleSelectUltimate(chosen.id);
                return;
              }
            }
          }
        } else {
          if (k === '1' && choices[0]) {
            handleSelectChoice(choices[0]);
            return;
          }
          if (k === '2' && choices[1]) {
            handleSelectChoice(choices[1]);
            return;
          }
          if (k === '3' && choices[2]) {
            handleSelectChoice(choices[2]);
            return;
          }
          if (k === 'r') {
            handleReroll();
            return;
          }
        }
      }

      const allowMoveInput =
        statusRef.current === 'PLAYING' ||
        (statusRef.current === 'INTRO_CINEMATIC' && introControlUnlockedRef.current);

      if (statusRef.current === 'COOP_LOBBY') {
        if (
          k === 'arrowup' ||
          k === 'arrowdown' ||
          k === 'arrowleft' ||
          k === 'arrowright' ||
          k === 'w' ||
          k === 'a' ||
          k === 's' ||
          k === 'd' ||
          k === 'z' ||
          k === 'q'
        ) {
          e.preventDefault();
        }
        coopLobbyKeysRef.current.add(k);
      }

      if (allowMoveInput) {
        if (
          k === 'arrowup' ||
          k === 'arrowdown' ||
          k === 'arrowleft' ||
          k === 'arrowright' ||
          k === ' '
        ) {
          e.preventDefault();
        }
        engineRef.current?.setKey(e.key, true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (statusRef.current === 'COOP_LOBBY') {
        coopLobbyKeysRef.current.delete(k);
      }
      engineRef.current?.setKey(e.key, false);
    };

    const onBlur = () => {
      activePointerIdRef.current = null;
      coopLobbyKeysRef.current.clear();
      engineRef.current?.clearKeys();
      engineRef.current?.endPointer();
    };

    const isTextField = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
    };

    const onGesture = (e: Event) => {
      e.preventDefault();
    };

    const onSelectStart = (e: Event) => {
      if (!isTextField(e.target)) {
        e.preventDefault();
      }
    };

    const onContextMenu = (e: Event) => {
      if (!isTextField(e.target)) {
        e.preventDefault();
      }
    };

    const onMultiTouch = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('gesturestart', onGesture, { passive: false });
    document.addEventListener('gesturechange', onGesture, { passive: false });
    document.addEventListener('gestureend', onGesture, { passive: false });
    document.addEventListener('selectstart', onSelectStart);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('touchstart', onMultiTouch, { passive: false });
    document.addEventListener('touchmove', onMultiTouch, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('gesturestart', onGesture);
      document.removeEventListener('gesturechange', onGesture);
      document.removeEventListener('gestureend', onGesture);
      document.removeEventListener('selectstart', onSelectStart);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('touchstart', onMultiTouch);
      document.removeEventListener('touchmove', onMultiTouch);
    };
  }, [
    acknowledgeUnlockKeys,
    codexOpen,
    customOpen,
    customTab,
    roadmapOpen,
    unseenInfo.arenaKeys,
    unseenInfo.hypercubeKeys,
    choices,
    enterDebugSandbox,
    handleReroll,
    handleSelectChoice,
    handleSelectVariant,
    handleSkipVariant,
    handleSelectUltimate,
    handleToggleMute,
    handleTogglePause,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const canControl =
      statusRef.current === 'PLAYING' ||
      (statusRef.current === 'INTRO_CINEMATIC' && introControlUnlockedRef.current);
    if (!canControl || !engineRef.current || engineRef.current.deathPhase !== 'none') return;
    if (e.pointerType === 'touch') setIsTouchDevice(true);
    if (activePointerIdRef.current !== null) return;
    e.preventDefault();
    gameAudio.unlock();
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic touch events
    }
    engineRef.current.startPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const canControl =
      statusRef.current === 'PLAYING' ||
      (statusRef.current === 'INTRO_CINEMATIC' && introControlUnlockedRef.current);
    if (!canControl || !engineRef.current) {
      return;
    }
    if (e.pointerType !== 'touch') {
      engineRef.current.setCursorOffset(
        e.clientX - window.innerWidth * 0.5,
        e.clientY - window.innerHeight * 0.5
      );
    }
    if (!engineRef.current.pointerActive) {
      return;
    }
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) {
      return;
    }
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      handlePointerUp(e);
      return;
    }
    e.preventDefault();
    engineRef.current.movePointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (e && activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) {
      return;
    }
    activePointerIdRef.current = null;
    engineRef.current?.endPointer();
  };

  const hpPct = hud ? Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)) : 100;
  const xpPct = hud ? Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100)) : 0;
  const filledBlocks = Math.round((hpPct / 100) * 10);
  const lowHp = hpPct <= 30;
  const lowHpSeverity =
    hud && (!hud.deathPhase || hud.deathPhase === 'none') && hpPct <= 50
      ? Math.max(0, Math.min(1, (50 - hpPct) / 50))
      : 0;
  const activeSynergies = hud ? hud.synergies.filter((s) => s.active) : [];
  const accentHex = previewConfig.biome.uiAccent;

  const regimeBadgeClass =
    previewConfig.dimension.regime === 'swarm'
      ? 'bg-[#FEF3C7] text-[#B45309] border-[#D97706]'
      : previewConfig.dimension.regime === 'elite'
        ? 'bg-[#FFE4E6] text-[#BE123C] border-[#E11D48]'
        : 'bg-[#F4F4F5] text-[#18181B] border-[#52525B]';

  return (
    <div className="relative w-screen h-screen min-h-[100dvh] overflow-hidden bg-[#0e0e10] text-[#0E0E10] select-none touch-none">
      {/* Isolated WebGL Mount — zero backdrop-blur overlays above, full physical screen height */}
      <div
        ref={canvasMountRef}
        className="webgl-canvas-mount z-0 pointer-events-none"
      />

      {/* Low HP (<= 50%) Crimson Edge Vignette */}
      {status !== 'TITLE_MENU' &&
        status !== 'CONSTELLATION' &&
        status !== 'INTRO_CURTAIN' &&
        lowHpSeverity > 0 && (
          <div
            className="fixed inset-0 z-10 pointer-events-none transition-opacity duration-200"
            style={{
              opacity: 0.22 + lowHpSeverity * 0.68,
              background:
                'radial-gradient(ellipse at center, transparent 48%, rgba(190, 18, 60, 0.32) 78%, rgba(136, 19, 55, 0.78) 100%)',
              boxShadow: 'inset 0 0 64px rgba(190, 18, 60, 0.55)',
            }}
          />
        )}

      {/* Pure White Obliteration Flash Overlay for 0 HP Tesseract Destruction Cinematic */}
      <div
        ref={deathFlashRef}
        className="fixed inset-0 z-40 pointer-events-none bg-[#FFFFFF]"
        style={{ opacity: 0 }}
      />

      {/* Ephemeral Debug Sandbox Warning Banner */}
      {debugSandbox && (
        <div className="fixed top-[max(0.5rem,env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-[105] flex items-center gap-2 bg-[#FEF3C7] text-[#78350F] border-2 border-[#D97706] shadow-[0_3px_0_#92400E] px-3 py-1 text-[11px] font-mono font-extrabold max-w-[94vw]">
          <span className="truncate">
            MODE DEBUG · Compte déconnecté & anonymisé · Recharger (F5) pour rejouer normalement
          </span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-2 py-0.5 bg-[#D97706] hover:bg-[#B45309] text-[#FFFFFF] border border-[#0E0E10] text-[10px] font-extrabold shrink-0 cursor-pointer"
          >
            F5 · Recharger
          </button>
        </div>
      )}

      <AnimatePresence>
      {devToast && (
        <motion.div
          key={devToast}
          initial={{ opacity: 0, y: -12, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className={`fixed ${
            debugSandbox
              ? 'top-[max(3rem,calc(env(safe-area-inset-top,0px)+2.5rem))]'
              : 'top-[max(1rem,calc(env(safe-area-inset-top,0px)+0.5rem))]'
          } left-1/2 -translate-x-1/2 z-50 bg-[#0E0E10] text-[#FFFFFF] border-[2.5px] border-[#FFFFFF] shadow-[0_4px_0_#0E0E10] px-4 py-1.5 text-xs font-mono font-extrabold pointer-events-none whitespace-nowrap`}
        >
          {devToast}
        </motion.div>
      )}
      {coopAfkWarnSec !== null && (
        <motion.div
          key="coop-afk-warn"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          className="fixed top-[max(3.5rem,calc(env(safe-area-inset-top,0px)+3rem))] left-1/2 -translate-x-1/2 z-50 bg-[#FEF3C7] text-[#92400E] border-[2.5px] border-[#D97706] shadow-[0_4px_0_#0E0E10] px-4 py-1.5 text-xs font-mono font-extrabold pointer-events-none whitespace-nowrap"
        >
          {lang === 'fr'
            ? `AFK Co-op · Déconnexion dans ${coopAfkWarnSec}s — bougez pour rester`
            : `Co-op AFK · Disconnecting in ${coopAfkWarnSec}s — move to stay`}
        </motion.div>
      )}
      </AnimatePresence>

      {/* ============================================================
          MINIMAL DARK VOID CURTAIN BEFORE "COMMENCER"
         ============================================================ */}
      <AnimatePresence>
      {status === 'INTRO_CURTAIN' && (
        <motion.div
          key="intro-curtain"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#050508] p-6"
        >
          <button
            type="button"
            onClick={() => startIntroCinematic('first_launch')}
            className="min-h-[48px] px-8 py-3 bg-[#09090D] hover:bg-[#E4E4E7] text-[#E4E4E7] hover:text-[#050508] border-2 border-[#E4E4E7]/85 hover:border-[#FFFFFF] font-mono text-xs sm:text-sm font-extrabold uppercase tracking-[0.28em] transition-all duration-200 cursor-pointer active:scale-[0.98]"
          >
            {t('introBegin')}
          </button>
        </motion.div>
      )}
      </AnimatePresence>

      {/* ============================================================
          TITLE MENU OVERLAY — Desktop Side Docks + Open-Center Mobile Frame
         ============================================================ */}
      {(status === 'TITLE_MENU' || menuExiting) && (
        <>
          {/* MOBILE / TABLET (< lg): Safe-Area Zero-Scroll Frame leaving center 3D Tesseract open */}
          <div className="fixed inset-0 z-30 lg:hidden flex flex-col justify-between safe-frame pointer-events-none">
            {/* Slim Top Header Strip (Below Dynamic Island) */}
            <header
              className={`bg-[#F7F7F5]/95 border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] px-2.5 sm:px-3 py-2 [@media(max-height:500px)]:py-1.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-2 ${
                menuExiting
                  ? 'pointer-events-none ui-dock-left-out'
                  : 'pointer-events-auto ui-panel-enter'
              }`}
            >
              {/* Row 1 (Portrait) / Left Block (Landscape & Tablet): Title + Version + Level */}
              <div className="min-w-0 flex-1 flex flex-col gap-1">
                <div className="flex items-center justify-between sm:justify-start gap-1 min-[400px]:gap-1.5 min-w-0">
                  <div className="flex items-center gap-1 min-[400px]:gap-1.5 min-w-0">
                    <h1 className="font-[family-name:var(--font-display)] text-[12.5px] min-[400px]:text-[13.5px] sm:text-sm font-extrabold tracking-[-0.02em] text-[#0E0E10] leading-none whitespace-nowrap">
                      MAGIC GEOMETRY
                    </h1>
                    <span className="px-1 min-[400px]:px-1.5 py-[2px] bg-[#FFFFFF] border border-[#0E0E10] shadow-[0_1px_0_#0E0E10] text-[8.5px] min-[400px]:text-[9px] font-mono font-extrabold tracking-tight text-[#3F3F46] tabular-nums leading-none shrink-0">
                      {GAME_VERSION}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playUiModal(true);
                      setMobileDimOpen(false);
                      setRoadmapOpen(true);
                    }}
                    aria-label={`Open Level Roadmap, Level ${progression.level}`}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border border-[#0E0E10] shadow-[0_1.5px_0_#0E0E10] text-[10px] font-mono font-extrabold tabular-nums shrink-0 transition-colors"
                  >
                    <span>Lv.{progression.level}</span>
                    <span className="text-[9px] opacity-75">▸</span>
                    <NotifyBadge count={unseenInfo.roadmapCount} tone="amber" className="h-[14px] min-w-[14px] px-1 text-[8px]" />
                  </button>
                </div>

                {/* Desktop/Landscape inline XP + Arena sub-row */}
                <div className="hidden sm:flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playUiModal(true);
                      setMobileDimOpen(false);
                      setRoadmapOpen(true);
                    }}
                    aria-label="Open Level Roadmap"
                    className="flex-1 max-w-[108px] h-2 bg-[#FFFFFF] border border-[#0E0E10] overflow-hidden cursor-pointer"
                  >
                    <div
                      className="h-full prism-spectrum-bar"
                      style={{ width: `${levelProgress.pct}%` }}
                    />
                  </button>
                  <span className="text-[10px] font-mono font-bold text-[#4C4E54] flex items-center gap-1 truncate">
                    <span
                      className="w-2 h-2 border border-[#0E0E10] shrink-0"
                      style={{ backgroundColor: accentHex }}
                    />
                    <span className="truncate">
                      {getSpawnArenaDef(progression.selectedArena).name}
                    </span>
                  </span>
                </div>
              </div>

              {/* Row 2 (Portrait) / Right Block (Landscape & Tablet): Arena + XP + Action Icons */}
              <div className="flex items-center justify-between sm:justify-end gap-2 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-[#0E0E10]/15 shrink-0">
                {/* Portrait-only XP + Arena */}
                <div className="flex sm:hidden flex-col gap-1 min-w-0 flex-1 pr-1">
                  <span className="text-[10px] font-mono font-bold text-[#4C4E54] flex items-center gap-1 truncate">
                    <span
                      className="w-2 h-2 border border-[#0E0E10] shrink-0"
                      style={{ backgroundColor: accentHex }}
                    />
                    <span className="truncate">
                      {getSpawnArenaDef(progression.selectedArena).name}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playUiModal(true);
                      setMobileDimOpen(false);
                      setRoadmapOpen(true);
                    }}
                    aria-label="Open Level Roadmap"
                    className="w-full max-w-[120px] h-2 bg-[#FFFFFF] border border-[#0E0E10] overflow-hidden cursor-pointer"
                  >
                    <div
                      className="h-full prism-spectrum-bar"
                      style={{ width: `${levelProgress.pct}%` }}
                    />
                  </button>
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDimOpen(false);
                      setForgePeek3D(false);
                      setCustomTab('tesseract');
                      setCustomOpen(true);
                    }}
                    aria-label="Tesseract Appearance"
                    className="relative w-9 h-9 sm:w-11 sm:h-11 [@media(max-height:500px)]:w-9 [@media(max-height:500px)]:h-9 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] flex items-center justify-center"
                  >
                    <span
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 border border-[#0E0E10] ${
                        progression.enchantEnabled ? 'enchant-swatch-glint' : ''
                      }`}
                      style={{
                        backgroundColor: getTesseractColorDef(progression.selectedTesseractColor).css,
                      }}
                    />
                    {unseenInfo.hypercubeCount > 0 && (
                      <NotifyBadge
                        count={unseenInfo.hypercubeCount}
                        className="absolute -top-1.5 -right-1.5"
                      />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playUiModal(true);
                      setMobileDimOpen(false);
                      setLeaderboardInitialTab('v2_relay');
                      setLeaderboardOpen(true);
                    }}
                    aria-label={t('coopBtn')}
                    className="relative w-9 h-9 sm:w-11 sm:h-11 [@media(max-height:500px)]:w-9 [@media(max-height:500px)]:h-9 bg-[#0E0E10] text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] flex items-center justify-center"
                  >
                    <Users size={15} strokeWidth={2.2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playUiModal(true);
                      setMobileDimOpen(false);
                      setLeaderboardInitialTab('global');
                      setLeaderboardOpen(true);
                    }}
                    aria-label={t('leaderboardBtn')}
                    className="relative w-9 h-9 sm:w-11 sm:h-11 [@media(max-height:500px)]:w-9 [@media(max-height:500px)]:h-9 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] flex items-center justify-center"
                  >
                    <Trophy size={15} strokeWidth={2.2} />
                    {effectiveCloudUser && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-[#059669] border border-[#0E0E10]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={muted ? t('soundMuted') : t('soundUnmuted')}
                    className="w-9 h-9 sm:w-11 sm:h-11 [@media(max-height:500px)]:w-9 [@media(max-height:500px)]:h-9 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] flex items-center justify-center"
                  >
                    <UiIcon kind={muted ? 'sound_off' : 'sound_on'} size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playUiClick();
                      setSettingsOpen(true);
                    }}
                    aria-label={t('settings')}
                    className="w-9 h-9 sm:w-11 sm:h-11 [@media(max-height:500px)]:w-9 [@media(max-height:500px)]:h-9 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] flex items-center justify-center"
                  >
                    <UiIcon kind="settings" size={15} />
                  </button>
                </div>
              </div>
            </header>

            {/* Open Center Stage — 100% Clear for the Live 3D Tesseract */}
            <div className="flex-1 pointer-events-none" aria-hidden="true" />

            {/* Compact Thumb-Zone Bottom Dock (Above Home Indicator) */}
            <div
              className={`space-y-2 [@media(max-height:500px)]:space-y-1.5 max-w-2xl w-full mx-auto ${
                menuExiting
                  ? 'pointer-events-none ui-dock-right-out'
                  : 'pointer-events-auto ui-panel-delay-1'
              }`}
            >
              {/* Collapsible Compact Dimension Drawer */}
              <AnimatePresence>
              {mobileDimOpen && (
                <motion.div
                  key="mobile-dim-drawer"
                  initial={{ opacity: 0, y: 12, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.98 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-[#F7F7F5] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-[#0E0E10]">
                      Dimension · {previewConfig.dimension.regimeLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobileDimOpen(false)}
                      aria-label="Close dimension"
                      className="w-9 h-9 bg-[#FFFFFF] border-2 border-[#0E0E10] flex items-center justify-center"
                    >
                      <UiIcon kind="close" size={14} />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={dimensionInput}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setDimensionInput(val);
                        setIsCustomSeed(val.trim().length > 0);
                      }}
                      placeholder="NOVA-418, CHAOS..."
                      aria-label="Dimension seed word"
                      className="flex-1 min-w-0 h-10 px-2.5 bg-[#FFFFFF] border-2 border-[#0E0E10] text-base sm:text-sm font-mono font-extrabold text-[#0E0E10] uppercase"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setDimensionInput(generateDimensionWord());
                        setIsCustomSeed(true);
                      }}
                      className="h-10 px-3 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] text-xs font-extrabold flex items-center gap-1.5 shrink-0"
                    >
                      <UiIcon kind="dice" size={14} />
                      <span>Random</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['auto', 'Auto'],
                        ['swarm', 'Swarm ×2'],
                        ['elite', 'Elite++'],
                      ] as const
                    ).map(([val, label]) => {
                      const active = regimeOverride === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setRegimeOverride(val)}
                          className={`h-9 border-2 border-[#0E0E10] text-[11px] font-extrabold whitespace-nowrap ${
                            active
                              ? val === 'swarm'
                                ? 'bg-[#D97706] text-[#FFFFFF]'
                                : val === 'elite'
                                  ? 'bg-[#E11D48] text-[#FFFFFF]'
                                  : 'bg-[#18181B] text-[#FFFFFF]'
                              : 'bg-[#FFFFFF] text-[#0E0E10]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
              </AnimatePresence>

              {/* Direct Arena Carousel Bar + 5-Weapon Strip + Primary Play CTA (Mobile) */}
              <div className="bg-[#F7F7F5]/95 border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-1.5 space-y-1.5 [@media(max-height:500px)]:space-y-1">
                {(() => {
                  const ca = SPAWN_ARENAS[carouselArenaIdx] ?? SPAWN_ARENAS[0];
                  const caUnlocked = progression.level >= ca.unlockLevel;
                  const caActive = progression.selectedArena === ca.id;
                  const selectIdx = (nextIdx: number) => {
                    const wrapped = (nextIdx + SPAWN_ARENAS.length) % SPAWN_ARENAS.length;
                    setCarouselArenaIdx(wrapped);
                    const target = SPAWN_ARENAS[wrapped];
                    gameAudio.playUiClick();
                    if (target && progression.level >= target.unlockLevel) {
                      updateProgression({ selectedArena: target.id });
                      acknowledgeUnlockKeys([getUnlockKey('arena', target.id)]);
                    }
                  };
                  return (
                    <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] p-1.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => selectIdx(carouselArenaIdx - 1)}
                        aria-label="Previous arena"
                        className="w-7 h-8 bg-[#F5F5F3] active:bg-[#0E0E10] active:text-[#FFFFFF] border border-[#0E0E10] flex items-center justify-center shrink-0"
                      >
                        <ChevronLeft size={14} strokeWidth={2.5} />
                      </button>
                      <ArenaPreviewGlyph arenaId={ca.id} accentCss={ca.accentCss} locked={!caUnlocked} compact />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-extrabold text-[#0E0E10] truncate">
                            {ca.name}
                          </span>
                          <span
                            className={`px-1.5 py-[1px] border border-[#0E0E10] text-[9px] font-mono font-black shrink-0 ${
                              ca.accountXpPct >= 600
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : ca.accountXpPct > 100
                                  ? 'bg-[#DCFCE7] text-[#166534]'
                                  : 'bg-[#F4F4F5] text-[#27272A]'
                            }`}
                          >
                            XP {ca.accountXpPct}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-0.5">
                          <span className="text-[9px] font-mono font-bold text-[#52525B] truncate">
                            {!caUnlocked
                              ? `Niv. ${ca.unlockLevel} requis`
                              : caActive
                                ? `${ca.difficultyBadge} · Active`
                                : ca.difficultyBadge}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {SPAWN_ARENAS.map((a, idx) => (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => selectIdx(idx)}
                                aria-label={a.name}
                                className={`h-1.5 transition-all border border-[#0E0E10] ${
                                  idx === carouselArenaIdx
                                    ? 'w-3.5 bg-[#0E0E10]'
                                    : progression.level >= a.unlockLevel
                                      ? 'w-1.5 bg-[#D4D4D8]'
                                      : 'w-1.5 bg-[#F4F4F5] opacity-50'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => selectIdx(carouselArenaIdx + 1)}
                        aria-label="Next arena"
                        className="w-7 h-8 bg-[#F5F5F3] active:bg-[#0E0E10] active:text-[#FFFFFF] border border-[#0E0E10] flex items-center justify-center shrink-0"
                      >
                        <ChevronRight size={14} strokeWidth={2.5} />
                      </button>
                    </div>
                  );
                })()}
                <div className="grid grid-cols-5 gap-1">
                  {FIVE_STARTER_WEAPONS.map((id) => {
                    const unlocked = isStarterWeaponUnlocked(id, progression.level);
                    const reqLvl = STARTER_UNLOCK_LEVELS[id];
                    const active = selectedWeapon === id && unlocked;
                    const def = WEAPON_DEFS[id];
                    const wColor = STARTER_COLORS[id];
                    const starterKey = getUnlockKey('starter', id);
                    const isUnseen = unlocked && unseenInfo.unseenKeys.has(starterKey);
                    const wRarity = def.rarity ?? 'common';
                    return (
                      <ChromeTiltButton
                        key={id}
                        tiltDeg={7}
                        disabled={!unlocked}
                        data-tier={unlocked ? wRarity : undefined}
                        onClick={() => {
                          if (!unlocked) return;
                          setSelectedWeapon(id);
                          acknowledgeUnlockKeys([starterKey]);
                        }}
                        aria-label={def.shortName}
                        aria-pressed={active}
                        style={active ? { backgroundColor: wColor } : undefined}
                        className={`relative min-h-[46px] [@media(max-height:500px)]:min-h-[38px] border-2 flex flex-col items-center justify-center gap-0.5 transition-all px-0.5 ${
                          !unlocked
                            ? 'bg-[#E4E4E7] border-[#A1A1AA] text-[#71717A] opacity-75'
                            : active
                              ? 'text-[#FFFFFF] border-[#0E0E10] shadow-[0_2px_0_#0E0E10]'
                              : 'metallic-rarity-panel text-[#0E0E10] border-[#0E0E10]'
                        }`}
                      >
                        {isUnseen && (
                          <NotifyBadge
                            label="NEW"
                            tone="amber"
                            className="absolute -top-2 -right-1 h-[14px] min-w-[14px] px-1 text-[7px] z-10"
                          />
                        )}
                        <WeaponIcon id={id} size={17} tone={active ? 'light' : 'dark'} />
                        <span className="text-[10px] font-mono font-extrabold leading-none whitespace-nowrap">
                          {!unlocked ? `Lv.${reqLvl}` : MOBILE_STARTER_LABELS[id]}
                        </span>
                      </ChromeTiltButton>
                    );
                  })}
                </div>

                {/* Primary Play CTA + Compact Dimension Button */}
                <div className="grid grid-cols-[1fr_auto] gap-1.5">
                  <ChromeTiltButton
                    tiltDeg={6}
                    onClick={() => startRun()}
                    style={{ backgroundColor: accentHex }}
                    className="cta-prism-sweep h-12 [@media(max-height:500px)]:h-10 px-4 text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <UiIcon kind="play" size={15} />
                    <span>{t('play')}</span>
                  </ChromeTiltButton>
                  <button
                    type="button"
                    onClick={() => setMobileDimOpen((v) => !v)}
                    aria-expanded={mobileDimOpen}
                    className={`h-12 [@media(max-height:500px)]:h-10 px-3 border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-[11px] font-mono font-extrabold flex items-center gap-1.5 whitespace-nowrap ${
                      mobileDimOpen
                        ? 'bg-[#18181B] text-[#FFFFFF]'
                        : 'bg-[#FFFFFF] text-[#0E0E10]'
                    }`}
                  >
                    <UiIcon kind="dice" size={14} />
                    <span className="max-w-[82px] truncate">{dimensionInput || 'AUTO'}</span>
                  </button>
                </div>
              </div>

              {/* Slim 3-Destination Bottom Navigation */}
              <nav aria-label="Mobile navigation" className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileDimOpen(false);
                    setForgePeek3D(false);
                    setCustomOpen(true);
                  }}
                  className="relative h-11 [@media(max-height:500px)]:h-9 px-1.5 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] text-[11px] font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-[#0E0E10] shrink-0"
                    style={{
                      backgroundColor: getEnergyColorDef(progression.selectedEnergyColor).css,
                    }}
                  />
                  <span>{t('tabArenas').split('&')[0].trim()}</span>
                  {unseenInfo.forgeCount > 0 && (
                    <NotifyBadge
                      count={unseenInfo.forgeCount}
                      className="h-[15px] min-w-[15px] px-1 text-[8px]"
                    />
                  )}
                </button>
                <ChromeTiltButton
                  tiltDeg={6}
                  data-tier="rare"
                  onClick={() => openConstellation('TITLE_MENU')}
                  className="relative h-11 [@media(max-height:500px)]:h-9 px-1.5 metallic-rarity-panel border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] text-[11px] font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <MeritOrbVisual
                    tier={
                      merits.reserve.ultimate > 0
                        ? 'ultimate'
                        : merits.reserve.powerful > 0
                          ? 'powerful'
                          : 'normal'
                    }
                    size={13}
                  />
                  <span>
                    {t('catConstellation')}
                    {merits.killBank >= MERIT_KILLS_COST
                      ? ` +${Math.floor(merits.killBank / MERIT_KILLS_COST)}`
                      : ''}
                  </span>
                  {unseenInfo.constellationsCount > 0 && (
                    <NotifyBadge
                      count={unseenInfo.constellationsCount}
                      tone="cyan"
                      className="h-[15px] min-w-[15px] px-1 text-[8px]"
                    />
                  )}
                </ChromeTiltButton>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDimOpen(false);
                    setCodexOpen(true);
                  }}
                  className="relative h-11 [@media(max-height:500px)]:h-9 px-1.5 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] text-[11px] font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <UiIcon kind="codex" size={13} />
                  <span>{t('codex')}</span>
                  {unseenInfo.codexTotalCount > 0 && (
                    <NotifyBadge
                      count={unseenInfo.codexTotalCount}
                      tone="amber"
                      className="h-[15px] min-w-[15px] px-1 text-[8px]"
                    />
                  )}
                </button>
              </nav>
            </div>
          </div>

          {/* DESKTOP (>= lg): Vertical Side Docks Framing Center Tesseract */}
          <div className="fixed inset-0 z-30 hidden lg:flex overflow-hidden flex-row items-stretch justify-between gap-4 p-6 pointer-events-none">
          {/* LEFT VERTICAL DOCK: Brand, Play CTA, Navigation & Career */}
          <aside
            className={`w-full lg:w-[314px] xl:w-[330px] shrink-0 flex flex-col justify-between gap-3 ${
              menuExiting
                ? 'pointer-events-none ui-dock-left-out'
                : 'pointer-events-auto ui-panel-enter'
            }`}
          >
            {/* Primary Brand & Launch Plinth */}
            <div className="bg-[#F7F7F5] border-[3px] border-[#0E0E10] chromatic-plinth ring-1 ring-inset ring-white overflow-hidden">
              <div className="h-2 w-full border-b-[2.5px] border-[#0E0E10] prism-spectrum-bar" />
              <div className="p-4 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <h1 className="font-[family-name:var(--font-display)] text-[13px] xl:text-[13.5px] font-extrabold tracking-[-0.03em] text-[#0E0E10] leading-none whitespace-nowrap chromatic-title">
                        MAGIC GEOMETRY
                      </h1>
                      <span className="px-1.5 py-[2px] bg-[#FFFFFF] border border-[#0E0E10] shadow-[0_1.5px_0_#0E0E10] text-[9px] font-mono font-extrabold tracking-tight text-[#3F3F46] tabular-nums leading-none shrink-0">
                        {GAME_VERSION}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.playUiModal(true);
                        setRoadmapOpen(true);
                      }}
                      title="Open visual Level Roadmap (Lv. 1–100)"
                      className="mt-2 w-full p-1.5 bg-[#FFFFFF] hover:bg-[#ECECE8] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] transition-all text-left group"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] font-mono font-extrabold text-[#0E0E10] tabular-nums truncate">
                          {progression.level >= MAX_ACCOUNT_LEVEL
                            ? `Lv. 100 · ${levelProgress.totalXp.toLocaleString()} XP`
                            : `Lv. ${progression.level}/100`}
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <NotifyBadge count={unseenInfo.roadmapCount} tone="amber" className="h-[15px] min-w-[15px] px-1 text-[8px]" />
                          <span className="text-[9px] font-mono font-extrabold uppercase tracking-wider text-[#52525B] group-hover:text-[#0E0E10]">
                            {t('roadmapShort')} ›
                          </span>
                        </span>
                      </div>
                      <div className="w-full h-2 bg-[#E4E4E7] border border-[#0E0E10] overflow-hidden">
                        <div
                          className="h-full prism-spectrum-bar transition-all duration-300"
                          style={{ width: `${levelProgress.pct}%` }}
                        />
                      </div>
                      {progression.level >= MAX_ACCOUNT_LEVEL && (
                        <div className="mt-1 text-[9px] font-mono font-bold text-[#52525B] tabular-nums truncate">
                          {levelProgress.totalXp.toLocaleString()} / {levelProgress.nextThresholdXp.toLocaleString()} XP
                        </div>
                      )}
                    </button>
                  </div>
                </div>

                {/* Direct Arena Carousel Card above Play CTA */}
                {(() => {
                  const ca = SPAWN_ARENAS[carouselArenaIdx] ?? SPAWN_ARENAS[0];
                  const caUnlocked = progression.level >= ca.unlockLevel;
                  const caActive = progression.selectedArena === ca.id;
                  const caKey = getUnlockKey('arena', ca.id);
                  const caUnseen = caUnlocked && unseenInfo.unseenKeys.has(caKey);
                  const activeArenaName = getSpawnArenaDef(progression.selectedArena).name;
                  const selectIdx = (nextIdx: number) => {
                    const wrapped = (nextIdx + SPAWN_ARENAS.length) % SPAWN_ARENAS.length;
                    setCarouselArenaIdx(wrapped);
                    const target = SPAWN_ARENAS[wrapped];
                    gameAudio.playUiClick();
                    if (target && progression.level >= target.unlockLevel) {
                      updateProgression({ selectedArena: target.id });
                      acknowledgeUnlockKeys([getUnlockKey('arena', target.id)]);
                    }
                  };
                  return (
                    <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-2 space-y-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[9px] font-mono font-extrabold uppercase tracking-wider text-[#52525B]">
                          {lang === 'fr' ? 'Arène' : 'Arena'} {carouselArenaIdx + 1}/{SPAWN_ARENAS.length}
                        </span>
                        <div className="flex items-center gap-1">
                          {caUnseen && <NotifyBadge label="NEW" tone="amber" className="h-[14px] px-1 text-[7px]" />}
                          <span
                            className={`px-1.5 py-[1px] border border-[#0E0E10] text-[9.5px] font-mono font-black tabular-nums ${
                              ca.accountXpPct >= 900
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : ca.accountXpPct >= 300
                                  ? 'bg-[#DCFCE7] text-[#166534]'
                                  : 'bg-[#F4F4F5] text-[#18181B]'
                            }`}
                          >
                            XP {ca.accountXpPct}%
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => selectIdx(carouselArenaIdx - 1)}
                          aria-label="Previous arena"
                          className="w-7 h-10 bg-[#F5F5F3] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border-2 border-[#0E0E10] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                        >
                          <ChevronLeft size={14} strokeWidth={2.5} />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (caUnlocked) {
                              updateProgression({ selectedArena: ca.id });
                              acknowledgeUnlockKeys([caKey]);
                              gameAudio.playUiSelect();
                            }
                          }}
                          className={`flex-1 min-w-0 flex items-center gap-2 text-left px-1.5 py-1 border border-[#0E0E10]/20 ${
                            caUnlocked ? 'bg-[#F8F8F6] hover:bg-[#ECECE8] cursor-pointer' : 'bg-[#F4F4F5] cursor-default'
                          }`}
                        >
                          <ArenaPreviewGlyph arenaId={ca.id} accentCss={ca.accentCss} locked={!caUnlocked} />
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-extrabold text-[#0E0E10] truncate leading-tight">
                              {ca.name}
                            </div>
                            <div className="text-[9.5px] font-mono text-[#52525B] truncate mt-0.5">
                              {!caUnlocked
                                ? `${lang === 'fr' ? 'Débloqué Niv.' : 'Unlocks Lv.'} ${ca.unlockLevel}`
                                : ca.difficultyBadge}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => selectIdx(carouselArenaIdx + 1)}
                          aria-label="Next arena"
                          className="w-7 h-10 bg-[#F5F5F3] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border-2 border-[#0E0E10] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                        >
                          <ChevronRight size={14} strokeWidth={2.5} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          {SPAWN_ARENAS.map((a, idx) => {
                            const unlockedItem = progression.level >= a.unlockLevel;
                            const isCur = idx === carouselArenaIdx;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => selectIdx(idx)}
                                title={`${a.name} · XP ${a.accountXpPct}%${unlockedItem ? '' : ` (Lv.${a.unlockLevel})`}`}
                                aria-label={a.name}
                                style={isCur && unlockedItem ? { backgroundColor: a.accentCss } : undefined}
                                className={`h-2 border border-[#0E0E10] transition-all cursor-pointer ${
                                  isCur
                                    ? unlockedItem
                                      ? 'w-5'
                                      : 'w-5 bg-[#71717A]'
                                    : unlockedItem
                                      ? 'w-2.5 bg-[#E4E4E7] hover:bg-[#0E0E10]'
                                      : 'w-2.5 bg-[#F4F4F5] opacity-45'
                                }`}
                              />
                            );
                          })}
                        </div>
                        <span className="text-[9px] font-mono font-bold text-[#52525B] truncate">
                          {!caUnlocked
                            ? `${lang === 'fr' ? 'Active' : 'Active'}: ${activeArenaName}`
                            : caActive
                              ? ca.passiveSummary
                              : ''}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-2.5">
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <ChromeTiltButton
                      tiltDeg={7.5}
                      onClick={() => startRun()}
                      style={{ backgroundColor: accentHex }}
                      className="cta-prism-sweep w-full min-h-[48px] px-4 text-[#FFFFFF] border-[3px] border-[#0E0E10] shadow-[0_5px_0_#0E0E10] hover:brightness-110 active:translate-y-[3px] active:shadow-[0_2px_0_#0E0E10] text-sm font-extrabold tracking-tight flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer"
                    >
                      <UiIcon kind="play" size={16} />
                      <span>{t('play')}</span>
                    </ChromeTiltButton>
                    <ChromeTiltButton
                      tiltDeg={7.5}
                      onClick={() => {
                        gameAudio.playUiModal(true);
                        setLeaderboardInitialTab('v2_relay');
                        setLeaderboardOpen(true);
                      }}
                      title={t('coopTab')}
                      className="min-h-[48px] px-3 bg-[#0E0E10] hover:bg-[#27272A] text-[#FFFFFF] border-[3px] border-[#0E0E10] shadow-[0_5px_0_#0E0E10] active:translate-y-[3px] active:shadow-[0_2px_0_#0E0E10] text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap"
                    >
                      <Users size={15} strokeWidth={2.3} />
                      <span>{t('coopBtn')}</span>
                    </ChromeTiltButton>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setForgePeek3D(false);
                      setCustomTab('tesseract');
                      setCustomOpen(true);
                    }}
                    className="w-full min-h-[40px] px-3.5 bg-[#FFFFFF] hover:bg-[#ECECE8] text-[#0E0E10] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold flex items-center justify-between gap-2 transition-all"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-3.5 h-3.5 border border-[#0E0E10] shrink-0 ${
                          progression.enchantEnabled ? 'enchant-swatch-glint' : ''
                        }`}
                        style={{
                          backgroundColor: getTesseractColorDef(progression.selectedTesseractColor)
                            .css,
                        }}
                      />
                      <span className="truncate">
                        {getTesseractColorDef(progression.selectedTesseractColor).name}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {unseenInfo.hypercubeCount > 0 && (
                        <NotifyBadge count={unseenInfo.hypercubeCount} />
                      )}
                      <span className="font-mono text-[10px] text-[#52525B]">
                        {getTesseractMaterialDef(progression.selectedTesseractMaterial).name}
                      </span>
                    </span>
                  </button>
                </div>

                <div className="pt-3 border-t-2 border-[#0E0E10]/15 grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] font-bold text-[#52525B]">{t('bestTime')}</div>
                    <div className="text-xs font-extrabold text-[#18181B]">
                      {formatClock(career.bestTimeSec)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-[#52525B]">{t('kills')}</div>
                    <div className="text-xs font-extrabold text-[#BE123C]">{career.bestKills}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-[#52525B]">{t('colossiSlainLabel')}</div>
                    <div className="text-xs font-extrabold text-[#B45309]">{career.bestBosses}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Vertical Navigation Stack */}
            <nav
              aria-label="Main navigation"
              className="flex flex-col gap-2"
            >
              <ChromeTiltButton
                tiltDeg={6.5}
                onClick={() => {
                  setForgePeek3D(false);
                  setCustomOpen(true);
                }}
                className="w-full min-h-[44px] px-3.5 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] hover:-translate-y-[1px] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold flex items-center justify-between gap-2 transition-all whitespace-nowrap"
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className="w-3 h-3 rounded-full border border-[#0E0E10] shrink-0"
                    style={{
                      backgroundColor: getEnergyColorDef(progression.selectedEnergyColor).css,
                    }}
                  />
                  <span>{t('forgeTitle')}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <NotifyBadge count={unseenInfo.forgeCount} />
                  <span className="font-mono text-[10px] opacity-65">5</span>
                </span>
              </ChromeTiltButton>

              <ChromeTiltButton
                tiltDeg={6.5}
                onClick={() => openConstellation('TITLE_MENU')}
                className="w-full min-h-[44px] px-3.5 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] hover:-translate-y-[1px] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold flex items-center justify-between gap-2 transition-all whitespace-nowrap group"
              >
                <span className="flex items-center gap-2">
                  <MeritOrbVisual
                    tier={
                      merits.reserve.ultimate > 0
                        ? 'ultimate'
                        : merits.reserve.powerful > 0
                          ? 'powerful'
                          : 'normal'
                    }
                    size={16}
                  />
                  <span>{t('catConstellation')}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <NotifyBadge count={unseenInfo.constellationsCount} tone="cyan" />
                  <span className="font-mono text-[10px] tabular-nums opacity-80">
                    {merits.killBank >= MERIT_KILLS_COST
                      ? `+${Math.floor(merits.killBank / MERIT_KILLS_COST)}`
                      : `${merits.killBank}/${MERIT_KILLS_COST}`}
                  </span>
                </span>
              </ChromeTiltButton>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playUiModal(true);
                  setLeaderboardInitialTab('global');
                  setLeaderboardOpen(true);
                }}
                className="w-full min-h-[44px] px-3.5 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] hover:-translate-y-[1px] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold flex items-center justify-between gap-2 transition-all whitespace-nowrap"
              >
                <span className="flex items-center gap-2">
                  <Trophy size={15} strokeWidth={2.3} />
                  <span>{t('leaderboardBtn')}</span>
                </span>
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 border border-[#0E0E10] ${
                    effectiveCloudUser
                      ? 'bg-[#ECFDF5] text-[#065F46]'
                      : 'bg-[#F4F4F5] text-[#52525B]'
                  }`}
                >
                  {debugSandbox ? 'DEBUG' : effectiveCloudUser ? 'SYNC' : 'GOOGLE'}
                </span>
              </button>

              <div className="grid grid-cols-[1fr_40px_40px] gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playUiModal(true);
                    setCodexOpen(true);
                  }}
                  className="min-h-[42px] px-2 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#F5F5F3] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-[11px] font-extrabold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
                >
                  <UiIcon kind="codex" size={14} />
                  <span>{t('codex')}</span>
                  <NotifyBadge count={unseenInfo.codexTotalCount} tone="amber" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? t('soundMuted') : t('soundUnmuted')}
                  className="h-[42px] w-[40px] bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#F5F5F3] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] flex items-center justify-center transition-all shrink-0"
                >
                  <UiIcon kind={muted ? 'sound_off' : 'sound_on'} size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playUiClick();
                    setSettingsOpenCredits(false);
                    setSettingsOpen(true);
                  }}
                  aria-label={t('settings')}
                  className="h-[42px] w-[40px] bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#F5F5F3] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] flex items-center justify-center transition-all shrink-0"
                >
                  <UiIcon kind="settings" size={17} />
                </button>
              </div>
              <div className="flex items-center justify-between px-0.5 pt-0.5">
                <span className="text-[10px] font-mono text-[#52525B]/75">
                  Magic Geometry · {GAME_VERSION}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playUiClick();
                    setSettingsOpenCredits(true);
                    setSettingsOpen(true);
                  }}
                  className="text-[10px] font-mono font-semibold text-[#52525B]/80 hover:text-[#0E0E10] underline-offset-2 hover:underline transition-colors cursor-pointer"
                >
                  {t('creditsLink')}
                </button>
              </div>
            </nav>
          </aside>

          {/* CENTER VIEWPORT WINDOW — Completely open for the 3D Tesseract */}
          <div className="hidden lg:block flex-1 pointer-events-none" aria-hidden="true" />

          {/* RIGHT VERTICAL DOCK: Starter Weapon & Dimension Synthesizer */}
          <aside
            className={`w-full lg:w-[298px] xl:w-[316px] shrink-0 flex flex-col justify-between gap-3 ${
              menuExiting
                ? 'pointer-events-none ui-dock-right-out'
                : 'pointer-events-auto ui-panel-delay-1'
            }`}
          >
            {/* Vertical Starter Weapon Panel */}
            <div
              data-tier={WEAPON_DEFS[selectedWeapon].rarity ?? 'common'}
              className="metallic-rarity-panel bg-[#F7F7F5] border-[3px] border-[#0E0E10] chromatic-plinth ring-1 ring-inset ring-white p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-extrabold text-[#0E0E10]">
                  <span>{t('starterTitle')}</span>
                  <NotifyBadge count={unseenInfo.startersCount} tone="amber" />
                </span>
                <span className="text-[11px] font-mono font-bold text-[#52525B]">
                  {Object.keys(ULTIMATE_VARIANTS_MAP).length} {t('ultimatesLabel')}
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                {FIVE_STARTER_WEAPONS.map((id) => {
                  const unlocked = isStarterWeaponUnlocked(id, progression.level);
                  const reqLvl = STARTER_UNLOCK_LEVELS[id];
                  const active = selectedWeapon === id && unlocked;
                  const def = WEAPON_DEFS[id];
                  const wColor = STARTER_COLORS[id];
                  const wRarity = def.rarity ?? 'common';
                  const starterKey = getUnlockKey('starter', id);
                  const isUnseen = unlocked && unseenInfo.unseenKeys.has(starterKey);
                  return (
                    <ChromeTiltButton
                      key={id}
                      tiltDeg={6}
                      disabled={!unlocked}
                      data-tier={unlocked && !active ? wRarity : undefined}
                      onClick={() => {
                        if (!unlocked) return;
                        setSelectedWeapon(id);
                        acknowledgeUnlockKeys([starterKey]);
                      }}
                      title={unlocked ? def.title : `${def.shortName} — Lv.${reqLvl}`}
                      aria-label={def.shortName}
                      aria-pressed={active}
                      style={active ? { backgroundColor: wColor } : undefined}
                      className={`w-full min-h-[40px] px-3 py-1.5 border-[2.5px] flex items-center justify-between gap-2.5 transition-all ${
                        !unlocked
                          ? 'bg-[#E4E4E7] border-[#A1A1AA] text-[#71717A] cursor-not-allowed'
                          : active
                            ? 'text-[#FFFFFF] border-[#0E0E10] shadow-[0_3px_0_#0E0E10]'
                            : 'metallic-rarity-panel text-[#0E0E10] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <WeaponIcon id={id} size={20} tone={active ? 'light' : 'dark'} />
                        <span className="text-xs font-extrabold tracking-tight truncate">
                          {def.shortName}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {isUnseen && <NotifyBadge label="NEW" tone="amber" />}
                        <span
                          className={`text-[10px] font-mono font-extrabold ${
                            active
                              ? 'text-[#FFFFFF]/85'
                              : !unlocked
                                ? 'text-[#52525B]'
                                : 'text-[#71717A]'
                          }`}
                        >
                          {!unlocked ? `Lv.${reqLvl}` : active ? t('equipped') : `${t('tierLabel')} ${reqLvl}`}
                        </span>
                      </span>
                    </ChromeTiltButton>
                  );
                })}
              </div>

              <p className="text-[11px] text-[#2F3136] leading-relaxed pt-1.5 border-t border-[#0E0E10]/15">
                <strong style={{ color: STARTER_COLORS[selectedWeapon] }}>
                  {WEAPON_DEFS[selectedWeapon].shortName}:
                </strong>{' '}
                {WEAPON_DEFS[selectedWeapon].description}
              </p>
            </div>

            {/* Vertical Dimension Synthesizer Panel */}
            <div className="bg-[#F7F7F5] border-[3px] border-[#0E0E10] chromatic-plinth ring-1 ring-inset ring-white p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#0E0E10]">
                  {t('dimensionSeed')}
                </span>
                <span
                  className={`px-1.5 py-0.5 border-2 text-[10px] font-mono font-extrabold ${regimeBadgeClass}`}
                >
                  {previewConfig.dimension.regimeLabel}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={dimensionInput}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    setDimensionInput(val);
                    setIsCustomSeed(val.trim().length > 0);
                  }}
                  placeholder="NOVA-418, CHAOS..."
                  aria-label={t('dimensionSeed')}
                  className="flex-1 min-w-0 h-10 px-2.5 bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[inset_0_2px_0_rgba(0,0,0,0.08)] text-xs font-mono font-extrabold text-[#0E0E10] tracking-wider uppercase"
                />
                <button
                  type="button"
                  onClick={() => {
                    setDimensionInput(generateDimensionWord());
                    setIsCustomSeed(true);
                  }}
                  aria-label={t('randomBtn')}
                  title={t('randomBtn')}
                  className="h-10 px-2.5 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                >
                  <UiIcon kind="dice" size={16} />
                  <span>{t('randomBtn')}</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['auto', 'Auto'],
                    ['swarm', 'Swarm ×2'],
                    ['elite', 'Elite++'],
                  ] as const
                ).map(([val, label]) => {
                  const active = regimeOverride === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRegimeOverride(val)}
                      aria-pressed={active}
                      className={`h-8 border-2 border-[#0E0E10] text-[11px] font-extrabold transition-all whitespace-nowrap ${
                        active
                          ? val === 'swarm'
                            ? 'bg-[#D97706] text-[#FFFFFF] shadow-[0_2px_0_#0E0E10]'
                            : val === 'elite'
                              ? 'bg-[#E11D48] text-[#FFFFFF] shadow-[0_2px_0_#0E0E10]'
                              : 'bg-[#18181B] text-[#FFFFFF] shadow-[0_2px_0_#0E0E10]'
                          : 'bg-[#FFFFFF] text-[#0E0E10] hover:bg-[#E6E6E3]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] px-2.5 py-2 text-[11px] space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold truncate" style={{ color: accentHex }}>
                    {previewConfig.dimension.title}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-extrabold shrink-0 ${
                      previewConfig.dimension.difficultyStars >= 5
                        ? 'text-[#BE123C]'
                        : previewConfig.dimension.difficultyStars === 4
                          ? 'text-[#B45309]'
                          : previewConfig.dimension.difficultyStars <= 2
                            ? 'text-[#15803D]'
                            : 'text-[#3F3F46]'
                    }`}
                  >
                    {previewConfig.dimension.difficultyLabel}
                  </span>
                </div>
                <div className="text-[#4C4E54] truncate">
                  {previewConfig.dimension.enemyFocusLabel} · Boss: {previewConfig.dimension.bossTitle}
                </div>
              </div>
            </div>
          </aside>
        </div>
        </>
      )}

      {/* ============================================================
          PLAYING INTERACTION SURFACE + 3D COLORED CARTOON HUD
         ============================================================ */}
      {status !== 'TITLE_MENU' && status !== 'CONSTELLATION' && status !== 'INTRO_CURTAIN' && (
        <>
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onLostPointerCapture={handlePointerUp}
            className={`fixed inset-0 z-10 touch-none select-none ${
              status === 'PLAYING' || (status === 'INTRO_CINEMATIC' && Boolean(hud))
                ? 'pointer-events-auto cursor-crosshair'
                : 'pointer-events-none'
            }`}
          />

          {/* Zero-GC Projected Floating Player Pseudos (Co-op 9P) */}
          <div className="fixed inset-0 z-20 pointer-events-none overflow-hidden">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div
                key={idx}
                ref={(el) => {
                  coopLabelElsRef.current[idx] = el;
                }}
                style={{ display: 'none', left: 0, top: 0 }}
                className="absolute flex-col items-center gap-0.5 pointer-events-none select-none will-change-transform"
              >
                <span className="px-1.5 py-0.5 bg-[#0E0E10]/85 text-[#FFFFFF] border border-[#FFFFFF]/40 text-[9px] sm:text-[10px] font-mono font-extrabold leading-none whitespace-nowrap shadow-[0_2px_0_rgba(0,0,0,0.45)]" />
                <span className="w-12 h-1 bg-[#0E0E10]/80 border border-[#FFFFFF]/30 overflow-hidden">
                  <span className="block h-full transition-none" style={{ width: '100%' }} />
                </span>
              </div>
            ))}
          </div>

          {/* Zero-GC Projected Off-Screen Boss Edge Arrows */}
          <div className="fixed inset-0 z-20 pointer-events-none overflow-hidden">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                ref={(el) => {
                  bossArrowElsRef.current[idx] = el;
                }}
                style={{ display: 'none', left: 0, top: 0 }}
                className="absolute flex-col items-center gap-0.5 pointer-events-none select-none will-change-transform"
              >
                <div
                  className="w-6 h-6 bg-[#E11D48] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10]"
                  style={{ clipPath: 'polygon(100% 50%, 15% 12%, 35% 50%, 15% 88%)' }}
                />
                <span className="px-1 py-0.5 bg-[#0E0E10]/90 text-[#FFFFFF] border border-[#E11D48] text-[9px] font-mono font-extrabold leading-none whitespace-nowrap tabular-nums" />
              </div>
            ))}
          </div>

          {hud && (!hud.deathPhase || hud.deathPhase === 'none') && (
            <div
              ref={hudWrapperRef}
              className={`fixed inset-0 z-20 pointer-events-none flex flex-col justify-between safe-frame ui-hud-enter ${
                lowHpSeverity > 0 && status === 'PLAYING' ? 'low-hp-hud-shake' : ''
              }`}
              style={
                status === 'INTRO_CINEMATIC'
                  ? { opacity: 0 }
                  : lowHpSeverity > 0 && status === 'PLAYING'
                    ? ({ '--low-hp-shake': `${(0.7 + lowHpSeverity * 2.6).toFixed(2)}px` } as React.CSSProperties)
                    : undefined
              }
            >
              {/* Top Row */}
              <div className="space-y-1.5 sm:space-y-0">
                <div className="flex items-start justify-between gap-2 sm:gap-4">
                  {/* Top-Left 3D Telemetry Plinth */}
                  <div
                    className={`bg-[#F7F7F5]/95 border-2 sm:border-[3px] border-[#0E0E10] chromatic-plinth-sm px-2 py-1.5 sm:px-3.5 sm:py-2.5 space-y-1 sm:space-y-1.5 max-w-[238px] sm:max-w-[290px] ${
                      lowHp ? 'ring-2 ring-[#E11D48]/65' : 'ring-1 ring-inset ring-white'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-xs font-mono font-extrabold text-[#0E0E10] tabular-nums whitespace-nowrap">
                      <span
                        className={`px-1 sm:px-1.5 py-0.5 border border-[#0E0E10] leading-none ${
                          hud.level >= hud.maxRunLevel
                            ? 'bg-[#D97706] text-[#FFFFFF]'
                            : 'bg-[#18181B] text-[#FFFFFF]'
                        }`}
                      >
                        <span className="sm:hidden">LV {hud.level}</span>
                        <span className="hidden sm:inline">
                          LV {hud.level}
                          {hud.level >= hud.maxRunLevel ? ' · MAX' : `/${hud.maxRunLevel}`}
                        </span>
                      </span>
                      <span>{formatClock(hud.elapsedSec)}</span>
                      {(hud.overflowIntensity ?? 0) > 0 && (
                        <span
                          className="overflow-hud-badge px-1.5 py-0.5 bg-[#0E0E10] text-[#00E5FF] border border-[#FF0099] text-[9px] font-mono font-black tracking-wider shrink-0"
                          title="Dimensional Overflow · Sector 256"
                        >
                          0xFF·256
                        </span>
                      )}
                      <span className="text-[#9CA3AF]" aria-hidden="true">·</span>
                      <span className="text-[#BE123C]">
                        {hud.kills}
                        <span className="hidden sm:inline"> kills</span>
                      </span>
                    </div>

                    {/* Semantic HP: Slim Bar on Mobile, Segmented Blocks on Desktop */}
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <div
                        className="sm:hidden flex-1 h-2 bg-[#FFFFFF] border border-[#0E0E10] overflow-hidden"
                        aria-label={`HP ${hud.hp} of ${hud.maxHp}`}
                      >
                        <div
                          className={`h-full transition-all duration-300 ease-out ${
                            lowHp ? 'bg-[#E11D48]' : 'bg-[#16A34A]'
                          }`}
                          style={{ width: `${hpPct}%` }}
                        />
                      </div>
                      <div
                        className="hidden sm:flex items-center gap-0.5"
                        aria-label={`HP ${hud.hp} of ${hud.maxHp}`}
                      >
                        {Array.from({ length: 10 }).map((_, idx) => (
                          <span
                            key={idx}
                            className={`w-2.5 h-2.5 border border-[#0E0E10] transition-colors duration-200 ${
                              idx < filledBlocks
                                ? lowHp
                                  ? 'bg-[#E11D48]'
                                  : 'bg-[#16A34A]'
                                : 'bg-[#FFFFFF]'
                            }`}
                          />
                        ))}
                      </div>
                      <span
                        className={`text-[10px] sm:text-[11px] font-mono font-extrabold tabular-nums whitespace-nowrap ${
                          lowHp ? 'text-[#BE123C]' : 'text-[#15803D]'
                        }`}
                      >
                        {hud.hp}/{hud.maxHp}
                      </span>
                    </div>

                    {/* Prismatic XP Bar + Dimension / Next Boss */}
                    <div className="space-y-0.5 sm:space-y-1">
                      <div className="w-full h-1.5 sm:h-2.5 bg-[#FFFFFF] border sm:border-2 border-[#0E0E10] overflow-hidden">
                        <div
                          className="h-full prism-spectrum-bar transition-all duration-300 ease-out"
                          style={{ width: `${xpPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[9px] sm:text-[10px] font-mono font-bold text-[#4C4E54] tabular-nums">
                        <span
                          className="truncate font-extrabold"
                          style={{ color: activeConfig.biome.uiAccent }}
                        >
                          {activeConfig.dimensionWord}
                        </span>
                        <span className="shrink-0 whitespace-nowrap">
                          {hud.activeBosses.length > 1
                            ? `COLOSSI ×${hud.activeBosses.length}`
                            : hud.bossActive
                              ? 'COLOSSUS'
                              : `Colossus ${formatClock(Math.max(0, hud.nextBossSec - hud.elapsedSec))}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Top-Center Active Boss Bar(s) OR Transient Event (Desktop) */}
                  <div className="hidden sm:flex flex-col items-center gap-1.5 pt-0.5 max-w-sm w-full">
                    <AnimatePresence>
                    {hud.activeBosses.length === 1 && (
                      <motion.div
                        key="hud-boss-single"
                        initial={{ opacity: 0, y: -10, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.96 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="w-full bg-[#F7F7F5] border-[3px] border-[#0E0E10] chromatic-plinth-sm px-4 py-2 space-y-1"
                      >
                        <div className="flex items-baseline justify-between gap-2 text-[11px] font-mono font-extrabold tabular-nums">
                          <div className="flex items-baseline gap-1.5 min-w-0">
                            <span className="text-[#BE123C] truncate">
                              {hud.activeBosses[0].label}
                            </span>
                            <span className="text-[9px] text-[#52525B] uppercase tracking-wider shrink-0">
                              {ARENA_LABELS[hud.activeBosses[0].arenaId]}
                            </span>
                          </div>
                          <span className="text-[#0E0E10] shrink-0">
                            {hud.activeBosses[0].hp} / {hud.activeBosses[0].maxHp}
                          </span>
                        </div>
                        <div className="w-full h-3 bg-[#FFFFFF] border-2 border-[#0E0E10] overflow-hidden">
                          <div
                            className="h-full bg-[#E11D48] transition-all duration-100"
                            style={{
                              width: `${Math.max(0, Math.min(100, (hud.activeBosses[0].hp / Math.max(1, hud.activeBosses[0].maxHp)) * 100))}%`,
                            }}
                          />
                        </div>
                      </motion.div>
                    )}

                    {hud.activeBosses.length > 1 && (
                      <motion.div
                        key="hud-boss-multi"
                        initial={{ opacity: 0, y: -10, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.96 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="w-full bg-[#F7F7F5] border-[3px] border-[#0E0E10] chromatic-plinth-sm px-3 py-1.5 space-y-1.5"
                      >
                        {hud.activeBosses.map((boss) => (
                          <div key={boss.id} className="space-y-0.5">
                            <div className="flex items-baseline justify-between gap-2 text-[10px] font-mono font-extrabold tabular-nums">
                              <div className="flex items-baseline gap-1.5 min-w-0">
                                <span className="text-[#BE123C] truncate">{boss.label}</span>
                                <span className="text-[8.5px] text-[#52525B] uppercase tracking-wider shrink-0">
                                  {ARENA_LABELS[boss.arenaId]}
                                </span>
                              </div>
                              <span className="text-[#0E0E10] shrink-0">
                                {boss.hp} / {boss.maxHp}
                              </span>
                            </div>
                            <div className="w-full h-2 bg-[#FFFFFF] border-[1.5px] border-[#0E0E10] overflow-hidden">
                              <div
                                className="h-full bg-[#E11D48] transition-all duration-100"
                                style={{
                                  width: `${Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100))}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </motion.div>
                    )}

                    {hud.frenzySec > 0 && (
                      <motion.div
                        key="hud-frenzy"
                        initial={{ opacity: 0, y: -8, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.95 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="bg-[#FACC15] text-[#0E0E10] border-[3px] border-[#0E0E10] chromatic-plinth-sm px-3.5 py-1 text-[11px] font-mono font-extrabold tracking-tight tabular-nums"
                      >
                        {t('frenzyBanner')} · {hud.frenzySec.toFixed(1)}s
                      </motion.div>
                    )}

                    {hud.chronosSec > 0 && (
                      <motion.div
                        key="hud-chronos"
                        initial={{ opacity: 0, y: -8, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.95 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="bg-[#06B6D4] text-[#FFFFFF] border-[3px] border-[#0E0E10] chromatic-plinth-sm px-3.5 py-1 text-[11px] font-mono font-extrabold tracking-tight tabular-nums"
                      >
                        {t('stasisBanner')} · {hud.chronosSec.toFixed(1)}s
                      </motion.div>
                    )}

                    {hud.cloneSec > 0 && (
                      <motion.div
                        key="hud-clone"
                        initial={{ opacity: 0, y: -8, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.95 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="bg-[#9333EA] text-[#FFFFFF] border-[3px] border-[#0E0E10] chromatic-plinth-sm px-3.5 py-1 text-[11px] font-mono font-extrabold tracking-tight tabular-nums"
                      >
                        {t('doubleBanner')} · {hud.cloneSec.toFixed(1)}s
                      </motion.div>
                    )}

                    {hud.atmosphericEvent && (
                      <motion.div
                        key={`hud-atmo-${hud.atmosphericEvent.kind}`}
                        initial={{ opacity: 0, y: -8, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.95 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="bg-[#F7F7F5]/92 text-[#0E0E10] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] px-3 py-1 min-w-[210px] space-y-1"
                        style={{ opacity: Math.max(0.4, Math.min(1, hud.atmosphericEvent.blend * 1.4)) }}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-extrabold uppercase tracking-wider tabular-nums">
                          <span className="flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 inline-block border border-[#0E0E10] ${
                                hud.atmosphericEvent.kind === 'fog'
                                  ? 'bg-[#94A3B8]'
                                  : hud.atmosphericEvent.kind === 'eclipse'
                                    ? 'bg-[#312E81]'
                                    : hud.atmosphericEvent.kind === 'sand_gust'
                                      ? 'bg-[#D97706]'
                                      : hud.atmosphericEvent.kind === 'pillar_resonance'
                                        ? 'bg-[#F59E0B]'
                                        : hud.atmosphericEvent.kind === 'abyss_surge'
                                          ? 'bg-[#06B6D4]'
                                          : hud.atmosphericEvent.kind === 'void_tides'
                                            ? 'bg-[#7C3AED]'
                                            : 'prism-spectrum-bar'
                              }`}
                            />
                            {hud.atmosphericEvent.kind === 'fog'
                              ? lang === 'fr'
                                ? 'Brouillard'
                                : 'Dense Fog'
                              : hud.atmosphericEvent.kind === 'eclipse'
                                ? lang === 'fr'
                                  ? 'Éclipse'
                                  : 'Eclipse'
                                : hud.atmosphericEvent.kind === 'sand_gust'
                                  ? lang === 'fr'
                                    ? 'Rafale de Sable'
                                    : 'Sand Gust'
                                  : hud.atmosphericEvent.kind === 'pillar_resonance'
                                    ? lang === 'fr'
                                      ? 'Résonance des Piliers'
                                      : 'Pillar Resonance'
                                    : hud.atmosphericEvent.kind === 'abyss_surge'
                                      ? lang === 'fr'
                                        ? 'Montée Abyssale'
                                        : 'Abyss Surge'
                                      : hud.atmosphericEvent.kind === 'void_tides'
                                        ? lang === 'fr'
                                          ? 'Marées du Néant'
                                          : 'Void Tides'
                                        : lang === 'fr'
                                          ? 'Orage Prismatique'
                                          : 'Prismatic Storm'}
                          </span>
                          <span className="text-[#52525B]">
                            {Math.ceil(hud.atmosphericEvent.remainingSec)}s
                          </span>
                        </div>
                        <div className="text-[9px] font-mono font-bold text-[#3F4147]">
                          {hud.atmosphericEvent.kind === 'fog'
                            ? lang === 'fr'
                              ? 'Ennemis -14% vit. · +15% Crit'
                              : 'Foes -14% spd · +15% Crit'
                            : hud.atmosphericEvent.kind === 'eclipse'
                              ? lang === 'fr'
                                ? '+35% XP · +30% Aimant'
                                : '+35% XP · +30% Magnet'
                              : hud.atmosphericEvent.kind === 'sand_gust'
                                ? lang === 'fr'
                                  ? '+18% Vitesse · +22% Aimant'
                                  : '+18% Speed · +22% Magnet'
                                : hud.atmosphericEvent.kind === 'pillar_resonance'
                                  ? lang === 'fr'
                                    ? '+18% Dégâts · Ondes dorées'
                                    : '+18% Dmg · Golden Pulses'
                                  : hud.atmosphericEvent.kind === 'abyss_surge'
                                    ? lang === 'fr'
                                      ? '+22% Recharge · +25% XP'
                                      : '+22% Cadence · +25% XP'
                                    : hud.atmosphericEvent.kind === 'void_tides'
                                      ? lang === 'fr'
                                        ? '+22% Dégâts · +20% Zone'
                                        : '+22% Dmg · +20% Area'
                                      : lang === 'fr'
                                        ? '+25% Cadence · Éclairs célestes'
                                        : '+25% Cadence · Sky Bolts'}
                        </div>
                        <div className="w-full h-1 bg-[#E4E4E7] overflow-hidden">
                          <div
                            className={
                              hud.atmosphericEvent.kind === 'prismatic_storm'
                                ? 'h-full prism-spectrum-bar'
                                : hud.atmosphericEvent.kind === 'eclipse'
                                  ? 'h-full bg-[#312E81]'
                                  : hud.atmosphericEvent.kind === 'sand_gust'
                                    ? 'h-full bg-[#D97706]'
                                    : hud.atmosphericEvent.kind === 'pillar_resonance'
                                      ? 'h-full bg-[#F59E0B]'
                                      : hud.atmosphericEvent.kind === 'abyss_surge'
                                        ? 'h-full bg-[#06B6D4]'
                                        : hud.atmosphericEvent.kind === 'void_tides'
                                          ? 'h-full bg-[#7C3AED]'
                                          : 'h-full bg-[#64748B]'
                            }
                            style={{
                              width: `${Math.max(
                                0,
                                Math.min(
                                  100,
                                  (hud.atmosphericEvent.remainingSec /
                                    Math.max(1, hud.atmosphericEvent.durationSec)) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      </motion.div>
                    )}

                    {hud.shieldReady && (
                      <motion.div
                        key="hud-shield-ready"
                        initial={{ opacity: 0, y: -6, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.95 }}
                        transition={{ duration: 0.18 }}
                        className="bg-[#FFFFFF] text-[#0E0E10] border-2 border-[#0E0E10] px-2.5 py-0.5 text-[10px] font-mono font-extrabold tracking-tight"
                      >
                        REACTIVE AEGIS READY
                      </motion.div>
                    )}

                    {hud.activeWaveLabel && (
                      <motion.div
                        key={`hud-wave-${hud.activeWaveLabel}`}
                        initial={{ opacity: 0, y: -8, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.95 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="bg-[#0E0E10] text-[#FFFFFF] border-[2.5px] border-[#FFFFFF] shadow-[0_3px_0_#0E0E10] px-3 py-1 text-[11px] font-mono font-extrabold tracking-wide"
                      >
                        {hud.activeWaveLabel}
                      </motion.div>
                    )}

                    {hud.alertMessage && (
                      <motion.div
                        key={`hud-alert-${hud.alertMessage}`}
                        initial={{ opacity: 0, y: -10, scale: 0.93 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.95 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="text-[#FFFFFF] border-[3px] border-[#0E0E10] chromatic-plinth-sm hud-energy-pulse px-4 py-1.5 text-xs font-extrabold tracking-tight"
                        style={{ backgroundColor: activeConfig.biome.uiAccent }}
                      >
                        {hud.alertMessage}
                      </motion.div>
                    )}
                    </AnimatePresence>
                  </div>

                  {/* Top-Right 3D Utility Buttons + Co-op Squad Chip */}
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div
                      className={`flex items-center gap-1.5 sm:gap-2 ${
                        status === 'PLAYING' || status === 'PAUSED'
                          ? 'pointer-events-auto'
                          : 'pointer-events-none'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          gameAudio.playUiClick();
                          setSettingsOpen(true);
                        }}
                        aria-label={t('settings')}
                        className="w-11 h-11 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#F5F5F3] border-2 sm:border-[3px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-[#0E0E10] flex items-center justify-center transition-all"
                      >
                        <UiIcon kind="settings" size={17} />
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleMute}
                        aria-label={muted ? t('soundMuted') : t('soundUnmuted')}
                        className="w-11 h-11 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#F5F5F3] border-2 sm:border-[3px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-[#0E0E10] flex items-center justify-center transition-all"
                      >
                        <UiIcon kind={muted ? 'sound_off' : 'sound_on'} size={17} />
                      </button>
                      <button
                        type="button"
                        onClick={handleTogglePause}
                        aria-label={status === 'PAUSED' ? t('resume') : t('pause')}
                        className="w-11 h-11 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#F5F5F3] border-2 sm:border-[3px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-[#0E0E10] flex items-center justify-center transition-all"
                      >
                        <UiIcon kind={status === 'PAUSED' ? 'play' : 'pause'} size={16} />
                      </button>
                    </div>

                    {hud.coopActive && (
                      <div className="bg-[#F7F7F5]/95 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] px-2 py-1.5 text-[10px] font-mono tabular-nums space-y-1 max-w-[196px] sm:max-w-[224px]">
                        <div className="flex items-center justify-between gap-1.5 font-extrabold text-[#0E0E10]">
                          <span className="truncate">
                            #{hud.coopRoomCode} · {t('coopHudSquad')} {hud.coopPlayerCount ?? 1}/9
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            <span
                              className={`px-1 border border-[#0E0E10] text-[8px] font-black uppercase ${
                                hud.coopRelayStatus === 'connected'
                                  ? 'bg-[#ECFDF5] text-[#065F46]'
                                  : hud.coopRelayStatus === 'connecting' || hud.coopRelayStatus === 'reconnecting'
                                    ? 'bg-[#FEF3C7] text-[#92400E]'
                                    : 'bg-[#FFF1F2] text-[#BE123C]'
                              }`}
                            >
                              {hud.coopRelayStatus === 'connected'
                                ? 'LIVE'
                                : hud.coopRelayStatus === 'connecting' || hud.coopRelayStatus === 'reconnecting'
                                  ? 'SYNC'
                                  : 'OFF'}
                            </span>
                            <span className="px-1 bg-[#0E0E10] text-[#FFFFFF]">
                              ×{(hud.coopDifficultyMult ?? 1).toFixed(1)}
                            </span>
                          </span>
                        </div>
                        {(hud.coopTetherPct ?? 0) > 0 && (
                          <div className="px-1.5 py-0.5 bg-[#ECFDF5] border border-[#059669] text-[#065F46] font-extrabold text-[9px] flex items-center justify-between gap-1">
                            <span>{t('coopHudResonance')}</span>
                            <span>+{hud.coopTetherPct}%</span>
                          </div>
                        )}
                        {(hud.coopAllies?.length ?? 0) > 0 && (
                          <div className="flex flex-col gap-0.5 pt-0.5 border-t border-[#0E0E10]/15">
                            {hud.coopAllies!.map((peer) => {
                              const isPeerGhost = peer.status === 'ghost';
                              const isPeerShield = peer.status === 'shield';
                              return (
                                <div
                                  key={peer.slot}
                                  className="flex items-center justify-between gap-1.5 text-[9px] font-bold"
                                >
                                  <span className="flex items-center gap-1 min-w-0">
                                    <span
                                      className="w-2 h-2 border border-[#0E0E10] shrink-0"
                                      style={{ backgroundColor: peer.energyCss }}
                                    />
                                    <span className="truncate text-[#0E0E10]">{peer.pseudo}</span>
                                  </span>
                                  <span
                                    className={`shrink-0 font-extrabold ${
                                      isPeerGhost
                                        ? 'text-[#71717A]'
                                        : isPeerShield
                                          ? 'text-[#D97706]'
                                          : 'text-[#059669]'
                                    }`}
                                  >
                                    {isPeerGhost
                                      ? `${t('coopHudGhostBadge')} ${Math.ceil(peer.ghostRemainSec)}s`
                                      : isPeerShield
                                        ? t('coopHudShieldBadge')
                                        : `${Math.round(peer.hpPct)}%`}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Co-op Ghost 30s Banner */}
                <AnimatePresence>
                {hud.coopActive && hud.coopStatus === 'ghost' && (
                  <motion.div
                    key="coop-ghost-banner"
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.95 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="mx-auto max-w-md bg-[#18181B]/95 text-[#FFFFFF] border-[2.5px] border-[#E4E4E7] shadow-[0_3px_0_#0E0E10] px-3.5 py-2 text-center space-y-0.5"
                  >
                    <div className="text-xs font-mono font-extrabold tracking-wider text-[#FACC15]">
                      {t('coopHudGhostBanner')} {Math.max(1, Math.ceil(hud.coopGhostRemainSec ?? 0))}s
                    </div>
                    <div className="text-[10px] font-mono text-[#D4D4D8]">
                      {t('coopHudGhostSub')}
                    </div>
                  </motion.div>
                )}
                </AnimatePresence>

                {/* Compact Mobile Status / Boss Strip */}
                {(hud.activeBosses.length > 0 ||
                  hud.frenzySec > 0 ||
                  hud.chronosSec > 0 ||
                  hud.cloneSec > 0 ||
                  hud.atmosphericEvent ||
                  hud.activeWaveLabel ||
                  hud.alertMessage) && (
                  <div className="sm:hidden flex flex-col items-center gap-1 w-full">
                    {hud.activeBosses.length > 0 && (
                      <div className="bg-[#F7F7F5]/95 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] px-2.5 py-1 space-y-1 w-full max-w-[280px]">
                        {hud.activeBosses.map((boss) => (
                          <div key={boss.id} className="space-y-0.5">
                            <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono font-extrabold tabular-nums">
                              <span className="text-[#BE123C] truncate">{boss.label}</span>
                              <span className="text-[#0E0E10] shrink-0">{boss.hp} HP</span>
                            </div>
                            <div className="w-full h-1.5 bg-[#FFFFFF] border border-[#0E0E10] overflow-hidden">
                              <div
                                className="h-full bg-[#E11D48]"
                                style={{
                                  width: `${Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100))}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {(hud.frenzySec > 0 ||
                      hud.chronosSec > 0 ||
                      hud.cloneSec > 0 ||
                      hud.atmosphericEvent) && (
                      <div className="flex items-center justify-center gap-1 flex-wrap">
                        {hud.frenzySec > 0 && (
                          <span className="bg-[#FACC15] text-[#0E0E10] border border-[#0E0E10] px-1.5 py-0.5 text-[9px] font-mono font-extrabold tabular-nums">
                            ×2.28 · {hud.frenzySec.toFixed(1)}s
                          </span>
                        )}
                        {hud.chronosSec > 0 && (
                          <span className="bg-[#06B6D4] text-[#FFFFFF] border border-[#0E0E10] px-1.5 py-0.5 text-[9px] font-mono font-extrabold tabular-nums">
                            {t('stasisBanner')} · {hud.chronosSec.toFixed(1)}s
                          </span>
                        )}
                        {hud.cloneSec > 0 && (
                          <span className="bg-[#9333EA] text-[#FFFFFF] border border-[#0E0E10] px-1.5 py-0.5 text-[9px] font-mono font-extrabold tabular-nums">
                            {t('doubleBanner')} · {hud.cloneSec.toFixed(1)}s
                          </span>
                        )}
                        {hud.atmosphericEvent && (
                          <span className="bg-[#F7F7F5]/95 text-[#0E0E10] border border-[#0E0E10] px-1.5 py-0.5 text-[9px] font-mono font-extrabold tabular-nums">
                            {hud.atmosphericEvent.kind === 'fog'
                              ? lang === 'fr'
                                ? 'Brouillard'
                                : 'Fog'
                              : hud.atmosphericEvent.kind === 'eclipse'
                                ? lang === 'fr'
                                  ? 'Éclipse'
                                  : 'Eclipse'
                                : hud.atmosphericEvent.kind === 'sand_gust'
                                  ? 'Sable'
                                  : hud.atmosphericEvent.kind === 'pillar_resonance'
                                    ? 'Piliers'
                                    : hud.atmosphericEvent.kind === 'abyss_surge'
                                      ? 'Abysse'
                                      : hud.atmosphericEvent.kind === 'void_tides'
                                        ? 'Néant'
                                        : lang === 'fr'
                                          ? 'Orage'
                                          : 'Storm'}{' '}
                            · {Math.ceil(hud.atmosphericEvent.remainingSec)}s
                          </span>
                        )}
                      </div>
                    )}

                    {hud.activeWaveLabel && (
                      <div className="bg-[#0E0E10]/90 text-[#FFFFFF] border border-[#FFFFFF] px-2 py-0.5 text-[9px] font-mono font-extrabold">
                        {hud.activeWaveLabel}
                      </div>
                    )}

                    {hud.alertMessage && (
                      <div
                        className="text-[#FFFFFF] border-2 border-[#0E0E10] px-2.5 py-0.5 text-[10px] font-extrabold max-w-[90vw] truncate"
                        style={{ backgroundColor: activeConfig.biome.uiAccent }}
                      >
                        {hud.alertMessage}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Bottom Equipped Arsenal Strip */}
              <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                <AnimatePresence>
                {showMoveHint && activeGuidedRun && !hud.hasMoved && (
                  <motion.div
                    key="move-hint-banner"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.2 }}
                    className="bg-[#0E0E10]/92 text-[#F7F7F5] border-2 border-[#FFFFFF]/80 shadow-[0_3px_0_#0E0E10] px-3.5 py-1.5 text-[11px] font-mono font-bold tracking-wide text-center max-w-[90vw]"
                  >
                    {isTouchDevice ? t('moveHintTouch') : t('moveHintDesktop')}
                  </motion.div>
                )}

                {activeSynergies.length > 0 && (
                  <motion.div
                    key={`active-synergies-${activeSynergies.length}`}
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ duration: 0.22 }}
                    className="hidden sm:block text-[11px] font-extrabold text-[#92400E] bg-[#FEF3C7] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] px-3 py-1"
                  >
                    {t('activeSynergiesLabel')}: {activeSynergies.map((s) => s.description).join(' · ')}
                  </motion.div>
                )}
                </AnimatePresence>

                <div className="bg-[#F7F7F5]/95 border-2 sm:border-[3px] border-[#0E0E10] chromatic-plinth-sm px-1.5 py-1 sm:px-2.5 sm:py-2 flex items-center gap-1 sm:gap-2 flex-wrap justify-center max-w-[96vw]">
                  {hud.weapons.map((w) => {
                    const activeVar = w.variantId ? WEAPON_VARIANTS_MAP[w.variantId] : undefined;
                    const activeUlt = w.ultimateVariant ? ULTIMATE_VARIANTS_MAP[w.ultimateVariant] : undefined;
                    const branchNote = activeUlt
                      ? ` · ${activeUlt.name}`
                      : activeVar
                        ? ` · ${activeVar.name}`
                        : '';
                    return (
                      <div
                        key={w.id}
                        title={`${w.description} (Lv. ${w.rank}/${w.maxRank}${branchNote})`}
                        className={`relative w-8 h-8 sm:w-10 sm:h-10 border sm:border-2 border-[#0E0E10] flex items-center justify-center ${
                          w.isAwakened
                            ? 'bg-[#FEF3C7]'
                            : w.variantId
                              ? 'bg-[#EEF2FF]'
                              : 'bg-[#FFFFFF]'
                        }`}
                      >
                        <WeaponIcon id={w.id} size={16} isAwakened={w.isAwakened} />
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 sm:-bottom-1 sm:-right-1 px-0.5 sm:px-1 border border-[#0E0E10] text-[8px] sm:text-[10px] font-mono font-extrabold tabular-nums leading-tight ${
                            w.isAwakened
                              ? 'bg-[#D97706] text-[#FFFFFF]'
                              : w.variantId
                                ? 'bg-[#4338CA] text-[#FFFFFF]'
                                : 'bg-[#18181B] text-[#FFFFFF]'
                          }`}
                        >
                          {w.rank}
                        </span>
                      </div>
                    );
                  })}

                  {hud.passives.length > 0 && (
                    <span className="w-[1.5px] sm:w-[2px] h-5 sm:h-6 bg-[#0E0E10] mx-0.5" aria-hidden="true" />
                  )}

                  {hud.passives.map((p) => (
                    <div
                      key={p.id}
                      title={`${p.description} (Rank ${p.rank}/${p.maxRank})`}
                      className="relative w-7 h-7 sm:w-9 sm:h-9 bg-[#FFFFFF] border sm:border-2 border-[#0E0E10] flex items-center justify-center"
                    >
                      <WeaponIcon id={p.id} size={14} />
                      <span className="absolute -bottom-0.5 -right-0.5 sm:-bottom-1 sm:-right-1 px-0.5 sm:px-1 border border-[#0E0E10] text-[8px] sm:text-[9px] font-mono font-extrabold tabular-nums leading-tight bg-[#3F3F46] text-[#FFFFFF]">
                        {p.rank}
                      </span>
                    </div>
                  ))}

                  {activeSynergies.length > 0 && (
                    <span
                      className="sm:hidden ml-0.5 px-1.5 py-0.5 bg-[#FEF3C7] text-[#92400E] border border-[#0E0E10] text-[9px] font-mono font-extrabold tabular-nums"
                      title={activeSynergies.map((s) => s.description).join(' · ')}
                    >
                      +{activeSynergies.length} syn
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ============================================================
          LEVEL UP & 3-CHOICE ULTIMATE EVOLUTION MODAL
         ============================================================ */}
      <AnimatePresence>
      {status === 'LEVEL_UP' && hud && (
        <motion.div
          key="levelup-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#0E0E10]/55 safe-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={
            pendingEvolution
              ? pendingEvolution.tier === 'variant'
                ? 'Variant Branch Selection'
                : 'Ultimate Evolution'
              : 'Level Up Evolution'
          }
        >
          {pendingEvolution && pendingEvolution.tier === 'variant' ? (
            (() => {
              const wId = pendingEvolution.weaponId;
              const wDef = WEAPON_DEFS[wId];
              const variants = wDef.variants ?? [];
              const unlockedCount = variants.filter((v) => isVariantUnlocked(weaponTree, v.id)).length;
              const gridCols =
                variants.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-3';
              return (
                <motion.div
                  initial={{ opacity: 0, y: 18, scale: 0.965 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.975 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full max-w-3xl max-h-full flex flex-col bg-[#E6E6E3] text-[#0E0E10] border-[2.5px] sm:border-[3px] border-[#0E0E10] chromatic-plinth overflow-hidden"
                >
                  <ScrollArea className="flex-1 min-h-0" contentClassName="p-3.5 sm:p-7 space-y-3 sm:space-y-5" fadeColor="#E6E6E3">
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <div className="text-[10px] sm:text-[11px] font-mono font-extrabold uppercase tracking-[0.14em] text-[#4338CA]">
                          {lang === 'fr' ? 'Branche Variante' : 'Variant Branch'} · {wDef.shortName} Lv. {wDef.variantRank}/{wDef.maxRank}
                        </div>
                        <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight text-[#0E0E10] chromatic-title mt-0.5">
                          {lang === 'fr' ? 'Choisir une Variante' : 'Choose Structural Variant'}
                        </h2>
                      </div>
                      <span className="hidden sm:inline text-xs font-mono font-bold text-[#383A40]">
                        {unlockedCount}/{variants.length}{' '}
                        {lang === 'fr' ? 'débloquées · Arbre des Armes' : 'unlocked · Weapon Tree'}
                      </span>
                    </div>

                    <div className={`grid ${gridCols} gap-2.5 sm:gap-4`}>
                      {variants.map((v, idx) => {
                        const unlocked = isVariantUnlocked(weaponTree, v.id);
                        const unlockCost = getVariantCost(wId, v.id);
                        const staggerClass =
                          idx === 0
                            ? 'ui-panel-delay-1'
                            : idx === 1
                              ? 'ui-panel-delay-2'
                              : 'ui-panel-delay-3';
                        const vText = getWeaponVariantText(v, lang);
                        const leadsTo = v.ultimateIds
                          .map((uId) => {
                            const uDef = ULTIMATE_VARIANTS_MAP[uId];
                            return uDef ? getWeaponUltimateText(uDef, lang).name : undefined;
                          })
                          .filter(Boolean)
                          .join(' · ');

                        if (!unlocked) {
                          return (
                            <div
                              key={v.id}
                              aria-disabled="true"
                              className={`text-left sm:text-center border-2 sm:border-[3px] border-[#3F3F46] bg-[#232327] text-[#A1A1AA] opacity-80 grayscale select-none cursor-not-allowed flex flex-row sm:flex-col overflow-hidden sm:min-h-[268px] ${staggerClass}`}
                            >
                              <div className="w-2 sm:w-full sm:h-3 shrink-0 border-r sm:border-r-0 sm:border-b-2 border-[#3F3F46] bg-[#3F3F46]" />
                              <div className="flex-1 p-3 sm:p-5 flex flex-row sm:flex-col items-center justify-between gap-3 sm:gap-3.5 min-w-0">
                                <div className="hidden sm:flex w-full items-center justify-between text-[10px] font-mono font-extrabold uppercase">
                                  <span className="px-1.5 py-0.5 border border-[#52525B] bg-[#18181B] text-[#A1A1AA]">
                                    {t('lockedBadge')}
                                  </span>
                                  <span>{unlockCost.toLocaleString()} △</span>
                                </div>

                                <span className="w-16 h-16 sm:w-24 sm:h-24 bg-[#18181B] border-2 sm:border-[3px] border-[#3F3F46] flex items-center justify-center shrink-0 opacity-60">
                                  <WeaponIcon id={wId} size={44} detailed />
                                </span>

                                <div className="flex-1 min-w-0 space-y-1 sm:space-y-1.5 sm:w-full">
                                  <div className="text-sm sm:text-lg font-extrabold tracking-tight text-[#D4D4D8] leading-tight">
                                    {vText.name}
                                  </div>
                                  <div className="text-[10px] sm:text-[11px] font-mono font-bold text-[#A1A1AA] leading-snug">
                                    {vText.tagline}
                                  </div>
                                  <p className="text-[11px] text-[#71717A] leading-snug line-clamp-2 sm:line-clamp-none sm:max-w-[240px] sm:mx-auto">
                                    {vText.description}
                                  </p>
                                  <div className="pt-1.5 border-t border-white/10 text-[10px] font-mono font-extrabold text-[#A1A1AA]">
                                    {t('weaponTreeLockedHint')} · {unlockCost.toLocaleString()} △
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <ChromeTiltCard
                            key={v.id}
                            tint={VARIANT_CHROME_TINT}
                            tier="variant"
                            stageClassName={staggerClass}
                            onClick={() => handleSelectVariant(v.id)}
                            className="group text-left sm:text-center border-2 sm:border-[3px] border-[#0E0E10] sm:min-h-[268px]"
                          >
                            <div className="w-2 sm:w-full sm:h-3 shrink-0 border-r sm:border-r-0 sm:border-b-2 border-[#0E0E10] bg-gradient-to-r from-[#312E81] via-[#4338CA] to-[#0EA5E9]" />
                            <div className="flex-1 p-3 sm:p-5 flex flex-row sm:flex-col items-center justify-between gap-3 sm:gap-3.5 min-w-0">
                              <div className="hidden sm:flex w-full items-center justify-between text-[10px] font-mono font-extrabold uppercase">
                                <span className="px-1.5 py-0.5 border border-[#4338CA] bg-[#E0E7FF] text-[#3730A3]">
                                  Variante
                                </span>
                                <span>[{idx + 1}]</span>
                              </div>

                              <span className="w-16 h-16 sm:w-24 sm:h-24 bg-[#FFFFFF]/95 border-2 sm:border-[3px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] sm:shadow-[0_5px_0_#0E0E10] flex items-center justify-center shrink-0">
                                <WeaponIcon id={wId} size={48} detailed />
                              </span>

                              <div className="flex-1 min-w-0 space-y-1 sm:space-y-1.5 sm:w-full">
                                <div className="text-sm sm:text-lg font-extrabold tracking-tight text-[#0E0E10] leading-tight">
                                  {vText.name}
                                </div>
                                <div className="text-[10px] sm:text-[11px] font-mono font-extrabold text-[#4338CA] leading-snug">
                                  {vText.tagline}
                                </div>
                                <p className="text-[11px] text-[#3F4147] leading-snug line-clamp-2 sm:line-clamp-none sm:max-w-[240px] sm:mx-auto">
                                  {vText.description}
                                </p>
                                {leadsTo && (
                                  <div className="pt-1.5 sm:pt-2.5 border-t border-[#0E0E10]/15 text-[10px] font-mono font-bold text-[#92400E] leading-snug">
                                    Ultimes Lv. {wDef.maxRank} : {leadsTo}
                                  </div>
                                )}
                              </div>
                            </div>
                          </ChromeTiltCard>
                        );
                      })}
                    </div>

                    {unlockedCount === 0 && (
                      <div className="pt-1 flex flex-col sm:flex-row items-center justify-between gap-2.5 bg-[#FFFFFF] border-2 border-[#0E0E10] px-3.5 py-2.5">
                        <span className="text-xs font-mono text-[#3F3F46]">
                          {lang === 'fr'
                            ? 'Aucune variante débloquée pour cette arme — débloquez-les dans l’Arbre des Armes.'
                            : 'No variants unlocked for this weapon yet — unlock them in the Weapon Tree.'}
                        </span>
                        <button
                          type="button"
                          onClick={handleSkipVariant}
                          className="px-4 py-2 bg-[#0E0E10] hover:bg-[#27272A] text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[1px] text-xs font-extrabold whitespace-nowrap shrink-0"
                        >
                          {t('weaponTreeContinueBase')}
                        </button>
                      </div>
                    )}
                  </ScrollArea>
                </motion.div>
              );
            })()
          ) : pendingEvolution && pendingEvolution.tier === 'ultimate' ? (
            (() => {
              const wId = pendingEvolution.weaponId;
              const wDef = WEAPON_DEFS[wId];
              const slot = hud.weapons.find((w) => w.id === wId);
              const activeVarId = slot?.variantId;
              const activeVar = activeVarId ? WEAPON_VARIANTS_MAP[activeVarId] : undefined;
              const branchUlts = getUltimatesForWeapon(wId, activeVarId);
              const allUlts = wDef.ultimates ?? [];
              const rawVisibleUlts = activeVarId && branchUlts.length > 0 ? branchUlts : allUlts;
              const anyPickableInBranch = rawVisibleUlts.some(
                (u) => isUltimateUnlocked(weaponTree, wId, u.id) && hasUltimatePrerequisiteMet(weaponTree, wId, u.id)
              );
              const defaultUlt = allUlts[0];
              const visibleUlts =
                anyPickableInBranch || !defaultUlt || rawVisibleUlts.some((u) => u.id === defaultUlt.id)
                  ? rawVisibleUlts
                  : [defaultUlt, ...rawVisibleUlts];
              const gridCols =
                visibleUlts.length >= 4
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                  : visibleUlts.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-3';
              return (
                <motion.div
                  initial={{ opacity: 0, y: 18, scale: 0.965 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.975 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full max-w-5xl max-h-full flex flex-col bg-[#F5F2EA] text-[#0E0E10] border-[3px] border-[#0E0E10] chromatic-plinth overflow-hidden"
                >
                  <div className="w-full h-2 prism-spectrum-bar border-b-2 border-[#0E0E10]" />
                  <ScrollArea className="flex-1 min-h-0" contentClassName="p-3.5 sm:p-7 space-y-3 sm:space-y-5" fadeColor="#F5F2EA">
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <div className="text-[10px] sm:text-[11px] font-mono font-extrabold uppercase tracking-[0.16em] text-[#B45309]">
                          ★ {lang === 'fr' ? 'ÉVEIL ULTIME' : 'ULTIMATE AWAKENING'} · {getWeaponBaseText(wDef, lang).shortName} Lv. {wDef.maxRank}/{wDef.maxRank}
                          {activeVar ? ` · ${getWeaponVariantText(activeVar, lang).name}` : ''}
                        </div>
                        <h2 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[#0E0E10] chromatic-title mt-0.5">
                          {lang === 'fr' ? 'Choisir la Forme Ultime' : 'Select Final Ultimate'}
                        </h2>
                      </div>
                      <span className="hidden sm:inline px-2.5 py-1 text-xs font-mono font-extrabold bg-[#FEF3C7] text-[#92400E] border-2 border-[#B45309]">
                        {visibleUlts.filter((u) => isUltimateUnlocked(weaponTree, wId, u.id)).length}/{visibleUlts.length}{' '}
                        {lang === 'fr' ? 'DÉBLOQUÉS' : 'UNLOCKED'}
                      </span>
                    </div>

                    <div className={`grid ${gridCols} gap-3 sm:gap-4`}>
                      {visibleUlts.map((ult, idx) => {
                        const isCrossover = isCrossBranchUltimate(wId, ult.id);
                        const isDefault = isDefaultUnlockedUltimate(wId, ult.id);
                        const unlockedInTree = isUltimateUnlocked(weaponTree, wId, ult.id);
                        const prereqMet = hasUltimatePrerequisiteMet(weaponTree, wId, ult.id);
                        const canPick = unlockedInTree && prereqMet;
                        const unlockCost = getUltimateCost(wId, ult.id);
                        const uText = getWeaponUltimateText(ult, lang);
                        const staggerClass =
                          idx === 0
                            ? 'ui-panel-delay-1'
                            : idx === 1
                              ? 'ui-panel-delay-2'
                              : 'ui-panel-delay-3';

                        if (!canPick) {
                          return (
                            <div
                              key={ult.id}
                              aria-disabled="true"
                              className={`text-left sm:text-center border-[3px] border-[#3F3F46] bg-[#202024] text-[#A1A1AA] opacity-80 grayscale select-none cursor-not-allowed flex flex-row sm:flex-col overflow-hidden sm:min-h-[290px] ${staggerClass}`}
                            >
                              <div className="w-2.5 sm:w-full sm:h-3.5 shrink-0 border-r sm:border-r-0 sm:border-b-2 border-[#3F3F46] bg-[#3F3F46]" />
                              <div className="flex-1 p-3 sm:p-4 flex flex-row sm:flex-col items-center justify-between gap-3 min-w-0">
                                <div className="hidden sm:flex w-full items-center justify-between text-[10px] font-mono font-extrabold uppercase">
                                  <span className="px-2 py-0.5 bg-[#18181B] text-[#A1A1AA] border border-[#52525B] tracking-wider">
                                    {!unlockedInTree
                                      ? t('lockedBadge')
                                      : lang === 'fr'
                                        ? 'AUTRE BRANCHE'
                                        : 'OTHER BRANCH'}
                                  </span>
                                  {!unlockedInTree && <span>{unlockCost.toLocaleString()} △</span>}
                                </div>

                                <span className="w-16 h-16 sm:w-20 sm:h-20 bg-[#18181B] border-2 border-[#3F3F46] flex items-center justify-center shrink-0 opacity-55">
                                  <WeaponIcon id={wId} size={46} isAwakened detailed />
                                </span>

                                <div className="flex-1 min-w-0 space-y-1.5">
                                  <div className="text-sm sm:text-base font-extrabold tracking-tight text-[#D4D4D8] leading-tight">
                                    {uText.name}
                                  </div>
                                  <div className="text-[10px] sm:text-[11px] font-mono font-bold text-[#A1A1AA] leading-snug">
                                    {uText.tagline}
                                  </div>
                                  <p className="text-[11px] text-[#71717A] leading-snug line-clamp-2 sm:line-clamp-none">
                                    {uText.description}
                                  </p>
                                  <div className="pt-1.5 border-t border-white/10 text-[10px] font-mono font-extrabold text-[#A1A1AA]">
                                    {!unlockedInTree
                                      ? !prereqMet
                                        ? lang === 'fr'
                                          ? `Requiert sa variante · ${unlockCost.toLocaleString()} △`
                                          : `Requires parent variant · ${unlockCost.toLocaleString()} △`
                                        : `${t('weaponTreeLockedHint')} · ${unlockCost.toLocaleString()} △`
                                      : lang === 'fr'
                                        ? 'Requiert une autre variante'
                                        : 'Requires another variant branch'}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <ChromeTiltCard
                            key={ult.id}
                            tint={ULTIMATE_CHROME_TINT}
                            tier="ultimate"
                            stageClassName={staggerClass}
                            onClick={() => handleSelectUltimate(ult.id)}
                            className="group text-left sm:text-center border-[3px] border-[#0E0E10] sm:min-h-[290px]"
                          >
                            <div className="w-2.5 sm:w-full sm:h-3.5 shrink-0 border-r sm:border-r-0 sm:border-b-2 border-[#0E0E10] prism-spectrum-bar" />
                            <div className="flex-1 p-3 sm:p-4 flex flex-row sm:flex-col items-center justify-between gap-3 min-w-0">
                              <div className="hidden sm:flex w-full items-center justify-between text-[10px] font-mono font-extrabold uppercase">
                                <span className="px-2 py-0.5 bg-[#0E0E10] text-[#FACC15] border border-[#F59E0B] tracking-wider">
                                  ★ {isDefault ? t('weaponTreeDefaultFree') : 'ULTIME'}
                                  {isCrossover ? ' · CROSS' : ''}
                                </span>
                                <span className="text-[#92400E]">[{idx + 1}]</span>
                              </div>

                              <span className="w-16 h-16 sm:w-20 sm:h-20 bg-gradient-to-br from-[#FFFFFF] via-[#FEF9C3] to-[#FDE68A] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10,0_0_16px_rgba(245,158,11,0.45)] flex items-center justify-center shrink-0">
                                <WeaponIcon id={wId} size={48} isAwakened detailed />
                              </span>

                              <div className="flex-1 min-w-0 space-y-1.5">
                                <div className="text-sm sm:text-base font-extrabold tracking-tight text-[#0E0E10] leading-tight">
                                  {uText.name}
                                </div>
                                <div className="text-[10px] sm:text-xs font-mono font-extrabold text-[#B45309] leading-snug">
                                  {uText.tagline}
                                </div>
                                <p className="text-[11px] text-[#3F4147] leading-snug line-clamp-2 sm:line-clamp-none">
                                  {uText.description}
                                </p>
                                <div className="pt-1.5 sm:pt-2 sm:border-t-2 sm:border-[#B45309]/25 flex flex-wrap items-center sm:justify-center gap-1">
                                  {ult.tags.map((tag) => (
                                    <span
                                      key={tag}
                                      className="px-1.5 py-0.5 text-[9px] sm:text-[10px] font-mono font-extrabold border bg-[#FEF3C7] text-[#78350F] border-[#D97706]"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </ChromeTiltCard>
                        );
                      })}
                    </div>
                  </ScrollArea>
                </motion.div>
              );
            })()
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.965 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.975 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-4xl max-h-full flex flex-col bg-[#E6E6E3] text-[#0E0E10] border-[2.5px] sm:border-[3px] border-[#0E0E10] chromatic-plinth overflow-hidden"
            >
              <ScrollArea className="flex-1 min-h-0" contentClassName="p-3.5 sm:p-7 space-y-3 sm:space-y-5" fadeColor="#E6E6E3">
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] sm:text-[11px] font-mono font-extrabold uppercase tracking-[0.14em] text-[#52525B] flex items-center gap-2 flex-wrap">
                    <span>{t('levelReached').replace('{n}', String(hud.level))}</span>
                    {hud.coopActive && (
                      <span className="px-1.5 py-0.5 bg-[#FEF3C7] text-[#92400E] border border-[#D97706]">
                        {t('coopHudShieldActive')}
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight text-[#0E0E10] chromatic-title leading-tight mt-0.5">
                    {t('selectEvolution')}
                  </h2>
                </div>
                <span className="hidden sm:inline text-xs font-bold text-[#383A40] shrink-0">
                  {hud.formDescription}
                </span>
              </div>

              <AnimatePresence mode="wait">
              <motion.div
                key={`choices-${choices.map((c) => c.uid).join('|')}-${rerollsLeft}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4"
              >
                {choices.map((choice, idx) => {
                  const cardTint = getChromeTintForChoice(choice);
                  const cardTier: ChromeCardTier = cardTint.tier ?? 'common';
                  const rarityMeta = getRarityPillMeta(cardTier, lang);
                  const topAccent = choice.isAwakening
                    ? '#D97706'
                    : choice.isVariantTier
                      ? '#4338CA'
                      : cardTint.accent;
                  const staggerClass =
                    idx === 0
                      ? 'ui-panel-delay-1'
                      : idx === 1
                        ? 'ui-panel-delay-2'
                        : 'ui-panel-delay-3';
                  const isHighRarity =
                    cardTier === 'epic' || cardTier === 'variant' || cardTier === 'ultimate';
                  return (
                    <ChromeTiltCard
                      key={choice.uid}
                      tint={cardTint}
                      tier={cardTier}
                      stageClassName={staggerClass}
                      onClick={() => handleSelectChoice(choice)}
                      className="group text-left sm:text-center border-2 sm:border-[3px] border-[#0E0E10] sm:min-h-[268px]"
                    >
                      <div
                        className={`w-2 sm:w-full shrink-0 border-r sm:border-r-0 sm:border-b-2 border-[#0E0E10] ${
                          choice.isAwakening
                            ? 'sm:h-3 prism-spectrum-bar'
                            : cardTier === 'epic'
                              ? 'sm:h-2.5 bg-gradient-to-r from-[#6D28D9] via-[#9333EA] to-[#EC4899]'
                              : cardTier === 'rare'
                                ? 'sm:h-2.5 bg-gradient-to-r from-[#0369A1] via-[#0EA5E9] to-[#6366F1]'
                                : 'sm:h-2'
                        }`}
                        style={
                          choice.isAwakening || cardTier === 'epic' || cardTier === 'rare'
                            ? undefined
                            : { backgroundColor: topAccent }
                        }
                      />

                      <div className="flex-1 p-3 sm:p-5 flex flex-row sm:flex-col items-center justify-between gap-3 sm:gap-3 min-w-0">
                        <div className="hidden sm:flex w-full items-center justify-between gap-1.5 text-[10px] font-mono font-extrabold uppercase tracking-wider">
                          <span className={`px-1.5 py-0.5 border ${rarityMeta.className}`}>
                            {rarityMeta.label}
                          </span>
                          <span className="text-[#52525B] truncate">{choice.badgeLabel}</span>
                          <span className="text-[#0E0E10] shrink-0">[{idx + 1}]</span>
                        </div>

                        <span
                          className={`w-16 h-16 sm:w-24 sm:h-24 border-2 sm:border-[3px] border-[#0E0E10] flex items-center justify-center shrink-0 transition-colors ${
                            cardTier === 'ultimate'
                              ? 'bg-gradient-to-br from-[#FFFFFF] via-[#FEF9C3] to-[#FDE68A] shadow-[0_4px_0_#0E0E10,0_0_14px_rgba(245,158,11,0.45)]'
                              : cardTier === 'epic'
                                ? 'bg-gradient-to-br from-[#FFFFFF] via-[#F5F3FF] to-[#EDE9FE] shadow-[0_3px_0_#0E0E10,0_0_10px_rgba(124,58,237,0.28)]'
                                : cardTier === 'rare'
                                  ? 'bg-gradient-to-br from-[#FFFFFF] to-[#E0F2FE] shadow-[0_3px_0_#0E0E10]'
                                  : 'bg-[#FFFFFF]/90 group-hover:bg-[#FFFFFF] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_4px_0_#0E0E10]'
                          }`}
                        >
                          <WeaponIcon
                            id={choice.id}
                            size={cardTier === 'ultimate' ? 54 : 46}
                            isAwakened={choice.isAwakening}
                            detailed={isHighRarity || cardTier === 'rare'}
                          />
                        </span>

                        <div className="flex-1 min-w-0 space-y-1 sm:w-full">
                          <div className="flex items-center justify-between gap-2 sm:block">
                            <div className="text-base sm:text-xl font-extrabold tracking-tight text-[#0E0E10] leading-tight truncate">
                              {choice.shortTitle}
                            </div>
                            <span
                              className={`sm:hidden px-1.5 py-0.5 text-[8.5px] font-mono font-extrabold uppercase border shrink-0 ${rarityMeta.className}`}
                            >
                              {rarityMeta.label}
                            </span>
                          </div>
                          <p className="text-[11px] sm:text-xs text-[#3F4147] leading-snug line-clamp-2 sm:line-clamp-none sm:max-w-[215px] sm:mx-auto">
                            {choice.description}
                          </p>
                          {choice.smartReason && (
                            <div className="inline-block px-1.5 py-0.5 text-[9px] font-mono font-extrabold uppercase bg-[#ECFDF5] text-[#065F46] border border-[#059669]">
                              ★ {choice.smartReason}
                            </div>
                          )}
                          <div className="pt-1 sm:pt-2.5 sm:border-t-2 sm:border-[#0E0E10]/15 flex flex-wrap items-center sm:justify-center gap-1">
                            {choice.statTags.map((tag) => (
                              <span
                                key={tag}
                                className={`px-1.5 sm:px-2 py-0.5 text-[9.5px] sm:text-[10.5px] font-mono font-extrabold border ${getStatTagColor(tag)}`}
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </ChromeTiltCard>
                  );
                })}
              </motion.div>
              </AnimatePresence>

              <div className="flex flex-wrap items-center justify-end sm:justify-between gap-2.5 pt-0.5">
                <div className="flex items-center gap-3">
                  <span className="hidden sm:inline text-xs font-medium text-[#4C4E54]">
                    {t('quickSelectHint')}
                  </span>
                  {queuedCardPicks > 0 && (
                    <span className="text-xs font-mono font-bold tabular-nums text-[#4338CA]">
                      {queuedCardTotal > 0
                        ? `${Math.max(1, queuedCardTotal - queuedCardPicks)} / ${queuedCardTotal} · `
                        : ''}
                      +{queuedCardPicks}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {queuedCardPicks > 0 && (
                    <button
                      type="button"
                      onClick={handleAutoPickRemainingCards}
                      className="flex-1 sm:flex-initial min-h-[38px] sm:min-h-[42px] px-3.5 bg-[#0E0E10] hover:bg-[#27272A] text-[#F5F5F3] border-2 sm:border-[2.5px] border-[#0E0E10] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Auto ({queuedCardPicks + 1})
                    </button>
                  )}
                  {rerollsLeft > 0 && (
                    <button
                      type="button"
                      onClick={handleReroll}
                      className="flex-1 sm:flex-initial min-h-[38px] sm:min-h-[42px] px-4 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#F5F5F3] border-2 sm:border-[2.5px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold text-[#0E0E10] flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <UiIcon kind="refresh" size={14} />
                      <span>
                        {t('rerollBtn')} ({rerollsLeft})
                        <span className="hidden sm:inline"> [R]</span>
                      </span>
                    </button>
                  )}
                </div>
              </div>
              </ScrollArea>
            </motion.div>
          )}
        </motion.div>
      )}
      </AnimatePresence>

      {/* ============================================================
          PAUSE MODAL
         ============================================================ */}
      <AnimatePresence>
      {status === 'PAUSED' && hud && (
        <motion.div
          key="paused-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#0E0E10]/60 safe-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Tactical Pause"
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.965 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.975 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-3xl max-h-full flex flex-col bg-[#F7F7F5] text-[#0E0E10] border-[2.5px] sm:border-[3px] border-[#0E0E10] chromatic-plinth overflow-hidden"
          >
            <ScrollArea className="flex-1 min-h-0" contentClassName="p-4 sm:p-6 space-y-4 sm:space-y-5" fadeColor="#F7F7F5">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b-2 border-[#0E0E10] pb-3">
              <div className="space-y-0.5">
                <div
                  className="text-[10px] sm:text-[11px] font-mono font-extrabold uppercase tracking-[0.14em]"
                  style={{ color: activeConfig.biome.uiAccent }}
                >
                  {activeConfig.dimensionWord} · {activeConfig.dimension.regimeLabel}
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight chromatic-title">
                  {t('pauseTitle')}
                </h2>
                <p className="text-xs text-[#383A40]">
                  {activeConfig.dimension.title} · {activeConfig.modifier.description}
                </p>
              </div>
              <button
                type="button"
                onClick={handleTogglePause}
                style={{ backgroundColor: activeConfig.biome.uiAccent }}
                className="self-start sm:self-auto min-h-[38px] px-4 text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[2px] active:shadow-none text-xs font-extrabold transition-all"
              >
                {t('resume')} [P]
              </button>
            </div>

            {/* Quick Run Metrics */}
            <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-center font-mono tabular-nums">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#52545A]">{t('durationLabel')}</div>
                <div className="text-sm font-extrabold text-[#18181B]">{formatClock(hud.elapsedSec)}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#52545A]">{t('level')}</div>
                <div className="text-sm font-extrabold text-[#3F3F46]">{hud.level}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#52545A]">{t('integrityLabel')}</div>
                <div className="text-sm font-extrabold text-[#059669]">
                  {hud.hp} / {hud.maxHp}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#52545A]">{t('kills')}</div>
                <div className="text-sm font-extrabold text-[#BE123C]">{hud.kills}</div>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <div className="text-[10px] font-bold uppercase text-[#52545A]">{t('colossiSlainLabel')}</div>
                <div className="text-sm font-extrabold text-[#7C3AED]">{hud.bossesDefeated}</div>
              </div>
            </div>

            {/* Active Weapons Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#0E0E10] flex items-center gap-1.5">
                  <span className="w-2 h-2 bg-[#BE123C] inline-block" />
                  {t('activeWeaponsTitle')} ({hud.weapons.length}/4)
                </h3>
                <span className="text-[10px] font-mono text-[#52545A]">
                  Max Lv. 4–8
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {hud.weapons.map((w) => {
                  const def = WEAPON_DEFS[w.id];
                  const activeVar = w.variantId ? WEAPON_VARIANTS_MAP[w.variantId] : undefined;
                  const ult = w.ultimateVariant ? ULTIMATE_VARIANTS_MAP[w.ultimateVariant] : undefined;
                  const statsLine = getAbilityStatsLine(w.id, w.rank);
                  return (
                    <div
                      key={w.id}
                      className={`p-3 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] space-y-1.5 ${
                        w.isAwakened
                          ? 'ring-2 ring-[#F59E0B]'
                          : activeVar
                            ? 'ring-2 ring-[#4338CA]'
                            : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="p-1 bg-[#F4F4F5] border border-[#0E0E10]">
                            <WeaponIcon id={w.id} size={20} isAwakened={w.isAwakened} />
                          </div>
                          <div>
                            <div className="text-xs font-black text-[#0E0E10] flex items-center gap-1.5">
                              {def?.shortName ?? w.shortName}
                              {w.isAwakened ? (
                                <span className="bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B] text-[9px] font-mono font-extrabold px-1.5 py-0.2 rounded-none">
                                  ULTIMATE
                                </span>
                              ) : activeVar ? (
                                <span className="bg-[#EEF2FF] text-[#4338CA] border border-[#6366F1] text-[9px] font-mono font-extrabold px-1.5 py-0.2 rounded-none">
                                  VARIANT
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[10px] font-medium text-[#52545A]">
                              {ult ? ult.name : activeVar ? activeVar.name : def?.title}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-mono font-extrabold px-1.5 py-0.5 bg-[#0E0E10] text-[#FFFFFF]">
                          Lv. {w.rank}/{w.maxRank}
                        </span>
                      </div>

                      {ult ? (
                        <div className="p-1.5 bg-[#FFFBEB] border border-[#FDE68A] text-[10px] space-y-1">
                          {activeVar && (
                            <div className="text-[9px] font-mono font-bold text-[#4338CA]">
                              Variant: {activeVar.name}
                            </div>
                          )}
                          <div className="font-bold text-[#92400E]">{ult.tagline}</div>
                          <div className="text-[#78350F]">{ult.description}</div>
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {ult.tags.map((tag) => (
                              <span
                                key={tag}
                                className="bg-[#FEF3C7] text-[#B45309] px-1 py-0.2 text-[9px] font-mono font-bold"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : activeVar ? (
                        <div className="p-1.5 bg-[#EEF2FF] border border-[#C7D2FE] text-[10px] space-y-0.5">
                          <div className="font-bold text-[#3730A3]">{activeVar.tagline}</div>
                          <div className="text-[#312E81]">{activeVar.description}</div>
                        </div>
                      ) : (
                        <p className="text-[10px] text-[#383A40] line-clamp-2">
                          {def?.description}
                        </p>
                      )}

                      <div className="text-[10px] font-mono font-semibold bg-[#F4F4F5] p-1 border border-[#E4E4E7] text-[#27272A]">
                        {statsLine}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Passive Skills Section */}
            {hud.passives.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#0E0E10] flex items-center gap-1.5">
                  <span className="w-2 h-2 bg-[#06B6D4] inline-block" />
                  {t('passiveModulesTitle')} ({hud.passives.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {hud.passives.map((p) => {
                    const def = PASSIVE_DEFS[p.id];
                    const statsLine = getAbilityStatsLine(p.id, p.rank);
                    return (
                      <div
                        key={p.id}
                        className="p-2.5 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] flex items-start gap-2.5"
                      >
                        <div className="p-1 bg-[#F4F4F5] border border-[#0E0E10] shrink-0">
                          <WeaponIcon id={p.id} size={18} />
                        </div>
                        <div className="space-y-0.5 flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-[#0E0E10]">
                              {def?.shortName}
                            </span>
                            <span className="text-[10px] font-mono font-extrabold text-[#52545A]">
                              Lv. {p.rank}/{def?.maxRank ?? 5}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-[#BE123C] font-semibold">
                            {statsLine}
                          </div>
                          <p className="text-[10px] text-[#52545A] truncate">
                            {def?.description}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Active & Automatic Synergies */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#0E0E10] flex items-center gap-1.5">
                  <span className="w-2 h-2 bg-[#10B981] inline-block" />
                  {t('autoSynergiesTitle')} ({hud.synergies.filter((s) => s.active).length})
                </h3>
                <span className="text-[10px] font-mono text-[#52545A]">
                  {t('synergiesHint')}
                </span>
              </div>
              {hud.synergies.filter((s) => s.active).length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {hud.synergies
                    .filter((s) => s.active)
                    .map((syn) => (
                      <div
                        key={syn.id}
                        className="p-2.5 bg-[#ECFDF5] border-2 border-[#059669] shadow-[0_2px_0_#047857] space-y-0.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-[#065F46]">
                            {syn.description}
                          </span>
                          <span className="text-[9px] font-mono font-bold bg-[#A7F3D0] text-[#065F46] px-1 py-0.2">
                            {t('activeState')}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono font-bold text-[#047857]">
                          {syn.bonusText}
                        </div>
                        <div className="text-[9px] text-[#065F46]/80">{syn.weaponHint}</div>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="p-2.5 bg-[#FFFFFF] border-2 border-dashed border-[#0E0E10]/35 text-[11px] text-[#52545A]">
                  {t('synergiesEmptyHint')}
                </div>
              )}
            </div>

            {/* Combat Stats Overview */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0E0E10]">
                {t('telemetryTitle')}
              </h3>
              <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono tabular-nums text-xs">
                <div>
                  <div className="text-[9px] font-bold uppercase text-[#52545A]">{t('statGlobalDmg')}</div>
                  <div className="font-extrabold text-[#BE123C]">×{hud.stats.damageMult.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase text-[#52545A]">{t('statCadence')}</div>
                  <div className="font-extrabold text-[#D97706]">+{hud.stats.reloadBonusPct}%</div>
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase text-[#52545A]">{t('statRange')}</div>
                  <div className="font-extrabold text-[#0284C7]">+{hud.stats.areaBonusPct}%</div>
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase text-[#52545A]">{t('statSpeed')}</div>
                  <div className="font-extrabold text-[#059669]">×{hud.stats.speedMult.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase text-[#52545A]">{t('statRegen')}</div>
                  <div className="font-extrabold text-[#10B981]">{hud.stats.regenPerSec.toFixed(1)} HP/s</div>
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase text-[#52545A]">{t('statCrit')}</div>
                  <div className="font-extrabold text-[#F59E0B]">
                    {Math.round((hud.stats.critChance ?? 0) * 100)}% (×2.2)
                  </div>
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase text-[#52545A]">{t('statArmor')}</div>
                  <div className="font-extrabold text-[#64748B]">
                    -{hud.stats.damageReductionPct ?? 0}% dmg
                  </div>
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase text-[#52545A]">{t('statHostiles')}</div>
                  <div className="font-extrabold text-[#18181B]">{hud.activeEnemyCount}</div>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="flex flex-col sm:flex-row gap-2 pt-1 border-t-2 border-[#0E0E10]">
              <button
                type="button"
                onClick={handleTogglePause}
                style={{ backgroundColor: activeConfig.biome.uiAccent }}
                className="min-h-[44px] flex-1 text-[#FFFFFF] border-2 sm:border-[3px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-none text-sm font-extrabold transition-all"
              >
                {t('resume')} <span className="hidden sm:inline">[P]</span>
              </button>
              {!hud.coopActive && (
                <button
                  type="button"
                  onClick={() =>
                    startRun(
                      generateDimensionWord(),
                      activeConfig.startingWeapon,
                      activeConfig.regimeOverride
                    )
                  }
                  className="min-h-[44px] sm:w-40 bg-[#FFFFFF] hover:bg-[#D8D8D4] border-2 sm:border-[2.5px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[2px] active:shadow-none text-xs font-extrabold text-[#0E0E10] transition-all"
                >
                  {t('restartBtn')}
                </button>
              )}
              <button
                type="button"
                onClick={handleReturnToTitle}
                className="min-h-[44px] sm:w-40 bg-[#FFFFFF] hover:bg-[#D8D8D4] border-2 sm:border-[2.5px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[2px] active:shadow-none text-xs font-extrabold text-[#0E0E10] transition-all"
              >
                {t('abandonBtn')}
              </button>
            </div>
            </ScrollArea>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* ============================================================
          GAME OVER MODAL
         ============================================================ */}
      <AnimatePresence>
      {status === 'GAME_OVER' && hud && (
        <motion.div
          key="gameover-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#0E0E10]/55 safe-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Run Terminated"
        >
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.975 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-lg max-h-full flex flex-col bg-[#F7F7F5] text-[#0E0E10] border-[2.5px] sm:border-[3px] border-[#0E0E10] chromatic-plinth overflow-hidden"
          >
            <ScrollArea className="flex-1 min-h-0" contentClassName="p-4 sm:p-7 space-y-3.5 sm:space-y-5" fadeColor="#F7F7F5">
            <div className="space-y-1">
                <div
                className="text-[10px] sm:text-[11px] font-mono font-extrabold uppercase tracking-[0.14em]"
                style={{ color: activeConfig.biome.uiAccent }}
              >
                {t('tesseractFractured')} {activeConfig.dimensionWord}
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight chromatic-title">
                {t('runTerminatedTitle')}
              </h2>
              <p className="text-xs text-[#383A40]">
                {hud.formDescription} · {activeConfig.dimension.title}
              </p>
            </div>

            <div className="bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#52545A]">{t('durationLabel')}</div>
                <div className="text-base font-extrabold text-[#18181B]">{formatClock(hud.elapsedSec)}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#52545A]">{t('level')}</div>
                <div className="text-base font-extrabold text-[#3F3F46]">{hud.level}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#52545A]">{t('kills')}</div>
                <div className="text-base font-extrabold text-[#BE123C]">{hud.kills}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#52545A]">{t('colossiSlainLabel')}</div>
                <div className="text-base font-extrabold text-[#B45309]">{hud.bossesDefeated}</div>
              </div>
            </div>

            {/* Run Seed & Arena Bar (Consultable & Copyable in Solo & Co-op) */}
            <div className="bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] px-3.5 py-2.5 flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="text-[10px] font-mono font-bold uppercase text-[#52545A] flex items-center gap-1.5 flex-wrap">
                  <span>{lang === 'fr' ? 'Graine de la partie' : 'Run Seed'}</span>
                  <span>·</span>
                  <span className="text-[#0E0E10] font-extrabold">
                    {getSpawnArenaDef(activeConfig.arenaId).name}
                  </span>
                </div>
                <div className="text-sm sm:text-base font-mono font-black tracking-[0.14em] text-[#0E0E10] select-all truncate">
                  {activeConfig.dimensionWord}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    void navigator.clipboard.writeText(activeConfig.dimensionWord);
                    setCopiedRunSeed(true);
                    gameAudio.playUiSelect();
                    window.setTimeout(() => setCopiedRunSeed(false), 1800);
                  }
                }}
                className={`h-9 px-3 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none text-[11px] font-mono font-extrabold uppercase flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  copiedRunSeed
                    ? 'bg-[#DCFCE7] text-[#166534]'
                    : 'bg-[#F5F5F3] hover:bg-[#18181B] hover:text-[#FFFFFF] text-[#0E0E10]'
                }`}
              >
                {copiedRunSeed ? <Check size={13} /> : <Copy size={13} />}
                <span>
                  {copiedRunSeed
                    ? lang === 'fr'
                      ? 'Copié'
                      : 'Copied'
                    : lang === 'fr'
                      ? 'Copier'
                      : 'Copy'}
                </span>
              </button>
            </div>

            {runXpBreakdown && (
              <div className="bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono font-extrabold tabular-nums">
                  <span className="text-[#0E0E10]">
                    {progression.level >= MAX_ACCOUNT_LEVEL
                      ? `Niv. 100 · ${levelProgress.totalXp.toLocaleString()} / ${levelProgress.nextThresholdXp.toLocaleString()} XP`
                      : `Account Lv. ${progression.level}/100`}
                    {runXpBreakdown.newLevel > runXpBreakdown.oldLevel && (
                      <span className="ml-2 px-1.5 py-0.5 bg-[#10B981] text-[#0E0E10] border border-[#0E0E10]">
                        +{runXpBreakdown.newLevel - runXpBreakdown.oldLevel} LEVEL
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {(runXpBreakdown.arenaXpPct ?? 100) > 100 && (
                      <span className="px-1.5 py-0.5 bg-[#FEF3C7] text-[#92400E] border border-[#D97706] text-[10px]">
                        {lang === 'fr' ? 'Arène' : 'Arena'} {runXpBreakdown.arenaXpPct}%
                      </span>
                    )}
                    <span className="text-[#0284C7]">+{runXpBreakdown.xpEarned.toLocaleString()} XP</span>
                  </span>
                </div>
                <div className="w-full h-2.5 bg-[#E4E4E7] border border-[#0E0E10] overflow-hidden">
                  <div
                    className="h-full prism-spectrum-bar transition-all duration-300"
                    style={{ width: `${levelProgress.pct}%` }}
                  />
                </div>
                {(runXpBreakdown.unlockedStarters.length > 0 ||
                  runXpBreakdown.unlockedArenas.length > 0 ||
                  runXpBreakdown.unlockedColors.length > 0 ||
                  runXpBreakdown.unlockedMaterials.length > 0 ||
                  runXpBreakdown.unlockedEnergies.length > 0 ||
                  runXpBreakdown.unlockedEnchants.length > 0 ||
                  runXpBreakdown.unlockedConstellations.length > 0) && (
                  <div className="pt-1 flex flex-wrap gap-1.5 text-[10px] font-mono font-extrabold">
                    {runXpBreakdown.unlockedStarters.map((w) => (
                      <span
                        key={w}
                        className="px-2 py-0.5 bg-[#FEF3C7] text-[#92400E] border border-[#D97706]"
                      >
                        Weapon Unlocked: {WEAPON_DEFS[w].shortName}
                      </span>
                    ))}
                    {runXpBreakdown.unlockedArenas.map((a) => (
                      <span
                        key={a}
                        className="px-2 py-0.5 bg-[#DCFCE7] text-[#166534] border border-[#16A34A]"
                      >
                        Arena: {getSpawnArenaDef(a).name}
                      </span>
                    ))}
                    {runXpBreakdown.unlockedColors.map((c) => (
                      <span
                        key={c}
                        className="px-2 py-0.5 bg-[#E0F2FE] text-[#075985] border border-[#0284C7]"
                      >
                        Hue: {getTesseractColorDef(c).name}
                      </span>
                    ))}
                    {runXpBreakdown.unlockedMaterials.map((m) => (
                      <span
                        key={m}
                        className="px-2 py-0.5 bg-[#F4F4F5] text-[#18181B] border border-[#52525B]"
                      >
                        Material: {getTesseractMaterialDef(m).name}
                      </span>
                    ))}
                    {runXpBreakdown.unlockedEnergies.map((en) => (
                      <span
                        key={en}
                        className="px-2 py-0.5 bg-[#ECFEFF] text-[#0E7490] border border-[#0891B2]"
                      >
                        Energy: {getEnergyColorDef(en).name}
                      </span>
                    ))}
                    {runXpBreakdown.unlockedEnchants.map((ench) => (
                      <span
                        key={ench}
                        className="px-2 py-0.5 bg-[#F3E8FF] text-[#6B21A8] border border-[#9333EA]"
                      >
                        Enchant: {getEnchantmentColorDef(ench).name}
                      </span>
                    ))}
                    {runXpBreakdown.unlockedConstellations.map((c) => (
                      <span
                        key={c}
                        className="px-2 py-0.5 bg-[#F3E8FF] text-[#6B21A8] border border-[#9333EA]"
                      >
                        Constellation: {MERIT_SKILLS[c].shortName}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#4C4E54]">
                {t('finalArsenalTitle')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {hud.weapons.map((w) => {
                  const activeVar = w.variantId ? WEAPON_VARIANTS_MAP[w.variantId] : undefined;
                  const activeUlt = w.ultimateVariant ? ULTIMATE_VARIANTS_MAP[w.ultimateVariant] : undefined;
                  return (
                    <div
                      key={w.id}
                      className="p-2.5 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] flex items-center gap-2.5"
                    >
                      <span className="w-8 h-8 bg-[#E6E6E3] border-2 border-[#0E0E10] flex items-center justify-center shrink-0">
                        <WeaponIcon id={w.id} size={17} isAwakened={w.isAwakened} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#0E0E10] truncate">
                          {w.shortName}
                        </div>
                        <div className="text-[10px] font-mono font-semibold text-[#4C4E54] truncate">
                          {w.isAwakened
                            ? activeUlt
                              ? `${t('tierLabel')} · ${activeUlt.name}`
                              : `Lv. ${w.rank}/${w.maxRank}`
                            : activeVar
                              ? `${activeVar.name} · Lv. ${w.rank}/${w.maxRank}`
                              : `Lv. ${w.rank}/${w.maxRank}`}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {activeSynergies.length > 0 && (
                <div className="text-xs font-bold text-[#B45309] pt-1">
                  Synergies: {activeSynergies.map((s) => s.description).join(' · ')}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              {(lastCoopRoom || hud.coopActive) ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playUiSelect();
                      const code = lastCoopRoom?.roomCode ?? activeConfig.coop?.roomCode ?? null;
                      if (code) {
                        setAutoRejoinRoomCode(code);
                      }
                      setLeaderboardInitialTab('v2_relay');
                      setLeaderboardOpen(true);
                    }}
                    className="w-full min-h-[48px] px-4 bg-[#059669] hover:bg-[#047857] text-[#FFFFFF] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs sm:text-sm font-extrabold uppercase flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <Users size={16} strokeWidth={2.4} />
                    <span>
                      {lang === 'fr'
                        ? `RETOUR AU SALON CO-OP${lastCoopRoom?.roomCode ? ` (#${lastCoopRoom.roomCode})` : ''}`
                        : `RETURN TO CO-OP LOBBY${lastCoopRoom?.roomCode ? ` (#${lastCoopRoom.roomCode})` : ''}`}
                    </span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openConstellation('GAME_OVER')}
                      className="min-h-[40px] px-2 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold text-[#0E0E10] flex items-center justify-center gap-1.5 transition-all"
                    >
                      <MeritOrbVisual
                        tier={merits.killBank >= MERIT_KILLS_COST ? 'powerful' : 'normal'}
                        size={13}
                      />
                      <span className="truncate">
                        {t('catConstellation')} ({merits.killBank}/{MERIT_KILLS_COST})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleReturnToTitle}
                      className="min-h-[40px] px-2 bg-[#FFF1F2] hover:bg-[#BE123C] hover:text-[#FFFFFF] border-[2.5px] border-[#BE123C] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold text-[#BE123C] transition-all cursor-pointer"
                    >
                      {lang === 'fr' ? 'Quitter la Co-op (Menu)' : 'Leave Co-op (Menu)'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        startRun(
                          generateDimensionWord(),
                          activeConfig.startingWeapon,
                          activeConfig.regimeOverride
                        )
                      }
                      style={{ backgroundColor: activeConfig.biome.uiAccent }}
                      className="min-h-[44px] px-2 text-[#FFFFFF] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <UiIcon kind="dice" size={15} />
                      <span>{lang === 'fr' ? 'Nouvelle graine' : 'New Random Run'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        startRun(
                          activeConfig.dimensionWord,
                          activeConfig.startingWeapon,
                          activeConfig.regimeOverride
                        )
                      }
                      className="min-h-[44px] px-2 bg-[#FFFFFF] hover:bg-[#D8D8D4] text-[#0E0E10] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <UiIcon kind="refresh" size={15} />
                      <span>{lang === 'fr' ? 'Même graine' : 'Replay Seed'}</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => openConstellation('GAME_OVER')}
                      className="min-h-[40px] px-2 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold text-[#0E0E10] flex items-center justify-center gap-1.5 transition-all"
                    >
                      <MeritOrbVisual
                        tier={merits.killBank >= MERIT_KILLS_COST ? 'powerful' : 'normal'}
                        size={13}
                      />
                      <span className="truncate">
                        {t('catConstellation')} ({merits.killBank}/{MERIT_KILLS_COST})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.playUiModal(true);
                        setLeaderboardInitialTab('global');
                        setLeaderboardOpen(true);
                      }}
                      className="min-h-[40px] px-2 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold text-[#0E0E10] flex items-center justify-center gap-1.5 transition-all"
                    >
                      <Trophy size={13} strokeWidth={2.3} />
                      <span className="truncate">{t('leaderboardBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleReturnToTitle}
                      className="min-h-[40px] px-2 bg-[#FFFFFF] hover:bg-[#D8D8D4] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] text-xs font-extrabold text-[#0E0E10] transition-all"
                    >
                      {t('mainMenuBtn')}
                    </button>
                  </div>
                </>
              )}
            </div>
            </ScrollArea>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* ============================================================
          TESSERACT FORGE & ARENAS CUSTOMIZATION DRAWER / MODAL
         ============================================================ */}
      <AnimatePresence>
      {customOpen && status === 'TITLE_MENU' && (
        <motion.div
          key="forge-drawer-backdrop"
          onClick={() => {
            acknowledgeUnlockKeys(
              customTab === 'arena' ? unseenInfo.arenaKeys : unseenInfo.hypercubeKeys
            );
            setForgePeek3D(false);
            setCustomOpen(false);
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className={`fixed inset-0 z-40 flex items-end justify-center lg:items-center lg:justify-end ${
            forgePeek3D ? 'bg-transparent pointer-events-none' : 'bg-[#0E0E10]/15'
          } safe-modal-backdrop lg:pr-7`}
          role="dialog"
          aria-modal="true"
          aria-label="Tesseract Forge and Arenas"
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, x: 24, y: 12, scale: 0.975 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 20, y: 10, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto w-full max-w-xl max-h-[70dvh] lg:max-h-[88dvh] flex flex-col bg-[#F7F7F5] text-[#0E0E10] border-[3px] border-[#0E0E10] chromatic-plinth overflow-hidden"
          >
            <div className="h-2 w-full border-b-[2.5px] border-[#0E0E10] prism-spectrum-bar shrink-0" />

            <div className="px-4 sm:px-6 pt-3.5 pb-3 border-b-[2.5px] border-[#0E0E10] bg-[#ECECE8] space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-mono font-extrabold uppercase tracking-[0.14em] text-[#52525B] truncate">
                    Progression · Level {progression.level}/100 ({levelProgress.xpIntoLevel}/{levelProgress.xpNeeded} XP)
                  </div>
                  <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#0E0E10] chromatic-title">
                    {t('forgeTitle')}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setForgePeek3D((v) => !v)}
                    aria-pressed={forgePeek3D}
                    className={`lg:hidden h-11 px-2.5 border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] text-[10px] font-mono font-extrabold uppercase tracking-wider transition-colors ${
                      forgePeek3D
                        ? 'bg-[#0E0E10] text-[#FFFFFF]'
                        : 'bg-[#FFFFFF] text-[#0E0E10]'
                    }`}
                  >
                    {forgePeek3D ? t('expandPanel') : t('peek3d')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      acknowledgeUnlockKeys(
                        customTab === 'arena' ? unseenInfo.arenaKeys : unseenInfo.hypercubeKeys
                      );
                      setForgePeek3D(false);
                      setCustomOpen(false);
                    }}
                    aria-label="Close"
                    className="w-11 h-11 sm:w-10 sm:h-10 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] flex items-center justify-center transition-colors shrink-0"
                  >
                    <UiIcon kind="close" size={16} />
                  </button>
                </div>
              </div>

              {!forgePeek3D && (
                <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (customTab !== 'arena') {
                        acknowledgeUnlockKeys(unseenInfo.hypercubeKeys);
                        setCustomTab('arena');
                      }
                    }}
                    className={`relative py-2 sm:py-2.5 px-2.5 sm:px-3 border-2 sm:border-[2.5px] border-[#0E0E10] text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 truncate ${
                      customTab === 'arena'
                        ? 'text-[#FFFFFF] shadow-[0_2px_0_#0E0E10]'
                        : 'bg-[#FFFFFF] hover:bg-[#F7F7F5] text-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_3px_0_#0E0E10]'
                    }`}
                  >
                    {customTab === 'arena' && (
                      <motion.span
                        layoutId="forge-drawer-tab"
                        transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        className="absolute inset-0 bg-[#0E0E10]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 truncate">{t('tabArenas')} (5)</span>
                    <span className="relative z-10"><NotifyBadge count={unseenInfo.arenasCount} /></span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (customTab !== 'tesseract') {
                        acknowledgeUnlockKeys(unseenInfo.arenaKeys);
                        setCustomTab('tesseract');
                      }
                    }}
                    className={`relative py-2 sm:py-2.5 px-2.5 sm:px-3 border-2 sm:border-[2.5px] border-[#0E0E10] text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 truncate ${
                      customTab === 'tesseract'
                        ? 'text-[#FFFFFF] shadow-[0_2px_0_#0E0E10]'
                        : 'bg-[#FFFFFF] hover:bg-[#F7F7F5] text-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_3px_0_#0E0E10]'
                    }`}
                  >
                    {customTab === 'tesseract' && (
                      <motion.span
                        layoutId="forge-drawer-tab"
                        transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        className="absolute inset-0 bg-[#0E0E10]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 truncate">{t('tabHypercube')}</span>
                    <span className="relative z-10"><NotifyBadge count={unseenInfo.hypercubeCount} /></span>
                  </button>
                </div>
              )}
            </div>

            {!forgePeek3D && (
              <ScrollArea className="flex-1 min-h-0" contentClassName="p-4 sm:p-6 space-y-6" fadeColor="#F7F7F5">
                <AnimatePresence mode="wait">
                {customTab === 'arena' && (
                  <motion.div
                    key="forge-tab-arena"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    {SPAWN_ARENAS.map((a) => {
                      const unlocked = progression.level >= a.unlockLevel;
                      const active = progression.selectedArena === a.id;
                      const arenaKey = getUnlockKey('arena', a.id);
                      const isUnseen = unlocked && unseenInfo.unseenKeys.has(arenaKey);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => {
                            if (!unlocked) return;
                            updateProgression({ selectedArena: a.id });
                            acknowledgeUnlockKeys([arenaKey]);
                          }}
                          className={`relative w-full text-left p-3.5 border-[2.5px] flex items-center justify-between gap-3 transition-all ${
                            !unlocked
                              ? 'bg-[#E4E4E7] border-[#A1A1AA] text-[#71717A] cursor-not-allowed'
                              : active
                                ? 'bg-[#FFFFFF] border-[#0E0E10] ring-2 ring-[#0E0E10] shadow-[0_4px_0_#0E0E10]'
                                : 'bg-[#FFFFFF] hover:bg-[#ECECE8] border-[#0E0E10] shadow-[0_3px_0_#0E0E10]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="w-4 h-12 border-2 border-[#0E0E10] shrink-0"
                              style={{ backgroundColor: a.accentCss }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-sm font-extrabold truncate">{a.name}</span>
                                <span className="px-1.5 py-0.5 text-[9px] font-mono font-bold border border-[#0E0E10]/30 bg-[#F4F4F5] text-[#18181B]">
                                  {a.difficultyBadge}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 text-[9px] font-mono font-black border border-[#0E0E10] ${
                                    a.accountXpPct >= 900
                                      ? 'bg-[#FEF3C7] text-[#92400E]'
                                      : a.accountXpPct >= 300
                                        ? 'bg-[#DCFCE7] text-[#166534]'
                                        : 'bg-[#F4F4F5] text-[#18181B]'
                                  }`}
                                >
                                  XP {a.accountXpPct}%
                                </span>
                                {isUnseen && <NotifyBadge label="NEW" tone="amber" />}
                              </div>
                              <div className="text-[11px] text-[#4C4E54] leading-snug">
                                {a.subtitle}
                              </div>
                              <div className="text-[10px] font-mono text-[#52525B] mt-1 leading-snug">
                                {a.mechanicHint}
                              </div>
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                <span className="px-1.5 py-0.5 text-[9px] font-mono font-bold bg-[#F4F4F5] text-[#0E0E10] border border-[#0E0E10]/25">
                                  {a.passiveSummary}
                                </span>
                                <span className="px-1.5 py-0.5 text-[9px] font-mono font-bold bg-[#EEF2FF] text-[#3730A3] border border-[#4338CA]/30">
                                  {a.eventLabel}
                                </span>
                              </div>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 border text-[10px] font-mono font-extrabold shrink-0 ${
                              !unlocked
                                ? 'bg-[#D4D4D8] border-[#A1A1AA] text-[#52525B]'
                                : active
                                  ? 'bg-[#0E0E10] border-[#0E0E10] text-[#FFFFFF]'
                                  : 'bg-[#F4F4F5] border-[#0E0E10] text-[#0E0E10]'
                            }`}
                          >
                            {!unlocked ? `Lv.${a.unlockLevel}` : active ? t('activeState') : t('selectState')}
                          </span>
                        </button>
                      );
                    })}
                  </motion.div>
                )}

                {customTab === 'tesseract' && (
                  <motion.div
                    key="forge-tab-tesseract"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-6"
                  >
                    {/* Summary Strip */}
                    <div className="bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-6 h-6 border-2 border-[#0E0E10] shrink-0"
                          style={{
                            backgroundColor: getTesseractColorDef(progression.selectedTesseractColor).css,
                          }}
                        />
                        <span
                          className="w-6 h-6 border-2 border-[#0E0E10] shrink-0"
                          style={{
                            background: getTesseractMaterialDef(progression.selectedTesseractMaterial)
                              .swatchGradient,
                          }}
                        />
                        <span
                          className="w-6 h-6 rounded-full border-2 border-[#0E0E10] shrink-0"
                          style={{
                            backgroundColor: getEnergyColorDef(progression.selectedEnergyColor).css,
                          }}
                        />
                        <span
                          className={`w-6 h-6 border-2 border-[#0E0E10] shrink-0 ${
                            progression.enchantEnabled ? 'enchant-swatch-glint' : 'opacity-40'
                          }`}
                          style={{
                            background: progression.enchantEnabled
                              ? getEnchantmentColorDef(progression.selectedEnchantColor).swatchGradient
                              : '#E4E4E7',
                          }}
                        />
                        <div className="font-extrabold min-w-0 truncate">
                          {getTesseractColorDef(progression.selectedTesseractColor).name} ·{' '}
                          {getTesseractMaterialDef(progression.selectedTesseractMaterial).name} ·{' '}
                          {getEnergyColorDef(progression.selectedEnergyColor).name}
                          {progression.enchantEnabled
                            ? ` · ${getEnchantmentColorDef(progression.selectedEnchantColor).name}`
                            : ''}
                        </div>
                      </div>
                    </div>

                    {/* Section 1: Tesseract Hue */}
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0E0E10]">
                          {t('forgeSkinsTitle')} ({TESSERACT_COLORS.length})
                        </h4>
                        <span className="text-[10px] font-mono font-bold text-[#52525B]">
                          {t('unlockedByLevel')}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {TESSERACT_COLORS.map((c) => {
                          const unlocked = progression.level >= c.unlockLevel;
                          const active = progression.selectedTesseractColor === c.id;
                          const colorKey = getUnlockKey('color', c.id);
                          const isUnseen = unlocked && unseenInfo.unseenKeys.has(colorKey);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              disabled={!unlocked}
                              onClick={() => {
                                if (!unlocked) return;
                                updateProgression({ selectedTesseractColor: c.id });
                                acknowledgeUnlockKeys([colorKey]);
                              }}
                              className={`relative p-2.5 border-[2.5px] text-left flex flex-col justify-between gap-2 transition-all ${
                                !unlocked
                                  ? 'bg-[#E4E4E7] border-[#A1A1AA] text-[#71717A] cursor-not-allowed'
                                  : active
                                    ? 'bg-[#FFFFFF] border-[#0E0E10] ring-2 ring-[#0E0E10] shadow-[0_3px_0_#0E0E10]'
                                    : 'bg-[#FFFFFF] hover:bg-[#ECECE8] border-[#0E0E10] shadow-[0_2px_0_#0E0E10]'
                              }`}
                            >
                              {isUnseen && (
                                <NotifyBadge
                                  label="NEW"
                                  tone="amber"
                                  className="absolute -top-2 -right-1.5 z-10"
                                />
                              )}
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className="w-6 h-6 border-2 border-[#0E0E10] shrink-0"
                                  style={{ backgroundColor: c.css }}
                                />
                                <span className="text-[9px] font-mono font-extrabold uppercase">
                                  {!unlocked ? `Lv.${c.unlockLevel}` : active ? t('activeState') : c.rarityLabel}
                                </span>
                              </div>
                              <div className="text-[11px] font-extrabold leading-tight truncate">
                                {c.name}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Section 2: Tesseract Material */}
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0E0E10]">
                          {t('forgeMaterialsTitle')} ({TESSERACT_MATERIALS.length})
                        </h4>
                        <span className="text-[10px] font-mono font-bold text-[#52525B]">
                          PBR shaders
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {TESSERACT_MATERIALS.map((m) => {
                          const unlocked = progression.level >= m.unlockLevel;
                          const active = progression.selectedTesseractMaterial === m.id;
                          const matKey = getUnlockKey('material', m.id);
                          const isUnseen = unlocked && unseenInfo.unseenKeys.has(matKey);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              disabled={!unlocked}
                              onClick={() => {
                                if (!unlocked) return;
                                updateProgression({ selectedTesseractMaterial: m.id });
                                acknowledgeUnlockKeys([matKey]);
                              }}
                              className={`relative p-2.5 border-[2.5px] text-left flex items-center justify-between gap-2.5 transition-all ${
                                !unlocked
                                  ? 'bg-[#E4E4E7] border-[#A1A1AA] text-[#71717A] cursor-not-allowed'
                                  : active
                                    ? 'bg-[#FFFFFF] border-[#0E0E10] ring-2 ring-[#0E0E10] shadow-[0_3px_0_#0E0E10]'
                                    : 'bg-[#FFFFFF] hover:bg-[#ECECE8] border-[#0E0E10] shadow-[0_2px_0_#0E0E10]'
                              }`}
                            >
                              {isUnseen && (
                                <NotifyBadge
                                  label="NEW"
                                  tone="amber"
                                  className="absolute -top-2 -right-1.5 z-10"
                                />
                              )}
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className="w-7 h-7 border-2 border-[#0E0E10] shrink-0"
                                  style={{ background: m.swatchGradient }}
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-extrabold truncate">{m.name}</div>
                                  <div className="text-[10px] text-[#52525B] truncate">{m.subtitle}</div>
                                </div>
                              </div>
                              <span className="text-[10px] font-mono font-extrabold shrink-0">
                                {!unlocked ? `Lv.${m.unlockLevel}` : active ? t('activeState') : t('selectState')}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Section 3: Refraction Energy */}
                    <section className="space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0E0E10]">
                        {t('forgeEnergyTitle')} ({ENERGY_COLORS.length})
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {ENERGY_COLORS.map((c) => {
                          const unlocked = progression.level >= c.unlockLevel;
                          const active = progression.selectedEnergyColor === c.id;
                          const energyKey = getUnlockKey('energy', c.id);
                          const isUnseen = unlocked && unseenInfo.unseenKeys.has(energyKey);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              disabled={!unlocked}
                              onClick={() => {
                                if (!unlocked) return;
                                updateProgression({ selectedEnergyColor: c.id });
                                acknowledgeUnlockKeys([energyKey]);
                              }}
                              className={`relative p-2.5 border-[2.5px] text-left flex flex-col justify-between gap-2 transition-all ${
                                !unlocked
                                  ? 'bg-[#E4E4E7] border-[#A1A1AA] text-[#71717A] cursor-not-allowed'
                                  : active
                                    ? 'bg-[#FFFFFF] border-[#0E0E10] ring-2 ring-[#0E0E10] shadow-[0_3px_0_#0E0E10]'
                                    : 'bg-[#FFFFFF] hover:bg-[#ECECE8] border-[#0E0E10] shadow-[0_2px_0_#0E0E10]'
                              }`}
                            >
                              {isUnseen && (
                                <NotifyBadge
                                  label="NEW"
                                  tone="amber"
                                  className="absolute -top-2 -right-1.5 z-10"
                                />
                              )}
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className="w-6 h-6 rounded-full border-2 border-[#0E0E10] shrink-0"
                                  style={{ backgroundColor: c.css }}
                                />
                                <span className="text-[9px] font-mono font-extrabold uppercase">
                                  {!unlocked ? `Lv.${c.unlockLevel}` : active ? t('activeState') : c.rarityLabel}
                                </span>
                              </div>
                              <div className="text-[11px] font-extrabold leading-tight truncate">
                                {c.name}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Section 4: Enchantment Shimmer & Glow */}
                    <section className="space-y-3 pt-2 border-t-2 border-[#0E0E10]/15">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h4 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0E0E10]">
                            {t('forgeEnchantTitle')} ({ENCHANTMENT_COLORS.length})
                          </h4>
                          <p className="text-[10px] text-[#52525B] mt-0.5">
                            {t('forgeEnchantDesc')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateProgression({ enchantEnabled: !progression.enchantEnabled })
                          }
                          aria-pressed={progression.enchantEnabled}
                          className={`min-h-[36px] px-3 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] text-[11px] font-mono font-extrabold uppercase tracking-wider shrink-0 transition-all ${
                            progression.enchantEnabled
                              ? 'bg-[#7C3AED] text-[#FFFFFF]'
                              : 'bg-[#FFFFFF] hover:bg-[#ECECE8] text-[#0E0E10]'
                          }`}
                        >
                          {progression.enchantEnabled ? t('activeState') : t('offState')}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {ENCHANTMENT_COLORS.map((ench) => {
                          const unlocked = progression.level >= ench.unlockLevel;
                          const active =
                            progression.enchantEnabled &&
                            progression.selectedEnchantColor === ench.id;
                          const enchKey = getUnlockKey('enchant', ench.id);
                          const isUnseen = unlocked && unseenInfo.unseenKeys.has(enchKey);
                          return (
                            <button
                              key={ench.id}
                              type="button"
                              disabled={!unlocked}
                              onClick={() => {
                                if (!unlocked) return;
                                updateProgression({
                                  enchantEnabled: true,
                                  selectedEnchantColor: ench.id,
                                });
                                acknowledgeUnlockKeys([enchKey]);
                              }}
                              className={`relative p-2.5 border-[2.5px] text-left flex flex-col justify-between gap-2 transition-all ${
                                !unlocked
                                  ? 'bg-[#E4E4E7] border-[#A1A1AA] text-[#71717A] cursor-not-allowed'
                                  : active
                                    ? 'bg-[#FFFFFF] border-[#0E0E10] ring-2 ring-[#7C3AED] shadow-[0_3px_0_#0E0E10]'
                                    : 'bg-[#FFFFFF] hover:bg-[#ECECE8] border-[#0E0E10] shadow-[0_2px_0_#0E0E10]'
                              }`}
                            >
                              {isUnseen && (
                                <NotifyBadge
                                  label="NEW"
                                  tone="amber"
                                  className="absolute -top-2 -right-1.5 z-10"
                                />
                              )}
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`w-7 h-7 border-2 border-[#0E0E10] shrink-0 ${
                                    unlocked ? 'enchant-swatch-glint' : ''
                                  }`}
                                  style={{ background: ench.swatchGradient }}
                                />
                                <span className="text-[9px] font-mono font-extrabold uppercase">
                                  {!unlocked
                                    ? `Lv.${ench.unlockLevel}`
                                    : active
                                      ? t('activeState')
                                      : ench.rarityLabel}
                                </span>
                              </div>
                              <div className="text-[11px] font-extrabold leading-tight truncate">
                                {ench.name}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  </motion.div>
                )}
                </AnimatePresence>
              </ScrollArea>
            )}
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      <AnimatePresence>
      {roadmapOpen && status === 'TITLE_MENU' && (
        <LevelRoadmapModal
          key="level-roadmap-modal"
          level={progression.level}
          totalXp={progression.totalXp}
          unseenKeys={unseenInfo.unseenKeys}
          onClose={() => {
            gameAudio.playUiModal(false);
            setRoadmapOpen(false);
          }}
        />
      )}
      </AnimatePresence>

      <AnimatePresence>
      {status === 'CONSTELLATION' && (
        <MeritConstellationModal
          key="merit-constellation-modal"
          store={merits}
          weaponTree={weaponTree}
          accountLevel={progression.level}
          unseenKeys={unseenInfo.unseenKeys}
          onAcknowledgeKeys={acknowledgeUnlockKeys}
          rendererRef={rendererRef}
          avatarRef={sanctuaryAvatarRef}
          onChangeStore={(next) => setMerits(saveMeritStore(next))}
          onChangeWeaponTree={handleChangeWeaponTree}
          onActiveSkillChange={(id) => {
            activeConstellationSkillRef.current = id;
          }}
          onActiveWeaponChange={(id) => {
            activeConstellationWeaponRef.current = id;
          }}
          onForgeOrSocketPulse={(strength) =>
            rendererRef.current?.triggerConstellationPulse(strength)
          }
          onClose={closeConstellation}
        />
      )}
      </AnimatePresence>

      <AnimatePresence>
      {codexOpen && (
        <CodexModal
          key="codex-modal"
          codex={codex}
          unseenKeys={unseenInfo.unseenKeys}
          onAcknowledgeKeys={acknowledgeUnlockKeys}
          onClaimEnemyReward={handleClaimCodexEnemyReward}
          onClose={() => {
            gameAudio.playUiModal(false);
            setCodexOpen(false);
          }}
          onSelectDimension={(word) => {
            setDimensionInput(word);
            if (status !== 'TITLE_MENU' && status !== 'CONSTELLATION') {
              startRun(word, selectedWeapon, regimeOverride);
            }
          }}
        />
      )}
      </AnimatePresence>

      <AnimatePresence>
      {settingsOpen && (
        <SettingsModal
          key="settings-modal"
          isOpen={settingsOpen}
          screenShakeEnabled={screenShakeEnabled}
          onToggleScreenShake={(val) => {
            setScreenShakeEnabled(val);
            if (typeof window !== 'undefined') {
              localStorage.setItem('magic_geometry_screenshake', String(val));
            }
            if (rendererRef.current) {
              rendererRef.current.screenShakeEnabled = val;
            }
          }}
          graphicsQuality={graphicsQuality}
          onChangeGraphicsQuality={handleChangeGraphicsQuality}
          autoDowngradeEnabled={autoDowngradeEnabled}
          onToggleAutoDowngrade={handleToggleAutoDowngrade}
          onReplayIntro={
            status !== 'INTRO_CURTAIN' && status !== 'INTRO_CINEMATIC'
              ? () => startIntroCinematic('settings_replay')
              : undefined
          }
          onResetAccount={handleResetAccount}
          defaultCreditsOpen={settingsOpenCredits}
          cloudUser={effectiveCloudUser}
          authBusy={authBusy}
          authError={authError}
          onSignInGoogle={() => void handleSignInGoogle()}
          onSignOutGoogle={() => void handleSignOutGoogle()}
          onSyncCloudNow={() => void handleSyncCloudNow()}
          onOpenLeaderboard={() => {
            setSettingsOpen(false);
            setLeaderboardOpen(true);
          }}
          onClose={() => {
            gameAudio.playUiModal(false);
            setSettingsOpen(false);
            setSettingsOpenCredits(false);
          }}
        />
      )}
      </AnimatePresence>

      <LeaderboardModal
        isOpen={leaderboardOpen}
        onClose={() => {
          gameAudio.playUiModal(false);
          setAutoRejoinRoomCode(null);
          setLeaderboardOpen(false);
        }}
        initialTab={leaderboardInitialTab}
        cloudUser={effectiveCloudUser}
        authBusy={authBusy}
        authError={authError}
        onSignInGoogle={() => void handleSignInGoogle()}
        onOpenSettings={() => {
          setSettingsOpenCredits(false);
          setSettingsOpen(true);
        }}
        selectedArenaId={progression.selectedArena}
        accountLevel={progression.level}
        dimensionWord={dimensionInput}
        selectedTesseractColorId={progression.selectedTesseractColor}
        selectedEnergyColorId={progression.selectedEnergyColor}
        autoRejoinRoomCode={autoRejoinRoomCode}
        lastCoopSeed={lastCoopSeed}
        onAutoRejoinHandled={() => setAutoRejoinRoomCode(null)}
        onAfkKick={(reason) => showTimedToast(reason, 4800)}
        onEnterCoopLobby={(sess) => {
          setLeaderboardOpen(false);
          enterCoopLobby(sess);
        }}
        onLaunchCoopRun={(coopConfig, arenaId, word) => {
          startRun(word, selectedWeapon, regimeOverride, {
            coop: coopConfig,
            arenaId,
            word,
          });
        }}
      />

      {status === 'COOP_LOBBY' && coopLobbySession && (
        <CoopLobbyOverlay
          session={coopLobbySession}
          remoteMembers={coopLobbyRemotes.map((rp) => ({
            slot: rp.slot,
            pseudo: rp.pseudo,
            accountLevel: rp.accountLevel ?? rp.level ?? 1,
            isHost: Boolean(rp.isHost || rp.slot === 1),
            isReady: Boolean(rp.lobbyReady),
            connected: rp.connected,
            colorId: rp.tesseractColorId,
            materialId: rp.tesseractMaterialId ?? 'matte_clay',
            energyColorId: rp.energyColorId,
            enchantEnabled: rp.enchantEnabled,
            enchantColorId: rp.enchantColorId,
            renderX: rp.renderX,
            renderZ: rp.renderZ,
            renderHeading: rp.renderHeading,
          }))}
          projectedLabels={coopLobbyProjectedLabels}
          twStatus={coopLobbyTwStatus}
          isLocalReady={coopLobbyReady}
          isHost={Boolean(effectiveCloudUser && coopLobbySession.room.hostUid === effectiveCloudUser.uid)}
          accountLevel={progression.level}
          onToggleReady={handleToggleCoopLobbyReady}
          onLeaveRoom={handleLeaveCoopLobby}
          onUpdateArena={handleHostUpdateArena}
          onRandomizeSeed={handleHostRandomizeSeed}
          onLaunchMatch={handleHostLaunchMatch}
          onTriggerEmote={handleTriggerLobbyEmote}
          launchCountdown={coopLaunchCountdown}
          onTouchSteer={(dx, dy, active) => {
            coopLobbyJoystickRef.current = { dx, dy, active };
          }}
        />
      )}

      <DebugPanelModal
        open={debugPanelOpen}
        onClose={() => setDebugPanelOpen(false)}
        inRun={Boolean(engineRef.current) && (status === 'PLAYING' || status === 'PAUSED' || status === 'LEVEL_UP')}
        currentSpeed={gameSpeed}
        godMode={godMode}
        initialArenaId={activeConfig?.arenaId ?? progression.selectedArena}
        initialWeaponId={selectedWeapon}
        getRenderStats={() =>
          rendererRef.current?.getRenderStats() ?? {
            fps: 60,
            frameMs: 16.6,
            effectiveDpr: 1.0,
            dynamicScale: 1.0,
            drawCalls: 0,
            triangles: 0,
            geometries: 0,
            textures: 0,
            qualityPreset: graphicsQualityRef.current,
          }
        }
        onChangeGameSpeed={(spd) => {
          enterDebugSandbox();
          gameSpeedRef.current = spd;
          setGameSpeed(spd);
          showTimedToast(`Vitesse de jeu · ×${spd}`, 1600);
        }}
        onToggleGodMode={() => {
          enterDebugSandbox();
          const next = !godModeRef.current;
          godModeRef.current = next;
          setGodMode(next);
          if (engineRef.current) engineRef.current.godMode = next;
          showTimedToast(`God Mode · ${next ? 'Activé' : 'Désactivé'}`, 1600);
        }}
        onLaunchCustomRun={handleLaunchCustomDebugRun}
        onGrantAccountMax={() => {
          enterDebugSandbox();
          setProgression((prev) => grantLevel100Progression(prev));
          showTimedToast('Niveau 100 & tous les cosmétiques débloqués (Debug)', 2400);
        }}
        onGrantMaxMerits={() => {
          enterDebugSandbox();
          setMerits((prev) => {
            const totals = getTotalMeritCounts(prev);
            const socketedNormal = totals.normal - prev.reserve.normal;
            const socketedPowerful = totals.powerful - prev.reserve.powerful;
            const socketedUltimate = totals.ultimate - prev.reserve.ultimate;
            return saveMeritStore({
              ...prev,
              reserve: {
                normal: Math.max(0, MERIT_MAX_CAPS.normal - socketedNormal),
                powerful: Math.max(0, MERIT_MAX_CAPS.powerful - socketedPowerful),
                ultimate: Math.max(0, MERIT_MAX_CAPS.ultimate - socketedUltimate),
              },
            });
          });
          showTimedToast(
            `Max Mérites (${MERIT_MAX_CAPS.normal} / ${MERIT_MAX_CAPS.powerful} / ${MERIT_MAX_CAPS.ultimate})`,
            2400
          );
        }}
        onUnlockAllCodex={() => {
          enterDebugSandbox();
          const allEnemies = Object.keys(ENEMY_CATALOG) as EnemyKind[];
          const allSynergies = evaluateSynergies({}, {}).map((s) => s.id);
          setCodex((prev) =>
            mergeCodexDiscovery(prev, allEnemies, [...WEAPON_ORDER], allSynergies, 'INFINITY')
          );
          showTimedToast('Codex complet débloqué (Debug)', 2200);
        }}
        onQueueCards={handleQueueDebugCards}
        onGrantWeapon={(id, toMax) => {
          enterDebugSandbox();
          const eng = engineRef.current;
          if (!eng) return;
          eng.debugGrantWeapon(id, toMax);
          setHud(eng.getHudSnapshot());
          if (eng.pendingEvolution) {
            const nextEvo: PendingEvolution = { ...eng.pendingEvolution };
            pendingEvolutionRef.current = nextEvo;
            setPendingEvolution(nextEvo);
            setDebugPanelOpen(false);
            setStatusSynced('LEVEL_UP');
          } else {
            showTimedToast(`Give · ${WEAPON_DEFS[id].shortName}${toMax ? ' MAX' : ' +1'}`, 1600);
          }
        }}
        onGrantPassive={(id) => {
          enterDebugSandbox();
          const eng = engineRef.current;
          if (!eng) return;
          eng.debugGrantPassive(id);
          setHud(eng.getHudSnapshot());
          showTimedToast(`Give · ${PASSIVE_DEFS[id].shortName} +1`, 1600);
        }}
        onFullHeal={() => {
          enterDebugSandbox();
          const eng = engineRef.current;
          if (!eng) return;
          eng.debugFullHeal();
          setHud(eng.getHudSnapshot());
          showTimedToast('Soin complet · 100% PV', 1500);
        }}
        onAdvanceMinutes={(deltaMin) => {
          enterDebugSandbox();
          const eng = engineRef.current;
          if (!eng) return;
          const nextMin = eng.elapsedSec / 60 + deltaMin;
          eng.jumpToMinute(nextMin);
          setHud(eng.getHudSnapshot());
          showTimedToast(`Temps avancé à ${Math.round(nextMin)} min`, 1800);
        }}
        onSpawnBoss={() => {
          enterDebugSandbox();
          const eng = engineRef.current;
          if (!eng) return;
          eng.debugSpawnBoss();
          setHud(eng.getHudSnapshot());
          setDebugPanelOpen(false);
        }}
        onTriggerSpecialWave={() => {
          enterDebugSandbox();
          const eng = engineRef.current;
          if (!eng) return;
          eng.debugTriggerSpecialWave();
          setHud(eng.getHudSnapshot());
          setDebugPanelOpen(false);
        }}
        onClearEnemies={() => {
          enterDebugSandbox();
          const eng = engineRef.current;
          if (!eng) return;
          eng.debugClearEnemies();
          setHud(eng.getHudSnapshot());
        }}
      />
    </div>
  );
}
