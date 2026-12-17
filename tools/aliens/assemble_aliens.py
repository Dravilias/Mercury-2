# One-time generator: built game/js/aliens.js from game/js/main.js + tools/aliens/enemy_system.js.
# game/js/aliens.js is now the file to edit; re-running this would overwrite changes made there.
# Run: python tools/aliens/assemble_aliens.py "<project dir>"
import sys, re
root = sys.argv[1]
src = open(root + '/game/js/main.js', encoding='utf-8').read()
enemy = open(root + '/tools/aliens/enemy_system.js', encoding='utf-8').read()

def rep(a, b, count=1):
    global src
    if a not in src:
        raise SystemExit('MISSING: ' + a[:90])
    src = src.replace(a, b, count)

def rep_between(start, end, new):
    global src
    i = src.index(start); j = src.index(end, i)
    src = src[:i] + new + src[j:]

rep("// Mercury 2 - Lower Manhattan prototype.", "// Mercury 2 - alien invasion demo, Lower Manhattan.")
# ---- dusk lighting
rep("renderer.toneMappingExposure = 0.95;", "renderer.toneMappingExposure = 1.1;")
rep("const SKY = sc('#aebfc8');\nscene.background = new THREE.Color('#aebfc8'); // clear color is not encoded, so keep it in sRGB\nscene.fog = new THREE.Fog(SKY, 500, 2600);",
    "const SKY = sc('#4a3d36');\nscene.background = new THREE.Color('#4a3d36'); // clear color is not encoded, so keep it in sRGB\nscene.fog = new THREE.Fog(SKY, 260, 1500);")
rep("scene.add(new THREE.HemisphereLight(0xdfe9f0, 0x5a5446, 0.5));\nconst sun = new THREE.DirectionalLight(0xfff0dc, 1.35);",
    "scene.add(new THREE.HemisphereLight(0x8d97a6, 0x2c2622, 0.55));\nconst sun = new THREE.DirectionalLight(0xffab70, 1.7);")
rep("const SUNDIR = new V3(-0.42, 0.78, 0.46).normalize();", "const SUNDIR = new V3(-0.66, 0.34, 0.67).normalize(); // low evening sun")
rep("top = sc('#cfe0ea'), hor = sc('#b4c3c9'), bot = sc('#4a4640')", "top = sc('#56607a'), hor = sc('#a3735a'), bot = sc('#2a2420')")
rep("sunDisc.position.set(-42, 78, 46)", "sunDisc.position.set(-66, 34, 67)")
# a sky dome that follows the camera and is fully fogged, so the horizon always matches the fog color
rep("const camera = new THREE.PerspectiveCamera(40, 1, 1, 6000);", "const camera = new THREE.PerspectiveCamera(40, 1, 1, 6000);\nconst skyDome = new THREE.Mesh(new THREE.SphereGeometry(3000, 24, 12), new THREE.MeshBasicMaterial({ color: SKY, side: THREE.BackSide }));\nscene.add(skyDome);")
rep("  camera.lookAt(camTarget);", "  camera.lookAt(camTarget);\n  skyDome.position.copy(camera.position);")
# ---- assets
rep("'fa18ef', 'fa18c', 'f16d', 'a10', 'zombie_walk'];", "'fa18ef', 'fa18c', 'f16d', 'a10', 'alien_trooper', 'alien_leader', 'alien_walker', 'alien_drone', 'alien_pod'];")
rep("setLoad(0.95, 'Plotting horde routes');", "setLoad(0.95, 'Plotting enemy approach routes');")
rep("const FOB = new V3(-670, 0, 430), FOB_R = 44; // open lawn in Battery Park", "const FOB = new V3(-670, 0, 430), FOB_R = 44; // open lawn in Battery Park")
rep("evac: 0, evacGoal: 15000,", "evac: 0, evacGoal: 10000,")
# ---- three approach lanes (north, northeast, east of the Battery) so squads attack from different sides
rep("  // spawn cells: reachable street cells 450-800 m of walking from the Battery",
"""  // approach lanes: flow fields toward three points outside the wall, so squads come from different sides
  G.lanes = [[0, -95], [75, -70], [105, -10]].map(([ox, oz]) => {
    const f = new Int32Array(NCELL).fill(-1), qq = new Int32Array(NCELL); let h = 0, t = 0;
    let [px, pz] = freeSpot(FOB.x + ox, FOB.z + oz);
    for (let k = 0; k < NCELL; k++) { if (!G.land[k] || G.block[k]) continue; const [x, z] = cellPos(k); if (Math.hypot(x - px, z - pz) < 12) { f[k] = 0; qq[t++] = k; } }
    while (h < t) { const k = qq[h++], d = f[k] + 1, i = k % G.W;
      for (let n = 0; n < 8; n++) { const kk = k + nb[n]; if (kk < 0 || kk >= NCELL) continue; if (Math.abs(kk % G.W - i) > 1) continue;
        if (f[kk] !== -1 || !G.land[kk] || G.block[kk]) continue; if (n >= 4 && (G.block[k + nb[n & 1 ? 1 : 0]] || G.block[k + (n < 6 ? G.W : -G.W)])) continue; f[kk] = d; qq[t++] = kk; } }
    return f;
  });
  // spawn cells: reachable street cells 450-800 m of walking from the Battery""")
# ---- minimap
rep("""  mctx.fillStyle = '#e05a48';
  for (let i = 0; i < Z.n; i++) { const p = P(Z.x[i], Z.z[i]); mctx.fillRect(p[0], p[1], 1.5, 1.5); }""",
"""  for (const e of enemies) { if (!e.alive) continue; const p = P(e.pos.x, e.pos.z); const s = e.type === 'walker' ? 4 : e.type === 'pod' ? 5 : 2.5;
    mctx.fillStyle = e.type === 'pod' ? '#ff9a6a' : '#e0402c'; mctx.fillRect(p[0] - s / 2, p[1] - s / 2, s, s); }
  const m0 = P(MS.pos.x - 575, MS.pos.z - 330), m1 = P(MS.pos.x + 575, MS.pos.z + 330); mctx.strokeStyle = 'rgba(224,64,44,.6)'; mctx.setLineDash([3, 3]); mctx.strokeRect(m0[0], m0[1], m1[0] - m0[0], m1[1] - m0[1]); mctx.setLineDash([]);""")
# ---- effects
rep("new THREE.MeshStandardMaterial({ color: sc('#7a7670'), transparent: true, opacity: 0.5, depthWrite: false, roughness: 1 }), 500);",
    "new THREE.MeshStandardMaterial({ color: sc('#4a4542'), transparent: true, opacity: 0.55, depthWrite: false, roughness: 1 }), 900);")
rep("function puff(x, y, z, s, life = 3) { if (FX.S.length < 500)", "function puff(x, y, z, s, life = 3) { if (FX.S.length < 900)")
rep("function explosion(x, z, r, dmgUnits = true, y = 0.5) {", "function explosion(x, z, r, dmgUnits = true, y = 0.5, edmg = r * 12) {")
rep("  killZombiesIn(x, z, r);\n", "  damageEnemiesIn(x, z, r, edmg, y);\n")
# ---- replace the zombie section with the alien forces
rep_between("// ------------------------------------------------------------------ zombies (struct of arrays + flipbook instancing)",
            "// ------------------------------------------------------------------ combat",
            "const NB8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];\n" + enemy + "\n")
# ---- hitscan against aliens
rep_between("  let hit = -1; const w = opt.width || 0.45;", "  tracer(from, end, opt.color || '#ffe9a0', opt.tl || 0.06);",
"""  let hit = null; const w = opt.width || 0.45;
  for (const e of enemies) {
    if (!e.alive || e.falling) continue;
    const px = e.pos.x - from.x, pz = e.pos.z - from.z, t = px * dx + pz * dz;
    if (t < 0.5 || t > best) continue;
    if (Math.abs(px * dz - pz * dx) < w + ETYPES[e.type].r * 0.6) { best = t; hit = e; }
  }
  const hy = hit ? (hit.type === 'drone' ? hit.alt : hit.type === 'walker' ? 4 : hit.type === 'pod' ? 2.5 : 1.3) : 0.2;
  const end = new V3(from.x + dx * best, hit ? hy : (opt.air ? 0.2 : Math.max(0.2, from.y - best * 0.01)), from.z + dz * best);
""")
rep("""  if (opt.splash) explosion(end.x, end.z, opt.splash, opt.splashUnits !== false, end.y);
  else if (hit >= 0) { Z.hp[hit] -= opt.dmg || 1; particle(Z.x[hit], 1.2, Z.z[hit], rnd(-1, 1), 1, rnd(-1, 1), 0.25, '#7a1f1f', 0.15); if (Z.hp[hit] <= 0) killZombie(hit); }""",
"""  if (opt.splash) explosion(end.x, end.z, opt.splash, opt.splashUnits !== false, end.y, opt.edmg);
  else if (hit) { particle(end.x, end.y, end.z, rnd(-2, 2), rnd(1, 3), rnd(-2, 2), 0.25, '#ffd9a0', 0.12); damageEnemy(hit, opt.dmg || 1, false); }""")
# heavier warheads do more damage to aliens than their blast radius alone suggests
rep("hitscan(m, tgt, { range: 400, spread: 0.003, splash: 7,", "hitscan(m, tgt, { range: 400, spread: 0.003, splash: 7, edmg: 95,")
rep("Object.assign({}, air, { range: 500, spread: 0.002, splash: 9,", "Object.assign({}, air, { range: 500, spread: 0.002, splash: 9, edmg: 130,")
# ---- units
rep("  for (let i = 0; i < Z.n; i++) if (Z.grab[i] === u) Z.grab[i] = null;\n", "")
rep("killZombiesIn(x, z, 2.6);", "damageEnemiesIn(x, z, 3, 32);")
rep("setTimeout(() => { explosion(tx, tz, 16); setTimeout(() => explosion(tx + dir.x * 14, tz + dir.z * 14, 16), 250); }, 900);",
    "setTimeout(() => { explosion(tx, tz, 16, true, 0.5, 220); setTimeout(() => explosion(tx + dir.x * 14, tz + dir.z * 14, 16, true, 0.5, 220), 250); }, 900);")
rep("setTimeout(() => explosion(x, z, 7), 2200);", "setTimeout(() => explosion(x, z, 7, true, 0.5, 95), 2200);")
rep("setTimeout(() => explosion(tx + rnd(-28, 28), tz + rnd(-28, 28), 5.5), 700 + n * 70);", "setTimeout(() => explosion(tx + rnd(-28, 28), tz + rnd(-28, 28), 5.5, true, 0.5, 60), 700 + n * 70);")
rep("function autoTarget(u, range) { const i = nearestZombie(u.pos.x, u.pos.z, range, !u.air); return i >= 0 ? [Z.x[i], Z.z[i]] : null; }",
    "function autoTarget(u, range) { const e = nearestEnemy(u.pos.x, u.pos.z, range, !u.air); return e ? [e.pos.x, e.pos.z] : null; }")
rep("  if (Math.abs(u.spd) > 2) for (let i = Z.n - 1; i >= 0; i--) if (Math.hypot(Z.x[i] - u.pos.x, Z.z[i] - u.pos.z) < u.radius) killZombie(i);",
    "  if (Math.abs(u.spd) > 3) for (const e of enemies) if (e.alive && (e.type === 'trooper' || e.type === 'leader') && Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z) < u.radius + 0.5) damageEnemy(e, u.model === 'm1a2' ? 99 : 6, true);")
rep("u.alt += climb * 7 * dt; u.alt -= u.cling * 0.5 * dt; damage(u, u.cling * 4 * dt);", "u.alt += climb * 7 * dt;")
rep("  if (u.alt > 7 && u.cling) { for (let i = Z.n - 1; i >= 0; i--) if (Z.grab[i] === u) { Z.grab[i] = null; killZombie(i); } u.cling = 0; }\n", "")
# ---- HUD text
rep("Drive over zombies to crush them.", "The Abrams crushes troopers it drives over.")
rep("<kbd>RMB</kbd> rockets/missiles. Below 3.5 m the horde grabs the skids.", "<kbd>RMB</kbd> rockets/missiles. Alien drones hunt helicopters; stay low behind buildings.")
rep("""<div>Altitude ${u.alt.toFixed(0)} m${u.alt < 3.5 ? ' · <span class="redc">GRAB RANGE</span>' : ''}</div><div>${u.cling ? '<span class="redc">' + u.cling + ' on the skids</span>' : 'Skids clear'}${u.carrying ? ' · squad aboard' : ''}</div>""",
    """<div>Altitude ${u.alt.toFixed(0)} m${u.carrying ? ' · squad aboard' : ''}</div>""")
rep("$('horde').textContent = Z.n;", "$('horde').textContent = enemies.filter(e => e.type !== 'pod').length;")
rep("""  $('ovtitle').textContent = win ? 'LOWER MANHATTAN EVACUATED' : 'THE BATTERY HAS FALLEN';
  $('ovtext').textContent = win ? `15,000 civilians got out through the Battery. ${S.kills.toLocaleString('en-US')} infected killed in ${Math.floor(S.time / 60)} minutes.` : `The horde broke through with ${Math.floor(S.evac).toLocaleString('en-US')} civilians evacuated. ${S.kills.toLocaleString('en-US')} infected killed.`;""",
"""  $('ovtitle').textContent = win ? 'LOWER MANHATTAN EVACUATED' : 'THE BATTERY HAS FALLEN';
  $('ovtext').textContent = win ? `10,000 civilians got out through the Battery. ${S.kills.toLocaleString('en-US')} alien machines destroyed in ${Math.floor(S.time / 60)} minutes.` : `They broke through with ${Math.floor(S.evac).toLocaleString('en-US')} civilians evacuated. ${S.kills.toLocaleString('en-US')} alien machines destroyed.`;""")
# ---- main loop
rep("    S.spawnRate = 2.5 + S.time / 25;\n", "")
rep("    updateZombies(dt); updateUnits(dt); updateFlights(dt);", "    updateEnemies(dt); updateUnits(dt); updateFlights(dt); updateWorldFX(dt); reinforce(dt); callouts();")
rep("    else { let inside = 0; for (let i = 0; i < Z.n; i++) if (Math.hypot(Z.x[i] - FOB.x, Z.z[i] - FOB.z) < FOB_R) inside++; if (inside > 25) endGame(false); }",
    "    else { let inside = 0; for (const e of enemies) if (e.alive && e.type !== 'drone' && e.type !== 'pod' && Math.hypot(e.pos.x - FOB.x, e.pos.z - FOB.z) < FOB_R) inside++; S.insideT = inside >= 5 ? S.insideT + dt : 0; if (S.insideT > 8) endGame(false); }\n    S.wall = Math.max(0, S.wall);")
rep("  drawZombies();", "  drawEnemies();")
# reinforcements and radio callouts
rep("// ------------------------------------------------------------------ main loop",
"""function reinforce(dt) {
  S.reinforceT -= dt; if (S.reinforceT > 0) return; S.reinforceT = 75;
  let n = 0;
  for (const s of S.squad) if (!s.alive) { const [x, z] = freeSpot(FOB.x - 18 + rnd(-4, 4), FOB.z - 20 + rnd(-4, 4)); s.alive = true; s.hp = s.max; s.pos.set(x, 0, z); s.guard = s.pos.clone(); s.rec.wrap.rotation.z = 0; s.rec.wrap.position.y = 0; s.rec.wrap.visible = true; n++; }
  if (n) toast(`${n} Marine${n > 1 ? 's' : ''} reinforced at the Battery.`);
}
function callouts() {
  if (!S.flags.w50 && S.wall < 0.5) { S.flags.w50 = true; toast('Wall at half strength. Push them back from the perimeter.'); }
  if (!S.flags.w20 && S.wall < 0.2) { S.flags.w20 = true; toast('The wall is about to fail.'); }
  if (!S.flags.w0 && S.wall <= 0) { S.flags.w0 = true; toast('The wall is down. Keep them out of the Battery.'); }
}

// ------------------------------------------------------------------ main loop""")
# ---- boot
rep("  initFX(); initZombies(); spawnUnits();\n  for (let i = 0; i < 220; i++) { const k = S.near[(Math.random() * S.near.length) | 0]; spawnZombie(G.X0 + (k % G.W + rnd(0, 1)) * G.CS, G.Z0 + (((k / G.W) | 0) + rnd(0, 1)) * G.CS); }",
    "  initFX(); initEnemies(); spawnUnits(); buildMothership();")
rep("  toast('Hold the Battery. Civilians are boarding ferries behind the wall.');", "  toast('Something is over the city. Hold the Battery while the ferries get civilians out.');")
rep("window.M2 = { S, Z, units,", "window.M2 = { S, enemies, squads, bolts, units,")
rep(" zFrames, MODELS,", " MODELS, MS, launchWave, spawnEnemy,")
# test capture: copy the drawing buffer right after rendering (toDataURL on the WebGL canvas can return a stale frame when the page is hidden)
rep("shot: name => { step(0.001); const url = canvas.toDataURL('image/jpeg', 0.85);", "shot: name => { step(0.001); const cc = document.createElement('canvas'); cc.width = canvas.width; cc.height = canvas.height; cc.getContext('2d').drawImage(canvas, 0, 0); const url = cc.toDataURL('image/jpeg', 0.85);")
if 'Z.' in src or 'Zombie' in src or 'zombie' in src:
    for i, line in enumerate(src.split('\n')):
        if re.search(r'\bZ\.|[Zz]ombie', line): print('LEFTOVER', i + 1, line.strip()[:120])
open(root + '/game/js/aliens.js', 'w', encoding='utf-8').write(src)
print('written', len(src))
