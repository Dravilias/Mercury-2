// Game data: player units, alien machines and support. Tuning lives here, not in the code that runs it.

// ---------- player units (id = model name, or 'squad' for the Marines)
// gun: weapon set (see units.js weapons). turret: how the turret is found on the model (engine/assets.js rigTurret).
export const UNITS = {
  squad: { name: 'Marines', crew: 'Sgt. Okafor', role: '1st Squad, Marines', type: 'soldier', hp: 100, size: 6, voice: 'squad',
    ack: ['Okafor here. On you.', 'First squad, ready.'] },
  hmmwv: { name: 'Humvee', role: 'Gun truck, .50 cal', type: 'vehicle', hp: 350, gun: 'm2', maxSpd: 20, accel: 9, turn: 1.4, armor: 0.8, turret: { node: 'M2Turret' },
    ack: ['Gun truck up.', 'Humvee, ready.'] },
  stryker: { name: 'Stryker', role: 'Mk 19 grenade launcher', type: 'vehicle', hp: 650, gun: 'mk19', maxSpd: 17, accel: 7, turn: 1.0, armor: 0.6,
    turret: { parts: /^(Turret|Object1(2[4-9]|3\d|49))_/, pivot: 'Object124' }, // the remote weapon station on the roof
    ack: ['Stryker, ready to roll.', 'Stryker up.'] },
  m1a2: { name: 'M1A2 Abrams', role: 'Main battle tank', type: 'vehicle', hp: 1200, gun: 'tank', maxSpd: 12, accel: 5, turn: 0.7, armor: 0.3, turret: { node: 'Turret' }, crush: true,
    ack: ['Abrams, ready. Gun is up.', 'Tank, standing by.'] },
  m2_bradley: { name: 'M2 Bradley', role: 'Bushmaster 25 mm', type: 'vehicle', hp: 800, gun: 'bradley', maxSpd: 14, accel: 6, turn: 0.9, armor: 0.5, turret: { mesh: /turret/i },
    ack: ['Bradley up.', 'Bradley, ready.'] },
  uh60m: { name: 'UH-60M Black Hawk', role: 'Transport, door guns', type: 'heli', hp: 380, gun: 'doorguns', cruise: 26, transport: true, armor: 0.9,
    ack: ['Black Hawk, on station.', 'Black Hawk, ready.'] },
  ah64d: { name: 'AH-64D Apache', role: 'Gun, Hellfires', type: 'heli', hp: 450, gun: 'apache', cruise: 30, armor: 0.9,
    ack: ['Apache, weapons hot.', 'Apache, on station.'] },
};
export const ROSTER_ORDER = ['squad', 'hmmwv', 'stryker', 'm1a2', 'm2_bradley', 'uh60m', 'ah64d'];
export const SPOKEN = { squad: '1st Squad', hmmwv: 'the Humvee', stryker: 'the Stryker', m1a2: 'the Abrams', m2_bradley: 'the Bradley', uh60m: 'the Black Hawk', ah64d: 'the Apache' };

// veterancy: kills needed for each star, and what a star does
export const VET = { thresholds: [6, 15, 30], damageTaken: 0.1, reload: 0.08 };

// ---------- alien machines
export const ALIENS = {
  trooper: { model: 'alien2_trooper', hp: 5, r: 0.7, speed: 3.7, range: 70, cap: 150, halo: 3.0, armor: 1, legAmp: 0.55 },
  leader: { model: 'alien2_leader', hp: 9, r: 0.7, speed: 3.7, range: 75, cap: 30, halo: 3.4, armor: 1, legAmp: 0.55 },
  walker: { model: 'alien2_walker', hp: 110, r: 2.8, speed: 2.1, range: 120, cap: 10, halo: 12, armor: 0.25, legAmp: 0.32 },
  drone: { model: 'alien2_drone', hp: 4, r: 1.3, speed: 8, range: 100, cap: 30, halo: 6, armor: 1, air: true },
  recon: { model: 'alien2_recon', hp: 3, r: 0.8, speed: 9, range: 0, cap: 20, halo: 4, armor: 1, air: true },
  pod: { model: 'alien2_pod', hp: 150, r: 2.4, speed: 0, range: 0, cap: 16, halo: 12, armor: 0.4 },
  spire: { model: 'alien2_spire', hp: 520, r: 3.4, speed: 0, range: 300, cap: 4, halo: 16, armor: 0.06 },
};

// ---------- support called on the cursor
export const SUPPORT = {
  c: { name: 'Naval guns', cd: 30, jet: false },
  z: { name: 'A-10 gun run', cd: 40, jet: true, model: 'a10_flying' },
  x: { name: 'Hornet bombs', cd: 55, jet: true, model: 'fa18ef_flying' },
  v: { name: 'F-16 cluster', cd: 70, jet: true, model: 'f16d_flying' },
};

export const MODELS_NEEDED = ['m1a2', 'm2_bradley', 'hmmwv', 'stryker', 'uh60m', 'ah64d', 'cvn69', 'ddg51', 'civ_ferry',
  'fa18c', 'e2d', 'f35c_parked', 'fa18ef_flying', 'a10_flying', 'f16d_flying',
  'alien2_trooper', 'alien2_leader', 'alien2_walker', 'alien2_drone', 'alien2_recon', 'alien2_pod', 'alien2_spire', 'alien2_mothership',
  'civ_sedan', 'civ_taxi', 'civ_suv', 'civ_pickup', 'civ_police', 'civ_box_truck', 'civ_ambulance', 'civ_city_bus'];
