// Player units: the Marine squad, ground vehicles and helicopters. One unit is under direct control; the rest act on
// their own (hold or move to their ordered spot, engage what they see). Weapons fire where the barrel/nose points.
import { THREE, PI, TAU, V3, rnd, clamp, angDiff, yawTo, sc } from '../util.js';
import { W } from '../state.js';
import { IN } from '../engine/input.js';
import { instance, rigTurret, rigRotors } from '../engine/assets.js';
import { particle, puff, decal, flash } from '../engine/fx.js';
import { SFX, loop, say } from '../engine/audio.js';
import { UNITS, SPOKEN, VET } from './defs.js';
import { hitscan, boom, vetLevel } from './combat.js';
import { nearestEnemy, damageEnemy } from './aliens.js';
import { radio } from '../ui/hud.js';

let nextId = 1;
const std = o => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0 }, o));

function makeSoldier(leader) {
  const g = new THREE.Group(), legs = [];
  const camo = std({ color: sc('#8a7d5e') }), vest = std({ color: sc('#6b6249') }), skin = std({ color: sc('#b98d6c'), roughness: 0.8 }), helm = std({ color: sc('#736a50'), roughness: 0.85 }), blk = std({ color: sc('#1c1c1a'), roughness: 0.5 });
  const B = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); return b; };
  for (const s of [1, -1]) { const geo = new THREE.BoxGeometry(0.2, 0.85, 0.2); geo.translate(0, -0.425, 0); const l = new THREE.Mesh(geo, camo); l.position.set(0, 0.85, s * 0.12); l.castShadow = true; g.add(l); legs.push(l); }
  B(0.3, 0.6, 0.48, camo, 0, 1.12, 0); B(0.36, 0.44, 0.5, vest, 0.01, 1.16, 0); B(0.22, 0.22, 0.22, skin, 0, 1.53, 0); B(0.26, 0.34, 0.34, vest, -0.24, 1.2, 0);
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 6, 0, TAU, 0, PI / 2), helm); h.position.set(-0.01, 1.58, 0); h.castShadow = true; g.add(h);
  B(0.45, 0.12, 0.12, camo, 0.2, 1.25, 0.18); B(0.55, 0.12, 0.12, camo, 0.25, 1.25, -0.18); B(0.85, 0.07, 0.06, blk, 0.45, 1.3, -0.1);
  if (leader) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.45, 4), new THREE.MeshBasicMaterial({ color: sc('#5fb4ff') })); m.rotation.x = PI; m.position.y = 2.3; g.add(m); }
  W.scene.add(g); return { wrap: g, legs };
}

function addUnit(u) { u.uid = nextId++; u.alive = true; u.hp = u.max; u.cd = 0; u.cd2 = 0; u.guard = u.pos.clone(); u.vx = 0; u.vz = 0; u.kills = 0; W.units.push(u); return u; }

// roster: [{ id, vet, available }] from the campaign; key = position in the unit list
export function spawnUnits(roster) {
  const M = W.map, st = M.def.start, g = W.grid; let key = 1;
  for (const r of roster) {
    const D = UNITS[r.id], k = String(key++);
    if (!r.available) { W.units.push({ id: r.id, key: k, name: D.name, role: 'Under repair', type: D.type, alive: false, unavailable: true, max: 1, hp: 0, pos: new V3() }); continue; }
    const vet = r.vet || 0, [sx, sz] = st[r.id];
    if (D.type === 'soldier') {
      const squad = [];
      for (let i = 0; i < D.size; i++) {
        const [x, z] = g.freeSpot(sx + (i % 3) * 2.5, sz + Math.floor(i / 3) * 2.5);
        squad.push(addUnit({ id: 'squad', type: 'soldier', name: i === 0 ? D.crew : 'Marine', role: D.role, key: i === 0 ? k : null, pos: new V3(x, 0, z), yaw: PI / 2, max: D.hp, rec: makeSoldier(i === 0), radius: 0.5, ground: true, ammo: 30, mags: 8, rl: 0, walk: 0, squadIndex: i, vet }));
      }
      W.squad = squad; W.leader = squad[0];
    } else if (D.type === 'vehicle') {
      const [x, z] = g.freeSpot(sx, sz), rec = instance(r.id);
      const u = addUnit({ id: r.id, type: 'vehicle', name: D.name, role: D.role, key: k, pos: new V3(x, 0, z), yaw: PI / 2, tyaw: PI / 2, spd: 0, max: D.hp, rec, radius: Math.max(rec.size.x, rec.size.z) * 0.45, ground: true, gun: D.gun, maxSpd: D.maxSpd, accel: D.accel, turn: D.turn, vet });
      rec.turret = rigTurret(rec, D.turret);
    } else {
      const rec = instance(r.id); rigRotors(rec);
      addUnit({ id: r.id, type: 'heli', name: D.name, role: D.role, key: k, pos: new V3(sx, 0, sz), alt: 0, yaw: PI / 2, max: D.hp, rec, radius: 2.2, air: true, gun: D.gun, cruise: D.cruise, transport: D.transport, pad: new V3(sx, 0, sz), vet });
    }
  }
  W.active = W.leader && W.leader.alive ? W.leader : W.units.find(u => u.alive && u.key);
}

export const voiceOf = u => u.type === 'soldier' ? 'squad' : u.id;
export function setActive(u, quiet) {
  if (!u || !u.alive || u.boarded) return;
  if (u !== W.active && !quiet) say(voiceOf(u), UNITS[u.id].ack[(Math.random() * 2) | 0], 1);
  W.active = u; W.cam.distT = u.type === 'soldier' ? 46 : u.type === 'vehicle' ? 64 : 90;
}
export function orderMove(u, p) {
  if (u.type === 'soldier') for (const s of W.squad) s.ordered = p.clone();
  else { u.guard = p.clone(); u.ordered = true; }
  radio(`${u.type === 'soldier' ? '1st Squad' : u.name}: moving.`, voiceOf(u), ['Copy, moving.', 'On our way.', 'Moving now.'][(Math.random() * 3) | 0], 1);
}
export function regroup() { // everyone not under direct control forms up around the active unit
  const a0 = W.active; let i = 0;
  for (const u of W.units) { if (!u.alive || u === a0 || u.boarded || u.type === 'soldier') continue; const a = i++ * 1.1 + 0.5, r = u.air ? 30 : 14; u.guard = new V3(a0.pos.x + Math.cos(a) * r, 0, a0.pos.z + Math.sin(a) * r); u.ordered = true; }
  if (a0.type !== 'soldier') for (const s of W.squad) s.ordered = a0.pos.clone();
  radio('All units: form up on me.', 'hq', 'All units, form up on the lead.', 1);
}
export function transportAction(h) {
  if (h.alt > 2) { radio('Land first (hold Q / Ctrl to descend).'); return; }
  if (!h.carrying) {
    const near = W.squad.filter(s => s.alive && !s.boarded && s.pos.distanceTo(h.pos) < 20);
    if (!near.length) { radio('No Marines within 20 m of the helicopter.'); return; }
    for (const s of near) { s.boarded = true; s.rec.wrap.visible = false; }
    h.carrying = true; radio(`${near.length} Marines aboard. Fly them in, land, F again to unload.`, 'uh60m', 'Marines aboard. Where to?', 2);
    if (W.active.type === 'soldier') setActive(h, true);
  } else {
    let n = 0; for (const s of W.squad) if (s.boarded && s.alive) { const [x, z] = W.grid.freeSpot(h.pos.x + rnd(-5, 5), h.pos.z + rnd(-5, 5)); s.pos.set(x, 0, z); s.boarded = false; s.rec.wrap.visible = true; s.ordered = s.pos.clone(); n++; }
    h.carrying = false; radio(`${n} Marines unloaded. Press 1 to lead them.`, 'squad', 'Out, out, out! Move!', 2);
  }
}

export function unitDies(u) {
  u.alive = false; u.hp = 0;
  if (u.type === 'soldier') { u.rec.wrap.rotation.z = PI / 2; u.rec.wrap.position.y = 0.25; decal(u.pos.x, u.pos.z, 0.9, '#4a1414'); }
  else {
    boom(u.pos.x, u.pos.z, 4, { units: false, y: (u.alt || 0) + 1, edmg: 0 }); for (let k = 0; k < 20; k++) puff(u.pos.x + rnd(-2, 2), (u.alt || 0) + 2, u.pos.z + rnd(-2, 2), 2, 8);
    u.rec.wrap.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.25); } });
    if (u.air) { u.alt = W.grid.roofAt(u.pos.x, u.pos.z); u.rec.wrap.position.y = u.alt; u.rec.wrap.rotation.z = 0.5; loop('rotor' + u.uid, 'rotor', u.pos.x, u.pos.z, 0); }
    else loop('eng' + u.uid, 'engine', u.pos.x, u.pos.z, 0);
    W.fires.push([u.pos.x, u.pos.z, 0.8]);
  }
  if (u.carrying) { u.carrying = false; for (const s of W.squad) if (s.alive && s.boarded) { s.boarded = false; s.rec.wrap.visible = true; s.alive = false; s.hp = 0; } }
  if (u.type !== 'soldier') radio(`${u.name} lost.`, 'hq', `We lost ${SPOKEN[u.id]}!`, 3);
  if (u === W.leader) { // the next Marine takes over the squad
    const next = W.squad.find(s => s.alive && !s.boarded);
    if (next) { next.key = u.key; next.name = 'Cpl. Vance'; u.key = null; W.leader = next; radio('Sgt. Okafor is down. Cpl. Vance has the squad.', 'squad', 'Okafor is down! Vance has the squad.', 3); }
  }
  if (u === W.active) { const next = W.units.find(o => o.alive && o.key && !o.boarded); if (next) setActive(next, true); }
}

// ---------- weapons
function weaponFire(u, tx, tz, manual, secondary) {
  const from = new V3(u.pos.x, (u.alt || 0) + 1.6, u.pos.z), g = u.gun, by = u;
  const rl = 1 - VET.reload * (u.vet || 0); // veterans reload faster
  if (u.type === 'soldier') {
    if (u.cd > 0 || u.rl > 0) return; if (u.ammo <= 0) { if (u.mags > 0) u.rl = 2; return; }
    from.y = 1.3; hitscan(from, new V3(tx, 0, tz), { range: 100, spread: manual ? 0.03 : 0.045, dmg: 1, by }); SFX.rifle(u.pos.x, u.pos.z);
    u.ammo--; u.cd = (manual ? 0.1 : rnd(0.3, 0.7)) * rl; if (!manual) u.ammo = Math.max(u.ammo, 1); return;
  }
  // the shot goes where the gun points, out to the cursor's distance: along the barrel for vehicles,
  // within a cone off the nose for helicopters (the Apache's chin gun swings, the door guns cover the sides)
  const base = u.tyaw ?? u.yaw, want = yawTo(u.pos.x, u.pos.z, tx, tz);
  const cone = u.type === 'vehicle' ? 0 : g === 'doorguns' ? 1.8 : secondary ? 0.12 : 0.6;
  const a = base + clamp(angDiff(base, want), -cone, cone), dist = Math.max(6, Math.hypot(tx - u.pos.x, tz - u.pos.z));
  const tgt = new V3(u.pos.x + Math.cos(a) * dist, 0, u.pos.z - Math.sin(a) * dist);
  const muzzle = d => new V3(u.pos.x + Math.cos(a) * d, from.y + 0.6, u.pos.z - Math.sin(a) * d);
  if (g === 'tank') {
    if (secondary) { if (u.cd2 > 0) return; hitscan(muzzle(2.2), tgt, { range: 140, spread: 0.02, dmg: 2, color: '#ffb347', by }); SFX.mg(u.pos.x, u.pos.z); u.cd2 = (manual ? 0.07 : 0.15) * rl; return; }
    if (u.cd > 0) return; const m = muzzle(7.5); m.y = 2.2;
    hitscan(m, tgt, { range: 400, spread: 0.003, splash: 7, edmg: 95, color: '#ffd27a', tl: 0.12, by }); u.cd = 4 * rl;
    for (let k = 0; k < 10; k++) puff(m.x, m.y, m.z, rnd(0.6, 1.3), 2); flash(m.x, m.y, m.z, 120); W.cam.shake = Math.max(W.cam.shake, 0.15); SFX.tank(u.pos.x, u.pos.z); return;
  }
  if (g === 'bradley') { if (u.cd > 0) return; hitscan(muzzle(4), tgt, { range: 200, spread: 0.012, splash: 2.6, color: '#ffc25a', splashUnits: false, by }); SFX.autocannon(u.pos.x, u.pos.z); u.cd = (manual ? 0.28 : 0.4) * rl; return; }
  if (g === 'm2') { if (u.cd > 0) return; hitscan(muzzle(1), tgt, { range: 140, spread: 0.03, dmg: 3, color: '#ffb347', by }); SFX.mg(u.pos.x, u.pos.z); u.cd = (manual ? 0.1 : 0.16) * rl; return; }
  if (g === 'mk19') { if (u.cd > 0) return; hitscan(muzzle(1.5), tgt, { range: 160, spread: 0.025, splash: 3.2, edmg: 30, color: '#ffc25a', splashUnits: false, tl: 0.1, by }); SFX.grenade(u.pos.x, u.pos.z); u.cd = (manual ? 0.5 : 0.8) * rl; return; }
  const air = { range: 220, air: true, by };
  if (g === 'doorguns') { if (u.cd > 0) return; hitscan(muzzle(1.5), tgt, Object.assign({}, air, { spread: 0.05, dmg: 1, color: '#ffb347' })); SFX.mg(u.pos.x, u.pos.z); u.cd = 0.07 * rl; return; }
  if (g === 'apache') {
    if (secondary) { if (u.cd2 > 0) return; hitscan(muzzle(2), tgt, Object.assign({}, air, { range: 500, spread: 0.002, splash: 9, edmg: 130, color: '#ffffff', tl: 0.3 })); SFX.missile(u.pos.x, u.pos.z); u.cd2 = 3 * rl; return; }
    if (u.cd > 0) return; hitscan(muzzle(3), tgt, Object.assign({}, air, { spread: 0.02, splash: 1.8, edmg: 8, color: '#ffc25a', splashUnits: false })); SFX.autocannon(u.pos.x, u.pos.z); u.cd = 0.16 * rl; return;
  }
}
function autoTarget(u, range) {
  u.atT = (u.atT || 0) - 1;
  if (u.atT <= 0 || (u.atE && !u.atE.alive)) { u.atE = nearestEnemy(u.pos.x, u.pos.z, range, !u.air); u.atT = 12 + (u.uid % 6); }
  const e = u.atE; return e && e.alive && Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z) < range * 1.15 ? [e.pos.x, e.pos.z] : null;
}
// movement input relative to the camera
function moveInput() {
  const az = W.cam.az, f = [-Math.cos(az), -Math.sin(az)], r = [-f[1], f[0]], K = IN.keys;
  let a = (K.w ? 1 : 0) - (K.s ? 1 : 0), b = (K.d ? 1 : 0) - (K.a ? 1 : 0); const m = Math.hypot(a, b); if (!m) return [0, 0];
  a /= m; b /= m; return [f[0] * a + r[0] * b, f[1] * a + r[1] * b];
}
export { moveInput };

export function updateUnits(dt) {
  for (const u of W.units) {
    if (!u.alive) continue;
    u.cd = Math.max(0, u.cd - dt); u.cd2 = Math.max(0, u.cd2 - dt);
    const ctrl = u === W.active && !W.S.command;
    if (u.type === 'soldier') updateSoldier(u, dt, ctrl);
    else if (u.type === 'vehicle') updateVehicle(u, dt, ctrl);
    else updateHeli(u, dt, ctrl);
  }
}
function updateSoldier(u, dt, ctrl) {
  if (u.boarded) { const h = W.units.find(o => o.carrying); if (h) u.pos.copy(h.pos); return; }
  const g = W.grid, aim = W.aim; let vx = 0, vz = 0;
  if (u.rl > 0) { u.rl -= dt; if (u.rl <= 0) { u.ammo = 30; u.mags--; } }
  if (ctrl) {
    [vx, vz] = moveInput(); u.yaw = yawTo(u.pos.x, u.pos.z, aim.x, aim.z);
    if (IN.lmb) weaponFire(u, aim.x, aim.z, true);
  } else {
    // the squad moves with its leader when he is under direct control, otherwise holds its ordered spot
    const lead = W.leader.alive && !W.leader.boarded && W.active === W.leader && !W.S.command && u !== W.leader ? W.leader : null;
    const base = lead ? lead.pos : (u.ordered || u.guard), a = u.squadIndex * 1.05 + 0.4, r = u === W.leader ? 0 : 3.2;
    const gx = base.x + Math.cos(a) * r, gz = base.z + Math.sin(a) * r, dx = gx - u.pos.x, dz = gz - u.pos.z, d = Math.hypot(dx, dz);
    if (d > 1.2) { vx = dx / d; vz = dz / d; }
    const t = autoTarget(u, 70); if (t) { u.yaw = yawTo(u.pos.x, u.pos.z, t[0], t[1]); weaponFire(u, t[0], t[1], false); }
    else if (vx || vz) u.yaw = Math.atan2(-vz, vx);
  }
  const sp = 4.2, nx = u.pos.x + vx * sp * dt, nz = u.pos.z + vz * sp * dt;
  if (g.walkable(nx, nz)) { u.pos.x = nx; u.pos.z = nz; } else if (g.walkable(nx, u.pos.z)) u.pos.x = nx; else if (g.walkable(u.pos.x, nz)) u.pos.z = nz;
  const moving = vx || vz; u.walk += moving ? dt * 10 : 0;
  const w = u.rec.wrap; w.position.set(u.pos.x, 0, u.pos.z); w.rotation.y = u.yaw;
  u.rec.legs[0].rotation.z = moving ? Math.sin(u.walk) * 0.6 : 0; u.rec.legs[1].rotation.z = moving ? -Math.sin(u.walk) * 0.6 : 0;
}
function updateVehicle(u, dt, ctrl) {
  const g = W.grid, aim = W.aim, K = IN.keys; let thr = 0, turn = 0, want = null;
  if (ctrl) {
    thr = (K.w ? 1 : 0) - (K.s ? 1 : 0); turn = (K.a ? 1 : 0) - (K.d ? 1 : 0);
    want = yawTo(u.pos.x, u.pos.z, aim.x, aim.z);
    if (IN.lmb) weaponFire(u, aim.x, aim.z, true, false);
    if (IN.rmb) weaponFire(u, aim.x, aim.z, true, true);
  } else {
    const dx = u.guard.x - u.pos.x, dz = u.guard.z - u.pos.z, d = Math.hypot(dx, dz);
    if (d > 6) { const a = Math.atan2(-dz, dx), df = angDiff(u.yaw, a); turn = clamp(df * 2, -1, 1); thr = Math.abs(df) < 0.8 ? 1 : 0.2; }
    const t = autoTarget(u, u.gun === 'tank' ? 90 : 80);
    if (t) { want = yawTo(u.pos.x, u.pos.z, t[0], t[1]); if (Math.abs(angDiff(u.tyaw, want)) < 0.12) { const big = u.gun === 'tank' && u.atE && /walker|pod|spire/.test(u.atE.type); weaponFire(u, t[0], t[1], false, u.gun === 'tank' && !big); } }
    else want = u.yaw;
  }
  if (!u.rec.turret) want = u.yaw + clamp(angDiff(u.yaw, want), -0.6, 0.6);
  u.tyaw += clamp(angDiff(u.tyaw, want), -1.4 * dt, 1.4 * dt);
  u.yaw += turn * u.turn * dt * (thr < 0 ? -1 : 1);
  if (!u.rec.turret) u.tyaw = u.yaw + clamp(angDiff(u.yaw, u.tyaw), -0.6, 0.6);
  u.spd += thr * u.accel * dt; u.spd *= Math.pow(thr ? 0.8 : 0.3, dt); u.spd = clamp(u.spd, -u.maxSpd * 0.4, u.maxSpd);
  const nx = u.pos.x + Math.cos(u.yaw) * u.spd * dt, nz = u.pos.z - Math.sin(u.yaw) * u.spd * dt;
  const sg = Math.sign(u.spd || 1), fx = nx + Math.cos(u.yaw) * u.radius * sg, fz = nz - Math.sin(u.yaw) * u.radius * sg;
  if (g.walkable(fx, fz) && g.walkable(nx, nz)) { u.pos.x = nx; u.pos.z = nz; } else u.spd *= -0.2;
  if (Math.abs(u.spd) > 3) for (const e of W.enemies) if (e.alive && (e.type === 'trooper' || e.type === 'leader') && Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z) < u.radius + 0.5) damageEnemy(e, UNITS[u.id].crush ? 99 : 6, true, u);
  const w = u.rec.wrap; w.position.set(u.pos.x, 0, u.pos.z); w.rotation.y = u.yaw;
  if (u.rec.turret) u.rec.turret.rotation.y = u.tyaw - u.yaw;
  if (Math.abs(u.spd) > 1 && Math.random() < dt * 6) puff(u.pos.x - Math.cos(u.yaw) * u.radius, 0.5, u.pos.z + Math.sin(u.yaw) * u.radius, 0.5, 1.5);
  loop('eng' + u.uid, 'engine', u.pos.x, u.pos.z, 0.25 + Math.min(1, Math.abs(u.spd) / u.maxSpd) * 0.75);
}
function updateHeli(u, dt, ctrl) {
  const g = W.grid, aim = W.aim, K = IN.keys, S = W.S; let ax = 0, az = 0, want = u.yaw, climb = 0;
  // landed on its helipad: patched up (optional; there is no ammunition limit)
  if (u.alt < 0.6 && Math.hypot(u.pos.x - u.pad.x, u.pos.z - u.pad.z) < 9 && u.hp < u.max) {
    u.hp = Math.min(u.max, u.hp + dt * 15);
    if (u.hp >= u.max * 0.9 && u.rtb) { u.rtb = false; u.guard = u.station.clone(); radio(`${u.name} repaired, back on station.`, voiceOf(u), 'Patched up, heading back out.', 1); }
  }
  // badly hit under AI control: fly back to the pad for repairs, then return to station
  if (!ctrl && !u.rtb && u.alt > 1 && u.hp < u.max * 0.35) { u.rtb = true; u.station = u.guard.clone(); u.guard = u.pad.clone(); u.ordered = true; radio(`${u.name} is badly hit, returning to the pad.`, voiceOf(u), 'I am hit bad, heading back to the pad!', 2); }
  const floor = g.roofAt(u.pos.x, u.pos.z);
  if (ctrl) {
    [ax, az] = moveInput(); if (K[' '] || K.e) climb = 1; if (K.q || K.control) climb = -1;
    want = yawTo(u.pos.x, u.pos.z, aim.x, aim.z);
    if (IN.lmb) weaponFire(u, aim.x, aim.z, true, false);
    if (IN.rmb) weaponFire(u, aim.x, aim.z, true, true);
  } else {
    const dx = u.guard.x - u.pos.x, dz = u.guard.z - u.pos.z, d = Math.hypot(dx, dz);
    if (u.ordered || d > 8) { if (d > 4) { ax = dx / d * Math.min(1, d / 30); az = dz / d * Math.min(1, d / 30); } }
    const home = u.rtb && d < 6;
    const cruise = home ? 0 : u.ordered || u.alt > 1 ? (S.spiresLeft <= 0 ? u.cruise : 14) : 0; // low behind the roofs while spires stand
    climb = home ? -1 : clamp((Math.max(cruise, floor + 15 * (cruise > 0)) - u.alt) * 0.3, -1, 1);
    const t = u.alt > 5 ? autoTarget(u, 150) : null;
    if (t) { want = yawTo(u.pos.x, u.pos.z, t[0], t[1]); weaponFire(u, t[0], t[1], false, false); if (u.gun === 'apache' && Math.random() < 0.01) weaponFire(u, t[0], t[1], false, true); }
    else if (ax || az) want = Math.atan2(-az, ax);
  }
  u.yaw += clamp(angDiff(u.yaw, want), -1.5 * dt, 1.5 * dt);
  const maxV = 28;
  u.vx += ax * 16 * dt; u.vz += az * 16 * dt; const drag = Math.pow(0.45, dt); u.vx *= drag; u.vz *= drag;
  const sp = Math.hypot(u.vx, u.vz); if (sp > maxV) { u.vx *= maxV / sp; u.vz *= maxV / sp; }
  if (u.alt < floor + 0.5 && sp > 0.5) { u.vx *= 0.5; u.vz *= 0.5; }
  const [bx0, bz0, bx1] = W.map.def.bounds, nx = clamp(u.pos.x + u.vx * dt, bx0 - 60, bx1 + 60), nz = clamp(u.pos.z + u.vz * dt, bz0 - 40, 450);
  if (g.roofAt(nx, nz) > u.alt - 0.5) { u.alt = Math.min(u.alt + 18 * dt, g.roofAt(nx, nz) + 1); u.vx *= 0.8; u.vz *= 0.8; } else { u.pos.x = nx; u.pos.z = nz; }
  u.alt += climb * 7 * dt;
  u.alt = clamp(u.alt, g.isLand(u.pos.x, u.pos.z) ? g.roofAt(u.pos.x, u.pos.z) : 3, 160); // no landing in the water
  const w = u.rec.wrap; w.position.set(u.pos.x, u.alt + (u.alt > 0.3 ? Math.sin(S.time * 2 + u.uid) * 0.08 : 0), u.pos.z);
  const fwd = u.vx * Math.cos(u.yaw) - u.vz * Math.sin(u.yaw), side = u.vx * Math.sin(u.yaw) + u.vz * Math.cos(u.yaw);
  w.rotation.set(clamp(side * 0.012, -0.2, 0.2), u.yaw, -clamp(fwd * 0.01, -0.25, 0.25), 'YXZ');
  const running = u.alt > 0.2 || ctrl || u.ordered, spin = running ? 26 : 3;
  if (u.rec.mainRotor) u.rec.mainRotor.rotation.y += dt * spin;
  if (u.rec.tailRotor) u.rec.tailRotor.rotation.z += dt * spin * 3;
  if (u.alt < 4 && u.alt > 0.2 && Math.random() < dt * 25) particle(u.pos.x + rnd(-7, 7), 0.3, u.pos.z + rnd(-7, 7), rnd(-6, 6), rnd(0.5, 2), rnd(-6, 6), 0.6, '#8a8070', 0.18, 4);
  loop('rotor' + u.uid, 'rotor', u.pos.x, u.pos.z, running ? 1 : 0.15);
}
export { weaponFire };
