// The campaign's operations. Each mission is data: map, light, objective, alien spires, wave pressure, briefing.
// objective.type: 'evac'    get `goal` civilians out (rate per second while the perimeter stands)
//                 'destroy' destroy every alien spire
export const MISSIONS = [
  {
    id: 'harbor', name: 'Gray Harbor', map: 'harbor', tod: 'day', time: '0612 local',
    objective: { type: 'evac', goal: 9000, rate: 22 },
    spires: [[110, -125]], waves: { scale: 1.0, first: 5 },
    briefing: ['Something came down over the coast overnight. Machines, not a horde: squads with leaders, walkers, drones.',
      'The ferries are taking civilians off the Gray Harbor terminal. Hold the landing zone until they are out.',
      'An anti-air spire landed north of the harbor and keeps our jets away. The destroyer\'s guns can reach it.'],
    intro: 'Mercury Actual to all units. Hold the harbor and get those civilians out.',
    hint: ['The spire up north blocks our jets. Naval guns (C) reach it, or send the Apache in low.', 'That spire up north is keeping our jets out. Take it down.'],
    win: ['HARBOR EVACUATED', 'Last ferry is clear. All units, well done.'],
    lose: ['THE HARBOR HAS FALLEN', 'All units, fall back to the water. We have lost the harbor.'],
  },
  {
    id: 'raid', name: 'Northside Raid', map: 'harbor', tod: 'day', time: '1430 local',
    objective: { type: 'destroy' },
    spires: [[110, -125], [-110, -125], [0, -35]], waves: { scale: 0.75, first: 10 },
    briefing: ['Three spires now cover the north side. While they stand, nothing with wings comes in.',
      'Push out from the terminal and destroy all three. The landing zone still has to hold behind you.',
      'Each spire is guarded by a squad. Walkers will come down once they know what we are doing.'],
    intro: 'All units, the spires are your targets. Clear the sky for the fleet.',
    hint: ['Three spires to destroy. The Abrams, Hellfires and naval guns hit hardest.', 'Spires are priority targets. Abrams and Apache, lead the way.'],
    win: ['SKY CLEARED', 'All spires down. The air wing is cleared to operate.'],
    lose: ['RAID FAILED', 'We cannot hold. Pull back to the terminal.'],
  },
  {
    id: 'ferry', name: 'Last Ferry', map: 'harbor', tod: 'dusk', time: '1850 local',
    objective: { type: 'evac', goal: 11000, rate: 24 },
    spires: [[-110, -125]], waves: { scale: 1.25, first: 4 },
    briefing: ['The mothership is moving its main force to the coast. This is the last run of the ferries.',
      'More civilians than before, more machines than before, and the light is going.',
      'A new spire is up on the west side. Hold until the last ferry is gone.'],
    intro: 'This is the last run. Everything they have is coming. Hold until the last ferry is clear.',
    hint: ['A new spire on the west side blocks the jets again.', 'New spire, west side. Take it down if you can.'],
    win: ['LAST FERRY CLEAR', 'That is everyone. Mercury, get your people out. Well done.'],
    lose: ['THE COAST HAS FALLEN', 'All units, get to the water. We are out of time.'],
  },
];
export const missionById = id => MISSIONS.find(m => m.id === id);
