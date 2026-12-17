// The alien machine army: squads of troopers under a leader, walkers, gunship and recon drones, delivered by drop pods
// from the mothership; anti-air spires that keep the jets away. Squads take cover, fire visible energy bolts and fall
// back when their leader dies; after a perimeter breach everything storms the landing zone.
import { THREE, PI, TAU, V3, rnd, clamp, angDiff, yawTo } from '../util.js';
import { W } from '../state.js';
import { MODELS, instance } from '../engine/assets.js';
import { particle, puff, decal, flash, FX } from '../engine/fx.js';
import { SFX } from '../engine/audio.js';
import { ALIENS } from './defs.js';
import { boom, damageUnit, armorOf, later } from './combat.js';
import { radio } from '../ui/hud.js';

const EV = {}; // instanced meshes per walking/flying type
let halo = null, boltCore = null, boltGlow = null;
const _root = new THREE.Object3D(), _part = new THREE.Object3D(); _root.add(_part);
const _q = new THREE.Quaternion(), _up = new V3(0, 1, 0), _v = new V3();

export function initAliens(mission) {
  const scene = W.scene;
  for (const type of ['trooper', 'leader', 'walker', 'drone', 'recon']) {
    const src = MODELS[ALIENS[type].model]; src.updateMatrixWorld(true);
    EV[type] = ['Body', 'LegL', 'LegR'].map(name => {
      const node = src.getObjectByName(name); if (!node) return null;
      const meshes = (node.isMesh ? [node] : node.children.filter(c => c.isMesh)).map(m => {
        const g = m.geometry.clone(); if (m !== node) { m.updateMatrix(); g.applyMatrix4(m.matrix); }
        const im = new THREE.InstancedMesh(g, m.material, ALIENS[type].cap); im.castShadow = im.receiveShadow = true; im.frustumCulled = false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; scene.add(im); return im;
      });
      return { name, pivot: node.position.clone(), meshes };
    }).filter(Boolean);
  }
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(1.0, 0.12, 0.04), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 300);
  halo.frustumCulled = false; halo.renderOrder = 2; halo.count = 0; scene.add(halo);
  boltCore = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 1.8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.22, 0.08), toneMapped: false }), 600);
  boltGlow = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.02), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 600);
  for (const m of [boltCore, boltGlow]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }

  // spires landed before we arrived, each with a guard squad and recon drones
  for (const [sx, sz] of mission.spires) {
    const rec = instance('alien2_spire'), head = rec.model.getObjectByName('SpireHead'), guns = rec.model.getObjectByName('SpireGuns');
    head.attach(guns); rec.wrap.position.set(sx, 0, sz); rec.head = head; rec.guns = guns; rec.gunsRest = guns.rotation.z;
    W.grid.solid(sx - 2.6, sz - 2.6, sx + 2.6, sz + 2.6, 18);
    spawnEnemy('spire', sx, sz, { rec, yaw: 0 });
    decal(sx, sz, 8, '#151210');
    spawnSquad(sx - 12, sz + 14, { hold: [sx, sz + 12] });
    for (let i = 0; i < 2; i++) { const e = spawnEnemy('recon', sx + rnd(-10, 10), sz + rnd(-10, 10)); if (e) e.alt = 16 + i * 4; }
  }
  W.S.spiresLeft = mission.spires.length; W.S.spiresTotal = mission.spires.length;
  W.S.waveT = mission.waves.first; W.S.waveScale = mission.waves.scale;
  // the mothership: the kit2 model at 6x, far to the north
  const ms = MODELS.alien2_mothership.clone(true); ms.scale.setScalar(6); ms.position.set(-40, 330, -620);
  ms.traverse(o => { if (o.isMesh) { o.castShadow = false; o.material = o.material.clone(); o.material.fog = false; } });
  scene.add(ms); W.mothership = ms;
}

export function spawnEnemy(type, x, z, extra = {}) {
  const T = ALIENS[type];
  if (W.enemies.filter(e => e.type === type && e.alive).length >= T.cap) return null;
  const f = W.map.fob;
  const e = Object.assign({ type, pos: new V3(x, 0, z), yaw: yawTo(x, z, f.x, f.z), hp: T.hp, alive: true, cd: rnd(0.5, 2), burst: 3, tt: rnd(0, 0.5),
    target: null, goal: null, phase: rnd(0, TAU), moving: false, lane: (Math.random() * 3) | 0, alt: T.air ? 24 : 0 }, extra);
  W.enemies.push(e); return e;
}
export function spawnSquad(x, z, opt = {}) {
  const around = r => W.grid.freeSpot(x + rnd(-r, r), z + rnd(-r, r));
  const sq = Object.assign({ members: [], broken: 0, lane: (Math.random() * 3) | 0 }, opt);
  const [lx, lz] = around(4); sq.leader = spawnEnemy('leader', lx, lz, { squad: sq, lane: sq.lane, slot: -1 }); if (sq.leader) sq.members.push(sq.leader);
  for (let i = 0; i < (W.S.time > 120 ? 5 : 4); i++) { const [px, pz] = around(6); const e = spawnEnemy('trooper', px, pz, { squad: sq, lane: sq.lane, slot: i }); if (e) sq.members.push(e); }
  W.squads.push(sq); return sq;
}

// ---------- drop pods and waves
function launchPod(k, cargo) {
  const live = W.enemies.filter(e => e.type === 'pod' && e.alive);
  if (live.length >= ALIENS.pod.cap) { const old = live.find(e => !e.falling && !(e.releaseT > 0)); if (!old) return; removePod(old); }
  const [x, z] = W.grid.cellPos(k), ms = W.mothership.position;
  const rec = instance('alien2_pod'); rec.petals = [0, 1, 2, 3].map(i => rec.model.getObjectByName('Petal' + i)); rec.rubble = rec.model.getObjectByName('Rubble'); rec.rubble.visible = false;
  const start = new V3(ms.x + rnd(-250, 250), ms.y - 50, ms.z + rnd(-150, 150));
  const pod = spawnEnemy('pod', x, z, { rec, falling: true, t: 0, dur: rnd(4.5, 5.8), start, end: new V3(x, -0.4, z), cargo, open: 0, tilt: [rnd(-0.1, 0.1), rnd(-0.1, 0.1)] });
  if (!pod) { W.scene.remove(rec.wrap); return; }
  pod.pos.copy(start);
}
function removePod(p) { p.alive = false; W.scene.remove(p.rec.wrap); if (p.blocked) W.grid.clear(p.pos.x - 1.4, p.pos.z - 1.4, p.pos.x + 1.4, p.pos.z + 1.4); }
function launchWave() {
  const S = W.S;
  if (W.enemies.filter(e => e.alive && e.type !== 'pod' && e.type !== 'spire').length > 95) return;
  const t = S.time, n = Math.max(1, Math.round(Math.min(5, 2 + Math.floor(t / 80)) * S.waveScale));
  for (let i = 0; i < n; i++) {
    const band = !S.flags.firstPod || Math.random() < 0.55 ? W.dropNear : W.dropFar;
    const r = Math.random();
    const cargo = t > 60 && r < 0.25 ? 'walker' : t > 30 && r < 0.48 ? 'drones' : 'squad';
    launchPod(band[(Math.random() * band.length) | 0], cargo);
  }
  if (!S.flags.firstPod) { S.flags.firstPod = true; radio('CONTACT. Drop pods coming down north of the harbor.', 'hq', 'Contact! Drop pods, north of the harbor!', 3); }
}
function podLanded(p) {
  p.falling = false; p.pos.copy(p.end);
  boom(p.pos.x, p.pos.z, 9, { y: 0.5, edmg: 0 });
  decal(p.pos.x, p.pos.z, 7, '#151210');
  for (let k = 0; k < 14; k++) puff(p.pos.x + rnd(-5, 5), rnd(1, 4), p.pos.z + rnd(-5, 5), rnd(2, 4), rnd(5, 9));
  p.rec.rubble.visible = true; p.releaseT = 1.6;
  W.grid.solid(p.pos.x - 1.4, p.pos.z - 1.4, p.pos.x + 1.4, p.pos.z + 1.4, 6); p.blocked = true;
}
function releaseCargo(p) {
  const f = W.S.flags;
  if (p.cargo === 'squad') spawnSquad(p.pos.x, p.pos.z);
  else if (p.cargo === 'walker') {
    const [x, z] = W.grid.freeSpot(p.pos.x + rnd(-7, 7), p.pos.z + rnd(-7, 7)); spawnEnemy('walker', x, z);
    if (!f.walker) { f.walker = true; radio('Walker on the ground. Small arms won\'t stop it: Abrams, Hellfires or the ships.', 'hq', 'Walker on the ground! Get the Abrams on it.', 3); }
  } else {
    for (let i = 0; i < 3; i++) { const e = spawnEnemy('drone', p.pos.x + rnd(-6, 6), p.pos.z + rnd(-6, 6)); if (e) e.alt = 10 + i * 4; }
    const r = spawnEnemy('recon', p.pos.x, p.pos.z); if (r) r.alt = 22;
    if (!f.drones) { f.drones = true; radio('Drones up. Recon drones spot for the others; the gunship drones hunt helicopters.', 'hq', 'Drones up! Watch the sky.', 2); }
  }
}

// ---------- bolts
function fireBolt(from, to, speed, dmg, splash, spread, big) {
  const d = new V3().subVectors(to, from).normalize();
  d.x += rnd(-spread, spread); d.y += rnd(-spread, spread) * 0.5; d.z += rnd(-spread, spread); d.normalize();
  if (W.bolts.length > 590) W.bolts.shift();
  W.bolts.push({ p: from.clone(), v: d.multiplyScalar(speed), dmg, splash, life: 4, big });
  particle(from.x, from.y, from.z, 0, 0, 0, 0.06, '#ff5030', big ? 0.9 : 0.4, 0);
  (big ? SFX.boltBig : SFX.bolt)(from.x, from.z);
}
function boltImpact(b, unit) {
  const p = b.p, M = W.map;
  for (let k = 0; k < (b.big ? 14 : 6); k++) particle(p.x, Math.max(0.2, p.y), p.z, rnd(-4, 4), rnd(1, 5), rnd(-4, 4), rnd(0.2, 0.45), Math.random() < 0.5 ? '#ff4a2a' : '#ffb070', b.big ? 0.3 : 0.15);
  if (p.y < 1.5) decal(p.x, p.z, b.big ? 1.6 : 0.5, '#1a1311');
  SFX.impact(p.x, p.z);
  if (b.splash) {
    flash(p.x, p.y + 1, p.z, 60); SFX.boom(p.x, p.z, 3);
    for (let k = 0; k < 4; k++) puff(p.x + rnd(-1, 1), p.y + 1, p.z + rnd(-1, 1), rnd(1, 1.8), 3);
    for (const u of W.units) if (u.alive && !u.boarded) { const d = Math.hypot(u.pos.x - p.x, u.pos.z - p.z, ((u.alt || 0) + 1) - p.y); if (d < b.splash + u.radius) damageUnit(u, b.dmg * (1 - d / (b.splash + u.radius) * 0.6) * armorOf(u)); }
    if (W.S.wall > 0 && Math.abs(Math.hypot(p.x - M.fob.x, p.z - M.fob.z) - M.fobR) < b.splash) W.S.wall -= b.dmg * 0.0003;
  } else if (unit) damageUnit(unit, b.dmg * armorOf(unit));
}
function updateBolts(dt) {
  const B = W.bolts, M = W.map, g = W.grid;
  for (let i = B.length - 1; i >= 0; i--) {
    const b = B[i]; b.life -= dt; b.p.addScaledVector(b.v, dt);
    let hit = b.life <= 0 || b.p.y <= 0.1 || b.p.y < g.roofAt(b.p.x, b.p.z) - 0.2, unit = null;
    if (!hit) for (const u of W.units) {
      if (!u.alive || u.boarded) continue;
      const cy = (u.alt || 0) + (u.type === 'soldier' ? 1.1 : 1.6);
      if (Math.abs(b.p.x - u.pos.x) < u.radius + 0.6 && Math.abs(b.p.z - u.pos.z) < u.radius + 0.6 && Math.abs(b.p.y - cy) < (u.type === 'soldier' ? 1.1 : 1.8)) { hit = true; unit = u; break; }
    }
    if (!hit && W.S.wall > 0 && b.p.y < 1.4) { const d = Math.hypot(b.p.x - M.fob.x, b.p.z - M.fob.z); if (Math.abs(d - M.fobR) < 0.7 && b.p.z < M.def.terminal.z1 - 3) { hit = true; W.S.wall -= b.dmg * 0.0002; } }
    if (hit) { boltImpact(b, unit); B.splice(i, 1); }
  }
  const d = FX.dummy;
  for (let i = 0; i < B.length; i++) {
    const b = B[i], s = b.big ? 2.2 : 1;
    _q.setFromUnitVectors(_up, _v.copy(b.v).normalize());
    d.position.copy(b.p); d.quaternion.copy(_q); d.scale.set(s, s, s); d.updateMatrix(); boltCore.setMatrixAt(i, d.matrix);
    d.scale.set(0.35 * s, 1.1 * s, 0.35 * s); d.updateMatrix(); boltGlow.setMatrixAt(i, d.matrix);
  }
  boltCore.count = boltGlow.count = B.length; boltCore.instanceMatrix.needsUpdate = boltGlow.instanceMatrix.needsUpdate = true;
}

// ---------- damage to aliens
export function damageEnemy(e, amt, explosive, by) {
  if (!e.alive || e.falling) return;
  const T = ALIENS[e.type];
  const k = explosive ? (e.type === 'walker' ? (amt >= 55 ? 1 : 0.35) : e.type === 'pod' ? 0.6 : e.type === 'spire' ? (amt >= 55 ? 0.8 : 0.2) : 1) : T.armor;
  e.hp -= amt * k;
  if (e.hp <= 0) killEnemy(e, by);
}
export function killEnemy(e, by) {
  e.alive = false; W.S.kills++;
  if (by && by.alive !== undefined) by.kills = (by.kills || 0) + (e.type === 'walker' ? 4 : e.type === 'spire' ? 6 : 1); // credit for veterancy
  const y = e.type === 'drone' || e.type === 'recon' ? e.alt : 1;
  if (e.type === 'spire') {
    for (let i = 0; i < 5; i++) later(i * 260, () => boom(e.pos.x + rnd(-3, 3), e.pos.z + rnd(-3, 3), 7, { units: false, y: rnd(2, 14), edmg: 0 }));
    for (let k = 0; k < 40; k++) puff(e.pos.x + rnd(-4, 4), rnd(2, 16), e.pos.z + rnd(-4, 4), rnd(2.5, 4.5), rnd(8, 14));
    e.rec.head.visible = false; e.rec.wrap.rotation.set(0.18, 0, 0.12); e.rec.wrap.position.y = -3;
    e.rec.model.traverse(o => { if (o.isMesh && /glow/i.test(o.material.name)) { o.material = o.material.clone(); o.material.emissiveIntensity = 0.15; } });
    W.fires.push([e.pos.x, e.pos.z, 1.6]);
    W.S.spiresLeft--;
    if (W.S.spiresLeft <= 0) radio('All spires destroyed. The sky is clear: jets are cleared in (Z, X, V).', 'hq', 'Spire is down! Air support is cleared hot.', 3);
    else radio(`Spire destroyed. ${W.S.spiresLeft} still up: the jets stay grounded.`, 'hq', `Spire down! ${W.S.spiresLeft} to go.`, 3);
    return;
  }
  if (e.type === 'walker' || e.type === 'pod') { boom(e.pos.x, e.pos.z, 6, { y, edmg: 0 }); for (let k = 0; k < 18; k++) puff(e.pos.x + rnd(-3, 3), rnd(2, 6), e.pos.z + rnd(-3, 3), rnd(2, 3.5), rnd(6, 10)); }
  else { for (let k = 0; k < 16; k++) particle(e.pos.x, y + 1, e.pos.z, rnd(-5, 5), rnd(2, 7), rnd(-5, 5), rnd(0.3, 0.8), Math.random() < 0.6 ? '#ff5a30' : '#2a2a2e', rnd(0.1, 0.3)); flash(e.pos.x, y + 1, e.pos.z, 25); decal(e.pos.x, e.pos.z, 0.9, '#141212'); SFX.boom(e.pos.x, e.pos.z, 1.5); }
  if (e.type === 'pod') removePod(e);
  if (e.squad) {
    const sq = e.squad; sq.members = sq.members.filter(m => m !== e);
    if (sq.leader === e) { sq.leader = null; sq.broken = 12; if (!W.S.flags.leader) { W.S.flags.leader = true; radio('Squad leader down. That squad is falling back.', 'squad', 'Got their leader! They are pulling back.', 2); } }
  }
}
export function damageEnemiesIn(x, z, r, dmg, y = 0, by) {
  if (!dmg) return;
  for (const e of W.enemies) {
    if (!e.alive || e.falling) continue;
    const ey = e.type === 'drone' || e.type === 'recon' ? e.alt : e.type === 'spire' ? Math.min(y, 6) : 0;
    const d = Math.hypot(e.pos.x - x, e.pos.z - z), R = r + ALIENS[e.type].r;
    if (d < R && Math.abs(ey - y) < r + 3) damageEnemy(e, dmg * (1 - d / R * 0.6), true, by);
  }
}
export function nearestEnemy(x, z, range, needLos) {
  let best = null, bd = range * range;
  for (const e of W.enemies) {
    if (!e.alive || e.falling) continue;
    const dx = e.pos.x - x, dz = e.pos.z - z, d = dx * dx + dz * dz, w = e.type === 'pod' || e.type === 'spire' ? d * 2.5 : d;
    if (w < bd && (!needLos || e.type === 'drone' || e.type === 'recon' || W.grid.los(x, z, e.pos.x, e.pos.z))) { bd = w; best = e; }
  }
  return best;
}

// ---------- behavior
function moveToward(e, tx, tz, speed, dt) {
  const dx = tx - e.pos.x, dz = tz - e.pos.z, L = Math.hypot(dx, dz), g = W.grid;
  if (L < 0.3) { e.moving = false; return true; }
  const s = Math.min(L, speed * dt) / L, nx = e.pos.x + dx * s, nz = e.pos.z + dz * s;
  if (g.walkable(nx, nz)) { e.pos.x = nx; e.pos.z = nz; } else if (g.walkable(nx, e.pos.z)) e.pos.x = nx; else if (g.walkable(e.pos.x, nz)) e.pos.z = nz;
  e.moving = true; e.face = Math.atan2(-dz, dx);
  return false;
}
function findCover(e, t) {
  const g = W.grid;
  for (let n = 0; n < 14; n++) {
    const a = rnd(0, TAU), r = rnd(2, 10), x = e.pos.x + Math.cos(a) * r, z = e.pos.z + Math.sin(a) * r;
    if (!g.walkable(x, z)) continue;
    let near = false;
    for (const [ox, oz] of [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) { const k = g.gi(x + ox, z + oz); if (k >= 0 && g.block[k]) { near = true; break; } }
    if (near && g.los(x, z, t.pos.x, t.pos.z)) return [x, z];
  }
  return null;
}
function pickTarget(e, range) {
  let best = null, bd = range * range; const g = W.grid;
  for (const u of W.units) {
    if (!u.alive || u.boarded) continue;
    if (e.type === 'spire' && !(u.air && u.alt > 3)) continue; // the spire only shoots at aircraft
    const dx = u.pos.x - e.pos.x, dz = u.pos.z - e.pos.z; let d = dx * dx + dz * dz;
    if (u.air && u.alt > 3) d *= e.type === 'drone' ? 0.4 : 0.6; // aircraft draw fire: the drones hunt them
    if (d > bd) continue;
    const exposedAir = u.air && u.alt > g.roofAt(u.pos.x, u.pos.z) + 2;
    if (e.type === 'spire' && !g.los(e.pos.x, e.pos.z, u.pos.x, u.pos.z) && u.alt < 12) continue; // low behind the houses: hidden
    if (e.type !== 'drone' && e.type !== 'spire' && !exposedAir && !g.los(e.pos.x, e.pos.z, u.pos.x, u.pos.z)) continue;
    bd = d; best = u;
  }
  return best;
}
function nearestWallPoint(x, z) { let best = null, bd = Infinity; for (const p of W.map.wallPosts) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; best = p; } } return best; }
function wallAttack(e, big) {
  const f = W.map.fob;
  if (Math.hypot(e.pos.x - f.x, e.pos.z - f.z) > W.map.fobR + 60 || e.cd > 0 || W.S.wall <= 0) return;
  const p = nearestWallPoint(e.pos.x, e.pos.z); if (!p) return;
  e.face = Math.atan2(-(p[1] - e.pos.z), p[0] - e.pos.x);
  fireBolt(new V3(e.pos.x, big ? 3.9 : 1.35, e.pos.z), new V3(p[0], 0.7, p[1]), big ? 55 : 65, big ? 55 : 9, big ? 4 : 0, 0.05, big);
  e.cd = big ? 1.4 : rnd(1.2, 2.0);
}
function trooperFire(e, t, acc) {
  const m = new V3(e.pos.x + Math.cos(e.yaw) * 0.95 + Math.sin(e.yaw) * 0.33, 1.37, e.pos.z - Math.sin(e.yaw) * 0.95 + Math.cos(e.yaw) * 0.33); // rifle in the right arm
  fireBolt(m, new V3(t.pos.x, (t.alt || 0) + 1.1, t.pos.z), 65, e.type === 'leader' ? 8 : 6, 0, 0.045 * acc, false);
  e.burst--; if (e.burst > 0) e.cd = 0.17; else { e.burst = 3; e.cd = rnd(1.4, 2.4); }
}

export function updateAliens(dt) {
  const S = W.S, g = W.grid, M = W.map;
  S.waveT -= dt; if (S.waveT <= 0) { launchWave(); S.waveT = Math.max(10, 22 - S.time / 18) / Math.max(0.5, S.waveScale); }
  for (const sq of W.squads) if (sq.broken > 0) sq.broken -= dt;
  const spotted = new Set();
  for (const e of W.enemies) if (e.alive && (e.type === 'drone' || e.type === 'recon') && e.target) spotted.add(e.target);
  for (const e of W.enemies) {
    if (!e.alive) continue;
    const T = ALIENS[e.type];
    e.cd -= dt; e.tt -= dt;
    if (e.type === 'pod') {
      if (e.falling) {
        e.t += dt / e.dur; const k = Math.min(1, e.t * e.t);
        const prev = e.pos.clone(); e.pos.lerpVectors(e.start, e.end, k); e.vel = new V3().subVectors(e.pos, prev);
        for (let n = 0; n < 3; n++) particle(e.pos.x + rnd(-1, 1), e.pos.y + rnd(1, 4), e.pos.z + rnd(-1, 1), rnd(-2, 2), rnd(0, 3), rnd(-2, 2), rnd(0.3, 0.6), Math.random() < 0.5 ? '#ff6a2a' : '#ffc070', rnd(0.3, 0.8), 0);
        if (Math.random() < 0.6) puff(e.pos.x, e.pos.y + 3, e.pos.z, rnd(1.5, 3), rnd(4, 7));
        if (e.t >= 1) podLanded(e);
      } else {
        if (e.releaseT > 0) { e.releaseT -= dt; if (e.releaseT <= 0) releaseCargo(e); }
        if (e.releaseT < 1.2) e.open = Math.min(1, e.open + dt * 0.9);
      }
      continue;
    }
    if (e.tt <= 0) { e.tt = rnd(0.4, 0.7); e.target = pickTarget(e, e.type === 'recon' ? 120 : T.range * 1.25); }
    const t = e.target && e.target.alive && !e.target.boarded ? e.target : null;
    const dist = t ? Math.hypot(t.pos.x - e.pos.x, t.pos.z - e.pos.z) : Infinity;
    const acc = t && spotted.has(t) ? 0.5 : 1, sq = e.squad, broken = sq && sq.broken > 0;
    e.moving = false;
    if (e.type === 'spire') {
      if (t && dist < T.range) {
        const want = yawTo(e.pos.x, e.pos.z, t.pos.x, t.pos.z); e.yaw += clamp(angDiff(e.yaw, want), -1.2 * dt, 1.2 * dt);
        if (e.cd <= 0 && Math.abs(angDiff(e.yaw, want)) < 0.15) {
          e.side = -(e.side || 1);
          const m = new V3(e.pos.x + Math.cos(e.yaw) * 4 - Math.sin(e.yaw) * 1.55 * e.side, 17.5, e.pos.z - Math.sin(e.yaw) * 4 - Math.cos(e.yaw) * 1.55 * e.side);
          fireBolt(m, new V3(t.pos.x + t.vx * 0.6, t.alt + 1, t.pos.z + t.vz * 0.6), 90, 28, 3.5, 0.035, true); e.cd = 1.8;
          if (!S.flags.spireFire) { S.flags.spireFire = true; radio('A spire is firing on our helicopters. Stay low, behind the houses.', 'ah64d', 'Taking fire from the spire! Going low.', 3); }
        }
      } else e.yaw += dt * 0.25;
      e.rec.head.rotation.y = e.yaw; e.rec.guns.rotation.z = e.rec.gunsRest + (t ? clamp(Math.atan2(t.alt - 14, dist) - PI / 4, -0.7, 0.6) : -0.4);
      continue;
    }
    if (e.type === 'drone' || e.type === 'recon') {
      let gx, gz, galt;
      if (t) { const a = S.time * 0.6 + e.phase, R = e.type === 'recon' ? 45 : 24; gx = t.pos.x + Math.cos(a) * R; gz = t.pos.z + Math.sin(a) * R; galt = Math.max((t.alt || 0) + 10, e.type === 'recon' ? 26 : 18); }
      else { gx = M.fob.x + Math.cos(e.phase) * 110; gz = M.fob.z - 80 + Math.sin(e.phase) * 50; galt = 26; }
      galt = Math.max(galt, g.roofAt(e.pos.x, e.pos.z) + 10);
      const dx = gx - e.pos.x, dz = gz - e.pos.z, L = Math.hypot(dx, dz) || 1;
      e.pos.x += dx / L * Math.min(L, T.speed * dt); e.pos.z += dz / L * Math.min(L, T.speed * dt);
      e.alt += (galt - e.alt) * Math.min(1, dt * 0.8);
      e.face = t ? yawTo(e.pos.x, e.pos.z, t.pos.x, t.pos.z) : Math.atan2(-dz, dx);
      if (e.type === 'drone' && t && dist < T.range && e.cd <= 0) { e.side = -(e.side || 1); fireBolt(new V3(e.pos.x - Math.sin(e.yaw) * 0.75 * e.side, e.alt - 0.3, e.pos.z - Math.cos(e.yaw) * 0.75 * e.side), new V3(t.pos.x, (t.alt || 0) + 1, t.pos.z), 75, 4, 0, 0.04, false); e.cd = rnd(0.7, 1.1); }
    } else if (e.type === 'walker') {
      if (t && dist < T.range) {
        e.face = yawTo(e.pos.x, e.pos.z, t.pos.x, t.pos.z);
        if (dist > 65 || S.wall <= 0) { const s = g.step(W.flowFob, e.pos.x, e.pos.z); if (s) moveToward(e, s[0], s[1], T.speed * (S.wall <= 0 ? 0.9 : 0.6), dt); e.face = yawTo(e.pos.x, e.pos.z, t.pos.x, t.pos.z); }
        if (e.cd <= 0 && Math.abs(angDiff(e.yaw, e.face)) < 0.25) {
          e.side = -(e.side || 1);
          const m = new V3(e.pos.x + Math.cos(e.yaw) * 3.7 - Math.sin(e.yaw) * 1.9 * e.side, 3.94, e.pos.z - Math.sin(e.yaw) * 3.7 - Math.cos(e.yaw) * 1.9 * e.side);
          fireBolt(m, new V3(t.pos.x, (t.alt || 0) + 1, t.pos.z), 55, 45, 4, 0.03 * acc, true); e.cd = 1.5;
        }
      } else { const s = g.step(W.flowFob, e.pos.x, e.pos.z); if (s) moveToward(e, s[0], s[1], T.speed, dt); else wallAttack(e, true); }
    } else { // trooper or leader
      if (S.wall <= 0 && !(sq && sq.hold)) { // perimeter down: storm the landing zone, firing on the move
        const s = g.step(W.flowFob, e.pos.x, e.pos.z); if (s) moveToward(e, s[0], s[1], T.speed * 1.15, dt);
        if (t && dist < T.range && e.cd <= 0) trooperFire(e, t, acc);
      } else if (broken) {
        const s = g.step(W.flowFob, e.pos.x, e.pos.z, true); if (s) moveToward(e, s[0], s[1], T.speed * 1.2, dt);
        if (t && dist < T.range && e.cd <= 0 && Math.random() < 0.3) trooperFire(e, t, acc * 2);
      } else if (t && dist < T.range) {
        if (!e.goal && !e.inCover && Math.random() < 0.6) e.goal = findCover(e, t);
        if (e.goal && moveToward(e, e.goal[0], e.goal[1], T.speed * 1.3, dt)) { e.goal = null; e.inCover = true; }
        if (!e.moving) e.face = yawTo(e.pos.x, e.pos.z, t.pos.x, t.pos.z);
        if (e.cd <= 0) trooperFire(e, t, acc);
      } else {
        e.inCover = false; e.goal = null;
        let tx = null, tz = null;
        const lead = sq && sq.leader && sq.leader.alive && sq.leader !== e ? sq.leader : null;
        if (sq && sq.hold) { // guarding a spire: stand around it
          const a = (e.slot + 1) * 1.25; tx = sq.hold[0] + Math.cos(a) * 6; tz = sq.hold[1] + Math.sin(a) * 6;
          if (Math.hypot(tx - e.pos.x, tz - e.pos.z) < 1 || !g.walkable(tx, tz)) tx = null;
        } else {
          if (lead) { const a = lead.yaw + PI + (e.slot - 1.5) * 0.7, r = 3 + (e.slot % 2) * 2; tx = lead.pos.x + Math.cos(a) * r; tz = lead.pos.z - Math.sin(a) * r; if (!g.walkable(tx, tz)) tx = null; }
          if (tx === null) {
            let field = e.lane >= 0 ? W.flowLanes[e.lane] : W.flowFob;
            if (e.lane >= 0 && W.flowLanes[e.lane][g.gi(e.pos.x, e.pos.z)] <= 4) { e.lane = -1; if (sq) sq.lane = -1; field = W.flowFob; }
            const s = g.step(field, e.pos.x, e.pos.z); if (s) { tx = s[0]; tz = s[1]; }
          }
          if (tx === null) wallAttack(e, false);
        }
        if (tx !== null) moveToward(e, tx, tz, T.speed, dt);
      }
    }
    // the wall holds ground units back
    if (e.type !== 'drone' && e.type !== 'recon' && S.wall > 0) {
      const fx = e.pos.x - M.fob.x, fz = e.pos.z - M.fob.z, fd = Math.hypot(fx, fz), R = M.fobR + T.r;
      if (fd < R && fd > M.fobR - 8) { e.pos.x = M.fob.x + fx / fd * R; e.pos.z = M.fob.z + fz / fd * R; if (!t) wallAttack(e, e.type === 'walker'); }
    }
    if (e.face !== undefined) e.yaw += clamp(angDiff(e.yaw, e.face), -2.5 * dt, 2.5 * dt);
    if (e.moving) e.phase += dt * T.speed * (e.type === 'walker' ? 1.1 : 2.6);
  }
  for (let i = W.enemies.length - 1; i >= 0; i--) if (!W.enemies[i].alive && W.enemies[i].type !== 'spire') W.enemies.splice(i, 1);
  for (let i = W.squads.length - 1; i >= 0; i--) if (!W.squads[i].members.length) W.squads.splice(i, 1);
  updateBolts(dt);
}

// ---------- drawing
export function drawAliens() {
  const counts = {}, d = FX.dummy; let h = 0;
  const ring = (x, z, s) => { if (h >= 300) return; d.position.set(x, 0.08, z); d.rotation.set(0, 0, 0); d.scale.set(s, 1, s); d.updateMatrix(); halo.setMatrixAt(h++, d.matrix); };
  for (const k in EV) counts[k] = 0;
  for (const e of W.enemies) {
    if (!e.alive) continue;
    const T = ALIENS[e.type];
    if (e.type === 'spire') { ring(e.pos.x, e.pos.z, T.halo); continue; }
    if (e.type === 'pod') {
      const w = e.rec.wrap; w.position.copy(e.pos);
      if (e.falling && e.vel && e.vel.lengthSq() > 1e-6) w.quaternion.setFromUnitVectors(_up, e.vel.clone().negate().normalize());
      else w.rotation.set(e.tilt[0], 0, e.tilt[1]);
      const k = (1 - Math.cos(e.open * PI)) / 2 * 1.05; // petals peel open once it has landed
      e.rec.petals.forEach((p, i) => p.quaternion.setFromAxisAngle(_v.set(-Math.sin(i * PI / 2), 0, -Math.cos(i * PI / 2)), k));
      if (!e.falling) ring(e.pos.x, e.pos.z, T.halo);
      continue;
    }
    const parts = EV[e.type], c = counts[e.type]++;
    const y = T.air ? e.alt + Math.sin(W.S.time * 3 + e.phase) * 0.2 : 0;
    _root.position.set(e.pos.x, y, e.pos.z); _root.rotation.set(0, e.yaw, T.air ? Math.sin(W.S.time * 2 + e.phase) * 0.06 : 0);
    const sw = e.moving ? Math.sin(e.phase) * (T.legAmp || 0) : 0;
    for (const p of parts) {
      _part.position.copy(p.pivot); _part.rotation.set(0, 0, p.name === 'LegL' ? sw : p.name === 'LegR' ? -sw : 0);
      _root.updateMatrixWorld(true);
      for (const im of p.meshes) im.setMatrixAt(c, _part.matrixWorld);
    }
    ring(e.pos.x, e.pos.z, T.air ? T.halo * clamp(1.4 - e.alt / 40, 0.3, 1) : T.halo);
  }
  for (const k in EV) for (const p of EV[k]) for (const im of p.meshes) { im.count = counts[k]; im.instanceMatrix.needsUpdate = true; }
  halo.count = h; halo.instanceMatrix.needsUpdate = true;
}
