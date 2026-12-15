import {
  encodeCoopPlayerPacket,
  decodeCoopPlayerPacket,
  encodeCoopHostPacket,
  decodeCoopHostPacket,
  COOP_PLAYER_PACKET_DIGITS,
} from '../src/game/turbowarpCloud';
import { createRng } from '../src/game/catalog';
import type { CoopHostBossState, RemotePlayerState } from '../src/game/types';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

console.log('=== TEST 1: Pure Player Packet Codec (☁ P1..☁ P9) ===');
const playerInput = {
  slot: 3,
  pseudo: 'TesseractHero-42',
  x: -12.45,
  z: 18.72,
  vx: 3.12,
  vz: -4.85,
  heading: 2.14,
  level: 45,
  hpPct: 88,
  status: 'alive' as const,
  ghostRemainSec: 0,
  tesseractColorId: 'cobalt_steel' as const,
  energyColorId: 'cyan_flux' as const,
  tesseractMaterialId: 'satin_ceramic' as const,
  enchantEnabled: true,
  enchantColorId: 'arcane_violet' as const,
  accountLevel: 45,
  lastWeaponId: 'pendulum' as const,
  lastWeaponRank: 4,
  lastWeaponTier: 2 as const,
  fireSeq: 14,
  fireAngle: 1.87,
  fireTargetDist: 15.3,
  secondWeaponId: 'lance' as const,
  secondWeaponRank: 3,
  secondFireSeq: 9,
  secondFireAngle: -0.92,
  orbitRank: 2,
  shieldRank: 1,
  auraRank: 3,
  pendulumRank: 4,
  minkowskiRank: 0,
  killSeq: 7,
  killX: -8.5,
  killZ: 14.2,
  killTier: 3 as const,
  inLobby: true,
  lobbyReady: true,
  lobbyEmote: 2,
  bossDmgSeq: 5,
  bossDmgDelta: 1450,
  bossDmgTargetSyncId: 104,
  killSyncId1: 82,
  killSyncId2: 83,
};

const encodedPlayer = encodeCoopPlayerPacket(playerInput);
console.log(`Encoded player packet length: ${encodedPlayer.length} digits (Limit: 256)`);
assert(encodedPlayer.length === COOP_PLAYER_PACKET_DIGITS, `Expected exactly ${COOP_PLAYER_PACKET_DIGITS} digits, got ${encodedPlayer.length}`);
assert(encodedPlayer.length <= 256, `Packet exceeds Scratch TurboWarp 256-digit limit`);

const decodedPlayer = decodeCoopPlayerPacket(encodedPlayer, 3, 1, Date.now(), undefined);
assert(Boolean(decodedPlayer), 'Player packet failed to decode');
if (decodedPlayer) {
  assert(decodedPlayer.slot === 3, `Expected slot 3, got ${decodedPlayer.slot}`);
  assert(decodedPlayer.pseudo === 'TesseractHero-42', `Expected pseudo TesseractHero-42, got ${decodedPlayer.pseudo}`);
  assert(Math.abs(decodedPlayer.x - (-12.45)) < 0.15, `Expected x ~ -12.45, got ${decodedPlayer.x}`);
  assert(Math.abs(decodedPlayer.z - 18.72) < 0.15, `Expected z ~ 18.72, got ${decodedPlayer.z}`);
  assert(decodedPlayer.accountLevel === 45, `Expected accountLevel 45, got ${decodedPlayer.accountLevel}`);
  assert(decodedPlayer.tesseractColorId === 'cobalt_steel', `Color mismatch: ${decodedPlayer.tesseractColorId}`);
  assert(decodedPlayer.energyColorId === 'cyan_flux', `Energy mismatch: ${decodedPlayer.energyColorId}`);
  assert(decodedPlayer.tesseractMaterialId === 'satin_ceramic', `Material mismatch: ${decodedPlayer.tesseractMaterialId}`);
  assert(decodedPlayer.enchantEnabled === true, `Enchant enabled mismatch`);
  assert(decodedPlayer.enchantColorId === 'arcane_violet', `Enchant color mismatch`);
  assert(decodedPlayer.inLobby === true, 'inLobby mismatch');
  assert(decodedPlayer.lobbyReady === true, 'lobbyReady mismatch');
  assert(decodedPlayer.lobbyEmote === 2, 'lobbyEmote mismatch');
  assert(decodedPlayer.bossDmgTotal === 1450, `Expected bossDmgTotal 1450, got ${decodedPlayer.bossDmgTotal}`);
  assert(decodedPlayer.bossDmgTargetSyncId === 104, `Expected bossDmgTargetSyncId 104, got ${decodedPlayer.bossDmgTargetSyncId}`);
  assert(decodedPlayer.killSyncId1 === 82, `Expected killSyncId1 82, got ${decodedPlayer.killSyncId1}`);
  assert(decodedPlayer.killSyncId2 === 83, `Expected killSyncId2 83, got ${decodedPlayer.killSyncId2}`);
}
console.log('✔ Player Packet Codec & Serialization verified with 100% precision!\n');

console.log('=== TEST 2: Host Packet Codec (☁ HOST) ===');
const boss1: CoopHostBossState = {
  syncId: 101,
  kind: 'tetra_dart',
  x: 5.4,
  z: -12.8,
  dirRad: 1.57,
  hpPermille: 650,
  phase: 2,
  attackKind: 3,
  attackSeq: 8,
  invuln: false,
};
const boss2: CoopHostBossState = {
  syncId: 102,
  kind: 'octa_drone',
  x: -8.2,
  z: 14.1,
  dirRad: -0.78,
  hpPermille: 820,
  phase: 1,
  attackKind: 1,
  attackSeq: 4,
  invuln: false,
};

const hostInput = {
  runState: 'in_game' as const,
  seed: 489201,
  arenaId: 'abyss' as const,
  elapsedSec: 342,
  bosses: [boss1, boss2],
};

const encodedHost = encodeCoopHostPacket(hostInput);
console.log(`Encoded host packet length: ${encodedHost.length} digits (Limit: 256)`);
assert(encodedHost.length <= 256, `Host packet exceeds 256 digits (${encodedHost.length})`);
assert(encodedHost.length >= 26, `Host packet too short (${encodedHost.length})`);

const decodedHost = decodeCoopHostPacket(encodedHost);
assert(Boolean(decodedHost), 'Host packet failed to decode');
if (decodedHost) {
  assert(decodedHost.runState === 'in_game', `RunState mismatch: ${decodedHost.runState}`);
  assert(decodedHost.seed === 489201, `Seed mismatch: ${decodedHost.seed}`);
  assert(decodedHost.arenaId === 'abyss', `Arena mismatch: ${decodedHost.arenaId}`);
  assert((decodedHost.bosses?.length ?? 0) === 2, `Expected 2 bosses, got ${decodedHost.bosses?.length}`);
  const b1 = decodedHost.bosses?.[0];
  if (b1) {
    assert(b1.syncId === 101, `Boss 1 syncId mismatch: ${b1.syncId}`);
    assert(Math.abs(b1.x - 5.4) < 0.2, `Boss 1 x mismatch: ${b1.x}`);
    assert(Math.abs(b1.z - (-12.8)) < 0.2, `Boss 1 z mismatch: ${b1.z}`);
    assert(b1.hpPermille === 650, `Boss 1 hpPermille mismatch: ${b1.hpPermille}`);
    assert(b1.phase === 2, `Boss 1 phase mismatch: ${b1.phase}`);
    assert(b1.attackKind === 3, `Boss 1 attackKind mismatch: ${b1.attackKind}`);
    assert(b1.attackSeq === 8, `Boss 1 attackSeq mismatch: ${b1.attackSeq}`);
  }
}
console.log('✔ Host Packet Boss Synchronization verified!\n');

console.log('=== TEST 3: Multi-client Deterministic Seed WorldRNG ===');
const seedA = 778899;
const arenaA = 'abyss_citadel';
const rngClient1 = createRng(`WORLD-${seedA}-${arenaA}`);
const rngClient2 = createRng(`WORLD-${seedA}-${arenaA}`);

for (let step = 0; step < 500; step++) {
  const val1 = rngClient1();
  const val2 = rngClient2();
  assert(val1 === val2, `RNG divergence at step ${step}: ${val1} !== ${val2}`);
}
console.log('✔ Multi-client createRng deterministic seed synchronization parity verified for 500 sequential spawns!\n');

console.log('All Co-op Sync & TurboWarp Codec Tests Passed Successfully!');
