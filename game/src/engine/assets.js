// Model loading (once per session), material clean-up, per-mission instances and rigs for moving parts.
// Models in game/assets are normalized: real-world size, facing +X, standing on y = 0.
import { THREE, V3 } from '../util.js';
import { W } from '../state.js';

export const MODELS = {};
// geometry, materials and textures that outlive a mission (loaded models, scenery materials): never disposed
export const SHARED = new WeakSet();
const loader = new THREE.GLTFLoader();
const GLOW_RED = new THREE.Color(1.0, 0.07, 0.025);

export async function loadModels(names, onProgress = () => {}) {
  const todo = names.filter(n => !MODELS[n]); let done = 0; const v = Date.now();
  await Promise.all(todo.map(name => new Promise((res, rej) => loader.load(`assets/${name}.glb?v=${v}`, g => {
    prep(name, g.scene); MODELS[name] = g.scene; done++; onProgress(done / todo.length, name); res();
  }, undefined, e => rej(new Error(`${name}.glb: ${e.message || e}`))))));
}

function prep(name, root) {
  const alien = name.startsWith('alien');
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; SHARED.add(o.geometry);
    for (const m of [].concat(o.material)) {
      SHARED.add(m); if (m.map) SHARED.add(m.map);
      if (m.metalness > 0.5 && !alien) m.metalness = 0.4;               // strong metal reads grey under the low light
      if (alien && /glow/i.test(m.name)) { m.color.set(0); m.emissive.copy(GLOW_RED); m.emissiveIntensity = 4; m.toneMapped = false; }
      if (m.transparent && !/glass/i.test(m.name)) { m.transparent = false; m.opacity = 1; } // see-through body parts flicker
    }
  });
}

// an instance of a model in the current scene, wrapped so the game can move/turn it
export function instance(name, add = true) {
  const model = MODELS[name].clone(true), wrap = new THREE.Group(); wrap.add(model);
  if (add) W.scene.add(wrap);
  const box = new THREE.Box3().setFromObject(model);
  return { wrap, model, box, size: box.getSize(new V3()) };
}

// ---- moving parts. Pivots always hang under the instance's own upright wrap: inner nodes of a model may be rotated
// (Z-up imports) and turning about their local axes would tip the part over.
function pivotAt(rec, worldPoint, parts) {
  rec.wrap.updateMatrixWorld(true);
  const p = new THREE.Group(); p.position.copy(rec.wrap.worldToLocal(worldPoint.clone())); rec.wrap.add(p);
  for (const o of parts) p.attach(o);
  return p;
}
// turret: rig = { node } (pivot baked in the file), { mesh: /re/ } (a named mesh, pivot one turret-width from its rear edge),
// or { parts: /re/, pivot: 'name' } (several meshes turning about one mesh's center)
export function rigTurret(rec, rig) {
  if (!rig) return null;
  if (rig.node) return rec.model.getObjectByName(rig.node);
  const meshes = []; rec.model.traverse(o => { if (o.isMesh) meshes.push(o); });
  if (rig.mesh) {
    const list = meshes.filter(o => rig.mesh.test(o.name) || rig.mesh.test(o.parent.name)); if (!list.length) return null;
    const b = new THREE.Box3().setFromObject(list[0]), c = b.getCenter(new V3()); c.x = b.min.x + (b.max.z - b.min.z) / 2;
    return pivotAt(rec, c, list);
  }
  if (rig.parts) {
    const list = meshes.filter(o => rig.parts.test(o.name) || rig.parts.test(o.parent.name));
    const base = list.find(o => (o.name + o.parent.name).includes(rig.pivot)); if (!base) return null;
    return pivotAt(rec, new THREE.Box3().setFromObject(base).getCenter(new V3()), list);
  }
  return null;
}
// rotors: split out by tools/rig_rotors.py as nodes whose origin is the hub
export function rigRotors(rec) { rec.mainRotor = rec.model.getObjectByName('MainRotor'); rec.tailRotor = rec.model.getObjectByName('TailRotor'); }
