## Maps built from OpenStreetMap data (godot/maps/<name>.json, made by tools/osm_to_map.py + tools/osm_prepare.py).
## The whole data set is drawn — every building at its real height, the streets, the parks, the coastline — so the
## city around the fight is the real one. A map definition picks the playable region inside it (the navigation
## grid covers only that), where the fleet lies, and the mission's points.
## Coordinates: meters around the data's origin, +X east, +Z south.
class_name OsmMap
extends RefCounted

static var _data := {}
static var _mats := {}
static var facade_mat: ShaderMaterial      # the buildings' materials, for the see-through (see_through_at)
static var roof_mat: ShaderMaterial
static var kit_ref: KitBuildings          # the map's kit buildings, for the see-through

static func data(path: String) -> Dictionary:
	if not _data.has(path):
		var f := FileAccess.open(path, FileAccess.READ)
		assert(f != null, "missing map data " + path)
		_data[path] = JSON.parse_string(f.get_as_text())
	return _data[path]

static func poly(a: Array) -> PackedVector2Array:
	var out := PackedVector2Array()
	for p in a: out.append(Vector2(p[0], p[1]))
	return out

## calls f(k) for every grid cell whose center lies inside the polygon (scanline fill)
static func fill(grid: NavGrid, p: PackedVector2Array, f: Callable) -> void:
	var zmin := INF; var zmax := -INF
	for v in p: zmin = minf(zmin, v.y); zmax = maxf(zmax, v.y)
	var j0 := maxi(0, int(floor((zmin - grid.z0) / grid.cs))); var j1 := mini(grid.h - 1, int(ceil((zmax - grid.z0) / grid.cs)))
	for j in range(j0, j1 + 1):
		var cz := grid.z0 + (j + 0.5) * grid.cs
		var xs: Array[float] = []
		for i in p.size():
			var a := p[i]; var b := p[(i + 1) % p.size()]
			if (a.y <= cz) != (b.y <= cz):
				xs.append(a.x + (cz - a.y) / (b.y - a.y) * (b.x - a.x))
		xs.sort()
		for m in range(0, xs.size() - 1, 2):
			var i0 := maxi(0, int(ceil((xs[m] - grid.x0) / grid.cs - 0.5))); var i1 := mini(grid.w - 1, int(floor((xs[m + 1] - grid.x0) / grid.cs - 0.5)))
			for i in range(i0, i1 + 1): f.call(j * grid.w + i)

## a triangle with the given outward normal (the winding is fixed to face it)
static func _tri(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, nrm: Vector3, col: Color) -> void:
	if (b - a).cross(c - a).dot(nrm) > 0.0:   # Godot's front faces wind clockwise as seen from the front
		var t := b; b = c; c = t
	for v in [a, b, c]:
		st.set_normal(nrm); st.set_color(col); st.add_vertex(v)

## a flat polygon at height y (ground, roofs, parks); false if it could not be triangulated
static func _flat(st: SurfaceTool, p: PackedVector2Array, y: float, col: Color) -> bool:
	var idx := Geometry2D.triangulate_polygon(p)
	if idx.is_empty(): return false
	for t in range(0, idx.size(), 3):
		var a := p[idx[t]]; var b := p[idx[t + 1]]; var c := p[idx[t + 2]]
		_tri(st, Vector3(a.x, y, a.y), Vector3(b.x, y, b.y), Vector3(c.x, y, c.y), Vector3.UP, col)
	return true

static func _window_tex(base: Color, glass: Color, wx: int, wy: int, ww: int, wh: int) -> ImageTexture:
	var img := Image.create(32, 32, false, Image.FORMAT_RGBA8); img.fill(base)
	img.fill_rect(Rect2i(wx, wy, ww, wh), glass)
	return ImageTexture.create_from_image(img)

static func _facade_mat(kind: String) -> StandardMaterial3D:
	if not _mats.has(kind):
		var m := StandardMaterial3D.new(); m.vertex_color_use_as_albedo = true; m.vertex_color_is_srgb = true; m.roughness = 0.9
		m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST_WITH_MIPMAPS
		m.uv1_triplanar = true; m.uv1_world_triplanar = true
		match kind:
			"low":   # brick and stone: separate windows, one per 3.6 m floor
				m.albedo_texture = _window_tex(Color(0.95, 0.95, 0.95), Color(0.28, 0.31, 0.36), 9, 8, 14, 15); m.uv1_scale = Vector3.ONE / 3.6
			"tower": # curtain walls: long bands of glass
				m.albedo_texture = _window_tex(Color(0.92, 0.93, 0.95), Color(0.36, 0.42, 0.5), 2, 7, 28, 19); m.uv1_scale = Vector3.ONE / 3.6
				m.roughness = 0.5; m.metallic = 0.15
			"roof":   # tar and gravel
				m.albedo_texture = Paint.texture("gravel"); m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
				m.uv1_scale = Vector3.ONE / 6.0
		_mats[kind] = m
	return _mats[kind]

const LOW_COLS := ["#b59a7a", "#a2684e", "#c8b89a", "#8e7a66", "#b8a58e", "#9c5a44", "#cfc5b2", "#a89c8a"]
const TOWER_COLS := ["#c9ccd0", "#a9b2bb", "#d6d2c8", "#8f9aa3", "#b8b0a2", "#c2c7cc"]
const ROOF_COLS := ["#a09d96", "#8f8c86", "#a8a59d", "#7a7772", "#9c958a", "#b0aea7"]     # membrane, tar, white roofing

static func build(def: Dictionary, root: Node3D) -> Maps.Built:
	var D := data(def.osm)
	var r: Array = def.region
	var grid := NavGrid.new(r[0], r[1], r[2], r[3], 2.0)
	var B := SceneryBuilder.new(root, grid, def.seed)
	var rng := RandomNumberGenerator.new(); rng.seed = def.seed
	var rect := Rect2(r[0], r[1], r[2] - r[0], r[3] - r[1])

	var _t0 := Time.get_ticks_msec()
	# water everywhere, then the land
	var sea := ShaderMaterial.new(); sea.shader = load("res://shaders/water.gdshader")
	B.ground(14000, 14000, sea, 0, 0, -0.6)
	var ground := SurfaceTool.new(); ground.begin(Mesh.PRIMITIVE_TRIANGLES)
	for L in D.land:
		var p := poly(L)
		_flat(ground, p, 0.0, Color.WHITE)
		fill(grid, p, func(k): grid.land[k] = 1)
	_add(root, ground, ground_mat(1, 3.0, "#8a8882"), false)     # plazas, lots, the land between: big slabs
	# a seawall face along the coast, so the land doesn't float
	var wall := SurfaceTool.new(); wall.begin(Mesh.PRIMITIVE_TRIANGLES)
	for L in D.land:
		var p := poly(L)
		for i in p.size():
			var a := p[i]; var b := p[(i + 1) % p.size()]
			var e := (b - a); if e.length() < 0.01: continue
			var out := Vector3(e.y, 0, -e.x).normalized()
			var A := Vector3(a.x, 0.05, a.y); var Bv := Vector3(b.x, 0.05, b.y)
			_tri(wall, A, Bv, Bv + Vector3(0, -1.5, 0), out, Color.WHITE); _tri(wall, A, Bv + Vector3(0, -1.5, 0), A + Vector3(0, -1.5, 0), out, Color.WHITE)
	_add(root, wall, Paint.flat("#7d7a72"), false)
	# a railing along the waterfront where the camera goes: posts every 3 m and two rails
	var rail := Paint.flat("#3c4044", 0.5)
	var landings: Array[Vector2] = []      # no railing where boats and amtracs come ashore (the map's mission points)
	StreetDetails._points(def, landings)
	for L in D.land:
		var p := poly(L)
		for i in p.size():
			var a := p[i]; var b := p[(i + 1) % p.size()]
			if not (rect.grow(60.0).has_point(a) or rect.grow(60.0).has_point(b)): continue
			var e := b - a; var len := e.length()
			if len < 1.0: continue
			var d := e / len; var inset := Vector2(-d.y, d.x) * 0.5      # half a meter in from the edge (land side)
			var mid := a.lerp(b, 0.5) + inset; var yaw := atan2(-d.y, d.x)
			var t := 0.0
			var near_landing := false
			for lp in landings: if Geometry2D.get_closest_point_to_segment(lp, a, b).distance_to(lp) < 45.0: near_landing = true; break
			if near_landing: continue
			for h in [0.55, 1.05]: B.box(Vector3(len, 0.07, 0.07), rail, Vector3(mid.x, h, mid.y), yaw)
			while t < len:
				var q := a + d * t + inset
				B.box(Vector3(0.08, 1.1, 0.08), rail, Vector3(q.x, 0.55, q.y))
				t += 3.0

	if Game.args.has("timing"): print("  TIMING %-28s %d ms" % ["land+rails", Time.get_ticks_msec() - _t0]); _t0 = Time.get_ticks_msec()
	# parks, with trees (dense inside the playable region, sparse outside)
	var grass := SurfaceTool.new(); grass.begin(Mesh.PRIMITIVE_TRIANGLES)
	var curbs := SurfaceTool.new(); curbs.begin(Mesh.PRIMITIVE_TRIANGLES)
	for pk in D.parks:
		var p := poly(pk.p)
		if not _flat(grass, p, 0.015, Color.WHITE): continue
		var bb := Rect2(p[0], Vector2.ZERO)
		for v in p: bb = bb.expand(v)
		var inside := rect.intersects(bb)
		if inside:      # a stone curb around the lawn, so grass doesn't end in a straight cut against the paving
			for i in p.size():
				var a := p[i]; var b := p[(i + 1) % p.size()]
				var e := b - a; if e.length() < 0.3: continue
				var nrm := Vector2(-e.y, e.x).normalized() * 0.18
				_quad(curbs, a - nrm, b - nrm, b + nrm, a + nrm, 0.09)
				# bushes along the inside of the curb, in loose groups with gaps (visual only: units walk through)
				var inward := nrm.normalized() * (1.4 if Geometry2D.is_point_in_polygon(a.lerp(b, 0.5) + nrm.normalized() * 1.4, p) else -1.4)
				var t := rng.randf_range(1.0, 4.0); var L := e.length()
				while t < L - 1.0:
					if rng.randf() < 0.55:
						var q := a + e / L * t + inward * rng.randf_range(0.8, 1.3)
						var rr := rng.randf_range(0.6, 1.1)
						var green := Paint.flat(["#34492a", "#3e5530", "#2f4426"][rng.randi() % 3], 0.95)
						B.add_mesh(SceneryBuilder.unit_sphere(), Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(rr * 2.2, rr * 1.3, rr * 2.0)), Vector3(q.x, rr * 0.5, q.y)), green)
						if rng.randf() < 0.5:
							B.add_mesh(SceneryBuilder.unit_sphere(), Transform3D(Basis().scaled(Vector3.ONE * rr * 1.4), Vector3(q.x + rng.randf_range(-0.8, 0.8), rr * 0.45, q.y + rng.randf_range(-0.8, 0.8))), green)
					t += rng.randf_range(1.6, 3.2)
		var trees := int(bb.get_area() / (180.0 if inside else 900.0))
		for t in mini(trees, 120):
			var q := Vector2(rng.randf_range(bb.position.x, bb.end.x), rng.randf_range(bb.position.y, bb.end.y))
			if Geometry2D.is_point_in_polygon(q, p): B.oak(q.x, q.y, rng.randf_range(2.4, 3.6))
	_add(root, grass, ground_mat(0), false)
	_add(root, curbs, Paint.flat("#a8a49a", 0.9), false)

	if Game.args.has("timing"): print("  TIMING %-28s %d ms" % ["parks", Time.get_ticks_msec() - _t0]); _t0 = Time.get_ticks_msec()
	# streets: ribbons along the center lines, footpaths paler; yellow center lines on the big ones
	var asphalt := SurfaceTool.new(); asphalt.begin(Mesh.PRIMITIVE_TRIANGLES)
	var paths := SurfaceTool.new(); paths.begin(Mesh.PRIMITIVE_TRIANGLES)
	var park_paths := SurfaceTool.new(); park_paths.begin(Mesh.PRIMITIVE_TRIANGLES)
	var park_polys: Array[PackedVector2Array] = []
	for pk in D.parks: if pk.p.size() >= 3: park_polys.append(poly(pk.p))
	var lines := SurfaceTool.new(); lines.begin(Mesh.PRIMITIVE_TRIANGLES)
	var LEVEL := {"motorway": 0.05, "trunk": 0.05, "primary": 0.045, "secondary": 0.04, "tertiary": 0.035, "residential": 0.03, "unclassified": 0.03, "service": 0.025, "pedestrian": 0.02, "footway": 0.022}
	var car_spots: Array = []
	var fires: Array[Vector3] = []
	for rd in D.roads:
		var p := poly(rd.p)
		var k: String = rd.k
		var w: float = rd.w
		var foot := k in ["footway", "pedestrian"]
		var y: float = LEVEL.get(k, 0.03)
		var st := paths if foot else asphalt
		if foot and p.size() >= 2:      # a path through a park is gravel, not sidewalk slabs
			var mid := p[0].lerp(p[p.size() - 1], 0.5)
			for P in park_polys:
				if Geometry2D.is_point_in_polygon(mid, P): st = park_paths; break
		for i in p.size() - 1:
			var a := p[i]; var b := p[i + 1]
			var e := b - a; var L := e.length()
			if L < 0.05: continue
			var d := e / L; var s := Vector2(-d.y, d.x) * w / 2.0
			var ext := d * w * 0.35       # overlap at the joints
			_quad(st, a - ext + s, b + ext + s, b + ext - s, a - ext - s, y)
			if k in ["primary", "secondary", "trunk"] and L > 4.0:
				var s2 := Vector2(-d.y, d.x) * 0.12
				_quad(lines, a + d + s2, b - d + s2, b - d - s2, a + d - s2, y + 0.006)
			if k in ["primary", "secondary", "tertiary", "residential"] and L > 12.0 and rect.has_point(a):
				car_spots.append([a, b, w])
	_add(root, asphalt, Paint.ground("asphalt", 30.0), false)
	_add(root, paths, ground_mat(1, 1.5, "#93908a"), false)     # sidewalks and pedestrian streets: 1.5 m slabs
	_add(root, park_paths, ground_mat(2, 1.0, "#8d8170"), false)
	_add(root, lines, Paint.flat("#e8c33a", 0.8), false)

	if Game.args.has("timing"): print("  TIMING %-28s %d ms" % ["streets", Time.get_ticks_msec() - _t0]); _t0 = Time.get_ticks_msec()
	# buildings at their real heights, with a facade family each (brick walk-up, stone office, glass curtain wall, grid
	# tower, warehouse); the ones in the region are obstacles (and roofs for line of sight)
	var walls := SurfaceTool.new(); walls.begin(Mesh.PRIMITIVE_TRIANGLES); walls.set_custom_format(0, SurfaceTool.CUSTOM_RGBA_FLOAT)
	var roofs := SurfaceTool.new(); roofs.begin(Mesh.PRIMITIVE_TRIANGLES)
	var piers := SurfaceTool.new(); piers.begin(Mesh.PRIMITIVE_TRIANGLES)
	var near := rect.grow(500.0)
	var kit := KitBuildings.new(def.get("style", ""))     # real modular buildings in the region, if the map has a style set
	var n_in := 0
	for bi in D.buildings.size():
		var bd: Dictionary = D.buildings[bi]
		var p := poly(bd.p)
		if p.size() < 3: continue
		var h: float = maxf(4.0, float(bd.h)); var mh: float = float(bd.get("mh", 0.0))
		var bb := Rect2(p[0], Vector2.ZERO)
		for v in p: bb = bb.expand(v)
		var c := bb.get_center()
		var area := absf(_area(p))
		# small pavilions inside parks are low (the data gives some of them tower heights)
		if area < 1500.0 and h > 9.0 and _in_any(c, D.parks, true): h = 9.0
		var fam := _family(h, area, rng)
		var col := _family_color(fam, rng)
		var seed := rng.randf()
		var par := 0.0 if mh > 3.0 else (1.0 if h < 40.0 else 1.5)        # parapet above the roof
		_walls(walls, p, mh, h, h + par, fam, seed, col)
		if par > 0.0: _walls(walls, p, h, h, h + par, 5, seed, col.darkened(0.25), true)   # the parapet's inner face
		_flat(roofs, p, h + (bi % 5) * 0.015, Color(ROOF_COLS[bi % ROOF_COLS.size()]).lerp(col, 0.15))   # small steps: no flicker where roofs overlap
		# over the water (piers, ships at the museum piers): a deck under it instead of floating
		if mh < 1.0 and not _in_any(c, D.land, false):
			for q in Geometry2D.offset_polygon(p, 2.5):
				_flat(piers, q, 0.25, Color.WHITE)
				for i in q.size():
					var a2 := q[i]; var b2 := q[(i + 1) % q.size()]
					var e := b2 - a2; if e.length() < 0.05: continue
					var out := Vector3(e.y, 0, -e.x).normalized()
					_tri(piers, Vector3(a2.x, 0.25, a2.y), Vector3(b2.x, 0.25, b2.y), Vector3(b2.x, -2.0, b2.y), out, Color(0.7, 0.7, 0.7))
					_tri(piers, Vector3(a2.x, 0.25, a2.y), Vector3(b2.x, -2.0, b2.y), Vector3(a2.x, -2.0, a2.y), out, Color(0.7, 0.7, 0.7))
		if near.intersects(bb) and mh < 3.0: _roof_stuff(B, p, bb, area, h, fam, rng, kit if (kit.ok() and rect.intersects(bb)) else null)
		if kit.ok() and mh < 3.0 and h < 45.0 and fam in [0, 1, 4] and rect.intersects(bb) and not Game.args.has("nokit"): kit.building(p, h, fam, rng)
		if fam == 0 and h >= 10.0 and h < 40.0 and mh < 3.0 and rect.intersects(bb) and rng.randf() < 0.6: _fire_escape(B, p, h, rng)
		if rect.intersects(bb) and mh < 3.0:
			n_in += 1
			fill(grid, p, func(k): grid.block[k] = 1; grid.hgt[k] = maxf(grid.hgt[k], h))
	if not Game.args.has("nohinter"): _hinterland(D, root, walls, roofs, rng)          # the city goes on past the end of the data
	facade_mat = ShaderMaterial.new(); facade_mat.shader = load("res://shaders/facade.gdshader")
	roof_mat = ShaderMaterial.new(); roof_mat.shader = load("res://shaders/roof.gdshader")
	roof_mat.set_shader_parameter("gravel", Paint.texture("gravel"))
	_add(root, walls, facade_mat, true)
	if kit.ok(): kit.commit(root); kit_ref = kit
	else: kit_ref = null
	_add(root, roofs, roof_mat, true)
	_add(root, piers, Paint.ground("concrete", 8.0), true)

	if Game.args.has("timing"): print("  TIMING %-28s %d ms" % ["buildings", Time.get_ticks_msec() - _t0]); _t0 = Time.get_ticks_msec()
	# parked and burnt-out cars along the streets of the region
	# lines of cars along the curbs, like a city abandoned mid-day: both curbs on wide streets, one on narrow ones
	# (so armor still gets through), gaps here and there; a quarter of them burnt out, some still burning
	car_spots.shuffle()
	var parked := 0
	for c in car_spots:
		if parked >= 700: break
		var a: Vector2 = c[0]; var b: Vector2 = c[1]; var w: float = c[2]
		var L := a.distance_to(b); var d := (b - a) / L; var perp := Vector2(-d.y, d.x)
		var sides := [1.0, -1.0] if w >= 12.0 else [1.0 if rng.randf() < 0.5 else -1.0]
		for side in sides:
			var t := rng.randf_range(5.0, 9.0)
			while t < L - 5.0 and parked < 700:
				if rng.randf() < 0.62:
					var q := a + d * t + perp * float(side) * (w / 2.0 - 1.3)
					if grid.walkable(q.x, q.y):
						var wreck := rng.randf() < 0.1
						B.car(Maps.CIVS[rng.randi() % Maps.CIVS.size()], q.x, q.y, atan2(-d.y, d.x) + (PI if side < 0 else 0.0) + rng.randf_range(-0.05, 0.05), wreck)
						parked += 1
						if wreck and rng.randf() < 0.3: fires.append(Vector3(q.x, 0.5, q.y))      # some wrecks still burn
				t += rng.randf_range(5.8, 7.0)
	if Game.args.has("timing"): print("  TIMING %-28s %d ms" % ["cars", Time.get_ticks_msec() - _t0]); _t0 = Time.get_ticks_msec()
	StreetDetails.build(D, B, grid, rect, rng)
	var filled := 0 if Game.args.has("noprops") else StreetDetails.open_ground(D, def, B, grid, rect, rng)      # --noprops: without them (tests)
	if Game.args.has("timing"): print("  TIMING %-28s %d ms" % ["street details+open ground", Time.get_ticks_msec() - _t0]); _t0 = Time.get_ticks_msec()
	if def.has("ferry_slip") and def.fleet.has("ferry"): _ferry_slip(B, def)
	B.commit()
	if Game.args.has("timing"): print("  TIMING %-28s %d ms" % ["commit batches", Time.get_ticks_msec() - _t0]); _t0 = Time.get_ticks_msec()
	grid.build_wide()

	if Game.args.has("timing"): print("  TIMING %-28s %d ms" % ["build_wide", Time.get_ticks_msec() - _t0]); _t0 = Time.get_ticks_msec()
	_landmarks(D, root)
	var built := Maps.Built.new()
	var F: Dictionary = def.fob
	built.fires = fires
	built.def = def; built.grid = grid; built.fob = Vector3(F.x, 0, F.z); built.fob_r = F.r
	if Game.args.has("timing"): print("  TIMING %-28s %d ms" % ["landmarks", Time.get_ticks_msec() - _t0]); _t0 = Time.get_ticks_msec()
	built.fleet = Maps.build_fleet(def, root)
	print("OSM map %s: %d buildings drawn, %d in the region, %d roads, %d open spots filled, %d kit modules, grid %dx%d" % [def.name, D.buildings.size(), n_in, D.roads.size(), filled, kit.count, grid.w, grid.h])
	return built

static func _quad(st: SurfaceTool, a: Vector2, b: Vector2, c: Vector2, d: Vector2, y: float) -> void:
	_tri(st, Vector3(a.x, y, a.y), Vector3(b.x, y, b.y), Vector3(c.x, y, c.y), Vector3.UP, Color.WHITE)
	_tri(st, Vector3(a.x, y, a.y), Vector3(c.x, y, c.y), Vector3(d.x, y, d.y), Vector3.UP, Color.WHITE)

const BRICK := ["#8e4a36", "#9c5a44", "#7a3f30", "#a8684e", "#6e4a3a", "#b07a5a", "#8a5a48"]
const STONE := ["#c8b89a", "#b8a58e", "#cfc5b2", "#a89c8a", "#bfb3a0", "#d6cdb8", "#9a948a"]
const GLASS := ["#6f7c86", "#5d6b75", "#8a949c", "#4f5d66", "#7d8a86", "#9aa2a6"]
const GRID := ["#c9ccd0", "#a9b2bb", "#d6d2c8", "#8f9aa3", "#b8b0a2", "#c2c7cc"]
const WAREHOUSE := ["#8a5a44", "#9a8a74", "#7d7468", "#a39a88", "#6e6a62"]

## facade family by height and footprint: walk-ups are mostly brick, mid-rises stone or grid, towers glass, stone or grid
static func _family(h: float, area: float, rng: RandomNumberGenerator) -> int:
	var r := rng.randf()
	if h < 20.0:
		if area > 900.0 and h < 14.0 and r < 0.45: return 4
		return 0 if r < 0.7 else 1
	if h < 55.0: return 0 if r < 0.3 else (1 if r < 0.7 else 3)
	return 1 if r < 0.25 else (2 if r < 0.65 else 3)

static func _family_color(fam: int, rng: RandomNumberGenerator) -> Color:
	var pal: Array = [BRICK, STONE, GLASS, GRID, WAREHOUSE][fam]
	var c := Color(pal[rng.randi() % pal.size()])
	var j := rng.randf_range(-0.06, 0.06)
	return c.lightened(j) if j > 0.0 else c.darkened(-j)

static func _area(p: PackedVector2Array) -> float:
	var a := 0.0
	for i in p.size(): a += p[i].x * p[(i + 1) % p.size()].y - p[(i + 1) % p.size()].x * p[i].y
	return a * 0.5

static func _in_any(c: Vector2, polys: Array, park: bool) -> bool:
	for q in polys:
		var pts: Array = q.p if park else q
		if pts.size() >= 3 and Geometry2D.is_point_in_polygon(c, poly(pts)): return true
	return false

## the walls of one footprint from y0 to y1. Straight walls and curves made of short segments are "runs": u counts
## meters along the run, so windows are laid out per run (centered, with margins at the corners) and never stretch.
static func _walls(st: SurfaceTool, p: PackedVector2Array, y0: float, h: float, y1: float, fam: int, seed: float, col: Color, inward := false) -> void:
	var n := p.size()
	var sharp: Array[bool] = []
	for i in n:
		var d0 := (p[i] - p[(i - 1 + n) % n]).normalized(); var d1 := (p[(i + 1) % n] - p[i]).normalized()
		sharp.append(absf(d0.angle_to(d1)) > 0.45)
	var start := sharp.find(true)
	if start < 0: start = 0
	var runs: Array = []          # [[[edge index, u0], ...], run length]
	var cur: Array = []; var u := 0.0
	for k in n:
		var i := (start + k) % n
		if k > 0 and sharp[i]: runs.append([cur, u]); cur = []; u = 0.0
		cur.append([i, u]); u += p[i].distance_to(p[(i + 1) % n])
	runs.append([cur, u])
	for run in runs:
		var L: float = run[1]
		for e in run[0]:
			var i: int = e[0]; var u0: float = e[1]
			var a := p[i]; var b := p[(i + 1) % n]
			var len := a.distance_to(b)
			if len < 0.05: continue
			var out := Vector3(b.y - a.y, 0, -(b.x - a.x)).normalized() * (-1.0 if inward else 1.0)
			var cu := Color(L, h, fam, seed)
			var A0 := Vector3(a.x, y0, a.y); var B0 := Vector3(b.x, y0, b.y); var A1 := Vector3(a.x, y1, a.y); var B1 := Vector3(b.x, y1, b.y)
			_vf(st, [A0, B0, B1], [u0, u0 + len, u0 + len], out, col, cu)
			_vf(st, [A0, B1, A1], [u0, u0 + len, u0], out, col, cu)

## one triangle of a facade: normal, wall color, meters along the run (UV.x) and the building's data (CUSTOM0)
static func _vf(st: SurfaceTool, v: Array, us: Array, nrm: Vector3, col: Color, cu: Color) -> void:
	var order := [0, 1, 2]
	if ((v[1] as Vector3) - v[0]).cross((v[2] as Vector3) - v[0]).dot(nrm) > 0.0: order = [0, 2, 1]
	for k in order:
		st.set_normal(nrm); st.set_color(col); st.set_uv(Vector2(us[k], 0.0)); st.set_custom(0, cu); st.add_vertex(v[k])

## what stands on a roof: air-conditioning boxes, a stair bulkhead, NYC's wooden water tanks on the walk-ups and
## mid-rises, a mechanical floor and a mast on towers. Placed inside the footprint, merged with the scenery.
static func _roof_stuff(B: SceneryBuilder, p: PackedVector2Array, bb: Rect2, area: float, h: float, fam: int, rng: RandomNumberGenerator, kit: KitBuildings = null) -> void:
	if area < 80.0: return
	var inside := func(x: float, z: float, r: float) -> bool:
		for o in [Vector2(r, r), Vector2(-r, r), Vector2(r, -r), Vector2(-r, -r)]:
			if not Geometry2D.is_point_in_polygon(Vector2(x, z) + o, p): return false
		return true
	var spot := func(r: float) -> Vector2:
		for t in 12:
			var q := Vector2(rng.randf_range(bb.position.x, bb.end.x), rng.randf_range(bb.position.y, bb.end.y))
			if inside.call(q.x, q.y, r): return q
		return Vector2.INF
	var grey := Paint.flat("#8d8f8c", 0.8); var dark := Paint.flat("#5e605e", 0.8)
	for k in clampi(int(area / 250.0), 1, 4):
		var q: Vector2 = spot.call(2.5)
		if q.x == INF: continue
		if kit:      # the kit's air-conditioning unit, scaled up to a rooftop unit
			var sc := rng.randf_range(2.0, 3.2)
			kit.place("Prop_ACUnit", Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * sc), Vector3(q.x, h, q.y)))
			continue
		var sz := Vector3(rng.randf_range(1.6, 4.0), rng.randf_range(1.0, 2.2), rng.randf_range(1.4, 3.0))
		B.box(sz, grey if rng.randf() < 0.6 else dark, Vector3(q.x, h + sz.y / 2.0, q.y), rng.randf() * PI)
	if fam in [0, 1, 3] and h >= 14.0 and h < 90.0 and rng.randf() < 0.4:   # water tank on legs, conical cap
		var q: Vector2 = spot.call(3.0)
		if q.x != INF:
			var wood := Paint.flat("#6b5540", 0.9); var steel := Paint.flat("#3e3a36", 0.7)
			for o in [Vector2(1.4, 1.4), Vector2(-1.4, 1.4), Vector2(1.4, -1.4), Vector2(-1.4, -1.4)]:
				B.box(Vector3(0.25, 3.0, 0.25), steel, Vector3(q.x + o.x, h + 1.5, q.y + o.y))
			var tank := CylinderMesh.new(); tank.top_radius = 2.1; tank.bottom_radius = 2.1; tank.height = 4.2; tank.radial_segments = 10
			B.add_mesh(tank, Transform3D(Basis(), Vector3(q.x, h + 5.1, q.y)), wood)
			var cap := CylinderMesh.new(); cap.top_radius = 0.1; cap.bottom_radius = 2.3; cap.height = 1.4; cap.radial_segments = 10
			B.add_mesh(cap, Transform3D(Basis(), Vector3(q.x, h + 7.9, q.y)), steel)
	if h >= 60.0:     # towers: a mechanical floor and a mast
		var w := bb.size * 0.4
		var q := bb.get_center()
		if inside.call(q.x, q.y, minf(w.x, w.y) * 0.5):
			B.box(Vector3(w.x, rng.randf_range(4.0, 7.0), w.y), dark, Vector3(q.x, h + 2.5, q.y))
			if rng.randf() < 0.5:
				var mast := CylinderMesh.new(); mast.top_radius = 0.15; mast.bottom_radius = 0.35; mast.height = rng.randf_range(10, 25); mast.radial_segments = 5
				B.add_mesh(mast, Transform3D(Basis(), Vector3(q.x, h + 5.0 + mast.height / 2.0, q.y)), dark)
	elif area > 150.0 and rng.randf() < 0.6:   # stair bulkhead
		var q: Vector2 = spot.call(2.0)
		if q.x != INF: B.box(Vector3(3.0, 2.8, 3.0), Paint.flat("#7a6e62", 0.9), Vector3(q.x, h + 1.4, q.y))

## a ferry slip where the ferry docks: two finger piers on pilings reaching toward the boat, a canopy over the landing
## with a sign board, bollards along the edge, so the terminal reads as one without the objective text
static func _ferry_slip(B: SceneryBuilder, def: Dictionary) -> void:
	var s := Vector2(def.ferry_slip[0], def.ferry_slip[1]); var f := Vector2(def.fleet.ferry[0], def.fleet.ferry[1])
	var d := (f - s).normalized() if f.distance_to(s) > 1.0 else Vector2(0, 1)
	var side := Vector2(-d.y, d.x); var yaw := atan2(-d.y, d.x)
	var deck := Paint.flat("#7a6a56", 0.9); var pile := Paint.flat("#3e3630", 0.9); var steel := Paint.flat("#2e3a4a", 0.6)
	for k in [-1.0, 1.0]:
		var c: Vector2 = s + d * 18.0 + side * float(k) * 10.0
		B.box(Vector3(34.0, 0.5, 3.0), deck, Vector3(c.x, 0.45, c.y), yaw)
		for t in range(-16, 17, 4):
			var q: Vector2 = c + d * float(t) + side * float(k) * 1.6
			B.box(Vector3(0.5, 3.2, 0.5), pile, Vector3(q.x, -0.6, q.y))
	var h := s - d * 4.0                                    # the canopy over the landing, on land
	for o in [Vector2(-7, -5), Vector2(7, -5), Vector2(-7, 5), Vector2(7, 5)]:
		var q: Vector2 = h + d * float(o.x) + side * float(o.y)
		B.box(Vector3(0.35, 6.0, 0.35), steel, Vector3(q.x, 3.0, q.y))
	B.box(Vector3(17.0, 0.4, 13.0), steel, Vector3(h.x, 6.2, h.y), yaw)
	var sign := h + d * 6.6
	B.box(Vector3(0.2, 1.4, 9.0), Paint.flat("#1f4f8a", 0.5), Vector3(sign.x, 7.2, sign.y), yaw)
	B.box(Vector3(0.22, 0.25, 8.4), Paint.flat("#e8e6de", 0.6), Vector3(sign.x, 7.35, sign.y), yaw)
	for t in range(-12, 13, 4):
		var q := s + side * float(t) + d * 0.8
		B.box(Vector3(0.45, 0.7, 0.45), pile, Vector3(q.x, 0.35, q.y))

## The coastline reaches much farther than the building data, so around every map lay kilometres of bare land: a
## flat plane to the horizon. Every land cell outside the area with building data (and, past the end of the land
## data, a strip where land runs into its edge) becomes a plain city block: dark street ground, two to four
## buildings, heights taken from the data, the same facade shader and roofs. Not playable, not on the grid: the
## skyline around the battle.
const HINTER := 1600.0

static func _hinterland(D: Dictionary, root: Node3D, walls: SurfaceTool, roofs: SurfaceTool, rng: RandomNumberGenerator) -> void:
	var lb := Rect2(); var first := true
	for L in D.land:
		for v in L:
			if first: lb = Rect2(v[0], v[1], 0, 0); first = false
			else: lb = lb.expand(Vector2(v[0], v[1]))
	if first: return
	var bb := Rect2(); first = true                       # where the building data is
	var hs: Array[float] = []
	for b in D.buildings:
		hs.append(float(b.h))
		for v in b.p:
			if first: bb = Rect2(v[0], v[1], 0, 0); first = false
			else: bb = bb.expand(Vector2(v[0], v[1]))
	bb = bb.grow(-40.0)                                   # the data thins out toward its edge
	hs.sort()
	var h_med: float = hs[hs.size() / 2] if hs.size() > 0 else 15.0
	var h_hi: float = hs[int(hs.size() * 0.9)] if hs.size() > 0 else 40.0
	var lands: Array[PackedVector2Array] = []
	for L in D.land: lands.append(poly(L))
	var on_land := func(q: Vector2) -> bool:
		for P in lands: if Geometry2D.is_point_in_polygon(q, P): return true
		return false
	var ground := SurfaceTool.new(); ground.begin(Mesh.PRIMITIVE_TRIANGLES)
	var BLOCK := 90.0; var STREET := 16.0; var cell := BLOCK + STREET
	var area := lb.grow(HINTER)
	var n_b := 0
	var z := area.position.y
	while z < area.end.y:
		var x := area.position.x
		while x < area.end.x:
			var c := Vector2(x + cell * 0.5, z + cell * 0.5)
			x += cell
			if bb.has_point(c): continue
			var land := false
			if lb.has_point(c): land = on_land.call(c)
			else:       # past the land data: land if the nearest point on its edge is land
				var e := Vector2(clampf(c.x, lb.position.x + 30.0, lb.end.x - 30.0), clampf(c.y, lb.position.y + 30.0, lb.end.y - 30.0))
				land = on_land.call(e) and c.distance_to(e) < HINTER * rng.randf_range(0.6, 1.0)
			if not land: continue
			var dist := maxf(0.0, maxf(maxf(bb.position.x - c.x, c.x - bb.end.x), maxf(bb.position.y - c.y, c.y - bb.end.y)))
			var hk := lerpf(h_hi, h_med * 0.7, clampf(dist / 2500.0, 0.0, 1.0))
			var a := c - Vector2(cell, cell) * 0.5
			_quad(ground, a, a + Vector2(cell, 0), a + Vector2(cell, cell), a + Vector2(0, cell), -0.02)
			var k := rng.randi_range(2, 4); var w := BLOCK / k
			for i in k:
				var x0 := c.x - BLOCK * 0.5 + w * i + 1.5; var z0 := c.y - BLOCK * 0.5 + rng.randf_range(2.0, 8.0)
				var dep := rng.randf_range(30.0, BLOCK - 10.0)
				var fp := PackedVector2Array([Vector2(x0, z0), Vector2(x0, z0 + dep), Vector2(x0 + w - 3.0, z0 + dep), Vector2(x0 + w - 3.0, z0)])
				var h := maxf(8.0, hk * rng.randf_range(0.4, 1.5))
				var fam := _family(h, w * dep, rng)
				_walls(walls, fp, 0.0, h, h + 1.0, fam, rng.randf(), _family_color(fam, rng))
				_flat(roofs, fp, h, Color(ROOF_COLS[rng.randi() % ROOF_COLS.size()]))
				n_b += 1
		z += cell
	_add(root, ground, Paint.ground("asphalt", 30.0), false)
	print("hinterland: %d buildings around the data" % n_b)

## ground surfaces drawn in world space (shaders/ground.gdshader): 0 grass, 1 paving slabs of `slab` m, 2 gravel
static func ground_mat(mode: int, slab := 1.5, col := "#8a8882") -> ShaderMaterial:
	var key := "gm_%d_%s_%s" % [mode, slab, col]
	if not _mats.has(key):
		var m := ShaderMaterial.new(); m.shader = load("res://shaders/ground.gdshader")
		m.set_shader_parameter("mode", mode); m.set_shader_parameter("slab", slab); m.set_shader_parameter("base", Color(col))
		_mats[key] = m
	return _mats[key]

## buildings between the camera and focus turn see-through within radius r (0: off)
static func see_through_at(cam: Vector3, focus: Vector3, r: float) -> void:
	for m in [facade_mat, roof_mat]:
		if m:
			m.set_shader_parameter("cut_cam", cam); m.set_shader_parameter("cut_focus", focus); m.set_shader_parameter("cut_r", r)
	if kit_ref: kit_ref.see_through(cam, focus, r)

## a fire escape on the longest wall of a brick walk-up: a landing at every floor from the second up, railings,
## and the ladders between them (iron, black)
static func _fire_escape(B: SceneryBuilder, p: PackedVector2Array, h: float, rng: RandomNumberGenerator) -> void:
	var best := 0; var bl := 0.0
	for i in p.size():
		var l := p[i].distance_to(p[(i + 1) % p.size()])
		if l > bl: bl = l; best = i
	if bl < 8.0: return
	var a := p[best]; var b := p[(best + 1) % p.size()]
	var d := (b - a) / bl; var out := Vector2(d.y, -d.x)
	var c := a.lerp(b, rng.randf_range(0.3, 0.7)) + out * 0.65
	var yaw := atan2(-d.y, d.x)
	var iron := Paint.flat("#1e1e1f", 0.6)
	var y := 4.2 + 3.4
	while y < h - 1.5:
		B.box(Vector3(3.6, 0.08, 1.2), iron, Vector3(c.x, y, c.y), yaw)
		var rail := c + out * 0.58
		B.box(Vector3(3.6, 0.05, 0.05), iron, Vector3(rail.x, y + 0.95, rail.y), yaw)
		for e in [-1.75, 1.75]:
			var q := rail + d * float(e)
			B.box(Vector3(0.05, 0.95, 0.05), iron, Vector3(q.x, y + 0.48, q.y))
		var lad := c + d * 1.0                             # the ladder to the next landing, slanted
		B.box(Vector3(0.12, 3.6, 0.5), iron, Vector3(lad.x, y + 1.7, lad.y), yaw + 0.0)
		y += 3.4

static func _add(root: Node3D, st: SurfaceTool, mat: Material, shadows: bool) -> void:
	var mesh := st.commit()
	if mesh.get_surface_count() == 0: return
	var mi := MeshInstance3D.new(); mi.mesh = mesh; mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(mi)

## landmarks on the horizon at their real places (Millennium Dawn models): the Statue of Liberty, the Empire State
## Building. Far beyond the fog, so they carry their own haze instead (half the way to the sky color).
const LANDMARKS := [["md_liberty", 40.68925, -74.04450, 150.0, 19.22, 0.6], ["md_empire", 40.74844, -73.98566, 443.0, 19.25, 0.5]]

static func _landmarks(D: Dictionary, root: Node3D) -> void:
	var o: Array = D.origin
	var kx := cos(deg_to_rad(float(o[0]))) * 111320.0
	var haze := Color("#9fb0b8")
	for L in LANDMARKS:
		var n := Models.instance(L[0])
		n.scale = Vector3.ONE * (float(L[3]) / float(L[4]))
		n.position = Vector3((float(L[2]) - float(o[1])) * kx, 0.0, -(float(L[1]) - float(o[0])) * 110540.0)
		n.rotation.y = L[5]
		for mi in Models.meshes_of(n):
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			for k in mi.mesh.get_surface_count():
				var m := mi.mesh.surface_get_material(k) as StandardMaterial3D
				if m == null: continue
				var d := m.duplicate() as StandardMaterial3D
				d.disable_fog = true; d.metallic = 0.0; d.roughness = 1.0
				d.albedo_color = Color(0.5, 0.5, 0.5); d.emission_enabled = true; d.emission = haze * 0.45
				mi.set_surface_override_material(k, d)
		root.add_child(n)
