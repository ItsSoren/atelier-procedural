import React, { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { UiIcon } from './MonolithIcons';
import { getSpawnArenaDef } from '../game/progression';
import { gameAudio } from '../game/sound';

const ARENA_ORDER: SpawnArenaId[] = [
  'base',
  'fog_desert',
  'columns_zone',
  'abyss',
  'colossal_island',
];
import type {
  SpawnArenaId,
  TesseractColorId,
  TesseractMaterialId,
  EnergyColorId,
  EnchantmentColorId,
  ProjectedPlayerLabel,
  CoopMemberSnapshot,
} from '../game/types';
import type { V2RoomSummary } from '../game/cloudSync';

export interface CoopLobbySessionData {
  room: V2RoomSummary;
  members: CoopMemberSnapshot[];
  mySlot: number;
}

export interface CoopLobbyOverlayProps {
  session: CoopLobbySessionData;
  remoteMembers: ReadonlyArray<{
    slot: number;
    pseudo: string;
    accountLevel: number;
    isHost: boolean;
    isReady: boolean;
    connected: boolean;
    colorId: TesseractColorId;
    materialId: TesseractMaterialId;
    energyColorId: EnergyColorId;
    enchantEnabled?: boolean;
    enchantColorId?: EnchantmentColorId;
    renderX: number;
    renderZ: number;
    renderHeading: number;
    pingPulse?: number;
  }>;
  projectedLabels: ProjectedPlayerLabel[];
  twStatus: 'offline' | 'connecting' | 'connected' | 'reconnecting';
  isLocalReady: boolean;
  isHost: boolean;
  accountLevel: number;
  onToggleReady: () => void;
  onLeaveRoom: () => void;
  onUpdateArena: (arenaId: SpawnArenaId) => void;
  onRandomizeSeed: () => void;
  onLaunchMatch: () => void;
  onTriggerEmote: (emoteId: number) => void;
  launchCountdown: number | null;
  onTouchSteer?: (dx: number, dy: number, active: boolean) => void;
}

const EMOTE_LIST = [
  { id: 1, label: 'Salut', icon: '👋', soundPitch: 1.0 },
  { id: 2, label: 'Énergie', icon: '⚡', soundPitch: 1.25 },
  { id: 3, label: 'Prêt !', icon: '🛡️', soundPitch: 1.4 },
  { id: 4, label: 'Boost', icon: '🔥', soundPitch: 1.6 },
];

export const CoopLobbyOverlay: React.FC<CoopLobbyOverlayProps> = ({
  session,
  projectedLabels,
  twStatus,
  isLocalReady,
  isHost,
  accountLevel,
  onToggleReady,
  onLeaveRoom,
  onUpdateArena,
  onRandomizeSeed,
  onLaunchMatch,
  onTriggerEmote,
  launchCountdown,
  onTouchSteer,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [mapDrawerOpen, setMapDrawerOpen] = useState(false);
  const joystickTouchRef = useRef<{ originX: number; originY: number; curX: number; curY: number } | null>(null);
  const [joystickActive, setJoystickActive] = useState(false);
  const [joystickPos, setJoystickPos] = useState({ x: 0, y: 0 });

  const arenaDef = getSpawnArenaDef(session.room.arenaId);

  const handleCopyCode = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(session.room.roomId).catch(() => {});
      setCopiedCode(true);
      gameAudio.playUiClick();
      setTimeout(() => setCopiedCode(false), 2200);
    }
  }, [session.room.roomId]);

  // Virtual Joystick touch handlers for mobile 3D navigation
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    joystickTouchRef.current = {
      originX: touch.clientX,
      originY: touch.clientY,
      curX: touch.clientX,
      curY: touch.clientY,
    };
    setJoystickActive(true);
    setJoystickPos({ x: touch.clientX, y: touch.clientY });
    onTouchSteer?.(0, 0, true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const sp = joystickTouchRef.current;
    if (!sp) return;
    const touch = e.touches[0];
    if (!touch) return;
    sp.curX = touch.clientX;
    sp.curY = touch.clientY;
    const dx = sp.curX - sp.originX;
    const dy = sp.curY - sp.originY;
    const dist = Math.hypot(dx, dy);
    const maxRadius = 45;
    const clampedDist = Math.min(dist, maxRadius);
    const normX = dist > 0 ? (dx / dist) * (clampedDist / maxRadius) : 0;
    const normY = dist > 0 ? (dy / dist) * (clampedDist / maxRadius) : 0;
    onTouchSteer?.(normX, normY, true);
  };

  const handleTouchEnd = () => {
    joystickTouchRef.current = null;
    setJoystickActive(false);
    onTouchSteer?.(0, 0, false);
  };

  // Keyboard emote shortcuts (1..4)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '1') onTriggerEmote(1);
      else if (e.key === '2') onTriggerEmote(2);
      else if (e.key === '3') onTriggerEmote(3);
      else if (e.key === '4') onTriggerEmote(4);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onTriggerEmote]);

  const allGuestsReady = session.members
    .filter((m) => m.slot !== 1)
    .every((m) => m.ready);
  const canHostLaunch = isHost && (session.members.length === 1 || allGuestsReady);

  return (
    <div
      className="absolute inset-0 pointer-events-none select-none overflow-hidden z-20 flex flex-col justify-between p-3 sm:p-5"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {/* 1. Floating 3D Player Badges projected directly into screen space */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {projectedLabels.map((lbl) => {
          if (!lbl.visible) return null;
          return (
            <div
              key={`label-slot-${lbl.slot}`}
              className="absolute -translate-x-1/2 -translate-y-full transition-all duration-75 flex flex-col items-center gap-0.5"
              style={{
                left: `${lbl.screenX}px`,
                top: `${lbl.screenY - 14}px`,
              }}
            >
              <div
                className="px-2.5 py-0.5 rounded-full border border-black/40 shadow-[0_2px_8px_rgba(0,0,0,0.45)] text-[11px] font-mono font-bold flex items-center gap-1.5 backdrop-blur-[2px]"
                style={{
                  backgroundColor: lbl.isLocal ? 'rgba(15, 23, 42, 0.92)' : 'rgba(30, 41, 59, 0.88)',
                  color: '#f8fafc',
                }}
              >
                {lbl.isHost && <span className="text-amber-400 text-[12px]">👑</span>}
                <span className="truncate max-w-[110px] sm:max-w-[140px]">{lbl.pseudo}</span>
                <span className="text-[10px] text-cyan-300 font-semibold">
                  Niv.{lbl.accountLevel ?? 1}
                </span>
                {lbl.isLocal && (
                  <span className="text-[9px] uppercase px-1 rounded bg-indigo-500/80 text-white font-extrabold">
                    Vous
                  </span>
                )}
              </div>

              {/* Status pill under pseudo */}
              <div
                className={`px-2 py-0.2 rounded-full text-[9px] font-extrabold uppercase tracking-wider border shadow-sm ${
                  lbl.isHost
                    ? 'bg-amber-500 text-black border-amber-300'
                    : lbl.isReady
                      ? 'bg-emerald-500 text-black border-emerald-300'
                      : 'bg-slate-700 text-slate-300 border-slate-500'
                }`}
              >
                {lbl.isHost ? 'Hôte' : lbl.isReady ? '✓ Prêt' : 'En attente'}
              </div>
            </div>
          );
        })}
      </div>

      {/* 2. Top Navigation Bar */}
      <div className="flex items-center justify-between gap-2.5 w-full max-w-4xl mx-auto pointer-events-auto">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Room Code Badge */}
          <button
            type="button"
            onClick={handleCopyCode}
            title="Copier le code du salon"
            className="px-3 py-1.5 bg-[#0F172A]/90 hover:bg-[#1E293B] active:scale-95 text-white border-2 border-[#334155] shadow-[0_3px_0_#0F172A] rounded flex items-center gap-2 font-mono text-xs font-extrabold transition-all cursor-pointer"
          >
            <span className="text-amber-400">#</span>
            <span className="tracking-widest">{session.room.roomId}</span>
            <span className="text-[10px] text-slate-400">
              {copiedCode ? '✓ Copié' : 'Copier'}
            </span>
          </button>

          {/* TurboWarp Relay Status */}
          <div className="px-2.5 py-1.5 bg-[#0F172A]/85 border border-[#334155] rounded text-[11px] font-mono text-slate-300 flex items-center gap-1.5 shadow-sm">
            <span
              className={`w-2 h-2 rounded-full ${
                twStatus === 'connected'
                  ? 'bg-emerald-400 animate-pulse'
                  : twStatus === 'connecting'
                    ? 'bg-amber-400 animate-ping'
                    : 'bg-red-400'
              }`}
            />
            <span className="hidden sm:inline">Relais 7.4 Hz</span>
            <span className="text-cyan-400 font-bold">
              {session.members.length}/{session.room.maxPlayers || 9}
            </span>
          </div>

          {/* Current Map Pill */}
          <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-[#0F172A]/85 border border-[#334155] rounded text-xs font-mono text-white">
            <span className="text-slate-400">Carte :</span>
            <span className="font-bold text-amber-300">{arenaDef.name}</span>
          </div>
        </div>

        {/* Leave Room Button */}
        <button
          type="button"
          onClick={() => {
            gameAudio.playUiClick();
            onLeaveRoom();
          }}
          className="px-3 py-1.5 bg-[#450A0A]/90 hover:bg-[#7F1D1D] active:scale-95 text-red-200 border-2 border-red-800 shadow-[0_3px_0_#450A0A] rounded text-xs font-bold font-mono transition-all cursor-pointer flex items-center gap-1.5"
        >
          <UiIcon kind="close" size={13} />
          <span>Quitter</span>
        </button>
      </div>

      {/* 3. Bottom Controls & Action Dock */}
      <div className="w-full max-w-4xl mx-auto flex flex-col gap-2.5 pointer-events-auto">
        {/* Emote Quick Bar */}
        <div className="flex items-center gap-2 self-center sm:self-start bg-[#0F172A]/85 p-1.5 rounded-lg border border-[#334155] shadow-lg">
          <span className="text-[10px] font-mono text-slate-400 px-1 hidden sm:inline">Émotes :</span>
          {EMOTE_LIST.map((emo) => (
            <button
              key={emo.id}
              type="button"
              onClick={() => {
                gameAudio.playUiSelect();
                onTriggerEmote(emo.id);
              }}
              className="px-2.5 py-1 bg-[#1E293B] hover:bg-[#334155] active:scale-90 text-white rounded text-xs font-mono font-bold flex items-center gap-1 border border-slate-700 transition-all cursor-pointer"
            >
              <span>{emo.icon}</span>
              <span className="hidden sm:inline text-[11px]">{emo.label}</span>
            </button>
          ))}
        </div>

        {/* Host Map & Seed Controls Drawer */}
        <AnimatePresence>
          {mapDrawerOpen && isHost && (
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 15 }}
              className="bg-[#0F172A]/95 p-3.5 rounded-xl border-2 border-[#334155] shadow-2xl flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between text-xs font-mono font-bold text-white">
                <span>Sélectionner l'arène de combat</span>
                <button
                  type="button"
                  onClick={() => setMapDrawerOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {ARENA_ORDER.map((aid) => {
                  const def = getSpawnArenaDef(aid);
                  const isUnlocked = accountLevel >= def.unlockLevel;
                  const isSelected = session.room.arenaId === aid;
                  return (
                    <button
                      key={aid}
                      type="button"
                      disabled={!isUnlocked}
                      onClick={() => {
                        onUpdateArena(aid);
                        setMapDrawerOpen(false);
                      }}
                      className={`p-2 rounded border text-left flex flex-col gap-0.5 transition-all ${
                        isSelected
                          ? 'border-amber-400 bg-amber-950/40 text-amber-200'
                          : isUnlocked
                            ? 'border-slate-700 bg-slate-900/60 hover:bg-slate-800 text-slate-200'
                            : 'border-slate-800 bg-slate-950/40 text-slate-600 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div className="text-[11px] font-bold truncate">{def.name}</div>
                      <div className="text-[9px] font-mono text-slate-400">
                        {isUnlocked ? `Diff. x${def.difficultyMult}` : `Niv. ${def.unlockLevel}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Dock Bar */}
        <div className="bg-[#0F172A]/92 border-2 border-[#334155] rounded-xl p-3 sm:p-4 shadow-[0_6px_20px_rgba(0,0,0,0.6)] flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            {/* Arena select button (Host only) */}
            {isHost && (
              <button
                type="button"
                onClick={() => setMapDrawerOpen((p) => !p)}
                className="px-3 py-2 bg-[#1E293B] hover:bg-[#334155] text-white border border-slate-600 rounded text-xs font-mono font-bold flex items-center gap-2 cursor-pointer transition-all"
              >
                <span>🗺️</span>
                <span className="hidden sm:inline">Changer d'arène :</span>
                <span className="text-amber-300 font-extrabold">{arenaDef.name}</span>
              </button>
            )}

            {/* Seed Randomize button (Host only) */}
            {isHost && (
              <button
                type="button"
                onClick={onRandomizeSeed}
                title="Générer une nouvelle graine"
                className="px-3 py-2 bg-[#1E293B] hover:bg-[#334155] text-white border border-slate-600 rounded text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <UiIcon kind="dice" size={13} />
                <span className="hidden sm:inline">Graine :</span>
                <span className="text-cyan-300 font-extrabold truncate max-w-[90px]">
                  {session.room.dimensionWord}
                </span>
              </button>
            )}

            {/* Guest instructions */}
            {!isHost && (
              <div className="text-xs font-mono text-slate-300 flex items-center gap-2">
                <span>🗺️ {arenaDef.name}</span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-400">
                  {isLocalReady ? 'En attente du lancement par l’hôte...' : 'Confirmez votre préparation :'}
                </span>
              </div>
            )}
          </div>

          {/* Action Call-To-Action Button */}
          <div className="flex items-center gap-2">
            {isHost ? (
              <button
                type="button"
                disabled={!canHostLaunch || launchCountdown !== null}
                onClick={onLaunchMatch}
                className={`min-h-[44px] px-6 rounded-lg text-sm font-extrabold font-mono tracking-wider uppercase border-2 shadow-[0_4px_0_rgba(0,0,0,0.5)] active:translate-y-[2px] transition-all cursor-pointer flex items-center gap-2 ${
                  canHostLaunch
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black border-emerald-300'
                    : 'bg-slate-800 text-slate-500 border-slate-700 cursor-not-allowed'
                }`}
              >
                <span>🚀</span>
                <span>{canHostLaunch ? 'Lancer la partie' : 'En attente des joueurs'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={launchCountdown !== null}
                onClick={onToggleReady}
                className={`min-h-[44px] px-6 rounded-lg text-sm font-extrabold font-mono tracking-wider uppercase border-2 shadow-[0_4px_0_rgba(0,0,0,0.5)] active:translate-y-[2px] transition-all cursor-pointer flex items-center gap-2 ${
                  isLocalReady
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-black border-emerald-300'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-400'
                }`}
              >
                <span>{isLocalReady ? '✓' : '🛡️'}</span>
                <span>{isLocalReady ? 'Prêt ! (Annuler)' : 'Je suis prêt !'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4. Synchronized Launch Countdown Overlay */}
      <AnimatePresence>
        {launchCountdown !== null && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.2 }}
            className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm pointer-events-auto"
          >
            <motion.div
              key={launchCountdown}
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="text-center space-y-2"
            >
              <div className="text-7xl sm:text-9xl font-black font-mono text-cyan-400 drop-shadow-[0_0_35px_rgba(34,211,238,0.8)]">
                {launchCountdown > 0 ? launchCountdown : '0'}
              </div>
              <div className="text-sm sm:text-base font-extrabold font-mono uppercase tracking-[0.2em] text-white">
                {launchCountdown > 0 ? 'Synchronisation Tesseract 4D...' : 'IMMERSION DIMENSIONNELLE !'}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 5. Mobile Virtual Touch Joystick indicator */}
      {joystickActive && (
        <div
          className="fixed pointer-events-none w-20 h-20 -ml-10 -mt-10 rounded-full border-2 border-cyan-400/60 bg-cyan-950/30 flex items-center justify-center z-50"
          style={{ left: `${joystickPos.x}px`, top: `${joystickPos.y}px` }}
        >
          <div className="w-8 h-8 rounded-full bg-cyan-400/80 shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
        </div>
      )}
    </div>
  );
};
