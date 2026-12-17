// Menus and campaign screens, drawn as HTML over the game canvas: main menu, operations map with briefing and
// roster, pause, settings, debrief. Each screen returns a promise of what the player chose.
import { $ } from '../util.js';
import { MISSIONS } from '../game/missions.js';
import { UNITS } from '../game/defs.js';
import { rosterFor, missionUnlocked } from '../campaign.js';

const root = () => $('screen');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const stars = v => v ? '★'.repeat(v) : '';
function show(html, cls = '') { const r = root(); r.className = 'screen ' + cls; r.innerHTML = html; r.hidden = false; return r; }
export function hideScreen() { const r = root(); r.hidden = true; r.innerHTML = ''; }
// resolves with the data-act of the button pressed (or Escape -> esc value)
function choose(r, escValue) {
  return new Promise(res => {
    const done = v => { removeEventListener('keydown', onKey); res(v); };
    const onKey = e => { if (e.key === 'Escape' && escValue !== undefined) { e.preventDefault(); done(escValue); } };
    addEventListener('keydown', onKey);
    r.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => done(b.dataset.act)));
    const first = r.querySelector('[data-act].primary') || r.querySelector('[data-act]'); if (first) first.focus();
  });
}

export function mainMenu(hasSave) {
  const r = show(`<div class="menu">
    <div class="title">MERCURY 2</div><div class="sub">CARRIER STRIKE GROUP · THE COAST CAMPAIGN</div>
    <div class="menu-buttons">
      ${hasSave ? '<button class="primary" data-act="continue">Continue campaign</button>' : ''}
      <button class="${hasSave ? '' : 'primary'}" data-act="new">New campaign</button>
      <button data-act="settings">Settings</button>
    </div>
    <div class="sub fine">Models: see models/CREDITS.md (CC BY, Sketchfab authors) · Voices: your browser's speech synthesis</div>
  </div>`, 'center');
  return choose(r);
}

export function confirmBox(text, yes = 'Yes', no = 'Cancel') {
  const r = show(`<div class="menu"><p class="lead">${esc(text)}</p><div class="menu-buttons row-buttons"><button data-act="no">${esc(no)}</button><button class="primary" data-act="yes">${esc(yes)}</button></div></div>`, 'center dim');
  return choose(r, 'no');
}

// ---------- operations map
function drawOpsMap(cv, c, sel) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.fillStyle = '#163541'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(120,180,200,.05)'; g.beginPath(); g.moveTo(0, i * 18); g.lineTo(W, i * 18 + 40); g.stroke(); }
  // the coast: land in the north and west, the sea to the south-east
  g.fillStyle = '#4b4a3c'; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, H * 0.28); g.bezierCurveTo(W * 0.8, H * 0.36, W * 0.72, H * 0.3, W * 0.62, H * 0.42);
  g.bezierCurveTo(W * 0.55, H * 0.52, W * 0.42, H * 0.48, W * 0.36, H * 0.6); g.bezierCurveTo(W * 0.28, H * 0.74, W * 0.18, H * 0.7, W * 0.1, H * 0.86); g.lineTo(0, H); g.closePath(); g.fill();
  g.strokeStyle = '#8a8a72'; g.lineWidth = 2; g.stroke();
  g.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 160; i++) { const x = (i * 97) % W, y = (i * 53) % (H * 0.5); g.fillRect(x, y, 3, 3); } // towns
  // alien presence: a red haze over the north
  const rg = g.createRadialGradient(W * 0.45, -40, 10, W * 0.45, -40, H * 0.75); rg.addColorStop(0, 'rgba(255,40,20,.35)'); rg.addColorStop(1, 'rgba(255,40,20,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H);
  g.fillStyle = '#ff5a40'; g.font = '600 12px Consolas, monospace'; g.fillText('MOTHERSHIP', W * 0.42, 22);
  // operations along the coast
  const pts = MISSIONS.map((m, i) => [[0.62, 0.42], [0.47, 0.36], [0.33, 0.58]][i].map((v, j) => v * (j ? H : W)));
  g.setLineDash([6, 6]); g.strokeStyle = 'rgba(232,225,196,.35)'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.setLineDash([]);
  MISSIONS.forEach((m, i) => {
    const [x, y] = pts[i], done = c.done[m.id], open = missionUnlocked(c, i);
    g.fillStyle = done ? '#3fae8a' : open ? '#e6a23c' : '#5a5f60'; g.beginPath(); g.arc(x, y, i === sel ? 11 : 8, 0, Math.PI * 2); g.fill();
    if (i === sel) { g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 16, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = open ? '#e8e1c4' : '#80958f'; g.font = '700 14px Bahnschrift, Arial Narrow, sans-serif'; g.fillText(`${i + 1}. ${m.name.toUpperCase()}`, x + 18, y + 5);
  });
  // the strike group offshore
  const [sx, sy] = [W * 0.8, H * 0.74]; g.fillStyle = '#5fb4ff'; g.beginPath(); g.moveTo(sx + 18, sy); g.lineTo(sx - 14, sy - 6); g.lineTo(sx - 14, sy + 6); g.closePath(); g.fill();
  g.fillStyle = '#9fd0ff'; g.font = '600 12px Consolas, monospace'; g.fillText('CSG MERCURY 2', sx - 40, sy + 24);
  return pts;
}
export function opsMap(c, selIndex) {
  let sel = Math.min(selIndex ?? c.stage, MISSIONS.length - 1);
  const roster = rosterFor(c), all = MISSIONS.every(m => c.done[m.id]);
  const render = () => {
    const m = MISSIONS[sel], open = missionUnlocked(c, sel);
    $('ops-brief').innerHTML = `<div class="kicker">OPERATION ${sel + 1} OF ${MISSIONS.length} · ${esc(m.time.toUpperCase())}${m.tod === 'dusk' ? ' · DUSK' : ''}</div>
      <h2>${esc(m.name)}</h2>
      <div class="objective">${m.objective.type === 'evac' ? `Evacuate ${m.objective.goal.toLocaleString('en-US')} civilians` : `Destroy ${m.spires.length} anti-air spires`} · hold the landing zone</div>
      ${m.briefing.map(p => `<p>${esc(p)}</p>`).join('')}
      <div class="status">${c.done[m.id] ? '<span class="okc">COMPLETED</span> · you can play it again' : open ? '<span class="warnc">READY</span>' : '<span class="dimc">LOCKED · complete the previous operation</span>'}</div>`;
    $('ops-launch').disabled = !open;
  };
  const r = show(`<div class="ops">
    <div class="ops-map"><canvas id="ops-canvas" width="760" height="560" aria-label="Operations map"></canvas>${all ? '<div class="banner">CAMPAIGN COMPLETE · the coast is evacuated</div>' : ''}</div>
    <div class="ops-side panel">
      <div id="ops-brief"></div>
      <div class="kicker">ROSTER</div>
      <div class="roster">${roster.map(u => `<div class="roster-row ${u.available ? '' : 'off'}"><b>${esc(UNITS[u.id].name)}</b><span class="stars">${stars(u.vet)}</span><span class="sub">${u.available ? `${u.kills} kills` : 'under repair'}</span></div>`).join('')}</div>
      <div class="menu-buttons row-buttons"><button data-act="menu">Main menu</button><button class="primary" id="ops-launch" data-act="launch">Launch operation</button></div>
    </div></div>`);
  const cv = $('ops-canvas'); let pts = drawOpsMap(cv, c, sel); render();
  cv.addEventListener('click', e => {
    const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) * cv.width / b.width, y = (e.clientY - b.top) * cv.height / b.height;
    const i = pts.findIndex(([px, py]) => Math.hypot(px - x, py - y) < 40);
    if (i >= 0) { sel = i; pts = drawOpsMap(cv, c, sel); render(); }
  });
  return choose(r, 'menu').then(act => ({ act, index: sel }));
}

// ---------- in-mission pause
export function pauseMenu() {
  const r = show(`<div class="menu"><div class="title small">PAUSED</div><div class="menu-buttons">
    <button class="primary" data-act="resume">Resume</button><button data-act="settings">Settings</button><button data-act="abort">Abandon operation</button></div></div>`, 'center dim');
  return choose(r, 'resume');
}

// ---------- settings
export function settingsScreen(s, apply) {
  const slider = (k, label) => `<label class="set"><span>${label}</span><input type="range" min="0" max="1" step="0.05" value="${s[k]}" data-k="${k}"><output>${Math.round(s[k] * 100)}%</output></label>`;
  const r = show(`<div class="menu settings"><div class="title small">SETTINGS</div>
    ${slider('master', 'Master volume')}${slider('sfx', 'Effects')}${slider('voice', 'Radio voices')}
    <label class="set"><span>Radio voices</span><input type="checkbox" data-k="voicesOn" ${s.voicesOn ? 'checked' : ''}><output></output></label>
    <label class="set"><span>Pixel size</span><select data-k="px">${[1, 1.5, 2, 3].map(v => `<option value="${v}" ${s.px === v ? 'selected' : ''}>${v}${v === 1.5 ? ' (default)' : ''}</option>`).join('')}</select><output></output></label>
    <label class="set"><span>Shadows</span><input type="checkbox" data-k="quality" ${s.quality ? 'checked' : ''}><output></output></label>
    <div class="menu-buttons"><button class="primary" data-act="back">Back</button></div></div>`, 'center dim');
  r.querySelectorAll('[data-k]').forEach(el => el.addEventListener('input', () => {
    const k = el.dataset.k;
    s[k] = el.type === 'checkbox' ? (k === 'quality' ? (el.checked ? 1 : 0) : el.checked) : el.tagName === 'SELECT' ? +el.value : +el.value;
    if (el.type === 'range') el.nextElementSibling.textContent = Math.round(s[k] * 100) + '%';
    apply(s);
  }));
  return choose(r, 'back');
}

// ---------- debrief
export function debrief(m, result, changes, c, roster) {
  const t = Math.round(result.time), rows = Object.entries(result.units).map(([id, u]) => {
    const ch = changes.filter(x => x.id === id).map(x => x.text).join(', ');
    return `<div class="roster-row ${u.lost ? 'off' : ''}"><b>${esc(UNITS[id].name)}</b><span>${u.lost ? '<span class="redc">LOST</span>' : '<span class="okc">OK</span>'}</span><span class="sub">${u.kills} kills${ch ? ' · ' + esc(ch) : ''}</span></div>`;
  }).join('');
  const back = changes.filter(x => !result.units[x.id]).map(x => `<div class="sub">${esc(UNITS[x.id].name)}: ${esc(x.text)}</div>`).join('');
  const r = show(`<div class="menu debrief"><div class="kicker">${esc(m.name.toUpperCase())} · DEBRIEF</div>
    <div class="title small ${result.win ? 'okc' : 'redc'}">${esc(result.win ? m.win[0] : m.lose[0])}</div>
    ${result.win ? '' : `<p class="lead">${esc(result.why || '')}</p>`}
    <div class="stats"><div><b>${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</b><span>time</span></div><div><b>${result.kills}</b><span>machines destroyed</span></div>
      ${m.objective.type === 'evac' ? `<div><b>${Math.floor(result.evac).toLocaleString('en-US')}</b><span>civilians out</span></div>` : ''}</div>
    <div class="roster">${rows}</div>${back}
    <div class="menu-buttons row-buttons">${result.win ? '' : '<button data-act="retry">Try again</button>'}<button class="primary" data-act="continue">Operations map</button></div></div>`, 'center dim');
  return choose(r, 'continue');
}

export function loadingScreen(text, p) {
  const r = root();
  if (!r.querySelector('.loading')) show(`<div class="menu loading"><div class="title">MERCURY 2</div><div class="sub" id="ld-text"></div><div class="bar wide"><i id="ld-bar"></i></div></div>`, 'center');
  $('ld-text').textContent = text; $('ld-bar').style.width = Math.round(p * 100) + '%';
}
