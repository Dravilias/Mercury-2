// Shared combat rules: hitscan fire, explosions with damage, damage to player units, delayed effects.
import { V3, rnd, clamp } from '../util.js';
import { W } from '../state.js';
import { particle, tracer, blast } from '../engine/fx.js';
import { SFX } from '../engine/audio.js';
import { ALIENS, UNITS, VET } from './defs.js';
import { damageEnemy, damageEnemiesIn } from './aliens.js';
import { unitDies } from './units.js';

// a delayed effect that only fires if the same mission is still running (shell splashes, collapses, bomb strings)
export function later(ms, fn) { const t = W.token; setTimeout(() => { if (W.token === t && !W.S.over) fn(); }, ms); }

export const vetLevel = kills => VET.thresholds.filter(t => (kills || 0) >= t).length;
export function armorOf(u) { return u.type === 'soldier' ? 1 : (UNITS[u.id] && UNITS[u.id].armor) || 0.9; }

export function damageUnit(u, amt) {
  if (!u.alive) return;
  u.hp -= amt * (1 - VET.damageTaken * (u.vet || 0));
  if (u.hp <= 0) unitDies(u);
}

// an explosion: looks, sound, damage to aliens and (unless units: false) to nearby ground units
export function boom(x, z, r, { units = true, y = 0.5, edmg = r * 12, by = null } = {}) {
  blast(x, z, r, y); SFX.boom(x, z, r);
  damageEnemiesIn(x, z, r, edmg, y, by);
  if (units) for (const u of W.units) if (u.alive && !u.boarded && (u.ground || (u.alt || 0) < 4) && Math.hypot(u.pos.x - x, u.pos.z - z) < r * 0.7) damageUnit(u, u.type === 'soldier' ? 80 : 30);
  const c = W.cam; c.shake = Math.max(c.shake, clamp(r / 6 - c.target.distanceTo(new V3(x, 0, z)) / 150, 0, 1.2));
}

// a hitscan shot. opt: range, spread, color, dmg, splash, edmg, air (fired from the air: ignores walls), width, by (shooter)
export function hitscan(from, to, opt) {
  let dx = to.x - from.x, dz = to.z - from.z;
  const a = Math.atan2(dz, dx) + rnd(-opt.spread, opt.spread); dx = Math.cos(a); dz = Math.sin(a);
  // explosive rounds and shots fired from the air stop at the aim point instead of flying on to full range
  let best = opt.splash || opt.air ? Math.min(opt.range, Math.hypot(to.x - from.x, to.z - from.z) + 0.5) : opt.range;
  const g = W.grid;
  if (!opt.air) for (let s = 1.5; s < best; s += 1.5) { const k = g.gi(from.x + dx * s, from.z + dz * s); if (k >= 0 && g.block[k] && g.hgt[k] > 1.6) { best = s; break; } }
  let hit = null; const w = opt.width || 0.45;
  for (const e of W.enemies) {
    if (!e.alive || e.falling) continue;
    const px = e.pos.x - from.x, pz = e.pos.z - from.z, t = px * dx + pz * dz;
    if (t < 0.5 || t > best) continue;
    if (Math.abs(px * dz - pz * dx) < w + ALIENS[e.type].r * 0.6) { best = t; hit = e; }
  }
  const hy = hit ? ({ drone: hit.alt, recon: hit.alt, walker: 4, pod: 2.5, spire: 8 })[hit.type] ?? 1.3 : 0.2;
  const end = new V3(from.x + dx * best, hit ? hy : (opt.air ? 0.2 : Math.max(0.2, from.y - best * 0.01)), from.z + dz * best);
  tracer(from, end, opt.color || '#ffe9a0', opt.tl || 0.06);
  particle(from.x + dx * 0.6, from.y, from.z + dz * 0.6, 0, 0, 0, 0.05, '#fff3b0', 0.35, 0);
  if (opt.splash) boom(end.x, end.z, opt.splash, { units: opt.splashUnits !== false, y: end.y, edmg: opt.edmg, by: opt.by });
  else if (hit) { particle(end.x, end.y, end.z, rnd(-2, 2), rnd(1, 3), rnd(-2, 2), 0.25, '#ffd9a0', 0.12); damageEnemy(hit, opt.dmg || 1, false, opt.by); }
  else particle(end.x, 0.2, end.z, rnd(-1, 1), 2, rnd(-1, 1), 0.2, '#c9c0a0', 0.12);
  return end;
}
