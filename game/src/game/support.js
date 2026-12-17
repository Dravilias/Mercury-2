// Support called on the cursor (naval guns, A-10, Super Hornet, F-16) and the fleet offshore: the carrier with
// aircraft parked on deck, the destroyer that fires the naval guns, the ferry that carries the civilians.
import { THREE, PI, V3, rnd, sc } from '../util.js';
import { W } from '../state.js';
import { instance } from '../engine/assets.js';
import { particle, puff, flash, tracer } from '../engine/fx.js';
import { SFX } from '../engine/audio.js';
import { SUPPORT } from './defs.js';
import { boom, later } from './combat.js';
import { damageEnemiesIn } from './aliens.js';
import { radio } from '../ui/hud.js';

export function initSupport() { W.sup = {}; for (const k in SUPPORT) W.sup[k] = { t: 0 }; }

function camAxes() { const az = W.cam.az, f = new V3(-Math.cos(az), 0, -Math.sin(az)); return { f, r: new V3(-f.z, 0, f.x) }; }

export function callSupport(k) {
  const D = SUPPORT[k], s = W.sup[k];
  if (D.jet && W.S.spiresLeft > 0) { radio('Negative: the anti-air spires would shoot the jets down. Destroy them first (naval guns, Abrams, Hellfires).', 'air', 'Negative, the spire is still up. We cannot come in.', 2); return; }
  if (s.t > 0) { radio(`${D.name} ready in ${Math.ceil(s.t)} s`); return; }
  s.t = D.cd; const tx = W.aim.x, tz = W.aim.z, { r, f } = camAxes();
  marker(tx, tz, k === 'c' ? 14 : k === 'v' ? 28 : 10, k === 'c' ? 2.6 : 2.2);
  if (k === 'c') {
    const from = W.fleet.ddg.wrap.position;
    for (let n = 0; n < 6; n++) later(n * 450, () => { flash(from.x + 55, 20, from.z - 8, 300); puff(from.x + 58, 20, from.z - 8, 3, 3); SFX.tank(from.x, from.z); const x = tx + rnd(-12, 12), z = tz + rnd(-12, 12); later(2200, () => boom(x, z, 7, { edmg: 95 })); });
    radio('Destroyer firing six rounds. Splash in about two seconds.', 'navy', 'Shot, over. Splash in two.', 2);
  }
  if (k === 'z') { // gun run along the screen's horizontal axis
    const dir = r.clone();
    flyBy(D.model, tx, tz, dir, 26, 95, (t, p) => { if (t > 0.47 && t < 0.56) for (let n = 0; n < 6; n++) { const u = rnd(-55, 55), x = tx + dir.x * u + rnd(-3, 3), z = tz + dir.z * u + rnd(-3, 3);
      if (Math.random() < 0.5) particle(x, 0.5, z, rnd(-3, 3), rnd(4, 9), rnd(-3, 3), 0.5, '#ffcf6a', 0.3);
      if (n < 2) tracer(new V3(p.x + dir.x * 8, p.y - 1, p.z + dir.z * 8), new V3(x, 0.3, z), '#ffd27a', 0.05);
      damageEnemiesIn(x, z, 3, 32); if (Math.random() < 0.15) puff(x, 1, z, 1.2, 3); if (n === 0) SFX.mg(x, z); } });
    radio('A-10 inbound. Gun run across your view.', 'air', 'Hog inbound, gun run. Keep your heads down.', 2);
  }
  if (k === 'x') { const dir = f.clone(); let dropped = false; flyBy(D.model, tx, tz, dir, 34, 130, t => { if (!dropped && t > 0.47) { dropped = true; later(700, () => { boom(tx, tz, 16, { edmg: 220 }); later(250, () => boom(tx + dir.x * 14, tz + dir.z * 14, 16, { edmg: 220 })); }); } }); radio('Super Hornet off the carrier, two bombs.', 'air', 'Hornet in hot, two bombs.', 2); }
  if (k === 'v') { const dir = r.clone().negate(); let dropped = false; flyBy(D.model, tx, tz, dir, 30, 140, t => { if (!dropped && t > 0.46) { dropped = true; for (let n = 0; n < 14; n++) later(650 + n * 70, () => boom(tx + rnd(-26, 26), tz + rnd(-26, 26), 5.5, { edmg: 60 })); } }); radio('F-16 inbound with cluster bombs.', 'air', 'Viper inbound with cluster.', 2); }
}
function marker(x, z, r, life) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.92, r, 48).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: sc('#ffd27a'), transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
  m.position.set(x, 0.15, z); W.scene.add(m); W.markers.push({ m, l: life, L: life });
}
function flyBy(model, tx, tz, dir, alt, speed, onT) { const rec = instance(model), L = 1200; W.flights.push({ rec, t: 0, dur: L / speed, sx: tx - dir.x * L / 2, sz: tz - dir.z * L / 2, dir, alt, L, onT, heard: false }); }

export function updateSupport(dt) {
  for (let i = W.flights.length - 1; i >= 0; i--) {
    const f = W.flights[i]; f.t += dt; const t = f.t / f.dur;
    const dip = Math.exp(-(((t - 0.5) * 5) ** 2)); // dives in over the target, climbs out
    f.rec.wrap.position.set(f.sx + f.dir.x * f.L * t, f.alt + 70 * (1 - dip), f.sz + f.dir.z * f.L * t);
    f.rec.wrap.rotation.set(0, Math.atan2(-f.dir.z, f.dir.x), -0.35 * (t - 0.5) * 5 * dip, 'YXZ');
    if (!f.heard && t > 0.38) { f.heard = true; SFX.jet(f.rec.wrap.position.x, f.rec.wrap.position.z); }
    if (Math.abs(t - 0.5) < 0.04) W.cam.shake = Math.max(W.cam.shake, 0.25);
    f.onT(t, f.rec.wrap.position);
    if (t >= 1) { W.scene.remove(f.rec.wrap); W.flights.splice(i, 1); }
  }
  for (const k in W.sup) W.sup[k].t = Math.max(0, W.sup[k].t - dt);
  for (let i = W.markers.length - 1; i >= 0; i--) { const m = W.markers[i]; m.l -= dt; m.m.material.opacity = 0.8 * Math.max(0, m.l / m.L); if (m.l <= 0) { W.scene.remove(m.m); W.markers.splice(i, 1); } }
}

// ---------- the fleet
export function buildFleet() {
  const F = W.map.def.fleet, ship = (model, x, z, yaw, y = -1.2) => { const r = instance(model); r.wrap.position.set(x, y, z); r.wrap.rotation.y = yaw; return r; };
  const carrier = ship('cvn69', ...F.carrier), ddg = ship('ddg51', ...F.ddg), ferry = ship('civ_ferry', F.ferry[0], F.ferry[1], 0, -0.6);
  W.fleet = { carrier, ddg, ferry, dock: new V3(F.ferry[0], -0.6, F.ferry[1]) };
  // aircraft parked on deck: the deck under each spot is found by casting a ray down onto the carrier
  W.scene.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(), meshes = []; carrier.model.traverse(o => { if (o.isMesh) meshes.push(o); });
  const deckAt = (lx, lz) => { const p = carrier.wrap.localToWorld(new V3(lx, 0, lz)); rc.set(new V3(p.x, 300, p.z), new V3(0, -1, 0)); const h = rc.intersectObjects(meshes, false)[0]; return h ? h.point : null; };
  const ref = deckAt(-60, 0), deckY = ref ? ref.y : 18;
  const park = (model, lx, lz, yawLocal) => {
    const p = deckAt(lx, lz); if (!p || Math.abs(p.y - deckY) > 0.8) return; // over the edge or on the island: skip
    const r = instance(model); r.wrap.position.copy(p); r.wrap.rotation.y = carrier.wrap.rotation.y + yawLocal; carrier.wrap.attach(r.wrap);
  };
  // spots read off a ray-cast height map of the deck (carrier coordinates: +x bow, +z starboard; the island stands
  // at x -97..-60 on the starboard side, the elevators are lowered). Noses point in from the deck edge.
  for (let i = 0; i < 5; i++) park('fa18c', -90 + i * 15, -30, -PI / 2 + 0.45);
  for (let i = 0; i < 3; i++) park('fa18c', -152 + i * 14, 27, PI / 2 - 0.45);
  for (let i = 0; i < 4; i++) park('f35c_parked', 2 + i * 13, -27, -PI / 2 - 0.4);
  park('e2d', 31, 26, PI / 2 + 0.25); park('e2d', 56, 26, PI / 2 + 0.25);
}
export function updateFleet(evacActive) {
  const t = W.S.time, { carrier, ddg, ferry, dock } = W.fleet;
  carrier.wrap.position.y = -1.2 + Math.sin(t * 0.4) * 0.12; ddg.wrap.position.y = -1.2 + Math.sin(t * 0.6 + 1) * 0.2;
  // the ferry: 30 s at the terminal loading, out to sea and back (stays put when there is no evacuation)
  const f = ferry.wrap; if (!evacActive) return;
  const c = t % 110, path = k => new V3(dock.x - 700 * k * k, -0.6, dock.z + 520 * k);
  if (c < 30) { f.position.copy(dock); f.rotation.y = 0; return; }
  const out = c < 70, k = out ? (c - 30) / 40 : 1 - (c - 70) / 40, p = path(k), q = path(Math.min(1, k + 0.01)), dir = out ? q.sub(p) : p.clone().sub(q);
  f.position.copy(p); f.rotation.y = Math.atan2(-dir.z, dir.x);
}
