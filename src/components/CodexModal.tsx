import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import {
  ARENA_LABELS,
  ARENA_MODIFIERS,
  BOSS_ORDER,
  CLAY_BIOMES,
  ENEMY_CATALOG,
  ENEMY_MODIFIER_META,
  ENEMY_MODIFIER_ORDER,
  PASSIVE_DEFS,
  PASSIVE_ORDER,
  RELIC_POWER_CATALOG,
  ULTIMATE_VARIANTS_MAP,
  WEAPON_DEFS,
  WEAPON_ORDER,
  evaluateSynergies,
  getAbilityStatsLine,
  getWeaponBaseText,
  getWeaponUltimateText,
  getWeaponVariantText,
  isBossKind,
  isCrossBranchUltimate,
} from '../game/catalog';
import { getUnlockKey } from '../game/progression';
import { useTranslation } from '../game/i18n';
import type { CodexStore, EnemyKind } from '../game/types';
import { EnemySculptIcon, UiIcon, WeaponIcon } from './MonolithIcons';
import { HorizontalScrollArea, NotifyBadge, ScrollArea } from './ScrollArea';

interface CodexModalProps {
  codex: CodexStore;
  unseenKeys?: Set<string>;
  onAcknowledgeKeys?: (keys: string[]) => void;
  onClaimEnemyReward?: (kind: EnemyKind) => void;
  onClose: () => void;
  onSelectDimension: (word: string) => void;
}

type CodexTab = 'entities' | 'arsenal' | 'powers' | 'world';

const ENEMY_ORDER: EnemyKind[] = [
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
  ...BOSS_ORDER,
];

export function CodexModal({
  codex,
  unseenKeys,
  onAcknowledgeKeys,
  onClaimEnemyReward,
  onClose,
  onSelectDimension,
}: CodexModalProps) {
  const { lang } = useTranslation();
  const isFr = lang === 'fr';
  const [tab, setTab] = useState<CodexTab>('entities');
  const claimedSet = new Set(codex.claimedEnemies ?? []);
  const allSynergies = evaluateSynergies({}, {});

  const unseenEntityKeys = codex.discoveredEnemies
    .map((k) => getUnlockKey('codex_enemy', k))
    .filter((k) => unseenKeys?.has(k));
  const unseenArsenalKeys = [
    ...codex.awakenedWeapons.map((w) => getUnlockKey('codex_awaken', w)),
    ...codex.discoveredSynergies.map((s) => getUnlockKey('codex_synergy', s)),
  ].filter((k) => unseenKeys?.has(k));

  const acknowledgeCurrentTab = (targetTab: CodexTab) => {
    if (!onAcknowledgeKeys) return;
    if (targetTab === 'entities' && unseenEntityKeys.length > 0) {
      onAcknowledgeKeys(unseenEntityKeys);
    } else if (targetTab === 'arsenal' && unseenArsenalKeys.length > 0) {
      onAcknowledgeKeys(unseenArsenalKeys);
    }
  };

  const handleClose = () => {
    acknowledgeCurrentTab(tab);
    onClose();
  };

  const handleSwitchTab = (nextTab: CodexTab) => {
    if (nextTab !== tab) {
      acknowledgeCurrentTab(tab);
      setTab(nextTab);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        acknowledgeCurrentTab(tab);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <motion.div
      onClick={handleClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0E10]/55 safe-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Polyhedral Codex"
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 18, scale: 0.965 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.975 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-3xl max-h-full sm:max-h-[88vh] flex flex-col bg-[#F5F5F3] text-[#0E0E10] border-[2.5px] sm:border-[3px] border-[#0E0E10] chromatic-plinth rounded-sm overflow-hidden"
      >
        {/* Header */}
        <div className="px-3.5 py-3 sm:px-6 sm:pt-5 sm:pb-4 flex items-center justify-between gap-3 sm:gap-4 bg-[#E6E6E3] border-b-[2.5px] sm:border-b-[3px] border-[#0E0E10] shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <span className="w-8 h-8 sm:w-10 sm:h-10 bg-[#18181B] text-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_3px_0_#0E0E10] flex items-center justify-center shrink-0">
              <UiIcon kind="codex" size={16} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-[#0E0E10] chromatic-title truncate">
                {isFr ? 'Codex Polyédrique' : 'Polyhedral Codex'}
              </h2>
              <p className="text-[11px] sm:text-xs text-[#4C4E54] truncate tabular-nums">
                <span className="text-[#18181B] font-bold">
                  {codex.discoveredEnemies.length}/{ENEMY_ORDER.length}
                </span>{' '}
                {isFr ? 'formes' : 'forms'} ·{' '}
                <span className="text-[#B45309] font-bold">
                  {codex.awakenedWeapons.length}/{WEAPON_ORDER.length}
                </span>{' '}
                {isFr ? 'éveils' : 'awakenings'} ·{' '}
                <span className="text-[#3F3F46] font-bold">
                  {codex.discoveredSynergies.length}/{allSynergies.length}
                </span>{' '}
                synergies
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label={isFr ? 'Fermer le codex' : 'Close codex'}
            className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-[#FFFFFF] text-[#0E0E10] border-2 sm:border-[2.5px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] hover:bg-[#0E0E10] hover:text-[#F5F5F3] transition-all shrink-0 cursor-pointer"
          >
            <UiIcon kind="close" size={16} />
          </button>
        </div>

        {/* Navigation Tabs with horizontal scroll arrows + sliding indicator */}
        <HorizontalScrollArea
          role="tablist"
          ariaLabel={isFr ? 'Sections du Codex' : 'Codex sections'}
          fadeColor="#E6E6E3"
          className="bg-[#E6E6E3] border-b-[2.5px] sm:border-b-[3px] border-[#0E0E10] shrink-0"
          contentClassName="px-3.5 py-2 sm:px-6 sm:py-3 flex items-center gap-1.5 sm:gap-2"
        >
          {(
            [
              ['entities', `${isFr ? 'Formes 3D' : '3D Forms'} (${codex.discoveredEnemies.length}/${ENEMY_ORDER.length})`, unseenEntityKeys.length],
              ['arsenal', isFr ? 'Armes & Synergies' : 'Weapons & Synergies', unseenArsenalKeys.length],
              ['powers', isFr ? 'Pouvoirs & Modifieurs' : 'Powers & Modifiers', 0],
              ['world', isFr ? 'Lois & Dimensions' : 'Laws & Dimensions', 0],
            ] as const
          ).map(([id, label, badgeCount]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSwitchTab(id)}
                className={`relative min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-4 text-[11px] sm:text-xs font-bold tracking-tight whitespace-nowrap shrink-0 border-2 sm:border-[2.5px] border-[#0E0E10] flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#F5F5F3] shadow-[0_2px_0_#52525B] sm:shadow-[0_3px_0_#52525B]'
                    : 'bg-[#FFFFFF] text-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_3px_0_#0E0E10] hover:bg-[#D8D8D4]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="codex-tab-active"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 bg-[#18181B]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{label}</span>
                <span className="relative z-10">
                  <NotifyBadge count={badgeCount} tone="crimson" />
                </span>
              </button>
            );
          })}
        </HorizontalScrollArea>

        {/* Content with vertical scroll arrows, fade gradients & visible scrollbar */}
        <ScrollArea
          fadeColor="#F5F5F3"
          className="flex-1"
          contentClassName="p-3.5 sm:p-6 space-y-5 sm:space-y-6"
        >
          <AnimatePresence mode="wait">
          {tab === 'entities' && (
            <motion.div
              key="entities"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              {ENEMY_ORDER.map((kind) => {
                const entry = ENEMY_CATALOG[kind];
                const unlocked = codex.discoveredEnemies.includes(kind);
                const claimed = claimedSet.has(kind);
                const claimable = unlocked && !claimed && Boolean(onClaimEnemyReward);
                const isNew = unlocked && Boolean(unseenKeys?.has(getUnlockKey('codex_enemy', kind)));
                const boss = isBossKind(kind);
                const arenaLabel = entry.arenaId ? ARENA_LABELS[entry.arenaId] : null;
                const bonusXp = boss ? 140 : 45;
                const bonusKills = boss ? 90 : 25;

                return (
                  <div
                    key={kind}
                    onClick={() => {
                      if (claimable) onClaimEnemyReward?.(kind);
                    }}
                    role={claimable ? 'button' : undefined}
                    tabIndex={claimable ? 0 : undefined}
                    onKeyDown={(e) => {
                      if (claimable && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        onClaimEnemyReward?.(kind);
                      }
                    }}
                    className={`p-4 border-[2.5px] border-[#0E0E10] flex items-start gap-3.5 transition-all ${
                      claimable
                        ? 'bg-[#FEF9C3] hover:bg-[#FEF08A] shadow-[0_4px_0_#0E0E10] cursor-pointer active:translate-y-[1px]'
                        : unlocked
                          ? 'bg-[#FFFFFF] shadow-[0_4px_0_#0E0E10]'
                          : 'bg-[#E2E2DF] opacity-75'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 border-2 border-[#0E0E10] flex items-center justify-center shrink-0 ${
                        boss && unlocked ? 'bg-[#FEE2E2]' : 'bg-[#E6E6E3]'
                      }`}
                    >
                      <EnemySculptIcon kind={kind} unlocked={unlocked} size={32} />
                    </div>
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-bold text-[#0E0E10] leading-snug truncate">
                          {unlocked
                            ? entry.description
                            : boss
                              ? isFr
                                ? 'Colosse non découvert'
                                : 'Undiscovered Colossus'
                              : isFr
                                ? 'Forme 3D non découverte'
                                : 'Undiscovered 3D Form'}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {claimable && (
                            <span className="px-1.5 py-0.5 bg-[#0E0E10] text-[#FACC15] text-[9px] font-mono font-extrabold uppercase tracking-wider">
                              +{bonusXp} XP · +{bonusKills} Kills
                            </span>
                          )}
                          {unlocked && claimed && (
                            <span className="px-1.5 py-0.5 bg-[#E4E4E7] text-[#3F3F46] border border-[#0E0E10]/20 text-[9px] font-mono font-bold">
                              ✓
                            </span>
                          )}
                          {isNew && <NotifyBadge tone="crimson" label="NEW" />}
                        </div>
                      </div>
                      {boss && arenaLabel && (
                        <div className="text-[10px] font-mono font-extrabold uppercase tracking-[0.08em] text-[#9F1239]">
                          {isFr ? 'Colosse' : 'Colossus'} · {arenaLabel}
                        </div>
                      )}
                      <p className="text-xs text-[#4C4E54] leading-relaxed">
                        {unlocked
                          ? entry.trait
                          : boss && arenaLabel
                            ? isFr
                              ? `Rencontré dans ${arenaLabel} et arènes suivantes.`
                              : `Encountered in ${arenaLabel} and later arenas.`
                            : isFr
                              ? 'Survivez plus longtemps pour croiser cette forme.'
                              : 'Survive longer in endless mode to encounter this form.'}
                      </p>
                      {claimable && (
                        <div className="text-[10px] font-mono font-extrabold text-[#92400E] pt-0.5">
                          {isFr
                            ? '▸ Cliquer pour collecter la récompense de découverte'
                            : '▸ Click to claim first-discovery XP & kills'}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </motion.div>
          )}

          {tab === 'arsenal' && (
            <motion.div
              key="arsenal"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-7"
            >
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#18181B]">
                    {WEAPON_ORDER.length} {isFr ? 'Armes Signature' : 'Signature Weapons'}
                  </h3>
                  <span className="text-[10px] font-mono font-bold text-[#92400E]">
                    ✦ = {isFr ? 'Ultime croisé' : 'Cross-branch Ultimate'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {WEAPON_ORDER.map((id) => {
                    const def = WEAPON_DEFS[id];
                    const baseTxt = getWeaponBaseText(def, lang);
                    const awakened = codex.awakenedWeapons.includes(id);
                    const isNewAwaken =
                      awakened && Boolean(unseenKeys?.has(getUnlockKey('codex_awaken', id)));

                    return (
                      <div
                        key={id}
                        className="p-4 bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] space-y-2"
                      >
                        <div className="flex items-start gap-3">
                          <span className="w-9 h-9 bg-[#E6E6E3] border-2 border-[#0E0E10] flex items-center justify-center shrink-0">
                            <WeaponIcon id={id} size={20} isAwakened={awakened} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-sm font-extrabold text-[#0E0E10] leading-snug truncate">
                                {baseTxt.shortName}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[10px] font-mono font-extrabold text-[#18181B] bg-[#F4F4F5] border border-[#0E0E10] px-1.5 py-0.5 tabular-nums">
                                  Max Lv. {def.maxRank}
                                </span>
                                {isNewAwaken && <NotifyBadge tone="amber" label="NEW" />}
                              </div>
                            </div>
                            <div className="text-[11px] font-mono text-[#3F3F46] font-bold tabular-nums mt-0.5">
                              {getAbilityStatsLine(id, 1)}
                            </div>
                          </div>
                        </div>
                        <p className="text-xs text-[#3C3E44] leading-relaxed">
                          {baseTxt.description}
                        </p>
                        <div className="pt-1.5 border-t border-[#0E0E10]/15 space-y-1.5">
                          <div
                            className={`text-[10px] font-mono font-extrabold uppercase tracking-wider ${
                              awakened ? 'text-[#B45309]' : 'text-[#4338CA]'
                            }`}
                          >
                            {def.variants && def.variantRank
                              ? isFr
                                ? `Arbre 2 paliers · Variante Niv. ${def.variantRank} → Ultime Niv. ${def.maxRank}`
                                : `2-Tier Tree · Variant Lv. ${def.variantRank} → Ultimate Lv. ${def.maxRank}`
                              : isFr
                                ? `Évolution directe · Ultime Niv. ${def.maxRank}`
                                : `Direct Evolution · Ultimate at Lv. ${def.maxRank}`}
                          </div>
                          {def.variants && def.variants.length > 0 ? (
                            <div className="space-y-1">
                              {def.variants.map((v) => (
                                <div key={v.id} className="text-[11px] leading-snug">
                                  <span className="font-extrabold text-[#4338CA]">
                                    {getWeaponVariantText(v, lang).name}
                                  </span>
                                  <span className="text-[#52525B]"> → </span>
                                  <span className="font-semibold text-[#92400E]">
                                    {v.ultimateIds
                                      .map((uId) => {
                                        const uObj = ULTIMATE_VARIANTS_MAP[uId];
                                        const uName = uObj ? getWeaponUltimateText(uObj, lang).name : uId;
                                        return isCrossBranchUltimate(id, uId) ? `${uName} ✦` : uName;
                                      })
                                      .join(' · ')}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-[11px] font-semibold text-[#92400E] leading-snug">
                              {isFr ? 'Ultimes : ' : 'Ultimates: '}
                              {def.ultimates.map((u) => getWeaponUltimateText(u, lang).name).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#3F3F46]">
                    {PASSIVE_ORDER.length} {isFr ? 'Modules Passifs' : 'Passive Modules'}
                  </h3>
                  <span className="text-[10px] font-mono font-bold text-[#52545A]">
                    {isFr ? 'Niv. max 3–10 · Bonus directs' : 'Max Lv. 3–10 · Direct stat scaling'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PASSIVE_ORDER.map((id) => {
                    const def = PASSIVE_DEFS[id];
                    return (
                      <div
                        key={id}
                        className="p-3.5 bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] flex items-start gap-3"
                      >
                        <span className="w-8 h-8 bg-[#E6E6E3] border-2 border-[#0E0E10] flex items-center justify-center shrink-0">
                          <WeaponIcon id={id} size={18} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-extrabold text-[#0E0E10]">{def.shortName}</div>
                            <span className="text-[10px] font-mono font-extrabold text-[#3F3F46] bg-[#F4F4F5] border border-[#0E0E10]/30 px-1.5 py-0.2 tabular-nums shrink-0">
                              Max Lv. {def.maxRank}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#4C4E54] mt-0.5">{def.description}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#B45309]">
                  {allSynergies.length} {isFr ? 'Synergies Automatiques' : 'Automatic Synergies'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {allSynergies.map((syn) => {
                    const found = codex.discoveredSynergies.includes(syn.id);
                    const isNewSyn =
                      found && Boolean(unseenKeys?.has(getUnlockKey('codex_synergy', syn.id)));
                    return (
                      <div
                        key={syn.id}
                        className={`p-3.5 border-[2.5px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] space-y-1 ${
                          found ? 'bg-[#FEF3C7]' : 'bg-[#FFFFFF]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-bold text-[#0E0E10]">{syn.description}</div>
                          {isNewSyn && <NotifyBadge tone="crimson" label="NEW" />}
                        </div>
                        <div className="text-[11px] text-[#4C4E54]">{syn.weaponHint}</div>
                        <div className="text-[11px] font-mono font-bold text-[#B45309]">
                          {syn.bonusText}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </motion.div>
          )}

          {tab === 'powers' && (
            <motion.div
              key="powers"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-7"
            >
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#18181B]">
                  {RELIC_POWER_CATALOG.length} {isFr ? 'Reliques & Pouvoirs 4D' : '4D Relics & Powers'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {RELIC_POWER_CATALOG.map((power) => (
                    <div
                      key={power.type}
                      className="p-4 bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] flex items-start gap-3.5"
                    >
                      <span
                        className="w-10 h-10 border-2 border-[#0E0E10] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: power.colorHex }}
                        aria-hidden="true"
                      >
                        <span className="w-4 h-4 border-2 border-[#0E0E10] bg-[#FFFFFF]/40 block" />
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-extrabold text-[#0E0E10] leading-snug">
                          {power.label}
                        </div>
                        <div className="text-[11px] font-mono font-bold text-[#3F3F46] tabular-nums">
                          {power.colorName} · {power.rarityLabel} · {power.durationLabel}
                        </div>
                        <p className="text-xs text-[#4C4E54] leading-relaxed">
                          {power.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#3F3F46]">
                  {ENEMY_MODIFIER_ORDER.length} {isFr ? 'Modifieurs d’Ennemis Rares' : 'Rare Enemy Modifiers'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {ENEMY_MODIFIER_ORDER.map((modId) => {
                    const meta = ENEMY_MODIFIER_META[modId];
                    return (
                      <div
                        key={modId}
                        className="p-3.5 bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] flex items-start gap-3"
                      >
                        <span
                          className="w-8 h-8 border-2 border-[#0E0E10] shrink-0 mt-0.5"
                          style={{ backgroundColor: meta.badgeHex }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs font-extrabold text-[#0E0E10]">
                              {meta.label}
                            </span>
                            <span className="text-[11px] font-mono font-bold text-[#52525B] tabular-nums">
                              {meta.frequencyLabel}
                            </span>
                          </div>
                          <p className="text-xs text-[#4C4E54] leading-relaxed">
                            {meta.description}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#4C4E54]">
                  {ARENA_MODIFIERS.length} {isFr ? 'Lois Procédurales d’Arène' : 'Procedural Arena Modifiers'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ARENA_MODIFIERS.map((mod) => (
                    <div
                      key={mod.id}
                      className="p-3.5 bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] text-xs font-bold text-[#0E0E10]"
                    >
                      {mod.description}
                    </div>
                  ))}
                </div>
              </section>
            </motion.div>
          )}

          {tab === 'world' && (
            <motion.div
              key="world"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-6"
            >
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#18181B]">
                  {isFr ? 'Dimensions Récentes (Cliquer pour Voyager)' : 'Recent Dimensions (Click to Travel)'}
                </h3>
                <div className="flex flex-wrap gap-2">
                  {codex.recentDimensions.map((word) => (
                    <button
                      key={word}
                      type="button"
                      onClick={() => {
                        onSelectDimension(word);
                        onClose();
                      }}
                      className="min-h-[40px] px-3.5 bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] active:shadow-[0_1px_0_#0E0E10] hover:bg-[#18181B] hover:text-[#FFFFFF] text-xs font-mono font-extrabold transition-all"
                    >
                      {word}
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#4C4E54]">
                  {isFr ? 'Palettes Chromes d’Arène' : 'Arena Monochrome Palettes'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {CLAY_BIOMES.map((biome) => (
                    <div
                      key={biome.id}
                      className="p-3.5 bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] flex items-center gap-3"
                    >
                      <span
                        className="w-7 h-7 border-2 border-[#0E0E10] shrink-0"
                        style={{
                          backgroundColor: `#${biome.floorHex.toString(16).padStart(6, '0')}`,
                        }}
                      />
                      <span className="text-xs font-bold text-[#0E0E10]">{biome.description}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#4C4E54]">
                  {isFr ? 'Lois d’Arène' : 'Procedural Arena Laws'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ARENA_MODIFIERS.map((mod) => (
                    <div
                      key={mod.id}
                      className="p-3.5 bg-[#FFFFFF] border-[2.5px] border-[#0E0E10] text-xs font-bold text-[#0E0E10]"
                    >
                      {mod.description}
                    </div>
                  ))}
                </div>
              </section>
            </motion.div>
          )}
          </AnimatePresence>
        </ScrollArea>
      </motion.div>
    </motion.div>
  );
}
