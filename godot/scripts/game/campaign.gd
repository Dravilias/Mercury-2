## The campaign: the city's districts and who holds them, the company's roster between missions (who is still
## alive, kills, veterancy), replacements from the fleet, and the save file. Missions take their forces from here and
## hand back the result.
class_name Campaign
extends RefCounted

const SAVE := "user://campaign.json"

## the city. mission: what is fought there ("" = not built yet); next: what taking it opens up.
## x, y: where it sits on the campaign map (0..1, north up, the sea at the bottom)
const DISTRICTS := [
	{"id": "battery", "name": "The Battery", "mission": "battery", "x": 0.3, "y": 0.86, "next": ["fidi", "seaport", "red_hook"],
		"brief": "Manhattan has fallen. All we have is the fleet. Land in Battery Park, bring the armor in through the Whitehall ferry terminal, take Bowling Green."},
	{"id": "fidi", "name": "Financial District", "mission": "fidi", "x": 0.42, "y": 0.55, "next": ["civic", "jersey"],
		"brief": "A spire in Zuccotti Park keeps every jet off Lower Manhattan. Fight up Broadway between the towers and bring it down."},
	{"id": "seaport", "name": "South Street Seaport", "mission": "seaport", "x": 0.75, "y": 0.62, "next": ["civic"],
		"brief": "Civilians are holed up at the Fulton Market. Boats are coming to the pier. Clear the way and get them out."},
	{"id": "jersey", "name": "Exchange Place, Jersey City", "mission": "jersey", "x": 0.08, "y": 0.45, "next": [],
		"brief": "A spire on the Jersey City waterfront covers the Hudson. Come up from Liberty State Park and take it down, so the jets can cross the river."},
	{"id": "red_hook", "name": "Red Hook, Brooklyn", "mission": "red_hook", "x": 0.88, "y": 0.86, "next": [],
		"brief": "Civilians are trapped at the Red Hook community center. Clear the warehouses to the Atlantic Basin and get them onto the boats."},
	{"id": "civic", "name": "Civic Center", "mission": "civic", "x": 0.55, "y": 0.25, "next": ["mothership"],
		"brief": "A Black Hawk is going down over City Hall Park. Fight up Broadway, reach the crew, hold the park and get them out."},
	{"id": "mothership", "name": "The Mothership", "mission": "mothership", "x": 0.45, "y": 0.06, "next": [],
		"brief": "The mothership is coming down over Foley Square. Three pylons feed its shield. Bring them down, get troops under its tether and lase the core for the fleet. This ends here."},
]

## replacements the fleet sends after every mission
const REPLACE := {"soldier": 3, "vehicle": 1, "heli": 2}
const VET_STEP := 15                     # kills per veterancy star

var day := 1
var held := {}                           # district id -> true
var roster := {}                         # platoon id -> {alive, kills}
var history: Array = []                  # [day, text]

## tests keep their own save, so they never touch the player's campaign
static func path() -> String:
	return "user://campaign_test.json" if Game.args.has("test") else SAVE

static func fresh() -> Campaign:
	var c := Campaign.new()
	for d in Defs.PLATOONS: c.roster[d.id] = {"alive": int(d.count), "kills": 0}
	return c

static func load_or_new() -> Campaign:
	if not FileAccess.file_exists(path()): return null
	var f := FileAccess.open(path(), FileAccess.READ)
	var data = JSON.parse_string(f.get_as_text())
	if typeof(data) != TYPE_DICTIONARY: return null
	var c := Campaign.fresh()
	c.day = int(data.get("day", 1)); c.held = data.get("held", {}); c.history = data.get("log", [])
	var r: Dictionary = data.get("roster", {})
	for id in r: c.roster[id] = {"alive": int(r[id].alive), "kills": int(r[id].kills)}
	return c

func save() -> void:
	var f := FileAccess.open(path(), FileAccess.WRITE)
	f.store_string(JSON.stringify({"day": day, "held": held, "roster": roster, "log": history}, "\t"))

static func district(id: String) -> Dictionary:
	for d in DISTRICTS: if d.id == id: return d
	return {}

## which districts can be attacked now: the landing at first, then whatever the held districts open up
func available() -> Array:
	if held.is_empty(): return ["battery"]
	var out: Array = []
	for id in held:
		for n in district(id).get("next", []):      # (districts from older versions are skipped)
			if not held.has(n) and not out.has(n): out.append(n)
	return out

func vet(platoon_id: String) -> int:
	return mini(3, int(roster[platoon_id].kills) / VET_STEP)

## after a mission: survivors, kills, the district if won; then the fleet's replacements. Returns the debrief lines.
func record(district_id: String, won: bool, company: Company) -> Array:
	var lines: Array = []
	var lost_total := 0
	for p in company.platoons:
		var r: Dictionary = roster[p.id]
		var before: int = r.alive
		if p.status == "landed":
			var alive := 0; var k := 0
			for u in p.units:
				if u.alive: alive += 1          # the wounded are evacuated and live
				k += u.kills
			var vet_before := vet(p.id)
			r.alive = alive; r.kills = int(r.kills) + k
			if before - alive > 0 or k > 0:
				lines.append("%s: %d kills, %d lost" % [p.def.name, k, before - alive])
			if vet(p.id) > vet_before: lines.append("  %s is now a veteran platoon (%s)." % [p.def.name, "*".repeat(vet(p.id))])
			lost_total += before - alive
		elif p.status == "lost":
			r.alive = 0; lost_total += before
			lines.append("%s: lost in the air with everyone aboard." % p.def.name)
	# replacements: the fleet tops up what it can
	var sent := []
	for p in company.platoons:
		var r: Dictionary = roster[p.id]
		var kind: String = Defs.UNITS[p.def.unit].kind
		var add := mini(int(p.def.count) - int(r.alive), int(REPLACE[kind]))
		if add > 0: r.alive = int(r.alive) + add; sent.append("%d to %s" % [add, p.def.name])
	if sent.size(): lines.append("Replacements from the fleet: " + ", ".join(PackedStringArray(sent)) + ".")
	var name: String = district(district_id).name
	if won:
		held[district_id] = true
		history.append([day, "Took %s (%d lost)." % [name, lost_total]])
	else:
		history.append([day, "Failed at %s (%d lost)." % [name, lost_total]])
	day += 1
	save()
	return lines
