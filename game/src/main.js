// Mercury 2: boot and the flow between screens.
// main menu -> operations map -> (mission -> debrief -> operations map) ... ; Esc in a mission opens the pause menu.
import { $, sleep } from './util.js';
import { initRenderer, R, resize, setQuality } from './engine/render.js';
import { initInput, IN, clearInput } from './engine/input.js';
import { loadModels } from './engine/assets.js';
import { AUDIO, unlockAudio, applyVolumes, silenceVoices } from './engine/audio.js';
import { MODELS_NEEDED } from './game/defs.js';
import { MISSIONS } from './game/missions.js';
import { runMission, pauseMission, abortMission, missionDebug } from './game/mission.js';
import { newCampaign, loadCampaign, saveCampaign, rosterFor, applyResult, loadSettings, saveSettings } from './campaign.js';
import * as UI from './ui/screens.js';
import { W } from './state.js';

const settings = loadSettings();
function applySettings(s) {
  Object.assign(AUDIO.vol, { master: s.master, sfx: s.sfx, voice: s.voice }); AUDIO.voicesOn = s.voicesOn; applyVolumes();
  if (!s.voicesOn) silenceVoices();
  R.PX = s.px; if (R.quality !== s.quality) setQuality(s.quality); else resize();
  saveSettings(s);
}

let campaign = loadCampaign();
let modelsReady = null, waiting = false; // models load in the background from the start; the bar shows only while a mission waits
function ensureModels() {
  if (!modelsReady) modelsReady = loadModels(MODELS_NEEDED, p => { if (waiting) UI.loadingScreen('Loading models', p); });
  return modelsReady;
}

async function boot() {
  initRenderer($('c')); initInput($('c'));
  applySettings(settings);
  addEventListener('pointerdown', unlockAudio); addEventListener('keydown', unlockAudio); // sound may only start after the player acts
  // unit list: clicking a card takes control of that unit
  $('units').addEventListener('click', e => { const b = e.target.closest('[data-key]'); if (b) IN.presses.push(b.dataset.key); });
  window.M2 = { get W() { return W; }, debug: missionDebug, settings, get campaign() { return campaign; } };
  ensureModels().catch(err => fail(err));
  await menuLoop();
}
function fail(err) { console.error(err); UI.loadingScreen('Could not load: ' + err.message + '. Start the game with play.bat (it needs the local web server).', 0); }

async function menuLoop() {
  for (;;) {
    const act = await UI.mainMenu(!!campaign);
    if (act === 'settings') { await UI.settingsScreen(settings, applySettings); continue; }
    if (act === 'new') {
      if (campaign && (await UI.confirmBox('Start a new campaign? The current one will be replaced.', 'New campaign')) !== 'yes') continue;
      campaign = newCampaign(); saveCampaign(campaign);
    }
    await campaignLoop();
  }
}

async function campaignLoop() {
  let sel;
  for (;;) {
    const { act, index } = await UI.opsMap(campaign, sel); sel = index;
    if (act === 'menu') return;
    if (act === 'launch') {
      let retry = true;
      while (retry) {
        retry = false;
        const m = MISSIONS[index], result = await playMission(m);
        if (!result) break; // abandoned
        const changes = applyResult(campaign, m, result);
        const next = await UI.debrief(m, result, changes, campaign);
        if (next === 'retry') retry = true;
        else if (result.win) sel = Math.min(index + 1, MISSIONS.length - 1);
      }
    }
  }
}

async function playMission(m) {
  UI.loadingScreen('Loading models', 0); waiting = true;
  try { await ensureModels(); } catch (e) { fail(e); return null; } finally { waiting = false; }
  UI.loadingScreen(`Operation ${m.name}: building the map`, 0.9); await sleep(30);
  IN.enabled = true; clearInput();
  const hooks = {
    onStart: () => { UI.hideScreen(); $('bars').classList.remove('off'); $('caption').classList.remove('off'); $('cap-title').textContent = m.name.toUpperCase(); $('cap-sub').textContent = `Carrier Strike Group Mercury 2 · ${m.time}`; },
    onIntroEnd: () => { $('bars').classList.add('off'); $('caption').classList.add('off'); $('hud').hidden = false; },
    onPause: () => pauseFlow(),
  };
  const result = await runMission(m, rosterFor(campaign), hooks);
  IN.enabled = false; $('hud').hidden = true; $('bars').classList.add('off'); $('caption').classList.add('off'); $('mode').textContent = '';
  return result;
}

let pausing = false;
async function pauseFlow() {
  if (pausing) return; pausing = true;
  pauseMission(true); IN.enabled = false; if ('speechSynthesis' in window) speechSynthesis.pause();
  for (;;) {
    const act = await UI.pauseMenu();
    if (act === 'settings') { await UI.settingsScreen(settings, applySettings); continue; }
    if (act === 'abort') { if ((await UI.confirmBox('Abandon this operation? Nothing is saved from it.', 'Abandon')) !== 'yes') continue; UI.hideScreen(); pausing = false; if ('speechSynthesis' in window) speechSynthesis.resume(); abortMission(); return; }
    break;
  }
  UI.hideScreen(); if ('speechSynthesis' in window) speechSynthesis.resume();
  IN.enabled = true; pauseMission(false); pausing = false;
}

boot();
