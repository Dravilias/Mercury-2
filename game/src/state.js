// Everything that belongs to the mission being played. reset() starts a clean slate for the next mission;
// models, the renderer and the campaign live elsewhere and persist.
import { V3 } from './util.js';

export const W = {};

export function resetWorld() {
  Object.assign(W, {
    token: {}, // identifies this run: delayed effects from an earlier run are dropped
    scene: null, grid: null, map: null, mission: null,
    units: [], enemies: [], squads: [], bolts: [], flights: [], markers: [], fires: [],
    active: null, selected: null, squad: [], leader: null,
    aim: new V3(), aimLock: null,
    cam: { target: new V3(), az: Math.PI - 0.55, el: 0.92, dist: 60, distT: 60, shake: 0 },
    // S: mission progress and flags
    S: { time: 0, over: false, paused: false, command: false, intro: 0, kills: 0, evac: 0, wall: 1, flags: {}, spiresLeft: 0 },
  });
}
resetWorld();
