## Game data: unit types and the company's platoons. Tuning lives here, not in the code that runs it.
class_name Defs
extends RefCounted

## unit types. kind: soldier | vehicle | heli. speed in m/s, turn in rad/s.
## turret: how the turret is found on the model ({node} pivot baked in the file, {mesh} a named mesh,
## {parts, pivot} several meshes turning about one mesh's center). sight/leash are used by the combat AI.
const UNITS := {
	"marine": {"name": "Marine", "kind": "soldier", "hp": 100.0, "armor": 1.0, "gun": "rifle", "speed": 4.2, "radius": 0.5, "sight": 85.0, "leash": 14.0},
	"hmmwv": {"name": "Humvee", "kind": "vehicle", "hp": 350.0, "armor": 0.8, "speed": 20.0, "accel": 9.0, "turn": 1.4, "gun": "m2", "model": "md_hmmwv", "sight": 110.0, "leash": 40.0},
	"stryker": {"name": "Stryker", "kind": "vehicle", "hp": 650.0, "armor": 0.6, "speed": 17.0, "accel": 7.0, "turn": 1.0, "gun": "mk19",
		"model": "md_stryker", "sight": 120.0, "leash": 35.0},
	"m1a2": {"name": "M1A2 Abrams", "kind": "vehicle", "hp": 1200.0, "armor": 0.3, "speed": 12.0, "accel": 5.0, "turn": 0.7, "gun": "tank", "model": "md_m1a2", "turret": {"node": "Turret"}, "sight": 140.0, "leash": 35.0},
	"m2_bradley": {"name": "M2 Bradley", "kind": "vehicle", "hp": 800.0, "armor": 0.5, "speed": 14.0, "accel": 6.0, "turn": 0.9, "gun": "bradley", "model": "md_m2_bradley", "turret": {"node": "Turret"}, "sight": 130.0, "leash": 35.0},
	"uh60m": {"name": "UH-60M Black Hawk", "kind": "heli", "hp": 380.0, "armor": 0.9, "speed": 28.0, "cruise": 26.0, "gun": "doorguns", "model": "md_uh60m", "transport": true, "sight": 160.0, "leash": 50.0},
	"aav7": {"name": "AAV-7 Amtrac", "kind": "vehicle", "hp": 700.0, "armor": 0.55, "speed": 13.0, "accel": 5.5, "turn": 0.85, "gun": "mk19", "model": "md_aav7", "turret": {"node": "Turret"}, "sight": 120.0, "leash": 35.0},
	"civilian": {"name": "Civilian", "kind": "soldier", "hp": 60.0, "armor": 1.0, "gun": "none", "speed": 3.4, "radius": 0.5, "sight": 0.0, "leash": 0.0, "civ": true},
	"ah64d": {"name": "AH-64D Apache", "kind": "heli", "hp": 450.0, "armor": 0.6, "speed": 28.0, "cruise": 30.0, "gun": "apache", "model": "md_ah64d", "sight": 180.0, "leash": 60.0},
}

## the company. Platoons are what you command (1-8 select them); any single unit can be sent alone.
## formation: blob (infantry), wedge (armor), line (helicopters). A squad's last man is its medic.
const PLATOONS := [
	{"id": "sq1", "name": "1st Squad", "short": "1 SQD", "card": "1st Squad", "men": "Marines", "unit": "marine", "count": 9, "formation": "blob", "voice": "squad",
		"names": ["Sgt. Okafor", "Cpl. Vance", "LCpl. Ruiz", "PFC Hale", "PFC Brandt", "LCpl. Ito", "PFC Mercer", "PFC Dunn", "HM3 Price"],
		"ack": ["First squad, ready.", "Okafor here."], "move": ["First squad, moving.", "Copy, on our way."]},
	{"id": "sq2", "name": "2nd Squad", "short": "2 SQD", "card": "2nd Squad", "men": "Marines", "unit": "marine", "count": 9, "formation": "blob", "voice": "squad2",
		"names": ["Sgt. Adeyemi", "Cpl. Novak", "LCpl. Kim", "PFC Silva", "PFC Grant", "LCpl. Byrne", "PFC Osei", "PFC Lund", "HM3 Varga"],
		"ack": ["Second squad.", "Adeyemi, standing by."], "move": ["Second squad, moving.", "Moving out."]},
	{"id": "tanks", "name": "Tank Platoon", "short": "TANKS", "card": "Tanks", "men": "Abrams", "unit": "m1a2", "count": 4, "formation": "wedge", "voice": "m1a2",
		"ack": ["Red platoon, guns up.", "Tanks, standing by."], "move": ["Red platoon, moving.", "Copy, rolling."]},
	{"id": "mech", "name": "Bradley Section", "short": "BRADLEYS", "card": "Bradleys", "men": "IFVs", "unit": "m2_bradley", "count": 2, "formation": "wedge", "voice": "m2_bradley",
		"ack": ["Bradleys up.", "Mech section, ready."], "move": ["Bradleys moving.", "On the way."]},
	{"id": "strykers", "name": "Stryker Section", "short": "STRYKERS", "card": "Strykers", "men": "APCs", "unit": "stryker", "count": 2, "formation": "wedge", "voice": "stryker",
		"ack": ["Strykers ready.", "Stryker section up."], "move": ["Strykers rolling.", "Copy, moving."]},
	{"id": "scouts", "name": "Scout Section", "short": "SCOUTS", "card": "Scouts", "men": "Humvees", "unit": "hmmwv", "count": 2, "formation": "wedge", "voice": "hmmwv",
		"ack": ["Scouts up.", "Gun trucks ready."], "move": ["Scouts moving.", "On it."]},
	{"id": "amtracs", "name": "Amtrac Section", "short": "AMTRACS", "card": "Amtracs", "men": "AAV-7s", "unit": "aav7", "count": 2, "formation": "wedge", "voice": "stryker",
		"ack": ["Amtracs, feet dry.", "Amtracs ashore."], "move": ["Amtracs moving.", "Rolling."]},
	{"id": "apaches", "name": "Attack Helicopters", "short": "APACHES", "card": "Apaches", "men": "helos", "unit": "ah64d", "count": 2, "formation": "line", "voice": "ah64d",
		"ack": ["Apaches, weapons hot.", "Gunships on station."], "move": ["Apaches inbound.", "Copy, repositioning."]},
	{"id": "lift", "name": "Lift", "short": "BLACK HAWK", "card": "Black Hawk", "men": "helo", "unit": "uh60m", "count": 1, "formation": "line", "voice": "uh60m",
		"ack": ["Black Hawk, on station.", "Lift ready."], "move": ["Black Hawk, moving.", "Copy."]},
]

## Bravo Company: the allies next door, run by the computer. They fight beside you on the next street over; you
## don't command them (the battle is bigger than your company).
const ALLY_PLATOONS := [
	{"id": "b_sq1", "name": "Bravo 1st Squad", "short": "B 1", "card": "Bravo 1", "men": "Marines", "unit": "marine", "count": 9, "formation": "blob", "voice": "squad",
		"names": ["Sgt. Lowe", "Cpl. Dyer", "LCpl. Avila", "PFC Moss", "PFC Chen", "LCpl. Ward", "PFC Okoro", "PFC Pike", "HM3 Reyes"],
		"ack": ["Bravo one, on the ground.", "Bravo one, moving."], "move": ["Bravo one, moving."], "medic": true},
	{"id": "b_sq2", "name": "Bravo 2nd Squad", "short": "B 2", "card": "Bravo 2", "men": "Marines", "unit": "marine", "count": 9, "formation": "blob", "voice": "squad2",
		"names": ["Sgt. Ibarra", "Cpl. Holt", "LCpl. Nash", "PFC Frey", "PFC Duarte", "LCpl. Sato", "PFC Kane", "PFC Mills", "HM3 Ortiz"],
		"ack": ["Bravo two, on the ground.", "Bravo two, moving."], "move": ["Bravo two, moving."], "medic": true},
	{"id": "b_tanks", "name": "Bravo Tanks", "short": "B TANKS", "card": "Bravo Tanks", "men": "Abrams", "unit": "m1a2", "count": 2, "formation": "wedge", "voice": "m1a2",
		"ack": ["Bravo tanks, rolling."], "move": ["Bravo tanks, moving."]},
	{"id": "b_mech", "name": "Bravo Bradleys", "short": "B MECH", "card": "Bravo Bradleys", "men": "IFVs", "unit": "m2_bradley", "count": 2, "formation": "wedge", "voice": "m2_bradley",
		"ack": ["Bravo Bradleys up."], "move": ["Bravo Bradleys moving."]},
]

## a group of civilians being evacuated (EvacMission makes them as they leave their shelter)
const CIV_GROUP := {"id": "civ", "name": "Civilians", "short": "CIV", "card": "Civilians", "men": "people", "unit": "civilian", "count": 10,
	"formation": "blob", "ack": ["We're coming out!"], "move": ["Go, go!"]}

## where each platoon starts on a map (formation center and facing)
const STARTS := {
	"harbor": {
		"sq1": [-22.0, 84.0, PI / 2.0], "sq2": [22.0, 84.0, PI / 2.0], "tanks": [0.0, 96.0, PI / 2.0], "mech": [-34.0, 104.0, PI / 2.0],
		"strykers": [34.0, 104.0, PI / 2.0], "scouts": [0.0, 118.0, PI / 2.0], "apaches": [20.0, 122.0, PI / 2.0], "lift": [-20.0, 122.0, PI / 2.0], "amtracs": [-50.0, 110.0, PI / 2.0],
	},
}

## the alien machines. r: hit radius, range: how far they shoot, armor: share of small-arms damage that gets through,
## leg: leg swing when walking, halo: size of the red glow on the ground under them
const ALIENS := {
	"trooper": {"model": "alien2_trooper", "hp": 14.0, "r": 0.7, "speed": 3.7, "range": 70.0, "armor": 1.0, "leg": 0.55, "halo": 4.2},
	"leader": {"model": "alien2_leader", "hp": 24.0, "r": 0.7, "speed": 3.7, "range": 75.0, "armor": 1.0, "leg": 0.55, "halo": 4.6},
	"walker": {"model": "alien2_walker", "hp": 260.0, "r": 4.8, "speed": 2.8, "range": 120.0, "armor": 0.25, "leg": 0.32, "halo": 19.0, "scale": 1.8},
	"spire": {"model": "alien2_spire", "hp": 520.0, "r": 3.4, "speed": 0.0, "range": 300.0, "armor": 0.06, "halo": 16.0},
	"drone": {"model": "alien2_drone", "hp": 8.0, "r": 1.3, "speed": 8.0, "range": 100.0, "armor": 1.0, "air": true, "halo": 6.0},
	"recon": {"model": "alien2_recon", "hp": 3.0, "r": 0.8, "speed": 9.0, "range": 0.0, "armor": 1.0, "air": true, "halo": 4.0},
}

## soldiers: how hurt is "down" instead of dead, how long the wounded last, how long a revive takes
const WOUNDS := {"down_chance": 0.75, "bleed": 50.0, "revive_time": 5.0, "revive_hp": 35.0, "cover_block": 0.5, "dodge_react": 0.7}
