## A Marine from Millennium Dawn (CC BY-SA 4.0, converted with tools/pdx_to_glb.py), posed by turning its bones in
## code: legs walk and run, the upper body leans, the arms carry the rifle at low ready or shoulder it to aim, the
## figure kneels in cover and lies down when hit. Same interface as SoldierRig, so Unit can use either.
## The model stands on Y with its face to +Z and its left to +X; it is turned to face +X like everything else.
class_name MdSoldier
extends Node3D

const MODELS := ["md_marine_2", "md_marine_3", "md_marine_4"]   # three Marines, mixed in every squad
const HEIGHT := 7.46                 # the model's own units; scaled to 1.8 m

var skel: Skeleton3D
var body: Node3D
var bones := {}                      # name -> [index, rest local rotation, rest global basis (model space), rest local position]
var phase := randf() * TAU            # each man on his own step, so a squad never walks in lockstep
var stride := randf_range(0.92, 1.08)
var recoil := 0.0
var lie := 0.0
var aim_amt := 0.0
var civ := false
var rifle: Node3D

const CIV_TEXTURES := 10              # godot/assets/civ/civ_<n>.png, made by tools/civ_textures.py

## civilians are the same figure in plain clothes (md_marine_2 repainted), without the rifle, arms swinging
func build(_skin := "", is_civ := false, _shirt := "", _trousers := "") -> void:
	civ = is_civ
	body = Models.instance("md_marine_2" if civ else MODELS.pick_random()); add_child(body)
	var clothes: Texture2D = load("res://assets/civ/civ_%d.png" % (randi() % CIV_TEXTURES)) if civ else null
	for mi in Models.meshes_of(body):          # the texture as painted: no metal, matte cloth
		for k in mi.mesh.get_surface_count():
			var m := mi.mesh.surface_get_material(k) as StandardMaterial3D
			if m:
				var d := m.duplicate() as StandardMaterial3D; d.metallic = 0.0; d.roughness = 0.9; d.metallic_specular = 0.2
				if clothes: d.albedo_texture = clothes
				else:     # no two Marines quite alike: gear and uniform a shade lighter or darker, warmer or cooler
					var v := randf_range(0.9, 1.06); d.albedo_color = Color(v * randf_range(0.97, 1.03), v, v * randf_range(0.95, 1.02))
				mi.set_surface_override_material(k, d)
	body.scale = Vector3.ONE * (1.8 / HEIGHT) * randf_range(0.96, 1.04)
	body.rotation.y = PI / 2.0
	skel = body.find_children("*", "Skeleton3D", true, false)[0]
	for b in skel.get_bone_count():
		var g := skel.get_bone_global_rest(b)
		bones[skel.get_bone_name(b)] = [b, skel.get_bone_rest(b).basis.get_rotation_quaternion(), g.basis.orthonormalized(), skel.get_bone_rest(b).origin]
	if civ: return
	# the M4: carried at low ready or shouldered; placed each frame relative to the chest (see _place_rifle)
	rifle = Node3D.new(); skel.add_child(rifle)
	var black := SoldierRig.mat("#1d1d1b", 0.5)
	for part in [[Vector3(0.3, 0.06, 0.05), Vector3(0.05, 0, 0)], [Vector3(0.22, 0.05, 0.045), Vector3(-0.2, -0.01, 0)], [Vector3(0.24, 0.025, 0.025), Vector3(0.36, 0.01, 0)],
			[Vector3(0.05, 0.13, 0.04), Vector3(0.06, -0.09, 0)], [Vector3(0.09, 0.05, 0.04), Vector3(0.05, 0.06, 0)], [Vector3(0.035, 0.1, 0.035), Vector3(-0.02, -0.07, 0)]]:
		var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = part[0]; mi.mesh = bm; mi.material_override = black; mi.position = part[1]; rifle.add_child(mi)

func make_medic() -> void: _helmet_band(Color("#e8e6de"))
func make_leader() -> void: _helmet_band(Color("#d9a83a"))

## a band around the helmet (leader: gold, medic: white), riding on the head bone
func _helmet_band(col: Color) -> void:
	if civ or skel == null: return
	var head := "back_mid_head" if bones.has("back_mid_head") else ""
	if head == "": return
	var att := BoneAttachment3D.new(); att.bone_name = head; skel.add_child(att)
	var rest := skel.get_bone_global_rest(bones[head][0])
	var ring := MeshInstance3D.new(); var t := TorusMesh.new(); t.inner_radius = 0.52; t.outer_radius = 0.68; t.rings = 12; t.ring_segments = 4
	ring.mesh = t
	var m := StandardMaterial3D.new(); m.albedo_color = col; m.roughness = 0.6; m.emission_enabled = true; m.emission = col; m.emission_energy_multiplier = 0.25
	ring.material_override = m
	# in model space: level, around the helmet a little under its top; expressed in the head bone's frame
	var at := Vector3(rest.origin.x, HEIGHT - 0.62, rest.origin.z + 0.05)
	ring.transform = rest.affine_inverse() * Transform3D(Basis.from_scale(Vector3(1.0, 0.6, 1.15)), at)
	att.add_child(ring)
func fire() -> void: recoil = 0.0 if civ else 1.0

## turn a bone about an axis given in model space (X: left, Y: up, Z: forward), on top of its rest pose
func _turn(name: String, rots: Array) -> void:
	var b: Array = bones.get(name, [])
	if b.is_empty(): return
	var q := Quaternion.IDENTITY
	for r in rots: q = Quaternion(r[0], r[1]) * q
	var rg: Basis = b[2]
	var local := Quaternion(rg.inverse() * Basis(q) * rg)
	skel.set_bone_pose_rotation(b[0], (b[1] as Quaternion) * local)

## the elbow's hinge in the rest pose: across the upper arm and the forward direction
func _elbow(arm: String, fore: String) -> Vector3:
	var a := skel.get_bone_global_rest(bones[arm][0]).origin; var f := skel.get_bone_global_rest(bones[fore][0]).origin
	return (f - a).normalized().cross(Vector3(0, 0, 1)).normalized()

const GRIP := Vector3(-0.02, -0.07, 0.0)       # where the hands go on the rifle (rifle space, meters)
const HANDGUARD := Vector3(0.24, -0.03, 0.0)

## the rifle relative to the chest: low ready (muzzle down, at the belly) or shouldered (level, at the cheek)
func _place_rifle() -> void:
	var k := HEIGHT / 1.8
	var bm: Array = bones.back_mid
	var chest := skel.get_bone_global_pose(bm[0]) * skel.get_bone_global_rest(bm[0]).affine_inverse()
	var pos := Vector3(-0.42, 4.75, 1.0).lerp(Vector3(-0.32, 5.6, 0.55), aim_amt) + Vector3(0, 0, -recoil * 0.25)
	var basis := Basis(X, 0.55 * (1.0 - aim_amt)) * Basis(Vector3(0, 0, 1), Vector3(0, 1, 0), Vector3(-1, 0, 0)).scaled(Vector3.ONE * k)
	rifle.transform = chest * Transform3D(basis, pos)

## two-bone IK: turn the upper arm and the forearm so the hand reaches target, the elbow bending toward pole
func _reach(arm: String, fore: String, hand: String, target: Vector3, pole: Vector3) -> void:
	var ia: int = bones[arm][0]; var i_f: int = bones[fore][0]; var ih: int = bones[hand][0]
	var ra := skel.get_bone_global_rest(ia).origin; var rf := skel.get_bone_global_rest(i_f).origin; var rh := skel.get_bone_global_rest(ih).origin
	var la := ra.distance_to(rf); var lb := rf.distance_to(rh)
	var parent_g := skel.get_bone_global_pose(skel.get_bone_parent(ia))
	var S := (parent_g * skel.get_bone_pose(ia)).origin
	var to := target - S; var d := clampf(to.length(), absf(la - lb) + 0.01, la + lb - 0.01); var dir := to.normalized()
	var perp := (pole - dir * pole.dot(dir)).normalized()
	var ca := clampf((la * la + d * d - lb * lb) / (2.0 * la * d), -1.0, 1.0)
	var E := S + dir * la * ca + perp * la * sqrt(1.0 - ca * ca)
	var T := S + dir * d
	var gu := Basis(Quaternion((rf - ra).normalized(), (E - S).normalized())) * (bones[arm][2] as Basis)
	skel.set_bone_pose_rotation(ia, Quaternion((parent_g.basis.orthonormalized().inverse() * gu).orthonormalized()))
	var gf := Basis(Quaternion((rh - rf).normalized(), (T - E).normalized())) * (bones[fore][2] as Basis)
	skel.set_bone_pose_rotation(i_f, Quaternion((gu.inverse() * gf).orthonormalized()))

const X := Vector3(1, 0, 0)
const Y := Vector3(0, 1, 0)
const Z := Vector3(0, 0, 1)

func animate(dt: float, speed: float, aiming: bool, kneel: bool, down: bool) -> void:
	recoil = maxf(0.0, recoil - dt * 8.0)
	lie = move_toward(lie, 1.0 if down else 0.0, dt * 3.0)
	var running := speed > 3.0
	if speed > 0.1: phase += dt * speed * (2.2 if running else 2.6) * stride
	var s := sin(phase); var c := cos(phase)
	var amp := 0.0 if speed <= 0.1 else (0.75 if running else 0.5)
	var crouch := 1.0 if (kneel and speed <= 0.1) else 0.0
	aim_amt = move_toward(aim_amt, 1.0 if (aiming and not running) else 0.0, dt * 4.0)
	# legs: forward swing is a turn about -X; knees bend back about +X
	var lh := s * amp; var rh := -s * amp
	var lk := maxf(0.0, -c) * amp * 1.3; var rk := maxf(0.0, c) * amp * 1.3
	if crouch > 0.0: lh = 1.4; lk = 1.45; rh = -0.25; rk = 1.5
	_turn("LeftUpLeg", [[X, -lh]]); _turn("RightUpLeg", [[X, -rh]])
	_turn("LeftLeg", [[X, lk]]); _turn("RightLeg", [[X, rk]])
	var hip: Array = bones.Hip
	skel.set_bone_pose_position(hip[0], (hip[3] as Vector3) + Vector3(0, -crouch * 1.7 - (absf(s) * 0.12 if speed > 0.1 else 0.0), 0))
	_turn("back_mid", [[X, 0.3 if running else (0.1 if speed > 0.1 else 0.0)]])
	if civ:      # hands down at the sides, swinging against the legs
		for side in [["LeftArm", "LeftForeArm", "LeftHand", 1.0, -s], ["RightArm", "RightForeArm", "RightHand", -1.0, s]]:
			var sh := skel.get_bone_global_pose(bones[side[0]][0]).origin
			var swing: float = side[4] * amp * 0.9
			_reach(side[0], side[1], side[2], sh + Vector3(side[3] * 0.45, -2.55, swing), Vector3(0, -0.3, -1.0))
		rotation.z = lie * PI / 2.0
		position.y = lie * 0.2
		return
	# the rifle, then both hands on it: right on the grip (elbow out to the right), left on the handguard
	_place_rifle()
	_reach("RightArm", "RightForeArm", "RightHand", rifle.transform * GRIP, Vector3(-1.0, -0.8, -0.4))
	_reach("LeftArm", "LeftForeArm", "LeftHand", rifle.transform * HANDGUARD, Vector3(0.5, -1.0, 0.0))
	# lying down
	rotation.z = lie * PI / 2.0
	position.y = lie * 0.2
