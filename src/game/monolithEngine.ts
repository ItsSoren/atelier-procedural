import {
  type ArenaConstrainResult,
  type ColossalSteeringResult,
  type ColumnRaycastResult,
  constrainToArena,
  computeColossalSteeringTarget,
  isOnColossalTerrain,
  pickColossalSpawnPoint,
  raycastColumns,
  resolveCircleColumns,
} from './arenaTopology';
import {
  ARENA_BOSSES,
  ARENA_ORDER,
  BOSS_ARENA_MAP,
  BOSS_DISPLAY_NAMES,
  ENEMY_MODIFIER_META,
  PASSIVE_DEFS,
  PASSIVE_ORDER,
  ULTIMATE_VARIANTS_MAP,
  WEAPON_DEFS,
  WEAPON_ORDER,
  WEAPON_VARIANTS_MAP,
  createRng,
  evaluateSynergies,
  getAbilityStatsLine,
  getNormalizedWeaponRank,
  getPlayerFormDescription,
  getUpgradeTags,
  hashDimensionWord,
  isBossKind,
} from './catalog';
import { getEnergyColorDef, getSpawnArenaDef } from './progression';
import { gameAudio } from './sound';
import { SpatialHashGrid } from './spatialGrid';
import {
  CoopTurboWarpSession,
  type CoopHostSignal,
  type CoopRemoteFireEvent,
} from './turbowarpCloud';
import { getWeaponMasteryBonus } from './weaponTree';
import type {
  ActiveBeam,
  ActiveBossHudInfo,
  ActiveProjectile,
  ActiveWhipSlash,
  ActiveZone,
  AtmosphericEventKind,
  AtmosphericEventSnapshot,
  BossKind,
  ChimeraAbilityId,
  ChimeraCrownKind,
  ChimeraSpec,
  CoopAllyHudEntry,
  CoopHostBossState,
  CoopPlayerStatus,
  CritBolt,
  CritPopup,
  Enemy,
  EnemyKind,
  EnemyModifierId,
  FamiliarVisualState,
  FractureShard,
  HudSnapshot,
  MinkowskiReflectionState,
  OrbitVisualState,
  PassiveId,
  PendingEvolution,
  PendulumVisualState,
  PlayerFormTier,
  PlayerStatsSnapshot,
  RelicBonusType,
  RemotePlayerState,
  RunConfig,
  ShardShape,
  ShockRing,
  StandardEnemyKind,
  SynergyInfo,
  TetherLinkVisual,
  UltimateVariantId,
  UpgradeChoice,
  WeaponId,
  WeaponVariantId,
  XpCrystal,
} from './types';

export const MAX_RUN_LEVEL = 45;
const BOSS_INTERVAL_SEC = 90;
const OVERFLOW_START_SEC = 720; // 12:00 — Intentional Pac-Man 256 / Dimensional Overflow regime
const MAX_ACTIVE_ENEMIES = 260;
const MAX_WEAPONS = 4;
const MAX_PASSIVES = 4;

const STANDARD_CHIMERA_CHASSIS: StandardEnemyKind[] = [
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

const CHIMERA_MINERAL_TINTS = [
  0x2c3645, // deep slate
  0x523632, // burnt umber
  0x324740, // dark verdigris
  0x473a54, // basalt plum
  0x614b34, // weathered bronze
  0x262930, // graphite charcoal
  0x414f5c, // iron pewter
];

// Intentional Pac-Man 256 / memory-overflow corrupted high-contrast hues (12m+)
const OVERFLOW_ANOMALY_TINTS = [
  0x00e5ff, // kill-screen cyan
  0xff0099, // binary magenta
  0xd9f99d, // phosphor lime
  0xfacc15, // arcade yellow
  0xf8fafc, // null white
  0xff2442, // stack overflow crimson
];

const SPECIAL_WAVES: Array<{
  label: string;
  tintHex: number;
  speedMult: number;
  hpMult: number;
  forcedModifier?: EnemyModifierId;
  kinds: EnemyKind[];
}> = [
  {
    label: 'Azure Swarm · Velocity',
    tintHex: 0x38bdf8,
    speedMult: 1.22,
    hpMult: 0.88,
    kinds: ['tetra_dart', 'spike_star'],
  },
  {
    label: 'Amber Phalanx · Hexahedra',
    tintHex: 0xf59e0b,
    speedMult: 0.92,
    hpMult: 1.32,
    kinds: ['cube_heavy', 'dodeca_guard', 'chrono_sentinel'],
  },
  {
    label: 'Astral Volley · Orb Casters',
    tintHex: 0xa855f7,
    speedMult: 1.04,
    hpMult: 1.05,
    kinds: ['orb_caster', 'torus_weaver', 'octa_drone'],
  },
  {
    label: 'Crimson Assault · Prisms',
    tintHex: 0xf43f5e,
    speedMult: 1.1,
    hpMult: 1.05,
    kinds: ['prism_turret', 'torus_weaver', 'spike_star'],
  },
  {
    label: 'Emerald Bastion · Sentinels',
    tintHex: 0x10b981,
    speedMult: 0.98,
    hpMult: 1.24,
    kinds: ['chrono_sentinel', 'torus_weaver'],
  },
];

export class MonolithEngine {
  readonly config: RunConfig;
  readonly arenaSeed: number;
  readonly firstRunGuided: boolean;
  private rng: () => number;
  private worldRng: () => number;
  public nextEnemySyncId = 0;
  private pendingBossDmgTargetSyncId = 0;
  private pendingBossDmgDelta = 0;
  private pendingBossDmgSeq = 0;
  private lastKilledEnemySyncId1 = 0;
  private lastKilledEnemySyncId2 = 0;
  private grid = new SpatialHashGrid(4);
  private nextId = 1;
  hasPlayerMoved = false;
  suppressPlayerInput = false;

  // Player state (XZ plane in meters, Y is vertical)
  playerX = 0;
  playerZ = 0;
  playerVx = 0;
  playerVz = 0;
  playerHeading = -Math.PI * 0.75;
  hp = 165;
  maxHp = 165;
  invulnTimer = 0;
  private hpRegenAcc = 0;
  private speedBoostTimer = 0;

  // Progression
  elapsedSec = 0;
  level = 1;
  xp = 0;
  xpToNext = 22;
  kills = 0;
  bossesDefeated = 0;
  private bossesSpawned = 0;
  private nextBossSec = BOSS_INTERVAL_SEC;
  private lastFormTier: PlayerFormTier = 1;

  // Camera & Juice
  frustumHalfH = 18.5;
  private lastViewportAspect = 1.6;
  screenShake = 0;
  distortionPulse = 0;
  public shardBudgetScale = 1;
  public godMode = false;

  private pickupCombo = 0;
  private pickupComboTimer = 0;
  private alertMessage: string | null = null;
  private alertTimer = 0;
  frenzyTimer = 0;
  chronosTimer = 0;
  cloneTimer = 0;
  cloneX = 0;
  cloneZ = 0;
  cloneHeading = -Math.PI * 0.75;
  private cloneVx = 0;
  private cloneVz = 0;
  private cloneWayX = 0;
  private cloneWayZ = 0;
  private cloneWayTimer = 0;
  private cloneWeaponCooldowns: Partial<Record<WeaponId, number>> = {};
  private cloneOrbitHitCooldowns = new Map<number, number>();
  private whipTempestToggle = false;
  private vampKillCounter = 0;
  shieldCooldown = 0;
  shieldHitTimer = 0;
  shieldReloadFlashTimer = 0;
  private echoQueue: Array<{ weaponId: WeaponId; delay: number }> = [];
  private laserSweepAngle = 0;
  private orbitPulsePhase = 0;
  private orbitPulseWasIn = false;

  // Adaptive Director
  private recentKillAcc = 0;
  directorIntensity = 1.0;
  activeWaveLabel: string | null = null;
  private activeWaveTimer = 0;
  private inOverclockPylon = false;

  // Tesseract Death Cinematic (0 HP freeze -> spasm -> white obliteration flash -> Game Over)
  deathPhase: 'none' | 'freeze' | 'spasm' | 'flash' | 'done' = 'none';
  deathTimer = 0;
  deathFlashAlpha = 0;
  private deathDetonated = false;
  private deathSpasmArcTimer = 0;

  // Arc static charge buildup (< 0.25s before chain discharge)
  arcChargeTimer = 0;
  arcChargeMax = 0.22;
  private arcChargePending = false;

  // Cursor / Directional Aim
  private cursorWorldAngle: number | null = null;
  private hasActiveMoveInput = false;

  // Arsenal, Variants & Ultimates
  weaponRanks: Partial<Record<WeaponId, number>> = {};
  weaponVariants: Partial<Record<WeaponId, WeaponVariantId>> = {};
  weaponUltimates: Partial<Record<WeaponId, UltimateVariantId>> = {};
  passiveRanks: Partial<Record<PassiveId, number>> = {};
  pendingUltimateWeapon: WeaponId | null = null;
  pendingEvolution: PendingEvolution | null = null;
  private weaponCooldowns: Partial<Record<WeaponId, number>> = {};
  private orbitAngle = 0;
  private orbitHaloHitCount = 0;
  private orbitHitCooldowns = new Map<number, number>();
  private orbitVisuals: OrbitVisualState[] = [];
  private familiarAngle = 0;
  private familiarVisuals: FamiliarVisualState[] = [];

  // Foucault Pendulum continuous state (fixed-world-anchor swings + smooth between-swing glides)
  private pendulumPrecession = 0;
  private pendulumPhase = 0;
  private pendulumSubAngle = 0;
  private pendulumQuakeTick = 0;
  private pendulumHitCooldowns = new Map<number, number>();
  private pendulumPrevSin: [number, number, number] = [0, 0, 0];
  private pendulumInit: [boolean, boolean, boolean] = [false, false, false];
  private pendulumMode: [0 | 1, 0 | 1, 0 | 1] = [0, 0, 0]; // 0 = SWING (locked anchor), 1 = GLIDE (reposition)
  private pendulumSwingU: [number, number, number] = [0.0, 0.34, 0.67];
  private pendulumGlideT: [number, number, number] = [0, 0, 0];
  private pendulumPivotX: [number, number, number] = [0, 0, 0];
  private pendulumPivotZ: [number, number, number] = [0, 0, 0];
  private pendulumStartPivotX: [number, number, number] = [0, 0, 0];
  private pendulumStartPivotZ: [number, number, number] = [0, 0, 0];
  private pendulumTargetPivotX: [number, number, number] = [0, 0, 0];
  private pendulumTargetPivotZ: [number, number, number] = [0, 0, 0];
  private pendulumSliceAngles: [number, number, number] = [2.2, 4.3, 0.15];
  private pendulumStartSliceAngles: [number, number, number] = [2.2, 4.3, 0.15];
  private pendulumTargetSliceAngles: [number, number, number] = [2.2, 4.3, 0.15];
  private pendulumOrbitAngles: [number, number, number] = [0.65, 2.75, 4.85];
  private pendulumVisuals: PendulumVisualState[] = [];

  // Fractal Diapason Major Chord state
  private diapasonChordGroupSeq = 1;
  private diapasonChordTick = 0;
  private chordTriadScratch: Enemy[] = [];
  private resonanceScratchBuf: Enemy[] = [];
  private pendingZonesScratch: ActiveZone[] = [];

  // Minkowski Mirror autonomous taunting doubles (up to 10 active regardless of level)
  private pathHistX = new Float32Array(180);
  private pathHistZ = new Float32Array(180);
  private pathHistH = new Float32Array(180);
  private pathHistHead = 0;
  private pathHistCount = 0;
  private pathHistAcc = 0;
  private minkowskiClones: Array<{
    id: number;
    x: number;
    z: number;
    vx: number;
    vz: number;
    heading: number;
    hp: number;
    maxHp: number;
    primaryCd: number;
    tauntCd: number;
    armedCd: number;
    contactHitCd: number;
    pulseFlash: number;
    tauntPulse: number;
    rollPhase: number;
    convergeStartX: number;
    convergeStartZ: number;
    convergeTargetX: number;
    convergeTargetZ: number;
  }> = [];
  private minkowskiSpawnTimer = 0.45;
  private minkowskiImplosionTimer = 3.2;
  private minkowskiHitCooldowns = new Map<number, number>();
  private minkowskiConvergeTimer = 3.6;
  private minkowskiConvergeActive = 0;
  private minkowskiVisuals: MinkowskiReflectionState[] = [];

  // Active Entities
  enemies: Enemy[] = [];
  projectiles: ActiveProjectile[] = [];
  zones: ActiveZone[] = [];
  beams: ActiveBeam[] = [];
  whipSlashes: ActiveWhipSlash[] = [];
  rings: ShockRing[] = [];
  crystals: XpCrystal[] = [];
  shards: FractureShard[] = [];
  critPopups: CritPopup[] = [];
  critBolts: CritBolt[] = [];
  private overflowAlertShown = false;
  encounteredEnemies = new Set<EnemyKind>(['tetra_dart']);

  // Spawners (accelerated Prime 5-10m & Endgame 10-15m pacing)
  private spawnAccumulator = 0;
  private hordeWaveTimer = 26;
  private traversalSquadTimer = 36;
  private salvoKind: EnemyKind = 'tetra_dart';
  private salvoSwitchTimer = 18;
  private waveSegmentIndex = -1;
  private activeSegmentKinds: EnemyKind[] = ['tetra_dart'];

  // Input
  private keys = new Set<string>();
  pointerActive = false;
  pointerOriginX = 0;
  pointerOriginY = 0;
  pointerCurX = 0;
  pointerCurY = 0;

  // Scratch buffers & zero-allocation object pools
  private queryBuf: Enemy[] = [];
  private splashBuf: Enemy[] = [];
  private chainExclude = new Set<number>();
  private arcFirstExclude = new Set<number>();
  private enemyById = new Map<number, Enemy>();
  private arenaConstrainScratch: ArenaConstrainResult = {
    x: 0,
    z: 0,
    hit: false,
    nx: 0,
    nz: 0,
  };
  private colossalSteerScratch: ColossalSteeringResult = {
    tx: 0,
    tz: 0,
    chosenSide: 0,
    detouring: false,
  };
  private columnRayScratch: ColumnRaycastResult = {
    hit: false,
    t: 1,
    dist: 0,
    x: 0,
    z: 0,
    nx: 0,
    nz: 0,
  };
  private hitSetPool: Set<number>[] = [];
  private cooldownMapPool: Map<number, number>[] = [];
  private laserLockedScratch: Enemy[] = [];
  private laserPickedIds = new Set<number>();
  private whipAnglesScratch: number[] = [];
  private cloneEmitterScratch: Array<{
    x: number;
    y: number;
    z: number;
    angle: number;
    scale: number;
  }> = [];
  private orbitPtsScratch: Array<{ x: number; z: number }> = [];
  private crystalBuckets = new Map<number, XpCrystal[]>();
  private crystalBucketPool: XpCrystal[][] = [];
  private crystalBurstsScratch: XpCrystal[] = [];
  private crystalMergeActiveScratch: XpCrystal[] = [];

  // Cached stats & HUD snapshot fragments (invalidated only on upgrade/discovery)
  private arsenalDirty = true;
  private encounteredDirty = true;
  private cachedSynergies: SynergyInfo[] = [];
  private cachedHasReachSyn = false;
  private cachedHasKineticSyn = false;
  private cachedHasImpactSyn = false;
  private cachedHasGravitySyn = false;
  private cachedHasReaperSyn = false;
  private cachedHasSingularitySyn = false;
  private cachedHasLashSyn = false;
  private cachedHasWakeSyn = false;
  private cachedHasStellarSyn = false;
  private cachedHasMinesSyn = false;
  private cachedHasPendulumSyn = false;
  private cachedHasDiapasonSyn = false;
  private cachedHasGuillotineSyn = false;
  private cachedHasMinkowskiSyn = false;
  private cachedFrameCritChance = 0;
  private cachedFrameAreaMult = 1;
  private cachedWeaponsSnapshot: HudSnapshot['weapons'] = [];
  private cachedPassivesSnapshot: HudSnapshot['passives'] = [];
  private cachedEncounteredArray: EnemyKind[] = ['tetra_dart'];

  // Merit meta-progression & scale
  readonly merit: NonNullable<RunConfig['meritBonuses']>;
  playerScale = 1;
  private baseVariantFallbackWeapons = new Set<WeaponId>();

  // Adaptive Endgame Director & Cross-Arena Boss State
  private lastSpawnedBossKind: BossKind | null = null;
  private adaptiveGambitTimer = 16.0;
  private lastAdaptiveGambit:
    | 'encirclement_pincer'
    | 'mega_swarm'
    | 'multi_boss'
    | 'chimera_pack'
    | null = null;
  private adaptiveGambitCount = 0;
  private chimeraSoloTimer = 14.0;
  private cachedActiveBosses: ActiveBossHudInfo[] = [];

  private openingWaveSpawned = false;

  // Discrete 30-second Atmospheric Events (Fog, Eclipse, Prismatic Storm)
  atmosphericEventKind: AtmosphericEventKind | null = null;
  atmosphericEventRemaining = 0;
  atmosphericEventDuration = 30;
  atmosphericEventBlend = 0;
  atmosphericStormFlash = 0;
  private nextAtmosphericEventSec = 82;
  private lastAtmosphericEventKind: AtmosphericEventKind | null = null;
  private atmosphericStormBoltTimer = 1.6;

  // Co-op Multiplayer State (TurboWarp Live Relay + MST Resonance Chain + Ghost Respawn)
  private coopSession: CoopTurboWarpSession | null = null;
  private coopRemotesScratch: RemotePlayerState[] = [];
  private coopTetherLinksScratch: TetherLinkVisual[] = [];
  private coopAlliesHudScratch: CoopAllyHudEntry[] = [];
  private coopTetherNodesScratch: Array<{ slot: number; x: number; z: number; colorHex: number }> = [];
  private coopInTreeScratch: boolean[] = [];
  private coopMinDistScratch: number[] = [];
  private coopParentScratch: number[] = [];
  coopTetherStrength = 0;
  coopLinkedCount = 0;
  coopStatus: CoopPlayerStatus = 'alive';
  coopGhostTimer = 0;
  coopLevelUpShield = false;
  private coopSendAcc = 0;
  private coopHostSyncAcc = 0;
  private coopGraceSec = 0;
  private coopLastWeaponId: WeaponId = 'lance';
  private coopLastWeaponRank = 1;
  private coopLastWeaponTier: 0 | 1 | 2 = 0;
  private coopFireSeq = 0;
  private coopFireAngle = 0;
  private coopFireTargetDist = 10;
  private coopSecondWeaponId: WeaponId = 'lance';
  private coopSecondWeaponRank = 0;
  private coopSecondFireSeq = 0;
  private coopSecondFireAngle = 0;
  private coopKillSeq = 0;
  private coopKillX = 0;
  private coopKillZ = 0;
  private coopKillTier: 1 | 2 | 3 = 1;

  constructor(config: RunConfig) {
    this.config = config;
    this.firstRunGuided = Boolean(config.firstRunGuided);
    this.arenaSeed = hashDimensionWord(config.dimensionWord);
    this.merit = config.meritBonuses ?? {
      hpMult: 1,
      damageMult: 1,
      reloadBonus: 0,
      speedMult: 1,
      areaMult: 1,
      playerScale: 1,
      regenPerSec: 0,
      magnetMult: 1,
      enemySpawnMult: 1,
      xpMult: 1,
      eliteChanceBonus: 0,
      extraRerolls: 0,
      enemyHpMult: 1,
      enemySpeedMult: 1,
    };
    this.playerScale = this.merit.playerScale;
    this.maxHp = Math.max(40, Math.round(165 * this.merit.hpMult));
    this.hp = this.maxHp;

    this.rng = createRng(
      config.coop ? `${config.dimensionWord}-${config.coop.seed}` : `${config.dimensionWord}-MONOLITH`
    );
    const worldSeedVal = config.coop ? config.coop.seed : this.arenaSeed;
    this.worldRng = createRng(`WORLD-${worldSeedVal}-${config.arenaId}`);
    this.nextEnemySyncId = (Math.abs(worldSeedVal) % 100_000) * 10;
    this.nextAtmosphericEventSec = 72 + this.rng() * 22;
    this.weaponRanks[config.startingWeapon] = 1;
    this.weaponCooldowns[config.startingWeapon] = this.firstRunGuided ? 0.9 : 0.45;
    this.coopLastWeaponId = config.startingWeapon;

    if (config.coop) {
      const coop = config.coop;
      this.coopGraceSec = 5.0;
      if (coop.initialPlayerCount > 1) {
        const ringAng = ((coop.slot - 1) / Math.max(2, coop.initialPlayerCount)) * Math.PI * 2;
        const rawX = Math.cos(ringAng) * 2.8;
        const rawZ = Math.sin(ringAng) * 2.8;
        const safe = constrainToArena(
          config.arenaId,
          rawX,
          rawZ,
          0,
          0,
          0.9 * this.playerScale,
          this.arenaSeed,
          this.arenaConstrainScratch
        );
        this.playerX = safe.x;
        this.playerZ = safe.z;
      }

      const session = new CoopTurboWarpSession({
        roomCode: coop.roomCode,
        twChannelId: coop.twChannelId,
        localSlot: coop.slot,
        userTag: coop.pseudo,
      });
      session.setCallbacks({
        onKillDrop: (kx, kz, tier) => {
          if (this.crystals.length >= 660) return;
          const ang = this.rng() * Math.PI * 2;
          const spd = 2.2 + this.rng() * 2.4;
          const xpVal = tier === 3 ? 2.4 : tier === 2 ? 1.1 : 0.45;
          const vScale = tier === 3 ? 0.84 : tier === 2 ? 0.72 : 0.58;
          this.crystals.push({
            id: this.nextId++,
            x: kx + Math.cos(ang) * 0.45,
            z: kz + Math.sin(ang) * 0.45,
            vx: Math.cos(ang) * spd,
            vz: Math.sin(ang) * spd,
            suckProgress: 0,
            value: xpVal,
            tier,
            magnetized: false,
            visualScale: vScale,
            isCoopShare: true,
            phase: this.rng() * Math.PI * 2,
          });
        },
        onRemoteFire: (evt) => {
          this.spawnRemoteWeaponVisual(evt);
        },
        onHostSignal: (sig) => {
          if (!coop.isHost && sig.runState === 'in_game') {
            if (sig.elapsedSec > this.elapsedSec + 6) {
              this.elapsedSec = sig.elapsedSec;
            }
            this.reconcileHostSignalAsGuest(sig);
          }
        },
        onRemoteKillSync: (k1, k2) => {
          this.applyRemoteEnemyKills(k1, k2);
        },
        onRemoteBossDamage: (syncId, delta, remoteSlot) => {
          if (coop.isHost) {
            this.applyRemoteBossDamageAsHost(syncId, delta, remoteSlot);
          }
        },
      });

      session.connect();
      this.coopSession = session;
      session.sendLocalState({
        slot: coop.slot,
        pseudo: coop.pseudo,
        x: this.playerX,
        z: this.playerZ,
        vx: 0,
        vz: 0,
        heading: this.playerHeading,
        level: this.level,
        hpPct: 100,
        status: 'alive',
        ghostRemainSec: 0,
        tesseractColorId: config.tesseractColorId,
        energyColorId: config.energyColorId,
        tesseractMaterialId: config.tesseractMaterialId,
        lastWeaponId: this.coopLastWeaponId,
        fireSeq: 0,
        fireAngle: this.playerHeading,
        killSeq: 0,
        killX: 0,
        killZ: 0,
        killTier: 1,
      });
      if (coop.isHost) {
        session.sendHostSignal({
          runState: 'in_game',
          seed: coop.seed,
          arenaId: config.arenaId,
          elapsedSec: 0,
        });
      }
    }
  }

  private acquireHitSet(seedId?: number): Set<number> {
    const s = this.hitSetPool.pop() ?? new Set<number>();
    if (seedId !== undefined) s.add(seedId);
    return s;
  }

  private releaseHitSet(s?: Set<number>): void {
    if (!s) return;
    s.clear();
    if (this.hitSetPool.length < 320) {
      this.hitSetPool.push(s);
    }
  }

  private acquireCooldownMap(): Map<number, number> {
    return this.cooldownMapPool.pop() ?? new Map<number, number>();
  }

  private releaseCooldownMap(m?: Map<number, number>): void {
    if (!m) return;
    m.clear();
    if (this.cooldownMapPool.length < 64) {
      this.cooldownMapPool.push(m);
    }
  }

  /**
   * Exact world-space distance from the player to the orthographic isometric viewport boundary
   * along any ground angle `ang`, accounting for camera elevation (38/70.51 = 0.5389) and aspect.
   */
  private getOffscreenEdgeDist(ang: number): number {
    const u = Math.cos(ang);
    const v = Math.sin(ang);
    const sx = Math.abs((u - v) * 0.70710678);
    const sy = Math.abs((u + v) * 0.70710678 * 0.5389);
    const halfW = this.frustumHalfH * Math.max(0.65, this.lastViewportAspect);
    const halfH = this.frustumHalfH;
    const distX = sx > 0.001 ? halfW / sx : 999;
    const distY = sy > 0.001 ? halfH / sy : 999;
    return Math.min(distX, distY);
  }

  private pickOffscreenPosition(marginMin = 4.0, marginMax = 10.0): { x: number; z: number } {
    const span = Math.max(2.0, marginMax - marginMin);
    if (this.config.arenaId === 'colossal_island') {
      return pickColossalSpawnPoint(
        this.playerX,
        this.playerZ,
        this.frustumHalfH + marginMin,
        this.frustumHalfH + marginMax,
        this.arenaSeed,
        this.rng,
        (ang) => this.getOffscreenEdgeDist(ang) + marginMin
      );
    }

    for (let attempt = 0; attempt < 28; attempt++) {
      const ang = this.rng() * Math.PI * 2;
      const dist = this.getOffscreenEdgeDist(ang) + marginMin + this.rng() * span;
      const x = this.playerX + Math.cos(ang) * dist;
      const z = this.playerZ + Math.sin(ang) * dist;
      if (this.config.arenaId === 'columns_zone') {
        const res = resolveCircleColumns(x, z, 1.5, this.arenaSeed);
        if (res.hit) continue;
      }
      return { x, z };
    }

    const fallbackAng = this.rng() * Math.PI * 2;
    const fallbackDist = this.getOffscreenEdgeDist(fallbackAng) + marginMin + span * 0.5;
    return {
      x: this.playerX + Math.cos(fallbackAng) * fallbackDist,
      z: this.playerZ + Math.sin(fallbackAng) * fallbackDist,
    };
  }

  private pickValidPosition(minDist: number, maxDist: number): { x: number; z: number } {
    if (this.config.arenaId === 'colossal_island') {
      return pickColossalSpawnPoint(
        this.playerX,
        this.playerZ,
        minDist,
        maxDist,
        this.arenaSeed,
        this.rng
      );
    }
    for (let attempt = 0; attempt < 24; attempt++) {
      const ang = this.rng() * Math.PI * 2;
      const dist = minDist + this.rng() * (maxDist - minDist);
      const x = this.playerX + Math.cos(ang) * dist;
      const z = this.playerZ + Math.sin(ang) * dist;
      if (this.config.arenaId === 'columns_zone') {
        const res = resolveCircleColumns(x, z, 1.4, this.arenaSeed);
        if (res.hit) continue;
      }
      return { x, z };
    }
    const ang = this.rng() * Math.PI * 2;
    const mid = (minDist + maxDist) * 0.5;
    return {
      x: this.playerX + Math.cos(ang) * mid,
      z: this.playerZ + Math.sin(ang) * mid,
    };
  }

  private getBossDisplayName(kind: BossKind): string {
    return BOSS_DISPLAY_NAMES[kind] ?? this.config.dimension.bossTitle;
  }

  /**
   * Selects a Colossus for the current arena:
   * - Arena 1 (`base`): 100% from its 3 native Colossi.
   * - Arenas 2..5: ~50% current arena Colossi, ~50% union of all previous arenas' Colossi,
   *   avoiding immediate back-to-back repeats and optional excluded kinds.
   */
  public pickArenaBossKind(exclude?: BossKind[]): BossKind {
    const arenaId = this.config.arenaId;
    const arenaIdx = Math.max(0, ARENA_ORDER.indexOf(arenaId));
    const currentPool = ARENA_BOSSES[arenaId];

    let chosenPool: BossKind[];
    if (arenaIdx === 0) {
      chosenPool = currentPool;
    } else {
      const useCurrent = this.rng() < 0.5;
      if (useCurrent) {
        chosenPool = currentPool;
      } else {
        const prevPool: BossKind[] = [];
        for (let i = 0; i < arenaIdx; i++) {
          const list = ARENA_BOSSES[ARENA_ORDER[i]];
          for (let j = 0; j < list.length; j++) prevPool.push(list[j]);
        }
        chosenPool = prevPool;
      }
    }

    const filtered = chosenPool.filter(
      (k) => k !== this.lastSpawnedBossKind && !(exclude && exclude.includes(k))
    );
    const pool = filtered.length > 0 ? filtered : chosenPool;
    const chosen = pool[Math.floor(this.rng() * pool.length)];
    this.lastSpawnedBossKind = chosen;
    return chosen;
  }

  private profilePlayerBuild(): {
    meleeScore: number;
    rangedScore: number;
    mobilityScore: number;
    sustainScore: number;
    aoeScore: number;
  } {
    let meleeScore = 0;
    let rangedScore = 0;
    let aoeScore = 0;
    const meleeIds: WeaponId[] = ['orbit', 'scythe', 'whip', 'pendulum', 'quake', 'minkowski'];
    const rangedIds: WeaponId[] = ['lance', 'laser', 'familiar', 'disc', 'star_boomerang', 'arc'];
    const aoeIds: WeaponId[] = ['mortar', 'vortex', 'trail', 'tesseract_mines', 'diapason', 'guillotine', 'pylon', 'quake'];

    for (const wid of meleeIds) meleeScore += this.weaponRanks[wid] ?? 0;
    for (const wid of rangedIds) rangedScore += this.weaponRanks[wid] ?? 0;
    for (const wid of aoeIds) aoeScore += this.weaponRanks[wid] ?? 0;

    const hpRatio = this.hp / Math.max(1, this.maxHp);
    const sustainScore =
      (this.passiveRanks.passive_hull ?? 0) * 1.4 +
      (this.passiveRanks.passive_vampirism ?? 0) * 1.8 +
      (this.passiveRanks.passive_thorns ?? 0) * 1.5 +
      (this.passiveRanks.passive_reactive_armor ?? 0) * 1.6 +
      (hpRatio > 0.78 ? 3.5 : 0);

    const playerSpd = Math.hypot(this.playerVx, this.playerVz);
    const mobilityScore =
      (this.passiveRanks.passive_hull ?? 0) * 0.8 +
      (playerSpd > 6.5 ? 4.0 : playerSpd > 3.0 ? 2.0 : 0.5) +
      ((this.weaponRanks.trail ?? 0) > 0 ? 2.2 : 0) +
      ((this.weaponRanks.minkowski ?? 0) > 0 ? 2.0 : 0);

    return { meleeScore, rangedScore, mobilityScore, sustainScore, aoeScore };
  }

  public getOverflowIntensity(): number {
    if (this.elapsedSec < OVERFLOW_START_SEC) return 0;
    return Math.min(1, (this.elapsedSec - OVERFLOW_START_SEC) / 240);
  }

  /**
   * 100% SILENT procedural non-Codex Chimera synthesizer.
   * Crafts custom composite shapes, non-uniform proportions, mineral tints, and modular hybrid attack kits.
   * Past 12:00 (OVERFLOW_START_SEC), intentionally synthesizes bizarre "Pac-Man 256 / Dimensional Overflow"
   * procedural anomalies with extreme proportions, corrupted hues, and quirky movement patterns.
   */
  private spawnProceduralChimera(
    x: number,
    z: number,
    profile: ReturnType<MonolithEngine['profilePlayerBuild']>,
    isSplitChild = false,
    forceOverflow = false
  ): void {
    const chassis =
      STANDARD_CHIMERA_CHASSIS[Math.floor(this.rng() * STANDARD_CHIMERA_CHASSIS.length)];
    const overflowLevel = this.getOverflowIntensity();
    const isOverflowAnomaly =
      !isSplitChild && (forceOverflow || (overflowLevel > 0 && this.rng() < 0.42 + overflowLevel * 0.48));

    // 5 architectural morphs + 4 bizarre Pac-Man 256 overflow morphs
    const morphRoll = this.rng();
    let sx = 1.0;
    let sy = 1.0;
    let sz = 1.0;
    let hpMult = 1.45;
    let spdMult = 1.04;
    let overflowPattern: ChimeraSpec['overflowPattern'];

    if (isSplitChild) {
      sx = 0.68;
      sy = 0.72;
      sz = 0.68;
      hpMult = 0.7;
      spdMult = 1.24;
    } else if (isOverflowAnomaly) {
      const patterns: Array<'stutter' | 'cardinal' | 'spiral'> = ['stutter', 'cardinal', 'spiral'];
      overflowPattern = patterns[Math.floor(this.rng() * patterns.length)];
      if (morphRoll < 0.28) {
        // Needle-thin hyper-flat pancake glitch
        sx = 2.25;
        sy = 0.34;
        sz = 0.62;
        hpMult = 1.45;
        spdMult = 1.22;
      } else if (morphRoll < 0.56) {
        // Towering corrupted data spire
        sx = 0.44;
        sy = 2.85;
        sz = 0.44;
        hpMult = 1.65;
        spdMult = 1.14;
      } else if (morphRoll < 0.82) {
        // Sheared 2D-wall monolith
        sx = 2.05;
        sy = 1.75;
        sz = 0.36;
        hpMult = 1.85;
        spdMult = 1.02;
      } else {
        // Oversized hollow cube-anomaly
        sx = 1.85;
        sy = 1.85;
        sz = 1.85;
        hpMult = 2.1;
        spdMult = 0.92;
      }
    } else if (morphRoll < 0.22) {
      // Tall razor spire
      sx = 0.72;
      sy = 1.95;
      sz = 0.72;
      hpMult = 1.38;
      spdMult = 1.18;
    } else if (morphRoll < 0.44) {
      // Broad armored slab
      sx = 1.62;
      sy = 0.76;
      sz = 1.62;
      hpMult = 1.9;
      spdMult = 0.92;
    } else if (morphRoll < 0.66) {
      // Asymmetrical monolith hunter
      sx = 1.32;
      sy = 1.58;
      sz = 0.84;
      hpMult = 1.6;
      spdMult = 1.12;
    } else if (morphRoll < 0.84) {
      // Elongated dart-hound
      sx = 0.78;
      sy = 0.85;
      sz = 1.48;
      hpMult = 1.28;
      spdMult = 1.26;
    } else {
      // Titan crucible
      sx = 1.48;
      sy = 1.55;
      sz = 1.48;
      hpMult = 2.05;
      spdMult = 0.88;
    }

    const crowns: ChimeraCrownKind[] = ['torus', 'halo', 'crown', 'blades'];
    const crownKind = crowns[Math.floor(this.rng() * crowns.length)];
    const tintHex = isOverflowAnomaly
      ? OVERFLOW_ANOMALY_TINTS[Math.floor(this.rng() * OVERFLOW_ANOMALY_TINTS.length)]
      : CHIMERA_MINERAL_TINTS[Math.floor(this.rng() * CHIMERA_MINERAL_TINTS.length)];

    // Choose 1-2 counter-build abilities
    const weightedPool: ChimeraAbilityId[] = [];
    if (profile.rangedScore >= profile.meleeScore || profile.mobilityScore >= 4) {
      weightedPool.push('phase_blink', 'dash_flank', 'grav_pulse', 'orb_fan');
    }
    if (profile.meleeScore > profile.rangedScore) {
      weightedPool.push('ground_slam', 'orb_fan', 'death_split', 'grav_pulse');
    }
    if (profile.sustainScore >= 5) {
      weightedPool.push('mini_laser', 'ground_slam', 'orb_fan');
    }
    if (weightedPool.length === 0) {
      weightedPool.push('orb_fan', 'dash_flank', 'ground_slam', 'phase_blink');
    }

    const abilities: ChimeraAbilityId[] = [];
    const pickAb = () => weightedPool[Math.floor(this.rng() * weightedPool.length)];
    const firstAb = pickAb();
    if (!(isSplitChild && firstAb === 'death_split')) {
      abilities.push(firstAb);
    } else {
      abilities.push('dash_flank');
    }
    if (!isSplitChild && this.rng() < 0.58) {
      const secondAb = pickAb();
      if (secondAb !== abilities[0]) abilities.push(secondAb);
    }

    const spec: ChimeraSpec = {
      sx,
      sy,
      sz,
      crownKind,
      crownScale: isOverflowAnomaly
        ? 1.25 + this.rng() * 0.65
        : isSplitChild
          ? 0.75
          : 1.0 + this.rng() * 0.35,
      crownYOffset: isOverflowAnomaly
        ? 0.35 + this.rng() * 1.6
        : 0.75 + sy * 0.38,
      tintHex,
      abilities,
      spinRate: (this.rng() < 0.5 ? 1 : -1) * (isOverflowAnomaly ? 3.2 + this.rng() * 3.8 : 1.2 + this.rng() * 1.8),
      isOverflowAnomaly,
      overflowPattern,
    };

    this.spawnEnemyAt(chassis, x, z, false, false, {
      waveTintHex: tintHex,
      waveHpMult: hpMult,
      waveSpeedMult: spdMult,
      chimeraSpec: spec,
    });
  }

  private spawnOpeningRing(): void {
    const dim = this.config.dimension;
    // Gentle guided first launch: 4 well-spaced triangles drifting in cleanly
    const count = this.firstRunGuided
      ? 4
      : dim.regime === 'swarm'
        ? 12
        : dim.regime === 'elite'
          ? 7
          : 10;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (this.firstRunGuided ? 0.55 : (this.rng() - 0.5) * 0.25);
      const dist = this.firstRunGuided
        ? this.getOffscreenEdgeDist(angle) + 2.5 + this.rng() * 2.5
        : this.getOffscreenEdgeDist(angle) + 2.2 + this.rng() * 3.8;
      const kind: EnemyKind = 'tetra_dart';
      const isElite = false;
      let sx = this.playerX + Math.cos(angle) * dist;
      let sz = this.playerZ + Math.sin(angle) * dist;
      if (
        (this.config.arenaId === 'colossal_island' && !isOnColossalTerrain(sx, sz, 1.4, this.arenaSeed)) ||
        (this.config.arenaId === 'columns_zone' && resolveCircleColumns(sx, sz, 1.4, this.arenaSeed).hit)
      ) {
        const valid = this.pickOffscreenPosition(3.5, 9.5);
        sx = valid.x;
        sz = valid.z;
      }
      this.spawnEnemyAt(kind, sx, sz, isElite, false);
    }
  }

  setCursorOffset(dxScreen: number, dyScreen: number): void {
    if (Math.hypot(dxScreen, dyScreen) < 12) return;
    const S = 0.70710678;
    const wx = (dxScreen + dyScreen) * S;
    const wz = (-dxScreen + dyScreen) * S;
    this.cursorWorldAngle = Math.atan2(wz, wx);
  }

  private getEnemyEmitterHeight(e: Enemy): number {
    if (e.isBoss) {
      const sm = e.scaleMult ?? 1;
      switch (e.kind) {
        case 'boss_architect':
          return 2.2 * sm;
        case 'boss_seraph':
          return 2.65 * sm;
        case 'boss_leviathan':
          return 2.85 * sm;
        case 'boss_mirage':
        case 'boss_dunespire':
        case 'boss_caryatid':
          return 2.9 * sm;
        case 'boss_keystone':
        case 'boss_architrave':
        case 'boss_abyssal_bell':
          return 3.1 * sm;
        case 'boss_sovereign':
          return 3.25 * sm;
        default:
          return 2.55 * sm;
      }
    }
    const s = e.radius * 1.25 * (e.chimeraSpec ? e.chimeraSpec.sy : 1);
    if (e.kind === 'obelisk_colossus') return 1.62 * s;
    if (e.kind === 'prism_turret' || e.kind === 'chrono_sentinel') return 1.18 * s;
    if (e.kind === 'torus_weaver') return 1.22 * s;
    return 1.04 * s;
  }

  setKey(key: string, down: boolean): void {
    const k = key.toLowerCase();
    if (down) this.keys.add(k);
    else this.keys.delete(k);
  }

  clearKeys(): void {
    this.keys.clear();
  }

  startPointer(x: number, y: number): void {
    this.pointerActive = true;
    this.pointerOriginX = x;
    this.pointerOriginY = y;
    this.pointerCurX = x;
    this.pointerCurY = y;
  }

  movePointer(x: number, y: number): void {
    if (!this.pointerActive) return;
    this.pointerCurX = x;
    this.pointerCurY = y;
    const dx = x - this.pointerOriginX;
    const dy = y - this.pointerOriginY;
    const dist = Math.hypot(dx, dy);
    const maxTether = 56;
    if (dist > maxTether) {
      const ratio = (dist - maxTether) / dist;
      this.pointerOriginX += dx * ratio;
      this.pointerOriginY += dy * ratio;
    }
  }

  endPointer(): void {
    this.pointerActive = false;
  }

  getFormTier(): PlayerFormTier {
    if (this.level >= 16) return 4;
    if (this.level >= 10) return 3;
    if (this.level >= 5) return 2;
    return 1;
  }

  getOrbitVisuals(): OrbitVisualState[] {
    return this.orbitVisuals;
  }

  getFamiliarVisuals(): FamiliarVisualState[] {
    return this.familiarVisuals;
  }

  getPendulumVisuals(): PendulumVisualState[] {
    return this.pendulumVisuals;
  }

  getMinkowskiVisuals(): MinkowskiReflectionState[] {
    return this.minkowskiVisuals;
  }

  private refreshArsenalCacheIfNeeded(): void {
    if (!this.arsenalDirty) return;
    this.arsenalDirty = false;
    const synergies = evaluateSynergies(this.weaponRanks, this.passiveRanks);
    this.cachedSynergies = synergies;
    this.cachedHasReachSyn = false;
    this.cachedHasKineticSyn = false;
    this.cachedHasImpactSyn = false;
    this.cachedHasGravitySyn = false;
    this.cachedHasReaperSyn = false;
    this.cachedHasSingularitySyn = false;
    this.cachedHasLashSyn = false;
    this.cachedHasWakeSyn = false;
    this.cachedHasStellarSyn = false;
    this.cachedHasMinesSyn = false;
    this.cachedHasPendulumSyn = false;
    this.cachedHasDiapasonSyn = false;
    this.cachedHasGuillotineSyn = false;
    this.cachedHasMinkowskiSyn = false;
    for (let i = 0; i < synergies.length; i++) {
      const s = synergies[i];
      if (!s.active) continue;
      switch (s.id) {
        case 'syn_reach': this.cachedHasReachSyn = true; break;
        case 'syn_kinetic': this.cachedHasKineticSyn = true; break;
        case 'syn_impact': this.cachedHasImpactSyn = true; break;
        case 'syn_gravity': this.cachedHasGravitySyn = true; break;
        case 'syn_reaper': this.cachedHasReaperSyn = true; break;
        case 'syn_singularity': this.cachedHasSingularitySyn = true; break;
        case 'syn_lash': this.cachedHasLashSyn = true; break;
        case 'syn_wake': this.cachedHasWakeSyn = true; break;
        case 'syn_stellar': this.cachedHasStellarSyn = true; break;
        case 'syn_mines': this.cachedHasMinesSyn = true; break;
        case 'syn_pendulum': this.cachedHasPendulumSyn = true; break;
        case 'syn_diapason': this.cachedHasDiapasonSyn = true; break;
        case 'syn_guillotine': this.cachedHasGuillotineSyn = true; break;
        case 'syn_minkowski': this.cachedHasMinkowskiSyn = true; break;
      }
    }

    const wList: HudSnapshot['weapons'] = [];
    for (const id of WEAPON_ORDER) {
      const rank = this.weaponRanks[id];
      if (!rank) continue;
      const def = WEAPON_DEFS[id];
      const varId = this.weaponVariants[id];
      const ultId = this.weaponUltimates[id];
      const vDef = varId ? WEAPON_VARIANTS_MAP[varId] : undefined;
      const uDef = ultId ? ULTIMATE_VARIANTS_MAP[ultId] : undefined;
      wList.push({
        id,
        shortName: uDef ? uDef.name : vDef ? vDef.name : def.shortName,
        description: uDef ? uDef.description : vDef ? vDef.description : def.title,
        rank,
        maxRank: def.maxRank,
        variantRank: def.variantRank,
        variantId: varId,
        isAwakened: rank >= def.maxRank,
        ultimateVariant: ultId,
      });
    }
    this.cachedWeaponsSnapshot = wList;

    const pList: HudSnapshot['passives'] = [];
    for (const id of PASSIVE_ORDER) {
      const rank = this.passiveRanks[id];
      if (!rank) continue;
      const def = PASSIVE_DEFS[id];
      pList.push({
        id,
        shortName: def.shortName,
        description: def.title,
        rank,
        maxRank: def.maxRank,
      });
    }
    this.cachedPassivesSnapshot = pList;
  }

  private computeStats(): PlayerStatsSnapshot & {
    reloadMult: number;
    synergies: SynergyInfo[];
    hasReachSyn: boolean;
    hasKineticSyn: boolean;
    hasImpactSyn: boolean;
    hasGravitySyn: boolean;
    hasReaperSyn: boolean;
    hasSingularitySyn: boolean;
    hasLashSyn: boolean;
    hasWakeSyn: boolean;
    hasStellarSyn: boolean;
    hasMinesSyn: boolean;
    hasPendulumSyn: boolean;
    hasDiapasonSyn: boolean;
    hasGuillotineSyn: boolean;
    hasMinkowskiSyn: boolean;
    critChance: number;
  } {
    this.refreshArsenalCacheIfNeeded();

    const hasReachSyn = this.cachedHasReachSyn;
    const hasKineticSyn = this.cachedHasKineticSyn;
    const hasImpactSyn = this.cachedHasImpactSyn;
    const hasGravitySyn = this.cachedHasGravitySyn;
    const hasReaperSyn = this.cachedHasReaperSyn;
    const hasSingularitySyn = this.cachedHasSingularitySyn;
    const hasLashSyn = this.cachedHasLashSyn;
    const hasWakeSyn = this.cachedHasWakeSyn;
    const hasStellarSyn = this.cachedHasStellarSyn;
    const hasMinesSyn = this.cachedHasMinesSyn;
    const hasPendulumSyn = this.cachedHasPendulumSyn;
    const hasDiapasonSyn = this.cachedHasDiapasonSyn;
    const hasGuillotineSyn = this.cachedHasGuillotineSyn;
    const hasMinkowskiSyn = this.cachedHasMinkowskiSyn;

    const dmgRank = this.passiveRanks.passive_damage ?? 0;
    const relRank = this.passiveRanks.passive_reload ?? 0;
    const areaRank = this.passiveRanks.passive_area ?? 0;
    const hullRank = this.passiveRanks.passive_hull ?? 0;
    const critRank = this.passiveRanks.passive_crit ?? 0;

    const tetherStatBonus = 1 + 0.25 * this.coopTetherStrength;
    const arenaId = this.config.arenaId;
    const arenaDmgPassive =
      arenaId === 'columns_zone' ? 1.14 : arenaId === 'colossal_island' ? 1.18 : 1.0;
    const arenaReloadPassive =
      arenaId === 'base' ? 1.06 : arenaId === 'colossal_island' ? 1.12 : 1.0;
    const arenaAreaPassive =
      arenaId === 'fog_desert' ? 1.1 : arenaId === 'abyss' ? 1.16 : 1.0;
    const arenaSpeedPassive = arenaId === 'fog_desert' ? 1.1 : 1.0;
    const arenaCritPassive =
      arenaId === 'base' ? 0.06 : arenaId === 'abyss' ? 0.1 : 0;

    const eventBlend = this.atmosphericEventBlend;
    const eventDmgMult =
      this.atmosphericEventKind === 'pillar_resonance' ? 1 + 0.18 * eventBlend : 1.0;
    const eventAreaMult =
      this.atmosphericEventKind === 'pillar_resonance' ? 1 + 0.15 * eventBlend : 1.0;
    const eventSpeedMult =
      this.atmosphericEventKind === 'sand_gust'
        ? 1 + 0.18 * eventBlend
        : this.atmosphericEventKind === 'void_tides'
          ? 1 + 0.14 * eventBlend
          : 1.0;
    const eventCritBonus =
      this.atmosphericEventKind === 'fog'
        ? 0.15 * eventBlend
        : this.atmosphericEventKind === 'void_tides'
          ? 0.18 * eventBlend
          : 0;

    const damageMult =
      this.config.modifier.damageMult *
      this.merit.damageMult *
      arenaDmgPassive *
      eventDmgMult *
      tetherStatBonus *
      (1 +
        dmgRank * 0.1 +
        (hasImpactSyn ? 0.22 : 0) +
        (hasSingularitySyn ? 0.16 : 0) +
        (this.level - 1) * 0.018);

    const frenzyReloadMult = this.frenzyTimer > 0 ? 2.28 : 1.0;
    const pylonReloadMult = this.inOverclockPylon ? 1.45 : 1.0;
    const stormReloadMult =
      this.atmosphericEventKind === 'prismatic_storm'
        ? 1 + 0.25 * eventBlend
        : this.atmosphericEventKind === 'sand_gust'
          ? 1 + 0.1 * eventBlend
          : this.atmosphericEventKind === 'abyss_surge'
            ? 1 + 0.22 * eventBlend
            : 1.0;
    const frenzySpeedMult =
      (this.frenzyTimer > 0 ? 1.15 : 1.0) * (this.speedBoostTimer > 0 ? 1.25 : 1.0);

    const reloadBonus = relRank * 0.08 + (hasKineticSyn ? 0.18 : 0) + this.merit.reloadBonus;
    const reloadMult =
      this.config.modifier.reloadMult *
      arenaReloadPassive *
      (1 + reloadBonus) *
      frenzyReloadMult *
      pylonReloadMult *
      stormReloadMult *
      tetherStatBonus;

    const areaBonus = areaRank * 0.09 + (hasReachSyn ? 0.2 : 0);
    const rawAreaMult =
      this.config.modifier.areaMult *
      this.merit.areaMult *
      arenaAreaPassive *
      eventAreaMult *
      (1 + areaBonus);
    const areaMult = Math.min(2.55, rawAreaMult);

    const speedMult =
      this.config.modifier.speedMult *
      this.merit.speedMult *
      arenaSpeedPassive *
      eventSpeedMult *
      (1 +
        hullRank * 0.045 +
        (hasGravitySyn ? 0.12 : 0) +
        (hasWakeSyn ? 0.1 : 0) +
        (hasMinkowskiSyn ? 0.12 : 0)) *
      (1 + 0.15 * this.coopTetherStrength) *
      frenzySpeedMult;

    const rawRegenPerSec =
      hullRank * 0.22 +
      (hasGravitySyn ? 0.5 : 0) +
      this.merit.regenPerSec +
      (this.inOverclockPylon ? 0.8 : 0);
    const regenPerSec = Math.min(1.35, rawRegenPerSec);

    const critChance = Math.min(
      0.88,
      critRank * 0.07 +
        (hasReaperSyn ? 0.14 : 0) +
        (hasLashSyn ? 0.12 : 0) +
        arenaCritPassive +
        eventCritBonus
    );

    this.cachedFrameCritChance = critChance;
    this.cachedFrameAreaMult = areaMult;

    return {
      damageMult,
      reloadBonusPct: Math.round((reloadMult - 1) * 100),
      areaBonusPct: Math.round((areaMult - 1) * 100),
      areaMult,
      speedMult,
      regenPerSec,
      reloadMult,
      synergies: this.cachedSynergies,
      hasReachSyn,
      hasKineticSyn,
      hasImpactSyn,
      hasGravitySyn,
      hasReaperSyn,
      hasSingularitySyn,
      hasLashSyn,
      hasWakeSyn,
      hasStellarSyn,
      hasMinesSyn,
      hasPendulumSyn,
      hasDiapasonSyn,
      hasGuillotineSyn,
      hasMinkowskiSyn,
      critChance,
      damageReductionPct: Math.round(
        Math.min(66, (this.passiveRanks.passive_reactive_armor ?? 0) * 22)
      ),
    };
  }

  rollChoices(): UpgradeChoice[] {
    const pool: Array<UpgradeChoice & { smartScore: number }> = [];
    const weaponKeys = Object.keys(this.weaponRanks) as WeaponId[];
    const passiveKeys = Object.keys(this.passiveRanks) as PassiveId[];

    const lowHp = this.hp < this.maxHp * 0.58;
    const highCrowd = this.enemies.length >= 24;

    const wouldActivateSynergy = (id: PassiveId): boolean => {
      const nextP = { ...this.passiveRanks, [id]: (this.passiveRanks[id] ?? 0) + 1 };
      const currActive = evaluateSynergies(this.weaponRanks, this.passiveRanks).filter((s) => s.active).length;
      const nextActive = evaluateSynergies(this.weaponRanks, nextP).filter((s) => s.active).length;
      return nextActive > currActive;
    };

    for (const id of WEAPON_ORDER) {
      const def = WEAPON_DEFS[id];
      const curr = this.weaponRanks[id] ?? 0;
      if (curr >= def.maxRank) continue;
      if (curr === 0 && weaponKeys.length >= MAX_WEAPONS) continue;
      const next = curr + 1;
      const isVariantTier = Boolean(def.variantRank && next === def.variantRank);
      const isAwakening = next === def.maxRank;

      const rarity = def.rarity ?? 'common';
      const luck = Math.max(0, (this.merit.eliteChanceBonus ?? 0) * 1.5 + (this.level > 12 ? 0.12 : 0));
      let smartScore = 1.0;
      let smartReason: string | undefined;

      if (curr === 0) {
        if (rarity === 'common') {
          // Commune : accessible et fréquente (~50% des propositions)
          smartScore = 1.65;
        } else if (rarity === 'rare') {
          // Rare : intermédiaire (~32% des propositions, boostée par la chance)
          smartScore = 1.05 + luck * 0.35;
        } else {
          // Épique : reliques prestigieuses (~18% des propositions, boostée par la chance)
          smartScore = 0.52 + luck * 0.45;
        }
      } else {
        smartScore = 1.35;
      }
      if (isAwakening) {
        smartScore += 3.6;
        smartReason = 'Ultimate Tier';
      } else if (isVariantTier) {
        smartScore += 2.8;
        smartReason = `${def.variants?.length ?? 2} Variants`;
      } else if (curr === def.maxRank - 2 || (def.variantRank && curr === def.variantRank - 2)) {
        smartScore += 1.65;
        smartReason = def.variantRank && next < def.variantRank ? 'Near Variant' : 'Near Ultimate';
      } else if (curr > 0) {
        smartScore += 1.3;
      }

      const isCrowd =
        id === 'quake' ||
        id === 'pylon' ||
        id === 'arc' ||
        id === 'orbit' ||
        id === 'disc' ||
        id === 'scythe' ||
        id === 'vortex' ||
        id === 'whip' ||
        id === 'trail' ||
        id === 'star_boomerang' ||
        id === 'tesseract_mines' ||
        id === 'pendulum' ||
        id === 'diapason' ||
        id === 'guillotine' ||
        id === 'minkowski';
      if (highCrowd && isCrowd) {
        smartScore += 1.0;
        if (!smartReason) smartReason = 'Crowd Control';
      }

      const variantCount = def.variants?.length ?? 2;
      const activeVar = this.weaponVariants[id] ? WEAPON_VARIANTS_MAP[this.weaponVariants[id]!] : undefined;
      const ultCount = activeVar ? activeVar.ultimateIds.length : def.ultimates.length;

      pool.push({
        uid: `${id}-${next}-${Math.floor(this.rng() * 1e6)}`,
        category: 'weapon',
        id,
        rarity: def.rarity ?? 'common',
        badgeLabel:
          curr === 0
            ? `New · Max Lv.${def.maxRank}`
            : isVariantTier
              ? `Variant · ${variantCount} Branches`
              : isAwakening
                ? `Ultimate · ${ultCount} Choices`
                : `Lv. ${next}/${def.maxRank}`,
        shortTitle: def.shortName,
        description: isVariantTier
          ? `Choose 1 of ${variantCount} weapon variants to define your evolution branch.`
          : isAwakening
            ? activeVar
              ? `Final Ultimate Awakening along the ${activeVar.name} branch.`
              : def.awakenedDescription
            : def.description,
        statTags: getUpgradeTags(id, curr, next),
        statsLine: getAbilityStatsLine(id, next),
        nextRank: next,
        maxRank: def.maxRank,
        isVariantTier,
        isAwakening,
        smartReason,
        smartScore,
      });
    }

    for (const id of PASSIVE_ORDER) {
      const def = PASSIVE_DEFS[id];
      const curr = this.passiveRanks[id] ?? 0;
      if (curr >= def.maxRank) continue;
      if (curr === 0 && passiveKeys.length >= MAX_PASSIVES) continue;
      const next = curr + 1;

      const pRarity = def.rarity ?? 'common';
      const luck = Math.max(0, (this.merit.eliteChanceBonus ?? 0) * 1.5 + (this.level > 12 ? 0.12 : 0));
      let smartScore = 1.0;
      let smartReason: string | undefined;

      if (curr === 0) {
        if (pRarity === 'common') {
          smartScore = 1.65;
        } else if (pRarity === 'rare') {
          smartScore = 1.10 + luck * 0.30;
        } else {
          // Passif épique (Écho, Blindage réactif)
          smartScore = 0.55 + luck * 0.40;
        }
      } else {
        smartScore = 1.45;
      }
      if (curr === 0 && wouldActivateSynergy(id)) {
        smartScore += 2.5;
        smartReason = 'Activates Synergy';
      } else if ((id === 'passive_hull' || id === 'passive_reactive_armor') && lowHp) {
        smartScore += 2.2;
        smartReason = 'Survival Recommended';
      } else if (curr === 0 && passiveKeys.length < 2) {
        smartScore += 0.55;
      }

      pool.push({
        uid: `${id}-${next}-${Math.floor(this.rng() * 1e6)}`,
        category: 'passive',
        id,
        rarity: def.rarity ?? 'common',
        badgeLabel: curr === 0 ? `Module · Max ${def.maxRank}` : `Lv. ${next}/${def.maxRank}`,
        shortTitle: def.shortName,
        description: def.description,
        statTags: getUpgradeTags(id, curr, next),
        statsLine: getAbilityStatsLine(id, next),
        nextRank: next,
        maxRank: def.maxRank,
        isVariantTier: false,
        isAwakening: false,
        smartReason,
        smartScore,
      });
    }

    const pickWeighted = (
      candidates: Array<UpgradeChoice & { smartScore: number }>
    ): (UpgradeChoice & { smartScore: number }) | null => {
      if (candidates.length === 0) return null;
      let total = 0;
      for (let i = 0; i < candidates.length; i++) total += Math.max(0.1, candidates[i].smartScore);
      let r = this.rng() * total;
      for (let i = 0; i < candidates.length; i++) {
        r -= Math.max(0.1, candidates[i].smartScore);
        if (r <= 0) return candidates[i];
      }
      return candidates[candidates.length - 1];
    };

    const selected: UpgradeChoice[] = [];
    const remaining = [...pool];

    const passiveCandidates = remaining.filter((item) => item.category === 'passive');
    if (passiveCandidates.length > 0 && (passiveKeys.length < 2 || this.rng() < 0.7)) {
      const guaranteedPassive = pickWeighted(passiveCandidates);
      if (guaranteedPassive) {
        selected.push(guaranteedPassive);
        const idx = remaining.indexOf(guaranteedPassive);
        if (idx >= 0) remaining.splice(idx, 1);
      }
    }

    if (selected.length < 3 && weaponKeys.length < MAX_WEAPONS) {
      const newWeapons = remaining.filter(
        (item) => item.category === 'weapon' && (this.weaponRanks[item.id as WeaponId] ?? 0) === 0
      );
      const guaranteedNew = pickWeighted(newWeapons);
      if (guaranteedNew) {
        selected.push(guaranteedNew);
        const idx = remaining.indexOf(guaranteedNew);
        if (idx >= 0) remaining.splice(idx, 1);
      }
    }

    while (selected.length < 3 && remaining.length > 0) {
      const newCount = selected.filter(
        (s) => s.category === 'weapon' && (this.weaponRanks[s.id as WeaponId] ?? 0) === 0
      ).length;
      const nonNewAvailable = remaining.some(
        (item) => !(item.category === 'weapon' && (this.weaponRanks[item.id as WeaponId] ?? 0) === 0)
      );
      const eligible =
        newCount >= 2 && nonNewAvailable
          ? remaining.filter(
              (item) =>
                !(item.category === 'weapon' && (this.weaponRanks[item.id as WeaponId] ?? 0) === 0)
            )
          : remaining;
      const picked = pickWeighted(eligible);
      if (!picked) break;
      selected.push(picked);
      const idx = remaining.indexOf(picked);
      if (idx >= 0) remaining.splice(idx, 1);
    }

    // Put Ultimates and Variant Tiers first so milestone choices stay prominent
    selected.sort((a, b) => {
      const aPrio = a.isAwakening ? 2 : a.isVariantTier ? 1 : 0;
      const bPrio = b.isAwakening ? 2 : b.isVariantTier ? 1 : 0;
      return bPrio - aPrio;
    });
    return selected;
  }

  applyUpgrade(choice: UpgradeChoice): void {
    if (choice.category === 'weapon') {
      const id = choice.id as WeaponId;
      this.weaponRanks[id] = choice.nextRank;
      this.arsenalDirty = true;
      if (choice.nextRank === 1) {
        this.weaponCooldowns[id] = 0.15;
      }
      const def = WEAPON_DEFS[id];
      if (def.variantRank && choice.nextRank === def.variantRank && !this.weaponVariants[id]) {
        this.pendingEvolution = { weaponId: id, tier: 'variant' };
      } else if (choice.isAwakening && !this.weaponUltimates[id]) {
        this.pendingUltimateWeapon = id;
        this.pendingEvolution = { weaponId: id, tier: 'ultimate' };
      }
    } else {
      const id = choice.id as PassiveId;
      this.passiveRanks[id] = choice.nextRank;
      this.arsenalDirty = true;
      if (id === 'passive_hull') {
        this.maxHp += 16;
        this.hp = Math.min(this.maxHp, this.hp + 10);
      }
    }

    if (choice.id !== 'passive_hull') {
      this.hp = Math.min(this.maxHp, this.hp + 2);
    }

    const tier = this.getFormTier();
    if (tier > this.lastFormTier) {
      this.lastFormTier = tier;
      this.showAlert(`Evolution · ${getPlayerFormDescription(tier)}`, 2.6);
      this.rings.push({
        id: this.nextId++,
        x: this.playerX,
        z: this.playerZ,
        radius: 0.6,
        maxRadius: 9,
        life: 0.55,
        maxLife: 0.55,
        tone: 'player',
      });
    }
  }

  selectWeaponVariant(weaponId: WeaponId, variantId: WeaponVariantId): void {
    this.weaponVariants[weaponId] = variantId;
    this.arsenalDirty = true;
    if (this.pendingEvolution?.weaponId === weaponId && this.pendingEvolution.tier === 'variant') {
      this.pendingEvolution = null;
    }
    const vDef = WEAPON_VARIANTS_MAP[variantId];
    this.showAlert(`Variant Branch · ${vDef.name}`, 2.4);
    this.rings.push({
      id: this.nextId++,
      x: this.playerX,
      z: this.playerZ,
      radius: 0.65,
      maxRadius: 8.5,
      life: 0.44,
      maxLife: 0.44,
      tone: 'player',
    });
    this.distortionPulse = Math.max(this.distortionPulse, 0.58);
    gameAudio.playDiapasonChime(2);
  }

  skipWeaponVariant(weaponId: WeaponId): void {
    this.baseVariantFallbackWeapons.add(weaponId);
    this.arsenalDirty = true;
    if (this.pendingEvolution?.weaponId === weaponId && this.pendingEvolution.tier === 'variant') {
      this.pendingEvolution = null;
    }
    const def = WEAPON_DEFS[weaponId];
    this.showAlert(`${def.shortName} · Forme de base (+12% Dégâts)`, 2.2);
    this.rings.push({
      id: this.nextId++,
      x: this.playerX,
      z: this.playerZ,
      radius: 0.6,
      maxRadius: 7.5,
      life: 0.38,
      maxLife: 0.38,
      tone: 'player',
    });
    gameAudio.playDiapasonChime(1);
  }

  selectUltimateVariant(weaponId: WeaponId, variantId: UltimateVariantId): void {
    this.weaponUltimates[weaponId] = variantId;
    this.arsenalDirty = true;
    if (this.pendingUltimateWeapon === weaponId) {
      this.pendingUltimateWeapon = null;
    }
    if (this.pendingEvolution?.weaponId === weaponId && this.pendingEvolution.tier === 'ultimate') {
      this.pendingEvolution = null;
    }
    const def = ULTIMATE_VARIANTS_MAP[variantId];
    this.showAlert(`Ultimate Awakening · ${def.name}`, 2.8);
    this.rings.push({
      id: this.nextId++,
      x: this.playerX,
      z: this.playerZ,
      radius: 0.8,
      maxRadius: 12,
      life: 0.55,
      maxLife: 0.55,
      tone: 'player',
    });
    this.distortionPulse = Math.max(this.distortionPulse, 0.95);
    gameAudio.playUltimate();
  }

  // ===== Debug Sandbox Helpers (Ctrl+Alt+S panel) =====
  public jumpToMinute(minutes: number): void {
    const targetSec = Math.max(0, Math.min(60, minutes)) * 60;
    this.elapsedSec = targetSec;
    this.nextBossSec =
      targetSec <= 5
        ? BOSS_INTERVAL_SEC
        : Math.ceil((targetSec + 10) / BOSS_INTERVAL_SEC) * BOSS_INTERVAL_SEC;
    this.hordeWaveTimer = targetSec >= 26 ? 5 : Math.max(4, 26 - targetSec);
    this.traversalSquadTimer = targetSec >= 36 ? 8 : Math.max(5, 36 - targetSec);
    this.waveSegmentIndex = -1;
    this.directorIntensity = Math.min(2.6, 1.0 + targetSec / 400);
    if (targetSec >= 480) {
      this.adaptiveGambitTimer = 10;
    }
    this.overflowAlertShown = targetSec >= OVERFLOW_START_SEC;
    this.showAlert(`Chrono · ${Math.round(targetSec / 60)} min`, 2.2);
  }

  public debugIncrementLevel(): void {
    this.level += 1;
    this.xp = 0;
    this.xpToNext = Math.round(48 + this.level * 12 + this.level * this.level * 0.72);
  }

  public debugGrantWeapon(id: WeaponId, toMax = false): void {
    const def = WEAPON_DEFS[id];
    const curr = this.weaponRanks[id] ?? 0;
    const next = toMax ? def.maxRank : Math.min(def.maxRank, curr + 1);
    this.weaponRanks[id] = next;
    if (curr === 0) this.weaponCooldowns[id] = 0.15;
    if (toMax) {
      if (def.variants && def.variants.length > 0 && !this.weaponVariants[id]) {
        this.weaponVariants[id] = def.variants[0].id;
      }
      if (def.ultimates && def.ultimates.length > 0 && !this.weaponUltimates[id]) {
        const activeVar = this.weaponVariants[id]
          ? WEAPON_VARIANTS_MAP[this.weaponVariants[id]!]
          : undefined;
        const ultId = activeVar?.ultimateIds[0] ?? def.ultimates[0].id;
        this.weaponUltimates[id] = ultId;
      }
    } else {
      if (def.variantRank && next === def.variantRank && !this.weaponVariants[id]) {
        this.pendingEvolution = { weaponId: id, tier: 'variant' };
      } else if (next >= def.maxRank && !this.weaponUltimates[id]) {
        this.pendingUltimateWeapon = id;
        this.pendingEvolution = { weaponId: id, tier: 'ultimate' };
      }
    }
    this.arsenalDirty = true;
    this.showAlert(`Give · ${def.shortName} Lv.${next}`, 1.8);
  }

  public debugGrantPassive(id: PassiveId): void {
    const def = PASSIVE_DEFS[id];
    const curr = this.passiveRanks[id] ?? 0;
    const next = Math.min(def.maxRank, curr + 1);
    if (next === curr) return;
    this.passiveRanks[id] = next;
    if (id === 'passive_hull') {
      this.maxHp += 16;
      this.hp = Math.min(this.maxHp, this.hp + 16);
    }
    this.arsenalDirty = true;
    this.showAlert(`Give · ${def.shortName} Lv.${next}`, 1.8);
  }

  public debugFullHeal(): void {
    this.hp = this.maxHp;
    this.deathPhase = 'none';
    this.deathTimer = 0;
    this.invulnTimer = Math.max(this.invulnTimer, 0.8);
    this.showAlert('Soin complet · 100% PV', 1.6);
  }

  public debugSpawnBoss(): void {
    const bossKind = this.pickArenaBossKind();
    this.bossesSpawned++;
    const pos = this.pickOffscreenPosition(5.0, 10.0);
    this.spawnEnemyAt(bossKind, pos.x, pos.z, true, true);
    this.showAlert(`${this.getBossDisplayName(bossKind)} Approaching`, 3.0);
    this.distortionPulse = Math.max(this.distortionPulse, 0.9);
    gameAudio.playBossSpawn();
  }

  public debugTriggerSpecialWave(): void {
    const wave = SPECIAL_WAVES[Math.floor(this.rng() * SPECIAL_WAVES.length)];
    const uniformKind = wave.kinds[Math.floor(this.rng() * wave.kinds.length)];
    const count = 18;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const r = this.getOffscreenEdgeDist(ang) + 4.0 + this.rng() * 6.0;
      let wx = this.playerX + Math.cos(ang) * r;
      let wz = this.playerZ + Math.sin(ang) * r;
      if (
        (this.config.arenaId === 'colossal_island' && !isOnColossalTerrain(wx, wz, 1.35, this.arenaSeed)) ||
        (this.config.arenaId === 'columns_zone' && resolveCircleColumns(wx, wz, 1.4, this.arenaSeed).hit)
      ) {
        const valid = this.pickOffscreenPosition(4.0, 10.0);
        wx = valid.x;
        wz = valid.z;
      }
      this.spawnEnemyAt(uniformKind, wx, wz, i % 5 === 0, false, {
        waveTintHex: wave.tintHex,
        waveHpMult: wave.hpMult,
        waveSpeedMult: wave.speedMult,
      });
    }
    this.activeWaveLabel = wave.label;
    this.activeWaveTimer = 6.5;
    this.showAlert(`Special Wave · ${wave.label}`, 2.3);
  }

  public debugClearEnemies(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (i < 24) this.spawnShards(e.x, 0.8, e.z, 'clay', 2, 0.8);
    }
    this.enemies.length = 0;
    this.projectiles = this.projectiles.filter((p) => p.kind !== 'enemy_orb');
    this.showAlert('Arène nettoyée', 1.6);
  }

  private showAlert(msg: string, duration = 2.0): void {
    this.alertMessage = msg;
    this.alertTimer = duration;
  }

  public setCoopLevelUpShield(active: boolean): void {
    this.coopLevelUpShield = Boolean(this.config.coop && active);
    if (this.coopLevelUpShield) {
      this.clearKeys();
      this.endPointer();
    }
    this.coopStatus =
      this.coopGhostTimer > 0 ? 'ghost' : this.coopLevelUpShield ? 'shield' : 'alive';
    if (this.coopSession) {
      this.coopSendAcc = 99;
    }
  }

  public getRemotePlayers(): readonly RemotePlayerState[] {
    if (!this.coopSession) {
      this.coopRemotesScratch.length = 0;
      return this.coopRemotesScratch;
    }
    return this.coopRemotesScratch;
  }

  public getCoopTetherLinks(): readonly TetherLinkVisual[] {
    return this.coopTetherLinksScratch;
  }

  public getLocalCoopStatus(): CoopPlayerStatus {
    return this.coopStatus;
  }

  public getCoopActivePlayerCount(): number {
    const coop = this.config.coop;
    if (!coop) return 1;
    let connectedRemotes = 0;
    for (let i = 0; i < this.coopRemotesScratch.length; i++) {
      if (this.coopRemotesScratch[i].connected) connectedRemotes++;
    }
    const liveCount = 1 + connectedRemotes;
    return this.coopGraceSec > 0 ? Math.max(coop.initialPlayerCount, liveCount) : liveCount;
  }

  public getCoopDifficultyMult(): number {
    if (!this.config.coop) return 1;
    const n = this.getCoopActivePlayerCount();
    return 1 + 0.5 * Math.max(0, n - 1);
  }

  public disposeCoopSession(): void {
    if (this.coopSession) {
      if (this.config.coop?.isHost) {
        this.coopSession.sendHostSignal({
          runState: 'ended',
          seed: this.config.coop.seed,
          arenaId: this.config.arenaId,
          elapsedSec: this.elapsedSec,
        });
      }
      this.coopSession.disconnect();
      this.coopSession = null;
    }
    this.coopRemotesScratch.length = 0;
    this.coopTetherLinksScratch.length = 0;
    this.coopTetherStrength = 0;
    this.coopLinkedCount = 0;
  }

  private updateCoopSession(dt: number): void {
    const coop = this.config.coop;
    const session = this.coopSession;
    if (!coop || !session) return;

    if (this.coopGraceSec > 0) {
      this.coopGraceSec = Math.max(0, this.coopGraceSec - dt);
    }

    const nowMs = Date.now();
    const remotesList = session.getRemotePlayers(10_000);
    this.coopRemotesScratch.length = 0;
    const PLAYOUT_DELAY_MS = 115;

    for (let i = 0; i < remotesList.length; i++) {
      const remote = remotesList[i];
      if (remote.inLobby) continue;
      const ageSec = Math.max(0, (nowMs - remote.lastPacketAtMs) / 1000);
      remote.connected = ageSec < 8.5;
      if (!remote.connected) continue;

      // Buffered cubic Hermite interpolation over packet interval + clamped gentle extrapolation (<= 0.12s)
      const pktDtSec = Math.max(0.06, Math.min(0.32, (remote.lastPacketAtMs - remote.prevPacketAtMs) / 1000));
      const renderClockMs = nowMs - PLAYOUT_DELAY_MS;
      const uRaw = (renderClockMs - remote.prevPacketAtMs) / (pktDtSec * 1000);

      let targetX: number;
      let targetZ: number;
      if (uRaw <= 1.0) {
        const u = Math.max(0, Math.min(1, uRaw));
        const u2 = u * u;
        const u3 = u2 * u;
        const h00 = 2 * u3 - 3 * u2 + 1;
        const h10 = u3 - 2 * u2 + u;
        const h01 = -2 * u3 + 3 * u2;
        const h11 = u3 - u2;
        targetX =
          h00 * remote.prevX +
          h10 * remote.prevVx * pktDtSec +
          h01 * remote.x +
          h11 * remote.vx * pktDtSec;
        targetZ =
          h00 * remote.prevZ +
          h10 * remote.prevVz * pktDtSec +
          h01 * remote.z +
          h11 * remote.vz * pktDtSec;
      } else {
        // Gentle velocity-damped extrapolation capped at 120ms so packets never cause hops
        const extraSec = Math.min(0.12, (renderClockMs - remote.lastPacketAtMs) / 1000);
        const damp = Math.exp(-extraSec * 4.5);
        targetX = remote.x + remote.vx * extraSec * damp;
        targetZ = remote.z + remote.vz * extraSec * damp;
      }

      const dx = targetX - remote.renderX;
      const dz = targetZ - remote.renderZ;
      const jumpSq = dx * dx + dz * dz;
      if (jumpSq > 18 * 18) {
        remote.renderX = targetX;
        remote.renderZ = targetZ;
        remote.smoothVx = remote.vx;
        remote.smoothVz = remote.vz;
      } else {
        // Critically damped exponential convergence (silky smooth at 60/120Hz with zero stepping)
        const followAlpha = 1 - Math.exp(-13.5 * dt);
        remote.renderX += dx * followAlpha;
        remote.renderZ += dz * followAlpha;
        remote.smoothVx += (remote.vx - remote.smoothVx) * followAlpha;
        remote.smoothVz += (remote.vz - remote.smoothVz) * followAlpha;
      }

      const headAlpha = 1 - Math.exp(-12.0 * dt);
      let hDiff = remote.heading - remote.renderHeading;
      while (hDiff > Math.PI) hDiff -= Math.PI * 2;
      while (hDiff < -Math.PI) hDiff += Math.PI * 2;
      remote.renderHeading += hDiff * headAlpha;
      this.coopRemotesScratch.push(remote);
    }

    // Build Prim's Minimum Spanning Tree (MST) Resonance Chain across living/shield cubes within 18m
    this.coopTetherLinksScratch.length = 0;
    this.coopTetherNodesScratch.length = 0;

    if (this.coopStatus !== 'ghost') {
      this.coopTetherNodesScratch.push({
        slot: coop.slot,
        x: this.playerX,
        z: this.playerZ,
        colorHex: getEnergyColorDef(this.config.energyColorId).palette.primaryHex,
      });
    }
    for (let i = 0; i < this.coopRemotesScratch.length; i++) {
      const r = this.coopRemotesScratch[i];
      if (!r.connected || r.status === 'ghost') continue;
      this.coopTetherNodesScratch.push({
        slot: r.slot,
        x: r.renderX,
        z: r.renderZ,
        colorHex: getEnergyColorDef(r.energyColorId).palette.primaryHex,
      });
    }

    const nNodes = this.coopTetherNodesScratch.length;
    const TETHER_MAX_DIST = 18.0;
    const TETHER_MAX_DIST_SQ = TETHER_MAX_DIST * TETHER_MAX_DIST;
    const TETHER_PEAK_DIST = 4.2;

    this.coopTetherStrength = 0;
    this.coopLinkedCount = 0;

    if (nNodes >= 2) {
      for (let i = 0; i < nNodes; i++) {
        this.coopInTreeScratch[i] = false;
        this.coopMinDistScratch[i] = Infinity;
        this.coopParentScratch[i] = -1;
      }

      for (let start = 0; start < nNodes; start++) {
        if (this.coopInTreeScratch[start]) continue;
        this.coopMinDistScratch[start] = 0;

        for (let iter = 0; iter < nNodes; iter++) {
          let u = -1;
          let bestD = Infinity;
          for (let v = 0; v < nNodes; v++) {
            if (!this.coopInTreeScratch[v] && this.coopMinDistScratch[v] < bestD) {
              bestD = this.coopMinDistScratch[v];
              u = v;
            }
          }
          if (u === -1 || bestD > TETHER_MAX_DIST_SQ) break;
          this.coopInTreeScratch[u] = true;

          const p = this.coopParentScratch[u];
          if (p !== -1) {
            const nodeA = this.coopTetherNodesScratch[p];
            const nodeB = this.coopTetherNodesScratch[u];
            const dist = Math.sqrt(bestD);
            const strength = Math.max(
              0.08,
              Math.min(1, 1 - (dist - TETHER_PEAK_DIST) / (TETHER_MAX_DIST - TETHER_PEAK_DIST))
            );
            this.coopTetherLinksScratch.push({
              slotA: nodeA.slot,
              slotB: nodeB.slot,
              x1: nodeA.x,
              z1: nodeA.z,
              x2: nodeB.x,
              z2: nodeB.z,
              colorHexA: nodeA.colorHex,
              colorHexB: nodeB.colorHex,
              strength,
            });
            if (nodeA.slot === coop.slot || nodeB.slot === coop.slot) {
              this.coopLinkedCount++;
              if (strength > this.coopTetherStrength) {
                this.coopTetherStrength = strength;
              }
            }
          }

          const nu = this.coopTetherNodesScratch[u];
          for (let v = 0; v < nNodes; v++) {
            if (this.coopInTreeScratch[v]) continue;
            const nv = this.coopTetherNodesScratch[v];
            const dSq = (nv.x - nu.x) ** 2 + (nv.z - nu.z) ** 2;
            if (dSq <= TETHER_MAX_DIST_SQ && dSq < this.coopMinDistScratch[v]) {
              this.coopMinDistScratch[v] = dSq;
              this.coopParentScratch[v] = u;
            }
          }
        }
      }
    }

    // 135ms (~7.4 Hz) TurboWarp live telemetry cadence (stays safely under TurboWarp rate limit)
    this.coopSendAcc += dt;
    if (this.coopSendAcc >= 0.135) {
      this.coopSendAcc = 0;
      const hpPct = this.maxHp > 0 ? Math.max(0, Math.min(99, (this.hp / this.maxHp) * 100)) : 0;
      session.sendLocalState({
        slot: coop.slot,
        pseudo: coop.pseudo,
        x: this.playerX,
        z: this.playerZ,
        vx: this.playerVx,
        vz: this.playerVz,
        heading: this.playerHeading,
        level: this.level,
        hpPct,
        status: this.coopStatus,
        ghostRemainSec: this.coopGhostTimer,
        tesseractColorId: this.config.tesseractColorId,
        energyColorId: this.config.energyColorId,
        tesseractMaterialId: this.config.tesseractMaterialId,
        enchantEnabled: this.config.enchantEnabled,
        enchantColorId: this.config.enchantColorId,
        accountLevel: this.level,
        lastWeaponId: this.coopLastWeaponId,
        lastWeaponRank: this.coopLastWeaponRank,
        lastWeaponTier: this.coopLastWeaponTier,
        fireSeq: this.coopFireSeq,
        fireAngle: this.coopFireAngle,
        fireTargetDist: this.coopFireTargetDist,
        secondWeaponId: this.coopSecondWeaponId,
        secondWeaponRank: this.coopSecondWeaponRank,
        secondFireSeq: this.coopSecondFireSeq,
        secondFireAngle: this.coopSecondFireAngle,
        orbitRank: this.weaponRanks.orbit ?? 0,
        shieldRank: this.weaponRanks.scythe ?? 0,
        auraRank: this.weaponRanks.quake ?? 0,
        pendulumRank: this.weaponRanks.pendulum ?? 0,
        minkowskiRank: this.weaponRanks.minkowski ?? 0,
        inLobby: false,
        lobbyReady: false,
        bossDmgSeq: this.pendingBossDmgSeq,
        bossDmgDelta: this.pendingBossDmgDelta,
        bossDmgTargetSyncId: this.pendingBossDmgTargetSyncId,
        killSyncId1: this.lastKilledEnemySyncId1,
        killSyncId2: this.lastKilledEnemySyncId2,
        killSeq: this.coopKillSeq,
        killX: this.coopKillX,
        killZ: this.coopKillZ,
        killTier: this.coopKillTier,
      });
      // Reset accumulated boss damage delta after broadcast
      this.pendingBossDmgDelta = 0;
    }

    if (coop.isHost) {
      this.coopHostSyncAcc += dt;
      const hostSyncCadence = this.enemies.some((e) => e.isBoss) ? 0.35 : 1.5;
      if (this.coopHostSyncAcc >= hostSyncCadence) {
        this.coopHostSyncAcc = 0;
        const bosses = this.buildHostBossStates();
        session.sendHostSignal({
          runState: 'in_game',
          seed: coop.seed,
          arenaId: this.config.arenaId,
          elapsedSec: this.elapsedSec,
          bosses,
        });
      }
    }
  }

  public buildHostBossStates(): CoopHostBossState[] {
    const list: CoopHostBossState[] = [];
    for (let i = 0; i < this.enemies.length && list.length < 2; i++) {
      const e = this.enemies[i];
      if (e.isBoss && e.hp > 0) {
        list.push({
          syncId: e.syncId || e.id,
          kind: e.kind,
          x: e.x,
          z: e.z,
          hpPermille: Math.max(0, Math.min(1000, Math.round((e.hp / Math.max(1, e.maxHp)) * 1000))),
          phase: (e.bossPhaseIdx ?? 0) + 1,
          attackKind: e.bossAttackKind ?? 0,
          attackSeq: e.bossAttackSeq ?? 0,
          invuln: Boolean(e.invulnTimer && e.invulnTimer > 0),
          dirRad: e.bossDirRad ?? 0,
        });
      }
    }
    return list;
  }

  public reconcileHostSignalAsGuest(signal: CoopHostSignal): void {
    if (!signal.bosses || signal.bosses.length === 0) return;
    for (const bState of signal.bosses) {
      const localBoss = this.enemies.find((e) => e.isBoss && (e.syncId === bState.syncId || e.kind === bState.kind));
      if (localBoss) {
        localBoss.x = localBoss.x * 0.7 + bState.x * 0.3;
        localBoss.z = localBoss.z * 0.7 + bState.z * 0.3;
        const targetHp = Math.round((bState.hpPermille / 1000) * localBoss.maxHp);
        if (Math.abs(localBoss.hp - targetHp) > localBoss.maxHp * 0.04) {
          localBoss.hp = targetHp;
        }
        localBoss.bossPhaseIdx = bState.phase - 1;
        localBoss.bossAttackKind = bState.attackKind;
        localBoss.bossAttackSeq = bState.attackSeq;
        if (bState.invuln) {
          localBoss.invulnTimer = Math.max(localBoss.invulnTimer ?? 0, 0.3);
        }
      }
    }
  }

  public applyRemoteEnemyKills(syncId1: number, syncId2: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if ((e.syncId && (e.syncId === syncId1 || (syncId2 > 0 && e.syncId === syncId2))) || (e.id === syncId1 || (syncId2 > 0 && e.id === syncId2))) {
        if (!e.isBoss) {
          this.handleEnemyKilled(e);
          this.enemies.splice(i, 1);
        }
      }
    }
  }

  public applyRemoteBossDamageAsHost(syncId: number, dmgDelta: number, _remoteSlot: number): void {
    const boss = this.enemies.find((e) => e.isBoss && (e.syncId === syncId || e.id === syncId));
    if (boss && boss.hp > 0) {
      boss.hp = Math.max(0, boss.hp - dmgDelta);
      boss.flashTimer = 0.12;
      this.critPopups.push({
        id: this.nextId++,
        x: boss.x + (this.rng() - 0.5) * 1.5,
        y: 2.2,
        z: boss.z + (this.rng() - 0.5) * 1.5,
        value: Math.round(dmgDelta),
        life: 0.55,
        maxLife: 0.55,
      });
      if (boss.hp <= 0) {
        this.handleEnemyKilled(boss);
        const idx = this.enemies.indexOf(boss);
        if (idx >= 0) this.enemies.splice(idx, 1);
      }
    }
  }

  private spawnRemoteWeaponVisual(evt: CoopRemoteFireEvent): void {
    const { player: remote, weaponId, rank, tier, angle, targetDist } = evt;
    const dx = remote.renderX - this.playerX;
    const dz = remote.renderZ - this.playerZ;
    if (dx * dx + dz * dz > 62 * 62) return;

    const ox = remote.renderX;
    const oz = remote.renderZ;
    const effRank = Math.max(1, Math.min(15, rank || 1));
    const isAwakened = tier >= 2 || effRank >= 12;
    const rankScale = 0.85 + Math.min(0.65, (effRank - 1) * 0.045) + (tier >= 1 ? 0.12 : 0);
    const colorHex = getEnergyColorDef(remote.energyColorId).palette.primaryHex;
    const projCap = 240;

    switch (weaponId) {
      case 'lance': {
        const count = Math.min(5, 1 + Math.floor(effRank / 4) + (tier >= 2 ? 1 : 0));
        const spread = count > 1 ? 0.14 : 0;
        const startA = angle - ((count - 1) * spread) * 0.5;
        for (let i = 0; i < count && this.projectiles.length < projCap; i++) {
          const a = startA + i * spread;
          this.projectiles.push({
            id: this.nextId++,
            kind: 'lance',
            x: ox + Math.cos(a) * 0.7,
            z: oz + Math.sin(a) * 0.7,
            y: 0.9,
            vx: Math.cos(a) * (36 + effRank * 0.8),
            vy: 0,
            vz: Math.sin(a) * (36 + effRank * 0.8),
            radius: 0.44 * rankScale,
            damage: 0,
            pierce: 1,
            bouncesLeft: tier >= 1 ? 1 : 0,
            life: 0.72,
            maxLife: 0.72,
            spin: a,
            isAwakened,
            visualScale: rankScale,
            isVisualOnly: true,
            visualColorHex: colorHex,
            hitIds: this.acquireHitSet(),
          });
        }
        break;
      }

      case 'laser': {
        const count = tier >= 2 ? 2 : 1;
        const reach = Math.min(34, 18 + effRank * 1.1);
        for (let i = 0; i < count && this.beams.length < 76; i++) {
          const a = angle + (count > 1 ? (i === 0 ? -0.1 : 0.1) : 0);
          let ex = ox + Math.cos(a) * reach;
          let ez = oz + Math.sin(a) * reach;
          if (this.config.arenaId === 'columns_zone') {
            const cHit = raycastColumns(ox, oz, ex, ez, this.arenaSeed, 0.08, this.columnRayScratch);
            if (cHit.hit) {
              ex = cHit.x;
              ez = cHit.z;
            }
          }
          this.beams.push({
            id: this.nextId++,
            x1: ox,
            z1: oz,
            x2: ex,
            z2: ez,
            y1: 1.05,
            y2: 0.95,
            width: (0.28 + effRank * 0.025) * (isAwakened ? 1.25 : 1),
            life: 0.22,
            maxLife: 0.22,
            kind: 'laser',
            isUlt: isAwakened,
            isVisualOnly: true,
            visualColorHex: colorHex,
          });
        }
        break;
      }

      case 'disc': {
        const count = Math.min(3, 1 + Math.floor(effRank / 5));
        const spread = count > 1 ? 0.26 : 0;
        const startA = angle - ((count - 1) * spread) * 0.5;
        for (let i = 0; i < count && this.projectiles.length < projCap; i++) {
          const a = startA + i * spread;
          this.projectiles.push({
            id: this.nextId++,
            kind: 'disc',
            x: ox + Math.cos(a) * 0.8,
            z: oz + Math.sin(a) * 0.8,
            y: 0.85,
            vx: Math.cos(a) * 23,
            vy: 0,
            vz: Math.sin(a) * 23,
            radius: 0.68 * rankScale,
            damage: 0,
            pierce: 99,
            bouncesLeft: 2,
            life: 1.25,
            maxLife: 1.25,
            spin: a,
            isAwakened,
            visualScale: rankScale,
            isVisualOnly: true,
            visualColorHex: colorHex,
            hitIds: this.acquireHitSet(),
          });
        }
        break;
      }

      case 'familiar': {
        const count = Math.min(4, 1 + Math.floor(effRank / 4));
        for (let i = 0; i < count && this.projectiles.length < projCap; i++) {
          const a = angle + (i - (count - 1) * 0.5) * 0.12;
          const offA = a + (i % 2 === 0 ? 1.2 : -1.2);
          this.projectiles.push({
            id: this.nextId++,
            kind: 'familiar_bolt',
            x: ox + Math.cos(offA) * 1.4,
            z: oz + Math.sin(offA) * 1.4,
            y: 1.35,
            vx: Math.cos(a) * 32,
            vy: 0,
            vz: Math.sin(a) * 32,
            radius: 0.36 * rankScale,
            damage: 0,
            pierce: 1,
            bouncesLeft: 0,
            life: 0.65,
            maxLife: 0.65,
            spin: a,
            isAwakened,
            visualScale: rankScale,
            isVisualOnly: true,
            visualColorHex: colorHex,
            hitIds: this.acquireHitSet(),
          });
        }
        break;
      }

      case 'arc': {
        const hops = Math.min(4, 2 + Math.floor(effRank / 5));
        let curX = ox;
        let curZ = oz;
        let curA = angle;
        const hopLen = Math.max(4.5, Math.min(10, targetDist * 0.75));
        for (let h = 0; h < hops && this.beams.length < 76; h++) {
          const nx = curX + Math.cos(curA) * hopLen;
          const nz = curZ + Math.sin(curA) * hopLen;
          this.beams.push({
            id: this.nextId++,
            x1: curX,
            z1: curZ,
            x2: nx,
            z2: nz,
            y1: 1.05,
            y2: 0.95,
            width: 0.24 + (isAwakened ? 0.1 : 0),
            life: 0.18,
            maxLife: 0.18,
            kind: 'arc',
            isUlt: isAwakened,
            isVisualOnly: true,
            visualColorHex: colorHex,
          });
          curX = nx;
          curZ = nz;
          curA += (h % 2 === 0 ? 1 : -1) * 0.62;
        }
        break;
      }

      case 'quake': {
        const r = (4.6 + effRank * 0.35) * (isAwakened ? 1.2 : 1.0);
        if (this.rings.length < 62) {
          this.rings.push({
            id: this.nextId++,
            x: ox,
            z: oz,
            radius: 0.6,
            maxRadius: r,
            life: 0.36,
            maxLife: 0.36,
            tone: 'player',
            showSphere: isAwakened,
          });
        }
        break;
      }

      case 'mortar': {
        const count = Math.min(3, 1 + Math.floor(effRank / 6));
        const dist = Math.max(3.5, Math.min(18, targetDist));
        const dropH = Math.max(46, this.frustumHalfH * 2.35);
        const fallSpeed = 96;
        for (let i = 0; i < count && this.projectiles.length < projCap; i++) {
          const off = (i - (count - 1) * 0.5) * 2.2;
          const perp = angle + Math.PI * 0.5;
          const tx = ox + Math.cos(angle) * dist + Math.cos(perp) * off;
          const tz = oz + Math.sin(angle) * dist + Math.sin(perp) * off;
          const startY = dropH + i * 0.1 * fallSpeed;
          this.projectiles.push({
            id: this.nextId++,
            kind: 'mortar_shell',
            x: tx,
            z: tz,
            y: startY,
            vx: 0,
            vy: -fallSpeed,
            vz: 0,
            targetX: tx,
            targetZ: tz,
            radius: (2.6 + effRank * 0.12) * rankScale,
            damage: 0,
            pierce: 1,
            bouncesLeft: 0,
            life: startY / fallSpeed + 0.5,
            maxLife: startY / fallSpeed + 0.5,
            spin: angle,
            isAwakened,
            visualScale: rankScale,
            isVisualOnly: true,
            visualColorHex: colorHex,
            hitIds: this.acquireHitSet(),
          });
        }
        break;
      }

      case 'scythe': {
        const count = tier >= 2 ? 2 : 1;
        for (let i = 0; i < count && this.projectiles.length < projCap; i++) {
          const a = angle + (count > 1 ? (i === 0 ? -0.22 : 0.22) : 0);
          this.projectiles.push({
            id: this.nextId++,
            kind: 'scythe_wave',
            x: ox + Math.cos(a) * 1.1,
            z: oz + Math.sin(a) * 1.1,
            y: 0.95,
            vx: Math.cos(a) * 15,
            vy: 0,
            vz: Math.sin(a) * 15,
            radius: 1.35 * rankScale,
            damage: 0,
            pierce: 99,
            bouncesLeft: 0,
            life: 0.95,
            maxLife: 0.95,
            spin: a,
            isAwakened,
            visualScale: rankScale,
            isVisualOnly: true,
            visualColorHex: colorHex,
            hitIds: this.acquireHitSet(),
          });
        }
        break;
      }

      case 'vortex': {
        if (this.projectiles.length < projCap) {
          this.projectiles.push({
            id: this.nextId++,
            kind: 'vortex_orb',
            x: ox + Math.cos(angle) * 0.9,
            z: oz + Math.sin(angle) * 0.9,
            y: 1.0,
            vx: Math.cos(angle) * 11,
            vy: 0,
            vz: Math.sin(angle) * 11,
            radius: 1.45 * rankScale,
            damage: 0,
            pierce: 99,
            bouncesLeft: 0,
            life: 1.5,
            maxLife: 1.5,
            spin: angle,
            isAwakened,
            visualScale: rankScale,
            isVisualOnly: true,
            visualColorHex: colorHex,
            hitIds: this.acquireHitSet(),
          });
        }
        break;
      }

      case 'whip': {
        const count = tier >= 1 ? 2 : 1;
        for (let i = 0; i < count && this.whipSlashes.length < 28; i++) {
          const a = i === 0 ? angle : angle + Math.PI;
          this.whipSlashes.push({
            id: this.nextId++,
            x: ox,
            z: oz,
            angle: a,
            length: (6.2 + effRank * 0.25) * rankScale,
            width: 1.45 * rankScale,
            coneRad: 0.92,
            sweepSign: i % 2 === 0 ? 1 : -1,
            life: 0.28,
            maxLife: 0.28,
            isAwakened,
            isVisualOnly: true,
            visualColorHex: colorHex,
          });
        }
        break;
      }

      case 'star_boomerang': {
        const count = Math.min(3, 1 + Math.floor(effRank / 5));
        const spread = count > 1 ? 0.28 : 0;
        const startA = angle - ((count - 1) * spread) * 0.5;
        for (let i = 0; i < count && this.projectiles.length < projCap; i++) {
          const a = startA + i * spread;
          this.projectiles.push({
            id: this.nextId++,
            kind: 'star_boomerang',
            x: ox,
            z: oz,
            y: 0.9,
            vx: Math.cos(a) * 16.5,
            vy: 0,
            vz: Math.sin(a) * 16.5,
            radius: 0.85 * rankScale,
            damage: 0,
            pierce: 99,
            bouncesLeft: 0,
            life: 2.0,
            maxLife: 2.0,
            spin: a,
            isAwakened,
            outgoing: true,
            originX: ox,
            originZ: oz,
            isVisualOnly: true,
            visualColorHex: colorHex,
            hitIds: this.acquireHitSet(),
          });
        }
        break;
      }

      case 'tesseract_mines': {
        const count = Math.min(3, 1 + Math.floor(effRank / 5));
        for (let i = 0; i < count && this.projectiles.length < projCap; i++) {
          const a = angle + i * 2.1;
          const r = 1.6 + i * 0.8;
          this.projectiles.push({
            id: this.nextId++,
            kind: 'tesseract_mine',
            x: ox + Math.cos(a) * r,
            z: oz + Math.sin(a) * r,
            y: 0.55,
            vx: 0,
            vy: 0,
            vz: 0,
            radius: 2.8 * rankScale,
            damage: 0,
            pierce: 1,
            bouncesLeft: 0,
            life: 1.6,
            maxLife: 1.6,
            spin: a,
            isAwakened,
            armed: true,
            armTimer: 0,
            isVisualOnly: true,
            visualColorHex: colorHex,
            hitIds: this.acquireHitSet(),
          });
        }
        break;
      }

      case 'diapason': {
        const dist = Math.max(4, Math.min(18, targetDist));
        const tx = ox + Math.cos(angle) * dist;
        const tz = oz + Math.sin(angle) * dist;
        if (this.beams.length < 76) {
          this.beams.push({
            id: this.nextId++,
            x1: ox,
            z1: oz,
            y1: 1.2,
            x2: tx,
            z2: tz,
            y2: 0.95,
            width: 0.24,
            life: 0.24,
            maxLife: 0.24,
            kind: 'resonance_link',
            isUlt: isAwakened,
            isVisualOnly: true,
            visualColorHex: colorHex,
          });
        }
        if (this.rings.length < 62) {
          this.rings.push({
            id: this.nextId++,
            x: tx,
            z: tz,
            radius: 0.4,
            maxRadius: 3.4 * rankScale,
            life: 0.32,
            maxLife: 0.32,
            tone: 'player',
          });
        }
        break;
      }

      case 'guillotine': {
        const dist = Math.max(3.5, Math.min(16, targetDist));
        const tx = ox + Math.cos(angle) * dist;
        const tz = oz + Math.sin(angle) * dist;
        if (this.zones.length < 48) {
          this.zones.push({
            id: this.nextId++,
            kind: 'guillotine_frame',
            x: tx,
            z: tz,
            tx,
            tz,
            radius: 3.2 * rankScale,
            damagePerTick: 0,
            life: 0.65,
            maxLife: 0.65,
            lockDuration: 0.35,
            tickTimer: 99,
            dirAngle: angle,
            isAwakened,
            rank: effRank,
            snapped: false,
            isVisualOnly: true,
            visualColorHex: colorHex,
          });
        }
        break;
      }

      case 'pylon': {
        const tx = ox + Math.cos(angle) * Math.min(10, targetDist);
        const tz = oz + Math.sin(angle) * Math.min(10, targetDist);
        if (this.zones.length < 48) {
          this.zones.push({
            id: this.nextId++,
            kind: 'pylon',
            x: tx,
            z: tz,
            tx,
            tz,
            radius: 3.6 * rankScale,
            damagePerTick: 0,
            life: 2.8,
            maxLife: 2.8,
            tickTimer: 99,
            isAwakened,
            rank: Math.min(6, effRank),
            isVisualOnly: true,
            visualColorHex: colorHex,
          });
        }
        break;
      }

      case 'trail': {
        if (this.zones.length < 48) {
          this.zones.push({
            id: this.nextId++,
            kind: 'trail_tile',
            x: ox,
            z: oz,
            tx: ox,
            tz: oz,
            radius: 1.55 * rankScale,
            damagePerTick: 0,
            life: 2.1,
            maxLife: 2.1,
            tickTimer: 99,
            dirAngle: remote.renderHeading,
            isAwakened,
            isVisualOnly: true,
            visualColorHex: colorHex,
          });
        }
        break;
      }

      default: {
        if (this.rings.length < 62) {
          this.rings.push({
            id: this.nextId++,
            x: ox,
            z: oz,
            radius: 0.4,
            maxRadius: 3.0 * rankScale,
            life: 0.25,
            maxLife: 0.25,
            tone: 'player',
          });
        }
        break;
      }
    }
  }

  step(rawDt: number, viewportAspect = 1.6): { leveledUp: boolean; gameOver: boolean } {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.lastViewportAspect = viewportAspect;

    // Adaptive camera framing across mobile portrait, desktop, and 21:9 ultrawide
    const zoomProg = Math.min(1, this.elapsedSec / 600);
    const mobileCompensation = viewportAspect < 1.05 ? (1.05 - viewportAspect) * 11.5 : 0;
    const ultrawideBalance = viewportAspect > 2.05 ? Math.min(3.5, (viewportAspect - 2.05) * 2.8) : 0;
    this.frustumHalfH = 18.5 + zoomProg * 5.2 + mobileCompensation + ultrawideBalance;

    // Spectacular 0 HP Tesseract Destruction Sequence:
    // 0.0-0.55s: Dramatic time freeze + zoom + impact ring
    // 0.55-1.35s: Hyperdimensional spasm + live crackling arcs & glowing sparks
    // 1.35-2.65s: Visible multi-ring prismatic detonation -> pure white peak -> smooth dissolve to Game Over
    if (this.deathPhase !== 'none') {
      this.deathTimer += dt;
      if (this.deathPhase === 'freeze') {
        this.screenShake = Math.max(0, this.screenShake - dt * 10);
        this.distortionPulse = Math.max(0.24, this.distortionPulse - dt * 0.45);
        this.deathFlashAlpha = 0;
        this.updateEffects(dt);
        if (this.deathTimer >= 0.55) {
          this.deathPhase = 'spasm';
          this.deathSpasmArcTimer = 0;
          gameAudio.playDeathSpasm();
        }
      } else if (this.deathPhase === 'spasm') {
        const spasmProg = Math.min(1, (this.deathTimer - 0.55) / 0.8);
        this.screenShake = 3.2 + spasmProg * 7.8;
        this.distortionPulse = 0.5 + spasmProg * 0.95;
        this.deathFlashAlpha = spasmProg > 0.84 ? ((spasmProg - 0.84) / 0.16) * 0.30 : 0;
        // Blazing white 3D spikes + smoothly tapered electric arcs with glowing plasma end orbs
        this.deathSpasmArcTimer -= dt;
        if (this.deathSpasmArcTimer <= 0) {
          this.deathSpasmArcTimer = 0.075;
          const arcCount = spasmProg > 0.45 ? 3 : 2;
          for (let a = 0; a < arcCount; a++) {
            const ang = Math.random() * Math.PI * 2;
            const dist = 4.2 + spasmProg * 5.8 + Math.random() * 2.4;
            this.beams.push({
              id: this.nextId++,
              x1: this.playerX,
              z1: this.playerZ,
              x2: this.playerX + Math.cos(ang) * dist,
              z2: this.playerZ + Math.sin(ang) * dist,
              y1: 1.28,
              y2: 0.35 + Math.random() * 0.65,
              width: 0.24 + spasmProg * 0.24,
              life: 0.16,
              maxLife: 0.16,
              kind: 'arc',
            });
          }
          this.spawnShards(this.playerX, 1.28, this.playerZ, 'ember', 3, 0.72);
          this.spawnShards(this.playerX, 1.28, this.playerZ, 'gold', 3, 0.68);
        }
        this.updateEffects(dt);
        if (this.deathTimer >= 1.35) {
          this.deathPhase = 'flash';
          if (!this.deathDetonated) {
            this.deathDetonated = true;
            gameAudio.playDeathDetonation();
            // Vaporize all enemies & hostile attacks into luminous embers!
            for (let i = 0; i < Math.min(36, this.enemies.length); i++) {
              const en = this.enemies[i];
              this.spawnShards(en.x, en.radius * 0.8, en.z, 'ember', 4, 1.05);
            }
            this.enemies.length = 0;
            this.enemyById.clear();
            for (let pi = 0; pi < this.projectiles.length; pi++) {
              this.releaseHitSet(this.projectiles[pi].hitIds);
            }
            this.projectiles.length = 0;
            this.zones.length = 0;
            this.beams.length = 0;
            // Multi-layered colossal prismatic detonation rings + 3D dome
            this.rings.push(
              {
                id: this.nextId++,
                x: this.playerX,
                z: this.playerZ,
                radius: 0.6,
                maxRadius: 28,
                life: 0.45,
                maxLife: 0.45,
                tone: 'player',
                showSphere: true,
                fadeOutDuration: 0.75,
                fadeOutTimer: 0.75,
                expandSpeed: 9.0,
              },
              {
                id: this.nextId++,
                x: this.playerX,
                z: this.playerZ,
                radius: 0.35,
                maxRadius: 19,
                life: 0.38,
                maxLife: 0.38,
                tone: 'brass',
                showSphere: false,
                fadeOutDuration: 0.7,
                fadeOutTimer: 0.7,
                expandSpeed: 6.5,
              },
              {
                id: this.nextId++,
                x: this.playerX,
                z: this.playerZ,
                radius: 0.25,
                maxRadius: 12,
                life: 0.32,
                maxLife: 0.32,
                tone: 'player',
                showSphere: true,
                fadeOutDuration: 0.6,
                fadeOutTimer: 0.6,
                expandSpeed: 4.5,
              }
            );
            this.spawnShards(this.playerX, 1.28, this.playerZ, 'ember', 28, 1.4);
            this.spawnShards(this.playerX, 1.28, this.playerZ, 'gold', 22, 1.25);
            this.screenShake = 9.0;
            this.distortionPulse = 1.35;
            this.deathFlashAlpha = 0.32;
          }
        }
      } else if (this.deathPhase === 'flash') {
        const flashElapsed = this.deathTimer - 1.35;
        this.screenShake = Math.max(0, this.screenShake - dt * 12);
        this.distortionPulse = Math.max(0, this.distortionPulse - dt * 1.1);
        // Exact 2.0s post-explosion sequence before Game Over modal opens:
        // 0.00-0.18s: Blazing spikes + 3D shockwave surge into blinding pure white
        // 0.18-0.55s: Pure blinding white obliteration peak
        // 0.55-1.65s: Silky dissolve into the empty shattered arena
        // 1.65-2.00s: Serene lingering pause before Game Over panel appears
        if (flashElapsed < 0.18) {
          const riseT = flashElapsed / 0.18;
          this.deathFlashAlpha = 0.32 + 0.68 * (riseT * riseT);
        } else if (flashElapsed < 0.55) {
          this.deathFlashAlpha = 1.0;
        } else if (flashElapsed < 1.65) {
          const fadeT = (flashElapsed - 0.55) / 1.1;
          this.deathFlashAlpha = Math.pow(1 - fadeT, 1.75);
        } else {
          this.deathFlashAlpha = 0;
        }
        this.updateEffects(dt);
        if (flashElapsed >= 2.0) {
          this.deathPhase = 'done';
          this.deathFlashAlpha = 0;
          return { leveledUp: false, gameOver: true };
        }
      } else if (this.deathPhase === 'done') {
        this.deathFlashAlpha = 0;
        return { leveledUp: false, gameOver: true };
      }
      return { leveledUp: false, gameOver: false };
    }

    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 22);
    if (this.distortionPulse > 0) this.distortionPulse = Math.max(0, this.distortionPulse - dt * 1.9);

    this.elapsedSec += dt;

    if (!this.openingWaveSpawned && this.elapsedSec >= 0.28) {
      this.openingWaveSpawned = true;
      this.spawnOpeningRing();
    }

    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.frenzyTimer > 0) this.frenzyTimer = Math.max(0, this.frenzyTimer - dt);
    if (this.speedBoostTimer > 0) this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    if (this.shieldCooldown > 0) {
      this.shieldCooldown -= dt;
      if (this.shieldCooldown <= 0) {
        this.shieldCooldown = 0;
        this.shieldReloadFlashTimer = 1.0;
        gameAudio.playShieldReady();
      }
    }
    if (this.shieldReloadFlashTimer > 0) {
      this.shieldReloadFlashTimer = Math.max(0, this.shieldReloadFlashTimer - dt);
    }
    if (this.shieldHitTimer > 0) this.shieldHitTimer = Math.max(0, this.shieldHitTimer - dt);

    // Chronos Time Stasis countdown & shatter burst on expiry!
    if (this.chronosTimer > 0) {
      this.chronosTimer = Math.max(0, this.chronosTimer - dt);
      if (this.chronosTimer <= 0) {
        let shattered = 0;
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (e.chronosMarkedDmg && e.chronosMarkedDmg > 0) {
            const burst = Math.round(e.chronosMarkedDmg * 0.45);
            e.chronosMarkedDmg = 0;
            if (burst > 0) {
              this.damageEnemy(e, burst, true, true);
              if (shattered < 12) {
                this.rings.push({
                  id: this.nextId++,
                  x: e.x,
                  z: e.z,
                  radius: 0.4,
                  maxRadius: 3.4,
                  life: 0.28,
                  maxLife: 0.28,
                  tone: 'player',
                });
                shattered++;
              }
            }
          }
        }
        if (shattered > 0) {
          this.screenShake = Math.max(this.screenShake, 3.8);
          this.distortionPulse = Math.max(this.distortionPulse, 0.8);
          this.showAlert('Temporal Resume · Shatter!', 1.8);
        }
      }
    }

    if (this.alertTimer > 0) {
      this.alertTimer -= dt;
      if (this.alertTimer <= 0) this.alertMessage = null;
    }
    if (this.activeWaveTimer > 0) {
      this.activeWaveTimer -= dt;
      if (this.activeWaveTimer <= 0) this.activeWaveLabel = null;
    }
    if (this.pickupComboTimer > 0) {
      this.pickupComboTimer -= dt;
      if (this.pickupComboTimer <= 0) this.pickupCombo = 0;
    }

    this.inOverclockPylon = false;
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i];
      if (z.kind === 'pylon' && z.variant === 'pylon_overclock') {
        const dx = this.playerX - z.x;
        const dz = this.playerZ - z.z;
        const r = z.radius + 1.2;
        if (dx * dx + dz * dz <= r * r) {
          this.inOverclockPylon = true;
          break;
        }
      }
    }

    if (this.coopLevelUpShield) {
      this.invulnTimer = Math.max(this.invulnTimer, 0.25);
    }

    const isCoopGhost = Boolean(this.config.coop && this.coopStatus === 'ghost');
    if (isCoopGhost) {
      this.coopGhostTimer = Math.max(0, this.coopGhostTimer - dt);
      this.invulnTimer = 0.6;
      this.coopTetherStrength = 0;
      this.coopLinkedCount = 0;

      // Check squad wipe if remote allies exist and ALL connected players are Ghosts
      let hasRemoteConnected = false;
      let anyRemoteStanding = false;
      for (let i = 0; i < this.coopRemotesScratch.length; i++) {
        const r = this.coopRemotesScratch[i];
        if (!r.connected) continue;
        hasRemoteConnected = true;
        if (r.status !== 'ghost') {
          anyRemoteStanding = true;
          break;
        }
      }
      if (hasRemoteConnected && !anyRemoteStanding && this.coopGraceSec <= 0) {
        this.deathPhase = 'freeze';
        this.deathTimer = 0;
        this.deathFlashAlpha = 0;
        this.deathDetonated = false;
        this.invulnTimer = 99;
        this.screenShake = 5.4;
        this.distortionPulse = 0.78;
        this.clearKeys();
        this.endPointer();
        gameAudio.playDeathFreeze();
        return { leveledUp: false, gameOver: false };
      }

      if (this.coopGhostTimer <= 0) {
        this.coopGhostTimer = 0;
        this.coopStatus = this.coopLevelUpShield ? 'shield' : 'alive';
        this.hp = this.maxHp;
        this.invulnTimer = 2.8;
        this.rings.push({
          id: this.nextId++,
          x: this.playerX,
          z: this.playerZ,
          radius: 0.6,
          maxRadius: 6.5,
          life: 0.42,
          maxLife: 0.42,
          tone: 'player',
          showSphere: true,
        });
        this.showAlert('Resynchronisation · 100% PV', 2.0);
        gameAudio.playShieldReady();
      }
    }

    const stats = this.computeStats();
    if (!isCoopGhost && this.hp > 0 && this.hp < this.maxHp && stats.regenPerSec > 0) {
      this.hpRegenAcc += stats.regenPerSec * dt;
      if (this.hpRegenAcc >= 0.25) {
        const heal = Math.floor(this.hpRegenAcc * 4) / 4;
        this.hp = Math.min(this.maxHp, this.hp + heal);
        this.hpRegenAcc -= heal;
      }
    }

    // Spatial grid + O(1) enemyById rebuild
    this.grid.clear();
    this.enemyById.clear();
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      this.grid.insert(e);
      this.enemyById.set(e.id, e);
    }

    this.updateAtmosphericEvents(dt, stats.damageMult);
    this.suppressPlayerInput = this.coopLevelUpShield;
    this.updatePlayerMovement(dt, stats.speedMult * (isCoopGhost ? 1.15 : 1.0));
    this.updateDirectorAndSpawners(dt);
    if (!isCoopGhost && !this.coopLevelUpShield) {
      this.updateWeapons(dt, stats);
      this.updateMirrorClone(dt, stats);
    }
    this.updateProjectiles(dt, stats.areaMult);
    this.updateZones(dt);
    this.updateEnemies(dt);
    const leveledUp = isCoopGhost ? false : this.updateCrystals(dt, stats.damageMult);
    this.updateEffects(dt);
    this.updateCoopSession(dt);

    return {
      leveledUp,
      gameOver: false,
    };
  }

  private updateAtmosphericEvents(dt: number, damageMult: number): void {
    this.atmosphericStormFlash = Math.max(0, this.atmosphericStormFlash - dt * 2.6);

    if (this.atmosphericEventKind) {
      this.atmosphericEventRemaining = Math.max(0, this.atmosphericEventRemaining - dt);
      const elapsedInEvent = this.atmosphericEventDuration - this.atmosphericEventRemaining;
      const fadeIn = Math.min(1, elapsedInEvent / 3.5);
      const fadeOut = Math.min(1, this.atmosphericEventRemaining / 3.5);
      this.atmosphericEventBlend = Math.max(0, Math.min(fadeIn, fadeOut));

      // Arena & shared atmospheric event active pulses
      if (this.atmosphericEventKind === 'prismatic_storm' && this.atmosphericEventBlend > 0.35) {
        this.atmosphericStormBoltTimer -= dt;
        if (this.atmosphericStormBoltTimer <= 0) {
          this.atmosphericStormBoltTimer = 1.65 + this.rng() * 0.85;
          const nearby = this.grid.queryRadius(this.playerX, this.playerZ, 23, this.queryBuf);
          if (nearby.length > 0) {
            const target = nearby[Math.floor(this.rng() * nearby.length)];
            const strikeDmg = (34 + this.level * 2.2) * damageMult;
            this.damageEnemy(target, strikeDmg, false);
            this.atmosphericStormFlash = 0.52;
            if (this.beams.length < 70) {
              this.beams.push({
                id: this.nextId++,
                x1: target.x + (this.rng() - 0.5) * 1.4,
                z1: target.z + (this.rng() - 0.5) * 1.4,
                x2: target.x,
                z2: target.z,
                y1: 16.5,
                y2: Math.max(0.4, target.radius * 0.7),
                width: 0.24,
                life: 0.16,
                maxLife: 0.16,
                kind: 'arc',
              });
            }
            if (this.rings.length < 44) {
              this.rings.push({
                id: this.nextId++,
                x: target.x,
                z: target.z,
                radius: 0.35,
                maxRadius: 2.8,
                life: 0.24,
                maxLife: 0.24,
                tone: 'player',
              });
            }
          }
        }
      } else if (this.atmosphericEventKind === 'pillar_resonance' && this.atmosphericEventBlend > 0.35) {
        this.atmosphericStormBoltTimer -= dt;
        if (this.atmosphericStormBoltTimer <= 0) {
          this.atmosphericStormBoltTimer = 2.3;
          const pulseR = 7.5;
          const nearby = this.grid.queryRadius(this.playerX, this.playerZ, pulseR, this.queryBuf);
          for (let k = 0; k < nearby.length; k++) {
            const en = nearby[k];
            this.damageEnemy(en, (28 + this.level * 2.0) * damageMult, false);
            en.stunTimer = Math.max(en.stunTimer ?? 0, 0.35);
          }
          if (this.rings.length < 44) {
            this.rings.push({
              id: this.nextId++,
              x: this.playerX,
              z: this.playerZ,
              radius: 0.6,
              maxRadius: pulseR,
              life: 0.32,
              maxLife: 0.32,
              tone: 'brass',
            });
          }
        }
      } else if (this.atmosphericEventKind === 'void_tides' && this.atmosphericEventBlend > 0.35) {
        this.atmosphericStormBoltTimer -= dt;
        if (this.atmosphericStormBoltTimer <= 0) {
          this.atmosphericStormBoltTimer = 2.5;
          const tideR = 8.5;
          const nearby = this.grid.queryRadius(this.playerX, this.playerZ, tideR, this.queryBuf);
          for (let k = 0; k < nearby.length; k++) {
            const en = nearby[k];
            en.fractureDebuffTimer = Math.max(en.fractureDebuffTimer ?? 0, 2.0);
            if (!this.isEnemyHeavy(en)) {
              const pdx = this.playerX - en.x;
              const pdz = this.playerZ - en.z;
              const pd = Math.hypot(pdx, pdz) || 1;
              if (pd > 3.2) {
                en.x += (pdx / pd) * 1.4;
                en.z += (pdz / pd) * 1.4;
              }
            }
          }
          if (this.rings.length < 44) {
            this.rings.push({
              id: this.nextId++,
              x: this.playerX,
              z: this.playerZ,
              radius: 0.5,
              maxRadius: tideR,
              life: 0.34,
              maxLife: 0.34,
              tone: 'echo',
            });
          }
        }
      } else if (this.atmosphericEventKind === 'sand_gust' && this.atmosphericEventBlend > 0.35) {
        this.atmosphericStormBoltTimer -= dt;
        if (this.atmosphericStormBoltTimer <= 0) {
          this.atmosphericStormBoltTimer = 2.1;
          const gustR = 6.5;
          const nearby = this.grid.queryRadius(this.playerX, this.playerZ, gustR, this.queryBuf);
          for (let k = 0; k < nearby.length; k++) {
            const en = nearby[k];
            if (!this.isEnemyHeavy(en)) {
              const gdx = en.x - this.playerX;
              const gdz = en.z - this.playerZ;
              const gd = Math.hypot(gdx, gdz) || 1;
              en.x += (gdx / gd) * 1.1;
              en.z += (gdz / gd) * 1.1;
            }
          }
          this.spawnShards(this.playerX, 0.7, this.playerZ, 'dust', 6, 0.9);
        }
      }

      if (this.atmosphericEventRemaining <= 0) {
        this.atmosphericEventKind = null;
        this.atmosphericEventBlend = 0;
        // Schedule next discrete 30s event in 75-115 seconds
        this.nextAtmosphericEventSec = this.elapsedSec + 75 + this.rng() * 40;
      }
      return;
    }

    if (this.elapsedSec >= this.nextAtmosphericEventSec) {
      const exclusiveByArena: Partial<Record<RunConfig['arenaId'], AtmosphericEventKind>> = {
        fog_desert: 'sand_gust',
        columns_zone: 'pillar_resonance',
        abyss: 'abyss_surge',
        colossal_island: 'void_tides',
      };
      const sharedKinds: AtmosphericEventKind[] = ['fog', 'eclipse', 'prismatic_storm'];
      const exclusive = exclusiveByArena[this.config.arenaId];
      let chosen: AtmosphericEventKind;
      if (exclusive && this.lastAtmosphericEventKind !== exclusive && this.rng() < 0.45) {
        chosen = exclusive;
      } else {
        const allKinds = exclusive ? [...sharedKinds, exclusive] : sharedKinds;
        const candidates = this.lastAtmosphericEventKind
          ? allKinds.filter((k) => k !== this.lastAtmosphericEventKind)
          : allKinds;
        chosen = candidates[Math.floor(this.rng() * candidates.length)];
      }
      this.atmosphericEventKind = chosen;
      this.lastAtmosphericEventKind = chosen;
      this.atmosphericEventDuration = 30;
      this.atmosphericEventRemaining = 30;
      this.atmosphericEventBlend = 0;
      this.atmosphericStormBoltTimer = 1.4;
    }
  }

  private takePlayerHit(
    rawDamage: number,
    sourceX?: number,
    sourceZ?: number,
    contactEnemy?: Enemy
  ): void {
    if (
      this.godMode ||
      this.invulnTimer > 0 ||
      this.deathPhase !== 'none' ||
      this.coopLevelUpShield ||
      this.coopStatus === 'ghost'
    ) {
      return;
    }

    // Contact reciprocity: an enemy colliding with the Tesseract takes the full unmitigated raw damage it inflicts
    // (unaffected by the Tesseract's damage reduction).
    if (contactEnemy && contactEnemy.hp > 0 && rawDamage > 0) {
      this.damageEnemy(contactEnemy, rawDamage, false);
    }

    const thornsRank = this.passiveRanks.passive_thorns ?? 0;
    if (thornsRank > 0 && this.shieldCooldown <= 0) {
      const stats = this.computeStats();
      this.shieldCooldown = Math.max(5.5, 15.5 - thornsRank * 2.5);
      this.invulnTimer = 0.55;
      this.shieldHitTimer = 0.55;
      const blastR = 7.6 * stats.areaMult;
      const blastDmg = (72 + thornsRank * 32) * stats.damageMult;
      const hits = this.grid.queryRadius(this.playerX, this.playerZ, blastR, this.splashBuf);
      for (let k = 0; k < hits.length; k++) {
        const en = hits[k];
        this.damageEnemy(en, blastDmg, true);
        if (!this.isEnemyHeavy(en)) {
          const dx = en.x - this.playerX;
          const dz = en.z - this.playerZ;
          const d = Math.hypot(dx, dz) || 1;
          const cRes = constrainToArena(
            this.config.arenaId,
            en.x + (dx / d) * 3.4,
            en.z + (dz / d) * 3.4,
            en.x,
            en.z,
            en.radius * 0.72,
            this.arenaSeed,
            this.arenaConstrainScratch
          );
          en.x = cRes.x;
          en.z = cRes.z;
        }
      }
      this.rings.push({
        id: this.nextId++,
        x: this.playerX,
        z: this.playerZ,
        radius: 0.7,
        maxRadius: blastR,
        life: 0.4,
        maxLife: 0.4,
        tone: 'player',
        showSphere: true,
      });
      this.screenShake = Math.max(this.screenShake, 3.5);
      this.distortionPulse = Math.max(this.distortionPulse, 0.7);
      this.showAlert('Reactive Aegis · Impact Absorbed!', 1.6);
      gameAudio.playShieldBlock();
      return;
    }

    const reactiveRank = this.passiveRanks.passive_reactive_armor ?? 0;
    let actualDamage = rawDamage;
    if (reactiveRank > 0) {
      const reduction = Math.min(0.66, reactiveRank * 0.22);
      actualDamage = Math.max(1, Math.round(rawDamage * (1 - reduction)));

      const stats = this.computeStats();
      const shockR = 5.2 * stats.areaMult;
      const nearby = this.grid.queryRadius(this.playerX, this.playerZ, shockR, this.splashBuf);
      for (let k = 0; k < nearby.length; k++) {
        const en = nearby[k];
        en.stunTimer = Math.max(en.stunTimer ?? 0, 0.8);
        if (!this.isEnemyHeavy(en)) {
          const dx = en.x - this.playerX;
          const dz = en.z - this.playerZ;
          const d = Math.hypot(dx, dz) || 1;
          const cRes = constrainToArena(
            this.config.arenaId,
            en.x + (dx / d) * 2.8,
            en.z + (dz / d) * 2.8,
            en.x,
            en.z,
            en.radius * 0.72,
            this.arenaSeed,
            this.arenaConstrainScratch
          );
          en.x = cRes.x;
          en.z = cRes.z;
        }
      }
      this.rings.push({
        id: this.nextId++,
        x: this.playerX,
        z: this.playerZ,
        radius: 0.5,
        maxRadius: shockR,
        life: 0.22,
        maxLife: 0.22,
        tone: 'player',
      });
    }

    // Anti-one-shot fairness cap: regular enemies cannot strip >26% maxHp in a single touch,
    // and Colossi/Bosses cannot strip >38% maxHp in one hit (prevents unfair instant despawn at 8-12m!).
    const isBossHit = Boolean(contactEnemy?.isBoss);
    const maxAllowedHit = Math.max(
      isBossHit ? 18 : 12,
      Math.round(this.maxHp * (isBossHit ? 0.38 : 0.26))
    );
    actualDamage = Math.min(actualDamage, maxAllowedHit);

    this.hp = Math.max(0, this.hp - actualDamage);
    if (this.hp <= 0 && this.deathPhase === 'none') {
      if (this.config.coop) {
        this.coopStatus = 'ghost';
        this.coopGhostTimer = 30.0;
        this.invulnTimer = 30.5;
        this.coopTetherStrength = 0;
        this.coopLinkedCount = 0;
        this.coopSendAcc = 99;
        this.screenShake = 4.2;
        this.distortionPulse = 0.65;
        this.rings.push({
          id: this.nextId++,
          x: this.playerX,
          z: this.playerZ,
          radius: 0.4,
          maxRadius: 8.5,
          life: 0.36,
          maxLife: 0.36,
          tone: 'player',
          showSphere: true,
        });
        this.spawnShards(this.playerX, 1.1, this.playerZ, 'dust', 12, 1.0);
        this.showAlert('État Fantôme · Respawn 30s', 2.4);
        gameAudio.playDeathFreeze();
        return;
      }

      this.deathPhase = 'freeze';
      this.deathTimer = 0;
      this.deathFlashAlpha = 0;
      this.deathDetonated = false;
      this.invulnTimer = 99;
      this.screenShake = 5.4;
      this.distortionPulse = 0.78;
      // Sharp time-freeze shock ring so the 0 HP freeze reads immediately as dramatic impact
      this.rings.push({
        id: this.nextId++,
        x: this.playerX,
        z: this.playerZ,
        radius: 0.35,
        maxRadius: 9.5,
        life: 0.32,
        maxLife: 0.32,
        tone: 'player',
        showSphere: false,
        fadeOutDuration: 0.25,
        fadeOutTimer: 0.25,
      });
      this.clearKeys();
      this.endPointer();
      gameAudio.playDeathFreeze();
      return;
    }
    this.invulnTimer = 0.52;
    // Soft radial clearance shove on hit so dense crowds can never permanently body-block the player
    const crowdNear = this.grid.queryRadius(this.playerX, this.playerZ, 3.1 * this.playerScale, this.splashBuf);
    for (let k = 0; k < crowdNear.length; k++) {
      const en = crowdNear[k];
      if (en.hp <= 0 || en.isBoss) continue;
      const kdx = en.x - this.playerX;
      const kdz = en.z - this.playerZ;
      const kd = Math.hypot(kdx, kdz) || 1;
      const pushDist = this.isEnemyHeavy(en) ? 0.85 : 1.75;
      const cRes = constrainToArena(
        this.config.arenaId,
        en.x + (kdx / kd) * pushDist,
        en.z + (kdz / kd) * pushDist,
        en.x,
        en.z,
        en.radius * 0.72,
        this.arenaSeed,
        this.arenaConstrainScratch
      );
      en.x = cRes.x;
      en.z = cRes.z;
    }
    this.screenShake = Math.max(this.screenShake, 4.2);
    if (sourceX !== undefined && sourceZ !== undefined) {
      this.distortionPulse = Math.max(this.distortionPulse, 0.35);
    }
    gameAudio.playPlayerDamage();
  }

  private updateMirrorClone(
    dt: number,
    stats: ReturnType<MonolithEngine['computeStats']>
  ): void {
    if (this.cloneTimer <= 0) return;
    this.cloneTimer = Math.max(0, this.cloneTimer - dt);

    // 1. Smooth autonomous roaming ~2x farther away on average (7.5..19m) with gentle turns at 80% player speed
    this.cloneWayTimer -= dt;
    const distToPlayer = Math.hypot(this.cloneX - this.playerX, this.cloneZ - this.playerZ);
    const distToWay = Math.hypot(this.cloneWayX - this.cloneX, this.cloneWayZ - this.cloneZ);
    if (this.cloneWayTimer <= 0 || distToWay < 1.8 || distToPlayer > 23.5) {
      this.cloneWayTimer = 2.6 + this.rng() * 2.4;
      let picked = false;
      const nearEnemy = this.grid.queryNearest(this.playerX, this.playerZ, 24);
      for (let attempt = 0; attempt < 14; attempt++) {
        // Bias subtly toward flanking enemy packs at wider roam radius
        const baseAng =
          nearEnemy && attempt < 4
            ? Math.atan2(nearEnemy.z - this.playerZ, nearEnemy.x - this.playerX) +
              (this.rng() < 0.5 ? 0.85 : -0.85) +
              (this.rng() - 0.5) * 0.75
            : this.rng() * Math.PI * 2;
        const rad = 7.5 + this.rng() * 11.5;
        const wx = this.playerX + Math.cos(baseAng) * rad;
        const wz = this.playerZ + Math.sin(baseAng) * rad;
        if (
          this.config.arenaId === 'colossal_island' &&
          !isOnColossalTerrain(wx, wz, 1.2, this.arenaSeed)
        ) {
          continue;
        }
        if (
          this.config.arenaId === 'columns_zone' &&
          resolveCircleColumns(wx, wz, 1.1, this.arenaSeed).hit
        ) {
          continue;
        }
        this.cloneWayX = wx;
        this.cloneWayZ = wz;
        picked = true;
        break;
      }
      if (!picked) {
        const fallbackAng = this.elapsedSec * 0.55;
        this.cloneWayX = this.playerX + Math.cos(fallbackAng) * 9.0;
        this.cloneWayZ = this.playerZ + Math.sin(fallbackAng) * 9.0;
      }
    }

    const dxW = this.cloneWayX - this.cloneX;
    const dzW = this.cloneWayZ - this.cloneZ;
    const lenW = Math.hypot(dxW, dzW) || 1;
    // Moves at 80% of player's actual speed (8.6 * stats.speedMult * 0.8) with gentle steering inertia
    const roamSpeed = 8.6 * stats.speedMult * 0.8;
    const desiredVx = (dxW / lenW) * roamSpeed;
    const desiredVz = (dzW / lenW) * roamSpeed;
    const turnBlend = 1 - Math.exp(-2.3 * dt);
    this.cloneVx += (desiredVx - this.cloneVx) * turnBlend;
    this.cloneVz += (desiredVz - this.cloneVz) * turnBlend;
    const curSpd = Math.hypot(this.cloneVx, this.cloneVz);
    if (curSpd > roamSpeed) {
      this.cloneVx = (this.cloneVx / curSpd) * roamSpeed;
      this.cloneVz = (this.cloneVz / curSpd) * roamSpeed;
    }

    const prevX = this.cloneX;
    const prevZ = this.cloneZ;
    const candX = this.cloneX + this.cloneVx * dt;
    const candZ = this.cloneZ + this.cloneVz * dt;
    const constrained = constrainToArena(
      this.config.arenaId,
      candX,
      candZ,
      prevX,
      prevZ,
      0.86 * this.playerScale,
      this.arenaSeed,
      this.arenaConstrainScratch
    );
    this.cloneX = constrained.x;
    this.cloneZ = constrained.z;
    if (Math.hypot(this.cloneX - prevX, this.cloneZ - prevZ) > 0.01) {
      const targetHeading = Math.atan2(this.cloneZ - prevZ, this.cloneX - prevX);
      let diff = targetHeading - this.cloneHeading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.cloneHeading += diff * Math.min(1, dt * 4.5);
    }

    // 2. Mirror player's Orbit Satellites at 50% power if equipped
    const orbitRank = this.weaponRanks.orbit ?? 0;
    if (orbitRank > 0) {
      for (const [k, v] of this.cloneOrbitHitCooldowns) {
        if (v - dt <= 0) this.cloneOrbitHitCooldowns.delete(k);
        else this.cloneOrbitHitCooldowns.set(k, v - dt);
      }
      const orbitVar = this.weaponUltimates.orbit;
      const isAwakened = orbitRank >= WEAPON_DEFS.orbit.maxRank;
      const effOrbitRank = getNormalizedWeaponRank('orbit', orbitRank);
      const orbArea = Math.min(1.45, 1 + (stats.areaMult - 1) * 0.35);
      const cloneSatDmg =
        (16 + effOrbitRank * 7.5 + (isAwakened ? 13 : 0)) *
        stats.damageMult *
        1.8 *
        0.5 *
        (orbitVar === 'orbit_ram' ? 1.8 : orbitVar === 'orbit_halo' ? 1.35 : 1.0);
      const satCount =
        orbitVar === 'orbit_fortress' || orbitVar === 'orbit_halo'
          ? 4
          : orbitVar === 'orbit_ram' || orbitVar === 'orbit_magnet'
            ? 3
            : Math.max(2, Math.ceil(effOrbitRank * 0.7));
      const satRadius = (3.1 + effOrbitRank * 0.24) * orbArea;
      const hitRadius = (isAwakened ? 1.29 : 1.09) * Math.min(1.6, stats.areaMult);
      const satScale = orbitVar === 'orbit_ram' ? 1.22 : isAwakened ? 1.0 : 0.82;

      for (let i = 0; i < satCount; i++) {
        const ang = -this.orbitAngle * 1.08 + (i / satCount) * Math.PI * 2;
        const sx = this.cloneX + Math.cos(ang) * satRadius;
        const sz = this.cloneZ + Math.sin(ang) * satRadius;
        this.orbitVisuals.push({
          x: sx,
          z: sz,
          angle: ang,
          scale: satScale,
          ringIndex: 2,
        });
        const hits = this.grid.queryRadius(sx, sz, hitRadius + 1.2, this.queryBuf);
        for (let k = 0; k < hits.length; k++) {
          const e = hits[k];
          if (this.cloneOrbitHitCooldowns.has(e.id)) continue;
          const dx = e.x - sx;
          const dz = e.z - sz;
          if (dx * dx + dz * dz <= (hitRadius + e.radius) * (hitRadius + e.radius)) {
            this.cloneOrbitHitCooldowns.set(e.id, 0.28);
            this.damageEnemy(e, cloneSatDmg, false);
          }
        }
      }
    }

    // 3. Mirror ALL player's cooldown-driven equipped weapons & ultimates at 50% power!
    const cloneOrigin = {
      x: this.cloneX,
      z: this.cloneZ,
      heading: this.cloneHeading,
      damageScale: 0.5,
      isClone: true,
    };
    for (const id of WEAPON_ORDER) {
      if (id === 'orbit' || id === 'pendulum' || id === 'minkowski') continue;
      const rank = this.weaponRanks[id] ?? 0;
      if (rank <= 0) continue;

      const cd = (this.cloneWeaponCooldowns[id] ?? 0.2) - dt * stats.reloadMult;
      if (cd > 0) {
        this.cloneWeaponCooldowns[id] = cd;
        continue;
      }

      const nextCd = this.fireWeaponById(id, stats, false, cloneOrigin);
      this.cloneWeaponCooldowns[id] = typeof nextCd === 'number' ? nextCd : 0.6;
    }
  }

  private updatePlayerMovement(dt: number, speedMult: number): void {
    let ix = 0;
    let iy = 0;
    if (!this.suppressPlayerInput) {
      if (this.keys.has('a') || this.keys.has('q') || this.keys.has('arrowleft')) ix -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) ix += 1;
      if (this.keys.has('w') || this.keys.has('z') || this.keys.has('arrowup')) iy -= 1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) iy += 1;

      if (this.pointerActive) {
        const dx = this.pointerCurX - this.pointerOriginX;
        const dy = this.pointerCurY - this.pointerOriginY;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          const mag = Math.min(1, dist / 46);
          ix = (dx / dist) * mag;
          iy = (dy / dist) * mag;
        }
      }
    }

    const len = Math.hypot(ix, iy);
    this.hasActiveMoveInput = len > 0.08;
    if (!this.suppressPlayerInput && (this.hasActiveMoveInput || Math.hypot(this.playerVx, this.playerVz) > 0.25)) {
      this.hasPlayerMoved = true;
    }
    if (len > 1) {
      ix /= len;
      iy /= len;
    }

    // Compensate isometric vertical foreshortening (camera elevation ~32.6°) so up/down feels identical to left/right
    const ISO_VERTICAL_COMP = 1.26;
    const iyComp = iy * ISO_VERTICAL_COMP;
    const S = 0.70710678;
    const worldDirX = (ix + iyComp) * S;
    const worldDirZ = (-ix + iyComp) * S;

    const maxSpeed = 10.5 * speedMult;
    const targetVx = worldDirX * maxSpeed;
    const targetVz = worldDirZ * maxSpeed;
    const blend = 1 - Math.exp(-16 * dt);

    const prevX = this.playerX;
    const prevZ = this.playerZ;
    this.playerVx += (targetVx - this.playerVx) * blend;
    this.playerVz += (targetVz - this.playerVz) * blend;
    const candX = this.playerX + this.playerVx * dt;
    const candZ = this.playerZ + this.playerVz * dt;

    const constrained = constrainToArena(
      this.config.arenaId,
      candX,
      candZ,
      prevX,
      prevZ,
      0.88 * this.playerScale,
      this.arenaSeed,
      this.arenaConstrainScratch
    );
    this.playerX = constrained.x;
    this.playerZ = constrained.z;

    const spdSq = this.playerVx * this.playerVx + this.playerVz * this.playerVz;
    if (spdSq > 0.45 * 0.45) {
      this.playerHeading = Math.atan2(this.playerVz, this.playerVx);
    }
  }

  private updateDirectorAndSpawners(dt: number): void {
    const dim = this.config.dimension;
    const maxCap = dim.regime === 'swarm' ? 300 : dim.regime === 'elite' ? 140 : MAX_ACTIVE_ENEMIES;

    // 1. Sequenced 28-32s Wave Blocks for Prime (5-10 min) & Endgame (10-15 min) curve
    //    0:00-0:28: Pure triangles | 0:28-1:00: Octahedrons | 1:00-1:40: Heavy cubes
    //    1:40+: Rotating 30s blocks evolving quickly toward mid/late archetypes
    const t = this.elapsedSec;
    const segIdx =
      t < 28 ? 0 : t < 60 ? 1 : t < 100 ? 2 : 3 + Math.floor((t - 100) / 30);
    if (segIdx !== this.waveSegmentIndex) {
      this.waveSegmentIndex = segIdx;
      if (segIdx === 0) {
        this.activeSegmentKinds = ['tetra_dart'];
        this.salvoKind = 'tetra_dart';
      } else if (segIdx === 1) {
        this.activeSegmentKinds = ['octa_drone', 'tetra_dart'];
        this.salvoKind = 'octa_drone';
      } else if (segIdx === 2) {
        this.activeSegmentKinds = ['cube_heavy', 'octa_drone', 'tetra_dart'];
        this.salvoKind = 'cube_heavy';
      } else {
        // 30s combined blocks evolving cleanly into Prime (5-10m) and Endgame (10-15m)
        const earlyBlocks: EnemyKind[][] = [
          ['octa_drone', 'torus_weaver', 'cube_heavy'],
          ['tetra_dart', 'prism_turret', 'octa_drone'],
          ['cube_heavy', 'orb_caster', 'torus_weaver'],
        ];
        const midBlocks: EnemyKind[][] = [
          ['prism_turret', 'spike_star', 'cube_heavy'],
          ['torus_weaver', 'dodeca_guard', 'octa_drone'],
          ['orb_caster', 'chrono_sentinel', 'tetra_dart'],
          ['cube_heavy', 'prism_turret', 'torus_weaver'],
        ];
        const lateBlocks: EnemyKind[][] = [
          ['chrono_sentinel', 'torus_weaver', 'spike_star'],
          ['obelisk_colossus', 'prism_turret', 'dodeca_guard'],
          ['spike_star', 'orb_caster', 'obelisk_colossus'],
          ['prism_turret', 'chrono_sentinel', 'cube_heavy'],
        ];
        const pool =
          t < 190 ? earlyBlocks : t < 420 ? midBlocks : lateBlocks;
        const baseChosen = pool[(segIdx - 3) % pool.length];
        const arenaPool = getSpawnArenaDef(this.config.arenaId).enemyPool;
        const arenaPickA = arenaPool[segIdx % arenaPool.length];
        const arenaPickB = arenaPool[(segIdx + 1) % arenaPool.length];
        const chosen = Array.from(
          new Set<EnemyKind>([baseChosen[0], arenaPickA, baseChosen[1], arenaPickB])
        );
        this.activeSegmentKinds = chosen;
        this.salvoKind = arenaPickA ?? chosen[0];
      }
    }

    // 2. Measure visible enemies & rolling kill rate
    this.recentKillAcc *= Math.exp(-dt / 2.5);
    const killRate = this.recentKillAcc / 2.5;
    let visibleEnemies = 0;
    const visSq = 44 * 44;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const dx = e.x - this.playerX;
      const dz = e.z - this.playerZ;
      if (dx * dx + dz * dz <= visSq) visibleEnemies++;
    }

    // Calibrated visible target: crisp, engaging waves early (never claustrophobic) ramping cleanly to 8-12m Prime
    const earlyVisibleCap =
      t < 45
        ? dim.regime === 'swarm'
          ? 16
          : dim.regime === 'elite'
            ? 10
            : 13
        : t < 110
          ? dim.regime === 'swarm'
            ? 24
            : dim.regime === 'elite'
              ? 15
              : 19
          : t < 240
            ? dim.regime === 'swarm'
              ? 32
              : dim.regime === 'elite'
                ? 20
                : 25
            : (dim.regime === 'swarm' ? 36 : dim.regime === 'elite' ? 24 : 30) +
              Math.min(54, (t - 240) * 0.085);

    const baseTargetVisible = earlyVisibleCap;

    let desiredDirector = 1.0;
    if (visibleEnemies < baseTargetVisible * 0.78) {
      desiredDirector += ((baseTargetVisible - visibleEnemies) / Math.max(1, baseTargetVisible)) * 1.25;
    } else if (visibleEnemies > baseTargetVisible * 1.12) {
      desiredDirector *= t < 210 ? 0.42 : 0.62;
    }
    if (killRate > 3.8 && t >= 75) {
      desiredDirector += Math.min(1.2, (killRate - 3.8) * 0.18);
    }
    if (t < 180 && this.hp < this.maxHp * 0.4 && visibleEnemies > baseTargetVisible * 0.85) {
      desiredDirector = Math.min(desiredDirector, 0.45);
    }
    const maxDirCap = t < 60 ? 1.55 : t < 160 ? 1.9 : t < 300 ? 2.65 : 3.7;
    desiredDirector = Math.max(0.38, Math.min(maxDirCap, desiredDirector));
    this.directorIntensity += (desiredDirector - this.directorIntensity) * (1 - Math.exp(-dt * 2.0));

    // Smooth time-scaled simultaneous enemy cap: 14-20 early -> 20-46 (0:45-2:30) -> 46-130 (2:30-6m) -> 130-220 (6-10m) -> 220-300 (10m+)
    const guidedEarly = this.firstRunGuided && t < 16;
    const earlySoftCap = guidedEarly
      ? Math.round(4 + (t / 16) * 10)
      : t < 45
        ? Math.round(14 + (t / 45) * 6)
        : t < 150
          ? Math.round(20 + ((t - 45) / 105) * 26)
          : t < 360
            ? Math.round(46 + ((t - 150) / 210) * 84)
            : t < 600
              ? Math.round(130 + ((t - 360) / 240) * 90)
              : Math.min(300, Math.round(220 + ((t - 600) / 180) * 80));
    const coopCount = this.getCoopActivePlayerCount();
    const coopCapBoost = coopCount > 1 ? Math.min(1.6, 1 + 0.085 * (coopCount - 1)) : 1.0;
    const effectiveCap = Math.min(
      Math.round(maxCap * coopCapBoost),
      Math.round(earlySoftCap * coopCapBoost)
    );

    // Rotate active salvo within the current 30s segment's 2-3 archetypes
    this.salvoSwitchTimer -= dt;
    if (this.salvoSwitchTimer <= 0) {
      this.salvoSwitchTimer = 11 + this.rng() * 5;
      this.salvoKind = this.pickPhaseShape();
    }

    // 3. Endless Boss Milestones every 85s (capped at 3 simultaneous Colossi)
    if (this.elapsedSec >= this.nextBossSec) {
      let currentActiveBosses = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        if (this.enemies[i].isBoss && !this.enemies[i].isDecoy) currentActiveBosses++;
      }
      if (currentActiveBosses >= 3) {
        this.nextBossSec = this.elapsedSec + 20;
      } else {
        this.nextBossSec += BOSS_INTERVAL_SEC;
        const bossKind = this.pickArenaBossKind();
        this.bossesSpawned++;
        const pos = this.pickOffscreenPosition(5.0, 10.5);
        this.spawnEnemyAt(bossKind, pos.x, pos.z, true, true);
        this.showAlert(`${this.getBossDisplayName(bossKind)} Approaching`, 3.2);
        this.distortionPulse = Math.max(this.distortionPulse, 0.95);
        gameAudio.playBossSpawn();
      }
    }

    // 3b. Adaptive Endgame Director (starts transitioning at 8m Prime -> full Pac-Man 256 Overflow at 12m+)
    if (t >= 480) {
      this.updateAdaptiveEndgameDirector(dt, maxCap);
    }
    if (t >= OVERFLOW_START_SEC && !this.overflowAlertShown) {
      this.overflowAlertShown = true;
      this.distortionPulse = Math.max(this.distortionPulse, 0.9);
      this.showAlert('ERR::0xFF · SECTEUR 256 // DÉBORDEMENT PROCÉDURAL', 4.2);
    }

    let activeRealBosses = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].isBoss && !this.enemies[i].isDecoy) activeRealBosses++;
    }
    const bossSpawnThrottle = activeRealBosses > 0 ? 0.5 : 1.0;

    // 4. Special Colored Waves (+4% cumulative trigger speed per minute, capped at 15 min)
    if (t >= 28) {
      const waveRateMult = 1 + Math.min(15, t / 60) * 0.04;
      this.hordeWaveTimer -=
        dt * (0.88 + Math.max(0, this.directorIntensity - 1) * 0.32) * waveRateMult * bossSpawnThrottle;
      if (this.hordeWaveTimer <= 0 && this.enemies.length < effectiveCap + 6 && visibleEnemies < baseTargetVisible * 1.45) {
        this.hordeWaveTimer =
          dim.regime === 'swarm'
            ? Math.max(14, 22 - t * 0.01)
            : Math.max(17, 27 - t * 0.01);
        // Prevent a Charging Rush Horde from stacking simultaneously on top of a Special Wave
        this.traversalSquadTimer = Math.max(this.traversalSquadTimer, 9.0);

        const wave = SPECIAL_WAVES[Math.floor(this.rng() * SPECIAL_WAVES.length)];
        const uniformKind: EnemyKind =
          t < 115
            ? this.activeSegmentKinds[Math.floor(this.rng() * this.activeSegmentKinds.length)]
            : wave.kinds[Math.floor(this.rng() * wave.kinds.length)];
        const rawCount =
          dim.regime === 'swarm'
            ? Math.min(26, 10 + Math.floor(t / 70) * 2)
            : dim.regime === 'elite'
              ? 5 + Math.min(6, Math.floor(t / 120))
              : Math.min(18, 8 + Math.floor(t / 75) * 2);
        const count = Math.max(5, Math.min(rawCount, Math.max(5, effectiveCap + 8 - this.enemies.length)));

        // Spawn across 2 opposed arcs leaving two generous ~52-degree navigable escape corridors
        const baseArcAngle = this.rng() * Math.PI * 2;
        const arcSpan = Math.PI * 0.68;
        const halfCount = Math.ceil(count / 2);

        for (let i = 0; i < count; i++) {
          const isSecondArc = i >= halfCount;
          const idxInArc = isSecondArc ? i - halfCount : i;
          const arcLen = isSecondArc ? Math.max(1, count - halfCount) : Math.max(1, halfCount);
          const u = arcLen > 1 ? idxInArc / (arcLen - 1) : 0.5;
          const ang = baseArcAngle + (isSecondArc ? Math.PI : 0) + (u - 0.5) * arcSpan;
          const r = this.getOffscreenEdgeDist(ang) + 5.0 + this.rng() * 8.0;
          let wx = this.playerX + Math.cos(ang) * r;
          let wz = this.playerZ + Math.sin(ang) * r;
          if (
            (this.config.arenaId === 'colossal_island' && !isOnColossalTerrain(wx, wz, 1.35, this.arenaSeed)) ||
            (this.config.arenaId === 'columns_zone' && resolveCircleColumns(wx, wz, 1.4, this.arenaSeed).hit)
          ) {
            const valid = this.pickOffscreenPosition(5.0, 12.0);
            wx = valid.x;
            wz = valid.z;
          }
          const waveElite = dim.regime === 'elite' && t >= 65 && i % 4 === 0;
          this.spawnEnemyAt(uniformKind, wx, wz, waveElite, false, {
            waveTintHex: wave.tintHex,
            waveHpMult: wave.hpMult,
            waveSpeedMult: wave.speedMult,
          });
        }
        this.activeWaveLabel = wave.label;
        this.activeWaveTimer = 6.0;
        this.showAlert(`Special Wave · ${wave.label}`, 2.2);
      }
    }

    // 5. Charging Rush Hordes (starts at 40s, staggered away from Special Waves & capped gently early)
    if (t >= 40) {
      this.traversalSquadTimer -= dt * bossSpawnThrottle;
      if (this.traversalSquadTimer <= 0 && this.enemies.length < effectiveCap + 4 && visibleEnemies < baseTargetVisible * 1.4) {
        this.traversalSquadTimer = Math.max(16, 24 - t * 0.01) + this.rng() * 6;
        this.hordeWaveTimer = Math.max(this.hordeWaveTimer, 8.0);
        const baseSquad = t < 140 ? 6 + Math.floor(this.rng() * 4) : 11 + Math.floor(this.rng() * 7);
        const squadCount = Math.max(4, Math.min(baseSquad, Math.max(4, effectiveCap + 6 - this.enemies.length)));
        const squadKind: EnemyKind =
          t >= 145 && this.rng() < 0.35 ? 'spike_star' : 'tetra_dart';
        const ang = this.rng() * Math.PI * 2;
        const spawnR = this.getOffscreenEdgeDist(ang) + 6.5 + this.rng() * 4.5;
        const baseX = this.playerX + Math.cos(ang) * spawnR;
        const baseZ = this.playerZ + Math.sin(ang) * spawnR;
        const targetX = this.playerX + (this.rng() - 0.5) * 1.8;
        const targetZ = this.playerZ + (this.rng() - 0.5) * 1.8;
        const baseSpeed =
          (squadKind === 'spike_star' ? 6.8 : 8.2) * 1.25 * this.config.dimension.enemySpeedMult;

        const dirX = -Math.cos(ang);
        const dirZ = -Math.sin(ang);
        const perpX = -dirZ;
        const perpZ = dirX;

        for (let s = 0; s < squadCount; s++) {
          const jitterAng = this.rng() * Math.PI * 2;
          const jitterR = Math.pow(this.rng(), 0.65) * 6.5;
          const depthJitter = (this.rng() - 0.5) * 8.0;
          const sideJitter = (this.rng() - 0.5) * 4.4;
          let sx =
            baseX +
            Math.cos(jitterAng) * jitterR +
            perpX * sideJitter -
            dirX * Math.max(-1.5, depthJitter);
          let sz =
            baseZ +
            Math.sin(jitterAng) * jitterR +
            perpZ * sideJitter -
            dirZ * Math.max(-1.5, depthJitter);

          if (
            this.config.arenaId === 'colossal_island' &&
            !isOnColossalTerrain(sx, sz, 1.3, this.arenaSeed)
          ) {
            const valid = this.pickOffscreenPosition(5.0, 11.5);
            sx = valid.x;
            sz = valid.z;
          }

          const toTx = targetX - sx;
          const toTz = targetZ - sz;
          const toLen = Math.hypot(toTx, toTz) || 1;
          const indivSpeed = baseSpeed * (0.9 + this.rng() * 0.2);

          this.spawnEnemyAt(squadKind, sx, sz, false, false, {
            isChargingSquad: this.config.arenaId !== 'colossal_island',
            chargeVx: (toTx / toLen) * indivSpeed,
            chargeVz: (toTz / toLen) * indivSpeed,
          });
        }
      }
    }

    // 6. Continuous Wave-Sequenced Spawning calibrated for smooth 1:40-4:00 pacing -> 4-8m max level -> 8-12m Prime
    const earlyRamp =
      t < 28
        ? 0.72 + (t / 28) * 0.14
        : t < 90
          ? 0.86 + ((t - 28) / 62) * 0.14
          : 1.0;
    const coopDiffMult = this.getCoopDifficultyMult();
    const baseRate = guidedEarly
      ? 0.42 + (t / 16) * 0.65
      : (1.75 + Math.min(14.5, t * 0.021)) * earlyRamp;
    const ratePerSec =
      (guidedEarly
        ? baseRate
        : baseRate * dim.spawnMult * this.merit.enemySpawnMult * this.directorIntensity * coopDiffMult) *
      bossSpawnThrottle;
    const effectiveEliteChance = guidedEarly
      ? 0
      : Math.min(
          0.92,
          (dim.eliteChance + this.merit.eliteChanceBonus) *
            (t < 40 ? 0.15 : t < 110 ? 0.38 : t < 180 ? 0.68 : 1.0) *
            (coopDiffMult > 1 ? Math.pow(coopDiffMult, 0.55) : 1)
        );
    this.spawnAccumulator += ratePerSec * dt;

    while (this.spawnAccumulator >= 1 && this.enemies.length < effectiveCap) {
      this.spawnAccumulator -= 1;
      const pos = this.pickOffscreenPosition(4.0, 10.5);
      const kind = guidedEarly ? 'tetra_dart' : this.pickEnemyKind();
      const eliteRoll = guidedEarly
        ? false
        : t > 35 || (dim.regime === 'elite' && t > 18)
          ? this.rng() < effectiveEliteChance
          : false;
      this.spawnEnemyAt(kind, pos.x, pos.z, eliteRoll, false);
    }
  }

  private updateAdaptiveEndgameDirector(dt: number, maxCap: number): void {
    const t = this.elapsedSec;
    const profile = this.profilePlayerBuild();

    // 1) Subtle background infiltration: procedural Chimeras (rarer & smaller packs before 12m Overflow)
    const overflowLvl = this.getOverflowIntensity();
    this.chimeraSoloTimer -= dt;
    if (this.chimeraSoloTimer <= 0 && this.enemies.length < maxCap - 6) {
      this.chimeraSoloTimer =
        overflowLvl > 0
          ? Math.max(5.5, 11.5 - overflowLvl * 4.5) + this.rng() * 3.0
          : Math.max(14.0, 24.0 - (t - 480) * 0.015) + this.rng() * 5.0;
      const count = overflowLvl > 0.3 ? (this.rng() < 0.55 ? 3 : 2) : this.rng() < 0.35 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const pos = this.pickOffscreenPosition(4.5, 10.5);
        this.spawnProceduralChimera(pos.x, pos.z, profile, false, overflowLvl > 0 && this.rng() < 0.72);
      }
    }

    // 2) Major Adaptive Gambits every ~26-42s during 9-15+ min endgame
    this.adaptiveGambitTimer -= dt;
    if (this.adaptiveGambitTimer > 0) return;

    const baseInterval = Math.max(24, 40 - (t - 540) * 0.018);
    this.adaptiveGambitTimer = baseInterval + this.rng() * 8;
    this.adaptiveGambitCount++;

    let activeBossCount = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].isBoss && !this.enemies[i].isDecoy) activeBossCount++;
    }

    type GambitId = 'encirclement_pincer' | 'mega_swarm' | 'multi_boss' | 'chimera_pack';
    const weights: Array<{ id: GambitId; w: number }> = [
      {
        id: 'encirclement_pincer',
        w: 1.0 + (profile.rangedScore >= profile.meleeScore ? 1.1 : 0) + (profile.mobilityScore >= 4 ? 0.9 : 0),
      },
      {
        id: 'mega_swarm',
        w: 1.0 + (profile.aoeScore < 6 ? 1.2 : 0.4) + (profile.rangedScore > 6 ? 0.6 : 0),
      },
      {
        id: 'chimera_pack',
        w: 0.95 + Math.min(0.85, (t - 540) / 360),
      },
    ];

    // Multi-boss Convergence unlocks at 10+ min when fewer than 2 Colossi are active
    if (t >= 600 && activeBossCount < 2) {
      weights.push({
        id: 'multi_boss',
        w: 0.9 + (profile.sustainScore >= 5 ? 1.25 : 0.35) + (activeBossCount === 0 ? 0.5 : 0),
      });
    }

    const eligible = weights.filter((g) => g.id !== this.lastAdaptiveGambit);
    const totalW = eligible.reduce((acc, g) => acc + g.w, 0);
    let roll = this.rng() * totalW;
    let chosen: GambitId = eligible[0].id;
    for (let i = 0; i < eligible.length; i++) {
      roll -= eligible[i].w;
      if (roll <= 0) {
        chosen = eligible[i].id;
        break;
      }
    }
    this.lastAdaptiveGambit = chosen;

    if (chosen === 'chimera_pack') {
      const packSize = Math.min(4, 2 + Math.floor((t - 540) / 240));
      const baseAng = this.rng() * Math.PI * 2;
      for (let i = 0; i < packSize; i++) {
        if (this.enemies.length >= maxCap + 8) break;
        const ang = baseAng + (i / packSize) * Math.PI * 2 + (this.rng() - 0.5) * 0.35;
        const r = this.getOffscreenEdgeDist(ang) + 4.5 + this.rng() * 5.0;
        let cx = this.playerX + Math.cos(ang) * r;
        let cz = this.playerZ + Math.sin(ang) * r;
        if (
          (this.config.arenaId === 'colossal_island' && !isOnColossalTerrain(cx, cz, 1.4, this.arenaSeed)) ||
          (this.config.arenaId === 'columns_zone' && resolveCircleColumns(cx, cz, 1.4, this.arenaSeed).hit)
        ) {
          const valid = this.pickOffscreenPosition(4.5, 10.5);
          cx = valid.x;
          cz = valid.z;
        }
        this.spawnProceduralChimera(cx, cz, profile);
      }
      return;
    }

    if (chosen === 'multi_boss') {
      const wantTriple = t >= 840 && activeBossCount === 0 && this.rng() < 0.38;
      const spawnCount = wantTriple ? 3 : Math.min(2, 3 - activeBossCount);
      const hpScale = spawnCount >= 3 ? 0.68 : 0.78;
      const spawnedKinds: BossKind[] = [];
      const baseAng = this.rng() * Math.PI * 2;
      for (let b = 0; b < spawnCount; b++) {
        const bKind = this.pickArenaBossKind(spawnedKinds);
        spawnedKinds.push(bKind);
        this.bossesSpawned++;
        const ang = baseAng + (b / spawnCount) * Math.PI * 2;
        const dist = this.getOffscreenEdgeDist(ang) + 5.5 + this.rng() * 4.0;
        let bx = this.playerX + Math.cos(ang) * dist;
        let bz = this.playerZ + Math.sin(ang) * dist;
        if (
          (this.config.arenaId === 'colossal_island' && !isOnColossalTerrain(bx, bz, 2.4, this.arenaSeed)) ||
          (this.config.arenaId === 'columns_zone' && resolveCircleColumns(bx, bz, 2.4, this.arenaSeed).hit)
        ) {
          const valid = this.pickOffscreenPosition(5.5, 11.0);
          bx = valid.x;
          bz = valid.z;
        }
        this.spawnEnemyAt(bKind, bx, bz, true, true, { waveHpMult: hpScale });
      }
      this.showAlert(
        spawnCount >= 3 ? 'Tri-Colossus Convergence' : 'Twin Colossi Converging',
        3.2
      );
      this.distortionPulse = Math.max(this.distortionPulse, 0.95);
      gameAudio.playBossSpawn();
      return;
    }

    if (chosen === 'encirclement_pincer') {
      // Coordinated perimeter encirclement + twin flanking interceptors
      const ringCount = Math.min(20, 12 + Math.floor((t - 540) / 140) * 2);
      const ringKind: EnemyKind = profile.rangedScore > profile.meleeScore ? 'spike_star' : 'torus_weaver';
      for (let i = 0; i < ringCount; i++) {
        if (this.enemies.length >= maxCap + 6) break;
        const ang = (i / ringCount) * Math.PI * 2;
        const dist = this.getOffscreenEdgeDist(ang) + 4.0 + this.rng() * 3.5;
        let sx = this.playerX + Math.cos(ang) * dist;
        let sz = this.playerZ + Math.sin(ang) * dist;
        if (
          (this.config.arenaId === 'colossal_island' && !isOnColossalTerrain(sx, sz, 1.3, this.arenaSeed)) ||
          (this.config.arenaId === 'columns_zone' && resolveCircleColumns(sx, sz, 1.3, this.arenaSeed).hit)
        ) {
          const valid = this.pickOffscreenPosition(4.0, 9.5);
          sx = valid.x;
          sz = valid.z;
        }
        this.spawnEnemyAt(ringKind, sx, sz, i % 5 === 0, false, {
          waveSpeedMult: 1.15,
          waveHpMult: 0.95,
        });
      }
      for (let c = 0; c < 2; c++) {
        const pos = this.pickOffscreenPosition(4.5, 9.5);
        this.spawnProceduralChimera(pos.x, pos.z, profile);
      }
      return;
    }

    // chosen === 'mega_swarm': dense crescent rush + heavy vanguard + silent Chimeras
    const swarmCount = Math.min(34, 22 + Math.floor((t - 540) / 120) * 3);
    const arcCenter = this.rng() * Math.PI * 2;
    for (let i = 0; i < swarmCount; i++) {
      if (this.enemies.length >= maxCap + 12) break;
      const spread = ((i / Math.max(1, swarmCount - 1)) - 0.5) * Math.PI * 1.35;
      const ang = arcCenter + spread;
      const dist = this.getOffscreenEdgeDist(ang) + 4.2 + (i % 3) * 2.2;
      let sx = this.playerX + Math.cos(ang) * dist;
      let sz = this.playerZ + Math.sin(ang) * dist;
      if (
        (this.config.arenaId === 'colossal_island' && !isOnColossalTerrain(sx, sz, 1.3, this.arenaSeed)) ||
        (this.config.arenaId === 'columns_zone' && resolveCircleColumns(sx, sz, 1.3, this.arenaSeed).hit)
      ) {
        const valid = this.pickOffscreenPosition(4.2, 10.5);
        sx = valid.x;
        sz = valid.z;
      }
      const isVanguard = i % 7 === 0;
      const kind: EnemyKind = isVanguard
        ? 'dodeca_guard'
        : i % 3 === 0
          ? 'octa_drone'
          : 'tetra_dart';
      this.spawnEnemyAt(kind, sx, sz, isVanguard, false, {
        waveSpeedMult: isVanguard ? 1.05 : 1.18,
        waveHpMult: isVanguard ? 1.2 : 0.85,
      });
    }
    for (let c = 0; c < 2; c++) {
      const pos = this.pickOffscreenPosition(5.0, 10.5);
      this.spawnProceduralChimera(pos.x, pos.z, profile);
    }
  }

  private pickPhaseShape(): EnemyKind {
    const t = this.elapsedSec;
    const r = this.rng();
    // 0:00 - 0:28: Pure triangles
    if (t < 28) {
      return 'tetra_dart';
    }
    // 0:28 - 1:00: Transition triangles -> octahedrons
    if (t < 60) {
      const octaShare = 0.45 + ((t - 28) / 32) * 0.35;
      return r < octaShare ? 'octa_drone' : 'tetra_dart';
    }
    // 1:00 - 1:40: Introduction of heavy cubes
    if (t < 100) {
      if (r < 0.38) return 'cube_heavy';
      if (r < 0.74) return 'octa_drone';
      return 'tetra_dart';
    }
    // 1:40+: Pick from the current 30s wave segment's curated archetypes
    const kinds = this.activeSegmentKinds;
    if (kinds.length > 0) {
      return kinds[Math.floor(r * kinds.length)];
    }
    return 'octa_drone';
  }

  private pickEnemyKind(): EnemyKind {
    if (this.elapsedSec < 28) return 'tetra_dart';
    if (this.rng() < 0.65 && this.activeSegmentKinds.includes(this.salvoKind)) {
      return this.salvoKind;
    }
    return this.pickPhaseShape();
  }

  private isEnemyHeavy(e: Enemy): boolean {
    return (
      e.isBoss ||
      isBossKind(e.kind) ||
      e.modifier === 'big' ||
      e.modifier === 'nemesis' ||
      e.radius >= 2.0 ||
      e.kind === 'obelisk_colossus'
    );
  }

  private rollEnemyModifier(isBoss: boolean, forced?: EnemyModifierId): EnemyModifierId | undefined {
    if (forced) return forced;
    const r = this.rng();
    const earlyWindow = this.elapsedSec < 180;
    if (isBoss) {
      // Rarer boss mutations (~14% total instead of 30%) so regular bosses stay clean & readable
      if (r < 0.008) return 'nemesis';
      if (r < 0.022) return 'siphon';
      if (r < (earlyWindow ? 0.03 : 0.045)) return 'glitch';
      if (r < 0.07) return 'big';
      if (r < 0.095) return 'phase';
      if (r < 0.12) return 'aegis';
      if (r < 0.145) return 'volatile';
      return undefined;
    }
    // Grace period in the first 60s + ~60% rarer mutations overall so they feel special and appear in small numbers
    if (this.elapsedSec < 60) return undefined;

    if (this.elapsedSec >= 180 && r < 0.00045) return 'nemesis';
    if (this.elapsedSec >= 110 && r < 0.0018) return 'siphon';
    if (r < 0.0038) return 'phase';
    if (r < 0.0078) return 'aegis';
    if (r < 0.013) return 'volatile';
    if (this.elapsedSec >= 90 && r < 0.0175) return 'big';
    const glitchSpan = earlyWindow ? 0.001 : 0.0032;
    if (r < 0.0175 + glitchSpan) return 'glitch';
    return undefined;
  }

  public spawnEnemyAt(
    kind: EnemyKind,
    x: number,
    z: number,
    isElite: boolean,
    isBoss: boolean,
    opts?: {
      waveTintHex?: number;
      waveHpMult?: number;
      waveSpeedMult?: number;
      forcedModifier?: EnemyModifierId;
      isChargingSquad?: boolean;
      chargeVx?: number;
      chargeVz?: number;
      chimeraSpec?: ChimeraSpec;
      isDecoy?: boolean;
      decoyLife?: number;
      isSplitChild?: boolean;
    }
  ): Enemy {
    // Procedural Chimeras and Mirage decoys are 100% off-Codex!
    if (!opts?.chimeraSpec && !opts?.isDecoy && !this.encounteredEnemies.has(kind)) {
      this.encounteredEnemies.add(kind);
      this.encounteredDirty = true;
    }
    const arenaDiffMult = getSpawnArenaDef(this.config.arenaId).difficultyMult;
    // Calibrated -40% global enemy HP (1.45 -> 0.86) for crisp, satisfying clears without over-trivializing late waves
    const GLOBAL_ENEMY_HP_MULT = 0.86;
    const adaptiveEndgameScale =
      this.directorIntensity > 2.4 ? 1 + (this.directorIntensity - 2.4) * 0.1 : 1;

    // 4-phase rebalanced HP curve:
    // 0-6m (0-360s): approachable climb while player reaches max run level (4-8m)
    // 6-8m (360-480s): smooth difficulty transition (3 maxed weapons feel strong & dominant!)
    // 8-12m (480-720s): Prime Difficulty Peak
    // 12m+ (720s+): Pac-Man 256 / Dimensional Overflow endless scaling
    const t = this.elapsedSec;
    const timeHpCurve =
      t <= 180
        ? 1 + t * 0.01
        : t <= 360
          ? 2.8 + (t - 180) * 0.018
          : t <= 480
            ? 6.04 + (t - 360) * 0.033
            : t <= 720
              ? 10.0 + (t - 480) * 0.044
              : 20.56 + 11.5 * (Math.sqrt(1 + (t - 720) / 140) - 1);

    const scaleTime =
      (timeHpCurve + (this.level - 1) * 0.024) *
      (isBoss ? Math.max(0.8, this.config.dimension.hpMult * 0.82) : this.config.dimension.hpMult) *
      this.merit.enemyHpMult *
      GLOBAL_ENEMY_HP_MULT *
      arenaDiffMult *
      adaptiveEndgameScale *
      this.getCoopDifficultyMult() *
      (opts?.waveHpMult ?? 1);

    // Tapered boss defeat scaling so multi-boss endgame fights remain intense yet fair
    const bossDefeatScale =
      this.bossesDefeated <= 6
        ? 1 + this.bossesDefeated * 0.56
        : 4.36 + Math.sqrt((this.bossesDefeated - 6) * 0.95);

    let baseHp = 16;
    let radius = 0.65;
    let speed = 3.8;
    let damage = 8;
    let xpValue = 4;

    const pushBossSpawnRing = (maxRadius: number, life: number) => {
      this.rings.push({
        id: this.nextId++,
        x,
        z,
        radius: 1.1,
        maxRadius,
        life,
        maxLife: life,
        tone: 'vermilion',
      });
    };

    switch (kind) {
      case 'tetra_dart':
        baseHp = 9;
        radius = 0.56;
        speed = 4.55;
        damage = 6;
        xpValue = 3;
        break;
      case 'octa_drone':
        baseHp = 16;
        radius = 0.72;
        speed = 3.75;
        damage = 8;
        xpValue = 5;
        break;
      case 'cube_heavy':
        baseHp = 32;
        radius = 0.92;
        speed = 2.65;
        damage = 11;
        xpValue = 9;
        break;
      case 'prism_turret':
        baseHp = 26;
        radius = 0.84;
        speed = 2.95;
        damage = 11;
        xpValue = 9;
        break;
      case 'orb_caster':
        baseHp = 24;
        radius = 0.82;
        speed = 3.15;
        damage = 10;
        xpValue = 9;
        break;
      case 'spike_star':
        baseHp = 38;
        radius = 0.96;
        speed = 3.25;
        damage = 13;
        xpValue = 12;
        break;
      case 'dodeca_guard':
        baseHp = 64;
        radius = 1.08;
        speed = 2.55;
        damage = 15;
        xpValue = 15;
        break;
      case 'obelisk_colossus':
        baseHp = 100;
        radius = 1.28;
        speed = 2.35;
        damage = 18;
        xpValue = 22;
        break;
      case 'torus_weaver':
        baseHp = 34;
        radius = 0.88;
        speed = 3.7;
        damage = 11;
        xpValue = 12;
        break;
      case 'chrono_sentinel':
        baseHp = 74;
        radius = 1.06;
        speed = 2.55;
        damage = 15;
        xpValue = 18;
        break;
      // --- Arena 1: Euclidean Plane (rebalanced ~4x lower baseHp so 1:55 bosses sit ~3,500-5,500 HP) ---
      case 'boss_architect':
        baseHp = 1440 * bossDefeatScale;
        radius = 2.65;
        speed = 3.3;
        damage = 26;
        xpValue = 130;
        pushBossSpawnRing(11, 0.7);
        break;
      case 'boss_seraph':
        baseHp = 1350 * bossDefeatScale;
        radius = 2.55;
        speed = 3.85;
        damage = 24;
        xpValue = 140;
        pushBossSpawnRing(12.5, 0.75);
        break;
      case 'boss_leviathan':
        baseHp = 1800 * bossDefeatScale;
        radius = 3.05;
        speed = 2.65;
        damage = 30;
        xpValue = 165;
        pushBossSpawnRing(14, 0.8);
        break;
      // --- Arena 2: The Fog Desert ---
      case 'boss_mirage':
        baseHp = 1300 * bossDefeatScale;
        radius = 2.45;
        speed = 4.1;
        damage = 24;
        xpValue = 145;
        pushBossSpawnRing(12, 0.72);
        break;
      case 'boss_dunespire':
        baseHp = 1600 * bossDefeatScale;
        radius = 2.85;
        speed = 2.85;
        damage = 27;
        xpValue = 155;
        pushBossSpawnRing(13, 0.75);
        break;
      case 'boss_sirocco':
        baseHp = 1480 * bossDefeatScale;
        radius = 2.6;
        speed = 3.65;
        damage = 25;
        xpValue = 150;
        pushBossSpawnRing(12.5, 0.75);
        break;
      // --- Arena 3: Hypostyle Columns ---
      case 'boss_caryatid':
        baseHp = 1620 * bossDefeatScale;
        radius = 2.8;
        speed = 2.95;
        damage = 26;
        xpValue = 160;
        pushBossSpawnRing(13, 0.78);
        break;
      case 'boss_keystone':
        baseHp = 1550 * bossDefeatScale;
        radius = 2.75;
        speed = 3.2;
        damage = 28;
        xpValue = 160;
        pushBossSpawnRing(13, 0.78);
        break;
      case 'boss_architrave':
        baseHp = 1700 * bossDefeatScale;
        radius = 2.95;
        speed = 2.75;
        damage = 27;
        xpValue = 165;
        pushBossSpawnRing(13.5, 0.8);
        break;
      // --- Arena 4: Abyss ---
      case 'boss_eclipse':
        baseHp = 1580 * bossDefeatScale;
        radius = 2.75;
        speed = 3.45;
        damage = 27;
        xpValue = 170;
        pushBossSpawnRing(13.5, 0.8);
        break;
      case 'boss_abyssal_bell':
        baseHp = 1780 * bossDefeatScale;
        radius = 2.95;
        speed = 2.8;
        damage = 29;
        xpValue = 175;
        pushBossSpawnRing(14.5, 0.82);
        break;
      case 'boss_null_hydra':
        baseHp = 1520 * bossDefeatScale;
        radius = 2.7;
        speed = 3.6;
        damage = 26;
        xpValue = 175;
        pushBossSpawnRing(13, 0.78);
        break;
      // --- Arena 5: Archipelago Manifold ---
      case 'boss_bridgebreaker':
        baseHp = 1850 * bossDefeatScale;
        radius = 3.0;
        speed = 2.95;
        damage = 30;
        xpValue = 185;
        pushBossSpawnRing(14, 0.82);
        break;
      case 'boss_maelstrom':
        baseHp = 1680 * bossDefeatScale;
        radius = 2.85;
        speed = 3.35;
        damage = 28;
        xpValue = 185;
        pushBossSpawnRing(14, 0.82);
        break;
      case 'boss_sovereign':
        baseHp = 1980 * bossDefeatScale;
        radius = 3.1;
        speed = 3.25;
        damage = 31;
        xpValue = 210;
        pushBossSpawnRing(15.5, 0.88);
        break;
    }

    if (opts?.chimeraSpec) {
      const avgHoriz = (opts.chimeraSpec.sx + opts.chimeraSpec.sz) * 0.5;
      radius *= Math.max(0.75, Math.min(1.55, avgHoriz));
    }

    if (isElite && !isBoss) {
      baseHp *= 2.4;
      radius *= 1.26;
      speed *= 1.06;
      damage = Math.round(damage * 1.25);
      xpValue *= 4;
    }

    // Chimeras and Mirage decoys never roll standard modifiers (so zero alerts & pure procedural identity)
    const modifier =
      opts?.isChargingSquad || opts?.chimeraSpec || opts?.isDecoy
        ? undefined
        : this.rollEnemyModifier(isBoss, opts?.forcedModifier);
    let scaleMult = 1.0;
    if (modifier === 'glitch') {
      scaleMult = isBoss ? 1.08 : 1.2;
      radius *= isBoss ? 1.06 : 1.15;
      baseHp *= isBoss ? 1.45 : 7.0;
      xpValue *= 4;
    } else if (modifier === 'big') {
      scaleMult = isBoss ? 1.85 : 3.0;
      radius *= isBoss ? 1.65 : 3.0;
      baseHp *= isBoss ? 1.65 : 9.5;
      speed *= 0.5;
      xpValue *= 6;
    } else if (modifier === 'phase') {
      scaleMult = isBoss ? 1.06 : 1.18;
      radius *= isBoss ? 1.04 : 1.12;
      baseHp *= isBoss ? 1.35 : 4.5;
      speed *= isBoss ? 1.25 : 1.42;
      xpValue = Math.round(xpValue * 3);
    } else if (modifier === 'aegis') {
      scaleMult = isBoss ? 1.08 : 1.22;
      radius *= isBoss ? 1.06 : 1.15;
      baseHp *= isBoss ? 1.45 : 5.5;
      xpValue = Math.round(xpValue * 3.5);
    } else if (modifier === 'volatile') {
      scaleMult = isBoss ? 1.08 : 1.22;
      radius *= isBoss ? 1.06 : 1.15;
      baseHp *= isBoss ? 1.35 : 4.5;
      xpValue = Math.round(xpValue * 3);
    } else if (modifier === 'siphon') {
      scaleMult = isBoss ? 1.28 : 1.6;
      radius *= isBoss ? 1.22 : 1.45;
      baseHp *= isBoss ? 1.5 : 6.0;
      speed *= 0.85;
      xpValue = Math.round(xpValue * 4.5);
    } else if (modifier === 'nemesis') {
      scaleMult = isBoss ? 2.0 : 2.8;
      radius *= isBoss ? 1.8 : 2.6;
      baseHp *= isBoss ? 1.85 : 14.0;
      speed *= 0.65;
      damage = Math.round(damage * 1.6);
      xpValue = Math.round(xpValue * 12);
      this.showAlert('VORACIOUS NEMESIS (1/1000) DETECTED · CRITICAL ALERT!', 4.5);
    }

    if (isBoss && !opts?.isDecoy && !opts?.isSplitChild) {
      baseHp *= 1.875;
    } else if (isBoss && opts?.isSplitChild) {
      baseHp *= 1.25;
    }

    if (isBoss && modifier && modifier !== 'nemesis') {
      const modMeta = ENEMY_MODIFIER_META[modifier];
      this.showAlert(
        `${modMeta.label.toUpperCase()} Colossus Detected · Critical Threat!`,
        3.2
      );
    }

    const minsCapped = Math.min(15, t / 60);
    const timeSizeMult =
      kind === 'tetra_dart' && modifier !== 'big'
        ? 1 + minsCapped * 0.004
        : 1 + minsCapped * 0.03;
    scaleMult *= timeSizeMult;
    radius *= timeSizeMult;

    const earlySpeedGrace = 0.8 + 0.2 * Math.min(1, t / 90);
    // Fair decoupled enemy damage curve (no punishing 2.5x multiplier stacked on top!)
    // 0-6m gentle -> 6-8m transition -> 8-12m prime -> 12m+ tapered overflow attrition
    const timeDmgCurve =
      t <= 180
        ? 0.68 + (t / 180) * 0.44
        : t <= 360
          ? 1.12 + ((t - 180) / 180) * 0.38
          : t <= 480
            ? 1.5 + ((t - 360) / 120) * 0.55
            : t <= 720
              ? 2.05 + ((t - 480) / 240) * 1.15
              : Math.min(5.0, 3.2 + 0.95 * (Math.sqrt(1 + (t - 720) / 180) - 1));
    const dmgScale =
      (timeDmgCurve + (this.level - 1) * 0.008) *
      Math.pow(arenaDiffMult, 0.78);
    const speedDimMult =
      this.config.dimension.enemySpeedMult *
      this.merit.enemySpeedMult *
      earlySpeedGrace *
      (opts?.waveSpeedMult ?? 1);

    const hasBossOrbs =
      kind === 'boss_seraph' ||
      kind === 'boss_leviathan' ||
      kind === 'boss_mirage' ||
      kind === 'boss_sirocco' ||
      kind === 'boss_eclipse' ||
      kind === 'boss_null_hydra' ||
      kind === 'boss_bridgebreaker' ||
      kind === 'boss_maelstrom' ||
      kind === 'boss_sovereign';

    const spawnedEnemy: Enemy = {
      id: this.nextId++,
      syncId: ++this.nextEnemySyncId,
      kind,
      x,
      z,
      vx: opts?.chargeVx ?? 0,
      vz: opts?.chargeVz ?? 0,
      radius,
      hp: Math.max(1, Math.round(baseHp * scaleTime)),
      maxHp: Math.max(1, Math.round(baseHp * scaleTime)),
      speed: speed * speedDimMult,
      damage: Math.max(4, Math.round(damage * 0.92 * dmgScale)),
      xpValue: opts?.isDecoy ? 0 : xpValue,
      rotX: this.rng() * Math.PI * 2,
      rotY: this.rng() * Math.PI * 2,
      rotZ: this.rng() * Math.PI * 2,
      flashTimer: 0,
      isElite,
      isBoss,
      dashCooldown: 3.2 + this.rng() * 2.2,
      telegraphTimer: 0,
      telegraphX: 0,
      telegraphZ: 0,
      laserCooldown:
        kind === 'prism_turret' || isBoss ? 2.8 + this.rng() * 1.8 : undefined,
      orbCooldown:
        kind === 'orb_caster' ||
        kind === 'torus_weaver' ||
        kind === 'chrono_sentinel' ||
        hasBossOrbs
          ? 2.0 + this.rng() * 1.4
          : undefined,
      pulseCooldown: kind === 'chrono_sentinel' ? 3.2 + this.rng() * 1.6 : undefined,
      isChargingSquad: opts?.isChargingSquad,
      chargeVx: opts?.chargeVx,
      chargeVz: opts?.chargeVz,
      spawnAnim: 0,
      modifier,
      waveTintHex: opts?.waveTintHex,
      teleportCooldown:
        modifier === 'glitch'
          ? (isBoss ? 4.4 : 2.4) + this.rng() * 1.8
          : undefined,
      reverbChargeTimer: 0,
      reverbDamage: 0,
      nemesisLaserTimer: modifier === 'nemesis' ? 3.0 + this.rng() * 2.0 : undefined,
      nemesisMinionTimer: modifier === 'nemesis' ? 6.0 + this.rng() * 3.0 : undefined,
      siphonPulseTimer: modifier === 'siphon' ? 2.5 + this.rng() * 1.5 : undefined,
      phaseCooldown: 0,
      shieldBroken: false,
      scaleMult,
      bossSlamCooldown: isBoss ? 3.6 + this.rng() * 1.5 : undefined,
      bossSummonCooldown: isBoss ? 10.5 + this.rng() * 3.0 : undefined,
      bossSpecialCooldown: isBoss ? 4.4 + this.rng() * 1.8 : undefined,
      bossPhaseIdx: isBoss ? 0 : undefined,
      bossAuxAngle: isBoss ? this.rng() * Math.PI * 2 : undefined,
      chimeraSpec: opts?.chimeraSpec,
      chimeraCooldownA: opts?.chimeraSpec ? 2.2 + this.rng() * 1.8 : undefined,
      chimeraCooldownB:
        opts?.chimeraSpec && opts.chimeraSpec.abilities.length > 1
          ? 3.8 + this.rng() * 2.2
          : undefined,
      isDecoy: opts?.isDecoy,
      decoyLife: opts?.decoyLife,
      isSplitChild: opts?.isSplitChild,
      jumpHeight: 0,
    };
    this.enemies.push(spawnedEnemy);
    this.enemyById.set(spawnedEnemy.id, spawnedEnemy);
    return spawnedEnemy;
  }

  private updateWeapons(
    dt: number,
    stats: ReturnType<MonolithEngine['computeStats']>
  ): void {
    const dmgMult = stats.damageMult;
    const areaMult = stats.areaMult;
    const reloadMult = stats.reloadMult;

    // 1. Orbiting Kinetic Shield Satellites (knocks back + intercepts enemy orbs + branching Variant/Ultimate synergy!)
    const orbitRank = this.weaponRanks.orbit ?? 0;
    const orbitBranch = this.weaponVariants.orbit;
    const orbitVar = this.weaponUltimates.orbit;
    this.orbitVisuals.length = 0;
    if (orbitRank > 0) {
      const isAwakened = orbitRank >= WEAPON_DEFS.orbit.maxRank;
      const effRank = getNormalizedWeaponRank('orbit', orbitRank);
      const isBastion = orbitBranch === 'orbit_var_bastion';
      const isSlingshot = orbitBranch === 'orbit_var_slingshot';
      const isHalo = orbitVar === 'orbit_halo';
      const orbitMastery = getWeaponMasteryBonus(this.config.weaponTree, 'orbit');
      const orbitFallbackMult = this.baseVariantFallbackWeapons.has('orbit') ? 1.12 : 1.0;
      const satSpeed =
        (orbitVar === 'orbit_magnet'
          ? 5.2
          : isHalo
            ? 5.8
            : orbitVar === 'orbit_ram'
              ? 4.2
              : isAwakened
                ? 4.6
                : 3.6 + effRank * 0.32) *
        (isSlingshot ? 1.32 : 1.0) *
        (1 + orbitMastery.reloadBonus);
      this.orbitAngle += satSpeed * dt;

      for (const [k, v] of this.orbitHitCooldowns) {
        if (v - dt <= 0) this.orbitHitCooldowns.delete(k);
        else this.orbitHitCooldowns.set(k, v - dt);
      }

      const orbArea = Math.min(1.55, 1 + (areaMult * orbitMastery.areaMult - 1) * 0.35);
      const baseSatDmg =
        (20 + effRank * 8.5 + (orbitBranch ? 6 : 0) + (isAwakened ? 16 : 0)) *
        dmgMult *
        orbitMastery.damageMult *
        orbitFallbackMult *
        1.8 *
        (isSlingshot ? 1.2 : 1.0);
      const satDmg =
        orbitVar === 'orbit_ram' ? baseSatDmg * 1.8 : isHalo ? baseSatDmg * 1.35 : baseSatDmg;
      const hitRadius =
        (orbitVar === 'orbit_ram' ? 1.85 : isAwakened ? 1.48 : 1.28) *
        (isBastion ? 1.15 : 1.0) *
        Math.min(1.8, areaMult * orbitMastery.areaMult);
      const satScale =
        (orbitVar === 'orbit_ram' ? 1.68 : isHalo ? 1.42 : isAwakened ? 1.32 : 1.1) *
        (isBastion ? 1.08 : 1.0);

      let eclipseFactor = 1.0;
      if (orbitVar === 'orbit_magnet') {
        this.orbitPulsePhase += dt * 2.5;
        const s = Math.sin(this.orbitPulsePhase);
        eclipseFactor = 0.56 + (s + 1) * 0.42;
        const isIn = s < -0.78;
        if (isIn && !this.orbitPulseWasIn) {
          this.orbitPulseWasIn = true;
          const pullR = 11.2 * orbArea;
          const pulled = this.grid.queryRadius(this.playerX, this.playerZ, pullR, this.queryBuf);
          for (let k = 0; k < pulled.length; k++) {
            const en = pulled[k];
            if (!this.isEnemyHeavy(en)) {
              const pdx = this.playerX - en.x;
              const pdz = this.playerZ - en.z;
              const pd = Math.hypot(pdx, pdz) || 1;
              if (pd > 2.4) {
                en.x += (pdx / pd) * 2.2;
                en.z += (pdz / pd) * 2.2;
              }
            }
            this.damageEnemy(en, baseSatDmg * 1.1, false);
          }
          const pullRSq = pullR * 1.5 * (pullR * 1.5);
          for (let c = 0; c < this.crystals.length; c++) {
            const cr = this.crystals[c];
            if (!cr.relicType) {
              const cdx = cr.x - this.playerX;
              const cdz = cr.z - this.playerZ;
              if (cdx * cdx + cdz * cdz < pullRSq) {
                cr.magnetized = true;
              }
            }
          }
          this.rings.push({
            id: this.nextId++,
            x: this.playerX,
            z: this.playerZ,
            radius: 0.6,
            maxRadius: pullR * 0.78,
            life: 0.3,
            maxLife: 0.3,
            tone: 'player',
          });
        } else if (s > 0) {
          this.orbitPulseWasIn = false;
        }
      }

      const ramCycle = this.elapsedSec % 3.2;
      const ramSlingshot = orbitVar === 'orbit_ram' && ramCycle > 2.15;
      const ramSurge = ramSlingshot ? Math.sin(((ramCycle - 2.15) / 1.05) * Math.PI) : 0;

      const ringPasses = orbitVar === 'orbit_fortress' ? 2 : 1;
      for (let rIdx = 0; rIdx < ringPasses; rIdx++) {
        const ringCount =
          orbitVar === 'orbit_fortress'
            ? 3
            : isHalo
              ? 5
              : orbitVar === 'orbit_ram'
                ? 4
                : orbitVar === 'orbit_magnet'
                  ? isBastion
                    ? 5
                    : 4
                  : isAwakened
                    ? 5
                    : Math.min(6, 1 + Math.ceil(effRank * 0.92) + (isBastion ? 1 : 0));
        const ringRadius =
          orbitVar === 'orbit_fortress'
            ? (rIdx === 0 ? 3.4 : 6.2) * orbArea
            : (3.5 + effRank * 0.3) * orbArea * eclipseFactor + ramSurge * 6.8 * orbArea;
        const ringDir = orbitVar === 'orbit_fortress' ? (rIdx === 0 ? 1 : -0.78) : 1;
        const ringIndex = orbitVar === 'orbit_fortress' ? rIdx : 0;

        for (let i = 0; i < ringCount; i++) {
          const ang = this.orbitAngle * ringDir + (i / ringCount) * Math.PI * 2;
          const sx = this.playerX + Math.cos(ang) * ringRadius;
          const sz = this.playerZ + Math.sin(ang) * ringRadius;
          let pt = this.orbitPtsScratch[i];
          if (!pt) {
            pt = { x: sx, z: sz };
            this.orbitPtsScratch[i] = pt;
          } else {
            pt.x = sx;
            pt.z = sz;
          }
          this.orbitVisuals.push({
            x: sx,
            z: sz,
            angle: ang,
            scale: satScale * (ramSurge > 0.15 ? 1.18 : 1.0),
            ringIndex,
            detached: ramSurge > 0.15,
          });

          for (let pIdx = this.projectiles.length - 1; pIdx >= 0; pIdx--) {
            const pr = this.projectiles[pIdx];
            if (pr.kind !== 'enemy_orb' || pr.life <= 0) continue;
            const orbDx = pr.x - sx;
            const orbDz = pr.z - sz;
            const orbHitR = hitRadius + pr.radius + 0.35;
            if (orbDx * orbDx + orbDz * orbDz <= orbHitR * orbHitR) {
              pr.life = -1;
              this.rings.push({
                id: this.nextId++,
                x: sx,
                z: sz,
                radius: 0.25,
                maxRadius: 1.5,
                life: 0.18,
                maxLife: 0.18,
                tone: 'player',
              });
            }
          }

          const hits = this.grid.queryRadius(sx, sz, hitRadius + 1.4, this.queryBuf);
          for (let k = 0; k < hits.length; k++) {
            const e = hits[k];
            if (this.orbitHitCooldowns.has(e.id)) continue;
            const dx = e.x - sx;
            const dz = e.z - sz;
            if (dx * dx + dz * dz <= (hitRadius + e.radius) * (hitRadius + e.radius)) {
              this.orbitHitCooldowns.set(e.id, ramSurge > 0.15 ? 0.18 : isHalo ? 0.2 : 0.26);
              this.damageEnemy(
                e,
                satDmg * (ramSurge > 0.15 ? 1.3 : 1.0),
                orbitVar === 'orbit_ram' || isHalo
              );
              if (isHalo) {
                this.orbitHaloHitCount++;
                if (this.orbitHaloHitCount >= 3) {
                  this.orbitHaloHitCount = 0;
                  const burstR = 3.6 * Math.min(1.6, areaMult);
                  const bHits = this.grid.queryRadius(sx, sz, burstR, this.splashBuf);
                  for (let bh = 0; bh < bHits.length; bh++) {
                    if (bHits[bh].id !== e.id) {
                      this.damageEnemy(bHits[bh], satDmg * 0.72, false, true);
                    }
                  }
                  if (this.rings.length < 44) {
                    this.rings.push({
                      id: this.nextId++,
                      x: sx,
                      z: sz,
                      radius: 0.35,
                      maxRadius: burstR,
                      life: 0.24,
                      maxLife: 0.24,
                      tone: 'player',
                    });
                  }
                }
              } else if (ramSurge > 0.25) {
                this.rings.push({
                  id: this.nextId++,
                  x: sx,
                  z: sz,
                  radius: 0.3,
                  maxRadius: 2.6,
                  life: 0.18,
                  maxLife: 0.18,
                  tone: 'player',
                });
              }
              if (!this.isEnemyHeavy(e)) {
                const pushD = Math.hypot(e.x - this.playerX, e.z - this.playerZ) || 1;
                const pushForce =
                  (orbitVar === 'orbit_ram' ? 3.6 : 2.4) * (isBastion ? 1.25 : 1.0);
                const candX = e.x + ((e.x - this.playerX) / pushD) * pushForce;
                const candZ = e.z + ((e.z - this.playerZ) / pushD) * pushForce;
                const cRes = constrainToArena(
                  this.config.arenaId,
                  candX,
                  candZ,
                  e.x,
                  e.z,
                  e.radius * 0.72,
                  this.arenaSeed,
                  this.arenaConstrainScratch
                );
                e.x = cRes.x;
                e.z = cRes.z;
              }
            }
          }
        }

        if (orbitVar === 'orbit_fortress' && ringCount === 3) {
          for (let i = 0; i < 3; i++) {
            const a = this.orbitPtsScratch[i];
            const b = this.orbitPtsScratch[(i + 1) % 3];
            this.beams.push({
              id: this.nextId++,
              x1: a.x,
              z1: a.z,
              x2: b.x,
              z2: b.z,
              y1: 0.82,
              y2: 0.82,
              width: 0.18,
              life: dt * 1.4,
              maxLife: dt * 1.4,
              kind: 'orbit_link',
            });
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const lSq = dx * dx + dz * dz || 1;
            const midHits = this.grid.queryRadius(
              (a.x + b.x) * 0.5,
              (a.z + b.z) * 0.5,
              Math.sqrt(lSq) * 0.55 + 1.0,
              this.queryBuf
            );
            for (let k = 0; k < midHits.length; k++) {
              const en = midHits[k];
              if (this.orbitHitCooldowns.has(en.id)) continue;
              const t = Math.max(0, Math.min(1, ((en.x - a.x) * dx + (en.z - a.z) * dz) / lSq));
              const px = a.x + t * dx;
              const pz = a.z + t * dz;
              if ((en.x - px) ** 2 + (en.z - pz) ** 2 <= (en.radius + 0.3) ** 2) {
                this.orbitHitCooldowns.set(en.id, 0.28);
                this.damageEnemy(en, baseSatDmg * 0.65, false);
              }
            }
          }
        }
      }
    }

    // 2. Orbiting Shooting Familiars (Variant + Ultimate branches)
    const famRank = this.weaponRanks.familiar ?? 0;
    const famBranch = this.weaponVariants.familiar;
    const famVar = this.weaponUltimates.familiar;
    this.familiarVisuals.length = 0;
    if (famRank > 0) {
      const isAwakened = famRank >= WEAPON_DEFS.familiar.maxRank;
      const effFam = getNormalizedWeaponRank('familiar', famRank);
      const count =
        famVar === 'familiar_swarm'
          ? 6
          : famVar === 'familiar_interceptor' || famVar === 'familiar_web'
            ? 5
            : famVar === 'familiar_siege' || famVar === 'familiar_tether'
              ? 4
              : famVar === 'familiar_artillery'
                ? 3
                : isAwakened
                  ? 5
                  : Math.min(6, Math.max(2, Math.round(effFam) + 1) + (famBranch === 'familiar_var_swarm' ? 1 : 0));
      const orbitR =
        (famVar === 'familiar_tether' || famVar === 'familiar_web'
          ? 5.2
          : famBranch === 'familiar_var_tether'
            ? 3.85
            : 2.55 + effFam * 0.16) * Math.max(0.84, this.playerScale);
      this.familiarAngle += (isAwakened ? 2.4 : famBranch === 'familiar_var_swarm' ? 2.15 : 1.75) * dt;
      for (let i = 0; i < count; i++) {
        const ang = this.familiarAngle + (i / count) * Math.PI * 2;
        const fx = this.playerX + Math.cos(ang) * orbitR;
        const fz = this.playerZ + Math.sin(ang) * orbitR;
        const fy = 1.56 + Math.sin(this.elapsedSec * 4.2 + i * 1.35) * 0.13;
        this.familiarVisuals.push({
          x: fx,
          y: fy,
          z: fz,
          angle: ang,
          scale:
            famVar === 'familiar_artillery' || famVar === 'familiar_siege'
              ? 0.96
              : isAwakened
                ? 0.72
                : 0.58,
          isAwakened,
        });
      }
    }

    // Record player movement path in zero-allocation ring buffer (60 Hz) for Minkowski Mirror
    this.pathHistAcc += dt;
    while (this.pathHistAcc >= 1 / 60) {
      this.pathHistAcc -= 1 / 60;
      this.pathHistX[this.pathHistHead] = this.playerX;
      this.pathHistZ[this.pathHistHead] = this.playerZ;
      this.pathHistH[this.pathHistHead] = this.playerHeading;
      this.pathHistHead = (this.pathHistHead + 1) % 180;
      if (this.pathHistCount < 180) this.pathHistCount++;
    }

    // Continuous weapon: Foucault Pendulum — Chained 3D Diamond Mega-Structure
    // Starts small at rank 1, scales with rank, leaps to giant mega-structure at Ultimate,
    // suspended toward the top of the screen and slicing randomly around (not directly over) the player.
    const pendRank = this.weaponRanks.pendulum ?? 0;
    this.pendulumVisuals.length = 0;
    if (pendRank > 0) {
      const pendBranch = this.weaponVariants.pendulum;
      const pendVar = this.weaponUltimates.pendulum;
      const maxPendRank = WEAPON_DEFS.pendulum.maxRank;
      const isAwakened = pendRank >= maxPendRank;
      const effPend = getNormalizedWeaponRank('pendulum', pendRank);
      const rankT = Math.max(0, Math.min(1, (pendRank - 1) / Math.max(1, maxPendRank - 1)));
      const isTriad = pendBranch === 'pendulum_var_triad';
      const isJoint = pendBranch === 'pendulum_var_joint';
      const isPlummet = pendBranch === 'pendulum_var_plummet';
      const isDoubleBob = pendVar === 'pendulum_chaos' || pendVar === 'pendulum_whip';
      const bobCount =
        pendVar === 'pendulum_clock' || pendVar === 'pendulum_chrono'
          ? 3
          : isTriad
            ? Math.min(3, effPend >= 2.2 ? 3 : 2)
            : effPend >= 2.0
              ? 2
              : 1;
      const pendMastery = getWeaponMasteryBonus(this.config.weaponTree, 'pendulum');
      const pendFallbackMult = this.baseVariantFallbackWeapons.has('pendulum') ? 1.12 : 1.0;
      const synSpeed = (stats.hasPendulumSyn ? 1.2 : 1.0) * (1 + pendMastery.reloadBonus);
      const synDmg = (stats.hasPendulumSyn ? 1.25 : 1.0) * pendMastery.damageMult * pendFallbackMult;
      const omega =
        (1.92 + effPend * 0.13 + (isAwakened ? 0.16 : 0)) *
        (isJoint ? 1.22 : 1.0) *
        (pendVar === 'pendulum_whip' ? 1.32 : 1.0) *
        synSpeed *
        Math.min(1.45, 0.75 + reloadMult * 0.25) *
        0.67;
      const precessRate =
        pendVar === 'pendulum_clock' || pendVar === 'pendulum_chrono'
          ? 0.42
          : isTriad
            ? 0.36
            : 0.26;
      this.pendulumPhase += dt * (omega * 0.5);
      this.pendulumPrecession += dt * precessRate;
      if (isDoubleBob) {
        const subMult = pendVar === 'pendulum_whip' ? 1.4 : 1.0;
        this.pendulumSubAngle += dt * subMult * (4.8 + Math.sin(this.pendulumPhase * 1.7) * 2.1);
      }
      if (pendVar === 'pendulum_quake') {
        this.pendulumQuakeTick -= dt;
      }

      for (const [k, v] of this.pendulumHitCooldowns) {
        if (v - dt <= 0) this.pendulumHitCooldowns.delete(k);
        else this.pendulumHitCooldowns.set(k, v - dt);
      }

      // Progressive size: compact 3D diamond at lv.1 -> heavy by lv.5-6 -> giant mega-structure at Ultimate!
      const baseScaleByRank = 0.62 + rankT * 0.96;
      const ultMegaBoost = isAwakened
        ? pendVar === 'pendulum_quake'
          ? 1.26
          : pendVar === 'pendulum_hammer'
            ? 1.08
            : 0.88
        : 0;
      const bobScale = (baseScaleByRank + ultMegaBoost) * Math.max(0.88, this.playerScale);

      const swingRadius =
        (4.5 + rankT * 3.1 + (isAwakened ? 2.4 : 0)) *
        (isJoint ? 1.15 : 1.0) *
        Math.min(1.65, areaMult);
      const bobHitR =
        (0.86 +
          rankT * 0.68 +
          (isAwakened ? 0.82 : 0) +
          (pendVar === 'pendulum_hammer' || pendVar === 'pendulum_quake' ? 0.36 : 0)) *
        Math.min(1.48, 0.86 + areaMult * 0.14);
      const basePendDmg =
        (26 + effPend * 10.5 + (pendBranch ? 8 : 0) + (isAwakened ? 20 : 0)) *
        dmgMult *
        (isPlummet ? 1.35 : 1.0) *
        (pendVar === 'pendulum_chaos' || pendVar === 'pendulum_whip'
          ? 3.65
          : pendVar === 'pendulum_hammer' || pendVar === 'pendulum_quake'
            ? 3.55
            : pendVar === 'pendulum_chrono'
              ? 3.65
              : 3.35) *
        synDmg;

      // Single sweeping pass duration (-33% speed for weighty colossal inertia)
      const sweepDurationSec = Math.max(2.9, Math.min(5.2, 6.2 / Math.max(1.1, omega)));
      const offscreenRearmSec = Math.max(0.32, Math.min(0.72, 0.72 / Math.max(0.75, synSpeed * reloadMult * 0.75)));
      const arcRadius = 60 + (isAwakened ? 8 : 0);
      const thetaMax = Math.PI * 0.5; // Full 180° arc (-90° -> +90°): enters & exits completely off-screen!

      const pickPendulumSector = (slotIdx: number, spreadAngle: number) => {
        const nearPack = this.grid.queryRadius(this.playerX, this.playerZ, 18, this.queryBuf);
        if (nearPack.length > 0 && (slotIdx === 0 || this.rng() < 0.75)) {
          const focus = nearPack[Math.floor(this.rng() * Math.min(nearPack.length, 6))];
          const toX = focus.x - this.playerX;
          const toZ = focus.z - this.playerZ;
          const rawDist = Math.hypot(toX, toZ);
          const ang = rawDist > 0.4 ? Math.atan2(toZ, toX) + (this.rng() - 0.5) * 0.45 : spreadAngle;
          const dist = Math.max(3.4, Math.min(8.5, rawDist > 0.4 ? rawDist * 0.85 : 5.4));
          const dirFlip = this.rng() < 0.5 ? 0 : Math.PI;
          return {
            ang,
            px: this.playerX + Math.cos(ang) * dist,
            pz: this.playerZ + Math.sin(ang) * dist,
            slice: ang + Math.PI * 0.5 + (this.rng() - 0.5) * 0.85 + dirFlip,
          };
        }
        const dist = 4.2 + this.rng() * 4.4 + (isAwakened ? 0.8 : 0);
        const dirFlip = this.rng() < 0.5 ? 0 : Math.PI;
        return {
          ang: spreadAngle,
          px: this.playerX + Math.cos(spreadAngle) * dist,
          pz: this.playerZ + Math.sin(spreadAngle) * dist,
          slice: spreadAngle + Math.PI * 0.5 + (this.rng() - 0.5) * 0.95 + dirFlip,
        };
      };

      for (let i = 0; i < bobCount; i++) {
        // Initialize each pendulum slot with 20-40% staggered timing so dual pendulums never sweep simultaneously
        if (!this.pendulumInit[i]) {
          this.pendulumInit[i] = true;
          const initAng =
            (bobCount === 3 ? (i * Math.PI * 2) / 3 : i * Math.PI) + this.rng() * Math.PI * 2;
          const sector = pickPendulumSector(i, initAng);
          this.pendulumOrbitAngles[i] = sector.ang;
          this.pendulumPivotX[i] = sector.px;
          this.pendulumPivotZ[i] = sector.pz;
          this.pendulumSliceAngles[i] = sector.slice;
          this.pendulumMode[i] = i === 0 ? 0 : 1;
          this.pendulumSwingU[i] = 0;
          this.pendulumGlideT[i] = i === 0 ? 0 : bobCount === 2 ? 0.65 : Math.max(0, 1 - i * 0.35);
          this.pendulumPrevSin[i] = 0;
        }

        if (this.pendulumMode[i] === 1) {
          this.pendulumGlideT[i] += dt / offscreenRearmSec;
          const partnerIdx = bobCount >= 2 ? (i === 0 ? 1 : i - 1) : -1;
          const partnerTooClose =
            partnerIdx >= 0 &&
            this.pendulumMode[partnerIdx] === 0 &&
            this.pendulumSwingU[partnerIdx] < 0.3;
          if (this.pendulumGlideT[i] >= 1.0 && partnerTooClose) {
            this.pendulumGlideT[i] = 0.98;
          }
          if (this.pendulumGlideT[i] >= 1.0 && !partnerTooClose) {
            this.pendulumGlideT[i] = 0;
            this.pendulumMode[i] = 0;
            this.pendulumSwingU[i] = 0;
            this.pendulumPrevSin[i] = 0;

            const nextAng = this.rng() * Math.PI * 2;
            const sector = pickPendulumSector(i, nextAng);
            this.pendulumOrbitAngles[i] = sector.ang;
            this.pendulumPivotX[i] = sector.px;
            this.pendulumPivotZ[i] = sector.pz;
            this.pendulumSliceAngles[i] = sector.slice;
          }
          // Stay hidden while re-arming off-screen
          continue;
        }

        // PHASE 0: WIDE COLOSSAL SWEEP — Enters from completely off-screen, accelerates through the low slash arc, exits completely off-screen!
        const prevU = this.pendulumSwingU[i];
        const nextU = prevU + dt / sweepDurationSec;
        this.pendulumSwingU[i] = nextU;

        if (nextU >= 1.0) {
          // Exited completely off-screen -> enter off-screen re-arm pause
          this.pendulumMode[i] = 1;
          this.pendulumGlideT[i] = 0;
          this.pendulumSwingU[i] = 0;
          continue;
        }

        // Exact half-period harmonic pendulum sweep: theta(u) = -thetaMax * cos(PI * u)
        // u=0 -> -thetaMax (high off-screen), u=0.5 -> 0 (peak speed & lowest slash right beside player), u=1 -> +thetaMax (high off-screen opposite side)
        const s = -Math.cos(nextU * Math.PI); // -1 -> +1 monotonically
        const theta = s * thetaMax;
        const velSign = 1;
        const hitLowApex = prevU < 0.5 && nextU >= 0.5;

        const pivotX = this.pendulumPivotX[i];
        const pivotZ = this.pendulumPivotZ[i];
        const axisAngle = this.pendulumSliceAngles[i];
        const dirX = Math.cos(axisAngle);
        const dirZ = Math.sin(axisAngle);

        const minBobY = 0.85 + bobScale * 0.56;
        const horizontalOffset = Math.sin(theta) * arcRadius;
        const arcLiftY = (1 - Math.cos(theta)) * (arcRadius * 0.52);

        const bobX = pivotX + dirX * horizontalOffset;
        const bobZ = pivotZ + dirZ * horizontalOffset;
        const bobY = minBobY + arcLiftY;

        // Tall 2x overhead world-vertical anchor so chain top remains invisible above viewport even when dashing upward
        const anchorX = pivotX;
        const anchorY = minBobY + arcRadius * 2.15;
        const anchorZ = pivotZ;

        // Spawn ground slash & dimensional breach ("brèche") synchronized with the sweeping diamond near the floor!
        if (prevU < 0.415 && nextU >= 0.415) {
          let activeBreaches = 0;
          let oldestBreachIdx = -1;
          for (let zi = 0; zi < this.zones.length; zi++) {
            if (this.zones[zi].kind === 'pendulum_breach') {
              if (oldestBreachIdx === -1) oldestBreachIdx = zi;
              activeBreaches++;
            }
          }
          if (activeBreaches >= 18 && oldestBreachIdx !== -1) {
            this.zones.copyWithin(oldestBreachIdx, oldestBreachIdx + 1);
            this.zones.pop();
          }

          const halfSpan = Math.min(25, arcRadius * 0.40);
          const breachLen = halfSpan * 2;
          const breachDur = isAwakened
            ? pendVar === 'pendulum_chrono' || pendVar === 'pendulum_quake'
              ? 5.6
              : 4.8
            : 2.8;
          const breachW = isAwakened
            ? (3.4 + rankT * 0.85 + (pendVar === 'pendulum_quake' || pendVar === 'pendulum_hammer' ? 0.8 : 0)) *
              Math.min(1.35, areaMult)
            : (2.4 + rankT * 0.65) * Math.min(1.25, areaMult);

          this.zones.push({
            id: this.nextId++,
            kind: 'pendulum_breach',
            x: pivotX - dirX * halfSpan,
            z: pivotZ - dirZ * halfSpan,
            tx: dirX,
            tz: dirZ,
            dirAngle: axisAngle,
            length: breachLen,
            width: breachW,
            beamDuration: sweepDurationSec * 0.165,
            radius: halfSpan + breachW * 0.5,
            damagePerTick: isAwakened
              ? basePendDmg * (pendVar === 'pendulum_whip' || pendVar === 'pendulum_chaos' ? 0.82 : 0.68)
              : basePendDmg * 0.35, // Brèche dimensionnelle active dès le niveau 1
            life: breachDur,
            maxLife: breachDur,
            tickTimer: 0.14,
            isAwakened,
            variant: isAwakened ? pendVar : undefined,
          });
        }

        // Whoosh audio as the mega-diamond swoops into the viewport
        if (prevU < 0.36 && nextU >= 0.36) {
          gameAudio.playPendulumWhoosh(isAwakened);
          if (pendVar === 'pendulum_whip') {
            const whipR = 4.6 * Math.min(1.5, areaMult);
            const wHits = this.grid.queryRadius(bobX, bobZ, whipR, this.splashBuf);
            for (let k = 0; k < wHits.length; k++) {
              this.damageEnemy(wHits[k], basePendDmg * 0.95, true);
            }
            this.rings.push({
              id: this.nextId++,
              x: bobX,
              z: bobZ,
              radius: 0.4,
              maxRadius: whipR,
              life: 0.24,
              maxLife: 0.24,
              tone: 'player',
            });
          }
        }
        this.pendulumPrevSin[i] = s;

        // Hammer Pendulum triggers a heavy ground-cleaving shockwave right at the bottom apex of its sweep
        if (pendVar === 'pendulum_hammer' && hitLowApex) {
          const slamR = 5.2 * Math.min(1.6, areaMult);
          const slamHits = this.grid.queryRadius(bobX, bobZ, slamR, this.splashBuf);
          for (let k = 0; k < slamHits.length; k++) {
            const se = slamHits[k];
            this.damageEnemy(se, basePendDmg * 1.2, true);
            se.fractureDebuffTimer = Math.max(se.fractureDebuffTimer ?? 0, 3.5);
            if (!this.isEnemyHeavy(se)) {
              const kdx = se.x - bobX;
              const kdz = se.z - bobZ;
              const kd = Math.hypot(kdx, kdz) || 1;
              se.vx += (kdx / kd) * 11.5;
              se.vz += (kdz / kd) * 11.5;
            }
          }
          this.spawnExplosion3D(bobX, bobZ, slamR, 'medium', 'player');
          gameAudio.playPendulumWhoosh(true);
        }

        // Quake Pendulum rolling tremor rings while sweeping near ground level
        const nearGround = bobY <= minBobY + 14.5;
        if (pendVar === 'pendulum_quake' && i === 0 && nearGround && this.pendulumQuakeTick <= 0) {
          this.pendulumQuakeTick = 0.26;
          const qR = 4.3 * Math.min(1.55, areaMult);
          const qHits = this.grid.queryRadius(bobX, bobZ, qR, this.splashBuf);
          for (let k = 0; k < qHits.length; k++) {
            const qe = qHits[k];
            this.damageEnemy(qe, basePendDmg * 0.78, false);
            qe.fractureDebuffTimer = Math.max(qe.fractureDebuffTimer ?? 0, 2.8);
            qe.stunTimer = Math.max(qe.stunTimer ?? 0, 0.6);
          }
          if (this.rings.length < 44) {
            this.rings.push({
              id: this.nextId++,
              x: bobX,
              z: bobZ,
              radius: 0.4,
              maxRadius: qR,
              life: 0.28,
              maxLife: 0.28,
              tone: 'brass',
            });
          }
        }

        // Slash hitbox active across the low sweeping strike zone (wide cleave matching the ~2x wider diamond stone)
        if (nearGround) {
          const wideHitR = bobHitR * 2.6;
          const hits = this.grid.queryRadius(bobX, bobZ, wideHitR + 1.6, this.queryBuf);
          const kbMult = (isPlummet ? 1.35 : 1.0) * (isAwakened ? 1.2 : 1.0);
          for (let k = 0; k < hits.length; k++) {
            const e = hits[k];
            if (this.pendulumHitCooldowns.has(e.id)) continue;
            const dx = e.x - bobX;
            const dz = e.z - bobZ;
            const hr = wideHitR + e.radius;
            if (dx * dx + dz * dz <= hr * hr) {
              this.pendulumHitCooldowns.set(e.id, 0.28);
              const hpBefore = e.hp;
              this.damageEnemy(e, basePendDmg * 1.18, true);
              if (pendVar === 'pendulum_chrono') {
                e.slowTimer = Math.max(e.slowTimer ?? 0, 3.4);
              } else if (pendVar === 'pendulum_quake') {
                e.stunTimer = Math.max(e.stunTimer ?? 0, 0.6);
              }
              if (hpBefore > 0 && e.hp > 0) {
                const blastR = 3.8 * Math.min(1.35, areaMult);
                const splashHits = this.grid.queryRadius(e.x, e.z, blastR, this.splashBuf);
                for (let s = 0; s < splashHits.length; s++) {
                  const se = splashHits[s];
                  if (se.id !== e.id) {
                    this.damageEnemy(se, basePendDmg * 0.42, false, true);
                  }
                }
                this.spawnShards(e.x, Math.max(0.8, e.radius * 0.75), e.z, 'ember', 8, 1.05);
                if (this.rings.length < 48) {
                  this.rings.push({
                    id: this.nextId++,
                    x: e.x,
                    z: e.z,
                    radius: 0.4,
                    maxRadius: blastR,
                    life: 0.24,
                    maxLife: 0.24,
                    tone: 'brass',
                  });
                }
              }
              if (!this.isEnemyHeavy(e)) {
                e.vx += dirX * velSign * 12.5 * kbMult;
                e.vz += dirZ * velSign * 12.5 * kbMult;
              }
              this.spawnShards(e.x, 0.9, e.z, 'clay', 3, 0.72);
            }
          }
        }

        let hasSubBob = false;
        let subBobX = bobX;
        let subBobY = bobY;
        let subBobZ = bobZ;
        if (isDoubleBob && i === 0) {
          hasSubBob = true;
          const subR = (pendVar === 'pendulum_whip' ? 3.8 : 3.35) * Math.min(1.45, areaMult);
          subBobX = bobX + Math.cos(this.pendulumSubAngle) * subR;
          subBobZ = bobZ + Math.sin(this.pendulumSubAngle) * subR;
          subBobY = bobY + Math.abs(Math.sin(this.pendulumSubAngle * 0.5)) * 1.1;
          if (nearGround) {
            const subHits = this.grid.queryRadius(subBobX, subBobZ, bobHitR * 0.95 + 1.1, this.queryBuf);
            for (let k = 0; k < subHits.length; k++) {
              const e = subHits[k];
              if (this.pendulumHitCooldowns.has(e.id)) continue;
              const dx = e.x - subBobX;
              const dz = e.z - subBobZ;
              const hr = bobHitR * 0.92 + e.radius;
              if (dx * dx + dz * dz <= hr * hr) {
                this.pendulumHitCooldowns.set(e.id, pendVar === 'pendulum_whip' ? 0.22 : 0.28);
                this.damageEnemy(e, basePendDmg * (pendVar === 'pendulum_whip' ? 1.15 : 0.95), true);
                if (!this.isEnemyHeavy(e)) {
                  const tangX = -Math.sin(this.pendulumSubAngle);
                  const tangZ = Math.cos(this.pendulumSubAngle);
                  e.vx += tangX * 10.5;
                  e.vz += tangZ * 10.5;
                }
              }
            }
          }
        }

        this.pendulumVisuals.push({
          anchorX,
          anchorY,
          anchorZ,
          bobX,
          bobY,
          bobZ,
          subBobX,
          subBobY,
          subBobZ,
          hasSubBob,
          axisAngle,
          swingRadius,
          swingPhase: nextU * Math.PI,
          bobScale,
          isAwakened,
        });
      }
    }

    // Continuous weapon: Minkowski Mirror — Autonomous Taunting Player Doubles
    // Max +1 clone per weapon level (+2 bonus for Army), general -10% spd/-10% HP/-20% dmg,
    // ultimate size & HP scaling, and permanent activity at any distance (no distance despawn).
    const minkRank = this.weaponRanks.minkowski ?? 0;
    this.minkowskiVisuals.length = 0;
    if (minkRank > 0) {
      const minkBranch = this.weaponVariants.minkowski;
      const minkVar = this.weaponUltimates.minkowski;
      const MAX_CLONES = Math.min(8, Math.max(1, minkRank)) + (minkVar === 'minkowski_army' ? 2 : 0);
      const ultScaleMult = this.getMinkowskiScaleMult();
      const ultHpMult =
        minkVar === 'minkowski_implosion'
          ? 1.45
          : minkVar === 'minkowski_converge'
            ? 1.3
            : minkVar === 'minkowski_armed'
              ? 1.15
              : 1.0;
      const isAwakened = minkRank >= WEAPON_DEFS.minkowski.maxRank;
      const effMink = getNormalizedWeaponRank('minkowski', minkRank);
      const isTrailVar = minkBranch === 'minkowski_var_trail';
      const isParadoxVar = minkBranch === 'minkowski_var_paradox';
      const minkMastery = getWeaponMasteryBonus(this.config.weaponTree, 'minkowski');
      const minkFallbackMult = this.baseVariantFallbackWeapons.has('minkowski') ? 1.12 : 1.0;
      const waveMult = (stats.hasMinkowskiSyn ? 1.25 : 1.0) * (isTrailVar ? 1.22 : 1.0) * minkMastery.areaMult;
      const baseMinkDmg =
        (14 + effMink * 6.2 + (minkBranch ? 5 : 0) + (isAwakened ? 11 : 0)) *
        0.8 *
        dmgMult *
        minkMastery.damageMult *
        minkFallbackMult *
        (isParadoxVar ? 1.28 : 1.0) *
        (minkVar === 'minkowski_converge' || minkVar === 'minkowski_implosion'
          ? 1.42
          : minkVar === 'minkowski_army'
            ? 1.48
            : 1.32);
      const cloneMaxHp = Math.max(14, Math.round(this.maxHp * 0.42 * 0.9 * ultHpMult));

      for (const [k, v] of this.minkowskiHitCooldowns) {
        if (v - dt <= 0) this.minkowskiHitCooldowns.delete(k);
        else this.minkowskiHitCooldowns.set(k, v - dt);
      }

      // Periodically summon autonomous doubles up to the level-scaled cap (+1/lv)
      this.minkowskiSpawnTimer -= dt * Math.max(0.75, reloadMult) * (1 + minkMastery.reloadBonus);
      if (this.minkowskiSpawnTimer <= 0 && this.minkowskiClones.length < MAX_CLONES) {
        const spawnCount = minkVar === 'minkowski_army' ? 2 : 1;
        const baseSpawnCd = Math.max(
          1.45,
          (4.1 - (effMink - 1) * 0.36) * (isTrailVar ? 0.8 : 1.0) * (isAwakened ? 0.85 : 1.0)
        );
        this.minkowskiSpawnTimer = baseSpawnCd;
        for (let sc = 0; sc < spawnCount && this.minkowskiClones.length < MAX_CLONES; sc++) {
          const spawnAng = this.rng() * Math.PI * 2;
          const spawnDist = 2.6 + this.rng() * 1.8;
          const rawX = this.playerX + Math.cos(spawnAng) * spawnDist;
          const rawZ = this.playerZ + Math.sin(spawnAng) * spawnDist;
          const safePos = constrainToArena(
            this.config.arenaId,
            rawX,
            rawZ,
            this.playerX,
            this.playerZ,
            0.9 * this.playerScale,
            this.arenaSeed,
            this.arenaConstrainScratch
          );
          this.minkowskiClones.push({
            id: this.nextId++,
            x: safePos.x,
            z: safePos.z,
            vx: 0,
            vz: 0,
            heading: spawnAng,
            hp: cloneMaxHp,
            maxHp: cloneMaxHp,
            primaryCd: 0.45 + this.rng() * 0.35,
            tauntCd: 0.35 + this.rng() * 0.4,
            armedCd: 0.75 + this.rng() * 0.35,
            contactHitCd: 0.35,
            pulseFlash: 0.85,
            tauntPulse: 0.9,
            rollPhase: this.rng() * Math.PI * 2,
            convergeStartX: safePos.x,
            convergeStartZ: safePos.z,
            convergeTargetX: safePos.x,
            convergeTargetZ: safePos.z,
          });
          if (this.rings.length < 44) {
            this.rings.push({
              id: this.nextId++,
              x: safePos.x,
              z: safePos.z,
              radius: 0.35,
              maxRadius: 2.3,
              life: 0.28,
              maxLife: 0.28,
              tone: 'player',
            });
          }
        }
        gameAudio.playMinkowskiPhase(false);
      }

      // Ultimate: Temporal Convergence synced charge
      let triggerConvergeBurst = false;
      if (minkVar === 'minkowski_converge' && this.minkowskiClones.length > 0) {
        if (this.minkowskiConvergeActive > 0) {
          this.minkowskiConvergeActive -= dt;
          if (this.minkowskiConvergeActive <= 0) {
            this.minkowskiConvergeActive = 0;
            this.minkowskiConvergeTimer = Math.max(2.0, 3.6 / Math.max(0.8, reloadMult));
            triggerConvergeBurst = true;
            gameAudio.playMinkowskiPhase(true);
          }
        } else {
          this.minkowskiConvergeTimer -= dt;
          if (this.minkowskiConvergeTimer <= 0) {
            this.minkowskiConvergeActive = 0.44;
            for (let i = 0; i < this.minkowskiClones.length; i++) {
              const c = this.minkowskiClones[i];
              c.convergeStartX = c.x;
              c.convergeStartZ = c.z;
              const target = this.grid.queryNearest(c.x, c.z, 26);
              c.convergeTargetX = target ? target.x : this.playerX;
              c.convergeTargetZ = target ? target.z : this.playerZ;
            }
            gameAudio.playMinkowskiPhase(false);
          }
        }
      } else {
        this.minkowskiConvergeActive = 0;
      }

      // Ultimate: Chrono Implosion synced stun blast
      let triggerImplosionNow = false;
      if (minkVar === 'minkowski_implosion' && this.minkowskiClones.length > 0) {
        this.minkowskiImplosionTimer -= dt * reloadMult;
        if (this.minkowskiImplosionTimer <= 0) {
          this.minkowskiImplosionTimer = 3.2;
          triggerImplosionNow = true;
          gameAudio.playMinkowskiPhase(true);
        }
      }

      const cloneMoveSpeed = Math.max(3.9, 7.6 * stats.speedMult * 0.62 * 0.9);
      const cloneDmgScale =
        (0.46 + effMink * 0.06 + (isAwakened ? 0.14 : 0)) * 0.8 * (isParadoxVar ? 1.2 : 1.0);
      const tauntHitR = (4.8 + effMink * 0.32) * waveMult * Math.min(1.45, areaMult);
      const primaryWeapon = this.config.startingWeapon;

      let cloneWrite = 0;
      for (let i = 0; i < this.minkowskiClones.length; i++) {
        const c = this.minkowskiClones[i];
        // Keep maxHp in sync if player upgrades Vitality mid-run
        if (c.maxHp !== cloneMaxHp) {
          const ratio = Math.max(0.05, Math.min(1, c.hp / Math.max(1, c.maxHp)));
          c.maxHp = cloneMaxHp;
          c.hp = Math.max(1, Math.round(cloneMaxHp * ratio));
        }

        if (c.hp <= 0) {
          // Clone destroyed: compact small death explosion (upgraded to larger stun blast for Chrono Implosion)
          this.spawnShards(c.x, 1.0, c.z, 'gold', 7, 0.92);
          if (minkVar === 'minkowski_implosion') {
            const deathR = 4.8 * waveMult * Math.min(1.5, areaMult);
            const dHits = this.grid.queryRadius(c.x, c.z, deathR, this.splashBuf);
            for (let k = 0; k < dHits.length; k++) {
              dHits[k].stunTimer = Math.max(dHits[k].stunTimer ?? 0, 0.75);
              this.damageEnemy(dHits[k], baseMinkDmg * 1.9, true);
            }
            this.spawnExplosion3D(c.x, c.z, deathR, 'medium', 'player');
          } else {
            const smallBlastR = 3.0 * Math.min(1.35, areaMult);
            const dHits = this.grid.queryRadius(c.x, c.z, smallBlastR, this.splashBuf);
            for (let k = 0; k < dHits.length; k++) {
              const de = dHits[k];
              this.damageEnemy(de, baseMinkDmg * 1.15, true);
              if (!this.isEnemyHeavy(de)) {
                const kdx = de.x - c.x;
                const kdz = de.z - c.z;
                const kd = Math.hypot(kdx, kdz) || 1;
                de.vx += (kdx / kd) * 6.5;
                de.vz += (kdz / kd) * 6.5;
              }
            }
            this.spawnExplosion3D(c.x, c.z, smallBlastR * 0.72, 'medium', 'player');
            if (this.rings.length < 44) {
              this.rings.push({
                id: this.nextId++,
                x: c.x,
                z: c.z,
                radius: 0.3,
                maxRadius: smallBlastR,
                life: 0.24,
                maxLife: 0.24,
                tone: 'player',
              });
            }
          }
          continue;
        }

        if (c.contactHitCd > 0) c.contactHitCd = Math.max(0, c.contactHitCd - dt);
        if (c.pulseFlash > 0) c.pulseFlash = Math.max(0, c.pulseFlash - dt * 3.2);
        if (c.tauntPulse > 0) c.tauntPulse = Math.max(0, c.tauntPulse - dt * 1.6);

        // Clones never despawn or reset with distance — they remain permanently active across the entire arena!
        // Autonomous measured rolling movement: keeps standoff distance (5.2-7.8u) while kiting & firing
        let converging = false;
        if (minkVar === 'minkowski_converge' && this.minkowskiConvergeActive > 0) {
          converging = true;
          const prog = 1 - Math.max(0, Math.min(1, this.minkowskiConvergeActive / 0.44));
          const ease = prog * prog;
          const prevX = c.x;
          const prevZ = c.z;
          c.x = c.convergeStartX + (c.convergeTargetX - c.convergeStartX) * ease;
          c.z = c.convergeStartZ + (c.convergeTargetZ - c.convergeStartZ) * ease;
          c.heading = Math.atan2(c.convergeTargetZ - c.convergeStartZ, c.convergeTargetX - c.convergeStartX);
          c.rollPhase += Math.hypot(c.x - prevX, c.z - prevZ) * 1.6;
        } else {
          const slotAng = (i / Math.max(1, this.minkowskiClones.length)) * Math.PI * 2 + this.elapsedSec * 0.16;
          const searchOriginX = this.playerX + Math.cos(slotAng) * 7.5;
          const searchOriginZ = this.playerZ + Math.sin(slotAng) * 7.5;
          const targetEnemy =
            this.grid.queryNearest(c.x, c.z, 36) ??
            this.grid.queryNearest(searchOriginX, searchOriginZ, 44);

          let desiredVx = 0;
          let desiredVz = 0;
          if (targetEnemy) {
            const tdx = targetEnemy.x - c.x;
            const tdz = targetEnemy.z - c.z;
            const tDist = Math.hypot(tdx, tdz) || 1;
            const side = (i & 1) === 0 ? 1 : -1;
            c.heading = Math.atan2(tdz, tdx);
            if (tDist > 7.8) {
              // Advance calmly into firing range
              desiredVx = (tdx / tDist) * cloneMoveSpeed;
              desiredVz = (tdz / tDist) * cloneMoveSpeed;
            } else if (tDist < 5.2) {
              // Actively backpedal & kite to keep safe standoff distance!
              const retreatScale = 0.85;
              desiredVx =
                (-tdx / tDist) * cloneMoveSpeed * retreatScale +
                (-tdz / tDist) * cloneMoveSpeed * 0.36 * side;
              desiredVz =
                (-tdz / tDist) * cloneMoveSpeed * retreatScale +
                (tdx / tDist) * cloneMoveSpeed * 0.36 * side;
            } else {
              // Hold mid-range standoff with gentle lateral strafing
              desiredVx = (-tdz / tDist) * cloneMoveSpeed * 0.45 * side;
              desiredVz = (tdx / tDist) * cloneMoveSpeed * 0.45 * side;
            }
          } else {
            // Patrol loosely at a wider radius around the player when arena is clear
            const patrolX = this.playerX + Math.cos(slotAng) * 8.2;
            const patrolZ = this.playerZ + Math.sin(slotAng) * 8.2;
            const pdx = patrolX - c.x;
            const pdz = patrolZ - c.z;
            const pDist = Math.hypot(pdx, pdz);
            if (pDist > 1.0) {
              desiredVx = (pdx / pDist) * cloneMoveSpeed * 0.78;
              desiredVz = (pdz / pDist) * cloneMoveSpeed * 0.78;
              c.heading = Math.atan2(pdz, pdx);
            }
          }

          // Clone-to-clone separation so up to 10 clones form a spaced perimeter
          for (let j = 0; j < this.minkowskiClones.length; j++) {
            if (i === j) continue;
            const other = this.minkowskiClones[j];
            if (other.hp <= 0) continue;
            const sdx = c.x - other.x;
            const sdz = c.z - other.z;
            const dSq = sdx * sdx + sdz * sdz;
            if (dSq > 0.001 && dSq < 14.44) {
              const d = Math.sqrt(dSq);
              const push = (3.8 - d) * 2.8;
              desiredVx += (sdx / d) * push;
              desiredVz += (sdz / d) * push;
            }
          }

          const steerBlend = Math.min(1, dt * 6.5);
          c.vx += (desiredVx - c.vx) * steerBlend;
          c.vz += (desiredVz - c.vz) * steerBlend;
          const prevX = c.x;
          const prevZ = c.z;
          const nextX = c.x + c.vx * dt;
          const nextZ = c.z + c.vz * dt;
          const constrained = constrainToArena(
            this.config.arenaId,
            nextX,
            nextZ,
            prevX,
            prevZ,
            0.82 * this.playerScale * ultScaleMult,
            this.arenaSeed,
            this.arenaConstrainScratch
          );
          c.x = constrained.x;
          c.z = constrained.z;
          const moved = Math.hypot(c.x - prevX, c.z - prevZ);
          c.rollPhase += moved * 1.25 + dt * 0.6;
        }

        // Simple Taunt Pulse Attack: hits adjacent foes and visually pulses aggro pull
        c.tauntCd -= dt * Math.max(0.8, reloadMult * 0.65 + 0.35);
        if (c.tauntCd <= 0) {
          const nearCount = this.grid.queryRadius(c.x, c.z, tauntHitR, this.queryBuf);
          if (nearCount.length > 0) {
            c.tauntCd = isParadoxVar ? 0.8 : 0.95;
            c.tauntPulse = 1.0;
            c.pulseFlash = 0.85;
            for (let k = 0; k < nearCount.length; k++) {
              const te = nearCount[k];
              this.damageEnemy(te, baseMinkDmg * 0.92, false);
            }
            if (this.rings.length < 44) {
              this.rings.push({
                id: this.nextId++,
                x: c.x,
                z: c.z,
                radius: 0.4,
                maxRadius: tauntHitR * 0.82,
                life: 0.26,
                maxLife: 0.26,
                tone: 'player',
              });
            }
          } else {
            c.tauntCd = 0.3;
          }
        }

        // Primary Weapon Attack: each double uses the player's starter primary weapon!
        c.primaryCd -= dt * Math.max(0.8, reloadMult);
        if (c.primaryCd <= 0) {
          if (this.projectiles.length < 210) {
            if (primaryWeapon === 'orbit') {
              const orbitR = (3.2 + (this.weaponRanks.orbit ?? 1) * 0.25) * Math.min(1.4, areaMult);
              const oHits = this.grid.queryRadius(c.x, c.z, orbitR, this.queryBuf);
              if (oHits.length > 0) {
                const orbDmg =
                  (17 + getNormalizedWeaponRank('orbit', this.weaponRanks.orbit ?? 1) * 7.5) *
                  dmgMult *
                  cloneDmgScale;
                for (let k = 0; k < oHits.length; k++) {
                  this.damageEnemy(oHits[k], orbDmg, false);
                }
                if (this.rings.length < 44) {
                  this.rings.push({
                    id: this.nextId++,
                    x: c.x,
                    z: c.z,
                    radius: 0.5,
                    maxRadius: orbitR,
                    life: 0.24,
                    maxLife: 0.24,
                    tone: 'player',
                  });
                }
                c.primaryCd = minkVar === 'minkowski_armed' ? 0.85 : 1.25;
              } else {
                c.primaryCd = 0.3;
              }
            } else if (primaryWeapon === 'minkowski') {
              const tgt = this.grid.queryNearest(c.x, c.z, 24);
              if (tgt) {
                const ang = Math.atan2(tgt.z - c.z, tgt.x - c.x);
                this.projectiles.push({
                  id: this.nextId++,
                  kind: 'familiar_bolt',
                  x: c.x,
                  z: c.z,
                  y: 0.95,
                  vx: Math.cos(ang) * 32,
                  vy: 0,
                  vz: Math.sin(ang) * 32,
                  radius: 0.48,
                  damage: baseMinkDmg * 0.88,
                  pierce: 2,
                  bouncesLeft: 0,
                  life: 1.05,
                  maxLife: 1.05,
                  spin: ang,
                  isAwakened,
                  hitIds: this.acquireHitSet(),
                  visualScale: 0.68,
                });
                c.primaryCd = isAwakened ? 0.62 : 0.85;
              } else {
                c.primaryCd = 0.25;
              }
            } else {
              const res = this.fireWeaponById(primaryWeapon, stats, false, {
                x: c.x,
                z: c.z,
                heading: c.heading,
                damageScale: cloneDmgScale,
                isClone: true,
              });
              const baseRet = typeof res === 'number' ? res : 0.9;
              c.primaryCd = Math.max(
                0.52,
                baseRet * (minkVar === 'minkowski_armed' ? 0.95 : 1.38)
              );
            }
          } else {
            c.primaryCd = 0.28;
          }
        }

        // Ultimate: Armed Reflections extra prismatic shard volley
        if (minkVar === 'minkowski_armed') {
          c.armedCd -= dt * reloadMult;
          if (c.armedCd <= 0 && this.projectiles.length < 215) {
            c.armedCd = 0.85;
            const tgt = this.grid.queryNearest(c.x, c.z, 22);
            if (tgt) {
              const ang = Math.atan2(tgt.z - c.z, tgt.x - c.x);
              this.projectiles.push({
                id: this.nextId++,
                kind: 'familiar_bolt',
                x: c.x,
                z: c.z,
                y: 1.05,
                vx: Math.cos(ang) * 32,
                vy: 0,
                vz: Math.sin(ang) * 32,
                radius: 0.52,
                damage: baseMinkDmg * 0.68,
                pierce: 2,
                bouncesLeft: 0,
                life: 1.1,
                maxLife: 1.1,
                spin: ang,
                isAwakened: true,
                hitIds: this.acquireHitSet(),
                visualScale: 0.72,
              });
            }
          }
        }

        // Ultimate: Convergence arrival fusion blast
        if (triggerConvergeBurst) {
          c.pulseFlash = 1.0;
          const fuseR = 4.6 * waveMult * Math.min(1.55, areaMult);
          const fuseHits = this.grid.queryRadius(c.x, c.z, fuseR, this.splashBuf);
          for (let k = 0; k < fuseHits.length; k++) {
            this.damageEnemy(fuseHits[k], baseMinkDmg * 1.75, true);
          }
          if (this.rings.length < 44) {
            this.rings.push({
              id: this.nextId++,
              x: c.x,
              z: c.z,
              radius: 0.45,
              maxRadius: fuseR,
              life: 0.3,
              maxLife: 0.3,
              tone: 'player',
              showSphere: true,
            });
          }
        }

        // Ultimate: Chrono Implosion synchronized blast
        if (triggerImplosionNow) {
          c.pulseFlash = 1.0;
          const impR = 4.4 * waveMult * Math.min(1.55, areaMult);
          const impHits = this.grid.queryRadius(c.x, c.z, impR, this.splashBuf);
          for (let k = 0; k < impHits.length; k++) {
            const ie = impHits[k];
            ie.stunTimer = Math.max(ie.stunTimer ?? 0, 0.7);
            this.damageEnemy(ie, baseMinkDmg * 1.85, true);
          }
          if (this.rings.length < 44) {
            this.rings.push({
              id: this.nextId++,
              x: c.x,
              z: c.z,
              radius: 0.45,
              maxRadius: impR,
              life: 0.32,
              maxLife: 0.32,
              tone: 'player',
              showSphere: true,
            });
          }
        }

        this.minkowskiClones[cloneWrite++] = c;
        this.minkowskiVisuals.push({
          x: c.x,
          z: c.z,
          heading: c.heading,
          scale: 0.86 * this.playerScale * ultScaleMult,
          alpha: converging ? 0.95 : 0.74,
          pulseFlash: c.pulseFlash,
          converging,
          isAwakened,
          hpRatio: Math.max(0, Math.min(1, c.hp / Math.max(1, c.maxHp))),
          tauntPulse: c.tauntPulse,
          rollPhase: c.rollPhase,
        });
      }
      this.minkowskiClones.length = cloneWrite;
    } else if (this.minkowskiClones.length > 0) {
      this.minkowskiClones.length = 0;
    }

    // Fractal Diapason Major Chord ultimate: active harmonic triad beams slicing enemies
    if (this.weaponUltimates.diapason === 'diapason_chord') {
      this.diapasonChordTick -= dt;
      if (this.diapasonChordTick <= 0) {
        this.diapasonChordTick = 0.28;
        this.chordTriadScratch.length = 0;
        let bestGroup = -1;
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (e.resonanceTimer && e.resonanceTimer > 0 && e.resonanceGroupId) {
            if (e.resonanceGroupId > bestGroup) bestGroup = e.resonanceGroupId;
          }
        }
        if (bestGroup > 0) {
          for (let i = 0; i < this.enemies.length && this.chordTriadScratch.length < 3; i++) {
            const e = this.enemies[i];
            if (e.resonanceTimer && e.resonanceTimer > 0 && e.resonanceGroupId === bestGroup) {
              this.chordTriadScratch.push(e);
            }
          }
          const n = this.chordTriadScratch.length;
          if (n >= 2) {
            const chordDmg =
              (this.chordTriadScratch[0].resonanceDamage ?? 24) * 0.68;
            for (let a = 0; a < n; a++) {
              const ea = this.chordTriadScratch[a];
              const eb = this.chordTriadScratch[(a + 1) % n];
              if (n === 2 && a === 1) break;
              const segDx = eb.x - ea.x;
              const segDz = eb.z - ea.z;
              const segLen = Math.hypot(segDx, segDz);
              if (segLen < 0.4 || segLen > 24) continue;
              this.beams.push({
                id: this.nextId++,
                x1: ea.x,
                z1: ea.z,
                y1: 1.05,
                x2: eb.x,
                z2: eb.z,
                y2: 1.05,
                width: 0.28,
                life: 0.26,
                maxLife: 0.26,
                kind: 'resonance_link',
                isUlt: true,
              });
              const mx = (ea.x + eb.x) * 0.5;
              const mz = (ea.z + eb.z) * 0.5;
              const near = this.grid.queryRadius(mx, mz, segLen * 0.5 + 1.2, this.queryBuf);
              const segLenSq = segLen * segLen;
              for (let k = 0; k < near.length; k++) {
                const c = near[k];
                const tProj = Math.max(0, Math.min(1, ((c.x - ea.x) * segDx + (c.z - ea.z) * segDz) / segLenSq));
                const px = ea.x + segDx * tProj;
                const pz = ea.z + segDz * tProj;
                const distSq = (c.x - px) * (c.x - px) + (c.z - pz) * (c.z - pz);
                const hitW = 0.72 + c.radius;
                if (distSq <= hitW * hitW) {
                  this.damageEnemy(c, chordDmg, false);
                }
              }
            }
          }
        }
      }
    }

    // Tick passive_echo delayed phantom triggers
    if (this.echoQueue.length > 0) {
      let ew = 0;
      for (let i = 0; i < this.echoQueue.length; i++) {
        const item = this.echoQueue[i];
        item.delay -= dt;
        if (item.delay <= 0) {
          this.fireWeaponById(item.weaponId, stats, true);
        } else {
          this.echoQueue[ew++] = item;
        }
      }
      this.echoQueue.length = ew;
    }

    // Advance rotating solar cross angle for laser_sweep
    if (this.weaponUltimates.laser === 'laser_sweep') {
      this.laserSweepAngle += dt * 1.85;
    }

    // Tick Arc static buildup charge (~0.22s electric accumulation around Tesseract before chain release)
    if (this.arcChargePending) {
      this.arcChargeTimer -= dt;
      if (this.arcChargeTimer <= 0) {
        this.arcChargePending = false;
        this.arcChargeTimer = 0;
        const fired = this.fireWeaponById('arc', stats, false);
        const echoRankArc = this.passiveRanks.passive_echo ?? 0;
        if (fired && echoRankArc > 0 && this.echoQueue.length < 16 && this.rng() < echoRankArc * 0.08) {
          this.echoQueue.push({ weaponId: 'arc', delay: 0.28 });
        }
      }
    }

    // Cooldown-driven weapons
    const echoRank = this.passiveRanks.passive_echo ?? 0;
    for (const id of WEAPON_ORDER) {
      if (id === 'orbit' || id === 'pendulum' || id === 'minkowski') continue;
      const rank = this.weaponRanks[id] ?? 0;
      if (rank <= 0) continue;

      if (id === 'arc' && this.arcChargePending) continue;

      const cd = (this.weaponCooldowns[id] ?? 0) - dt * reloadMult;
      if (cd > 0) {
        this.weaponCooldowns[id] = cd;
        continue;
      }

      if (id === 'arc') {
        const hasTarget = this.grid.queryNearest(this.playerX, this.playerZ, 34);
        if (!hasTarget) {
          this.weaponCooldowns.arc = 0.25;
          continue;
        }
        this.arcChargePending = true;
        this.arcChargeTimer = this.arcChargeMax;
        continue;
      }

      const fired = this.fireWeaponById(id, stats, false);
      if (fired && echoRank > 0 && this.echoQueue.length < 16 && this.rng() < echoRank * 0.08) {
        this.echoQueue.push({ weaponId: id, delay: 0.28 });
      }
    }
  }

  private fireWeaponById(
    id: WeaponId,
    stats: ReturnType<MonolithEngine['computeStats']>,
    isEcho: boolean,
    origin?: { x: number; z: number; heading: number; damageScale: number; isClone?: boolean }
  ): boolean | number {
    const rank = this.weaponRanks[id] ?? 0;
    if (rank <= 0) return false;
    const isClone = Boolean(origin?.isClone);
    const ox = origin ? origin.x : this.playerX;
    const oz = origin ? origin.z : this.playerZ;
    const oHeading = origin ? origin.heading : this.playerHeading;
    const isAwakened = rank >= WEAPON_DEFS[id].maxRank;
    const effRank = getNormalizedWeaponRank(id, rank);
    const branch = this.weaponVariants[id];
    const variant = this.weaponUltimates[id];
    const mastery = getWeaponMasteryBonus(this.config.weaponTree, id);
    const fallbackMult = this.baseVariantFallbackWeapons.has(id) ? 1.12 : 1.0;
    const dmgMult =
      stats.damageMult *
      mastery.damageMult *
      fallbackMult *
      (isEcho ? 0.65 : 1.0) *
      (origin?.damageScale ?? 1.0);
    const areaMult = stats.areaMult * mastery.areaMult;
    const baseDmg = (17 + effRank * 7.5 + (branch ? 5 : 0) + (isAwakened ? 13 : 0)) * dmgMult;

    const setCd = (cd: number): number => {
      const scaledCd = cd / (1 + mastery.reloadBonus);
      if (!isEcho && !isClone) {
        this.weaponCooldowns[id] = scaledCd;
        if (this.coopSession) {
          const nearTgt = this.grid.queryNearest(ox, oz, 24);
          const fireAng = nearTgt ? Math.atan2(nearTgt.z - oz, nearTgt.x - ox) : oHeading;
          const fireDist = nearTgt
            ? Math.max(2, Math.min(35, Math.hypot(nearTgt.x - ox, nearTgt.z - oz)))
            : 10;
          const tier: 0 | 1 | 2 = variant ? 2 : branch ? 1 : 0;
          if (id !== this.coopLastWeaponId) {
            this.coopSecondWeaponId = this.coopLastWeaponId;
            this.coopSecondWeaponRank = this.coopLastWeaponRank;
            this.coopSecondFireSeq = this.coopFireSeq;
            this.coopSecondFireAngle = this.coopFireAngle;
          }
          this.coopLastWeaponId = id;
          this.coopLastWeaponRank = rank;
          this.coopLastWeaponTier = tier;
          this.coopFireSeq = (this.coopFireSeq + 1) % 1000;
          this.coopFireAngle = fireAng;
          this.coopFireTargetDist = fireDist;
        }
      }
      return scaledCd;
    };

    switch (id) {
      case 'familiar': {
        const swarmVarMult = branch === 'familiar_var_swarm' ? 0.86 : 1.0;
        const artVarDmgMult = branch === 'familiar_var_artillery' ? 1.28 : 1.0;
        const baseCd =
          variant === 'familiar_interceptor'
            ? 0.46
            : variant === 'familiar_swarm'
              ? 0.52
              : variant === 'familiar_siege'
                ? 1.05
                : variant === 'familiar_artillery'
                  ? 0.92
                  : isAwakened
                    ? 0.44
                    : Math.max(0.48, 0.88 - effRank * 0.09);
        const cd = Math.max(0.34, baseCd * swarmVarMult);
        if (this.enemies.length === 0) {
          setCd(0.2);
          return isClone ? 0.25 : false;
        }
        setCd(cd);

        const cloneFamScale =
          variant === 'familiar_artillery' || variant === 'familiar_siege'
            ? 0.96
            : isAwakened
              ? 0.72
              : 0.58;
        let emitters: Array<{ x: number; y: number; z: number; angle: number; scale: number }>;
        if (isClone) {
          const cloneFamCount = Math.max(1, Math.ceil(this.familiarVisuals.length * 0.5));
          this.cloneEmitterScratch.length = 0;
          for (let idx = 0; idx < cloneFamCount; idx++) {
            const a = this.familiarAngle + idx * Math.PI;
            this.cloneEmitterScratch.push({
              x: ox + Math.cos(a) * 1.6,
              y: 1.45,
              z: oz + Math.sin(a) * 1.6,
              angle: a,
              scale: cloneFamScale,
            });
          }
          emitters = this.cloneEmitterScratch;
        } else {
          emitters = this.familiarVisuals;
        }

        const sliceBeam = (
          ax: number,
          az: number,
          bx: number,
          bz: number,
          beamW: number,
          beamDmg: number,
          isUltBeam: boolean
        ) => {
          this.beams.push({
            id: this.nextId++,
            x1: ax,
            z1: az,
            x2: bx,
            z2: bz,
            width: beamW,
            life: 0.28,
            maxLife: 0.28,
            kind: 'tether',
            isUlt: isUltBeam,
            isEcho: isEcho || isClone,
          });
          const dx = bx - ax;
          const dz = bz - az;
          const lSq = dx * dx + dz * dz || 1;
          for (let k = 0; k < this.enemies.length; k++) {
            const e = this.enemies[k];
            const t = Math.max(0, Math.min(1, ((e.x - ax) * dx + (e.z - az) * dz) / lSq));
            const px = ax + t * dx;
            const pz = az + t * dz;
            const hr = e.radius + 0.45;
            if ((e.x - px) ** 2 + (e.z - pz) ** 2 <= hr * hr) {
              this.damageEnemy(e, beamDmg, false);
            }
          }
        };

        if (variant === 'familiar_web' && emitters.length >= 2) {
          for (let f = 0; f < emitters.length; f++) {
            const fa = emitters[f];
            const fb = emitters[(f + 1) % emitters.length];
            sliceBeam(fa.x, fa.z, fb.x, fb.z, 0.36, baseDmg * 1.05, true);
          }
        } else if (variant === 'familiar_tether' || branch === 'familiar_var_tether') {
          const isFullTether = variant === 'familiar_tether';
          for (const fam of emitters) {
            sliceBeam(
              ox,
              oz,
              fam.x,
              fam.z,
              isFullTether ? 0.34 : 0.22,
              baseDmg * (isFullTether ? 0.92 : 0.52),
              isFullTether
            );
          }
        }

        const boltsPerFam = variant === 'familiar_swarm' ? 2 : 1;
        const speed =
          variant === 'familiar_interceptor'
            ? 44
            : variant === 'familiar_siege'
              ? 25
              : variant === 'familiar_artillery'
                ? 28
                : 34;
        const range = 34 * areaMult;
        const boltDmg =
          (variant === 'familiar_siege'
            ? baseDmg * 1.98
            : variant === 'familiar_artillery'
              ? baseDmg * 1.85
              : variant === 'familiar_interceptor'
                ? baseDmg * 0.88
                : variant === 'familiar_swarm'
                  ? baseDmg * 0.64
                  : baseDmg * 1.08) * artVarDmgMult;
        const boltPierce = variant === 'familiar_interceptor' ? 3 : 2;
        const boltExplode =
          variant === 'familiar_artillery' ||
          variant === 'familiar_siege' ||
          branch === 'familiar_var_artillery';

        for (let f = 0; f < emitters.length; f++) {
          const fam = emitters[f];
          const target = this.grid.queryNearest(fam.x, fam.z, range);
          const aimAng = target ? Math.atan2(target.z - fam.z, target.x - fam.x) : fam.angle;
          for (let b = 0; b < boltsPerFam; b++) {
            const spread = boltsPerFam === 2 ? (b === 0 ? -0.1 : 0.1) : 0;
            const ang = aimAng + spread;
            this.projectiles.push({
              id: this.nextId++,
              kind: 'familiar_bolt',
              x: fam.x,
              z: fam.z,
              y: fam.y,
              vy: 0,
              vx: Math.cos(ang) * speed,
              vz: Math.sin(ang) * speed,
              radius:
                (variant === 'familiar_siege'
                  ? 0.68
                  : variant === 'familiar_artillery'
                    ? 0.56
                    : variant === 'familiar_interceptor'
                      ? 0.30
                      : variant === 'familiar_swarm'
                        ? 0.31
                        : 0.36) * Math.min(1.5, areaMult),
              damage: boltDmg,
              pierce: boltPierce,
              bouncesLeft: 0,
              life: 1.2,
              maxLife: 1.2,
              spin: ang,
              isAwakened,
              variant,
              explodeOnHit: boltExplode,
              isEcho: isEcho || isClone,
              visualScale: fam.scale,
              hitIds: this.acquireHitSet(),
            });
          }
        }
        return isClone ? cd : true;
      }

      case 'lance': {
        const velMult = branch === 'lance_var_velocity' ? 0.85 : 1.0;
        const extraVolley = branch === 'lance_var_volley' ? 2 : 0;
        const baseCd =
          variant === 'lance_hypersonic'
            ? 0.64
            : isAwakened
              ? 0.68
              : Math.max(0.74, 1.24 - effRank * 0.1);
        const cd = Math.max(0.46, baseCd * velMult);
        setCd(cd);
        const count =
          (variant === 'lance_fan' ? 5 : isAwakened ? 3 : effRank >= 3 ? 2 : 1) +
          (variant === 'lance_fan' ? Math.min(2, extraVolley) : extraVolley);
        const target = this.grid.queryNearest(ox, oz, 38);
        const baseAng = target
          ? Math.atan2(target.z - oz, target.x - ox)
          : oHeading;
        const pierce =
          variant === 'lance_hypersonic'
            ? 99
            : (isAwakened ? 14 : Math.round(6 + effRank * 2)) +
              (branch === 'lance_var_velocity' ? 4 : 0) +
              (stats.hasReachSyn ? 2 : 0);
        const speed =
          (variant === 'lance_hypersonic' ? 56 : isAwakened ? 40 : 35) *
          (branch === 'lance_var_velocity' ? 1.32 : 1.0);
        // Pointe elongated (+35%) and thickened (+25%), with precision width mini-debuff on multi-shot / hypersonic ultimates
        const ultWidthDebuff =
          variant === 'lance_fan' ? 0.78 : variant === 'lance_hypersonic' ? 0.82 : 1.0;
        const widthScale = 1.25 * (1 + Math.max(0, effRank - 1) * 0.25) * ultWidthDebuff;
        const lengthScale = 1.35 * (1 + Math.max(0, effRank - 1) * 0.4);

        for (let i = 0; i < count; i++) {
          const spread = (i - (count - 1) / 2) * (variant === 'lance_fan' || extraVolley > 0 ? 0.19 : 0.14);
          const ang = baseAng + spread;
          this.projectiles.push({
            id: this.nextId++,
            kind: 'lance',
            x: ox,
            z: oz,
            y: 0.78,
            vy: 0,
            vx: Math.cos(ang) * speed,
            vz: Math.sin(ang) * speed,
            radius:
              (variant === 'lance_detonate' ? 0.85 : 0.54) *
              widthScale *
              Math.min(1.65, areaMult),
            damage:
              baseDmg *
              (variant === 'lance_detonate'
                ? 1.72
                : variant === 'lance_fan'
                  ? 1.06
                  : 1.3),
            pierce,
            bouncesLeft: (variant === 'lance_fan' ? 2 : 0) + (branch === 'lance_var_volley' ? 1 : 0),
            life: 1.35,
            maxLife: 1.35,
            spin: ang,
            isAwakened,
            variant,
            explodeOnHit: variant === 'lance_detonate',
            scaleX: widthScale,
            scaleZ: lengthScale,
            isEcho: isEcho || isClone,
            hitIds: this.acquireHitSet(),
          });
        }
        return isClone ? cd : true;
      }

      case 'laser': {
        const sweepVarMult = branch === 'laser_var_sweep' ? 0.85 : 1.0;
        const focusVarWidth = branch === 'laser_var_focus' ? 1.4 : 1.0;
        const focusVarDmg = branch === 'laser_var_focus' ? 1.22 : 1.0;
        const baseCd =
          variant === 'laser_sweep'
            ? 0.42
            : variant === 'laser_mirror'
              ? 0.88
              : isAwakened
                ? 0.78
                : Math.max(0.74, 1.15 - effRank * 0.08);
        const cd = Math.max(0.34, baseCd * sweepVarMult);
        setCd(cd);
        const extraSweepBeam = branch === 'laser_var_sweep' ? 1 : 0;
        const beamCount =
          variant === 'laser_focus'
            ? 2
            : variant === 'laser_overbeam'
              ? 3
              : variant === 'laser_sweep'
                ? 4 + extraSweepBeam
                : variant === 'laser_mirror'
                  ? 3 + extraSweepBeam
                  : isAwakened
                    ? 5
                    : Math.max(1, Math.round(effRank * 1.05)) + extraSweepBeam;
        const reach =
          36 *
          (variant === 'laser_sweep' ? 0.80 : 1.0) *
          Math.min(1.9, areaMult);
        const beamHalfW =
          (variant === 'laser_focus'
            ? 0.48
            : variant === 'laser_overbeam'
              ? 0.40
              : variant === 'laser_sweep'
                ? 0.21
                : 0.32 + effRank * 0.032) *
          focusVarWidth *
          Math.min(2.1, areaMult);

        const lockedTargets = this.laserLockedScratch;
        lockedTargets.length = 0;
        const pickedIds = this.laserPickedIds;
        pickedIds.clear();

        if (variant === 'laser_focus' || variant === 'laser_overbeam') {
          const nearAll = this.grid.queryRadius(ox, oz, 38, this.queryBuf);
          nearAll.sort((a, b) => b.hp - a.hp);
          for (let b = 0; b < Math.min(beamCount, nearAll.length); b++) {
            lockedTargets.push(nearAll[b]);
          }
        } else if (variant !== 'laser_sweep') {
          for (let b = 0; b < beamCount; b++) {
            const t = this.grid.queryNearest(ox, oz, 38, pickedIds);
            if (!t) break;
            pickedIds.add(t.id);
            lockedTargets.push(t);
          }
        }

        const baseAng =
          lockedTargets.length > 0
            ? Math.atan2(lockedTargets[0].z - oz, lockedTargets[0].x - ox)
            : oHeading;

        for (let b = 0; b < beamCount; b++) {
          let ang: number;
          if (variant === 'laser_sweep') {
            ang = this.laserSweepAngle + (isClone ? Math.PI * 0.25 : 0) + (b / beamCount) * Math.PI * 2;
          } else if (b < lockedTargets.length) {
            ang = Math.atan2(lockedTargets[b].z - oz, lockedTargets[b].x - ox);
          } else {
            ang = baseAng + (b / beamCount) * Math.PI * 2;
          }

          const x2 = ox + Math.cos(ang) * reach;
          const z2 = oz + Math.sin(ang) * reach;
          this.fireLaserSegment(
            ox,
            oz,
            x2,
            z2,
            beamHalfW,
            baseDmg *
              focusVarDmg *
              (variant === 'laser_focus'
                ? 2.05
                : variant === 'laser_overbeam'
                  ? 1.58
                  : variant === 'laser_sweep'
                    ? 0.82
                    : 1.44),
            variant === 'laser_mirror',
            reach,
            variant === 'laser_overbeam',
            isEcho || isClone
          );
        }
        if (variant !== 'laser_sweep' && !isClone) gameAudio.playLaser();
        return isClone ? cd : true;
      }

      case 'disc': {
        const isOrbitVar = branch === 'disc_var_orbit';
        const isShatterVar = branch === 'disc_var_shatter';
        const cd = isAwakened ? 0.96 : Math.max(0.98, 1.45 - effRank * 0.1);
        setCd(cd);
        const count = variant === 'disc_boomerang' ? 2 : isAwakened || effRank >= 3 ? 2 : 1;
        const bounces =
          (variant === 'disc_fractal' ? 8 : isAwakened ? 7 : Math.round(3 + effRank)) +
          (isShatterVar ? 3 : 0) +
          (stats.hasKineticSyn ? 1 : 0);
        const target = this.grid.queryNearest(ox, oz, 36);
        const baseAng = target
          ? Math.atan2(target.z - oz, target.x - ox)
          : oHeading;
        const discLife = (variant === 'disc_boomerang' ? 2.6 : 2.35) * (isOrbitVar ? 1.18 : 1.0);
        const discSpeed = isShatterVar ? 30 : 27;

        for (let i = 0; i < count; i++) {
          const ang = baseAng + (i === 1 ? 0.45 : 0);
          this.projectiles.push({
            id: this.nextId++,
            kind: 'disc',
            x: ox,
            z: oz,
            y: 0.72,
            vy: 0,
            vx: Math.cos(ang) * discSpeed,
            vz: Math.sin(ang) * discSpeed,
            radius:
              (variant === 'disc_boomerang' ? 1.08 : 0.84) *
              (isOrbitVar ? 1.25 : 1.0) *
              Math.min(1.85, areaMult),
            damage: baseDmg * 1.16 * (isShatterVar ? 1.18 : 1.0),
            pierce: bounces + 8,
            bouncesLeft: bounces,
            life: discLife,
            maxLife: discLife,
            spin: 0,
            isAwakened,
            variant,
            returnToPlayer: variant === 'disc_boomerang' || isOrbitVar || rank >= 2,
            grindTickTimer: 0,
            isEcho: isEcho || isClone,
            hitIds: this.acquireHitSet(),
          });
        }
        return isClone ? cd : true;
      }

      case 'arc': {
        const baseCd =
          variant === 'arc_overdrive'
            ? 0.82
            : variant === 'arc_storm'
              ? 0.98
              : isAwakened
                ? 0.84
                : Math.max(0.92, 1.44 - effRank * 0.1);
        const first = this.grid.queryNearest(ox, oz, 34);
        if (!first) {
          setCd(0.25);
          return isClone ? 0.28 : false;
        }
        setCd(baseCd);
        if (!isClone) gameAudio.playArc();
        const extraJumps = branch === 'arc_var_chain' ? 2 : 0;
        const jumpReach =
          (branch === 'arc_var_chain' ? 17.5 : 15) *
          (variant === 'arc_overdrive' ? 0.80 : 1.0);
        const polarDmgMult = branch === 'arc_var_polar' ? 1.18 : 1.0;
        const jumps =
          (variant === 'arc_storm'
            ? 11
            : variant === 'arc_overdrive'
              ? 8
              : isAwakened
                ? 10
                : Math.round(4 + effRank)) + extraJumps;
        const branches = variant === 'arc_overdrive' ? 3 : variant === 'arc_storm' || isAwakened ? 2 : 1;

        for (let b = 0; b < branches; b++) {
          this.chainExclude.clear();
          let currX = ox;
          let currZ = oz;
          let prevEnemy: Enemy | null = null;
          let firstInBranch: Enemy | null = null;
          let next: Enemy | null;
          if (b === 0) {
            next = first;
          } else {
            this.arcFirstExclude.clear();
            this.arcFirstExclude.add(first.id);
            next = this.grid.queryNearest(ox, oz, 34, this.arcFirstExclude);
          }

          for (let j = 0; j < jumps && next; j++) {
            if (j === 0) firstInBranch = next;
            this.chainExclude.add(next.id);
            this.beams.push({
              id: this.nextId++,
              x1: currX,
              z1: currZ,
              x2: next.x,
              z2: next.z,
              width: variant === 'arc_overdrive' ? 0.22 : 0.28,
              life: 0.18,
              maxLife: 0.18,
              kind: 'arc',
              isEcho: isEcho || isClone,
            });
            const ampMult = variant === 'arc_storm' ? 1 + j * 0.03 : Math.pow(0.93, j);
            const ultDmgMult =
              variant === 'arc_dipole'
                ? 1.24
                : variant === 'arc_skybolt'
                  ? 1.12
                  : variant === 'arc_overdrive'
                    ? 0.68
                    : variant === 'arc_storm'
                      ? 0.96
                      : 1.02;
            this.damageEnemy(
              next,
              baseDmg * polarDmgMult * ultDmgMult * ampMult,
              variant === 'arc_skybolt' || variant === 'arc_dipole'
            );
            next.stunTimer = Math.max(next.stunTimer ?? 0, variant === 'arc_storm' ? 0.55 : 0.42);
            next.slowTimer = Math.max(next.slowTimer ?? 0, 1.2);

            if (variant === 'arc_skybolt' || variant === 'arc_dipole' || branch === 'arc_var_polar') {
              const isDipole = variant === 'arc_dipole';
              const isSkybolt = variant === 'arc_skybolt';
              if (prevEnemy && prevEnemy.hp > 0 && !prevEnemy.isBoss && !next.isBoss) {
                const pullAmt = isDipole ? 0.72 : isSkybolt ? 0.58 : 0.28;
                const mx = (prevEnemy.x + next.x) * 0.5;
                const mz = (prevEnemy.z + next.z) * 0.5;
                prevEnemy.x += (mx - prevEnemy.x) * pullAmt;
                prevEnemy.z += (mz - prevEnemy.z) * pullAmt;
                next.x += (mx - next.x) * pullAmt;
                next.z += (mz - next.z) * pullAmt;
                if (isSkybolt || isDipole) {
                  this.damageEnemy(prevEnemy, baseDmg * (isDipole ? 0.75 : 0.45), false);
                }
              }
              if (isSkybolt || isDipole) {
                const shockR = (isDipole ? 4.4 : 3.6) * areaMult;
                const boltHits = this.grid.queryRadius(next.x, next.z, shockR, this.splashBuf);
                for (let s = 0; s < boltHits.length; s++) {
                  if (boltHits[s].id !== next.id) {
                    this.damageEnemy(boltHits[s], baseDmg * (isDipole ? 0.85 : 0.55), false);
                  }
                }
                this.rings.push({
                  id: this.nextId++,
                  x: next.x,
                  z: next.z,
                  radius: 0.4,
                  maxRadius: shockR,
                  life: 0.24,
                  maxLife: 0.24,
                  tone: isDipole ? 'brass' : 'player',
                  showSphere: isDipole,
                });
              }
            }

            if (
              (variant === 'arc_cage' || variant === 'arc_lattice' || branch === 'arc_var_web') &&
              j > 0
            ) {
              const wireLife = variant === 'arc_lattice' ? 4.2 : variant === 'arc_cage' ? 1.5 : 0.9;
              this.zones.push({
                id: this.nextId++,
                kind: 'tesla_wire',
                x: currX,
                z: currZ,
                tx: next.x,
                tz: next.z,
                radius: variant === 'arc_lattice' ? 1.0 : 0.85,
                damagePerTick: baseDmg * (variant === 'arc_lattice' ? 0.62 : 0.48),
                life: wireLife,
                maxLife: wireLife,
                tickTimer: 0.2,
                isAwakened: variant === 'arc_cage' || variant === 'arc_lattice',
              });
            }

            prevEnemy = next;
            currX = next.x;
            currZ = next.z;
            next = this.grid.queryNearest(currX, currZ, jumpReach, this.chainExclude);
          }

          // Arc Lattice Ultimate: closes the geometric electric loop back to the first target!
          if (variant === 'arc_lattice' && firstInBranch && prevEnemy && prevEnemy.id !== firstInBranch.id) {
            this.zones.push({
              id: this.nextId++,
              kind: 'tesla_wire',
              x: prevEnemy.x,
              z: prevEnemy.z,
              tx: firstInBranch.x,
              tz: firstInBranch.z,
              radius: 1.0,
              damagePerTick: baseDmg * 0.68,
              life: 4.2,
              maxLife: 4.2,
              tickTimer: 0.2,
              isAwakened: true,
            });
          }
        }
        return isClone ? baseCd : true;
      }

      case 'quake': {
        const mantleCdMult = branch === 'quake_var_mantle' ? 0.88 : 1.0;
        const cd = (isAwakened ? 1.15 : Math.max(1.22, 1.82 - effRank * 0.13)) * 1.28 * mantleCdMult;
        setCd(cd);
        const compressRMult = branch === 'quake_var_compress' ? 1.15 : 1.0;
        const maxR =
          (7.6 +
            effRank * 1.25 +
            (variant === 'quake_gravity'
              ? 5.0
              : variant === 'quake_triple'
                ? 2.8
                : variant === 'quake_collapse'
                  ? 3.2
                  : isAwakened
                    ? 2.0
                    : 0)) *
          compressRMult *
          Math.min(1.9, areaMult);
        const fractureDur = branch === 'quake_var_compress' ? 4.5 : 3.2;
        const hits = this.grid.queryRadius(ox, oz, maxR, this.queryBuf);
        for (let k = 0; k < hits.length; k++) {
          const e = hits[k];
          let qDmg = baseDmg * (variant === 'quake_triple' ? 1.72 : variant === 'quake_collapse' ? 1.65 : 1.48);
          if (e.isBoss || e.isElite) {
            qDmg *= variant === 'quake_collapse' ? 1.72 : 1.3;
          }
          this.damageEnemy(e, qDmg, true);
          e.fractureDebuffTimer = Math.max(e.fractureDebuffTimer ?? 0, fractureDur);
          if (variant === 'quake_gravity') {
            e.slowTimer = Math.max(e.slowTimer ?? 0, 3.5);
          }
          if (variant === 'quake_collapse') {
            e.stunTimer = Math.max(e.stunTimer ?? 0, 0.8);
          }
          if (!this.isEnemyHeavy(e)) {
            const dx = e.x - ox;
            const dz = e.z - oz;
            const d = Math.hypot(dx, dz) || 1;
            if (variant === 'quake_collapse') {
              // Implode enemies sharply inward toward the center
              const pullD = Math.min(d - 1.2, 3.6);
              if (pullD > 0) {
                e.x -= (dx / d) * pullD;
                e.z -= (dz / d) * pullD;
              }
            } else if (variant === 'quake_triple') {
              const delta = d > maxR * 0.55 ? -2.4 : 3.2;
              e.x += (dx / d) * delta;
              e.z += (dz / d) * delta;
            } else {
              e.x += (dx / d) * 1.85;
              e.z += (dz / d) * 1.85;
            }
          }
          if (variant === 'quake_echo' && this.rng() < 0.72) {
            // Reverb echo: enemy charges with energy, turns white, and detonates after 1-3s based on size
            e.reverbChargeTimer = 1.0 + this.rng() * 2.0;
            const sizeFactor = Math.max(1.0, e.radius / 0.8);
            e.reverbDamage = baseDmg * 2.0 * sizeFactor;
            e.flashTimer = Math.max(e.flashTimer, 0.3);
          }
        }

        const primaryR = maxR * 1.06;
        const echoCast = isEcho || isClone;
        this.rings.push(
          {
            id: this.nextId++,
            x: ox,
            z: oz,
            radius: 0.15,
            maxRadius: primaryR,
            life: 0.28,
            maxLife: 0.28,
            tone: echoCast ? 'echo' : variant === 'quake_collapse' ? 'brass' : 'player',
            showSphere: true,
            isEcho: echoCast,
            fadeOutDuration: 0.5,
            fadeOutTimer: 0.5,
            expandSpeed: (primaryR * 0.55) / 0.5,
          },
          {
            id: this.nextId++,
            x: ox,
            z: oz,
            radius: 0.12,
            maxRadius: maxR * 0.82,
            life: 0.34,
            maxLife: 0.34,
            tone: echoCast ? 'echo' : 'brass',
            isEcho: echoCast,
            fadeOutDuration: 0.5,
            fadeOutTimer: 0.5,
            expandSpeed: (maxR * 0.45) / 0.5,
          }
        );
        if (variant === 'quake_triple' || branch === 'quake_var_mantle') {
          const tripleR = maxR * (variant === 'quake_triple' ? 1.24 : 0.96);
          this.rings.push({
            id: this.nextId++,
            x: ox,
            z: oz,
            radius: 0.18,
            maxRadius: tripleR,
            life: 0.32,
            maxLife: 0.32,
            tone: echoCast ? 'echo' : 'player',
            showSphere: variant === 'quake_triple',
            isEcho: echoCast,
            fadeOutDuration: 0.5,
            fadeOutTimer: 0.5,
            expandSpeed: (tripleR * 0.55) / 0.5,
          });
        }
        if (!isClone) {
          this.spawnShards(ox, 0.25, oz, isAwakened ? 'brass' : 'clay', 10, 0.8);
          this.screenShake = Math.max(this.screenShake, isAwakened ? 2.4 : 1.5);
          this.distortionPulse = Math.max(this.distortionPulse, isAwakened ? 0.85 : 0.68);
          gameAudio.playHit(true);
        }
        return isClone ? cd : true;
      }

      case 'mortar': {
        // Global -33% cadence (cooldown ×1.50) + mini size/power debuffs on high-count / rapid ultimates
        const quarryCdMult = branch === 'mortar_var_quarry' ? 0.88 : 1.0;
        const quarryRMult = branch === 'mortar_var_quarry' ? 0.85 : 1.0;
        const colossusRMult = branch === 'mortar_var_colossus' ? 1.28 : 1.0;
        const colossusDmgMult = branch === 'mortar_var_colossus' ? 1.25 : 1.0;
        const baseCd =
          variant === 'mortar_barrage'
            ? 2.15
            : variant === 'mortar_rain'
              ? 2.05
              : variant === 'mortar_titan'
                ? 1.95
                : variant === 'mortar_citadel'
                  ? 2.25
                  : variant === 'mortar_barricade'
                    ? 1.85
                    : isAwakened
                      ? 1.75
                      : Math.max(1.72, (1.72 - effRank * 0.14) * 1.5);
        const cd = Math.max(1.15, baseCd * quarryCdMult);
        setCd(cd);
        const extraDrop = branch === 'mortar_var_quarry' ? 1 : 0;
        const drops =
          variant === 'mortar_barrage'
            ? 5
            : variant === 'mortar_rain'
              ? 4 + extraDrop
              : variant === 'mortar_citadel'
                ? 4 + extraDrop
                : variant === 'mortar_titan'
                  ? 1
                  : variant === 'mortar_barricade'
                    ? 2 + extraDrop
                    : (isAwakened ? 3 : effRank >= 3 ? 2 : 1) + extraDrop;
        const ultSizeMult =
          variant === 'mortar_barrage'
            ? 0.72
            : variant === 'mortar_rain'
              ? 0.76
              : variant === 'mortar_citadel'
                ? 0.94
                : variant === 'mortar_titan'
                  ? 1.52
                  : isAwakened
                    ? 1.08
                    : 1.0;
        const impactR =
          (variant === 'mortar_titan'
            ? 7.4
            : variant === 'mortar_barrage'
              ? 2.75
              : variant === 'mortar_rain'
                ? 2.95
                : variant === 'mortar_citadel'
                  ? 3.55
                  : 4.8 + effRank * 0.42) *
          quarryRMult *
          colossusRMult *
          Math.min(1.85, areaMult);
        const visualScale =
          ultSizeMult *
          quarryRMult *
          (branch === 'mortar_var_colossus' ? 1.16 : 1.0);
        const mortarDmgMult =
          variant === 'mortar_titan'
            ? 4.35
            : variant === 'mortar_barrage'
              ? 1.82
              : variant === 'mortar_rain'
                ? 1.95
                : variant === 'mortar_citadel'
                  ? 2.15
                  : 2.79;

        const nearTargets = this.grid.queryRadius(ox, oz, 24, this.queryBuf);
        let priorityTarget: Enemy | null = null;
        for (let t = 0; t < nearTargets.length; t++) {
          const cand = nearTargets[t];
          if (cand.isBoss) {
            priorityTarget = cand;
            break;
          }
          if (cand.isElite && !priorityTarget) {
            priorityTarget = cand;
          }
        }

        // Precompute perpendicular wall formation for mortar_citadel ("Rempart Fissuré")
        let wallCenterX = ox;
        let wallCenterZ = oz;
        let wallPerpX = -Math.sin(oHeading);
        let wallPerpZ = Math.cos(oHeading);
        let wallYaw = Math.atan2(Math.cos(oHeading), Math.sin(oHeading));
        if (variant === 'mortar_citadel') {
          const wallTarget = priorityTarget ?? this.grid.queryNearest(ox, oz, 26);
          let dirX = Math.cos(oHeading);
          let dirZ = Math.sin(oHeading);
          let wallDist = 7.4;
          if (wallTarget) {
            const dx = wallTarget.x - ox;
            const dz = wallTarget.z - oz;
            const d = Math.hypot(dx, dz) || 1;
            dirX = dx / d;
            dirZ = dz / d;
            // Drop the fortress wall between player and the threat pack
            wallDist = Math.max(5.2, Math.min(12.8, d * 0.62));
          }
          wallCenterX = ox + dirX * wallDist;
          wallCenterZ = oz + dirZ * wallDist;
          wallPerpX = -dirZ;
          wallPerpZ = dirX;
          wallYaw = Math.atan2(dirX, dirZ);
        }

        let anchorX = ox;
        let anchorZ = oz;
        const wallSpacing = 2.48 * visualScale;
        const centerIdx = (drops - 1) * 0.5;
        for (let i = 0; i < drops; i++) {
          let tx: number;
          let tz: number;
          if (variant === 'mortar_citadel') {
            const offset = (i - centerIdx) * wallSpacing;
            tx = wallCenterX + wallPerpX * offset;
            tz = wallCenterZ + wallPerpZ * offset;
          } else if ((variant === 'mortar_rain' || variant === 'mortar_barrage') && i > 0) {
            const nearNext = this.grid.queryNearest(anchorX, anchorZ, 18);
            const ang = nearNext
              ? Math.atan2(nearNext.z - anchorZ, nearNext.x - anchorX)
              : oHeading + (i - 2) * 0.22;
            tx = anchorX + Math.cos(ang) * 4.5;
            tz = anchorZ + Math.sin(ang) * 4.5;
          } else if (i === 0 && priorityTarget) {
            tx = priorityTarget.x + (this.rng() - 0.5) * 1.8;
            tz = priorityTarget.z + (this.rng() - 0.5) * 1.8;
          } else {
            const pick =
              nearTargets.length > 0
                ? nearTargets[Math.floor(this.rng() * nearTargets.length)]
                : this.enemies.length > 0
                  ? this.enemies[Math.floor(this.rng() * this.enemies.length)]
                  : null;
            tx = pick ? pick.x + (this.rng() - 0.5) * 3.0 : ox + (this.rng() - 0.5) * 14;
            tz = pick ? pick.z + (this.rng() - 0.5) * 3.0 : oz + (this.rng() - 0.5) * 14;
          }
          anchorX = tx;
          anchorZ = tz;

          // Spawn monoliths well above the top of the player's viewport so they visibly plummet from off-screen
          const dropHeight = Math.max(48, this.frustumHalfH * 2.45);
          const fallSpeed = variant === 'mortar_citadel' ? 115 : 92;
          const staggerSec =
            variant === 'mortar_citadel'
              ? Math.abs(i - centerIdx) * 0.055
              : i * (variant === 'mortar_barrage' ? 0.11 : 0.13);
          const startY = dropHeight + staggerSec * fallSpeed;
          const shellLife = Math.max(2.35, startY / fallSpeed + 0.65);
          this.projectiles.push({
            id: this.nextId++,
            kind: 'mortar_shell',
            x: tx,
            z: tz,
            y: startY,
            vy: -fallSpeed,
            vx: 0,
            vz: 0,
            targetX: tx,
            targetZ: tz,
            radius: impactR,
            damage: baseDmg * colossusDmgMult * mortarDmgMult,
            pierce: 1,
            bouncesLeft: 0,
            life: shellLife,
            maxLife: shellLife,
            spin: variant === 'mortar_citadel' ? wallYaw : this.rng() * Math.PI,
            isAwakened,
            variant,
            visualScale,
            isEcho: isEcho || isClone,
            hitIds: this.acquireHitSet(),
          });
        }
        return isClone ? cd : true;
      }

      case 'pylon': {
        const netCdMult = branch === 'pylon_var_network' ? 0.85 : 1.0;
        const gravRMult = branch === 'pylon_var_gravity' ? 1.2 : 1.0;
        const baseCd =
          variant === 'pylon_wall'
            ? 2.25
            : variant === 'pylon_spire'
              ? 2.35
              : isAwakened
                ? 2.55
                : Math.max(2.75, 3.55 - effRank * 0.18);
        const cd =
          Math.max(1.65, baseCd * netCdMult) * (variant === 'pylon_blackhole' ? 1.28 : 1.0);
        setCd(cd);
        const pylonRank = Math.max(1, Math.min(6, isAwakened ? 6 : Math.round(effRank)));
        const nearest = this.grid.queryNearest(ox, oz, 28);
        const desiredX = nearest ? nearest.x : ox + Math.cos(oHeading) * 7.5;
        const desiredZ = nearest ? nearest.z : oz + Math.sin(oHeading) * 7.5;

        const minSpacing = 4.8 + pylonRank * 0.45;
        const minSpacingSq = minSpacing * minSpacing;
        const isSpotClear = (cx: number, cz: number): boolean => {
          if (
            this.config.arenaId === 'colossal_island' &&
            !isOnColossalTerrain(cx, cz, 1.8, this.arenaSeed)
          ) {
            return false;
          }
          for (let zi = 0; zi < this.zones.length; zi++) {
            const existing = this.zones[zi];
            if (existing.kind !== 'pylon') continue;
            const dx = cx - existing.x;
            const dz = cz - existing.z;
            if (dx * dx + dz * dz < minSpacingSq) return false;
          }
          return true;
        };

        let px = desiredX;
        let pz = desiredZ;
        let foundSpot = isSpotClear(px, pz);
        if (!foundSpot) {
          const rings = [minSpacing * 1.1, minSpacing * 1.62, minSpacing * 2.25];
          const baseAng = oHeading + this.rng() * Math.PI * 2;
          outerSearch: for (let rIdx = 0; rIdx < rings.length; rIdx++) {
            const distR = rings[rIdx];
            for (let aStep = 0; aStep < 12; aStep++) {
              const ang = baseAng + (aStep / 12) * Math.PI * 2;
              const cx = desiredX + Math.cos(ang) * distR;
              const cz = desiredZ + Math.sin(ang) * distR;
              if (isSpotClear(cx, cz)) {
                px = cx;
                pz = cz;
                foundSpot = true;
                break outerSearch;
              }
            }
          }
        }
        if (!foundSpot) {
          const fallbackR = minSpacing * 1.45;
          for (let aStep = 0; aStep < 12; aStep++) {
            const ang = oHeading + (aStep / 12) * Math.PI * 2;
            const cx = ox + Math.cos(ang) * fallbackR;
            const cz = oz + Math.sin(ang) * fallbackR;
            if (isSpotClear(cx, cz)) {
              px = cx;
              pz = cz;
              foundSpot = true;
              break;
            }
          }
        }
        if (!foundSpot) {
          return isClone ? cd : false;
        }

        const rad = (5.0 + effRank * 0.85 + (isAwakened ? 1.5 : 0)) * gravRMult * Math.min(1.85, areaMult);

        if (variant === 'pylon_wall') {
          let prevPylon: ActiveZone | undefined;
          for (let zi = 0; zi < this.zones.length; zi++) {
            if (this.zones[zi].kind === 'pylon') {
              prevPylon = this.zones[zi];
              break;
            }
          }
          if (prevPylon) {
            this.zones.push({
              id: this.nextId++,
              kind: 'pylon_wall',
              x: prevPylon.x,
              z: prevPylon.z,
              tx: px,
              tz: pz,
              radius: 1.15,
              damagePerTick: baseDmg * 1.58,
              life: 6.5,
              maxLife: 6.5,
              tickTimer: 0.12,
              isAwakened: true,
            });
          }
        }

        this.zones.push({
          id: this.nextId++,
          kind: 'pylon',
          x: px,
          z: pz,
          tx: px,
          tz: pz,
          radius: rad,
          damagePerTick: baseDmg * (variant === 'pylon_spire' ? 1.16 : 0.96),
          life: 6.8,
          maxLife: 6.8,
          tickTimer: 0.22,
          isAwakened,
          variant,
          rank: pylonRank,
        });
        return isClone ? cd : true;
      }

      case 'scythe': {
        const bulwarkRMult = branch === 'scythe_var_bulwark' ? 1.25 : 1.0;
        const crestDmgMult = branch === 'scythe_var_crest' ? 1.24 : 1.0;
        const cd =
          variant === 'scythe_whirl'
            ? 1.65
            : (isAwakened ? 0.86 : Math.max(0.95, 1.42 - effRank * 0.1)) * 1.12;
        setCd(cd);
        const reaperBonus = stats.hasReaperSyn ? 1.2 : 1.0;
        // Full automatic targeting onto nearest enemy or densest nearby cluster (no directional aiming!)
        const baseAng =
          variant === 'scythe_whirl'
            ? oHeading
            : this.pickAutoTargetAngle(ox, oz, 34, oHeading);

        if (variant === 'scythe_whirl') {
          let swIdx = 0;
          for (let j = 0; j < this.projectiles.length; j++) {
            const existing = this.projectiles[j];
            if (
              existing.kind === 'scythe_wave' &&
              existing.variant === 'scythe_whirl' &&
              !!existing.fromClone === isClone
            ) {
              this.releaseHitSet(existing.hitIds);
            } else {
              this.projectiles[swIdx++] = existing;
            }
          }
          this.projectiles.length = swIdx;
          const orbArea = Math.min(1.45, 1 + (areaMult - 1) * 0.35);
          const orbDist = 4.6 * orbArea * reaperBonus;
          for (let k = 0; k < 3; k++) {
            const a = baseAng + (k / 3) * Math.PI * 2;
            const tangVx = -Math.sin(a) * 16;
            const tangVz = Math.cos(a) * 16;
            this.projectiles.push({
              id: this.nextId++,
              kind: 'scythe_wave',
              x: ox + Math.cos(a) * orbDist,
              z: oz + Math.sin(a) * orbDist,
              y: 0.84,
              vy: 0,
              vx: tangVx,
              vz: tangVz,
              radius: 1.76 * bulwarkRMult * Math.min(1.42, areaMult) * reaperBonus,
              damage: baseDmg * crestDmgMult * 1.56,
              pierce: 99,
              bouncesLeft: 0,
              life: 1.9,
              maxLife: 1.9,
              spin: a,
              baseAngle: 1,
              isAwakened: true,
              variant,
              isEcho: isEcho || isClone,
              fromClone: isClone,
              pushedCount: 0,
              trailHistory: [],
              hitIds: this.acquireHitSet(),
            });
          }
        } else {
          const count =
            variant === 'scythe_phantom' ? 3 : isAwakened ? 3 : effRank >= 3 ? 2 : 1;
          const speed = variant === 'scythe_phantom' ? 23 : 19;
          for (let i = 0; i < count; i++) {
            const spread = (i - (count - 1) / 2) * (variant === 'scythe_phantom' ? 0.38 : 0.34);
            const ang = baseAng + spread;
            this.projectiles.push({
              id: this.nextId++,
              kind: 'scythe_wave',
              x: ox + Math.cos(ang) * 0.5,
              z: oz + Math.sin(ang) * 0.5,
              y: 0.85,
              vy: 0,
              vx: Math.cos(ang) * speed,
              vz: Math.sin(ang) * speed,
              radius:
                (variant === 'scythe_phantom' ? 1.96 : (1.38 + effRank * 0.1) * 1.33) *
                bulwarkRMult *
                Math.min(1.55, areaMult) *
                reaperBonus,
              damage:
                baseDmg *
                crestDmgMult *
                (variant === 'scythe_execute'
                  ? 1.82
                  : variant === 'scythe_shatter'
                    ? 1.72
                    : variant === 'scythe_phantom'
                      ? 1.48
                      : 1.62),
              pierce: 99,
              bouncesLeft: 0,
              life: variant === 'scythe_phantom' ? 1.65 : 1.05,
              maxLife: variant === 'scythe_phantom' ? 1.65 : 1.05,
              spin: ang,
              baseAngle: ang,
              boomerangPhase: variant === 'scythe_phantom' ? 1 : 0,
              isAwakened,
              variant,
              isEcho: isEcho || isClone,
              fromClone: isClone,
              pushedCount: 0,
              trailHistory: [],
              hitIds: this.acquireHitSet(),
            });
          }
        }
        if (!isClone) gameAudio.playHit(false);
        return isClone ? cd : true;
      }

      case 'vortex': {
        const foldCdMult = branch === 'vortex_var_fold' ? 0.82 : 1.0;
        const horizonRMult = branch === 'vortex_var_horizon' ? 1.22 : 1.0;
        const horizonExtraLife = branch === 'vortex_var_horizon' ? 1.2 : 0;
        const cd = Math.max(2.0, (3.2 - (effRank - 1) * 0.38) * foldCdMult * 1.33);
        setCd(cd);
        const durMult = stats.hasSingularitySyn ? 1.18 : 1.0;

        let activeVortexCount = 0;
        for (let zi = 0; zi < this.zones.length; zi++) {
          const zk = this.zones[zi].kind;
          if (zk === 'vortex_rift' || zk === 'wormhole_in') activeVortexCount++;
        }
        const maxActiveVortex = 3;
        if (activeVortexCount >= maxActiveVortex) {
          return isClone ? cd : true;
        }

        const nearVortexTarget = this.grid.queryNearest(ox, oz, 22);
        const ang = nearVortexTarget
          ? Math.atan2(nearVortexTarget.z - oz, nearVortexTarget.x - ox)
          : isClone || this.hasActiveMoveInput
            ? oHeading
            : (this.cursorWorldAngle ?? oHeading);
        const startR = 1.65 * this.playerScale;
        const maxR =
          (5.0 + effRank * 0.72 + (isAwakened ? 1.5 : 0)) * horizonRMult * Math.min(1.85, areaMult);

        if (variant === 'vortex_wormhole') {
          const inX = ox + Math.cos(ang) * 7.5;
          const inZ = oz + Math.sin(ang) * 7.5;
          const outAng = ang + (this.rng() < 0.5 ? 0.85 : -0.85);
          const outX = inX + Math.cos(outAng) * 9.5;
          const outZ = inZ + Math.sin(outAng) * 9.5;
          const outId = this.nextId++;
          const inId = this.nextId++;
          const life = (5.2 + horizonExtraLife) * durMult;
          this.zones.push(
            {
              id: outId,
              kind: 'wormhole_out',
              x: outX,
              z: outZ,
              tx: outX + Math.cos(outAng) * 8,
              tz: outZ + Math.sin(outAng) * 8,
              radius: maxR * 0.85,
              startRadius: startR,
              maxRadius: maxR * 0.9,
              damagePerTick: baseDmg * 1.25,
              life,
              maxLife: life,
              tickTimer: 0.25,
              isAwakened: true,
              variant,
              linkedId: inId,
              spin: 0,
            },
            {
              id: inId,
              kind: 'wormhole_in',
              x: inX,
              z: inZ,
              tx: outX,
              tz: outZ,
              radius: maxR * 1.02,
              startRadius: startR,
              maxRadius: maxR * 1.05,
              damagePerTick: baseDmg * 0.78,
              life,
              maxLife: life,
              tickTimer: 0.22,
              isAwakened: true,
              variant,
              linkedId: outId,
              spin: 0,
            }
          );
        } else if (variant === 'vortex_binary') {
          const cx = ox + Math.cos(ang) * 6.8;
          const cz = oz + Math.sin(ang) * 6.8;
          const idA = this.nextId++;
          const idB = this.nextId++;
          const life = (5.2 + horizonExtraLife) * durMult;
          this.zones.push(
            {
              id: idA,
              kind: 'vortex_rift',
              x: cx + 2.8,
              z: cz,
              tx: cx,
              tz: cz,
              radius: startR,
              startRadius: startR,
              maxRadius: maxR * 0.92,
              damagePerTick: baseDmg * 0.85,
              life,
              maxLife: life,
              tickTimer: 0.25,
              isAwakened: true,
              variant,
              linkedId: idB,
              absorbedCount: 0,
              spin: 0,
            },
            {
              id: idB,
              kind: 'vortex_rift',
              x: cx - 2.8,
              z: cz,
              tx: cx,
              tz: cz,
              radius: startR,
              startRadius: startR,
              maxRadius: maxR * 0.92,
              damagePerTick: baseDmg * 0.85,
              life,
              maxLife: life,
              tickTimer: 0.25,
              isAwakened: true,
              variant,
              linkedId: idA,
              absorbedCount: 0,
              spin: Math.PI,
            }
          );
        } else {
          const spawnX = ox + Math.cos(ang) * 1.4;
          const spawnZ = oz + Math.sin(ang) * 1.4;
          const life =
            ((variant === 'vortex_supernova' ? 5.5 : variant === 'vortex_hawking' ? 5.0 : 4.5) +
              horizonExtraLife) *
            durMult;
          const launchSpeed = 11.5;
          this.zones.push({
            id: this.nextId++,
            kind: 'vortex_rift',
            x: spawnX,
            z: spawnZ,
            tx: Math.cos(ang) * launchSpeed,
            tz: Math.sin(ang) * launchSpeed,
            radius: startR,
            startRadius: startR,
            maxRadius: maxR,
            damagePerTick: baseDmg * 1.32,
            life,
            maxLife: life,
            tickTimer: 0.24,
            subTickTimer: variant === 'vortex_hawking' ? 0.65 : undefined,
            isAwakened,
            variant,
            absorbedCount: 0,
            spin: 0,
          });
        }
        return isClone ? cd : true;
      }

      case 'whip': {
        const isCrimsonVar = branch === 'whip_var_crimson';
        const isCycloneVar = branch === 'whip_var_cyclone';
        const baseCd =
          (variant === 'whip_tempest'
            ? 0.58
            : isAwakened
              ? 0.58
              : Math.max(0.64, 0.96 - effRank * 0.07)) *
          (isCycloneVar ? 0.84 : 1.0);
        const cd = Math.max(0.48, baseCd);
        setCd(cd);
        const lashSynMult = stats.hasLashSyn ? 1.2 : 1.0;
        const reachMult =
          (variant === 'whip_fracture'
            ? 1.28
            : variant === 'whip_blood'
              ? 1.12
              : variant === 'whip_tempest'
                ? 0.78
                : 1.0) *
          (isCycloneVar ? 1.1 : 1.0) *
          lashSynMult;
        const lashLen = Math.min(24.0, (8.6 + effRank * 1.15) * 1.18 * Math.min(1.5, areaMult) * reachMult);
        const baseConeDeg = isAwakened ? 42 : Math.min(42, 24 + (Math.max(1, effRank) - 1) * 4.5);
        const coneDeg = Math.min(54, baseConeDeg * (isCrimsonVar ? 1.14 : 1.0));
        const coneRad = (coneDeg * Math.PI) / 180;
        const tanHalfCone = Math.tan(coneRad * 0.5);
        const widthBoost = (variant === 'whip_blood' ? 1.14 : 1.0) * (isCrimsonVar ? 1.12 : 1.0);
        // Disciplined razor width so max-level lashes remain razor-sharp and readable
        const visualWidth = Math.min(
          11.2,
          Math.max(3.6, 2 * tanHalfCone * lashLen * 0.44) *
            Math.min(1.22, 0.88 + areaMult * 0.16) *
            widthBoost
        );

        // Full automatic targeting onto nearest enemy or densest cluster (no directional aiming!)
        const primaryAng = this.pickAutoTargetAngle(ox, oz, Math.max(22, lashLen + 4), oHeading);
        const angles = this.whipAnglesScratch;
        angles.length = 0;
        if (variant === 'whip_tempest') {
          this.whipTempestToggle = !this.whipTempestToggle;
          const phase = this.whipTempestToggle ? Math.PI * 0.25 : 0;
          angles.push(
            primaryAng + phase,
            primaryAng + phase + Math.PI * 0.5,
            primaryAng + phase + Math.PI,
            primaryAng + phase - Math.PI * 0.5
          );
        } else if (isCycloneVar) {
          const secondAng = this.pickAutoTargetAngle(ox, oz, Math.max(22, lashLen + 4), primaryAng + Math.PI, primaryAng);
          this.whipTempestToggle = !this.whipTempestToggle;
          const sideOff = this.whipTempestToggle ? Math.PI * 0.5 : -Math.PI * 0.5;
          angles.push(primaryAng, secondAng, primaryAng + sideOff);
        } else if (variant === 'whip_blood' || isAwakened || effRank >= 3) {
          const secondAng = this.pickAutoTargetAngle(ox, oz, Math.max(22, lashLen + 4), primaryAng + Math.PI, primaryAng);
          angles.push(primaryAng, secondAng);
        } else {
          angles.push(primaryAng);
        }

        let totalHits = 0;
        const whipDmg =
          baseDmg *
          1.3 *
          (isCrimsonVar ? 1.2 : 1.0) *
          (variant === 'whip_blood'
            ? 1.42
            : variant === 'whip_fracture'
              ? 1.38
              : variant === 'whip_tempest'
                ? 0.96
                : 1.26);

        if (!isClone) gameAudio.playWhip();
        for (let aIdx = 0; aIdx < angles.length; aIdx++) {
          const ang = angles[aIdx];
          const cosA = Math.cos(ang);
          const sinA = Math.sin(ang);
          const sideX = -sinA;
          const sideZ = cosA;
          const sweepSign = (aIdx & 1) === 0 ? 1 : -1;
          const hitCooldownMap = this.acquireCooldownMap();

          const midX = ox + cosA * (lashLen * 0.5);
          const midZ = oz + sinA * (lashLen * 0.5);
          const maxConeHalfW = tanHalfCone * lashLen * Math.min(1.22, widthBoost);
          const candidates = this.grid.queryRadius(
            midX,
            midZ,
            lashLen * 0.58 + maxConeHalfW + 1.5,
            this.queryBuf
          );
          for (let k = 0; k < candidates.length; k++) {
            const e = candidates[k];
            const rx = e.x - ox;
            const rz = e.z - oz;
            const along = rx * cosA + rz * sinA;
            if (along < -0.4 || along > lashLen + e.radius) continue;
            const across = Math.abs(rx * sideX + rz * sideZ);
            const coneHalfW =
              Math.max(1.25, tanHalfCone * Math.max(0.95, along)) * Math.min(1.22, widthBoost);
            if (across <= coneHalfW + e.radius) {
              totalHits++;
              hitCooldownMap.set(e.id, 0.34);
              const forceCrit =
                (variant === 'whip_blood' && this.rng() < 0.35) ||
                (isCrimsonVar && this.rng() < 0.2);
              this.damageEnemy(e, forceCrit ? whipDmg * 1.45 : whipDmg, forceCrit);
              if (!this.isEnemyHeavy(e)) {
                e.x += cosA * 1.45;
                e.z += sinA * 1.45;
              }
            }
          }

          this.whipSlashes.push({
            id: this.nextId++,
            x: ox,
            z: oz,
            angle: ang,
            length: lashLen,
            width: visualWidth,
            life: 0.44,
            maxLife: 0.44,
            isBlood: variant === 'whip_blood' || isCrimsonVar,
            isAwakened,
            isEcho: isEcho || isClone,
            sweepSign,
            coneRad,
            followPlayer: !isClone,
            damagePerTick: whipDmg * 0.48,
            tickTimer: 0.13,
            hitEnemyCooldowns: hitCooldownMap,
          });
          if (!isClone) {
            const apexX = ox + cosA * (lashLen * 0.88);
            const apexZ = oz + sinA * (lashLen * 0.88);
            this.spawnShards(
              apexX,
              0.92,
              apexZ,
              variant === 'whip_blood' || isCrimsonVar ? 'vermilion' : 'gold',
              4,
              0.52
            );
          }

          // Fine razor ground slash etched onto the arena floor on every whip snap (persistent burning rift on whip_fracture)
          if (!isClone && (variant === 'whip_fracture' || aIdx < 2)) {
            let activeScars = 0;
            let oldestScarIdx = -1;
            for (let zi = 0; zi < this.zones.length; zi++) {
              if (this.zones[zi].kind === 'whip_scar') {
                if (oldestScarIdx === -1) oldestScarIdx = zi;
                activeScars++;
              }
            }
            const maxScars = variant === 'whip_fracture' ? 10 : 6;
            if (activeScars >= maxScars && oldestScarIdx !== -1) {
              this.zones.copyWithin(oldestScarIdx, oldestScarIdx + 1);
              this.zones.pop();
            }
            const isFractureUlt = variant === 'whip_fracture';
            this.zones.push({
              id: this.nextId++,
              kind: 'whip_scar',
              x: ox,
              z: oz,
              tx: cosA,
              tz: sinA,
              dirAngle: ang,
              length: lashLen,
              width: Math.min(10.0, visualWidth * (isFractureUlt ? 1.15 : 0.78)),
              sweepSign,
              radius: lashLen * 0.54,
              damagePerTick: isFractureUlt ? baseDmg * 0.88 : 0,
              life: isFractureUlt ? 4.5 : 0.95,
              maxLife: isFractureUlt ? 4.5 : 0.95,
              tickTimer: 0.15,
              isAwakened: isFractureUlt,
              variant: isFractureUlt ? 'whip_fracture' : undefined,
            });
          }
        }

        if (variant === 'whip_blood' && !isClone && totalHits >= 3 && this.hp > 0 && this.hp < this.maxHp) {
          this.hp = Math.min(this.maxHp, this.hp + 2);
        }
        if (!isClone) gameAudio.playHit(false);
        return isClone ? cd : true;
      }

      case 'trail': {
        const isScorchVar = branch === 'trail_var_scorch';
        const isRibbonVar = branch === 'trail_var_ribbon';
        const baseCd =
          variant === 'trail_mirror'
            ? 1.15
            : Math.max(0.85, 1.85 - (effRank - 1) * 0.24);
        const cd = Math.max(0.72, baseCd * (isRibbonVar ? 0.8 : 1.0));
        setCd(cd);
        const wakeDurMult = (stats.hasWakeSyn ? 1.25 : 1.0) * (isRibbonVar ? 1.3 : 1.0);
        const life =
          (variant === 'trail_inferno' ? 6.6 : isAwakened ? 5.8 : 4.8 + effRank * 0.3) * wakeDurMult;
        const tileR =
          (variant === 'trail_inferno'
            ? 3.75
            : 2.75 + effRank * 0.3 + (isAwakened ? 0.55 : 0)) *
          (isScorchVar ? 1.22 : 1.0) *
          Math.min(1.75, areaMult);
        const tickDmg =
          baseDmg *
          (variant === 'trail_inferno'
            ? 1.44
            : variant === 'trail_mirror'
              ? 1.44
              : 1.24) *
          (isScorchVar ? 1.28 : 1.0);

        const backX = -Math.cos(oHeading);
        const backZ = -Math.sin(oHeading);
        const perpX = -backZ;
        const perpZ = backX;

        let trailCount = 0;
        for (let z = 0; z < this.zones.length; z++) {
          if (this.zones[z].kind === 'trail_tile') trailCount++;
        }
        if (trailCount < 28) {
          const txDir = Math.cos(oHeading);
          const tzDir = Math.sin(oHeading);
          if (variant === 'trail_mirror' || isRibbonVar) {
            const lat = variant === 'trail_mirror' ? 2.35 : 1.65;
            for (let sign = -1; sign <= 1; sign += 2) {
              this.zones.push({
                id: this.nextId++,
                kind: 'trail_tile',
                x: ox + backX * 0.55 + perpX * (lat * sign),
                z: oz + backZ * 0.55 + perpZ * (lat * sign),
                tx: txDir,
                tz: tzDir,
                radius: tileR,
                damagePerTick: tickDmg,
                life,
                maxLife: life,
                tickTimer: 0.12,
                isAwakened,
                variant,
              });
            }
          } else {
            this.zones.push({
              id: this.nextId++,
              kind: 'trail_tile',
              x: ox + backX * 0.65,
              z: oz + backZ * 0.65,
              tx: txDir,
              tz: tzDir,
              radius: tileR,
              damagePerTick: tickDmg,
              life,
              maxLife: life,
              tickTimer: 0.12,
              isAwakened,
              variant,
            });
          }
        }
        return isClone ? cd : true;
      }

      case 'star_boomerang': {
        const isSplitVar = branch === 'boomerang_var_split';
        const isNovaVar = branch === 'boomerang_var_nova';
        const baseCd =
          variant === 'boomerang_prism'
            ? 1.0
            : isAwakened
              ? 1.12
              : Math.max(1.12, 1.82 - effRank * 0.16);
        const cd = Math.max(0.88, baseCd * (isSplitVar ? 0.85 : 1.0));
        setCd(cd);
        const count = (isAwakened ? 3 : effRank >= 2 ? 2 : 1) + (isSplitVar ? 1 : 0);
        const starSpeed = 16.5;
        const starLife = 2.2;
        const starDmg =
          baseDmg *
          (variant === 'boomerang_stellar' ? 2.25 : 1.58) *
          (isNovaVar ? 1.24 : 1.0);
        const starRadius =
          (0.92 + (variant === 'boomerang_stellar' ? 0.65 : 0)) *
          (isNovaVar ? 1.28 : 1.0) *
          Math.min(1.6, areaMult);

        const target = this.grid.queryNearest(ox, oz, 24);
        const baseAng = target ? Math.atan2(target.z - oz, target.x - ox) : oHeading;
        const spread = count > 1 ? 0.3 : 0;
        const startAng = baseAng - ((count - 1) * spread) / 2;

        for (let i = 0; i < count; i++) {
          const ang = startAng + i * spread;
          this.projectiles.push({
            id: this.nextId++,
            kind: 'star_boomerang',
            x: ox,
            z: oz,
            y: 0.9,
            vx: Math.cos(ang) * starSpeed,
            vy: 0,
            vz: Math.sin(ang) * starSpeed,
            radius: starRadius,
            damage: starDmg,
            pierce: 99,
            bouncesLeft: 0,
            life: starLife,
            maxLife: starLife,
            spin: this.rng() * Math.PI * 2,
            isAwakened,
            variant,
            isEcho: isEcho || isClone,
            hitIds: this.acquireHitSet(),
            outgoing: true,
            originX: ox,
            originZ: oz,
            spinMult: stats.hasStellarSyn ? 1.2 : 1,
            returnDamageMult: (stats.hasStellarSyn ? 1.25 : 1) * (isNovaVar ? 1.25 : 1),
          });
        }
        if (!isClone) gameAudio.playHit(false);
        return isClone ? cd : true;
      }

      case 'tesseract_mines': {
        const satExtra = branch === 'mine_var_saturation' ? 1 : 0;
        const singRMult = branch === 'mine_var_singularity' ? 1.2 : 1.0;
        const cd =
          variant === 'mine_cluster'
            ? 1.55
            : isAwakened
              ? 1.36
              : Math.max(1.38, 2.22 - effRank * 0.18);
        setCd(cd);
        const count =
          (variant === 'mine_cluster' ? 5 : isAwakened ? 4 : effRank >= 2 ? 3 : 2) + satExtra;
        const blastR =
          (3.8 + effRank * 0.5 + (variant === 'mine_supernova' ? 2.8 : 0)) *
          (variant === 'mine_cluster' ? 0.76 : 1.0) *
          singRMult *
          Math.min(1.8, areaMult) *
          (stats.hasMinesSyn ? 1.25 : 1);
        const mineDmg =
          baseDmg *
          (variant === 'mine_supernova'
            ? 2.85
            : variant === 'mine_stasis'
              ? 2.85
              : variant === 'mine_relay'
                ? 2.75
                : variant === 'mine_cluster'
                  ? 2.1
                  : 2.45);
        const armDur =
          branch === 'mine_var_saturation' || stats.hasMinesSyn
            ? 0.16
            : 0.25;

        const nearMineTarget = this.grid.queryNearest(ox, oz, 7.5);
        for (let i = 0; i < count; i++) {
          let mx: number;
          let mz: number;
          if (i === 0 && nearMineTarget) {
            const mAng = Math.atan2(nearMineTarget.z - oz, nearMineTarget.x - ox);
            const mDist = Math.min(4.8, Math.hypot(nearMineTarget.x - ox, nearMineTarget.z - oz) * 0.72);
            mx = ox + Math.cos(mAng) * mDist;
            mz = oz + Math.sin(mAng) * mDist;
          } else {
            const spreadR = count > 1 ? 1.4 + this.rng() * 1.6 : 0;
            const spreadAng = (i / count) * Math.PI * 2 + this.rng() * 0.4;
            mx = ox + Math.cos(spreadAng) * spreadR;
            mz = oz + Math.sin(spreadAng) * spreadR;
          }

          this.projectiles.push({
            id: this.nextId++,
            kind: 'tesseract_mine',
            x: mx,
            z: mz,
            y: 0.55,
            vx: 0,
            vy: 0,
            vz: 0,
            radius: blastR,
            damage: mineDmg,
            pierce: 1,
            bouncesLeft: 0,
            life: 5.0,
            maxLife: 5.0,
            spin: this.rng() * Math.PI * 2,
            isAwakened,
            variant,
            isEcho: isEcho || isClone,
            hitIds: this.acquireHitSet(),
            armed: false,
            armTimer: armDur,
          });
        }
        if (!isClone) gameAudio.playHit(false);
        return isClone ? cd : true;
      }

      case 'diapason': {
        const cd = isAwakened ? 1.9 : Math.max(2.1, 3.2 - (effRank - 1) * 0.28);
        const nullExtraTarget = branch === 'diapason_var_null' ? 1 : 0;
        const targetCount =
          (variant === 'diapason_chord' ? 3 : isAwakened ? 3 : effRank >= 3 ? 2 : 1) + nullExtraTarget;
        const near = this.grid.queryRadius(ox, oz, 26, this.queryBuf);
        if (near.length === 0) {
          setCd(0.25);
          return isClone ? 0.35 : false;
        }
        setCd(cd);

        this.laserPickedIds.clear();
        this.laserLockedScratch.length = 0;
        for (let n = 0; n < targetCount; n++) {
          let best: Enemy | null = null;
          let bestScore = Infinity;
          for (let i = 0; i < near.length; i++) {
            const e = near[i];
            if (e.hp <= 0 || this.laserPickedIds.has(e.id)) continue;
            const dSq = (e.x - ox) * (e.x - ox) + (e.z - oz) * (e.z - oz);
            const penalty = e.resonanceTimer && e.resonanceTimer > 0 ? 1800 : 0;
            if (dSq + penalty < bestScore) {
              bestScore = dSq + penalty;
              best = e;
            }
          }
          if (!best) break;
          this.laserPickedIds.add(best.id);
          this.laserLockedScratch.push(best);
        }

        const chordGroup = variant === 'diapason_chord' ? ++this.diapasonChordGroupSeq : undefined;
        // Nerf Diapason direct/pulse damage by 85% (* 0.15) while extending resonance duration & chain echo propagation
        const markDur = 4.4 + effRank * 0.45 + (isAwakened ? 0.8 : 0);
        const pulseDmg = baseDmg * 0.5 * 0.15;
        for (let i = 0; i < this.laserLockedScratch.length; i++) {
          const tgt = this.laserLockedScratch[i];
          tgt.resonanceTimer = markDur;
          tgt.resonanceMaxTimer = markDur;
          tgt.resonanceTickTimer = 0.22;
          tgt.resonanceDamage = pulseDmg;
          tgt.resonanceStacks = tgt.resonanceStacks ?? 0;
          tgt.resonanceVariant = variant;
          if (chordGroup !== undefined) tgt.resonanceGroupId = chordGroup;

          this.damageEnemy(tgt, baseDmg * 0.58 * 0.15, false);
          this.beams.push({
            id: this.nextId++,
            x1: ox,
            z1: oz,
            y1: 1.3,
            x2: tgt.x,
            z2: tgt.z,
            y2: 1.0,
            width: 0.24,
            life: 0.22,
            maxLife: 0.22,
            kind: 'resonance_link',
            isUlt: isAwakened,
            isEcho: isEcho || isClone,
          });
          this.rings.push({
            id: this.nextId++,
            x: tgt.x,
            z: tgt.z,
            radius: 0.4,
            maxRadius: 2.2,
            life: 0.28,
            maxLife: 0.28,
            tone: isEcho || isClone ? 'echo' : 'player',
            isEcho: isEcho || isClone,
          });
        }
        if (!isClone) gameAudio.playDiapasonChime(0);
        return isClone ? cd : true;
      }

      case 'guillotine': {
        const cd =
          variant === 'guillotine_execute' || variant === 'guillotine_apex'
            ? 1.75
            : isAwakened
              ? 1.98
              : Math.max(1.98, 3.2 - (effRank - 1) * 0.32);
        const near = this.grid.queryRadius(ox, oz, 24, this.queryBuf);
        if (near.length === 0) {
          setCd(0.25);
          return isClone ? 0.35 : false;
        }
        setCd(cd);

        let focusX = near[0].x;
        let focusZ = near[0].z;
        let bestScore = -1;
        const sampleStep = Math.max(1, Math.floor(near.length / 18));
        for (let i = 0; i < near.length; i += sampleStep) {
          const cand = near[i];
          if (cand.hp <= 0) continue;
          let score = 0;
          if (variant === 'guillotine_execute' || variant === 'guillotine_apex') {
            score = (cand.isBoss ? 80 : cand.isElite ? 40 : 1) + cand.hp * 0.006;
          } else {
            for (let j = 0; j < near.length; j++) {
              const o = near[j];
              const dx = o.x - cand.x;
              const dz = o.z - cand.z;
              if (dx * dx + dz * dz <= 30) score += o.isBoss ? 5 : o.isElite ? 3 : 1;
            }
          }
          if (score > bestScore) {
            bestScore = score;
            focusX = cand.x;
            focusZ = cand.z;
          }
        }

        const frameVarR = branch === 'guillotine_var_frame' ? 1.22 : 1.0;
        const frameVarLock = branch === 'guillotine_var_frame' ? 0.82 : 1.0;
        const frameR =
          (4.6 + effRank * 0.55 + (isAwakened ? 1.0 : 0)) *
          frameVarR *
          (variant === 'guillotine_grid' ? 1.35 : 1.0) *
          0.67 *
          Math.min(1.68, areaMult);
        const lockDur = (stats.hasGuillotineSyn ? 0.36 : 0.42) * frameVarLock;
        const slashDmg = baseDmg * 2.55;
        this.zones.push({
          id: this.nextId++,
          kind: 'guillotine_frame',
          x: focusX,
          z: focusZ,
          tx: focusX,
          tz: focusZ,
          radius: frameR,
          damagePerTick: slashDmg,
          life: lockDur + 0.36,
          maxLife: lockDur + 0.36,
          lockDuration: lockDur,
          tickTimer: 0,
          dirAngle: 0,
          isAwakened,
          variant,
          rank,
          snapped: false,
          isGrid: variant === 'guillotine_grid',
        });
        if (!isClone) gameAudio.playGuillotineLock();
        return isClone ? cd : true;
      }

      default:
        return false;
    }
  }

  /**
   * Smart automatic targeting helper for Whip & Barrier:
   * scores nearest threats and local enemy clusters within reach (zero directional aim dependency).
   */
  private pickAutoTargetAngle(
    ox: number,
    oz: number,
    maxRange: number,
    fallbackAngle: number,
    excludeAngle?: number
  ): number {
    const near = this.grid.queryRadius(ox, oz, maxRange, this.queryBuf);
    if (near.length === 0) return fallbackAngle;

    let bestAngle = fallbackAngle;
    let bestScore = -Infinity;
    const sampleStep = Math.max(1, Math.floor(near.length / 24));
    for (let i = 0; i < near.length; i += sampleStep) {
      const cand = near[i];
      if (cand.hp <= 0) continue;
      const dx = cand.x - ox;
      const dz = cand.z - oz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.05) continue;
      const ang = Math.atan2(dz, dx);

      let excludePenalty = 0;
      if (excludeAngle !== undefined) {
        let diff = ang - excludeAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) < 0.85) excludePenalty = 8.0;
      }

      let clusterBonus = 0;
      for (let j = 0; j < near.length; j += sampleStep) {
        const o = near[j];
        if (o.id === cand.id) continue;
        const cdx = o.x - cand.x;
        const cdz = o.z - cand.z;
        if (cdx * cdx + cdz * cdz <= 28) {
          clusterBonus += o.isBoss ? 1.8 : o.isElite ? 1.1 : 0.55;
        }
      }
      const priority = cand.isBoss ? 2.4 : cand.isElite ? 1.3 : 0.0;
      const score = 18.0 / (dist + 2.8) + clusterBonus + priority - excludePenalty;
      if (score > bestScore) {
        bestScore = score;
        bestAngle = ang;
      }
    }
    return bestAngle;
  }

  private fireLaserSegment(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    beamHalfW: number,
    damage: number,
    allowMirrorSplit: boolean,
    normalReach = 36,
    overbeamShock = false,
    isEcho = false
  ): void {
    if (this.config.arenaId === 'columns_zone') {
      const colRay = raycastColumns(x1, z1, x2, z2, this.arenaSeed, 0.08, this.columnRayScratch);
      if (colRay.hit) {
        x2 = colRay.x;
        z2 = colRay.z;
        this.spawnShards(x2, 0.95, z2, 'clay', 2, 0.55);
      }
    }

    this.beams.push({
      id: this.nextId++,
      x1,
      z1,
      x2,
      z2,
      width: beamHalfW * 2,
      life: 0.24,
      maxLife: 0.24,
      kind: 'laser',
      isEcho,
    });

    const dx = x2 - x1;
    const dz = z2 - z1;
    const lSq = dx * dx + dz * dz || 1;
    const baseAng = Math.atan2(dz, dx);
    let splitsSpawned = 0;
    const maxSplitsPerBeam = 5;
    let shocksSpawned = 0;

    for (let k = 0; k < this.enemies.length; k++) {
      const e = this.enemies[k];
      const t = Math.max(0, Math.min(1, ((e.x - x1) * dx + (e.z - z1) * dz) / lSq));
      const px = x1 + t * dx;
      const pz = z1 + t * dz;
      const hitR = e.radius + beamHalfW + 0.14;
      if ((e.x - px) * (e.x - px) + (e.z - pz) * (e.z - pz) <= hitR * hitR) {
        this.damageEnemy(e, damage, overbeamShock);
        if (overbeamShock && shocksSpawned < 5) {
          shocksSpawned++;
          const shockHits = this.grid.queryRadius(e.x, e.z, 2.8, this.splashBuf);
          for (let sh = 0; sh < shockHits.length; sh++) {
            if (shockHits[sh].id !== e.id) {
              this.damageEnemy(shockHits[sh], damage * 0.45, false, true);
            }
          }
          if (this.rings.length < 48) {
            this.rings.push({
              id: this.nextId++,
              x: e.x,
              z: e.z,
              radius: 0.35,
              maxRadius: 2.8,
              life: 0.22,
              maxLife: 0.22,
              tone: isEcho ? 'echo' : 'brass',
              isEcho,
            });
          }
        }
        // Réseau Miroir: refracts up to 5 times per beam with -35% sub-beam reach & -38% sub-beam damage
        if (allowMirrorSplit && splitsSpawned < maxSplitsPerBeam) {
          splitsSpawned++;
          const subReach = normalReach * 0.65;
          for (const side of [-1, 1]) {
            const rAng = baseAng + side * (Math.PI * 0.42);
            this.fireLaserSegment(
              e.x,
              e.z,
              e.x + Math.cos(rAng) * subReach,
              e.z + Math.sin(rAng) * subReach,
              beamHalfW * 0.46,
              damage * 0.48,
              false,
              subReach,
              false,
              isEcho
            );
          }
        }
      }
    }
  }

  private updateProjectiles(dt: number, areaMult: number): void {
    let writeIdx = 0;

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      p.life -= dt;
      // Stellated Shuriken must NEVER despawn on timer expiration while returning to player center!
      const isReturningStar =
        p.kind === 'star_boomerang' && !p.outgoing && !(p.orbitPhaseTimer && p.orbitPhaseTimer > 0);
      if (isReturningStar && !p.isVisualOnly) {
        p.subTickTimer = (p.subTickTimer ?? 0) + dt;
        if (p.subTickTimer < 20.0) {
          p.life = Math.max(p.life, 0.35);
        }
      }
      if (p.life <= 0) {
        if (p.kind === 'scythe_wave' && !p.isVisualOnly) {
          this.spawnShards(p.x, p.y, p.z, p.isAwakened ? 'brass' : 'clay', 7, 0.82);
          if (p.variant === 'scythe_shatter' && this.projectiles.length < 190) {
            for (let s = 0; s < 6; s++) {
              const sAng = p.spin + (s / 6) * Math.PI * 2;
              this.projectiles.push({
                id: this.nextId++,
                kind: 'lance',
                x: p.x,
                z: p.z,
                y: 0.82,
                vy: 0,
                vx: Math.cos(sAng) * 32,
                vz: Math.sin(sAng) * 32,
                radius: 0.48 * Math.min(1.5, areaMult),
                damage: p.damage * 0.62,
                pierce: 4,
                bouncesLeft: 0,
                life: 0.72,
                maxLife: 0.72,
                spin: sAng,
                isAwakened: true,
                isMini: true,
                hitIds: this.acquireHitSet(),
              });
            }
          }
        }
        this.releaseHitSet(p.hitIds);
        continue;
      }

      if (p.kind === 'mortar_shell') {
        p.y += p.vy * dt;
        // Citadel wall monoliths drop dead-straight without spinning so they lock cleanly into a wall
        if (p.variant !== 'mortar_citadel') {
          p.spin += dt * 4;
        }
        if (p.y <= 0.45) {
          if (p.isVisualOnly) {
            this.spawnExplosion3D(p.x, p.z, p.radius, 'medium', 'player');
            this.releaseHitSet(p.hitIds);
            continue;
          }
          const hits = this.grid.queryRadius(p.x, p.z, p.radius, this.splashBuf);
          for (let k = 0; k < hits.length; k++) {
            this.damageEnemy(hits[k], p.damage, true);
          }
          if (p.variant === 'mortar_barricade' || p.variant === 'mortar_citadel') {
            const isCitadel = p.variant === 'mortar_citadel';
            const wallLife = isCitadel ? 7.5 : 4.0;
            const wallScale = p.visualScale ?? (isCitadel ? 0.94 : 1.0);
            this.zones.push({
              id: this.nextId++,
              kind: 'mortar_barrier',
              x: p.x,
              z: p.z,
              tx: p.x,
              tz: p.z,
              dirAngle: isCitadel ? p.spin : p.spin * 0.18,
              width: wallScale,
              radius: isCitadel ? Math.max(2.35, p.radius * 0.72) : p.radius * 0.85,
              damagePerTick: p.damage * (isCitadel ? 0.11 : 0.14),
              life: wallLife,
              maxLife: wallLife,
              tickTimer: 0.25,
              isAwakened: p.isAwakened,
              variant: p.variant,
            });
            // Crisp radial stone fracture debris around the planted monolith base
            this.spawnShards(p.x, 0.28, p.z, 'glitch_dark', isCitadel ? 5 : 4, 0.9);
          } else if (p.variant === 'mortar_barrage' || p.variant === 'mortar_titan') {
            const isTitan = p.variant === 'mortar_titan';
            this.zones.push({
              id: this.nextId++,
              kind: 'mortar_crater',
              x: p.x,
              z: p.z,
              tx: p.x,
              tz: p.z,
              radius: p.radius * (isTitan ? 0.95 : 0.86),
              damagePerTick: p.damage * (isTitan ? 0.16 : 0.18),
              life: isTitan ? 4.0 : 2.6,
              maxLife: isTitan ? 4.0 : 2.6,
              tickTimer: 0.28,
              isAwakened: true,
              variant: p.variant,
            });
          }
          this.spawnExplosion3D(
            p.x,
            p.z,
            p.radius,
            p.variant === 'mortar_titan' ? 'super' : 'heavy',
            'player'
          );
          this.screenShake = Math.max(this.screenShake, p.variant === 'mortar_titan' ? 4.4 : 2.8);
          this.distortionPulse = Math.max(this.distortionPulse, 0.72);
          gameAudio.playHit(true);
          this.releaseHitSet(p.hitIds);
          continue;
        }
        this.projectiles[writeIdx++] = p;
        continue;
      }

      // Stationary spinning Vortex Saw mode for disc_spin
      if (p.kind === 'disc' && p.spinStationaryTimer && p.spinStationaryTimer > 0) {
        p.spinStationaryTimer -= dt;
        p.spin += dt * 24;
        p.grindTickTimer = (p.grindTickTimer ?? 0) - dt;
        if (p.grindTickTimer <= 0) {
          p.grindTickTimer = 0.16;
          const grindHits = this.grid.queryRadius(p.x, p.z, p.radius * 1.6, this.queryBuf);
          for (let k = 0; k < grindHits.length; k++) {
            this.damageEnemy(grindHits[k], p.damage * 0.96, false);
          }
        }
        this.projectiles[writeIdx++] = p;
        continue;
      }

      // Boomerang return curve for Disc!
      if (p.kind === 'disc' && p.returnToPlayer && p.life < p.maxLife * 0.52) {
        const dx = this.playerX - p.x;
        const dz = this.playerZ - p.z;
        const d = Math.hypot(dx, dz) || 1;
        const spd = Math.hypot(p.vx, p.vz) || 24;
        p.vx += ((dx / d) * spd - p.vx) * Math.min(1, dt * 4.5);
        p.vz += ((dz / d) * spd - p.vz) * Math.min(1, dt * 4.5);
        if (d < 1.25) {
          this.releaseHitSet(p.hitIds);
          continue;
        }
      }

      // Tesseract Mine: stationary hypercube bomb arming in 0.4s and exploding on enemy contact or 5s fuse
      if (p.kind === 'tesseract_mine') {
        p.spin += dt * 2.2;
        if (p.isVisualOnly) {
          if (p.life <= dt) {
            this.spawnExplosion3D(p.x, p.z, p.radius * 0.85, 'medium', 'player');
            this.releaseHitSet(p.hitIds);
            continue;
          }
          this.projectiles[writeIdx++] = p;
          continue;
        }
        if (!p.armed) {
          p.armTimer = (p.armTimer ?? 0.4) - dt;
          if (p.armTimer <= 0) {
            p.armed = true;
          }
        }
        // Singularity Branch pre-blast micro-pull
        if (p.armed && this.weaponVariants.tesseract_mines === 'mine_var_singularity') {
          const pullHits = this.grid.queryRadius(p.x, p.z, p.radius * 0.95, this.queryBuf);
          for (let k = 0; k < pullHits.length; k++) {
            const en = pullHits[k];
            if (this.isEnemyHeavy(en)) continue;
            const pdx = p.x - en.x;
            const pdz = p.z - en.z;
            const pd = Math.hypot(pdx, pdz) || 1;
            if (pd > 0.6) {
              en.x += (pdx / pd) * 4.5 * dt;
              en.z += (pdz / pd) * 4.5 * dt;
            }
          }
        }
        let detonate = p.life <= dt;
        if (p.armed && !detonate) {
          const triggerHits = this.grid.queryRadius(p.x, p.z, 2.55, this.queryBuf);
          if (triggerHits.length > 0) {
            detonate = true;
          }
        }
        if (detonate) {
          const isStasis = p.variant === 'mine_stasis';
          const isSupernova = p.variant === 'mine_supernova';
          const isRelay = p.variant === 'mine_relay';
          const blastR = p.radius;
          const hits = this.grid.queryRadius(p.x, p.z, blastR, this.splashBuf);
          for (let k = 0; k < hits.length; k++) {
            const en = hits[k];
            this.damageEnemy(en, p.damage, isSupernova || isRelay);
            if (isStasis) {
              en.stunTimer = Math.max(en.stunTimer ?? 0, 3.6);
            }
            if (!this.isEnemyHeavy(en)) {
              const kx = en.x - p.x;
              const kz = en.z - p.z;
              const kd = Math.hypot(kx, kz) || 1;
              en.x += (kx / kd) * (isSupernova ? 3.5 : 2.0);
              en.z += (kz / kd) * (isSupernova ? 3.5 : 2.0);
            }
          }
          // Mine Relay Ultimate: arcs lightning to nearby armed mines, triggering synchronized chain blasts!
          if (isRelay) {
            for (let m = 0; m < this.projectiles.length; m++) {
              const other = this.projectiles[m];
              if (other.id === p.id || other.kind !== 'tesseract_mine' || !other.armed || other.life <= dt) continue;
              const mdx = other.x - p.x;
              const mdz = other.z - p.z;
              if (mdx * mdx + mdz * mdz <= 11.5 * 11.5) {
                other.life = Math.min(other.life, dt * 0.5);
                this.beams.push({
                  id: this.nextId++,
                  x1: p.x,
                  z1: p.z,
                  y1: 0.7,
                  x2: other.x,
                  z2: other.z,
                  y2: 0.7,
                  width: 0.34,
                  life: 0.24,
                  maxLife: 0.24,
                  kind: 'arc',
                });
              }
            }
          }
          this.spawnExplosion3D(
            p.x,
            p.z,
            isSupernova ? blastR * 1.35 : blastR,
            isSupernova ? 'super' : 'heavy',
            isStasis ? 'vermilion' : 'player'
          );
          this.screenShake = Math.max(this.screenShake, isSupernova ? 4.2 : 2.5);
          gameAudio.playHit(true);
          this.releaseHitSet(p.hitIds);
          continue;
        }
        this.projectiles[writeIdx++] = p;
        continue;
      }

      // Star Boomerang: high-speed spinning 5-pointed star cutting through enemies and curving back
      if (p.kind === 'star_boomerang') {
        p.spin += dt * 18 * (p.spinMult ?? 1);

        // Orbital Dance (boomerang_orbit): 3 rapid revolutions around dense cluster before returning
        if (p.variant === 'boomerang_orbit') {
          if (p.outgoing) {
            const cluster = this.grid.queryRadius(p.x, p.z, 3.2, this.queryBuf);
            if (p.life < p.maxLife * 0.65 || (p.life < p.maxLife * 0.85 && cluster.length >= 2)) {
              p.outgoing = false;
              p.orbitPhaseTimer = 1.05;
              p.grindTickTimer = 0.25;
              p.life = Math.max(p.life, 2.25);
              let cx = p.x;
              let cz = p.z;
              if (cluster.length > 0) {
                let sx = 0;
                let sz = 0;
                for (let c = 0; c < cluster.length; c++) {
                  sx += cluster[c].x;
                  sz += cluster[c].z;
                }
                cx = sx / cluster.length;
                cz = sz / cluster.length;
              }
              p.orbitCenterX = cx;
              p.orbitCenterZ = cz;
              p.orbitAngle = Math.atan2(p.z - cz, p.x - cx);
              p.hitIds.clear();
            }
          } else if (p.orbitPhaseTimer && p.orbitPhaseTimer > 0) {
            p.orbitPhaseTimer -= dt;
            const orbitR = 2.65 * Math.min(1.45, areaMult);
            const angRate = 17.95 * (p.spinMult ?? 1); // ~3 revolutions in 1.05s
            p.orbitAngle = (p.orbitAngle ?? 0) + dt * angRate;
            const cx = p.orbitCenterX ?? p.x;
            const cz = p.orbitCenterZ ?? p.z;
            p.x = cx + Math.cos(p.orbitAngle) * orbitR;
            p.z = cz + Math.sin(p.orbitAngle) * orbitR;
            p.vx = -Math.sin(p.orbitAngle) * 18;
            p.vz = Math.cos(p.orbitAngle) * 18;
            p.grindTickTimer = (p.grindTickTimer ?? 0) - dt;
            if (p.grindTickTimer <= 0) {
              p.grindTickTimer = 0.28;
              p.hitIds.clear();
            }
            if (p.orbitPhaseTimer <= 0) {
              p.damage *= p.returnDamageMult ?? 1;
              p.hitIds.clear();
              p.subTickTimer = 0;
            }
          } else {
            const retX = p.isVisualOnly ? (p.originX ?? this.playerX) : this.playerX;
            const retZ = p.isVisualOnly ? (p.originZ ?? this.playerZ) : this.playerZ;
            const dx = retX - p.x;
            const dz = retZ - p.z;
            const d = Math.hypot(dx, dz) || 1;
            const retAge = p.subTickTimer ?? 0;
            const spd = Math.min(42, 24 + retAge * 4.5);
            const turnK = Math.min(1, dt * (9.5 + retAge * 1.4));
            p.vx += ((dx / d) * spd - p.vx) * turnK;
            p.vz += ((dz / d) * spd - p.vz) * turnK;
            if (d < 0.72) {
              this.spawnShards(p.x, p.y, p.z, 'clay', 5, 0.45);
              this.releaseHitSet(p.hitIds);
              continue;
            }
          }
        } else if (!p.outgoing || p.life < p.maxLife * 0.5) {
          if (p.outgoing) {
            p.outgoing = false;
            p.subTickTimer = 0;
            p.hitIds.clear();
            p.damage *= p.returnDamageMult ?? 1;
            if (p.variant === 'boomerang_prism' && !p.isVisualOnly) {
              for (const sign of [-1, 1]) {
                const spd = Math.hypot(p.vx, p.vz) || 16.5;
                const baseAng = Math.atan2(this.playerZ - p.z, this.playerX - p.x);
                const subAng = baseAng + sign * 0.42;
                this.projectiles.push({
                  id: this.nextId++,
                  kind: 'star_boomerang',
                  x: p.x,
                  z: p.z,
                  y: p.y,
                  vx: Math.cos(subAng) * spd,
                  vy: 0,
                  vz: Math.sin(subAng) * spd,
                  radius: p.radius * 0.78,
                  damage: p.damage * 0.75,
                  pierce: 99,
                  bouncesLeft: 0,
                  life: p.life,
                  maxLife: p.maxLife,
                  spin: p.spin,
                  isAwakened: p.isAwakened,
                  variant: undefined,
                  hitIds: this.acquireHitSet(),
                  outgoing: false,
                  spinMult: p.spinMult,
                });
              }
            }
          }
          const retX = p.isVisualOnly ? (p.originX ?? this.playerX) : this.playerX;
          const retZ = p.isVisualOnly ? (p.originZ ?? this.playerZ) : this.playerZ;
          const dx = retX - p.x;
          const dz = retZ - p.z;
          const d = Math.hypot(dx, dz) || 1;
          const retAge = p.subTickTimer ?? 0;
          const spd = Math.min(42, 24 + retAge * 4.5);
          const turnK = Math.min(1, dt * (9.5 + retAge * 1.4));
          p.vx += ((dx / d) * spd - p.vx) * turnK;
          p.vz += ((dz / d) * spd - p.vz) * turnK;
          if (d < 0.72) {
            this.spawnShards(p.x, p.y, p.z, 'clay', 5, 0.45);
            this.releaseHitSet(p.hitIds);
            continue;
          }
        }
      }

      const prevX = p.x;
      const prevZ = p.z;

      // Portable Barrier (scythe_wave): clean 3-barrier orbit (whirl) or pushing portable wall + afterimage history
      if (p.kind === 'scythe_wave') {
        if (!p.trailHistory) p.trailHistory = [];
        const prevYaw = Math.atan2(p.vx, p.vz);
        const histScale =
          p.variant === 'scythe_whirl'
            ? Math.min(1.5, Math.max(0.86, p.radius * 0.74))
            : Math.max(0.85, p.radius * 0.85);
        const lastHist = p.trailHistory[0];
        if (!lastHist || (p.x - lastHist.x) * (p.x - lastHist.x) + (p.z - lastHist.z) * (p.z - lastHist.z) > 0.2025) {
          if (p.trailHistory.length >= 4) {
            const recycled = p.trailHistory.pop()!;
            recycled.x = p.x;
            recycled.z = p.z;
            recycled.yaw = prevYaw;
            recycled.scale = histScale;
            p.trailHistory.unshift(recycled);
          } else {
            p.trailHistory.unshift({ x: p.x, z: p.z, yaw: prevYaw, scale: histScale });
          }
        }

        if (p.variant === 'scythe_whirl') {
          const orbArea = Math.min(1.45, 1 + (areaMult - 1) * 0.35);
          const orbR = 4.6 * orbArea;
          const anchorX = p.fromClone && this.cloneTimer > 0 ? this.cloneX : this.playerX;
          const anchorZ = p.fromClone && this.cloneTimer > 0 ? this.cloneZ : this.playerZ;
          p.spin += dt * 3.8;
          p.x = anchorX + Math.cos(p.spin) * orbR;
          p.z = anchorZ + Math.sin(p.spin) * orbR;
          p.vx = -Math.sin(p.spin) * 16;
          p.vz = Math.cos(p.spin) * 16;
          if (p.subTickTimer === undefined) p.subTickTimer = 0.22;
          p.subTickTimer -= dt;
          if (p.subTickTimer <= 0) {
            p.subTickTimer = 0.22;
            p.hitIds.clear();
          }
        } else {
          if (p.variant === 'scythe_phantom') {
            if (p.life >= p.maxLife * 0.52) {
              const damp = Math.exp(-1.1 * dt);
              p.vx *= damp;
              p.vz *= damp;
            } else {
              if (p.boomerangPhase === 1) {
                p.boomerangPhase = 2;
                p.hitIds.clear();
                p.pushedCount = 0;
              }
              const retX = p.fromClone && this.cloneTimer > 0 ? this.cloneX : this.playerX;
              const retZ = p.fromClone && this.cloneTimer > 0 ? this.cloneZ : this.playerZ;
              const dx = retX - p.x;
              const dz = retZ - p.z;
              const d = Math.hypot(dx, dz) || 1;
              const retSpd = 26;
              p.vx += ((dx / d) * retSpd - p.vx) * Math.min(1, dt * 7.5);
              p.vz += ((dz / d) * retSpd - p.vz) * Math.min(1, dt * 7.5);
              if (d < 1.35) {
                this.spawnShards(p.x, p.y, p.z, p.isAwakened ? 'brass' : 'clay', 8, 0.85);
                this.releaseHitSet(p.hitIds);
                continue;
              }
            }
          }
          // Slow down proportionally to the number of enemies being pushed (portable barrier weight!)
          const slowMult = Math.max(0.24, 1 / (1 + (p.pushedCount ?? 0) * 0.14));
          p.x += p.vx * slowMult * dt;
          p.z += p.vz * slowMult * dt;
          p.spin = Math.atan2(p.vz, p.vx);
        }
      } else if (!(p.kind === 'star_boomerang' && p.orbitPhaseTimer && p.orbitPhaseTimer > 0)) {
        const moveDt = p.kind === 'enemy_orb' && this.chronosTimer > 0 ? dt * 0.2 : dt;
        p.x += p.vx * moveDt;
        p.z += p.vz * moveDt;
        if (p.kind === 'disc' || p.kind === 'enemy_orb') p.spin += moveDt * 15;
      }

      // Familiar Artillery (Prismes Relais): passing player lances duplicate through relay familiars!
      if (
        p.kind === 'lance' &&
        !p.isMini &&
        !p.isVisualOnly &&
        this.weaponUltimates.familiar === 'familiar_artillery' &&
        this.projectiles.length < 210
      ) {
        for (let fIdx = 0; fIdx < this.familiarVisuals.length; fIdx++) {
          const fam = this.familiarVisuals[fIdx];
          const relayKey = -(1000 + fIdx);
          if (p.hitIds.has(relayKey)) continue;
          const fdx = fam.x - p.x;
          const fdz = fam.z - p.z;
          if (fdx * fdx + fdz * fdz <= 1.85 * 1.85) {
            p.hitIds.add(relayKey);
            const tgt = this.grid.queryNearest(fam.x, fam.z, 26);
            const rAng = tgt
              ? Math.atan2(tgt.z - fam.z, tgt.x - fam.x)
              : Math.atan2(p.vz, p.vx) + (fIdx % 2 === 0 ? 0.22 : -0.22);
            this.projectiles.push({
              id: this.nextId++,
              kind: 'lance',
              x: fam.x,
              z: fam.z,
              y: 0.9,
              vy: 0,
              vx: Math.cos(rAng) * 44,
              vz: Math.sin(rAng) * 44,
              radius: p.radius * 0.85,
              damage: p.damage * 0.72,
              pierce: Math.max(2, Math.floor(p.pierce * 0.6)),
              bouncesLeft: 1,
              life: 0.95,
              maxLife: 0.95,
              spin: rAng,
              isAwakened: true,
              isMini: true,
              hitIds: this.acquireHitSet(relayKey),
            });
          }
        }
      }

      // Columns Zone strict projectile collision (swept raycast + circle check so fast projectiles & orbs never tunnel through pillars!)
      if (
        this.config.arenaId === 'columns_zone' &&
        !(p.kind === 'star_boomerang' && !p.outgoing) &&
        !(p.kind === 'scythe_wave' && p.variant === 'scythe_whirl')
      ) {
        const swept = raycastColumns(prevX, prevZ, p.x, p.z, this.arenaSeed, 0.08, this.columnRayScratch);
        const colCircle = !swept.hit
          ? resolveCircleColumns(
              p.x,
              p.z,
              Math.min(0.65, p.radius * 0.55),
              this.arenaSeed,
              this.arenaConstrainScratch
            )
          : null;
        if (swept.hit || (colCircle && colCircle.hit)) {
          const hitX = swept.hit ? swept.x : colCircle!.x;
          const hitZ = swept.hit ? swept.z : colCircle!.z;
          const nx = swept.hit ? swept.nx : colCircle!.nx;
          const nz = swept.hit ? swept.nz : colCircle!.nz;
          if (p.kind === 'enemy_orb') {
            this.spawnShards(hitX, Math.max(0.7, p.y), hitZ, 'vermilion', 3, 0.55);
            this.releaseHitSet(p.hitIds);
            continue;
          } else if (p.kind === 'disc' || p.bouncesLeft > 0) {
            p.x = hitX + nx * 0.12;
            p.z = hitZ + nz * 0.12;
            const dot = p.vx * nx + p.vz * nz;
            if (dot < 0) {
              p.vx -= 2 * dot * nx;
              p.vz -= 2 * dot * nz;
              p.spin = Math.atan2(p.vz, p.vx);
            }
            if (p.kind !== 'disc' && p.bouncesLeft > 0) p.bouncesLeft--;
            this.spawnShards(hitX, Math.max(0.7, p.y), hitZ, 'clay', 2, 0.45);
          } else {
            this.spawnShards(hitX, Math.max(0.7, p.y), hitZ, 'clay', 3, 0.52);
            this.releaseHitSet(p.hitIds);
            continue;
          }
        }
      }

      if (p.isVisualOnly) {
        this.projectiles[writeIdx++] = p;
        continue;
      }

      if (p.kind === 'enemy_orb') {
        if (p.homingPlayer && p.life > 0.4) {
          const moveDt = this.chronosTimer > 0 ? dt * 0.2 : dt;
          const curSpd = Math.hypot(p.vx, p.vz) || 6.5;
          const curAng = Math.atan2(p.vz, p.vx);
          const desiredAng = Math.atan2(this.playerZ - p.z, this.playerX - p.x);
          let diff = desiredAng - curAng;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = (p.homingTurnRate ?? 1.55) * moveDt;
          const nextAng = curAng + Math.max(-maxTurn, Math.min(maxTurn, diff));
          p.vx = Math.cos(nextAng) * curSpd;
          p.vz = Math.sin(nextAng) * curSpd;
        }
        const pdx = this.playerX - p.x;
        const pdz = this.playerZ - p.z;
        const hitR = p.radius + 0.72 * this.playerScale;
        if (pdx * pdx + pdz * pdz <= hitR * hitR) {
          this.takePlayerHit(p.damage, p.x, p.z);
          this.releaseHitSet(p.hitIds);
          continue;
        }
        // Autonomous Minkowski doubles can intercept and tank enemy projectiles
        if (this.minkowskiClones.length > 0) {
          let blockedByClone = false;
          const cloneHitR = p.radius + 0.88 * this.playerScale * this.getMinkowskiScaleMult();
          const cloneHitRSq = cloneHitR * cloneHitR;
          for (let ci = 0; ci < this.minkowskiClones.length; ci++) {
            const cl = this.minkowskiClones[ci];
            if (cl.hp <= 0) continue;
            const cdx = cl.x - p.x;
            const cdz = cl.z - p.z;
            if (cdx * cdx + cdz * cdz <= cloneHitRSq) {
              cl.hp -= p.damage;
              cl.pulseFlash = 1.0;
              this.spawnShards(cl.x, 1.0, cl.z, 'gold', 2, 0.65);
              blockedByClone = true;
              break;
            }
          }
          if (blockedByClone) {
            this.releaseHitSet(p.hitIds);
            continue;
          }
        }
        // Planted Monolith walls (Rempart Fissuré / Murs Résonants) intercept incoming enemy orbs
        let blockedByWall = false;
        for (let zi = 0; zi < this.zones.length; zi++) {
          const bz = this.zones[zi];
          if (bz.kind !== 'mortar_barrier' || bz.life <= 0) continue;
          const wallScale = bz.width ?? 1.0;
          const blockR = (bz.variant === 'mortar_citadel' ? 1.72 : 1.42) * wallScale + p.radius;
          const bdx = p.x - bz.x;
          const bdz = p.z - bz.z;
          if (bdx * bdx + bdz * bdz <= blockR * blockR) {
            this.spawnShards(p.x, Math.max(0.7, p.y), p.z, 'clay', 3, 0.72);
            blockedByWall = true;
            break;
          }
        }
        if (blockedByWall) {
          this.releaseHitSet(p.hitIds);
          continue;
        }
        this.projectiles[writeIdx++] = p;
        continue;
      }

      const nearby = this.grid.queryRadius(p.x, p.z, p.radius + 2.4, this.queryBuf);
      let consumed = false;

      // Disc saws continuously with rapid grind ticks instead of single-hit exclusion
      if (p.kind === 'disc') {
        p.grindTickTimer = (p.grindTickTimer ?? 0) - dt;
        const canGrind = p.grindTickTimer <= 0;
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          const dx = e.x - p.x;
          const dz = e.z - p.z;
          const hitR = e.radius + p.radius;
          if (dx * dx + dz * dz <= hitR * hitR) {
            if (!p.hitIds.has(e.id) || canGrind) {
              p.hitIds.add(e.id);
              p.grindTickTimer = 0.22;
              this.damageEnemy(e, p.damage, p.isAwakened);

              if (p.variant === 'disc_spin' && !p.spinStationaryTimer) {
                p.spinStationaryTimer = 2.4;
                p.life = Math.max(p.life, 2.45);
                p.vx = 0;
                p.vz = 0;
                break;
              }

              if (p.bouncesLeft > 0) {
                p.bouncesLeft--;
                if (p.variant === 'disc_fractal' && !p.isMini && this.projectiles.length < 180) {
                  for (const side of [-0.7, 0.7]) {
                    const baseA = Math.atan2(p.vz, p.vx) + side;
                    this.projectiles.push({
                      id: this.nextId++,
                      kind: 'disc',
                      x: p.x,
                      z: p.z,
                      y: 0.72,
                      vy: 0,
                      vx: Math.cos(baseA) * 28,
                      vz: Math.sin(baseA) * 28,
                      radius: 0.48 * areaMult,
                      damage: p.damage * 0.55,
                      pierce: 4,
                      bouncesLeft: 2,
                      life: 0.9,
                      maxLife: 0.9,
                      spin: 0,
                      isAwakened: true,
                      isMini: true,
                      hitIds: this.acquireHitSet(e.id),
                    });
                  }
                }
                const next = this.grid.queryNearest(p.x, p.z, 16 * areaMult, p.hitIds);
                if (next) {
                  const ang = Math.atan2(next.z - p.z, next.x - p.x);
                  const spd = Math.hypot(p.vx, p.vz) || 24;
                  p.vx = Math.cos(ang) * spd;
                  p.vz = Math.sin(ang) * spd;
                }
              }
            }
          }
        }
      } else if (p.kind === 'scythe_wave') {
        // Portable Barrier: exact thin 90° arc-band hitbox matching the 3D crystal arc 1:1
        const spd = Math.hypot(p.vx, p.vz) || 1;
        const slowMult =
          p.variant === 'scythe_whirl' ? 1.0 : Math.max(0.24, 1 / (1 + (p.pushedCount ?? 0) * 0.14));
        const pushDirX = p.vx / spd;
        const pushDirZ = p.vz / spd;
        const sideDirX = -pushDirZ;
        const sideDirZ = pushDirX;
        const pushStep = Math.min(0.68, spd * slowMult * dt * 1.25);

        const sScale =
          p.variant === 'scythe_whirl'
            ? Math.min(1.55, Math.max(0.95, p.radius * 0.85))
            : Math.max(0.92, p.radius * 0.92);
        const arcCenterX = p.x - pushDirX * (1.12 * sScale);
        const arcCenterZ = p.z - pushDirZ * (1.12 * sScale);
        const rMid = 1.24 * sScale;
        const bandHalf = 0.22 * sScale;

        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          const rx = e.x - arcCenterX;
          const rz = e.z - arcCenterZ;
          const fwd = rx * pushDirX + rz * pushDirZ;
          if (fwd <= 0) continue;
          const lat = rx * sideDirX + rz * sideDirZ;
          const distFromArcCenter = Math.hypot(fwd, lat);
          const radialTouch = Math.abs(distFromArcCenter - rMid) <= bandHalf + e.radius * 0.68;
          const angOffset = Math.abs(Math.atan2(lat, fwd));
          const maxAng = Math.PI * 0.25 + (e.radius * 0.45) / Math.max(0.65, rMid);

          if (radialTouch && angOffset <= maxAng) {
            // Physical wall shove (continuous while in contact with the moving barrier!)
            if (!this.isEnemyHeavy(e)) {
              const weight = 1.0;
              const candX = e.x + pushDirX * pushStep * weight;
              const candZ = e.z + pushDirZ * pushStep * weight;
              const cRes = constrainToArena(
                this.config.arenaId,
                candX,
                candZ,
                e.x,
                e.z,
                e.radius * 0.72,
                this.arenaSeed,
                this.arenaConstrainScratch
              );
              e.x = cRes.x;
              e.z = cRes.z;
            }

            if (!p.hitIds.has(e.id)) {
              p.hitIds.add(e.id);
              if (p.variant !== 'scythe_whirl') {
                p.pushedCount = (p.pushedCount ?? 0) + (e.modifier === 'big' ? 3 : 1);
              }
              this.damageEnemy(e, p.damage, p.isAwakened);
              if (this.weaponVariants.scythe === 'scythe_var_crest') {
                e.fractureDebuffTimer = Math.max(e.fractureDebuffTimer ?? 0, 2.8);
              }
              if (p.variant === 'scythe_shatter' && e.hp <= 0 && this.projectiles.length < 190) {
                for (let s = 0; s < 4; s++) {
                  const sAng = p.spin + (s / 4) * Math.PI * 2;
                  this.projectiles.push({
                    id: this.nextId++,
                    kind: 'lance',
                    x: e.x,
                    z: e.z,
                    y: 0.82,
                    vy: 0,
                    vx: Math.cos(sAng) * 32,
                    vz: Math.sin(sAng) * 32,
                    radius: 0.46 * Math.min(1.5, areaMult),
                    damage: p.damage * 0.55,
                    pierce: 3,
                    bouncesLeft: 0,
                    life: 0.65,
                    maxLife: 0.65,
                    spin: sAng,
                    isAwakened: true,
                    isMini: true,
                    hitIds: this.acquireHitSet(e.id),
                  });
                }
              }

              // Mur d'Exécution: execute non-boss enemies below 30% HP in a chain shockwave!
              if (
                p.variant === 'scythe_execute' &&
                !e.isBoss &&
                e.hp > 0 &&
                e.hp < e.maxHp * 0.3
              ) {
                e.hp = 0;
                const execR = 4.2 * Math.min(1.6, areaMult);
                const execHits = this.grid.queryRadius(e.x, e.z, execR, this.splashBuf);
                for (let eh = 0; eh < execHits.length; eh++) {
                  if (execHits[eh].id !== e.id) {
                    this.damageEnemy(execHits[eh], p.damage * 0.65, true, true);
                  }
                }
                this.spawnExplosion3D(e.x, e.z, execR, 'medium', 'player');
              }
            }
          }
        }
      } else {
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (p.hitIds.has(e.id)) continue;
          const dx = e.x - p.x;
          const dz = e.z - p.z;
          const hitR = e.radius + p.radius;
          if (dx * dx + dz * dz <= hitR * hitR) {
            p.hitIds.add(e.id);
            this.damageEnemy(e, p.damage, p.isAwakened);

            if (p.kind === 'star_boomerang' && p.variant === 'boomerang_stellar' && !this.isEnemyHeavy(e)) {
              const kd = Math.hypot(dx, dz) || 1;
              const candX = e.x + (dx / kd) * 2.4;
              const candZ = e.z + (dz / kd) * 2.4;
              const cRes = constrainToArena(
                this.config.arenaId,
                candX,
                candZ,
                e.x,
                e.z,
                e.radius * 0.72,
                this.arenaSeed,
                this.arenaConstrainScratch
              );
              e.x = cRes.x;
              e.z = cRes.z;
            }

            if (p.explodeOnHit) {
              const isSiege = p.variant === 'familiar_siege';
              const blastR = (isSiege ? 5.0 : 3.8) * areaMult;
              const blastHits = this.grid.queryRadius(e.x, e.z, blastR, this.splashBuf);
              for (let bh = 0; bh < blastHits.length; bh++) {
                if (blastHits[bh].id !== e.id) {
                  this.damageEnemy(
                    blastHits[bh],
                    p.damage * (isSiege ? 0.78 : p.variant === 'lance_detonate' ? 0.72 : 0.6),
                    isSiege,
                    true
                  );
                }
              }
              this.rings.push({
                id: this.nextId++,
                x: e.x,
                z: e.z,
                radius: 0.4,
                maxRadius: blastR,
                life: isSiege ? 0.3 : 0.22,
                maxLife: isSiege ? 0.3 : 0.22,
                tone: isSiege ? 'brass' : 'player',
                showSphere: isSiege,
              });
            }

            if (p.kind === 'lance' && p.bouncesLeft > 0) {
              p.bouncesLeft--;
              const next = this.grid.queryNearest(p.x, p.z, 16 * areaMult, p.hitIds);
              if (next) {
                const ang = Math.atan2(next.z - p.z, next.x - p.x);
                const spd = Math.hypot(p.vx, p.vz) || 35;
                p.vx = Math.cos(ang) * spd;
                p.vz = Math.sin(ang) * spd;
              }
            }

            p.pierce--;
            if (p.pierce <= 0) {
              consumed = true;
              break;
            }
          }
        }
      }

      if (!consumed) {
        this.projectiles[writeIdx++] = p;
      } else {
        this.releaseHitSet(p.hitIds);
      }
    }
    this.projectiles.length = writeIdx;
  }

  private updateZones(dt: number): void {
    let writeIdx = 0;
    const enemyDt = this.chronosTimer > 0 ? dt * 0.2 : dt;

    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i];
      const isEnemyTelegraph =
        z.kind === 'boss_slam_telegraph' ||
        z.kind === 'enemy_laser_telegraph' ||
        z.kind === 'boss_cleave_telegraph' ||
        z.kind === 'boss_pull_well' ||
        z.kind === 'boss_pillar_obstacle';
      const zDt = isEnemyTelegraph ? enemyDt : dt;
      z.life -= zDt;
      z.tickTimer -= zDt;

      if (z.kind === 'boss_fracture_scar' || z.isVisualOnly) {
        if (z.life > 0) this.zones[writeIdx++] = z;
        continue;
      }

      if (z.kind === 'boss_slam_telegraph') {
        if (z.jumpSourceEnemyId !== undefined) {
          const jumper = this.enemyById.get(z.jumpSourceEnemyId);
          if (jumper && jumper.hp > 0) {
            if (z.life > 0) {
              const prog = 1 - Math.max(0, z.life) / Math.max(0.01, z.maxLife);
              jumper.jumpHeight = Math.sin(prog * Math.PI) * 7.4;
              const lerpAlpha = Math.min(1, (zDt / Math.max(0.016, z.life + zDt)) * 1.45);
              jumper.x += (z.x - jumper.x) * lerpAlpha;
              jumper.z += (z.z - jumper.z) * lerpAlpha;
            } else {
              jumper.jumpHeight = 0;
              jumper.x = z.x;
              jumper.z = z.z;
            }
          }
        }
        // Tense ground tremor rumble in the final 0.38s before catastrophic boss impact
        if (z.life > 0 && z.life < 0.38 && z.isDevastating) {
          const tremor = 1 - z.life / 0.38;
          this.screenShake = Math.max(this.screenShake, 0.36 + tremor * 0.62);
        }
        if (z.life <= 0) {
          const innerSafe = z.innerSafeRadius ?? 0;
          const isDev = !!z.isDevastating;
          const isJump = z.jumpSourceEnemyId !== undefined;

          this.rings.push({
            id: this.nextId++,
            x: z.x,
            z: z.z,
            radius: Math.max(0.9, innerSafe > 0 ? innerSafe : 0.9),
            maxRadius: z.radius * (isDev ? 1.28 : 1.12),
            life: isDev ? 0.54 : 0.45,
            maxLife: isDev ? 0.54 : 0.45,
            tone: 'vermilion',
            showSphere: isDev && innerSafe <= 0,
          });
          if (isDev) {
            // Secondary obsidian shockwave ring + lingering crimson-cracked ground fracture scar + 3D volcanic explosions + flying stone debris!
            this.rings.push({
              id: this.nextId++,
              x: z.x,
              z: z.z,
              radius: Math.max(0.7, innerSafe > 0 ? innerSafe * 0.95 : 0.7),
              maxRadius: z.radius * 1.06,
              life: 0.36,
              maxLife: 0.36,
              tone: 'dark',
            });
            this.zones.push({
              id: this.nextId++,
              kind: 'boss_fracture_scar',
              x: z.x,
              z: z.z,
              tx: z.x,
              tz: z.z,
              radius: z.radius * 1.24,
              innerSafeRadius: innerSafe,
              damagePerTick: 0,
              life: 6.0,
              maxLife: 6.0,
              tickTimer: 99,
              isAwakened: true,
              isDevastating: true,
            });
            if (innerSafe > 0) {
              const midR = (innerSafe + z.radius) * 0.52;
              for (let ex = 0; ex < 4; ex++) {
                const ea = (ex / 4) * Math.PI * 2 + 0.35;
                this.spawnExplosion3D(
                  z.x + Math.cos(ea) * midR,
                  z.z + Math.sin(ea) * midR,
                  Math.max(3.6, (z.radius - innerSafe) * 0.65),
                  'heavy',
                  'vermilion'
                );
              }
            } else {
              this.spawnExplosion3D(z.x, z.z, z.radius * 1.15, 'super', 'vermilion');
            }
            const debrisCount = Math.max(7, Math.round((isJump ? 22 : 16) * this.shardBudgetScale));
            this.spawnShards(z.x, 0.85, z.z, 'vermilion', Math.ceil(debrisCount * 0.55), isJump ? 1.55 : 1.32);
            this.spawnShards(z.x, 0.65, z.z, 'clay', Math.floor(debrisCount * 0.45), isJump ? 1.45 : 1.2);
            this.screenShake = Math.max(this.screenShake, isJump ? 7.8 : 6.4);
            this.distortionPulse = Math.max(this.distortionPulse, 1.0);
            gameAudio.playGuillotineSnap(true);
            gameAudio.playHit(true);
          } else {
            this.screenShake = Math.max(this.screenShake, z.isAwakened ? 5.6 : 3.2);
            this.distortionPulse = Math.max(this.distortionPulse, z.isAwakened ? 0.9 : 0.45);
            gameAudio.playHit(true);
          }

          const pDist = Math.hypot(this.playerX - z.x, this.playerZ - z.z);
          if (pDist <= z.radius && pDist >= innerSafe) {
            const hitDmg = isDev
              ? Math.max(z.damagePerTick, Math.round(this.maxHp * (isJump ? 0.72 : 0.62)))
              : z.damagePerTick;
            this.takePlayerHit(hitDmg, z.x, z.z);
          }

          if (z.isAwakened && innerSafe <= 0) {
            const orbCount = 8 + Math.min(4, this.bossesDefeated * 2);
            for (let o = 0; o < orbCount; o++) {
              const ang = (o / orbCount) * Math.PI * 2 + 0.2;
              const spd = 10.6;
              this.projectiles.push({
                id: this.nextId++,
                kind: 'enemy_orb',
                x: z.x + Math.cos(ang) * 1.35,
                z: z.z + Math.sin(ang) * 1.35,
                y: 1.15,
                vy: 0,
                vx: Math.cos(ang) * spd,
                vz: Math.sin(ang) * spd,
                radius: 0.62,
                damage: Math.round(z.damagePerTick * 0.72),
                pierce: 1,
                bouncesLeft: 0,
                life: 11.5,
                maxLife: 11.5,
                spin: ang,
                isAwakened: false,
                hitIds: this.acquireHitSet(),
              });
            }
          }
          continue;
        }
        this.zones[writeIdx++] = z;
        continue;
      }

      if (z.kind === 'boss_cleave_telegraph') {
        if (z.life > 0 && z.life < 0.34 && z.isDevastating) {
          const tremor = 1 - z.life / 0.34;
          this.screenShake = Math.max(this.screenShake, 0.32 + tremor * 0.52);
        }
        if (z.life <= 0) {
          const isDev = !!z.isDevastating;
          const halfW = (z.width ?? 3.4) * 0.5;
          const dx = z.tx - z.x;
          const dz = z.tz - z.z;
          const lSq = dx * dx + dz * dz || 1;
          const tProj = Math.max(
            0,
            Math.min(1, ((this.playerX - z.x) * dx + (this.playerZ - z.z) * dz) / lSq)
          );
          const px = z.x + tProj * dx;
          const pz = z.z + tProj * dz;
          if (Math.hypot(this.playerX - px, this.playerZ - pz) <= halfW + 0.65 * this.playerScale) {
            const cleaveDmg = isDev
              ? Math.max(z.damagePerTick, Math.round(this.maxHp * 0.58))
              : z.damagePerTick;
            this.takePlayerHit(cleaveDmg, px, pz);
          }
          this.beams.push({
            id: this.nextId++,
            x1: z.x,
            z1: z.z,
            x2: z.tx,
            z2: z.tz,
            y1: 0.55,
            y2: 0.55,
            width: Math.max(1.35, halfW * 1.05),
            life: isDev ? 0.36 : 0.28,
            maxLife: isDev ? 0.36 : 0.28,
            kind: 'enemy_laser',
            damage: 0,
          });
          for (let s = 0; s < 3; s++) {
            const frac = 0.2 + s * 0.3;
            const sx = z.x + dx * frac;
            const sz = z.z + dz * frac;
            this.rings.push({
              id: this.nextId++,
              x: sx,
              z: sz,
              radius: 0.6,
              maxRadius: halfW * (isDev ? 2.45 : 2.1),
              life: isDev ? 0.42 : 0.34,
              maxLife: isDev ? 0.42 : 0.34,
              tone: 'vermilion',
              showSphere: isDev && s === 1,
            });
            if (isDev) {
              this.spawnExplosion3D(sx, sz, Math.max(3.6, halfW * 1.75), 'heavy', 'vermilion');
              this.zones.push({
                id: this.nextId++,
                kind: 'boss_fracture_scar',
                x: sx,
                z: sz,
                tx: sx,
                tz: sz,
                radius: Math.max(3.8, halfW * 2.1),
                damagePerTick: 0,
                life: 5.2,
                maxLife: 5.2,
                tickTimer: 99,
                isAwakened: true,
                isDevastating: true,
              });
              const cleaveShards = Math.max(3, Math.round(6 * this.shardBudgetScale));
              this.spawnShards(sx, 0.75, sz, s === 1 ? 'vermilion' : 'clay', cleaveShards, 1.25);
            }
          }
          this.screenShake = Math.max(this.screenShake, isDev ? 6.6 : 5.2);
          if (isDev) {
            this.distortionPulse = Math.max(this.distortionPulse, 0.94);
            gameAudio.playGuillotineSnap(true);
          }
          gameAudio.playHit(true);
          continue;
        }
        this.zones[writeIdx++] = z;
        continue;
      }

      if (z.kind === 'boss_pull_well') {
        if (z.life <= 0) continue;
        const pdx = z.x - this.playerX;
        const pdz = z.z - this.playerZ;
        const dist = Math.hypot(pdx, pdz);
        if (dist > 0.45 && dist < z.radius) {
          const strength = z.pullStrength ?? 4.5;
          const falloff = 1 - (dist / z.radius) * 0.45;
          const step = strength * falloff * zDt;
          const candX = this.playerX + (pdx / dist) * step;
          const candZ = this.playerZ + (pdz / dist) * step;
          const safe = constrainToArena(
            this.config.arenaId,
            candX,
            candZ,
            this.playerX,
            this.playerZ,
            0.78 * this.playerScale,
            this.arenaSeed,
            this.arenaConstrainScratch
          );
          this.playerX = safe.x;
          this.playerZ = safe.z;
        }
        this.zones[writeIdx++] = z;
        continue;
      }

      if (z.kind === 'boss_pillar_obstacle') {
        if (z.life <= 0) {
          this.spawnShards(z.x, 1.4, z.z, 'clay', 8, 1.1);
          continue;
        }
        const pdx = this.playerX - z.x;
        const pdz = this.playerZ - z.z;
        const pDist = Math.hypot(pdx, pdz) || 0.001;
        const minR = z.radius + 0.78 * this.playerScale;
        if (pDist < minR) {
          const pushX = z.x + (pdx / pDist) * minR;
          const pushZ = z.z + (pdz / pDist) * minR;
          const safe = constrainToArena(
            this.config.arenaId,
            pushX,
            pushZ,
            this.playerX,
            this.playerZ,
            0.78 * this.playerScale,
            this.arenaSeed,
            this.arenaConstrainScratch
          );
          this.playerX = safe.x;
          this.playerZ = safe.z;
        }
        if (z.tickTimer <= 0) {
          z.tickTimer = 3.4;
          const ang = Math.atan2(this.playerZ - z.z, this.playerX - z.x);
          this.zones.push({
            id: this.nextId++,
            kind: 'enemy_laser_telegraph',
            x: z.x + Math.cos(ang) * (z.radius + 0.3),
            z: z.z + Math.sin(ang) * (z.radius + 0.3),
            tx: z.x + Math.cos(ang) * 26,
            tz: z.z + Math.sin(ang) * 26,
            radius: 1.2,
            damagePerTick: z.damagePerTick,
            life: 1.45,
            maxLife: 1.45,
            lockDuration: 0.95,
            sourceY: 1.65,
            tickTimer: 99,
            isAwakened: false,
            dirAngle: ang,
            beamLen: 26,
            laserPattern: 'sniper',
            beamDuration: 0.32,
            beamWidth: 0.52,
          });
        }
        this.zones[writeIdx++] = z;
        continue;
      }

      if (z.kind === 'enemy_laser_telegraph') {
        let shooter: Enemy | undefined;
        const lockWindow = z.lockDuration ?? 1.0;
        if (z.sourceEnemyId !== undefined) {
          shooter = this.enemyById.get(z.sourceEnemyId);
          if (!shooter || shooter.hp <= 0) continue;
          z.sourceY = this.getEnemyEmitterHeight(shooter);
          let ang = z.dirAngle ?? Math.atan2(z.tz - z.z, z.tx - z.x);
          // Strict 1.0s aim-lock pause before firing: tracking/pre-sweep stops once z.life <= lockWindow!
          if (z.life > lockWindow) {
            if (z.trackRatio) {
              const desired = Math.atan2(this.playerZ - shooter.z, this.playerX - shooter.x);
              let diff = desired - ang;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              const maxStep = 2.1 * zDt;
              ang += Math.max(-maxStep, Math.min(maxStep, diff));
              z.dirAngle = ang;
            } else if (z.sweepRate) {
              ang += z.sweepRate * zDt;
              z.dirAngle = ang;
            }
          }
          const len = z.beamLen ?? (z.isAwakened ? 38 : 34);
          const muzzle = shooter.radius + 0.58;
          z.x = shooter.x + Math.cos(ang) * muzzle;
          z.z = shooter.z + Math.sin(ang) * muzzle;
          z.tx = z.x + Math.cos(ang) * len;
          z.tz = z.z + Math.sin(ang) * len;
        }
        if (this.config.arenaId === 'columns_zone') {
          const colRay = raycastColumns(z.x, z.z, z.tx, z.tz, this.arenaSeed, 0.08, this.columnRayScratch);
          if (colRay.hit) {
            z.tx = colRay.x;
            z.tz = colRay.z;
          }
        }

        if (z.life <= 0) {
          const duration = z.beamDuration ?? (z.laserPattern === 'sweep' ? 1.15 : 0.36);
          const width = z.beamWidth ?? (z.isAwakened ? 0.72 : 0.56);
          const beamY = z.sourceY ?? 1.18;
          this.beams.push({
            id: this.nextId++,
            x1: z.x,
            z1: z.z,
            x2: z.tx,
            z2: z.tz,
            y1: beamY,
            y2: beamY,
            width,
            life: duration,
            maxLife: duration,
            kind: 'enemy_laser',
            sourceEnemyId: z.sourceEnemyId,
            dirAngle: z.dirAngle,
            beamLen: z.beamLen,
            laserPattern: z.laserPattern,
            angularVel: z.beamAngularVel,
            damage: z.damagePerTick,
          });
          this.screenShake = Math.max(this.screenShake, z.isAwakened ? 2.1 : 1.15);
          const dx = z.tx - z.x;
          const dz = z.tz - z.z;
          const lSq = dx * dx + dz * dz || 1;
          const t = Math.max(
            0,
            Math.min(1, ((this.playerX - z.x) * dx + (this.playerZ - z.z) * dz) / lSq)
          );
          const px = z.x + t * dx;
          const pz = z.z + t * dz;
          const laserHitR = Math.max(0.48, 0.96 * this.playerScale + width * 0.32);
          if (Math.hypot(this.playerX - px, this.playerZ - pz) <= laserHitR) {
            this.takePlayerHit(z.damagePerTick, px, pz);
          }

          if ((z.burstRemaining ?? 0) > 0 && shooter && shooter.hp > 0) {
            const nextAng = Math.atan2(this.playerZ - shooter.z, this.playerX - shooter.x);
            const len = z.beamLen ?? 35;
            const muzzle = shooter.radius + 0.58;
            const sx = shooter.x + Math.cos(nextAng) * muzzle;
            const sz = shooter.z + Math.sin(nextAng) * muzzle;
            this.zones.push({
              id: this.nextId++,
              kind: 'enemy_laser_telegraph',
              x: sx,
              z: sz,
              tx: sx + Math.cos(nextAng) * len,
              tz: sz + Math.sin(nextAng) * len,
              radius: 1.4,
              damagePerTick: z.damagePerTick,
              life: 1.15,
              maxLife: 1.15,
              lockDuration: 1.0,
              sourceY: this.getEnemyEmitterHeight(shooter),
              tickTimer: 99,
              isAwakened: z.isAwakened,
              sourceEnemyId: shooter.id,
              dirAngle: nextAng,
              beamLen: len,
              laserPattern: 'burst_rail',
              beamDuration: 0.24,
              beamWidth: z.beamWidth ?? 0.48,
              burstRemaining: (z.burstRemaining ?? 1) - 1,
            });
          }
          continue;
        }
        this.zones[writeIdx++] = z;
        continue;
      }

      if (z.kind === 'tesla_wire' || z.kind === 'pylon_wall') {
        if (z.tickTimer <= 0) {
          z.tickTimer = 0.24;
          const dx = z.tx - z.x;
          const dz = z.tz - z.z;
          const lSq = dx * dx + dz * dz || 1;
          for (let k = 0; k < this.enemies.length; k++) {
            const e = this.enemies[k];
            const t = Math.max(0, Math.min(1, ((e.x - z.x) * dx + (e.z - z.z) * dz) / lSq));
            const px = z.x + t * dx;
            const pz = z.z + t * dz;
            if ((e.x - px) ** 2 + (e.z - pz) ** 2 <= (e.radius + z.radius) ** 2) {
              this.damageEnemy(e, z.damagePerTick, false);
              if (z.kind === 'tesla_wire') e.slowTimer = Math.max(e.slowTimer ?? 0, 0.7);
            }
          }
        }
        if (z.life > 0) this.zones[writeIdx++] = z;
        continue;
      }

      if (z.kind === 'mortar_crater' || z.kind === 'mortar_barrier') {
        const isCitadel = z.variant === 'mortar_citadel';
        const wallScale = z.width ?? 1.0;
        const queryR = Math.max(z.radius, isCitadel ? 2.85 * wallScale : 2.35 * wallScale);
        const hits = this.grid.queryRadius(z.x, z.z, queryR, this.queryBuf);
        let repelledAny = false;
        for (let k = 0; k < hits.length; k++) {
          const e = hits[k];
          e.slowTimer = Math.max(e.slowTimer ?? 0, isCitadel ? 0.5 : 0.4);
          if (z.kind === 'mortar_barrier') {
            const dx = e.x - z.x;
            const dz = e.z - z.z;
            const d = Math.hypot(dx, dz) || 1;
            const pushLim = (isCitadel ? 2.35 : 2.15) * wallScale + e.radius;
            if (d < pushLim) {
              if (!this.isEnemyHeavy(e)) {
                const pushSpd = isCitadel ? 14.5 : 8.5;
                e.x += (dx / d) * pushSpd * dt;
                e.z += (dz / d) * pushSpd * dt;
                repelledAny = true;
              } else if (isCitadel && !e.isBoss) {
                // Citadel bastion even resists non-boss heavy units
                e.x += (dx / d) * 6.0 * dt;
                e.z += (dz / d) * 6.0 * dt;
                repelledAny = true;
              }
            }
          }
          if (z.tickTimer <= 0 && (e.x - z.x) ** 2 + (e.z - z.z) ** 2 <= (z.radius + e.radius) ** 2) {
            this.damageEnemy(e, z.damagePerTick, false);
          }
        }
        if (z.tickTimer <= 0) {
          z.tickTimer = 0.36;
          if (z.kind === 'mortar_barrier' && !isCitadel && repelledAny) {
            this.rings.push({
              id: this.nextId++,
              x: z.x,
              z: z.z,
              radius: 0.5,
              maxRadius: z.radius * 1.15,
              life: 0.25,
              maxLife: 0.25,
              tone: 'player',
            });
          }
        }
        if (z.life > 0) this.zones[writeIdx++] = z;
        continue;
      }

      // Persistent Whip Fracture Scar (or brief cosmetic ground cut): matches taut razor whip curve
      if (z.kind === 'whip_scar') {
        const len = Math.min(24.0, z.length ?? 14);
        const scarW = Math.min(4.8, Math.max(2.2, (z.width ?? 5.0) * 0.45));
        const cosA = z.tx;
        const sinA = z.tz;
        const sideX = -sinA;
        const sideZ = cosA;
        const sweepSign = z.sweepSign ?? 1;

        if (z.damagePerTick > 0 && z.tickTimer <= 0) {
          z.tickTimer = 0.20;
          const midX = z.x + cosA * (len * 0.5);
          const midZ = z.z + sinA * (len * 0.5);
          const hits = this.grid.queryRadius(midX, midZ, len * 0.56 + scarW * 0.6, this.queryBuf);
          for (let k = 0; k < hits.length; k++) {
            const e = hits[k];
            const rx = e.x - z.x;
            const rz = e.z - z.z;
            const along = rx * cosA + rz * sinA;
            if (along < -0.4 || along > len + e.radius) continue;
            const t = Math.max(0, Math.min(1, along / Math.max(1, len)));
            const waveAmp = Math.sin(t * Math.PI) * 0.052;
            const centerOff = sweepSign * scarW * (waveAmp * Math.sin(t * 4.4 - 4.2));
            const signedAcross = rx * sideX + rz * sideZ;
            const tipTaper = Math.pow(Math.max(0.12, 1 - t), 0.72);
            const halfBand = Math.max(0.85, scarW * 0.34 * tipTaper);
            if (Math.abs(signedAcross - centerOff) <= halfBand + e.radius) {
              e.slowTimer = Math.max(e.slowTimer ?? 0, 0.45);
              this.damageEnemy(e, z.damagePerTick, false);
            }
          }

          // Emit crisp rising fracture sparks streaming upward out of the glowing whip fissure
          const whipShardCap = Math.round(320 * this.shardBudgetScale);
          if (this.shards.length < whipShardCap) {
            const burstCount = this.shardBudgetScale >= 0.75 ? 3 : 1;
            for (let pIdx = 0; pIdx < burstCount; pIdx++) {
              const t = 0.08 + this.rng() * 0.84;
              const waveAmp = Math.sin(t * Math.PI) * 0.052;
              const centerOff = sweepSign * scarW * (waveAmp * Math.sin(t * 4.4 - 4.2));
              const jitter = (this.rng() - 0.5) * 0.35;
              const px = z.x + cosA * (t * len) + sideX * (centerOff + jitter);
              const pz = z.z + sinA * (t * len) + sideZ * (centerOff + jitter);
              const sSz = 0.085 + this.rng() * 0.10;
              this.shards.push({
                id: this.nextId++,
                shape: 'prism',
                x: px,
                y: 0.14 + this.rng() * 0.24,
                z: pz,
                vx: sideX * (this.rng() - 0.5) * 1.4,
                vy: 3.4 + this.rng() * 3.4,
                vz: sideZ * (this.rng() - 0.5) * 1.4,
                rx: this.rng() * Math.PI,
                ry: this.rng() * Math.PI,
                rz: this.rng() * Math.PI,
                spinX: (this.rng() - 0.5) * 8,
                spinY: (this.rng() - 0.5) * 8,
                spinZ: (this.rng() - 0.5) * 8,
                sx: sSz * 0.55,
                sy: sSz * 2.1,
                sz: sSz * 0.55,
                life: 0.45 + this.rng() * 0.3,
                maxLife: 0.75,
                tone: pIdx === 0 ? 'glitch_light' : 'gold',
              });
            }
          }
        }
        if (z.life > 0) this.zones[writeIdx++] = z;
        continue;
      }

      // Pendulum Dimensional Slash Breach: active dimensional rift & richer geometric fissure VFX at all ranks!
      if (z.kind === 'pendulum_breach') {
        if (z.damagePerTick > 0 && z.life > 0.22 && z.tickTimer <= 0) {
          z.tickTimer = z.isAwakened ? 0.22 : 0.26;
          const len = z.length ?? 40;
          const breachW = z.width ?? 3.6;
          const cosA = z.tx;
          const sinA = z.tz;
          const sideX = -sinA;
          const sideZ = cosA;
          const age = Math.max(0, z.maxLife - z.life);
          const carveT = Math.max(0.08, Math.min(1, age / Math.max(0.15, z.beamDuration ?? 0.65)));
          const activeLen = len * carveT;
          const midX = z.x + cosA * (activeLen * 0.5);
          const midZ = z.z + sinA * (activeLen * 0.5);
          const hits = this.grid.queryRadius(midX, midZ, activeLen * 0.55 + breachW * 0.55, this.queryBuf);
          const halfBand = breachW * (z.isAwakened ? 0.46 : 0.36);
          const isSlowUlt = z.variant === 'pendulum_chrono' || z.variant === 'pendulum_clock';
          const isFractureUlt = z.variant === 'pendulum_quake' || z.variant === 'pendulum_hammer';
          for (let k = 0; k < hits.length; k++) {
            const e = hits[k];
            const rx = e.x - z.x;
            const rz = e.z - z.z;
            const along = rx * cosA + rz * sinA;
            if (along < -0.5 || along > activeLen + e.radius) continue;
            const across = Math.abs(rx * sideX + rz * sideZ);
            if (across <= halfBand + e.radius) {
              if (isSlowUlt) {
                e.slowTimer = Math.max(e.slowTimer ?? 0, 0.7);
              }
              if (isFractureUlt) {
                e.fractureDebuffTimer = Math.max(e.fractureDebuffTimer ?? 0, 1.5);
              }
              this.damageEnemy(e, z.damagePerTick, false);
            }
          }

          // Rising geometric rift crystals & cutting-edge sparks out of the dimensional breach
          const pendShardCap = Math.round(360 * this.shardBudgetScale);
          if (this.shards.length < pendShardCap && carveT > 0.1) {
            const riftCount = z.isAwakened
              ? this.shardBudgetScale >= 0.75 ? 4 : 2
              : this.shardBudgetScale >= 0.75 ? 2 : 1;
            for (let pIdx = 0; pIdx < riftCount; pIdx++) {
              // First spark concentrates near the slicing razor head while carving!
              const nearHead = pIdx === 0 && carveT < 0.96;
              const frac = nearHead
                ? Math.max(0.04, carveT - this.rng() * 0.08)
                : 0.06 + this.rng() * 0.88 * carveT;
              const lat = (this.rng() - 0.5) * breachW * (nearHead ? 0.24 : 0.42);
              const px = z.x + cosA * (frac * len) + sideX * lat;
              const pz = z.z + sinA * (frac * len) + sideZ * lat;
              const sSz = (z.isAwakened ? 0.1 : 0.08) + this.rng() * 0.11;
              this.shards.push({
                id: this.nextId++,
                shape: nearHead ? 'prism' : this.rng() < 0.55 ? 'prism' : 'wedge',
                x: px,
                y: 0.12 + this.rng() * 0.24,
                z: pz,
                vx: sideX * (this.rng() - 0.5) * (nearHead ? 4.2 : 1.9),
                vy: (nearHead ? 5.2 : 3.6) + this.rng() * 4.0,
                vz: sideZ * (this.rng() - 0.5) * (nearHead ? 4.2 : 1.9),
                rx: this.rng() * Math.PI,
                ry: this.rng() * Math.PI,
                rz: this.rng() * Math.PI,
                spinX: (this.rng() - 0.5) * 9,
                spinY: (this.rng() - 0.5) * 9,
                spinZ: (this.rng() - 0.5) * 9,
                sx: sSz * 0.65,
                sy: sSz * 2.25,
                sz: sSz * 0.65,
                life: 0.46 + this.rng() * 0.36,
                maxLife: 0.82,
                tone: z.isAwakened
                  ? pIdx === 0 ? 'gold' : this.rng() < 0.55 ? 'glitch_light' : 'glitch_dark'
                  : this.rng() < 0.6 ? 'glitch_light' : 'glitch_dark',
              });
            }
          }
        }
        if (z.life > 0) this.zones[writeIdx++] = z;
        continue;
      }

      // Luminous Ground Fracture Wake Zones (Sillage)
      if (z.kind === 'trail_tile') {
        const slowDur = z.variant === 'trail_inferno' ? 0.85 : 0.55;
        if (z.tickTimer <= 0) {
          z.tickTimer = z.variant === 'trail_inferno' ? 0.22 : 0.26;
          const hits = this.grid.queryRadius(z.x, z.z, z.radius, this.queryBuf);
          for (let k = 0; k < hits.length; k++) {
            const e = hits[k];
            e.slowTimer = Math.max(e.slowTimer ?? 0, slowDur);
            this.damageEnemy(e, z.damagePerTick, false);
          }
          const trailShardCap = Math.round(240 * this.shardBudgetScale);
          if (this.shards.length < trailShardCap && this.rng() < 0.72) {
            const spawnN = z.variant === 'trail_inferno' ? 2 : 1;
            for (let sIdx = 0; sIdx < spawnN; sIdx++) {
              const eAng = this.rng() * Math.PI * 2;
              const eDist = this.rng() * z.radius * 0.78;
              const sz = 0.11 + this.rng() * 0.11;
              this.shards.push({
                id: this.nextId++,
                shape: sIdx === 0 ? 'prism' : 'cube',
                x: z.x + Math.cos(eAng) * eDist,
                y: 0.16,
                z: z.z + Math.sin(eAng) * eDist,
                vx: (this.rng() - 0.5) * 1.15,
                vy: 2.6 + this.rng() * 2.8,
                vz: (this.rng() - 0.5) * 1.15,
                rx: this.rng() * Math.PI,
                ry: this.rng() * Math.PI,
                rz: this.rng() * Math.PI,
                spinX: (this.rng() - 0.5) * 7,
                spinY: (this.rng() - 0.5) * 7,
                spinZ: (this.rng() - 0.5) * 6,
                sx: sz * 0.7,
                sy: sz * 1.95,
                sz: sz * 0.7,
                life: 0.46 + this.rng() * 0.34,
                maxLife: 0.8,
                tone:
                  z.variant === 'trail_inferno'
                    ? this.rng() < 0.65 ? 'vermilion' : 'glitch_dark'
                    : this.rng() < 0.68 ? 'glitch_light' : 'glitch_dark',
              });
            }
          }
        }
        if (z.life <= 0) {
          if (z.variant === 'trail_detonate') {
            const boomR = z.radius * 1.55;
            const boomHits = this.grid.queryRadius(z.x, z.z, boomR, this.splashBuf);
            for (let k = 0; k < boomHits.length; k++) {
              this.damageEnemy(boomHits[k], z.damagePerTick * 3.25, true);
            }
            this.spawnExplosion3D(z.x, z.z, boomR, 'heavy', 'player');
            this.screenShake = Math.max(this.screenShake, 2.4);
            gameAudio.playHit(true);
          } else {
            this.spawnShards(z.x, 0.28, z.z, 'glitch_light', 4, 0.65);
          }
        } else {
          this.zones[writeIdx++] = z;
        }
        continue;
      }

      // Orthogonal Guillotine frame: lock telegraph -> surgical twin-blade cleave
      if (z.kind === 'guillotine_frame') {
        const lockDur = z.lockDuration ?? 0.55;
        const elapsed = z.maxLife - z.life;
        if (!z.snapped && elapsed >= lockDur) {
          z.snapped = true;
          gameAudio.playGuillotineSnap(z.isAwakened);
          const ang = z.dirAngle ?? 0;
          const cosA = Math.cos(ang);
          const sinA = Math.sin(ang);
          const r = z.radius;
          const hits = this.grid.queryRadius(z.x, z.z, r * 1.48, this.splashBuf);
          for (let k = 0; k < hits.length; k++) {
            const e = hits[k];
            if (e.hp <= 0) continue;
            const dx = e.x - z.x;
            const dz = e.z - z.z;
            const lx = dx * cosA + dz * sinA;
            const lz = -dx * sinA + dz * cosA;
            if (Math.abs(lx) <= r + e.radius * 0.5 && Math.abs(lz) <= r + e.radius * 0.5) {
              const onCenterLine = Boolean(Math.abs(lx) <= 1.35 || (z.isGrid && Math.abs(lz) <= 1.35));
              const isVerdictVar = this.weaponVariants.guillotine === 'guillotine_var_verdict';
              let dmg = z.damagePerTick;
              if (onCenterLine) dmg *= isVerdictVar ? 1.88 : 1.45;
              if (isVerdictVar) {
                e.fractureDebuffTimer = Math.max(e.fractureDebuffTimer ?? 0, 3.0);
              }
              if (e.isBoss || e.isElite) {
                if (this.cachedHasGuillotineSyn) dmg *= 1.3;
                if (z.variant === 'guillotine_apex') dmg *= 2.35;
                else if (z.variant === 'guillotine_execute') dmg *= 1.75;
              }
              const execThreshold =
                z.variant === 'guillotine_apex' ? 0.38 : z.variant === 'guillotine_execute' ? 0.35 : 0;
              const willExecute =
                execThreshold > 0 &&
                !e.isBoss &&
                e.hp - dmg <= e.maxHp * execThreshold;
              if (willExecute) {
                this.damageEnemy(e, e.hp + 10, true);
                this.spawnShards(e.x, 1.0, e.z, 'gold', 5, 1.0);
              } else {
                this.damageEnemy(e, dmg, onCenterLine || z.variant === 'guillotine_apex');
                if (z.variant === 'guillotine_cross' && !this.isEnemyHeavy(e)) {
                  e.vx += (z.x - e.x) * 2.2;
                  e.vz += (z.z - e.z) * 2.2;
                }
              }
            }
          }

          this.rings.push({
            id: this.nextId++,
            x: z.x,
            z: z.z,
            radius: 0.6,
            maxRadius: r * 1.12,
            life: 0.28,
            maxLife: 0.28,
            tone:
              z.variant === 'guillotine_execute' || z.variant === 'guillotine_apex'
                ? 'brass'
                : 'player',
          });
          this.spawnShards(z.x, 0.9, z.z, z.isAwakened ? 'gold' : 'clay', 8, 1.15);

          if (z.variant === 'guillotine_cross' && Math.abs(ang) < 0.05) {
            this.pendingZonesScratch.push({
              id: this.nextId++,
              kind: 'guillotine_frame',
              x: z.x,
              z: z.z,
              tx: z.x,
              tz: z.z,
              radius: r * 1.05,
              damagePerTick: z.damagePerTick * 0.92,
              life: 0.25 + 0.34,
              maxLife: 0.25 + 0.34,
              lockDuration: 0.25,
              tickTimer: 0,
              dirAngle: Math.PI * 0.25,
              isAwakened: true,
              variant: 'guillotine_cross',
              rank: z.rank,
              snapped: false,
              isGrid: false,
            });
          }
        }
        if (z.life > 0) this.zones[writeIdx++] = z;
        continue;
      }

      // Wormhole Portals (Trous de Ver Catapulte)
      if (z.kind === 'wormhole_in' || z.kind === 'wormhole_out') {
        z.spin = (z.spin ?? 0) + dt * 4.5;
        if (z.kind === 'wormhole_in') {
          const targets = this.grid.queryRadius(z.x, z.z, z.radius * 1.25, this.queryBuf);
          for (let k = 0; k < targets.length; k++) {
            const e = targets[k];
            if (this.isEnemyHeavy(e)) continue;
            const dx = z.x - e.x;
            const dz = z.z - e.z;
            const d = Math.hypot(dx, dz) || 1;
            e.x += (dx / d) * 14.5 * dt;
            e.z += (dz / d) * 14.5 * dt;
            if (d < 1.65) {
              // Teleport to exit portal & catapult into crowd!
              const exitAng = Math.atan2(z.tz - z.z, z.tx - z.x) + (this.rng() - 0.5) * 0.55;
              const landX = z.tx + Math.cos(exitAng) * 5.2;
              const landZ = z.tz + Math.sin(exitAng) * 5.2;
              e.x = landX;
              e.z = landZ;
              this.damageEnemy(e, z.damagePerTick * 1.45, true);
              const crashHits = this.grid.queryRadius(landX, landZ, 3.2, this.splashBuf);
              for (let c = 0; c < crashHits.length; c++) {
                if (crashHits[c].id !== e.id) {
                  this.damageEnemy(crashHits[c], z.damagePerTick * 1.15, false, true);
                }
              }
              this.rings.push({
                id: this.nextId++,
                x: z.tx,
                z: z.tz,
                radius: 0.5,
                maxRadius: 3.4,
                life: 0.24,
                maxLife: 0.24,
                tone: 'player',
              });
            }
          }
        }
        if (z.life > 0) this.zones[writeIdx++] = z;
        continue;
      }

      // Singularity Black Hole Rifts: imposing footprint, 50% faster, 2x range, and smooth slower expansion!
      if (z.kind === 'vortex_rift') {
        const elapsed = Math.max(0, z.maxLife - z.life);
        const sR = z.startRadius ?? 1.65;
        const mR = z.maxRadius ?? 4.8;
        // 2x slower size expansion over its extended journey + scaled absorption bonus
        const slowGrowT = Math.min(1, elapsed / Math.max(1, z.maxLife * 1.45));
        const absorbBonus = Math.min(
          z.variant === 'vortex_supernova' ? 2.4 : 1.25,
          (z.absorbedCount ?? 0) * (z.variant === 'vortex_supernova' ? 0.1 : 0.06)
        );
        z.radius = Math.min(
          mR * (z.variant === 'vortex_supernova' ? 1.32 : 1.15),
          sR + (mR - sR) * slowGrowT + absorbBonus
        );

        if (z.variant === 'vortex_binary') {
          z.spin = (z.spin ?? 0) + dt * 2.2;
          z.x = z.tx + Math.cos(z.spin) * 3.1;
          z.z = z.tz + Math.sin(z.spin) * 3.1;
          if (z.linkedId !== undefined) {
            let partner: ActiveZone | undefined;
            for (let oi = 0; oi < this.zones.length; oi++) {
              if (this.zones[oi].id === z.linkedId) {
                partner = this.zones[oi];
                break;
              }
            }
            if (partner && z.id < partner.id) {
              this.beams.push({
                id: this.nextId++,
                x1: z.x,
                z1: z.z,
                x2: partner.x,
                z2: partner.z,
                width: 0.42,
                life: 0.06,
                maxLife: 0.06,
                kind: 'vortex_link',
                y1: 1.15,
                y2: 1.15,
              });
              if (z.tickTimer <= 0) {
                const ldx = partner.x - z.x;
                const ldz = partner.z - z.z;
                const lSq = ldx * ldx + ldz * ldz || 1;
                for (let k = 0; k < this.enemies.length; k++) {
                  const en = this.enemies[k];
                  const t = Math.max(0, Math.min(1, ((en.x - z.x) * ldx + (en.z - z.z) * ldz) / lSq));
                  const px = z.x + t * ldx;
                  const pz = z.z + t * ldz;
                  if ((en.x - px) ** 2 + (en.z - pz) ** 2 <= (en.radius + 0.9) ** 2) {
                    this.damageEnemy(en, z.damagePerTick * 1.15, false);
                  }
                }
              }
            }
          }
        } else {
          // Singularity Black Hole advances continuously forward across the battlefield
          z.x += z.tx * dt;
          z.z += z.tz * dt;
          const curSpd = Math.hypot(z.tx, z.tz) || 0.001;
          const minCruise = 2.6;
          if (curSpd > minCruise) {
            const damp = Math.exp(-1.1 * dt);
            z.tx *= damp;
            z.tz *= damp;
          } else {
            const factor = minCruise / curSpd;
            z.tx *= factor;
            z.tz *= factor;
          }
          z.spin = (z.spin ?? 0) + dt * 3.4;
        }

        // Supernova swallows enemy orbs to grow even further!
        if (z.variant === 'vortex_supernova') {
          for (let pIdx = 0; pIdx < this.projectiles.length; pIdx++) {
            const pr = this.projectiles[pIdx];
            if (pr.kind === 'enemy_orb' && pr.life > 0) {
              const pdx = pr.x - z.x;
              const pdz = pr.z - z.z;
              if (pdx * pdx + pdz * pdz <= z.radius * z.radius) {
                pr.life = 0;
                z.absorbedCount = (z.absorbedCount ?? 0) + 1;
              }
            }
          }
        }

        // Hawking Radiation Ultimate: periodic slicing shock ring every 0.7s
        if (z.variant === 'vortex_hawking') {
          z.subTickTimer = (z.subTickTimer ?? 0.7) - dt;
          if (z.subTickTimer <= 0) {
            z.subTickTimer = 0.7;
            const pulseR = z.radius * 1.65;
            const hHits = this.grid.queryRadius(z.x, z.z, pulseR, this.splashBuf);
            for (let k = 0; k < hHits.length; k++) {
              this.damageEnemy(hHits[k], z.damagePerTick * 1.35, true);
            }
            this.rings.push({
              id: this.nextId++,
              x: z.x,
              z: z.z,
              radius: 0.5,
              maxRadius: pulseR,
              life: 0.3,
              maxLife: 0.3,
              tone: 'brass',
            });
          }
        }

        const pull = z.variant === 'vortex_supernova' ? 14.0 : 11.2;
        const vTargets = this.grid.queryRadius(z.x, z.z, z.radius * 1.28, this.queryBuf);
        for (let k = 0; k < vTargets.length; k++) {
          const e = vTargets[k];
          if (!this.isEnemyHeavy(e)) {
            const dx = z.x - e.x;
            const dz = z.z - e.z;
            const d = Math.hypot(dx, dz) || 1;
            e.x += (dx / d) * pull * dt;
            e.z += (dz / d) * pull * dt;
          }
          if (z.tickTimer <= 0) {
            this.damageEnemy(e, z.damagePerTick, false);
          }
        }
        if (z.tickTimer <= 0) z.tickTimer = 0.26;

        if (z.life > 0) {
          this.zones[writeIdx++] = z;
        } else {
          const isSupernova = z.variant === 'vortex_supernova';
          const isHawking = z.variant === 'vortex_hawking';
          const foldBlastMult = this.weaponVariants.vortex === 'vortex_var_fold' ? 1.25 : 1.0;
          const boomR = z.radius * (isHawking ? 1.8 : isSupernova ? 1.55 : 1.3);
          const boomDmg =
            z.damagePerTick *
            foldBlastMult *
            (isSupernova ? 3.35 + Math.min(14, z.absorbedCount ?? 0) * 0.35 : isHawking ? 3.5 : 2.9);
          const boomHits = this.grid.queryRadius(z.x, z.z, boomR, this.splashBuf);
          for (let k = 0; k < boomHits.length; k++) {
            this.damageEnemy(boomHits[k], boomDmg, true);
          }
          this.spawnExplosion3D(
            z.x,
            z.z,
            boomR,
            isSupernova || isHawking ? 'super' : 'heavy',
            isHawking ? 'brass' : 'player'
          );
          this.screenShake = Math.max(this.screenShake, isSupernova || isHawking ? 5.2 : 3.4);
          this.distortionPulse = Math.max(this.distortionPulse, isSupernova || isHawking ? 1.0 : 0.72);
          gameAudio.playHit(true);
        }
        continue;
      }

      // Pylon floating luminous orb: smooth gravitational trajectory deflection (no violent center snapping!)
      const isBlackholePylon = z.variant === 'pylon_blackhole';
      const isGravPylonVar = this.weaponVariants.pylon === 'pylon_var_gravity';
      const isNetPylonVar = this.weaponVariants.pylon === 'pylon_var_network';
      const fieldR = z.radius * 1.32;
      const targets = this.grid.queryRadius(z.x, z.z, fieldR, this.queryBuf);
      for (let k = 0; k < targets.length; k++) {
        const e = targets[k];
        if (this.isEnemyHeavy(e)) continue;
        const dx = z.x - e.x;
        const dz = z.z - e.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d < 1.35) continue;
        const ux = dx / d;
        const uz = dz / d;
        const innerFade = Math.min(1, Math.max(0, (d - 1.35) / 1.8));
        const outerFade = Math.min(1, Math.max(0, 1 - d / fieldR));
        const envelope = innerFade * (0.35 + 0.65 * outerFade);
        const gravVarMult = isGravPylonVar ? 1.38 : 1.0;
        const radialStrength = (isBlackholePylon ? 6.2 : z.isAwakened ? 2.8 : 1.9) * gravVarMult * envelope;
        const swirlStrength = (isBlackholePylon ? 3.2 : 2.3) * envelope;
        const swirlDir = (z.id & 1) === 0 ? 1 : -1;
        const tangX = -uz * swirlDir;
        const tangZ = ux * swirlDir;
        const candX = e.x + (ux * radialStrength + tangX * swirlStrength) * dt;
        const candZ = e.z + (uz * radialStrength + tangZ * swirlStrength) * dt;
        const cRes = constrainToArena(
          this.config.arenaId,
          candX,
          candZ,
          e.x,
          e.z,
          e.radius * 0.72,
          this.arenaSeed,
          this.arenaConstrainScratch
        );
        e.x = cRes.x;
        e.z = cRes.z;
      }

      // Pylon Overclock also magnetizes nearby XP crystals!
      if (z.variant === 'pylon_overclock') {
        const magSq = (z.radius * 2.4) * (z.radius * 2.4);
        for (let ci = 0; ci < this.crystals.length; ci++) {
          const cr = this.crystals[ci];
          if (!cr.relicType && !cr.magnetized) {
            const cdx = cr.x - z.x;
            const cdz = cr.z - z.z;
            if (cdx * cdx + cdz * cdz <= magSq) cr.magnetized = true;
          }
        }
      }

      if (z.tickTimer <= 0) {
        const baseTick = z.variant === 'pylon_overclock' ? 0.22 : 0.38;
        z.tickTimer = isNetPylonVar ? baseTick * 0.8 : baseTick;
        const arcTargets = this.grid.queryRadius(z.x, z.z, z.radius * 1.25, this.queryBuf);
        if (arcTargets.length > 0) {
          arcTargets.sort(
            (a, b) =>
              (a.x - z.x) * (a.x - z.x) +
              (a.z - z.z) * (a.z - z.z) -
              ((b.x - z.x) * (b.x - z.x) + (b.z - z.z) * (b.z - z.z))
          );
          const pylonRank = z.rank ?? (z.isAwakened ? 6 : 1);
          const orbY = 2.55 + pylonRank * 0.36;
          const maxArcs = z.variant === 'pylon_spire' ? 4 : z.isAwakened ? 2 : 1;
          for (let tIdx = 0; tIdx < Math.min(maxArcs, arcTargets.length); tIdx++) {
            const tgt = arcTargets[tIdx];
            this.beams.push({
              id: this.nextId++,
              x1: z.x,
              z1: z.z,
              y1: orbY,
              x2: tgt.x,
              z2: tgt.z,
              y2: 0.85,
              width: z.variant === 'pylon_spire' ? 0.36 : 0.3,
              life: 0.2,
              maxLife: 0.2,
              kind: 'arc',
            });
            this.damageEnemy(tgt, z.damagePerTick, z.variant === 'pylon_spire');
            tgt.stunTimer = Math.max(tgt.stunTimer ?? 0, 0.22);
          }
        }
      }

      if (z.life > 0) {
        this.zones[writeIdx++] = z;
      } else {
        const boomMult = z.variant === 'pylon_blackhole' ? 3.8 : 2.6;
        const boomHits = this.grid.queryRadius(z.x, z.z, z.radius * 1.15, this.splashBuf);
        for (let k = 0; k < boomHits.length; k++) {
          this.damageEnemy(boomHits[k], z.damagePerTick * boomMult, true);
        }
        this.spawnExplosion3D(
          z.x,
          z.z,
          z.radius * 1.18,
          z.variant === 'pylon_blackhole' ? 'heavy' : 'medium',
          'player'
        );
        gameAudio.playHit(false);
      }
    }

    this.zones.length = writeIdx;
    if (this.pendingZonesScratch.length > 0) {
      for (let i = 0; i < this.pendingZonesScratch.length; i++) {
        this.zones.push(this.pendingZonesScratch[i]);
      }
      this.pendingZonesScratch.length = 0;
    }
  }

  private updateEnemies(rawDt: number): void {
    const fogSlowMult =
      this.atmosphericEventKind === 'fog' ? 1 - 0.14 * this.atmosphericEventBlend : 1.0;
    const dt = (this.chronosTimer > 0 ? rawDt * 0.2 : rawDt) * fogSlowMult;
    let writeIdx = 0;
    const maxLeash = 118;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.enemyById.delete(e.id);
        this.handleEnemyKilled(e);
        continue;
      }

      if (e.flashTimer > 0) e.flashTimer = Math.max(0, e.flashTimer - rawDt);
      if (e.phaseCooldown && e.phaseCooldown > 0) e.phaseCooldown = Math.max(0, e.phaseCooldown - dt);
      if (e.slowTimer && e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.stunTimer && e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
      if (e.fractureDebuffTimer && e.fractureDebuffTimer > 0) {
        e.fractureDebuffTimer = Math.max(0, e.fractureDebuffTimer - dt);
      }
      if (e.resonanceTimer && e.resonanceTimer > 0) {
        e.resonanceTimer = Math.max(0, e.resonanceTimer - dt);
        e.resonanceTickTimer = (e.resonanceTickTimer ?? 0.55) - dt;
        if (e.resonanceTickTimer <= 0) {
          e.resonanceTickTimer = 0.62;
          const stacks = Math.min(8, e.resonanceStacks ?? 0);
          const stackMult = e.resonanceVariant === 'diapason_crescendo' ? 1 + stacks * 0.24 : 1.0;
          const overtoneRMult = this.weaponVariants.diapason === 'diapason_var_overtone' ? 1.24 : 1.0;
          const isNullVar = this.weaponVariants.diapason === 'diapason_var_null';
          const isRequiem = e.resonanceVariant === 'diapason_requiem';
          const pulseR = (3.65 + stacks * 0.38) * overtoneRMult * Math.min(1.55, this.cachedFrameAreaMult);
          const pDmg = (e.resonanceDamage ?? 4) * stackMult;
          const hits = this.grid.queryRadius(e.x, e.z, pulseR, this.resonanceScratchBuf);
          for (let k = 0; k < hits.length; k++) {
            const h = hits[k];
            this.damageEnemy(h, pDmg, false);
            if (isNullVar) h.slowTimer = Math.max(h.slowTimer ?? 0, 0.85);
            if (isRequiem) h.fractureDebuffTimer = Math.max(h.fractureDebuffTimer ?? 0, 3.0);
          }
          if (this.rings.length < 44) {
            this.rings.push({
              id: this.nextId++,
              x: e.x,
              z: e.z,
              radius: 0.35,
              maxRadius: pulseR * 0.92,
              life: 0.24,
              maxLife: 0.24,
              tone: isRequiem ? 'brass' : 'player',
            });
          }
        }
        if (e.resonanceTimer <= 0) {
          e.resonanceStacks = 0;
          e.resonanceGroupId = undefined;
        }
      }
      if (e.spawnAnim < 0.3) e.spawnAnim = Math.min(0.3, e.spawnAnim + rawDt);
      if (e.invulnTimer && e.invulnTimer > 0) e.invulnTimer = Math.max(0, e.invulnTimer - dt);

      e.rotX += dt * 1.1;
      e.rotY += dt * 1.4;
      e.rotZ += dt * 0.9;

      // Glitch modifier (Units & Bosses): stark monochrome B&W block & horizontal-slice teleport!
      if (e.modifier === 'glitch' && e.teleportCooldown !== undefined) {
        e.teleportCooldown -= dt;
        const pDx = this.playerX - e.x;
        const pDz = this.playerZ - e.z;
        if (e.teleportCooldown <= 0 && pDx * pDx + pDz * pDz < 36 * 36) {
          e.teleportCooldown = (e.isBoss ? 4.4 : 2.6) + this.rng() * 1.8;
          this.spawnGlitchBurst(e.x, e.z, e.isBoss ? 1.9 : 1.0);
          const spot = this.pickValidPosition(e.isBoss ? 9.5 : 7, e.isBoss ? 17 : 15);
          e.x = spot.x;
          e.z = spot.z;
          e.flashTimer = 0.18;
          this.spawnGlitchBurst(e.x, e.z, e.isBoss ? 2.0 : 1.05);
        }
      }

      const dist = Math.hypot(this.playerX - e.x, this.playerZ - e.z) || 1;
      let goalX = this.playerX;
      let goalZ = this.playerZ;

      // Minkowski Double Taunt Aggro: enemies within taunt radius divert to attack nearby doubles!
      if (this.minkowskiClones.length > 0 && !e.isChargingSquad) {
        const tauntRadius = this.weaponVariants.minkowski === 'minkowski_var_trail' ? 18.5 : 15.0;
        const tauntRSq = tauntRadius * tauntRadius;
        let bestCloneDistSq = tauntRSq;
        let tauntedClone: (typeof this.minkowskiClones)[number] | null = null;
        for (let ci = 0; ci < this.minkowskiClones.length; ci++) {
          const cl = this.minkowskiClones[ci];
          if (cl.hp <= 0) continue;
          const cdx = cl.x - e.x;
          const cdz = cl.z - e.z;
          const cDistSq = cdx * cdx + cdz * cdz;
          if (cDistSq < bestCloneDistSq) {
            bestCloneDistSq = cDistSq;
            tauntedClone = cl;
          }
        }
        if (tauntedClone) {
          const cDist = Math.sqrt(bestCloneDistSq);
          if (cDist < dist * 1.35 || cDist < 9.5) {
            goalX = tauntedClone.x;
            goalZ = tauntedClone.z;
          }
        }
      }

      let steerX = goalX;
      let steerZ = goalZ;
      if (this.config.arenaId === 'colossal_island' && !e.isChargingSquad) {
        if (e.navTimer && e.navTimer > 0) e.navTimer = Math.max(0, e.navTimer - dt);
        const goalDist = Math.hypot(goalX - e.x, goalZ - e.z) || 1;
        const prevDist = e.navLastDist ?? goalDist;
        if (goalDist > prevDist - e.speed * dt * 0.22) {
          e.navStuckTimer = (e.navStuckTimer ?? 0) + dt;
        } else {
          e.navStuckTimer = Math.max(0, (e.navStuckTimer ?? 0) - dt * 1.6);
        }
        e.navLastDist = goalDist;

        const isStuck = (e.navStuckTimer ?? 0) > 0.6;
        if (isStuck && (!e.navTimer || e.navTimer <= 0)) {
          e.navSide = e.navSide ? -e.navSide : (e.id & 1) === 0 ? 1 : -1;
          e.navTimer = 1.6;
          e.navStuckTimer = 0.2;
        }

        const steer = computeColossalSteeringTarget(
          e.x,
          e.z,
          goalX,
          goalZ,
          this.arenaSeed,
          e.navSide ?? 0,
          isStuck,
          this.colossalSteerScratch
        );
        steerX = steer.tx;
        steerZ = steer.tz;
        if (steer.detouring) {
          if (!e.navTimer || e.navTimer <= 0) {
            e.navSide = steer.chosenSide;
            e.navTimer = 1.25;
          }
        } else if (!e.navTimer || e.navTimer <= 0) {
          e.navSide = 0;
        }
      }

      const dx = steerX - e.x;
      const dz = steerZ - e.z;
      const sDist = Math.hypot(dx, dz) || 1;

      let speedMod = 1 + Math.min(0.65, this.elapsedSec / 650);
      if (e.stunTimer && e.stunTimer > 0) speedMod *= 0.08;
      else if (e.slowTimer && e.slowTimer > 0) speedMod *= 0.20;

      // Mirage decoys expire silently into dust
      if (e.isDecoy && e.decoyLife !== undefined) {
        e.decoyLife -= dt;
        if (e.decoyLife <= 0) {
          this.spawnShards(e.x, 0.8, e.z, 'dust', 6, 0.9);
          e.hp = 0;
          continue;
        }
      }

      if (e.isBoss) {
        // Boss division at <= 50% HP for splitting boss archetypes
        if (
          !e.hasSplit &&
          !e.isSplitChild &&
          !e.isDecoy &&
          e.hp > 0 &&
          e.hp <= e.maxHp * 0.5 &&
          (e.kind === 'boss_leviathan' ||
            e.kind === 'boss_mirage' ||
            e.kind === 'boss_keystone' ||
            e.kind === 'boss_abyssal_bell' ||
            e.kind === 'boss_null_hydra')
        ) {
          e.hasSplit = true;
          e.scaleMult = (e.scaleMult ?? 1) * 0.74;
          e.radius *= 0.78;
          const splitAng = this.rng() * Math.PI * 2;
          const rawSx = e.x + Math.cos(splitAng) * 3.4;
          const rawSz = e.z + Math.sin(splitAng) * 3.4;
          const sSafe = constrainToArena(
            this.config.arenaId,
            rawSx,
            rawSz,
            e.x,
            e.z,
            e.radius,
            this.arenaSeed,
            this.arenaConstrainScratch
          );
          const twin = this.spawnEnemyAt(e.kind, sSafe.x, sSafe.z, true, true, {
            isSplitChild: true,
            waveHpMult: 0.5,
          });
          twin.hp = Math.max(1, Math.round(e.hp));
          twin.maxHp = Math.max(1, Math.round(e.maxHp * 0.5));
          twin.scaleMult = e.scaleMult;
          twin.radius = e.radius;
          e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.1);
          twin.invulnTimer = 1.1;
          this.zones.push({
            id: this.nextId++,
            kind: 'boss_fracture_scar',
            x: e.x,
            z: e.z,
            tx: e.x,
            tz: e.z,
            radius: 7.2,
            damagePerTick: 0,
            life: 5.5,
            maxLife: 5.5,
            tickTimer: 99,
            isAwakened: true,
            isDevastating: true,
          });
          this.spawnExplosion3D(e.x, e.z, 6.4, 'heavy', 'vermilion');
          this.screenShake = Math.max(this.screenShake, 4.8);
          this.rings.push({
            id: this.nextId++,
            x: e.x,
            z: e.z,
            radius: 0.8,
            maxRadius: 7.5,
            life: 0.38,
            maxLife: 0.38,
            tone: 'vermilion',
          });
          this.showAlert(`Scission · ${this.getBossDisplayName(e.kind as BossKind)} !`, 2.4);
        }

        e.bossSlamCooldown = (e.bossSlamCooldown ?? 5.5) - dt;
        e.bossSpecialCooldown = (e.bossSpecialCooldown ?? 4.8) - dt;
        const toPlayerAng = Math.atan2(this.playerZ - e.z, this.playerX - e.x);

        // --- Per-Boss Signature Attacks (all 15 Arena Colossi with heavy windups, ground fracture impacts & selective invulnerability!) ---
        if (e.bossSlamCooldown <= 0 && dist < 30 && !(e.stunTimer && e.stunTimer > 0)) {
          switch (e.kind) {
            case 'boss_leviathan': {
              e.bossSlamCooldown = 6.8;
              e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.85);
              const slamSpots = [
                { x: e.x, z: e.z, r: 8.8, life: 1.55 },
                {
                  x: this.playerX + Math.cos(toPlayerAng + 0.55) * 4.2,
                  z: this.playerZ + Math.sin(toPlayerAng + 0.55) * 4.2,
                  r: 5.8,
                  life: 1.82,
                },
                {
                  x: this.playerX + Math.cos(toPlayerAng - 0.55) * 4.2,
                  z: this.playerZ + Math.sin(toPlayerAng - 0.55) * 4.2,
                  r: 5.8,
                  life: 2.06,
                },
              ];
              for (const sp of slamSpots) {
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: sp.x,
                  z: sp.z,
                  tx: sp.x,
                  tz: sp.z,
                  radius: sp.r,
                  damagePerTick: e.damage * 1.45,
                  life: sp.life,
                  maxLife: sp.life,
                  tickTimer: 99,
                  isAwakened: true,
                  isDevastating: true,
                });
              }
              break;
            }
            case 'boss_seraph': {
              e.bossSlamCooldown = 5.9;
              e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.55);
              this.zones.push({
                id: this.nextId++,
                kind: 'boss_slam_telegraph',
                x: this.playerX,
                z: this.playerZ,
                tx: this.playerX,
                tz: this.playerZ,
                radius: 6.5,
                damagePerTick: e.damage * 1.4,
                life: 1.6,
                maxLife: 1.6,
                tickTimer: 99,
                isAwakened: true,
                isDevastating: true,
              });
              break;
            }
            case 'boss_mirage': {
              // Mist-blink to flank + spawn 2 translucent rushing decoys
              e.bossSlamCooldown = 5.6;
              const blinkAng = toPlayerAng + (this.rng() < 0.5 ? 1.45 : -1.45);
              const blinkDist = 11.5;
              const candX = this.playerX + Math.cos(blinkAng) * blinkDist;
              const candZ = this.playerZ + Math.sin(blinkAng) * blinkDist;
              const safe = constrainToArena(
                this.config.arenaId,
                candX,
                candZ,
                e.x,
                e.z,
                e.radius,
                this.arenaSeed,
                this.arenaConstrainScratch
              );
              this.spawnShards(e.x, 1.4, e.z, 'dust', 10, 1.25);
              e.x = safe.x;
              e.z = safe.z;
              this.rings.push({
                id: this.nextId++,
                x: e.x,
                z: e.z,
                radius: 0.8,
                maxRadius: 5.5,
                life: 0.35,
                maxLife: 0.35,
                tone: 'dark',
              });
              if (this.enemies.length < MAX_ACTIVE_ENEMIES) {
                for (let d = 0; d < 2; d++) {
                  const side = d === 0 ? 1 : -1;
                  const dxPos = e.x + Math.cos(toPlayerAng + side * 1.1) * 3.8;
                  const dzPos = e.z + Math.sin(toPlayerAng + side * 1.1) * 3.8;
                  const dSafe = constrainToArena(
                    this.config.arenaId,
                    dxPos,
                    dzPos,
                    e.x,
                    e.z,
                    1.1,
                    this.arenaSeed,
                    this.arenaConstrainScratch
                  );
                  this.spawnEnemyAt('obelisk_colossus', dSafe.x, dSafe.z, false, false, {
                    waveTintHex: 0x3b3832,
                    waveHpMult: 0.28,
                    waveSpeedMult: 1.55,
                    isDecoy: true,
                    decoyLife: 5.2,
                  });
                }
              }
              break;
            }
            case 'boss_dunespire': {
              // Pulling quicksand gravity well + 3 delayed collapsing sandstone spikes around rim
              e.bossSlamCooldown = 6.8;
              const wellX = this.playerX + Math.cos(toPlayerAng) * 2.5;
              const wellZ = this.playerZ + Math.sin(toPlayerAng) * 2.5;
              this.zones.push({
                id: this.nextId++,
                kind: 'boss_pull_well',
                x: wellX,
                z: wellZ,
                tx: wellX,
                tz: wellZ,
                radius: 9.8,
                damagePerTick: 0,
                life: 3.9,
                maxLife: 3.9,
                tickTimer: 99,
                isAwakened: false,
                pullStrength: 4.8,
              });
              for (let k = 0; k < 3; k++) {
                const ang = toPlayerAng + (k / 3) * Math.PI * 2;
                const sx = wellX + Math.cos(ang) * 4.4;
                const sz = wellZ + Math.sin(ang) * 4.4;
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: sx,
                  z: sz,
                  tx: sx,
                  tz: sz,
                  radius: 4.7,
                  damagePerTick: e.damage * 1.35,
                  life: 1.7 + k * 0.28,
                  maxLife: 1.7 + k * 0.28,
                  tickTimer: 99,
                  isAwakened: false,
                  isDevastating: true,
                });
              }
              break;
            }
            case 'boss_sirocco': {
              // Turbine outward gale push + crosswind cleave corridor
              e.bossSlamCooldown = 6.2;
              e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.55);
              this.zones.push({
                id: this.nextId++,
                kind: 'boss_pull_well',
                x: e.x,
                z: e.z,
                tx: e.x,
                tz: e.z,
                radius: 13.5,
                damagePerTick: 0,
                life: 3.0,
                maxLife: 3.0,
                tickTimer: 99,
                isAwakened: false,
                pullStrength: -6.2,
              });
              const perpAng = toPlayerAng + Math.PI * 0.5;
              this.zones.push({
                id: this.nextId++,
                kind: 'boss_cleave_telegraph',
                x: this.playerX - Math.cos(perpAng) * 14,
                z: this.playerZ - Math.sin(perpAng) * 14,
                tx: this.playerX + Math.cos(perpAng) * 14,
                tz: this.playerZ + Math.sin(perpAng) * 14,
                radius: 14,
                width: 3.5,
                damagePerTick: e.damage * 1.4,
                life: 1.58,
                maxLife: 1.58,
                tickTimer: 99,
                isAwakened: true,
                isDevastating: true,
              });
              break;
            }
            case 'boss_caryatid': {
              // Raises 3 temporary stone pylons that obstruct movement and emit ricochet beams
              e.bossSlamCooldown = 7.4;
              for (let p = 0; p < 3; p++) {
                const ang = toPlayerAng + (p - 1) * 1.15;
                const px = this.playerX + Math.cos(ang) * 7.2;
                const pz = this.playerZ + Math.sin(ang) * 7.2;
                const safe = constrainToArena(
                  this.config.arenaId,
                  px,
                  pz,
                  e.x,
                  e.z,
                  1.5,
                  this.arenaSeed,
                  this.arenaConstrainScratch
                );
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_pillar_obstacle',
                  x: safe.x,
                  z: safe.z,
                  tx: safe.x,
                  tz: safe.z,
                  radius: 1.35,
                  damagePerTick: e.damage * 0.95,
                  life: 8.5,
                  maxLife: 8.5,
                  tickTimer: 2.1 + p * 0.55,
                  isAwakened: false,
                });
              }
              break;
            }
            case 'boss_keystone': {
              // Alternates suspended twin linear cleave corridors & invulnerable telegraphed Jump Slam
              e.bossSlamCooldown = 5.9;
              const phase = (e.bossPhaseIdx ?? 0) % 2;
              e.bossPhaseIdx = phase + 1;
              if (phase === 1) {
                e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.95);
                const land = constrainToArena(
                  this.config.arenaId,
                  this.playerX,
                  this.playerZ,
                  e.x,
                  e.z,
                  e.radius,
                  this.arenaSeed,
                  this.arenaConstrainScratch
                );
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: land.x,
                  z: land.z,
                  tx: land.x,
                  tz: land.z,
                  radius: 7.8,
                  damagePerTick: e.damage * 1.5,
                  life: 1.75,
                  maxLife: 1.75,
                  tickTimer: 99,
                  isAwakened: true,
                  isDevastating: true,
                  jumpSourceEnemyId: e.id,
                });
              } else {
                const sweepAng = toPlayerAng;
                for (let c = 0; c < 2; c++) {
                  const ang = sweepAng + (c === 0 ? 0 : Math.PI * 0.5);
                  this.zones.push({
                    id: this.nextId++,
                    kind: 'boss_cleave_telegraph',
                    x: this.playerX - Math.cos(ang) * 14,
                    z: this.playerZ - Math.sin(ang) * 14,
                    tx: this.playerX + Math.cos(ang) * 14,
                    tz: this.playerZ + Math.sin(ang) * 14,
                    radius: 14,
                    width: 3.6,
                    damagePerTick: e.damage * 1.4,
                    life: 1.55 + c * 0.3,
                    maxLife: 1.55 + c * 0.3,
                    tickTimer: 99,
                    isAwakened: true,
                    isDevastating: true,
                  });
                }
              }
              break;
            }
            case 'boss_architrave': {
              // Closing square laser-grid cage with 1 generous open escape side!
              e.bossSlamCooldown = 7.0;
              e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.75);
              const openSide = Math.floor(this.rng() * 4);
              const halfBox = 7.4;
              const cx = this.playerX;
              const cz = this.playerZ;
              const walls = [
                { x1: cx - halfBox, z1: cz - halfBox, x2: cx + halfBox, z2: cz - halfBox },
                { x1: cx + halfBox, z1: cz - halfBox, x2: cx + halfBox, z2: cz + halfBox },
                { x1: cx + halfBox, z1: cz + halfBox, x2: cx - halfBox, z2: cz + halfBox },
                { x1: cx - halfBox, z1: cz + halfBox, x2: cx - halfBox, z2: cz - halfBox },
              ];
              for (let w = 0; w < 4; w++) {
                if (w === openSide) continue;
                const seg = walls[w];
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_cleave_telegraph',
                  x: seg.x1,
                  z: seg.z1,
                  tx: seg.x2,
                  tz: seg.z2,
                  radius: halfBox,
                  width: 2.9,
                  damagePerTick: e.damage * 1.38,
                  life: 1.75,
                  maxLife: 1.75,
                  tickTimer: 99,
                  isAwakened: true,
                  isDevastating: true,
                });
              }
              break;
            }
            case 'boss_eclipse': {
              // Pulsing shadow corona ring around boss
              e.bossSlamCooldown = 5.9;
              e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.65);
              this.zones.push({
                id: this.nextId++,
                kind: 'boss_slam_telegraph',
                x: e.x,
                z: e.z,
                tx: e.x,
                tz: e.z,
                radius: 13.8,
                innerSafeRadius: 6.2,
                damagePerTick: e.damage * 1.38,
                life: 1.68,
                maxLife: 1.68,
                tickTimer: 99,
                isAwakened: false,
                isDevastating: true,
              });
              break;
            }
            case 'boss_abyssal_bell': {
              // Alternating cathedral sonar tolls: inner blast -> outer donut ring!
              e.bossSlamCooldown = 5.1;
              e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.55);
              const bellPhase = (e.bossPhaseIdx ?? 0) % 2;
              e.bossPhaseIdx = bellPhase + 1;
              if (bellPhase === 0) {
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: e.x,
                  z: e.z,
                  tx: e.x,
                  tz: e.z,
                  radius: 9.2,
                  innerSafeRadius: 0,
                  damagePerTick: e.damage * 1.45,
                  life: 1.6,
                  maxLife: 1.6,
                  tickTimer: 99,
                  isAwakened: false,
                  isDevastating: true,
                });
              } else {
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: e.x,
                  z: e.z,
                  tx: e.x,
                  tz: e.z,
                  radius: 17.8,
                  innerSafeRadius: 7.4,
                  damagePerTick: e.damage * 1.4,
                  life: 1.68,
                  maxLife: 1.68,
                  tickTimer: 99,
                  isAwakened: false,
                  isDevastating: true,
                });
              }
              break;
            }
            case 'boss_null_hydra': {
              // Accelerating 3-core rotating triangle laser sweep (armored phase!)
              e.bossSlamCooldown = 6.4;
              e.invulnTimer = Math.max(e.invulnTimer ?? 0, 2.2);
              const hpFrac = Math.max(0.15, e.hp / Math.max(1, e.maxHp));
              const spinBoost = 1 + (1 - hpFrac) * 0.5;
              const spinSign = (e.bossPhaseIdx ?? 0) % 2 === 0 ? 1 : -1;
              e.bossPhaseIdx = (e.bossPhaseIdx ?? 0) + 1;
              const baseTri = e.bossAuxAngle ?? toPlayerAng;
              e.bossAuxAngle = baseTri + 0.65;
              for (let k = 0; k < 3; k++) {
                const ang = baseTri + (k / 3) * Math.PI * 2;
                const muzzle = e.radius + 0.58;
                const sx = e.x + Math.cos(ang) * muzzle;
                const sz = e.z + Math.sin(ang) * muzzle;
                this.zones.push({
                  id: this.nextId++,
                  kind: 'enemy_laser_telegraph',
                  x: sx,
                  z: sz,
                  tx: sx + Math.cos(ang) * 80,
                  tz: sz + Math.sin(ang) * 80,
                  radius: 1.4,
                  damagePerTick: e.damage * 1.28,
                  life: 1.75,
                  maxLife: 1.75,
                  lockDuration: 1.05,
                  sourceY: this.getEnemyEmitterHeight(e),
                  tickTimer: 99,
                  isAwakened: true,
                  sourceEnemyId: e.id,
                  dirAngle: ang,
                  beamLen: 80,
                  laserPattern: 'sweep',
                  beamAngularVel: spinSign * 0.44 * spinBoost * 0.67,
                  beamDuration: 2.3,
                  beamWidth: 0.68,
                });
              }
              break;
            }
            case 'boss_bridgebreaker': {
              // Alternates Shock-Wall + Cleave and Invulnerable Telegraphed Jump Slam
              e.bossSlamCooldown = 6.2;
              const bPhase = (e.bossPhaseIdx ?? 0) % 2;
              e.bossPhaseIdx = bPhase + 1;
              if (bPhase === 1) {
                e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.95);
                const land = constrainToArena(
                  this.config.arenaId,
                  this.playerX,
                  this.playerZ,
                  e.x,
                  e.z,
                  e.radius,
                  this.arenaSeed,
                  this.arenaConstrainScratch
                );
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: land.x,
                  z: land.z,
                  tx: land.x,
                  tz: land.z,
                  radius: 8.4,
                  damagePerTick: e.damage * 1.5,
                  life: 1.78,
                  maxLife: 1.78,
                  tickTimer: 99,
                  isAwakened: true,
                  isDevastating: true,
                  jumpSourceEnemyId: e.id,
                });
                break;
              }
              const dirX = Math.cos(toPlayerAng);
              const dirZ = Math.sin(toPlayerAng);
              const perpX = -dirZ;
              const perpZ = dirX;
              this.zones.push({
                id: this.nextId++,
                kind: 'boss_cleave_telegraph',
                x: e.x + dirX * 2.2,
                z: e.z + dirZ * 2.2,
                tx: e.x + dirX * 28,
                tz: e.z + dirZ * 28,
                radius: 14,
                width: 4.4,
                damagePerTick: e.damage * 1.45,
                life: 1.62,
                maxLife: 1.62,
                tickTimer: 99,
                isAwakened: true,
                isDevastating: true,
              });
              // Parallel shock-wall of 5 rolling orbs perpendicular to bridge axis
              for (let w = -2; w <= 2; w++) {
                const ox = e.x + dirX * (e.radius + 1.0) + perpX * (w * 2.1);
                const oz = e.z + dirZ * (e.radius + 1.0) + perpZ * (w * 2.1);
                this.projectiles.push({
                  id: this.nextId++,
                  kind: 'enemy_orb',
                  x: ox,
                  z: oz,
                  y: 1.1,
                  vy: 0,
                  vx: dirX * 8.6,
                  vz: dirZ * 8.6,
                  radius: 0.78,
                  damage: Math.round(e.damage * 0.9),
                  pierce: 1,
                  bouncesLeft: 0,
                  life: 9.0,
                  maxLife: 9.0,
                  spin: toPlayerAng,
                  isAwakened: false,
                  shockwaveWall: true,
                  hitIds: this.acquireHitSet(),
                });
              }
              break;
            }
            case 'boss_maelstrom': {
              // Alternating gravitational pull/repel vortex tide + devastating slam
              e.bossSlamCooldown = 6.1;
              e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.85);
              const tidePhase = (e.bossPhaseIdx ?? 0) % 2;
              e.bossPhaseIdx = tidePhase + 1;
              this.zones.push({
                id: this.nextId++,
                kind: 'boss_pull_well',
                x: e.x,
                z: e.z,
                tx: e.x,
                tz: e.z,
                radius: 15.0,
                damagePerTick: 0,
                life: 3.4,
                maxLife: 3.4,
                tickTimer: 99,
                isAwakened: false,
                pullStrength: tidePhase === 0 ? 5.6 : -6.4,
              });
              this.zones.push({
                id: this.nextId++,
                kind: 'boss_slam_telegraph',
                x: e.x,
                z: e.z,
                tx: e.x,
                tz: e.z,
                radius: tidePhase === 0 ? 8.0 : 15.4,
                innerSafeRadius: tidePhase === 0 ? 0 : 7.2,
                damagePerTick: e.damage * 1.4,
                life: 1.9,
                maxLife: 1.9,
                tickTimer: 99,
                isAwakened: false,
                isDevastating: true,
              });
              break;
            }
            case 'boss_sovereign': {
              // 3-stance apex cycle: Prism Star (invuln) -> Orbital Siege -> Convergence Slam (invuln)
              e.bossSlamCooldown = 6.0;
              const stance = (e.bossPhaseIdx ?? 0) % 3;
              e.bossPhaseIdx = stance + 1;
              if (stance === 0) {
                e.invulnTimer = Math.max(e.invulnTimer ?? 0, 2.1);
                // Prism Star: 8-ray slow-sweeping star
                const spinSign = this.rng() < 0.5 ? 1 : -1;
                for (let r = 0; r < 8; r++) {
                  const ang = toPlayerAng + (r / 8) * Math.PI * 2;
                  const muzzle = e.radius + 0.6;
                  const sx = e.x + Math.cos(ang) * muzzle;
                  const sz = e.z + Math.sin(ang) * muzzle;
                  this.zones.push({
                    id: this.nextId++,
                    kind: 'enemy_laser_telegraph',
                    x: sx,
                    z: sz,
                    tx: sx + Math.cos(ang) * 80,
                    tz: sz + Math.sin(ang) * 80,
                    radius: 1.4,
                    damagePerTick: e.damage * 1.28,
                    life: 1.9,
                    maxLife: 1.9,
                    lockDuration: 1.05,
                    sourceY: this.getEnemyEmitterHeight(e),
                    tickTimer: 99,
                    isAwakened: true,
                    sourceEnemyId: e.id,
                    dirAngle: ang,
                    beamLen: 80,
                    laserPattern: 'sweep',
                    beamAngularVel: spinSign * 0.22 * 0.67,
                    beamDuration: 1.9,
                    beamWidth: 0.68,
                  });
                }
              } else if (stance === 1) {
                // Orbital Siege: donut sonar ring + 3 slow-turning homing void orbs (vulnerable window!)
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: e.x,
                  z: e.z,
                  tx: e.x,
                  tz: e.z,
                  radius: 16.4,
                  innerSafeRadius: 6.8,
                  damagePerTick: e.damage * 1.45,
                  life: 1.72,
                  maxLife: 1.72,
                  tickTimer: 99,
                  isAwakened: false,
                  isDevastating: true,
                });
                for (let h = 0; h < 3; h++) {
                  const ang = toPlayerAng + (h - 1) * 0.85;
                  this.projectiles.push({
                    id: this.nextId++,
                    kind: 'enemy_orb',
                    x: e.x + Math.cos(ang) * (e.radius + 0.9),
                    z: e.z + Math.sin(ang) * (e.radius + 0.9),
                    y: 1.3,
                    vy: 0,
                    vx: Math.cos(ang) * 6.8,
                    vz: Math.sin(ang) * 6.8,
                    radius: 0.78,
                    damage: Math.round(e.damage * 0.95),
                    pierce: 1,
                    bouncesLeft: 0,
                    life: 7.2,
                    maxLife: 7.2,
                    spin: ang,
                    isAwakened: true,
                    homingPlayer: true,
                    homingTurnRate: 0.68,
                    hitIds: this.acquireHitSet(),
                  });
                }
              } else {
                e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.75);
                // Convergence Slam: X-cross cleave corridors + center slam
                for (let c = 0; c < 2; c++) {
                  const ang = toPlayerAng + (c === 0 ? 0.785 : -0.785);
                  this.zones.push({
                    id: this.nextId++,
                    kind: 'boss_cleave_telegraph',
                    x: this.playerX - Math.cos(ang) * 14,
                    z: this.playerZ - Math.sin(ang) * 14,
                    tx: this.playerX + Math.cos(ang) * 14,
                    tz: this.playerZ + Math.sin(ang) * 14,
                    radius: 14,
                    width: 3.5,
                    damagePerTick: e.damage * 1.42,
                    life: 1.68,
                    maxLife: 1.68,
                    tickTimer: 99,
                    isAwakened: true,
                    isDevastating: true,
                  });
                }
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: e.x,
                  z: e.z,
                  tx: e.x,
                  tz: e.z,
                  radius: 8.2,
                  damagePerTick: e.damage * 1.45,
                  life: 1.62,
                  maxLife: 1.62,
                  tickTimer: 99,
                  isAwakened: true,
                  isDevastating: true,
                });
              }
              break;
            }
            default: {
              // boss_architect: 3 cycling attacks — Invuln Jump Slam -> Invuln Cross-Grid Cleave -> Slow Guided Orbs (vulnerable)
              e.bossSlamCooldown = 6.6;
              const archPhase = (e.bossPhaseIdx ?? 0) % 3;
              e.bossPhaseIdx = archPhase + 1;
              if (archPhase === 0) {
                e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.95);
                const land = constrainToArena(
                  this.config.arenaId,
                  this.playerX,
                  this.playerZ,
                  e.x,
                  e.z,
                  e.radius,
                  this.arenaSeed,
                  this.arenaConstrainScratch
                );
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: land.x,
                  z: land.z,
                  tx: land.x,
                  tz: land.z,
                  radius: 8.2,
                  damagePerTick: e.damage * 1.5,
                  life: 1.78,
                  maxLife: 1.78,
                  tickTimer: 99,
                  isAwakened: true,
                  isDevastating: true,
                  jumpSourceEnemyId: e.id,
                });
              } else if (archPhase === 1) {
                e.invulnTimer = Math.max(e.invulnTimer ?? 0, 1.65);
                for (let c = 0; c < 4; c++) {
                  const ang = toPlayerAng + (c * Math.PI) / 4;
                  this.zones.push({
                    id: this.nextId++,
                    kind: 'boss_cleave_telegraph',
                    x: e.x - Math.cos(ang) * 18,
                    z: e.z - Math.sin(ang) * 18,
                    tx: e.x + Math.cos(ang) * 18,
                    tz: e.z + Math.sin(ang) * 18,
                    radius: 18,
                    width: 3.1,
                    damagePerTick: e.damage * 1.38,
                    life: 1.68,
                    maxLife: 1.68,
                    tickTimer: 99,
                    isAwakened: true,
                    isDevastating: true,
                  });
                }
              } else {
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: e.x,
                  z: e.z,
                  tx: e.x,
                  tz: e.z,
                  radius: 7.8,
                  damagePerTick: e.damage * 1.4,
                  life: 1.52,
                  maxLife: 1.52,
                  tickTimer: 99,
                  isAwakened: true,
                  isDevastating: true,
                });
                for (let h = -1; h <= 1; h++) {
                  const ang = toPlayerAng + h * 0.72;
                  this.projectiles.push({
                    id: this.nextId++,
                    kind: 'enemy_orb',
                    x: e.x + Math.cos(ang) * (e.radius + 0.8),
                    z: e.z + Math.sin(ang) * (e.radius + 0.8),
                    y: 1.25,
                    vy: 0,
                    vx: Math.cos(ang) * 6.4,
                    vz: Math.sin(ang) * 6.4,
                    radius: 0.76,
                    damage: Math.round(e.damage * 0.9),
                    pierce: 1,
                    bouncesLeft: 0,
                    life: 7.2,
                    maxLife: 7.2,
                    spin: ang,
                    isAwakened: true,
                    homingPlayer: true,
                    homingTurnRate: 0.68,
                    hitIds: this.acquireHitSet(),
                  });
                }
              }
              break;
            }
          }
        }

        e.bossSummonCooldown = (e.bossSummonCooldown ?? 13.5) - dt;
        if (e.bossSummonCooldown <= 0 && this.enemies.length < 300) {
          e.bossSummonCooldown = 14.5;
          const escorts = e.kind === 'boss_leviathan' || e.kind === 'boss_sovereign' ? 5 : 4;
          const escortKind: EnemyKind =
            e.kind === 'boss_seraph' || e.kind === 'boss_eclipse'
              ? 'torus_weaver'
              : e.kind === 'boss_leviathan' || e.kind === 'boss_abyssal_bell'
                ? 'chrono_sentinel'
                : e.kind === 'boss_mirage' || e.kind === 'boss_sirocco'
                  ? 'spike_star'
                  : e.kind === 'boss_caryatid' || e.kind === 'boss_architrave'
                    ? 'prism_turret'
                    : this.config.dimension.dominantEnemies[0] ?? 'octa_drone';
          for (let s = 0; s < escorts; s++) {
            const ang = (s / escorts) * Math.PI * 2;
            const ex = e.x + Math.cos(ang) * 5.6;
            const ez = e.z + Math.sin(ang) * 5.6;
            if (
              this.config.arenaId === 'colossal_island' &&
              !isOnColossalTerrain(ex, ez, 1.1, this.arenaSeed)
            ) {
              continue;
            }
            this.spawnEnemyAt(
              escortKind,
              ex,
              ez,
              this.config.dimension.regime === 'elite' && s % 3 === 0,
              false
            );
          }
        }
      }

      // --- Silent Procedural Chimera Modular Abilities ---
      if (e.chimeraSpec && !(e.stunTimer && e.stunTimer > 0)) {
        const execChimeraAbility = (ab: ChimeraAbilityId) => {
          const toP = Math.atan2(this.playerZ - e.z, this.playerX - e.x);
          switch (ab) {
            case 'orb_fan': {
              for (let k = -1; k <= 1; k++) {
                const ang = toP + k * 0.28;
                this.projectiles.push({
                  id: this.nextId++,
                  kind: 'enemy_orb',
                  x: e.x + Math.cos(ang) * (e.radius + 0.55),
                  z: e.z + Math.sin(ang) * (e.radius + 0.55),
                  y: 1.08,
                  vy: 0,
                  vx: Math.cos(ang) * 7.6,
                  vz: Math.sin(ang) * 7.6,
                  radius: 0.62,
                  damage: Math.max(7, Math.round(e.damage * 0.85)),
                  pierce: 1,
                  bouncesLeft: 0,
                  life: 9.5,
                  maxLife: 9.5,
                  spin: ang,
                  isAwakened: false,
                  hitIds: this.acquireHitSet(),
                });
              }
              break;
            }
            case 'mini_laser': {
              const muzzle = e.radius + 0.52;
              const sx = e.x + Math.cos(toP) * muzzle;
              const sz = e.z + Math.sin(toP) * muzzle;
              this.zones.push({
                id: this.nextId++,
                kind: 'enemy_laser_telegraph',
                x: sx,
                z: sz,
                tx: sx + Math.cos(toP) * 23,
                tz: sz + Math.sin(toP) * 23,
                radius: 1.1,
                damagePerTick: Math.round(e.damage * 1.05),
                life: 1.45,
                maxLife: 1.45,
                lockDuration: 0.95,
                sourceY: this.getEnemyEmitterHeight(e),
                tickTimer: 99,
                isAwakened: false,
                sourceEnemyId: e.id,
                dirAngle: toP,
                beamLen: 23,
                laserPattern: 'sniper',
                trackRatio: 0.45,
                beamDuration: 0.28,
                beamWidth: 0.46,
              });
              break;
            }
            case 'ground_slam': {
              if (dist < 14) {
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_slam_telegraph',
                  x: e.x,
                  z: e.z,
                  tx: e.x,
                  tz: e.z,
                  radius: 4.1,
                  damagePerTick: Math.round(e.damage * 1.1),
                  life: 1.15,
                  maxLife: 1.15,
                  tickTimer: 99,
                  isAwakened: false,
                });
              }
              break;
            }
            case 'phase_blink': {
              if (dist > 5 && dist < 20) {
                const side = this.rng() < 0.5 ? 1 : -1;
                const candX = e.x + Math.cos(toP + side * 1.05) * 6.4;
                const candZ = e.z + Math.sin(toP + side * 1.05) * 6.4;
                const safe = constrainToArena(
                  this.config.arenaId,
                  candX,
                  candZ,
                  e.x,
                  e.z,
                  e.radius,
                  this.arenaSeed,
                  this.arenaConstrainScratch
                );
                this.spawnShards(e.x, 0.8, e.z, 'dust', 4, 0.8);
                e.x = safe.x;
                e.z = safe.z;
              }
              break;
            }
            case 'grav_pulse': {
              if (dist < 16) {
                this.zones.push({
                  id: this.nextId++,
                  kind: 'boss_pull_well',
                  x: e.x,
                  z: e.z,
                  tx: e.x,
                  tz: e.z,
                  radius: 6.4,
                  damagePerTick: 0,
                  life: 2.1,
                  maxLife: 2.1,
                  tickTimer: 99,
                  isAwakened: false,
                  pullStrength: 3.4,
                });
              }
              break;
            }
            case 'dash_flank': {
              if (dist < 18) {
                const leadAng = toP + (this.rng() < 0.5 ? 0.32 : -0.32);
                e.vx = Math.cos(leadAng) * e.speed * 2.55;
                e.vz = Math.sin(leadAng) * e.speed * 2.55;
              }
              break;
            }
            case 'death_split':
              // Triggered on death in killEnemy
              break;
          }
        };

        if (e.chimeraCooldownA !== undefined && e.chimeraSpec.abilities[0]) {
          e.chimeraCooldownA -= dt;
          if (e.chimeraCooldownA <= 0 && dist < 34) {
            e.chimeraCooldownA = 3.8 + this.rng() * 1.8;
            execChimeraAbility(e.chimeraSpec.abilities[0]);
          }
        }
        if (e.chimeraCooldownB !== undefined && e.chimeraSpec.abilities[1]) {
          e.chimeraCooldownB -= dt;
          if (e.chimeraCooldownB <= 0 && dist < 34) {
            e.chimeraCooldownB = 4.6 + this.rng() * 2.0;
            execChimeraAbility(e.chimeraSpec.abilities[1]);
          }
        }
      }

      // Chrono Sentinel: telegraphed grav-shock ring when approaching mid-range
      if (e.kind === 'chrono_sentinel' && e.pulseCooldown !== undefined) {
        e.pulseCooldown -= dt;
        if (e.pulseCooldown <= 0 && dist < 15.5 && !(e.stunTimer && e.stunTimer > 0)) {
          e.pulseCooldown = 5.2 + this.rng() * 1.6;
          this.zones.push({
            id: this.nextId++,
            kind: 'boss_slam_telegraph',
            x: e.x,
            z: e.z,
            tx: e.x,
            tz: e.z,
            radius: 5.0,
            damagePerTick: e.damage * 1.15,
            life: 1.15,
            maxLife: 1.15,
            tickTimer: 99,
            isAwakened: false,
          });
        }
      }

      if (e.laserCooldown !== undefined) {
        e.laserCooldown -= dt;
        if (e.laserCooldown <= 0 && dist < 38 && !(e.stunTimer && e.stunTimer > 0)) {
          e.laserCooldown = e.isBoss ? 4.1 : 4.7;
          const baseAng = Math.atan2(this.playerZ - e.z, this.playerX - e.x);
          const len = e.isBoss ? 80 : Math.round(35 * Math.max(1, e.scaleMult ?? 1));
          const bossRateScale = e.isBoss ? 0.67 : 1.0;
          const muzzle = e.radius + 0.58;
          const roll = this.rng();

          const pushLaserTelegraph = (opts: {
            ang: number;
            life: number;
            pattern: 'sniper' | 'sweep' | 'cross' | 'twin_pincer' | 'burst_rail';
            damageMult?: number;
            trackRatio?: number;
            sweepRate?: number;
            beamAngularVel?: number;
            beamDuration?: number;
            beamWidth?: number;
            burstRemaining?: number;
            lockDuration?: number;
          }) => {
            const sx = e.x + Math.cos(opts.ang) * muzzle;
            const sz = e.z + Math.sin(opts.ang) * muzzle;
            this.zones.push({
              id: this.nextId++,
              kind: 'enemy_laser_telegraph',
              x: sx,
              z: sz,
              tx: sx + Math.cos(opts.ang) * len,
              tz: sz + Math.sin(opts.ang) * len,
              radius: 1.4,
              damagePerTick: e.damage * (opts.damageMult ?? 1.2),
              life: opts.life,
              maxLife: opts.life,
              lockDuration: opts.lockDuration ?? 1.0,
              sourceY: this.getEnemyEmitterHeight(e),
              tickTimer: 99,
              isAwakened: e.isBoss,
              sourceEnemyId: e.id,
              dirAngle: opts.ang,
              beamLen: len,
              laserPattern: opts.pattern,
              trackRatio: opts.trackRatio !== undefined ? opts.trackRatio * bossRateScale : undefined,
              sweepRate: opts.sweepRate !== undefined ? opts.sweepRate * bossRateScale : undefined,
              beamAngularVel:
                opts.beamAngularVel !== undefined ? opts.beamAngularVel * bossRateScale : undefined,
              beamDuration: opts.beamDuration,
              beamWidth: opts.beamWidth,
              burstRemaining: opts.burstRemaining,
            });
          };

          if (e.isBoss) {
            if (roll < 0.25) {
              for (let s = 0; s < 2; s++) {
                const sign = s === 0 ? 1 : -1;
                pushLaserTelegraph({
                  ang: baseAng + sign * 0.72,
                  life: 1.75,
                  lockDuration: 1.0,
                  pattern: 'sweep',
                  damageMult: 1.22,
                  beamAngularVel: ((-sign * 1.15) / 2.5) * 0.5,
                  beamDuration: 2.05,
                  beamWidth: 0.72,
                });
              }
            } else if (roll < 0.5) {
              const rays = 6;
              const spinSign = this.rng() < 0.5 ? 1 : -1;
              for (let r = 0; r < rays; r++) {
                pushLaserTelegraph({
                  ang: baseAng + (r / rays) * Math.PI * 2,
                  life: 1.85,
                  lockDuration: 1.0,
                  pattern: 'cross',
                  damageMult: 1.15,
                  sweepRate: ((spinSign * 0.24) / 2.5) * 0.5,
                  beamDuration: 0.42,
                  beamWidth: 0.64,
                });
              }
            } else if (roll < 0.75) {
              const pairs = [0.62, 0.3];
              for (const spread of pairs) {
                pushLaserTelegraph({
                  ang: baseAng + spread,
                  life: 1.8,
                  lockDuration: 1.0,
                  pattern: 'twin_pincer',
                  sweepRate: ((-spread * 0.5) / 2.5) * 0.5,
                  beamDuration: 0.36,
                  beamWidth: 0.66,
                });
                pushLaserTelegraph({
                  ang: baseAng - spread,
                  life: 1.8,
                  lockDuration: 1.0,
                  pattern: 'twin_pincer',
                  sweepRate: ((spread * 0.5) / 2.5) * 0.5,
                  beamDuration: 0.36,
                  beamWidth: 0.66,
                });
              }
            } else {
              const fanCount = this.bossesDefeated > 0 ? 5 : 3;
              for (let f = 0; f < fanCount; f++) {
                const offset = (f - (fanCount - 1) / 2) * 0.32;
                pushLaserTelegraph({
                  ang: baseAng + offset,
                  life: 1.6,
                  lockDuration: 1.0,
                  pattern: 'burst_rail',
                  damageMult: 1.2,
                  beamDuration: 0.28,
                  beamWidth: 0.62,
                  burstRemaining: f === Math.floor(fanCount / 2) ? 1 : 0,
                });
              }
            }
          } else {
            if (roll < 0.24) {
              pushLaserTelegraph({
                ang: baseAng,
                life: 1.85,
                lockDuration: 1.0,
                pattern: 'sniper',
                damageMult: 1.35,
                trackRatio: 0.5,
                beamDuration: 0.36,
                beamWidth: 0.68,
              });
            } else if (roll < 0.46) {
              const sign = this.rng() < 0.5 ? 1 : -1;
              pushLaserTelegraph({
                ang: baseAng + sign * 0.52,
                life: 1.65,
                lockDuration: 1.0,
                pattern: 'sweep',
                damageMult: 1.15,
                beamAngularVel: ((-sign * 1.12) / 2.5) * 0.5,
                beamDuration: 1.85,
                beamWidth: 0.56,
              });
            } else if (roll < 0.66) {
              pushLaserTelegraph({
                ang: baseAng + 0.52,
                life: 1.75,
                lockDuration: 1.0,
                pattern: 'twin_pincer',
                damageMult: 1.1,
                sweepRate: (-0.27 / 2.5) * 0.5,
                beamDuration: 0.34,
                beamWidth: 0.54,
              });
              pushLaserTelegraph({
                ang: baseAng - 0.52,
                life: 1.75,
                lockDuration: 1.0,
                pattern: 'twin_pincer',
                damageMult: 1.1,
                sweepRate: (0.27 / 2.5) * 0.5,
                beamDuration: 0.34,
                beamWidth: 0.54,
              });
            } else if (roll < 0.84) {
              const spinSign = this.rng() < 0.5 ? 1 : -1;
              const phase = this.rng() < 0.5 ? 0 : Math.PI / 4;
              for (let r = 0; r < 4; r++) {
                pushLaserTelegraph({
                  ang: baseAng + phase + (r * Math.PI) / 2,
                  life: 1.8,
                  lockDuration: 1.0,
                  pattern: 'cross',
                  damageMult: 1.05,
                  sweepRate: ((spinSign * 0.2) / 2.5) * 0.5,
                  beamDuration: 0.34,
                  beamWidth: 0.5,
                });
              }
            } else {
              pushLaserTelegraph({
                ang: baseAng,
                life: 1.45,
                lockDuration: 1.0,
                pattern: 'burst_rail',
                damageMult: 0.95,
                beamDuration: 0.24,
                beamWidth: 0.46,
                burstRemaining: e.isElite ? 2 : 1,
              });
            }
          }
        }
      }

      // Ranged 3D Soft Energy Orb attacks (with 1.0s visible center charge for torus_weaver Donuts!)
      if (e.orbCooldown !== undefined) {
        const spawnOrb = (
          ang: number,
          spd: number,
          rad: number,
          dmgMult: number,
          life = 12.5,
          fromCenter = false,
          homing = false,
          homingTurnRate = 0.68
        ) => {
          const offset = fromCenter ? 0 : e.radius + rad * 0.9;
          this.projectiles.push({
            id: this.nextId++,
            kind: 'enemy_orb',
            x: e.x + Math.cos(ang) * offset,
            z: e.z + Math.sin(ang) * offset,
            y: fromCenter ? this.getEnemyEmitterHeight(e) : 1.08,
            vy: 0,
            vx: Math.cos(ang) * spd,
            vz: Math.sin(ang) * spd,
            radius: rad,
            damage: Math.max(8, Math.round(e.damage * dmgMult)),
            pierce: 1,
            bouncesLeft: 0,
            life,
            maxLife: life,
            spin: ang,
            isAwakened: homing,
            homingPlayer: homing,
            homingTurnRate: homing ? homingTurnRate : undefined,
            hitIds: this.acquireHitSet(),
          });
        };

        if (e.kind === 'torus_weaver') {
          if (e.orbChargeTimer && e.orbChargeTimer > 0) {
            e.orbChargeTimer -= dt;
            if (e.orbChargeTimer <= 0) {
              e.orbChargeTimer = 0;
              e.orbCooldown = 3.2 + this.rng() * 1.1;
              const fireAng = Math.atan2(this.playerZ - e.z, this.playerX - e.x);
              spawnOrb(fireAng, 7.6, 0.72, 0.95, 13.0, true);
            }
          } else {
            e.orbCooldown -= dt;
            if (e.orbCooldown <= 0 && dist < 44 && !(e.stunTimer && e.stunTimer > 0)) {
              e.orbChargeTimer = 1.0;
              e.orbChargeMax = 1.0;
            }
          }
        } else {
          e.orbCooldown -= dt;
          if (e.orbCooldown <= 0 && dist < 52 && !(e.stunTimer && e.stunTimer > 0)) {
            const baseAng = Math.atan2(this.playerZ - e.z, this.playerX - e.x);
            if (e.kind === 'orb_caster') {
              e.orbCooldown = 3.2 + this.rng() * 1.1;
              spawnOrb(baseAng, 6.4, 0.72, 0.95, 13.5);
            } else if (e.kind === 'chrono_sentinel') {
              e.orbCooldown = 4.4 + this.rng() * 1.2;
              const phase = this.elapsedSec * 0.6;
              for (let k = 0; k < 4; k++) {
                spawnOrb(phase + (k * Math.PI) / 2, 6.0, 0.7, 0.9, 13.0);
              }
            } else if (e.kind === 'boss_seraph') {
              e.orbCooldown = 2.9;
              const spinPhase = this.elapsedSec * 1.3;
              for (let k = 0; k < 8; k++) {
                spawnOrb(spinPhase + (k / 8) * Math.PI * 2, 7.6, 0.72, 0.85, 14.0);
              }
            } else if (e.kind === 'boss_leviathan') {
              e.orbCooldown = 4.4;
              for (let k = 0; k < 10; k++) {
                spawnOrb(baseAng + (k / 10) * Math.PI * 2, 6.2, 0.76, 0.9, 14.5);
              }
            } else if (e.kind === 'boss_mirage') {
              // Sweeping 5-orb crimson crescent curtain
              e.orbCooldown = 2.6;
              for (let k = -2; k <= 2; k++) {
                spawnOrb(baseAng + k * 0.22, 8.2, 0.68, 0.82, 12.0);
              }
            } else if (e.kind === 'boss_sirocco') {
              // Tangential twin-turbine arc bursts
              e.orbCooldown = 2.8;
              const spin = this.elapsedSec * 1.8;
              for (let k = 0; k < 6; k++) {
                spawnOrb(spin + (k / 6) * Math.PI * 2, 8.6, 0.68, 0.82, 12.5);
              }
            } else if (e.kind === 'boss_eclipse') {
              // 3 slow homing void orbs + 6 radial corona sparks
              e.orbCooldown = 3.8;
              for (let k = -1; k <= 1; k++) {
                spawnOrb(baseAng + k * 0.65, 6.2, 0.78, 0.92, 6.8, false, true);
              }
            } else if (e.kind === 'boss_null_hydra') {
              // 3 orbiting-node triad volleys
              e.orbCooldown = 3.1;
              const baseTri = this.elapsedSec * 1.1;
              for (let k = 0; k < 3; k++) {
                const a = baseTri + (k / 3) * Math.PI * 2;
                spawnOrb(a, 7.8, 0.72, 0.85, 13.0);
                spawnOrb(a + 0.18, 7.2, 0.66, 0.8, 13.0);
              }
            } else if (e.kind === 'boss_bridgebreaker') {
              // Twin flanking corridor barrages
              e.orbCooldown = 3.4;
              for (const side of [-0.42, 0.42]) {
                spawnOrb(baseAng + side, 8.4, 0.74, 0.88, 13.0);
                spawnOrb(baseAng + side * 0.65, 7.6, 0.7, 0.84, 13.0);
              }
            } else if (e.kind === 'boss_maelstrom') {
              // Dual-arm needle spiral
              e.orbCooldown = 1.9;
              const arm = (e.bossAuxAngle ?? 0) + 0.55;
              e.bossAuxAngle = arm;
              for (let k = 0; k < 4; k++) {
                spawnOrb(arm + (k * Math.PI) * 0.5, 8.4, 0.64, 0.78, 12.5);
              }
            } else if (e.kind === 'boss_sovereign') {
              // Sovereign 8-orb alternating cross
              e.orbCooldown = 3.2;
              const spin = this.elapsedSec * 0.9;
              for (let k = 0; k < 8; k++) {
                spawnOrb(spin + (k / 8) * Math.PI * 2, 7.6, 0.72, 0.88, 13.5);
              }
            }
          }
        }
      }

      if (e.reverbChargeTimer !== undefined && e.reverbChargeTimer > 0) {
        e.reverbChargeTimer -= dt;
        e.flashTimer = Math.max(e.flashTimer, 0.25);
        if (e.reverbChargeTimer <= 0) {
          const blastR = 4.8 * (e.radius / 0.8) * this.cachedFrameAreaMult;
          const hits = this.grid.queryRadius(e.x, e.z, blastR, this.splashBuf);
          for (let h = 0; h < hits.length; h++) {
            const victim = hits[h];
            this.damageEnemy(victim, e.reverbDamage || 65, false);
            if (!this.isEnemyHeavy(victim)) {
              const kx = victim.x - e.x;
              const kz = victim.z - e.z;
              const kd = Math.hypot(kx, kz) || 1;
              victim.x += (kx / kd) * 2.2;
              victim.z += (kz / kd) * 2.2;
            }
          }
          this.spawnExplosion3D(e.x, e.z, blastR, 'heavy', 'player');
          gameAudio.playHit(true);
        }
      }

      if (e.modifier === 'nemesis') {
        if (dist < 4.2 && this.invulnTimer <= 0) {
          this.takePlayerHit(Math.max(6, Math.round(e.damage * 0.45)), e.x, e.z);
        }
        if (e.nemesisLaserTimer !== undefined) {
          e.nemesisLaserTimer -= dt;
          if (e.nemesisLaserTimer <= 0 && dist < 45 && !(e.stunTimer && e.stunTimer > 0)) {
            e.nemesisLaserTimer = 3.6 + this.rng() * 1.5;
            const baseAng = Math.atan2(this.playerZ - e.z, this.playerX - e.x);
            const len = 36;
            const muzzle = e.radius + 0.6;
            const sx = e.x + Math.cos(baseAng) * muzzle;
            const sz = e.z + Math.sin(baseAng) * muzzle;
            this.zones.push({
              id: this.nextId++,
              kind: 'enemy_laser_telegraph',
              x: sx,
              z: sz,
              tx: sx + Math.cos(baseAng) * len,
              tz: sz + Math.sin(baseAng) * len,
              radius: 1.4,
              damagePerTick: Math.round(e.damage * 1.3),
              life: 1.65,
              maxLife: 1.65,
              lockDuration: 1.0,
              sourceY: this.getEnemyEmitterHeight(e),
              tickTimer: 99,
              isAwakened: false,
              sourceEnemyId: e.id,
              dirAngle: baseAng,
              beamLen: len,
              laserPattern: 'sniper',
              trackRatio: 0.4,
              beamDuration: 0.35,
              beamWidth: 0.58,
            });
          }
        }
        if (e.nemesisMinionTimer !== undefined) {
          e.nemesisMinionTimer -= dt;
          if (e.nemesisMinionTimer <= 0 && dist < 50) {
            e.nemesisMinionTimer = 9.0 + this.rng() * 3.0;
            for (let m = 0; m < 3; m++) {
              const spawnAng = (m / 3) * Math.PI * 2 + this.rng() * 0.5;
              const mx = e.x + Math.cos(spawnAng) * 2.8;
              const mz = e.z + Math.sin(spawnAng) * 2.8;
              if (
                this.config.arenaId === 'colossal_island' &&
                !isOnColossalTerrain(mx, mz, 1.0, this.arenaSeed)
              ) {
                continue;
              }
              this.spawnEnemyAt('tetra_dart', mx, mz, false, false, {
                waveTintHex: 0xe11d48,
                waveHpMult: 0.75,
              });
            }
            this.rings.push({
              id: this.nextId++,
              x: e.x,
              z: e.z,
              radius: 1.0,
              maxRadius: 5.5,
              life: 0.3,
              maxLife: 0.3,
              tone: 'vermilion',
            });
          }
        }
      }

      if (e.modifier === 'siphon') {
        if (e.siphonPulseTimer !== undefined) {
          e.siphonPulseTimer -= dt;
          if (e.siphonPulseTimer <= 0 && dist < 32) {
            e.siphonPulseTimer = 3.8 + this.rng() * 1.2;
            const rippleR = 7.5;
            if (dist < rippleR) {
              const pdx = e.x - this.playerX;
              const pdz = e.z - this.playerZ;
              const pdd = Math.hypot(pdx, pdz) || 1;
              this.playerX += (pdx / pdd) * 1.5;
              this.playerZ += (pdz / pdd) * 1.5;
              if (this.invulnTimer <= 0) {
                this.takePlayerHit(Math.max(4, Math.round(e.damage * 0.35)), e.x, e.z);
              }
            }
            this.rings.push({
              id: this.nextId++,
              x: e.x,
              z: e.z,
              radius: 0.6,
              maxRadius: rippleR,
              life: 0.26,
              maxLife: 0.26,
              tone: 'player',
              fadeOutDuration: 0.6,
              fadeOutTimer: 0.6,
            });
          }
        }
      }

      if (e.isChargingSquad && e.chargeVx !== undefined && e.chargeVz !== undefined) {
        e.vx = e.chargeVx * speedMod;
        e.vz = e.chargeVz * speedMod;
      } else if (e.kind === 'orb_caster' || e.kind === 'torus_weaver') {
        const innerKeep = e.kind === 'torus_weaver' ? 11 : 13;
        const outerKeep = e.kind === 'torus_weaver' ? 21 : 25;
        if (dist < innerKeep) {
          e.vx = -(dx / sDist) * e.speed * 0.55 * speedMod;
          e.vz = -(dz / sDist) * e.speed * 0.55 * speedMod;
        } else if (dist <= outerKeep) {
          const strafeSign = e.id % 2 === 0 ? 1 : -1;
          const orbitSpeed = e.kind === 'torus_weaver' ? 0.92 : 0.65;
          e.vx = (-dz / sDist) * e.speed * orbitSpeed * speedMod * strafeSign;
          e.vz = (dx / sDist) * e.speed * orbitSpeed * speedMod * strafeSign;
        } else {
          e.vx = (dx / sDist) * e.speed * speedMod;
          e.vz = (dz / sDist) * e.speed * speedMod;
        }
      } else if (e.isBoss || e.kind === 'spike_star') {
        e.dashCooldown -= dt;
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.telegraphTimer <= 0) {
            const tx = e.telegraphX - e.x;
            const tz = e.telegraphZ - e.z;
            const tLen = Math.hypot(tx, tz) || 1;
            e.vx = (tx / tLen) * e.speed * 3.0 * speedMod;
            e.vz = (tz / tLen) * e.speed * 3.0 * speedMod;
          }
        } else if (e.dashCooldown <= 0 && dist < 18 && !(e.stunTimer && e.stunTimer > 0)) {
          e.dashCooldown = e.isBoss ? 3.8 : 5.2;
          e.telegraphTimer = 0.7;
          e.telegraphX = this.playerX;
          e.telegraphZ = this.playerZ;
        } else {
          e.vx += ((dx / sDist) * e.speed * speedMod - e.vx) * Math.min(1, dt * 4);
          e.vz += ((dz / sDist) * e.speed * speedMod - e.vz) * Math.min(1, dt * 4);
        }
      } else {
        e.vx = (dx / sDist) * e.speed * speedMod;
        e.vz = (dz / sDist) * e.speed * speedMod;
      }

      // Intentional Pac-Man 256 Overflow Anomaly movement quirks (12m+): cardinal corridor snaps, stutter-steps, or spiral drift
      if (e.chimeraSpec?.isOverflowAnomaly && e.telegraphTimer <= 0 && !e.isChargingSquad) {
        const pat = e.chimeraSpec.overflowPattern;
        if (pat === 'cardinal') {
          // Classic Pac-Man orthogonal corridor lock switching every ~0.85s
          const tick = Math.floor(this.elapsedSec * 1.2 + e.id * 0.37) & 1;
          if (tick === 0) {
            e.vx = Math.sign(dx || 1) * e.speed * speedMod * 1.12;
            e.vz *= 0.12;
          } else {
            e.vx *= 0.12;
            e.vz = Math.sign(dz || 1) * e.speed * speedMod * 1.12;
          }
        } else if (pat === 'stutter') {
          // 8-bit quantized frame-skip burst cadence
          const pulse = Math.sin(this.elapsedSec * 11.5 + e.id) > 0.25 ? 1.55 : 0.22;
          e.vx *= pulse;
          e.vz *= pulse;
        } else if (pat === 'spiral') {
          const swirl = Math.sin(this.elapsedSec * 2.6 + e.id) * 0.65;
          const ovx = e.vx;
          const ovz = e.vz;
          e.vx = ovx - ovz * swirl;
          e.vz = ovz + ovx * swirl;
        }
      }

      if (e.telegraphTimer <= 0 && !(e.jumpHeight && e.jumpHeight > 0.05)) {
        if (e.isChargingSquad) {
          e.x += e.vx * dt;
          e.z += e.vz * dt;
        } else {
          const prevEx = e.x;
          const prevEz = e.z;
          const candEx = e.x + e.vx * dt;
          const candEz = e.z + e.vz * dt;
          if (this.config.arenaId === 'columns_zone' || this.config.arenaId === 'colossal_island') {
            const cRes = constrainToArena(
              this.config.arenaId,
              candEx,
              candEz,
              prevEx,
              prevEz,
              e.radius * 0.72,
              this.arenaSeed,
              this.arenaConstrainScratch
            );
            e.x = cRes.x;
            e.z = cRes.z;
          } else {
            e.x = candEx;
            e.z = candEz;
          }
        }
      }

      // Fast spatial separation (constrained to walkable surface on Colossal Island so enemies never get shoved into the void)
      if (!e.isChargingSquad) {
        const near = this.grid.queryRadius(e.x, e.z, e.radius * 2.2, this.queryBuf);
        let checked = 0;
        const preSepX = e.x;
        const preSepZ = e.z;
        for (let k = 0; k < near.length && checked < 3; k++) {
          const other = near[k];
          if (other.id >= e.id) continue;
          checked++;
          const sx = e.x - other.x;
          const sz = e.z - other.z;
          const minDist = e.radius + other.radius + 0.15;
          const dSq = sx * sx + sz * sz;
          if (dSq > 0.0001 && dSq < minDist * minDist) {
            const d = Math.sqrt(dSq);
            const push = (minDist - d) * 0.28;
            e.x += (sx / d) * push;
            e.z += (sz / d) * push;
          }
        }
        if (this.config.arenaId === 'colossal_island') {
          const cSep = constrainToArena(
            this.config.arenaId,
            e.x,
            e.z,
            preSepX,
            preSepZ,
            e.radius * 0.72,
            this.arenaSeed,
            this.arenaConstrainScratch
          );
          e.x = cSep.x;
          e.z = cSep.z;
        }
      }

      if (
        !(e.jumpHeight && e.jumpHeight > 1.2) &&
        dist < e.radius + 0.72 * this.playerScale &&
        this.invulnTimer <= 0
      ) {
        this.takePlayerHit(e.damage, e.x, e.z, e);
        if (e.hp > 0 && !this.isEnemyHeavy(e) && !e.isChargingSquad) {
          const pushBack = Math.hypot(e.x - this.playerX, e.z - this.playerZ) || 1;
          e.x += ((e.x - this.playerX) / pushBack) * 1.4;
          e.z += ((e.z - this.playerZ) / pushBack) * 1.4;
        }
      }

      // Enemy melee contact against autonomous Minkowski doubles (clones tank hits & retaliate!)
      if (this.minkowskiClones.length > 0 && e.hp > 0) {
        const cloneTouchR = e.radius + 0.88 * this.playerScale * this.getMinkowskiScaleMult();
        const cloneTouchRSq = cloneTouchR * cloneTouchR;
        for (let ci = 0; ci < this.minkowskiClones.length; ci++) {
          const cl = this.minkowskiClones[ci];
          if (cl.hp <= 0) continue;
          const cdx = e.x - cl.x;
          const cdz = e.z - cl.z;
          const cDistSq = cdx * cdx + cdz * cdz;
          if (cDistSq < cloneTouchRSq) {
            if (cl.contactHitCd <= 0) {
              cl.hp -= e.damage;
              cl.contactHitCd = 0.44;
              cl.pulseFlash = 1.0;
              this.damageEnemy(e, Math.max(6, e.damage * 0.6), false);
            }
            if (!this.isEnemyHeavy(e) && !e.isChargingSquad) {
              const cd = Math.sqrt(cDistSq) || 1;
              e.x += (cdx / cd) * 0.9;
              e.z += (cdz / cd) * 0.9;
            }
            break;
          }
        }
      }

      let keep = dist < maxLeash;
      if (keep && e.isChargingSquad && e.chargeVx !== undefined && e.chargeVz !== undefined) {
        const passed = (e.x - this.playerX) * e.chargeVx + (e.z - this.playerZ) * e.chargeVz > 0;
        if (passed && dist > 36) {
          keep = false;
        }
      }
      if (keep) {
        this.enemies[writeIdx++] = e;
      } else {
        this.enemyById.delete(e.id);
      }
    }

    this.enemies.length = writeIdx;
  }

  private getMinkowskiScaleMult(): number {
    const minkVar = this.weaponUltimates.minkowski;
    if (minkVar === 'minkowski_implosion') return 1.3;
    if (minkVar === 'minkowski_converge') return 1.22;
    if (minkVar === 'minkowski_armed') return 1.12;
    if (minkVar === 'minkowski_army') return 0.92;
    return 1.0;
  }

  private damageEnemy(enemy: Enemy, amount: number, heavy: boolean, isBonusBurst = false): void {
    if (enemy.invulnTimer && enemy.invulnTimer > 0) {
      enemy.flashTimer = 0.06;
      if (this.rng() < 0.25 && this.shards.length < 220) {
        this.spawnShards(enemy.x, enemy.radius * 0.95 + 0.5, enemy.z, 'gold', 1, 0.72);
      }
      return;
    }
    let mult = 1.0;
    if (enemy.fractureDebuffTimer && enemy.fractureDebuffTimer > 0) mult *= 1.2;
    if (enemy.modifier === 'aegis' && !enemy.shieldBroken) {
      mult *= 0.65;
    }

    let isCrit = false;
    const totalCritChance =
      this.cachedFrameCritChance +
      (this.cachedHasDiapasonSyn && enemy.resonanceTimer && enemy.resonanceTimer > 0 ? 0.15 : 0);
    if (!isBonusBurst && totalCritChance > 0) {
      if (this.rng() < totalCritChance) {
        isCrit = true;
        mult *= 2.2;
      }
    }

    const dmg = Math.max(1, Math.round(amount * mult));
    enemy.hp -= dmg;
    enemy.flashTimer = isCrit ? 0.16 : 0.09;

    if (enemy.isBoss && this.config.coop && !this.config.coop.isHost) {
      this.pendingBossDmgTargetSyncId = enemy.syncId || enemy.id;
      this.pendingBossDmgDelta += dmg;
      this.pendingBossDmgSeq = (this.pendingBossDmgSeq + 1) % 100;
    }

    // Chronos Time Stasis accumulates damage for a shatter detonation when stasis ends!
    if (this.chronosTimer > 0 && !isBonusBurst) {
      enemy.chronosMarkedDmg = (enemy.chronosMarkedDmg ?? 0) + dmg;
    }

    if (isCrit) {
      gameAudio.playCrit();
      // Red lightning bolt striking the enemy + high-energy crimson particle flow (NO floating crit text!)
      if (this.critBolts.length < 28) {
        this.critBolts.push({
          id: this.nextId++,
          x: enemy.x,
          y: enemy.radius * 0.95 + 0.45,
          z: enemy.z,
          sourceX: this.playerX,
          sourceZ: this.playerZ,
          life: 0.21,
          maxLife: 0.21,
          seed: this.rng() * 1000,
        });
      }
      this.spawnShards(enemy.x, enemy.radius * 0.9 + 0.45, enemy.z, 'crimson', 7, 0.88);

      const critSplash = this.grid.queryRadius(enemy.x, enemy.z, 2.6, this.splashBuf);
      for (let k = 0; k < critSplash.length; k++) {
        if (critSplash[k].id !== enemy.id) {
          this.damageEnemy(critSplash[k], dmg * 0.35, false, true);
        }
      }
      if (this.rings.length < 48) {
        this.rings.push({
          id: this.nextId++,
          x: enemy.x,
          z: enemy.z,
          radius: 0.35,
          maxRadius: 2.6,
          life: 0.22,
          maxLife: 0.22,
          tone: 'vermilion',
        });
      }
    }

    if (enemy.modifier === 'aegis' && !enemy.shieldBroken && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.shieldBroken = true;
      this.spawnShards(enemy.x, enemy.radius * 0.8, enemy.z, 'brass', 6, 0.9);
    }

    if (enemy.modifier === 'phase' && enemy.hp > 0 && (!enemy.phaseCooldown || enemy.phaseCooldown <= 0)) {
      enemy.phaseCooldown = 2.4;
      const sideAng = Math.atan2(enemy.z - this.playerZ, enemy.x - this.playerX) + (this.rng() < 0.5 ? 1.4 : -1.4);
      enemy.x += Math.cos(sideAng) * 2.6;
      enemy.z += Math.sin(sideAng) * 2.6;
    }

    if (heavy) gameAudio.playHit(true);
  }

  private handleEnemyKilled(e: Enemy): void {
    this.kills++;
    this.recentKillAcc += 1;
    if (this.coopSession && !e.isDecoy) {
      this.coopKillSeq = (this.coopKillSeq + 1) % 1000;
      this.coopKillX = e.x;
      this.coopKillZ = e.z;
      this.coopKillTier = e.isBoss || e.isElite || e.modifier === 'big' ? 3 : e.xpValue >= 10 ? 2 : 1;
      this.lastKilledEnemySyncId2 = this.lastKilledEnemySyncId1;
      this.lastKilledEnemySyncId1 = e.syncId || e.id;
    }

    // Siphon Cinétique (passive_vampirism): heal +4 HP & +25% speed surge every N kills (rebalanced for Max Lv. 5: 21..9)!
    const vampRank = this.passiveRanks.passive_vampirism ?? 0;
    if (vampRank > 0) {
      this.vampKillCounter++;
      const threshold = Math.max(9, 24 - vampRank * 3);
      if (this.vampKillCounter >= threshold) {
        this.vampKillCounter = 0;
        this.hp = Math.min(this.maxHp, this.hp + 4);
        this.speedBoostTimer = Math.max(this.speedBoostTimer, 2.2);
        this.rings.push({
          id: this.nextId++,
          x: this.playerX,
          z: this.playerZ,
          radius: 0.4,
          maxRadius: 3.4,
          life: 0.26,
          maxLife: 0.26,
          tone: 'player',
        });
      }
    }

    // Feed nearby Black Hole Singularity rifts so kills help them grow!
    for (let zi = 0; zi < this.zones.length; zi++) {
      const z = this.zones[zi];
      if (z.kind === 'vortex_rift') {
        const dx = e.x - z.x;
        const dz = e.z - z.z;
        const r = z.radius * 1.35;
        if (dx * dx + dz * dz <= r * r) {
          z.absorbedCount = (z.absorbedCount ?? 0) + 1;
        }
      }
    }

    if (this.weaponUltimates.lance === 'lance_hypersonic' && this.rng() < 0.35) {
      this.rings.push({
        id: this.nextId++,
        x: e.x,
        z: e.z,
        radius: 0.4,
        maxRadius: 3.5,
        life: 0.24,
        maxLife: 0.24,
        tone: 'player',
      });
    }

    // Fractal Diapason contagious resonance rupture & long-range propagation on kill!
    if (e.resonanceTimer && e.resonanceTimer > 0) {
      const stacks = Math.min(8, e.resonanceStacks ?? 0);
      const isCrescendo = e.resonanceVariant === 'diapason_crescendo';
      const isSilence = e.resonanceVariant === 'diapason_silence';
      const isRequiem = e.resonanceVariant === 'diapason_requiem';
      const isOvertoneVar = this.weaponVariants.diapason === 'diapason_var_overtone';
      const isAwakenedDiap = (this.weaponRanks.diapason ?? 0) >= WEAPON_DEFS.diapason.maxRank;
      const stackMult = isCrescendo ? 1 + stacks * 0.24 : 1.0;
      const rupR =
        (4.85 + stacks * 0.48) *
        (isRequiem ? 1.36 : 1.0) *
        (isOvertoneVar ? 1.22 : 1.0) *
        Math.min(1.72, this.cachedFrameAreaMult);
      const rupDmg = (e.resonanceDamage ?? 4) * (isRequiem ? 1.42 : isSilence ? 1.42 : 1.18) * stackMult;
      const near = this.grid.queryRadius(e.x, e.z, Math.max(rupR, 15.5), this.resonanceScratchBuf);

      let activeResCount = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        if (this.enemies[i].resonanceTimer && this.enemies[i].resonanceTimer! > 0) activeResCount++;
      }

      const maxJumps = (this.cachedHasDiapasonSyn ? 5 : 4) + (isOvertoneVar ? 2 : 0) + (isAwakenedDiap ? 1 : 0);
      let jumped = 0;
      const rupRSq = rupR * rupR;
      for (let k = 0; k < near.length; k++) {
        const other = near[k];
        if (other.id === e.id || other.hp <= 0) continue;
        const dSq = (other.x - e.x) * (other.x - e.x) + (other.z - e.z) * (other.z - e.z);
        if (dSq <= rupRSq) {
          this.damageEnemy(other, rupDmg, isRequiem, true);
          if (isSilence || isRequiem) {
            other.stunTimer = Math.max(other.stunTimer ?? 0, isRequiem ? 0.95 : 1.05);
            if (isRequiem) other.fractureDebuffTimer = Math.max(other.fractureDebuffTimer ?? 0, 3.2);
            if (other.resonanceTimer && other.resonanceTimer > 0) {
              other.resonanceTimer = other.resonanceMaxTimer ?? 4.8;
            }
          }
        }
        if (
          jumped < maxJumps &&
          activeResCount < 20 &&
          (!other.resonanceTimer || other.resonanceTimer <= 0)
        ) {
          other.resonanceTimer = 4.4;
          other.resonanceMaxTimer = 4.4;
          other.resonanceTickTimer = 0.25;
          other.resonanceDamage = e.resonanceDamage ?? 4;
          other.resonanceStacks = Math.min(8, stacks + 1);
          other.resonanceVariant = e.resonanceVariant;
          if (e.resonanceGroupId !== undefined) other.resonanceGroupId = e.resonanceGroupId;
          jumped++;
          activeResCount++;
          if (this.beams.length < 44) {
            this.beams.push({
              id: this.nextId++,
              x1: e.x,
              z1: e.z,
              y1: 1.0,
              x2: other.x,
              z2: other.z,
              y2: 1.0,
              width: 0.22,
              life: 0.22,
              maxLife: 0.22,
              kind: 'resonance_link',
              isUlt: isCrescendo || isSilence || isRequiem,
            });
          }
        }
      }

      this.rings.push({
        id: this.nextId++,
        x: e.x,
        z: e.z,
        radius: 0.45,
        maxRadius: rupR,
        life: isRequiem ? 0.38 : 0.3,
        maxLife: isRequiem ? 0.38 : 0.3,
        tone: isCrescendo || isRequiem ? 'brass' : 'player',
        showSphere: isCrescendo || isRequiem,
      });
      gameAudio.playDiapasonChime(stacks + 1);
    }

    if (e.modifier === 'volatile') {
      const blastHits = this.grid.queryRadius(e.x, e.z, 5.6, this.splashBuf);
      for (let k = 0; k < blastHits.length; k++) {
        const other = blastHits[k];
        if (other.id !== e.id) {
          other.hp -= Math.round(e.maxHp * 0.45);
          other.flashTimer = 0.12;
        }
      }
      if (Math.hypot(this.playerX - e.x, this.playerZ - e.z) < 2.6) {
        this.takePlayerHit(Math.round(e.damage * 0.8), e.x, e.z);
      }
      this.spawnExplosion3D(e.x, e.z, 5.6, 'heavy', 'vermilion');
    }

    if (e.isDecoy) {
      this.spawnShards(e.x, 0.8, e.z, 'dust', 6, 0.9);
      return;
    }

    if (e.isBoss) {
      if (!e.isSplitChild) {
        this.bossesDefeated++;
      }
      this.showAlert(`${this.getBossDisplayName(e.kind as BossKind)} Neutralized`, 2.4);
      this.spawnExplosion3D(e.x, e.z, 12.5, 'super', 'brass');
    } else if (e.isElite || e.modifier) {
      this.rings.push({
        id: this.nextId++,
        x: e.x,
        z: e.z,
        radius: 0.6,
        maxRadius: e.modifier === 'big' ? 5.5 : 3.6,
        life: 0.3,
        maxLife: 0.3,
        tone: e.modifier === 'glitch' ? 'player' : 'brass',
      });
    }

    if (
      e.chimeraSpec &&
      e.chimeraSpec.abilities.includes('death_split') &&
      this.enemies.length < MAX_ACTIVE_ENEMIES - 2
    ) {
      const profile = this.profilePlayerBuild();
      for (let s = 0; s < 2; s++) {
        const off = s === 0 ? -1.0 : 1.0;
        const safe = constrainToArena(
          this.config.arenaId,
          e.x + off,
          e.z - off,
          e.x,
          e.z,
          0.8,
          this.arenaSeed,
          this.arenaConstrainScratch
        );
        this.spawnProceduralChimera(safe.x, safe.z, profile, true);
      }
    }

    if (e.kind === 'cube_heavy' && !e.chimeraSpec && this.enemies.length < MAX_ACTIVE_ENEMIES - 2) {
      for (let s = 0; s < 2; s++) {
        const off = s === 0 ? -0.9 : 0.9;
        let sx = e.x + off;
        let sz = e.z - off;
        if (this.config.arenaId === 'colossal_island') {
          const safe = constrainToArena(
            'colossal_island',
            sx,
            sz,
            e.x,
            e.z,
            0.72,
            this.arenaSeed,
            this.arenaConstrainScratch
          );
          sx = safe.x;
          sz = safe.z;
        }
        this.spawnEnemyAt('tetra_dart', sx, sz, false, false);
      }
    }

    this.spawnShards(
      e.x,
      e.radius * 0.78,
      e.z,
      e.isBoss ? 'vermilion' : e.isElite ? 'brass' : 'clay',
      e.isBoss ? 22 : e.isElite || e.modifier === 'big' ? 12 : 6,
      e.isBoss ? 1.55 : e.modifier === 'big' ? 1.45 : e.isElite ? 1.15 : Math.max(0.75, e.radius * 0.95)
    );

    if (e.isBoss) {
      const megaDrops = 6; // 2x more drops, each worth 1/4 XP -> smoother pacing
      const oldPerMegaXp = Math.max(12, Math.ceil(e.xpValue / 3));
      const perMegaXp = (oldPerMegaXp / 4) * 0.9;
      for (let i = 0; i < megaDrops; i++) {
        const ang = (i / megaDrops) * Math.PI * 2 + this.rng() * 0.6;
        const splashSpd = 3.4 + this.rng() * 2.2;
        this.crystals.push({
          id: this.nextId++,
          x: e.x + Math.cos(ang) * 0.95,
          z: e.z + Math.sin(ang) * 0.95,
          vx: Math.cos(ang) * splashSpd,
          vz: Math.sin(ang) * splashSpd,
          suckProgress: 0,
          value: perMegaXp,
          tier: 3,
          magnetized: false,
          visualScale: 2.35 + this.rng() * 0.5,
          isBossMegaDrop: true,
          phase: this.rng() * Math.PI * 2,
        });
      }
    } else {
      const tier: 1 | 2 | 3 = e.isElite || e.modifier === 'big' ? 3 : e.xpValue >= 10 ? 2 : 1;
      const baseDropCount = e.modifier === 'big' ? 6 : e.isElite ? 5 : e.xpValue >= 10 ? 3 : 2;
      const oldPerDropXp = Math.max(1, Math.ceil(e.xpValue / baseDropCount));
      const dropCount = baseDropCount * 2; // 2x drops
      const perDropXp = (oldPerDropXp / 4) * 0.9; // 1/4 XP per drop, -10% liquid rebalance
      for (let i = 0; i < dropCount; i++) {
        const ang = (i / dropCount) * Math.PI * 2 + (this.rng() - 0.5) * 0.85;
        const splashSpd = 2.6 + this.rng() * 3.4;
        const offsetR = 0.25 + this.rng() * 0.55;
        const vScale =
          tier === 3
            ? 1.05 + this.rng() * 0.42
            : tier === 2
              ? 0.84 + this.rng() * 0.42
              : 0.64 + this.rng() * 0.38;
        this.crystals.push({
          id: this.nextId++,
          x: e.x + Math.cos(ang) * offsetR,
          z: e.z + Math.sin(ang) * offsetR,
          vx: Math.cos(ang) * splashSpd,
          vz: Math.sin(ang) * splashSpd,
          suckProgress: 0,
          value: perDropXp,
          tier,
          magnetized: false,
          visualScale: vScale,
          phase: this.rng() * Math.PI * 2,
        });
      }
    }

    // Mini-Tesseract Pickups: 2x spawn rate across both bosses & enemies, capped at 4 active floor relics for clean readability
    let activeFloorRelics = 0;
    for (let ci = 0; ci < this.crystals.length; ci++) {
      if (this.crystals[ci].relicType) activeFloorRelics++;
    }
    if (e.isBoss) {
      if (activeFloorRelics < 6 && this.rng() < 0.5) {
        const rarePick = this.rng() < 0.38 ? 'chronos' : this.rng() < 0.72 ? 'mirror_clone' : 'nova';
        const bossDrop: RelicBonusType = this.rng() < 0.45 ? 'heal' : rarePick;
        const ang = 0.4 + this.rng() * 0.9;
        this.crystals.push({
          id: this.nextId++,
          x: e.x + Math.cos(ang) * 0.9,
          z: e.z + Math.sin(ang) * 0.9,
          vx: Math.cos(ang) * 4.2,
          vz: Math.sin(ang) * 4.2,
          suckProgress: 0,
          value: 0,
          tier: 3,
          magnetized: false,
          phase: this.rng() * Math.PI * 2,
          relicType: bossDrop,
        });
      }
    } else if (activeFloorRelics < 4 && ((e.isElite && this.rng() < 0.018) || this.rng() < 0.003)) {
      const ang = this.rng() * Math.PI * 2;
      const roll = this.rng();
      const lowHpBias = this.hp < this.maxHp * 0.55;
      // Tiered weights:
      // Common: heal (36% / 44%), frenzy (26% / 22%)
      // Rare:   nova (16% / 14%), magnet (10% / 9%)
      // Epic:   chronos (7% / 6%), mirror_clone (5% / 5%)
      const relicType: RelicBonusType = lowHpBias
        ? roll < 0.44
          ? 'heal'
          : roll < 0.66
            ? 'frenzy'
            : roll < 0.8
              ? 'nova'
              : roll < 0.89
                ? 'magnet'
                : roll < 0.95
                  ? 'chronos'
                  : 'mirror_clone'
        : roll < 0.36
          ? 'heal'
          : roll < 0.62
            ? 'frenzy'
            : roll < 0.78
              ? 'nova'
              : roll < 0.88
                ? 'magnet'
                : roll < 0.95
                  ? 'chronos'
                  : 'mirror_clone';

      this.crystals.push({
        id: this.nextId++,
        x: e.x + 0.35,
        z: e.z,
        vx: Math.cos(ang) * 3.8,
        vz: Math.sin(ang) * 3.8,
        suckProgress: 0,
        value: 0,
        tier: 3,
        magnetized: false,
        phase: this.rng() * Math.PI * 2,
        relicType,
      });
    }

    gameAudio.playHit(e.isBoss || e.isElite);
  }

  private spawnGlitchBurst(x: number, z: number, scaleMult = 1.0): void {
    const cap = 260;
    const count = Math.round(14 * Math.min(1.8, scaleMult));
    for (let i = 0; i < count; i++) {
      if (this.shards.length >= cap) break;
      const isWhite = (i & 1) === 0;
      const isSlice = i % 3 !== 0;
      const ang = this.rng() * Math.PI * 2;
      const spd = (2.5 + this.rng() * 7.5) * Math.min(1.5, scaleMult);
      const base = (0.28 + this.rng() * 0.34) * scaleMult;
      const life = 0.24 + this.rng() * 0.24;
      this.shards.push({
        id: this.nextId++,
        shape: isSlice ? 'slab' : 'cube',
        x: x + (this.rng() - 0.5) * 1.4 * scaleMult,
        y: 0.35 + this.rng() * 1.85 * scaleMult,
        z: z + (this.rng() - 0.5) * 1.4 * scaleMult,
        vx: Math.cos(ang) * spd,
        vy: (this.rng() - 0.35) * 2.2,
        vz: Math.sin(ang) * spd,
        rx: 0,
        ry: this.rng() < 0.5 ? 0 : Math.PI * 0.5,
        rz: 0,
        spinX: 0,
        spinY: (this.rng() - 0.5) * 4,
        spinZ: 0,
        sx: isSlice ? base * (1.8 + this.rng() * 1.4) : base,
        sy: isSlice ? base * 0.28 : base,
        sz: isSlice ? base * (0.65 + this.rng() * 0.5) : base,
        life,
        maxLife: life,
        tone: isWhite ? 'glitch_light' : 'glitch_dark',
      });
    }
  }

  private spawnExplosion3D(
    x: number,
    z: number,
    radius: number,
    intensity: 'medium' | 'heavy' | 'super',
    tone: 'player' | 'vermilion' | 'brass' = 'player'
  ): void {
    const isSuper = intensity === 'super';
    const isHeavy = intensity === 'heavy';
    gameAudio.playPulse();

    // Apply 0.75s 80% slow to all nearby enemies in blast radius
    const blastVictims = this.grid.queryRadius(x, z, radius + 1.2, this.queryBuf);
    for (let vi = 0; vi < blastVictims.length; vi++) {
      const ve = blastVictims[vi];
      const distSq = (ve.x - x) * (ve.x - x) + (ve.z - z) * (ve.z - z);
      if (distSq <= (radius + ve.radius) * (radius + ve.radius)) {
        ve.slowTimer = Math.max(ve.slowTimer ?? 0, 0.75);
      }
    }

    // Primary 3D dome shockwave with 0.75s smooth fade-out
    this.rings.push({
      id: this.nextId++,
      x,
      z,
      radius: 0.45,
      maxRadius: radius,
      life: isSuper ? 0.36 : isHeavy ? 0.28 : 0.22,
      maxLife: isSuper ? 0.36 : isHeavy ? 0.28 : 0.22,
      tone,
      showSphere: true,
      fadeOutDuration: 0.75,
      fadeOutTimer: 0.75,
      expandSpeed: radius * 0.35,
    });
    // Secondary crisp inner ring for layered 3D explosion punch with 0.75s fade-out
    this.rings.push({
      id: this.nextId++,
      x,
      z,
      radius: 0.22,
      maxRadius: radius * 0.66,
      life: isSuper ? 0.28 : isHeavy ? 0.22 : 0.18,
      maxLife: isSuper ? 0.28 : isHeavy ? 0.22 : 0.18,
      tone: tone === 'vermilion' ? 'brass' : 'player',
      showSphere: false,
      fadeOutDuration: 0.75,
      fadeOutTimer: 0.75,
      expandSpeed: radius * 0.22,
    });

    // High-energy 3D geometric debris + bright upward ember fountain
    const debrisCount = isSuper ? 22 : isHeavy ? 14 : 8;
    const emberCount = isSuper ? 18 : isHeavy ? 11 : 6;
    const debrisTone = tone === 'vermilion' ? 'vermilion' : tone === 'brass' ? 'brass' : 'clay';
    this.spawnShards(x, 0.55, z, debrisTone, debrisCount, isSuper ? 1.45 : isHeavy ? 1.15 : 0.9);
    this.spawnShards(x, 0.7, z, 'ember', emberCount, isSuper ? 1.25 : isHeavy ? 1.0 : 0.8);
  }

  private spawnShards(
    x: number,
    y: number,
    z: number,
    tone: FractureShard['tone'],
    count: number,
    sizeMult = 1
  ): void {
    const budget = this.shardBudgetScale;
    const isDust = tone === 'dust';
    if (budget <= 0.25 && isDust) return;
    const cap = Math.max(24, Math.round(260 * budget));
    const effectiveCount = Math.max(1, Math.round(count * budget));
    const shapes: ShardShape[] = ['cube', 'wedge', 'slab', 'prism'];
    const isEmber = tone === 'ember' || tone === 'gold' || tone === 'crimson';
    for (let i = 0; i < effectiveCount; i++) {
      if (this.shards.length >= cap) break;
      const shape = isDust || isEmber ? 'cube' : shapes[(i + Math.floor(this.rng() * 4)) % shapes.length];
      const ang = (i / Math.max(1, effectiveCount)) * Math.PI * 2 + (this.rng() - 0.5) * 0.75;
      const spd = isDust
        ? (1.6 + this.rng() * 3.2) * sizeMult
        : tone === 'crimson'
          ? (7.5 + this.rng() * 12.0) * Math.min(1.5, 0.88 + sizeMult * 0.25)
          : isEmber
            ? (4.8 + this.rng() * 9.5) * Math.min(1.5, 0.85 + sizeMult * 0.25)
            : (3.2 + this.rng() * 7.6) * Math.min(1.5, 0.85 + sizeMult * 0.25);
      const base = (isEmber ? 0.14 + this.rng() * 0.16 : isDust ? 0.24 + this.rng() * 0.28 : 0.2 + this.rng() * 0.24) * sizeMult;

      let sx = base;
      let sy = base;
      let sz = base;
      if (shape === 'cube') {
        sx = base * (0.85 + this.rng() * 0.55);
        sy = base * (0.85 + this.rng() * 0.55);
        sz = base * (0.85 + this.rng() * 0.55);
      } else if (shape === 'slab') {
        sx = base * (1.1 + this.rng() * 0.6);
        sy = base * (0.55 + this.rng() * 0.35);
        sz = base * (0.9 + this.rng() * 0.5);
      } else if (shape === 'prism') {
        sx = base * (0.8 + this.rng() * 0.4);
        sy = base * (1.15 + this.rng() * 0.65);
        sz = base * (0.8 + this.rng() * 0.4);
      } else {
        sx = base * (0.95 + this.rng() * 0.45);
        sy = base * (0.95 + this.rng() * 0.45);
        sz = base * (0.95 + this.rng() * 0.45);
      }

      const life = isEmber
        ? 0.5 + this.rng() * 0.42
        : isDust
          ? 0.42 + this.rng() * 0.28
          : 0.85 + this.rng() * 0.48;
      this.shards.push({
        id: this.nextId++,
        shape,
        x: x + Math.cos(ang) * (isDust ? 0.35 : 0.22),
        y: Math.max(0.25, y + (isDust ? (this.rng() - 0.3) * 0.6 : 0)),
        z: z + Math.sin(ang) * (isDust ? 0.35 : 0.22),
        vx: Math.cos(ang) * spd,
        vy: isEmber ? 7.8 + this.rng() * 9.2 : isDust ? 1.2 + this.rng() * 2.2 : 5.2 + this.rng() * 7.2,
        vz: Math.sin(ang) * spd,
        rx: this.rng() * Math.PI,
        ry: this.rng() * Math.PI,
        rz: this.rng() * Math.PI,
        spinX: (this.rng() - 0.5) * (isDust ? 6 : 16),
        spinY: (this.rng() - 0.5) * (isDust ? 6 : 16),
        spinZ: (this.rng() - 0.5) * (isDust ? 6 : 16),
        sx,
        sy,
        sz,
        life,
        maxLife: life,
        tone,
      });
    }
  }

  private updateCrystals(dt: number, damageMult: number): boolean {
    let leveledUp = false;
    let writeIdx = 0;
    const orbitMagMult = this.weaponUltimates.orbit === 'orbit_magnet' ? 1.65 : 1.0;
    const eclipseMagMult =
      this.atmosphericEventKind === 'eclipse'
        ? 1 + 0.3 * this.atmosphericEventBlend
        : this.atmosphericEventKind === 'abyss_surge'
          ? 1 + 0.25 * this.atmosphericEventBlend
          : 1.0;
    const tetherBuffMult = 1 + 0.25 * this.coopTetherStrength;
    const magnetR =
      6.8 *
      this.config.modifier.magnetMult *
      this.merit.magnetMult *
      orbitMagMult *
      eclipseMagMult *
      tetherBuffMult;
    const magnetSq = magnetR * magnetR;
    const damp = Math.exp(-6.5 * dt);

    // O(N) spatial-bucketed chain proximity merging for adjacent XP puddles (max mergeDist = 2.142m < cellSize 2.2m)
    const mergeCrystalPair = (a: XpCrystal, b: XpCrystal) => {
      if (a.value <= 0 || b.value <= 0) return;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const sa = a.visualScale ?? (a.tier === 3 ? 1.35 : a.tier === 2 ? 1.05 : 0.85);
      const sb = b.visualScale ?? (b.tier === 3 ? 1.35 : b.tier === 2 ? 1.05 : 0.85);
      const mergeDist = 0.42 * (sa + sb);
      if (dx * dx + dz * dz <= mergeDist * mergeDist) {
        const totalVal = a.value + b.value;
        a.x = (a.x * a.value + b.x * b.value) / totalVal;
        a.z = (a.z * a.value + b.z * b.value) / totalVal;
        a.vx = (a.vx + b.vx) * 0.5;
        a.vz = (a.vz + b.vz) * 0.5;
        a.value = totalVal;
        a.visualScale = Math.min(2.55, Math.sqrt(sa * sa + sb * sb * 0.55));
        a.tier = totalVal >= 9 ? 3 : totalVal >= 3 ? 2 : 1;
        b.value = 0;
      }
    };

    const mergeActive = this.crystalMergeActiveScratch;
    mergeActive.length = 0;
    for (let i = 0; i < this.crystals.length; i++) {
      const c = this.crystals[i];
      if (!c.magnetized && !c.relicType && !c.isBossMegaDrop && c.value > 0) {
        mergeActive.push(c);
      }
    }

    if (mergeActive.length > 1) {
      const invCell = 1 / 2.2;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < mergeActive.length; i++) {
          const c = mergeActive[i];
          if (c.value <= 0) continue;
          const cx = Math.floor(c.x * invCell);
          const cz = Math.floor(c.z * invCell);
          const key = ((cx + 32768) << 16) | (cz + 32768);
          let bucket = this.crystalBuckets.get(key);
          if (!bucket) {
            bucket = this.crystalBucketPool.pop() ?? [];
            this.crystalBuckets.set(key, bucket);
          }
          bucket.push(c);
        }

        for (const [key, bucket] of this.crystalBuckets) {
          const bLen = bucket.length;
          for (let i = 0; i < bLen; i++) {
            const a = bucket[i];
            if (a.value <= 0) continue;
            for (let j = i + 1; j < bLen; j++) {
              mergeCrystalPair(a, bucket[j]);
            }
          }
          const cxOff = (key >>> 16) & 0xffff;
          const czOff = key & 0xffff;
          for (let n = 0; n < 4; n++) {
            const nCx = n === 0 ? cxOff + 1 : n === 1 ? cxOff - 1 : n === 2 ? cxOff : cxOff + 1;
            const nCz = n === 0 ? czOff : czOff + 1;
            const nb = this.crystalBuckets.get((nCx << 16) | nCz);
            if (!nb) continue;
            const nbLen = nb.length;
            for (let i = 0; i < bLen; i++) {
              const a = bucket[i];
              if (a.value <= 0) continue;
              for (let j = 0; j < nbLen; j++) {
                mergeCrystalPair(a, nb[j]);
              }
            }
          }
        }

        for (const bucket of this.crystalBuckets.values()) {
          bucket.length = 0;
          this.crystalBucketPool.push(bucket);
        }
        this.crystalBuckets.clear();
      }
      mergeActive.length = 0;
    }

    if (this.crystals.length > 680) {
      const excess = this.crystals.length - 680;
      let pooledXp = 0;
      for (let i = 0; i < excess; i++) {
        if (!this.crystals[i].relicType && this.crystals[i].value > 0) {
          pooledXp += this.crystals[i].value;
        }
      }
      this.crystals.copyWithin(0, excess);
      this.crystals.length -= excess;
      if (this.crystals.length > 0 && pooledXp > 0) {
        this.crystals[0].value += pooledXp;
      }
    }

    const spawnedBursts = this.crystalBurstsScratch;
    spawnedBursts.length = 0;
    for (let i = 0; i < this.crystals.length; i++) {
      const c = this.crystals[i];
      if (!c.relicType && c.value <= 0) continue;

      c.phase += dt * 3.4;
      const dx = this.playerX - c.x;
      const dz = this.playerZ - c.z;
      const distSq = dx * dx + dz * dz;

      if (distSq < magnetSq) c.magnetized = true;
      if (c.magnetized) {
        c.suckProgress = Math.min(1, c.suckProgress + dt * 4.0);
        if (c.suckProgress < 0) {
          c.vx *= damp;
          c.vz *= damp;
          c.x += c.vx * dt;
          c.z += c.vz * dt;
        } else {
          const dist = Math.sqrt(distSq) || 1;
          const pullSpeed = 11 + c.suckProgress * 26;
          c.vx = (dx / dist) * pullSpeed;
          c.vz = (dz / dist) * pullSpeed;
          c.x += c.vx * dt;
          c.z += c.vz * dt;
        }
      } else {
        c.vx *= damp;
        c.vz *= damp;
        c.x += c.vx * dt;
        c.z += c.vz * dt;
      }

      const collectR = c.isBossMegaDrop ? 2.15 : 1.35;
      if (c.suckProgress >= 0 && distSq < collectR * collectR) {
        if (c.isBossMegaDrop) {
          const burstCount = 16;
          const perShard = Math.max(1, Math.ceil(c.value / burstCount));
          for (let k = 0; k < burstCount; k++) {
            const ang = (k / burstCount) * Math.PI * 2 + this.rng() * 0.35;
            const spd = 6.2 + this.rng() * 3.6;
            spawnedBursts.push({
              id: this.nextId++,
              x: c.x + Math.cos(ang) * 0.45,
              z: c.z + Math.sin(ang) * 0.45,
              vx: Math.cos(ang) * spd,
              vz: Math.sin(ang) * spd,
              suckProgress: -0.38,
              value: perShard,
              tier: 1,
              magnetized: true,
              visualScale: 0.66 + this.rng() * 0.34,
              phase: this.rng() * Math.PI * 2,
            });
          }
          this.rings.push({
            id: this.nextId++,
            x: c.x,
            z: c.z,
            radius: 0.6,
            maxRadius: 4.5,
            life: 0.3,
            maxLife: 0.3,
            tone: 'player',
          });
          gameAudio.playPickup(10);
          continue;
        }
        if (c.relicType === 'nova') {
          const blastRadius = 15;
          const blastDmg = (95 + this.level * 18) * damageMult;
          const hits = this.grid.queryRadius(this.playerX, this.playerZ, blastRadius, this.splashBuf);
          for (let k = 0; k < hits.length; k++) {
            const enemy = hits[k];
            this.damageEnemy(enemy, blastDmg, true);
            if (!enemy.isBoss) {
              const ex = enemy.x - this.playerX;
              const ez = enemy.z - this.playerZ;
              const ed = Math.hypot(ex, ez) || 1;
              enemy.x += (ex / ed) * 2.8;
              enemy.z += (ez / ed) * 2.8;
            }
          }
          this.spawnShards(this.playerX, 0.9, this.playerZ, 'vermilion', 16);
          this.rings.push({
            id: this.nextId++,
            x: this.playerX,
            z: this.playerZ,
            radius: 0.8,
            maxRadius: blastRadius,
            life: 0.48,
            maxLife: 0.48,
            tone: 'player',
          });
          this.screenShake = Math.max(this.screenShake, 5.4);
          this.distortionPulse = Math.max(this.distortionPulse, 1.0);
          this.showAlert('White Tesseract · Nova Detonation', 2.0);
          gameAudio.playPulse();
          continue;
        }
        if (c.relicType === 'heal') {
          const healAmount = Math.max(35, Math.round(this.maxHp * 0.35));
          this.hp = Math.min(this.maxHp, this.hp + healAmount);
          const repelHits = this.grid.queryRadius(this.playerX, this.playerZ, 7.0, this.splashBuf);
          for (let rk = 0; rk < repelHits.length; rk++) {
            const re = repelHits[rk];
            if (!this.isEnemyHeavy(re)) {
              const rdx = re.x - this.playerX;
              const rdz = re.z - this.playerZ;
              const rd = Math.hypot(rdx, rdz) || 1;
              re.x += (rdx / rd) * 3.2;
              re.z += (rdz / rd) * 3.2;
            }
          }
          this.rings.push({
            id: this.nextId++,
            x: this.playerX,
            z: this.playerZ,
            radius: 0.5,
            maxRadius: 7.0,
            life: 0.38,
            maxLife: 0.38,
            tone: 'player',
          });
          this.distortionPulse = Math.max(this.distortionPulse, 0.4);
          this.showAlert(`Green Tesseract · +${healAmount} HP`, 2.0);
          gameAudio.playRelic();
          continue;
        }
        if (c.relicType === 'magnet') {
          const maxRadius = 36.0;
          const maxRadiusSq = maxRadius * maxRadius;
          for (let j = 0; j < this.crystals.length; j++) {
            const cr = this.crystals[j];
            if (!cr.relicType) {
              const dx = cr.x - this.playerX;
              const dz = cr.z - this.playerZ;
              if (dx * dx + dz * dz <= maxRadiusSq) {
                cr.magnetized = true;
              }
            }
          }
          this.rings.push({
            id: this.nextId++,
            x: this.playerX,
            z: this.playerZ,
            radius: 0.6,
            maxRadius: 32.0,
            life: 0.52,
            maxLife: 0.52,
            tone: 'player',
          });
          this.distortionPulse = Math.max(this.distortionPulse, 0.55);
          this.showAlert('Red Tesseract · Grand Magnet (36 m)', 2.0);
          gameAudio.playRelic();
          continue;
        }
        if (c.relicType === 'frenzy') {
          this.frenzyTimer += 9.0;
          this.rings.push({
            id: this.nextId++,
            x: this.playerX,
            z: this.playerZ,
            radius: 0.5,
            maxRadius: 6.0,
            life: 0.38,
            maxLife: 0.38,
            tone: 'player',
          });
          this.distortionPulse = Math.max(this.distortionPulse, 0.5);
          this.showAlert(`Yellow Tesseract · RoF ×1.85 (${Math.ceil(this.frenzyTimer)}s)`, 2.0);
          gameAudio.playRelic();
          continue;
        }
        if (c.relicType === 'chronos') {
          this.chronosTimer += 7.0;
          this.rings.push({
            id: this.nextId++,
            x: this.playerX,
            z: this.playerZ,
            radius: 0.7,
            maxRadius: 14.0,
            life: 0.48,
            maxLife: 0.48,
            tone: 'player',
            showSphere: true,
          });
          this.distortionPulse = Math.max(this.distortionPulse, 0.85);
          this.showAlert(`Cyan Tesseract · Temporal Stasis (${Math.ceil(this.chronosTimer)}s)`, 2.4);
          gameAudio.playRelic();
          continue;
        }
        if (c.relicType === 'mirror_clone') {
          const wasActive = this.cloneTimer > 0;
          this.cloneTimer += 12.0;
          if (!wasActive) {
            const spawnAng = this.playerHeading + Math.PI * 0.5;
            const rawX = this.playerX + Math.cos(spawnAng) * 4.2;
            const rawZ = this.playerZ + Math.sin(spawnAng) * 4.2;
            const safe = constrainToArena(
              this.config.arenaId,
              rawX,
              rawZ,
              this.playerX,
              this.playerZ,
              0.9 * this.playerScale,
              this.arenaSeed,
              this.arenaConstrainScratch
            );
            this.cloneX = safe.x;
            this.cloneZ = safe.z;
            this.cloneVx = 0;
            this.cloneVz = 0;
            this.cloneWayX = safe.x;
            this.cloneWayZ = safe.z;
            this.cloneWayTimer = 0.25;
            this.cloneHeading = this.playerHeading;
            this.cloneWeaponCooldowns = {};
            this.cloneOrbitHitCooldowns.clear();
          }
          this.rings.push({
            id: this.nextId++,
            x: this.cloneX,
            z: this.cloneZ,
            radius: 0.5,
            maxRadius: 6.5,
            life: 0.42,
            maxLife: 0.42,
            tone: 'player',
          });
          this.distortionPulse = Math.max(this.distortionPulse, 0.65);
          this.showAlert(`Violet Tesseract · 4D Doppelgänger (${Math.ceil(this.cloneTimer)}s · 50%)`, 2.4);
          gameAudio.playPickup(12);
          continue;
        }

        this.pickupCombo = Math.min(20, this.pickupCombo + 1);
        this.pickupComboTimer = 0.85;
        this.distortionPulse = Math.min(1.2, this.distortionPulse + 0.04);
        gameAudio.playPickup(this.pickupCombo);

        if (this.level >= MAX_RUN_LEVEL) {
          this.xp = this.xpToNext;
          continue;
        }

        const eclipseXpMult =
          this.atmosphericEventKind === 'eclipse'
            ? 1 + 0.35 * this.atmosphericEventBlend
            : this.atmosphericEventKind === 'abyss_surge'
              ? 1 + 0.2 * this.atmosphericEventBlend
              : 1.0;
        const tetherXpMult = 1 + 0.25 * this.coopTetherStrength;
        this.xp +=
          c.value *
          1.35 *
          eclipseXpMult *
          tetherXpMult *
          this.config.dimension.xpMult *
          this.merit.xpMult;

        if (this.xp >= this.xpToNext) {
          this.xp -= this.xpToNext;
          this.level++;
          // Rebalanced XP curve so players reliably reach MAX_RUN_LEVEL (45) around 4-8 minutes
          const earlyXpTable: Record<number, number> = {
            2: 28,
            3: 46,
            4: 68,
            5: 96,
            6: 132,
          };
          this.xpToNext =
            earlyXpTable[this.level] ??
            Math.round(48 + this.level * 12 + this.level * this.level * 0.72);
          if (this.level >= MAX_RUN_LEVEL) {
            this.xp = this.xpToNext;
          }
          if (this.rollChoices().length > 0) {
            leveledUp = true;
          }
          this.distortionPulse = Math.max(this.distortionPulse, 0.85);
          gameAudio.playLevelUp();
        }
        continue;
      }

      if (distSq < 95 * 95) {
        this.crystals[writeIdx++] = c;
      }
    }

    this.crystals.length = writeIdx;
    for (let b = 0; b < spawnedBursts.length; b++) {
      this.crystals.push(spawnedBursts[b]);
    }
    return leveledUp;
  }

  private updateEffects(dt: number): void {
    const enemyDt = this.chronosTimer > 0 ? dt * 0.2 : dt;
    let bw = 0;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      const beamDt = b.kind === 'enemy_laser' ? enemyDt : dt;
      b.life -= beamDt;
      if (b.life > 0) {
        if (b.kind === 'enemy_laser') {
          if (b.sourceEnemyId !== undefined) {
            const shooter = this.enemyById.get(b.sourceEnemyId);
            if (!shooter || shooter.hp <= 0) continue;
            let ang = b.dirAngle ?? Math.atan2(b.z2 - b.z1, b.x2 - b.x1);
            if (b.angularVel) {
              ang += b.angularVel * beamDt;
              b.dirAngle = ang;
            }
            const len = b.beamLen ?? Math.hypot(b.x2 - b.x1, b.z2 - b.z1);
            const muzzle = shooter.radius + 0.58;
            const beamY = this.getEnemyEmitterHeight(shooter);
            b.x1 = shooter.x + Math.cos(ang) * muzzle;
            b.z1 = shooter.z + Math.sin(ang) * muzzle;
            b.x2 = b.x1 + Math.cos(ang) * len;
            b.z2 = b.z1 + Math.sin(ang) * len;
            b.y1 = beamY;
            b.y2 = beamY;
          }
          if (this.config.arenaId === 'columns_zone') {
            const colRay = raycastColumns(b.x1, b.z1, b.x2, b.z2, this.arenaSeed, 0.08, this.columnRayScratch);
            if (colRay.hit) {
              b.x2 = colRay.x;
              b.z2 = colRay.z;
            }
          }
          if (b.damage && b.damage > 0) {
            const dx = b.x2 - b.x1;
            const dz = b.z2 - b.z1;
            const lSq = dx * dx + dz * dz || 1;
            const t = Math.max(
              0,
              Math.min(1, ((this.playerX - b.x1) * dx + (this.playerZ - b.z1) * dz) / lSq)
            );
            const px = b.x1 + t * dx;
            const pz = b.z1 + t * dz;
            const hitR = Math.max(0.45, 0.94 * this.playerScale + b.width * 0.3);
            if (Math.hypot(this.playerX - px, this.playerZ - pz) <= hitR) {
              this.takePlayerHit(b.damage, px, pz);
            }
          }
        }
        this.beams[bw++] = b;
      }
    }
    this.beams.length = bw;

    let ww = 0;
    for (let i = 0; i < this.whipSlashes.length; i++) {
      const ws = this.whipSlashes[i];
      ws.life -= dt;
      if (ws.followPlayer) {
        ws.x = this.playerX;
        ws.z = this.playerZ;
      }
      if (ws.hitEnemyCooldowns) {
        for (const [k, v] of ws.hitEnemyCooldowns) {
          if (v - dt <= 0) ws.hitEnemyCooldowns.delete(k);
          else ws.hitEnemyCooldowns.set(k, v - dt);
        }
      }
      if (!ws.isVisualOnly && ws.damagePerTick && ws.tickTimer !== undefined) {
        ws.tickTimer -= dt;
        if (ws.tickTimer <= 0) {
          ws.tickTimer = 0.14;
          const ang = ws.angle;
          const cosA = Math.cos(ang);
          const sinA = Math.sin(ang);
          const sideX = -sinA;
          const sideZ = cosA;
          const lashLen = ws.length;
          const tanHalfCone = Math.tan((ws.coneRad ?? 0.85) * 0.5);
          const midX = ws.x + cosA * (lashLen * 0.5);
          const midZ = ws.z + sinA * (lashLen * 0.5);
          const maxConeHalfW = tanHalfCone * lashLen * 1.15;
          const candidates = this.grid.queryRadius(
            midX,
            midZ,
            lashLen * 0.58 + maxConeHalfW + 1.5,
            this.queryBuf
          );
          for (let k = 0; k < candidates.length; k++) {
            const e = candidates[k];
            if (ws.hitEnemyCooldowns?.has(e.id)) continue;
            const rx = e.x - ws.x;
            const rz = e.z - ws.z;
            const along = rx * cosA + rz * sinA;
            if (along < -0.4 || along > lashLen + e.radius) continue;
            const across = Math.abs(rx * sideX + rz * sideZ);
            const coneHalfW = Math.max(1.3, tanHalfCone * Math.max(0.95, along)) * 1.15;
            if (across <= coneHalfW + e.radius) {
              ws.hitEnemyCooldowns?.set(e.id, 0.36);
              const forceCrit = Boolean(ws.isBlood && this.rng() < 0.25);
              const tickDmg = ws.damagePerTick ?? 20;
              this.damageEnemy(e, forceCrit ? tickDmg * 1.45 : tickDmg, forceCrit);
              if (!this.isEnemyHeavy(e)) {
                e.x += cosA * 0.35;
                e.z += sinA * 0.35;
              }
            }
          }
        }
      }
      if (ws.life > 0) {
        this.whipSlashes[ww++] = ws;
      } else {
        this.releaseCooldownMap(ws.hitEnemyCooldowns);
      }
    }
    this.whipSlashes.length = ww;

    let rw = 0;
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.life > 0) {
        r.life -= dt;
        const prog = 1 - Math.max(0, r.life) / Math.max(0.001, r.maxLife);
        r.radius = r.maxRadius * (0.12 + prog * 0.88);
        if (r.life > 0) {
          this.rings[rw++] = r;
        } else if (r.fadeOutDuration && r.fadeOutDuration > 0) {
          // Transition seamlessly into harmless 2-second fade-out continuation
          r.fadeOutTimer = r.fadeOutDuration;
          this.rings[rw++] = r;
        }
      } else if (r.fadeOutDuration && r.fadeOutDuration > 0) {
        const nextFade = (r.fadeOutTimer ?? r.fadeOutDuration) - dt;
        r.fadeOutTimer = nextFade;
        if (nextFade > 0) {
          const fadeRatio = Math.max(0, Math.min(1, nextFade / r.fadeOutDuration));
          // Smooth 100% deceleration down to 0 over the 1s fade-out duration
          const smoothStop = fadeRatio * fadeRatio * (3 - 2 * fadeRatio);
          const coastSpd = (r.expandSpeed ?? r.maxRadius * 2.2) * (smoothStop * fadeRatio);
          r.radius += coastSpd * dt;
          this.rings[rw++] = r;
        }
      }
    }
    this.rings.length = rw;

    let sw = 0;
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i];
      s.life -= dt;
      if (s.life > 0) {
        const grav =
          s.tone === 'glitch_dark' || s.tone === 'glitch_light'
            ? 2.2
            : s.tone === 'dust'
              ? 4.5
              : s.tone === 'ember'
                ? 18
                : 26;
        s.vy -= grav * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;

        const floorY = Math.max(0.08, s.sy * 0.38);
        if (s.y <= floorY) {
          s.y = floorY;
          if (s.vy < -1.1) {
            s.vy = -s.vy * 0.44;
            s.vx *= 0.74;
            s.vz *= 0.74;
            s.spinX *= 0.65;
            s.spinY *= 0.65;
            s.spinZ *= 0.65;
          } else {
            s.vy = 0;
            const slideDamp = Math.exp(-8.5 * dt);
            const spinDamp = Math.exp(-10 * dt);
            s.vx *= slideDamp;
            s.vz *= slideDamp;
            s.spinX *= spinDamp;
            s.spinY *= spinDamp;
            s.spinZ *= spinDamp;
          }
        }
        s.rx += s.spinX * dt;
        s.ry += s.spinY * dt;
        s.rz += s.spinZ * dt;
        this.shards[sw++] = s;
      }
    }
    this.shards.length = sw;

    // Update active red critical lightning strikes
    let cbw = 0;
    for (let i = 0; i < this.critBolts.length; i++) {
      const cb = this.critBolts[i];
      cb.life -= dt;
      if (cb.life > 0) {
        this.critBolts[cbw++] = cb;
      }
    }
    this.critBolts.length = cbw;
    this.critPopups.length = 0;
  }

  getHudSnapshot(): HudSnapshot {
    const stats = this.computeStats();
    this.cachedActiveBosses.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const en = this.enemies[i];
      if (en.isBoss) {
        const bKind = en.kind as BossKind;
        this.cachedActiveBosses.push({
          id: en.id,
          kind: bKind,
          label: `${this.getBossDisplayName(bKind)}${
            en.modifier ? ` [${ENEMY_MODIFIER_META[en.modifier].label.toUpperCase()}]` : ''
          }`,
          arenaId: BOSS_ARENA_MAP[bKind],
          hp: Math.max(0, Math.ceil(en.hp)),
          maxHp: Math.max(1, en.maxHp),
          modifier: en.modifier,
          x: en.x,
          z: en.z,
        });
      }
    }
    const primaryBoss = this.cachedActiveBosses[0];
    const formTier = this.getFormTier();

    if (this.encounteredDirty) {
      this.encounteredDirty = false;
      this.cachedEncounteredArray = Array.from(this.encounteredEnemies);
    }

    const zoomPct = Math.round((8.5 / this.frustumHalfH) * 100);

    let coopAllies: CoopAllyHudEntry[] | undefined;
    if (this.config.coop) {
      this.coopAlliesHudScratch.length = 0;
      for (let i = 0; i < this.coopRemotesScratch.length; i++) {
        const r = this.coopRemotesScratch[i];
        if (!r.connected) continue;
        this.coopAlliesHudScratch.push({
          slot: r.slot,
          pseudo: r.pseudo,
          level: r.level,
          hpPct: Math.round(r.hpPct),
          status: r.status,
          ghostRemainSec: r.ghostRemainSec,
          energyCss: getEnergyColorDef(r.energyColorId).css,
        });
      }
      coopAllies = this.coopAlliesHudScratch.slice();
    }

    return {
      elapsedSec: this.elapsedSec,
      level: this.level,
      maxRunLevel: MAX_RUN_LEVEL,
      xp: this.xp,
      xpToNext: this.xpToNext,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      kills: this.kills,
      bossesDefeated: this.bossesDefeated,
      nextBossSec: this.nextBossSec,
      activeEnemyCount: this.enemies.length,
      zoomPct,
      formTier,
      formDescription: getPlayerFormDescription(formTier),
      bossHp: primaryBoss ? primaryBoss.hp : 0,
      bossMaxHp: primaryBoss ? primaryBoss.maxHp : 1,
      bossActive: Boolean(primaryBoss),
      bossLabel: primaryBoss ? primaryBoss.label : null,
      activeBosses: this.cachedActiveBosses.slice(),
      alertMessage: this.alertTimer > 0 ? this.alertMessage : null,
      frenzySec: this.frenzyTimer,
      chronosSec: this.chronosTimer,
      cloneSec: this.cloneTimer,
      shieldReady: (this.passiveRanks.passive_thorns ?? 0) > 0 && this.shieldCooldown <= 0,
      shieldCooldownSec: this.shieldCooldown,
      shieldHitTimer: this.shieldHitTimer,
      shieldReloadFlashTimer: this.shieldReloadFlashTimer,
      weapons: this.cachedWeaponsSnapshot,
      passives: this.cachedPassivesSnapshot,
      synergies: stats.synergies,
      stats: {
        damageMult: stats.damageMult,
        reloadBonusPct: stats.reloadBonusPct,
        areaBonusPct: stats.areaBonusPct,
        areaMult: stats.areaMult,
        speedMult: stats.speedMult,
        regenPerSec: stats.regenPerSec,
        critChance: stats.critChance,
        damageReductionPct: stats.damageReductionPct,
      },
      encounteredEnemies: this.cachedEncounteredArray,
      directorIntensity: Number(this.directorIntensity.toFixed(2)),
      activeWaveLabel: this.activeWaveTimer > 0 ? this.activeWaveLabel : null,
      pendingUltimateWeapon: this.pendingUltimateWeapon,
      pendingEvolution: this.pendingEvolution,
      atmosphericEvent: this.atmosphericEventKind
        ? {
            kind: this.atmosphericEventKind,
            remainingSec: this.atmosphericEventRemaining,
            durationSec: this.atmosphericEventDuration,
            blend: this.atmosphericEventBlend,
          }
        : null,
      deathPhase: this.deathPhase,
      deathFlashAlpha: this.deathFlashAlpha,
      hasMoved: this.hasPlayerMoved,
      overflowIntensity: Number(this.getOverflowIntensity().toFixed(3)),
      coopActive: Boolean(this.config.coop),
      coopRoomCode: this.config.coop?.roomCode,
      coopPlayerCount: this.config.coop ? this.getCoopActivePlayerCount() : undefined,
      coopDifficultyMult: this.config.coop ? Number(this.getCoopDifficultyMult().toFixed(2)) : undefined,
      coopTetherPct: this.config.coop ? Math.round(this.coopTetherStrength * 25) : undefined,
      coopLinkedCount: this.config.coop ? this.coopLinkedCount : undefined,
      coopStatus: this.config.coop ? this.coopStatus : undefined,
      coopGhostRemainSec: this.config.coop ? this.coopGhostTimer : undefined,
      coopAllies,
      coopRelayStatus: this.config.coop ? this.coopSession?.getStatus() : undefined,
    };
  }
}

export { ENEMY_MODIFIER_META };
