## Maps as data, and the code that builds one. Meters; +X east, +Z south (toward the sea), +Y up.
## A map: streets with blocks of houses between them, a shoreline, a landing zone with a perimeter, helipads,
## where the fleet anchors and where enemy squads head for. Missions add spires, waves and objectives.
class_name Maps
extends RefCounted

const CIVS := ["civ_sedan", "civ_taxi", "civ_suv", "civ_pickup", "civ_police", "civ_box_truck", "civ_ambulance", "civ_city_bus"]

const HARBOR := {
	"name": "Gray Harbor", "seed": 7, "bounds": [-240.0, -260.0, 240.0, 160.0],
	"shore": 92.0,                                        # land north of z = 92, sea to the south
	"terminal": {"x0": -70.0, "x1": 70.0, "z1": 136.0},  # ferry terminal jutting into the harbor: the landing zone
	"avenues": [-170.0, -80.0, 10.0], "avenue_w": 16.0,
	"shore_drive": 70.0, "shore_drive_w": 14.0,
	"cross": [-165.0, -55.0, 55.0, 165.0], "cross_w": 14.0,
	"north_edge": -230.0,
	"blocks_x": [[-240.0, -165.0], [-165.0, -55.0], [-55.0, 55.0], [55.0, 165.0], [165.0, 240.0]],
	"rows": [[-189.7, 0.0, 7.0], [-150.3, PI, 7.0], [-99.7, 0.0, 7.0], [-60.3, PI, 7.0], [-9.7, 0.0, 7.0], [29.7, PI, 5.5], [51.3, 0.0, 5.5]],
	"middles": [[-125.0, 26.0], [-35.0, 26.0]],
	"power_line_z": -92.2,
	"fob": {"x": 0.0, "z": 100.0, "r": 34.0, "gate_half": 5.0},
	"pads": [[-20.0, 122.0], [20.0, 122.0]], "crates": [-48.0, 100.0],
	"lanes": [[-55.0, -38.0], [0.0, -44.0], [55.0, -38.0]],
	"drop_bands": {"near": [55, 110], "far": [110, 180]},
	"fleet": {"carrier": [230.0, 520.0, 0.18], "ddg": [-170.0, 290.0, -0.12], "ferry": [0.0, 147.0]},
	"intro_from": [150.0, 0.0, 380.0],
}

## Lower Manhattan from OpenStreetMap: the southern tip. Battery Park, the Whitehall ferry terminal, Bowling Green,
## the first blocks of the Financial District; the fleet lies in the Upper Bay to the south.
const BATTERY := {
	"name": "The Battery", "osm": "res://maps/lower_manhattan.json", "seed": 11,
	"region": [-780.0, 200.0, -40.0, 880.0],            # x0, z0, x1, z1: where units can go
	"fob": {"x": -450.0, "z": 540.0, "r": 60.0},          # the beachhead: Battery Park
	"fleet": {"carrier": [60.0, 1250.0, 0.25], "ddg": [-200.0, 1020.0, 0.35], "ferry": [-365.0, 868.0, PI / 2.0], "lhd": [-860.0, 830.0, 0.9]},
}

## Lower Manhattan, the Financial District: from Bowling Green up Broadway and Trinity Place to Zuccotti Park,
## between the towers (One Liberty Plaza, 28 Liberty). The spire stands in Zuccotti Park.
const FIDI := {
	"name": "Financial District", "osm": "res://maps/lower_manhattan.json", "seed": 12,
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

const DEFS := {"mothership": MOTHERSHIP, "civic": CIVIC, "harbor": HARBOR, "battery": BATTERY, "fidi": FIDI, "seaport": SEAPORT, "jersey": JERSEY, "red_hook": RED_HOOK}

## any map: procedural (HARBOR) or from OpenStreetMap
static func build_any(def: Dictionary, root: Node3D, spires: Array = []) -> Built:
	if def.has("osm"): return OsmMap.build(def, root)
	return build(def, root, spires)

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

static func build(def: Dictionary, root: Node3D, spires: Array = []) -> Built:
	var b0: Array = def.bounds
	var x0: float = b0[0]; var z0: float = b0[1]; var x1: float = b0[2]; var z1: float = b0[3]
	var grid := NavGrid.new(x0, z0, x1, z1, 2.0)
	var B := SceneryBuilder.new(root, grid, def.seed)
	var T: Dictionary = def.terminal
	var SH: float = def.shore

	# sea, land, harbor terminal
	var sea := StandardMaterial3D.new(); sea.albedo_color = Color("#3d6672"); sea.roughness = 0.35; sea.metallic = 0.05
	B.ground(9000, 9000, sea, 0, 4000 + SH, -0.6)
	B.ground(4000, 4000, Paint.ground("grass", 10.0), 0, SH - 2000, -0.02)
	B.ground(T.x1 - T.x0, T.z1 - SH + 0.5, Paint.ground("concrete", 16.0), (T.x0 + T.x1) / 2.0, (SH + T.z1) / 2.0, 0.01)
	for k in grid.n:
		var p := grid.cell_pos(k)
		if p.y < SH - 1.0 or (p.x > T.x0 and p.x < T.x1 and p.y < T.z1): grid.land[k] = 1
	var seawall := Paint.flat("#7d7a72")
	for wseg in [[-2000.0, T.x0, SH - 0.6, SH], [T.x1, 2000.0, SH - 0.6, SH], [T.x0, T.x0 + 0.6, SH, T.z1], [T.x1 - 0.6, T.x1, SH, T.z1], [T.x0, T.x1, T.z1 - 0.6, T.z1]]:
		B.box(Vector3(wseg[1] - wseg[0], 1.6, wseg[3] - wseg[2]), seawall, Vector3((wseg[0] + wseg[1]) / 2.0, -0.75, (wseg[2] + wseg[3]) / 2.0))
	var bollard := Paint.flat("#4a4d50", 0.7)
	var bx: float = T.x0 + 4.0
	while bx < T.x1:
		var c := CylinderMesh.new(); c.top_radius = 0.25; c.bottom_radius = 0.3; c.height = 0.7; c.radial_segments = 8
		B.add_mesh(c, Transform3D(Basis(), Vector3(bx, 0.35, T.z1 - 1.2)), bollard); bx += 8.0
	var sd: float = def.shore_drive; var sdw: float = def.shore_drive_w
	B.ground(4000, SH - (sd + sdw / 2.0) - 3.2, Paint.ground("concrete", 16.0), 0, (SH + sd + sdw / 2.0 + 3.2) / 2.0, 0.012) # promenade

	# streets
	var cross: Array = def.cross
	var near_cross := func(x: float, m: float) -> bool:
		for c in cross:
			if absf(x - c) < m: return true
		return false
	var aw: float = def.avenue_w; var cw: float = def.cross_w; var ZN: float = def.north_edge; var ZS := sd + sdw / 2.0
	var line := Paint.flat("#e8c33a", 0.8); var white := Paint.flat("#e9e7df", 0.8)
	for z in def.avenues:
		B.ground(x1 - x0, aw, Paint.ground("asphalt", 30.0), 0, z, 0.002)
		for s in [-1.0, 1.0]: B.ground(x1 - x0, 3.2, Paint.ground("sidewalk", 10.0), 0, z + s * (aw / 2.0 + 1.6), 0.02)
		for s in [-0.18, 0.18]: B.flat_strip(x1 - x0, 0.18, line, 0, z + s, 0.03)
		var x := x0 + 2.0
		while x < x1 - 2.0:
			if not near_cross.call(x + 1.5, 10.0):
				for s in [-1.0, 1.0]: B.flat_strip(3, 0.15, white, x + 1.5, z + s * 4.0, 0.03)
			x += 7.0
	B.ground(4000, sdw, Paint.ground("asphalt", 30.0), 0, sd, 0.002)
	B.ground(4000, 3.2, Paint.ground("sidewalk", 10.0), 0, sd - sdw / 2.0 - 1.6, 0.02)
	B.flat_strip(4000, 0.18, line, 0, sd, 0.03)
	for x in cross:
		B.ground(cw, ZS - ZN, Paint.ground("asphalt", 30.0), x, (ZN + ZS) / 2.0, 0.006)
		for s in [-1.0, 1.0]: B.ground(3.2, ZS - ZN - cw, Paint.ground("sidewalk", 10.0), x + s * (cw / 2.0 + 1.6), (ZN + ZS) / 2.0 - cw / 4.0, 0.025)
		var z := ZN
		while z < ZS:
			var skip := absf(z + 1.5 - sd) < 10.0
			for a in def.avenues:
				if absf(z + 1.5 - a) < 11.0: skip = true
			if not skip: B.flat_strip(0.15, 3, white, x, z + 1.5, 0.03)
			z += 7.0
		for a in def.avenues:
			for s in [-1.0, 1.0]: B.flat_strip(cw - 2.0, 0.4, white, x, a + s * (aw / 2.0 + 0.6), 0.035)

	# blocks: rows of houses facing the streets; shops, lots and parks in the middle strips; spire lots stay open
	var k := 0
	for bxr in def.blocks_x:
		var bx0: float = float(bxr[0]) + (6.0 if bxr[0] == x0 else 12.0); var bx1: float = float(bxr[1]) - 12.0
		for row in def.rows:
			var x := bx0 + 5.0
			while x + 9.0 < bx1:
				if B.chance(0.12): B.oak(x + B.r(-2, 2), row[0], 2.6 + B.r(0, 1))
				else:
					B.house(x, row[0], 10, 9, B.r(4.6, 5.4), SceneryBuilder.WALLS[k % 5], SceneryBuilder.ROOFS[(k * 3) % 5], row[1], row[2]); k += 1
					if B.chance(0.5): B.oak(x + B.r(-3, 3), row[0] + (1.0 if row[1] != 0.0 else -1.0) * (4.5 + row[2] * 0.5), 2.0 + B.r(0, 1.2))
				x += 17.0
		for mid in def.middles:
			var mz: float = mid[0]; var md: float = mid[1]
			var cx := (bx0 + bx1) / 2.0; var w := bx1 - bx0 - 6.0
			var has_spire := false
			for sp in spires:
				if sp[0] > bx0 and sp[0] < bx1 and absf(sp[1] - mz) < md / 2.0: has_spire = true
			if has_spire: B.ground(w, md - 2.0, Paint.ground("lot", 20.0), cx, mz, 0.01); continue
			var kind := int(absf(bxr[0]) * 7.0 + absf(mz)) % 3
			if kind == 0: B.shop(cx, mz, minf(36.0, w - 10.0), 16, B.r(8, 12), SceneryBuilder.SHOPS[k % 3], "#8d8a83"); k += 1
			elif kind == 1:
				B.ground(w, md - 4.0, Paint.ground("lot", 20.0), cx, mz, 0.01)
				var x := bx0 + 8.0
				while x < bx1 - 8.0:
					if B.chance(0.55): B.car(CIVS[B.rng.randi() % 6], x, mz + B.r(-6, 6), PI / 2.0 + B.r(-0.1, 0.1), B.chance(0.2))
					x += B.r(9, 16)
			else:
				for i in 9: B.oak(B.r(bx0 + 5.0, bx1 - 5.0), mz + B.r(-8, 8), 2.2 + B.r(0, 1.6))
	# street furniture
	for z in def.avenues:
		var x := x0 + 10.0
		while x < x1 - 10.0:
			if not near_cross.call(x, 14.0):
				B.palm(x, z - (aw / 2.0 + 3.4), 8.0 + B.r(0, 3)); B.lamp(x + 12.0, z + aw / 2.0 + 2.4, 1.0)
			x += 24.0
	var px := x0 + 10.0
	while px < x1 - 10.0:
		if not near_cross.call(px, 12.0) and (px < T.x0 - 4.0 or px > T.x1 + 4.0): B.palm(px, sd + sdw / 2.0 + 2.2, 8.0 + B.r(0, 2.5))
		px += 22.0
	B.power_line(def.power_line_z, x0 + 5.0, x1 - 5.0, func(x): return near_cross.call(x, 9.0))
	# traffic left where it stopped
	for z in def.avenues:
		for side in [-1.0, 1.0]:
			var x := x0 + 10.0
			while x < x1 - 10.0:
				if not near_cross.call(x, 14.0) and not B.chance(0.35):
					B.car(CIVS[B.rng.randi() % 6], x, z + side * (aw / 2.0 - 1.4), (0.0 if side > 0 else PI) + B.r(-0.06, 0.06), B.chance(0.15))
				x += B.r(10, 26)
	for i in 10:
		var z: float = def.avenues[B.rng.randi() % def.avenues.size()]; var x := B.r(x0 + 20.0, x1 - 20.0)
		if near_cross.call(x, 14.0): continue
		B.car(CIVS[B.rng.randi() % CIVS.size()], x, z + B.r(-3, 3), B.r(0, TAU), B.chance(0.4))
	B.car("civ_city_bus", 120, sd - 3.5, 0.05); B.car("civ_school_bus", -130, sd + 3.5, PI, true)

	# the landing zone: HESCO perimeter, helipads, crates
	var built := Built.new()
	var F: Dictionary = def.fob
	built.def = def; built.grid = grid; built.fob = Vector3(F.x, 0, F.z); built.fob_r = F.r
	var count := int(round(TAU * F.r / 1.15))
	var xforms: Array[Transform3D] = []
	for i in count:
		var a := float(i) / count * TAU
		var x: float = F.x + cos(a) * F.r; var z: float = F.z + sin(a) * F.r
		if not grid.walkable(x, z) or z > T.z1 - 3.0 or (absf(x - F.x) < F.gate_half and z < F.z): continue
		xforms.append(Transform3D(Basis(Vector3.UP, -a), Vector3(x, 0.6, z))); built.wall_posts.append(Vector2(x, z))
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D
	var hb := BoxMesh.new(); hb.size = Vector3(1.1, 1.2, 1.1); hb.material = Paint.flat("#a08f63", 1.0)
	mm.mesh = hb; mm.instance_count = xforms.size()
	for i in xforms.size(): mm.set_instance_transform(i, xforms[i])
	var mmi := MultiMeshInstance3D.new(); mmi.multimesh = mm; root.add_child(mmi); built.wall_mesh = mmi
	var pad_mat := StandardMaterial3D.new(); pad_mat.albedo_color = Color("#e8e1c4"); pad_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for p in def.pads:
		var ring := TorusMesh.new(); ring.inner_radius = 7.0; ring.outer_radius = 7.6; ring.rings = 40; ring.ring_segments = 3
		var mi := MeshInstance3D.new(); mi.mesh = ring; mi.material_override = pad_mat; mi.scale = Vector3(1, 0.02, 1); mi.position = Vector3(p[0], 0.04, p[1])
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; root.add_child(mi); built.pads.append(Vector3(p[0], 0, p[1]))
	var cr: Array = def.crates
	for i in 12: B.box(Vector3(1.2, 1, 1.2), Paint.flat("#6b5a38", 0.9), Vector3(cr[0] + (i % 4) * 1.4, 0.5, cr[1] + (i / 4) * 1.4))
	grid.solid(cr[0] - 1.0, cr[1] - 1.0, cr[0] + 5.5, cr[1] + 4.0, 1.0)

	B.commit()
	grid.build_wide()
	built.fleet = build_fleet(def, root)
	build_skyline(def, root)
	return built

## the rest of the city beyond the playable map: blocks of houses near it, mid-rises further out, a downtown of
## towers on the horizon. Plain boxes with a window pattern (one batched draw each), so the battle has a city around it.
static func build_skyline(def: Dictionary, root: Node3D) -> void:
	var b0: Array = def.bounds
	var x0: float = b0[0]; var z0: float = b0[1]; var x1: float = b0[2]
	var SH: float = def.shore
	var rng := RandomNumberGenerator.new(); rng.seed = int(def.seed) * 31 + 7
	var walls: Array = []   # [Transform3D, Color]
	var roofs: Array = []
	var wall_cols := [Color("#b9b09c"), Color("#aaa398"), Color("#9c8c75"), Color("#8f5a44"), Color("#85857f"), Color("#ad9b82")]
	var roof_cols := [Color("#4f4c49"), Color("#6b5a4a"), Color("#59544e"), Color("#7a6f62")]
	var downtown := Vector2(320, -760)
	var cell := 56.0
	var gx := -1400.0
	while gx < 1400.0:
		var gz := -1500.0
		while gz < SH - 30.0:
			var cx := gx + cell / 2.0; var cz := gz + cell / 2.0
			# leave the playable map (and a margin) and the shore strip alone
			var inside := cx > x0 - 30.0 and cx < x1 + 30.0 and cz > z0 - 30.0
			if not inside and cz < SH - 40.0:
				var far := Vector2(cx, cz).length()
				var dt := Vector2(cx, cz).distance_to(downtown)
				var n := rng.randi_range(3, 6)
				for i in n:
					var w := rng.randf_range(10, 22); var d := rng.randf_range(10, 22)
					var h: float
					if dt < 260.0: h = rng.randf_range(40, 120) * (1.4 - dt / 260.0) + 20.0      # downtown towers
					elif far < 700.0: h = rng.randf_range(5, 9)                                  # houses next to the map
					elif far < 1000.0: h = rng.randf_range(9, 22)
					else: h = rng.randf_range(12, 30) if rng.randf() < 0.7 else rng.randf_range(30, 55)
					var px := cx + rng.randf_range(-cell / 2.0 + w / 2.0 + 3.0, cell / 2.0 - w / 2.0 - 3.0)
					var pz := cz + rng.randf_range(-cell / 2.0 + d / 2.0 + 3.0, cell / 2.0 - d / 2.0 - 3.0)
					walls.append([Transform3D(Basis.from_scale(Vector3(w, h, d)), Vector3(px, h / 2.0, pz)), wall_cols[rng.randi() % wall_cols.size()]])
					roofs.append([Transform3D(Basis.from_scale(Vector3(w + 0.4, 0.6, d + 0.4)), Vector3(px, h + 0.3, pz)), roof_cols[rng.randi() % roof_cols.size()]])
			gz += cell
		gx += cell
	var img := Image.create(32, 32, false, Image.FORMAT_RGBA8); img.fill(Color(0.92, 0.92, 0.92))
	img.fill_rect(Rect2i(9, 9, 14, 13), Color(0.33, 0.36, 0.4))
	var tex := ImageTexture.create_from_image(img)
	var wm := StandardMaterial3D.new(); wm.albedo_texture = tex; wm.vertex_color_use_as_albedo = true; wm.vertex_color_is_srgb = true; wm.roughness = 0.95
	wm.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST_WITH_MIPMAPS
	wm.uv1_triplanar = true; wm.uv1_world_triplanar = true; wm.uv1_scale = Vector3.ONE / 3.6
	var rm := StandardMaterial3D.new(); rm.vertex_color_use_as_albedo = true; rm.vertex_color_is_srgb = true; rm.roughness = 1.0
	for pair in [[walls, wm], [roofs, rm]]:
		var list: Array = pair[0]
		var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = true; mm.mesh = BoxMesh.new()
		mm.instance_count = list.size()
		for i in list.size():
			mm.set_instance_transform(i, list[i][0]); mm.set_instance_color(i, list[i][1])
		var mi := MultiMeshInstance3D.new(); mi.multimesh = mm; mi.material_override = pair[1]
		root.add_child(mi)
	print("SKYLINE %d buildings" % walls.size())

## the fleet offshore: the carrier with aircraft parked on deck, the destroyer that fires the naval guns, the ferry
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
