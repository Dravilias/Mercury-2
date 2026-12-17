// Navigation grid: land/water, blocked cells with their height (buildings, cars, pods), line of sight,
// breadth-first flow fields that the alien squads walk down.
import { TAU } from '../util.js';

export class Grid {
  constructor(x0, z0, x1, z1, cs = 2) {
    Object.assign(this, { X0: x0, Z0: z0, CS: cs, W: Math.round((x1 - x0) / cs), H: Math.round((z1 - z0) / cs) });
    this.N = this.W * this.H;
    this.land = new Uint8Array(this.N); this.block = new Uint8Array(this.N); this.hgt = new Float32Array(this.N);
  }
  gi(x, z) { const i = Math.floor((x - this.X0) / this.CS), j = Math.floor((z - this.Z0) / this.CS); return (i < 0 || j < 0 || i >= this.W || j >= this.H) ? -1 : j * this.W + i; }
  cellPos(k) { return [this.X0 + (k % this.W + 0.5) * this.CS, this.Z0 + (((k / this.W) | 0) + 0.5) * this.CS]; }
  walkable(x, z) { const k = this.gi(x, z); return k >= 0 && this.land[k] === 1 && this.block[k] === 0; }
  isLand(x, z) { const k = this.gi(x, z); return k >= 0 && this.land[k] === 1; }
  roofAt(x, z) { const k = this.gi(x, z); return k < 0 ? 0 : this.hgt[k]; }
  rect(x0, z0, x1, z1, fn) {
    for (let z = Math.min(z0, z1) + 1; z < Math.max(z0, z1); z += this.CS)
      for (let x = Math.min(x0, x1) + 1; x < Math.max(x0, x1); x += this.CS) { const k = this.gi(x, z); if (k >= 0) fn(k); }
  }
  solid(x0, z0, x1, z1, h) { this.rect(x0, z0, x1, z1, k => { this.block[k] = 1; this.hgt[k] = Math.max(this.hgt[k], h); }); }
  clear(x0, z0, x1, z1) { this.rect(x0, z0, x1, z1, k => { this.block[k] = 0; this.hgt[k] = 0; }); }
  los(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 1.5);
    for (let s = 1; s < n; s++) { const t = s / n, k = this.gi(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); if (k >= 0 && this.block[k]) return false; }
    return true;
  }
  freeSpot(x, z) {
    if (this.walkable(x, z)) return [x, z];
    for (let r = 2; r < 60; r += 2) for (let a = 0; a < TAU; a += 0.4) { const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (this.walkable(X, Z)) return [X, Z]; }
    return [x, z];
  }
  // vehicles need clearance: a cell counts as blocked for them if it or any neighbor is blocked (or water)
  buildWide() {
    const { W, H, land, block } = this, wb = new Uint8Array(this.N);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let b = 0;
      for (let dj = -1; dj <= 1 && !b; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W || jj >= H) { b = 1; break; }
        const k = jj * W + ii; if (block[k] || !land[k]) { b = 1; break; }
      }
      wb[j * W + i] = b;
    }
    this.wideBlock = wb;
  }
  drivable(x, z) { const k = this.gi(x, z); return k >= 0 && this.land[k] === 1 && (this.wideBlock ? !this.wideBlock[k] : !this.block[k]); }
  // distance (in cells) from every walkable cell to the cells where seed(k) is true; -1 = unreachable.
  // wide: use the vehicle mask (keeps clear of obstacles)
  flow(seed, wide = false) {
    const { W, N, land } = this, block = wide && this.wideBlock ? this.wideBlock : this.block, f = new Int32Array(N).fill(-1), q = new Int32Array(N); let h = 0, t = 0;
    const nb = [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1];
    for (let k = 0; k < N; k++) if (land[k] && !block[k] && seed(k)) { f[k] = 0; q[t++] = k; }
    while (h < t) {
      const k = q[h++], d = f[k] + 1, i = k % W;
      for (let n = 0; n < 8; n++) {
        const kk = k + nb[n]; if (kk < 0 || kk >= N || Math.abs(kk % W - i) > 1) continue;
        if (f[kk] !== -1 || !land[kk] || block[kk]) continue;
        if (n >= 4 && (block[k + nb[n & 1 ? 1 : 0]] || block[k + (n < 6 ? W : -W)])) continue; // no corner cutting
        f[kk] = d; q[t++] = kk;
      }
    }
    return f;
  }
  // next cell downhill (toward the seed) or uphill (away), as world coordinates
  step(field, x, z, away = false) {
    const k = this.gi(x, z); if (k < 0 || (!away && field[k] <= 0)) return null;
    const ci = k % this.W, cj = (k / this.W) | 0; let best = field[k], bi = -1, bj = -1;
    for (const [a, b] of NB8) {
      const ii = ci + a, jj = cj + b; if (ii < 0 || jj < 0 || ii >= this.W || jj >= this.H) continue;
      const dd = field[jj * this.W + ii];
      if (away ? dd > best : (dd >= 0 && dd < best)) { best = dd; bi = ii; bj = jj; }
    }
    return bi < 0 ? null : [this.X0 + (bi + 0.5) * this.CS, this.Z0 + (bj + 0.5) * this.CS];
  }
}
const NB8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
