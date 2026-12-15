import { constrainToArena } from '../src/game/arenaTopology';
import {
  PASSIVE_DEFS,
  WEAPON_DEFS,
  WEAPON_ORDER,
  WEAPON_VARIANTS_MAP,
  buildRunConfig,
  evaluateSynergies,
  generateDimensionWord,
} from '../src/game/catalog';
import {
  MERIT_KILLS_COST,
  MERIT_MAX_CAPS,
  MERIT_POWERFUL_COST,
  MERIT_SKILL_ORDER,
  MERIT_SKILLS,
  MERIT_ULTIMATE_COST,
  addKillsToMeritBank,
  computeMeritBonuses,
  createDefaultMeritStore,
  forgeNormalMerit,
  forgePowerfulMerit,
  forgeUltimateMerit,
  getTotalMeritCounts,
  socketMeritOrb,
} from '../src/game/merits';
import { MonolithEngine } from '../src/game/monolithEngine';
import {
  FIVE_STARTER_WEAPONS,
  MAX_ACCOUNT_LEVEL,
  SPAWN_ARENAS,
  STARTER_UNLOCK_LEVELS,
  awardRunXp,
  computeLevelProgress,
  createDefaultProgressionStore,
  getTotalXpForLevel,
  isConstellationSkillUnlocked,
  isStarterWeaponUnlocked,
} from '../src/game/progression';
import type {
  DimensionRegime,
  MeritStore,
  PassiveId,
  PlayerProgressionStore,
  SpawnArenaId,
  UpgradeChoice,
  WeaponId,
  WeaponTreeStore,
} from '../src/game/types';
import {
  MAX_WEAPON_MASTERY_RANK,
  createDefaultWeaponTreeStore,
  getUltimateCost,
  getVariantCost,
  getWeaponMasteryRankCost,
  getWeaponTreeSummary,
  hasUltimatePrerequisiteMet,
  isUltimateUnlocked,
  isVariantUnlocked,
  purchaseWeaponMasteryRank,
  purchaseWeaponUltimate,
  purchaseWeaponVariant,
} from '../src/game/weaponTree';

type BotProfile = 'afk' | 'casual' | 'average' | 'optimal';

const DIRS = 16;
const DIR_ANGLES = Array.from({ length: DIRS }, (_, i) => (i / DIRS) * Math.PI * 2);
const DIR_COS = DIR_ANGLES.map((a) => Math.cos(a));
const DIR_SIN = DIR_ANGLES.map((a) => Math.sin(a));

interface SimRunOptions {
  startingWeapon: WeaponId;
  dimensionWord: string;
  arenaId?: SpawnArenaId;
  regime?: DimensionRegime;
  profile: BotProfile;
  maxDurationSec?: number;
  weaponTree?: WeaponTreeStore;
  merits?: MeritStore;
  accountLevel?: number;
  singleWeaponOnly?: boolean;
  seedOffset?: number;
}

interface SimRunResult {
  startingWeapon: WeaponId;
  arenaId: SpawnArenaId;
  profile: BotProfile;
  elapsedSec: number;
  survivedCap: boolean;
  kills: number;
  killsPerMin: number;
  bossesDefeated: number;
  inRunLevel: number;
  accountXpEarned: number;
  awakenedCount: number;
  synergiesCount: number;
  weaponsFinal: Array<{ id: WeaponId; rank: number; variant?: string; ultimate?: string }>;
}

function pickUpgradeForBot(
  engine: MonolithEngine,
  choices: UpgradeChoice[],
  profile: BotProfile,
  singleWeaponOnly: boolean,
  startingWeapon: WeaponId
): UpgradeChoice {
  if (choices.length === 1) return choices[0];

  if (singleWeaponOnly) {
    const startRankChoice = choices.find((c) => c.category === 'weapon' && c.id === startingWeapon);
    if (startRankChoice) return startRankChoice;
    const passiveChoice = choices.find((c) => c.category === 'passive');
    if (passiveChoice) return passiveChoice;
  }

  if (profile === 'afk') {
    return choices[choices.length - 1];
  }

  if (profile === 'casual') {
    // Casual player picks first awakening/variant if visible, else slightly biased toward shiny new weapons or random
    const evo = choices.find((c) => c.isAwakening || c.isVariantTier);
    if (evo && Math.random() < 0.78) return evo;
    const scored = choices.map((c) => {
      let s = 1.0 + Math.random() * 1.4;
      if (c.category === 'weapon' && (engine.weaponRanks[c.id as WeaponId] ?? 0) === 0) s += 0.6;
      return { c, s };
    });
    scored.sort((a, b) => b.s - a.s);
    return scored[0].c;
  }

  // Average & Optimal players evaluate synergy, awakening, weapon depth & defensive passives
  const hpRatio = engine.hp / Math.max(1, engine.maxHp);
  const scored = choices.map((c) => {
    let score = 0;
    if (c.isAwakening) score += 100;
    else if (c.isVariantTier) score += 65;

    if (c.category === 'weapon') {
      const wId = c.id as WeaponId;
      const rank = engine.weaponRanks[wId] ?? 0;
      const def = WEAPON_DEFS[wId];
      if (wId === startingWeapon) score += 12;
      if (rank > 0) {
        score += 18 + (rank / def.maxRank) * 18;
      } else {
        score += Object.keys(engine.weaponRanks).length < 3 ? 16 : 9;
      }
      if (profile === 'optimal') {
        const rarityBonus = def.rarity === 'epic' ? 7 : def.rarity === 'rare' ? 3.5 : 0;
        score += rarityBonus;
      }
    } else {
      const pId = c.id as PassiveId;
      const nextP = { ...engine.passiveRanks, [pId]: (engine.passiveRanks[pId] ?? 0) + 1 };
      const currSyn = evaluateSynergies(engine.weaponRanks, engine.passiveRanks).filter((s) => s.active).length;
      const nextSyn = evaluateSynergies(engine.weaponRanks, nextP).filter((s) => s.active).length;
      if (nextSyn > currSyn) score += 48;

      if (pId === 'passive_damage' || pId === 'passive_reload' || pId === 'passive_area' || pId === 'passive_crit') {
        score += profile === 'optimal' ? 22 : 16;
      } else if (pId === 'passive_hull' || pId === 'passive_reactive_armor' || pId === 'passive_thorns') {
        score += hpRatio < 0.6 ? 28 : 13;
      } else {
        score += 11;
      }
    }
    if (profile === 'average') {
      score += Math.random() * 14;
    }
    return { c, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].c;
}

function handleEvolutionIfPending(
  engine: MonolithEngine,
  tree: WeaponTreeStore,
  profile: BotProfile
): void {
  const pending = engine.pendingEvolution;
  if (!pending) return;

  const wDef = WEAPON_DEFS[pending.weaponId];
  if (pending.tier === 'variant') {
    const unlockedVars = (wDef.variants ?? []).filter((v) => isVariantUnlocked(tree, v.id));
    if (unlockedVars.length === 0) {
      engine.skipWeaponVariant(pending.weaponId);
      return;
    }
    const chosen =
      profile === 'casual'
        ? unlockedVars[Math.floor(Math.random() * unlockedVars.length)]
        : unlockedVars[0];
    engine.selectWeaponVariant(pending.weaponId, chosen.id);
    return;
  }

  const activeVarId = engine.weaponVariants[pending.weaponId];
  const branchUlts = activeVarId ? WEAPON_VARIANTS_MAP[activeVarId]?.ultimateIds ?? [] : [];
  const unlockedUlts = wDef.ultimates.filter((u) => {
    if (!isUltimateUnlocked(tree, pending.weaponId, u.id)) return false;
    if (!hasUltimatePrerequisiteMet(tree, pending.weaponId, u.id)) return false;
    if (!activeVarId) return true;
    return branchUlts.includes(u.id) || u.id === wDef.ultimates[0]?.id;
  });

  const pick =
    unlockedUlts[profile === 'casual' ? Math.floor(Math.random() * unlockedUlts.length) : 0] ??
    wDef.ultimates[0];
  if (pick) {
    engine.selectUltimateVariant(pending.weaponId, pick.id);
  }
}

export function simulateRun(opts: SimRunOptions): SimRunResult {
  const arenaId = opts.arenaId ?? 'base';
  const accountLevel = opts.accountLevel ?? 1;
  const tree = opts.weaponTree ?? createDefaultWeaponTreeStore();
  const merits = opts.merits ?? createDefaultMeritStore();
  const meritBonuses = computeMeritBonuses(merits, accountLevel);

  const cfg = buildRunConfig(opts.dimensionWord, opts.startingWeapon, opts.regime ?? 'auto', meritBonuses, {
    arenaId,
  });
  if (opts.weaponTree) {
    cfg.weaponTree = tree;
  }
  const engine = new MonolithEngine(cfg);

  const maxSec = opts.maxDurationSec ?? 960; // 16 min cap
  const dt = 0.05; // 20 Hz deterministic simulation step (matches MonolithEngine clamp)
  let aiSteerTimer = 0;
  let desiredWx = 1;
  let desiredWz = 0;
  let wanderAngle = ((opts.seedOffset ?? 0) * 1.73) % (Math.PI * 2);

  engine.startPointer(0, 0);

  let steps = 0;
  const maxSteps = Math.ceil(maxSec / dt) + 200;

  while (steps < maxSteps && engine.elapsedSec < maxSec) {
    steps++;
    aiSteerTimer -= dt;

    if (aiSteerTimer <= 0) {
      if (opts.profile === 'afk') {
        aiSteerTimer = 0.5;
        wanderAngle += 0.6;
        desiredWx = Math.cos(wanderAngle) * 0.25;
        desiredWz = Math.sin(wanderAngle) * 0.25;
      } else {
        aiSteerTimer =
          opts.profile === 'optimal' ? 0.12 : opts.profile === 'average' ? 0.22 : 0.42;

        const px = engine.playerX;
        const pz = engine.playerZ;
        const dirs = 16;
        let bestDirAngle = wanderAngle;
        let bestDirScore = -Infinity;

        // Pre-filter threatening enemies & projectiles within 15m so 16-dir check is ultra fast
        const lookStep = opts.profile === 'optimal' ? 3.2 : 2.6;
        const nearEnemies: Array<{ x: number; z: number; r: number; w: number }> = [];
        for (let i = 0; i < engine.enemies.length; i++) {
          const e = engine.enemies[i];
          const dx = e.x - px;
          const dz = e.z - pz;
          const dSq = dx * dx + dz * dz;
          if (dSq < 15 * 15) {
            nearEnemies.push({
              x: e.x,
              z: e.z,
              r: e.radius + (e.isBoss ? 2.4 : e.isElite ? 1.4 : 0.9),
              w: e.isBoss ? 3.6 : e.isElite ? 1.9 : 1.0,
            });
          }
        }

        const nearOrbs: Array<{ x: number; z: number; r: number }> = [];
        if (opts.profile !== 'casual') {
          for (let i = 0; i < engine.projectiles.length; i++) {
            const pr = engine.projectiles[i];
            if (pr.kind !== 'enemy_orb') continue;
            const dx = pr.x - px;
            const dz = pr.z - pz;
            if (dx * dx + dz * dz < 14 * 14) {
              nearOrbs.push({ x: pr.x, z: pr.z, r: pr.radius + 1.1 });
            }
          }
        }

        // Gather active laser beams / telegraphs to step sideways out of them
        const nearBeams: Array<{ x1: number; z1: number; dx: number; dz: number; lSq: number; w: number }> = [];
        if (opts.profile === 'optimal' || opts.profile === 'average') {
          for (let i = 0; i < engine.beams.length; i++) {
            const b = engine.beams[i];
            if (b.kind !== 'enemy_laser') continue;
            const dx = b.x2 - b.x1;
            const dz = b.z2 - b.z1;
            const lSq = dx * dx + dz * dz || 1;
            nearBeams.push({ x1: b.x1, z1: b.z1, dx, dz, lSq, w: b.width + 1.2 });
          }
        }

        // Sample top nearby crystal cluster direction
        let crystalTargetX = 0;
        let crystalTargetZ = 0;
        let hasCrystalTarget = false;
        let bestCScore = 0;
        const stepC = Math.max(1, Math.floor(engine.crystals.length / 32));
        for (let i = 0; i < engine.crystals.length; i += stepC) {
          const c = engine.crystals[i];
          const dx = c.x - px;
          const dz = c.z - pz;
          const dSq = dx * dx + dz * dz;
          if (dSq < 24 * 24 && dSq > 1.2) {
            const d = Math.sqrt(dSq);
            const sc = c.value / (d + 2.5);
            if (sc > bestCScore) {
              bestCScore = sc;
              crystalTargetX = dx / d;
              crystalTargetZ = dz / d;
              hasCrystalTarget = true;
            }
          }
        }

        const prevCos = desiredWx;
        const prevSin = desiredWz;
        const centerDist = Math.hypot(px, pz);

        for (let dIdx = 0; dIdx < DIRS; dIdx++) {
          const ca = DIR_COS[dIdx];
          const sa = DIR_SIN[dIdx];
          const probeX = px + ca * lookStep;
          const probeZ = pz + sa * lookStep;

          let score = 0;

          // 0. Avoid running into arena obstacles (pillars in columns_zone, chasms in colossal_island)
          if (arenaId === 'columns_zone' || arenaId === 'colossal_island') {
            const col = constrainToArena(arenaId, probeX, probeZ, px, pz, 0.9, engine.arenaSeed);
            if (col.hit) {
              score -= 16.0;
            }
          }

          // 1. Penalize moving toward nearby enemies or into crowded sectors
          for (let k = 0; k < nearEnemies.length; k++) {
            const ne = nearEnemies[k];
            const distProbe = Math.hypot(ne.x - probeX, ne.z - probeZ);
            const safeDist = ne.r + (opts.profile === 'optimal' ? 4.2 : opts.profile === 'average' ? 3.4 : 2.3);
            if (distProbe < safeDist) {
              const pen = (safeDist - distProbe) * (distProbe < ne.r + 1.2 ? 9.5 : 3.2) * ne.w;
              score -= pen;
            }
            const curDist = Math.hypot(ne.x - px, ne.z - pz);
            if (distProbe > curDist && curDist < 6.0) {
              score += 1.4 * ne.w;
            }
          }

          // 2. Penalize moving into enemy projectiles
          for (let k = 0; k < nearOrbs.length; k++) {
            const ob = nearOrbs[k];
            const dOrb = Math.hypot(ob.x - probeX, ob.z - probeZ);
            if (dOrb < ob.r + 2.0) {
              score -= (ob.r + 2.0 - dOrb) * (opts.profile === 'optimal' ? 7.0 : 4.2);
            }
          }

          // 3. Penalize standing inside enemy lasers
          for (let k = 0; k < nearBeams.length; k++) {
            const bm = nearBeams[k];
            const tProj = Math.max(0, Math.min(1, ((probeX - bm.x1) * bm.dx + (probeZ - bm.z1) * bm.dz) / bm.lSq));
            const bx = bm.x1 + tProj * bm.dx;
            const bz = bm.z1 + tProj * bm.dz;
            const dBeam = Math.hypot(probeX - bx, probeZ - bz);
            if (dBeam < bm.w) {
              score -= (bm.w - dBeam) * 9.0;
            }
          }

          // 4. Gentle reward for safe crystal attraction & kiting momentum
          if (hasCrystalTarget) {
            score += (ca * crystalTargetX + sa * crystalTargetZ) * (opts.profile === 'optimal' ? 2.4 : 1.7);
          }
          score += (ca * prevCos + sa * prevSin) * 0.9; // Smooth kite momentum

          if (centerDist > 42) {
            score += (ca * (-px / centerDist) + sa * (-pz / centerDist)) * 2.2;
          }

          if (opts.profile === 'casual') {
            score += (Math.random() - 0.5) * 4.5;
          } else if (opts.profile === 'average') {
            score += (Math.random() - 0.5) * 1.1;
          }

          if (score > bestDirScore) {
            bestDirScore = score;
            bestDirAngle = DIR_ANGLES[dIdx];
          }
        }

        desiredWx = Math.cos(bestDirAngle);
        desiredWz = Math.sin(bestDirAngle);
      }

      // Map world vector to isometric pointer screen vector
      const ix = desiredWx - desiredWz;
      const iy = (desiredWx + desiredWz) / 1.26;
      const pLen = Math.hypot(ix, iy) || 1;
      engine.pointerOriginX = 0;
      engine.pointerOriginY = 0;
      engine.pointerCurX = (ix / pLen) * 46;
      engine.pointerCurY = (iy / pLen) * 46;
    }

    const res = engine.step(dt, 16 / 9);
    if (res.leveledUp) {
      const choices = engine.rollChoices();
      if (choices.length > 0) {
        const picked = pickUpgradeForBot(
          engine,
          choices,
          opts.profile,
          Boolean(opts.singleWeaponOnly),
          opts.startingWeapon
        );
        engine.applyUpgrade(picked);
        handleEvolutionIfPending(engine, tree, opts.profile);
      }
    }
    if (res.gameOver) {
      break;
    }
  }

  const arenaDef = SPAWN_ARENAS.find((a) => a.id === arenaId) ?? SPAWN_ARENAS[0];
  const { breakdown } = awardRunXp(createDefaultProgressionStore(), {
    kills: engine.kills,
    elapsedSec: engine.elapsedSec,
    bossesDefeated: engine.bossesDefeated,
    inRunLevel: engine.level,
    difficultyStars: arenaDef.difficultyMult,
  });

  const weaponsFinal: SimRunResult['weaponsFinal'] = [];
  let awakenedCount = 0;
  for (const w of WEAPON_ORDER) {
    const r = engine.weaponRanks[w] ?? 0;
    if (r > 0) {
      if (r >= WEAPON_DEFS[w].maxRank) awakenedCount++;
      weaponsFinal.push({
        id: w,
        rank: r,
        variant: engine.weaponVariants[w],
        ultimate: engine.weaponUltimates[w],
      });
    }
  }

  const synergiesCount = evaluateSynergies(engine.weaponRanks, engine.passiveRanks).filter(
    (s) => s.active
  ).length;

  return {
    startingWeapon: opts.startingWeapon,
    arenaId,
    profile: opts.profile,
    elapsedSec: engine.elapsedSec,
    survivedCap: engine.elapsedSec >= maxSec,
    kills: engine.kills,
    killsPerMin: engine.elapsedSec > 1 ? (engine.kills / engine.elapsedSec) * 60 : 0,
    bossesDefeated: engine.bossesDefeated,
    inRunLevel: engine.level,
    accountXpEarned: breakdown.xpEarned,
    awakenedCount,
    synergiesCount,
    weaponsFinal,
  };
}

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m${String(s).padStart(2, '0')}s`;
}

// =========================================================================
// 1) SINGLE-WEAPON ISOLATION BENCHMARK (ALL 19 WEAPONS)
// =========================================================================
console.log('\n=== 1. BENCHMARK DES 19 ARMES (ARME SEULE + PASSIFS, JOUEUR MOYEN, 2 SEEDS, CAP 12m) ===');
const weaponIsolationStats: Array<{
  id: WeaponId;
  rarity: string;
  avgTime: number;
  avgKills: number;
  avgKpm: number;
  avgBosses: number;
  avgLvl: number;
}> = [];

for (const wId of WEAPON_ORDER) {
  const seeds = ['ALPHA', 'HYPER'];
  let sumT = 0;
  let sumK = 0;
  let sumB = 0;
  let sumL = 0;
  for (let i = 0; i < seeds.length; i++) {
    const r = simulateRun({
      startingWeapon: wId,
      dimensionWord: seeds[i],
      profile: 'average',
      maxDurationSec: 720,
      singleWeaponOnly: true,
      seedOffset: i,
    });
    sumT += r.elapsedSec;
    sumK += r.kills;
    sumB += r.bossesDefeated;
    sumL += r.inRunLevel;
  }
  const n = seeds.length;
  const avgT = sumT / n;
  const avgK = sumK / n;
  weaponIsolationStats.push({
    id: wId,
    rarity: WEAPON_DEFS[wId].rarity ?? 'common',
    avgTime: avgT,
    avgKills: avgK,
    avgKpm: avgT > 1 ? (avgK / avgT) * 60 : 0,
    avgBosses: sumB / n,
    avgLvl: sumL / n,
  });
}

weaponIsolationStats.sort((a, b) => b.avgTime - a.avgTime || b.avgKills - a.avgKills);
for (const st of weaponIsolationStats) {
  console.log(
    `  ${st.id.padEnd(16)} [${st.rarity.padEnd(6)}] | Survie: ${fmtTime(st.avgTime).padEnd(7)} | Kills: ${Math.round(st.avgKills).toString().padStart(5)} (${Math.round(st.avgKpm).toString().padStart(4)}/min) | Boss: ${st.avgBosses.toFixed(1)} | Lv.${st.avgLvl.toFixed(1)}`
  );
}

// =========================================================================
// 2) PLAYER PROFILES & STRATEGIES COMPARISON (4-WEAPON NATURAL RUNS)
// =========================================================================
console.log('\n=== 2. PROFILS DE JOUEURS & STRATEGIES (PARTIES NORMALES 4 ARMES, CAP 15m) ===');
const profiles: BotProfile[] = ['afk', 'casual', 'average', 'optimal'];
for (const profile of profiles) {
  let sumT = 0;
  let sumK = 0;
  let sumB = 0;
  let sumXp = 0;
  let sumAwakened = 0;
  const samples = 4;
  for (let i = 0; i < samples; i++) {
    const starter = FIVE_STARTER_WEAPONS[i % FIVE_STARTER_WEAPONS.length];
    const r = simulateRun({
      startingWeapon: starter,
      dimensionWord: `STRAT${i}`,
      profile,
      maxDurationSec: 900,
      seedOffset: i,
    });
    sumT += r.elapsedSec;
    sumK += r.kills;
    sumB += r.bossesDefeated;
    sumXp += r.accountXpEarned;
    sumAwakened += r.awakenedCount;
  }
  const avgT = sumT / samples;
  const avgK = sumK / samples;
  console.log(
    `  Profil ${profile.padEnd(8)} | Survie moy: ${fmtTime(avgT).padEnd(7)} | Kills: ${Math.round(avgK).toString().padStart(5)} (${Math.round((avgK / Math.max(1, avgT)) * 60)}/min) | Boss: ${(sumB / samples).toFixed(1)} | XP/run: ${Math.round(sumXp / samples)} | Ultimes: ${(sumAwakened / samples).toFixed(1)}`
  );
}

// =========================================================================
// 3) FULL SEQUENTIAL CAREER SIMULATION (LV.1 -> 100% COMPLETION)
// =========================================================================
console.log('\n=== 3. SIMULATION DE CARRIERE COMPLETE (LV.1 -> 100% DU JEU, JOUEUR MOYEN) ===');
console.log(`  XP requis Lv.100: ${getTotalXpForLevel(MAX_ACCOUNT_LEVEL).toLocaleString()}`);

// Compute exact total Polygon cost of Merits & Weapon Tree
let meritPolygonCost = 0;
// 50 normal + 10 powerful (each 6 normal) + 5 ultimate (each 2 powerful = 12 normal)
const totalNormalOrbsNeeded =
  MERIT_MAX_CAPS.normal +
  MERIT_MAX_CAPS.powerful * MERIT_POWERFUL_COST +
  MERIT_MAX_CAPS.ultimate * MERIT_ULTIMATE_COST * MERIT_POWERFUL_COST;
meritPolygonCost = totalNormalOrbsNeeded * MERIT_KILLS_COST;

let treeVarUltCost = 0;
let treeMasteryCost = 0;
const tmpTree = createDefaultWeaponTreeStore();
for (const w of WEAPON_ORDER) {
  const def = WEAPON_DEFS[w];
  for (const v of def.variants ?? []) {
    treeVarUltCost += getVariantCost(w, v.id);
  }
  for (const u of def.ultimates) {
    treeVarUltCost += getUltimateCost(w, u.id);
  }
  for (let r = 0; r < MAX_WEAPON_MASTERY_RANK; r++) {
    treeMasteryCost += getWeaponMasteryRankCost(w, r);
  }
}

console.log(`  Polygones pour 100% Merits (65 orbes): ${meritPolygonCost.toLocaleString()}`);
console.log(`  Polygones pour Variantes + Ultimes:   ${treeVarUltCost.toLocaleString()}`);
console.log(`  Polygones pour Maitrise Rang 10 x19:  ${treeMasteryCost.toLocaleString()}`);
console.log(
  `  TOTAL POLYGONES 100%:                 ${(meritPolygonCost + treeVarUltCost + treeMasteryCost).toLocaleString()}`
);

function spendSmartBetweenRuns(
  merits: MeritStore,
  tree: WeaponTreeStore,
  accountLevel: number
): { merits: MeritStore; tree: WeaponTreeStore } {
  let m = merits;
  let t = tree;

  // Socket any reserve orbs into highest priority unlocked merit stars
  const prioritySkills = [
    'might',
    'haste',
    'vitality',
    'siphon',
    'amplitude',
    'velocity',
    'pact_swarm',
    'pact_ascension',
    'compression',
    'pact_void',
  ] as const;

  const trySocketReserve = () => {
    for (const tier of ['ultimate', 'powerful', 'normal'] as const) {
      while (m.reserve[tier] > 0) {
        let placed = false;
        for (const sId of prioritySkills) {
          if (!isConstellationSkillUnlocked(sId, accountLevel)) continue;
          if (m.sockets[sId].length < MERIT_SKILLS[sId].maxSlots) {
            m = socketMeritOrb(m, sId, tier);
            placed = true;
            break;
          }
        }
        if (!placed) break;
      }
    }
  };

  // Spend loop: interleave Merits, Tree Branches, and Mastery Ranks naturally
  let guard = 0;
  while (guard++ < 400) {
    let didSomething = false;
    const totals = getTotalMeritCounts(m);

    // 1. Forge normal merits early when unlocked slots are available
    const unlockedCap = MERIT_SKILL_ORDER.reduce(
      (acc, id) => acc + (isConstellationSkillUnlocked(id, accountLevel) ? MERIT_SKILLS[id].maxSlots : 0),
      0
    );
    const totalUsedOrbs = totals.normal + totals.powerful + totals.ultimate;
    if (
      totalUsedOrbs < unlockedCap &&
      totals.normal < MERIT_MAX_CAPS.normal &&
      m.killBank >= MERIT_KILLS_COST
    ) {
      m = forgeNormalMerit(m);
      trySocketReserve();
      didSomething = true;
      continue;
    }

    // 2. Unlock cheapest affordable Variant or Ultimate
    let bestBranchBuy: { kind: 'var' | 'ult'; w: WeaponId; id: string; cost: number } | null = null;
    for (const w of WEAPON_ORDER) {
      for (const v of WEAPON_DEFS[w].variants ?? []) {
        if (!isVariantUnlocked(t, v.id)) {
          const cost = getVariantCost(w, v.id);
          if (m.killBank >= cost && (!bestBranchBuy || cost < bestBranchBuy.cost)) {
            bestBranchBuy = { kind: 'var', w, id: v.id, cost };
          }
        }
      }
      for (const u of WEAPON_DEFS[w].ultimates) {
        if (!isUltimateUnlocked(t, w, u.id) && hasUltimatePrerequisiteMet(t, w, u.id)) {
          const cost = getUltimateCost(w, u.id);
          if (m.killBank >= cost && (!bestBranchBuy || cost < bestBranchBuy.cost)) {
            bestBranchBuy = { kind: 'ult', w, id: u.id, cost };
          }
        }
      }
    }
    if (bestBranchBuy) {
      const res =
        bestBranchBuy.kind === 'var'
          ? purchaseWeaponVariant(t, m, bestBranchBuy.w, bestBranchBuy.id as never)
          : purchaseWeaponUltimate(t, m, bestBranchBuy.w, bestBranchBuy.id as never);
      if (res.bought) {
        t = res.tree;
        m = res.meritStore;
        didSomething = true;
        continue;
      }
    }

    // 3. Upgrade cheapest Mastery Rank
    let bestMastery: { w: WeaponId; cost: number } | null = null;
    for (const w of WEAPON_ORDER) {
      const rank = t.weaponRanks[w] ?? 0;
      if (rank < MAX_WEAPON_MASTERY_RANK) {
        const cost = getWeaponMasteryRankCost(w, rank);
        if (m.killBank >= cost && (!bestMastery || cost < bestMastery.cost)) {
          bestMastery = { w, cost };
        }
      }
    }
    if (bestMastery) {
      const res = purchaseWeaponMasteryRank(t, m, bestMastery.w);
      if (res.bought) {
        t = res.tree;
        m = res.meritStore;
        didSomething = true;
        continue;
      }
    }

    // 4. Forge remaining Normal/Powerful/Ultimate Merits for 100% completion
    if (totals.normal < MERIT_MAX_CAPS.normal && m.killBank >= MERIT_KILLS_COST) {
      m = forgeNormalMerit(m);
      trySocketReserve();
      didSomething = true;
      continue;
    }
    if (m.reserve.normal >= MERIT_POWERFUL_COST && totals.powerful < MERIT_MAX_CAPS.powerful) {
      m = forgePowerfulMerit(m);
      trySocketReserve();
      didSomething = true;
      continue;
    }
    if (m.reserve.powerful >= MERIT_ULTIMATE_COST && totals.ultimate < MERIT_MAX_CAPS.ultimate) {
      m = forgeUltimateMerit(m);
      trySocketReserve();
      didSomething = true;
      continue;
    }

    if (!didSomething) break;
  }

  return { merits: m, tree: t };
}

// Simulate up to 25 sequential runs and extrapolate total hours to 100%
let prog: PlayerProgressionStore = createDefaultProgressionStore();
let merits = createDefaultMeritStore();
let tree = createDefaultWeaponTreeStore();

let totalPlaySec = 0;
let totalKills = 0;
let runIdx = 0;
let lv100AtSec: number | null = null;
let lv100AtRun: number | null = null;

let meritsCompletedAtSec: number | null = null;
let branchesCompletedAtSec: number | null = null;
let grandCompletedAtSec: number | null = null;

for (let i = 0; i < 25; i++) {
  runIdx = i + 1;
  // Pick highest unlocked arena & unlocked starter
  const unlockedArenas = SPAWN_ARENAS.filter((a) => prog.level >= a.unlockLevel);
  const arena = unlockedArenas[Math.min(unlockedArenas.length - 1, Math.floor(i / 5))] ?? SPAWN_ARENAS[0];
  const unlockedStarters = FIVE_STARTER_WEAPONS.filter((w) => isStarterWeaponUnlocked(w, prog.level));
  const starter = unlockedStarters[i % unlockedStarters.length] ?? 'lance';
  const profile: BotProfile = i < 2 ? 'casual' : 'average';

  const res = simulateRun({
    startingWeapon: starter,
    dimensionWord: `CAREER_${i + 1}`,
    arenaId: arena.id,
    profile,
    maxDurationSec: 900,
    weaponTree: tree,
    merits,
    accountLevel: prog.level,
    seedOffset: i,
  });

  totalPlaySec += res.elapsedSec;
  totalKills += res.kills;
  merits = addKillsToMeritBank(merits, res.kills);
  const xpOut = awardRunXp(prog, {
    kills: res.kills,
    elapsedSec: res.elapsedSec,
    bossesDefeated: res.bossesDefeated,
    inRunLevel: res.inRunLevel,
    difficultyStars: arena.difficultyMult,
  });
  prog = xpOut.nextStore;
  const spent = spendSmartBetweenRuns(merits, tree, prog.level);
  merits = spent.merits;
  tree = spent.tree;

  if (lv100AtSec === null && prog.level >= MAX_ACCOUNT_LEVEL) {
    lv100AtSec = totalPlaySec;
    lv100AtRun = runIdx;
  }

  const summary = getWeaponTreeSummary(tree);
  const totals = getTotalMeritCounts(merits);
  if (
    meritsCompletedAtSec === null &&
    totals.normal >= MERIT_MAX_CAPS.normal &&
    totals.powerful >= MERIT_MAX_CAPS.powerful &&
    totals.ultimate >= MERIT_MAX_CAPS.ultimate
  ) {
    meritsCompletedAtSec = totalPlaySec;
  }
  if (branchesCompletedAtSec === null && summary.unlockCompletionPct >= 100) {
    branchesCompletedAtSec = totalPlaySec;
  }
  if (grandCompletedAtSec === null && summary.grandCompletionPct >= 100) {
    grandCompletedAtSec = totalPlaySec;
  }

  if (i < 7 || i % 4 === 3 || i === 24 || summary.grandCompletionPct >= 100) {
    console.log(
      `  Run #${String(runIdx).padStart(2)} [${arena.id.slice(0, 8).padEnd(8)} | ${profile.padEnd(7)}] ` +
        `Temps: ${fmtTime(res.elapsedSec).padEnd(6)} | Kills: ${String(res.kills).padStart(5)} (${Math.round(res.killsPerMin)}/min) | ` +
        `Compte Lv.${String(xpOut.breakdown.oldLevel).padStart(2)}->${String(prog.level).padStart(3)} | ` +
        `Arbre: ${String(summary.grandCompletionPct).padStart(3)}% | Total: ${fmtTime(totalPlaySec)}`
    );
  }
  if (summary.grandCompletionPct >= 100 && prog.level >= MAX_ACCOUNT_LEVEL) {
    break;
  }
}

const avgKillsPerSec = totalKills / Math.max(1, totalPlaySec);
const avgKillsPerHour = avgKillsPerSec * 3600;
const avgXpPerHour = (prog.totalXp / Math.max(1, totalPlaySec)) * 3600;

const totalPolygonAll = meritPolygonCost + treeVarUltCost + treeMasteryCost;
const estHoursMerits = meritsCompletedAtSec
  ? meritsCompletedAtSec / 3600
  : meritPolygonCost / Math.max(1, avgKillsPerHour);
const estHoursBranches = branchesCompletedAtSec
  ? branchesCompletedAtSec / 3600
  : treeVarUltCost / Math.max(1, avgKillsPerHour);
const estHoursLv100 = lv100AtSec
  ? lv100AtSec / 3600
  : getTotalXpForLevel(MAX_ACCOUNT_LEVEL) / Math.max(1, avgXpPerHour);
const estHoursFull100 = grandCompletedAtSec
  ? grandCompletedAtSec / 3600
  : totalPolygonAll / Math.max(1, avgKillsPerHour);

console.log('\n=== PROJECTION TEMPS DE JEU (RYTHME OBSERVE & VALIDE) ===');
console.log(`  Moyenne observee sur ${runIdx} parties: ${Math.round(avgKillsPerSec * 60)} kills/min (${Math.round(avgKillsPerHour).toLocaleString()} kills/h | ${Math.round(avgXpPerHour).toLocaleString()} XP/h)`);
console.log(`  Niveau 100 atteint: ${lv100AtRun ? `Run #${lv100AtRun} (${(lv100AtSec! / 3600).toFixed(2)} h)` : `Estime a ${estHoursLv100.toFixed(2)} h (actuel Lv.${prog.level})`}`);
console.log(`  100% Merits Constellation (65 orbes):  ${estHoursMerits.toFixed(2)} heures (${meritPolygonCost.toLocaleString()} Polygones)`);
console.log(`  100% Variantes & Ultimes (toutes armes): ${estHoursBranches.toFixed(2)} heures (${treeVarUltCost.toLocaleString()} Polygones)`);
console.log(`  100% GRAND COMPLET (Maitrise Rang 10 x19): ${estHoursFull100.toFixed(2)} heures (${totalPolygonAll.toLocaleString()} Polygones)`);
