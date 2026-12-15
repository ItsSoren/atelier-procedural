import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_ACCOUNT_LEVEL,
  computeLevelProgress,
  getRoadmapMilestones,
  type RoadmapMilestoneItem,
  type RoadmapMilestoneTier,
} from '../game/progression';
import type { WeaponId } from '../game/types';
import { useTranslation } from '../game/i18n';
import { gameAudio } from '../game/sound';
import { MeritOrbVisual } from './AstralIcons';
import { UiIcon, WeaponIcon } from './MonolithIcons';
import { NotifyBadge, ScrollArea } from './ScrollArea';

interface LevelRoadmapModalProps {
  level: number;
  totalXp: number;
  unseenKeys: Set<string>;
  onClose: () => void;
}

type CategoryFilter = 'all' | 'starter' | 'arena' | 'color' | 'material' | 'energy' | 'enchant' | 'constellation';
type StateFilter = 'all' | 'unlocked' | 'locked';
type EpochId = 'all' | 1 | 2 | 3 | 4 | 5;

interface EpochDef {
  id: EpochId;
  labelFr: string;
  labelEn: string;
  min: number;
  max: number;
  code: string;
}

const EPOCHS: EpochDef[] = [
  { id: 'all', labelFr: 'Tous (1-100)', labelEn: 'All (1-100)', min: 1, max: 100, code: 'ALL' },
  { id: 1, labelFr: 'Genèse Euclidienne (1-20)', labelEn: 'Euclidean Genesis (1-20)', min: 1, max: 20, code: 'EP-I' },
  { id: 2, labelFr: 'Hyperplan Réactif (21-40)', labelEn: 'Reactive Hyperplane (21-40)', min: 21, max: 40, code: 'EP-II' },
  { id: 3, labelFr: 'Singularité Tesseract (41-60)', labelEn: 'Tesseract Singularity (41-60)', min: 41, max: 60, code: 'EP-III' },
  { id: 4, labelFr: 'Fracture Non-Euclidienne (61-80)', labelEn: 'Non-Euclidean Fracture (61-80)', min: 61, max: 80, code: 'EP-IV' },
  { id: 5, labelFr: 'Transmutation Oméga (81-100)', labelEn: 'Omega Transmutation (81-100)', min: 81, max: 100, code: 'EP-V' },
];

function getRankTitle(level: number, isFr: boolean): string {
  if (level >= 100) return isFr ? 'Archonte Oméga Absolu' : 'Absolute Omega Archon';
  if (level >= 80) return isFr ? 'Seigneur Non-Euclidien' : 'Non-Euclidean Overlord';
  if (level >= 60) return isFr ? 'Maître des Variétés' : 'Manifold Master';
  if (level >= 40) return isFr ? 'Adepte du Tesseract' : 'Tesseract Adept';
  if (level >= 20) return isFr ? 'Arpenteur Hypercube' : 'Hypercube Strider';
  if (level >= 10) return isFr ? 'Géomètre Astral' : 'Astral Geometer';
  return isFr ? 'Initié Euclidien' : 'Euclidean Initiate';
}

function getItemCategoryBadge(kind: RoadmapMilestoneItem['kind'], isFr: boolean): string {
  switch (kind) {
    case 'starter':
      return isFr ? 'ARME' : 'WEAPON';
    case 'arena':
      return isFr ? 'ARÈNE' : 'ARENA';
    case 'color':
      return isFr ? 'SKIN' : 'SKIN';
    case 'material':
      return isFr ? 'MATIÈRE PBR' : 'PBR MATERIAL';
    case 'energy':
      return isFr ? 'ÉNERGIE' : 'ENERGY';
    case 'enchant':
      return isFr ? 'ENCHANTEMENT' : 'ENCHANT';
    case 'constellation':
      return isFr ? 'MÉRITE' : 'MERIT';
  }
}

function renderItemVisual(item: RoadmapMilestoneItem, unlocked: boolean) {
  switch (item.kind) {
    case 'starter':
      return (
        <div
          className={`w-11 h-11 border-2 border-[#0E0E10] flex items-center justify-center shrink-0 shadow-[0_2px_0_#0E0E10] ${
            unlocked ? 'bg-[#18181B]' : 'bg-[#D4D4D8]'
          }`}
        >
          <WeaponIcon
            id={item.id as WeaponId}
            size={22}
            tone={unlocked ? 'light' : 'dark'}
          />
        </div>
      );
    case 'arena':
      return (
        <div
          className="w-11 h-11 border-2 border-[#0E0E10] shrink-0 flex items-center justify-center relative overflow-hidden shadow-[0_2px_0_#0E0E10]"
          style={{ backgroundColor: item.accentCss ?? '#18181B', opacity: unlocked ? 1 : 0.45 }}
        >
          <div className="absolute inset-0 border border-white/20 grid grid-cols-2 grid-rows-2" />
          <span className="w-5 h-5 border-2 border-[#FFFFFF]/90 rotate-45" />
        </div>
      );
    case 'color':
      return (
        <div
          className="w-11 h-11 border-2 border-[#0E0E10] shrink-0 shadow-[0_2px_0_#0E0E10] relative"
          style={{ backgroundColor: item.accentCss ?? '#09090B', opacity: unlocked ? 1 : 0.45 }}
        >
          {unlocked && (
            <div className="absolute inset-0 bg-gradient-to-tr from-black/20 via-transparent to-white/30" />
          )}
        </div>
      );
    case 'material':
      return (
        <div
          className="w-11 h-11 border-2 border-[#0E0E10] shrink-0 shadow-[0_2px_0_#0E0E10] relative overflow-hidden"
          style={{ background: item.swatchGradient, opacity: unlocked ? 1 : 0.45 }}
        >
          {unlocked && (
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 to-transparent -translate-x-full animate-[shimmer_2.5s_infinite]" />
          )}
        </div>
      );
    case 'energy':
      return (
        <div className="w-11 h-11 border-2 border-[#0E0E10] bg-[#18181B] flex items-center justify-center shrink-0 shadow-[0_2px_0_#0E0E10] relative">
          <span
            className="w-6 h-6 rounded-full border-2 border-[#FFFFFF] shadow-sm"
            style={{ backgroundColor: item.accentCss ?? '#FFFFFF', opacity: unlocked ? 1 : 0.45 }}
          />
        </div>
      );
    case 'enchant':
      return (
        <div
          className={`w-11 h-11 border-2 border-[#0E0E10] shrink-0 shadow-[0_2px_0_#0E0E10] ${
            unlocked ? 'enchant-swatch-glint' : ''
          }`}
          style={{ background: item.swatchGradient, opacity: unlocked ? 1 : 0.45 }}
        />
      );
    case 'constellation':
      return (
        <div
          className={`w-11 h-11 border-2 border-[#0E0E10] flex items-center justify-center shrink-0 shadow-[0_2px_0_#0E0E10] ${
            unlocked ? 'bg-[#0E0E10]' : 'bg-[#D4D4D8]'
          }`}
        >
          <MeritOrbVisual
            tier={item.id.startsWith('pact_') ? 'ultimate' : 'powerful'}
            size={22}
          />
        </div>
      );
  }
}

export function LevelRoadmapModal({
  level,
  totalXp,
  unseenKeys,
  onClose,
}: LevelRoadmapModalProps) {
  const { lang } = useTranslation();
  const isFr = lang === 'fr';

  const milestones = useMemo(() => getRoadmapMilestones(), []);
  const xpProgress = useMemo(() => computeLevelProgress(totalXp), [totalXp]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const focusTierRef = useRef<HTMLDivElement | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [selectedEpoch, setSelectedEpoch] = useState<EpochId>('all');

  const summary = useMemo(() => {
    let total = 0;
    let unlocked = 0;
    for (const tier of milestones) {
      for (const item of tier.items) {
        total++;
        if (level >= item.unlockLevel) unlocked++;
      }
    }
    const nextTier = milestones.find((t) => t.level > level) ?? null;
    const pct = total > 0 ? Math.round((unlocked / total) * 100) : 0;
    return { total, unlocked, pct, nextTier };
  }, [milestones, level]);

  const immediateReward = summary.nextTier ? summary.nextTier.items[0] : null;

  // Filtered tiers
  const filteredTiers = useMemo(() => {
    const epochDef = EPOCHS.find((e) => e.id === selectedEpoch);
    const minLvl = epochDef?.min ?? 1;
    const maxLvl = epochDef?.max ?? 100;

    return milestones
      .filter((t) => t.level >= minLvl && t.level <= maxLvl)
      .map((tier) => {
        const isTierUnlocked = level >= tier.level;

        // Filter items inside tier
        let matchedItems = tier.items;
        if (categoryFilter !== 'all') {
          matchedItems = matchedItems.filter((item) => {
            if (categoryFilter === 'color') return item.kind === 'color';
            if (categoryFilter === 'material') return item.kind === 'material';
            return item.kind === categoryFilter;
          });
        }

        return {
          ...tier,
          items: matchedItems,
          isTierUnlocked,
        };
      })
      .filter((tier) => {
        if (tier.items.length === 0) return false;
        if (stateFilter === 'unlocked' && !tier.isTierUnlocked) return false;
        if (stateFilter === 'locked' && tier.isTierUnlocked) return false;
        return true;
      });
  }, [milestones, selectedEpoch, categoryFilter, stateFilter, level]);

  const jumpToCurrent = () => {
    gameAudio.playUiClick();
    if (focusTierRef.current) {
      focusTierRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const rankTitle = getRankTitle(level, isFr);

  return (
    <motion.div
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0E10]/70 backdrop-blur-xs safe-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isFr ? "Atlas d'Ascension Géométrique" : 'Ascension Roadmap'}
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 18, scale: 0.965 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.975 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-5xl max-h-[96dvh] sm:max-h-[90dvh] flex flex-col bg-[#F7F7F5] text-[#0E0E10] border-[3px] border-[#0E0E10] chromatic-plinth overflow-hidden mx-2 sm:mx-4"
      >
        <div className="h-2 w-full border-b-[2.5px] border-[#0E0E10] prism-spectrum-bar shrink-0" />

        {/* Header Strip with Rank & Unlocks */}
        <div className="px-3.5 py-3 sm:px-6 sm:py-3.5 bg-[#ECECE8] border-b-[2.5px] border-[#0E0E10] space-y-2.5 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap text-[10px] font-mono font-extrabold uppercase tracking-[0.14em] text-[#52525B]">
                <span className="text-[#0E0E10] bg-[#FFFFFF] px-1.5 py-0.5 border border-[#0E0E10] shadow-[0_1px_0_#0E0E10]">
                  {rankTitle}
                </span>
                <span>·</span>
                <span>
                  {summary.unlocked}/{summary.total} {isFr ? 'Paliers Débloqués' : 'Milestones Unlocked'} ({summary.pct}%)
                </span>
              </div>
              <h2 className="text-base sm:text-xl font-extrabold tracking-tight text-[#0E0E10] chromatic-title">
                {isFr ? 'Atlas d’Ascension Dimensionnelle' : 'Dimensional Ascension Atlas'}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={jumpToCurrent}
                aria-label={isFr ? 'Aller à mon niveau' : 'Jump to my level'}
                className="h-10 px-2.5 sm:px-3 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] text-[11px] font-mono font-extrabold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <UiIcon kind="target" size={14} />
                <span>Lv. {level}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={isFr ? 'Fermer' : 'Close'}
                className="w-10 h-10 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] active:translate-y-[1px] flex items-center justify-center transition-colors shrink-0"
              >
                <UiIcon kind="close" size={16} />
              </button>
            </div>
          </div>

          {/* Account XP & Next Immediate Objective Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {/* XP Progress */}
            <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] p-2 sm:p-2.5 flex flex-col justify-center space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono font-extrabold tabular-nums">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[#0E0E10] border border-[#0E0E10]" />
                  <span>NIV. {level} / {MAX_ACCOUNT_LEVEL}</span>
                </span>
                <span className="text-[#52525B]">
                  {level >= MAX_ACCOUNT_LEVEL
                    ? `${xpProgress.totalXp.toLocaleString()} / ${xpProgress.nextThresholdXp.toLocaleString()} XP`
                    : `${xpProgress.xpIntoLevel.toLocaleString()} / ${xpProgress.xpNeeded.toLocaleString()} XP`}
                </span>
              </div>
              <div className="w-full h-2 bg-[#E4E4E7] border border-[#0E0E10] overflow-hidden">
                <div
                  className="h-full prism-spectrum-bar transition-all duration-300"
                  style={{ width: `${xpProgress.pct}%` }}
                />
              </div>
            </div>

            {/* Next Milestone Hero Banner */}
            <div className="bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] p-2 sm:p-2.5 flex items-center justify-between gap-2">
              {summary.nextTier && immediateReward ? (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 bg-[#FACC15] text-[#0E0E10] border border-[#0E0E10] text-[10px] font-mono font-black shrink-0">
                      NIV. {summary.nextTier.level}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono font-extrabold uppercase text-[#71717A] tracking-wider truncate">
                        {isFr ? 'Prochain Palier Immédiat' : 'Immediate Target'}
                      </div>
                      <div className="text-xs font-extrabold text-[#0E0E10] truncate">
                        {immediateReward.title}
                        {summary.nextTier.items.length > 1 ? ` (+${summary.nextTier.items.length - 1})` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-[10px] font-mono font-extrabold text-[#92400E] bg-[#FEF3C7] border border-[#D97706] px-2 py-0.5 shrink-0">
                    {summary.nextTier.level - level} {isFr ? 'niveaux restants' : 'levels left'}
                  </div>
                </>
              ) : (
                <div className="w-full flex items-center justify-center gap-2 text-xs font-extrabold text-[#166534]">
                  <span className="text-base">★</span>
                  <span>{isFr ? 'Tous les 67 Paliers Débloqués — Maîtrise Totale' : 'All 67 Milestones Unlocked — Full Mastery'}</span>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Epoch Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 scrollbar-none">
            {EPOCHS.map((ep) => {
              const active = selectedEpoch === ep.id;
              return (
                <button
                  key={String(ep.id)}
                  type="button"
                  onClick={() => {
                    gameAudio.playUiClick();
                    setSelectedEpoch(ep.id);
                  }}
                  className={`relative h-7 px-2.5 text-[10px] font-mono font-extrabold border-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-[#FFFFFF] border-[#0E0E10] shadow-[0_2px_0_#0E0E10]'
                      : 'bg-[#FFFFFF] hover:bg-[#F4F4F0] text-[#3F3F46] border-[#0E0E10]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="roadmap-epoch-active"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute inset-0 bg-[#0E0E10]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 sm:hidden">{ep.code}</span>
                  <span className="relative z-10 hidden sm:inline">{isFr ? ep.labelFr : ep.labelEn}</span>
                </button>
              );
            })}
          </div>

          {/* Filter Bar: Category & Status */}
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
            {/* Category Segmented Buttons */}
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
              {(
                [
                  { id: 'all', labelFr: 'Tout', labelEn: 'All' },
                  { id: 'starter', labelFr: 'Armes', labelEn: 'Weapons' },
                  { id: 'arena', labelFr: 'Arènes', labelEn: 'Arenas' },
                  { id: 'color', labelFr: 'Skins', labelEn: 'Skins' },
                  { id: 'material', labelFr: 'Matières PBR', labelEn: 'Materials' },
                  { id: 'energy', labelFr: 'Énergies', labelEn: 'Energies' },
                  { id: 'enchant', labelFr: 'Enchantements', labelEn: 'Enchants' },
                  { id: 'constellation', labelFr: 'Mérites', labelEn: 'Merits' },
                ] as const
              ).map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      gameAudio.playUiClick();
                      setCategoryFilter(cat.id);
                    }}
                    className={`relative h-6 px-2 text-[10px] font-mono font-extrabold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-[#FFFFFF] border-[#0E0E10]'
                        : 'bg-[#FFFFFF] hover:bg-[#F4F4F0] text-[#52525B] border-[#0E0E10]/30'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="roadmap-cat-active"
                        transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                        className="absolute inset-0 bg-[#0E0E10]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{isFr ? cat.labelFr : cat.labelEn}</span>
                  </button>
                );
              })}
            </div>

            {/* State filter: All / Unlocked / Locked */}
            <div className="flex items-center gap-1 shrink-0">
              {(
                [
                  { id: 'all', labelFr: 'Tous', labelEn: 'All' },
                  { id: 'unlocked', labelFr: 'Débloqués', labelEn: 'Unlocked' },
                  { id: 'locked', labelFr: 'À venir', labelEn: 'Locked' },
                ] as const
              ).map((st) => {
                const active = stateFilter === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      gameAudio.playUiClick();
                      setStateFilter(st.id);
                    }}
                    className={`relative h-6 px-2 text-[10px] font-mono font-extrabold border transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'text-[#FFFFFF] border-[#0E0E10]'
                        : 'bg-[#FFFFFF] hover:bg-[#F4F4F0] text-[#52525B] border-[#0E0E10]/30'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="roadmap-state-active"
                        transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                        className="absolute inset-0 bg-[#0E0E10]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{isFr ? st.labelFr : st.labelEn}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Milestone Grid Content */}
        <ScrollArea
          scrollRef={scrollRef}
          fadeColor="#F7F7F5"
          className="flex-1"
          contentClassName="p-3 sm:p-5"
          ariaLabel={isFr ? "Grille des récompenses d'ascension" : 'Ascension unlock grid'}
        >
          <AnimatePresence mode="wait">
          {filteredTiers.length === 0 ? (
            <motion.div
              key="empty"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="py-16 text-center space-y-2"
            >
              <div className="text-sm font-extrabold text-[#71717A]">
                {isFr ? 'Aucun palier ne correspond aux filtres sélectionnés.' : 'No milestones match the selected filters.'}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all');
                  setStateFilter('all');
                  setSelectedEpoch('all');
                }}
                className="h-8 px-3 bg-[#FFFFFF] border-2 border-[#0E0E10] text-xs font-mono font-bold hover:bg-[#0E0E10] hover:text-[#FFFFFF] transition-colors cursor-pointer"
              >
                {isFr ? 'Réinitialiser les filtres' : 'Reset filters'}
              </button>
            </motion.div>
          ) : (
            <motion.div
              key={`${selectedEpoch}-${categoryFilter}-${stateFilter}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3"
            >
              {filteredTiers.map((tier) => {
                const isTarget = summary.nextTier?.level === tier.level;
                const isCurrent = tier.level <= level && (!summary.nextTier || tier.level === summary.nextTier.level - 1);

                return (
                  <div
                    key={tier.level}
                    ref={isTarget || isCurrent ? focusTierRef : undefined}
                    className={`relative border-[2.5px] p-2.5 sm:p-3 flex flex-col justify-between gap-2.5 transition-all ${
                      tier.isTierUnlocked
                        ? 'bg-[#FFFFFF] border-[#0E0E10] shadow-[0_3px_0_#0E0E10]'
                        : isTarget
                          ? 'bg-[#FFFBEB] border-[#D97706] ring-2 ring-[#FACC15] shadow-[0_4px_0_#D97706]'
                          : 'bg-[#ECECE8] border-[#A1A1AA] text-[#52525B] opacity-90'
                    }`}
                  >
                    {/* Top Level & Status Bar */}
                    <div className="flex items-center justify-between gap-2 border-b border-[#0E0E10]/10 pb-1.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 text-xs font-mono font-black border-2 tabular-nums ${
                            tier.isTierUnlocked
                              ? 'bg-[#0E0E10] text-[#FFFFFF] border-[#0E0E10]'
                              : isTarget
                                ? 'bg-[#FACC15] text-[#0E0E10] border-[#0E0E10]'
                                : 'bg-[#D4D4D8] text-[#3F3F46] border-[#71717A]'
                          }`}
                        >
                          NIV. {tier.level}
                        </span>

                        {isTarget && (
                          <span className="text-[10px] font-mono font-black text-[#B45309] uppercase tracking-wider animate-pulse">
                            {isFr ? 'Cible Directe' : 'Direct Target'}
                          </span>
                        )}
                      </div>

                      <div className="text-[10px] font-mono font-bold">
                        {tier.isTierUnlocked ? (
                          <span className="text-[#166534] flex items-center gap-1">
                            <span>✓</span>
                            <span>{isFr ? 'DÉBLOQUÉ' : 'UNLOCKED'}</span>
                          </span>
                        ) : (
                          <span className="text-[#71717A] flex items-center gap-1">
                            <UiIcon kind="lock" size={12} />
                            <span>+{tier.level - level} {isFr ? 'Niv.' : 'Lv.'}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Items Stack */}
                    <div className="space-y-2 flex-1">
                      {tier.items.map((item) => {
                        const isNew = tier.isTierUnlocked && unseenKeys.has(item.unlockKey);
                        const categoryLabel = getItemCategoryBadge(item.kind, isFr);

                        return (
                          <div
                            key={item.unlockKey}
                            className={`p-2 border-2 flex items-center gap-2.5 transition-colors ${
                              tier.isTierUnlocked
                                ? 'bg-[#F7F7F5] border-[#0E0E10]'
                                : 'bg-[#E4E4E7]/90 border-[#A1A1AA]'
                            }`}
                          >
                            {renderItemVisual(item, tier.isTierUnlocked)}

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[9px] font-mono font-black tracking-wider text-[#52525B]">
                                  {categoryLabel}
                                </span>
                                {isNew && <NotifyBadge tone="crimson" label="NEW" />}
                              </div>

                              <div className="text-xs font-extrabold text-[#0E0E10] truncate leading-snug">
                                {item.title}
                              </div>

                              <div className="text-[10px] text-[#52525B] truncate mt-0.5">
                                {item.subtitle}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Bottom Indicator */}
                    <div className="h-1 w-full bg-[#0E0E10]/10 overflow-hidden">
                      {tier.isTierUnlocked ? (
                        <div className="h-full w-full prism-spectrum-bar" />
                      ) : (
                        <div
                          className="h-full bg-[#A1A1AA]"
                          style={{
                            width: `${Math.max(5, Math.min(100, Math.round((level / tier.level) * 100)))}%`,
                          }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </motion.div>
          )}
          </AnimatePresence>
        </ScrollArea>
      </motion.div>
    </motion.div>
  );
}
