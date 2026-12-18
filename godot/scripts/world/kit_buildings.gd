## Real buildings from a modular kit (a "style set", named by the map definition's "style"; "nyc" = Quaternius'
## Downtown City MegaKit, CC0, godot/assets/kit_nyc). Inside the playable region, every low and mid-rise OSM
## building gets its walls covered in kit modules: a shop or door front on the ground floor, a window module per
## 2 or 4 m on every 3 m floor above, a cornice on top. The modules stand just outside the procedural facade, which
## stays as the filler for odd corners and as the look of everything farther away (and of any city without a kit).
## Every module type is drawn as one MultiMesh, so thousands of pieces cost a few dozen draw calls.
class_name KitBuildings
extends RefCounted

const DIR := {"nyc": "res://assets/kit_nyc/"}
const MAX_MODULES := 200000

## facade styles of the "nyc" set: upper-floor modules (wide ones first), plain filler, ground floor, cornice
const NYC_STYLES := [
	{"upper": ["Brick_Window_Square_Single"], "plain": "Brick_Plain_3", "ground": ["Trim_FirstFloor_Window_001", "Metal_FirstFloor_Window"], "cornice": "Cornice_Brick_Center", "every_plain": 4},
	{"upper": ["Brick_RedWhite_DoubleWindow", "Brick_Window_Square_Single"], "plain": "Brick_Plain_3", "ground": ["Metal_FirstFloor_Window", "Trim_FirstFloor_Window_001"], "cornice": "Cornice_Trim_Center", "every_plain": 0},
	{"upper": ["Brick_Window_CurvedDouble", "Brick_Window_Square_Single"], "plain": "Brick_Plain_3", "ground": ["Trim_FirstFloor_Window_001"], "cornice": "Cornice_Brick_Center", "every_plain": 0},
	{"upper": ["Brick_Inset_Window", "Brick_Window_Square_Single"], "plain": "Brick_Plain_3", "ground": ["Trim_FirstFloor_Window_001", "Metal_FirstFloor_Window"], "cornice": "Cornice_Trim_Center", "every_plain": 3},
	{"upper": ["Metal_Window"], "plain": "Metal_Plain_3", "ground": ["Metal_FirstFloor_Window"], "cornice": "Cornice_Metal_Center", "every_plain": 0},
	{"upper": ["Trim_Window"], "plain": "Trim_Plain_3", "ground": ["Trim_FirstFloor_Window_001"], "cornice": "Cornice_Trim_Center", "every_plain": 0},
]

var dir := ""
var meshes := {}        # module name -> [Mesh, width in m]
var placed := {}        # module name -> Array[Transform3D]
var count := 0

func _init(style: String) -> void:
	dir = DIR.get(style, "")

func ok() -> bool: return dir != ""

func _module(name: String) -> Array:
	if not meshes.has(name):
		var ps: PackedScene = load(dir + name + ".gltf")
		var mesh: Mesh = null
		if ps:
			var inst := ps.instantiate()
			for mi in Models.meshes_of(inst):     # the importer keeps materials on the node: move them onto a copy of the mesh
				mesh = mi.mesh.duplicate()
				for k in mesh.get_surface_count(): mesh.surface_set_material(k, mi.get_active_material(k))
				break
			inst.free()
		if mesh: _fix(mesh)
		meshes[name] = [mesh, roundf(mesh.get_aabb().size.x) if mesh else 2.0]
	return meshes[name]

## the kit's vertex colors are masks for its own shaders (wear, tint): as albedo they turn red brick beige, so they
## are switched off; the plain grey "fake interior" behind the glass becomes a dark room, the glass dark and solid
static var _fixed := {}
func _fix(mesh: Mesh) -> void:
	for s in mesh.get_surface_count():
		var m := mesh.surface_get_material(s) as BaseMaterial3D     # the importer makes ORMMaterial3D
		if m == null or _fixed.has(m): continue
		_fixed[m] = true
		m.vertex_color_use_as_albedo = false
		var n := m.resource_name.to_lower()
		if n.contains("fakeinterior"): m.albedo_color = Color(0.09, 0.08, 0.075); m.albedo_texture = null
		elif n.contains("glass"):
			m.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED; m.albedo_color = Color(0.16, 0.2, 0.24); m.roughness = 0.12; m.metallic = 0.3


## cover one building's walls (footprint p, roof height h); fam picks the style family (brick for walk-ups,
## metal/trim for offices)
func building(p: PackedVector2Array, h: float, fam: int, rng: RandomNumberGenerator) -> void:
	if count >= MAX_MODULES or h < 6.0: return
	var pool: Array = [0, 1, 2, 3] if fam in [0, 4] else [1, 3]      # brick only: the pale stone and metal sets read plainer than the shader
	var S: Dictionary = NYC_STYLES[pool[rng.randi() % pool.size()]]
	var floors := int(floor(h / 3.0))
	var ground: String = S.ground[rng.randi() % S.ground.size()]
	for i in p.size():
		var a := p[i]; var b := p[(i + 1) % p.size()]
		var L := a.distance_to(b)
		if L < 2.0: continue
		var d := (b - a) / L
		var out := Vector3(d.y, 0, -d.x)                       # outward, the same side the facade walls face
		var basis := Basis(Vector3(-d.x, 0, -d.y), Vector3.UP, out)
		# lay the wall out once (the same column pattern on every floor, as real facades are)
		var cols: Array = []                                   # [module index into upper list or -1 plain, width, center u]
		var u := 0.0; var k := 0
		var plan: Array = []
		while L - u >= 2.0:
			var wide: String = S.upper[0]
			var w: float = _module(wide)[1]
			var name: String = wide if (w <= L - u) else S.upper[-1]
			if int(S.every_plain) > 0 and k % int(S.every_plain) == int(S.every_plain) - 1: name = S.plain
			w = _module(name)[1]
			if w > L - u: name = S.plain; w = 2.0
			plan.append([name, w]); u += w; k += 1
		var start := (L - u) * 0.5
		var x := start
		for c in plan:
			var w: float = c[1]
			var cu := x + w * 0.5
			x += w
			var pos2 := a + d * cu
			for f in floors:
				var name: String = c[0]
				if f == 0:
					if w > 2.0: continue                       # ground floor: 2 m shop modules only
					name = ground
				_put(name, Transform3D(basis, Vector3(pos2.x, f * 3.0, pos2.y) + out * 0.04))
			if f_ok(floors, h):
				var cw: float = _module(S.cornice)[1]
				var n := int(round(w / cw))
				for j in n:
					var q := a + d * (cu - w * 0.5 + cw * (j + 0.5))
					_put(S.cornice, Transform3D(basis, Vector3(q.x, floors * 3.0, q.y) + out * 0.04))
			# a ground floor wider module slot: fill with two shop modules
			if w > 2.0:
				for j in 2:
					var q := a + d * (cu - w * 0.5 + 1.0 + j * 2.0)
					_put(ground, Transform3D(basis, Vector3(q.x, 0.0, q.y) + out * 0.04))

func f_ok(floors: int, h: float) -> bool: return floors * 3.0 + 0.9 <= h + 1.5

## a single kit piece anywhere (props: rooftop units, planters)
func place(name: String, xf: Transform3D) -> void: _put(name, xf)

func _put(name: String, xf: Transform3D) -> void:
	if count >= MAX_MODULES: return
	if _module(name)[0] == null: return
	if not placed.has(name): placed[name] = []
	placed[name].append(xf); count += 1

## one MultiMesh per module type and 200 m tile, each drawn only within 500 m of the camera: close up the kit,
## farther away the procedural facade underneath (cheap level of detail)
const TILE := 200.0
var by_tile := {}          # tile -> [[MultiMesh, transforms], ...] (for the see-through)
var hidden: Array = []     # [MultiMesh, index, transform] hidden right now
var last_focus := Vector3.INF
const SHOW_WITHIN := 500.0

func commit(root: Node3D) -> void:
	var tiles := {}       # [name, tile] -> Array[Transform3D]
	for name in placed:
		for xf: Transform3D in placed[name]:
			var key := [name, Vector2i(floori(xf.origin.x / TILE), floori(xf.origin.z / TILE))]
			if not tiles.has(key): tiles[key] = []
			tiles[key].append(xf)
	for key in tiles:
		var xs: Array = tiles[key]
		var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.mesh = meshes[key[0]][0]
		mm.instance_count = xs.size()
		for i in xs.size(): mm.set_instance_transform(i, xs[i])
		if not by_tile.has(key[1]): by_tile[key[1]] = []
		by_tile[key[1]].append([mm, xs])
		var mi := MultiMeshInstance3D.new(); mi.multimesh = mm
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		mi.visibility_range_end = SHOW_WITHIN; mi.visibility_range_end_margin = 40.0
		mi.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_DISABLED
		root.add_child(mi)

## the see-through for kit walls: modules inside the cut (the same cylinder from the camera toward its focus as
## shaders/cut.gdshaderinc) are hidden, so the procedural wall behind them shows its checker; restored once the
## camera looks elsewhere. Only the tiles around the focus are checked, and only when the focus has moved.
func see_through(cam: Vector3, focus: Vector3, r: float) -> void:
	if focus.distance_to(last_focus) < 1.5 and r > 0.0: return
	last_focus = focus
	for h in hidden: (h[0] as MultiMesh).set_instance_transform(h[1], h[2])
	hidden.clear()
	if r <= 0.0: return
	var d := focus - cam; var L := d.length()
	if L < 1.0: return
	var dir := d / L
	var t0 := Vector2i(floori((focus.x - r) / TILE), floori((focus.z - r) / TILE))
	var t1 := Vector2i(floori((focus.x + r) / TILE), floori((focus.z + r) / TILE))
	for tx in range(t0.x - 1, t1.x + 2):
		for tz in range(t0.y - 1, t1.y + 2):
			for e in by_tile.get(Vector2i(tx, tz), []):
				var mm: MultiMesh = e[0]; var xs: Array = e[1]
				for i in xs.size():
					var o: Vector3 = (xs[i] as Transform3D).origin + Vector3(0, 1.5, 0)
					var t := (o - cam).dot(dir)
					if t < 1.0 or t > L - 4.0: continue
					var rad := r * lerpf(0.45, 1.0, clampf(t / L, 0.0, 1.0))
					if ((o - cam) - dir * t).length() < rad:
						hidden.append([mm, i, xs[i]])
						mm.set_instance_transform(i, Transform3D(Basis().scaled(Vector3.ZERO), o))
