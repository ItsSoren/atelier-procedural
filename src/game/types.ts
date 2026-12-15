export type GameStatus =
  | 'INTRO_CURTAIN'
  | 'INTRO_CINEMATIC'
  | 'TITLE_MENU'
  | 'CONSTELLATION'
  | 'COOP_LOBBY'
  | 'PLAYING'
  | 'LEVEL_UP'
  | 'PAUSED'
  | 'GAME_OVER';

export type WeaponId =
  | 'lance'
  | 'laser'
  | 'orbit'
  | 'familiar'
  | 'disc'
  | 'arc'
  | 'quake'
  | 'mortar'
  | 'pylon'
  | 'scythe'
  | 'vortex'
  | 'whip'
  | 'trail'
  | 'star_boomerang'
  | 'tesseract_mines'
  | 'pendulum'
  | 'diapason'
  | 'guillotine'
  | 'minkowski';

export type WeaponVariantId =
  | 'lance_var_velocity'
  | 'lance_var_volley'
  | 'disc_var_orbit'
  | 'disc_var_shatter'
  | 'whip_var_crimson'
  | 'whip_var_cyclone'
  | 'trail_var_scorch'
  | 'trail_var_ribbon'
  | 'boomerang_var_split'
  | 'boomerang_var_nova'
  | 'quake_var_compress'
  | 'quake_var_mantle'
  | 'mine_var_saturation'
  | 'mine_var_singularity'
  | 'guillotine_var_frame'
  | 'guillotine_var_verdict'
  | 'laser_var_sweep'
  | 'laser_var_focus'
  | 'orbit_var_bastion'
  | 'orbit_var_slingshot'
  | 'arc_var_chain'
  | 'arc_var_polar'
  | 'arc_var_web'
  | 'scythe_var_bulwark'
  | 'scythe_var_crest'
  | 'familiar_var_swarm'
  | 'familiar_var_artillery'
  | 'familiar_var_tether'
  | 'mortar_var_quarry'
  | 'mortar_var_colossus'
  | 'pylon_var_gravity'
  | 'pylon_var_network'
  | 'pendulum_var_joint'
  | 'pendulum_var_plummet'
  | 'pendulum_var_triad'
  | 'vortex_var_horizon'
  | 'vortex_var_fold'
  | 'diapason_var_overtone'
  | 'diapason_var_null'
  | 'minkowski_var_trail'
  | 'minkowski_var_paradox';

export type UltimateVariantId =
  | 'lance_hypersonic'
  | 'lance_fan'
  | 'lance_detonate'
  | 'laser_sweep'
  | 'laser_focus'
  | 'laser_mirror'
  | 'laser_overbeam'
  | 'orbit_fortress'
  | 'orbit_ram'
  | 'orbit_magnet'
  | 'orbit_halo'
  | 'familiar_swarm'
  | 'familiar_interceptor'
  | 'familiar_artillery'
  | 'familiar_siege'
  | 'familiar_tether'
  | 'familiar_web'
  | 'disc_boomerang'
  | 'disc_fractal'
  | 'disc_spin'
  | 'arc_storm'
  | 'arc_overdrive'
  | 'arc_skybolt'
  | 'arc_dipole'
  | 'arc_cage'
  | 'arc_lattice'
  | 'quake_triple'
  | 'quake_collapse'
  | 'quake_echo'
  | 'quake_gravity'
  | 'mortar_rain'
  | 'mortar_barrage'
  | 'mortar_titan'
  | 'mortar_barricade'
  | 'mortar_citadel'
  | 'pylon_blackhole'
  | 'pylon_overclock'
  | 'pylon_wall'
  | 'pylon_spire'
  | 'scythe_whirl'
  | 'scythe_phantom'
  | 'scythe_execute'
  | 'scythe_shatter'
  | 'vortex_binary'
  | 'vortex_supernova'
  | 'vortex_wormhole'
  | 'vortex_hawking'
  | 'whip_blood'
  | 'whip_tempest'
  | 'whip_fracture'
  | 'trail_inferno'
  | 'trail_detonate'
  | 'trail_mirror'
  | 'boomerang_prism'
  | 'boomerang_orbit'
  | 'boomerang_stellar'
  | 'mine_cluster'
  | 'mine_relay'
  | 'mine_stasis'
  | 'mine_supernova'
  | 'pendulum_chaos'
  | 'pendulum_whip'
  | 'pendulum_hammer'
  | 'pendulum_quake'
  | 'pendulum_clock'
  | 'pendulum_chrono'
  | 'diapason_crescendo'
  | 'diapason_chord'
  | 'diapason_silence'
  | 'diapason_requiem'
  | 'guillotine_grid'
  | 'guillotine_execute'
  | 'guillotine_cross'
  | 'guillotine_apex'
  | 'minkowski_army'
  | 'minkowski_converge'
  | 'minkowski_armed'
  | 'minkowski_implosion';

export interface WeaponVariantDef {
  id: WeaponVariantId;
  weaponId: WeaponId;
  name: string;
  tagline: string;
  description: string;
  tags: string[];
  ultimateIds: UltimateVariantId[];
}

export interface UltimateVariantDef {
  id: UltimateVariantId;
  weaponId: WeaponId;
  name: string;
  tagline: string;
  description: string;
  tags: string[];
}

export interface PendingEvolution {
  weaponId: WeaponId;
  tier: 'variant' | 'ultimate';
}

export type PassiveId =
  | 'passive_damage'
  | 'passive_reload'
  | 'passive_area'
  | 'passive_hull'
  | 'passive_crit'
  | 'passive_vampirism'
  | 'passive_echo'
  | 'passive_thorns'
  | 'passive_reactive_armor';

export type AbilityId = WeaponId | PassiveId;
export type AbilityCategory = 'weapon' | 'passive';
export type PlayerFormTier = 1 | 2 | 3 | 4;

export type AbilityRarity = 'common' | 'rare' | 'epic';

export interface WeaponDefinition {
  id: WeaponId;
  category: 'weapon';
  rarity?: AbilityRarity;
  shortName: string;
  title: string;
  description: string;
  awakenedDescription: string;
  maxRank: number;
  variantRank?: number;
  variants?: WeaponVariantDef[];
  ultimates: UltimateVariantDef[];
}

export interface PassiveDefinition {
  id: PassiveId;
  category: 'passive';
  rarity?: AbilityRarity;
  shortName: string;
  title: string;
  description: string;
  maxRank: number;
}

export interface SynergyInfo {
  id: string;
  description: string;
  weaponHint: string;
  bonusText: string;
  active: boolean;
}

export interface UpgradeChoice {
  uid: string;
  category: AbilityCategory;
  id: AbilityId;
  rarity?: AbilityRarity;
  badgeLabel: string;
  shortTitle: string;
  description: string;
  statTags: string[];
  statsLine: string;
  nextRank: number;
  maxRank: number;
  isVariantTier?: boolean;
  isAwakening: boolean;
  smartReason?: string;
}

export type BossKind =
  | 'boss_architect'
  | 'boss_seraph'
  | 'boss_leviathan'
  | 'boss_mirage'
  | 'boss_dunespire'
  | 'boss_sirocco'
  | 'boss_caryatid'
  | 'boss_keystone'
  | 'boss_architrave'
  | 'boss_eclipse'
  | 'boss_abyssal_bell'
  | 'boss_null_hydra'
  | 'boss_bridgebreaker'
  | 'boss_maelstrom'
  | 'boss_sovereign';

export type EnemyKind =
  | 'tetra_dart'
  | 'octa_drone'
  | 'cube_heavy'
  | 'prism_turret'
  | 'orb_caster'
  | 'spike_star'
  | 'dodeca_guard'
  | 'obelisk_colossus'
  | 'torus_weaver'
  | 'chrono_sentinel'
  | BossKind;

export type StandardEnemyKind = Exclude<EnemyKind, BossKind>;

export type ChimeraAbilityId =
  | 'orb_fan'
  | 'mini_laser'
  | 'ground_slam'
  | 'phase_blink'
  | 'grav_pulse'
  | 'death_split'
  | 'dash_flank';

export type ChimeraCrownKind = 'torus' | 'halo' | 'crown' | 'blades';

export interface ChimeraSpec {
  sx: number;
  sy: number;
  sz: number;
  crownKind: ChimeraCrownKind;
  crownScale: number;
  crownYOffset: number;
  tintHex: number;
  abilities: ChimeraAbilityId[];
  spinRate: number;
  isOverflowAnomaly?: boolean;
  overflowPattern?: 'stutter' | 'cardinal' | 'spiral';
}

export interface ActiveBossHudInfo {
  id: number;
  kind: BossKind;
  label: string;
  arenaId: SpawnArenaId;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  modifier?: EnemyModifierId;
  screenX?: number;
  screenY?: number;
  offScreen?: boolean;
  angleRad?: number;
  distance?: number;
}

export type EnemyModifierId = 'glitch' | 'big' | 'phase' | 'aegis' | 'volatile' | 'siphon' | 'nemesis';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  xpValue: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  flashTimer: number;
  isElite: boolean;
  isBoss: boolean;
  dashCooldown: number;
  telegraphTimer: number;
  telegraphX: number;
  telegraphZ: number;
  laserCooldown?: number;
  orbCooldown?: number;
  orbChargeTimer?: number;
  orbChargeMax?: number;
  pulseCooldown?: number;
  isChargingSquad?: boolean;
  chargeVx?: number;
  chargeVz?: number;
  spawnAnim: number;
  modifier?: EnemyModifierId;
  waveTintHex?: number;
  teleportCooldown?: number;
  phaseCooldown?: number;
  shieldBroken?: boolean;
  slowTimer?: number;
  stunTimer?: number;
  fractureDebuffTimer?: number;
  scaleMult?: number;
  chronosMarkedDmg?: number;
  polarCharge?: number;
  navSide?: number;
  navTimer?: number;
  navStuckTimer?: number;
  navLastDist?: number;
  reverbChargeTimer?: number;
  reverbDamage?: number;
  nemesisLaserTimer?: number;
  nemesisMinionTimer?: number;
  siphonPulseTimer?: number;
  resonanceTimer?: number;
  resonanceMaxTimer?: number;
  isSplitChild?: boolean;
  resonanceTickTimer?: number;
  resonanceDamage?: number;
  resonanceStacks?: number;
  resonanceVariant?: UltimateVariantId;
  resonanceGroupId?: number;
  bossSlamCooldown?: number;
  bossSummonCooldown?: number;
  bossSpecialCooldown?: number;
  bossPhaseIdx?: number;
  bossAuxAngle?: number;
  chimeraSpec?: ChimeraSpec;
  chimeraCooldownA?: number;
  chimeraCooldownB?: number;
  isDecoy?: boolean;
  decoyLife?: number;
  jumpHeight?: number;
  hasSplit?: boolean;
  invulnTimer?: number;
  syncId?: number;
  bossAttackKind?: number;
  bossAttackSeq?: number;
  bossDirRad?: number;
}

export type DimensionFloorStyle =
  | 'grid_slabs'
  | 'hex_mosaic'
  | 'circuit_matrix'
  | 'strata_plates'
  | 'concentric_rings';

export type DimensionPropStyle =
  | 'stepped_plinths'
  | 'monolith_spires'
  | 'broken_arches'
  | 'crystal_clusters';

export type DimensionRegime = 'auto' | 'swarm' | 'elite' | 'chaos';

export type TesseractColorId =
  | 'obsidian'
  | 'slate_chalk'
  | 'titanium_silver'
  | 'bronze_forge'
  | 'vermilion_lacquer'
  | 'cobalt_steel'
  | 'teal_patina'
  | 'emerald_jade'
  | 'rose_quartz'
  | 'crimson_ruby'
  | 'void_indigo'
  | 'amethyst_royal'
  | 'astral_platinum'
  | 'celestial_gold'
  | 'terracotta_ochre'
  | 'arctic_glacier'
  | 'acid_chartreuse'
  | 'abyssal_coral';

export type TesseractMaterialId =
  | 'matte_clay'
  | 'satin_ceramic'
  | 'frosted_quartz'
  | 'brushed_metal'
  | 'anodized_chrome'
  | 'translucent_crystal'
  | 'iridescent_prism'
  | 'obsidian'
  | 'velvet_carbon'
  | 'solar_mercury';

export type EnergyColorId =
  | 'prism_classic'
  | 'cyan_flux'
  | 'emerald_pulse'
  | 'azure_plasma'
  | 'amber_solar'
  | 'crimson_flare'
  | 'violet_astral'
  | 'frost_mint'
  | 'crimson_nova'
  | 'pure_gold'
  | 'coral_ignition'
  | 'chartreuse_volt'
  | 'glacier_ice'
  | 'obsidian_eclipse';

export type EnchantmentColorId =
  | 'arcane_violet'
  | 'aether_cyan'
  | 'emerald_rune'
  | 'solar_gold'
  | 'crimson_curse'
  | 'astral_rose'
  | 'frost_silver'
  | 'void_indigo'
  | 'prismatic_glint'
  | 'bicolor_void_gold'
  | 'bicolor_cyber_magenta'
  | 'bicolor_astral_mint'
  | 'bicolor_solar_crimson';

export interface EnergyColorPalette {
  primaryHex: number;
  secondaryHex: number;
  glowHex: number;
  ambientHex: number;
  cssPrimary: string;
  cssSecondary: string;
}

export type SpawnArenaId =
  | 'base'
  | 'fog_desert'
  | 'columns_zone'
  | 'abyss'
  | 'colossal_island';

export interface PlayerProgressionStore {
  totalXp: number;
  level: number;
  selectedTesseractColor: TesseractColorId;
  selectedTesseractMaterial: TesseractMaterialId;
  selectedEnergyColor: EnergyColorId;
  selectedArena: SpawnArenaId;
  enchantEnabled: boolean;
  selectedEnchantColor: EnchantmentColorId;
  seenUnlockIds: string[];
}

export interface RunXpBreakdown {
  xpEarned: number;
  baseXpEarned?: number;
  arenaId?: SpawnArenaId;
  arenaXpMult?: number;
  arenaXpPct?: number;
  oldLevel: number;
  newLevel: number;
  unlockedStarters: WeaponId[];
  unlockedArenas: SpawnArenaId[];
  unlockedColors: TesseractColorId[];
  unlockedMaterials: TesseractMaterialId[];
  unlockedEnergies: EnergyColorId[];
  unlockedEnchants: EnchantmentColorId[];
  unlockedConstellations: MeritSkillId[];
}

export interface ActiveProjectile {
  id: number;
  kind:
    | 'lance'
    | 'familiar_bolt'
    | 'disc'
    | 'mortar_shell'
    | 'enemy_orb'
    | 'scythe_wave'
    | 'vortex_orb'
    | 'star_boomerang'
    | 'tesseract_mine';
  x: number;
  z: number;
  vx: number;
  vz: number;
  y: number;
  vy: number;
  targetX?: number;
  targetZ?: number;
  radius: number;
  damage: number;
  pierce: number;
  bouncesLeft: number;
  life: number;
  maxLife: number;
  spin: number;
  isAwakened: boolean;
  hitIds: Set<number>;
  variant?: UltimateVariantId;
  returnToPlayer?: boolean;
  spinStationaryTimer?: number;
  grindTickTimer?: number;
  isMini?: boolean;
  explodeOnHit?: boolean;
  arcSpan?: number;
  baseAngle?: number;
  boomerangPhase?: number;
  isEcho?: boolean;
  fromClone?: boolean;
  pushedCount?: number;
  visualScale?: number;
  scaleX?: number;
  scaleZ?: number;
  trailHistory?: Array<{ x: number; z: number; yaw: number; scale: number }>;
  outgoing?: boolean;
  armed?: boolean;
  armTimer?: number;
  originX?: number;
  originZ?: number;
  spinMult?: number;
  returnDamageMult?: number;
  orbitPhaseTimer?: number;
  orbitCenterX?: number;
  orbitCenterZ?: number;
  orbitAngle?: number;
  homingPlayer?: boolean;
  homingTurnRate?: number;
  shockwaveWall?: boolean;
  subTickTimer?: number;
  isVisualOnly?: boolean;
  visualColorHex?: number;
}

export interface ActiveWhipSlash {
  id: number;
  x: number;
  z: number;
  angle: number;
  length: number;
  width: number;
  life: number;
  maxLife: number;
  isBlood?: boolean;
  isAwakened?: boolean;
  isEcho?: boolean;
  sweepSign: number;
  coneRad?: number;
  followPlayer?: boolean;
  damagePerTick?: number;
  tickTimer?: number;
  hitEnemyCooldowns?: Map<number, number>;
  isVisualOnly?: boolean;
  visualColorHex?: number;
}

export type EnemyLaserPattern = 'sniper' | 'sweep' | 'cross' | 'twin_pincer' | 'burst_rail';

export interface ActiveZone {
  id: number;
  kind:
    | 'pylon'
    | 'enemy_laser_telegraph'
    | 'boss_slam_telegraph'
    | 'mortar_crater'
    | 'tesla_wire'
    | 'pylon_wall'
    | 'mortar_barrier'
    | 'vortex_rift'
    | 'wormhole_in'
    | 'wormhole_out'
    | 'trail_tile'
    | 'whip_scar'
    | 'pendulum_breach'
    | 'guillotine_frame'
    | 'boss_cleave_telegraph'
    | 'boss_pull_well'
    | 'boss_pillar_obstacle'
    | 'boss_fracture_scar';
  x: number;
  z: number;
  tx: number;
  tz: number;
  radius: number;
  damagePerTick: number;
  life: number;
  maxLife: number;
  tickTimer: number;
  isAwakened: boolean;
  sourceEnemyId?: number;
  dirAngle?: number;
  beamLen?: number;
  variant?: UltimateVariantId;
  linkedId?: number;
  absorbedCount?: number;
  spin?: number;
  laserPattern?: EnemyLaserPattern;
  trackRatio?: number;
  sweepRate?: number;
  beamAngularVel?: number;
  beamDuration?: number;
  beamWidth?: number;
  burstRemaining?: number;
  lockDuration?: number;
  sourceY?: number;
  startRadius?: number;
  maxRadius?: number;
  length?: number;
  width?: number;
  sweepSign?: number;
  rank?: number;
  snapped?: boolean;
  isGrid?: boolean;
  subTickTimer?: number;
  pullStrength?: number;
  innerSafeRadius?: number;
  jumpSourceEnemyId?: number;
  isDevastating?: boolean;
  isVisualOnly?: boolean;
  visualColorHex?: number;
}

export interface ActiveBeam {
  id: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  y1?: number;
  y2?: number;
  width: number;
  life: number;
  maxLife: number;
  kind:
    | 'laser'
    | 'arc'
    | 'enemy_laser'
    | 'tether'
    | 'orbit_link'
    | 'vortex_link'
    | 'resonance_link';
  sourceEnemyId?: number;
  dirAngle?: number;
  beamLen?: number;
  isUlt?: boolean;
  isEcho?: boolean;
  laserPattern?: EnemyLaserPattern;
  angularVel?: number;
  damage?: number;
  isVisualOnly?: boolean;
  visualColorHex?: number;
}

export interface ShockRing {
  id: number;
  x: number;
  z: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  tone: 'dark' | 'vermilion' | 'brass' | 'player' | 'enemy_blast' | 'echo';
  isEcho?: boolean;
  showSphere?: boolean;
  fadeOutDuration?: number;
  fadeOutTimer?: number;
  expandSpeed?: number;
}

export type RelicBonusType = 'nova' | 'magnet' | 'heal' | 'frenzy' | 'chronos' | 'mirror_clone';

export interface XpCrystal {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  suckProgress: number;
  value: number;
  tier: 1 | 2 | 3;
  magnetized: boolean;
  phase: number;
  visualScale?: number;
  isBossMegaDrop?: boolean;
  relicType?: RelicBonusType;
  isCoopShare?: boolean;
}

export type ShardShape = 'cube' | 'wedge' | 'slab' | 'prism';

export interface FractureShard {
  id: number;
  shape: ShardShape;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  sx: number;
  sy: number;
  sz: number;
  life: number;
  maxLife: number;
  tone:
    | 'clay'
    | 'vermilion'
    | 'brass'
    | 'dust'
    | 'glitch_dark'
    | 'glitch_light'
    | 'ember'
    | 'gold'
    | 'crimson';
}

export interface CritPopup {
  id: number;
  x: number;
  y: number;
  z: number;
  value: number;
  life: number;
  maxLife: number;
}

export interface CritBolt {
  id: number;
  x: number;
  y: number;
  z: number;
  sourceX: number;
  sourceZ: number;
  life: number;
  maxLife: number;
  seed: number;
}

export interface OrbitVisualState {
  x: number;
  z: number;
  angle: number;
  scale: number;
  ringIndex?: number;
  detached?: boolean;
}

export interface FamiliarVisualState {
  x: number;
  y: number;
  z: number;
  angle: number;
  scale: number;
  isAwakened: boolean;
}

export interface PendulumVisualState {
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  bobX: number;
  bobY: number;
  bobZ: number;
  subBobX: number;
  subBobY: number;
  subBobZ: number;
  hasSubBob: boolean;
  axisAngle: number;
  swingRadius: number;
  swingPhase: number;
  bobScale: number;
  isAwakened: boolean;
}

export interface MinkowskiReflectionState {
  x: number;
  z: number;
  heading: number;
  scale: number;
  alpha: number;
  pulseFlash: number;
  converging: boolean;
  isAwakened: boolean;
  hpRatio: number;
  tauntPulse: number;
  rollPhase: number;
}

export interface ArenaModifier {
  id: string;
  description: string;
  damageMult: number;
  reloadMult: number;
  areaMult: number;
  speedMult: number;
  magnetMult: number;
}

export interface ClayBiome {
  id: string;
  description: string;
  floorHex: number;
  gridHex: number;
  fogHex: number;
  pillarHex: number;
  accentHex: number;
  uiAccent: string;
  floorStyle: DimensionFloorStyle;
  propStyle: DimensionPropStyle;
}

export type MeritTier = 'normal' | 'powerful' | 'ultimate';

export type MeritSkillId =
  | 'vitality'
  | 'might'
  | 'haste'
  | 'velocity'
  | 'amplitude'
  | 'compression'
  | 'siphon'
  | 'pact_swarm'
  | 'pact_ascension'
  | 'pact_void';

export interface MeritSkillDef {
  id: MeritSkillId;
  name: string;
  shortName: string;
  category: 'core' | 'pact';
  maxSlots: number;
  unitLabel: string;
  description: string;
  perUnitSummary: string;
  accentHex: string;
  glowHex: string;
  posX: number;
  posY: number;
  worldX: number;
  worldZ: number;
}

export interface MeritStore {
  killBank: number;
  reserve: Record<MeritTier, number>;
  sockets: Record<MeritSkillId, MeritTier[]>;
}

export interface WeaponTreeStore {
  unlockedVariants: WeaponVariantId[];
  unlockedUltimates: UltimateVariantId[];
  weaponRanks: Record<WeaponId, number>;
}

export interface WeaponMasteryBonus {
  rank: number;
  damageMult: number;
  reloadBonus: number;
  areaMult: number;
}

export interface MeritBonuses {
  hpMult: number;
  damageMult: number;
  reloadBonus: number;
  speedMult: number;
  areaMult: number;
  playerScale: number;
  regenPerSec: number;
  magnetMult: number;
  enemySpawnMult: number;
  xpMult: number;
  eliteChanceBonus: number;
  extraRerolls: number;
  enemyHpMult: number;
  enemySpeedMult: number;
}

export interface DimensionProfile {
  word: string;
  title: string;
  regime: 'swarm' | 'elite' | 'chaos';
  regimeLabel: string;
  difficultyLabel: string;
  difficultyStars: number;
  wordLength: number;
  enemyFocusLabel: string;
  dominantEnemies: EnemyKind[];
  bossTitle: string;
  spawnMult: number;
  eliteChance: number;
  hpMult: number;
  enemySpeedMult: number;
  xpMult: number;
}

export interface RunConfig {
  dimensionWord: string;
  dimension: DimensionProfile;
  biome: ClayBiome;
  modifier: ArenaModifier;
  startingWeapon: WeaponId;
  regimeOverride: DimensionRegime;
  meritBonuses?: MeritBonuses;
  weaponTree?: WeaponTreeStore;
  arenaId: SpawnArenaId;
  tesseractColorId: TesseractColorId;
  tesseractMaterialId: TesseractMaterialId;
  energyColorId: EnergyColorId;
  energyHex: number;
  energyCss: string;
  energyPalette: EnergyColorPalette;
  enchantEnabled: boolean;
  enchantColorId: EnchantmentColorId;
  enchantHex: number;
  enchantCss: string;
  enchantRainbow: boolean;
  enchantIsBiColor?: boolean;
  enchantSecondaryHex?: number;
  firstRunGuided?: boolean;
  coop?: CoopRunConfig;
}

export type CoopPlayerStatus = 'alive' | 'shield' | 'ghost';

export interface CoopMemberSnapshot {
  uid: string;
  pseudo: string;
  slot: number;
  tesseractColorId: TesseractColorId;
  energyColorId: EnergyColorId;
  ready: boolean;
  tesseractMaterialId?: TesseractMaterialId;
  enchantEnabled?: boolean;
  enchantColorId?: EnchantmentColorId;
  accountLevel?: number;
}

export interface CoopRunConfig {
  roomCode: string;
  slot: number;
  pseudo: string;
  isHost: boolean;
  twChannelId: string;
  seed: number;
  initialPlayerCount: number;
  members: CoopMemberSnapshot[];
}

export interface CoopHostBossState {
  syncId: number;
  kind: EnemyKind;
  x: number;
  z: number;
  hpPermille: number; // 0..1000
  phase: number;      // 1..4
  attackKind: number; // 0..7
  attackSeq: number;  // 0..15
  invuln: boolean;
  dirRad: number;
}

export interface RemotePlayerState {
  slot: number;
  pseudo: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  prevX: number;
  prevZ: number;
  prevVx: number;
  prevVz: number;
  prevPacketAtMs: number;
  smoothVx: number;
  smoothVz: number;
  renderX: number;
  renderZ: number;
  renderHeading: number;
  heading: number;
  level: number;
  hpPct: number;
  status: CoopPlayerStatus;
  ghostRemainSec: number;
  tesseractColorId: TesseractColorId;
  energyColorId: EnergyColorId;
  tesseractMaterialId: TesseractMaterialId;
  enchantEnabled?: boolean;
  enchantColorId?: EnchantmentColorId;
  accountLevel?: number;
  isHost?: boolean;
  lastWeaponId: WeaponId;
  lastWeaponRank: number;
  lastWeaponTier: 0 | 1 | 2;
  fireSeq: number;
  fireAngle: number;
  fireTargetDist: number;
  secondWeaponId: WeaponId;
  secondWeaponRank: number;
  secondFireSeq: number;
  secondFireAngle: number;
  orbitRank: number;
  shieldRank: number;
  auraRank: number;
  pendulumRank: number;
  minkowskiRank: number;
  inLobby?: boolean;
  lobbyReady?: boolean;
  lobbyEmote?: number;
  bossDmgSeq?: number;
  bossDmgTotal?: number;
  bossDmgTargetSyncId?: number;
  killSyncId1?: number;
  killSyncId2?: number;
  killSeq: number;
  killX: number;
  killZ: number;
  killTier: 1 | 2 | 3;
  lastPacketAtMs: number;
  connected: boolean;
  pingPulse?: number;
}

export interface TetherLinkVisual {
  slotA: number;
  slotB: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  colorHexA: number;
  colorHexB: number;
  strength: number;
}

export interface ProjectedPlayerLabel {
  slot: number;
  pseudo: string;
  screenX: number;
  screenY: number;
  visible: boolean;
  status: CoopPlayerStatus;
  ghostRemainSec: number;
  hpPct: number;
  tetherPct: number;
  energyCss: string;
  isLocal: boolean;
  accountLevel?: number;
  isHost?: boolean;
  isReady?: boolean;
}

export interface CoopAllyHudEntry {
  slot: number;
  pseudo: string;
  level: number;
  hpPct: number;
  status: CoopPlayerStatus;
  ghostRemainSec: number;
  energyCss: string;
}

export interface WeaponSlotInfo {
  id: WeaponId;
  shortName: string;
  description: string;
  rank: number;
  maxRank: number;
  variantRank?: number;
  variantId?: WeaponVariantId;
  isAwakened: boolean;
  ultimateVariant?: UltimateVariantId;
}

export interface PassiveSlotInfo {
  id: PassiveId;
  shortName: string;
  description: string;
  rank: number;
  maxRank: number;
}

export interface PlayerStatsSnapshot {
  damageMult: number;
  reloadBonusPct: number;
  areaBonusPct: number;
  areaMult: number;
  speedMult: number;
  regenPerSec: number;
  critChance?: number;
  damageReductionPct?: number;
}

export type AtmosphericEventKind =
  | 'fog'
  | 'eclipse'
  | 'prismatic_storm'
  | 'sand_gust'
  | 'pillar_resonance'
  | 'abyss_surge'
  | 'void_tides';

export interface AtmosphericEventSnapshot {
  kind: AtmosphericEventKind;
  remainingSec: number;
  durationSec: number;
  blend: number;
}

export interface HudSnapshot {
  elapsedSec: number;
  level: number;
  xp: number;
  xpToNext: number;
  hp: number;
  maxHp: number;
  kills: number;
  bossesDefeated: number;
  nextBossSec: number;
  activeEnemyCount: number;
  zoomPct: number;
  formTier: PlayerFormTier;
  formDescription: string;
  bossHp: number;
  bossMaxHp: number;
  bossActive: boolean;
  bossLabel: string | null;
  activeBosses: ActiveBossHudInfo[];
  alertMessage: string | null;
  frenzySec: number;
  chronosSec: number;
  cloneSec: number;
  shieldReady: boolean;
  shieldCooldownSec: number;
  shieldHitTimer: number;
  shieldReloadFlashTimer: number;
  maxRunLevel: number;
  weapons: WeaponSlotInfo[];
  passives: PassiveSlotInfo[];
  synergies: SynergyInfo[];
  stats: PlayerStatsSnapshot;
  encounteredEnemies: EnemyKind[];
  directorIntensity: number;
  activeWaveLabel: string | null;
  pendingUltimateWeapon: WeaponId | null;
  pendingEvolution: PendingEvolution | null;
  atmosphericEvent?: AtmosphericEventSnapshot | null;
  deathPhase?: 'none' | 'freeze' | 'spasm' | 'flash' | 'done';
  overflowIntensity?: number;
  deathFlashAlpha?: number;
  hasMoved?: boolean;
  coopActive?: boolean;
  coopRoomCode?: string;
  coopPlayerCount?: number;
  coopDifficultyMult?: number;
  coopTetherPct?: number;
  coopLinkedCount?: number;
  coopStatus?: CoopPlayerStatus;
  coopGhostRemainSec?: number;
  coopAllies?: CoopAllyHudEntry[];
  coopRelayStatus?: 'offline' | 'connecting' | 'connected' | 'reconnecting';
}

export interface ArenaBestStat {
  bestKills: number;
  bestTimeSec: number;
  bestBosses: number;
  bestLevel: number;
}

export interface CareerRecord {
  bestTimeSec: number;
  bestKills: number;
  bestLevel: number;
  bestBosses: number;
  totalRuns: number;
  totalKills?: number;
  totalPlayTimeSec?: number;
  totalBosses?: number;
  arenaBest?: Partial<Record<SpawnArenaId, ArenaBestStat>>;
}

export interface CodexStore {
  discoveredEnemies: EnemyKind[];
  claimedEnemies?: EnemyKind[];
  awakenedWeapons: WeaponId[];
  discoveredSynergies: string[];
  recentDimensions: string[];
}
