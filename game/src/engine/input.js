// Keyboard and mouse. Held state is read every frame; presses are queued so a quick tap is never missed.
export const IN = { keys: {}, presses: [], mouseX: 0, mouseY: 0, lmb: false, rmb: false, mmb: false, wheel: 0, dragX: 0, dragY: 0, rmbClick: false, any: false, enabled: false };

export function initInput(canvas) {
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (!IN.enabled) return;
    if ([' ', 'tab', 'w', 'a', 's', 'd', 'q', 'e'].includes(k)) e.preventDefault();
    if (!e.repeat) IN.presses.push(k);
    IN.keys[k] = true; IN.any = true;
  });
  addEventListener('keyup', e => { IN.keys[e.key.toLowerCase()] = false; });
  addEventListener('blur', () => { IN.keys = {}; IN.lmb = IN.rmb = IN.mmb = false; });
  canvas.addEventListener('mousemove', e => {
    if (IN.mmb) { IN.dragX += e.movementX; IN.dragY += e.movementY; }
    IN.mouseX = e.clientX / innerWidth * 2 - 1; IN.mouseY = -(e.clientY / innerHeight) * 2 + 1;
  });
  canvas.addEventListener('mousedown', e => {
    IN.any = true;
    if (e.button === 0) IN.lmb = true;
    if (e.button === 1) { IN.mmb = true; e.preventDefault(); }
    if (e.button === 2) { IN.rmb = true; IN.rmbClick = true; }
  });
  addEventListener('mouseup', e => { if (e.button === 0) IN.lmb = false; if (e.button === 1) IN.mmb = false; if (e.button === 2) IN.rmb = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { IN.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
}

// call once per frame after handling input
export function endFrame() { IN.presses.length = 0; IN.wheel = 0; IN.dragX = IN.dragY = 0; IN.rmbClick = false; IN.any = false; }
export function clearInput() { IN.keys = {}; IN.lmb = IN.rmb = IN.mmb = false; endFrame(); }
