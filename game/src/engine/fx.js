// Visual effects, all instanced: spark/fire particles (small cubes), smoke puffs, scorch decals, tracer lines.
// Created per mission in the mission's scene.
import { THREE, PI, TAU, V3, rnd, sc } from '../util.js';

export const FX = {};
const PMAX = 3000, SMAX = 900, DMAX = 2000, TMAX = 600;

export function initFX(scene) {
  FX.parts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), PMAX);
  FX.parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage); FX.parts.frustumCulled = false; FX.parts.setColorAt(0, new THREE.Color()); scene.add(FX.parts); FX.P = [];
  FX.smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: sc('#5a5550'), transparent: true, opacity: 0.55, depthWrite: false, roughness: 1, flatShading: true }), SMAX);
  FX.smoke.instanceMatrix.setUsage(THREE.DynamicDrawUsage); FX.smoke.frustumCulled = false; scene.add(FX.smoke); FX.S = [];
  FX.decals = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 16).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), DMAX);
  FX.decals.frustumCulled = false; FX.dI = 0; scene.add(FX.decals);
  const d = new THREE.Object3D(); d.scale.set(0, 0, 0); d.updateMatrix(); const black = new THREE.Color(0);
  for (let i = 0; i < DMAX; i++) { FX.decals.setMatrixAt(i, d.matrix); FX.decals.setColorAt(i, black); }
  FX.trPos = new Float32Array(TMAX * 6); FX.trCol = new Float32Array(TMAX * 6); FX.T = [];
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(FX.trPos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(FX.trCol, 3));
  FX.tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  FX.tracers.frustumCulled = false; scene.add(FX.tracers);
  FX.dummy = new THREE.Object3D();
}
const colorCache = new Map();
const col = c => { if (c.isColor) return c; let v = colorCache.get(c); if (!v) colorCache.set(c, v = sc(c)); return v; };
export function particle(x, y, z, vx, vy, vz, life, color, size = 0.25, grav = 18) { if (FX.P.length < PMAX) FX.P.push({ x, y, z, vx, vy, vz, l: life, c: col(color), s: size, g: grav }); }
export function puff(x, y, z, s, life = 3) { if (FX.S.length < SMAX) FX.S.push({ x, y, z, s, l: life, L: life, r: rnd(0, TAU) }); }
export function decal(x, z, r, color) {
  const d = FX.dummy; d.position.set(x, 0.05 + (FX.dI % 50) * 0.0004, z); d.rotation.set(0, rnd(0, TAU), 0); d.scale.set(r, 1, r * rnd(0.6, 1)); d.updateMatrix();
  FX.decals.setMatrixAt(FX.dI, d.matrix); FX.decals.setColorAt(FX.dI, col(color)); FX.dI = (FX.dI + 1) % DMAX;
  FX.decals.instanceMatrix.needsUpdate = true; FX.decals.instanceColor.needsUpdate = true;
}
export function tracer(a, b, color, life = 0.06) { if (FX.T.length >= TMAX) FX.T.shift(); FX.T.push({ a: a.clone(), b: b.clone(), c: col(color), l: life, L: life }); }
export function flash(x, y, z, power) { particle(x, y, z, 0, 0, 0, 0.07, '#ffd890', Math.min(2.6, 0.5 + power / 120), 0); } // particles are cubes: keep flashes small
// the look of an explosion (damage is handled by the combat code)
export function blast(x, z, r, y = 0.5) {
  for (let k = 0; k < 18 + r * 5; k++) { const a = rnd(0, TAU), v = rnd(4, 10 + r * 2); particle(x, y + 0.5, z, Math.cos(a) * v, rnd(4, 10 + r), Math.sin(a) * v, rnd(0.3, 0.9), Math.random() < 0.5 ? '#ffd27a' : '#ff7a2a', rnd(0.2, 0.5 + r * 0.04)); }
  for (let k = 0; k < 4 + r; k++) puff(x + rnd(-r, r) / 2, y + rnd(0.5, 2), z + rnd(-r, r) / 2, rnd(1.2, 1.5 + r * 0.25), rnd(3, 6));
  flash(x, y + 3, z, 40 + r * 25);
  if (y < 2) decal(x, z, r * 0.45, '#2b2723');
}

export function updateFX(dt) {
  const d = FX.dummy;
  for (let i = FX.P.length - 1; i >= 0; i--) { const p = FX.P[i]; p.l -= dt; if (p.l <= 0) { FX.P[i] = FX.P[FX.P.length - 1]; FX.P.pop(); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.1) { p.y = 0.1; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; } }
  for (let i = 0; i < FX.P.length; i++) { const p = FX.P[i]; d.position.set(p.x, p.y, p.z); d.rotation.set(0, 0, 0); d.scale.setScalar(p.s); d.updateMatrix(); FX.parts.setMatrixAt(i, d.matrix); FX.parts.setColorAt(i, p.c); }
  FX.parts.count = FX.P.length; FX.parts.instanceMatrix.needsUpdate = true; FX.parts.instanceColor.needsUpdate = true;
  for (let i = FX.S.length - 1; i >= 0; i--) { const s = FX.S[i]; s.l -= dt; if (s.l <= 0) { FX.S[i] = FX.S[FX.S.length - 1]; FX.S.pop(); continue; } s.y += 1.6 * dt; s.x += 0.8 * dt; s.s += 0.7 * dt; }
  for (let i = 0; i < FX.S.length; i++) { const s = FX.S[i]; d.position.set(s.x, s.y, s.z); d.rotation.set(s.r, s.r, 0); d.scale.setScalar(s.s * Math.min(1, s.l / s.L * 2)); d.updateMatrix(); FX.smoke.setMatrixAt(i, d.matrix); }
  FX.smoke.count = FX.S.length; FX.smoke.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < TMAX; i++) {
    const o = i * 6;
    if (i < FX.T.length) { const t = FX.T[i]; t.l -= dt; const k = Math.max(0, t.l / t.L); FX.trPos.set([t.a.x, t.a.y, t.a.z, t.b.x, t.b.y, t.b.z], o); FX.trCol.set([t.c.r * k, t.c.g * k, t.c.b * k, t.c.r * k, t.c.g * k, t.c.b * k], o); }
    else FX.trPos.fill(0, o, o + 6);
  }
  for (let i = FX.T.length - 1; i >= 0; i--) if (FX.T[i].l <= 0) FX.T.splice(i, 1);
  FX.tracers.geometry.attributes.position.needsUpdate = true; FX.tracers.geometry.attributes.color.needsUpdate = true;
}
