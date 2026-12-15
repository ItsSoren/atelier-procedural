import {
  estimateDailyFirebaseQuota,
  SPARK_ENTERPRISE_LIMITS,
} from '../src/game/firebaseQuota';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

console.log('=== Firebase Quota & Telemetry Estimator Audit ===\n');

const testCases = [
  { dau: 10, label: 'Early Pilot' },
  { dau: 50, label: 'Typical Active Base' },
  { dau: 150, label: 'Viral Surge' },
  { dau: 500, label: 'High Concurrency Stress' },
];

for (const tc of testCases) {
  const opt = estimateDailyFirebaseQuota({
    dailyActiveUsers: tc.dau,
    avgRunsPerUser: 4,
    coopShare: 0.35,
    avgCoopLobbyMin: 3.0,
    avgPartySize: 3,
    useLegacyPolling: false,
  });

  const legacy = estimateDailyFirebaseQuota({
    dailyActiveUsers: tc.dau,
    avgRunsPerUser: 4,
    coopShare: 0.35,
    avgCoopLobbyMin: 3.0,
    avgPartySize: 3,
    useLegacyPolling: true,
  });

  const savedReadsPct = Math.round((1 - opt.dailyReads / legacy.dailyReads) * 100);

  console.log(`--- [${tc.label}] ${tc.dau} DAU ---`);
  console.log(`Optimized Daily Reads:   ${opt.dailyReads.toLocaleString('fr-FR')} (${opt.readPct}% of Spark 50k limit)`);
  console.log(`Legacy Polling Reads:    ${legacy.dailyReads.toLocaleString('fr-FR')} (${legacy.readPct}% of Spark 50k limit)`);
  console.log(`Reads Reduction:         ${savedReadsPct}% fewer Firestore reads!`);
  console.log(`Optimized Daily Writes:  ${opt.dailyWrites.toLocaleString('fr-FR')} (${opt.writePct}% of Spark 40k limit)`);
  console.log(`Safe Max Free-Tier DAU:  ${opt.maxSafeDau} DAU\n`);

  // Assertions
  assert(savedReadsPct >= 80, `Expected at least 80% read reduction, got ${savedReadsPct}%`);
  if (tc.dau <= 50) {
    assert(opt.readPct < 15, `Expected < 15% quota usage for ${tc.dau} DAU, got ${opt.readPct}%`);
    assert(opt.writePct < 15, `Expected < 15% write usage for ${tc.dau} DAU, got ${opt.writePct}%`);
  }
}

console.log('Spark Enterprise Limits Verified:');
console.log(`- Daily Read Units: ${SPARK_ENTERPRISE_LIMITS.dailyReadUnits.toLocaleString('fr-FR')}`);
console.log(`- Daily Write Units: ${SPARK_ENTERPRISE_LIMITS.dailyWriteUnits.toLocaleString('fr-FR')}`);
console.log('\n✔ All Firebase Quota estimation tests passed successfully!');
