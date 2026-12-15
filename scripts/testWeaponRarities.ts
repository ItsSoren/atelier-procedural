import { WEAPON_DEFS, WEAPON_ORDER } from '../src/game/catalog';
import { MonolithEngine } from '../src/game/monolithEngine';
import { buildRunConfig } from '../src/game/catalog';
import { createDefaultMeritStore, computeMeritBonuses } from '../src/game/merits';
import type { WeaponId } from '../src/game/types';

console.log('================================================================');
console.log('TEST 1: ANALYSE DES CHANCES DE TIRAGE (DROP RATES) ACTUELLES');
console.log('================================================================');

// Test current roll distribution over 5,000 level-up rolls
const rollCounts: Record<WeaponId, number> = {} as Record<WeaponId, number>;
for (const id of WEAPON_ORDER) rollCounts[id] = 0;

let totalWeaponRolls = 0;
const trials = 2000;

for (let t = 0; t < trials; t++) {
  const cfg = buildRunConfig(`TEST_ROLL_${t}`, 'lance', 'swarm');
  const engine = new MonolithEngine(cfg);
  // Level up and roll choices
  engine.level = 2;
  const choices = engine.rollChoices();
  for (const c of choices) {
    if (c.category === 'weapon') {
      const wId = c.id as WeaponId;
      rollCounts[wId] = (rollCounts[wId] ?? 0) + 1;
      totalWeaponRolls++;
    }
  }
}

const rarityRollTotals: Record<string, { count: number; weapons: number }> = {
  common: { count: 0, weapons: 0 },
  rare: { count: 0, weapons: 0 },
  epic: { count: 0, weapons: 0 },
};

for (const id of WEAPON_ORDER) {
  const r = WEAPON_DEFS[id].rarity ?? 'common';
  rarityRollTotals[r].count += rollCounts[id];
  rarityRollTotals[r].weapons++;
}

console.log('\n--- Fréquence moyenne de tirage par rareté (Actuelle) ---');
for (const [r, data] of Object.entries(rarityRollTotals)) {
  const avgPerWeapon = data.count / Math.max(1, data.weapons);
  const pct = ((data.count / totalWeaponRolls) * 100).toFixed(1);
  console.log(
    `  ${r.toUpperCase().padEnd(8)}: Total = ${data.count} (${pct}%) | Moyenne par arme = ${avgPerWeapon.toFixed(1)} tirages`
  );
}

console.log('\n--- Détail par arme (Tirages sur 2000 passages au niveau 2) ---');
for (const id of WEAPON_ORDER) {
  const r = WEAPON_DEFS[id].rarity ?? 'common';
  const cnt = rollCounts[id];
  const pct = ((cnt / totalWeaponRolls) * 100).toFixed(2);
  console.log(`  ${id.padEnd(18)} [${r.padEnd(6)}]: ${cnt.toString().padStart(4)} fois (${pct}%)`);
}

console.log('\n================================================================');
console.log('TEST 2: ANALYSE AVEC CHANCE DU JOUEUR (+25% LUCK / PROGRESSION)');
console.log('================================================================');

const rollCountsLuck: Record<WeaponId, number> = {} as Record<WeaponId, number>;
for (const id of WEAPON_ORDER) rollCountsLuck[id] = 0;
let totalRollsLuck = 0;

for (let t = 0; t < trials; t++) {
  const cfg = buildRunConfig(`TEST_ROLL_LUCK_${t}`, 'lance', 'swarm', {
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
    eliteChanceBonus: 0.25, // Luck bonus
    extraRerolls: 2,
    enemyHpMult: 1,
    enemySpeedMult: 1,
  });
  const engine = new MonolithEngine(cfg);
  engine.level = 16;
  const choices = engine.rollChoices();
  for (const c of choices) {
    if (c.category === 'weapon') {
      const wId = c.id as WeaponId;
      rollCountsLuck[wId] = (rollCountsLuck[wId] ?? 0) + 1;
      totalRollsLuck++;
    }
  }
}

const rarityLuckTotals: Record<string, { count: number; weapons: number }> = {
  common: { count: 0, weapons: 0 },
  rare: { count: 0, weapons: 0 },
  epic: { count: 0, weapons: 0 },
};

for (const id of WEAPON_ORDER) {
  const r = WEAPON_DEFS[id].rarity ?? 'common';
  rarityLuckTotals[r].count += rollCountsLuck[id];
  rarityLuckTotals[r].weapons++;
}

console.log('\n--- Fréquence moyenne de tirage par rareté (Avec Chance) ---');
for (const [r, data] of Object.entries(rarityLuckTotals)) {
  const avgPerWeapon = data.count / Math.max(1, data.weapons);
  const pct = ((data.count / totalRollsLuck) * 100).toFixed(1);
  console.log(
    `  ${r.toUpperCase().padEnd(8)}: Total = ${data.count} (${pct}%) | Moyenne par arme = ${avgPerWeapon.toFixed(1)} tirages`
  );
}


