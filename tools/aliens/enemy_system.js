// ------------------------------------------------------------------ alien forces
// An organized machine army: squads of robot troopers with a leader, walkers and drones,
// delivered by drop pods from the mothership. They take cover, fire visible energy bolts,
// fall back when their leader dies and go after the Battery when nothing else is in range.
const ETYPES = {
  trooper: { model: 'alien_trooper', hp: 5, r: 0.7, speed: 3.7, range: 75, cap: 160, halo: 3.4, armor: 1, legAmp: 0.55 },
  leader: { model: 'alien_leader', hp: 9, r: 0.7, speed: 3.7, range: 80, cap: 40, halo: 3.8, armor: 1, legAmp: 0.55 },
  walker: { model: 'alien_walker', hp: 110, r: 2.8, speed: 2.1, range: 130, cap: 16, halo: 14, armor: 0.25, legAmp: 0.32 },
  drone: { model: 'alien_drone', hp: 4, r: 1.1, speed: 11, range: 110, cap: 50, halo: 6, armor: 1, air: true },
  pod: { model: 'alien_pod', hp: 150, r: 2.2, speed: 0, range: 0, cap: 20, halo: 12, armor: 0.4 },
};
const enemies = [], squads = [], bolts = [];
const EV = {};
let haloMesh = null, boltCore = null, boltGlow = null;
const _root = new THREE.Object3D(), _part = new THREE.Object3D(); _root.add(_part);
const GLOW_RED = new THREE.Color(1.0, 0.07, 0.025);
function radialTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
function initEnemies() {
  for (const [type, T] of Object.entries(ETYPES)) {
    if (type === 'pod') continue;
    const src = MODELS[T.model]; src.updateMatrixWorld(true);
    const parts = [];
    for (const name of ['Body', 'LegL', 'LegR']) {
      const node = src.getObjectByName(name); if (!node) continue;
      const pivot = node.position.clone(); const meshes = [];
      const list = node.isMesh ? [node] : node.children.filter(c => c.isMesh);
      for (const m of list) {
        const g = m.geometry.clone(); if (m !== node) { m.updateMatrix(); g.applyMatrix4(m.matrix); }
        const mat = m.material.clone();
        if (/glow/i.test(mat.name)) { mat.color.set(0x000000); mat.emissive.copy(GLOW_RED); mat.emissiveIntensity = 7; mat.toneMapped = false; }
        else { mat.envMapIntensity = 0.7; }
        const im = new THREE.InstancedMesh(g, mat, T.cap); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; scene.add(im); meshes.push(im);
      }
      parts.push({ name, pivot, meshes });
    }
    EV[type] = parts;
  }
  haloMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({ map: radialTexture(), color: new THREE.Color(1.0, 0.12, 0.04), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 400);
  haloMesh.frustumCulled = false; haloMesh.renderOrder = 2; haloMesh.count = 0; scene.add(haloMesh);
  boltCore = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 1.8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.22, 0.08), toneMapped: false }), 600);
  boltGlow = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.02), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 600);
  for (const m of [boltCore, boltGlow]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
  S.waveT = 6; S.flags = {}; S.reinforceT = 75; S.insideT = 0;
}
function cellPos(k) { return [G.X0 + (k % G.W + 0.5) * G.CS, G.Z0 + (((k / G.W) | 0) + 0.5) * G.CS]; }
function spawnEnemy(type, x, z, extra = {}) {
  const T = ETYPES[type];
  if (enemies.filter(e => e.type === type).length >= T.cap) return null;
  const e = Object.assign({ type, pos: new V3(x, T.air ? 30 : 0, z), yaw: Math.atan2(-(FOB.z - z), FOB.x - x), hp: T.hp, alive: true, cd: rnd(0.5, 2), burst: 3, tt: rnd(0, 0.5),
    target: null, goal: null, phase: rnd(0, TAU), moving: false, lane: (Math.random() * 3) | 0, alt: T.air ? 30 : 0 }, extra);
  enemies.push(e); return e;
}
// ---------------- drop pods and waves
function launchPod(landK, cargo) {
  // keep the pod count under its cap by clearing the oldest empty pod
  const empty = enemies.filter(e => e.type === 'pod' && e.alive && !e.falling && !(e.releaseT > 0));
  if (enemies.filter(e => e.type === 'pod' && e.alive).length >= ETYPES.pod.cap && empty.length) { const old = empty[0]; old.alive = false; scene.remove(old.rec.wrap); }
  const [x, z] = cellPos(landK);
  const rec = prepModel('alien_pod');
  const start = new V3(MS.pos.x + rnd(-300, 300), MS.pos.y - 40, MS.pos.z + rnd(-200, 200));
  const pod = spawnEnemy('pod', x, z, { rec, falling: true, t: 0, dur: rnd(4.2, 5.5), start, end: new V3(x, -0.6, z), cargo, tilt: [rnd(-0.12, 0.12), rnd(-0.12, 0.12)] });
  if (!pod) { scene.remove(rec.wrap); return; }
  pod.pos.copy(start);
}
function launchWave() {
  const alive = enemies.filter(e => e.type !== 'pod').length;
  if (alive > 110) return;
  const t = S.time, n = Math.min(4, 1 + Math.floor(t / 150));
  for (let i = 0; i < n; i++) {
    const band = !S.flags.firstPod || Math.random() < 0.65 ? S.near : S.spawns;
    const r = Math.random();
    const cargo = t > 75 && r < 0.25 ? 'walker' : t > 45 && r < 0.45 ? 'drones' : 'squad';
    launchPod(band[(Math.random() * band.length) | 0], cargo);
  }
  if (!S.flags.firstPod) { S.flags.firstPod = true; toast('CONTACT. Drop pods coming down over the Financial District.'); }
}
function podLanded(p) {
  p.falling = false; p.pos.copy(p.end);
  explosion(p.pos.x, p.pos.z, 9, true, 0.5, 0);
  decal(p.pos.x, p.pos.z, 7, '#151210');
  for (let k = 0; k < 14; k++) puff(p.pos.x + rnd(-5, 5), rnd(1, 4), p.pos.z + rnd(-5, 5), rnd(2, 4), rnd(5, 9));
  p.releaseT = 1.4;
}
function releaseCargo(p) {
  const around = (r) => freeSpot(p.pos.x + rnd(-r, r), p.pos.z + rnd(-r, r));
  if (p.cargo === 'squad') {
    const sq = { members: [], broken: 0, pod: p, lane: (Math.random() * 3) | 0 };
    const [lx, lz] = around(5); sq.leader = spawnEnemy('leader', lx, lz, { squad: sq, lane: sq.lane }); if (sq.leader) sq.members.push(sq.leader);
    for (let i = 0; i < 4; i++) { const [x, z] = around(6); const e = spawnEnemy('trooper', x, z, { squad: sq, lane: sq.lane, slot: i }); if (e) sq.members.push(e); }
    squads.push(sq);
  } else if (p.cargo === 'walker') {
    const [x, z] = around(7); spawnEnemy('walker', x, z);
    if (!S.flags.walker) { S.flags.walker = true; toast('Walker on the ground. Small arms won\'t stop it: tanks, Hellfires or air strikes.'); }
  } else {
    for (let i = 0; i < 3; i++) { const e = spawnEnemy('drone', p.pos.x + rnd(-6, 6), p.pos.z + rnd(-6, 6)); if (e) e.alt = 8 + i * 3; }
    if (!S.flags.drones) { S.flags.drones = true; toast('Drones up. They spot for the others and hunt helicopters.'); }
  }
}
// ---------------- bolts
const _q = new THREE.Quaternion(), _up = new V3(0, 1, 0);
function fireBolt(from, to, speed, dmg, splash, spread, big) {
  const d = new V3().subVectors(to, from).normalize();
  d.x += rnd(-spread, spread); d.y += rnd(-spread, spread) * 0.5; d.z += rnd(-spread, spread); d.normalize();
  if (bolts.length > 590) bolts.shift();
  bolts.push({ p: from.clone(), v: d.multiplyScalar(speed), dmg, splash, life: 3.5, big });
  particle(from.x, from.y, from.z, 0, 0, 0, 0.06, '#ff5030', big ? 0.9 : 0.4, 0);
}
function armorOf(u) { return u.type === 'soldier' ? 1 : u.model === 'm1a2' ? 0.3 : u.model === 'm2_bradley' ? 0.5 : u.model === 'hmmwv' ? 0.8 : 0.9; }
function boltImpact(b, unit) {
  const p = b.p;
  for (let k = 0; k < (b.big ? 14 : 6); k++) particle(p.x, Math.max(0.2, p.y), p.z, rnd(-4, 4), rnd(1, 5), rnd(-4, 4), rnd(0.2, 0.45), Math.random() < 0.5 ? '#ff4a2a' : '#ffb070', b.big ? 0.3 : 0.15);
  if (p.y < 1.5) decal(p.x, p.z, b.big ? 1.6 : 0.5, '#1a1311');
  if (b.splash) {
    flash(p.x, p.y + 1, p.z, 60);
    for (let k = 0; k < 4; k++) puff(p.x + rnd(-1, 1), p.y + 1, p.z + rnd(-1, 1), rnd(1, 1.8), 3);
    for (const u of units) if (u.alive && !u.boarded) { const d = Math.hypot(u.pos.x - p.x, u.pos.z - p.z, ((u.alt || 0) + 1) - p.y); if (d < b.splash + u.radius) damage(u, b.dmg * (1 - d / (b.splash + u.radius) * 0.6) * armorOf(u)); }
    if (S.wall > 0 && Math.abs(Math.hypot(p.x - FOB.x, p.z - FOB.z) - FOB_R) < b.splash) S.wall -= b.dmg * 0.00012;
  } else if (unit) damage(unit, b.dmg * armorOf(unit));
}
function updateBolts(dt) {
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i]; b.life -= dt; b.p.addScaledVector(b.v, dt);
    let hit = b.life <= 0 || b.p.y <= 0.1 || b.p.y < roofAt(b.p.x, b.p.z) - 0.2;
    let unit = null;
    if (!hit) for (const u of units) {
      if (!u.alive || u.boarded) continue;
      const cy = (u.alt || 0) + (u.type === 'soldier' ? 1.1 : 1.6);
      if (Math.abs(b.p.x - u.pos.x) < u.radius + 0.6 && Math.abs(b.p.z - u.pos.z) < u.radius + 0.6 && Math.abs(b.p.y - cy) < (u.type === 'soldier' ? 1.1 : 1.8)) { hit = true; unit = u; break; }
    }
    if (!hit && S.wall > 0 && b.p.y < 1.4) { const d = Math.hypot(b.p.x - FOB.x, b.p.z - FOB.z); if (Math.abs(d - FOB_R) < 0.7) { hit = true; S.wall -= b.dmg * 0.00008; } }
    if (hit) { boltImpact(b, unit); bolts.splice(i, 1); }
  }
  const d = FX.dummy;
  for (let i = 0; i < bolts.length; i++) {
    const b = bolts[i], s = b.big ? 2.2 : 1;
    _q.setFromUnitVectors(_up, _tmpv.copy(b.v).normalize());
    d.position.copy(b.p); d.quaternion.copy(_q); d.scale.set(s, s, s); d.updateMatrix(); boltCore.setMatrixAt(i, d.matrix);
    d.scale.set(0.35 * s, 1.1 * s, 0.35 * s); d.updateMatrix(); boltGlow.setMatrixAt(i, d.matrix);
  }
  boltCore.count = boltGlow.count = bolts.length; boltCore.instanceMatrix.needsUpdate = boltGlow.instanceMatrix.needsUpdate = true;
}
const _tmpv = new V3();
// ---------------- damage to aliens
function damageEnemy(e, amt, explosive) {
  if (!e.alive) return;
  const T = ETYPES[e.type];
  const k = explosive ? (e.type === 'walker' ? (amt >= 55 ? 1 : 0.35) : e.type === 'pod' ? 0.6 : 1) : T.armor;
  e.hp -= amt * k;
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  e.alive = false;
  const y = e.type === 'drone' ? e.alt : 1;
  if (e.type === 'walker' || e.type === 'pod') { explosion(e.pos.x, e.pos.z, 6, true, y, 0); for (let k = 0; k < 18; k++) puff(e.pos.x + rnd(-3, 3), rnd(2, 6), e.pos.z + rnd(-3, 3), rnd(2, 3.5), rnd(6, 10)); }
  else { for (let k = 0; k < 16; k++) particle(e.pos.x, y + 1, e.pos.z, rnd(-5, 5), rnd(2, 7), rnd(-5, 5), rnd(0.3, 0.8), Math.random() < 0.6 ? '#ff5a30' : '#2a2a2e', rnd(0.1, 0.3)); flash(e.pos.x, y + 1, e.pos.z, 25); decal(e.pos.x, e.pos.z, 0.9, '#141212'); }
  if (e.rec) scene.remove(e.rec.wrap);
  S.kills++;
  if (e.squad) {
    const sq = e.squad; sq.members = sq.members.filter(m => m !== e);
    if (sq.leader === e) { sq.leader = null; sq.broken = 12;
      if (!S.flags.leader) { S.flags.leader = true; toast('Squad leader down. That squad is falling back.'); } }
  }
}
function damageEnemiesIn(x, z, r, dmg, y = 0) {
  if (!dmg) return;
  for (const e of enemies) {
    if (!e.alive) continue;
    const ey = e.type === 'drone' ? e.alt : 0;
    const d = Math.hypot(e.pos.x - x, e.pos.z - z), R = r + ETYPES[e.type].r;
    if (d < R && Math.abs(ey - y) < r + 3) damageEnemy(e, dmg * (1 - d / R * 0.6), true);
  }
}
function nearestEnemy(x, z, range, needLos, airShooter) {
  let best = null, bd = range * range;
  for (const e of enemies) {
    if (!e.alive || e.falling) continue;
    const dx = e.pos.x - x, dz = e.pos.z - z, d = dx * dx + dz * dz;
    const w = e.type === 'pod' ? d * 2.5 : d; // shoot units before pods
    if (w < bd && (!needLos || e.type === 'drone' || losClear(x, z, e.pos.x, e.pos.z))) { bd = w; best = e; }
  }
  return best;
}
// ---------------- movement helpers
function flowStep(field, x, z) {
  const k = gi(x, z); if (k < 0 || field[k] <= 0) return null;
  const ci = k % G.W, cj = (k / G.W) | 0; let best = field[k], bi = -1, bj = -1;
  for (const [a, b] of NB8) { const ii = ci + a, jj = cj + b; if (ii < 0 || jj < 0 || ii >= G.W || jj >= G.H) continue; const dd = field[jj * G.W + ii]; if (dd >= 0 && dd < best) { best = dd; bi = ii; bj = jj; } }
  return bi < 0 ? null : [G.X0 + (bi + 0.5) * G.CS, G.Z0 + (bj + 0.5) * G.CS];
}
function retreatStep(x, z) {
  const k = gi(x, z); if (k < 0) return null;
  const ci = k % G.W, cj = (k / G.W) | 0; let best = G.dist[k], bi = -1, bj = -1;
  for (const [a, b] of NB8) { const ii = ci + a, jj = cj + b; if (ii < 0 || jj < 0 || ii >= G.W || jj >= G.H) continue; const dd = G.dist[jj * G.W + ii]; if (dd > best) { best = dd; bi = ii; bj = jj; } }
  return bi < 0 ? null : [G.X0 + (bi + 0.5) * G.CS, G.Z0 + (bj + 0.5) * G.CS];
}
function moveToward(e, tx, tz, speed, dt) {
  const dx = tx - e.pos.x, dz = tz - e.pos.z, L = Math.hypot(dx, dz);
  if (L < 0.3) { e.moving = false; return true; }
  const s = Math.min(L, speed * dt) / L, nx = e.pos.x + dx * s, nz = e.pos.z + dz * s;
  if (walkable(nx, nz)) { e.pos.x = nx; e.pos.z = nz; } else if (walkable(nx, e.pos.z)) e.pos.x = nx; else if (walkable(e.pos.x, nz)) e.pos.z = nz;
  e.moving = true; e.face = Math.atan2(-dz, dx);
  return false;
}
function findCover(e, t) {
  for (let n = 0; n < 14; n++) {
    const a = rnd(0, TAU), r = rnd(2, 10), x = e.pos.x + Math.cos(a) * r, z = e.pos.z + Math.sin(a) * r;
    if (!walkable(x, z)) continue;
    let near = false;
    for (const [ox, oz] of [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) { const k = gi(x + ox, z + oz); if (k >= 0 && G.block[k]) { near = true; break; } }
    if (near && losClear(x, z, t.pos.x, t.pos.z)) return [x, z];
  }
  return null;
}
function pickTarget(e, range) {
  let best = null, bd = range * range;
  for (const u of units) {
    if (!u.alive || u.boarded) continue;
    const dx = u.pos.x - e.pos.x, dz = u.pos.z - e.pos.z; let d = dx * dx + dz * dz;
    if (e.type === 'drone' && u.air && u.alt > 3) d *= 0.4; // drones hunt helicopters
    if (d > bd) continue;
    const exposedAir = u.air && u.alt > roofAt(u.pos.x, u.pos.z) + 2;
    if (e.type !== 'drone' && !exposedAir && !losClear(e.pos.x, e.pos.z, u.pos.x, u.pos.z)) continue;
    bd = d; best = u;
  }
  return best;
}
function nearestWallPoint(x, z) { let best = null, bd = Infinity; for (const p of wallPosts) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; best = p; } } return best; }
// ---------------- per-type behavior
function updateEnemies(dt) {
  S.waveT -= dt; if (S.waveT <= 0) { launchWave(); S.waveT = Math.max(13, 30 - S.time / 18); }
  for (const sq of squads) if (sq.broken > 0) sq.broken -= dt;
  const spotted = new Set();
  for (const e of enemies) if (e.alive && e.type === 'drone' && e.target) spotted.add(e.target);
  for (const e of enemies) {
    if (!e.alive) continue;
    const T = ETYPES[e.type];
    e.cd -= dt; e.tt -= dt;
    if (e.type === 'pod') {
      if (e.falling) {
        e.t += dt / e.dur; const k = Math.min(1, e.t * e.t);
        const prev = e.pos.clone(); e.pos.lerpVectors(e.start, e.end, k);
        e.vel = new V3().subVectors(e.pos, prev);
        for (let n = 0; n < 3; n++) particle(e.pos.x + rnd(-1, 1), e.pos.y + rnd(1, 4), e.pos.z + rnd(-1, 1), rnd(-2, 2), rnd(0, 3), rnd(-2, 2), rnd(0.3, 0.6), Math.random() < 0.5 ? '#ff6a2a' : '#ffc070', rnd(0.3, 0.8), 0);
        if (Math.random() < 0.6) puff(e.pos.x, e.pos.y + 3, e.pos.z, rnd(1.5, 3), rnd(4, 7));
        if (e.t >= 1) podLanded(e);
      } else if (e.releaseT > 0) { e.releaseT -= dt; if (e.releaseT <= 0) releaseCargo(e); }
      continue;
    }
    if (e.tt <= 0) { e.tt = rnd(0.4, 0.7); e.target = pickTarget(e, T.range * 1.25); }
    const t = e.target && e.target.alive && !e.target.boarded ? e.target : null;
    const dist = t ? Math.hypot(t.pos.x - e.pos.x, t.pos.z - e.pos.z) : Infinity;
    const acc = t && spotted.has(t) ? 0.5 : 1;
    const sq = e.squad, broken = sq && sq.broken > 0;
    e.moving = false;
    if (e.type === 'drone') {
      let gx, gz, galt;
      if (t) { const a = S.time * 0.6 + e.phase; gx = t.pos.x + Math.cos(a) * 30; gz = t.pos.z + Math.sin(a) * 30; galt = Math.max((t.alt || 0) + 10, 20); }
      else { gx = FOB.x + Math.cos(e.phase) * 90; gz = FOB.z - 60 + Math.sin(e.phase) * 60; galt = 32; }
      galt = Math.max(galt, roofAt(e.pos.x, e.pos.z) + 10);
      const dx = gx - e.pos.x, dz = gz - e.pos.z, L = Math.hypot(dx, dz) || 1;
      e.pos.x += dx / L * Math.min(L, T.speed * dt); e.pos.z += dz / L * Math.min(L, T.speed * dt);
      e.alt += (galt - e.alt) * Math.min(1, dt * 0.8);
      e.face = t ? Math.atan2(-(t.pos.z - e.pos.z), t.pos.x - e.pos.x) : Math.atan2(-dz, dx);
      if (t && dist < T.range && e.cd <= 0) { fireBolt(new V3(e.pos.x, e.alt - 0.3, e.pos.z), new V3(t.pos.x, (t.alt || 0) + 1, t.pos.z), 75, 4, 0, 0.04, false); e.cd = rnd(1.0, 1.5); }
    } else if (e.type === 'walker') {
      if (t && dist < T.range) {
        e.face = Math.atan2(-(t.pos.z - e.pos.z), t.pos.x - e.pos.x);
        if (dist > 70) { const s = flowStep(G.dist, e.pos.x, e.pos.z); if (s) moveToward(e, s[0], s[1], T.speed * 0.6, dt); e.face = Math.atan2(-(t.pos.z - e.pos.z), t.pos.x - e.pos.x); }
        if (e.cd <= 0 && Math.abs(angDiff(e.yaw, e.face)) < 0.25) {
          e.side = -(e.side || 1);
          const m = new V3(e.pos.x + Math.cos(e.yaw) * 3.6 - Math.sin(e.yaw) * 1.9 * e.side, 3.95, e.pos.z - Math.sin(e.yaw) * 3.6 - Math.cos(e.yaw) * 1.9 * e.side);
          fireBolt(m, new V3(t.pos.x, (t.alt || 0) + 1, t.pos.z), 55, 45, 4, 0.03 * acc, true); e.cd = 1.5;
        }
      } else {
        const s = flowStep(G.dist, e.pos.x, e.pos.z);
        if (s) moveToward(e, s[0], s[1], T.speed, dt);
        else wallAttack(e, T, true);
      }
    } else {
      // trooper or leader
      if (broken) {
        const s = retreatStep(e.pos.x, e.pos.z); if (s) moveToward(e, s[0], s[1], T.speed * 1.2, dt);
        if (t && dist < T.range && e.cd <= 0 && Math.random() < 0.3) { trooperFire(e, t, acc * 2); }
      } else if (t && dist < T.range) {
        if (!e.goal && !e.inCover && Math.random() < 0.6) e.goal = findCover(e, t);
        if (e.goal) { if (moveToward(e, e.goal[0], e.goal[1], T.speed * 1.3, dt)) { e.goal = null; e.inCover = true; } }
        if (!e.moving) e.face = Math.atan2(-(t.pos.z - e.pos.z), t.pos.x - e.pos.x);
        if (e.cd <= 0) trooperFire(e, t, acc);
      } else {
        e.inCover = false; e.goal = null;
        let tx = null, tz = null;
        const lead = sq && sq.leader && sq.leader.alive && sq.leader !== e ? sq.leader : null;
        if (lead) { const a = lead.yaw + PI + (e.slot - 1.5) * 0.7, r = 3 + (e.slot % 2) * 2; tx = lead.pos.x + Math.cos(a) * r; tz = lead.pos.z - Math.sin(a) * r; if (!walkable(tx, tz)) tx = null; }
        if (tx === null) {
          let field = e.lane >= 0 ? G.lanes[e.lane] : G.dist;
          if (e.lane >= 0 && G.lanes[e.lane][gi(e.pos.x, e.pos.z)] <= 4) { e.lane = -1; if (sq) sq.lane = -1; field = G.dist; }
          const s = flowStep(field, e.pos.x, e.pos.z); if (s) { tx = s[0]; tz = s[1]; }
        }
        if (tx !== null) moveToward(e, tx, tz, T.speed, dt);
        else wallAttack(e, T, false);
      }
    }
    // the wall holds ground units back
    if (e.type !== 'drone' && S.wall > 0) {
      const fx = e.pos.x - FOB.x, fz = e.pos.z - FOB.z, fd = Math.hypot(fx, fz), R = FOB_R + T.r;
      if (fd < R && fd > FOB_R - 8) { e.pos.x = FOB.x + fx / fd * R; e.pos.z = FOB.z + fz / fd * R; if (!t) wallAttack(e, T, e.type === 'walker'); }
    }
    if (e.face !== undefined) e.yaw += clamp(angDiff(e.yaw, e.face), -2.5 * dt, 2.5 * dt);
    if (e.moving) e.phase += dt * T.speed * (e.type === 'walker' ? 1.1 : 2.6);
  }
  // clean up the dead
  for (let i = enemies.length - 1; i >= 0; i--) if (!enemies[i].alive) enemies.splice(i, 1);
  for (let i = squads.length - 1; i >= 0; i--) if (!squads[i].members.length) squads.splice(i, 1);
  updateBolts(dt);
}
function trooperFire(e, t, acc) {
  const m = new V3(e.pos.x + Math.cos(e.yaw) * 0.9, 1.35, e.pos.z - Math.sin(e.yaw) * 0.9);
  const leader = e.type === 'leader';
  fireBolt(m, new V3(t.pos.x, (t.alt || 0) + 1.1, t.pos.z), 65, leader ? 8 : 6, 0, 0.06 * acc, false);
  e.burst--; if (e.burst > 0) e.cd = 0.17; else { e.burst = 3; e.cd = rnd(1.4, 2.4); }
}
function wallAttack(e, T, big) {
  if (Math.hypot(e.pos.x - FOB.x, e.pos.z - FOB.z) > FOB_R + 60 || e.cd > 0) return;
  if (S.wall > 0) {
    const p = nearestWallPoint(e.pos.x, e.pos.z); if (!p) return;
    e.face = Math.atan2(-(p[1] - e.pos.z), p[0] - e.pos.x);
    const m = new V3(e.pos.x, big ? 3.9 : 1.35, e.pos.z);
    fireBolt(m, new V3(p[0], 0.7, p[1]), big ? 55 : 65, big ? 55 : 9, big ? 4 : 0, 0.05, big);
    e.cd = big ? 1.4 : rnd(1.2, 2.0);
  }
}
// ---------------- drawing
function drawEnemies() {
  const counts = {}; let h = 0; const d = FX.dummy;
  for (const k in EV) counts[k] = 0;
  for (const e of enemies) {
    if (!e.alive) continue;
    const T = ETYPES[e.type];
    if (e.type === 'pod') {
      const w = e.rec.wrap; w.position.copy(e.pos);
      if (e.falling && e.vel && e.vel.lengthSq() > 1e-6) w.quaternion.setFromUnitVectors(new V3(0, -1, 0), e.vel.clone().normalize());
      else w.rotation.set(e.tilt[0], 0, e.tilt[1]);
      if (!e.falling && h < 400) { d.position.set(e.pos.x, 0.16, e.pos.z); d.rotation.set(0, 0, 0); d.scale.set(T.halo, 1, T.halo); d.updateMatrix(); haloMesh.setMatrixAt(h++, d.matrix); }
      continue;
    }
    const parts = EV[e.type], c = counts[e.type]++;
    const y = T.air ? e.alt + Math.sin(S.time * 3 + e.phase) * 0.2 : 0;
    _root.position.set(e.pos.x, y, e.pos.z); _root.rotation.set(0, e.yaw, T.air ? Math.sin(S.time * 2 + e.phase) * 0.06 : 0); _root.scale.setScalar(1);
    const sw = e.moving ? Math.sin(e.phase) * (T.legAmp || 0) : 0;
    for (const p of parts) {
      _part.position.copy(p.pivot); _part.rotation.set(0, 0, p.name === 'LegL' ? sw : p.name === 'LegR' ? -sw : 0);
      _root.updateMatrixWorld(true);
      for (const im of p.meshes) im.setMatrixAt(c, _part.matrixWorld);
    }
    if (h < 400) { const hs = T.air ? T.halo * clamp(1.4 - e.alt / 40, 0.3, 1) : T.halo; d.position.set(e.pos.x, 0.16, e.pos.z); d.rotation.set(0, 0, 0); d.scale.set(hs, 1, hs); d.updateMatrix(); haloMesh.setMatrixAt(h++, d.matrix); }
  }
  for (const k in EV) for (const p of EV[k]) for (const im of p.meshes) { im.count = counts[k]; im.instanceMatrix.needsUpdate = true; }
  haloMesh.count = h; haloMesh.instanceMatrix.needsUpdate = true;
}
// ---------------- mothership and burning city
const MS = { pos: new V3(-60, 430, -380) };
function buildMothership() {
  const g = new THREE.Group(); g.position.copy(MS.pos); scene.add(g);
  // fog is off on the mothership so it stays a looming silhouette instead of fading into the haze
  const hull = new THREE.MeshStandardMaterial({ color: sc('#16161a'), roughness: 0.6, metalness: 0.4, fog: false });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1150, 70, 660), hull); g.add(slab);
  const tiers = [[900, 30, 520, 50], [600, 26, 340, 78]];
  for (const [w, hh, dd, y] of tiers) { const t = new THREE.Mesh(new THREE.BoxGeometry(w, hh, dd), hull); t.position.y = y; g.add(t); }
  const greeble = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hull, 260); const d = new THREE.Object3D();
  for (let i = 0; i < 260; i++) { d.position.set(rnd(-560, 560), -35 - rnd(2, 10), rnd(-320, 320)); d.scale.set(rnd(10, 60), rnd(4, 18), rnd(10, 60)); d.rotation.set(0, 0, 0); d.updateMatrix(); greeble.setMatrixAt(i, d.matrix); }
  g.add(greeble);
  const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(6, 2, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.08), toneMapped: false, fog: false }), 600); let n = 0;
  for (let x = -540; x <= 540; x += 36) for (let z = -300; z <= 300; z += 40) { if (Math.random() < 0.35) continue; d.position.set(x, -36, z); d.scale.set(1, 1, 1); d.updateMatrix(); lights.setMatrixAt(n++, d.matrix); }
  lights.count = n; g.add(lights);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1100, 620).rotateX(PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.04, 0.01), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  glow.position.y = -37; g.add(glow);
  MS.group = g;
  // fires and smoke columns across the city
  S.fires = [];
  for (let n2 = 0; n2 < 400 && S.fires.length < 14; n2++) {
    const k = (Math.random() * NCELL) | 0; if (!G.land[k] || G.block[k]) continue;
    const [x, z] = cellPos(k); if (z > FOB.z - 80 || Math.hypot(x - FOB.x, z - FOB.z) < 150) continue;
    let near = false; for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) { const kk = gi(x + ox, z + oz); if (kk >= 0 && G.block[kk]) near = true; }
    if (near) { S.fires.push([x, z, rnd(0.6, 1.4)]); decal(x, z, 4, '#120f0d'); }
  }
}
function updateWorldFX(dt) {
  for (const [x, z, s] of S.fires) {
    if (Math.random() < dt * 30 * s) particle(x + rnd(-1.5, 1.5), 0.5, z + rnd(-1.5, 1.5), rnd(-0.5, 0.5), rnd(2, 5), rnd(-0.5, 0.5), rnd(0.4, 0.9), Math.random() < 0.5 ? '#ff7a20' : '#ffc050', rnd(0.3, 0.7) * s, -2);
    if (Math.random() < dt * 4 * s) puff(x + rnd(-1, 1), 3, z + rnd(-1, 1), rnd(1.5, 3) * s, rnd(7, 11));
  }
}
