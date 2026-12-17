## Scenery builder in the look-test style: gable-roofed houses with fenced yards, low shops, broadleaf trees,
## lamps, power lines, parked or burnt-out cars. Static pieces are merged per material at the end (one draw call each).
## Builders register obstacles on the navigation grid.
class_name SceneryBuilder
extends RefCounted

var root: Node3D
var grid: NavGrid
var rng := RandomNumberGenerator.new()
var _batches := {}   # Material -> SurfaceTool

const ROOFS := ["#a65a40", "#7c6650", "#64615c", "#9a5a3e", "#585a5e"]
const WALLS := ["#d8cfb9", "#c9c2b0", "#b8b4a6", "#d6c7a6", "#bfb6a0"]
const SHOPS := ["#c4b8a2", "#b7ad9b", "#bfb19a"]

func _init(parent: Node3D, g: NavGrid, seed: int) -> void:
	root = parent; grid = g; rng.seed = seed

func r(a: float, b: float) -> float: return rng.randf_range(a, b)
func chance(p: float) -> bool: return rng.randf() < p

# ---------- batching
func add_mesh(mesh: Mesh, xf: Transform3D, mat: Material = null) -> void:
	for s in mesh.get_surface_count():
		var m: Material = mat if mat else mesh.surface_get_material(s)
		if not _batches.has(m):
			var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES); _batches[m] = st
		_batches[m].append_from(mesh, s, xf)

func commit() -> void:
	for m in _batches:
		var st: SurfaceTool = _batches[m]
		var mi := MeshInstance3D.new()
		mi.mesh = st.commit(); mi.material_override = m
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		root.add_child(mi)
	_batches.clear()

# a ground-level plane (not batched: each has its own texture scale), lying on y
func ground(w: float, d: float, mat: Material, x: float, z: float, y := 0.0) -> void:
	var pm := PlaneMesh.new(); pm.size = Vector2(w, d)
	var mi := MeshInstance3D.new(); mi.mesh = pm; mi.material_override = mat
	mi.position = Vector3(x, y, z); mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(mi)

func flat_strip(w: float, d: float, mat: Material, x: float, z: float, y: float) -> void:
	var pm := PlaneMesh.new(); pm.size = Vector2(w, d)
	add_mesh(pm, Transform3D(Basis(), Vector3(x, y, z)), mat)

func box(size: Vector3, mat: Material, pos: Vector3, yaw := 0.0) -> void:
	var bm := BoxMesh.new(); bm.size = size
	add_mesh(bm, Transform3D(Basis(Vector3.UP, yaw), pos), mat)

# a box whose four walls each show the whole texture once (windows and door), top and bottom plain
static func _walls_mesh(w: float, h: float, d: float) -> ArrayMesh:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var hw := w / 2.0; var hd := d / 2.0
	var faces := [ # corners bottom-left, bottom-right, top-right, top-left (seen from outside), normal
		[Vector3(-hw, 0, hd), Vector3(hw, 0, hd), Vector3(hw, h, hd), Vector3(-hw, h, hd), Vector3(0, 0, 1)],
		[Vector3(hw, 0, -hd), Vector3(-hw, 0, -hd), Vector3(-hw, h, -hd), Vector3(hw, h, -hd), Vector3(0, 0, -1)],
		[Vector3(hw, 0, hd), Vector3(hw, 0, -hd), Vector3(hw, h, -hd), Vector3(hw, h, hd), Vector3(1, 0, 0)],
		[Vector3(-hw, 0, -hd), Vector3(-hw, 0, hd), Vector3(-hw, h, hd), Vector3(-hw, h, -hd), Vector3(-1, 0, 0)],
	]
	for f in faces:
		var uv := [Vector2(0, 1), Vector2(1, 1), Vector2(1, 0), Vector2(0, 0)]
		for i in [0, 2, 1, 0, 3, 2]:
			st.set_normal(f[4]); st.set_uv(uv[i]); st.add_vertex(f[i])
	return st.commit()

# a gable roof along the house's width (x), ridge height rh, overhanging the walls
static func _roof_mesh(w: float, d: float, rh: float) -> ArrayMesh:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var hw := w / 2.0 + 0.4; var hd := d / 2.0 + 0.5
	for s in [-1.0, 1.0]:
		var eave_a := Vector3(-hw, 0, s * hd); var eave_b := Vector3(hw, 0, s * hd)
		var ridge_a := Vector3(-hw, rh, 0); var ridge_b := Vector3(hw, rh, 0)
		var nrm := Vector3(0, hd, s * rh).normalized()
		var quad := [eave_a, eave_b, ridge_b, ridge_a] if s > 0 else [eave_b, eave_a, ridge_a, ridge_b]
		var uv := [Vector2(0, 1), Vector2(w / 6.0, 1), Vector2(w / 6.0, 0), Vector2(0, 0)]
		for i in [0, 2, 1, 0, 3, 2]:
			st.set_normal(nrm); st.set_uv(uv[i]); st.add_vertex(quad[i])
	for s in [-1.0, 1.0]: # gable ends
		var tri := [Vector3(s * (hw - 0.4), 0, -hd + 0.5), Vector3(s * (hw - 0.4), 0, hd - 0.5), Vector3(s * (hw - 0.4), rh, 0)]
		if s < 0: tri = [tri[1], tri[0], tri[2]]
		for v in [0, 2, 1]:
			st.set_normal(Vector3(s, 0, 0)); st.set_uv(Vector2(0.5, 0.5)); st.add_vertex(tri[v])
	return st.commit()

# ---------- scenery
## rot 0: front (driveway) to +z; rot PI: front to -z. Fenced yard behind.
func house(x: float, z: float, w: float, d: float, h: float, wall: String, roof: String, rot: float, yd := 7.0) -> void:
	var b := Basis(Vector3.UP, rot); var o := Vector3(x, 0, z)
	add_mesh(_walls_mesh(w, h, d), Transform3D(b, o), Paint.wall(wall))
	add_mesh(_roof_mesh(w, d, h * 0.5), Transform3D(b, o + Vector3(0, h, 0)), Paint.roof(roof))
	box(Vector3(0.8, 1.6, 0.8), Paint.flat("#8a4c38"), o + b * Vector3(w * 0.25, h * 1.4, d * 0.15), rot)
	var fence := Paint.flat("#8a7a62")
	var fz := -d / 2.0 - yd
	for f in [[0.0, fz, w + 2.0, 0.12], [-(w / 2.0 + 1.0), -d / 2.0 - yd / 2.0, 0.12, yd], [w / 2.0 + 1.0, -d / 2.0 - yd / 2.0, 0.12, yd]]:
		box(Vector3(f[2], 1.3, f[3]), fence, o + b * Vector3(f[0], 0.65, f[1]), rot)
	var dw := PlaneMesh.new(); dw.size = Vector2(3, 6)
	add_mesh(dw, Transform3D(b, o + b * Vector3(w / 2.0 + 2.2, 0.015, d / 2.0 - 1.0)), Paint.flat("#8f8d88"))
	grid.solid(x - w / 2.0, z - d / 2.0, x + w / 2.0, z + d / 2.0, h * 1.4)

func shop(x: float, z: float, w: float, d: float, h: float, wall: String, top: String) -> void:
	box(Vector3(w, h, d), Paint.flat(wall, 0.9), Vector3(x, h / 2.0, z))
	box(Vector3(w + 0.4, 0.4, d + 0.4), Paint.flat(top), Vector3(x, h + 0.2, z))
	for i in 3: box(Vector3(1.6, 1, 1.6), Paint.flat("#9a9c98"), Vector3(x - w / 3.0 + i * w / 3.0, h + 0.9, z + (2.0 if i % 2 else -2.0)))
	var win := Paint.flat("#2c3640", 0.3)
	for p in [[x, z + d / 2.0 + 0.03, w * 0.86, 0.05], [x, z - d / 2.0 - 0.03, w * 0.86, 0.05], [x + w / 2.0 + 0.03, z, 0.05, d * 0.86], [x - w / 2.0 - 0.03, z, 0.05, d * 0.86]]:
		box(Vector3(p[2], 1.8, p[3]), win, Vector3(p[0], 2.2, p[1]))
		if h > 7.0: box(Vector3(p[2], 1.8, p[3]), win, Vector3(p[0], 5.6, p[1]))
	grid.solid(x - w / 2.0, z - d / 2.0, x + w / 2.0, z + d / 2.0, h)

const LEAVES := [["#3f5a2a", "#4f6b31"], ["#4a6430", "#5a7638"], ["#36502a", "#44602f"], ["#55683a", "#667a44"]]

## a street or park tree, one of three kinds so rows and parks don't repeat: a broad oak, a tall London plane with a
## pale trunk and a flat crown, or a narrow linden. Lower clumps are darker (the crown shades itself).
func oak(x: float, z: float, rad := 3.0) -> void:
	var kind := rng.randi() % 3
	var pal: Array = LEAVES[rng.randi() % LEAVES.size()]
	var trunk_h: float = [2.6, 3.8, 2.2][kind] * r(0.9, 1.15)
	var trunk := CylinderMesh.new(); trunk.top_radius = 0.26; trunk.bottom_radius = 0.4; trunk.height = trunk_h; trunk.radial_segments = 6
	add_mesh(trunk, Transform3D(Basis(Vector3.FORWARD, r(-0.05, 0.05)), Vector3(x, trunk_h / 2.0, z)), Paint.flat(["#6f604a", "#9a907c", "#5e5244"][kind]))
	var n: int = [6, 5, 4][kind]
	for i in n:
		var s := SphereMesh.new(); var rr := rad * r(0.55, 0.85); s.radius = rr; s.height = rr * 2.0; s.radial_segments = 5; s.rings = 3
		var off := Vector3(r(-0.6, 0.6) * rad, r(0, 0.8) * rad, r(-0.6, 0.6) * rad)
		var sc := Vector3.ONE
		match kind:
			1: off.y *= 0.5; off.x *= 1.25; off.z *= 1.25; sc = Vector3(1.15, 0.7, 1.15)      # plane: wide and flat
			2: off.x *= 0.45; off.z *= 0.45; off.y = (float(i) / n) * rad * 1.6; sc = Vector3(0.8, 1.1, 0.8)   # linden: stacked, narrow
		var col := Color(pal[i % 2])
		if off.y < rad * 0.35: col = col.darkened(0.18)
		add_mesh(s, Transform3D(Basis(Vector3.UP, r(0, TAU)).scaled(sc), Vector3(x, trunk_h + 0.8 + off.y, z) + Vector3(off.x, 0, off.z)), Paint.flat(col.to_html(false)))

func lamp(x: float, z: float, side: float) -> void:
	var metal := Paint.flat("#55595c", 0.6)
	var pole := CylinderMesh.new(); pole.top_radius = 0.08; pole.bottom_radius = 0.1; pole.height = 7.0; pole.radial_segments = 6
	add_mesh(pole, Transform3D(Basis(), Vector3(x, 3.5, z)), metal)
	box(Vector3(0.1, 0.1, 1.8), metal, Vector3(x, 6.95, z - side * 0.9))
	box(Vector3(0.35, 0.15, 0.6), metal, Vector3(x, 6.85, z - side * 1.7))

func power_line(z: float, ax: float, bx: float, skip: Callable) -> void:
	var poles: Array[float] = []
	var mat := Paint.flat("#6e6558")
	var x := ax
	while x <= bx:
		if not skip.call(x):
			var p := CylinderMesh.new(); p.top_radius = 0.13; p.bottom_radius = 0.17; p.height = 10.0; p.radial_segments = 6
			add_mesh(p, Transform3D(Basis(), Vector3(x, 5, z)), mat)
			box(Vector3(0.15, 0.15, 2.4), mat, Vector3(x, 9.3, z))
			poles.append(x)
		x += 30.0
	var wire := ImmediateMesh.new(); var wm := Paint.flat("#2a2a2a")
	wire.surface_begin(Mesh.PRIMITIVE_LINES, wm)
	for i in poles.size() - 1:
		for dz in [-1.0, 0.0, 1.0]:
			for k in 12:
				for kk in [k, k + 1]:
					var t := float(kk) / 12.0
					wire.surface_add_vertex(Vector3(lerpf(poles[i], poles[i + 1], t), 9.25 - sin(t * PI) * 0.8, z + dz))
	wire.surface_end()
	var mi := MeshInstance3D.new(); mi.mesh = wire; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; root.add_child(mi)

## a parked or burnt-out city car from the model library: merged into the scenery and an obstacle
func car(model: String, x: float, z: float, yaw: float, wreck := false) -> void:
	var inst: Node3D = Models.instance(model)
	inst.transform = Transform3D(Basis(Vector3.UP, yaw), Vector3(x, 0, z))
	var aabb := AABB(); var first := true
	for mi in Models.meshes_of(inst):
		var xf: Transform3D = inst.transform * Models.local_xform(inst, mi)
		for s in mi.mesh.get_surface_count():
			var mat: Material = mi.get_active_material(s)
			if wreck: mat = Models.burnt(mat)
			if not _batches.has(mat):
				var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES); _batches[mat] = st
			_batches[mat].append_from(mi.mesh, s, xf)
		var bb: AABB = xf * mi.mesh.get_aabb()
		aabb = bb if first else aabb.merge(bb); first = false
	inst.free()
	grid.solid(aabb.position.x, aabb.position.z, aabb.end.x, aabb.end.z, aabb.end.y)
