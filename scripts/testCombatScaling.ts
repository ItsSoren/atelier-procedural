import { WEAPON_DEFS, WEAPON_ORDER, buildRunConfig } from '../src/game/catalog';
import { MonolithEngine } from '../src/game/monolithEngine';
import type { UpgradeChoice, WeaponId } from '../src/game/types';

interface TestResult {
  id: WeaponId;
  rarity: 'common' | 'rare' | 'epic';
  maxRank: number;
  elapsedSec: number;
  survived: boolean;
  kills: number;
  killsPerMin: number;
  bosses: number;
  finalRank: number;
  awakened: boolean;
}

function runWeaponTest(wId: WeaponId): TestResult {
  const def = WEAPON_DEFS[wId];
  const cfg = buildRunConfig(`TEST_${wId}_SCALING`, wId, 'swarm');
  const engine = new MonolithEngine(cfg);
  const maxSec = 300; // 5 minute test
  const dt = 0.05;
  const maxSteps = Math.ceil(maxSec / dt);

  engine.startPointer(0, 0);
  let steerTimer = 0;
  let steerAngle = 0;

  for (let s = 0; s < maxSteps; s++) {
    steerTimer -= dt;
    if (steerTimer <= 0) {
      steerTimer = 0.2;
      steerAngle += 0.35;
      const px = engine.playerX;
      const pz = engine.playerZ;
      // Kite away from enemies
      let awayX = 0;
      let awayZ = 0;
      let nearCount = 0;
      for (let i = 0; i < Math.min(engine.enemies.length, 25); i++) {
        const e = engine.enemies[i];
        const dx = e.x - px;
        const dz = e.z - pz;
        const dSq = dx * dx + dz * dz;
        if (dSq < 16 * 16 && dSq > 0.1) {
          const d = Math.sqrt(dSq);
          awayX -= (dx / d) * (18 / (d + 2));
          awayZ -= (dz / d) * (18 / (d + 2));
          nearCount++;
        }
      }
      let moveX = Math.cos(steerAngle) * 0.4;
      let moveZ = Math.sin(steerAngle) * 0.4;
      if (nearCount > 0) {
        moveX += awayX;
        moveZ += awayZ;
      }
      const len = Math.hypot(moveX, moveZ) || 1;
      const ix = moveX - moveZ;
      const iy = (moveX + moveZ) / 1.26;
      const pLen = Math.hypot(ix, iy) || 1;
      engine.pointerCurX = (ix / pLen) * 45;
      engine.pointerCurY = (iy / pLen) * 45;
    }

    const res = engine.step(dt, 16 / 9);
    if (res.leveledUp) {
      const choices = engine.rollChoices();
      // Prioritize upgrading our test weapon, otherwise take defensive/offensive passives
      const weaponChoice = choices.find((c) => c.category === 'weapon' && c.id === wId);
      if (weaponChoice) {
        engine.applyUpgrade(weaponChoice);
      } else {
        const passChoice = choices.find((c) => c.category === 'passive');
        if (passChoice) engine.applyUpgrade(passChoice);
        else if (choices.length > 0) engine.applyUpgrade(choices[0]);
      }
      // Auto-pick variant or ultimate if pending
      if (engine.pendingEvolution) {
        const p = engine.pendingEvolution;
        if (p.tier === 'variant') {
          const v = def.variants?.[0]?.id;
          if (v) engine.selectWeaponVariant(wId, v);
          else engine.skipWeaponVariant(wId);
        } else {
          const u = def.ultimates?.[0]?.id;
          if (u) engine.selectUltimateVariant(wId, u);
        }
      }
    }
    if (res.gameOver || engine.elapsedSec >= maxSec) break;
  }

  const finalRank = engine.weaponRanks[wId] ?? 1;
  const isAwakened = finalRank >= def.maxRank;
  const elapsed = engine.elapsedSec;
  const kpm = elapsed > 1 ? (engine.kills / elapsed) * 60 : 0;

  return {
    id: wId,
    rarity: def.rarity as 'common' | 'rare' | 'epic',
    maxRank: def.maxRank,
    elapsedSec: elapsed,
    survived: elapsed >= maxSec,
    kills: engine.kills,
    killsPerMin: Math.round(kpm),
    bosses: engine.bossesDefeated,
    finalRank,
    awakened: isAwakened,
  };
}

console.log('================================================================');
console.log('SIMULATION DE COMBAT POUR LES 19 ARMES (ISOLATION 5 MINUTES)');
console.log('================================================================');

const results: TestResult[] = [];
for (const id of WEAPON_ORDER) {
  const r = runWeaponTest(id);
  results.push(r);
  const m = Math.floor(r.elapsedSec / 60);
  const s = Math.round(r.elapsedSec % 60);
  const timeStr = `${m}m${String(s).padStart(2, '0')}s`;
  console.log(
    `  ${r.id.padEnd(18)} [${r.rarity.padEnd(6)}] | Survie: ${timeStr.padEnd(7)} | Kills: ${r.kills.toString().padStart(5)} (${r.killsPerMin.toString().padStart(4)}/min) | Rang: Lv.${r.finalRank}/${r.maxRank}${r.awakened ? ' (Éveillé)' : ''} | Boss: ${r.bosses}`
  );
}

console.log('\n================================================================');
console.log('SYNTHESE DE PUISSANCE PAR RARETE');
console.log('================================================================');

console.log('\n================================================================');
console.log('BENCHMARK 2: PUISSANCE AU RANG MAXIMUM (ULTIME EVEILLE)');
console.log('================================================================');

interface UltTestResult {
  id: WeaponId;
  rarity: 'common' | 'rare' | 'epic';
  maxRank: number;
  kills: number;
  kpm: number;
  survivedTime: number;
  bosses: number;
}

function runAwakenedWeaponTest(wId: WeaponId): UltTestResult {
  const def = WEAPON_DEFS[wId];
  const cfg = buildRunConfig(`TEST_${wId}_MAX`, wId, 'chaos');
  const engine = new MonolithEngine(cfg);
  // Max out weapon
  engine.weaponRanks[wId] = def.maxRank;
  if (def.variants && def.variants.length > 0) {
    engine.weaponVariants[wId] = def.variants[0].id;
  }
  if (def.ultimates && def.ultimates.length > 0) {
    engine.weaponUltimates[wId] = def.ultimates[0].id;
  }
  // Basic passives
  engine.passiveRanks.passive_damage = 3;
  engine.passiveRanks.passive_reload = 2;
  engine.passiveRanks.passive_area = 2;

  const maxSec = 180; // 3 min high-intensity swarm
  const dt = 0.05;
  const maxSteps = Math.ceil(maxSec / dt);

  engine.startPointer(0, 0);
  let steerTimer = 0;
  let steerAngle = 0;

  for (let s = 0; s < maxSteps; s++) {
    steerTimer -= dt;
    if (steerTimer <= 0) {
      steerTimer = 0.15;
      steerAngle += 0.4;
      const px = engine.playerX;
      const pz = engine.playerZ;
      let awayX = 0;
      let awayZ = 0;
      let nearCount = 0;
      for (let i = 0; i < Math.min(engine.enemies.length, 30); i++) {
        const e = engine.enemies[i];
        const dx = e.x - px;
        const dz = e.z - pz;
        const dSq = dx * dx + dz * dz;
        if (dSq < 18 * 18 && dSq > 0.1) {
          const d = Math.sqrt(dSq);
          awayX -= (dx / d) * (20 / (d + 2));
          awayZ -= (dz / d) * (20 / (d + 2));
          nearCount++;
        }
      }
      let moveX = Math.cos(steerAngle) * 0.45;
      let moveZ = Math.sin(steerAngle) * 0.45;
      if (nearCount > 0) {
        moveX += awayX;
        moveZ += awayZ;
      }
      const len = Math.hypot(moveX, moveZ) || 1;
      const ix = moveX - moveZ;
      const iy = (moveX + moveZ) / 1.26;
      const pLen = Math.hypot(ix, iy) || 1;
      engine.pointerCurX = (ix / pLen) * 45;
      engine.pointerCurY = (iy / pLen) * 45;
    }

    const res = engine.step(dt, 16 / 9);
    if (res.leveledUp) {
      const choices = engine.rollChoices();
      if (choices.length > 0) engine.applyUpgrade(choices[0]);
    }
    if (res.gameOver || engine.elapsedSec >= maxSec) break;
  }

  const elapsed = engine.elapsedSec;
  return {
    id: wId,
    rarity: def.rarity as 'common' | 'rare' | 'epic',
    maxRank: def.maxRank,
    kills: engine.kills,
    kpm: Math.round(elapsed > 1 ? (engine.kills / elapsed) * 60 : 0),
    survivedTime: elapsed,
    bosses: engine.bossesDefeated,
  };
}

const ultResults: UltTestResult[] = [];
for (const id of WEAPON_ORDER) {
  const r = runAwakenedWeaponTest(id);
  ultResults.push(r);
  const m = Math.floor(r.survivedTime / 60);
  const s = Math.round(r.survivedTime % 60);
  console.log(
    `  ${r.id.padEnd(18)} [${r.rarity.padEnd(6)}] (Lv.${r.maxRank}) | Survie: ${m}m${String(s).padStart(2, '0')}s | Kills: ${r.kills.toString().padStart(5)} (${r.kpm.toString().padStart(4)}/min) | Boss: ${r.bosses}`
  );
}

console.log('\n================================================================');
console.log('SYNTHESE PUISSANCE ULTIME PAR RARETE');
console.log('================================================================');

for (const tier of ['common', 'rare', 'epic'] as const) {
  const items = ultResults.filter((r) => r.rarity === tier);
  const avgKills = Math.round(items.reduce((acc, i) => acc + i.kills, 0) / items.length);
  const avgKpm = Math.round(items.reduce((acc, i) => acc + i.kpm, 0) / items.length);
  const avgSurv = items.reduce((acc, i) => acc + i.survivedTime, 0) / items.length;
  const avgBosses = (items.reduce((acc, i) => acc + i.bosses, 0) / items.length).toFixed(1);
  const m = Math.floor(avgSurv / 60);
  const s = Math.round(avgSurv % 60);
  console.log(
    `  ${tier.toUpperCase().padEnd(8)}: Kills Moy = ${avgKills} (${avgKpm}/min) | Survie Moy = ${m}m${String(s).padStart(2, '0')}s | Boss Moy = ${avgBosses}`
  );
}
