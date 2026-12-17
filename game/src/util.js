// Small shared helpers. three.js r128 is loaded as a classic script (window.THREE) before the modules.
export const THREE = window.THREE;
export const PI = Math.PI, TAU = PI * 2, V3 = THREE.Vector3;
export const rnd = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };
export const $ = id => document.getElementById(id);
export const sc = c => new THREE.Color(c).convertSRGBToLinear(); // colors are authored in sRGB, lighting is linear
export const yawTo = (fx, fz, tx, tz) => Math.atan2(-(tz - fz), tx - fx); // models face +X; yaw turns +X toward -Z
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// seeded random numbers (mulberry32): the same map comes out the same every time
export function seeded(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + f() * (hi - lo);
  f.pick = arr => arr[(f() * arr.length) | 0];
  return f;
}
