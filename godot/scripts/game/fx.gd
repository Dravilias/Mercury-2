## Battle effects, all batched: tracers (lines), sparks and debris (unlit cubes), smoke (soft billboards that grow and
## fade), scorch marks on the ground, short flashes of light, and the aliens' energy bolts.
class_name Fx
extends Node3D

const MAX_SPARKS := 1500
const MAX_SMOKE := 500
const MAX_SCORCH := 300
const MAX_BOLTS := 600

var tracers: Array = []      # [from, to, color, life, max_life]
var sparks: Array = []       # [pos, vel, size, color, life, max_life, gravity]
var smoke: Array = []        # [pos, size, life, max_life, grey, rise]
var scorch_n := 0
var lights: Array[OmniLight3D] = []
var light_t: Array[float] = []

var lines: ImmediateMesh
var spark_mm: MultiMesh
var smoke_mm: MultiMesh
var scorch_mm: MultiMesh
var bolt_mm: MultiMesh
var tracer_mm: MultiMesh
var glow_mm: MultiMesh
var flame_mm: MultiMesh
var flames: Array = []       # [pos, size, life, max_life]
var fires: Array = []        # [pos, size, light or null, time left (INF: burns on)]
const MAX_FLAMES := 400
const MAX_FIRE_LIGHTS := 10

func _ready() -> void:
	var lm := StandardMaterial3D.new(); lm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; lm.vertex_color_use_as_albedo = true
	lines = ImmediateMesh.new()
	var li := MeshInstance3D.new(); li.mesh = lines; li.material_override = lm; li.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(li)
	spark_mm = _mm(BoxMesh.new(), MAX_SPARKS, _unlit_colored(), false)
	tracer_mm = _mm(BoxMesh.new(), 400, _unlit_colored(), false)     # tracers: thin glowing rods, thick enough to read at low resolution
	var sm := ShaderMaterial.new(); sm.shader = load("res://shaders/smoke.gdshader")
	var puff_mesh := QuadMesh.new(); puff_mesh.size = Vector2(1.6, 1.6)
	smoke_mm = _mm(puff_mesh, MAX_SMOKE, sm, false)      # soft camera-facing puffs with lumpy edges
	var disc := CylinderMesh.new(); disc.top_radius = 0.5; disc.bottom_radius = 0.5; disc.height = 0.02; disc.radial_segments = 10
	# scorch marks: soft-edged, so they read as burns on the ground and not as holes in it
	var g := Gradient.new(); g.set_color(0, Color(1, 1, 1, 0.85)); g.set_color(1, Color(1, 1, 1, 0.0)); g.add_point(0.55, Color(1, 1, 1, 0.5))
	var gt := GradientTexture2D.new(); gt.gradient = g; gt.fill = GradientTexture2D.FILL_RADIAL; gt.fill_from = Vector2(0.5, 0.5); gt.fill_to = Vector2(1.0, 0.5)
	gt.width = 32; gt.height = 32
	var dm := StandardMaterial3D.new(); dm.vertex_color_use_as_albedo = true; dm.roughness = 1.0; dm.albedo_texture = gt
	dm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; dm.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	var quad := QuadMesh.new(); quad.size = Vector2(1, 1); quad.orientation = PlaneMesh.FACE_Y
	scorch_mm = _mm(quad, MAX_SCORCH, dm, false)
	var core := CylinderMesh.new(); core.top_radius = 0.07; core.bottom_radius = 0.07; core.height = 1.8; core.radial_segments = 6
	var cm := StandardMaterial3D.new(); cm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; cm.albedo_color = Color(1.0, 0.25, 0.1)
	bolt_mm = _mm(core, MAX_BOLTS, cm, false)
	var sph := SphereMesh.new(); sph.radius = 1.0; sph.height = 2.0; sph.radial_segments = 8; sph.rings = 4
	var gm := StandardMaterial3D.new(); gm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; gm.albedo_color = Color(1.0, 0.08, 0.02, 0.45)
	gm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; gm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD; gm.no_depth_test = false
	glow_mm = _mm(sph, MAX_BOLTS, gm, false)
	for i in 6:
		var l := OmniLight3D.new(); l.visible = false; l.shadow_enabled = false; add_child(l); lights.append(l); light_t.append(0.0)
	var fm := ShaderMaterial.new(); fm.shader = load("res://shaders/flame.gdshader")
	var fq := QuadMesh.new(); fq.size = Vector2(1.4, 1.8)
	flame_mm = _mm(fq, MAX_FLAMES, fm, false)

## a fire that keeps burning (a wreck, a hit vehicle): flames, black smoke, and a flickering orange light on the
## ground and the walls around it (the nearest few fires get a light; the rest only flames)
func fire(p: Vector3, size := 1.0, duration := INF) -> void:
	var light: OmniLight3D = null
	var lit := 0
	for f in fires: if f[2] != null: lit += 1
	if lit < MAX_FIRE_LIGHTS:
		light = OmniLight3D.new(); light.light_color = Color(1.0, 0.55, 0.22); light.omni_range = 9.0 + size * 6.0
		light.light_energy = 2.0 * size; light.shadow_enabled = false; light.position = p + Vector3(0, 1.5, 0); add_child(light)
	fires.append([p, size, light, duration])

func _unlit_colored() -> StandardMaterial3D:
	var m := StandardMaterial3D.new(); m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; m.vertex_color_use_as_albedo = true; return m

func _mm(mesh: Mesh, cap: int, mat: Material, shadows: bool) -> MultiMesh:
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = true; mm.mesh = mesh
	mm.instance_count = cap; mm.visible_instance_count = 0
	var mi := MultiMeshInstance3D.new(); mi.multimesh = mm; mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mi.custom_aabb = AABB(Vector3(-5000, -100, -5000), Vector3(10000, 1000, 10000))
	add_child(mi); return mm

# ---------- spawning
func tracer(from: Vector3, to: Vector3, color: Color, life := 0.06) -> void:
	if tracers.size() > 400: tracers.pop_front()
	tracers.append([from, to, color, life, life])

func spark(p: Vector3, v: Vector3, size: float, color: Color, life: float, gravity := 9.0) -> void:
	if sparks.size() >= MAX_SPARKS: sparks.pop_front()
	sparks.append([p, v, size, color, life, life, gravity])

func puff(p: Vector3, size: float, life: float, grey := 0.55, rise := 1.2) -> void:
	if smoke.size() >= MAX_SMOKE: smoke.pop_front()
	smoke.append([p, size, life, life, grey, rise])

func scorch(x: float, z: float, r: float, color := Color("#1a1311")) -> void:
	r *= 0.6; color = color.darkened(0.45)
	var i := scorch_n % MAX_SCORCH; scorch_n += 1
	scorch_mm.set_instance_transform(i, Transform3D(Basis(Vector3.UP, randf() * TAU).scaled(Vector3(r * 2.0, 1.0, r * 2.0)), Vector3(x, 0.03 + (i % 7) * 0.002, z)))
	scorch_mm.set_instance_color(i, color)
	scorch_mm.visible_instance_count = mini(scorch_n, MAX_SCORCH)

func flash(p: Vector3, energy: float, color := Color("#ffc070"), life := 0.12) -> void:
	var best := 0
	for i in lights.size(): if light_t[i] < light_t[best]: best = i
	var l := lights[best]; l.global_position = p; l.light_color = color; l.light_energy = energy; l.omni_range = 6.0 + energy * 2.0
	l.visible = true; light_t[best] = life

func explosion(p: Vector3, r: float) -> void:
	flash(p + Vector3(0, 1.5, 0), 2.0 + r * 0.6, Color("#ffb060"), 0.18)
	for k in int(8 + r * 3):
		spark(p + Vector3(0, 0.5, 0), Vector3(randf_range(-1, 1) * r * 2.0, randf_range(2, 4) * r * 0.8, randf_range(-1, 1) * r * 2.0),
			randf_range(0.15, 0.4) * maxf(1.0, r * 0.3), Color("#ffb34a") if randf() < 0.6 else Color("#ff5a20"), randf_range(0.25, 0.6))
	for k in int(3 + r * 1.5):
		puff(p + Vector3(randf_range(-0.5, 0.5) * r, randf_range(0.3, 1.0) * r * 0.5, randf_range(-0.5, 0.5) * r), randf_range(0.5, 0.9) * r, randf_range(2.0, 4.0), randf_range(0.25, 0.45))
	if p.y < 2.0: scorch(p.x, p.z, r * 0.45)

# ---------- per frame
func tick(dt: float, bolts: Array) -> void:
	lines.clear_surfaces()
	var live: Array = []
	for t in tracers:
		t[3] -= dt
		if t[3] > 0.0: live.append(t)
	tracers = live
	for i in tracers.size():
		var t: Array = tracers[i]
		var a: Vector3 = t[0]; var b: Vector3 = t[1]; var L := a.distance_to(b)
		if L < 0.01: continue
		var k: float = t[3] / t[4]
		var w := 0.14 * (0.5 + 0.5 * k)
		tracer_mm.set_instance_transform(i, Transform3D(_basis_y_to((b - a) / L) * Basis.from_scale(Vector3(w, L, w)), (a + b) * 0.5))
		tracer_mm.set_instance_color(i, (t[2] as Color).lerp(Color(t[2]).darkened(0.5), 1.0 - k))
	tracer_mm.visible_instance_count = tracers.size()
	var n := 0
	var keep: Array = []
	for s in sparks:
		s[4] -= dt
		if s[4] <= 0.0: continue
		s[1].y -= s[6] * dt; s[0] += s[1] * dt
		if s[0].y < 0.05: s[0].y = 0.05; s[1] *= 0.4
		var k: float = s[4] / s[5]
		spark_mm.set_instance_transform(n, Transform3D(Basis.from_scale(Vector3.ONE * s[2] * (0.4 + 0.6 * k)), s[0]))
		spark_mm.set_instance_color(n, s[3]); n += 1; keep.append(s)
	sparks = keep; spark_mm.visible_instance_count = n
	n = 0; keep = []
	for s in smoke:
		s[2] -= dt
		if s[2] <= 0.0: continue
		var k: float = 1.0 - s[2] / s[3]
		s[0].y += dt * s[5]
		var size: float = s[1] * (0.7 + k * 1.6)                     # keeps growing as it thins out
		smoke_mm.set_instance_transform(n, Transform3D(Basis.from_scale(Vector3.ONE * size), s[0]))
		var g: float = s[4] * 0.6
		var a: float = minf(1.0, k * 8.0) * (1.0 - k) * (1.0 - k) * 0.9      # quick in, long fade out
		smoke_mm.set_instance_color(n, Color(g, g * 0.97, g * 0.92, a)); n += 1; keep.append(s)
	smoke = keep; smoke_mm.visible_instance_count = n
	for i in lights.size():
		if light_t[i] > 0.0:
			light_t[i] -= dt; lights[i].light_energy *= pow(0.02, dt)
			if light_t[i] <= 0.0: lights[i].visible = false
	# fires: new flames and smoke, flicker
	var keepf: Array = []
	for f in fires:
		f[3] -= dt
		if f[3] <= 0.0:
			if f[2]: (f[2] as OmniLight3D).queue_free()
			continue
		keepf.append(f)
		var p: Vector3 = f[0]; var sz: float = f[1]
		if randf() < dt * 14.0 * sz and flames.size() < MAX_FLAMES:
			flames.append([p + Vector3(randf_range(-0.8, 0.8), 0.4, randf_range(-0.8, 0.8)) * sz, randf_range(0.8, 1.4) * sz, 0.0, randf_range(0.5, 0.9)])
		if randf() < dt * 3.0 * sz: puff(p + Vector3(0, 2.0 * sz, 0), randf_range(1.5, 2.5) * sz, randf_range(5, 8), 0.12, 2.2)
		if f[2]: (f[2] as OmniLight3D).light_energy = (1.6 + 0.8 * randf()) * sz
	fires = keepf
	n = 0; var keepl: Array = []
	for fl in flames:
		fl[2] += dt
		if fl[2] >= fl[3]: continue
		var k: float = fl[2] / fl[3]
		fl[0].y += dt * 2.2
		flame_mm.set_instance_transform(n, Transform3D(Basis.from_scale(Vector3.ONE * fl[1] * (1.0 - k * 0.6)), fl[0]))
		flame_mm.set_instance_color(n, Color(1.0, lerpf(0.75, 0.3, k), lerpf(0.3, 0.05, k), (1.0 - k) * 0.9)); n += 1; keepl.append(fl)
	flames = keepl; flame_mm.visible_instance_count = n
	# bolts: a hot core along the flight direction and a red glow around it
	n = mini(bolts.size(), MAX_BOLTS)
	for i in n:
		var b: Dictionary = bolts[i]
		var s := 2.2 if b.big else 1.0
		var dir: Vector3 = b.v.normalized()
		var basis := _basis_y_to(dir)
		bolt_mm.set_instance_transform(i, Transform3D(basis * Basis.from_scale(Vector3(s, s, s)), b.p))
		glow_mm.set_instance_transform(i, Transform3D(basis * Basis.from_scale(Vector3(0.2 * s, 0.85 * s, 0.2 * s)), b.p))
	bolt_mm.visible_instance_count = n; glow_mm.visible_instance_count = n

static func _basis_y_to(d: Vector3) -> Basis:
	var y := d
	var x := y.cross(Vector3.UP if absf(y.y) < 0.95 else Vector3.RIGHT).normalized()
	var z := x.cross(y).normalized()
	return Basis(x, y, z)
