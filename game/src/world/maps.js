// Maps as data, and the code that builds one. World units are meters: +X east, +Z south (toward the sea), +Y up.
// A map is a grid of streets with blocks of houses between them, a shoreline, a landing zone with a perimeter,
// helipads, where the fleet anchors and where enemy squads head for. Missions add spires, waves and objectives.
import { THREE, PI, V3, seeded } from '../util.js';
import { Grid } from './grid.js';
import { Builder, retex, std, ROOFS, WALLS, SHOPS } from './build.js';

export const CIVS = ['civ_sedan', 'civ_taxi', 'civ_suv', 'civ_pickup', 'civ_police', 'civ_box_truck', 'civ_ambulance', 'civ_city_bus'];

export const MAPS = {
  harbor: {
    name: 'Gray Harbor', seed: 7, bounds: [-240, -260, 240, 160],
    shore: 92,                                   // land north of z = 92, sea to the south
    terminal: { x0: -70, x1: 70, z1: 136 },      // ferry terminal jutting into the harbor: the landing zone
    avenues: [-170, -80, 10], avenueW: 16,       // east-west streets
    shoreDrive: 70, shoreDriveW: 14,             // waterfront road
    cross: [-165, -55, 55, 165], crossW: 14,     // north-south streets
    northEdge: -230,
    blocksX: [[-240, -165], [-165, -55], [-55, 55], [55, 165], [165, 240]],
    rows: [[-189.7, 0, 7], [-150.3, PI, 7], [-99.7, 0, 7], [-60.3, PI, 7], [-9.7, 0, 7], [29.7, PI, 5.5], [51.3, 0, 5.5]], // house rows: z, facing, yard depth
    middles: [[-125, 26], [-35, 26]],            // open strips between back yards: shops, lots, parks, spire sites
    powerLineZ: -92.2,
    fob: { x: 0, z: 100, r: 34, gateHalf: 5 }, pads: [[-20, 122], [20, 122]], crates: [-48, 100],
    lanes: [[-55, -38], [0, -44], [55, -38]],    // approach points on the perimeter (offsets from the fob)
    dropBands: { near: [55, 110], far: [110, 180] }, // drop zones: walking distance from the landing zone, in cells
    fleet: { carrier: [230, 520, 0.18], ddg: [-170, 290, -0.12], ferry: [0, 147] },
    start: { // where each unit starts
      squad: [-8, 82], hmmwv: [14, 84], stryker: [-14, 86], m1a2: [0, 92], m2_bradley: [26, 98], uh60m: [-20, 122], ah64d: [20, 122],
    },
    introFrom: [150, 0, 380],
  },
};

// builds the map into the scene; spires: [[x, z], ...] for the lots that hold an alien spire this mission
export function buildMap(def, scene, spires = []) {
  const [x0, z0, x1, z1] = def.bounds;
  const grid = new Grid(x0, z0, x1, z1, 2), R = seeded(def.seed), B = new Builder(scene, grid, R), M = B.MAT;
  const T = def.terminal, SH = def.shore;

  // sea, land, harbor terminal
  const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), std({ color: new THREE.Color().setStyle('#3d6672').convertSRGBToLinear(), roughness: 0.35, metalness: 0.05 }));
  water.rotation.x = -PI / 2; water.position.set(0, -0.6, 4000 + SH); water.receiveShadow = true; B.add(water);
  B.add(B.plane(4000, 4000, std({ map: retex(B.TEX.grass, 400, 400) }), 0, SH - 2000, -0.02));
  B.ground(T.x1 - T.x0, T.z1 - SH + 0.5, 'concrete', 16, (T.x0 + T.x1) / 2, (SH + T.z1) / 2, 0.01);
  for (let k = 0; k < grid.N; k++) { const [x, z] = grid.cellPos(k); if (z < SH - 1 || (x > T.x0 && x < T.x1 && z < T.z1)) grid.land[k] = 1; }
  const sw = (a, b, c, d) => B.box(b - a, 1.6, d - c, M.seawall, (a + b) / 2, -0.75, (c + d) / 2);
  sw(-2000, T.x0, SH - 0.6, SH); sw(T.x1, 2000, SH - 0.6, SH); sw(T.x0, T.x0 + 0.6, SH, T.z1); sw(T.x1 - 0.6, T.x1, SH, T.z1); sw(T.x0, T.x1, T.z1 - 0.6, T.z1);
  for (let x = T.x0 + 4; x < T.x1; x += 8) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.7, 8), M.bollard); b.position.set(x, 0.35, T.z1 - 1.2); b.castShadow = true; B.stat(b); }
  const sd = def.shoreDrive, sdw = def.shoreDriveW;
  B.ground(4000, SH - (sd + sdw / 2) - 3.2, 'concrete', 16, 0, (SH + sd + sdw / 2 + 3.2) / 2, 0.012); // promenade

  // streets
  const nearCross = (x, m) => def.cross.some(c => Math.abs(x - c) < m);
  const aw = def.avenueW, cw = def.crossW, ZN = def.northEdge, ZS = sd + sdw / 2;
  for (const z of def.avenues) {
    B.ground(x1 - x0, aw, 'asphalt', 30, 0, z, 0.002);
    for (const s of [-1, 1]) B.ground(x1 - x0, 3.2, 'sidewalk', 10, 0, z + s * (aw / 2 + 1.6), 0.02);
    for (const s of [-0.18, 0.18]) B.stat(B.plane(x1 - x0, 0.18, M.line, 0, z + s, 0.03));
    for (let x = x0 + 2; x < x1 - 2; x += 7) { if (nearCross(x + 1.5, 10)) continue; for (const s of [-1, 1]) B.stat(B.plane(3, 0.15, M.white, x + 1.5, z + s * 4, 0.03)); }
  }
  B.ground(4000, sdw, 'asphalt', 30, 0, sd, 0.002); B.ground(4000, 3.2, 'sidewalk', 10, 0, sd - sdw / 2 - 1.6, 0.02);
  B.stat(B.plane(4000, 0.18, M.line, 0, sd, 0.03));
  for (const x of def.cross) {
    B.ground(cw, ZS - ZN, 'asphalt', 30, x, (ZN + ZS) / 2, 0.006);
    for (const s of [-1, 1]) B.ground(3.2, ZS - ZN - cw, 'sidewalk', 10, x + s * (cw / 2 + 1.6), (ZN + ZS) / 2 - cw / 4, 0.025);
    for (let z = ZN; z < ZS; z += 7) { if (def.avenues.some(a => Math.abs(z + 1.5 - a) < 11) || Math.abs(z + 1.5 - sd) < 10) continue; B.stat(B.plane(0.15, 3, M.white, x, z + 1.5, 0.03)); }
    for (const a of def.avenues) for (const s of [-1, 1]) B.stat(B.plane(cw - 2, 0.4, M.white, x, a + s * (aw / 2 + 0.6), 0.035)); // stop lines
  }

  // blocks: rows of houses facing the streets; shops, lots and parks in the middle strips; spire lots stay open
  let k = 0;
  for (const [xa, xb] of def.blocksX) {
    const bx0 = xa + (xa === x0 ? 6 : 12), bx1 = xb - 12;
    for (const [hz, rot, yd] of def.rows) for (let x = bx0 + 5; x + 9 < bx1; x += 17) {
      if (R() < 0.12) { B.oak(x + R.range(-2, 2), hz, 2.6 + R()); continue; }
      B.house(x, hz, 10, 9, R.range(4.6, 5.4), WALLS[k % 5], ROOFS[(k * 3) % 5], rot, yd); k++;
      if (R() < 0.5) B.oak(x + R.range(-3, 3), hz + (rot ? 1 : -1) * (4.5 + yd * 0.5), 2 + R() * 1.2);
    }
    for (const [mz, md] of def.middles) {
      const cx = (bx0 + bx1) / 2, w = bx1 - bx0 - 6;
      if (spires.some(([sx, sz]) => sx > bx0 && sx < bx1 && Math.abs(sz - mz) < md / 2)) { B.ground(w, md - 2, 'lot', 20, cx, mz, 0.01); continue; }
      const r = (Math.abs(xa) * 7 + Math.abs(mz)) % 3;
      if (r === 0) { B.shop(cx, mz, Math.min(36, w - 10), 16, R.range(8, 12), SHOPS[k % 3], '#8d8a83'); k++; }
      else if (r === 1) { B.ground(w, md - 4, 'lot', 20, cx, mz, 0.01); for (let x = bx0 + 8; x < bx1 - 8; x += R.range(9, 16)) if (R() < 0.55) B.car(CIVS[(R() * 6) | 0], x, mz + R.range(-6, 6), PI / 2 + R.range(-0.1, 0.1), R() < 0.2); }
      else for (let i = 0; i < 9; i++) B.oak(R.range(bx0 + 5, bx1 - 5), mz + R.range(-8, 8), 2.2 + R() * 1.6);
    }
  }
  // street furniture
  for (const z of def.avenues) for (let x = x0 + 10; x < x1 - 10; x += 24) {
    if (nearCross(x, 14)) continue;
    B.palm(x, z - (aw / 2 + 3.4), 8 + R() * 3); B.lamp(x + 12, z + aw / 2 + 2.4, 1);
  }
  for (let x = x0 + 10; x < x1 - 10; x += 22) if (!nearCross(x, 12) && (x < T.x0 - 4 || x > T.x1 + 4)) B.palm(x, sd + sdw / 2 + 2.2, 8 + R() * 2.5);
  B.powerLine(def.powerLineZ, x0 + 5, x1 - 5, x => nearCross(x, 9));
  // traffic left where it stopped
  for (const z of def.avenues) for (const side of [-1, 1]) for (let x = x0 + 10; x < x1 - 10; x += R.range(10, 26)) {
    if (nearCross(x, 14) || R() < 0.35) continue;
    B.car(CIVS[(R() * 6) | 0], x, z + side * (aw / 2 - 1.4), (side > 0 ? 0 : PI) + R.range(-0.06, 0.06), R() < 0.15);
  }
  for (let i = 0; i < 10; i++) { const z = R.pick(def.avenues), x = R.range(x0 + 20, x1 - 20); if (nearCross(x, 14)) continue; B.car(R.pick(CIVS), x, z + R.range(-3, 3), R.range(0, 6.28), R() < 0.4); }
  B.car('civ_city_bus', 120, sd - 3.5, 0.05, false); B.car('civ_city_bus', -130, sd + 3.5, PI, true);

  // the landing zone: HESCO perimeter, helipads, crates
  const F = def.fob, fob = new V3(F.x, 0, F.z), wallPosts = [];
  const n = Math.round(PI * 2 * F.r / 1.15), d = new THREE.Object3D();
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 1.2, 1.1), M.hesco, n); let c = 0;
  for (let i = 0; i < n; i++) {
    const a = i / n * PI * 2, x = F.x + Math.cos(a) * F.r, z = F.z + Math.sin(a) * F.r;
    if (!grid.walkable(x, z) || z > T.z1 - 3 || (Math.abs(x - F.x) < F.gateHalf && z < F.z)) continue;
    d.position.set(x, 0.6, z); d.rotation.set(0, -a, 0); d.updateMatrix(); im.setMatrixAt(c++, d.matrix); wallPosts.push([x, z]);
  }
  im.count = c; im.castShadow = im.receiveShadow = true; B.add(im);
  for (const [x, z] of def.pads) { const p = new THREE.Mesh(new THREE.RingGeometry(7, 7.6, 40), M.pad); p.rotation.x = -PI / 2; p.position.set(x, 0.04, z); B.add(p); }
  const [cx0, cz0] = def.crates;
  for (let i = 0; i < 12; i++) B.box(1.2, 1, 1.2, M.crate, cx0 + (i % 4) * 1.4, 0.5, cz0 + Math.floor(i / 4) * 1.4);
  grid.solid(cx0 - 1, cz0 - 1, cx0 + 5.5, cz0 + 4, 1);

  B.merge();
  return { def, grid, fob, fobR: F.r, wallPosts, wallMesh: im, pads: def.pads.map(([x, z]) => new V3(x, 0, z)) };
}
