## Maps as data, and the code that builds one. Meters; +X east, +Z south (toward the sea), +Y up.
## A map: streets with blocks of houses between them, a shoreline, a landing zone with a perimeter, helipads,
## where the fleet anchors and where enemy squads head for. Missions add spires, waves and objectives.
class_name Maps
extends RefCounted

const CIVS := ["civ_sedan", "civ_taxi", "civ_suv", "civ_pickup", "civ_police", "civ_box_truck", "civ_ambulance", "civ_city_bus"]

## Lower Manhattan from OpenStreetMap: the southern tip. Battery Park, the Whitehall ferry terminal, Bowling Green,
## the first blocks of the Financial District; the fleet lies in the Upper Bay to the south.
const BATTERY := {
	"name": "The Battery", "osm": "res://maps/lower_manhattan.json", "seed": 11,
	"style": "nyc",                                       # building kit (world/kit_buildings.gd)
	"light": "morning",
	"region": [-780.0, 200.0, -40.0, 880.0],            # x0, z0, x1, z1: where units can go
	"fob": {"x": -450.0, "z": 540.0, "r": 60.0},          # the beachhead: Battery Park
	"beach": [-620.0, 600.0], "ferry_slip": [-365.0, 860.0],   # where the amtracs and the ferry come ashore (kept clear of railings and props)
	"fleet": {"carrier": [60.0, 1250.0, 0.25], "ddg": [-200.0, 1020.0, 0.35], "ferry": [-365.0, 868.0, PI / 2.0], "lhd": [-860.0, 830.0, 0.9]},
}

## Lower Manhattan, the Financial District: from Bowling Green up Broadway and Trinity Place to Zuccotti Park,
## between the towers (One Liberty Plaza, 28 Liberty). The spire stands in Zuccotti Park.
const FIDI := {
	"name": "Financial District", "osm": "res://maps/lower_manhattan.json", "seed": 12,
	"style": "nyc",                                       # building kit (world/kit_buildings.gd)
	"light": "golden",
	"region": [-520.0, -320.0, 140.0, 430.0],
	"fob": {"x": -400.0, "z": 360.0, "r": 40.0},
	"fleet": {"carrier": [60.0, 1250.0, 0.25], "ddg": [-200.0, 1020.0, 0.35], "ferry": [-365.0, 868.0, PI / 2.0]},
	"spire_mission": {
		"spire": [-188.0, -136.0], "face": PI / 2.0, "cam": [-360.0, 260.0],
		"start": {"sq1": [-430.0, 360.0], "sq2": [-380.0, 380.0], "tanks": [-400.0, 405.0], "mech": [-455.0, 400.0], "strykers": [-345.0, 400.0],
			"scouts": [-420.0, 415.0], "lift": [-470.0, 390.0], "apaches": [-400.0, 415.0]},
		"posts": [[-330.0, 200.0], [-280.0, 100.0], [-250.0, 0.0], [-150.0, -50.0], [-300.0, -60.0], [-100.0, -180.0], [-260.0, -230.0], [-200.0, 60.0]],
		"walkers": [[-240.0, -40.0], [-120.0, -120.0]],
		"waves": [-450.0, 100.0, -300.0],
		"bravo": {"start": [-470.0, 300.0], "street": "West Street", "route": [[-470.0, 150.0], [-460.0, 0.0], [-440.0, -150.0], [-400.0, -240.0]]},
	},
}

## Lower Manhattan, South Street Seaport: Fulton Street, the old market, Piers 16 and 17 on the East River under the
## FDR Drive. Civilians are holed up at the Fulton Market; boats take them off at the pier.
const SEAPORT := {
	"name": "South Street Seaport", "osm": "res://maps/lower_manhattan.json", "seed": 13,
	"style": "nyc",                                       # building kit (world/kit_buildings.gd)
	"light": "dusk",
	"region": [150.0, -220.0, 780.0, 430.0],
	"fob": {"x": 545.0, "z": 95.0, "r": 40.0},
	"fleet": {"carrier": [900.0, 1500.0, 0.6], "ddg": [760.0, 760.0, 0.6], "ferry": [-365.0, 868.0, PI / 2.0]},
	"evac_mission": {
		"shelter": [545.0, 95.0], "shelter_name": "the Fulton Market", "dock": [560.0, 300.0], "boat": [597.0, 372.0, PI / 2.0],
		"face": -0.6, "cam": [420.0, 150.0], "total": 120, "need": 80, "boat_cap": 40, "boat_every": 75.0,
		"start": {"sq1": [230.0, 60.0], "sq2": [250.0, 100.0], "tanks": [220.0, 140.0], "mech": [200.0, 100.0], "strykers": [240.0, 20.0],
			"scouts": [200.0, 160.0], "lift": [190.0, 60.0], "apaches": [200.0, 120.0]},
		"posts": [[470.0, 120.0], [600.0, 160.0], [560.0, 40.0], [430.0, 0.0], [640.0, -20.0], [520.0, 230.0]],
		"walkers": [[620.0, 100.0]],
		"waves": [300.0, 700.0, -200.0],
		"bravo": {"start": [300.0, 250.0], "street": "Water Street", "route": [[380.0, 180.0], [480.0, 120.0], [560.0, 60.0]]},
	},
}

## Jersey City (OSM, its own data set): Exchange Place and Paulus Hook on the Hudson, across from Lower Manhattan.
## A spire on the J. Owen Grundy Park pier covers the river; the company comes up from Liberty State Park.
const JERSEY := {
	"name": "Exchange Place", "osm": "res://maps/jersey_city.json", "seed": 21,
	"style": "nyc",                                       # building kit (world/kit_buildings.gd)
	"light": "golden",
	"region": [-350.0, -420.0, 560.0, 380.0],
	"fob": {"x": 60.0, "z": 300.0, "r": 40.0},
	"fleet": {"carrier": [900.0, 1300.0, 1.4], "ddg": [700.0, 380.0, 1.57], "ferry": [480.0, 420.0, PI / 2.0]},
	"spire_mission": {
		"spire": [487.0, -107.0], "face": PI / 2.0, "cam": [80.0, 220.0],
		"start": {"sq1": [20.0, 300.0], "sq2": [90.0, 310.0], "tanks": [60.0, 340.0], "mech": [-30.0, 330.0], "strykers": [150.0, 330.0],
			"scouts": [60.0, 360.0], "lift": [-60.0, 350.0], "apaches": [60.0, 350.0]},
		"posts": [[150.0, 150.0], [250.0, 80.0], [330.0, -20.0], [200.0, -60.0], [380.0, -150.0], [100.0, -150.0], [300.0, -260.0], [430.0, -60.0]],
		"walkers": [[280.0, -100.0], [150.0, -250.0]],
		"waves": [-300.0, 300.0, -410.0],
		"bravo": {"start": [-250.0, 300.0], "street": "Grand Street", "route": [[-200.0, 150.0], [-120.0, 0.0], [0.0, -150.0], [150.0, -300.0]]},
	},
}

## Red Hook (OSM, its own data set): the Brooklyn waterfront, warehouses and the Atlantic Basin. Civilians are holed
## up at the community center; boats come into the basin.
const RED_HOOK := {
	"name": "Red Hook", "osm": "res://maps/red_hook.json", "seed": 22,
	"style": "nyc",                                       # building kit (world/kit_buildings.gd)
	"light": "dusk",
	"industrial": true,                                   # container yards and cranes along the waterfront
	"region": [-560.0, -600.0, 300.0, 200.0],
	"fob": {"x": 0.0, "z": -150.0, "r": 40.0},
	"fleet": {"carrier": [-1400.0, -1500.0, 0.6], "ddg": [-900.0, -650.0, 0.4], "ferry": [-260.0, -440.0, 0.0]},
	"evac_mission": {
		"shelter": [0.0, -150.0], "shelter_name": "the community center", "dock": [-195.0, -400.0], "boat": [-262.0, -445.0, PI / 2.0, 0.0, -360.0],
		"face": 2.4, "cam": [-60.0, -200.0], "total": 120, "need": 80, "boat_cap": 40, "boat_every": 75.0,
		"start": {"sq1": [180.0, -80.0], "sq2": [200.0, -30.0], "tanks": [240.0, -60.0], "mech": [230.0, 0.0], "strykers": [200.0, -130.0],
			"scouts": [260.0, -100.0], "lift": [260.0, 20.0], "apaches": [240.0, -20.0]},
		"posts": [[-60.0, -220.0], [-150.0, -330.0], [-80.0, -80.0], [50.0, -250.0], [-250.0, -250.0], [-120.0, -450.0]],
		"walkers": [[-200.0, -150.0]],
		"waves": [-400.0, 250.0, 185.0],
		"bravo": {"start": [100.0, -400.0], "street": "Imlay Street", "route": [[-20.0, -420.0], [-120.0, -430.0]]},
	},
}

## Lower Manhattan, the Civic Center: Broadway and Park Row up to City Hall Park, the Woolworth Building, Tweed.
const CIVIC := {
	"name": "Civic Center", "osm": "res://maps/lower_manhattan.json", "seed": 14,
	"style": "nyc",                                       # building kit (world/kit_buildings.gd)
	"light": "haze",
	"region": [-150.0, -950.0, 650.0, -230.0],
	"fob": {"x": 231.0, "z": -527.0, "r": 40.0},
	"fleet": {"carrier": [60.0, 1250.0, 0.25], "ddg": [-200.0, 1020.0, 0.35], "ferry": [-365.0, 868.0, PI / 2.0]},
	"rescue_mission": {
		"site": [231.0, -540.0], "face": PI / 2.0 + 0.4, "cam": [120.0, -330.0],
		"start": {"sq1": [60.0, -270.0], "sq2": [110.0, -260.0], "tanks": [80.0, -250.0], "mech": [20.0, -260.0], "strykers": [160.0, -250.0],
			"scouts": [130.0, -240.0], "amtracs": [40.0, -245.0], "apaches": [90.0, -245.0]},
		"posts": [[150.0, -400.0], [60.0, -440.0], [260.0, -450.0], [320.0, -560.0], [180.0, -620.0], [300.0, -680.0], [80.0, -560.0]],
		"walkers": [[200.0, -700.0]],
		"waves": [-100.0, 600.0, -940.0],
	},
}

## Lower Manhattan, north of City Hall: Foley Square, the courthouses, Columbus Park and Chinatown. The mothership
## comes down over Foley Square; three pylons around it (Collect Pond Park, Columbus Park, Centre Street) feed its shield.
const MOTHERSHIP := {
	"name": "Foley Square", "osm": "res://maps/lower_manhattan.json", "seed": 15,
	"style": "nyc",                                       # building kit (world/kit_buildings.gd)
	"light": "dusk",
	"region": [300.0, -967.0, 980.0, -330.0],
	"fob": {"x": 470.0, "z": -390.0, "r": 40.0},
	"fleet": {"carrier": [60.0, 1250.0, 0.25], "ddg": [-200.0, 1020.0, 0.35], "ferry": [-365.0, 868.0, PI / 2.0]},
	"mothership_mission": {
		"anchor": [520.0, -730.0], "face": PI / 2.0, "cam": [480.0, -450.0],
		"pylons": [[598.0, -895.0], [745.0, -760.0], [400.0, -640.0]],
		"start": {"sq1": [420.0, -400.0], "sq2": [520.0, -400.0], "tanks": [470.0, -380.0], "mech": [380.0, -390.0], "strykers": [560.0, -385.0],
			"scouts": [500.0, -365.0], "amtracs": [440.0, -365.0], "apaches": [470.0, -360.0]},
		"posts": [[450.0, -520.0], [560.0, -560.0], [650.0, -600.0], [380.0, -560.0], [700.0, -700.0], [460.0, -820.0], [620.0, -800.0], [800.0, -640.0]],
		"walkers": [[600.0, -680.0], [470.0, -700.0]],
		"waves": [350.0, 950.0, -950.0],
		"bravo": {"start": [720.0, -420.0], "street": "Park Row", "route": [[760.0, -560.0], [780.0, -680.0], [700.0, -780.0]]},
	},
}

const DEFS := {"mothership": MOTHERSHIP, "civic": CIVIC, "battery": BATTERY, "fidi": FIDI, "seaport": SEAPORT, "jersey": JERSEY, "red_hook": RED_HOOK}

## any map (all come from OpenStreetMap now; the procedural harbor test map was removed)
static func build_any(def: Dictionary, root: Node3D, _spires: Array = []) -> Built:
	return OsmMap.build(def, root)

## result of building a map
class Built:
	var def: Dictionary
	var grid: NavGrid
	var fob: Vector3
	var fob_r: float
	var wall_posts: Array[Vector2] = []
	var wall_mesh: MultiMeshInstance3D
	var pads: Array[Vector3] = []
	var fleet := {}
	var fires: Array[Vector3] = []     # burning wrecks (effects start them when the mission begins)

static func build_fleet(def: Dictionary, root: Node3D) -> Dictionary:
	var F: Dictionary = def.fleet
	var ship := func(model: String, x: float, z: float, yaw: float, y: float) -> Node3D:
		var s := Models.instance(model); s.position = Vector3(x, y, z); s.rotation.y = yaw; root.add_child(s); return s
	# sunk to their waterlines (the models stand on their keels): carrier draft ~9 m, destroyer ~4.5 m
	var carrier: Node3D = ship.call("md_cvn", F.carrier[0], F.carrier[1], F.carrier[2], -11.0)
	var ddg: Node3D = ship.call("md_ddg", F.ddg[0], F.ddg[1], F.ddg[2], -7.0)
	var ferry: Node3D = ship.call("civ_ferry", F.ferry[0], F.ferry[1], F.ferry[2] if F.ferry.size() > 2 else 0.0, -0.6)
	# parked aircraft, spots read off a height map of the deck (carrier coordinates: +x bow, +z starboard; the island
	# stands at x -97..-60 on the starboard side, the elevators are lowered); the flight deck is 29.5 m above the keel
	const DECK := 30.0
	var spots := []
	for i in 5: spots.append(["fa18c", -90.0 + i * 15.0, -21.0, -PI / 2.0 + 0.45])
	for i in 2: spots.append(["fa18c", -138.0 + i * 14.0, 27.0, PI / 2.0 - 0.45])
	for i in 4: spots.append(["f35c_parked", 2.0 + i * 13.0, -20.0, -PI / 2.0 - 0.4])
	spots.append(["e2d", 31.0, 26.0, PI / 2.0 + 0.25]); spots.append(["e2d", 56.0, 26.0, PI / 2.0 + 0.25])
	for s in spots:
		var a := Models.instance(s[0]); a.position = Vector3(s[1], DECK, s[2]); a.rotation.y = s[3]; carrier.add_child(a)
	var out := {"carrier": carrier, "ddg": ddg, "ferry": ferry}
	if F.has("lhd"): out.lhd = ship.call("md_lhd", F.lhd[0], F.lhd[1], F.lhd[2], -8.0)
	return out
