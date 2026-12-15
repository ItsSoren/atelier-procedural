import type { Enemy } from './types';

export class SpatialHashGrid {
  private cellSize: number;
  private buckets = new Map<number, Enemy[]>();
  private pool: Enemy[][] = [];
  private nearestScratch: Enemy[] = [];

  constructor(cellSize = 4) {
    this.cellSize = cellSize;
  }

  clear(): void {
    for (const arr of this.buckets.values()) {
      arr.length = 0;
      this.pool.push(arr);
    }
    this.buckets.clear();
  }

  private hashCell(cx: number, cz: number): number {
    return ((cx + 4096) << 13) ^ (cz + 4096);
  }

  insert(enemy: Enemy): void {
    const cx = Math.floor(enemy.x / this.cellSize);
    const cz = Math.floor(enemy.z / this.cellSize);
    const key = this.hashCell(cx, cz);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = this.pool.pop() ?? [];
      this.buckets.set(key, bucket);
    }
    bucket.push(enemy);
  }

  queryRadius(x: number, z: number, radius: number, out: Enemy[] = []): Enemy[] {
    out.length = 0;
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCz = Math.floor((z - radius) / this.cellSize);
    const maxCz = Math.floor((z + radius) / this.cellSize);
    const rSq = radius * radius;

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.buckets.get(this.hashCell(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const e = bucket[i];
          const dx = e.x - x;
          const dz = e.z - z;
          if (dx * dx + dz * dz <= rSq) {
            out.push(e);
          }
        }
      }
    }
    return out;
  }

  queryNearest(
    x: number,
    z: number,
    maxRadius: number,
    exclude?: Set<number>,
    outBuf: Enemy[] = this.nearestScratch
  ): Enemy | null {
    const candidates = this.queryRadius(x, z, maxRadius, outBuf);
    let best: Enemy | null = null;
    let bestDistSq = maxRadius * maxRadius;

    for (let i = 0; i < candidates.length; i++) {
      const e = candidates[i];
      if (exclude && exclude.has(e.id)) continue;
      const dx = e.x - x;
      const dz = e.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = e;
      }
    }
    return best;
  }
}
