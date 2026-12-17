// Renderer, lighting presets and the frame render. The look: the whole scene rendered at low resolution and
// scaled up (one rendered pixel = PX screen pixels, canvas set to image-rendering: pixelated), warm sun with long
// soft shadows, ACES tone mapping. The renderer persists; every mission gets a fresh scene.
import { THREE, V3, sc, clamp } from '../util.js';
import { SHARED } from './assets.js';

export const R = { renderer: null, camera: null, scene: null, sun: null, hemi: null, sunDir: new V3(), PX: 1.5, quality: 1, frame: 0 };

// time-of-day presets (from prototypes/look-test.html; the approved day light is sun 1.1, hemisphere 0.32)
export const TOD = {
  day: { sun: '#fff0d4', si: 1.1, sky: '#c8d8f0', gnd: '#5e5640', hi: 0.32, bg: '#9fb0b8', dir: [-60, 70, -35], exp: 1.05, fog: [500, 2600] },
  dusk: { sun: '#ffb36b', si: 1.6, sky: '#8a7fa8', gnd: '#4a3a30', hi: 0.45, bg: '#6e5d6a', dir: [-90, 28, -20], exp: 1.0, fog: [380, 2000] },
};

export function initRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  r.outputEncoding = THREE.sRGBEncoding;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
  R.renderer = r;
  R.camera = new THREE.PerspectiveCamera(32, 1, 1, 6000);
  addEventListener('resize', resize); resize();
}

export function resize() {
  const r = R.renderer; if (!r) return;
  r.setPixelRatio(1 / (R.quality ? R.PX : Math.max(2.5, R.PX)));
  r.setSize(innerWidth, innerHeight, false);
  R.camera.aspect = innerWidth / Math.max(1, innerHeight); R.camera.updateProjectionMatrix();
}

export function setQuality(q) {
  R.quality = q; resize();
  if (R.sun) R.sun.castShadow = q > 0;
  if (R.scene) R.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
  R.renderer.shadowMap.needsUpdate = true;
}

// a fresh scene for a mission, lit with the given preset
export function newScene(tod = 'day') {
  if (R.scene) disposeScene(R.scene);
  const o = TOD[tod] || TOD.day, scene = new THREE.Scene();
  scene.background = sc(o.bg); scene.fog = new THREE.Fog(sc(o.bg), o.fog[0], o.fog[1]);
  R.hemi = new THREE.HemisphereLight(sc(o.sky), sc(o.gnd), o.hi); scene.add(R.hemi);
  const sun = new THREE.DirectionalLight(sc(o.sun), o.si);
  sun.castShadow = R.quality > 0; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 10, far: 700 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.08;
  scene.add(sun, sun.target); R.sun = sun;
  R.sunDir.set(...o.dir).normalize();
  R.renderer.toneMappingExposure = o.exp;
  R.scene = scene;
  return scene;
}

// frees what a mission created; shared model and scenery data (engine/assets.js SHARED) is kept
export function disposeScene(scene) {
  scene.traverse(o => {
    if (o.geometry && !SHARED.has(o.geometry)) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) if (!SHARED.has(m)) { if (m.map && !SHARED.has(m.map)) m.map.dispose(); m.dispose(); }
  });
}

// camera rig around a target point, shadows follow the view, render
export function renderFrame(cam) {
  const c = R.camera, s = cam.shake;
  const off = new V3(Math.cos(cam.az) * Math.cos(cam.el), Math.sin(cam.el), Math.sin(cam.az) * Math.cos(cam.el)).multiplyScalar(cam.dist);
  c.position.copy(cam.target).add(off);
  if (s > 0) c.position.add(new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(s * 1.2));
  c.lookAt(cam.target);
  const sb = clamp(cam.dist * 1.25, 60, 260), sun = R.sun;
  sun.position.copy(cam.target).addScaledVector(R.sunDir, 400); sun.target.position.copy(cam.target);
  Object.assign(sun.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb }); sun.shadow.camera.updateProjectionMatrix();
  R.frame++; if (R.quality > 0 && R.frame % 2 === 0) R.renderer.shadowMap.needsUpdate = true;
  R.renderer.render(R.scene, c);
}
