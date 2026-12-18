## Street furniture and the marks of the invasion, laid along the real streets of an OSM map (inside the playable
## region, where the camera spends its time): street lamps, traffic lights and zebra crossings at intersections,
## hydrants, trash cans, mailboxes and newspaper boxes, street trees in sidewalk pits, benches along park paths;
## and the war — concrete barriers across some streets, rubble at the foot of buildings, paper everywhere.
## Everything is merged into the scenery batches (a few draw calls in all); barriers and rubble block the grid.
class_name StreetDetails
extends RefCounted

const VEHICLE := ["primary", "secondary", "tertiary", "residential", "unclassified", "trunk"]

static func build(D: Dictionary, B: SceneryBuilder, grid: NavGrid, rect: Rect2, rng: RandomNumberGenerator) -> void:
	var metal := Paint.flat("#4a4e52", 0.6)
	var dark_green := Paint.flat("#2f4a35", 0.8)
	var red := Paint.flat("#a8302a", 0.6)
	var blue := Paint.flat("#2a4c8a", 0.6)
	var yellow := Paint.flat("#d9b43a", 0.7)
	var white := Paint.flat("#e9e7df", 0.8)
	var concrete := Paint.flat("#a9a59b", 1.0)
	var rubble_cols := [Paint.flat("#8d877c", 1.0), Paint.flat("#77716a", 1.0), Paint.flat("#a39b8c", 1.0), Paint.flat("#5e5a55", 1.0)]
	var wood := Paint.flat("#6e5a44", 0.9)
	var glow := StandardMaterial3D.new(); glow.albedo_color = Color("#fff2c0"); glow.emission_enabled = true; glow.emission = Color("#fff2c0"); glow.emission_energy_multiplier = 0.6

	# the vehicle streets inside the region, and where they meet
	var segs: Array = []      # [a, b, w, kind, road index]
	var nodes := {}           # rounded point -> {roads: {index: true}, p, w}
	for ri in D.roads.size():
		var rd: Dictionary = D.roads[ri]
		if not (rd.k in VEHICLE): continue
		var pts: Array = rd.p
		for i in pts.size():
			var p := Vector2(pts[i][0], pts[i][1])
			if not rect.grow(20.0).has_point(p): continue
			var key := "%d,%d" % [roundi(p.x), roundi(p.y)]
			if not nodes.has(key): nodes[key] = {"roads": {}, "p": p, "w": 0.0}
			nodes[key].roads[ri] = true; nodes[key].w = maxf(nodes[key].w, float(rd.w))
			if i < pts.size() - 1:
				var q := Vector2(pts[i + 1][0], pts[i + 1][1])
				if p.distance_to(q) > 0.5: segs.append([p, q, float(rd.w), rd.k, ri])
	var crossings: Array = []
	for key in nodes:
		if nodes[key].roads.size() >= 2: crossings.append(nodes[key])

	# zebra crossings and traffic lights: on every street arm leaving an intersection
	var near_cross := func(p: Vector2, r: float) -> bool:
		for c in crossings:
			if (c.p as Vector2).distance_to(p) < r: return true
		return false
	var placed_lights := 0
	for c in crossings:
		var cp: Vector2 = c.p
		for s in segs:
			var a: Vector2 = s[0]; var b: Vector2 = s[1]
			var from_a := a.distance_to(cp) < 1.0; var from_b := b.distance_to(cp) < 1.0
			if not (from_a or from_b): continue
			var d := ((b - a) if from_a else (a - b)).normalized()
			var w: float = s[2]
			if (b - a).length() < float(c.w) + 6.0: continue
			var perp := Vector2(-d.y, d.x)
			var mid := cp + d * (float(c.w) / 2.0 + 2.5)
			var x := -w / 2.0 + 0.8
			while x < w / 2.0 - 0.6:
				var q := mid + perp * x
				var bm := BoxMesh.new(); bm.size = Vector3(0.55, 0.01, 2.8)
				B.add_mesh(bm, Transform3D(Basis(Vector3.UP, atan2(-d.y, d.x) + PI / 2.0), Vector3(q.x, 0.062, q.y)), white)
				x += 1.15
			# one signal pole per arm, on the right-hand corner
			var lp := cp + d * (float(c.w) / 2.0 + 1.0) - perp * (w / 2.0 + 1.0)
			if grid.walkable(lp.x, lp.y) and placed_lights < 220:
				placed_lights += 1
				_signal(B, lp, atan2(-perp.y, perp.x), metal, yellow)

	# along the streets: lamps every ~28 m on alternating sides; furniture and street trees in between
	for s in segs:
		var a: Vector2 = s[0]; var b: Vector2 = s[1]; var w: float = s[2]
		if not rect.has_point(a): continue
		var L := a.distance_to(b); var d := (b - a) / L; var perp := Vector2(-d.y, d.x)
		var t := rng.randf_range(4.0, 14.0)
		var side := 1.0 if rng.randf() < 0.5 else -1.0
		while t < L - 4.0:
			var base := a + d * t
			if not near_cross.call(base, 12.0):
				var q := base + perp * side * (w / 2.0 + 1.3)
				if grid.walkable(q.x, q.y):
					_lamp(B, q, atan2(-(-perp.y * side), -perp.x * side), metal, glow)
				# a few things on the sidewalk on the other side
				var q2 := base + perp * -side * (w / 2.0 + 1.0)
				if grid.walkable(q2.x, q2.y):
					var roll := rng.randf()
					if roll < 0.3: B.oak(q2.x + perp.x * -side * 0.8, q2.y + perp.y * -side * 0.8, rng.randf_range(1.6, 2.2))
					elif roll < 0.45: _cyl(B, q2, 0.17, 0.75, red)                                   # hydrant
					elif roll < 0.65: _cyl(B, q2, 0.3, 0.95, dark_green)                             # trash can
					elif roll < 0.72: B.box(Vector3(0.55, 1.2, 0.6), blue, Vector3(q2.x, 0.6, q2.y), atan2(-d.y, d.x))  # mailbox
					elif roll < 0.82: B.box(Vector3(0.5, 1.0, 0.45), [red, yellow, blue][rng.randi() % 3], Vector3(q2.x, 0.5, q2.y), atan2(-d.y, d.x))   # newspaper box
			t += rng.randf_range(24.0, 32.0); side = -side

	# street trees in rows along both sidewalks (NYC plants them every few car lengths), in pits, not on corners
	var pit := Paint.flat("#4a3d2e", 1.0)
	var trees := 0
	for s in segs:
		var a: Vector2 = s[0]; var b: Vector2 = s[1]; var w: float = s[2]
		if not rect.has_point(a) or trees >= 900: continue
		var L := a.distance_to(b); var d := (b - a) / L; var perp := Vector2(-d.y, d.x)
		for side in [1.0, -1.0]:
			var t := rng.randf_range(3.0, 8.0)
			while t < L - 3.0 and trees < 900:
				var q: Vector2 = a + d * t + perp * float(side) * (w / 2.0 + 1.7)
				if rng.randf() < 0.8 and not near_cross.call(q, 10.0) and grid.walkable(q.x, q.y) and grid.walkable(q.x + perp.x * float(side) * 1.5, q.y + perp.y * float(side) * 1.5):
					B.box(Vector3(1.3, 0.04, 1.3), pit, Vector3(q.x, 0.07, q.y), atan2(-d.y, d.x))
					B.oak(q.x, q.y, rng.randf_range(1.7, 2.4))
					trees += 1
				t += rng.randf_range(9.0, 13.0)

	# the road surface itself: manholes, patched asphalt, cracks (decals just above the road, never blocking)
	var patch_dark := Paint.flat("#34373a", 0.95); var patch_light := Paint.flat("#5a5c5c", 0.95)
	var crack := Paint.flat("#232527", 1.0); var iron := Paint.flat("#2a2826", 0.6)
	for s in segs:
		var a: Vector2 = s[0]; var b: Vector2 = s[1]; var w: float = s[2]
		if not rect.has_point(a): continue
		var L := a.distance_to(b); var d := (b - a) / L; var perp := Vector2(-d.y, d.x); var yaw := atan2(-d.y, d.x)
		var t := rng.randf_range(5.0, 20.0)
		while t < L - 3.0:
			var q := a + d * t + perp * rng.randf_range(-w * 0.3, w * 0.3)
			var roll := rng.randf()
			if roll < 0.35:
				var mh := CylinderMesh.new(); mh.top_radius = 0.45; mh.bottom_radius = 0.45; mh.height = 0.02; mh.radial_segments = 8
				B.add_mesh(mh, Transform3D(Basis(), Vector3(q.x, 0.066, q.y)), iron)
			elif roll < 0.75:
				var pm := PlaneMesh.new(); pm.size = Vector2(rng.randf_range(2.0, 6.0), rng.randf_range(1.2, w * 0.45))
				B.add_mesh(pm, Transform3D(Basis(Vector3.UP, yaw + rng.randf_range(-0.08, 0.08)), Vector3(q.x, 0.062, q.y)), patch_dark if rng.randf() < 0.6 else patch_light)
			else:
				var ang := yaw + rng.randf_range(-0.6, 0.6)
				var basis := Basis(Vector3.UP, ang)
				for k in 3:
					var bm := BoxMesh.new(); bm.size = Vector3(rng.randf_range(1.0, 2.6), 0.005, 0.07)
					B.add_mesh(bm, Transform3D(Basis(Vector3.UP, ang + rng.randf_range(-0.5, 0.5)), Vector3(q.x, 0.064, q.y) + basis * Vector3(k * 1.6, 0, rng.randf_range(-0.3, 0.3))), crack)
			t += rng.randf_range(14.0, 30.0)

	# park benches along footpaths, inside the region
	for rd in D.roads:
		if rd.k != "footway": continue
		var pts: Array = rd.p
		for i in range(0, pts.size() - 1, 3):
			var a := Vector2(pts[i][0], pts[i][1]); var b := Vector2(pts[i + 1][0], pts[i + 1][1])
			if not rect.has_point(a) or a.distance_to(b) < 3.0 or rng.randf() > 0.25: continue
			var d := (b - a).normalized(); var q := a.lerp(b, 0.5) + Vector2(-d.y, d.x) * 2.2
			if grid.walkable(q.x, q.y):
				B.box(Vector3(1.8, 0.08, 0.5), wood, Vector3(q.x, 0.45, q.y), atan2(-d.y, d.x))
				B.box(Vector3(1.8, 0.45, 0.08), wood, Vector3(q.x, 0.7, q.y) + Vector3(-d.y, 0, d.x) * -0.22, atan2(-d.y, d.x))
				B.box(Vector3(0.1, 0.45, 0.5), metal, Vector3(q.x, 0.22, q.y), atan2(-d.y, d.x))

	# the war: concrete barriers across some street arms, rubble against buildings, paper on the ground
	crossings.shuffle()
	for c in crossings.slice(0, 10):
		var cp: Vector2 = c.p
		var ang := rng.randf() * TAU; var dirv := Vector2.from_angle(ang)
		for k in 4:
			var q := cp + dirv * (float(c.w) / 2.0 + 6.0) + Vector2(-dirv.y, dirv.x) * (k - 1.5) * 2.4
			if grid.walkable(q.x, q.y) and rng.randf() < 0.8:
				var yaw := atan2(-dirv.y, dirv.x) + PI / 2.0 + rng.randf_range(-0.25, 0.25)
				B.box(Vector3(2.2, 0.85, 0.6), concrete, Vector3(q.x, 0.42, q.y), yaw)
				grid.solid(q.x - 1.0, q.y - 1.0, q.x + 1.0, q.y + 1.0, 0.85)
	for bd in D.buildings:
		var p: Array = bd.p
		if float(bd.h) < 20.0 or rng.randf() > 0.12: continue
		var i := rng.randi() % p.size()
		var a := Vector2(p[i][0], p[i][1]); var b := Vector2(p[(i + 1) % p.size()][0], p[(i + 1) % p.size()][1])
		if not rect.has_point(a) or a.distance_to(b) < 6.0: continue
		var e := (b - a).normalized(); var out := Vector2(e.y, -e.x)
		var c := a.lerp(b, rng.randf_range(0.3, 0.7)) + out * 2.5
		for k in rng.randi_range(5, 9):
			var q := c + Vector2(rng.randf_range(-3, 3), rng.randf_range(-1.5, 2.5)) + out * rng.randf_range(0, 1.5)
			var sz := Vector3(rng.randf_range(0.8, 2.4), rng.randf_range(0.4, 1.4), rng.randf_range(0.8, 2.2))
			B.add_mesh(_box(sz), Transform3D(Basis(Vector3.UP, rng.randf() * TAU) * Basis(Vector3.RIGHT, rng.randf_range(-0.3, 0.3)), Vector3(q.x, sz.y * 0.4, q.y)), rubble_cols[rng.randi() % rubble_cols.size()])
		grid.solid(c.x - 3.0, c.y - 2.0, c.x + 3.0, c.y + 3.0, 1.2)
	for k in 500:
		var q := Vector2(rng.randf_range(rect.position.x, rect.end.x), rng.randf_range(rect.position.y, rect.end.y))
		if grid.walkable(q.x, q.y):
			var pm := PlaneMesh.new(); pm.size = Vector2(rng.randf_range(0.25, 0.5), rng.randf_range(0.3, 0.6))
			B.add_mesh(pm, Transform3D(Basis(Vector3.UP, rng.randf() * TAU), Vector3(q.x, 0.065, q.y)), white)

## Open paved ground (plazas, lots, the concrete between ramps) read as unfinished. On a lattice over the region,
## every point that is paved land, away from streets, paths, buildings and parks, and well clear of the map's
## gameplay points (the beachhead, objectives, landing zones) gets one of: a row of parked or burnt cars on striped
## asphalt, planters with a tree, bench and lamp, or a wartime corner (sandbags, crates, a wreck).
static func open_ground(D: Dictionary, def: Dictionary, B: SceneryBuilder, grid: NavGrid, rect: Rect2, rng: RandomNumberGenerator) -> int:
	var keep_clear: Array[Vector2] = []
	_points(def, keep_clear)
	# every road and path, bucketed in 40 m cells
	var cells := {}
	for rd in D.roads:
		var pts: Array = rd.p
		for i in pts.size() - 1:
			var a := Vector2(pts[i][0], pts[i][1]); var b := Vector2(pts[i + 1][0], pts[i + 1][1])
			if not rect.grow(40.0).has_point(a): continue
			for k in [a, b, a.lerp(b, 0.5)]:
				var key := Vector2i(floori(k.x / 40.0), floori(k.y / 40.0))
				if not cells.has(key): cells[key] = []
				cells[key].append([a, b, float(rd.w)])
	var road_clear := func(q: Vector2, margin: float) -> bool:
		var c := Vector2i(floori(q.x / 40.0), floori(q.y / 40.0))
		for dx in [-1, 0, 1]:
			for dz in [-1, 0, 1]:
				for s in cells.get(c + Vector2i(dx, dz), []):
					var p := Geometry2D.get_closest_point_to_segment(q, s[0], s[1])
					if p.distance_to(q) < float(s[2]) / 2.0 + margin: return false
		return true
	var asphalt := Paint.ground("asphalt", 30.0); var stripe := Paint.flat("#d8d6cc", 0.8)
	var concrete := Paint.flat("#9a968c", 1.0); var soil := Paint.flat("#4a3d2e", 1.0)
	var sand := Paint.flat("#a8946a", 1.0); var crate := Paint.flat("#6a5a3e", 0.9); var metal := Paint.flat("#4a4e52", 0.6)
	var glow := StandardMaterial3D.new(); glow.albedo_color = Color("#fff2c0"); glow.emission_enabled = true; glow.emission = Color("#fff2c0"); glow.emission_energy_multiplier = 0.6
	var placed := 0
	var step := 26.0
	var z := rect.position.y + step * 0.5
	while z < rect.end.y:
		var x := rect.position.x + step * 0.5 + (step * 0.5 if int(z / step) % 2 else 0.0)
		while x < rect.end.x:
			var q := Vector2(x + rng.randf_range(-4, 4), z + rng.randf_range(-4, 4))
			x += step
			if not (grid.is_land(q.x, q.y) and grid.walkable(q.x, q.y)): continue
			var near_building := false
			for o in [Vector2(9, 0), Vector2(-9, 0), Vector2(0, 9), Vector2(0, -9), Vector2(6, 6), Vector2(-6, -6), Vector2(6, -6), Vector2(-6, 6)]:
				if not grid.walkable(q.x + o.x, q.y + o.y): near_building = true; break
			if near_building: continue
			var clear := true
			for p in keep_clear: if p.distance_to(q) < 60.0: clear = false; break
			# and nothing on the way: a 45 m corridor from the beachhead to every point stays open for the company
			if clear and def.has("fob"):
				var fob := Vector2(float(def.fob.x), float(def.fob.z))
				for p in keep_clear:
					if Geometry2D.get_closest_point_to_segment(q, fob, p).distance_to(q) < 45.0: clear = false; break
			if not clear or not road_clear.call(q, 5.0): continue
			var in_park := false
			for pk in D.parks:
				if pk.p.size() >= 3 and Geometry2D.is_point_in_polygon(q, OsmMap.poly(pk.p)): in_park = true; break
			if in_park: continue
			placed += 1
			var yaw := rng.randf() * PI
			var basis := Basis(Vector3.UP, yaw)
			var roll := rng.randf()
			var coast := false
			for o in [Vector2(30, 0), Vector2(-30, 0), Vector2(0, 30), Vector2(0, -30)]:
				var k := grid.gi(q.x + o.x, q.y + o.y)
				if k >= 0 and grid.land[k] == 0: coast = true; break
			if def.get("industrial", false) and coast:     # a container yard: stacks of two or three, in rows
				var cols := ["#8a3a2a", "#2a4a6a", "#5a6a3a", "#a8822a", "#6a6a6a", "#3a5a5a", "#7a2a3a"]
				for row in 3:
					for k in 2:
						var c := Vector3(q.x, 0, q.y) + basis * Vector3(-3.2 + k * 6.6, 0, -3.0 + row * 2.6)
						for lvl in range(1, rng.randi_range(1, 3)):        # up to two more on top
							B.box(Vector3(6.1, 2.55, 2.44), Paint.flat(cols[rng.randi() % cols.size()], 0.8), c + Vector3(0, 1.28 + lvl * 2.6, 0), yaw)
						B.box(Vector3(6.1, 2.55, 2.44), Paint.flat(cols[rng.randi() % cols.size()], 0.8), c + Vector3(0, 1.28, 0), yaw)
				grid.solid(q.x - 7.0, q.y - 7.0, q.x + 7.0, q.y + 7.0, 8.0)
				continue
			if roll < 0.45:     # parking row: asphalt pad, stall lines, 2-4 cars (some burnt)
				B.add_mesh(_plane(Vector2(15.0, 11.0)), Transform3D(basis, Vector3(q.x, 0.035, q.y)), asphalt)
				for k in 6:
					B.add_mesh(_box(Vector3(0.12, 0.01, 5.0)), Transform3D(basis, Vector3(q.x, 0.05, q.y) + basis * Vector3(-7.0 + k * 2.8, 0, -2.0)), stripe)
				for k in 5:
					if rng.randf() < 0.65:
						var c := Vector3(q.x, 0, q.y) + basis * Vector3(-5.6 + k * 2.8, 0, -2.0)
						B.car(Maps.CIVS[rng.randi() % 6], c.x, c.z, yaw + PI / 2.0 + rng.randf_range(-0.08, 0.08), rng.randf() < 0.3)
			elif roll < 0.75:   # planters with trees, a bench, a lamp
				for k in 2:
					var c := Vector3(q.x, 0, q.y) + basis * Vector3(-3.5 + k * 7.0, 0, 0)
					B.box(Vector3(2.4, 0.7, 2.4), concrete, c + Vector3(0, 0.35, 0), yaw)
					B.box(Vector3(2.0, 0.05, 2.0), soil, c + Vector3(0, 0.72, 0), yaw)
					B.oak(c.x, c.z, rng.randf_range(1.6, 2.2))
					grid.solid(c.x - 1.3, c.z - 1.3, c.x + 1.3, c.z + 1.3, 0.8)
				var bc := Vector3(q.x, 0, q.y) + basis * Vector3(0, 0, 2.2)
				B.box(Vector3(1.8, 0.08, 0.5), crate, bc + Vector3(0, 0.45, 0), yaw)
				B.box(Vector3(1.8, 0.45, 0.08), crate, bc + Vector3(0, 0.7, 0) + basis * Vector3(0, 0, 0.22), yaw)
				_lamp(B, Vector2(q.x, q.y) + Vector2(basis.x.x, basis.x.z) * 6.5, yaw, metal, glow)
			else:               # wartime corner: a sandbag arc, crates, sometimes a burnt car
				for k in 7:
					var a := -0.9 + k * 0.3
					var c := Vector3(q.x, 0, q.y) + basis * Vector3(cos(a) * 3.2, 0, sin(a) * 3.2)
					B.box(Vector3(0.9, 0.5, 0.45), sand, c + Vector3(0, 0.25, 0), yaw + a + PI / 2.0)
					B.box(Vector3(0.9, 0.45, 0.45), sand, c + Vector3(0, 0.72, 0), yaw + a + PI / 2.0 + 0.2)
				grid.solid(q.x - 3.5, q.y - 3.5, q.x + 3.5, q.y + 3.5, 1.0)
				for k in rng.randi_range(2, 4):
					var c := Vector3(q.x, 0, q.y) + basis * Vector3(rng.randf_range(-6, -3), 0, rng.randf_range(-2, 2))
					var s := rng.randf_range(0.9, 1.4)
					B.box(Vector3(s, s * 0.8, s), crate, c + Vector3(0, s * 0.4, 0), rng.randf() * PI)
				if rng.randf() < 0.5:
					var c := Vector3(q.x, 0, q.y) + basis * Vector3(7.0, 0, 0)
					B.car(Maps.CIVS[rng.randi() % 6], c.x, c.z, rng.randf() * TAU, true)
		z += step
	return placed

## every [x, z] pair and {x, z} point in a map definition (mission points, the beachhead), except its region and fleet
static func _points(v, out: Array[Vector2]) -> void:
	if v is Dictionary:
		if v.has("x") and v.has("z"): out.append(Vector2(float(v.x), float(v.z)))
		for k in v:
			if k in ["region", "fleet", "osm", "name", "seed"]: continue
			_points(v[k], out)
	elif v is Array:
		if v.size() in [2, 3] and (v[0] is float or v[0] is int) and (v[1] is float or v[1] is int): out.append(Vector2(float(v[0]), float(v[1])))
		else:
			for e in v: _points(e, out)

static func _plane(s: Vector2) -> PlaneMesh:
	var p := PlaneMesh.new(); p.size = s; return p

static var _boxes := {}
static func _box(s: Vector3) -> BoxMesh:      # one mesh per size (rubble sizes are rounded to 10 cm)
	var k := Vector3i(roundi(s.x * 10.0), roundi(s.y * 10.0), roundi(s.z * 10.0))
	if not _boxes.has(k): var b := BoxMesh.new(); b.size = Vector3(k) / 10.0; _boxes[k] = b
	return _boxes[k]

static func _cyl(B: SceneryBuilder, q: Vector2, r: float, h: float, mat: Material) -> void:
	var c := CylinderMesh.new(); c.top_radius = r * 0.9; c.bottom_radius = r; c.height = h; c.radial_segments = 6
	B.add_mesh(c, Transform3D(Basis(), Vector3(q.x, h / 2.0, q.y)), mat)

## a street lamp: pole, an arm reaching over the street, the lamp head (yaw: the direction of the arm)
static func _lamp(B: SceneryBuilder, q: Vector2, yaw: float, metal: Material, glow: Material) -> void:
	var pole := CylinderMesh.new(); pole.top_radius = 0.08; pole.bottom_radius = 0.12; pole.height = 7.5; pole.radial_segments = 6
	B.add_mesh(pole, Transform3D(Basis(), Vector3(q.x, 3.75, q.y)), metal)
	var basis := Basis(Vector3.UP, yaw)
	B.add_mesh(_box(Vector3(2.2, 0.1, 0.1)), Transform3D(basis, Vector3(q.x, 7.4, q.y) + basis * Vector3(1.1, 0, 0)), metal)
	B.add_mesh(_box(Vector3(0.7, 0.18, 0.35)), Transform3D(basis, Vector3(q.x, 7.3, q.y) + basis * Vector3(2.2, 0, 0)), metal)
	B.add_mesh(_box(Vector3(0.5, 0.04, 0.25)), Transform3D(basis, Vector3(q.x, 7.2, q.y) + basis * Vector3(2.2, 0, 0)), glow)

## a traffic signal: pole, a mast arm over the street, a yellow signal head
static func _signal(B: SceneryBuilder, q: Vector2, yaw: float, metal: Material, yellow: Material) -> void:
	var pole := CylinderMesh.new(); pole.top_radius = 0.12; pole.bottom_radius = 0.16; pole.height = 6.0; pole.radial_segments = 6
	B.add_mesh(pole, Transform3D(Basis(), Vector3(q.x, 3.0, q.y)), metal)
	var basis := Basis(Vector3.UP, yaw)
	B.add_mesh(_box(Vector3(5.0, 0.14, 0.14)), Transform3D(basis, Vector3(q.x, 5.8, q.y) + basis * Vector3(2.5, 0, 0)), metal)
	B.add_mesh(_box(Vector3(0.35, 1.0, 0.35)), Transform3D(basis, Vector3(q.x, 5.2, q.y) + basis * Vector3(4.2, 0, 0)), yellow)
	B.add_mesh(_box(Vector3(0.35, 1.0, 0.35)), Transform3D(basis, Vector3(q.x, 5.2, q.y) + basis * Vector3(1.8, 0, 0)), yellow)
