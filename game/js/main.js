// Mercury 2 - Lower Manhattan prototype.
// World units are meters. +X is east, -Z is north, +Y is up. Unit models face +X.
(() => {
'use strict';
const PI = Math.PI, TAU = PI * 2, V3 = THREE.Vector3;
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };
const $ = id => document.getElementById(id);
// colors are authored in sRGB; the renderer works in linear space
const sc = c => new THREE.Color(c).convertSRGBToLinear();

// ------------------------------------------------------------------ renderer and scene
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
const SKY = sc('#aebfc8');
scene.background = new THREE.Color('#aebfc8'); // clear color is not encoded, so keep it in sRGB
scene.fog = new THREE.Fog(SKY, 500, 2600);
const camera = new THREE.PerspectiveCamera(40, 1, 1, 6000);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

scene.add(new THREE.HemisphereLight(0xdfe9f0, 0x5a5446, 0.5));
const sun = new THREE.DirectionalLight(0xfff0dc, 1.35);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -160, right: 160, top: 160, bottom: -160, near: 10, far: 900 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);
const SUNDIR = new V3(-0.42, 0.78, 0.46).normalize();
// a simple sky dome as the reflection environment, so metal and painted surfaces don't go black
(() => {
  const env = new THREE.Scene(), g = new THREE.SphereGeometry(100, 32, 16), cols = [], top = sc('#cfe0ea'), hor = sc('#b4c3c9'), bot = sc('#4a4640'), c = new THREE.Color();
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 100; if (y > 0) c.copy(hor).lerp(top, y); else c.copy(hor).lerp(bot, Math.min(1, -y * 3)); cols.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  env.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(8, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.4, 4.6) })); sunDisc.position.set(-42, 78, 46); env.add(sunDisc);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.04).texture;
})();

// ------------------------------------------------------------------ grid (navigation, building heights, land)
const G = { X0: -980, Z0: -940, CS: 2, W: 980, H: 940 };
const NCELL = G.W * G.H;
G.land = new Uint8Array(NCELL); G.block = new Uint8Array(NCELL); G.hgt = new Float32Array(NCELL); G.dist = new Int32Array(NCELL);
function gi(x, z) { const i = Math.floor((x - G.X0) / G.CS), j = Math.floor((z - G.Z0) / G.CS); return (i < 0 || j < 0 || i >= G.W || j >= G.H) ? -1 : j * G.W + i; }
function walkable(x, z) { const k = gi(x, z); return k >= 0 && G.land[k] === 1 && G.block[k] === 0; }
function roofAt(x, z) { const k = gi(x, z); return k < 0 ? 0 : G.hgt[k]; }
function raster(pts, fn) {
  let z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const j0 = Math.max(0, Math.floor((z0 - G.Z0) / G.CS)), j1 = Math.min(G.H - 1, Math.floor((z1 - G.Z0) / G.CS));
  const xs = [];
  for (let j = j0; j <= j1; j++) {
    const zc = G.Z0 + (j + 0.5) * G.CS; xs.length = 0;
    for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
      const A = pts[a], B = pts[b];
      if ((A[1] > zc) !== (B[1] > zc)) xs.push(A[0] + (zc - A[1]) * (B[0] - A[0]) / (B[1] - A[1]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - G.X0) / G.CS - 0.5)), i1 = Math.min(G.W - 1, Math.floor((xs[k + 1] - G.X0) / G.CS - 0.5));
      for (let i = i0; i <= i1; i++) fn(j * G.W + i);
    }
  }
}
function losClear(x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 1.5);
  for (let s = 1; s < n; s++) { const t = s / n; const k = gi(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); if (k >= 0 && G.block[k]) return false; }
  return true;
}

// ------------------------------------------------------------------ game state
const FOB = new V3(-670, 0, 430), FOB_R = 44; // open lawn in Battery Park
const S = {
  evac: 0, evacGoal: 15000, wall: 1, kills: 0, time: 0, over: false, paused: false,
  spawnRate: 2.5, maxZ: 1400, command: false,
};

// ------------------------------------------------------------------ loading
const loader = new THREE.GLTFLoader();
const ASSETS = ['m1a2', 'm2_bradley', 'hmmwv', 'uh60m_lowpoly', 'ah6', 'ah64d', 'mh6', 'sh60b', 'cvn69', 'ddg51', 'fa18ef', 'fa18c', 'f16d', 'a10', 'zombie_walk'];
const MODELS = {};
function setLoad(p, msg) { $('loadbar').style.width = (p * 100).toFixed(0) + '%'; if (msg) $('loadmsg').textContent = msg; }
async function loadAll() {
  setLoad(0.02, 'Loading Lower Manhattan from OpenStreetMap data');
  const map = await fetch('maps/lower_manhattan.json').then(r => r.json());
  let done = 0;
  await Promise.all(ASSETS.map(name => new Promise((res, rej) => loader.load(`assets/${name}.glb`, g => {
    MODELS[name] = g.scene; done++; setLoad(0.05 + 0.75 * done / ASSETS.length, `Loading models (${done}/${ASSETS.length})`); res();
  }, undefined, rej))));
  setLoad(0.85, 'Building the city');
  await new Promise(r => setTimeout(r, 30));
  buildWorld(map);
  setLoad(0.95, 'Plotting horde routes');
  await new Promise(r => setTimeout(r, 30));
  buildFlowField();
  for (const k in MODELS) MODELS[k].traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true;
    for (const m of [].concat(o.material)) { if (!m.metalnessMap && m.metalness > 0.4) m.metalness = 0.25; m.envMapIntensity = 0.8; } } });
}

// ------------------------------------------------------------------ world construction
let buildingMats = [];
const cutaway = { focus: { value: new V3() }, camPos: { value: new V3() }, radius: { value: 30 } };
function addCutaway(mat) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.cutFocus = cutaway.focus; sh.uniforms.cutCam = cutaway.camPos; sh.uniforms.cutR = cutaway.radius;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWPos; uniform vec3 cutFocus; uniform vec3 cutCam; uniform float cutR;`)
      .replace('void main() {', `void main() {
        vec3 ax = cutCam - cutFocus; float L = length(ax); vec3 dir = ax / L;
        float t = dot(vWPos - cutFocus, dir);
        if (t > 3.0 && t < L && vWPos.y > cutFocus.y + 3.0) {
          float r = length(vWPos - (cutFocus + dir * t));
          if (r < cutR) discard;
        }`);
  };
}
function facadeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#d8d8d8'; x.fillRect(0, 56, 64, 8);
  const g = x.createLinearGradient(0, 10, 0, 50); g.addColorStop(0, '#5a6a78'); g.addColorStop(1, '#27313a');
  x.fillStyle = g; x.fillRect(10, 12, 44, 38);
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(12, 14, 18, 34);
  x.fillStyle = '#cfcfcf'; x.fillRect(31, 12, 2, 38);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.encoding = THREE.sRGBEncoding;
  return t;
}
const PALETTE = ['#8a5a46', '#b5a891', '#a48a6a', '#8e9396', '#6d6258', '#9c7b5c', '#c2b8a6'].map(c => sc(c));
const GLASS = ['#7c93a2', '#6b7e8b', '#8aa0ab'].map(c => sc(c));
function buildWorld(map) {
  // water and land
  const water = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), new THREE.MeshStandardMaterial({ color: sc('#2c4955'), roughness: 0.28, metalness: 0.1 }));
  water.rotation.x = -PI / 2; water.position.y = -0.6; water.receiveShadow = true; scene.add(water);
  const landMat = new THREE.MeshStandardMaterial({ color: sc('#5f5d58'), roughness: 0.95 });
  for (const poly of map.land) {
    const shape = new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], -p[1])));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), landMat); m.rotation.x = -PI / 2; m.receiveShadow = true; scene.add(m);
    raster(poly, k => { G.land[k] = 1; });
  }
  const parkMat = new THREE.MeshStandardMaterial({ color: sc('#4f6a3c'), roughness: 1 });
  for (const p of map.parks) {
    if (p.p.length < 3) continue;
    const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(p.p.map(q => new THREE.Vector2(q[0], -q[1])))), parkMat);
    m.rotation.x = -PI / 2; m.position.y = 0.03; m.receiveShadow = true; scene.add(m);
  }
  // roads: flat ribbons with vertex colors
  const rp = [], rc = [], ri = [];
  const asphalt = sc('#2e3032'), paving = sc('#8b877e'), stripe = sc('#b59a3a');
  function ribbon(a, b, w, y, col) {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.01) return;
    const nx = -dz / L * w / 2, nz = dx / L * w / 2, base = rp.length / 3;
    rp.push(a[0] + nx, y, a[1] + nz, a[0] - nx, y, a[1] - nz, b[0] - nx, y, b[1] - nz, b[0] + nx, y, b[1] + nz);
    for (let i = 0; i < 4; i++) rc.push(col.r, col.g, col.b);
    ri.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  for (const r of map.roads) {
    const foot = r.k === 'footway' || r.k === 'pedestrian';
    for (let i = 0; i + 1 < r.p.length; i++) {
      ribbon(r.p[i], r.p[i + 1], r.w, foot ? 0.05 : 0.07, foot ? paving : asphalt);
      if (['primary', 'secondary', 'tertiary', 'trunk'].includes(r.k)) {
        const a = r.p[i], b = r.p[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 0; s + 3 < L; s += 9) { const t0 = s / L, t1 = (s + 3) / L; ribbon([a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1], 0.25, 0.09, stripe); }
      }
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
  rg.setIndex(ri); rg.computeVertexNormals();
  const roads = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })); roads.receiveShadow = true; scene.add(roads);
  // buildings: one merged wall mesh and one merged roof mesh
  const wp = [], wn = [], wu = [], wc = [], fp = [], fc = [], fn = [];
  const roofBits = [];
  map.buildings.forEach((b, bi) => {
    let pts = b.p; if (pts.length < 3) return;
    const h = Math.max(b.h, 4), mh = Math.min(b.mh || 0, h - 1);
    const col = (h > 90 ? GLASS[bi % GLASS.length] : PALETTE[(bi * 7) % PALETTE.length]).clone().multiplyScalar(rnd(0.88, 1.08));
    let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= pts.length; cz /= pts.length;
    let u = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length];
      const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.05) continue;
      let nx = dz / L, nz = -dx / L;
      if (((a[0] + c[0]) / 2 - cx) * nx + ((a[1] + c[1]) / 2 - cz) * nz < 0) { nx = -nx; nz = -nz; }
      const quad = [[a[0], mh, a[1], u, mh], [c[0], mh, c[1], u + L, mh], [c[0], h, c[1], u + L, h], [a[0], h, a[1], u, h]];
      // winding so the face points along (nx,nz)
      const e1 = [c[0] - a[0], 0, c[1] - a[1]], e2 = [0, h - mh, 0];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const order = (cr[0] * nx + cr[2] * nz) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      for (const k of order) { const q = quad[k]; wp.push(q[0], q[1], q[2]); wn.push(nx, 0, nz); wu.push(q[3] / 4, q[4] / 3.6); wc.push(col.r, col.g, col.b); }
      u += L;
    }
    const tri = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p[0], p[1])), []);
    const rcol = sc('#5c5f61').multiplyScalar(rnd(0.8, 1.15));
    for (const t of tri) {
      const A = pts[t[0]], B = pts[t[1]], C = pts[t[2]];
      const up = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      const ord = up < 0 ? [A, B, C] : [A, C, B];
      for (const p of ord) { fp.push(p[0], h, p[1]); fn.push(0, 1, 0); fc.push(rcol.r, rcol.g, rcol.b); }
    }
    raster(pts, k => { G.block[k] = 1; G.hgt[k] = Math.max(G.hgt[k], h); });
    if (h < 120 && Math.random() < 0.6) roofBits.push([cx, h, cz, h < 60 && Math.random() < 0.3]);
  });
  const wgeo = new THREE.BufferGeometry();
  wgeo.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wgeo.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3));
  wgeo.setAttribute('uv', new THREE.Float32BufferAttribute(wu, 2)); wgeo.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3));
  const wallMat = new THREE.MeshStandardMaterial({ map: facadeTexture(), vertexColors: true, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide });
  addCutaway(wallMat);
  const walls = new THREE.Mesh(wgeo, wallMat); walls.castShadow = walls.receiveShadow = true; scene.add(walls);
  const fgeo = new THREE.BufferGeometry();
  fgeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fgeo.setAttribute('normal', new THREE.Float32BufferAttribute(fn, 3));
  fgeo.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
  const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  addCutaway(roofMat);
  const roofs = new THREE.Mesh(fgeo, roofMat); roofs.castShadow = roofs.receiveShadow = true; scene.add(roofs);
  buildingMats = [wallMat, roofMat];
  // rooftop machinery and water towers
  const acGeo = new THREE.BoxGeometry(1, 1, 1), towerGeo = new THREE.CylinderGeometry(1.6, 1.6, 3.2, 12), capGeo = new THREE.ConeGeometry(1.75, 1.1, 12);
  const acMat = new THREE.MeshStandardMaterial({ color: sc('#8c8f90'), roughness: 0.7 }), woodMat = new THREE.MeshStandardMaterial({ color: sc('#6b5138'), roughness: 0.9 });
  addCutaway(acMat); addCutaway(woodMat);
  const ac = new THREE.InstancedMesh(acGeo, acMat, roofBits.length), tw = new THREE.InstancedMesh(towerGeo, woodMat, roofBits.length), cp = new THREE.InstancedMesh(capGeo, woodMat, roofBits.length);
  const d = new THREE.Object3D(); let nt = 0;
  roofBits.forEach(([x, h, z, tower], i) => {
    d.position.set(x + rnd(-2, 2), h + 0.7, z + rnd(-2, 2)); d.scale.set(rnd(2, 4), 1.4, rnd(1.5, 3)); d.rotation.set(0, rnd(0, PI), 0); d.updateMatrix(); ac.setMatrixAt(i, d.matrix);
    if (tower) { d.position.set(x + 3, h + 4.2, z - 2); d.scale.set(1, 1, 1); d.updateMatrix(); tw.setMatrixAt(nt, d.matrix); d.position.y = h + 6.35; d.updateMatrix(); cp.setMatrixAt(nt, d.matrix); nt++; }
  });
  tw.count = cp.count = nt;
  [ac, tw, cp].forEach(m => { m.castShadow = true; m.receiveShadow = true; scene.add(m); });
  buildFOB();
  buildMinimapBase(map);
  S.attribution = map.attribution;
}

// ------------------------------------------------------------------ FOB at the Battery
const wallPosts = [];
function buildFOB() {
  const hesco = new THREE.MeshStandardMaterial({ color: sc('#a08f63'), roughness: 1 });
  const geo = new THREE.BoxGeometry(1.1, 1.2, 1.1);
  const n = Math.round(TAU * FOB_R / 1.15);
  const im = new THREE.InstancedMesh(geo, hesco, n); let c = 0; const d = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, x = FOB.x + Math.cos(a) * FOB_R, z = FOB.z + Math.sin(a) * FOB_R;
    if (!walkable(x, z)) continue;
    d.position.set(x, 0.6, z); d.rotation.set(0, -a, 0); d.updateMatrix(); im.setMatrixAt(c++, d.matrix); wallPosts.push([x, z]);
  }
  im.count = c; im.castShadow = im.receiveShadow = true; scene.add(im); S.wallMesh = im;
  // helipad and ferry slip markers
  const pad = new THREE.Mesh(new THREE.RingGeometry(7, 7.6, 40), new THREE.MeshBasicMaterial({ color: sc('#e8e1c4') }));
  pad.rotation.x = -PI / 2; pad.position.set(FOB.x + 12, 0.1, FOB.z + 8); scene.add(pad);
  const crates = new THREE.MeshStandardMaterial({ color: sc('#6b5a38'), roughness: 0.9 });
  for (let i = 0; i < 10; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 1.2), crates); b.position.set(FOB.x - 14 + (i % 5) * 1.4, 0.5, FOB.z - 10 + Math.floor(i / 5) * 1.4); b.castShadow = b.receiveShadow = true; scene.add(b); }
}

// ------------------------------------------------------------------ flow field toward the FOB
function buildFlowField() {
  G.dist.fill(-1);
  const q = new Int32Array(NCELL); let qh = 0, qt = 0;
  for (let k = 0; k < NCELL; k++) {
    if (!G.land[k] || G.block[k]) continue;
    const i = k % G.W, j = (k / G.W) | 0, x = G.X0 + (i + .5) * G.CS, z = G.Z0 + (j + .5) * G.CS;
    if (Math.hypot(x - FOB.x, z - FOB.z) < FOB_R - 4) { G.dist[k] = 0; q[qt++] = k; }
  }
  const nb = [1, -1, G.W, -G.W, G.W + 1, G.W - 1, -G.W + 1, -G.W - 1];
  while (qh < qt) {
    const k = q[qh++], d = G.dist[k] + 1, i = k % G.W;
    for (let n = 0; n < 8; n++) {
      const kk = k + nb[n]; if (kk < 0 || kk >= NCELL) continue;
      const ii = kk % G.W; if (Math.abs(ii - i) > 1) continue;
      if (G.dist[kk] !== -1 || !G.land[kk] || G.block[kk]) continue;
      if (n >= 4 && (G.block[k + nb[n & 1 ? 1 : 0]] || G.block[k + (n < 6 ? G.W : -G.W)])) continue; // no corner cutting
      G.dist[kk] = d; q[qt++] = kk;
    }
  }
  // spawn cells: reachable street cells 450-800 m of walking from the Battery, plus a closer band for the opening wave
  S.spawns = []; S.near = [];
  for (let k = 0; k < NCELL; k += 7) { const d = G.dist[k]; if (d > 225 && d < 400) S.spawns.push(k); else if (d > 90 && d < 200) S.near.push(k); }
}

// ------------------------------------------------------------------ minimap
const mm = $('minimap'), mctx = mm.getContext('2d'); let mmBase = null;
const MM = { x0: -980, z0: -940, s: 220 / 1960 };
function buildMinimapBase(map) {
  const c = document.createElement('canvas'); c.width = c.height = 220; const x = c.getContext('2d');
  x.fillStyle = '#16313d'; x.fillRect(0, 0, 220, 220);
  const P = p => [(p[0] - MM.x0) * MM.s, (p[1] - MM.z0) * MM.s];
  const fill = (pts, col) => { x.fillStyle = col; x.beginPath(); pts.forEach((p, i) => { const q = P(p); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.closePath(); x.fill(); };
  map.land.forEach(p => fill(p, '#4a4a46')); map.parks.forEach(p => fill(p.p, '#3f5534')); map.buildings.forEach(b => fill(b.p, '#7d7a72'));
  mmBase = c;
}
function drawMinimap() {
  if (!mmBase) return;
  mctx.drawImage(mmBase, 0, 0);
  const P = (x, z) => [(x - MM.x0) * MM.s, (z - MM.z0) * MM.s];
  mctx.fillStyle = '#e05a48';
  for (let i = 0; i < Z.n; i++) { const p = P(Z.x[i], Z.z[i]); mctx.fillRect(p[0], p[1], 1.5, 1.5); }
  const f = P(FOB.x, FOB.z); mctx.strokeStyle = S.wall > 0 ? '#3fae8a' : '#d9534f'; mctx.lineWidth = 1.5; mctx.beginPath(); mctx.arc(f[0], f[1], FOB_R * MM.s, 0, TAU); mctx.stroke();
  for (const u of units) { if (!u.alive) continue; const p = P(u.pos.x, u.pos.z); mctx.fillStyle = u === active ? '#ffffff' : '#5fb4ff'; mctx.fillRect(p[0] - 2, p[1] - 2, 4, 4); }
  // camera view footprint
  const t = P(camTarget.x, camTarget.z); mctx.strokeStyle = 'rgba(255,255,255,.5)'; mctx.strokeRect(t[0] - 8, t[1] - 6, 16, 12);
}

// ------------------------------------------------------------------ effects
const FX = {};
function initFX() {
  const PMAX = 3000;
  FX.parts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), PMAX);
  FX.parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage); FX.parts.frustumCulled = false; scene.add(FX.parts); FX.P = [];
  FX.smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: sc('#7a7670'), transparent: true, opacity: 0.5, depthWrite: false, roughness: 1 }), 500);
  FX.smoke.instanceMatrix.setUsage(THREE.DynamicDrawUsage); FX.smoke.frustumCulled = false; scene.add(FX.smoke); FX.S = [];
  const DMAX = 3000;
  FX.decals = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 16).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), DMAX);
  FX.decals.frustumCulled = false; FX.dI = 0; scene.add(FX.decals);
  const d = new THREE.Object3D(); d.scale.set(0, 0, 0); d.updateMatrix(); const black = new THREE.Color(0);
  for (let i = 0; i < DMAX; i++) { FX.decals.setMatrixAt(i, d.matrix); FX.decals.setColorAt(i, black); }
  const TMAX = 600; FX.trPos = new Float32Array(TMAX * 6); FX.trCol = new Float32Array(TMAX * 6); FX.T = []; FX.TMAX = TMAX;
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(FX.trPos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(FX.trCol, 3));
  FX.tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  FX.tracers.frustumCulled = false; scene.add(FX.tracers);
  FX.lights = []; for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffb060, 0, 40, 2); scene.add(l); FX.lights.push({ l, t: 0 }); }
  FX.dummy = new THREE.Object3D();
}
function particle(x, y, z, vx, vy, vz, life, color, size = 0.25, grav = 18) { if (FX.P.length < 3000) FX.P.push({ x, y, z, vx, vy, vz, l: life, c: sc(color), s: size, g: grav }); }
function puff(x, y, z, s, life = 3) { if (FX.S.length < 500) FX.S.push({ x, y, z, s, l: life, L: life, r: rnd(0, TAU) }); }
function decal(x, z, r, color) {
  const d = FX.dummy; d.position.set(x, 0.12 + (FX.dI % 50) * 0.0004, z); d.rotation.set(0, rnd(0, TAU), 0); d.scale.set(r, 1, r * rnd(0.6, 1)); d.updateMatrix();
  FX.decals.setMatrixAt(FX.dI, d.matrix); FX.decals.setColorAt(FX.dI, sc(color)); FX.dI = (FX.dI + 1) % 3000;
  FX.decals.instanceMatrix.needsUpdate = true; FX.decals.instanceColor.needsUpdate = true;
}
function tracer(a, b, color, life = 0.06) { if (FX.T.length >= FX.TMAX) FX.T.shift(); FX.T.push({ a: a.clone(), b: b.clone(), c: sc(color), l: life, L: life }); }
function flash(x, y, z, power) { const f = FX.lights.reduce((m, o) => o.t < m.t ? o : m); f.l.position.set(x, y, z); f.l.intensity = power; f.t = 0.12; f.p = power; }
let shake = 0;
function explosion(x, z, r, dmgUnits = true, y = 0.5) {
  for (let k = 0; k < 18 + r * 5; k++) { const a = rnd(0, TAU), v = rnd(4, 10 + r * 2); particle(x, y + 0.5, z, Math.cos(a) * v, rnd(4, 10 + r), Math.sin(a) * v, rnd(0.3, 0.9), Math.random() < 0.5 ? '#ffd27a' : '#ff7a2a', rnd(0.2, 0.5 + r * 0.04)); }
  for (let k = 0; k < 4 + r; k++) puff(x + rnd(-r, r) / 2, y + rnd(0.5, 2), z + rnd(-r, r) / 2, rnd(1.2, 1.5 + r * 0.25), rnd(3, 6));
  flash(x, y + 3, z, 40 + r * 25);
  decal(x, z, r * 0.45, '#2b2723');
  killZombiesIn(x, z, r);
  if (dmgUnits) for (const u of units) if (u.alive && u.ground && Math.hypot(u.pos.x - x, u.pos.z - z) < r * 0.7) damage(u, u.type === 'soldier' ? 80 : 30);
  const dc = camTarget.distanceTo(new V3(x, 0, z)); shake = Math.max(shake, clamp(r / 6 - dc / 150, 0, 1.2));
}
function updateFX(dt) {
  const d = FX.dummy;
  for (let i = FX.P.length - 1; i >= 0; i--) { const p = FX.P[i]; p.l -= dt; if (p.l <= 0) { FX.P[i] = FX.P[FX.P.length - 1]; FX.P.pop(); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.1) { p.y = 0.1; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; } }
  for (let i = 0; i < 3000; i++) { if (i < FX.P.length) { const p = FX.P[i]; d.position.set(p.x, p.y, p.z); d.rotation.set(0, 0, 0); d.scale.setScalar(p.s); d.updateMatrix(); FX.parts.setMatrixAt(i, d.matrix); FX.parts.setColorAt(i, p.c); } else if (i < (FX.lastP || 0)) { d.scale.setScalar(0); d.updateMatrix(); FX.parts.setMatrixAt(i, d.matrix); } }
  FX.lastP = FX.P.length; FX.parts.count = Math.max(FX.P.length, 1); FX.parts.instanceMatrix.needsUpdate = true; if (FX.parts.instanceColor) FX.parts.instanceColor.needsUpdate = true;
  for (let i = FX.S.length - 1; i >= 0; i--) { const s = FX.S[i]; s.l -= dt; if (s.l <= 0) { FX.S[i] = FX.S[FX.S.length - 1]; FX.S.pop(); continue; } s.y += 1.6 * dt; s.x += 0.8 * dt; s.s += 0.7 * dt; }
  for (let i = 0; i < FX.S.length; i++) { const s = FX.S[i]; d.position.set(s.x, s.y, s.z); d.rotation.set(s.r, s.r, 0); d.scale.setScalar(s.s * Math.min(1, s.l / s.L * 2)); d.updateMatrix(); FX.smoke.setMatrixAt(i, d.matrix); }
  FX.smoke.count = FX.S.length; FX.smoke.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < FX.TMAX; i++) {
    const o = i * 6;
    if (i < FX.T.length) { const t = FX.T[i]; t.l -= dt; const k = Math.max(0, t.l / t.L); FX.trPos.set([t.a.x, t.a.y, t.a.z, t.b.x, t.b.y, t.b.z], o); FX.trCol.set([t.c.r * k, t.c.g * k, t.c.b * k, t.c.r * k, t.c.g * k, t.c.b * k], o); }
    else { FX.trPos.fill(0, o, o + 6); }
  }
  for (let i = FX.T.length - 1; i >= 0; i--) if (FX.T[i].l <= 0) FX.T.splice(i, 1);
  FX.tracers.geometry.attributes.position.needsUpdate = true; FX.tracers.geometry.attributes.color.needsUpdate = true;
  for (const f of FX.lights) { if (f.t > 0) { f.t -= dt; f.l.intensity = Math.max(0, f.p * f.t / 0.12); } else f.l.intensity = 0; }
}

// ------------------------------------------------------------------ zombies (struct of arrays + flipbook instancing)
const ZMAX = 1500;
const Z = { n: 0, x: new Float32Array(ZMAX), z: new Float32Array(ZMAX), yaw: new Float32Array(ZMAX), sp: new Float32Array(ZMAX), ph: new Float32Array(ZMAX),
  hp: new Float32Array(ZMAX), tint: new Uint8Array(ZMAX), tgt: new Array(ZMAX).fill(null), tt: new Float32Array(ZMAX), grab: new Array(ZMAX).fill(null), y: new Float32Array(ZMAX) };
let zFrames = [];
const TINTS = ['#ffffff', '#c9d4c0', '#d8c7b0', '#b7bfc4', '#e0d0c0', '#a9b59d', '#c4b2a0', '#9aa5a8'].map(c => sc(c));
function initZombies() {
  const src = MODELS.zombie_walk;
  for (let f = 0; f < 8; f++) {
    const node = src.getObjectByName('f' + f); const parts = [];
    node.updateMatrixWorld(true);
    node.traverse(o => { if (o.isMesh) {
      const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
      // the bake carries an all-black vertex color layer; drop it so the texture shows
      if (g.attributes.color) g.deleteAttribute('color');
      const mat = o.material.clone(); mat.vertexColors = false; mat.metalness = 0; mat.roughness = 0.85; mat.aoMap = null; // its AO uses a broken second UV set
      const im = new THREE.InstancedMesh(g, mat, ZMAX); im.castShadow = true; im.receiveShadow = false; im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // allocate per-instance tint before count drops to 0 (setColorAt sizes the buffer from count)
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ZMAX * 3).fill(1), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.count = 0; scene.add(im); parts.push(im);
    } });
    zFrames.push(parts);
  }
}
function spawnZombie(x, z) {
  if (Z.n >= ZMAX) return;
  const i = Z.n++;
  Z.x[i] = x; Z.z[i] = z; Z.yaw[i] = 0; Z.sp[i] = rnd(2.2, 3.8) * (Math.random() < 0.1 ? 1.7 : 1); Z.ph[i] = rnd(0, 8);
  Z.hp[i] = Math.random() < 0.15 ? 4 : 2; Z.tint[i] = (Math.random() * TINTS.length) | 0; Z.tgt[i] = null; Z.tt[i] = rnd(0, 0.5); Z.grab[i] = null; Z.y[i] = 0;
}
function removeZombie(i) {
  const j = --Z.n;
  if (Z.grab[i]) Z.grab[i].cling = Math.max(0, Z.grab[i].cling - 1);
  for (const k of ['x', 'z', 'yaw', 'sp', 'ph', 'hp', 'tint', 'tt', 'y']) Z[k][i] = Z[k][j];
  Z.tgt[i] = Z.tgt[j]; Z.grab[i] = Z.grab[j]; Z.tgt[j] = null; Z.grab[j] = null;
}
function killZombie(i) {
  decal(Z.x[i], Z.z[i], rnd(0.5, 0.9), '#4a1414');
  for (let k = 0; k < 5; k++) particle(Z.x[i], 1.1, Z.z[i], rnd(-2, 2), rnd(1, 3), rnd(-2, 2), 0.4, '#6a1a1a', 0.13);
  removeZombie(i); S.kills++;
}
function killZombiesIn(x, z, r) { for (let i = Z.n - 1; i >= 0; i--) if (Math.hypot(Z.x[i] - x, Z.z[i] - z) < r) killZombie(i); }
// spatial hash for separation and targeting
const ZH = { cs: 4, map: new Map() };
function hashZombies() { ZH.map.clear(); for (let i = 0; i < Z.n; i++) { const k = (Math.floor(Z.x[i] / ZH.cs) + 1000) * 4096 + Math.floor(Z.z[i] / ZH.cs) + 1000; let a = ZH.map.get(k); if (!a) ZH.map.set(k, a = []); a.push(i); } }
function nearestZombie(x, z, range, needLos) {
  let best = -1, bd = range * range;
  const r = Math.ceil(range / ZH.cs), cx = Math.floor(x / ZH.cs), cz = Math.floor(z / ZH.cs);
  for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    const arr = ZH.map.get((cx + a + 1000) * 4096 + cz + b + 1000); if (!arr) continue;
    for (const i of arr) { if (i >= Z.n) continue; const dx = Z.x[i] - x, dz = Z.z[i] - z, d = dx * dx + dz * dz; if (d < bd && (!needLos || losClear(x, z, Z.x[i], Z.z[i]))) { bd = d; best = i; } }
  }
  return best;
}
const NB8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function updateZombies(dt) {
  // spawning
  S.spawnAcc = (S.spawnAcc || 0) + dt * S.spawnRate;
  while (S.spawnAcc > 1) { S.spawnAcc--; if (Z.n < S.maxZ && S.spawns.length) { const k = S.spawns[(Math.random() * S.spawns.length) | 0]; spawnZombie(G.X0 + (k % G.W + rnd(0, 1)) * G.CS, G.Z0 + (((k / G.W) | 0) + rnd(0, 1)) * G.CS); } }
  hashZombies();
  const ground = units.filter(u => u.alive && (u.ground || (u.air && u.alt < 3.5)) && !u.boarded);
  for (let i = 0; i < Z.n; i++) {
    Z.ph[i] += dt * Z.sp[i] * 2.6;
    if (Z.grab[i]) { const h = Z.grab[i]; if (!h.alive) { Z.grab[i] = null; continue; } const a = i * 2.4; Z.x[i] = h.pos.x + Math.cos(a) * 1.8; Z.z[i] = h.pos.z + Math.sin(a) * 1.6; Z.y[i] = Math.max(0, h.alt - 0.6); continue; }
    Z.y[i] = 0;
    Z.tt[i] -= dt;
    if (Z.tt[i] <= 0) {
      Z.tt[i] = rnd(0.4, 0.8); Z.tgt[i] = null; let bd = 26 * 26;
      for (const u of ground) { const dx = u.pos.x - Z.x[i], dz = u.pos.z - Z.z[i], d = dx * dx + dz * dz; if (d < bd) { bd = d; Z.tgt[i] = u; } }
    }
    let dx = 0, dz = 0; const t = Z.tgt[i];
    if (t && t.alive) {
      dx = t.pos.x - Z.x[i]; dz = t.pos.z - Z.z[i]; const d = Math.hypot(dx, dz);
      if (d < t.radius + 0.7) {
        damage(t, (t.type === 'soldier' ? 20 : t.air ? 6 : 4) * dt); dx = dz = 0;
        if (t.air && t.alt < 3.5 && t.cling < 8) { Z.grab[i] = t; t.cling++; }
      }
    } else {
      const k = gi(Z.x[i], Z.z[i]);
      if (k >= 0 && G.dist[k] > 0) {
        const ci = k % G.W, cj = (k / G.W) | 0; let best = G.dist[k], bi = -1, bj = -1;
        for (const [a, b] of NB8) { const ii = ci + a, jj = cj + b; if (ii < 0 || jj < 0 || ii >= G.W || jj >= G.H) continue; const dd = G.dist[jj * G.W + ii]; if (dd >= 0 && dd < best) { best = dd; bi = ii; bj = jj; } }
        if (bi >= 0) { dx = G.X0 + (bi + 0.5) * G.CS - Z.x[i]; dz = G.Z0 + (bj + 0.5) * G.CS - Z.z[i]; }
      } else { dx = FOB.x - Z.x[i]; dz = FOB.z - Z.z[i]; }
    }
    const L = Math.hypot(dx, dz);
    if (L > 0.01) {
      const s = Z.sp[i] * dt / L, nx = Z.x[i] + dx * s, nz = Z.z[i] + dz * s;
      if (walkable(nx, nz)) { Z.x[i] = nx; Z.z[i] = nz; } else if (walkable(nx, Z.z[i])) Z.x[i] = nx; else if (walkable(Z.x[i], nz)) Z.z[i] = nz;
      Z.yaw[i] = Math.atan2(-dz, dx);
    }
    // the FOB wall holds them back and takes damage
    if (S.wall > 0) {
      const fx = Z.x[i] - FOB.x, fz = Z.z[i] - FOB.z, fd = Math.hypot(fx, fz);
      if (fd < FOB_R + 0.6 && fd > FOB_R - 6) { Z.x[i] = FOB.x + fx / fd * (FOB_R + 0.6); Z.z[i] = FOB.z + fz / fd * (FOB_R + 0.6); S.wall -= 0.0012 * dt; }
    }
  }
  // separation inside hash cells
  for (const arr of ZH.map.values()) {
    for (let a = 0; a < arr.length; a++) for (let b = a + 1; b < arr.length && b < a + 6; b++) {
      const i = arr[a], j = arr[b]; if (i >= Z.n || j >= Z.n) continue;
      const dx = Z.x[i] - Z.x[j], dz = Z.z[i] - Z.z[j], d = Math.hypot(dx, dz);
      if (d < 0.6 && d > 1e-3) { const p = (0.6 - d) / 2 / d; const ax = dx * p, az = dz * p;
        if (walkable(Z.x[i] + ax, Z.z[i] + az)) { Z.x[i] += ax; Z.z[i] += az; } if (walkable(Z.x[j] - ax, Z.z[j] - az)) { Z.x[j] -= ax; Z.z[j] -= az; } }
    }
  }
  S.wall = Math.max(0, S.wall);
}
function drawZombies() {
  const counts = new Array(8).fill(0), d = FX.dummy;
  for (let i = 0; i < Z.n; i++) {
    const f = ((Z.ph[i] | 0) % 8 + 8) % 8;
    d.position.set(Z.x[i], Z.y[i], Z.z[i]); d.rotation.set(0, Z.yaw[i], 0); d.scale.setScalar(1); d.updateMatrix();
    const c = counts[f]++;
    for (const im of zFrames[f]) { im.setMatrixAt(c, d.matrix); im.setColorAt(c, TINTS[Z.tint[i]]); }
  }
  for (let f = 0; f < 8; f++) for (const im of zFrames[f]) { im.count = counts[f]; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
}

// ------------------------------------------------------------------ combat
function damage(u, amt) { if (!u.alive) return; u.hp -= amt; if (u.hp <= 0) unitDies(u); }
function hitscan(from, to, opt) {
  // opt: range, spread, color, dmg, splash, air (shooter is airborne: ignore street walls), width
  let dx = to.x - from.x, dz = to.z - from.z;
  const a = Math.atan2(dz, dx) + rnd(-opt.spread, opt.spread); dx = Math.cos(a); dz = Math.sin(a);
  let best = opt.range;
  if (!opt.air) { for (let s = 1.5; s < best; s += 1.5) { const k = gi(from.x + dx * s, from.z + dz * s); if (k >= 0 && G.block[k]) { best = s; break; } } }
  let hit = -1; const w = opt.width || 0.45;
  const r = Math.ceil(best / ZH.cs) + 1;
  // walk the hash cells along the ray
  const seen = new Set();
  for (let s = 0; s <= best + ZH.cs; s += ZH.cs * 0.7) {
    const cx = Math.floor((from.x + dx * s) / ZH.cs), cz = Math.floor((from.z + dz * s) / ZH.cs);
    for (let a2 = -1; a2 <= 1; a2++) for (let b2 = -1; b2 <= 1; b2++) {
      const key = (cx + a2 + 1000) * 4096 + cz + b2 + 1000; if (seen.has(key)) continue; seen.add(key);
      const arr = ZH.map.get(key); if (!arr) continue;
      for (const i of arr) { if (i >= Z.n) continue; const px = Z.x[i] - from.x, pz = Z.z[i] - from.z, t = px * dx + pz * dz; if (t < 0.5 || t > best) continue; if (Math.abs(px * dz - pz * dx) < w) { best = t; hit = i; } }
    }
    if (s > best) break;
  }
  const end = new V3(from.x + dx * best, hit >= 0 ? 1.1 : (opt.air ? 0.2 : Math.max(0.2, from.y - best * 0.01)), from.z + dz * best);
  if (opt.air) end.y = hit >= 0 ? 1.1 : 0.2;
  tracer(from, end, opt.color || '#ffe9a0', opt.tl || 0.06);
  particle(from.x + dx * 0.6, from.y, from.z + dz * 0.6, 0, 0, 0, 0.05, '#fff3b0', 0.35, 0);
  if (opt.splash) explosion(end.x, end.z, opt.splash, opt.splashUnits !== false, end.y);
  else if (hit >= 0) { Z.hp[hit] -= opt.dmg || 1; particle(Z.x[hit], 1.2, Z.z[hit], rnd(-1, 1), 1, rnd(-1, 1), 0.25, '#7a1f1f', 0.15); if (Z.hp[hit] <= 0) killZombie(hit); }
  else particle(end.x, 0.2, end.z, rnd(-1, 1), 2, rnd(-1, 1), 0.2, '#c9c0a0', 0.12);
  return end;
}

// ------------------------------------------------------------------ units
const units = []; let active = null, selected = null;
function prepModel(name, opts = {}) {
  const m = MODELS[name].clone(true);
  m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const wrap = new THREE.Group(); wrap.add(m); scene.add(wrap);
  const box = new THREE.Box3().setFromObject(m); const size = box.getSize(new V3());
  return { wrap, model: m, size, box };
}
// find the main and tail rotor meshes on a helicopter model and pivot them about their own centers
function rigRotors(rec) {
  const meshes = []; rec.model.updateMatrixWorld(true);
  rec.model.traverse(o => { if (o.isMesh) { const b = new THREE.Box3().setFromObject(o); meshes.push({ o, b, s: b.getSize(new V3()), c: b.getCenter(new V3()) }); } });
  const L = rec.size.x, H = rec.size.y, top = rec.box.max.y;
  let main = meshes.filter(m => m.s.y < 1.2 && Math.max(m.s.x, m.s.z) > 0.6 * L && m.c.y > rec.box.min.y + 0.55 * H).sort((a, b) => b.s.x * b.s.z - a.s.x * a.s.z)[0];
  let tail = meshes.filter(m => m !== main && m.c.x < rec.box.min.x + 0.22 * L && m.s.z < 0.8 && Math.max(m.s.x, m.s.y) > 0.9 && Math.max(m.s.x, m.s.y) < 4).sort((a, b) => a.c.x - b.c.x)[0];
  const pivot = (m) => { const p = new THREE.Group(); const parent = m.o.parent; parent.updateMatrixWorld(true);
    const local = parent.worldToLocal(m.c.clone()); p.position.copy(local); parent.add(p); p.attach(m.o); return p; };
  rec.mainRotor = main ? pivot(main) : null;
  rec.tailRotor = tail ? pivot(tail) : null;
  if (!main) { const disc = new THREE.Mesh(new THREE.CircleGeometry(0.45 * L, 32), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.2, depthWrite: false })); disc.rotation.x = -PI / 2; disc.position.set(0, top - 0.3, 0); rec.wrap.add(disc); }
}
// find a turret mesh on a ground vehicle (named "turret", else the highest mesh with a long barrel)
function rigTurret(rec) {
  const meshes = []; rec.model.updateMatrixWorld(true);
  rec.model.traverse(o => { if (o.isMesh) { const b = new THREE.Box3().setFromObject(o); meshes.push({ o, b, s: b.getSize(new V3()), c: b.getCenter(new V3()) }); } });
  let t = meshes.find(m => /turret/i.test(m.o.name));
  if (!t) t = meshes.filter(m => m.b.max.x > rec.box.max.x - 0.3 && m.c.y > rec.box.min.y + 0.55 * rec.size.y).sort((a, b) => b.c.y - a.c.y)[0];
  if (!t) return;
  const parent = t.o.parent; const p = new THREE.Group(); const c = t.c.clone(); c.x = Math.min(c.x, 0.5); p.position.copy(parent.worldToLocal(c)); parent.add(p); p.attach(t.o); rec.turret = p;
}
function makeSoldier(name, leader) {
  const g = new THREE.Group(), legs = [];
  const camo = new THREE.MeshStandardMaterial({ color: sc('#7d7559'), roughness: 0.9 }), vest = new THREE.MeshStandardMaterial({ color: sc('#5f5a43'), roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: sc('#b98d6c'), roughness: 0.8 }), helm = new THREE.MeshStandardMaterial({ color: sc('#615c45'), roughness: 0.85 }), blk = new THREE.MeshStandardMaterial({ color: sc('#1c1c1a'), roughness: 0.5 });
  const B = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); return b; };
  for (const s of [1, -1]) { const geo = new THREE.BoxGeometry(0.2, 0.85, 0.2); geo.translate(0, -0.425, 0); const l = new THREE.Mesh(geo, camo); l.position.set(0, 0.85, s * 0.12); l.castShadow = true; g.add(l); legs.push(l); }
  B(0.3, 0.6, 0.48, camo, 0, 1.12, 0); B(0.36, 0.44, 0.5, vest, 0.01, 1.16, 0); B(0.22, 0.22, 0.22, skin, 0, 1.53, 0);
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 6, 0, TAU, 0, PI / 2), helm); h.position.set(-0.01, 1.58, 0); h.castShadow = true; g.add(h);
  B(0.45, 0.12, 0.12, camo, 0.2, 1.25, 0.18); B(0.55, 0.12, 0.12, camo, 0.25, 1.25, -0.18); B(0.85, 0.07, 0.06, blk, 0.45, 1.3, -0.1);
  if (leader) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.45, 4), new THREE.MeshBasicMaterial({ color: sc('#5fb4ff') })); m.rotation.x = PI; m.position.y = 2.3; g.add(m); }
  scene.add(g); return { wrap: g, legs };
}
let nextId = 1;
function addUnit(u) { u.id = nextId++; u.alive = true; u.hp = u.max; u.cd = 0; u.cd2 = 0; u.guard = u.pos.clone(); units.push(u); return u; }
function freeSpot(x, z) { if (walkable(x, z)) return [x, z]; for (let r = 2; r < 60; r += 2) for (let a = 0; a < TAU; a += 0.4) { const X = x + Math.cos(a) * r, Zz = z + Math.sin(a) * r; if (walkable(X, Zz)) return [X, Zz]; } return [x, z]; }
function spawnUnits() {
  const squad = [];
  for (let i = 0; i < 6; i++) {
    const [x, z] = freeSpot(FOB.x - 20 + (i % 3) * 3, FOB.z - 26 + Math.floor(i / 3) * 3);
    const s = makeSoldier('', i === 0);
    squad.push(addUnit({ type: 'soldier', name: i === 0 ? 'Cpl. Reyes' : 'Marine', role: 'Rifle squad', key: i === 0 ? '1' : null, pos: new V3(x, 0, z), yaw: -PI / 2, max: 100, rec: s, radius: 0.5, ground: true, ammo: 30, mags: 8, rl: 0, walk: 0, squadIndex: i, hidden: i !== 0 }));
  }
  S.squad = squad; S.leader = squad[0];
  const veh = (key, model, name, role, dx, dz, max, extra) => { const [x, z] = freeSpot(FOB.x + dx, FOB.z + dz); const rec = prepModel(model); const u = addUnit(Object.assign({ type: 'vehicle', model, name, role, key, pos: new V3(x, 0, z), yaw: -PI / 2, tyaw: -PI / 2, spd: 0, max, rec, radius: Math.max(rec.size.x, rec.size.z) * 0.45, ground: true }, extra)); rigTurret(rec); return u; };
  veh('2', 'm1a2', 'M1A2 Abrams', 'Main battle tank', 6, -30, 1200, { gun: 'tank', maxSpd: 12, accel: 5, turn: 0.7 });
  veh('3', 'm2_bradley', 'M2 Bradley', 'Infantry fighting vehicle', 18, -24, 800, { gun: 'bradley', maxSpd: 14, accel: 6, turn: 0.9 });
  veh('4', 'hmmwv', 'Humvee', 'Gun truck', -6, -18, 350, { gun: 'm2', maxSpd: 22, accel: 9, turn: 1.4 });
  const heli = (key, model, name, role, dx, dz, max, extra) => { const [x, z] = freeSpot(FOB.x + dx, FOB.z + dz); const rec = prepModel(model); rigRotors(rec); return addUnit(Object.assign({ type: 'heli', model, name, role, key, pos: new V3(x, 0, z), alt: 0, yaw: -PI / 2, vx: 0, vz: 0, max, rec, radius: 2, air: true, cling: 0 }, extra)); };
  heli('5', 'uh60m_lowpoly', 'UH-60M Black Hawk', 'Transport, door guns', 12, 8, 500, { gun: 'doorguns', transport: true, cruise: 30 });
  heli('6', 'ah6', 'AH-6 Little Bird', 'Light attack', -14, 14, 260, { gun: 'ah6', cruise: 18 });
  heli('7', 'ah64d', 'AH-64D Apache', 'Attack helicopter', 28, 16, 700, { gun: 'apache', cruise: 35 });
  heli('8', 'mh6', 'MH-6 Little Bird', 'Snipers on the benches', -26, 2, 220, { gun: 'snipers', cruise: 22 });
  active = S.leader;
  // the fleet in the harbor
  const ship = (model, x, z, yaw) => { const r = prepModel(model); r.wrap.position.set(x, -1.5, z); r.wrap.rotation.y = yaw; return r; };
  S.carrier = ship('cvn69', -1250, 1350, 0.35);
  S.ddg = ship('ddg51', 330, 1220, -0.25);
  for (let i = 0; i < 6; i++) { const j = prepModel('fa18c'); j.wrap.position.copy(S.carrier.wrap.localToWorld(new V3(60 + i * 18, 0, -24))); j.wrap.position.y = 18.2; j.wrap.rotation.y = 0.35 + 2.4; }
  const sea = prepModel('sh60b'); rigRotors(sea); S.seahawk = sea;
}
function unitDies(u) {
  u.alive = false; u.hp = 0;
  if (u.type === 'soldier') { u.rec.wrap.rotation.z = PI / 2; u.rec.wrap.position.y = 0.25; decal(u.pos.x, u.pos.z, 0.9, '#4a1414'); }
  else { explosion(u.pos.x, u.pos.z, 4, false, (u.alt || 0) + 1); for (let k = 0; k < 20; k++) puff(u.pos.x + rnd(-2, 2), (u.alt || 0) + 2, u.pos.z + rnd(-2, 2), 2, 8);
    u.rec.wrap.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.25); } });
    if (u.air) { u.alt = roofAt(u.pos.x, u.pos.z); u.rec.wrap.rotation.z = 0.5; } }
  for (let i = 0; i < Z.n; i++) if (Z.grab[i] === u) Z.grab[i] = null;
  if (u.carrying) { u.carrying = false; for (const s of S.squad) if (s.alive && s.boarded) { s.boarded = false; damage(s, 999); } }
  toast(`${u.name} lost`);
  if (u === active) { const next = units.find(o => o.alive && o.key); if (next) setActive(next); }
}

// ------------------------------------------------------------------ input
const keys = {}; let mouseX = 0, mouseY = 0, lmb = false, rmb = false, mmb = false; const aim = new V3();
let camAz = -PI / 2 + 0.6, camEl = 0.92, camDist = 40, camDistT = 40; const camTarget = new V3();
addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); keys[k] = true;
  if (S.over) return;
  const byKey = units.find(u => u.key === k);
  if (byKey) { if (S.command) { selected = byKey; renderUnits(); } else setActive(byKey); }
  if (k === 'tab') { e.preventDefault(); S.command = !S.command; selected = S.command ? active : null; $('mode').textContent = S.command ? 'COMMAND MODE · number key selects · right-click orders a move · Tab returns' : ''; renderUnits(); }
  if (k === 'r' && active && active.type === 'soldier' && active.mags > 0 && active.ammo < 30 && active.rl <= 0) active.rl = 2;
  if (k === 'f' && active && active.transport) transportAction(active);
  if (k === 'p' || k === 'escape') { S.paused = !S.paused; $('mode').textContent = S.paused ? 'PAUSED · P to resume' : (S.command ? 'COMMAND MODE' : ''); }
  if ('zxcv'.includes(k)) callSupport(k);
  if ([' ', 'w', 'a', 's', 'd', 'q', 'e'].includes(k)) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('mousemove', e => { if (mmb) { camAz -= e.movementX * 0.006; camEl = clamp(camEl - e.movementY * 0.004, 0.35, 1.45); } mouseX = e.clientX / innerWidth * 2 - 1; mouseY = -(e.clientY / innerHeight) * 2 + 1; });
canvas.addEventListener('mousedown', e => { if (e.button === 0) lmb = true; if (e.button === 1) { mmb = true; e.preventDefault(); } if (e.button === 2) { rmb = true; if (S.command && selected) orderMove(selected); } });
addEventListener('mouseup', e => { if (e.button === 0) lmb = false; if (e.button === 1) mmb = false; if (e.button === 2) rmb = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { camDistT = clamp(camDistT * (e.deltaY > 0 ? 1.12 : 0.89), 14, 420); e.preventDefault(); }, { passive: false });
const ray = new THREE.Raycaster(), gplane = new THREE.Plane(new V3(0, 1, 0), 0);
function setActive(u) { if (!u.alive) return; active = u; camDistT = u.type === 'soldier' ? 38 : u.type === 'vehicle' ? 60 : 85; renderUnits(); }
function orderMove(u) { u.guard = aim.clone(); u.ordered = true; toast(`${u.name}: moving`); }
function camAxes() { const f = new V3(-Math.cos(camAz), 0, -Math.sin(camAz)); const r = new V3(-f.z, 0, f.x); return { f, r }; }
function moveInput() { const { f, r } = camAxes(); let a = (keys.w ? 1 : 0) - (keys.s ? 1 : 0), b = (keys.d ? 1 : 0) - (keys.a ? 1 : 0); const m = Math.hypot(a, b); if (!m) return [0, 0]; a /= m; b /= m; return [f.x * a + r.x * b, f.z * a + r.z * b]; }

// ------------------------------------------------------------------ support (off-map)
const SUP = { z: { name: 'A-10 gun run', cd: 40, t: 0 }, x: { name: 'F/A-18 bombs', cd: 60, t: 0 }, c: { name: 'Naval guns', cd: 30, t: 0 }, v: { name: 'F-16 cluster', cd: 75, t: 0 } };
const flights = [];
function callSupport(k) {
  const s = SUP[k]; if (s.t > 0) { toast(`${s.name} ready in ${Math.ceil(s.t)} s`); return; }
  s.t = s.cd; const tx = aim.x, tz = aim.z; const { r } = camAxes();
  if (k === 'z') { // gun run along the screen's horizontal axis
    const dir = new V3(r.x, 0, r.z); flyBy('a10', tx, tz, dir, 70, 95, (t) => { if (t > 0.42 && t < 0.62) { for (let n = 0; n < 6; n++) { const u = rnd(-60, 60); const x = tx + dir.x * u + rnd(-3, 3), z = tz + dir.z * u + rnd(-3, 3); if (Math.random() < 0.5) particle(x, 0.5, z, rnd(-3, 3), rnd(4, 9), rnd(-3, 3), 0.5, '#ffcf6a', 0.3); killZombiesIn(x, z, 2.6); if (Math.random() < 0.15) puff(x, 1, z, 1.2, 3); } } });
    toast('A-10 inbound. Gun run across your view.');
  }
  if (k === 'x') { const dir = new V3(-camAxes().f.x, 0, -camAxes().f.z).negate(); let dropped = false; flyBy('fa18ef', tx, tz, dir, 160, 120, (t) => { if (!dropped && t > 0.5) { dropped = true; setTimeout(() => { explosion(tx, tz, 16); setTimeout(() => explosion(tx + dir.x * 14, tz + dir.z * 14, 16), 250); }, 900); } }); toast('Super Hornet inbound with two bombs.'); }
  if (k === 'c') { const from = S.ddg.wrap.position; for (let n = 0; n < 6; n++) setTimeout(() => { flash(from.x, 20, from.z, 300); const x = tx + rnd(-14, 14), z = tz + rnd(-14, 14); setTimeout(() => explosion(x, z, 7), 2200); }, n * 450); toast('Destroyer firing six rounds. Splash in about 2 seconds.'); }
  if (k === 'v') { const dir = new V3(r.x, 0, r.z).negate(); let dropped = false; flyBy('f16d', tx, tz, dir, 140, 140, (t) => { if (!dropped && t > 0.5) { dropped = true; for (let n = 0; n < 14; n++) setTimeout(() => explosion(tx + rnd(-28, 28), tz + rnd(-28, 28), 5.5), 700 + n * 70); } }); toast('F-16 inbound with cluster bombs.'); }
}
function flyBy(model, tx, tz, dir, alt, speed, onT) {
  const rec = prepModel(model); const L = 1400;
  flights.push({ rec, t: 0, dur: L / speed, sx: tx - dir.x * L / 2, sz: tz - dir.z * L / 2, dir, alt, L, onT });
}
function updateFlights(dt) {
  for (let i = flights.length - 1; i >= 0; i--) {
    const f = flights[i]; f.t += dt; const t = f.t / f.dur;
    f.rec.wrap.position.set(f.sx + f.dir.x * f.L * t, f.alt + Math.sin(t * PI) * -20, f.sz + f.dir.z * f.L * t);
    f.rec.wrap.rotation.set(0, Math.atan2(-f.dir.z, f.dir.x), 0);
    f.onT(t);
    if (t >= 1) { scene.remove(f.rec.wrap); flights.splice(i, 1); }
  }
  for (const k in SUP) SUP[k].t = Math.max(0, SUP[k].t - dt);
}

// ------------------------------------------------------------------ transport
function transportAction(h) {
  if (h.alt > 2) { toast('Land first (hold Q / Ctrl to descend).'); return; }
  if (!h.carrying) {
    const near = S.squad.filter(s => s.alive && !s.boarded && s.pos.distanceTo(h.pos) < 18);
    if (!near.length) { toast('No squad within 18 m of the helicopter.'); return; }
    for (const s of near) { s.boarded = true; s.rec.wrap.visible = false; }
    h.carrying = true; toast(`${near.length} Marines aboard. F again to unload.`);
    if (active.type === 'soldier') setActive(h);
  } else {
    let n = 0; for (const s of S.squad) if (s.boarded && s.alive) { const [x, z] = freeSpot(h.pos.x + rnd(-5, 5), h.pos.z + rnd(-5, 5)); s.pos.set(x, 0, z); s.boarded = false; s.rec.wrap.visible = true; s.guard = s.pos.clone(); n++; }
    h.carrying = false; toast(`${n} Marines unloaded.`);
  }
}

// ------------------------------------------------------------------ unit updates
function weaponFire(u, tx, tz, manual, secondary) {
  const from = new V3(u.pos.x, (u.alt || 0) + 1.6, u.pos.z); const tgt = new V3(tx, 0, tz);
  const g = u.gun;
  if (u.type === 'soldier') { if (u.cd > 0 || u.rl > 0) return; if (u.ammo <= 0) { if (u.mags > 0) u.rl = 2; return; } from.y = 1.3; hitscan(from, tgt, { range: 110, spread: manual ? 0.025 : 0.06, dmg: 1 }); u.ammo--; u.cd = manual ? 0.09 : rnd(0.3, 0.7); if (!manual) u.ammo = Math.max(u.ammo, 1); return; }
  const muzzle = (dist) => { const a = u.tyaw ?? u.yaw; return new V3(u.pos.x + Math.cos(a) * dist, from.y + 0.6, u.pos.z - Math.sin(a) * dist); };
  if (g === 'tank') {
    if (secondary || !manual) { if (u.cd2 > 0) return; hitscan(muzzle(2.2), tgt, { range: 140, spread: 0.02, dmg: 2, color: sc('#ffb347') }); u.cd2 = 0.07; return; }
    if (u.cd > 0) return; const m = muzzle(7.5); m.y = 2.2; hitscan(m, tgt, { range: 400, spread: 0.003, splash: 7, color: sc('#ffd27a'), tl: 0.12 }); u.cd = 4; for (let k = 0; k < 10; k++) puff(m.x, m.y, m.z, rnd(0.6, 1.3), 2); flash(m.x, m.y, m.z, 120); return;
  }
  if (g === 'bradley') { if (u.cd > 0) return; const m = muzzle(4); hitscan(m, tgt, { range: 200, spread: 0.012, splash: 2.6, color: sc('#ffc25a'), splashUnits: false }); u.cd = 0.28; return; }
  if (g === 'm2') { if (u.cd > 0) return; hitscan(muzzle(1), tgt, { range: 140, spread: 0.03, dmg: 3, color: sc('#ffb347') }); u.cd = 0.1; return; }
  const air = { range: 220, air: true };
  if (g === 'doorguns') { if (u.cd > 0) return; hitscan(muzzle(1.5), tgt, Object.assign({}, air, { spread: 0.04, dmg: 1, color: sc('#ffb347') })); u.cd = 0.06; return; }
  if (g === 'ah6') {
    if (secondary) { if (u.cd2 > 0) return; const m = muzzle(1.5); hitscan(m, tgt, Object.assign({}, air, { spread: 0.02, splash: 5, color: sc('#fff0c0'), tl: 0.2 })); for (let k = 0; k < 4; k++) puff(m.x, m.y, m.z, 0.6, 1.5); u.cd2 = 0.4; return; }
    if (u.cd > 0) return; hitscan(muzzle(1.5), tgt, Object.assign({}, air, { spread: 0.05, dmg: 1, color: sc('#ffb347'), width: 0.7 })); u.cd = 0.03; return;
  }
  if (g === 'apache') {
    if (secondary) { if (u.cd2 > 0) return; hitscan(muzzle(2), tgt, Object.assign({}, air, { range: 500, spread: 0.002, splash: 9, color: sc('#ffffff'), tl: 0.3 })); u.cd2 = 2.2; return; }
    if (u.cd > 0) return; hitscan(muzzle(3), tgt, Object.assign({}, air, { spread: 0.015, splash: 2.4, color: sc('#ffc25a'), splashUnits: false })); u.cd = 0.13; return;
  }
  if (g === 'snipers') { if (u.cd > 0) return; hitscan(muzzle(0.5), tgt, Object.assign({}, air, { range: 300, spread: 0.004, dmg: 6, color: sc('#e8f4ff') })); u.cd = 0.55; return; }
}
function autoTarget(u, range) { const i = nearestZombie(u.pos.x, u.pos.z, range, !u.air); return i >= 0 ? [Z.x[i], Z.z[i]] : null; }
function updateUnits(dt) {
  for (const u of units) {
    if (!u.alive) continue;
    u.cd = Math.max(0, u.cd - dt); u.cd2 = Math.max(0, u.cd2 - dt);
    const ctrl = u === active && !S.command;
    if (u.type === 'soldier') updateSoldier(u, dt, ctrl);
    else if (u.type === 'vehicle') updateVehicle(u, dt, ctrl);
    else updateHeli(u, dt, ctrl);
  }
}
function updateSoldier(u, dt, ctrl) {
  if (u.boarded) { const h = units.find(o => o.carrying); if (h) u.pos.copy(h.pos); return; }
  let vx = 0, vz = 0;
  if (u.rl > 0) { u.rl -= dt; if (u.rl <= 0) { u.ammo = 30; u.mags--; } }
  if (ctrl) {
    [vx, vz] = moveInput(); u.yaw = Math.atan2(-(aim.z - u.pos.z), aim.x - u.pos.x);
    if (lmb) weaponFire(u, aim.x, aim.z, true);
  } else {
    const lead = S.leader.alive && !S.leader.boarded && active === S.leader && !S.command ? S.leader : null;
    let gx = u.guard.x, gz = u.guard.z;
    if (lead && u !== lead) { const a = u.squadIndex * 1.1 + 0.6; gx = lead.pos.x + Math.cos(a) * 3; gz = lead.pos.z + Math.sin(a) * 3; }
    const dx = gx - u.pos.x, dz = gz - u.pos.z, d = Math.hypot(dx, dz); if (d > 1.2) { vx = dx / d; vz = dz / d; }
    const t = autoTarget(u, 70); if (t) { u.yaw = Math.atan2(-(t[1] - u.pos.z), t[0] - u.pos.x); weaponFire(u, t[0], t[1], false); }
  }
  const sp = 4.2, nx = u.pos.x + vx * sp * dt, nz = u.pos.z + vz * sp * dt;
  if (walkable(nx, nz)) { u.pos.x = nx; u.pos.z = nz; } else if (walkable(nx, u.pos.z)) u.pos.x = nx; else if (walkable(u.pos.x, nz)) u.pos.z = nz;
  const moving = vx || vz; u.walk += moving ? dt * 10 : 0;
  const w = u.rec.wrap; w.position.set(u.pos.x, 0, u.pos.z); w.rotation.y = u.yaw;
  u.rec.legs[0].rotation.z = moving ? Math.sin(u.walk) * 0.6 : 0; u.rec.legs[1].rotation.z = moving ? -Math.sin(u.walk) * 0.6 : 0;
}
function updateVehicle(u, dt, ctrl) {
  let thr = 0, turn = 0, want = null;
  if (ctrl) {
    thr = (keys.w ? 1 : 0) - (keys.s ? 1 : 0); turn = (keys.a ? 1 : 0) - (keys.d ? 1 : 0);
    want = Math.atan2(-(aim.z - u.pos.z), aim.x - u.pos.x);
    if (lmb) weaponFire(u, aim.x, aim.z, true, false);
    if (rmb) weaponFire(u, aim.x, aim.z, true, true);
  } else {
    const dx = u.guard.x - u.pos.x, dz = u.guard.z - u.pos.z, d = Math.hypot(dx, dz);
    if (d > 6) { const a = Math.atan2(-dz, dx), df = angDiff(u.yaw, a); turn = clamp(df * 2, -1, 1); thr = Math.abs(df) < 0.8 ? 1 : 0.2; }
    const t = autoTarget(u, u.gun === 'tank' ? 60 : 80);
    if (t) { want = Math.atan2(-(t[1] - u.pos.z), t[0] - u.pos.x); if (Math.abs(angDiff(u.tyaw, want)) < 0.12) weaponFire(u, t[0], t[1], false, true); }
    else want = u.yaw;
  }
  if (want !== null) u.tyaw += clamp(angDiff(u.tyaw, want), -1.4 * dt, 1.4 * dt);
  u.yaw += turn * u.turn * dt * (thr < 0 ? -1 : 1);
  u.spd += thr * u.accel * dt; u.spd *= Math.pow(thr ? 0.8 : 0.3, dt); u.spd = clamp(u.spd, -u.maxSpd * 0.4, u.maxSpd);
  const nx = u.pos.x + Math.cos(u.yaw) * u.spd * dt, nz = u.pos.z - Math.sin(u.yaw) * u.spd * dt;
  const fx = nx + Math.cos(u.yaw) * u.radius * Math.sign(u.spd || 1), fz = nz - Math.sin(u.yaw) * u.radius * Math.sign(u.spd || 1);
  if (walkable(fx, fz) && walkable(nx, nz)) { u.pos.x = nx; u.pos.z = nz; } else u.spd *= -0.2;
  if (Math.abs(u.spd) > 2) for (let i = Z.n - 1; i >= 0; i--) if (Math.hypot(Z.x[i] - u.pos.x, Z.z[i] - u.pos.z) < u.radius) killZombie(i);
  const w = u.rec.wrap; w.position.set(u.pos.x, 0, u.pos.z); w.rotation.y = u.yaw;
  if (u.rec.turret) u.rec.turret.rotation.y = u.tyaw - u.yaw;
  if (Math.abs(u.spd) > 1 && Math.random() < dt * 6) puff(u.pos.x - Math.cos(u.yaw) * u.radius, 0.5, u.pos.z + Math.sin(u.yaw) * u.radius, 0.5, 1.5);
}
function updateHeli(u, dt, ctrl) {
  let ax = 0, az = 0, want = u.yaw, climb = 0;
  const floor = roofAt(u.pos.x, u.pos.z);
  if (ctrl) {
    [ax, az] = moveInput(); if (keys[' '] || keys.e) climb = 1; if (keys.q || keys.control) climb = -1;
    want = Math.atan2(-(aim.z - u.pos.z), aim.x - u.pos.x);
    if (lmb) weaponFire(u, aim.x, aim.z, true, false);
    if (rmb) weaponFire(u, aim.x, aim.z, true, true);
  } else {
    const dx = u.guard.x - u.pos.x, dz = u.guard.z - u.pos.z, d = Math.hypot(dx, dz);
    if (u.ordered || d > 8) { if (d > 4) { ax = dx / d * Math.min(1, d / 30); az = dz / d * Math.min(1, d / 30); } }
    const cruise = u.ordered || u.alt > 1 ? u.cruise : 0;
    climb = clamp((Math.max(cruise, floor + 15 * (cruise > 0)) - u.alt) * 0.3, -1, 1);
    const t = u.alt > 5 ? autoTarget(u, 160) : null;
    if (t) { want = Math.atan2(-(t[1] - u.pos.z), t[0] - u.pos.x); weaponFire(u, t[0], t[1], false, false); if (u.gun === 'apache' && Math.random() < 0.01) weaponFire(u, t[0], t[1], false, true); }
    else if (ax || az) want = Math.atan2(-az, ax);
  }
  u.yaw += clamp(angDiff(u.yaw, want), -1.5 * dt, 1.5 * dt);
  const maxV = u.gun === 'ah6' || u.gun === 'snipers' ? 32 : 28;
  u.vx += ax * 16 * dt; u.vz += az * 16 * dt; const drag = Math.pow(0.45, dt); u.vx *= drag; u.vz *= drag;
  const sp = Math.hypot(u.vx, u.vz); if (sp > maxV) { u.vx *= maxV / sp; u.vz *= maxV / sp; }
  if (u.alt < floor + 0.5 && sp > 0.5) { u.vx *= 0.5; u.vz *= 0.5; }
  const nx = clamp(u.pos.x + u.vx * dt, G.X0 + 5, -G.X0 - 5), nz = clamp(u.pos.z + u.vz * dt, G.Z0 + 5, -G.Z0 + 400);
  if (roofAt(nx, nz) > u.alt - 0.5) { u.alt = Math.min(u.alt + 18 * dt, roofAt(nx, nz) + 1); u.vx *= 0.8; u.vz *= 0.8; } else { u.pos.x = nx; u.pos.z = nz; }
  u.alt += climb * 7 * dt; u.alt -= u.cling * 0.5 * dt; damage(u, u.cling * 4 * dt);
  u.alt = clamp(u.alt, roofAt(u.pos.x, u.pos.z), 220);
  if (u.alt > 7 && u.cling) { for (let i = Z.n - 1; i >= 0; i--) if (Z.grab[i] === u) { Z.grab[i] = null; killZombie(i); } u.cling = 0; }
  const w = u.rec.wrap; w.position.set(u.pos.x, u.alt + (u.alt > 0.3 ? Math.sin(S.time * 2 + u.id) * 0.08 : 0), u.pos.z);
  const fwd = u.vx * Math.cos(u.yaw) - u.vz * Math.sin(u.yaw), side = u.vx * Math.sin(u.yaw) + u.vz * Math.cos(u.yaw);
  w.rotation.set(clamp(side * 0.012, -0.2, 0.2), u.yaw, -clamp(fwd * 0.01, -0.25, 0.25), 'YXZ');
  const spin = u.alt > 0.2 || ctrl ? 24 : 4;
  if (u.rec.mainRotor) u.rec.mainRotor.rotation.y += dt * spin;
  if (u.rec.tailRotor) u.rec.tailRotor.rotation.z += dt * spin * 2.5;
  if (u.alt < 3 && u.alt > 0.2 && Math.random() < dt * 25) particle(u.pos.x + rnd(-7, 7), 0.3, u.pos.z + rnd(-7, 7), rnd(-6, 6), rnd(0.5, 2), rnd(-6, 6), 0.6, '#8a8070', 0.18, 4);
}

// ------------------------------------------------------------------ HUD
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2600); }
function renderUnits() {
  const el = $('units'); el.innerHTML = '';
  for (const u of units) {
    if (!u.key) continue;
    const b = document.createElement('button'); b.className = 'unit' + (u.alive ? '' : ' dead') + (u === selected ? ' sel' : ''); b.setAttribute('aria-pressed', String(u === active));
    b.innerHTML = '<span class="k"></span><span><b></b><span class="sub"></span></span><span class="hp"></span>';
    b.querySelector('.k').textContent = u.key; b.querySelector('b').textContent = u.name;
    b.querySelector('.sub').textContent = u.role + (u.carrying ? ' · squad aboard' : '');
    b.querySelector('.hp').textContent = u.alive ? Math.round(u.hp / u.max * 100) + '%' : 'LOST';
    b.onclick = () => { if (S.command) { selected = u; renderUnits(); } else setActive(u); };
    el.appendChild(b);
  }
}
const KEYS = {
  soldier: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · mouse aim · <kbd>LMB</kbd> fire · <kbd>R</kbd> reload. Your squad follows you.',
  vehicle: '<kbd>W</kbd>/<kbd>S</kbd> drive · <kbd>A</kbd>/<kbd>D</kbd> steer · mouse aims the turret · <kbd>LMB</kbd> main weapon · <kbd>RMB</kbd> machine gun. Drive over zombies to crush them.',
  heli: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly · <kbd>Space</kbd>/<kbd>E</kbd> climb · <kbd>Q</kbd>/<kbd>Ctrl</kbd> descend · nose follows mouse · <kbd>LMB</kbd> guns · <kbd>RMB</kbd> rockets/missiles. Below 3.5 m the horde grabs the skids.',
};
function hud() {
  const u = active;
  let k = KEYS[u.type]; if (u.transport) k += ' <kbd>F</kbd> load/unload the squad when landed.';
  $('keys').innerHTML = k + '<br><kbd>1</kbd>-<kbd>8</kbd> switch unit · <kbd>Tab</kbd> command mode · <kbd>Z</kbd><kbd>X</kbd><kbd>C</kbd><kbd>V</kbd> call support on the cursor · wheel zoom · middle-drag rotate · <kbd>P</kbd> pause';
  let s = `<div class="big"></div><div class="bar"><i style="width:${clamp(u.hp / u.max * 100, 0, 100)}%"></i></div>`;
  if (u.type === 'soldier') s += `<div>${u.rl > 0 ? '<span class="warnc">RELOADING</span>' : 'M27 IAR · ' + u.ammo + ' / 30'} · ${u.mags} mags</div>`;
  if (u.type === 'vehicle') s += `<div>${u.gun === 'tank' ? (u.cd > 0 ? '<span class="warnc">120 mm loading ' + u.cd.toFixed(1) + ' s</span>' : '120 mm ready') : u.role}</div><div>${Math.abs(u.spd * 3.6).toFixed(0)} km/h</div>`;
  if (u.type === 'heli') s += `<div>Altitude ${u.alt.toFixed(0)} m${u.alt < 3.5 ? ' · <span class="redc">GRAB RANGE</span>' : ''}</div><div>${u.cling ? '<span class="redc">' + u.cling + ' on the skids</span>' : 'Skids clear'}${u.carrying ? ' · squad aboard' : ''}</div>`;
  $('active').innerHTML = s; $('active').querySelector('.big').textContent = u.name.toUpperCase();
  $('support').innerHTML = Object.entries(SUP).map(([k, v]) => `<div class="sup ${v.t > 0 ? 'cd' : ''}"><kbd>${k.toUpperCase()}</kbd> ${v.name}<br>${v.t > 0 ? Math.ceil(v.t) + ' s' : 'READY'}<i style="width:${(1 - v.t / v.cd) * 100}%"></i></div>`).join('');
  $('evac').textContent = `${Math.floor(S.evac).toLocaleString('en-US')} / ${S.evacGoal.toLocaleString('en-US')}`; $('evacbar').style.width = (S.evac / S.evacGoal * 100) + '%';
  $('wall').textContent = Math.round(S.wall * 100) + '%'; $('wallbar').style.width = S.wall * 100 + '%'; $('wallbar').style.background = S.wall > 0.5 ? '' : S.wall > 0.2 ? '#e6a23c' : '#d9534f';
  $('horde').textContent = Z.n; $('kills').textContent = S.kills.toLocaleString('en-US');
  renderUnits();
}
function endGame(win) {
  S.over = true; $('overlay').hidden = false;
  $('ovtitle').textContent = win ? 'LOWER MANHATTAN EVACUATED' : 'THE BATTERY HAS FALLEN';
  $('ovtext').textContent = win ? `15,000 civilians got out through the Battery. ${S.kills.toLocaleString('en-US')} infected killed in ${Math.floor(S.time / 60)} minutes.` : `The horde broke through with ${Math.floor(S.evac).toLocaleString('en-US')} civilians evacuated. ${S.kills.toLocaleString('en-US')} infected killed.`;
}
$('ovbtn').onclick = () => location.reload();

// ------------------------------------------------------------------ main loop
let last = performance.now(), hudT = 0, mmT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  step(dt);
  requestAnimationFrame(frame);
}
function step(dt) {
  if (!S.paused && !S.over) {
    S.time += dt;
    S.spawnRate = 2.5 + S.time / 25;
    // aim point on the ground under the cursor
    ray.setFromCamera({ x: mouseX, y: mouseY }, camera); ray.ray.intersectPlane(gplane, aim);
    updateZombies(dt); updateUnits(dt); updateFlights(dt);
    // evacuation runs while the wall stands
    if (S.wall > 0) S.evac += dt * 20;
    else { let inside = 0; for (let i = 0; i < Z.n; i++) if (Math.hypot(Z.x[i] - FOB.x, Z.z[i] - FOB.z) < FOB_R) inside++; if (inside > 25) endGame(false); }
    if (S.evac >= S.evacGoal) endGame(true);
    if (S.wallMesh) S.wallMesh.visible = S.wall > 0;
    // seahawk orbits the destroyer
    if (S.seahawk) { const a = S.time * 0.25, c = S.ddg.wrap.position; S.seahawk.wrap.position.set(c.x + Math.cos(a) * 160, 45, c.z + Math.sin(a) * 160); S.seahawk.wrap.rotation.y = -a - PI; if (S.seahawk.mainRotor) S.seahawk.mainRotor.rotation.y += dt * 24; if (S.seahawk.tailRotor) S.seahawk.tailRotor.rotation.z += dt * 60; }
    // ships bob
    if (S.carrier) { S.carrier.wrap.position.y = -1.5 + Math.sin(S.time * 0.4) * 0.15; S.ddg.wrap.position.y = -1.5 + Math.sin(S.time * 0.6 + 1) * 0.25; }
  }
  updateFX(S.paused ? 0 : dt);
  drawZombies();
  // camera: follow the controlled unit, or pan freely in command mode
  if (S.command) { const [vx, vz] = moveInput(); camTarget.x += vx * camDist * 1.2 * dt; camTarget.z += vz * camDist * 1.2 * dt; }
  else { const t = new V3(active.pos.x, (active.alt || 0) * 0.7, active.pos.z); if (active.air) t.add(new V3(active.vx, 0, active.vz).multiplyScalar(0.5)); camTarget.lerp(t, Math.min(1, dt * 5)); }
  camDist += (camDistT - camDist) * Math.min(1, dt * 4);
  shake = Math.max(0, shake - dt * 2);
  const off = new V3(Math.cos(camAz) * Math.cos(camEl), Math.sin(camEl), Math.sin(camAz) * Math.cos(camEl)).multiplyScalar(camDist);
  camera.position.copy(camTarget).add(off).add(new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(shake * 0.6));
  camera.lookAt(camTarget);
  cutaway.focus.value.copy(camTarget); cutaway.camPos.value.copy(camera.position); cutaway.radius.value = 6 + camDist * 0.2;
  sun.position.copy(camTarget).addScaledVector(SUNDIR, 400); sun.target.position.copy(camTarget);
  const sb = clamp(camDist * 1.6, 90, 400); Object.assign(sun.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb }); sun.shadow.camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  hudT -= dt; if (hudT <= 0) { hud(); hudT = 0.15; }
  mmT -= dt; if (mmT <= 0) { drawMinimap(); mmT = 0.25; }
}

// ------------------------------------------------------------------ boot
loadAll().then(() => {
  initFX(); initZombies(); spawnUnits();
  for (let i = 0; i < 220; i++) { const k = S.near[(Math.random() * S.near.length) | 0]; spawnZombie(G.X0 + (k % G.W + rnd(0, 1)) * G.CS, G.Z0 + (((k / G.W) | 0) + rnd(0, 1)) * G.CS); }
  camTarget.copy(active.pos);
  $('loading').hidden = true; $('hud').hidden = false;
  toast('Hold the Battery. Civilians are boarding ferries behind the wall.');
  window.M2 = { S, Z, units, G, camTarget, scene, setActive, aim, zoom: v => { camDistT = v; camDist = v; }, tick: (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) step(dt); }, shot: name => { step(0.001); const url = canvas.toDataURL('image/jpeg', 0.85); return fetch('/shot?name=' + name, { method: 'POST', body: url }).then(r => r.status); }, zFrames, MODELS, view: (az, el) => { camAz = az; camEl = el; } };
  requestAnimationFrame(frame);
}).catch(err => { $('loadmsg').textContent = 'Failed to load: ' + err.message + ' (start the game with play.bat, not by opening the file directly)'; console.error(err); });
})();
