// Mercury 2 - harbor demo. A few blocks of a coastal neighborhood, the strike group offshore, an alien machine army
// coming in from the north. World units are meters: +X east, +Z south (toward the sea), +Y up. Models face +X.
// The look: the whole scene is rendered at low resolution and scaled up (PX), warm sun, long soft shadows.
// Alien AI, effects and combat come from aliens.js (the Lower Manhattan demo), adapted to this map.
(() => {
'use strict';
const PI = Math.PI, TAU = PI * 2, V3 = THREE.Vector3;
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };
const $ = id => document.getElementById(id);
const sc = c => new THREE.Color(c).convertSRGBToLinear(); // colors are authored in sRGB, lighting is linear

// ------------------------------------------------------------------ renderer, light, camera
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const Q = { level: 1, frame: 0, PX: 1.5 }; // PX: size of one rendered pixel on screen (O toggles low quality)
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene();
const SKY = '#9fb0b8';
scene.background = sc(SKY); scene.fog = new THREE.Fog(sc(SKY), 500, 2600);
const camera = new THREE.PerspectiveCamera(32, 1, 1, 6000);
function resize() { renderer.setPixelRatio(1 / (Q.level ? Q.PX : 2.5)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const hemi = new THREE.HemisphereLight(sc('#c8d8f0'), sc('#5e5640'), 0.32); scene.add(hemi);
const sun = new THREE.DirectionalLight(sc('#fff0d4'), 1.1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { near: 10, far: 700 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.08;
scene.add(sun, sun.target);
const SUNDIR = new V3(-60, 70, -35).normalize(); // the look-test sun: high in the north-west, long shadows to the south-east

// ------------------------------------------------------------------ navigation grid (2 m cells)
const G = { X0: -240, Z0: -260, CS: 2, W: 240, H: 210 }; // x -240..240, z -260..160
const NCELL = G.W * G.H;
G.land = new Uint8Array(NCELL); G.block = new Uint8Array(NCELL); G.hgt = new Float32Array(NCELL); G.dist = new Int32Array(NCELL);
function gi(x, z) { const i = Math.floor((x - G.X0) / G.CS), j = Math.floor((z - G.Z0) / G.CS); return (i < 0 || j < 0 || i >= G.W || j >= G.H) ? -1 : j * G.W + i; }
function walkable(x, z) { const k = gi(x, z); return k >= 0 && G.land[k] === 1 && G.block[k] === 0; }
function roofAt(x, z) { const k = gi(x, z); return k < 0 ? 0 : G.hgt[k]; }
function cellPos(k) { return [G.X0 + (k % G.W + 0.5) * G.CS, G.Z0 + (((k / G.W) | 0) + 0.5) * G.CS]; }
function rectCells(x0, z0, x1, z1, fn) {
  for (let z = Math.min(z0, z1) + 1; z < Math.max(z0, z1); z += G.CS) for (let x = Math.min(x0, x1) + 1; x < Math.max(x0, x1); x += G.CS) { const k = gi(x, z); if (k >= 0) fn(k); }
}
function solid(x0, z0, x1, z1, h) { rectCells(x0, z0, x1, z1, k => { G.block[k] = 1; G.hgt[k] = Math.max(G.hgt[k], h); }); }
function losClear(x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 1.5);
  for (let s = 1; s < n; s++) { const t = s / n; const k = gi(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); if (k >= 0 && G.block[k]) return false; }
  return true;
}
function freeSpot(x, z) { if (walkable(x, z)) return [x, z]; for (let r = 2; r < 60; r += 2) for (let a = 0; a < TAU; a += 0.4) { const X = x + Math.cos(a) * r, Zz = z + Math.sin(a) * r; if (walkable(X, Zz)) return [X, Zz]; } return [x, z]; }

// ------------------------------------------------------------------ map layout
const SHORE = 92;                                    // land north of z = 92, sea to the south
const TERMINAL = { x0: -70, x1: 70, z0: 78, z1: 136 }; // ferry terminal jutting into the harbor: the landing zone
const AVENUES = [-170, -80, 10];                     // east-west streets (16 m)
const SHORE_DRIVE = 70;                              // waterfront road (14 m)
const CROSS = [-165, -55, 55, 165];                  // north-south streets (14 m)
const FOB = new V3(0, 0, 100), FOB_R = 34;           // the perimeter around the landing zone
const SPIRE_POS = new V3(110, 0, -125);              // anti-air spire, landed before we arrived
const S = { evac: 0, evacGoal: 9000, evacRate: 22, wall: 1, kills: 0, time: 0, over: false, paused: false, command: false, flags: {} };

// ------------------------------------------------------------------ loading
const loader = new THREE.GLTFLoader();
const CIVS = ['civ_sedan', 'civ_taxi', 'civ_suv', 'civ_pickup', 'civ_police', 'civ_box_truck', 'civ_ambulance', 'civ_city_bus'];
const ASSETS = ['m1a2', 'm2_bradley', 'hmmwv', 'stryker', 'uh60m', 'ah64d', 'cvn69', 'ddg51', 'civ_ferry',
  'fa18c', 'e2d', 'f35c_parked', 'fa18ef_flying', 'a10_flying', 'f16d_flying',
  'alien2_trooper', 'alien2_leader', 'alien2_walker', 'alien2_drone', 'alien2_recon', 'alien2_pod', 'alien2_spire', 'alien2_mothership', ...CIVS];
const MODELS = {};
const GLOW_RED = new THREE.Color(1.0, 0.07, 0.025);
function setLoad(p, msg) { $('loadbar').style.width = (p * 100).toFixed(0) + '%'; if (msg) $('loadmsg').textContent = msg; }
async function loadAll() {
  let done = 0; const v = Date.now();
  await Promise.all(ASSETS.map(name => new Promise((res, rej) => loader.load(`assets/${name}.glb?v=${v}`, g => {
    MODELS[name] = g.scene; done++; setLoad(0.05 + 0.8 * done / ASSETS.length, `Loading models (${done}/${ASSETS.length})`); res();
  }, undefined, rej))));
  for (const [name, m] of Object.entries(MODELS)) m.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    for (const mt of [].concat(o.material)) {
      if (mt.metalness > 0.5 && !name.startsWith('alien')) mt.metalness = 0.4;
      if (name.startsWith('alien') && /glow/i.test(mt.name)) { mt.color.set(0x000000); mt.emissive.copy(GLOW_RED); mt.emissiveIntensity = 4; mt.toneMapped = false; }
      if (mt.transparent && !/glass/i.test(mt.name)) { mt.transparent = false; mt.opacity = 1; } // see-through body parts flicker
    }
  });
  setLoad(0.9, 'Building the harbor');
  await new Promise(r => setTimeout(r, 30));
  buildWorld();
  setLoad(0.97, 'Plotting enemy approach routes');
  await new Promise(r => setTimeout(r, 30));
  buildFlowField();
}

// ------------------------------------------------------------------ world: textures and static geometry
function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t;
}
function noise(g, w, h, base, spread, n, size) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = (Math.random() - 0.5) * spread; g.fillStyle = `rgba(${v > 0 ? '255,255,255' : '0,0,0'},${Math.abs(v)})`; const s = size * (0.5 + Math.random()); g.fillRect(Math.random() * w, Math.random() * h, s, s); }
}
function retex(t, rx, ry) { const c = t.clone(); c.needsUpdate = true; c.repeat.set(rx, ry); return c; }
const std = o => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.95, metalness: 0 }, o));
const STATIC = []; // meshes merged by material once the world is built (one draw call per material)
function stat(m) { m.updateMatrixWorld(true); STATIC.push(m); return m; }
function statGroup(g) { g.updateMatrixWorld(true); g.traverse(o => { if (o.isMesh) STATIC.push(o); }); }
function mergeStatic() {
  const groups = new Map();
  for (const m of STATIC) { const k = m.material.uuid; if (!groups.has(k)) groups.set(k, { mat: m.material, list: [], cast: false }); const gr = groups.get(k); gr.list.push(m); gr.cast = gr.cast || m.castShadow; }
  for (const { mat, list, cast } of groups.values()) {
    const geos = list.map(m => { const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()); g.applyMatrix4(m.matrixWorld); return g; });
    const n = geos.reduce((a, g) => a + g.attributes.position.count, 0);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
    for (const g of geos) { const c = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3); if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2); o += c; }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); bg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(bg, mat); mesh.castShadow = cast; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; scene.add(mesh);
  }
  STATIC.length = 0;
}
function plane(w, d, mat, x, z, y = 0) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -PI / 2; m.position.set(x, y, z); m.receiveShadow = true; return m; }

const grassTex = canvasTex(512, 512, (g, w, h) => {
  noise(g, w, h, '#7a774a', 0.10, 9000, 3);
  for (let i = 0; i < 1400; i++) { g.fillStyle = Math.random() < .55 ? 'rgba(60,72,36,.22)' : 'rgba(150,132,86,.22)'; const r = 2 + Math.random() * 6; g.fillRect(Math.random() * w, Math.random() * h, r, r * (0.6 + Math.random())); }
});
const asphaltTex = canvasTex(256, 256, (g, w, h) => noise(g, w, h, '#55585b', 0.08, 3000, 3));
const sidewalkTex = canvasTex(128, 128, (g, w, h) => { noise(g, w, h, '#a19d93', 0.06, 600, 3); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2; for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } });
const lotTex = canvasTex(256, 256, (g, w, h) => noise(g, w, h, '#a89a7a', 0.1, 1800, 6));
const concreteTex = canvasTex(256, 256, (g, w, h) => { noise(g, w, h, '#9c9a93', 0.07, 1500, 4); g.strokeStyle = 'rgba(0,0,0,.14)'; g.lineWidth = 2; for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.beginPath(); g.moveTo(0, x); g.lineTo(w, x); g.stroke(); } });
const wallTexCache = {}, roofTexCache = {};
function wallTex(c) {
  if (!wallTexCache[c]) wallTexCache[c] = canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = c; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.07)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    for (const x of [14, 50, 86]) { g.fillStyle = '#e8e4d8'; g.fillRect(x - 2, 16, 24, 22); g.fillStyle = '#2c3640'; g.fillRect(x, 18, 20, 18); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x, 18, 20, 4); }
    g.fillStyle = '#5a4634'; g.fillRect(112, 28, 12, 36);
  });
  return wallTexCache[c];
}
function roofTex(c) {
  if (!roofTexCache[c]) roofTexCache[c] = canvasTex(64, 64, (g, w, h) => { noise(g, w, h, c, 0.08, 300, 2); g.fillStyle = 'rgba(0,0,0,.16)'; for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1); });
  return roofTexCache[c];
}
const MAT = {
  trim: std({ color: sc('#e9e5da') }), fence: std({ color: sc('#8a7a62') }), drive: std({ color: sc('#8f8d88') }), chim: std({ color: sc('#8a4c38') }),
  line: std({ color: sc('#e8c33a'), roughness: 0.8 }), white: std({ color: sc('#e9e7df'), roughness: 0.8 }),
  leafDark: std({ color: sc('#3f5a2a'), flatShading: true }), leafMid: std({ color: sc('#4f6b31'), flatShading: true }),
  frondDark: std({ color: sc('#3f5a2a'), side: THREE.DoubleSide }), frondMid: std({ color: sc('#4f6b31'), side: THREE.DoubleSide }),
  bark: std({ color: sc('#7b6a50') }), pole: std({ color: sc('#6e6558') }), metal: std({ color: sc('#55595c'), roughness: 0.6 }),
  ac: std({ color: sc('#9a9c98') }), hesco: std({ color: sc('#a08f63'), roughness: 1 }), seawall: std({ color: sc('#7d7a72') }),
  crate: std({ color: sc('#6b5a38'), roughness: 0.9 }), bollard: std({ color: sc('#4a4d50'), roughness: 0.7 }),
  pad: new THREE.MeshBasicMaterial({ color: sc('#e8e1c4') }),
};
const ROOFS = ['#a65a40', '#7c6650', '#64615c', '#9a5a3e', '#585a5e'], WALLS = ['#d8cfb9', '#c9c2b0', '#b8b4a6', '#d6c7a6', '#bfb6a0'];
const wallMats = {}, roofMats = {};
const wallMat = c => wallMats[c] || (wallMats[c] = std({ map: wallTex(c), roughness: 0.9 }));
const roofMat = c => roofMats[c] || (roofMats[c] = std({ map: roofTex(c), roughness: 0.9 }));

// a gable-roofed house; rot 0 = front (and driveway) to +z, rot PI = front to -z. Yard fenced behind.
function house(x, z, w, d, h, wall, roof, rot, yd = 7) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat(wall)); body.position.y = h / 2;
  const shape = new THREE.Shape(); shape.moveTo(-d / 2 - 0.5, 0); shape.lineTo(d / 2 + 0.5, 0); shape.lineTo(0, h * 0.5); shape.lineTo(-d / 2 - 0.5, 0);
  const rg = new THREE.ExtrudeGeometry(shape, { depth: w + 0.8, bevelEnabled: false }); rg.translate(0, 0, -(w + 0.8) / 2);
  const r = new THREE.Mesh(rg, roofMat(roof)); r.rotation.y = PI / 2; r.position.y = h;
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 0.8), MAT.chim); chim.position.set(w * 0.25, h + h * 0.4, d * 0.15);
  for (const m of [body, r, chim]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  const fz = -d / 2 - yd;
  for (const [fx, fzz, fw, fd] of [[0, fz, w + 2, 0.12], [-(w / 2 + 1), -d / 2 - yd / 2, 0.12, yd], [w / 2 + 1, -d / 2 - yd / 2, 0.12, yd]]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(fw, 1.3, fd), MAT.fence); f.position.set(fx, 0.65, fzz); f.castShadow = true; g.add(f);
  }
  const dw = new THREE.Mesh(new THREE.PlaneGeometry(3, 6), MAT.drive); dw.rotation.x = -PI / 2; dw.position.set(w / 2 + 2.2, 0.015, d / 2 - 1); dw.receiveShadow = true; g.add(dw);
  g.position.set(x, 0, z); g.rotation.y = rot; statGroup(g);
  solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h * 1.4);
}
function commercial(x, z, w, d, h, wall, top) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std({ color: sc(wall), roughness: 0.9 })); b.position.set(x, h / 2, z); b.castShadow = b.receiveShadow = true; stat(b);
  const t = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4), std({ color: sc(top), roughness: 0.95 })); t.position.set(x, h + 0.2, z); t.castShadow = true; stat(t);
  for (let i = 0; i < 3; i++) { const u = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1, 1.6), MAT.ac); u.position.set(x - w / 3 + i * w / 3, h + 0.9, z + (i % 2 ? 2 : -2)); u.castShadow = true; stat(u); }
  // storefront band of dark windows on every side
  for (const [px, pz, pw, pd] of [[x, z + d / 2 + 0.03, w * 0.86, 0.05], [x, z - d / 2 - 0.03, w * 0.86, 0.05], [x + w / 2 + 0.03, z, 0.05, d * 0.86], [x - w / 2 - 0.03, z, 0.05, d * 0.86]]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(pw, 1.8, pd), std({ color: sc('#2c3640'), roughness: 0.3 })); win.position.set(px, 2.2, pz); stat(win);
    if (h > 7) { const w2 = win.clone(); w2.position.y = 5.6; stat(w2); }
  }
  solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h);
}
function shadowy(m) { m.castShadow = m.receiveShadow = true; return stat(m); }
function palm(x, z, h = 9) {
  const t = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, h, 6), MAT.bark)); t.position.set(x, h / 2, z); t.rotation.z = (Math.random() - 0.5) * 0.12; t.updateMatrixWorld();
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * TAU + Math.random() * 0.25, len = 3.4 + Math.random() * 0.9;
    const fg = new THREE.Shape(); fg.moveTo(0, 0); fg.quadraticCurveTo(len * 0.45, 0.55, len, 0); fg.quadraticCurveTo(len * 0.45, -0.55, 0, 0);
    const f = new THREE.Mesh(new THREE.ShapeGeometry(fg, 6), i % 2 ? MAT.frondDark : MAT.frondMid); f.castShadow = true;
    f.rotation.order = 'YZX'; f.rotation.set(-PI / 2, -a, -0.35 - Math.random() * 0.35); f.position.set(x, h - 0.2, z); stat(f);
  }
  const crown = shadowy(new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), MAT.leafDark)); crown.position.set(x, h - 0.1, z); crown.updateMatrixWorld();
}
function oak(x, z, r = 3) {
  const t = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 2.6, 6), MAT.bark)); t.position.set(x, 1.3, z); t.updateMatrixWorld();
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r * (0.55 + Math.random() * 0.3), 0), i % 2 ? MAT.leafDark : MAT.leafMid); s.castShadow = s.receiveShadow = true;
    s.position.set(x + (Math.random() - 0.5) * r * 1.2, 3.4 + Math.random() * r * 0.8, z + (Math.random() - 0.5) * r * 1.2); stat(s);
  }
}
function lamp(x, z, side) {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 7, 6), MAT.metal); p.position.set(x, 3.5, z); p.castShadow = true; stat(p);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.8), MAT.metal); arm.position.set(x, 6.95, z - side * 0.9); arm.castShadow = true; stat(arm);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.15, 0.6), MAT.metal); head.position.set(x, 6.85, z - side * 1.7); head.castShadow = true; stat(head);
}
function powerLine(z, x0, x1) {
  const poles = [];
  for (let x = x0; x <= x1; x += 30) {
    if (CROSS.some(c => Math.abs(x - c) < 9)) continue;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 10, 6), MAT.pole); p.position.set(x, 5, z); p.castShadow = true; stat(p);
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 2.4), MAT.pole); c.position.set(x, 9.3, z); c.castShadow = true; stat(c); poles.push(x);
  }
  const wm = new THREE.LineBasicMaterial({ color: sc('#2a2a2a') });
  for (let i = 0; i + 1 < poles.length; i++) for (const dz of [-1, 0, 1]) {
    const pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12; pts.push(new V3(poles[i] + (poles[i + 1] - poles[i]) * t, 9.25 - Math.sin(t * PI) * 0.8, z + dz)); }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wm));
  }
}
// a parked (or abandoned) city car: merged into the static scene, and an obstacle
function car(name, x, z, yaw, wreck) {
  const m = MODELS[name].clone(true); m.position.set(x, 0, z); m.rotation.y = yaw;
  if (wreck) m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.22); } });
  statGroup(m);
  const b = new THREE.Box3().setFromObject(m); solid(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y);
}

function buildWorld() {
  // sea, land, harbor terminal
  const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ color: sc('#3d6672'), roughness: 0.35, metalness: 0.05 }));
  water.rotation.x = -PI / 2; water.position.set(0, -0.6, 4000 + SHORE); water.receiveShadow = true; scene.add(water);
  scene.add(plane(4000, 4000, std({ map: retex(grassTex, 400, 400) }), 0, SHORE - 2000, -0.02));
  const T = TERMINAL;
  scene.add(plane(T.x1 - T.x0, T.z1 - SHORE + 0.5, std({ map: retex(concreteTex, (T.x1 - T.x0) / 16, (T.z1 - SHORE) / 16) }), (T.x0 + T.x1) / 2, (SHORE + T.z1) / 2, 0.01));
  for (let k = 0; k < NCELL; k++) { const [x, z] = cellPos(k); if (z < SHORE - 1 || (x > T.x0 && x < T.x1 && z < T.z1)) G.land[k] = 1; }
  // seawall along the shoreline and around the terminal
  const sw = (x0, x1, z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 1.6, z1 - z0), MAT.seawall); m.position.set((x0 + x1) / 2, -0.75, (z0 + z1) / 2); m.receiveShadow = true; stat(m); };
  sw(-2000, T.x0, SHORE - 0.6, SHORE); sw(T.x1, 2000, SHORE - 0.6, SHORE); sw(T.x0, T.x0 + 0.6, SHORE, T.z1); sw(T.x1 - 0.6, T.x1, SHORE, T.z1); sw(T.x0, T.x1, T.z1 - 0.6, T.z1);
  for (let x = T.x0 + 4; x < T.x1; x += 8) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.7, 8), MAT.bollard); b.position.set(x, 0.35, T.z1 - 1.2); b.castShadow = true; stat(b); }
  // promenade between the shore drive and the water
  scene.add(plane(4000, SHORE - (SHORE_DRIVE + 7) - 3.2, std({ map: retex(concreteTex, 250, 1) }), 0, (SHORE + SHORE_DRIVE + 10.2) / 2, 0.012));

  // streets: asphalt, sidewalks, lane lines
  const road = (w, d, x, z, y) => scene.add(plane(w, d, std({ map: retex(asphaltTex, Math.max(1, w / 30), Math.max(1, d / 30)) }), x, z, y));
  const walk = (w, d, x, z, y) => scene.add(plane(w, d, std({ map: retex(sidewalkTex, Math.max(1, w / 10), Math.max(1, d / 10)) }), x, z, y));
  const ZN = -230, ZS = SHORE_DRIVE + 7;
  for (const z of AVENUES) {
    road(480, 16, 0, z, 0.002);
    for (const s of [-1, 1]) walk(480, 3.2, 0, z + s * 9.6, 0.02);
    for (const s of [-0.18, 0.18]) stat(plane(480, 0.18, MAT.line, 0, z + s, 0.03));
    for (let x = -238; x < 238; x += 7) { if (CROSS.some(c => Math.abs(x + 1.5 - c) < 10)) continue; for (const s of [-1, 1]) stat(plane(3, 0.15, MAT.white, x + 1.5, z + s * 4, 0.03)); }
  }
  road(4000, 14, 0, SHORE_DRIVE, 0.002); walk(4000, 3.2, 0, SHORE_DRIVE - 8.6, 0.02);
  stat(plane(4000, 0.18, MAT.line, 0, SHORE_DRIVE, 0.03));
  for (const x of CROSS) {
    road(14, ZS - ZN, x, (ZN + ZS) / 2, 0.006);
    for (const s of [-1, 1]) walk(3.2, ZS - ZN - 14, x + s * 8.6, (ZN + ZS) / 2 - 3.5, 0.025);
    for (let z = ZN; z < ZS; z += 7) { if (AVENUES.some(a => Math.abs(z + 1.5 - a) < 11) || Math.abs(z + 1.5 - SHORE_DRIVE) < 10) continue; stat(plane(0.15, 3, MAT.white, x, z + 1.5, 0.03)); }
    for (const a of AVENUES) for (const s of [-1, 1]) stat(plane(12, 0.4, MAT.white, x, a + s * 8.6, 0.035)); // stop lines
  }
  stat(plane(14, 0.4, MAT.white, 0, SHORE_DRIVE - 7.6, 0.035));

  // blocks: rows of houses facing the streets, with lots, shops and parks in the middle
  let k = 0;
  const xr = [[-240, -165], [-165, -55], [-55, 55], [55, 165], [165, 240]];
  const rows = [ // [house center z, facing (rot), yard depth]
    [-189.7, 0, 7], [-150.3, PI, 7], [-99.7, 0, 7], [-60.3, PI, 7], [-9.7, 0, 7], [29.7, PI, 5.5], [51.3, 0, 5.5]];
  const middles = [[-125, 26], [-35, 26]]; // open strips between back yards: [center z, depth]
  for (const [xa, xb] of xr) {
    const x0 = xa + (xa === -240 ? 6 : 12), x1 = xb - (xb === 240 ? 12 : 12);
    for (const [hz, rot, yd] of rows) {
      for (let x = x0 + 5; x + 9 < x1; x += 17) {
        if (Math.random() < 0.12) { oak(x + rnd(-2, 2), hz, 2.6 + Math.random()); continue; } // an empty lot
        house(x, hz, 10, 9, rnd(4.6, 5.4), WALLS[k % 5], ROOFS[(k * 3) % 5], rot, yd); k++;
        if (Math.random() < 0.5) oak(x + rnd(-3, 3), hz + (rot ? 1 : -1) * (4.5 + yd * 0.5), 2 + Math.random() * 1.2);
      }
    }
    for (const [mz, md] of middles) {
      const cx = (x0 + x1) / 2, w = x1 - x0 - 6;
      if (xa === 55 && mz === -125) { // the spire stands in this lot: churned-up dirt
        scene.add(plane(w, md - 2, std({ map: retex(lotTex, w / 20, 1) }), cx, mz, 0.01));
        continue;
      }
      const r = (Math.abs(xa) * 7 + Math.abs(mz)) % 3;
      if (r === 0) { commercial(cx, mz, Math.min(36, w - 10), 16, rnd(8, 12), ['#c4b8a2', '#b7ad9b', '#bfb19a'][k % 3], '#8d8a83'); k++; }
      else if (r === 1) { scene.add(plane(w, md - 4, std({ map: retex(lotTex, w / 20, 1) }), cx, mz, 0.01)); for (let x = x0 + 8; x < x1 - 8; x += rnd(9, 16)) if (Math.random() < 0.55) car(CIVS[(Math.random() * 6) | 0], x, mz + rnd(-6, 6), PI / 2 + rnd(-0.1, 0.1), Math.random() < 0.2); }
      else for (let i = 0; i < 9; i++) oak(rnd(x0 + 5, x1 - 5), mz + rnd(-8, 8), 2.2 + Math.random() * 1.6);
    }
  }
  // street furniture: palms and lamps along the avenues, power lines on one
  for (const z of AVENUES) for (let x = -230; x < 230; x += 24) {
    if (CROSS.some(c => Math.abs(x - c) < 14)) continue;
    palm(x, z - 11.4, 8 + Math.random() * 3); lamp(x + 12, z + 10.4, 1);
  }
  for (let x = -230; x < 230; x += 22) if (!CROSS.some(c => Math.abs(x - c) < 12) && Math.abs(x) > 74) palm(x, SHORE_DRIVE + 9.2, 8 + Math.random() * 2.5);
  powerLine(-80 - 12.2, -235, 235);
  // traffic left where it stopped: parked along the curbs, some burnt out, a few askew in the lanes
  for (const z of AVENUES) for (const side of [-1, 1]) for (let x = -230; x < 230; x += rnd(10, 26)) {
    if (CROSS.some(c => Math.abs(x - c) < 14) || Math.random() < 0.35) continue;
    car(CIVS[(Math.random() * 6) | 0], x, z + side * 6.6, (side > 0 ? 0 : PI) + rnd(-0.06, 0.06), Math.random() < 0.15);
  }
  for (let i = 0; i < 10; i++) { const z = AVENUES[(Math.random() * 3) | 0]; const x = rnd(-220, 220); if (CROSS.some(c => Math.abs(x - c) < 14)) continue; car(CIVS[(Math.random() * CIVS.length) | 0], x, z + rnd(-3, 3), rnd(0, TAU), Math.random() < 0.4); }
  car('civ_city_bus', 120, SHORE_DRIVE - 3.5, 0.05, false); car('civ_school_bus' in MODELS ? 'civ_school_bus' : 'civ_city_bus', -130, SHORE_DRIVE + 3.5, PI, true);

  buildFOB();
  mergeStatic();
  buildMinimapBase();
}

// ------------------------------------------------------------------ the landing zone on the ferry terminal
const wallPosts = [];
function buildFOB() {
  const n = Math.round(TAU * FOB_R / 1.15), d = new THREE.Object3D();
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 1.2, 1.1), MAT.hesco, n); let c = 0;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, x = FOB.x + Math.cos(a) * FOB_R, z = FOB.z + Math.sin(a) * FOB_R;
    if (!walkable(x, z) || z > TERMINAL.z1 - 3) continue;
    if (Math.abs(x) < 5 && z < FOB.z) continue; // the gate on the shore drive
    d.position.set(x, 0.6, z); d.rotation.set(0, -a, 0); d.updateMatrix(); im.setMatrixAt(c++, d.matrix); wallPosts.push([x, z]);
  }
  im.count = c; im.castShadow = im.receiveShadow = true; scene.add(im); S.wallMesh = im;
  for (const [x, z] of [[-20, 122], [20, 122]]) { const p = new THREE.Mesh(new THREE.RingGeometry(7, 7.6, 40), MAT.pad); p.rotation.x = -PI / 2; p.position.set(x, 0.04, z); scene.add(p); }
  for (let i = 0; i < 12; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 1.2), MAT.crate); b.position.set(-48 + (i % 4) * 1.4, 0.5, 100 + Math.floor(i / 4) * 1.4); b.castShadow = b.receiveShadow = true; stat(b); }
  solid(-49, 99, -42.5, 104, 1);
}

// ------------------------------------------------------------------ flow fields toward the landing zone
const NB8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function bfs(seed) {
  const f = new Int32Array(NCELL).fill(-1), q = new Int32Array(NCELL); let h = 0, t = 0;
  const nb = [1, -1, G.W, -G.W, G.W + 1, G.W - 1, -G.W + 1, -G.W - 1];
  for (let k = 0; k < NCELL; k++) if (G.land[k] && !G.block[k] && seed(k)) { f[k] = 0; q[t++] = k; }
  while (h < t) {
    const k = q[h++], d = f[k] + 1, i = k % G.W;
    for (let n = 0; n < 8; n++) {
      const kk = k + nb[n]; if (kk < 0 || kk >= NCELL || Math.abs(kk % G.W - i) > 1) continue;
      if (f[kk] !== -1 || !G.land[kk] || G.block[kk]) continue;
      if (n >= 4 && (G.block[k + nb[n & 1 ? 1 : 0]] || G.block[k + (n < 6 ? G.W : -G.W)])) continue; // no corner cutting
      f[kk] = d; q[t++] = kk;
    }
  }
  return f;
}
function buildFlowField() {
  G.dist = bfs(k => { const [x, z] = cellPos(k); return Math.hypot(x - FOB.x, z - FOB.z) < FOB_R - 4; });
  // three approach lanes: squads head for different points on the perimeter
  G.lanes = [[-55, -38], [0, -44], [55, -38]].map(([ox, oz]) => { const [px, pz] = freeSpot(FOB.x + ox, FOB.z + oz); return bfs(k => { const [x, z] = cellPos(k); return Math.hypot(x - px, z - pz) < 10; }); });
  // drop zones: a far band in the north half of the map and a nearer band for the first waves
  S.spawns = []; S.near = [];
  for (let k = 0; k < NCELL; k += 3) { const d = G.dist[k]; if (d > 110 && d < 180) S.spawns.push(k); else if (d > 55 && d <= 110) S.near.push(k); }
}

// ------------------------------------------------------------------ minimap (x -240..240, z -260..220)
const mm = $('minimap'), mctx = mm.getContext('2d'); let mmBase = null;
const MM = { x0: -240, z0: -260, s: 220 / 480 };
const mmP = (x, z) => [(x - MM.x0) * MM.s, (z - MM.z0) * MM.s];
function buildMinimapBase() {
  const c = document.createElement('canvas'); c.width = c.height = 220; const x = c.getContext('2d');
  x.fillStyle = '#21404a'; x.fillRect(0, 0, 220, 220);
  const img = x.getImageData(0, 0, 220, 220);
  for (let py = 0; py < 220; py++) for (let px = 0; px < 220; px++) {
    const k = gi(MM.x0 + (px + 0.5) / MM.s, MM.z0 + (py + 0.5) / MM.s); if (k < 0 || !G.land[k]) continue;
    const o = (py * 220 + px) * 4, b = G.block[k];
    img.data[o] = b ? 125 : 70; img.data[o + 1] = b ? 122 : 74; img.data[o + 2] = b ? 114 : 58; img.data[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  x.fillStyle = 'rgba(40,42,44,.9)';
  for (const z of AVENUES) { const [, a] = mmP(0, z - 8), [, b] = mmP(0, z + 8); x.fillRect(0, a, 220, b - a); }
  { const [, a] = mmP(0, SHORE_DRIVE - 7), [, b] = mmP(0, SHORE_DRIVE + 7); x.fillRect(0, a, 220, b - a); }
  for (const cx of CROSS) { const [a] = mmP(cx - 7, 0), [b] = mmP(cx + 7, 0); const [, t] = mmP(0, -230), [, u] = mmP(0, SHORE_DRIVE + 7); x.fillRect(a, t, b - a, u - t); }
  mmBase = c;
}
function drawMinimap() {
  if (!mmBase) return;
  mctx.drawImage(mmBase, 0, 0);
  for (const e of enemies) { if (!e.alive) continue; const p = mmP(e.pos.x, e.pos.z); const s = e.type === 'walker' || e.type === 'spire' ? 5 : e.type === 'pod' ? 4 : 2.5;
    mctx.fillStyle = e.type === 'pod' ? '#ff9a6a' : e.type === 'spire' ? '#ff3020' : '#e0402c'; mctx.fillRect(p[0] - s / 2, p[1] - s / 2, s, s); }
  const f = mmP(FOB.x, FOB.z); mctx.strokeStyle = S.wall > 0 ? '#3fae8a' : '#d9534f'; mctx.lineWidth = 1.5; mctx.beginPath(); mctx.arc(f[0], f[1], FOB_R * MM.s, 0, TAU); mctx.stroke();
  for (const u of units) { if (!u.alive || u.boarded) continue; const p = mmP(u.pos.x, u.pos.z); mctx.fillStyle = u === active ? '#ffffff' : '#5fb4ff'; mctx.fillRect(p[0] - 2, p[1] - 2, 4, 4); }
  const t = mmP(camTarget.x, camTarget.z); mctx.strokeStyle = 'rgba(255,255,255,.5)'; mctx.lineWidth = 1; mctx.strokeRect(t[0] - 8, t[1] - 6, 16, 12);
}

// ------------------------------------------------------------------ effects
const FX = {};
function initFX() {
  FX.parts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 3000);
  FX.parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage); FX.parts.frustumCulled = false; scene.add(FX.parts); FX.P = [];
  FX.parts.setColorAt(0, new THREE.Color()); // allocates the color buffer for all 3000 while count is still 3000
  FX.smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: sc('#5a5550'), transparent: true, opacity: 0.55, depthWrite: false, roughness: 1, flatShading: true }), 900);
  FX.smoke.instanceMatrix.setUsage(THREE.DynamicDrawUsage); FX.smoke.frustumCulled = false; scene.add(FX.smoke); FX.S = [];
  FX.decals = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 16).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 2000);
  FX.decals.frustumCulled = false; FX.dI = 0; scene.add(FX.decals);
  const d = new THREE.Object3D(); d.scale.set(0, 0, 0); d.updateMatrix(); const black = new THREE.Color(0);
  for (let i = 0; i < 2000; i++) { FX.decals.setMatrixAt(i, d.matrix); FX.decals.setColorAt(i, black); }
  const TMAX = 600; FX.trPos = new Float32Array(TMAX * 6); FX.trCol = new Float32Array(TMAX * 6); FX.T = []; FX.TMAX = TMAX;
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(FX.trPos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(FX.trCol, 3));
  FX.tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  FX.tracers.frustumCulled = false; scene.add(FX.tracers);
  FX.dummy = new THREE.Object3D();
}
function particle(x, y, z, vx, vy, vz, life, color, size = 0.25, grav = 18) { if (FX.P.length < 3000) FX.P.push({ x, y, z, vx, vy, vz, l: life, c: sc(color), s: size, g: grav }); }
function puff(x, y, z, s, life = 3) { if (FX.S.length < 900) FX.S.push({ x, y, z, s, l: life, L: life, r: rnd(0, TAU) }); }
function decal(x, z, r, color) {
  const d = FX.dummy; d.position.set(x, 0.05 + (FX.dI % 50) * 0.0004, z); d.rotation.set(0, rnd(0, TAU), 0); d.scale.set(r, 1, r * rnd(0.6, 1)); d.updateMatrix();
  FX.decals.setMatrixAt(FX.dI, d.matrix); FX.decals.setColorAt(FX.dI, sc(color)); FX.dI = (FX.dI + 1) % 2000;
  FX.decals.instanceMatrix.needsUpdate = true; FX.decals.instanceColor.needsUpdate = true;
}
function tracer(a, b, color, life = 0.06) { if (FX.T.length >= FX.TMAX) FX.T.shift(); FX.T.push({ a: a.clone(), b: b.clone(), c: sc(color), l: life, L: life }); }
function flash(x, y, z, power) { particle(x, y, z, 0, 0, 0, 0.07, '#ffd890', Math.min(2.6, 0.5 + power / 120), 0); } // particles are cubes: keep the flash small
let shake = 0;
function explosion(x, z, r, dmgUnits = true, y = 0.5, edmg = r * 12) {
  for (let k = 0; k < 18 + r * 5; k++) { const a = rnd(0, TAU), v = rnd(4, 10 + r * 2); particle(x, y + 0.5, z, Math.cos(a) * v, rnd(4, 10 + r), Math.sin(a) * v, rnd(0.3, 0.9), Math.random() < 0.5 ? '#ffd27a' : '#ff7a2a', rnd(0.2, 0.5 + r * 0.04)); }
  for (let k = 0; k < 4 + r; k++) puff(x + rnd(-r, r) / 2, y + rnd(0.5, 2), z + rnd(-r, r) / 2, rnd(1.2, 1.5 + r * 0.25), rnd(3, 6));
  flash(x, y + 3, z, 40 + r * 25);
  decal(x, z, r * 0.45, '#2b2723');
  damageEnemiesIn(x, z, r, edmg, y);
  if (dmgUnits) for (const u of units) if (u.alive && !u.boarded && (u.ground || (u.alt || 0) < 4) && Math.hypot(u.pos.x - x, u.pos.z - z) < r * 0.7) damage(u, u.type === 'soldier' ? 80 : 30);
  const dc = camTarget.distanceTo(new V3(x, 0, z)); shake = Math.max(shake, clamp(r / 6 - dc / 150, 0, 1.2));
}
function updateFX(dt) {
  const d = FX.dummy;
  for (let i = FX.P.length - 1; i >= 0; i--) { const p = FX.P[i]; p.l -= dt; if (p.l <= 0) { FX.P[i] = FX.P[FX.P.length - 1]; FX.P.pop(); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.1) { p.y = 0.1; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; } }
  for (let i = 0; i < FX.P.length; i++) { const p = FX.P[i]; d.position.set(p.x, p.y, p.z); d.rotation.set(0, 0, 0); d.scale.setScalar(p.s); d.updateMatrix(); FX.parts.setMatrixAt(i, d.matrix); FX.parts.setColorAt(i, p.c); }
  FX.parts.count = FX.P.length; FX.parts.instanceMatrix.needsUpdate = true; FX.parts.instanceColor.needsUpdate = true;
  for (let i = FX.S.length - 1; i >= 0; i--) { const s = FX.S[i]; s.l -= dt; if (s.l <= 0) { FX.S[i] = FX.S[FX.S.length - 1]; FX.S.pop(); continue; } s.y += 1.6 * dt; s.x += 0.8 * dt; s.s += 0.7 * dt; }
  for (let i = 0; i < FX.S.length; i++) { const s = FX.S[i]; d.position.set(s.x, s.y, s.z); d.rotation.set(s.r, s.r, 0); d.scale.setScalar(s.s * Math.min(1, s.l / s.L * 2)); d.updateMatrix(); FX.smoke.setMatrixAt(i, d.matrix); }
  FX.smoke.count = FX.S.length; FX.smoke.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < FX.TMAX; i++) {
    const o = i * 6;
    if (i < FX.T.length) { const t = FX.T[i]; t.l -= dt; const k = Math.max(0, t.l / t.L); FX.trPos.set([t.a.x, t.a.y, t.a.z, t.b.x, t.b.y, t.b.z], o); FX.trCol.set([t.c.r * k, t.c.g * k, t.c.b * k, t.c.r * k, t.c.g * k, t.c.b * k], o); }
    else FX.trPos.fill(0, o, o + 6);
  }
  for (let i = FX.T.length - 1; i >= 0; i--) if (FX.T[i].l <= 0) FX.T.splice(i, 1);
  FX.tracers.geometry.attributes.position.needsUpdate = true; FX.tracers.geometry.attributes.color.needsUpdate = true;
}

// ------------------------------------------------------------------ alien forces
// An organized machine army: squads of troopers under a leader, walkers, drones, delivered by drop pods
// from the mothership. They take cover, fire visible energy bolts and fall back when their leader dies.
// The anti-air spire keeps the jets away until it is destroyed.
const ETYPES = {
  trooper: { model: 'alien2_trooper', hp: 5, r: 0.7, speed: 3.7, range: 70, cap: 150, halo: 3.0, armor: 1, legAmp: 0.55 },
  leader: { model: 'alien2_leader', hp: 9, r: 0.7, speed: 3.7, range: 75, cap: 30, halo: 3.4, armor: 1, legAmp: 0.55 },
  walker: { model: 'alien2_walker', hp: 110, r: 2.8, speed: 2.1, range: 120, cap: 10, halo: 12, armor: 0.25, legAmp: 0.32 },
  drone: { model: 'alien2_drone', hp: 4, r: 1.3, speed: 8, range: 100, cap: 30, halo: 6, armor: 1, air: true },
  recon: { model: 'alien2_recon', hp: 3, r: 0.8, speed: 9, range: 0, cap: 20, halo: 4, armor: 1, air: true },
  pod: { model: 'alien2_pod', hp: 150, r: 2.4, speed: 0, range: 0, cap: 16, halo: 12, armor: 0.4 },
  spire: { model: 'alien2_spire', hp: 520, r: 3.4, speed: 0, range: 300, cap: 1, halo: 16, armor: 0.06 },
};
const enemies = [], squads = [], bolts = [];
const EV = {};
let haloMesh = null, boltCore = null, boltGlow = null;
const _root = new THREE.Object3D(), _part = new THREE.Object3D(); _root.add(_part);
function radialTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
function initEnemies() {
  // walking units and drones are drawn instanced: one InstancedMesh per part and material, legs swung about the hip
  for (const type of ['trooper', 'leader', 'walker', 'drone', 'recon']) {
    const src = MODELS[ETYPES[type].model]; src.updateMatrixWorld(true);
    const parts = [];
    for (const name of ['Body', 'LegL', 'LegR']) {
      const node = src.getObjectByName(name); if (!node) continue;
      const meshes = [], list = node.isMesh ? [node] : node.children.filter(c => c.isMesh);
      for (const m of list) {
        const g = m.geometry.clone(); if (m !== node) { m.updateMatrix(); g.applyMatrix4(m.matrix); }
        const im = new THREE.InstancedMesh(g, m.material, ETYPES[type].cap); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; scene.add(im); meshes.push(im);
      }
      parts.push({ name, pivot: node.position.clone(), meshes });
    }
    EV[type] = parts;
  }
  haloMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({ map: radialTexture(), color: new THREE.Color(1.0, 0.12, 0.04), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 300);
  haloMesh.frustumCulled = false; haloMesh.renderOrder = 2; haloMesh.count = 0; scene.add(haloMesh);
  boltCore = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 1.8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.22, 0.08), toneMapped: false }), 600);
  boltGlow = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.02), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 600);
  for (const m of [boltCore, boltGlow]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
  S.waveT = 5; S.reinforceT = 70; S.insideT = 0;
  // the spire, landed before we arrived, with a squad guarding it
  const rec = prepModel('alien2_spire'), head = rec.model.getObjectByName('SpireHead'), guns = rec.model.getObjectByName('SpireGuns');
  head.attach(guns); rec.wrap.position.copy(SPIRE_POS); rec.head = head; rec.guns = guns; rec.gunsRest = guns.rotation.z;
  solid(SPIRE_POS.x - 2.6, SPIRE_POS.z - 2.6, SPIRE_POS.x + 2.6, SPIRE_POS.z + 2.6, 18);
  S.spire = spawnEnemy('spire', SPIRE_POS.x, SPIRE_POS.z, { rec, yaw: 0 });
  decal(SPIRE_POS.x, SPIRE_POS.z, 8, '#151210');
  spawnSquad(SPIRE_POS.x - 12, SPIRE_POS.z + 14, { hold: [SPIRE_POS.x, SPIRE_POS.z + 12] });
  for (let i = 0; i < 2; i++) { const e = spawnEnemy('recon', SPIRE_POS.x + rnd(-10, 10), SPIRE_POS.z + rnd(-10, 10)); if (e) e.alt = 16 + i * 4; }
}
function spawnEnemy(type, x, z, extra = {}) {
  const T = ETYPES[type];
  if (enemies.filter(e => e.type === type && e.alive).length >= T.cap) return null;
  const e = Object.assign({ type, pos: new V3(x, 0, z), yaw: Math.atan2(-(FOB.z - z), FOB.x - x), hp: T.hp, alive: true, cd: rnd(0.5, 2), burst: 3, tt: rnd(0, 0.5),
    target: null, goal: null, phase: rnd(0, TAU), moving: false, lane: (Math.random() * 3) | 0, alt: T.air ? 24 : 0 }, extra);
  enemies.push(e); return e;
}
function spawnSquad(x, z, opt = {}) {
  const around = r => freeSpot(x + rnd(-r, r), z + rnd(-r, r));
  const sq = Object.assign({ members: [], broken: 0, lane: (Math.random() * 3) | 0 }, opt);
  const [lx, lz] = around(4); sq.leader = spawnEnemy('leader', lx, lz, { squad: sq, lane: sq.lane, slot: -1 }); if (sq.leader) sq.members.push(sq.leader);
  for (let i = 0; i < (S.time > 120 ? 5 : 4); i++) { const [px, pz] = around(6); const e = spawnEnemy('trooper', px, pz, { squad: sq, lane: sq.lane, slot: i }); if (e) sq.members.push(e); }
  squads.push(sq); return sq;
}
// ---------------- drop pods and waves
const MS = { pos: new V3(-40, 330, -620), scale: 6 };
function launchPod(landK, cargo) {
  const live = enemies.filter(e => e.type === 'pod' && e.alive);
  if (live.length >= ETYPES.pod.cap) { const old = live.find(e => !e.falling && !(e.releaseT > 0)); if (!old) return; removePod(old); }
  const [x, z] = cellPos(landK);
  const rec = prepModel('alien2_pod'); rec.petals = [0, 1, 2, 3].map(i => rec.model.getObjectByName('Petal' + i)); rec.rubble = rec.model.getObjectByName('Rubble'); rec.rubble.visible = false;
  const start = new V3(MS.pos.x + rnd(-250, 250), MS.pos.y - 50, MS.pos.z + rnd(-150, 150));
  const pod = spawnEnemy('pod', x, z, { rec, falling: true, t: 0, dur: rnd(4.5, 5.8), start, end: new V3(x, -0.4, z), cargo, open: 0, tilt: [rnd(-0.1, 0.1), rnd(-0.1, 0.1)] });
  if (!pod) { scene.remove(rec.wrap); return; }
  pod.pos.copy(start); pod.blocked = false;
}
function removePod(p) { p.alive = false; scene.remove(p.rec.wrap); if (p.blocked) rectCells(p.pos.x - 1.4, p.pos.z - 1.4, p.pos.x + 1.4, p.pos.z + 1.4, k => { G.block[k] = 0; G.hgt[k] = 0; }); }
function launchWave() {
  if (enemies.filter(e => e.alive && e.type !== 'pod' && e.type !== 'spire').length > 95) return;
  const t = S.time, n = Math.min(5, 2 + Math.floor(t / 80));
  for (let i = 0; i < n; i++) {
    const band = !S.flags.firstPod || Math.random() < 0.55 ? S.near : S.spawns;
    const r = Math.random();
    const cargo = t > 60 && r < 0.25 ? 'walker' : t > 30 && r < 0.48 ? 'drones' : 'squad';
    launchPod(band[(Math.random() * band.length) | 0], cargo);
  }
  if (!S.flags.firstPod) { S.flags.firstPod = true; toast('CONTACT. Drop pods coming down north of the harbor.', 'hq', 'Contact! Drop pods, north of the harbor!', 3); }
}
function podLanded(p) {
  p.falling = false; p.pos.copy(p.end);
  explosion(p.pos.x, p.pos.z, 9, true, 0.5, 0);
  decal(p.pos.x, p.pos.z, 7, '#151210');
  for (let k = 0; k < 14; k++) puff(p.pos.x + rnd(-5, 5), rnd(1, 4), p.pos.z + rnd(-5, 5), rnd(2, 4), rnd(5, 9));
  p.rec.rubble.visible = true; p.releaseT = 1.6;
  solid(p.pos.x - 1.4, p.pos.z - 1.4, p.pos.x + 1.4, p.pos.z + 1.4, 6); p.blocked = true;
}
function releaseCargo(p) {
  if (p.cargo === 'squad') spawnSquad(p.pos.x, p.pos.z);
  else if (p.cargo === 'walker') {
    const [x, z] = freeSpot(p.pos.x + rnd(-7, 7), p.pos.z + rnd(-7, 7)); spawnEnemy('walker', x, z);
    if (!S.flags.walker) { S.flags.walker = true; toast('Walker on the ground. Small arms won\'t stop it: Abrams, Hellfires or the ships.', 'hq', 'Walker on the ground! Get the Abrams on it.', 3); }
  } else {
    for (let i = 0; i < 3; i++) { const e = spawnEnemy('drone', p.pos.x + rnd(-6, 6), p.pos.z + rnd(-6, 6)); if (e) e.alt = 10 + i * 4; }
    const r = spawnEnemy('recon', p.pos.x, p.pos.z); if (r) r.alt = 22;
    if (!S.flags.drones) { S.flags.drones = true; toast('Drones up. Recon drones spot for the others; the gunship drones hunt helicopters.', 'hq', 'Drones up! Watch the sky.', 2); }
  }
}
// ---------------- bolts
const _q = new THREE.Quaternion(), _up = new V3(0, 1, 0), _tmpv = new V3();
function fireBolt(from, to, speed, dmg, splash, spread, big) {
  const d = new V3().subVectors(to, from).normalize();
  d.x += rnd(-spread, spread); d.y += rnd(-spread, spread) * 0.5; d.z += rnd(-spread, spread); d.normalize();
  if (bolts.length > 590) bolts.shift();
  bolts.push({ p: from.clone(), v: d.multiplyScalar(speed), dmg, splash, life: 4, big });
  particle(from.x, from.y, from.z, 0, 0, 0, 0.06, '#ff5030', big ? 0.9 : 0.4, 0);
}
function armorOf(u) { return u.type === 'soldier' ? 1 : ({ m1a2: 0.3, m2_bradley: 0.5, stryker: 0.6, hmmwv: 0.8 })[u.model] || 0.9; }
function boltImpact(b, unit) {
  const p = b.p;
  for (let k = 0; k < (b.big ? 14 : 6); k++) particle(p.x, Math.max(0.2, p.y), p.z, rnd(-4, 4), rnd(1, 5), rnd(-4, 4), rnd(0.2, 0.45), Math.random() < 0.5 ? '#ff4a2a' : '#ffb070', b.big ? 0.3 : 0.15);
  if (p.y < 1.5) decal(p.x, p.z, b.big ? 1.6 : 0.5, '#1a1311');
  if (b.splash) {
    flash(p.x, p.y + 1, p.z, 60);
    for (let k = 0; k < 4; k++) puff(p.x + rnd(-1, 1), p.y + 1, p.z + rnd(-1, 1), rnd(1, 1.8), 3);
    for (const u of units) if (u.alive && !u.boarded) { const d = Math.hypot(u.pos.x - p.x, u.pos.z - p.z, ((u.alt || 0) + 1) - p.y); if (d < b.splash + u.radius) damage(u, b.dmg * (1 - d / (b.splash + u.radius) * 0.6) * armorOf(u)); }
    if (S.wall > 0 && Math.abs(Math.hypot(p.x - FOB.x, p.z - FOB.z) - FOB_R) < b.splash) S.wall -= b.dmg * 0.0003;
  } else if (unit) damage(unit, b.dmg * armorOf(unit));
}
function updateBolts(dt) {
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i]; b.life -= dt; b.p.addScaledVector(b.v, dt);
    let hit = b.life <= 0 || b.p.y <= 0.1 || b.p.y < roofAt(b.p.x, b.p.z) - 0.2, unit = null;
    if (!hit) for (const u of units) {
      if (!u.alive || u.boarded) continue;
      const cy = (u.alt || 0) + (u.type === 'soldier' ? 1.1 : 1.6);
      if (Math.abs(b.p.x - u.pos.x) < u.radius + 0.6 && Math.abs(b.p.z - u.pos.z) < u.radius + 0.6 && Math.abs(b.p.y - cy) < (u.type === 'soldier' ? 1.1 : 1.8)) { hit = true; unit = u; break; }
    }
    if (!hit && S.wall > 0 && b.p.y < 1.4) { const d = Math.hypot(b.p.x - FOB.x, b.p.z - FOB.z); if (Math.abs(d - FOB_R) < 0.7 && b.p.z < TERMINAL.z1 - 3) { hit = true; S.wall -= b.dmg * 0.0002; } }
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
// ---------------- damage to aliens
function damageEnemy(e, amt, explosive) {
  if (!e.alive || e.falling) return;
  const T = ETYPES[e.type];
  const k = explosive ? (e.type === 'walker' ? (amt >= 55 ? 1 : 0.35) : e.type === 'pod' ? 0.6 : e.type === 'spire' ? (amt >= 55 ? 0.8 : 0.2) : 1) : T.armor;
  e.hp -= amt * k;
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  e.alive = false; S.kills++;
  const y = e.type === 'drone' || e.type === 'recon' ? e.alt : 1;
  if (e.type === 'spire') {
    for (let i = 0; i < 5; i++) setTimeout(() => explosion(e.pos.x + rnd(-3, 3), e.pos.z + rnd(-3, 3), 7, false, rnd(2, 14), 0), i * 260);
    for (let k = 0; k < 40; k++) puff(e.pos.x + rnd(-4, 4), rnd(2, 16), e.pos.z + rnd(-4, 4), rnd(2.5, 4.5), rnd(8, 14));
    e.rec.head.visible = false; e.rec.wrap.rotation.set(0.18, 0, 0.12); e.rec.wrap.position.y = -3;
    e.rec.model.traverse(o => { if (o.isMesh && /glow/i.test(o.material.name)) { o.material = o.material.clone(); o.material.emissiveIntensity = 0.15; } });
    S.fires.push([e.pos.x, e.pos.z, 1.6]);
    toast('Spire destroyed. The sky is clear: jets are cleared in (Z, X, V).', 'hq', 'Spire is down! Air support is cleared hot.', 3); S.spireDown = true;
    return;
  }
  if (e.type === 'walker' || e.type === 'pod') { explosion(e.pos.x, e.pos.z, 6, true, y, 0); for (let k = 0; k < 18; k++) puff(e.pos.x + rnd(-3, 3), rnd(2, 6), e.pos.z + rnd(-3, 3), rnd(2, 3.5), rnd(6, 10)); }
  else { for (let k = 0; k < 16; k++) particle(e.pos.x, y + 1, e.pos.z, rnd(-5, 5), rnd(2, 7), rnd(-5, 5), rnd(0.3, 0.8), Math.random() < 0.6 ? '#ff5a30' : '#2a2a2e', rnd(0.1, 0.3)); flash(e.pos.x, y + 1, e.pos.z, 25); decal(e.pos.x, e.pos.z, 0.9, '#141212'); }
  if (e.type === 'pod') removePod(e);
  if (e.squad) {
    const sq = e.squad; sq.members = sq.members.filter(m => m !== e);
    if (sq.leader === e) { sq.leader = null; sq.broken = 12; if (!S.flags.leader) { S.flags.leader = true; toast('Squad leader down. That squad is falling back.', 'squad', 'Got their leader! They are pulling back.', 2); } }
  }
}
function damageEnemiesIn(x, z, r, dmg, y = 0) {
  if (!dmg) return;
  for (const e of enemies) {
    if (!e.alive || e.falling) continue;
    const ey = e.type === 'drone' || e.type === 'recon' ? e.alt : e.type === 'spire' ? Math.min(y, 6) : 0;
    const d = Math.hypot(e.pos.x - x, e.pos.z - z), R = r + ETYPES[e.type].r;
    if (d < R && Math.abs(ey - y) < r + 3) damageEnemy(e, dmg * (1 - d / R * 0.6), true);
  }
}
function nearestEnemy(x, z, range, needLos) {
  let best = null, bd = range * range;
  for (const e of enemies) {
    if (!e.alive || e.falling) continue;
    const dx = e.pos.x - x, dz = e.pos.z - z, d = dx * dx + dz * dz;
    const w = e.type === 'pod' || e.type === 'spire' ? d * 2.5 : d;
    if (w < bd && (!needLos || e.type === 'drone' || e.type === 'recon' || losClear(x, z, e.pos.x, e.pos.z))) { bd = w; best = e; }
  }
  return best;
}
// ---------------- movement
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
    if (e.type === 'spire' && !(u.air && u.alt > 3)) continue; // the spire only shoots at aircraft
    const dx = u.pos.x - e.pos.x, dz = u.pos.z - e.pos.z; let d = dx * dx + dz * dz;
    if (u.air && u.alt > 3) d *= e.type === 'drone' ? 0.4 : 0.6; // aircraft draw fire: the drones hunt them
    if (d > bd) continue;
    const exposedAir = u.air && u.alt > roofAt(u.pos.x, u.pos.z) + 2;
    if (e.type === 'spire' && !losClear(e.pos.x, e.pos.z, u.pos.x, u.pos.z) && u.alt < 12) continue; // low behind the houses: hidden
    if (e.type !== 'drone' && e.type !== 'spire' && !exposedAir && !losClear(e.pos.x, e.pos.z, u.pos.x, u.pos.z)) continue;
    bd = d; best = u;
  }
  return best;
}
function nearestWallPoint(x, z) { let best = null, bd = Infinity; for (const p of wallPosts) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; best = p; } } return best; }
function updateEnemies(dt) {
  S.waveT -= dt; if (S.waveT <= 0) { launchWave(); S.waveT = Math.max(10, 22 - S.time / 18); }
  for (const sq of squads) if (sq.broken > 0) sq.broken -= dt;
  const spotted = new Set();
  for (const e of enemies) if (e.alive && (e.type === 'drone' || e.type === 'recon') && e.target) spotted.add(e.target);
  for (const e of enemies) {
    if (!e.alive) continue;
    const T = ETYPES[e.type];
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
    const acc = t && spotted.has(t) ? 0.5 : 1;
    const sq = e.squad, broken = sq && sq.broken > 0;
    e.moving = false;
    if (e.type === 'spire') {
      if (t && dist < T.range) {
        const want = Math.atan2(-(t.pos.z - e.pos.z), t.pos.x - e.pos.x); e.yaw += clamp(angDiff(e.yaw, want), -1.2 * dt, 1.2 * dt);
        if (e.cd <= 0 && Math.abs(angDiff(e.yaw, want)) < 0.15) {
          e.side = -(e.side || 1);
          const m = new V3(e.pos.x + Math.cos(e.yaw) * 4 - Math.sin(e.yaw) * 1.55 * e.side, 17.5, e.pos.z - Math.sin(e.yaw) * 4 - Math.cos(e.yaw) * 1.55 * e.side);
          fireBolt(m, new V3(t.pos.x + t.vx * 0.6, t.alt + 1, t.pos.z + t.vz * 0.6), 90, 28, 3.5, 0.035, true); e.cd = 1.8;
          if (!S.flags.spireFire) { S.flags.spireFire = true; toast('The spire is firing on our helicopters. Stay low, behind the houses.', 'ah64d', 'Taking fire from the spire! Going low.', 3); }
        }
      } else e.yaw += dt * 0.25;
      e.rec.head.rotation.y = e.yaw; e.rec.guns.rotation.z = e.rec.gunsRest + (t ? clamp(Math.atan2(t.alt - 14, dist) - PI / 4, -0.7, 0.6) : -0.4);
      continue;
    }
    if (e.type === 'drone' || e.type === 'recon') {
      let gx, gz, galt;
      if (t) { const a = S.time * 0.6 + e.phase, R = e.type === 'recon' ? 45 : 24; gx = t.pos.x + Math.cos(a) * R; gz = t.pos.z + Math.sin(a) * R; galt = Math.max((t.alt || 0) + 10, e.type === 'recon' ? 26 : 18); }
      else { gx = FOB.x + Math.cos(e.phase) * 110; gz = FOB.z - 80 + Math.sin(e.phase) * 50; galt = 26; }
      galt = Math.max(galt, roofAt(e.pos.x, e.pos.z) + 10);
      const dx = gx - e.pos.x, dz = gz - e.pos.z, L = Math.hypot(dx, dz) || 1;
      e.pos.x += dx / L * Math.min(L, T.speed * dt); e.pos.z += dz / L * Math.min(L, T.speed * dt);
      e.alt += (galt - e.alt) * Math.min(1, dt * 0.8);
      e.face = t ? Math.atan2(-(t.pos.z - e.pos.z), t.pos.x - e.pos.x) : Math.atan2(-dz, dx);
      if (e.type === 'drone' && t && dist < T.range && e.cd <= 0) { e.side = -(e.side || 1); fireBolt(new V3(e.pos.x - Math.sin(e.yaw) * 0.75 * e.side, e.alt - 0.3, e.pos.z - Math.cos(e.yaw) * 0.75 * e.side), new V3(t.pos.x, (t.alt || 0) + 1, t.pos.z), 75, 4, 0, 0.04, false); e.cd = rnd(0.7, 1.1); }
    } else if (e.type === 'walker') {
      if (t && dist < T.range) {
        e.face = Math.atan2(-(t.pos.z - e.pos.z), t.pos.x - e.pos.x);
        if (dist > 65 || S.wall <= 0) { const s = flowStep(G.dist, e.pos.x, e.pos.z); if (s) moveToward(e, s[0], s[1], T.speed * (S.wall <= 0 ? 0.9 : 0.6), dt); e.face = Math.atan2(-(t.pos.z - e.pos.z), t.pos.x - e.pos.x); }
        if (e.cd <= 0 && Math.abs(angDiff(e.yaw, e.face)) < 0.25) {
          e.side = -(e.side || 1);
          const m = new V3(e.pos.x + Math.cos(e.yaw) * 3.7 - Math.sin(e.yaw) * 1.9 * e.side, 3.94, e.pos.z - Math.sin(e.yaw) * 3.7 - Math.cos(e.yaw) * 1.9 * e.side);
          fireBolt(m, new V3(t.pos.x, (t.alt || 0) + 1, t.pos.z), 55, 45, 4, 0.03 * acc, true); e.cd = 1.5;
        }
      } else { const s = flowStep(G.dist, e.pos.x, e.pos.z); if (s) moveToward(e, s[0], s[1], T.speed, dt); else wallAttack(e, true); }
    } else { // trooper or leader
      if (S.wall <= 0 && !(sq && sq.hold)) { // perimeter down: storm the landing zone, firing on the move
        const s = flowStep(G.dist, e.pos.x, e.pos.z); if (s) moveToward(e, s[0], s[1], T.speed * 1.15, dt);
        if (t && dist < T.range && e.cd <= 0) trooperFire(e, t, acc);
      } else if (broken) {
        const s = retreatStep(e.pos.x, e.pos.z); if (s) moveToward(e, s[0], s[1], T.speed * 1.2, dt);
        if (t && dist < T.range && e.cd <= 0 && Math.random() < 0.3) trooperFire(e, t, acc * 2);
      } else if (t && dist < T.range) {
        if (!e.goal && !e.inCover && Math.random() < 0.6) e.goal = findCover(e, t);
        if (e.goal && moveToward(e, e.goal[0], e.goal[1], T.speed * 1.3, dt)) { e.goal = null; e.inCover = true; }
        if (!e.moving) e.face = Math.atan2(-(t.pos.z - e.pos.z), t.pos.x - e.pos.x);
        if (e.cd <= 0) trooperFire(e, t, acc);
      } else {
        e.inCover = false; e.goal = null;
        let tx = null, tz = null;
        const lead = sq && sq.leader && sq.leader.alive && sq.leader !== e ? sq.leader : null;
        if (sq && sq.hold) { // guarding the spire: stand around it
          const a = (e.slot + 1) * 1.25; tx = sq.hold[0] + Math.cos(a) * 6; tz = sq.hold[1] + Math.sin(a) * 6;
          if (Math.hypot(tx - e.pos.x, tz - e.pos.z) < 1 || !walkable(tx, tz)) tx = null;
        } else {
          if (lead) { const a = lead.yaw + PI + (e.slot - 1.5) * 0.7, r = 3 + (e.slot % 2) * 2; tx = lead.pos.x + Math.cos(a) * r; tz = lead.pos.z - Math.sin(a) * r; if (!walkable(tx, tz)) tx = null; }
          if (tx === null) {
            let field = e.lane >= 0 ? G.lanes[e.lane] : G.dist;
            if (e.lane >= 0 && G.lanes[e.lane][gi(e.pos.x, e.pos.z)] <= 4) { e.lane = -1; if (sq) sq.lane = -1; field = G.dist; }
            const s = flowStep(field, e.pos.x, e.pos.z); if (s) { tx = s[0]; tz = s[1]; }
          }
          if (tx === null) wallAttack(e, false);
        }
        if (tx !== null) moveToward(e, tx, tz, T.speed, dt);
      }
    }
    // the wall holds ground units back
    if (e.type !== 'drone' && e.type !== 'recon' && S.wall > 0) {
      const fx = e.pos.x - FOB.x, fz = e.pos.z - FOB.z, fd = Math.hypot(fx, fz), R = FOB_R + T.r;
      if (fd < R && fd > FOB_R - 8) { e.pos.x = FOB.x + fx / fd * R; e.pos.z = FOB.z + fz / fd * R; if (!t) wallAttack(e, e.type === 'walker'); }
    }
    if (e.face !== undefined) e.yaw += clamp(angDiff(e.yaw, e.face), -2.5 * dt, 2.5 * dt);
    if (e.moving) e.phase += dt * T.speed * (e.type === 'walker' ? 1.1 : 2.6);
  }
  for (let i = enemies.length - 1; i >= 0; i--) if (!enemies[i].alive && enemies[i].type !== 'spire') enemies.splice(i, 1);
  for (let i = squads.length - 1; i >= 0; i--) if (!squads[i].members.length) squads.splice(i, 1);
  updateBolts(dt);
}
function trooperFire(e, t, acc) {
  // the rifle is built into the right arm
  const m = new V3(e.pos.x + Math.cos(e.yaw) * 0.95 + Math.sin(e.yaw) * 0.33, 1.37, e.pos.z - Math.sin(e.yaw) * 0.95 + Math.cos(e.yaw) * 0.33);
  fireBolt(m, new V3(t.pos.x, (t.alt || 0) + 1.1, t.pos.z), 65, e.type === 'leader' ? 8 : 6, 0, 0.045 * acc, false);
  e.burst--; if (e.burst > 0) e.cd = 0.17; else { e.burst = 3; e.cd = rnd(1.4, 2.4); }
}
function wallAttack(e, big) {
  if (Math.hypot(e.pos.x - FOB.x, e.pos.z - FOB.z) > FOB_R + 60 || e.cd > 0 || S.wall <= 0) return;
  const p = nearestWallPoint(e.pos.x, e.pos.z); if (!p) return;
  e.face = Math.atan2(-(p[1] - e.pos.z), p[0] - e.pos.x);
  fireBolt(new V3(e.pos.x, big ? 3.9 : 1.35, e.pos.z), new V3(p[0], 0.7, p[1]), big ? 55 : 65, big ? 55 : 9, big ? 4 : 0, 0.05, big);
  e.cd = big ? 1.4 : rnd(1.2, 2.0);
}
const _podUp = new V3(0, 1, 0);
function drawEnemies() {
  const counts = {}; let h = 0; const d = FX.dummy;
  const halo = (x, z, s) => { if (h >= 300) return; d.position.set(x, 0.08, z); d.rotation.set(0, 0, 0); d.scale.set(s, 1, s); d.updateMatrix(); haloMesh.setMatrixAt(h++, d.matrix); };
  for (const k in EV) counts[k] = 0;
  for (const e of enemies) {
    if (!e.alive) continue;
    const T = ETYPES[e.type];
    if (e.type === 'spire') { halo(e.pos.x, e.pos.z, T.halo); continue; }
    if (e.type === 'pod') {
      const w = e.rec.wrap; w.position.copy(e.pos);
      if (e.falling && e.vel && e.vel.lengthSq() > 1e-6) w.quaternion.setFromUnitVectors(_podUp, e.vel.clone().negate().normalize());
      else w.rotation.set(e.tilt[0], 0, e.tilt[1]);
      const k = (1 - Math.cos(e.open * PI)) / 2 * 1.05; // petals peel open once it has landed
      e.rec.petals.forEach((p, i) => p.quaternion.setFromAxisAngle(_tmpv.set(-Math.sin(i * PI / 2), 0, -Math.cos(i * PI / 2)), k));
      if (!e.falling) halo(e.pos.x, e.pos.z, T.halo);
      continue;
    }
    const parts = EV[e.type], c = counts[e.type]++;
    const y = T.air ? e.alt + Math.sin(S.time * 3 + e.phase) * 0.2 : 0;
    _root.position.set(e.pos.x, y, e.pos.z); _root.rotation.set(0, e.yaw, T.air ? Math.sin(S.time * 2 + e.phase) * 0.06 : 0);
    const sw = e.moving ? Math.sin(e.phase) * (T.legAmp || 0) : 0;
    for (const p of parts) {
      _part.position.copy(p.pivot); _part.rotation.set(0, 0, p.name === 'LegL' ? sw : p.name === 'LegR' ? -sw : 0);
      _root.updateMatrixWorld(true);
      for (const im of p.meshes) im.setMatrixAt(c, _part.matrixWorld);
    }
    halo(e.pos.x, e.pos.z, T.air ? T.halo * clamp(1.4 - e.alt / 40, 0.3, 1) : T.halo);
  }
  for (const k in EV) for (const p of EV[k]) for (const im of p.meshes) { im.count = counts[k]; im.instanceMatrix.needsUpdate = true; }
  haloMesh.count = h; haloMesh.instanceMatrix.needsUpdate = true;
}
// ---------------- mothership and the burning neighborhood
function buildMothership() {
  const m = MODELS.alien2_mothership.clone(true); m.scale.setScalar(MS.scale); m.position.copy(MS.pos);
  m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.material = o.material.clone(); o.material.fog = false; } });
  scene.add(m); MS.group = m;
  S.fires = [];
  for (let n = 0; n < 600 && S.fires.length < 10; n++) {
    const k = (Math.random() * NCELL) | 0; if (!G.land[k] || G.block[k]) continue;
    const [x, z] = cellPos(k); if (z > 0 || Math.hypot(x - FOB.x, z - FOB.z) < 120) continue;
    let near = false; for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) { const kk = gi(x + ox, z + oz); if (kk >= 0 && G.block[kk]) near = true; }
    if (near) { S.fires.push([x, z, rnd(0.6, 1.3)]); decal(x, z, 4, '#120f0d'); }
  }
}
function updateWorldFX(dt) {
  for (const [x, z, s] of S.fires) {
    if (Math.random() < dt * 12 * s) particle(x + rnd(-1.5, 1.5), 0.5, z + rnd(-1.5, 1.5), rnd(-0.5, 0.5), rnd(2, 5), rnd(-0.5, 0.5), rnd(0.4, 0.9), Math.random() < 0.5 ? '#ff7a20' : '#ffc050', rnd(0.3, 0.7) * s, -2);
    if (Math.random() < dt * 2 * s) puff(x + rnd(-1, 1), 3, z + rnd(-1, 1), rnd(1.5, 3) * s, rnd(7, 11));
  }
}

// ------------------------------------------------------------------ combat helpers
function damage(u, amt) { if (!u.alive) return; u.hp -= amt; if (u.hp <= 0) unitDies(u); }
function hitscan(from, to, opt) {
  // opt: range, spread, color, dmg, splash, air (shooter airborne: ignores walls), width
  let dx = to.x - from.x, dz = to.z - from.z;
  const a = Math.atan2(dz, dx) + rnd(-opt.spread, opt.spread); dx = Math.cos(a); dz = Math.sin(a);
  // explosive rounds and shots fired from the air stop at the aim point instead of flying on to full range
  let best = opt.splash || opt.air ? Math.min(opt.range, Math.hypot(to.x - from.x, to.z - from.z) + 0.5) : opt.range;
  if (!opt.air) { for (let s = 1.5; s < best; s += 1.5) { const k = gi(from.x + dx * s, from.z + dz * s); if (k >= 0 && G.block[k] && G.hgt[k] > 1.6) { best = s; break; } } }
  let hit = null; const w = opt.width || 0.45;
  for (const e of enemies) {
    if (!e.alive || e.falling) continue;
    const px = e.pos.x - from.x, pz = e.pos.z - from.z, t = px * dx + pz * dz;
    if (t < 0.5 || t > best) continue;
    if (Math.abs(px * dz - pz * dx) < w + ETYPES[e.type].r * 0.6) { best = t; hit = e; }
  }
  const hy = hit ? ({ drone: hit.alt, recon: hit.alt, walker: 4, pod: 2.5, spire: 8 })[hit.type] ?? 1.3 : 0.2;
  const end = new V3(from.x + dx * best, hit ? hy : (opt.air ? 0.2 : Math.max(0.2, from.y - best * 0.01)), from.z + dz * best);
  tracer(from, end, opt.color || '#ffe9a0', opt.tl || 0.06);
  particle(from.x + dx * 0.6, from.y, from.z + dz * 0.6, 0, 0, 0, 0.05, '#fff3b0', 0.35, 0);
  if (opt.splash) explosion(end.x, end.z, opt.splash, opt.splashUnits !== false, end.y, opt.edmg);
  else if (hit) { particle(end.x, end.y, end.z, rnd(-2, 2), rnd(1, 3), rnd(-2, 2), 0.25, '#ffd9a0', 0.12); damageEnemy(hit, opt.dmg || 1, false); }
  else particle(end.x, 0.2, end.z, rnd(-1, 1), 2, rnd(-1, 1), 0.2, '#c9c0a0', 0.12);
  return end;
}

// ------------------------------------------------------------------ player units
const units = []; let active = null, selected = null;
function prepModel(name) {
  const m = MODELS[name].clone(true);
  const wrap = new THREE.Group(); wrap.add(m); scene.add(wrap);
  const box = new THREE.Box3().setFromObject(m); const size = box.getSize(new V3());
  return { wrap, model: m, size, box };
}
function rigTurret(rec, station) {
  if (station) { // a turret made of several meshes picked by name (Stryker weapon station), turning about one mesh's center
    const parts = []; let base = null;
    rec.model.traverse(o => { if (o.isMesh && (station.match.test(o.name) || station.match.test(o.parent.name))) { parts.push(o); if ((o.name + o.parent.name).includes(station.pivot)) base = o; } });
    if (!parts.length || !base) return;
    rec.wrap.updateMatrixWorld(true);
    const c = new THREE.Box3().setFromObject(base).getCenter(new V3()), p = new THREE.Group();
    p.position.copy(rec.wrap.worldToLocal(c)); rec.wrap.add(p); parts.forEach(o => p.attach(o)); rec.turret = p; return;
  }
  // nodes whose origin is the pivot: the Humvee's gun (tools/build_hmmwv_gun.py), the Abrams turret (tools/rig_rotors.py)
  const built = rec.model.getObjectByName('M2Turret') || rec.model.getObjectByName('Turret');
  if (built) { rec.turret = built; return; }
  const meshes = []; rec.model.updateMatrixWorld(true);
  const named = []; rec.model.traverse(o => { if (o.isMesh && /turret/i.test(o.name)) named.push(o); });
  if (named.length) { // a named turret mesh (Bradley): pivot on the ring, about one turret-width back from its rear edge
    const b = new THREE.Box3().setFromObject(named[0]), c = b.getCenter(new V3()); c.x = b.min.x + (b.max.z - b.min.z) / 2;
    // the pivot hangs under the vehicle's own upright frame: the model's inner nodes may be rotated (Z-up imports),
    // and turning about their local Y would tip the turret over
    rec.wrap.updateMatrixWorld(true);
    const p = new THREE.Group(); p.position.copy(rec.wrap.worldToLocal(c)); rec.wrap.add(p); named.forEach(o => p.attach(o)); rec.turret = p; return;
  }
  rec.model.traverse(o => { if (o.isMesh) { const b = new THREE.Box3().setFromObject(o); meshes.push({ o, b, c: b.getCenter(new V3()) }); } });
  const t = meshes.filter(m => m.b.max.x > rec.box.max.x - 0.3 && m.c.y > rec.box.min.y + 0.55 * rec.size.y).sort((a, b) => b.c.y - a.c.y)[0];
  if (!t) return;
  const p = new THREE.Group(), c = t.c.clone(); c.x = Math.min(c.x, 0.5); rec.wrap.updateMatrixWorld(true); p.position.copy(rec.wrap.worldToLocal(c)); rec.wrap.add(p); p.attach(t.o); rec.turret = p;
}
function makeSoldier(leader) {
  const g = new THREE.Group(), legs = [];
  const camo = std({ color: sc('#8a7d5e'), roughness: 0.9 }), vest = std({ color: sc('#6b6249'), roughness: 0.9 });
  const skin = std({ color: sc('#b98d6c'), roughness: 0.8 }), helm = std({ color: sc('#736a50'), roughness: 0.85 }), blk = std({ color: sc('#1c1c1a'), roughness: 0.5 });
  const B = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); return b; };
  for (const s of [1, -1]) { const geo = new THREE.BoxGeometry(0.2, 0.85, 0.2); geo.translate(0, -0.425, 0); const l = new THREE.Mesh(geo, camo); l.position.set(0, 0.85, s * 0.12); l.castShadow = true; g.add(l); legs.push(l); }
  B(0.3, 0.6, 0.48, camo, 0, 1.12, 0); B(0.36, 0.44, 0.5, vest, 0.01, 1.16, 0); B(0.22, 0.22, 0.22, skin, 0, 1.53, 0); B(0.26, 0.34, 0.34, vest, -0.24, 1.2, 0);
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 6, 0, TAU, 0, PI / 2), helm); h.position.set(-0.01, 1.58, 0); h.castShadow = true; g.add(h);
  B(0.45, 0.12, 0.12, camo, 0.2, 1.25, 0.18); B(0.55, 0.12, 0.12, camo, 0.25, 1.25, -0.18); B(0.85, 0.07, 0.06, blk, 0.45, 1.3, -0.1);
  if (leader) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.45, 4), new THREE.MeshBasicMaterial({ color: sc('#5fb4ff') })); m.rotation.x = PI; m.position.y = 2.3; g.add(m); }
  scene.add(g); return { wrap: g, legs };
}
let nextId = 1;
function addUnit(u) { u.id = nextId++; u.alive = true; u.hp = u.max; u.cd = 0; u.cd2 = 0; u.guard = u.pos.clone(); u.vx = 0; u.vz = 0; units.push(u); return u; }
function spawnUnits() {
  const squad = [];
  for (let i = 0; i < 6; i++) {
    const [x, z] = freeSpot(FOB.x - 8 + (i % 3) * 2.5, FOB.z - 18 + Math.floor(i / 3) * 2.5);
    squad.push(addUnit({ type: 'soldier', name: i === 0 ? 'Sgt. Okafor' : 'Marine', role: '1st Squad, Marines', key: i === 0 ? '1' : null, pos: new V3(x, 0, z), yaw: PI / 2, max: 100, rec: makeSoldier(i === 0), radius: 0.5, ground: true, ammo: 30, mags: 8, rl: 0, walk: 0, squadIndex: i }));
  }
  S.squad = squad; S.leader = squad[0];
  const veh = (key, model, name, role, x, z, max, extra) => { const [px, pz] = freeSpot(x, z); const rec = prepModel(model); const u = addUnit(Object.assign({ type: 'vehicle', model, name, role, key, pos: new V3(px, 0, pz), yaw: PI / 2, tyaw: PI / 2, spd: 0, max, rec, radius: Math.max(rec.size.x, rec.size.z) * 0.45, ground: true }, extra)); rigTurret(rec, u.station); return u; };
  veh('2', 'hmmwv', 'Humvee', 'Gun truck, .50 cal', 14, 84, 350, { gun: 'm2', maxSpd: 20, accel: 9, turn: 1.4 });
  veh('3', 'stryker', 'Stryker', 'Mk 19 grenade launcher', -14, 86, 650, { gun: 'mk19', maxSpd: 17, accel: 7, turn: 1.0,
    station: { match: /^(Turret|Object1(2[4-9]|3\d|49))_/, pivot: 'Object124' } }); // the remote weapon station on the roof
  veh('4', 'm1a2', 'M1A2 Abrams', 'Main battle tank', 0, 92, 1200, { gun: 'tank', maxSpd: 12, accel: 5, turn: 0.7 });
  veh('5', 'm2_bradley', 'M2 Bradley', 'Bushmaster 25 mm', 26, 98, 800, { gun: 'bradley', maxSpd: 14, accel: 6, turn: 0.9 });
  const heli = (key, model, name, role, x, z, max, extra) => { const rec = prepModel(model); rec.mainRotor = rec.model.getObjectByName('MainRotor'); rec.tailRotor = rec.model.getObjectByName('TailRotor'); return addUnit(Object.assign({ type: 'heli', model, name, role, key, pos: new V3(x, 0, z), alt: 0, yaw: PI / 2, max, rec, radius: 2.2, air: true }, extra)); };
  heli('6', 'uh60m', 'UH-60M Black Hawk', 'Transport, door guns', -20, 122, 380, { gun: 'doorguns', transport: true, cruise: 26, pad: new V3(-20, 0, 122) });
  heli('7', 'ah64d', 'AH-64D Apache', 'Gun, Hellfires', 20, 122, 450, { gun: 'apache', cruise: 30, pad: new V3(20, 0, 122) });
  active = S.leader;
}
function unitDies(u) {
  u.alive = false; u.hp = 0;
  if (u.type === 'soldier') { u.rec.wrap.rotation.z = PI / 2; u.rec.wrap.position.y = 0.25; decal(u.pos.x, u.pos.z, 0.9, '#4a1414'); }
  else {
    explosion(u.pos.x, u.pos.z, 4, false, (u.alt || 0) + 1); for (let k = 0; k < 20; k++) puff(u.pos.x + rnd(-2, 2), (u.alt || 0) + 2, u.pos.z + rnd(-2, 2), 2, 8);
    u.rec.wrap.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.25); } });
    if (u.air) { u.alt = roofAt(u.pos.x, u.pos.z); u.rec.wrap.position.y = u.alt; u.rec.wrap.rotation.z = 0.5; }
    S.fires.push([u.pos.x, u.pos.z, 0.8]);
  }
  if (u.carrying) { u.carrying = false; for (const s of S.squad) if (s.alive && s.boarded) { s.boarded = false; s.rec.wrap.visible = true; damage(s, 999); } }
  if (u.type !== 'soldier' || u === S.leader) toast(`${u.name} lost.`, 'hq', `We lost ${SPOKEN[u.type === 'soldier' ? 'soldier' : u.model]}!`, 3);
  if (u === S.leader) { const next = S.squad.find(s => s.alive && !s.boarded); if (next) { next.key = '1'; next.name = 'Cpl. Vance'; S.leader = next; u.key = null; } }
  if (u === active) { const next = units.find(o => o.alive && o.key && !o.boarded); if (next) setActive(next); }
  if (!units.some(o => o.alive && !o.boarded)) endGame(false, 'Every unit at the harbor is down.');
}

// ------------------------------------------------------------------ input
const keys = {}; let mouseX = 0, mouseY = 0, lmb = false, rmb = false, mmb = false; const aim = new V3();
let camAz = PI - 0.55, camEl = 0.92, camDist = 60, camDistT = 60; const camTarget = new V3();
addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); keys[k] = true;
  if ([' ', 'w', 'a', 's', 'd', 'q', 'e', 'tab'].includes(k)) e.preventDefault();
  if (S.intro > 0) { S.intro = Math.min(S.intro, 0.01); return; }
  if (S.over) return;
  const byKey = units.find(u => u.key === k);
  if (byKey) { if (S.command) { selected = byKey; renderUnits(); } else setActive(byKey); }
  if (k === 'tab') { S.command = !S.command; selected = S.command ? active : null; $('mode').textContent = S.command ? 'ORDERS · WASD pans · number key picks a unit · right-click sends it · Tab returns' : ''; renderUnits(); }
  if (k === 'g') regroup();
  if (k === 'm') { VOICE.on = !VOICE.on; if (!VOICE.on && 'speechSynthesis' in window) { speechSynthesis.cancel(); VOICE.q = []; VOICE.busy = false; } toast(VOICE.on ? 'Radio voices on' : 'Radio voices muted (M)'); }
  if (k === 'r' && active.type === 'soldier' && active.mags > 0 && active.ammo < 30 && active.rl <= 0) active.rl = 2;
  if (k === 'f' && active.transport) transportAction(active);
  if (k === 'p' || k === 'escape') { S.paused = !S.paused; $('mode').textContent = S.paused ? 'PAUSED · P to resume' : (S.command ? 'ORDERS' : ''); }
  if ('zxcv'.includes(k)) callSupport(k);
  if (k === 'o') { Q.level = 1 - Q.level; resize(); sun.castShadow = Q.level > 0; renderer.shadowMap.needsUpdate = true; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); }); toast(Q.level ? 'Quality: normal' : 'Quality: low (no shadows, coarser pixels)'); }
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('mousemove', e => { if (mmb) { camAz += e.movementX * 0.006; camEl = clamp(camEl - e.movementY * 0.004, 0.35, 1.45); } mouseX = e.clientX / innerWidth * 2 - 1; mouseY = -(e.clientY / innerHeight) * 2 + 1; });
canvas.addEventListener('mousedown', e => { if (S.intro > 0) { S.intro = Math.min(S.intro, 0.01); return; } if (e.button === 0) lmb = true; if (e.button === 1) { mmb = true; e.preventDefault(); } if (e.button === 2) { rmb = true; if (S.command && selected) orderMove(selected); } });
addEventListener('mouseup', e => { if (e.button === 0) lmb = false; if (e.button === 1) mmb = false; if (e.button === 2) rmb = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { camDistT = clamp(camDistT * (e.deltaY > 0 ? 1.12 : 0.89), 18, 600); e.preventDefault(); }, { passive: false });
const ray = new THREE.Raycaster(), gplane = new THREE.Plane(new V3(0, 1, 0), 0);
const aimRing = new THREE.Mesh(new THREE.RingGeometry(2.0, 2.4, 24), new THREE.MeshBasicMaterial({ color: sc('#ffd27a'), transparent: true, opacity: 0.85, depthTest: false, toneMapped: false }));
aimRing.renderOrder = 5; aimRing.visible = false; scene.add(aimRing); // lock-on ring around a drone under the cursor
function setActive(u) { if (!u.alive || u.boarded) return; if (u !== active && !(S.intro > 0)) say(voiceOf(u), ACK[voiceOf(u)][(Math.random() * 2) | 0], 1); active = u; camDistT = u.type === 'soldier' ? 46 : u.type === 'vehicle' ? 64 : 90; renderUnits(); }
function orderMove(u) {
  if (u.type === 'soldier') for (const s of S.squad) s.ordered = aim.clone();
  else { u.guard = aim.clone(); u.ordered = true; }
  toast(`${u.type === 'soldier' ? '1st Squad' : u.name}: moving.`, voiceOf(u), ['Copy, moving.', 'On our way.', 'Moving now.'][(Math.random() * 3) | 0], 1);
}
function regroup() { // everyone not under direct control forms up around the active unit
  let i = 0;
  for (const u of units) { if (!u.alive || u === active || u.boarded || u.type === 'soldier') continue; const a = i++ * 1.1 + 0.5, r = u.air ? 30 : 14; u.guard = new V3(active.pos.x + Math.cos(a) * r, 0, active.pos.z + Math.sin(a) * r); u.ordered = true; }
  if (active.type !== 'soldier') for (const s of S.squad) s.ordered = active.pos.clone();
  toast('All units: form up on me.', 'hq', 'All units, form up on the lead.', 1);
}
function camAxes() { const f = new V3(-Math.cos(camAz), 0, -Math.sin(camAz)); const r = new V3(-f.z, 0, f.x); return { f, r }; }
function moveInput() { const { f, r } = camAxes(); let a = (keys.w ? 1 : 0) - (keys.s ? 1 : 0), b = (keys.d ? 1 : 0) - (keys.a ? 1 : 0); const m = Math.hypot(a, b); if (!m) return [0, 0]; a /= m; b /= m; return [f.x * a + r.x * b, f.z * a + r.z * b]; }

// ------------------------------------------------------------------ support called on the cursor
const SUP = { z: { name: 'A-10 gun run', cd: 40, t: 0, jet: true }, x: { name: 'Hornet bombs', cd: 55, t: 0, jet: true }, c: { name: 'Naval guns', cd: 30, t: 0 }, v: { name: 'F-16 cluster', cd: 70, t: 0, jet: true } };
const flights = [], markers = [];
function callSupport(k) {
  const s = SUP[k];
  if (s.jet && !S.spireDown) { toast('Negative: the anti-air spire would shoot the jets down. Destroy it first (naval guns, Abrams, Hellfires).', 'air', 'Negative, the spire is still up. We cannot come in.', 2); return; }
  if (s.t > 0) { toast(`${s.name} ready in ${Math.ceil(s.t)} s`); return; }
  s.t = s.cd; const tx = aim.x, tz = aim.z; const { r, f } = camAxes();
  marker(tx, tz, k === 'c' ? 14 : k === 'v' ? 28 : 10, k === 'c' ? 2.6 : 2.2);
  if (k === 'z') { // gun run along the screen's horizontal axis
    const dir = new V3(r.x, 0, r.z);
    flyBy('a10_flying', tx, tz, dir, 26, 95, (t, p) => { if (t > 0.47 && t < 0.56) for (let n = 0; n < 6; n++) { const u = rnd(-55, 55); const x = tx + dir.x * u + rnd(-3, 3), z = tz + dir.z * u + rnd(-3, 3); if (Math.random() < 0.5) particle(x, 0.5, z, rnd(-3, 3), rnd(4, 9), rnd(-3, 3), 0.5, '#ffcf6a', 0.3); if (n < 2) tracer(new V3(p.x + dir.x * 8, p.y - 1, p.z + dir.z * 8), new V3(x, 0.3, z), '#ffd27a', 0.05); damageEnemiesIn(x, z, 3, 32); if (Math.random() < 0.15) puff(x, 1, z, 1.2, 3); } });
    toast('A-10 inbound. Gun run across your view.', 'air', 'Hog inbound, gun run. Keep your heads down.', 2);
  }
  if (k === 'x') { const dir = new V3(f.x, 0, f.z); let dropped = false; flyBy('fa18ef_flying', tx, tz, dir, 34, 130, t => { if (!dropped && t > 0.47) { dropped = true; setTimeout(() => { explosion(tx, tz, 16, true, 0.5, 220); setTimeout(() => explosion(tx + dir.x * 14, tz + dir.z * 14, 16, true, 0.5, 220), 250); }, 700); } }); toast('Super Hornet off the carrier, two bombs.', 'air', 'Hornet in hot, two bombs.', 2); }
  if (k === 'c') { const from = S.ddg.wrap.position; for (let n = 0; n < 6; n++) setTimeout(() => { flash(from.x + 55, 20, from.z - 8, 300); puff(from.x + 58, 20, from.z - 8, 3, 3); const x = tx + rnd(-12, 12), z = tz + rnd(-12, 12); setTimeout(() => explosion(x, z, 7, true, 0.5, 95), 2200); }, n * 450); toast('Destroyer firing six rounds. Splash in about two seconds.', 'navy', 'Shot, over. Splash in two.', 2); }
  if (k === 'v') { const dir = new V3(-r.x, 0, -r.z); let dropped = false; flyBy('f16d_flying', tx, tz, dir, 30, 140, t => { if (!dropped && t > 0.46) { dropped = true; for (let n = 0; n < 14; n++) setTimeout(() => explosion(tx + rnd(-26, 26), tz + rnd(-26, 26), 5.5, true, 0.5, 60), 650 + n * 70); } }); toast('F-16 inbound with cluster bombs.', 'air', 'Viper inbound with cluster.', 2); }
}
function marker(x, z, r, life) { // a ring marking the strike area
  const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.92, r, 48).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: sc('#ffd27a'), transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
  m.position.set(x, 0.15, z); scene.add(m); markers.push({ m, l: life, L: life });
}
function flyBy(model, tx, tz, dir, alt, speed, onT) { const rec = prepModel(model); const L = 1200; flights.push({ rec, t: 0, dur: L / speed, sx: tx - dir.x * L / 2, sz: tz - dir.z * L / 2, dir, alt, L, onT }); }
function updateFlights(dt) {
  for (let i = flights.length - 1; i >= 0; i--) {
    const f = flights[i]; f.t += dt; const t = f.t / f.dur;
    const dip = Math.exp(-(((t - 0.5) * 5) ** 2)); // dives in over the target, climbs out
    f.rec.wrap.position.set(f.sx + f.dir.x * f.L * t, f.alt + 70 * (1 - dip), f.sz + f.dir.z * f.L * t);
    f.rec.wrap.rotation.set(0, Math.atan2(-f.dir.z, f.dir.x), 0, 'YXZ');
    f.rec.wrap.rotation.z = -0.35 * (t - 0.5) * 5 * dip; // nose down coming in, up going out
    if (Math.abs(t - 0.5) < 0.04) shake = Math.max(shake, 0.25);
    f.onT(t, f.rec.wrap.position);
    if (t >= 1) { scene.remove(f.rec.wrap); flights.splice(i, 1); }
  }
  for (const k in SUP) SUP[k].t = Math.max(0, SUP[k].t - dt);
  for (let i = markers.length - 1; i >= 0; i--) { const m = markers[i]; m.l -= dt; m.m.material.opacity = 0.8 * Math.max(0, m.l / m.L); if (m.l <= 0) { scene.remove(m.m); markers.splice(i, 1); } }
}

// ------------------------------------------------------------------ transport
function transportAction(h) {
  if (h.alt > 2) { toast('Land first (hold Q / Ctrl to descend).'); return; }
  if (!h.carrying) {
    const near = S.squad.filter(s => s.alive && !s.boarded && s.pos.distanceTo(h.pos) < 20);
    if (!near.length) { toast('No Marines within 20 m of the helicopter.'); return; }
    for (const s of near) { s.boarded = true; s.rec.wrap.visible = false; }
    h.carrying = true; toast(`${near.length} Marines aboard. Fly them in, land, F again to unload.`, 'uh60m', 'Marines aboard. Where to?', 2);
    if (active.type === 'soldier') setActive(h);
  } else {
    let n = 0; for (const s of S.squad) if (s.boarded && s.alive) { const [x, z] = freeSpot(h.pos.x + rnd(-5, 5), h.pos.z + rnd(-5, 5)); s.pos.set(x, 0, z); s.boarded = false; s.rec.wrap.visible = true; s.ordered = s.pos.clone(); n++; }
    h.carrying = false; toast(`${n} Marines unloaded. Press 1 to lead them.`, 'squad', 'Out, out, out! Move!', 2);
  }
}

// ------------------------------------------------------------------ unit updates
function weaponFire(u, tx, tz, manual, secondary) {
  const from = new V3(u.pos.x, (u.alt || 0) + 1.6, u.pos.z), g = u.gun;
  if (u.type === 'soldier') { if (u.cd > 0 || u.rl > 0) return; if (u.ammo <= 0) { if (u.mags > 0) u.rl = 2; return; } from.y = 1.3; hitscan(from, new V3(tx, 0, tz), { range: 100, spread: manual ? 0.03 : 0.045, dmg: 1 }); u.ammo--; u.cd = manual ? 0.1 : rnd(0.3, 0.7); if (!manual) u.ammo = Math.max(u.ammo, 1); return; }
  // the shot goes where the gun points, out to the cursor's distance: along the barrel for vehicles,
  // within a cone off the nose for helicopters (the Apache's chin gun swings, the door guns cover the sides)
  const base = u.tyaw ?? u.yaw, want = Math.atan2(-(tz - u.pos.z), tx - u.pos.x);
  const cone = u.type === 'vehicle' ? 0 : g === 'doorguns' ? 1.8 : secondary ? 0.12 : 0.6;
  const a = base + clamp(angDiff(base, want), -cone, cone), dist = Math.max(6, Math.hypot(tx - u.pos.x, tz - u.pos.z));
  const tgt = new V3(u.pos.x + Math.cos(a) * dist, 0, u.pos.z - Math.sin(a) * dist);
  const muzzle = d => new V3(u.pos.x + Math.cos(a) * d, from.y + 0.6, u.pos.z - Math.sin(a) * d);
  if (g === 'tank') {
    if (secondary) { if (u.cd2 > 0) return; hitscan(muzzle(2.2), tgt, { range: 140, spread: 0.02, dmg: 2, color: '#ffb347' }); u.cd2 = manual ? 0.07 : 0.15; return; }
    if (u.cd > 0) return; const m = muzzle(7.5); m.y = 2.2; hitscan(m, tgt, { range: 400, spread: 0.003, splash: 7, edmg: 95, color: '#ffd27a', tl: 0.12 }); u.cd = 4; for (let k = 0; k < 10; k++) puff(m.x, m.y, m.z, rnd(0.6, 1.3), 2); flash(m.x, m.y, m.z, 120); shake = Math.max(shake, 0.15); return;
  }
  if (g === 'bradley') { if (u.cd > 0) return; hitscan(muzzle(4), tgt, { range: 200, spread: 0.012, splash: 2.6, color: '#ffc25a', splashUnits: false }); u.cd = manual ? 0.28 : 0.4; return; }
  if (g === 'm2') { if (u.cd > 0) return; hitscan(muzzle(1), tgt, { range: 140, spread: 0.03, dmg: 3, color: '#ffb347' }); u.cd = manual ? 0.1 : 0.16; return; }
  if (g === 'mk19') { if (u.cd > 0) return; hitscan(muzzle(1.5), tgt, { range: 160, spread: 0.025, splash: 3.2, edmg: 30, color: '#ffc25a', splashUnits: false, tl: 0.1 }); u.cd = manual ? 0.5 : 0.8; return; }
  const air = { range: 220, air: true };
  if (g === 'doorguns') { if (u.cd > 0) return; hitscan(muzzle(1.5), tgt, Object.assign({}, air, { spread: 0.05, dmg: 1, color: '#ffb347' })); u.cd = 0.07; return; }
  if (g === 'apache') {
    if (secondary) { if (u.cd2 > 0) return; hitscan(muzzle(2), tgt, Object.assign({}, air, { range: 500, spread: 0.002, splash: 9, edmg: 130, color: '#ffffff', tl: 0.3 })); u.cd2 = 3; return; }
    if (u.cd > 0) return; hitscan(muzzle(3), tgt, Object.assign({}, air, { spread: 0.02, splash: 1.8, edmg: 8, color: '#ffc25a', splashUnits: false })); u.cd = 0.16; return;
  }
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
    // the squad moves with its leader when he is under direct control, otherwise holds its ordered spot
    const lead = S.leader.alive && !S.leader.boarded && active === S.leader && !S.command && u !== S.leader ? S.leader : null;
    const base = lead ? lead.pos : (u.ordered || u.guard);
    const a = u.squadIndex * 1.05 + 0.4, r = u === S.leader ? 0 : 3.2;
    const gx = base.x + Math.cos(a) * r, gz = base.z + Math.sin(a) * r;
    const dx = gx - u.pos.x, dz = gz - u.pos.z, d = Math.hypot(dx, dz); if (d > 1.2) { vx = dx / d; vz = dz / d; }
    const t = autoTarget(u, 70); if (t) { u.yaw = Math.atan2(-(t[1] - u.pos.z), t[0] - u.pos.x); weaponFire(u, t[0], t[1], false); }
    else if (vx || vz) u.yaw = Math.atan2(-vz, vx);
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
    const t = autoTarget(u, u.gun === 'tank' ? 90 : 80);
    if (t) { want = Math.atan2(-(t[1] - u.pos.z), t[0] - u.pos.x); if (Math.abs(angDiff(u.tyaw, want)) < 0.12) { const big = u.gun === 'tank' && u.atE && /walker|pod|spire/.test(u.atE.type); weaponFire(u, t[0], t[1], false, u.gun === 'tank' && !big); } }
    else want = u.yaw;
  }
  if (!u.rec.turret) want = u.yaw + clamp(angDiff(u.yaw, want), -0.6, 0.6); // no turret: the weapon station only swings a little
  u.tyaw += clamp(angDiff(u.tyaw, want), -1.4 * dt, 1.4 * dt);
  u.yaw += turn * u.turn * dt * (thr < 0 ? -1 : 1);
  if (!u.rec.turret) u.tyaw = u.yaw + clamp(angDiff(u.yaw, u.tyaw), -0.6, 0.6);
  u.spd += thr * u.accel * dt; u.spd *= Math.pow(thr ? 0.8 : 0.3, dt); u.spd = clamp(u.spd, -u.maxSpd * 0.4, u.maxSpd);
  const nx = u.pos.x + Math.cos(u.yaw) * u.spd * dt, nz = u.pos.z - Math.sin(u.yaw) * u.spd * dt;
  const sg = Math.sign(u.spd || 1), fx = nx + Math.cos(u.yaw) * u.radius * sg, fz = nz - Math.sin(u.yaw) * u.radius * sg;
  if (walkable(fx, fz) && walkable(nx, nz)) { u.pos.x = nx; u.pos.z = nz; } else u.spd *= -0.2;
  if (Math.abs(u.spd) > 3) for (const e of enemies) if (e.alive && (e.type === 'trooper' || e.type === 'leader') && Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z) < u.radius + 0.5) damageEnemy(e, u.model === 'm1a2' ? 99 : 6, true);
  const w = u.rec.wrap; w.position.set(u.pos.x, 0, u.pos.z); w.rotation.y = u.yaw;
  if (u.rec.turret) u.rec.turret.rotation.y = u.tyaw - u.yaw;
  if (Math.abs(u.spd) > 1 && Math.random() < dt * 6) puff(u.pos.x - Math.cos(u.yaw) * u.radius, 0.5, u.pos.z + Math.sin(u.yaw) * u.radius, 0.5, 1.5);
}
function updateHeli(u, dt, ctrl) {
  let ax = 0, az = 0, want = u.yaw, climb = 0;
  // landed on its helipad: patched up (optional; there is no ammunition limit)
  const onPad = u.alt < 0.6 && Math.hypot(u.pos.x - u.pad.x, u.pos.z - u.pad.z) < 9;
  if (onPad && u.hp < u.max) {
    u.hp = Math.min(u.max, u.hp + dt * 15);
    if (u.hp >= u.max * 0.9 && u.rtb) { u.rtb = false; u.guard = u.station.clone(); toast(`${u.name} repaired, back on station.`, voiceOf(u), 'Patched up, heading back out.', 1); }
  }
  // badly hit under AI control: fly back to the pad for repairs, then return to station
  if (!ctrl && !u.rtb && u.alt > 1 && u.hp < u.max * 0.35) { u.rtb = true; u.station = u.guard.clone(); u.guard = u.pad.clone(); u.ordered = true; toast(`${u.name} is badly hit, returning to the pad.`, voiceOf(u), 'I am hit bad, heading back to the pad!', 2); }
  const floor = roofAt(u.pos.x, u.pos.z);
  if (ctrl) {
    [ax, az] = moveInput(); if (keys[' '] || keys.e) climb = 1; if (keys.q || keys.control) climb = -1;
    want = Math.atan2(-(aim.z - u.pos.z), aim.x - u.pos.x);
    if (lmb) weaponFire(u, aim.x, aim.z, true, false);
    if (rmb) weaponFire(u, aim.x, aim.z, true, true);
  } else {
    const dx = u.guard.x - u.pos.x, dz = u.guard.z - u.pos.z, d = Math.hypot(dx, dz);
    if (u.ordered || d > 8) { if (d > 4) { ax = dx / d * Math.min(1, d / 30); az = dz / d * Math.min(1, d / 30); } }
    const home = u.rtb && d < 6;
    const cruise = home ? 0 : u.ordered || u.alt > 1 ? (S.spireDown ? u.cruise : 14) : 0; // low, behind the roofs, while the spire stands
    climb = home ? -1 : clamp((Math.max(cruise, floor + 15 * (cruise > 0)) - u.alt) * 0.3, -1, 1);
    const t = u.alt > 5 ? autoTarget(u, 150) : null;
    if (t) { want = Math.atan2(-(t[1] - u.pos.z), t[0] - u.pos.x); weaponFire(u, t[0], t[1], false, false); if (u.gun === 'apache' && Math.random() < 0.01) weaponFire(u, t[0], t[1], false, true); }
    else if (ax || az) want = Math.atan2(-az, ax);
  }
  u.yaw += clamp(angDiff(u.yaw, want), -1.5 * dt, 1.5 * dt);
  const maxV = 28;
  u.vx += ax * 16 * dt; u.vz += az * 16 * dt; const drag = Math.pow(0.45, dt); u.vx *= drag; u.vz *= drag;
  const sp = Math.hypot(u.vx, u.vz); if (sp > maxV) { u.vx *= maxV / sp; u.vz *= maxV / sp; }
  if (u.alt < floor + 0.5 && sp > 0.5) { u.vx *= 0.5; u.vz *= 0.5; }
  const nx = clamp(u.pos.x + u.vx * dt, -300, 300), nz = clamp(u.pos.z + u.vz * dt, -300, 450);
  if (roofAt(nx, nz) > u.alt - 0.5) { u.alt = Math.min(u.alt + 18 * dt, roofAt(nx, nz) + 1); u.vx *= 0.8; u.vz *= 0.8; } else { u.pos.x = nx; u.pos.z = nz; }
  u.alt += climb * 7 * dt;
  const k = gi(u.pos.x, u.pos.z), ground = k >= 0 && G.land[k] ? roofAt(u.pos.x, u.pos.z) : 3; // no landing in the water
  u.alt = clamp(u.alt, ground, 160);
  const w = u.rec.wrap; w.position.set(u.pos.x, u.alt + (u.alt > 0.3 ? Math.sin(S.time * 2 + u.id) * 0.08 : 0), u.pos.z);
  const fwd = u.vx * Math.cos(u.yaw) - u.vz * Math.sin(u.yaw), side = u.vx * Math.sin(u.yaw) + u.vz * Math.cos(u.yaw);
  w.rotation.set(clamp(side * 0.012, -0.2, 0.2), u.yaw, -clamp(fwd * 0.01, -0.25, 0.25), 'YXZ');
  const spin = u.alt > 0.2 || ctrl || u.ordered ? 26 : 3;
  if (u.rec.mainRotor) u.rec.mainRotor.rotation.y += dt * spin;
  if (u.rec.tailRotor) u.rec.tailRotor.rotation.z += dt * spin * 3;
  if (u.alt < 4 && u.alt > 0.2 && Math.random() < dt * 25) particle(u.pos.x + rnd(-7, 7), 0.3, u.pos.z + rnd(-7, 7), rnd(-6, 6), rnd(0.5, 2), rnd(-6, 6), 0.6, '#8a8070', 0.18, 4);
}

// ------------------------------------------------------------------ the fleet offshore
function buildFleet() {
  const ship = (model, x, z, yaw) => { const r = prepModel(model); r.wrap.position.set(x, -1.2, z); r.wrap.rotation.y = yaw; return r; };
  S.carrier = ship('cvn69', 230, 520, 0.18);
  S.ddg = ship('ddg51', -170, 290, -0.12);
  S.ferry = ship('civ_ferry', 0, 147, 0); S.ferry.wrap.position.y = -0.6;
  // aircraft parked on deck: the deck under each spot is found by casting a ray down onto the carrier
  scene.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(), meshes = []; S.carrier.model.traverse(o => { if (o.isMesh) meshes.push(o); });
  const deckAt = (lx, lz) => { const p = S.carrier.wrap.localToWorld(new V3(lx, 0, lz)); rc.set(new V3(p.x, 300, p.z), new V3(0, -1, 0)); const h = rc.intersectObjects(meshes, false)[0]; return h ? h.point : null; };
  const ref = deckAt(-60, 0); S.deckY = ref ? ref.y : 18;
  S.parked = 0;
  const park = (model, lx, lz, yawLocal) => {
    const p = deckAt(lx, lz); if (!p || Math.abs(p.y - S.deckY) > 0.8) return; // over the edge or on the island: skip
    const r = prepModel(model); r.wrap.position.copy(p); r.wrap.rotation.y = S.carrier.wrap.rotation.y + yawLocal;
    S.carrier.wrap.attach(r.wrap); S.parked++;
  };
  // spots read off a ray-cast height map of the deck (carrier coordinates: +x bow, +z starboard; the island stands
  // at x -97..-60 on the starboard side, the elevators are lowered). Noses point in from the deck edge.
  for (let i = 0; i < 5; i++) park('fa18c', -90 + i * 15, -30, -PI / 2 + 0.45);
  for (let i = 0; i < 3; i++) park('fa18c', -152 + i * 14, 27, PI / 2 - 0.45);
  for (let i = 0; i < 4; i++) park('f35c_parked', 2 + i * 13, -27, -PI / 2 - 0.4);
  park('e2d', 31, 26, PI / 2 + 0.25); park('e2d', 56, 26, PI / 2 + 0.25);
}
function updateFleet() {
  const t = S.time;
  S.carrier.wrap.position.y = -1.2 + Math.sin(t * 0.4) * 0.12; S.ddg.wrap.position.y = -1.2 + Math.sin(t * 0.6 + 1) * 0.2;
  // the ferry: 30 s at the terminal loading, out to sea and back
  const c = t % 110, f = S.ferry.wrap, path = k => new V3(-700 * k * k, -0.6, 147 + 520 * k);
  if (c < 30) { f.position.set(0, -0.6, 147); f.rotation.y = 0; }
  else { const out = c < 70, k = out ? (c - 30) / 40 : 1 - (c - 70) / 40, p = path(k), q = path(Math.min(1, k + 0.01)), dir = out ? q.sub(p) : p.clone().sub(q);
    f.position.copy(p); f.rotation.y = Math.atan2(-dir.z, dir.x); }
}

// ------------------------------------------------------------------ radio voices
// Spoken callouts with the browser's own speech synthesis (no sound files), each framed by a short radio squelch.
// One line at a time; routine chatter is dropped when the channel is busy, urgent calls jump the queue. M mutes.
const VOICE = { on: true, q: [], busy: false, since: 0, ctx: null, voices: [] };
const SPEAKERS = { // a different voice and pitch for each speaker on the net
  hq: { v: 0, pitch: 0.8, rate: 1.05 }, squad: { v: 1, pitch: 1.0, rate: 1.15 }, hmmwv: { v: 2, pitch: 1.1, rate: 1.2 },
  stryker: { v: 3, pitch: 0.95, rate: 1.1 }, m1a2: { v: 1, pitch: 0.75, rate: 1.05 }, m2_bradley: { v: 2, pitch: 0.9, rate: 1.12 },
  uh60m: { v: 3, pitch: 1.15, rate: 1.15 }, ah64d: { v: 0, pitch: 1.05, rate: 1.2 }, navy: { v: 2, pitch: 0.85, rate: 1.0 }, air: { v: 3, pitch: 1.2, rate: 1.25 },
};
const SPOKEN = { soldier: '1st Squad', hmmwv: 'the Humvee', stryker: 'the Stryker', m1a2: 'the Abrams', m2_bradley: 'the Bradley', uh60m: 'the Black Hawk', ah64d: 'the Apache' };
const ACK = { squad: ['Okafor here. On you.', 'First squad, ready.'], hmmwv: ['Gun truck up.', 'Humvee, ready.'], stryker: ['Stryker, ready to roll.', 'Stryker up.'],
  m1a2: ['Abrams, ready. Gun is up.', 'Tank, standing by.'], m2_bradley: ['Bradley up.', 'Bradley, ready.'], uh60m: ['Black Hawk, on station.', 'Black Hawk, ready.'], ah64d: ['Apache, weapons hot.', 'Apache, on station.'] };
const voiceOf = u => u.type === 'soldier' ? 'squad' : u.model;
function loadVoices() { if (!('speechSynthesis' in window)) return; const all = speechSynthesis.getVoices(); VOICE.voices = all.filter(v => /^en[-_](US|GB)/i.test(v.lang)); if (!VOICE.voices.length) VOICE.voices = all.filter(v => /^en/i.test(v.lang)); }
if ('speechSynthesis' in window) { speechSynthesis.onvoiceschanged = loadVoices; loadVoices(); }
function unlockAudio() { if (!VOICE.ctx && window.AudioContext) VOICE.ctx = new AudioContext(); if (VOICE.ctx && VOICE.ctx.state === 'suspended') VOICE.ctx.resume(); }
addEventListener('keydown', unlockAudio); addEventListener('mousedown', unlockAudio);
function squelch(len = 0.12) { // band-passed noise burst: the radio keying up
  const c = VOICE.ctx; if (!c || !VOICE.on) return;
  const n = Math.floor(c.sampleRate * len), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) * 0.3;
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = b; f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.9; g.gain.value = 0.45;
  src.connect(f); f.connect(g); g.connect(c.destination); src.start();
}
function say(who, line, prio = 1) { // prio 1 chatter, 2 important, 3 urgent
  if (!VOICE.on || !('speechSynthesis' in window) || (S.over && prio < 3)) return;
  if (VOICE.busy && performance.now() - VOICE.since > 9000) { VOICE.busy = false; speechSynthesis.cancel(); } // a lost end event
  if (prio >= 3) VOICE.q = VOICE.q.filter(x => x.prio >= 3);
  else if (VOICE.q.length >= (prio >= 2 ? 3 : 1)) return;
  VOICE.q.push({ who, line, prio }); pumpVoice();
}
function pumpVoice() {
  if (VOICE.busy || !VOICE.q.length) return;
  const { who, line } = VOICE.q.shift(), sp = SPEAKERS[who] || SPEAKERS.hq, u = new SpeechSynthesisUtterance(line);
  if (VOICE.voices.length) u.voice = VOICE.voices[sp.v % VOICE.voices.length];
  u.pitch = sp.pitch; u.rate = sp.rate; u.volume = 0.95;
  VOICE.busy = true; VOICE.since = performance.now(); VOICE.last = line; squelch();
  u.onend = u.onerror = () => { VOICE.busy = false; squelch(0.08); setTimeout(pumpVoice, 250); };
  setTimeout(() => speechSynthesis.speak(u), 140);
}

// ------------------------------------------------------------------ HUD
function toast(msg, who, line, prio) { if (who) say(who, line || msg, prio); const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 3400); }
function renderUnits() {
  const el = $('units'); el.innerHTML = '';
  for (const u of units) {
    if (!u.key) continue;
    const b = document.createElement('button'); b.className = 'unit' + (u.alive ? '' : ' dead') + (u === selected ? ' sel' : ''); b.setAttribute('aria-pressed', String(u === active));
    b.innerHTML = '<span class="k"></span><span><b></b><span class="sub"></span></span><span class="hp"></span>';
    b.querySelector('.k').textContent = u.key; b.querySelector('b').textContent = u.name;
    const sq = u.type === 'soldier' ? ` · ${S.squad.filter(s => s.alive).length} Marines` : '';
    b.querySelector('.sub').textContent = u.role + sq + (u.carrying ? ' · squad aboard' : '');
    b.querySelector('.hp').textContent = u.alive ? Math.round(u.hp / u.max * 100) + '%' : 'LOST';
    b.onclick = () => { if (S.command) { selected = u; renderUnits(); } else setActive(u); };
    el.appendChild(b);
  }
}
const KEYS = {
  soldier: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · mouse aim · <kbd>LMB</kbd> fire · <kbd>R</kbd> reload. The squad follows you.',
  vehicle: '<kbd>W</kbd>/<kbd>S</kbd> drive · <kbd>A</kbd>/<kbd>D</kbd> steer · the mouse turns the turret; shots go where the barrel points · <kbd>LMB</kbd> main weapon · <kbd>RMB</kbd> machine gun.',
  heli: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly · <kbd>Space</kbd>/<kbd>E</kbd> climb · <kbd>Q</kbd>/<kbd>Ctrl</kbd> descend · nose follows the mouse, guns fire within a cone off the nose · <kbd>LMB</kbd> guns · <kbd>RMB</kbd> Hellfire. Landing on your helipad repairs damage.',
};
function hud() {
  const u = active;
  let k = KEYS[u.type]; if (u.transport) k += ' <kbd>F</kbd> load/unload the squad when landed.';
  $('keys').innerHTML = k + '<br><kbd>1</kbd>-<kbd>7</kbd> take control · <kbd>G</kbd> everyone form up on me · <kbd>Tab</kbd> orders · <kbd>Z</kbd><kbd>X</kbd><kbd>C</kbd><kbd>V</kbd> support on the cursor · wheel zoom · middle-drag rotate · <kbd>M</kbd> radio voices · <kbd>P</kbd> pause';
  let s = `<div class="big"></div><div class="bar"><i style="width:${clamp(u.hp / u.max * 100, 0, 100)}%"></i></div>`;
  if (u.type === 'soldier') s += `<div>${u.rl > 0 ? '<span class="warnc">RELOADING</span>' : 'M27 · ' + u.ammo + ' / 30'} · ${u.mags} mags</div>`;
  if (u.type === 'vehicle') s += `<div>${u.gun === 'tank' ? (u.cd > 0 ? '<span class="warnc">120 mm loading ' + u.cd.toFixed(1) + ' s</span>' : '120 mm ready') : u.role}</div><div>${Math.abs(u.spd * 3.6).toFixed(0)} km/h</div>`;
  if (u.type === 'heli') s += `<div>Altitude ${u.alt.toFixed(0)} m${u.carrying ? ' · squad aboard' : ''}${u.gun === 'apache' ? ' · Hellfire ' + (u.cd2 > 0 ? u.cd2.toFixed(1) + ' s' : 'ready') : ''}</div>`;
  $('active').innerHTML = s; $('active').querySelector('.big').textContent = u.name.toUpperCase();
  $('support').innerHTML = Object.entries(SUP).map(([k, v]) => { const blocked = v.jet && !S.spireDown; return `<div class="sup ${v.t > 0 || blocked ? 'cd' : ''}"><kbd>${k.toUpperCase()}</kbd> ${v.name}<br>${blocked ? 'AA THREAT' : v.t > 0 ? Math.ceil(v.t) + ' s' : 'READY'}<i style="width:${blocked ? 0 : (1 - v.t / v.cd) * 100}%"></i></div>`; }).join('');
  $('evac').textContent = `${Math.floor(S.evac).toLocaleString('en-US')} / ${S.evacGoal.toLocaleString('en-US')}`; $('evacbar').style.width = (S.evac / S.evacGoal * 100) + '%';
  $('wall').innerHTML = S.wall > 0 ? Math.round(S.wall * 100) + '%' : `<span class="redc">BREACHED · ${Math.max(0, Math.ceil(S.breachT ?? 45))} s</span>`; $('wallbar').style.width = S.wall * 100 + '%'; $('wallbar').style.background = S.wall > 0.5 ? '' : S.wall > 0.2 ? '#e6a23c' : '#d9534f';
  $('spire').textContent = S.spireDown ? 'DESTROYED' : `ACTIVE · ${Math.round(S.spire.hp / ETYPES.spire.hp * 100)}%`; $('spire').className = S.spireDown ? 'okc' : 'redc';
  $('horde').textContent = enemies.filter(e => e.alive && e.type !== 'pod' && e.type !== 'spire').length; $('fps').textContent = (Q.fps || '…') + ' FPS · O quality'; $('kills').textContent = S.kills.toLocaleString('en-US');
  renderUnits();
}
function endGame(win, why) {
  if (S.over) return;
  S.over = true; $('overlay').hidden = false;
  $('ovtitle').textContent = win ? 'HARBOR EVACUATED' : 'THE HARBOR HAS FALLEN';
  say('hq', win ? 'Last ferry is clear. All units, well done. Mercury Actual out.' : 'All units, fall back to the water. We have lost the harbor.', 3);
  $('ovtext').textContent = win ? `${S.evacGoal.toLocaleString('en-US')} civilians got out on the ferries. ${S.kills} alien machines destroyed in ${Math.floor(S.time / 60)} min ${Math.floor(S.time % 60)} s${S.spireDown ? ', the anti-air spire among them' : ''}.`
    : `${why} ${Math.floor(S.evac).toLocaleString('en-US')} civilians got out. ${S.kills} alien machines destroyed.`;
}
$('ovbtn').onclick = () => location.reload();
function reinforce(dt) {
  S.reinforceT -= dt; if (S.reinforceT > 0) return; S.reinforceT = 70;
  let n = 0;
  for (const s of S.squad) if (!s.alive) { const [x, z] = freeSpot(FOB.x - 6 + rnd(-4, 4), FOB.z + 12 + rnd(-4, 4)); s.alive = true; s.hp = s.max; s.pos.set(x, 0, z); s.guard = s.pos.clone(); s.ordered = null; s.rec.wrap.rotation.z = 0; s.rec.wrap.position.y = 0; s.rec.wrap.visible = true; n++; }
  if (n) toast(`${n} Marine${n > 1 ? 's' : ''} came ashore as reinforcements.`, 'hq', 'Reinforcements ashore.', 1);
}
function callouts() {
  const f = S.flags;
  if (!f.w50 && S.wall < 0.5) { f.w50 = true; toast('Perimeter at half strength. Push them back from the wall.', 'hq', 'Perimeter is at half! Push them back!', 3); }
  if (!f.w20 && S.wall < 0.2) { f.w20 = true; toast('The perimeter is about to fail.', 'hq', 'The perimeter is failing!', 3); }
  if (!f.w0 && S.wall <= 0) { f.w0 = true; toast('PERIMETER BREACHED. Evacuation stopped. The last ferry leaves in 45 seconds: hold the terminal.', 'hq', 'Perimeter breached! Last ferry leaves in forty five seconds. Hold the terminal!', 3); }
  if (!f.half && S.evac > S.evacGoal / 2) { f.half = true; toast('Halfway there. The ferries keep coming.', 'hq', 'Halfway there. Keep it up.', 2); }
  if (!f.hint && S.time > 22) { f.hint = true; toast('The spire up north blocks our jets. Naval guns (C) reach it, or send the Apache in low.', 'hq', 'That spire up north is keeping our jets out. Take it down.', 2); }
}

// ------------------------------------------------------------------ main loop and the opening shot
let last = performance.now(), hudT = 0, mmT = 0;
function frame(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; step(dt); requestAnimationFrame(frame); }
const INTRO = 7;
function step(dt) {
  const intro = S.intro > 0;
  if (intro) { S.intro -= dt; if (S.intro <= 0) endIntro(); }
  if (!S.paused && !S.over) {
    if (!intro) {
      S.time += dt;
      ray.setFromCamera({ x: mouseX, y: mouseY }, camera); ray.ray.intersectPlane(gplane, aim);
      // drones fly well above the ground, so the cursor snaps to a drone it covers on screen: aim at what you see
      let lock = null, ld = Infinity;
      for (const e of enemies) if (e.alive && (e.type === 'drone' || e.type === 'recon')) { const d = ray.ray.distanceToPoint(_tmpv.set(e.pos.x, e.alt, e.pos.z)); if (d < ETYPES[e.type].r + 2.5 && d < ld) { ld = d; lock = e; } }
      if (lock) { aim.set(lock.pos.x, 0, lock.pos.z); aimRing.position.set(lock.pos.x, lock.alt, lock.pos.z); aimRing.quaternion.copy(camera.quaternion); }
      aimRing.visible = !!lock;
      updateEnemies(dt); updateUnits(dt); updateFlights(dt); reinforce(dt); callouts();
      // civilians get out while the perimeter stands
      if (S.wall > 0) S.evac += dt * S.evacRate;
      else { // breached: the last ferry waits 45 s; if they take the landing zone before that, it is over
        if (S.breachT === undefined) S.breachT = 45;
        S.breachT -= dt;
        let inside = 0; for (const e of enemies) if (e.alive && /trooper|leader|walker/.test(e.type) && Math.hypot(e.pos.x - FOB.x, e.pos.z - FOB.z) < FOB_R - 4) inside++;
        S.insideT = inside >= 5 ? S.insideT + dt : 0;
        if (S.insideT > 5) endGame(false, 'The machines overran the landing zone.');
        else if (S.breachT <= 0) endGame(false, 'The perimeter broke and the last ferry had to leave.');
      }
      S.wall = Math.max(0, S.wall); if (S.wallMesh) S.wallMesh.visible = S.wall > 0;
      if (S.evac >= S.evacGoal) endGame(true);
    }
    updateWorldFX(dt); updateFleet();
  }
  updateFX(S.paused ? 0 : dt);
  drawEnemies();
  // camera: the opening shot sweeps in from the fleet; afterwards it follows the controlled unit (or pans in orders mode)
  if (intro) {
    const k = 1 - Math.max(0, S.intro) / INTRO, e = k * k * (3 - 2 * k);
    camTarget.lerpVectors(new V3(150, 0, 380), new V3(active.pos.x, 0, active.pos.z), e);
    camDist = 340 + (camDistT - 340) * e; camEl = 0.22 + (0.92 - 0.22) * e; camAz = (PI - 1.6) + 1.05 * e;
  } else if (S.command) { const [vx, vz] = moveInput(); camTarget.x += vx * camDist * 1.2 * dt; camTarget.z += vz * camDist * 1.2 * dt; }
  else { const t = new V3(active.pos.x, (active.alt || 0) * 0.7, active.pos.z); if (active.air) t.add(new V3(active.vx, 0, active.vz).multiplyScalar(0.5)); camTarget.lerp(t, Math.min(1, dt * 5)); }
  if (!intro) camDist += (camDistT - camDist) * Math.min(1, dt * 4);
  shake = Math.max(0, shake - dt * 2);
  const off = new V3(Math.cos(camAz) * Math.cos(camEl), Math.sin(camEl), Math.sin(camAz) * Math.cos(camEl)).multiplyScalar(camDist);
  camera.position.copy(camTarget).add(off).add(new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(shake * 0.6));
  camera.lookAt(camTarget);
  // the shadow map covers the area around the camera focus
  const sb = clamp(camDist * 1.25, 60, 260); sun.position.copy(camTarget).addScaledVector(SUNDIR, 400); sun.target.position.copy(camTarget);
  Object.assign(sun.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb }); sun.shadow.camera.updateProjectionMatrix();
  Q.frame++; if (Q.level > 0 && Q.frame % 2 === 0) renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  Q.fpsN = (Q.fpsN || 0) + 1; Q.fpsT = (Q.fpsT || 0) + dt; if (Q.fpsT >= 1) { Q.fps = Math.round(Q.fpsN / Q.fpsT); Q.fpsN = 0; Q.fpsT = 0; }
  hudT -= dt; if (hudT <= 0 && !intro) { hud(); hudT = 0.3; }
  mmT -= dt; if (mmT <= 0 && !intro) { drawMinimap(); mmT = 0.25; }
}
function endIntro() {
  S.intro = 0; $('bars').classList.add('off'); $('caption').classList.add('off'); $('hud').hidden = false;
  camDist = camDistT; camEl = 0.92; camAz = PI - 0.55; camTarget.copy(active.pos);
  toast('Hold the harbor while the ferries take the civilians out. Something is coming down from the north.', 'hq', 'Mercury Actual to all units. Hold the harbor and get those civilians out.', 3);
}

// ------------------------------------------------------------------ boot
loadAll().then(() => {
  initFX(); spawnUnits(); buildMothership(); buildFleet(); initEnemies();
  camTarget.copy(active.pos); S.intro = INTRO;
  $('loading').hidden = true; $('bars').classList.remove('off'); $('caption').classList.remove('off');
  renderer.shadowMap.needsUpdate = true;
  window.M2 = { S, enemies, squads, bolts, units, G, camTarget, scene, camera, renderer, Q, setActive, aim, MODELS, MS, launchWave, spawnEnemy, spawnSquad, callSupport, killEnemy, damageEnemy, weaponFire, FX,
    mouse: (x, y) => { mouseX = x; mouseY = y; }, fire: on => { lmb = on; }, aimRing, say, VOICE,
    zoom: v => { camDistT = v; camDist = v; }, view: (az, el) => { camAz = az; camEl = el; }, skipIntro: () => { S.intro = Math.min(S.intro, 0.001); },
    tick: (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) step(dt); } };
  requestAnimationFrame(frame);
}).catch(err => { $('loadmsg').textContent = 'Failed to load: ' + err.message + ' (start the game with play.bat, not by opening the file directly)'; console.error(err); });
})();
