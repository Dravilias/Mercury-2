// In-mission HUD: objective panel, unit list, controls, active unit, support, minimap, radio messages.
import { $, clamp } from '../util.js';
import { W } from '../state.js';
import { say } from '../engine/audio.js';
import { SUPPORT, ALIENS, UNITS } from '../game/defs.js';

// a radio message: shown on screen, and spoken when a voice line is given
export function radio(msg, who, line, prio) {
  if (who) say(who, line || msg, prio);
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.classList.add('on'); clearTimeout(radio.h); radio.h = setTimeout(() => t.classList.remove('on'), 3600);
}

const KEYS = {
  soldier: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · mouse aim · <kbd>LMB</kbd> fire · <kbd>R</kbd> reload. The squad follows you.',
  vehicle: '<kbd>W</kbd>/<kbd>S</kbd> drive · <kbd>A</kbd>/<kbd>D</kbd> steer · the mouse turns the turret; shots go where the barrel points · <kbd>LMB</kbd> main gun · <kbd>RMB</kbd> machine gun.',
  heli: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly · <kbd>Space</kbd>/<kbd>E</kbd> climb · <kbd>Q</kbd>/<kbd>Ctrl</kbd> descend · the nose follows the mouse · <kbd>LMB</kbd> guns · <kbd>RMB</kbd> Hellfire. Landing on your pad repairs damage.',
};
const stars = v => v ? ' ' + '★'.repeat(v) : '';

export function renderHUD(fps) {
  const S = W.S, m = W.mission, u = W.active; if (!u) return;
  // objective panel
  const ob = m.objective;
  let h = `<div class="title small">${m.name.toUpperCase()}</div>`;
  if (ob.type === 'evac') h += `<div class="row"><span>Evacuated</span><span>${Math.floor(S.evac).toLocaleString('en-US')} / ${ob.goal.toLocaleString('en-US')}</span></div><div class="bar"><i style="width:${S.evac / ob.goal * 100}%"></i></div>`;
  else h += `<div class="row"><span>Spires destroyed</span><span>${S.spiresTotal - S.spiresLeft} / ${S.spiresTotal}</span></div><div class="bar"><i style="width:${(S.spiresTotal - S.spiresLeft) / S.spiresTotal * 100}%"></i></div>`;
  const wallTxt = S.wall > 0 ? Math.round(S.wall * 100) + '%' : `<span class="redc">BREACHED · ${Math.max(0, Math.ceil(S.breachT ?? 45))} s</span>`;
  h += `<div class="row"><span>Perimeter</span><span>${wallTxt}</span></div><div class="bar"><i class="ok" style="width:${S.wall * 100}%;${S.wall > 0.5 ? '' : 'background:' + (S.wall > 0.2 ? 'var(--warn)' : 'var(--red)')}"></i></div>`;
  const sp = W.enemies.filter(e => e.type === 'spire' && e.alive);
  h += `<div class="row"><span>AA spires</span><span class="${sp.length ? 'redc' : 'okc'}">${sp.length ? sp.length + ' active' : 'clear'}</span></div>`;
  h += `<div class="row"><span>Machines</span><span>${W.enemies.filter(e => e.alive && e.type !== 'pod' && e.type !== 'spire').length}</span></div>`;
  h += `<div class="row"><span>Destroyed</span><span>${S.kills}</span></div><div class="sub">${fps || '…'} FPS</div>`;
  $('objective').innerHTML = h;
  // unit list
  $('units').innerHTML = W.units.filter(x => x.key).map(x => {
    const sq = x.type === 'soldier' ? ` · ${W.squad.filter(s => s.alive).length} Marines` : '';
    const st = x.unavailable ? 'REPAIR' : x.alive ? Math.round(x.hp / x.max * 100) + '%' : 'LOST';
    return `<button class="unit${x.alive ? '' : ' dead'}${x === W.selected ? ' sel' : ''}" aria-pressed="${x === u}" data-key="${x.key}"><span class="k">${x.key}</span><span><b>${x.type === 'soldier' ? x.name : UNITS[x.id].name}${stars(x.vet)}</b><span class="sub">${x.role}${sq}${x.carrying ? ' · squad aboard' : ''}</span></span><span class="hp">${st}</span></button>`;
  }).join('');
  // controls and active unit
  $('keys').innerHTML = KEYS[u.type] + (u.transport ? ' <kbd>F</kbd> load/unload the squad when landed.' : '') +
    '<br><kbd>1</kbd>-<kbd>7</kbd> take control · <kbd>G</kbd> all form up on me · <kbd>Tab</kbd> orders · <kbd>Z</kbd><kbd>X</kbd><kbd>C</kbd><kbd>V</kbd> support on the cursor · wheel zoom · middle-drag rotate · <kbd>Esc</kbd> menu';
  let a = `<div class="big">${u.name.toUpperCase()}${stars(u.vet)}</div><div class="bar"><i style="width:${clamp(u.hp / u.max * 100, 0, 100)}%"></i></div>`;
  if (u.type === 'soldier') a += `<div>${u.rl > 0 ? '<span class="warnc">RELOADING</span>' : 'M27 · ' + u.ammo + ' / 30'} · ${u.mags} mags</div>`;
  if (u.type === 'vehicle') a += `<div>${u.gun === 'tank' ? (u.cd > 0 ? '<span class="warnc">120 mm loading ' + u.cd.toFixed(1) + ' s</span>' : '120 mm ready') : u.role}</div><div>${Math.abs(u.spd * 3.6).toFixed(0)} km/h</div>`;
  if (u.type === 'heli') a += `<div>Altitude ${u.alt.toFixed(0)} m${u.carrying ? ' · squad aboard' : ''}${u.gun === 'apache' ? ' · Hellfire ' + (u.cd2 > 0 ? u.cd2.toFixed(1) + ' s' : 'ready') : ''}</div>`;
  $('active').innerHTML = a;
  $('support').innerHTML = Object.entries(SUPPORT).map(([k, d]) => { const t = W.sup[k].t, blocked = d.jet && S.spiresLeft > 0;
    return `<div class="sup ${t > 0 || blocked ? 'cd' : ''}"><kbd>${k.toUpperCase()}</kbd> ${d.name}<br>${blocked ? 'AA THREAT' : t > 0 ? Math.ceil(t) + ' s' : 'READY'}<i style="width:${blocked ? 0 : (1 - t / d.cd) * 100}%"></i></div>`; }).join('');
}

// ---------- minimap
let mmBase = null, MM = null;
export function buildMinimap() {
  const g = W.grid, [x0, z0, x1, z1] = W.map.def.bounds, size = 220, s = size / Math.max(x1 - x0, z1 - z0);
  MM = { x0, z0, s };
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  x.fillStyle = '#21404a'; x.fillRect(0, 0, size, size);
  const img = x.getImageData(0, 0, size, size);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const k = g.gi(x0 + (px + 0.5) / s, z0 + (py + 0.5) / s); if (k < 0 || !g.land[k]) continue;
    const o = (py * size + px) * 4, b = g.block[k];
    img.data[o] = b ? 125 : 70; img.data[o + 1] = b ? 122 : 74; img.data[o + 2] = b ? 114 : 58; img.data[o + 3] = 255;
  }
  x.putImageData(img, 0, 0); mmBase = c;
}
export function drawMinimap() {
  const cv = $('minimap'); if (!cv || !mmBase) return;
  const ctx = cv.getContext('2d'), P = (x, z) => [(x - MM.x0) * MM.s, (z - MM.z0) * MM.s];
  ctx.drawImage(mmBase, 0, 0);
  for (const e of W.enemies) { if (!e.alive) continue; const p = P(e.pos.x, e.pos.z), s = e.type === 'walker' || e.type === 'spire' ? 5 : e.type === 'pod' ? 4 : 2.5;
    ctx.fillStyle = e.type === 'pod' ? '#ff9a6a' : e.type === 'spire' ? '#ff3020' : '#e0402c'; ctx.fillRect(p[0] - s / 2, p[1] - s / 2, s, s); }
  const f = P(W.map.fob.x, W.map.fob.z); ctx.strokeStyle = W.S.wall > 0 ? '#3fae8a' : '#d9534f'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(f[0], f[1], W.map.fobR * MM.s, 0, Math.PI * 2); ctx.stroke();
  for (const u of W.units) { if (!u.alive || u.boarded) continue; const p = P(u.pos.x, u.pos.z); ctx.fillStyle = u === W.active ? '#ffffff' : '#5fb4ff'; ctx.fillRect(p[0] - 2, p[1] - 2, 4, 4); }
  const t = P(W.cam.target.x, W.cam.target.z); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1; ctx.strokeRect(t[0] - 8, t[1] - 6, 16, 12);
}
