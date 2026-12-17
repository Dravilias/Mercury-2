// Campaign state, saved in the browser: which operations are done, and the roster that carries over between them.
// A unit lost in a mission sits out the next one (replaced or repaired) and comes back without its veterancy.
// Survivors keep their kills; kills earn veterancy stars (game/defs.js VET).
import { ROSTER_ORDER } from './game/defs.js';
import { MISSIONS } from './game/missions.js';
import { vetLevel } from './game/combat.js';

const KEY = 'mercury2.campaign.v1', SKEY = 'mercury2.settings.v1';

export function newCampaign() {
  return { stage: 0, done: {}, roster: ROSTER_ORDER.map(id => ({ id, kills: 0, repair: 0, missions: 0 })), history: [] };
}
export function loadCampaign() {
  try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && Array.isArray(c.roster)) return c; } catch (e) { /* no save or unreadable */ }
  return null;
}
export function saveCampaign(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* storage blocked: the campaign lasts this session */ } }
export function clearCampaign() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }

export const rosterFor = c => c.roster.map(r => ({ id: r.id, vet: vetLevel(r.kills), available: r.repair <= 0, kills: r.kills }));
export const missionUnlocked = (c, i) => i <= c.stage;

// result: { win, units: { [id]: { lost, kills } }, kills, time, evac }
export function applyResult(c, mission, result) {
  const changes = [];
  for (const r of c.roster) {
    const u = result.units[r.id];
    if (!u) { if (r.repair > 0) { r.repair--; if (r.repair === 0) changes.push({ id: r.id, text: 'back in service' }); } continue; }
    r.missions++;
    if (u.lost) { r.repair = 1; r.kills = 0; changes.push({ id: r.id, text: 'lost: sits out the next operation, veterancy reset' }); }
    else { const before = vetLevel(r.kills); r.kills += u.kills; const after = vetLevel(r.kills); if (after > before) changes.push({ id: r.id, text: `promoted to ${'★'.repeat(after)}` }); }
  }
  const idx = MISSIONS.indexOf(mission);
  if (result.win) { c.done[mission.id] = true; c.stage = Math.max(c.stage, idx + 1); }
  c.history.push({ id: mission.id, win: result.win, kills: result.kills, time: Math.round(result.time), at: Date.now() });
  saveCampaign(c);
  return changes;
}

// ---------- settings
export const SETTINGS_DEFAULT = { master: 0.8, sfx: 0.8, voice: 0.9, voicesOn: true, px: 1.5, quality: 1 };
export function loadSettings() { try { return Object.assign({}, SETTINGS_DEFAULT, JSON.parse(localStorage.getItem(SKEY)) || {}); } catch (e) { return Object.assign({}, SETTINGS_DEFAULT); } }
export function saveSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }
