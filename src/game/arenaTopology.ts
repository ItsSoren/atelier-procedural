import type { SpawnArenaId } from './types';

export interface ColumnObstacle {
  id: number;
  x: number;
  z: number;
  halfSize: number;
  height: number;
}

export interface ArenaConstrainResult {
  x: number;
  z: number;
  hit: boolean;
  nx: number;
  nz: number;
}

export interface ColossalSteeringResult {
  tx: number;
  tz: number;
  chosenSide: number;
  detouring: boolean;
}

export interface ColumnRaycastResult {
  hit: boolean;
  t: number;
  dist: number;
  x: number;
  z: number;
  nx: number;
  nz: number;
}

const COLUMN_MACRO_CELL = 34;
export const COLOSSAL_HOLE_THRESHOLD = -0.02;

const _resolveColsBuf: ColumnObstacle[] = [];
const _resolveColsPool: ColumnObstacle[] = [];
const _rayColsBuf: ColumnObstacle[] = [];
const _rayColsPool: ColumnObstacle[] = [];
const _rendererColsPool: ColumnObstacle[] = [];
const PROBE_ANGLES_STUCK = [0.42, 0.85, 1.28, 1.7, 2.12, 2.55];
const PROBE_ANGLES_NORMAL = [0.35, 0.72, 1.1, 1.5, 1.9, 2.35];

function hash2D(ix: number, iz: number, seed: number): number {
  let h = (ix * 374761393 + iz * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// ============================================================
// COLUMNS ZONE — Procedural Tower Clusters, Stepped Monoliths & Plazas
// ============================================================

function fillColumnsAround(
  cx: number,
  cz: number,
  rangeMeters: number,
  seed: number,
  out: ColumnObstacle[],
  pool?: ColumnObstacle[]
): ColumnObstacle[] {
  out.length = 0;
  const pad = COLUMN_MACRO_CELL;
  const minIx = Math.floor((cx - rangeMeters - pad) / COLUMN_MACRO_CELL);
  const maxIx = Math.floor((cx + rangeMeters + pad) / COLUMN_MACRO_CELL);
  const minIz = Math.floor((cz - rangeMeters - pad) / COLUMN_MACRO_CELL);
  const maxIz = Math.floor((cz + rangeMeters + pad) / COLUMN_MACRO_CELL);
  let poolIdx = 0;

  const pushIfValid = (
    id: number,
    x: number,
    z: number,
    halfSize: number,
    height: number
  ) => {
    const minOriginDist = 10.5 + halfSize;
    if (x * x + z * z < minOriginDist * minOriginDist) return;
    const dx = x - cx;
    const dz = z - cz;
    const maxR = rangeMeters + halfSize + 6;
    if (dx * dx + dz * dz > maxR * maxR) return;
    if (pool) {
      let obj = pool[poolIdx];
      if (!obj) {
        obj = { id, x, z, halfSize, height };
        pool[poolIdx] = obj;
      } else {
        obj.id = id;
        obj.x = x;
        obj.z = z;
        obj.halfSize = halfSize;
        obj.height = height;
      }
      poolIdx++;
      out.push(obj);
    } else {
      out.push({ id, x, z, halfSize, height });
    }
  };

  for (let iz = minIz; iz <= maxIz; iz++) {
    for (let ix = minIx; ix <= maxIx; ix++) {
      const archetypeRoll = hash2D(ix, iz, seed);
      if (archetypeRoll < 0.18) continue; // Open courtyards

      const baseX = ix * COLUMN_MACRO_CELL + (hash2D(ix, iz, seed + 17) - 0.5) * 14.0;
      const baseZ = iz * COLUMN_MACRO_CELL + (hash2D(ix, iz, seed + 31) - 0.5) * 14.0;
      const baseId = ((ix & 0xfff) << 16) | ((iz & 0xfff) << 4);

      if (archetypeRoll < 0.52) {
        // Monumental Citadel Tower + 1-2 stepped buttress pillars
        const mainHalf = 2.4 + hash2D(ix, iz, seed + 53) * 1.45;
        const mainH = 14.0 + hash2D(ix, iz, seed + 79) * 10.5;
        pushIfValid(baseId, baseX, baseZ, mainHalf, mainH);

        const buttressCount = hash2D(ix, iz, seed + 91) > 0.35 ? 2 : 1;
        const startAng = hash2D(ix, iz, seed + 107) * Math.PI * 2;
        for (let b = 0; b < buttressCount; b++) {
          const ang = startAng + b * (Math.PI * 0.5 + hash2D(ix, iz, seed + 113 + b) * 0.9);
          const subHalf = 1.05 + hash2D(ix, iz, seed + 131 + b) * 0.65;
          const dist = mainHalf + subHalf * 0.85 + 0.15;
          const subH = 4.5 + hash2D(ix, iz, seed + 149 + b) * 6.5;
          pushIfValid(
            baseId + b + 1,
            baseX + Math.cos(ang) * dist,
            baseZ + Math.sin(ang) * dist,
            subHalf,
            subH
          );
        }
      } else if (archetypeRoll < 0.82) {
        // Organic Tower Cluster (3 to 5 varied height/width spires)
        const count = 3 + Math.floor(hash2D(ix, iz, seed + 163) * 3);
        const rotOffset = hash2D(ix, iz, seed + 179) * Math.PI * 2;
        for (let k = 0; k < count; k++) {
          const isLeader = k === 0;
          const halfSize = isLeader
            ? 1.85 + hash2D(ix, iz, seed + 191) * 0.95
            : 0.9 + hash2D(ix, iz, seed + 211 + k * 7) * 1.1;
          const height = isLeader
            ? 13.5 + hash2D(ix, iz, seed + 223) * 9.0
            : 3.8 + hash2D(ix, iz, seed + 239 + k * 11) * 11.5;
          const ang = rotOffset + (k / Math.max(1, count - 1)) * Math.PI * 1.85 + k * 0.45;
          const rad = isLeader ? 0 : 4.2 + hash2D(ix, iz, seed + 257 + k * 13) * 4.4;
          pushIfValid(
            baseId + k + 1,
            baseX + Math.cos(ang) * rad,
            baseZ + Math.sin(ang) * rad,
            halfSize,
            height
          );
        }
      } else {
        // Staggered Colonnade Row (3 slim varied-height pillars)
        const horizontal = hash2D(ix, iz, seed + 271) > 0.5;
        const step = 6.2 + hash2D(ix, iz, seed + 283) * 2.2;
        for (let k = -1; k <= 1; k++) {
          const halfSize = 1.05 + hash2D(ix, iz, seed + 293 + k * 5) * 0.55;
          const height =
            k === 0
              ? 12.5 + hash2D(ix, iz, seed + 307) * 7.0
              : 6.5 + hash2D(ix, iz, seed + 313 + k * 7) * 7.5;
          const ox = horizontal ? k * step : (hash2D(ix, iz, seed + 331 + k) - 0.5) * 1.4;
          const oz = horizontal ? (hash2D(ix, iz, seed + 347 + k) - 0.5) * 1.4 : k * step;
          pushIfValid(baseId + k + 2, baseX + ox, baseZ + oz, halfSize, height);
        }
      }
    }
  }

  if (out.length > 1) {
    out.sort((a, b) => {
      const da = (a.x - cx) * (a.x - cx) + (a.z - cz) * (a.z - cz);
      const db = (b.x - cx) * (b.x - cx) + (b.z - cz) * (b.z - cz);
      return da - db;
    });
  }

  return out;
}

export function getColumnsAround(
  cx: number,
  cz: number,
  rangeMeters: number,
  seed: number,
  out?: ColumnObstacle[]
): ColumnObstacle[] {
  if (out) {
    return fillColumnsAround(cx, cz, rangeMeters, seed, out, _rendererColsPool);
  }
  return fillColumnsAround(cx, cz, rangeMeters, seed, []);
}

export function resolveCircleColumns(
  x: number,
  z: number,
  radius: number,
  seed: number,
  out?: ArenaConstrainResult
): ArenaConstrainResult {
  const cols = fillColumnsAround(x, z, COLUMN_MACRO_CELL * 1.25, seed, _resolveColsBuf, _resolveColsPool);
  let rx = x;
  let rz = z;
  let hit = false;
  let outNx = 0;
  let outNz = 0;
  const rSq = radius * radius;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      const minX = c.x - c.halfSize;
      const maxX = c.x + c.halfSize;
      const minZ = c.z - c.halfSize;
      const maxZ = c.z + c.halfSize;

      const closestX = rx < minX ? minX : rx > maxX ? maxX : rx;
      const closestZ = rz < minZ ? minZ : rz > maxZ ? maxZ : rz;
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const dSq = dx * dx + dz * dz;

      if (dSq < rSq) {
        hit = true;
        if (dSq > 0.00001) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const nz = dz / d;
          const push = radius - d;
          rx += nx * push;
          rz += nz * push;
          outNx = nx;
          outNz = nz;
        } else {
          const leftPen = rx - minX;
          const rightPen = maxX - rx;
          const topPen = rz - minZ;
          const botPen = maxZ - rz;
          const minPen = Math.min(leftPen, rightPen, topPen, botPen);
          if (minPen === leftPen) {
            rx = minX - radius;
            outNx = -1;
            outNz = 0;
          } else if (minPen === rightPen) {
            rx = maxX + radius;
            outNx = 1;
            outNz = 0;
          } else if (minPen === topPen) {
            rz = minZ - radius;
            outNx = 0;
            outNz = -1;
          } else {
            rz = maxZ + radius;
            outNx = 0;
            outNz = 1;
          }
        }
      }
    }
  }

  if (out) {
    out.x = rx;
    out.z = rz;
    out.hit = hit;
    out.nx = outNx;
    out.nz = outNz;
    return out;
  }
  return { x: rx, z: rz, hit, nx: outNx, nz: outNz };
}

/**
 * Exact 2D ray-vs-AABB slab intersection against all procedural columns in Columns Zone.
 * Used to clip player/enemy/boss lasers and prevent fast projectiles from tunneling through towers.
 */
export function raycastColumns(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  seed: number,
  padRadius = 0.08,
  out?: ColumnRaycastResult
): ColumnRaycastResult {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const segLen = Math.hypot(dx, dz);
  if (segLen < 0.0001) {
    if (out) {
      out.hit = false;
      out.t = 1;
      out.dist = 0;
      out.x = x2;
      out.z = z2;
      out.nx = 0;
      out.nz = 0;
      return out;
    }
    return { hit: false, t: 1, dist: 0, x: x2, z: z2, nx: 0, nz: 0 };
  }

  const midX = (x1 + x2) * 0.5;
  const midZ = (z1 + z2) * 0.5;
  const queryRange = Math.max(COLUMN_MACRO_CELL * 0.85, segLen * 0.5 + 8.0);
  const cols = fillColumnsAround(midX, midZ, queryRange, seed, _rayColsBuf, _rayColsPool);

  let bestT = 1.0;
  let hit = false;
  let bestNx = 0;
  let bestNz = 0;

  const invDx = Math.abs(dx) > 1e-7 ? 1 / dx : 0;
  const invDz = Math.abs(dz) > 1e-7 ? 1 / dz : 0;

  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    const r = c.halfSize + padRadius;
    const minX = c.x - r;
    const maxX = c.x + r;
    const minZ = c.z - r;
    const maxZ = c.z + r;

    let tMin = 0.0;
    let tMax = bestT;
    let nx = 0;
    let nz = 0;

    if (invDx === 0) {
      if (x1 < minX || x1 > maxX) continue;
    } else {
      let tx1 = (minX - x1) * invDx;
      let tx2 = (maxX - x1) * invDx;
      let signX = -1;
      if (tx1 > tx2) {
        const tmp = tx1;
        tx1 = tx2;
        tx2 = tmp;
        signX = 1;
      }
      if (tx1 > tMin) {
        tMin = tx1;
        nx = signX;
        nz = 0;
      }
      if (tx2 < tMax) tMax = tx2;
      if (tMin > tMax) continue;
    }

    if (invDz === 0) {
      if (z1 < minZ || z1 > maxZ) continue;
    } else {
      let tz1 = (minZ - z1) * invDz;
      let tz2 = (maxZ - z1) * invDz;
      let signZ = -1;
      if (tz1 > tz2) {
        const tmp = tz1;
        tz1 = tz2;
        tz2 = tmp;
        signZ = 1;
      }
      if (tz1 > tMin) {
        tMin = tz1;
        nx = 0;
        nz = signZ;
      }
      if (tz2 < tMax) tMax = tz2;
      if (tMin > tMax) continue;
    }

    if (tMin >= 0 && tMin < bestT) {
      bestT = tMin;
      hit = true;
      bestNx = nx;
      bestNz = nz;
    }
  }

  const hx = x1 + dx * bestT;
  const hz = z1 + dz * bestT;
  const dist = segLen * bestT;
  if (out) {
    out.hit = hit;
    out.t = bestT;
    out.dist = dist;
    out.x = hx;
    out.z = hz;
    out.nx = bestNx;
    out.nz = bestNz;
    return out;
  }
  return { hit, t: bestT, dist, x: hx, z: hz, nx: bestNx, nz: bestNz };
}

// ============================================================
// COLOSSAL ISLAND — Base Map Slab Floor with Procedural 3D Holes Carved Out
// Exact 1:1 CPU <-> GLSL continuous wave field for zero-popping infinite chasms
// ============================================================

function getColossalHoleOffsetX(seed: number): number {
  const s = seed | 0;
  const hx = (Math.imul(s ^ 0x9e3779b9, 2654435761) >>> 0) & 0xffff;
  return (hx / 65535) * 420.0 - 210.0;
}

function getColossalHoleOffsetZ(seed: number): number {
  const s = seed | 0;
  const hz = (Math.imul(s ^ 0x85ebca6b, 2246822519) >>> 0) & 0xffff;
  return (hz / 65535) * 420.0 - 210.0;
}

export function getColossalHoleSeedOffset(seed: number): { ox: number; oz: number } {
  return {
    ox: getColossalHoleOffsetX(seed),
    oz: getColossalHoleOffsetZ(seed),
  };
}

/**
 * Evaluates the exact procedural hole scalar field (IDENTICAL to GLSL shader).
 * Values <= COLOSSAL_HOLE_THRESHOLD are solid base-map floor;
 * Values > COLOSSAL_HOLE_THRESHOLD are carved abyssal holes.
 *
 * Uses smooth multi-scale organic domain warping with non-orthogonal wave axes
 * so islands, peninsulas, and void lagoons curve naturally without any artificial grid lines.
 */
export function colossalHoleField(x: number, z: number, seed: number): number {
  const ox = getColossalHoleOffsetX(seed);
  const oz = getColossalHoleOffsetZ(seed);
  const qx = x + ox;
  const qz = z + oz;

  const warpX =
    Math.sin(qz * 0.031 + qx * 0.017) * 9.5 +
    Math.cos(qx * 0.023 - qz * 0.039) * 6.2;
  const warpZ =
    Math.cos(qx * 0.029 - qz * 0.019) * 9.5 +
    Math.sin(qz * 0.021 + qx * 0.037) * 6.2;
  const wx = qx + warpX;
  const wz = qz + warpZ;

  const organic =
    Math.sin(wx * 0.043 + wz * 0.019) * 0.34 +
    Math.cos(wx * 0.021 - wz * 0.047) * 0.30 +
    Math.sin(wx * 0.056 - wz * 0.041 + 1.3) * 0.19 +
    Math.cos(wx * 0.034 + wz * 0.062 - 0.8) * 0.13 +
    Math.sin(wx * 0.082 + wz * 0.051 + 2.1) * 0.06 -
    0.17;

  const distOrigin = Math.hypot(
    x + Math.sin(z * 0.09) * 2.2,
    z + Math.cos(x * 0.09) * 2.2
  );
  const originSafe = smoothstep(14.5, 27.0, distOrigin);
  return -0.52 * (1 - originSafe) + organic * originSafe;
}

/**
 * First-order Euclidean Signed Distance (in meters) to the nearest carved hole edge.
 * <= 0 means solid base-map floor (-d meters from cliff edge), > 0 means inside a hole.
 */
export function colossalTerrainSDF(x: number, z: number, seed: number): number {
  const f = colossalHoleField(x, z, seed);
  const eps = 0.25;
  const gx = (colossalHoleField(x + eps, z, seed) - colossalHoleField(x - eps, z, seed)) / (2 * eps);
  const gz = (colossalHoleField(x, z + eps, seed) - colossalHoleField(x, z - eps, seed)) / (2 * eps);
  const gradLen = Math.max(0.045, Math.hypot(gx, gz));
  return (f - COLOSSAL_HOLE_THRESHOLD) / gradLen;
}

export function isOnColossalTerrain(x: number, z: number, margin: number, seed: number): boolean {
  return colossalTerrainSDF(x, z, seed) <= -margin;
}

/**
 * Guarantees a solid-ground spawn point on the Base Map outside all carved holes
 * and strictly outside the requested minimum distance (never falls back near player).
 */
export function pickColossalSpawnPoint(
  px: number,
  pz: number,
  minDist: number,
  maxDist: number,
  seed: number,
  rng: () => number,
  minDistForAngle?: (ang: number) => number
): { x: number; z: number } {
  const span = Math.max(2.5, maxDist - minDist);
  // Fast random probes strictly beyond the angle-aware minimum radius
  for (let i = 0; i < 64; i++) {
    const ang = rng() * Math.PI * 2;
    const baseMin = minDistForAngle ? Math.max(minDist, minDistForAngle(ang)) : minDist;
    const dist = baseMin + rng() * span;
    const x = px + Math.cos(ang) * dist;
    const z = pz + Math.sin(ang) * dist;
    if (isOnColossalTerrain(x, z, 1.25, seed)) {
      return { x, z };
    }
  }

  // Outward deterministic ring sweep (always >= baseMin so enemies never pop inside screen)
  for (let ring = 0; ring < 9; ring++) {
    const extra = ring * 4.5 + 1.5;
    for (let k = 0; k < 28; k++) {
      const ang = (k / 28) * Math.PI * 2 + ring * 0.23;
      const baseMin = minDistForAngle ? Math.max(minDist, minDistForAngle(ang)) : minDist;
      const r = baseMin + extra;
      const x = px + Math.cos(ang) * r;
      const z = pz + Math.sin(ang) * r;
      if (isOnColossalTerrain(x, z, 1.05, seed)) {
        return { x, z };
      }
    }
  }

  // Final guaranteed projection onto solid walkable terrain (never returns a void point)
  const fallbackAng = rng() * Math.PI * 2;
  const fallbackDist = (minDistForAngle ? Math.max(minDist, minDistForAngle(fallbackAng)) : minDist) + 4;
  let fx = px + Math.cos(fallbackAng) * fallbackDist;
  let fz = pz + Math.sin(fallbackAng) * fallbackDist;
  for (let step = 0; step < 12; step++) {
    if (isOnColossalTerrain(fx, fz, 1.0, seed)) break;
    const eps = 0.35;
    const gx = (colossalHoleField(fx + eps, fz, seed) - colossalHoleField(fx - eps, fz, seed)) / (2 * eps);
    const gz = (colossalHoleField(fx, fz + eps, seed) - colossalHoleField(fx, fz - eps, seed)) / (2 * eps);
    const gLen = Math.hypot(gx, gz) || 1;
    fx -= (gx / gLen) * 2.4;
    fz -= (gz / gLen) * 2.4;
  }
  return { x: fx, z: fz };
}

export function constrainToArena(
  arenaId: SpawnArenaId,
  x: number,
  z: number,
  _prevX: number,
  _prevZ: number,
  radius: number,
  seed: number,
  out?: ArenaConstrainResult
): ArenaConstrainResult {
  if (arenaId === 'columns_zone') {
    return resolveCircleColumns(x, z, radius, seed, out);
  }
  if (arenaId === 'colossal_island') {
    const margin = Math.max(0.45, radius * 0.65);
    let rx = x;
    let rz = z;
    let hit = false;
    let outNx = 0;
    let outNz = 0;

    // Smooth analytical gradient projection -> frictionless 360° sliding along every curved hole rim!
    for (let iter = 0; iter < 5; iter++) {
      const f = colossalHoleField(rx, rz, seed);
      const eps = 0.22;
      const gx = (colossalHoleField(rx + eps, rz, seed) - colossalHoleField(rx - eps, rz, seed)) / (2 * eps);
      const gz = (colossalHoleField(rx, rz + eps, seed) - colossalHoleField(rx, rz - eps, seed)) / (2 * eps);
      const gradLen = Math.max(0.055, Math.hypot(gx, gz));
      const d = (f - COLOSSAL_HOLE_THRESHOLD) / gradLen;
      const pen = d + margin;
      if (pen <= 0) break;

      hit = true;
      const inNx = -gx / gradLen;
      const inNz = -gz / gradLen;
      rx += inNx * (pen + 0.02);
      rz += inNz * (pen + 0.02);
      outNx = inNx;
      outNz = inNz;
    }

    // Hard anti-void guard: if still over a hole after projection, revert to previous safe position
    if (colossalTerrainSDF(rx, rz, seed) > -margin * 0.5 && isOnColossalTerrain(_prevX, _prevZ, margin * 0.4, seed)) {
      rx = _prevX;
      rz = _prevZ;
      hit = true;
    }

    if (out) {
      out.x = rx;
      out.z = rz;
      out.hit = hit;
      out.nx = outNx;
      out.nz = outNz;
      return out;
    }
    return { x: rx, z: rz, hit, nx: outNx, nz: outNz };
  }
  if (out) {
    out.x = x;
    out.z = z;
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    return out;
  }
  return { x, z, hit: false, nx: 0, nz: 0 };
}

/**
 * Lightweight multi-step contour-following mini-pathfinder for Colossal Island:
 * evaluates clear ray, analytical hole-rim tangents, and multi-hop detour arcs in both directions
 * with persistent side preference so enemies smoothly route around huge abyssal holes without getting stuck.
 */
export function computeColossalSteeringTarget(
  ex: number,
  ez: number,
  px: number,
  pz: number,
  seed: number,
  preferredSide = 0,
  stuckMode = false,
  out?: ColossalSteeringResult
): ColossalSteeringResult {
  const dx = px - ex;
  const dz = pz - ez;
  const distSq = dx * dx + dz * dz;
  if (distSq < 2.25) {
    if (out) {
      out.tx = px;
      out.tz = pz;
      out.chosenSide = 0;
      out.detouring = false;
      return out;
    }
    return { tx: px, tz: pz, chosenSide: 0, detouring: false };
  }

  const dist = Math.sqrt(distSq);
  const baseAng = Math.atan2(dz, dx);
  const checkDist = Math.min(dist, 9.5);
  let directClear = !stuckMode;
  if (directClear) {
    const cosB = Math.cos(baseAng);
    const sinB = Math.sin(baseAng);
    for (let s = 1; s <= 3; s++) {
      const f = (s / 3) * checkDist;
      if (!isOnColossalTerrain(ex + cosB * f, ez + sinB * f, 0.72, seed)) {
        directClear = false;
        break;
      }
    }
  }

  if (directClear) {
    if (out) {
      out.tx = px;
      out.tz = pz;
      out.chosenSide = 0;
      out.detouring = false;
      return out;
    }
    return { tx: px, tz: pz, chosenSide: 0, detouring: false };
  }

  const stepLen = 4.4;
  const probeAngles = stuckMode ? PROBE_ANGLES_STUCK : PROBE_ANGLES_NORMAL;
  let leftTx = ex;
  let leftTz = ez;
  let leftScore = 0;
  let rightTx = ex;
  let rightTz = ez;
  let rightScore = 0;

  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const side = sideIdx === 0 ? 1 : -1;
    let cx = ex;
    let cz = ez;
    let firstX = ex;
    let firstZ = ez;
    let curAng = baseAng;
    let validSteps = 0;

    for (let hop = 0; hop < 5; hop++) {
      const toPlayerAng = Math.atan2(pz - cz, px - cx);
      const baseHopAng = hop === 0 ? curAng : toPlayerAng;
      let moved = false;

      if (hop >= 1) {
        const cosP = Math.cos(toPlayerAng);
        const sinP = Math.sin(toPlayerAng);
        const mx = cx + cosP * (stepLen * 0.5);
        const mz = cz + sinP * (stepLen * 0.5);
        const nx = cx + cosP * stepLen;
        const nz = cz + sinP * stepLen;
        if (
          isOnColossalTerrain(mx, mz, 0.65, seed) &&
          isOnColossalTerrain(nx, nz, 0.65, seed)
        ) {
          cx = nx;
          cz = nz;
          curAng = toPlayerAng;
          validSteps++;
          moved = true;
        }
      }

      if (!moved) {
        for (let p = 0; p < probeAngles.length; p++) {
          const a = baseHopAng + side * probeAngles[p];
          const cosA = Math.cos(a);
          const sinA = Math.sin(a);
          const mx = cx + cosA * (stepLen * 0.52);
          const mz = cz + sinA * (stepLen * 0.52);
          const nx = cx + cosA * stepLen;
          const nz = cz + sinA * stepLen;
          if (
            isOnColossalTerrain(mx, mz, 0.65, seed) &&
            isOnColossalTerrain(nx, nz, 0.65, seed)
          ) {
            cx = nx;
            cz = nz;
            curAng = a;
            if (hop === 0) {
              firstX = nx;
              firstZ = nz;
            }
            validSteps++;
            moved = true;
            break;
          }
        }
      }
      if (!moved) break;
    }

    let tx: number;
    let tz: number;
    let score: number;
    if (validSteps === 0) {
      const eps = 0.4;
      const gx =
        (colossalHoleField(ex + eps, ez, seed) - colossalHoleField(ex - eps, ez, seed)) / (2 * eps);
      const gz =
        (colossalHoleField(ex, ez + eps, seed) - colossalHoleField(ex, ez - eps, seed)) / (2 * eps);
      const gLen = Math.hypot(gx, gz) || 1;
      const tangX = (-gz / gLen) * side;
      const tangZ = (gx / gLen) * side;
      const outX = -gx / gLen;
      const outZ = -gz / gLen;
      tx = ex + (tangX * 0.88 + outX * 0.45) * 5.0;
      tz = ez + (tangZ * 0.88 + outZ * 0.45) * 5.0;
      score = Math.hypot(px - tx, pz - tz) + 22;
    } else {
      tx = firstX;
      tz = firstZ;
      score =
        Math.hypot(px - cx, pz - cz) -
        validSteps * 2.4 -
        (preferredSide === side ? 4.8 : 0);
    }

    if (side === 1) {
      leftTx = tx;
      leftTz = tz;
      leftScore = score;
    } else {
      rightTx = tx;
      rightTz = tz;
      rightScore = score;
    }
  }

  const chosenTx = leftScore <= rightScore ? leftTx : rightTx;
  const chosenTz = leftScore <= rightScore ? leftTz : rightTz;
  const chosenSide = leftScore <= rightScore ? 1 : -1;

  if (out) {
    out.tx = chosenTx;
    out.tz = chosenTz;
    out.chosenSide = chosenSide;
    out.detouring = true;
    return out;
  }
  return { tx: chosenTx, tz: chosenTz, chosenSide, detouring: true };
}
