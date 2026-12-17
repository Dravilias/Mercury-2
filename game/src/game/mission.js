// One mission from start to result: builds the scene from the mission and map data, runs the frame loop
// (input, AI, objectives, camera, opening shot) and resolves with the result when it ends.
import { THREE, PI, V3, clamp, $ } from '../util.js';
import { W, resetWorld } from '../state.js';
import { R, newScene, renderFrame, setQuality } from '../engine/render.js';
import { IN, endFrame, clearInput } from '../engine/input.js';
import { initFX, updateFX, particle, puff } from '../engine/fx.js';
import { AUDIO, setListener, stopLoops, silenceVoices } from '../engine/audio.js';
import { MAPS, buildMap } from '../world/maps.js';
import { ALIENS } from './defs.js';
import { initAliens, updateAliens, drawAliens, killEnemy, spawnEnemy } from './aliens.js';
import { spawnUnits, updateUnits, setActive, orderMove, regroup, transportAction, moveInput, unitDies, weaponFire } from './units.js';
import { initSupport, callSupport, updateSupport, buildFleet, updateFleet } from './support.js';
import { radio, renderHUD, buildMinimap, drawMinimap } from '../ui/hud.js';
import { rnd } from '../util.js';

const INTRO = 7;
let running = null; // { resolve, raf, last }
export const missionDebug = {};

export async function runMission(mission, roster, hooks) {
  resetWorld();
  W.mission = mission;
  const scene = W.scene = newScene(mission.tod);
  const map = W.map = buildMap(MAPS[mission.map], scene, mission.spires); W.grid = map.grid;
  await new Promise(r => setTimeout(r, 0));
  // enemy routes: to the landing zone, to three points on the perimeter; drop zones by walking distance
  const g = W.grid, fob = map.fob;
  W.flowFob = g.flow(k => { const [x, z] = g.cellPos(k); return Math.hypot(x - fob.x, z - fob.z) < map.fobR - 4; });
  W.flowLanes = map.def.lanes.map(([ox, oz]) => { const [px, pz] = g.freeSpot(fob.x + ox, fob.z + oz); return g.flow(k => { const [x, z] = g.cellPos(k); return Math.hypot(x - px, z - pz) < 10; }); });
  const B = map.def.dropBands; W.dropNear = []; W.dropFar = [];
  for (let k = 0; k < g.N; k += 3) { const d = W.flowFob[k]; if (d > B.far[0] && d < B.far[1]) W.dropFar.push(k); else if (d > B.near[0] && d <= B.near[1]) W.dropNear.push(k); }
  initFX(scene); spawnUnits(roster); buildFleet(); initSupport(); initAliens(mission);
  W.aimRing = new THREE.Mesh(new THREE.RingGeometry(2.0, 2.4, 24), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.85, depthTest: false, toneMapped: false }));
  W.aimRing.renderOrder = 5; W.aimRing.visible = false; scene.add(W.aimRing);
  W.cam.target.copy(W.active.pos); W.S.intro = INTRO;
  buildMinimap();
  R.renderer.shadowMap.needsUpdate = true;
  hooks.onStart();
  Object.assign(missionDebug, { W, killEnemy, spawnEnemy, unitDies, weaponFire, callSupport, setActive, mouse: (x, y) => { IN.mouseX = x; IN.mouseY = y; }, fire: on => { IN.lmb = on; }, tick: (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) step(dt); }, skipIntro: () => { W.S.intro = Math.min(W.S.intro, 0.001); } });
  return new Promise(resolve => {
    running = { resolve, hooks, last: performance.now(), hudT: 0, mmT: 0, fps: 0, fN: 0, fT: 0 };
    running.raf = requestAnimationFrame(frame);
  });
}
function frame(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - running.last) / 1000); running.last = now;
  step(dt);
  if (running) running.raf = requestAnimationFrame(frame);
}
export function pauseMission(p) { W.S.paused = p; if (p) clearInput(); }

function handleInput() {
  const S = W.S, a = W.active;
  for (const k of IN.presses) {
    if (S.intro > 0) { S.intro = Math.min(S.intro, 0.01); continue; }
    if (k === 'escape' || k === 'p') { running.hooks.onPause(); continue; }
    const u = W.units.find(x => x.key === k && x.alive);
    if (u) { if (S.command) W.selected = u; else setActive(u); }
    if (k === 'tab') { S.command = !S.command; W.selected = S.command ? a : null; $('mode').textContent = S.command ? 'ORDERS · WASD pans · number key picks a unit · right-click sends it · Tab returns' : ''; }
    if (k === 'g') regroup();
    if (k === 'r' && a.type === 'soldier' && a.mags > 0 && a.ammo < 30 && a.rl <= 0) a.rl = 2;
    if (k === 'f' && a.transport) transportAction(a);
    if ('zxcv'.includes(k)) callSupport(k);
    if (k === 'm') { AUDIO.voicesOn = !AUDIO.voicesOn; if (!AUDIO.voicesOn) silenceVoices(); radio(AUDIO.voicesOn ? 'Radio voices on' : 'Radio voices muted (M)'); }
    if (k === 'o') { setQuality(R.quality ? 0 : 1); radio(R.quality ? 'Quality: normal' : 'Quality: low (no shadows, coarser pixels)'); }
  }
  if (IN.rmbClick && S.command && W.selected) orderMove(W.selected, W.aim);
  const c = W.cam;
  if (IN.wheel) c.distT = clamp(c.distT * (IN.wheel > 0 ? 1.12 : 0.89), 18, 600);
  if (IN.dragX || IN.dragY) { c.az += IN.dragX * 0.006; c.el = clamp(c.el - IN.dragY * 0.004, 0.35, 1.45); }
}

function step(dt) {
  const S = W.S, intro = S.intro > 0, M = W.map, cam = W.cam;
  if (intro) { S.intro -= dt; if (S.intro <= 0) endIntro(); }
  if (!S.paused) handleInput();
  if (!S.paused && !S.over) {
    if (!intro) {
      S.time += dt;
      // aim: the ground point under the cursor; drones fly well above the ground, so the cursor snaps to a drone it covers
      const ray = new THREE.Raycaster(); ray.setFromCamera({ x: IN.mouseX, y: IN.mouseY }, R.camera); ray.ray.intersectPlane(new THREE.Plane(new V3(0, 1, 0), 0), W.aim);
      let lock = null, ld = Infinity; const p = new V3();
      for (const e of W.enemies) if (e.alive && (e.type === 'drone' || e.type === 'recon')) { const d = ray.ray.distanceToPoint(p.set(e.pos.x, e.alt, e.pos.z)); if (d < ALIENS[e.type].r + 2.5 && d < ld) { ld = d; lock = e; } }
      if (lock) { W.aim.set(lock.pos.x, 0, lock.pos.z); W.aimRing.position.set(lock.pos.x, lock.alt, lock.pos.z); W.aimRing.quaternion.copy(R.camera.quaternion); }
      W.aimRing.visible = !!lock;
      updateAliens(dt); updateUnits(dt); updateSupport(dt); reinforce(dt); objectives(dt); callouts();
    }
    for (const [x, z, s] of W.fires) {
      if (Math.random() < dt * 12 * s) particle(x + rnd(-1.5, 1.5), 0.5, z + rnd(-1.5, 1.5), rnd(-0.5, 0.5), rnd(2, 5), rnd(-0.5, 0.5), rnd(0.4, 0.9), Math.random() < 0.5 ? '#ff7a20' : '#ffc050', rnd(0.3, 0.7) * s, -2);
      if (Math.random() < dt * 2 * s) puff(x + rnd(-1, 1), 3, z + rnd(-1, 1), rnd(1.5, 3) * s, rnd(7, 11));
    }
    updateFleet(W.mission.objective.type === 'evac' && S.wall > 0);
  }
  updateFX(S.paused ? 0 : dt);
  drawAliens();
  // camera: the opening shot sweeps in from the fleet; then it follows the controlled unit (or pans in orders mode)
  const a = W.active;
  if (intro) {
    const k = 1 - Math.max(0, S.intro) / INTRO, e = k * k * (3 - 2 * k);
    cam.target.lerpVectors(new V3(...M.def.introFrom), new V3(a.pos.x, 0, a.pos.z), e);
    cam.dist = 340 + (cam.distT - 340) * e; cam.el = 0.22 + (0.92 - 0.22) * e; cam.az = (PI - 1.6) + 1.05 * e;
  } else if (S.command) { const [vx, vz] = moveInput(); cam.target.x += vx * cam.dist * 1.2 * dt; cam.target.z += vz * cam.dist * 1.2 * dt; }
  else { const t = new V3(a.pos.x, (a.alt || 0) * 0.7, a.pos.z); if (a.air) t.add(new V3(a.vx, 0, a.vz).multiplyScalar(0.5)); cam.target.lerp(t, Math.min(1, dt * 5)); }
  if (!intro) cam.dist += (cam.distT - cam.dist) * Math.min(1, dt * 4);
  cam.shake = Math.max(0, cam.shake - dt * 2);
  setListener(cam.target.x, cam.target.z, cam.dist);
  renderFrame(cam);
  endFrame();
  if (!running) return;
  running.fN++; running.fT += dt; if (running.fT >= 1) { running.fps = Math.round(running.fN / running.fT); running.fN = 0; running.fT = 0; }
  running.hudT -= dt; if (running.hudT <= 0 && !intro) { renderHUD(running.fps); running.hudT = 0.3; }
  running.mmT -= dt; if (running.mmT <= 0 && !intro) { drawMinimap(); running.mmT = 0.25; }
}
function endIntro() {
  const S = W.S; S.intro = 0; W.cam.dist = W.cam.distT; W.cam.el = 0.92; W.cam.az = PI - 0.55; W.cam.target.copy(W.active.pos);
  running.hooks.onIntroEnd();
  radio(W.mission.briefing[1], 'hq', W.mission.intro, 3);
}

// ---------- objectives, breach, win and loss
function objectives(dt) {
  const S = W.S, M = W.map, ob = W.mission.objective;
  if (ob.type === 'evac' && S.wall > 0) S.evac += dt * ob.rate;
  if (S.wall <= 0) { // breached: the last ferry waits 45 s; if they hold the landing zone before that, it is over
    if (S.breachT === undefined) S.breachT = 45;
    S.breachT -= dt;
    let inside = 0; for (const e of W.enemies) if (e.alive && /trooper|leader|walker/.test(e.type) && Math.hypot(e.pos.x - M.fob.x, e.pos.z - M.fob.z) < M.fobR - 4) inside++;
    S.insideT = inside >= 5 ? (S.insideT || 0) + dt : 0;
    if (S.insideT > 5) return end(false, 'The machines overran the landing zone.');
    if (S.breachT <= 0) return end(false, ob.type === 'evac' ? 'The perimeter broke and the last ferry had to leave.' : 'The perimeter broke behind you.');
  }
  S.wall = Math.max(0, S.wall); M.wallMesh.visible = S.wall > 0;
  if (!W.units.some(u => u.alive && !u.boarded)) return end(false, 'Every unit is down.');
  if (ob.type === 'evac' && S.evac >= ob.goal) return end(true);
  if (ob.type === 'destroy' && S.spiresLeft <= 0) return end(true);
}
function reinforce(dt) {
  const S = W.S; S.reinforceT = (S.reinforceT ?? 70) - dt; if (S.reinforceT > 0) return; S.reinforceT = 70;
  let n = 0;
  for (const s of W.squad) if (!s.alive) { const [x, z] = W.grid.freeSpot(W.map.fob.x - 6 + rnd(-4, 4), W.map.fob.z + 12 + rnd(-4, 4)); Object.assign(s, { alive: true, hp: s.max, ordered: null }); s.pos.set(x, 0, z); s.guard = s.pos.clone(); s.rec.wrap.rotation.z = 0; s.rec.wrap.position.y = 0; s.rec.wrap.visible = true; n++; }
  if (n) radio(`${n} Marine${n > 1 ? 's' : ''} came ashore as reinforcements.`, 'hq', 'Reinforcements ashore.', 1);
}
function callouts() {
  const S = W.S, f = S.flags, m = W.mission;
  if (!f.w50 && S.wall < 0.5) { f.w50 = true; radio('Perimeter at half strength. Push them back from the wall.', 'hq', 'Perimeter is at half! Push them back!', 3); }
  if (!f.w20 && S.wall < 0.2) { f.w20 = true; radio('The perimeter is about to fail.', 'hq', 'The perimeter is failing!', 3); }
  if (!f.w0 && S.wall <= 0) { f.w0 = true; radio('PERIMETER BREACHED. The last ferry leaves in 45 seconds: hold the terminal.', 'hq', 'Perimeter breached! Forty five seconds. Hold the terminal!', 3); }
  if (m.objective.type === 'evac' && !f.half && S.evac > m.objective.goal / 2) { f.half = true; radio('Halfway there. The ferries keep coming.', 'hq', 'Halfway there. Keep it up.', 2); }
  if (!f.hint && S.time > 22 && S.spiresLeft > 0) { f.hint = true; radio(m.hint[0], 'hq', m.hint[1], 2); }
}
function end(win, why) {
  const S = W.S; if (S.over) return; S.over = true;
  const m = W.mission;
  radio(win ? m.win[0] : m.lose[0], 'hq', win ? m.win[1] : m.lose[1], 3);
  // what happened to each unit, for the campaign
  const units = {};
  for (const u of W.units) {
    if (u.unavailable) continue;
    const r = units[u.id] || (units[u.id] = { lost: true, kills: 0 });
    r.kills += u.kills || 0; if (u.alive) r.lost = false;
  }
  const result = { win, why, units, kills: S.kills, time: S.time, evac: S.evac };
  const r = running;
  setTimeout(() => { stopMission(); r.resolve(result); }, 2600); // let the last explosions and the radio call play out
}
export function stopMission() {
  if (!running) return;
  cancelAnimationFrame(running.raf); running = null;
  stopLoops(); clearInput();
}
export function abortMission() { const r = running; if (!r) return; W.S.over = true; stopMission(); silenceVoices(); r.resolve(null); }
