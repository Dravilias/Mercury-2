// Scenery builders in the look-test style: painted canvas textures, gable-roofed houses with fenced yards, low shops,
// palms and broadleaf trees, lamps, power lines, parked cars. Static pieces are merged by material at the end
// (one draw call per material). Builders register obstacles on the navigation grid.
import { THREE, PI, TAU, V3, sc } from '../util.js';
import { MODELS, SHARED } from '../engine/assets.js';

// ---------- textures and materials (shared across missions: flagged so a mission's clean-up keeps them)
function keep(x) { SHARED.add(x); return x; }
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return keep(t);
}
function noise(g, w, h, base, spread, n, size) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = (Math.random() - 0.5) * spread; g.fillStyle = `rgba(${v > 0 ? '255,255,255' : '0,0,0'},${Math.abs(v)})`; const s = size * (0.5 + Math.random()); g.fillRect(Math.random() * w, Math.random() * h, s, s); }
}
// a copy of a texture with its own repeat (the image is shared); belongs to the mission
export function retex(t, rx, ry) { const c = t.clone(); c.needsUpdate = true; c.repeat.set(rx, ry); return c; }
export const std = o => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.95, metalness: 0 }, o));
const kstd = o => keep(std(o));

let TEX = null, MAT = null;
const wallMats = {}, roofMats = {};
function initMaterials() {
  if (TEX) return;
  TEX = {
    grass: canvasTex(512, 512, (g, w, h) => { noise(g, w, h, '#7a774a', 0.10, 9000, 3);
      for (let i = 0; i < 1400; i++) { g.fillStyle = Math.random() < .55 ? 'rgba(60,72,36,.22)' : 'rgba(150,132,86,.22)'; const r = 2 + Math.random() * 6; g.fillRect(Math.random() * w, Math.random() * h, r, r * (0.6 + Math.random())); } }),
    asphalt: canvasTex(256, 256, (g, w, h) => noise(g, w, h, '#55585b', 0.08, 3000, 3)),
    sidewalk: canvasTex(128, 128, (g, w, h) => { noise(g, w, h, '#a19d93', 0.06, 600, 3); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2; for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } }),
    lot: canvasTex(256, 256, (g, w, h) => noise(g, w, h, '#a89a7a', 0.1, 1800, 6)),
    concrete: canvasTex(256, 256, (g, w, h) => { noise(g, w, h, '#9c9a93', 0.07, 1500, 4); g.strokeStyle = 'rgba(0,0,0,.14)'; g.lineWidth = 2; for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.beginPath(); g.moveTo(0, x); g.lineTo(w, x); g.stroke(); } }),
  };
  MAT = {
    fence: kstd({ color: sc('#8a7a62') }), drive: kstd({ color: sc('#8f8d88') }), chim: kstd({ color: sc('#8a4c38') }),
    line: kstd({ color: sc('#e8c33a'), roughness: 0.8 }), white: kstd({ color: sc('#e9e7df'), roughness: 0.8 }),
    leafDark: kstd({ color: sc('#3f5a2a'), flatShading: true }), leafMid: kstd({ color: sc('#4f6b31'), flatShading: true }),
    frondDark: kstd({ color: sc('#3f5a2a'), side: THREE.DoubleSide }), frondMid: kstd({ color: sc('#4f6b31'), side: THREE.DoubleSide }),
    bark: kstd({ color: sc('#7b6a50') }), pole: kstd({ color: sc('#6e6558') }), metal: kstd({ color: sc('#55595c'), roughness: 0.6 }),
    ac: kstd({ color: sc('#9a9c98') }), hesco: kstd({ color: sc('#a08f63'), roughness: 1 }), seawall: kstd({ color: sc('#7d7a72') }),
    crate: kstd({ color: sc('#6b5a38'), roughness: 0.9 }), bollard: kstd({ color: sc('#4a4d50'), roughness: 0.7 }),
    window: kstd({ color: sc('#2c3640'), roughness: 0.3 }), wire: keep(new THREE.LineBasicMaterial({ color: sc('#2a2a2a') })),
    pad: keep(new THREE.MeshBasicMaterial({ color: sc('#e8e1c4') })),
  };
}
function wallMat(c) {
  return wallMats[c] || (wallMats[c] = kstd({ roughness: 0.9, map: canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = c; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.07)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    for (const x of [14, 50, 86]) { g.fillStyle = '#e8e4d8'; g.fillRect(x - 2, 16, 24, 22); g.fillStyle = '#2c3640'; g.fillRect(x, 18, 20, 18); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x, 18, 20, 4); }
    g.fillStyle = '#5a4634'; g.fillRect(112, 28, 12, 36);
  }) }));
}
function roofMat(c) {
  return roofMats[c] || (roofMats[c] = kstd({ roughness: 0.9, map: canvasTex(64, 64, (g, w, h) => { noise(g, w, h, c, 0.08, 300, 2); g.fillStyle = 'rgba(0,0,0,.16)'; for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1); }) }));
}
export const ROOFS = ['#a65a40', '#7c6650', '#64615c', '#9a5a3e', '#585a5e'], WALLS = ['#d8cfb9', '#c9c2b0', '#b8b4a6', '#d6c7a6', '#bfb6a0'];
export const SHOPS = ['#c4b8a2', '#b7ad9b', '#bfb19a'];

// ---------- the builder: collects static meshes, registers obstacles, merges at the end
export class Builder {
  constructor(scene, grid, rng) { initMaterials(); Object.assign(this, { scene, grid, rng, statics: [] }); this.TEX = TEX; this.MAT = MAT; }
  stat(m) { m.updateMatrixWorld(true); this.statics.push(m); return m; }
  statGroup(g) { g.updateMatrixWorld(true); g.traverse(o => { if (o.isMesh) this.statics.push(o); }); }
  add(m) { this.scene.add(m); return m; }
  plane(w, d, mat, x, z, y = 0) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -PI / 2; m.position.set(x, y, z); m.receiveShadow = true; return m; }
  ground(w, d, tex, tile, x, z, y) { return this.add(this.plane(w, d, std({ map: retex(TEX[tex], Math.max(1, w / tile), Math.max(1, d / tile)) }), x, z, y)); }

  house(x, z, w, d, h, wall, roof, rot, yd = 7) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat(wall)); body.position.y = h / 2;
    const shape = new THREE.Shape(); shape.moveTo(-d / 2 - 0.5, 0); shape.lineTo(d / 2 + 0.5, 0); shape.lineTo(0, h * 0.5); shape.lineTo(-d / 2 - 0.5, 0);
    const rg = new THREE.ExtrudeGeometry(shape, { depth: w + 0.8, bevelEnabled: false }); rg.translate(0, 0, -(w + 0.8) / 2);
    const r = new THREE.Mesh(rg, roofMat(roof)); r.rotation.y = PI / 2; r.position.y = h;
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 0.8), MAT.chim); chim.position.set(w * 0.25, h + h * 0.4, d * 0.15);
    for (const m of [body, r, chim]) { m.castShadow = m.receiveShadow = true; g.add(m); }
    const fz = -d / 2 - yd; // fenced yard behind, driveway to the street side
    for (const [fx, fzz, fw, fd] of [[0, fz, w + 2, 0.12], [-(w / 2 + 1), -d / 2 - yd / 2, 0.12, yd], [w / 2 + 1, -d / 2 - yd / 2, 0.12, yd]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(fw, 1.3, fd), MAT.fence); f.position.set(fx, 0.65, fzz); f.castShadow = true; g.add(f);
    }
    const dw = new THREE.Mesh(new THREE.PlaneGeometry(3, 6), MAT.drive); dw.rotation.x = -PI / 2; dw.position.set(w / 2 + 2.2, 0.015, d / 2 - 1); dw.receiveShadow = true; g.add(dw);
    g.position.set(x, 0, z); g.rotation.y = rot; this.statGroup(g);
    this.grid.solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h * 1.4);
  }
  shop(x, z, w, d, h, wall, top) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std({ color: sc(wall), roughness: 0.9 })); b.position.set(x, h / 2, z); b.castShadow = b.receiveShadow = true; this.stat(b);
    const t = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4), std({ color: sc(top), roughness: 0.95 })); t.position.set(x, h + 0.2, z); t.castShadow = true; this.stat(t);
    for (let i = 0; i < 3; i++) { const u = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1, 1.6), MAT.ac); u.position.set(x - w / 3 + i * w / 3, h + 0.9, z + (i % 2 ? 2 : -2)); u.castShadow = true; this.stat(u); }
    for (const [px, pz, pw, pd] of [[x, z + d / 2 + 0.03, w * 0.86, 0.05], [x, z - d / 2 - 0.03, w * 0.86, 0.05], [x + w / 2 + 0.03, z, 0.05, d * 0.86], [x - w / 2 - 0.03, z, 0.05, d * 0.86]]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(pw, 1.8, pd), MAT.window); win.position.set(px, 2.2, pz); this.stat(win);
      if (h > 7) { const w2 = win.clone(); w2.position.y = 5.6; this.stat(w2); }
    }
    this.grid.solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h);
  }
  palm(x, z, h = 9) {
    const R = this.rng, t = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, h, 6), MAT.bark); t.castShadow = true; t.position.set(x, h / 2, z); t.rotation.z = (R() - 0.5) * 0.12; this.stat(t);
    for (let i = 0; i < 11; i++) {
      const a = i / 11 * TAU + R() * 0.25, len = 3.4 + R() * 0.9;
      const fg = new THREE.Shape(); fg.moveTo(0, 0); fg.quadraticCurveTo(len * 0.45, 0.55, len, 0); fg.quadraticCurveTo(len * 0.45, -0.55, 0, 0);
      const f = new THREE.Mesh(new THREE.ShapeGeometry(fg, 6), i % 2 ? MAT.frondDark : MAT.frondMid); f.castShadow = true;
      f.rotation.order = 'YZX'; f.rotation.set(-PI / 2, -a, -0.35 - R() * 0.35); f.position.set(x, h - 0.2, z); this.stat(f);
    }
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), MAT.leafDark); crown.castShadow = true; crown.position.set(x, h - 0.1, z); this.stat(crown);
  }
  oak(x, z, r = 3) {
    const R = this.rng, t = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 2.6, 6), MAT.bark); t.castShadow = true; t.position.set(x, 1.3, z); this.stat(t);
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r * (0.55 + R() * 0.3), 0), i % 2 ? MAT.leafDark : MAT.leafMid); s.castShadow = s.receiveShadow = true;
      s.position.set(x + (R() - 0.5) * r * 1.2, 3.4 + R() * r * 0.8, z + (R() - 0.5) * r * 1.2); this.stat(s);
    }
  }
  lamp(x, z, side) {
    for (const [geo, px, py, pz] of [[new THREE.CylinderGeometry(0.08, 0.1, 7, 6), x, 3.5, z], [new THREE.BoxGeometry(0.1, 0.1, 1.8), x, 6.95, z - side * 0.9], [new THREE.BoxGeometry(0.35, 0.15, 0.6), x, 6.85, z - side * 1.7]]) {
      const m = new THREE.Mesh(geo, MAT.metal); m.position.set(px, py, pz); m.castShadow = true; this.stat(m);
    }
  }
  powerLine(z, x0, x1, skip) {
    const poles = [];
    for (let x = x0; x <= x1; x += 30) {
      if (skip(x)) continue;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 10, 6), MAT.pole); p.position.set(x, 5, z); p.castShadow = true; this.stat(p);
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 2.4), MAT.pole); c.position.set(x, 9.3, z); c.castShadow = true; this.stat(c); poles.push(x);
    }
    for (let i = 0; i + 1 < poles.length; i++) for (const dz of [-1, 0, 1]) {
      const pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12; pts.push(new V3(poles[i] + (poles[i + 1] - poles[i]) * t, 9.25 - Math.sin(t * PI) * 0.8, z + dz)); }
      this.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), MAT.wire));
    }
  }
  // a parked or burnt-out city car: part of the static scenery and an obstacle
  car(name, x, z, yaw, wreck) {
    const m = MODELS[name].clone(true); m.position.set(x, 0, z); m.rotation.y = yaw;
    if (wreck) m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.22); } });
    this.statGroup(m);
    const b = new THREE.Box3().setFromObject(m); this.grid.solid(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y);
  }
  box(w, h, d, mat, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return this.stat(m); }

  // merge everything static by material: one mesh (draw call) per material
  merge() {
    const groups = new Map();
    for (const m of this.statics) { const k = m.material.uuid; if (!groups.has(k)) groups.set(k, { mat: m.material, list: [], cast: false }); const g = groups.get(k); g.list.push(m); g.cast = g.cast || m.castShadow; }
    for (const { mat, list, cast } of groups.values()) {
      const geos = list.map(m => { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrixWorld); return g; });
      const n = geos.reduce((a, g) => a + g.attributes.position.count, 0);
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
      for (const g of geos) { const c = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3); if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2); o += c; g.dispose(); }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); bg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const mesh = new THREE.Mesh(bg, mat); mesh.castShadow = cast; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.scene.add(mesh);
    }
    this.statics.length = 0;
  }
}
