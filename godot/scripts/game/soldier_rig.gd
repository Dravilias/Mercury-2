## A Marine (or a civilian) built from rigid parts, like a well-made toy soldier, and posed by rotating its joints:
## hips and knees for walking, running and kneeling; a weapon group (both arms and the M4) that shoulders the rifle,
## carries it at low ready, and kicks when firing; the whole figure lies down when wounded or dead.
## Real proportions (1.8 m), a MARPAT-toned uniform, helmet with NVG mount, plate carrier with pouches, assault pack.
## Faces +X like every model in the game; its right side is +Z.
class_name SoldierRig
extends Node3D

var civ := false
var hips: Array[Node3D] = []        # left, right: rotate about Z (positive swings the leg forward)
var knees: Array[Node3D] = []
var upper: Node3D                   # everything above the hips (leans, turns a little)
var weapon: Node3D                  # arms and rifle (pitch: shouldered or low ready)
var arms_free: Array[Node3D] = []   # civilians: swinging arms
var phase := 0.0
var recoil := 0.0
var pose := "stand"                 # stand, kneel, down, dead
var lie := 0.0                      # 0 standing .. 1 lying

static var _mats := {}
static func mat(hex: String, rough := 0.9) -> StandardMaterial3D:
	var key := hex + str(rough)
	if not _mats.has(key): _mats[key] = Paint.flat(hex, rough)
	return _mats[key]

const UNIFORM := "#9a8a66"
const GEAR := "#7d6c4c"
const HELMET := "#8a7a5c"
const BOOT := "#8a7656"
const BLACK := "#1d1d1b"
const GLOVE := "#6a5a44"

## desert MARPAT: a small pixel pattern of four browns, tinted a little differently per man
static var _marpat := {}
static func marpat(tint: Color) -> StandardMaterial3D:
	var key := tint.to_html()
	if not _marpat.has(key):
		var img := Image.create(16, 16, false, Image.FORMAT_RGBA8); img.fill(Color("#a89a74"))
		var rng := RandomNumberGenerator.new(); rng.seed = 7
		var cols := [Color("#c0b28a"), Color("#7c6648"), Color("#5c4b35"), Color("#968660")]
		for k in 70:
			var c: Color = cols[rng.randi() % cols.size()]
			img.fill_rect(Rect2i(rng.randi() % 16, rng.randi() % 16, 2, 1 + rng.randi() % 2), c)
		var m := StandardMaterial3D.new(); m.albedo_texture = ImageTexture.create_from_image(img); m.albedo_color = tint
		m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST; m.roughness = 0.95
		m.uv1_triplanar = true; m.uv1_scale = Vector3.ONE * 2.2      # a pattern cell of about 3 cm
		_marpat[key] = m
	return _marpat[key]

func build(skin: String, is_civ := false, shirt := "", trousers := "") -> void:
	civ = is_civ
	var tint := Color(1, 1, 1).darkened(randf_range(0.0, 0.08)).lerp(Color("#d8c8a0"), randf_range(0.0, 0.15))
	var uni: Material = mat(trousers) if civ else marpat(tint)
	var top: Material = mat(shirt) if civ else uni
	scale = Vector3.ONE * randf_range(0.96, 1.04)
	# legs: hip joints at 0.95 m, knees 0.48 m below
	for side in [-1.0, 1.0]:
		var hip := Node3D.new(); hip.position = Vector3(0, 0.95, side * 0.1); add_child(hip); hips.append(hip)
		_box(hip, Vector3(0.17, 0.47, 0.16), uni, Vector3(0, -0.235, 0))                       # thigh
		var knee := Node3D.new(); knee.position = Vector3(0, -0.47, 0); hip.add_child(knee); knees.append(knee)
		_box(knee, Vector3(0.14, 0.42, 0.13), uni, Vector3(0, -0.21, 0))                      # shin
		if not civ: _box(knee, Vector3(0.07, 0.13, 0.15), mat("#4e4436"), Vector3(0.08, -0.02, 0))  # knee pad
		_box(knee, Vector3(0.28, 0.1, 0.13), mat(BOOT if not civ else "#2a2622"), Vector3(0.05, -0.43, 0))   # boot
	upper = Node3D.new(); upper.position = Vector3(0, 0.95, 0); add_child(upper)
	_box(upper, Vector3(0.24, 0.16, 0.34), uni, Vector3(0, 0.03, 0))                          # pelvis
	_box(upper, Vector3(0.24, 0.5, 0.38), top, Vector3(0, 0.33, 0))                           # torso
	if not civ:
		var gear := mat(GEAR)
		_box(upper, Vector3(0.07, 0.34, 0.34), gear, Vector3(0.14, 0.38, 0))                  # front plate
		_box(upper, Vector3(0.07, 0.36, 0.34), gear, Vector3(-0.14, 0.38, 0))                 # back plate
		for side in [-1.0, 1.0]:
			_box(upper, Vector3(0.24, 0.16, 0.05), gear, Vector3(0, 0.28, side * 0.2))          # cummerbund
			_box(upper, Vector3(0.28, 0.05, 0.08), gear, Vector3(0, 0.57, side * 0.13))         # shoulder strap
		for k in 3: _box(upper, Vector3(0.07, 0.13, 0.09), mat("#6e5e42"), Vector3(0.2, 0.3, -0.11 + k * 0.11))   # mag pouches
		_box(upper, Vector3(0.05, 0.09, 0.14), mat("#6e5e42"), Vector3(0.2, 0.47, 0))          # admin pouch
		if randf() < 0.75: _box(upper, Vector3(0.2, 0.36, 0.3), mat("#6e6046"), Vector3(-0.27, 0.4, 0))   # assault pack
		_box(upper, Vector3(0.26, 0.06, 0.36), gear, Vector3(0, 0.07, 0))                      # war belt
		_box(upper, Vector3(0.09, 0.12, 0.07), mat("#6e5e42"), Vector3(0.02, 0.0, 0.2))        # dump pouch
	_box(upper, Vector3(0.1, 0.07, 0.1), mat(skin), Vector3(0, 0.62, 0))                      # neck
	var head := Node3D.new(); head.position = Vector3(0, 0.75, 0); upper.add_child(head)
	_box(head, Vector3(0.21, 0.24, 0.19), mat(skin), Vector3.ZERO)
	if not civ:
		# a modern helmet: a flatter shell over the ears, side rails, the NVG shroud in front, a counterweight behind
		var helm_node := Node3D.new(); helm_node.position = Vector3(-0.01, 0.04, 0); helm_node.rotation.z = -0.08; head.add_child(helm_node)
		var helm := MeshInstance3D.new(); var sm := SphereMesh.new(); sm.radius = 0.16; sm.height = 0.24; sm.is_hemisphere = true
		sm.radial_segments = 10; sm.rings = 4; helm.mesh = sm; helm.material_override = mat(HELMET)
		helm.scale = Vector3(1.08, 0.78, 1.0); helm_node.add_child(helm)
		_box(helm_node, Vector3(0.24, 0.05, 0.27), mat(HELMET), Vector3(-0.01, -0.005, 0))      # the rim, down over the ears
		for side in [-1.0, 1.0]: _box(helm_node, Vector3(0.13, 0.03, 0.02), mat("#3a3a36"), Vector3(0.0, 0.04, side * 0.16))   # rails
		_box(helm_node, Vector3(0.04, 0.05, 0.08), mat(BLACK), Vector3(0.155, 0.06, 0))           # NVG shroud
		_box(helm_node, Vector3(0.05, 0.06, 0.09), mat("#5e5240"), Vector3(-0.16, 0.04, 0))        # counterweight
		if randf() < 0.6: _box(head, Vector3(0.03, 0.04, 0.2), mat("#3a3a36"), Vector3(0.105, 0.03, 0))   # goggles
		else: _box(head, Vector3(0.02, 0.035, 0.17), mat(BLACK, 0.3), Vector3(0.1, 0.02, 0))             # sunglasses
	else:
		_box(head, Vector3(0.22, 0.07, 0.2), mat(trousers), Vector3(-0.01, 0.13, 0))           # hair
	if civ:
		for side in [-1.0, 1.0]:
			var sh := Node3D.new(); sh.position = Vector3(0, 0.55, side * 0.23); upper.add_child(sh); arms_free.append(sh)
			_box(sh, Vector3(0.12, 0.56, 0.12), top, Vector3(0, -0.27, 0))
			_box(sh, Vector3(0.1, 0.1, 0.1), mat(skin), Vector3(0, -0.58, 0))
		return
	# the weapon group: pivots at chest height; holds the rifle and both arms in a firing grip
	weapon = Node3D.new(); weapon.position = Vector3(0, 0.5, 0); upper.add_child(weapon)
	var rifle := Node3D.new(); rifle.position = Vector3(0.05, 0.02, 0.1); weapon.add_child(rifle)
	_box(rifle, Vector3(0.26, 0.06, 0.05), mat(BLACK, 0.5), Vector3(0.0, 0, 0))               # receiver
	_box(rifle, Vector3(0.22, 0.05, 0.045), mat(BLACK, 0.5), Vector3(-0.22, -0.02, 0))        # stock
	_box(rifle, Vector3(0.2, 0.055, 0.055), mat("#2c2c28", 0.6), Vector3(0.23, 0, 0))         # handguard
	_box(rifle, Vector3(0.18, 0.025, 0.025), mat(BLACK, 0.4), Vector3(0.42, 0.005, 0))        # barrel
	_box(rifle, Vector3(0.05, 0.13, 0.04), mat(BLACK, 0.5), Vector3(0.04, -0.09, 0))          # magazine
	_box(rifle, Vector3(0.09, 0.05, 0.04), mat("#2a2a28", 0.4), Vector3(0.02, 0.055, 0))      # optic
	var sleeve := mat(UNIFORM); var glove := mat(GLOVE)
	# right arm: shoulder behind the stock, elbow out and down, hand on the grip
	_limb(weapon, Vector3(-0.05, 0.05, 0.23), Vector3(0.02, -0.13, 0.22), sleeve, 0.11)
	_limb(weapon, Vector3(0.02, -0.13, 0.22), Vector3(0.05, -0.04, 0.12), sleeve, 0.1)
	_box(weapon, Vector3(0.08, 0.08, 0.08), glove, Vector3(0.06, -0.03, 0.11))
	# left arm: reaching forward to the handguard
	_limb(weapon, Vector3(-0.05, 0.05, -0.23), Vector3(0.16, -0.12, -0.15), sleeve, 0.11)
	_limb(weapon, Vector3(0.16, -0.12, -0.15), Vector3(0.3, -0.03, 0.06), sleeve, 0.1)
	_box(weapon, Vector3(0.08, 0.08, 0.08), glove, Vector3(0.3, -0.02, 0.08))

func make_medic() -> void:
	# a white armband with a red cross on both upper arms
	for side in [-1.0, 1.0]:
		_box(upper, Vector3(0.1, 0.06, 0.02), mat("#e8e6de"), Vector3(-0.02, 0.48, side * 0.255))
		_box(upper, Vector3(0.03, 0.03, 0.022), mat("#b02a24"), Vector3(-0.02, 0.48, side * 0.258))

func make_leader() -> void:
	_box(upper, Vector3(0.02, 0.5, 0.02), mat(BLACK), Vector3(-0.3, 0.7, 0.1))                # radio antenna

func _box(parent: Node3D, size: Vector3, m: Material, pos: Vector3) -> MeshInstance3D:
	var mi := MeshInstance3D.new(); var b := BoxMesh.new(); b.size = size; mi.mesh = b; mi.material_override = m
	mi.position = pos; parent.add_child(mi); return mi

## a box from a to b (an arm segment)
func _limb(parent: Node3D, a: Vector3, b: Vector3, m: Material, thick: float) -> void:
	var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); var L := a.distance_to(b); bm.size = Vector3(L, thick, thick)
	mi.mesh = bm; mi.material_override = m; parent.add_child(mi)
	var x := (b - a).normalized(); var up := Vector3.UP if absf(x.y) < 0.9 else Vector3.FORWARD
	var z := x.cross(up).normalized(); var y := z.cross(x).normalized()
	mi.transform = Transform3D(Basis(x, y, z), (a + b) * 0.5)

func fire() -> void:
	recoil = 1.0

## pose for this frame. speed: how fast it moves (m/s); aiming: has a target; kneel: in cover
func animate(dt: float, speed: float, aiming: bool, kneel: bool, down: bool) -> void:
	recoil = maxf(0.0, recoil - dt * 8.0)
	lie = move_toward(lie, 1.0 if down else 0.0, dt * 3.0)
	var running := speed > 3.0
	if speed > 0.1: phase += dt * speed * (2.2 if running else 2.6)
	var s := sin(phase); var c := cos(phase)
	var amp := 0.0 if speed <= 0.1 else (0.75 if running else 0.5)
	var crouch := 1.0 if (kneel and speed <= 0.1) else 0.0
	# legs
	var l_hip := s * amp; var r_hip := -s * amp
	var l_knee := -maxf(0.0, -c) * amp * 1.3; var r_knee := -maxf(0.0, c) * amp * 1.3
	if crouch > 0.0:     # kneeling: right knee down, left foot planted forward
		l_hip = 1.4; l_knee = -1.45; r_hip = -0.25; r_knee = -1.5
	hips[0].rotation.z = l_hip; hips[1].rotation.z = r_hip
	knees[0].rotation.z = l_knee; knees[1].rotation.z = r_knee
	var h := 0.95 - crouch * 0.42 - (absf(s) * 0.03 if speed > 0.1 else 0.0)
	for hp in hips: hp.position.y = h
	upper.position.y = h
	upper.rotation.z = -0.25 if running else (-0.08 if speed > 0.1 else 0.0)    # lean into the run
	if civ:
		arms_free[0].rotation.z = -s * amp * 0.9; arms_free[1].rotation.z = s * amp * 0.9
	else:
		var want := 0.0 if (aiming and not running) else -0.55     # shouldered, or low ready
		weapon.rotation.z = lerpf(weapon.rotation.z, want, minf(1.0, dt * 8.0)) + recoil * 0.12
		weapon.position.x = -recoil * 0.04
	# lying down (wounded or dead): on the back, pivoting at the feet
	rotation.z = lie * PI / 2.0
	position.y = lie * 0.2
