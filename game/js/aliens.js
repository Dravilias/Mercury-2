// Mercury 2 - alien invasion demo, Lower Manhattan.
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
const Q = { level: 1, frame: 0 }; // quality: 1 = normal, 0 = low (press O)
renderer.setPixelRatio(Math.min(devicePixelRatio, 1));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // shadows are refreshed every other frame in step()
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
const scene = new THREE.Scene();
const SKY = sc('#4a3d36');
scene.background = new THREE.Color('#4a3d36'); // clear color is not encoded, so keep it in sRGB
scene.fog = new THREE.Fog(SKY, 260, 1500);
const camera = new THREE.PerspectiveCamera(40, 1, 1, 6000);
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(3000, 24, 12), new THREE.MeshBasicMaterial({ color: SKY, side: THREE.BackSide }));
scene.add(skyDome);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

scene.add(new THREE.HemisphereLight(0x8d97a6, 0x2c2622, 0.55));
const sun = new THREE.DirectionalLight(0xffab70, 1.7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -160, right: 160, top: 160, bottom: -160, near: 10, far: 900 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);
const SUNDIR = new V3(-0.66, 0.34, 0.67).normalize(); // low evening sun
// a simple sky dome as the reflection environment, so metal and painted surfaces don't go black
(() => {
  const env = new THREE.Scene(), g = new THREE.SphereGeometry(100, 32, 16), cols = [], top = sc('#56607a'), hor = sc('#a3735a'), bot = sc('#2a2420'), c = new THREE.Color();
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 100; if (y > 0) c.copy(hor).lerp(top, y); else c.copy(hor).lerp(bot, Math.min(1, -y * 3)); cols.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  env.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(8, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.4, 4.6) })); sunDisc.position.set(-66, 34, 67); env.add(sunDisc);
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
  evac: 0, evacGoal: 10000, wall: 1, kills: 0, time: 0, over: false, paused: false,
  spawnRate: 2.5, maxZ: 1400, command: false,
};

// ------------------------------------------------------------------ loading
const loader = new THREE.GLTFLoader();
const ASSETS = ['m1a2', 'm2_bradley', 'hmmwv', 'uh60m_lowpoly', 'ah6', 'ah64d', 'mh6', 'sh60b', 'cvn69', 'ddg51', 'fa18ef', 'fa18c', 'f16d', 'a10', 'alien_trooper', 'alien_leader', 'alien_walker', 'alien_drone', 'alien_pod'];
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
  setLoad(0.95, 'Plotting enemy approach routes');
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
  // approach lanes: flow fields toward three points outside the wall, so squads come from different sides
  G.lanes = [[0, -95], [75, -70], [105, -10]].map(([ox, oz]) => {
    const f = new Int32Array(NCELL).fill(-1), qq = new Int32Array(NCELL); let h = 0, t = 0;
    let [px, pz] = freeSpot(FOB.x + ox, FOB.z + oz);
    for (let k = 0; k < NCELL; k++) { if (!G.land[k] || G.block[k]) continue; const [x, z] = cellPos(k); if (Math.hypot(x - px, z - pz) < 12) { f[k] = 0; qq[t++] = k; } }
    while (h < t) { const k = qq[h++], d = f[k] + 1, i = k % G.W;
      for (let n = 0; n < 8; n++) { const kk = k + nb[n]; if (kk < 0 || kk >= NCELL) continue; if (Math.abs(kk % G.W - i) > 1) continue;
        if (f[kk] !== -1 || !G.land[kk] || G.block[kk]) continue; if (n >= 4 && (G.block[k + nb[n & 1 ? 1 : 0]] || G.block[k + (n < 6 ? G.W : -G.W)])) continue; f[kk] = d; qq[t++] = kk; } }
    return f;
  });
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
  for (const e of enemies) { if (!e.alive) continue; const p = P(e.pos.x, e.pos.z); const s = e.type === 'walker' ? 4 : e.type === 'pod' ? 5 : 2.5;
    mctx.fillStyle = e.type === 'pod' ? '#ff9a6a' : '#e0402c'; mctx.fillRect(p[0] - s / 2, p[1] - s / 2, s, s); }
  const m0 = P(MS.pos.x - 575, MS.pos.z - 330), m1 = P(MS.pos.x + 575, MS.pos.z + 330); mctx.strokeStyle = 'rgba(224,64,44,.6)'; mctx.setLineDash([3, 3]); mctx.strokeRect(m0[0], m0[1], m1[0] - m0[0], m1[1] - m0[1]); mctx.setLineDash([]);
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
  FX.smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: sc('#4a4542'), transparent: true, opacity: 0.55, depthWrite: false, roughness: 1 }), 900);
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
  FX.lights = [];
  FX.dummy = new THREE.Object3D();
}
function particle(x, y, z, vx, vy, vz, life, color, size = 0.25, grav = 18) { if (FX.P.length < 3000) FX.P.push({ x, y, z, vx, vy, vz, l: life, c: sc(color), s: size, g: grav }); }
function puff(x, y, z, s, life = 3) { if (FX.S.length < 450) FX.S.push({ x, y, z, s, l: life, L: life, r: rnd(0, TAU) }); }
function decal(x, z, r, color) {
  const d = FX.dummy; d.position.set(x, 0.12 + (FX.dI % 50) * 0.0004, z); d.rotation.set(0, rnd(0, TAU), 0); d.scale.set(r, 1, r * rnd(0.6, 1)); d.updateMatrix();
  FX.decals.setMatrixAt(FX.dI, d.matrix); FX.decals.setColorAt(FX.dI, sc(color)); FX.dI = (FX.dI + 1) % 3000;
  FX.decals.instanceMatrix.needsUpdate = true; FX.decals.instanceColor.needsUpdate = true;
}
function tracer(a, b, color, life = 0.06) { if (FX.T.length >= FX.TMAX) FX.T.shift(); FX.T.push({ a: a.clone(), b: b.clone(), c: sc(color), l: life, L: life }); }
function flash(x, y, z, power) { particle(x, y, z, 0, 0, 0, 0.09, '#ffd890', Math.min(6, 0.6 + power / 60), 0); }
let shake = 0;
function explosion(x, z, r, dmgUnits = true, y = 0.5, edmg = r * 12) {
  for (let k = 0; k < 18 + r * 5; k++) { const a = rnd(0, TAU), v = rnd(4, 10 + r * 2); particle(x, y + 0.5, z, Math.cos(a) * v, rnd(4, 10 + r), Math.sin(a) * v, rnd(0.3, 0.9), Math.random() < 0.5 ? '#ffd27a' : '#ff7a2a', rnd(0.2, 0.5 + r * 0.04)); }
  for (let k = 0; k < 4 + r; k++) puff(x + rnd(-r, r) / 2, y + rnd(0.5, 2), z + rnd(-r, r) / 2, rnd(1.2, 1.5 + r * 0.25), rnd(3, 6));
  flash(x, y + 3, z, 40 + r * 25);
  decal(x, z, r * 0.45, '#2b2723');
  damageEnemiesIn(x, z, r, edmg, y);
  if (dmgUnits) for (const u of units) if (u.alive && u.ground && Math.hypot(u.pos.x - x, u.pos.z - z) < r * 0.7) damage(u, u.type === 'soldier' ? 80 : 30);
  const dc = camTarget.distanceTo(new V3(x, 0, z)); shake = Math.max(shake, clamp(r / 6 - dc / 150, 0, 1.2));
}
function updateFX(dt) {
  const d = FX.dummy;
  for (let i = FX.P.length - 1; i >= 0; i--) { const p = FX.P[i]; p.l -= dt; if (p.l <= 0) { FX.P[i] = FX.P[FX.P.length - 1]; FX.P.pop(); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.1) { p.y = 0.1; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; } }
  for (let i = 0, n = Math.max(FX.P.length, FX.lastP || 0); i < n; i++) { if (i < FX.P.length) { const p = FX.P[i]; d.position.set(p.x, p.y, p.z); d.rotation.set(0, 0, 0); d.scale.setScalar(p.s); d.updateMatrix(); FX.parts.setMatrixAt(i, d.matrix); FX.parts.setColorAt(i, p.c); } else if (i < (FX.lastP || 0)) { d.scale.setScalar(0); d.updateMatrix(); FX.parts.setMatrixAt(i, d.matrix); } }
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

const NB8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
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
    if (Math.random() < dt * 12 * s) particle(x + rnd(-1.5, 1.5), 0.5, z + rnd(-1.5, 1.5), rnd(-0.5, 0.5), rnd(2, 5), rnd(-0.5, 0.5), rnd(0.4, 0.9), Math.random() < 0.5 ? '#ff7a20' : '#ffc050', rnd(0.3, 0.7) * s, -2);
    if (Math.random() < dt * 2 * s) puff(x + rnd(-1, 1), 3, z + rnd(-1, 1), rnd(1.5, 3) * s, rnd(7, 11));
  }
}

// ------------------------------------------------------------------ combat
function damage(u, amt) { if (!u.alive) return; u.hp -= amt; if (u.hp <= 0) unitDies(u); }
function hitscan(from, to, opt) {
  // opt: range, spread, color, dmg, splash, air (shooter is airborne: ignore street walls), width
  let dx = to.x - from.x, dz = to.z - from.z;
  const a = Math.atan2(dz, dx) + rnd(-opt.spread, opt.spread); dx = Math.cos(a); dz = Math.sin(a);
  let best = opt.range;
  if (!opt.air) { for (let s = 1.5; s < best; s += 1.5) { const k = gi(from.x + dx * s, from.z + dz * s); if (k >= 0 && G.block[k]) { best = s; break; } } }
  let hit = null; const w = opt.width || 0.45;
  for (const e of enemies) {
    if (!e.alive || e.falling) continue;
    const px = e.pos.x - from.x, pz = e.pos.z - from.z, t = px * dx + pz * dz;
    if (t < 0.5 || t > best) continue;
    if (Math.abs(px * dz - pz * dx) < w + ETYPES[e.type].r * 0.6) { best = t; hit = e; }
  }
  const hy = hit ? (hit.type === 'drone' ? hit.alt : hit.type === 'walker' ? 4 : hit.type === 'pod' ? 2.5 : 1.3) : 0.2;
  const end = new V3(from.x + dx * best, hit ? hy : (opt.air ? 0.2 : Math.max(0.2, from.y - best * 0.01)), from.z + dz * best);
  tracer(from, end, opt.color || '#ffe9a0', opt.tl || 0.06);
  particle(from.x + dx * 0.6, from.y, from.z + dz * 0.6, 0, 0, 0, 0.05, '#fff3b0', 0.35, 0);
  if (opt.splash) explosion(end.x, end.z, opt.splash, opt.splashUnits !== false, end.y, opt.edmg);
  else if (hit) { particle(end.x, end.y, end.z, rnd(-2, 2), rnd(1, 3), rnd(-2, 2), 0.25, '#ffd9a0', 0.12); damageEnemy(hit, opt.dmg || 1, false); }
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
  // built turrets (tools/build_hmmwv_gun.py) carry their pivot as the node origin; multi-material ones load as a group
  const built = /^M2Turret/.test(t.o.parent.name) ? t.o.parent : /^M2Turret/.test(t.o.name) ? t.o : null;
  if (built) { const parent = built.parent, p = new THREE.Group(); p.position.copy(parent.worldToLocal(built.getWorldPosition(new V3()))); parent.add(p); p.attach(built); rec.turret = p; return; }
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
  if (k === 'o') { Q.level = 1 - Q.level; renderer.setPixelRatio(Q.level ? Math.min(devicePixelRatio, 1) : 0.7); resize();
    sun.castShadow = Q.level > 0; renderer.shadowMap.needsUpdate = true; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
    toast(Q.level ? 'Quality: normal' : 'Quality: low (no shadows, lower resolution)'); }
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
    const dir = new V3(r.x, 0, r.z); flyBy('a10', tx, tz, dir, 70, 95, (t) => { if (t > 0.42 && t < 0.62) { for (let n = 0; n < 6; n++) { const u = rnd(-60, 60); const x = tx + dir.x * u + rnd(-3, 3), z = tz + dir.z * u + rnd(-3, 3); if (Math.random() < 0.5) particle(x, 0.5, z, rnd(-3, 3), rnd(4, 9), rnd(-3, 3), 0.5, '#ffcf6a', 0.3); damageEnemiesIn(x, z, 3, 32); if (Math.random() < 0.15) puff(x, 1, z, 1.2, 3); } } });
    toast('A-10 inbound. Gun run across your view.');
  }
  if (k === 'x') { const dir = new V3(-camAxes().f.x, 0, -camAxes().f.z).negate(); let dropped = false; flyBy('fa18ef', tx, tz, dir, 160, 120, (t) => { if (!dropped && t > 0.5) { dropped = true; setTimeout(() => { explosion(tx, tz, 16, true, 0.5, 220); setTimeout(() => explosion(tx + dir.x * 14, tz + dir.z * 14, 16, true, 0.5, 220), 250); }, 900); } }); toast('Super Hornet inbound with two bombs.'); }
  if (k === 'c') { const from = S.ddg.wrap.position; for (let n = 0; n < 6; n++) setTimeout(() => { flash(from.x, 20, from.z, 300); const x = tx + rnd(-14, 14), z = tz + rnd(-14, 14); setTimeout(() => explosion(x, z, 7, true, 0.5, 95), 2200); }, n * 450); toast('Destroyer firing six rounds. Splash in about 2 seconds.'); }
  if (k === 'v') { const dir = new V3(r.x, 0, r.z).negate(); let dropped = false; flyBy('f16d', tx, tz, dir, 140, 140, (t) => { if (!dropped && t > 0.5) { dropped = true; for (let n = 0; n < 14; n++) setTimeout(() => explosion(tx + rnd(-28, 28), tz + rnd(-28, 28), 5.5, true, 0.5, 60), 700 + n * 70); } }); toast('F-16 inbound with cluster bombs.'); }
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
    if (u.cd > 0) return; const m = muzzle(7.5); m.y = 2.2; hitscan(m, tgt, { range: 400, spread: 0.003, splash: 7, edmg: 95, color: sc('#ffd27a'), tl: 0.12 }); u.cd = 4; for (let k = 0; k < 10; k++) puff(m.x, m.y, m.z, rnd(0.6, 1.3), 2); flash(m.x, m.y, m.z, 120); return;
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
    if (secondary) { if (u.cd2 > 0) return; hitscan(muzzle(2), tgt, Object.assign({}, air, { range: 500, spread: 0.002, splash: 9, edmg: 130, color: sc('#ffffff'), tl: 0.3 })); u.cd2 = 2.2; return; }
    if (u.cd > 0) return; hitscan(muzzle(3), tgt, Object.assign({}, air, { spread: 0.015, splash: 2.4, color: sc('#ffc25a'), splashUnits: false })); u.cd = 0.13; return;
  }
  if (g === 'snipers') { if (u.cd > 0) return; hitscan(muzzle(0.5), tgt, Object.assign({}, air, { range: 300, spread: 0.004, dmg: 6, color: sc('#e8f4ff') })); u.cd = 0.55; return; }
}
function autoTarget(u, range) {
  u.atT = (u.atT || 0) - 1;
  if (u.atT <= 0 || (u.atE && !u.atE.alive)) { u.atE = nearestEnemy(u.pos.x, u.pos.z, range, !u.air); u.atT = 12 + (u.id % 6); }
  const e = u.atE; return e && e.alive && Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z) < range * 1.15 ? [e.pos.x, e.pos.z] : null;
}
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
  if (Math.abs(u.spd) > 3) for (const e of enemies) if (e.alive && (e.type === 'trooper' || e.type === 'leader') && Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z) < u.radius + 0.5) damageEnemy(e, u.model === 'm1a2' ? 99 : 6, true);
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
  u.alt += climb * 7 * dt;
  u.alt = clamp(u.alt, roofAt(u.pos.x, u.pos.z), 220);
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
  vehicle: '<kbd>W</kbd>/<kbd>S</kbd> drive · <kbd>A</kbd>/<kbd>D</kbd> steer · mouse aims the turret · <kbd>LMB</kbd> main weapon · <kbd>RMB</kbd> machine gun. The Abrams crushes troopers it drives over.',
  heli: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly · <kbd>Space</kbd>/<kbd>E</kbd> climb · <kbd>Q</kbd>/<kbd>Ctrl</kbd> descend · nose follows mouse · <kbd>LMB</kbd> guns · <kbd>RMB</kbd> rockets/missiles. Alien drones hunt helicopters; stay low behind buildings.',
};
function hud() {
  const u = active;
  let k = KEYS[u.type]; if (u.transport) k += ' <kbd>F</kbd> load/unload the squad when landed.';
  $('keys').innerHTML = k + '<br><kbd>1</kbd>-<kbd>8</kbd> switch unit · <kbd>Tab</kbd> command mode · <kbd>Z</kbd><kbd>X</kbd><kbd>C</kbd><kbd>V</kbd> call support on the cursor · wheel zoom · middle-drag rotate · <kbd>P</kbd> pause';
  let s = `<div class="big"></div><div class="bar"><i style="width:${clamp(u.hp / u.max * 100, 0, 100)}%"></i></div>`;
  if (u.type === 'soldier') s += `<div>${u.rl > 0 ? '<span class="warnc">RELOADING</span>' : 'M27 IAR · ' + u.ammo + ' / 30'} · ${u.mags} mags</div>`;
  if (u.type === 'vehicle') s += `<div>${u.gun === 'tank' ? (u.cd > 0 ? '<span class="warnc">120 mm loading ' + u.cd.toFixed(1) + ' s</span>' : '120 mm ready') : u.role}</div><div>${Math.abs(u.spd * 3.6).toFixed(0)} km/h</div>`;
  if (u.type === 'heli') s += `<div>Altitude ${u.alt.toFixed(0)} m${u.carrying ? ' · squad aboard' : ''}</div>`;
  $('active').innerHTML = s; $('active').querySelector('.big').textContent = u.name.toUpperCase();
  $('support').innerHTML = Object.entries(SUP).map(([k, v]) => `<div class="sup ${v.t > 0 ? 'cd' : ''}"><kbd>${k.toUpperCase()}</kbd> ${v.name}<br>${v.t > 0 ? Math.ceil(v.t) + ' s' : 'READY'}<i style="width:${(1 - v.t / v.cd) * 100}%"></i></div>`).join('');
  $('evac').textContent = `${Math.floor(S.evac).toLocaleString('en-US')} / ${S.evacGoal.toLocaleString('en-US')}`; $('evacbar').style.width = (S.evac / S.evacGoal * 100) + '%';
  $('wall').textContent = Math.round(S.wall * 100) + '%'; $('wallbar').style.width = S.wall * 100 + '%'; $('wallbar').style.background = S.wall > 0.5 ? '' : S.wall > 0.2 ? '#e6a23c' : '#d9534f';
  $('horde').textContent = enemies.filter(e => e.type !== 'pod').length; $('fps').textContent = (Q.fps || '…') + ' FPS · O quality'; $('kills').textContent = S.kills.toLocaleString('en-US');
  renderUnits();
}
function endGame(win) {
  S.over = true; $('overlay').hidden = false;
  $('ovtitle').textContent = win ? 'LOWER MANHATTAN EVACUATED' : 'THE BATTERY HAS FALLEN';
  $('ovtext').textContent = win ? `10,000 civilians got out through the Battery. ${S.kills.toLocaleString('en-US')} alien machines destroyed in ${Math.floor(S.time / 60)} minutes.` : `They broke through with ${Math.floor(S.evac).toLocaleString('en-US')} civilians evacuated. ${S.kills.toLocaleString('en-US')} alien machines destroyed.`;
}
$('ovbtn').onclick = () => location.reload();

function reinforce(dt) {
  S.reinforceT -= dt; if (S.reinforceT > 0) return; S.reinforceT = 75;
  let n = 0;
  for (const s of S.squad) if (!s.alive) { const [x, z] = freeSpot(FOB.x - 18 + rnd(-4, 4), FOB.z - 20 + rnd(-4, 4)); s.alive = true; s.hp = s.max; s.pos.set(x, 0, z); s.guard = s.pos.clone(); s.rec.wrap.rotation.z = 0; s.rec.wrap.position.y = 0; s.rec.wrap.visible = true; n++; }
  if (n) toast(`${n} Marine${n > 1 ? 's' : ''} reinforced at the Battery.`);
}
function callouts() {
  if (!S.flags.w50 && S.wall < 0.5) { S.flags.w50 = true; toast('Wall at half strength. Push them back from the perimeter.'); }
  if (!S.flags.w20 && S.wall < 0.2) { S.flags.w20 = true; toast('The wall is about to fail.'); }
  if (!S.flags.w0 && S.wall <= 0) { S.flags.w0 = true; toast('The wall is down. Keep them out of the Battery.'); }
}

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
    // aim point on the ground under the cursor
    ray.setFromCamera({ x: mouseX, y: mouseY }, camera); ray.ray.intersectPlane(gplane, aim);
    updateEnemies(dt); updateUnits(dt); updateFlights(dt); updateWorldFX(dt); reinforce(dt); callouts();
    // evacuation runs while the wall stands
    if (S.wall > 0) S.evac += dt * 20;
    else { let inside = 0; for (const e of enemies) if (e.alive && e.type !== 'drone' && e.type !== 'pod' && Math.hypot(e.pos.x - FOB.x, e.pos.z - FOB.z) < FOB_R) inside++; S.insideT = inside >= 5 ? S.insideT + dt : 0; if (S.insideT > 8) endGame(false); }
    S.wall = Math.max(0, S.wall);
    if (S.evac >= S.evacGoal) endGame(true);
    if (S.wallMesh) S.wallMesh.visible = S.wall > 0;
    // seahawk orbits the destroyer
    if (S.seahawk) { const a = S.time * 0.25, c = S.ddg.wrap.position; S.seahawk.wrap.position.set(c.x + Math.cos(a) * 160, 45, c.z + Math.sin(a) * 160); S.seahawk.wrap.rotation.y = -a - PI; if (S.seahawk.mainRotor) S.seahawk.mainRotor.rotation.y += dt * 24; if (S.seahawk.tailRotor) S.seahawk.tailRotor.rotation.z += dt * 60; }
    // ships bob
    if (S.carrier) { S.carrier.wrap.position.y = -1.5 + Math.sin(S.time * 0.4) * 0.15; S.ddg.wrap.position.y = -1.5 + Math.sin(S.time * 0.6 + 1) * 0.25; }
  }
  updateFX(S.paused ? 0 : dt);
  drawEnemies();
  // camera: follow the controlled unit, or pan freely in command mode
  if (S.command) { const [vx, vz] = moveInput(); camTarget.x += vx * camDist * 1.2 * dt; camTarget.z += vz * camDist * 1.2 * dt; }
  else { const t = new V3(active.pos.x, (active.alt || 0) * 0.7, active.pos.z); if (active.air) t.add(new V3(active.vx, 0, active.vz).multiplyScalar(0.5)); camTarget.lerp(t, Math.min(1, dt * 5)); }
  camDist += (camDistT - camDist) * Math.min(1, dt * 4);
  shake = Math.max(0, shake - dt * 2);
  const off = new V3(Math.cos(camAz) * Math.cos(camEl), Math.sin(camEl), Math.sin(camAz) * Math.cos(camEl)).multiplyScalar(camDist);
  camera.position.copy(camTarget).add(off).add(new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(shake * 0.6));
  camera.lookAt(camTarget);
  skyDome.position.copy(camera.position);
  cutaway.focus.value.copy(camTarget); cutaway.camPos.value.copy(camera.position); cutaway.radius.value = 6 + camDist * 0.2;
  sun.position.copy(camTarget).addScaledVector(SUNDIR, 400); sun.target.position.copy(camTarget);
  const sb = clamp(camDist * 1.3, 70, 220); Object.assign(sun.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb }); sun.shadow.camera.updateProjectionMatrix();
  Q.frame++; if (Q.level > 0 && Q.frame % 2 === 0) renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  Q.fpsN = (Q.fpsN || 0) + 1; Q.fpsT = (Q.fpsT || 0) + dt; if (Q.fpsT >= 1) { Q.fps = Math.round(Q.fpsN / Q.fpsT); Q.fpsN = 0; Q.fpsT = 0; }
  hudT -= dt; if (hudT <= 0) { hud(); hudT = 0.3; }
  mmT -= dt; if (mmT <= 0) { drawMinimap(); mmT = 0.25; }
}

// ------------------------------------------------------------------ boot
loadAll().then(() => {
  initFX(); initEnemies(); spawnUnits(); buildMothership();
  camTarget.copy(active.pos);
  $('loading').hidden = true; $('hud').hidden = false;
  toast('Something is over the city. Hold the Battery while the ferries get civilians out.');
  window.M2 = { S, enemies, squads, bolts, units, G, camTarget, scene, setActive, aim, zoom: v => { camDistT = v; camDist = v; }, tick: (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) step(dt); }, shot: name => { step(0.001); const cc = document.createElement('canvas'); cc.width = canvas.width; cc.height = canvas.height; cc.getContext('2d').drawImage(canvas, 0, 0); const url = cc.toDataURL('image/jpeg', 0.85); return fetch('/shot?name=' + name, { method: 'POST', body: url }).then(r => r.status); }, MODELS, MS, launchWave, spawnEnemy, view: (az, el) => { camAz = az; camEl = el; } };
  requestAnimationFrame(frame);
}).catch(err => { $('loadmsg').textContent = 'Failed to load: ' + err.message + ' (start the game with play.bat, not by opening the file directly)'; console.error(err); });
})();
