## One alien machine: a trooper, a squad leader, a walker, or a drone. The look: the kit2 model with its legs swinging,
## and the red glow it throws on the ground. Its behavior lives in Combat (they act as squads).
class_name Alien
extends Node3D

var type: String
var def: Dictionary
var hp := 1.0
var alive := true
var air := false
var alt := 0.0
var yaw := 0.0
var face := 0.0
var cd := 0.0
var tt := 0.0
var burst := 3
var phase := 0.0
var moving := false
var side := 1.0
var target: Unit = null
var squad = null            # Dictionary shared by the squad
var slot := 0
var goal = null             # cover spot (Vector3) or null
var in_cover := false

var body: Node3D
var head: Node3D                # spire: the turning top
var guns: Node3D
var guns_rest := 0.0
var aim_pitch := -0.4
var leg_l: Node3D
var leg_r: Node3D
var halo: MeshInstance3D

static var _halo_mat: StandardMaterial3D

func setup(type_id: String, pos: Vector3, facing: float) -> void:
	type = type_id; def = Defs.ALIENS[type_id]; hp = def.hp; air = def.get("air", false)
	position = pos; yaw = facing; face = facing
	cd = randf_range(0.5, 2.0); tt = randf_range(0.0, 0.5); phase = randf() * TAU
	alt = 24.0 if air else 0.0
	body = Models.instance(def.model); add_child(body)
	body.scale = Vector3.ONE * float(def.get("scale", 1.0))
	leg_l = body.find_child("LegL", true, false); leg_r = body.find_child("LegR", true, false)
	if type == "spire":
		# the gun pods ride on the turning head
		head = body.find_child("SpireHead", true, false); guns = body.find_child("SpireGuns", true, false)
		if head and guns: guns.reparent(head, true); guns_rest = guns.rotation.z
	halo = MeshInstance3D.new(); var q := QuadMesh.new(); q.size = Vector2(1, 1); q.orientation = PlaneMesh.FACE_Y
	halo.mesh = q; halo.material_override = _halo_material(); halo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	halo.top_level = true
	add_child(halo)

static func _halo_material() -> StandardMaterial3D:
	if _halo_mat == null:
		var g := Gradient.new(); g.set_color(0, Color(1, 1, 1, 1)); g.set_color(1, Color(1, 1, 1, 0)); g.add_point(0.35, Color(1, 1, 1, 0.45))
		var t := GradientTexture2D.new(); t.gradient = g; t.fill = GradientTexture2D.FILL_RADIAL; t.fill_from = Vector2(0.5, 0.5); t.fill_to = Vector2(1.0, 0.5)
		t.width = 64; t.height = 64
		var m := StandardMaterial3D.new(); m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; m.albedo_texture = t
		m.albedo_color = Color(1.0, 0.12, 0.04, 0.8); m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
		_halo_mat = m
	return _halo_mat

## the height shots aim at
func center_y() -> float:
	match type:
		"walker": return 7.0
		"spire": return 9.0
		"drone", "recon": return alt
		_: return 1.3

func draw(time: float, dt: float) -> void:
	yaw += clampf(angle_difference(yaw, face), -2.5 * dt, 2.5 * dt)
	var y := alt + sin(time * 3.0 + phase) * 0.2 if air else 0.0
	position.y = y
	rotation = Vector3(0, yaw, sin(time * 2.0 + phase) * 0.06 if air else 0.0)
	if type == "spire":
		rotation = Vector3.ZERO
		if head: head.rotation.y = yaw
		if guns: guns.rotation.z = guns_rest + aim_pitch
	var sw := sin(phase) * float(def.get("leg", 0.0)) if moving else 0.0
	if leg_l: leg_l.rotation.z = sw
	if leg_r: leg_r.rotation.z = -sw
	var hs: float = def.halo * (clampf(1.4 - alt / 40.0, 0.3, 1.0) if air else 1.0)
	halo.global_transform = Transform3D(Basis.from_scale(Vector3(hs, 1, hs)), Vector3(position.x, 0.08, position.z))
