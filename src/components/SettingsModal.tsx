import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import { useState, useEffect, useRef } from 'react';
import { getSyncCooldownSec } from '../game/cloudSync';
import {
  GRAPHICS_QUALITY_ORDER,
  type GraphicsQualityPreset,
} from '../game/graphicsQuality';
import { useTranslation, type Language } from '../game/i18n';
import { clearAllAccountDataStorage } from '../game/progression';
import { gameAudio } from '../game/sound';
import { GAME_VERSION } from '../game/version';
import { UiIcon } from './MonolithIcons';
import { ScrollArea } from './ScrollArea';

interface SettingsModalProps {
  isOpen?: boolean;
  onClose: () => void;
  onResetAccount?: () => void;
  onReplayIntro?: () => void;
  screenShakeEnabled: boolean;
  onToggleScreenShake: (enabled: boolean) => void;
  graphicsQuality: GraphicsQualityPreset;
  onChangeGraphicsQuality: (preset: GraphicsQualityPreset) => void;
  autoDowngradeEnabled: boolean;
  onToggleAutoDowngrade: (enabled: boolean) => void;
  defaultCreditsOpen?: boolean;
  cloudUser?: User | null;
  authBusy?: boolean;
  authError?: string | null;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
  onSyncCloudNow?: () => void;
  onOpenLeaderboard?: () => void;
}

export function SettingsModal({
  isOpen = true,
  onClose,
  onResetAccount,
  onReplayIntro,
  screenShakeEnabled,
  onToggleScreenShake,
  graphicsQuality,
  onChangeGraphicsQuality,
  autoDowngradeEnabled,
  onToggleAutoDowngrade,
  defaultCreditsOpen = false,
  cloudUser = null,
  authBusy = false,
  authError = null,
  onSignInGoogle,
  onSignOutGoogle,
  onSyncCloudNow,
  onOpenLeaderboard,
}: SettingsModalProps) {
  const { t, lang, setLang } = useTranslation();
  const [masterVol, setMasterVol] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('mg_master_volume');
      return saved !== null ? Number(saved) : 100;
    }
    return 100;
  });
  const [sfxVol, setSfxVol] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('mg_sfx_volume');
      return saved !== null ? Number(saved) : 100;
    }
    return 100;
  });
  const [isMuted, setIsMuted] = useState<boolean>(() => gameAudio.isMuted());
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState<boolean>(defaultCreditsOpen);
  const [syncCdSec, setSyncCdSec] = useState<number>(() => getSyncCooldownSec());
  const creditsRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSyncCdSec(getSyncCooldownSec());
    const id = window.setInterval(() => setSyncCdSec(getSyncCooldownSec()), 1000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  useEffect(() => {
    if (defaultCreditsOpen && isOpen) {
      setCreditsOpen(true);
      const timer = window.setTimeout(() => {
        creditsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [defaultCreditsOpen, isOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        if (confirmResetOpen) {
          setConfirmResetOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, confirmResetOpen, onClose]);

  const handleMasterChange = (val: number) => {
    setMasterVol(val);
    gameAudio.setMasterVolume(val / 100);
    localStorage.setItem('mg_master_volume', String(val));
  };

  const handleSfxChange = (val: number) => {
    setSfxVol(val);
    gameAudio.setSfxVolume(val / 100);
    localStorage.setItem('mg_sfx_volume', String(val));
    gameAudio.playUiClick();
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    gameAudio.setMuted(next);
    if (!next) {
      gameAudio.playUiClick();
    }
  };

  const handleLanguageSelect = (newLang: Language) => {
    setLang(newLang);
    gameAudio.playUiSelect();
  };

  const handleExecuteReset = () => {
    gameAudio.playDeathDetonation();
    if (typeof window !== 'undefined') {
      clearAllAccountDataStorage();
      setConfirmResetOpen(false);
      if (onResetAccount) {
        onResetAccount();
      } else {
        window.location.reload();
      }
    }
  };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0E10]/55 safe-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 18, scale: 0.965 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.975 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-lg max-h-full sm:max-h-[88vh] flex flex-col bg-[#F5F5F3] text-[#0E0E10] border-[2.5px] sm:border-[3px] border-[#0E0E10] chromatic-plinth rounded-sm overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3.5 sm:px-6 sm:pt-5 sm:pb-4 flex items-center justify-between gap-3 bg-[#E6E6E3] border-b-[2.5px] sm:border-b-[3px] border-[#0E0E10] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 bg-[#18181B] text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] flex items-center justify-center shrink-0">
              <UiIcon kind="settings" size={18} />
            </span>
            <div className="min-w-0">
              <h2
                id="settings-modal-title"
                className="text-base sm:text-lg font-extrabold tracking-tight text-[#0E0E10] chromatic-title truncate"
              >
                {t('settingsTitle')}
              </h2>
              <p className="text-[11px] sm:text-xs text-[#4C4E54] truncate">
                {t('settingsDesc')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('resume')}
            className="w-10 h-10 flex items-center justify-center bg-[#FFFFFF] text-[#0E0E10] border-2 sm:border-[2.5px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[2px] active:shadow-none hover:bg-[#0E0E10] hover:text-[#F5F5F3] transition-all shrink-0 cursor-pointer"
          >
            <UiIcon kind="close" size={16} />
          </button>
        </div>

        {/* Scrollable Content */}
        <ScrollArea
          className="flex-1 min-h-0"
          contentClassName="p-4 sm:p-6 space-y-5"
          fadeColor="#F5F5F3"
        >
          {/* Google Account & Global 4D Leaderboard */}
          <section className="space-y-2.5">
            <label className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0E0E10] block">
              {t('googleCloudSection')}
            </label>
            <div className="p-3.5 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] space-y-3">
              <p className="text-[11px] text-[#4C4E54] leading-snug">
                {t('googleCloudDesc')}
              </p>

              {cloudUser ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 p-2.5 bg-[#ECFDF5] border-2 border-[#059669]">
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-[#065F46]">
                        {t('googleLinkedAs')}
                      </div>
                      <div className="text-xs font-extrabold text-[#0E0E10] truncate">
                        {cloudUser.displayName || cloudUser.email}
                      </div>
                      {cloudUser.email && (
                        <div className="text-[10px] font-mono text-[#047857] truncate">
                          {cloudUser.email}
                        </div>
                      )}
                    </div>
                    <span className="px-2 py-0.5 bg-[#059669] text-[#FFFFFF] text-[10px] font-mono font-extrabold uppercase shrink-0">
                      SYNC ON
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {onOpenLeaderboard && (
                      <button
                        type="button"
                        onClick={() => {
                          gameAudio.playUiSelect();
                          onOpenLeaderboard();
                        }}
                        className="min-h-[38px] px-3 py-1.5 bg-[#18181B] hover:bg-[#0E0E10] text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none text-[11px] font-mono font-extrabold uppercase cursor-pointer whitespace-nowrap"
                      >
                        {t('googleOpenLeaderboard')}
                      </button>
                    )}
                    {onSyncCloudNow && (
                      <button
                        type="button"
                        disabled={syncCdSec > 0}
                        onClick={() => {
                          gameAudio.playUiClick();
                          onSyncCloudNow();
                          window.setTimeout(() => setSyncCdSec(getSyncCooldownSec()), 350);
                        }}
                        className="min-h-[38px] px-3 py-1.5 bg-[#FFFFFF] hover:bg-[#E6E6E3] disabled:opacity-50 disabled:cursor-not-allowed text-[#0E0E10] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none text-[11px] font-mono font-extrabold uppercase cursor-pointer whitespace-nowrap tabular-nums"
                      >
                        {syncCdSec > 0 ? `${t('googleSyncNow')} (${syncCdSec}s)` : t('googleSyncNow')}
                      </button>
                    )}
                    {onSignOutGoogle && (
                      <button
                        type="button"
                        onClick={() => {
                          gameAudio.playUiClick();
                          onSignOutGoogle();
                        }}
                        className="min-h-[38px] px-3 py-1.5 bg-[#FFF1F2] hover:bg-[#FFE4E6] text-[#BE123C] border-2 border-[#BE123C] shadow-[0_2px_0_#BE123C] active:translate-y-[1px] active:shadow-none text-[11px] font-mono font-extrabold uppercase cursor-pointer whitespace-nowrap"
                      >
                        {t('googleSignOutBtn')}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono font-bold text-[#71717A]">
                    <span>{t('googleNotLinked')}</span>
                    <span className="px-1.5 py-0.5 bg-[#F4F4F5] border border-[#D4D4D8] text-[9px] uppercase">
                      Firebase Auth
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => {
                      gameAudio.playUiSelect();
                      onSignInGoogle?.();
                    }}
                    className="w-full min-h-[42px] px-4 py-2 bg-[#18181B] hover:bg-[#0E0E10] disabled:opacity-60 text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-none text-xs font-mono font-extrabold uppercase flex items-center justify-center gap-2 cursor-pointer transition-all"
                  >
                    <span className="w-4 h-4 bg-[#FFFFFF] text-[#0E0E10] font-black text-[10px] flex items-center justify-center border border-[#0E0E10]">
                      G
                    </span>
                    <span>{authBusy ? t('googleAuthBusy') : t('googleSignInBtn')}</span>
                  </button>
                </div>
              )}

              {authError && (
                <div className="text-[11px] font-mono font-bold text-[#BE123C] bg-[#FFF1F2] border-2 border-[#BE123C] px-3 py-2 space-y-2">
                  <div>{authError}</div>
                  {authError.toLowerCase().includes('authorized') ||
                  authError.toLowerCase().includes('non autoris') ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#BE123C]/25">
                      <code className="px-1.5 py-0.5 bg-[#FFFFFF] border border-[#BE123C]/40 text-[#0E0E10] text-[10px] select-all break-all">
                        {typeof window !== 'undefined' ? window.location.hostname : ''}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard && typeof window !== 'undefined') {
                            void navigator.clipboard.writeText(window.location.hostname);
                            gameAudio.playUiSelect();
                          }
                        }}
                        className="px-2 py-1 bg-[#18181B] text-[#FFFFFF] text-[10px] font-mono font-extrabold uppercase border border-[#0E0E10] cursor-pointer hover:bg-[#0E0E10]"
                      >
                        {lang === 'fr' ? 'Copier le domaine' : 'Copy domain'}
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </section>

          {/* Language Selection */}
          <section className="space-y-2.5 pt-4 border-t-2 border-[#0E0E10]/15">
            <label className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0E0E10] block">
              {t('languageSection')}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleLanguageSelect('fr')}
                aria-pressed={lang === 'fr'}
                className={`relative min-h-[44px] py-2 px-4 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none font-mono text-xs font-extrabold uppercase transition-colors flex items-center justify-between cursor-pointer ${
                  lang === 'fr'
                    ? 'text-[#FFFFFF]'
                    : 'bg-[#FFFFFF] text-[#0E0E10] hover:bg-[#E6E6E3]'
                }`}
              >
                {lang === 'fr' && (
                  <motion.span
                    layoutId="settings-lang-active"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 bg-[#18181B]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{t('french')}</span>
                <span className="relative z-10 text-[10px] opacity-75">FR</span>
              </button>
              <button
                type="button"
                onClick={() => handleLanguageSelect('en')}
                aria-pressed={lang === 'en'}
                className={`relative min-h-[44px] py-2 px-4 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none font-mono text-xs font-extrabold uppercase transition-colors flex items-center justify-between cursor-pointer ${
                  lang === 'en'
                    ? 'text-[#FFFFFF]'
                    : 'bg-[#FFFFFF] text-[#0E0E10] hover:bg-[#E6E6E3]'
                }`}
              >
                {lang === 'en' && (
                  <motion.span
                    layoutId="settings-lang-active"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 bg-[#18181B]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{t('english')}</span>
                <span className="relative z-10 text-[10px] opacity-75">EN</span>
              </button>
            </div>
          </section>

          {/* Audio Controls */}
          <section className="space-y-3 pt-4 border-t-2 border-[#0E0E10]/15">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0E0E10]">
                {t('audioSection')}
              </label>
              <button
                type="button"
                onClick={handleToggleMute}
                className={`min-h-[38px] px-3 py-1.5 border-2 font-mono text-[11px] font-extrabold uppercase transition-all cursor-pointer flex items-center gap-1.5 shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none ${
                  isMuted
                    ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]'
                    : 'border-[#059669] bg-[#ECFDF5] text-[#065F46]'
                }`}
              >
                <UiIcon kind={isMuted ? 'sound_off' : 'sound_on'} size={14} />
                <span className="whitespace-nowrap">
                  {isMuted ? t('soundMuted') : t('soundUnmuted')}
                </span>
              </button>
            </div>

            {/* Master Volume */}
            <div className="space-y-2 bg-[#FFFFFF] p-3.5 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10]">
              <div className="flex items-center justify-between text-xs font-mono font-bold tabular-nums">
                <span className="text-[#0E0E10]">{t('masterVolume')}</span>
                <span className="text-[#18181B] font-extrabold">{masterVol}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={masterVol}
                onChange={(e) => handleMasterChange(Number(e.target.value))}
                className="w-full accent-[#18181B] bg-[#E4E4E7] h-2 cursor-pointer"
              />
            </div>

            {/* SFX Volume */}
            <div className="space-y-2 bg-[#FFFFFF] p-3.5 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10]">
              <div className="flex items-center justify-between text-xs font-mono font-bold tabular-nums">
                <span className="text-[#0E0E10]">{t('sfxVolume')}</span>
                <span className="text-[#18181B] font-extrabold">{sfxVol}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={sfxVol}
                onChange={(e) => handleSfxChange(Number(e.target.value))}
                className="w-full accent-[#18181B] bg-[#E4E4E7] h-2 cursor-pointer"
              />
            </div>
          </section>

          {/* Graphics & Performance */}
          <section className="space-y-3 pt-4 border-t-2 border-[#0E0E10]/15">
            <label className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0E0E10] block">
              {t('displaySection')}
            </label>

            {/* Visual Quality Preset Selector */}
            <div className="space-y-2.5 p-3.5 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10]">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-[#0E0E10]">
                  {t('graphicsQuality')}
                </div>
                <span className="text-[11px] font-mono font-extrabold text-[#3F3F46] whitespace-nowrap">
                  {graphicsQuality === 'ultra_low'
                    ? t('qualityUltraLow')
                    : graphicsQuality === 'low'
                      ? t('qualityLow')
                      : graphicsQuality === 'medium'
                        ? t('qualityMedium')
                        : t('qualityHigh')}
                </span>
              </div>

              <div
                role="group"
                aria-label={t('graphicsQuality')}
                className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
              >
                {GRAPHICS_QUALITY_ORDER.map((preset) => {
                  const active = graphicsQuality === preset;
                  const label =
                    preset === 'ultra_low'
                      ? t('qualityUltraLow')
                      : preset === 'low'
                        ? t('qualityLow')
                        : preset === 'medium'
                          ? t('qualityMedium')
                          : t('qualityHigh');
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        gameAudio.playUiSelect();
                        onChangeGraphicsQuality(preset);
                      }}
                      className={`relative min-h-[40px] px-2 py-1.5 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none font-mono text-[11px] font-extrabold uppercase whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'text-[#FFFFFF]'
                          : 'bg-[#F5F5F3] text-[#0E0E10] hover:bg-[#E6E6E3]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="settings-quality-active"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                          className="absolute inset-0 bg-[#18181B]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{label}</span>
                    </button>
                  );
                })}
              </div>

              <p className="text-[11px] text-[#4C4E54] leading-snug">
                {graphicsQuality === 'ultra_low'
                  ? t('qualityDescUltraLow')
                  : graphicsQuality === 'low'
                    ? t('qualityDescLow')
                    : graphicsQuality === 'medium'
                      ? t('qualityDescMedium')
                      : t('qualityDescHigh')}
              </p>
            </div>

            {/* Automatic Quality Downgrade Toggle */}
            <div className="flex items-center justify-between gap-3 p-3.5 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10]">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-extrabold text-[#0E0E10]">
                  {t('autoDowngrade')}
                </div>
                <div className="text-[11px] text-[#4C4E54] leading-snug">
                  {t('autoDowngradeDesc')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playUiClick();
                  onToggleAutoDowngrade(!autoDowngradeEnabled);
                }}
                aria-pressed={autoDowngradeEnabled}
                className={`min-h-[40px] px-4 py-1.5 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none text-xs font-mono font-extrabold uppercase transition-colors cursor-pointer shrink-0 ${
                  autoDowngradeEnabled
                    ? 'bg-[#18181B] text-[#FFFFFF]'
                    : 'bg-[#E4E4E7] text-[#52525B]'
                }`}
              >
                {autoDowngradeEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Screen Shake Toggle */}
            <div className="flex items-center justify-between gap-3 p-3.5 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10]">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-extrabold text-[#0E0E10]">
                  {t('screenShake')}
                </div>
                <div className="text-[11px] text-[#4C4E54] leading-snug">
                  {t('screenShakeDesc')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleScreenShake(!screenShakeEnabled)}
                aria-pressed={screenShakeEnabled}
                className={`min-h-[40px] px-4 py-1.5 border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none text-xs font-mono font-extrabold uppercase transition-colors cursor-pointer shrink-0 ${
                  screenShakeEnabled
                    ? 'bg-[#18181B] text-[#FFFFFF]'
                    : 'bg-[#E4E4E7] text-[#52525B]'
                }`}
              >
                {screenShakeEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </section>

          {/* Opening Cinematic Replay */}
          {onReplayIntro && (
            <section className="space-y-2.5 pt-4 border-t-2 border-[#0E0E10]/15">
              <label className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0E0E10] block">
                {t('replayIntroSection')}
              </label>
              <div className="flex items-center justify-between gap-3 p-3.5 bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10]">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-extrabold text-[#0E0E10]">
                    {t('replayIntro')}
                  </div>
                  <div className="text-[11px] text-[#4C4E54] leading-snug">
                    {t('replayIntroDesc')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playUiSelect();
                    onReplayIntro();
                  }}
                  className="min-h-[44px] px-4 py-2 border-2 border-[#0E0E10] bg-[#FFFFFF] hover:bg-[#0E0E10] text-[#0E0E10] hover:text-[#FFFFFF] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none text-xs font-mono font-extrabold uppercase transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {t('replayIntroAction')}
                </button>
              </div>
            </section>
          )}

          {/* Discreet About & Credits */}
          <section
            ref={creditsRef}
            className="pt-4 border-t-2 border-[#0E0E10]/15 space-y-2"
          >
            <label className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#4C4E54] block">
              {t('creditsSection')}
            </label>
            <div className="bg-[#FFFFFF] border-2 border-[#0E0E10]/80 shadow-[0_2px_0_#0E0E10]">
              <button
                type="button"
                aria-expanded={creditsOpen}
                onClick={() => {
                  gameAudio.playUiClick();
                  setCreditsOpen((prev) => !prev);
                }}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#F5F5F3] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#0E0E10] truncate">
                    {t('creditsToggleTitle')}
                  </div>
                  <div className="text-[11px] font-mono text-[#52525B] truncate">
                    {t('creditsToggleHint')} · {GAME_VERSION}
                  </div>
                </div>
                <span className="w-6 h-6 border border-[#0E0E10] bg-[#F5F5F3] text-[#0E0E10] font-mono text-xs font-black flex items-center justify-center shrink-0">
                  {creditsOpen ? '−' : '+'}
                </span>
              </button>

              <AnimatePresence initial={false}>
              {creditsOpen && (
                <motion.div
                  key="credits-accordion"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="px-3.5 pb-3.5 pt-2.5 border-t border-[#0E0E10]/15 space-y-2.5 bg-[#FAF9F6]">
                    <p className="text-[11px] leading-relaxed text-[#27272A]">
                      {t('creditsBody1')}
                    </p>
                    <p className="text-[11px] leading-relaxed text-[#4C4E54]">
                      {t('creditsBody2')}
                    </p>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="px-2.5 py-1.5 bg-[#FFFFFF] border border-[#0E0E10]/25">
                        <div className="text-[9px] font-mono font-bold uppercase tracking-wider text-[#71717A]">
                          {t('creditsRoleCreative')}
                        </div>
                        <div className="text-[11px] font-extrabold text-[#0E0E10] mt-0.5">
                          {t('creditsRoleCreativeVal')}
                        </div>
                      </div>
                      <div className="px-2.5 py-1.5 bg-[#FFFFFF] border border-[#0E0E10]/25">
                        <div className="text-[9px] font-mono font-bold uppercase tracking-wider text-[#71717A]">
                          {t('creditsRoleTech')}
                        </div>
                        <div className="text-[11px] font-extrabold text-[#0E0E10] mt-0.5">
                          {t('creditsRoleTechVal')}
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
              </AnimatePresence>
            </div>
          </section>

          {/* Danger Zone: Reset Data */}
          <section className="pt-4 border-t-2 border-[#0E0E10]/15 space-y-2.5">
            <label className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#BE123C] block">
              {t('dangerZone')}
            </label>

            <AnimatePresence mode="wait">
            {!confirmResetOpen ? (
              <motion.button
                key="reset-trigger"
                type="button"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                onClick={() => setConfirmResetOpen(true)}
                className="w-full min-h-[44px] py-2.5 px-4 border-2 border-[#BE123C] bg-[#FFF1F2] hover:bg-[#FFE4E6] text-[#BE123C] shadow-[0_2px_0_#BE123C] active:translate-y-[1px] active:shadow-none font-mono text-xs font-extrabold uppercase transition-colors cursor-pointer text-left flex items-center justify-between"
              >
                <span>{t('resetData')}</span>
                <span className="text-[11px] font-black">!</span>
              </motion.button>
            ) : (
              <motion.div
                key="reset-confirm"
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="p-4 bg-[#FFF1F2] border-2 border-[#BE123C] shadow-[0_3px_0_#BE123C] space-y-3"
              >
                <p className="text-xs font-medium text-[#881337] leading-relaxed">
                  {t('resetWarning')}
                </p>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleExecuteReset}
                    className="flex-1 min-h-[42px] py-2 px-3 bg-[#BE123C] hover:bg-[#9F1239] text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none text-xs font-mono font-extrabold uppercase transition-colors cursor-pointer"
                  >
                    {t('confirmReset')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className="min-h-[42px] px-4 py-2 border-2 border-[#0E0E10] bg-[#FFFFFF] hover:bg-[#E6E6E3] text-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] active:shadow-none text-xs font-mono font-extrabold uppercase transition-colors cursor-pointer"
                  >
                    {t('cancel')}
                  </button>
                </div>
              </motion.div>
            )}
            </AnimatePresence>
          </section>
        </ScrollArea>

        {/* Footer */}
        <div className="px-4 py-3 sm:px-6 border-t-[2.5px] sm:border-t-[3px] border-[#0E0E10] bg-[#E6E6E3] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-6 py-2 border-2 border-[#0E0E10] bg-[#18181B] hover:bg-[#0E0E10] text-[#FFFFFF] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-none font-mono text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer"
          >
            {t('resume')}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
