import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Cpu,
  Database,
  Gauge,
  Play,
  Shield,
  Sliders,
  Sparkles,
  Swords,
  Timer,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { PASSIVE_DEFS, PASSIVE_ORDER, WEAPON_DEFS, WEAPON_ORDER } from '../game/catalog';
import {
  estimateDailyFirebaseQuota,
  getFirebaseQuotaSnapshot,
  SPARK_ENTERPRISE_LIMITS,
  type FirebaseQuotaSnapshot,
} from '../game/firebaseQuota';
import { SPAWN_ARENAS } from '../game/progression';
import { PassiveId, SpawnArenaId, WeaponId } from '../game/types';

export interface CustomDebugRunConfig {
  arenaId: SpawnArenaId;
  startingWeapon: WeaponId;
  startLevel: number;
  startMinute: number;
  gameSpeed: number;
  godMode: boolean;
}

export interface DebugRenderStats {
  fps: number;
  frameMs: number;
  effectiveDpr: number;
  dynamicScale: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  qualityPreset: string;
}

interface DebugPanelModalProps {
  open: boolean;
  onClose: () => void;
  inRun: boolean;
  currentSpeed: number;
  godMode: boolean;
  initialArenaId: SpawnArenaId;
  initialWeaponId: WeaponId;
  onChangeGameSpeed: (speed: number) => void;
  onToggleGodMode: () => void;
  onLaunchCustomRun: (config: CustomDebugRunConfig) => void;
  onGrantAccountMax: () => void;
  onGrantMaxMerits: () => void;
  onUnlockAllCodex: () => void;
  onQueueCards: (count: number) => void;
  onGrantWeapon: (id: WeaponId, toMax: boolean) => void;
  onGrantPassive: (id: PassiveId) => void;
  onFullHeal: () => void;
  onAdvanceMinutes: (deltaMin: number) => void;
  onSpawnBoss: () => void;
  onTriggerSpecialWave: () => void;
  onClearEnemies: () => void;
  getRenderStats?: () => DebugRenderStats;
}

const SPEED_OPTIONS = [0.5, 1, 1.5, 2, 3, 4] as const;
const LEVEL_PRESETS = [1, 15, 30, 45, 60] as const;
const MINUTE_PRESETS = [0, 3, 5, 8, 10, 14] as const;

export const DebugPanelModal: React.FC<DebugPanelModalProps> = ({
  open,
  onClose,
  inRun,
  currentSpeed,
  godMode,
  initialArenaId,
  initialWeaponId,
  onChangeGameSpeed,
  onToggleGodMode,
  onLaunchCustomRun,
  onGrantAccountMax,
  onGrantMaxMerits,
  onUnlockAllCodex,
  onQueueCards,
  onGrantWeapon,
  onGrantPassive,
  onFullHeal,
  onAdvanceMinutes,
  onSpawnBoss,
  onTriggerSpecialWave,
  onClearEnemies,
  getRenderStats,
}) => {
  const [tab, setTab] = useState<'custom' | 'give' | 'perf_quota'>('custom');
  const [arenaId, setArenaId] = useState<SpawnArenaId>(initialArenaId);
  const [startingWeapon, setStartingWeapon] = useState<WeaponId>(initialWeaponId);
  const [startLevel, setStartLevel] = useState<number>(45);
  const [startMinute, setStartMinute] = useState<number>(0);
  const [customSpeed, setCustomSpeed] = useState<number>(currentSpeed || 1);
  const [customGodMode, setCustomGodMode] = useState<boolean>(godMode);

  const [giveWeaponId, setGiveWeaponId] = useState<WeaponId>('pendulum');
  const [givePassiveId, setGivePassiveId] = useState<PassiveId>(PASSIVE_ORDER[0]);

  // Perf & Quota telemetry state
  const [liveRenderStats, setLiveRenderStats] = useState<DebugRenderStats | null>(null);
  const [liveQuotaSnap, setLiveQuotaSnap] = useState<FirebaseQuotaSnapshot>(() => getFirebaseQuotaSnapshot());

  // Quota Estimator input state
  const [estDau, setEstDau] = useState<number>(50);
  const [estRunsPerUser, setEstRunsPerUser] = useState<number>(4);
  const [estCoopShare, setEstCoopShare] = useState<number>(0.35);
  const [estLobbyMin, setEstLobbyMin] = useState<number>(2.5);
  const [estPartySize, setEstPartySize] = useState<number>(3);

  // Poll live 3D & Firebase stats when modal is open and on perf_quota tab
  useEffect(() => {
    if (!open || tab !== 'perf_quota') return;
    const update = () => {
      if (getRenderStats) setLiveRenderStats(getRenderStats());
      setLiveQuotaSnap(getFirebaseQuotaSnapshot());
    };
    update();
    const interval = window.setInterval(update, 450);
    return () => window.clearInterval(interval);
  }, [open, tab, getRenderStats]);

  const optimizedProjection = estimateDailyFirebaseQuota({
    dailyActiveUsers: estDau,
    avgRunsPerUser: estRunsPerUser,
    coopShare: estCoopShare,
    avgCoopLobbyMin: estLobbyMin,
    avgPartySize: estPartySize,
    useLegacyPolling: false,
  });

  const legacyProjection = estimateDailyFirebaseQuota({
    dailyActiveUsers: estDau,
    avgRunsPerUser: estRunsPerUser,
    coopShare: estCoopShare,
    avgCoopLobbyMin: estLobbyMin,
    avgPartySize: estPartySize,
    useLegacyPolling: true,
  });

  const handleLaunch = () => {
    const safeLevel = Math.max(1, Math.min(75, Math.round(startLevel) || 1));
    const safeMinute = Math.max(0, Math.min(60, Number(startMinute) || 0));
    onLaunchCustomRun({
      arenaId,
      startingWeapon,
      startLevel: safeLevel,
      startMinute: safeMinute,
      gameSpeed: customSpeed,
      godMode: customGodMode,
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="debug-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-zinc-950/55"
          onClick={onClose}
        >
          <motion.div
            key="debug-modal-panel"
            initial={{ opacity: 0, y: 16, scale: 0.965 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.975 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-[540px] max-h-[90vh] flex flex-col bg-[#F5F4F0] text-zinc-900 border border-zinc-900/20 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-900/12 bg-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <Sliders className="w-4 h-4 text-zinc-800 shrink-0" />
                <h2 className="text-sm font-semibold tracking-tight text-zinc-900 truncate">
                  Debug &amp; Partie Custom
                </h2>
                <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap shrink-0">
                  · Ctrl+Alt+S
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer le panneau debug"
                className="w-8 h-8 flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-900/5 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sandbox Isolation Warning Banner */}
            <div className="px-4 py-2.5 bg-amber-100 border-b border-amber-900/25 text-amber-950 flex items-start gap-2.5">
              <Shield className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-snug">
                <span className="font-bold">Mode Sandbox / Debug actif :</span> votre compte en ligne est temporairement déconnecté et anonymisé pour protéger le classement.{' '}
                <span className="font-semibold">Rechargez la page (F5)</span> pour quitter le debug, annuler tous les dons et reconnecter votre compte.
              </div>
            </div>

            {/* Segmented Tab Bar */}
            <div className="grid grid-cols-3 gap-1 p-1.5 bg-zinc-900/5 border-b border-zinc-900/10">
              <button
                type="button"
                onClick={() => setTab('custom')}
                className={`relative py-2 px-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer text-center ${
                  tab === 'custom'
                    ? 'text-white'
                    : 'text-zinc-700 hover:bg-white/70'
                }`}
              >
                {tab === 'custom' && (
                  <motion.span
                    layoutId="debug-tab-active"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 bg-zinc-900"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">Partie Custom</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('give')}
                className={`relative py-2 px-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer text-center ${
                  tab === 'give'
                    ? 'text-white'
                    : 'text-zinc-700 hover:bg-white/70'
                }`}
              >
                {tab === 'give' && (
                  <motion.span
                    layoutId="debug-tab-active"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 bg-zinc-900"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">Give &amp; Outils</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('perf_quota')}
                className={`relative py-2 px-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer text-center ${
                  tab === 'perf_quota'
                    ? 'text-white'
                    : 'text-zinc-700 hover:bg-white/70'
                }`}
              >
                {tab === 'perf_quota' && (
                  <motion.span
                    layoutId="debug-tab-active"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 bg-zinc-900"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 flex items-center justify-center gap-1">
                  <Activity className="w-3 h-3" />
                  Perf &amp; Quotas
                </span>
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <AnimatePresence mode="wait">
              {tab === 'custom' ? (
                <motion.div
                  key="debug-custom"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-4"
                >
              {/* Arena / Map Selection */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-700">
                  <span>Map / Arène</span>
                  <span className="font-mono text-[11px] text-zinc-500">
                    {SPAWN_ARENAS.find((a) => a.id === arenaId)?.difficultyBadge}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {SPAWN_ARENAS.map((arena) => {
                    const active = arenaId === arena.id;
                    return (
                      <button
                        key={arena.id}
                        type="button"
                        onClick={() => setArenaId(arena.id)}
                        className={`px-2.5 py-2 text-left text-xs border transition-colors cursor-pointer ${
                          active
                            ? 'bg-zinc-900 text-white border-zinc-900 font-semibold'
                            : 'bg-white text-zinc-800 border-zinc-900/15 hover:border-zinc-900/40'
                        }`}
                      >
                        <div className="truncate">{arena.name}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Starting Weapon */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-zinc-700">
                  Arme primaire de départ
                </label>
                <select
                  value={startingWeapon}
                  onChange={(e) => setStartingWeapon(e.target.value as WeaponId)}
                  className="w-full px-3 py-2 text-xs bg-white border border-zinc-900/20 text-zinc-900 focus:outline-none focus:border-zinc-900"
                >
                  {WEAPON_ORDER.map((wid) => (
                    <option key={wid} value={wid}>
                      {WEAPON_DEFS[wid].shortName} — {WEAPON_DEFS[wid].title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Starting Level (triggers sequential card picks!) */}
              <div className="space-y-2 pt-1 border-t border-zinc-900/10">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-700">
                    Niveau de départ
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-zinc-500 font-mono tabular-nums">
                      {startLevel > 1
                        ? `${startLevel} cartes d'affilée`
                        : 'Départ standard'}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={75}
                      value={startLevel}
                      onChange={(e) =>
                        setStartLevel(Math.max(1, Math.min(75, Number(e.target.value) || 1)))
                      }
                      className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-zinc-900/20"
                    />
                  </div>
                </div>
                <input
                  type="range"
                  min={1}
                  max={75}
                  value={startLevel}
                  onChange={(e) => setStartLevel(Number(e.target.value))}
                  className="w-full accent-zinc-900 cursor-pointer"
                />
                <div className="flex items-center gap-1.5 flex-wrap">
                  {LEVEL_PRESETS.map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => setStartLevel(lv)}
                      className={`px-2.5 py-1 text-[11px] font-mono tabular-nums border cursor-pointer transition-colors ${
                        startLevel === lv
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-white text-zinc-700 border-zinc-900/15 hover:border-zinc-900/40'
                      }`}
                    >
                      Niv. {lv}
                    </button>
                  ))}
                </div>
              </div>

              {/* Starting Minute */}
              <div className="space-y-2 pt-1 border-t border-zinc-900/10">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-700">
                    Minute de jeu
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-zinc-500 font-mono tabular-nums">
                      {startMinute >= 9 ? 'Director adaptatif actif' : 'Scaling normal'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={startMinute}
                      onChange={(e) =>
                        setStartMinute(Math.max(0, Math.min(60, Number(e.target.value) || 0)))
                      }
                      className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-zinc-900/20"
                    />
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={Math.min(40, startMinute)}
                  onChange={(e) => setStartMinute(Number(e.target.value))}
                  className="w-full accent-zinc-900 cursor-pointer"
                />
                <div className="flex items-center gap-1.5 flex-wrap">
                  {MINUTE_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setStartMinute(m)}
                      className={`px-2.5 py-1 text-[11px] font-mono tabular-nums border cursor-pointer transition-colors ${
                        startMinute === m
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-white text-zinc-700 border-zinc-900/15 hover:border-zinc-900/40'
                      }`}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
              </div>

              {/* Game Speed + God Mode */}
              <div className="space-y-2 pt-1 border-t border-zinc-900/10">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-700">
                    Vitesse de jeu
                  </span>
                  <span className="text-xs font-mono tabular-nums text-zinc-600">
                    ×{customSpeed}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {SPEED_OPTIONS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setCustomSpeed(spd)}
                      className={`py-1.5 text-xs font-mono tabular-nums border cursor-pointer transition-colors ${
                        customSpeed === spd
                          ? 'bg-zinc-900 text-white border-zinc-900 font-semibold'
                          : 'bg-white text-zinc-800 border-zinc-900/15 hover:border-zinc-900/40'
                      }`}
                    >
                      ×{spd}
                    </button>
                  ))}
                </div>

                <label className="flex items-center justify-between pt-2 cursor-pointer select-none">
                  <span className="text-xs text-zinc-700 font-medium">
                    Activer l&apos;invincibilité (God Mode)
                  </span>
                  <input
                    type="checkbox"
                    checked={customGodMode}
                    onChange={(e) => setCustomGodMode(e.target.checked)}
                    className="w-4 h-4 accent-zinc-900 cursor-pointer"
                  />
                </label>
              </div>

              {/* Primary Launch CTA */}
              <button
                type="button"
                onClick={handleLaunch}
                className="w-full py-3 px-4 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>
                  Démarrer la partie custom
                  {startLevel > 1 ? ` (${startLevel} cartes)` : ''}
                </span>
              </button>
                </motion.div>
              ) : tab === 'give' ? (
                <motion.div
                  key="debug-give"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-4"
                >
              {/* Account / Meta Gives */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-zinc-700">
                  Progression &amp; Compte
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={onGrantAccountMax}
                    className="px-3 py-2.5 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-medium text-left transition-colors cursor-pointer"
                  >
                    Niv. 100 &amp; Skins
                  </button>
                  <button
                    type="button"
                    onClick={onGrantMaxMerits}
                    className="px-3 py-2.5 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-medium text-left transition-colors cursor-pointer"
                  >
                    Max Mérites
                  </button>
                  <button
                    type="button"
                    onClick={onUnlockAllCodex}
                    className="px-3 py-2.5 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-medium text-left transition-colors cursor-pointer"
                  >
                    Tout le Codex
                  </button>
                </div>
              </div>

              {/* Live Run Tools */}
              <div className="space-y-3 pt-2 border-t border-zinc-900/12">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-700">
                    En partie (en direct)
                  </span>
                  {!inRun && (
                    <span className="text-[11px] text-zinc-500">
                      Lance une partie pour utiliser ces outils
                    </span>
                  )}
                </div>

                {/* Live Speed */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-600">
                    <span>Vitesse de jeu actuelle</span>
                    <span className="font-mono tabular-nums font-semibold">×{currentSpeed}</span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {SPEED_OPTIONS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => onChangeGameSpeed(spd)}
                        className={`py-1.5 text-xs font-mono tabular-nums border cursor-pointer transition-colors ${
                          currentSpeed === spd
                            ? 'bg-zinc-900 text-white border-zinc-900 font-semibold'
                            : 'bg-white text-zinc-800 border-zinc-900/15 hover:border-zinc-900/40'
                        }`}
                      >
                        ×{spd}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Card Gives & God Mode */}
                <div className={`grid grid-cols-2 sm:grid-cols-4 gap-1.5 ${!inRun ? 'opacity-45 pointer-events-none' : ''}`}>
                  <button
                    type="button"
                    onClick={() => onQueueCards(1)}
                    className="px-2.5 py-2 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-mono cursor-pointer transition-colors"
                  >
                    +1 Carte
                  </button>
                  <button
                    type="button"
                    onClick={() => onQueueCards(5)}
                    className="px-2.5 py-2 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-mono cursor-pointer transition-colors"
                  >
                    +5 Cartes
                  </button>
                  <button
                    type="button"
                    onClick={() => onQueueCards(10)}
                    className="px-2.5 py-2 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-mono cursor-pointer transition-colors"
                  >
                    +10 Cartes
                  </button>
                  <button
                    type="button"
                    onClick={onFullHeal}
                    className="px-2.5 py-2 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-medium cursor-pointer transition-colors"
                  >
                    Soin 100%
                  </button>
                </div>

                {/* God Mode Toggle */}
                <div className={!inRun ? 'opacity-45 pointer-events-none' : ''}>
                  <button
                    type="button"
                    onClick={onToggleGodMode}
                    className={`w-full py-2 px-3 border text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                      godMode
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-white text-zinc-800 border-zinc-900/20 hover:border-zinc-900/45'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Shield className="w-3.5 h-3.5" />
                      Invincibilité (God Mode)
                    </span>
                    <span className="font-mono text-[11px]">
                      {godMode ? 'ACTIF' : 'INACTIF'}
                    </span>
                  </button>
                </div>

                {/* Give Specific Weapon */}
                <div className={`space-y-1.5 ${!inRun ? 'opacity-45 pointer-events-none' : ''}`}>
                  <div className="text-[11px] font-semibold text-zinc-600">Give Arme</div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={giveWeaponId}
                      onChange={(e) => setGiveWeaponId(e.target.value as WeaponId)}
                      className="flex-1 min-w-0 px-2.5 py-2 text-xs bg-white border border-zinc-900/20 text-zinc-900"
                    >
                      {WEAPON_ORDER.map((wid) => (
                        <option key={wid} value={wid}>
                          {WEAPON_DEFS[wid].shortName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onGrantWeapon(giveWeaponId, false)}
                      className="px-3 py-2 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      +1 Rang
                    </button>
                    <button
                      type="button"
                      onClick={() => onGrantWeapon(giveWeaponId, true)}
                      className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center gap-1"
                    >
                      <Swords className="w-3.5 h-3.5" />
                      Max
                    </button>
                  </div>
                </div>

                {/* Give Specific Passive */}
                <div className={`space-y-1.5 ${!inRun ? 'opacity-45 pointer-events-none' : ''}`}>
                  <div className="text-[11px] font-semibold text-zinc-600">Give Passif</div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={givePassiveId}
                      onChange={(e) => setGivePassiveId(e.target.value as PassiveId)}
                      className="flex-1 min-w-0 px-2.5 py-2 text-xs bg-white border border-zinc-900/20 text-zinc-900"
                    >
                      {PASSIVE_ORDER.map((pid) => (
                        <option key={pid} value={pid}>
                          {PASSIVE_DEFS[pid].shortName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onGrantPassive(givePassiveId)}
                      className="px-3 py-2 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center gap-1"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      +1 Rang
                    </button>
                  </div>
                </div>

                {/* Time / Boss / Wave / Clear */}
                <div className={`grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 ${!inRun ? 'opacity-45 pointer-events-none' : ''}`}>
                  <button
                    type="button"
                    onClick={() => onAdvanceMinutes(2)}
                    className="px-2.5 py-2 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <Timer className="w-3.5 h-3.5" />
                    +2 min
                  </button>
                  <button
                    type="button"
                    onClick={onSpawnBoss}
                    className="px-2.5 py-2 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-medium cursor-pointer transition-colors"
                  >
                    Spawn Boss
                  </button>
                  <button
                    type="button"
                    onClick={onTriggerSpecialWave}
                    className="px-2.5 py-2 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    Vague Spé.
                  </button>
                  <button
                    type="button"
                    onClick={onClearEnemies}
                    className="px-2.5 py-2 bg-white hover:bg-zinc-900 hover:text-white border border-zinc-900/20 text-xs font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Nettoyer
                  </button>
                </div>
              </div>
                </motion.div>
              ) : (
                <motion.div
                  key="debug-perf-quota"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-4"
                >
                  {/* Section A: Live 3D Engine & Adaptive 40 FPS DPR */}
                  <div className="p-3 bg-white border border-zinc-900/15 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
                        <Gauge className="w-4 h-4 text-emerald-600" />
                        <span>Moteur 3D &amp; Cible 40 FPS</span>
                      </div>
                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-emerald-100 text-emerald-900 border border-emerald-300">
                        Régulation Auto DPR
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="p-2 bg-zinc-50 border border-zinc-200">
                        <div className="text-[10px] font-medium text-zinc-500 uppercase">Framerate</div>
                        <div className="flex items-baseline gap-1 mt-0.5">
                          <span className={`text-base font-bold font-mono ${
                            (liveRenderStats?.fps ?? 60) >= 40
                              ? 'text-emerald-600'
                              : (liveRenderStats?.fps ?? 60) >= 32
                                ? 'text-amber-600'
                                : 'text-rose-600'
                          }`}>
                            {liveRenderStats ? Math.round(liveRenderStats.fps) : '--'}
                          </span>
                          <span className="text-[10px] text-zinc-500 font-mono">FPS</span>
                        </div>
                        <div className="text-[10px] text-zinc-500 font-mono mt-0.5">
                          {liveRenderStats ? `${liveRenderStats.frameMs.toFixed(1)}ms` : '--'}
                        </div>
                      </div>

                      <div className="p-2 bg-zinc-50 border border-zinc-200">
                        <div className="text-[10px] font-medium text-zinc-500 uppercase">Résolution DPR</div>
                        <div className="flex items-baseline gap-1 mt-0.5">
                          <span className="text-base font-bold font-mono text-zinc-900">
                            {liveRenderStats ? `${Math.round(liveRenderStats.dynamicScale * 100)}%` : '100%'}
                          </span>
                          <span className="text-[10px] text-zinc-500 font-mono">
                            {liveRenderStats ? `(${liveRenderStats.effectiveDpr.toFixed(2)}x)` : ''}
                          </span>
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-0.5">
                          Plancher 50%
                        </div>
                      </div>

                      <div className="p-2 bg-zinc-50 border border-zinc-200">
                        <div className="text-[10px] font-medium text-zinc-500 uppercase">Preset Qualité</div>
                        <div className="text-xs font-bold font-mono text-zinc-800 mt-1 truncate">
                          {liveRenderStats?.qualityPreset ?? 'Normal'}
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-0.5">
                          Ombres dynamiques
                        </div>
                      </div>

                      <div className="p-2 bg-zinc-50 border border-zinc-200">
                        <div className="text-[10px] font-medium text-zinc-500 uppercase">Draw Calls</div>
                        <div className="text-xs font-bold font-mono text-zinc-900 mt-1">
                          {liveRenderStats?.drawCalls ?? '--'}
                        </div>
                        <div className="text-[10px] text-zinc-500 font-mono mt-0.5">
                          {liveRenderStats ? `${(liveRenderStats.triangles / 1000).toFixed(1)}k tris` : '--'}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] leading-relaxed text-zinc-600 bg-zinc-100/70 p-2 border border-zinc-200">
                      Régulation adaptative continue : abaisse le DPR par pas de 4% en dessous de 40 FPS pour maintenir une fluidité absolue, puis remonte au-delà de 48 FPS.
                    </div>
                  </div>

                  {/* Section B: Session Telemetry (Firebase & TurboWarp) */}
                  <div className="p-3 bg-white border border-zinc-900/15 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
                        <Database className="w-4 h-4 text-sky-600" />
                        <span>Télémétrie Session · Firebase &amp; TurboWarp</span>
                      </div>
                      <span className="text-[10px] font-mono text-zinc-500">Temps réel</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="p-2 bg-zinc-50 border border-zinc-200">
                        <div className="text-[10px] font-medium text-zinc-500 uppercase">Lectures Firestore</div>
                        <div className="text-base font-bold font-mono text-sky-700 mt-0.5">
                          {liveQuotaSnap.reads}
                        </div>
                        <div className="text-[10px] text-zinc-500">Quota: 50 000/j</div>
                      </div>

                      <div className="p-2 bg-zinc-50 border border-zinc-200">
                        <div className="text-[10px] font-medium text-zinc-500 uppercase">Écritures &amp; Del</div>
                        <div className="text-base font-bold font-mono text-amber-700 mt-0.5">
                          {liveQuotaSnap.writes}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          {liveQuotaSnap.deletes > 0 ? `(${liveQuotaSnap.deletes} del)` : 'Quota: 40 000/j'}
                        </div>
                      </div>

                      <div className="p-2 bg-zinc-50 border border-zinc-200">
                        <div className="text-[10px] font-medium text-zinc-500 uppercase">Pushes Firestore</div>
                        <div className="text-base font-bold font-mono text-zinc-800 mt-0.5">
                          {liveQuotaSnap.realtimePushes}
                        </div>
                        <div className="text-[10px] text-zinc-500">Écoutes: {liveQuotaSnap.activeListeners}</div>
                      </div>

                      <div className="p-2 bg-zinc-50 border border-zinc-200">
                        <div className="text-[10px] font-medium text-zinc-500 uppercase">Relais TurboWarp</div>
                        <div className="text-xs font-bold font-mono text-emerald-700 mt-1">
                          ↑{liveQuotaSnap.twPacketsSent} · ↓{liveQuotaSnap.twPacketsReceived}
                        </div>
                        <div className="text-[10px] text-zinc-500">Paquets relais</div>
                      </div>
                    </div>

                    {/* Breakdown by category */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] font-mono bg-zinc-50 p-2 border border-zinc-200">
                      <div>
                        <span className="text-zinc-500">Profil: </span>
                        <span className="font-semibold text-zinc-800">
                          {liveQuotaSnap.byCategory.profile.reads}r/{liveQuotaSnap.byCategory.profile.writes}w
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Leaderboard: </span>
                        <span className="font-semibold text-zinc-800">
                          {liveQuotaSnap.byCategory.leaderboard.reads}r/{liveQuotaSnap.byCategory.leaderboard.writes}w
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Salons: </span>
                        <span className="font-semibold text-zinc-800">
                          {liveQuotaSnap.byCategory.rooms.reads}r/{liveQuotaSnap.byCategory.rooms.writes}w
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Membres: </span>
                        <span className="font-semibold text-zinc-800">
                          {liveQuotaSnap.byCategory.members.reads}r/{liveQuotaSnap.byCategory.members.writes}w
                        </span>
                      </div>
                    </div>

                    {/* TurboWarp Buffer Digits */}
                    <div className="flex items-center justify-between text-[11px] bg-emerald-50 text-emerald-950 p-2 border border-emerald-200">
                      <span>Taille paquet Joueur (P1..P9) : <strong className="font-mono">169 / 256 chiffres</strong></span>
                      <span>Signal Host : <strong className="font-mono">90-122 / 256 chiffres</strong></span>
                    </div>
                  </div>

                  {/* Section C: Spark Quota Estimator & Legacy Comparison */}
                  <div className="p-3 bg-white border border-zinc-900/15 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
                        <BarChart3 className="w-4 h-4 text-indigo-600" />
                        <span>Simulateur de Quotas Firebase Spark (Plan Gratuit)</span>
                      </div>
                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-indigo-100 text-indigo-900 border border-indigo-300">
                        50k reads · 40k writes
                      </span>
                    </div>

                    {/* Interactive Parameter Controls */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-zinc-600 font-medium">Joueurs actifs (DAU)</span>
                          <span className="font-mono font-bold text-zinc-900">{estDau}</span>
                        </div>
                        <input
                          type="range"
                          min="10"
                          max="300"
                          step="10"
                          value={estDau}
                          onChange={(e) => setEstDau(Number(e.target.value))}
                          className="w-full accent-zinc-900 cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-zinc-600 font-medium">Parties / joueur / jour</span>
                          <span className="font-mono font-bold text-zinc-900">{estRunsPerUser}</span>
                        </div>
                        <input
                          type="range"
                          min="1"
                          max="8"
                          step="1"
                          value={estRunsPerUser}
                          onChange={(e) => setEstRunsPerUser(Number(e.target.value))}
                          className="w-full accent-zinc-900 cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-zinc-600 font-medium">Part Co-op multijoueur</span>
                          <span className="font-mono font-bold text-zinc-900">{Math.round(estCoopShare * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0.1"
                          max="0.8"
                          step="0.05"
                          value={estCoopShare}
                          onChange={(e) => setEstCoopShare(Number(e.target.value))}
                          className="w-full accent-zinc-900 cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-zinc-600 font-medium">Attente salon 3D</span>
                          <span className="font-mono font-bold text-zinc-900">{estLobbyMin} min</span>
                        </div>
                        <input
                          type="range"
                          min="0.5"
                          max="6"
                          step="0.5"
                          value={estLobbyMin}
                          onChange={(e) => setEstLobbyMin(Number(e.target.value))}
                          className="w-full accent-zinc-900 cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-zinc-600 font-medium">Joueurs moyens par salon</span>
                          <span className="font-mono font-bold text-zinc-900">{estPartySize} joueurs</span>
                        </div>
                        <input
                          type="range"
                          min="2"
                          max="6"
                          step="1"
                          value={estPartySize}
                          onChange={(e) => setEstPartySize(Number(e.target.value))}
                          className="w-full accent-zinc-900 cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Comparison Cards: Current Optimized vs Legacy Polling */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <div className="p-2.5 bg-emerald-50/80 border border-emerald-300 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-bold text-emerald-950">
                          <span>Architecture Hybride (Actuelle)</span>
                          <span className="px-1.5 py-0.2 bg-emerald-200 text-emerald-950 text-[10px]">Optimisée</span>
                        </div>
                        <div className="space-y-0.5 text-xs font-mono">
                          <div className="flex justify-between">
                            <span className="text-zinc-600">Lectures / jour :</span>
                            <span className="font-bold text-emerald-800">
                              {optimizedProjection.dailyReads.toLocaleString('fr-FR')} ({optimizedProjection.readPct}% quota)
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-zinc-600">Écritures / jour :</span>
                            <span className="font-bold text-emerald-800">
                              {optimizedProjection.dailyWrites.toLocaleString('fr-FR')} ({optimizedProjection.writePct}% quota)
                            </span>
                          </div>
                          <div className="flex justify-between pt-1 border-t border-emerald-200 text-[11px]">
                            <span className="text-zinc-600">DAU max gratuit :</span>
                            <span className="font-bold text-zinc-900">~{optimizedProjection.maxSafeDau} DAU</span>
                          </div>
                        </div>
                      </div>

                      <div className="p-2.5 bg-rose-50/80 border border-rose-300 space-y-1.5 opacity-90">
                        <div className="flex items-center justify-between text-[11px] font-bold text-rose-950">
                          <span>Ancien Polling 4.5s (Supprimé)</span>
                          <span className="px-1.5 py-0.2 bg-rose-200 text-rose-950 text-[10px]">Legacy</span>
                        </div>
                        <div className="space-y-0.5 text-xs font-mono">
                          <div className="flex justify-between">
                            <span className="text-zinc-600">Lectures / jour :</span>
                            <span className="font-bold text-rose-800">
                              {legacyProjection.dailyReads.toLocaleString('fr-FR')} ({legacyProjection.readPct}% quota)
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-zinc-600">Écritures / jour :</span>
                            <span className="font-bold text-rose-800">
                              {legacyProjection.dailyWrites.toLocaleString('fr-FR')} ({legacyProjection.writePct}% quota)
                            </span>
                          </div>
                          <div className="flex justify-between pt-1 border-t border-rose-200 text-[11px]">
                            <span className="text-zinc-600">DAU max avant saturation :</span>
                            <span className="font-bold text-rose-900">~{legacyProjection.maxSafeDau} DAU</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] leading-relaxed text-zinc-700 bg-zinc-100 p-2 border border-zinc-200">
                      <strong>Bilan :</strong> L'utilisation intégrale des variables TurboWarp pour la circulation, les cosmétiques et les statuts live élimine plus de <strong>88% des requêtes Firestore</strong> en phase d'attente, permettant à ~{optimizedProjection.maxSafeDau} joueurs quotidiens de jouer gratuitement sous le quota Spark Enterprise.
                    </div>
                  </div>
                </motion.div>
              )}
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
