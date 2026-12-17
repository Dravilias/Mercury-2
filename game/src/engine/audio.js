// Sound, all generated in the browser (no sound files):
//  - effects synthesized with the Web Audio API: gunfire, cannons, explosions, alien bolts, jets, plus looping
//    rotor and engine sounds whose volume follows distance and speed;
//  - radio voices with the browser's speech synthesis, framed by a radio squelch, one line at a time.
// Volumes come from the settings (master, effects, voices). Nothing plays until the player has clicked or pressed a key.
export const AUDIO = { ctx: null, master: null, sfxBus: null, noise: null, vol: { master: 0.8, sfx: 0.8, voice: 0.9 }, voicesOn: true, listener: { x: 0, z: 0, dist: 60 }, loops: new Map(), recent: new Map() };

export function unlockAudio() {
  if (!AUDIO.ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = AUDIO.ctx = new C();
    AUDIO.master = c.createGain(); AUDIO.master.connect(c.destination);
    AUDIO.sfxBus = c.createGain(); AUDIO.sfxBus.connect(AUDIO.master);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 6; // keep big salvos from clipping
    AUDIO.master.disconnect(); AUDIO.master.connect(comp); comp.connect(c.destination);
    const n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    AUDIO.noise = b;
    applyVolumes();
  }
  if (AUDIO.ctx.state === 'suspended') AUDIO.ctx.resume();
}
export function applyVolumes() {
  if (!AUDIO.ctx) return;
  AUDIO.master.gain.value = AUDIO.vol.master; AUDIO.sfxBus.gain.value = AUDIO.vol.sfx;
}
export function setListener(x, z, dist) { Object.assign(AUDIO.listener, { x, z, dist }); }

// loudness by distance from the camera focus (and a bit quieter when zoomed far out)
function gainAt(x, z, range) {
  if (x === undefined) return 1;
  const L = AUDIO.listener, d = Math.hypot(x - L.x, z - L.z) + L.dist * 0.35;
  return Math.max(0, 1 - d / range) ** 1.6;
}
function throttle(key, ms) { const now = performance.now(), t = AUDIO.recent.get(key) || 0; if (now - t < ms) return false; AUDIO.recent.set(key, now); return true; }

function noiseShot({ x, z, range = 260, len = 0.12, freq = 2500, type = 'bandpass', q = 0.7, vol = 0.5, thump = 0, thumpLen = 0.2, sweep = 0 }) {
  const c = AUDIO.ctx; if (!c || c.state !== 'running') return;
  const g0 = gainAt(x, z, range) * vol; if (g0 < 0.01) return;
  const t = c.currentTime;
  const src = c.createBufferSource(); src.buffer = AUDIO.noise; src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + len); f.Q.value = q;
  const g = c.createGain(); g.gain.setValueAtTime(g0, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  src.connect(f); f.connect(g); g.connect(AUDIO.sfxBus); src.start(t, Math.random() * 1.5, len + 0.05);
  if (thump) { // a low body under the crack: cannons and explosions
    const o = c.createOscillator(), og = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(thump, t); o.frequency.exponentialRampToValueAtTime(thump * 0.45, t + thumpLen);
    og.gain.setValueAtTime(g0 * 0.9, t); og.gain.exponentialRampToValueAtTime(0.0008, t + thumpLen); o.connect(og); og.connect(AUDIO.sfxBus); o.start(t); o.stop(t + thumpLen + 0.05);
  }
}
function zap({ x, z, range = 220, from = 1400, to = 260, len = 0.16, vol = 0.22, type = 'sawtooth' }) {
  const c = AUDIO.ctx; if (!c || c.state !== 'running') return;
  const g0 = gainAt(x, z, range) * vol; if (g0 < 0.01) return;
  const t = c.currentTime, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  f.type = 'lowpass'; f.frequency.value = 2400; g.gain.setValueAtTime(g0, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(f); f.connect(g); g.connect(AUDIO.sfxBus); o.start(t); o.stop(t + len + 0.02);
}

// the sound palette
export const SFX = {
  rifle: (x, z) => throttle('rifle', 45) && noiseShot({ x, z, range: 180, len: 0.07, freq: 3200, vol: 0.28 }),
  mg: (x, z) => throttle('mg', 55) && noiseShot({ x, z, range: 240, len: 0.09, freq: 1800, vol: 0.4, thump: 110, thumpLen: 0.06 }),
  autocannon: (x, z) => throttle('ac', 80) && noiseShot({ x, z, range: 300, len: 0.14, freq: 900, vol: 0.55, thump: 80, thumpLen: 0.12 }),
  grenade: (x, z) => throttle('gl', 120) && noiseShot({ x, z, range: 220, len: 0.1, freq: 600, vol: 0.4, thump: 120, thumpLen: 0.08 }),
  tank: (x, z) => noiseShot({ x, z, range: 600, len: 0.9, freq: 500, type: 'lowpass', q: 0.5, vol: 1.0, thump: 70, thumpLen: 0.7 }),
  missile: (x, z) => noiseShot({ x, z, range: 400, len: 0.8, freq: 1400, sweep: 0.3, vol: 0.45 }),
  boom: (x, z, r = 6) => throttle('boom', 40) && noiseShot({ x, z, range: 500 + r * 40, len: 0.6 + r * 0.06, freq: 260 + 600 / r, type: 'lowpass', q: 0.4, vol: Math.min(1, 0.45 + r * 0.05), thump: 55, thumpLen: 0.5 + r * 0.04 }),
  bolt: (x, z) => throttle('bolt', 50) && zap({ x, z }),
  boltBig: (x, z) => throttle('boltBig', 90) && zap({ x, z, range: 400, from: 700, to: 90, len: 0.35, vol: 0.4, type: 'square' }),
  impact: (x, z) => throttle('imp', 60) && noiseShot({ x, z, range: 160, len: 0.08, freq: 1200, vol: 0.18 }),
  jet: (x, z) => noiseShot({ x, z, range: 900, len: 3.2, freq: 1600, sweep: 0.25, q: 0.6, vol: 0.9 }),
  radioClick: () => { const c = AUDIO.ctx; if (!c || c.state !== 'running') return; noiseShot({ len: 0.11, freq: 1900, q: 0.9, vol: 0.35 * AUDIO.vol.voice / Math.max(0.05, AUDIO.vol.sfx) }); },
};

// looping sounds attached to a moving thing (rotors, engines): call every frame with its position and level 0..1
export function loop(id, kind, x, z, level) {
  const c = AUDIO.ctx; if (!c || c.state !== 'running') return;
  let L = AUDIO.loops.get(id);
  if (!L) {
    const src = c.createBufferSource(); src.buffer = AUDIO.noise; src.loop = true;
    const f = c.createBiquadFilter(), g = c.createGain(); g.gain.value = 0;
    if (kind === 'rotor') { // thumping blades: noise through a low filter, amplitude-modulated at blade rate
      f.type = 'lowpass'; f.frequency.value = 520;
      const lfo = c.createOscillator(), lg = c.createGain(), am = c.createGain(); lfo.frequency.value = 17; lg.gain.value = 0.5; am.gain.value = 0.5;
      lfo.connect(lg); lg.connect(am.gain); src.connect(f); f.connect(am); am.connect(g); lfo.start();
      L = { src, g, lfo };
    } else { // engine: low rumble
      f.type = 'lowpass'; f.frequency.value = 160; src.connect(f); f.connect(g); L = { src, g, f };
    }
    g.connect(AUDIO.sfxBus); src.start(); AUDIO.loops.set(id, L);
  }
  const target = level * gainAt(x, z, kind === 'rotor' ? 420 : 200) * (kind === 'rotor' ? 0.45 : 0.35);
  L.g.gain.setTargetAtTime(target, c.currentTime, 0.1);
  if (L.f && kind === 'engine') L.f.frequency.setTargetAtTime(120 + level * 160, c.currentTime, 0.2);
}
export function stopLoops() { for (const L of AUDIO.loops.values()) { try { L.src.stop(); L.lfo && L.lfo.stop(); } catch (e) { /* already stopped */ } } AUDIO.loops.clear(); }

// ---------- radio voices
const V = { q: [], busy: false, since: 0, voices: [], last: '' };
const SPEAKERS = { // a different voice and pitch for each speaker on the net
  hq: { v: 0, pitch: 0.8, rate: 1.05 }, squad: { v: 1, pitch: 1.0, rate: 1.15 }, squad2: { v: 2, pitch: 0.92, rate: 1.12 }, hmmwv: { v: 2, pitch: 1.1, rate: 1.2 },
  stryker: { v: 3, pitch: 0.95, rate: 1.1 }, m1a2: { v: 1, pitch: 0.75, rate: 1.05 }, m2_bradley: { v: 2, pitch: 0.9, rate: 1.12 },
  uh60m: { v: 3, pitch: 1.15, rate: 1.15 }, ah64d: { v: 0, pitch: 1.05, rate: 1.2 }, navy: { v: 2, pitch: 0.85, rate: 1.0 }, air: { v: 3, pitch: 1.2, rate: 1.25 },
};
function loadVoices() { if (!('speechSynthesis' in window)) return; const all = speechSynthesis.getVoices(); V.voices = all.filter(v => /^en[-_](US|GB)/i.test(v.lang)); if (!V.voices.length) V.voices = all.filter(v => /^en/i.test(v.lang)); }
if ('speechSynthesis' in window) { speechSynthesis.onvoiceschanged = loadVoices; loadVoices(); }
export const VOICE = V;
// prio 1 chatter (dropped when the channel is busy), 2 important, 3 urgent (jumps the queue)
export function say(who, line, prio = 1) {
  if (!AUDIO.voicesOn || !('speechSynthesis' in window) || AUDIO.vol.voice <= 0) return;
  if (V.busy && performance.now() - V.since > 9000) { V.busy = false; speechSynthesis.cancel(); } // a lost end event
  if (prio >= 3) V.q = V.q.filter(x => x.prio >= 3);
  else if (V.q.length >= (prio >= 2 ? 3 : 1)) return;
  V.q.push({ who, line, prio }); pump();
}
function pump() {
  if (V.busy || !V.q.length) return;
  const { who, line } = V.q.shift(), sp = SPEAKERS[who] || SPEAKERS.hq, u = new SpeechSynthesisUtterance(line);
  if (V.voices.length) u.voice = V.voices[sp.v % V.voices.length];
  u.pitch = sp.pitch; u.rate = sp.rate; u.volume = Math.min(1, AUDIO.vol.voice * AUDIO.vol.master * 1.1);
  V.busy = true; V.since = performance.now(); V.last = line; SFX.radioClick();
  u.onend = u.onerror = () => { V.busy = false; SFX.radioClick(); setTimeout(pump, 250); };
  setTimeout(() => speechSynthesis.speak(u), 140);
}
export function silenceVoices() { V.q = []; V.busy = false; if ('speechSynthesis' in window) speechSynthesis.cancel(); }
