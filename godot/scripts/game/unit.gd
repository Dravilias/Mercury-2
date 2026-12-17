## One unit of the company: a Marine, a ground vehicle or a helicopter.
## It moves to its goal (its slot in the platoon's formation, or its own spot when sent alone), following the platoon's
## flow field around buildings and wrecks; vehicles keep clear of obstacles. Under direct control it obeys the keyboard.
## Facing convention: models face +X; yaw turns +X toward -Z (yaw PI/2 faces north).
class_name Unit
extends Node3D

var def: Dictionary
var kind: String
var unit_type: String
var platoon                     # Platoon
var slot := 0                   # index in the platoon's formation
var callsign := ""
var hp := 100.0
var max_hp := 100.0
var alive := true

var goal := Vector3.ZERO        # where it is going
var goal_face := 0.0            # which way to face once there
var dest := Vector3.ZERO        # where it is steering right now: the goal, or a spot it chose near it
var dest_face := 0.0
var free_dest := false
var field := PackedInt32Array() # flow field toward the goal area (shared with the platoon, or its own when detached)
var detached := false           # sent alone: ignores the platoon formation until regrouped
var arrived := true

var yaw := 0.0
var spd := 0.0
var vel := Vector2.ZERO         # helicopters: horizontal velocity (x, z)
var alt := 0.0                  # helicopters
var controlled := false
var walk := 0.0
var stuck_t := 0.0              # how long it has made no progress toward the goal
var stuck_from := Vector3.ZERO
var backing := 0.0              # vehicles: reversing out of a jam

var model: Node3D
var turret: Node3D
var turret_yaw := 0.0           # relative to the hull
var main_rotor: Node3D
var tail_rotor: Node3D
var legs: Array[MeshInstance3D] = []
var soldier                      # the figure: MdSoldier (Marines) or SoldierRig (civilians)
var move_speed := 0.0
var ring: MeshInstance3D
var radius := 1.0

var grid: NavGrid

func setup(type_id: String, g: NavGrid, pos: Vector3, face: float) -> void:
	unit_type = type_id; def = Defs.UNITS[type_id]; kind = def.kind; grid = g
	max_hp = def.hp; hp = max_hp
	yaw = face; goal = pos; goal_face = face; dest = pos; dest_face = face
	position = pos; rotation.y = yaw
	if kind == "soldier":
		var civ: bool = def.get("civ", false)
		soldier = MdSoldier.new(); add_child(soldier)   # Marines and civilians: the Millennium Dawn figure
		soldier.build(["#b98d6c", "#8a5a3c", "#e0b896", "#6e4a32"].pick_random(), civ,
			["#a8302a", "#d8d4c8", "#3a6a9a", "#c9a23a", "#5a8a4a", "#8a4a8a"].pick_random(), ["#3d4250", "#5a4a3a", "#2e2e33", "#4a5a6a"].pick_random())
		model = soldier
		radius = 0.5
	else:
		model = Models.instance(def.get("model", type_id)); add_child(model)
		var aabb := _model_aabb()
		radius = maxf(aabb.size.x, aabb.size.z) * 0.45
	if kind == "heli":
		main_rotor = model.find_child("MainRotor", true, false); tail_rotor = model.find_child("TailRotor", true, false)
		_heli_dressing()
	_build_ring()

var rotor_disc: MeshInstance3D

## a helicopter in flight: a faint blur disc where the main rotor turns, red and green navigation lights on the sides,
## a white one at the tail
func _heli_dressing() -> void:
	if main_rotor:
		var bb := AABB(); var first := true
		for mi in Models.meshes_of(main_rotor):
			var b: AABB = Models.local_xform(main_rotor, mi) * mi.get_aabb()
			bb = b if first else bb.merge(b); first = false
		var rad := maxf(bb.size.x, bb.size.z) * 0.5
		if rad > 1.0:
			rotor_disc = MeshInstance3D.new(); var c := CylinderMesh.new(); c.top_radius = rad; c.bottom_radius = rad; c.height = 0.02; c.radial_segments = 24
			rotor_disc.mesh = c
			var g := Gradient.new(); g.set_color(0, Color(0.1, 0.1, 0.1, 0.05)); g.set_color(1, Color(0.1, 0.1, 0.1, 0.32))
			var gt := GradientTexture2D.new(); gt.gradient = g; gt.fill = GradientTexture2D.FILL_RADIAL; gt.fill_from = Vector2(0.5, 0.5); gt.fill_to = Vector2(1.0, 0.5)
			var m := StandardMaterial3D.new(); m.albedo_texture = gt; m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
			m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; m.cull_mode = BaseMaterial3D.CULL_DISABLED
			rotor_disc.material_override = m; rotor_disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			rotor_disc.position = main_rotor.position + Vector3(bb.get_center().x, bb.get_center().y, bb.get_center().z)
			main_rotor.get_parent().add_child(rotor_disc)
	var hull := AABB(); var first_h := true
	for mi in Models.meshes_of(model):
		if (main_rotor and main_rotor.is_ancestor_of(mi)) or (tail_rotor and tail_rotor.is_ancestor_of(mi)): continue
		var b: AABB = Models.local_xform(model, mi) * mi.mesh.get_aabb()
		hull = b if first_h else hull.merge(b); first_h = false
	for l in [[Vector3(hull.get_center().x, hull.get_center().y, hull.position.z), Color(1.0, 0.1, 0.05)],
			[Vector3(hull.get_center().x, hull.get_center().y, hull.end.z), Color(0.1, 1.0, 0.2)],
			[Vector3(hull.position.x, hull.get_center().y + hull.size.y * 0.2, hull.get_center().z), Color(1, 1, 0.9)]]:
		var s := MeshInstance3D.new(); var sm := SphereMesh.new(); sm.radius = 0.12; sm.height = 0.24; sm.radial_segments = 6; sm.rings = 3
		s.mesh = sm
		var mat := StandardMaterial3D.new(); mat.albedo_color = Color.BLACK; mat.emission_enabled = true; mat.emission = l[1]; mat.emission_energy_multiplier = 6.0
		s.material_override = mat; s.position = l[0]; s.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		model.add_child(s)

## called once the unit is in the scene tree (rigs need global transforms)
func rig() -> void:
	if kind == "vehicle" and def.has("turret"): turret = _rig_turret(def.turret)

func _model_aabb() -> AABB:
	var out := AABB(); var first := true
	for mi in Models.meshes_of(model):
		var bb := Models.local_xform(self, mi) * mi.mesh.get_aabb()
		out = bb if first else out.merge(bb); first = false
	return out

func _rig_turret(r: Dictionary) -> Node3D:
	if r.has("node"): return model.find_child(r.node, true, false)
	var meshes := Models.meshes_of(model)
	var parts: Array[MeshInstance3D] = []
	var base: MeshInstance3D = null
	if r.has("mesh"):
		for mi in meshes:
			if (mi.name + mi.get_parent().name).to_lower().contains(r.mesh): parts.append(mi)
		if parts.is_empty(): return null
		var bb: AABB = parts[0].global_transform * parts[0].mesh.get_aabb()
		var c := bb.get_center(); c.x = bb.position.x + bb.size.z / 2.0   # the ring sits about one turret-width from the rear
		return _pivot_at(c, parts)
	var re := RegEx.create_from_string(r.parts)
	for mi in meshes:
		if re.search(mi.name) or re.search(mi.get_parent().name):
			parts.append(mi)
			if (mi.name + mi.get_parent().name).contains(r.pivot): base = mi
	if base == null: return null
	return _pivot_at((base.global_transform * base.mesh.get_aabb()).get_center(), parts)

## a pivot under the unit's own upright frame (inner nodes of a model may be rotated by its import)
func _pivot_at(world_point: Vector3, parts: Array[MeshInstance3D]) -> Node3D:
	var p := Node3D.new(); add_child(p); p.global_position = world_point
	for mi in parts: mi.reparent(p, true)
	return p

func _build_ring() -> void:
	ring = MeshInstance3D.new()
	var t := TorusMesh.new(); var rr := maxf(1.2, radius * 1.15)
	t.inner_radius = rr; t.outer_radius = rr + (0.25 if kind == "soldier" else 0.5); t.rings = 32; t.ring_segments = 3
	ring.mesh = t; ring.scale = Vector3(1, 0.03, 1)
	var m := StandardMaterial3D.new(); m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; m.albedo_color = Color("#7fe07f")
	m.no_depth_test = true; m.render_priority = 2
	ring.material_override = m; ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ring.visible = false; ring.top_level = true
	add_child(ring)

func set_selected(on: bool) -> void:
	ring.visible = on and alive

# ---------- the Marine figure (until real soldier models arrive)
func _build_soldier(medic: bool, civ := false) -> void:
	var camo := Paint.flat("#8a7d5e", 0.9); var vest := Paint.flat("#6b6249", 0.9); var skin := Paint.flat("#b98d6c", 0.8)
	var helm := Paint.flat("#736a50", 0.85); var blk := Paint.flat("#1c1c1a", 0.5)
	if civ:   # plain clothes: a shirt, trousers, no helmet, no rifle
		camo = Paint.flat(["#3d4250", "#5a4a3a", "#2e2e33", "#6a6a70", "#4a5a6a"].pick_random(), 0.9)
		vest = Paint.flat(["#a8302a", "#d8d4c8", "#3a6a9a", "#c9a23a", "#5a8a4a", "#8a4a8a", "#e0e0e0"].pick_random(), 0.9)
		skin = Paint.flat(["#b98d6c", "#8a5a3c", "#e0b896", "#5e3e2a"].pick_random(), 0.8)
	model = Node3D.new(); add_child(model)       # the figure, so it can crouch and lie down
	var add_box := func(size: Vector3, mat: Material, pos: Vector3) -> MeshInstance3D:
		var mi := MeshInstance3D.new(); var b := BoxMesh.new(); b.size = size; mi.mesh = b; mi.material_override = mat; mi.position = pos; model.add_child(mi); return mi
	for s in [1.0, -1.0]:
		var leg := MeshInstance3D.new(); var lm := BoxMesh.new(); lm.size = Vector3(0.2, 0.85, 0.2)
		leg.mesh = lm; leg.material_override = camo
		var hip := Node3D.new(); hip.position = Vector3(0, 0.85, s * 0.12); model.add_child(hip)
		hip.add_child(leg); leg.position = Vector3(0, -0.425, 0); legs.append(leg)
	add_box.call(Vector3(0.3, 0.6, 0.48), camo, Vector3(0, 1.12, 0))
	add_box.call(Vector3(0.36, 0.44, 0.5), vest, Vector3(0.01, 1.16, 0))
	add_box.call(Vector3(0.22, 0.22, 0.22), skin, Vector3(0, 1.53, 0))
	if civ:
		add_box.call(Vector3(0.36, 0.5, 0.5), vest, Vector3(0, 1.15, 0))
		add_box.call(Vector3(0.24, 0.08, 0.24), camo, Vector3(0, 1.67, 0))   # hair
		return
	add_box.call(Vector3(0.26, 0.34, 0.34), vest, Vector3(-0.24, 1.2, 0))
	add_box.call(Vector3(0.3, 0.12, 0.3), helm, Vector3(-0.01, 1.66, 0))
	add_box.call(Vector3(0.45, 0.12, 0.12), camo, Vector3(0.2, 1.25, 0.18))
	add_box.call(Vector3(0.55, 0.12, 0.12), camo, Vector3(0.25, 1.25, -0.18))
	add_box.call(Vector3(0.85, 0.07, 0.06), blk, Vector3(0.45, 1.3, -0.1))

func make_medic() -> void:
	medic = true
	if soldier: soldier.make_medic(); return
	var cross := MeshInstance3D.new(); var b := BoxMesh.new(); b.size = Vector3(0.05, 0.16, 0.16); cross.mesh = b
	cross.material_override = Paint.flat("#d8d4c8"); cross.position = Vector3(-0.37, 1.25, 0); model.add_child(cross)
	medic = true

# ---------- orders
func order(pos: Vector3, face: float, f: PackedInt32Array) -> void:
	goal = pos; goal_face = face; field = f
	if reviving: reviving.helped_by = null; reviving = null; revive_t = 0.0
	go_to(pos, face, false)

## steer toward a point. free: a spot the unit picked itself near its goal (cover, a firing position), reached in a
## straight line; otherwise the ordered goal, reached along the flow field
func go_to(pos: Vector3, face: float, free: bool) -> void:
	dest = pos; dest_face = face; free_dest = free; arrived = false; stuck_t = 0.0; stuck_from = position; backing = 0.0
	in_cover = false; cover_pending = false; cover_peek = Vector3.INF

## no progress for a while: close to the dest means close enough (stop there); far away, a vehicle backs up and tries again
func _check_stuck(dt: float) -> void:
	if arrived or controlled: stuck_t = 0.0; stuck_from = position; return
	if position.distance_to(stuck_from) > 1.5: stuck_t = 0.0; stuck_from = position; return
	stuck_t += dt
	if stuck_t < 4.0: return
	var d := Vector2(dest.x - position.x, dest.z - position.z).length()
	if d < 25.0:
		dest = position; arrived = true
		if not free_dest: goal = position
	elif kind == "vehicle":
		backing = 1.6
	stuck_t = 0.0; stuck_from = position

# ---------- per frame
func tick(dt: float, input: Dictionary) -> void:
	if not alive:
		if kind != "soldier" and combat and randf() < dt * 3.0:     # wrecks keep burning
			combat.fx.puff(position + Vector3(randf_range(-1, 1), 2.0, randf_range(-1, 1)), randf_range(1.2, 2.2), randf_range(4, 7), 0.15)
		return
	cd -= dt; cd2 -= dt
	if down:
		if soldier: soldier.animate(dt, 0.0, false, false, true)
		bleed -= dt
		if bleed <= 0.0: die()
		return
	if dodge_wait > 0.0:
		dodge_wait -= dt
		if dodge_wait <= 0.0: dodge_t = 0.7
	if not controlled and combat: _think(dt)
	match kind:
		"soldier": _tick_soldier(dt, input); _check_stuck(dt)
		"vehicle": _tick_vehicle(dt, input); _check_stuck(dt)
		"heli": _tick_heli(dt, input)
	if combat:
		if controlled: _manual_fire(input)
		elif reviving == null: _auto_fire()
	if soldier: soldier.animate(dt, move_speed, _has_target(), in_cover and arrived, false)
	position = Vector3(position.x, alt if kind == "heli" else 0.0, position.z)
	rotation.y = yaw
	if ring.visible: ring.global_position = Vector3(position.x, 0.15, position.z)

## the next point to head for: down the flow field while far, straight to the dest when close or in sight
func _waypoint() -> Vector3:
	var to_dest := Vector2(dest.x - position.x, dest.z - position.z)
	if field.size() > 0 and not free_dest:
		var k := grid.gi(position.x, position.z)
		var wide := kind == "vehicle"
		if k >= 0 and field[k] < 0 and not grid.clear_path(position.x, position.z, dest.x, dest.z, wide):
			var b := grid.back_on(field, position.x, position.z)    # pushed off the route: get back on it
			if b.x != INF: return Vector3(b.x, 0, b.y)
		if k >= 0 and field[k] > 0 and not (to_dest.length() < 30.0 and grid.clear_path(position.x, position.z, dest.x, dest.z, wide)):
			var p := grid.step(field, position.x, position.z)
			if p.x != INF:
				var p2 := grid.step(field, p.x, p.y)   # look two cells ahead: smoother turns
				if p2.x != INF: p = p2
				return Vector3(p.x, 0, p.y)
	return dest

func _tick_soldier(dt: float, input: Dictionary) -> void:
	var v := Vector2.ZERO
	if controlled:
		v = input.get("move", Vector2.ZERO)
		var aim: Vector3 = input.get("aim", position)
		yaw = atan2(-(aim.z - position.z), aim.x - position.x)
	elif dodge_t > 0.0:
		dodge_t -= dt; v = dodge_dir * 1.7; yaw = atan2(-dodge_dir.y, dodge_dir.x)
		if dodge_t <= 0.0: arrived = false        # then back to where it was going
	else:
		var wp := _waypoint()
		var d := Vector2(wp.x - position.x, wp.z - position.z)
		if Vector2(dest.x - position.x, dest.z - position.z).length() > 0.8 and d.length() > 0.05:
			v = d.normalized(); yaw = atan2(-v.y, v.x)
		else:
			arrived = true
			if cover_pending: in_cover = true; cover_pending = false
			yaw = _turn_toward(yaw, _yaw_to(target.position) if _has_target() else dest_face, 3.0 * dt)
	var sp: float = def.speed
	var nx := position.x + v.x * sp * dt; var nz := position.z + v.y * sp * dt
	if grid.walkable(nx, nz): position.x = nx; position.z = nz
	elif grid.walkable(nx, position.z): position.x = nx
	elif grid.walkable(position.x, nz): position.z = nz
	move_speed = v.length() * sp

func _tick_vehicle(dt: float, input: Dictionary) -> void:
	var thr := 0.0; var turn := 0.0
	if controlled:
		thr = input.get("throttle", 0.0); turn = input.get("steer", 0.0)
		var aim: Vector3 = input.get("aim", position)
		_aim_turret(atan2(-(aim.z - position.z), aim.x - position.x), dt)
	else:
		var to_dest := Vector2(dest.x - position.x, dest.z - position.z)
		if backing > 0.0:
			backing -= dt; thr = -1.0; turn = 0.6
		elif to_dest.length() > (7.0 if arrived else 3.0):    # once there, a nudge from a neighbor does not restart the drive
			var wp := _waypoint()
			var want := atan2(-(wp.z - position.z), wp.x - position.x)
			var df := angle_difference(yaw, want)
			turn = clampf(df * 2.0, -1.0, 1.0)
			thr = 1.0 if absf(df) < 0.7 else 0.15
			if to_dest.length() < 12.0: thr *= 0.5
			arrived = false
		else:
			arrived = true
			var df := angle_difference(yaw, dest_face)          # tracked vehicles pivot in place to face the order
			turn = clampf(df * 2.0, -1.0, 1.0) if absf(df) > 0.05 else 0.0
		if _has_target(): _aim_turret(_yaw_to(target.position), dt)   # no target: the turret stays where it last aimed
	yaw += turn * float(def.turn) * dt * (-1.0 if thr < 0.0 else 1.0)
	spd += thr * float(def.accel) * dt
	spd *= pow(0.8 if thr != 0.0 else 0.3, dt)
	spd = clampf(spd, -float(def.speed) * 0.4, float(def.speed))
	var dir := Vector3(cos(yaw), 0, -sin(yaw))
	var nx := position.x + dir.x * spd * dt; var nz := position.z + dir.z * spd * dt
	var sg := signf(spd) if spd != 0.0 else 1.0
	var front := Vector2(nx + dir.x * radius * sg, nz + dir.z * radius * sg)
	if grid.walkable(front.x, front.y) and grid.walkable(nx, nz): position.x = nx; position.z = nz
	else: spd *= -0.2

func _aim_turret(world_yaw: float, dt: float) -> void:
	if turret == null: return
	var want := angle_difference(yaw, world_yaw)
	turret_yaw += clampf(angle_difference(turret_yaw, want), -1.4 * dt, 1.4 * dt)
	turret.rotation.y = turret_yaw

func _tick_heli(dt: float, input: Dictionary) -> void:
	var acc := Vector2.ZERO; var climb := 0.0
	var floor_h := grid.roof_at(position.x, position.z)
	var cruise: float = def.cruise
	if controlled:
		acc = input.get("move", Vector2.ZERO); climb = input.get("climb", 0.0)
		var aim: Vector3 = input.get("aim", position)
		yaw = _turn_toward(yaw, atan2(-(aim.z - position.z), aim.x - position.x), 1.5 * dt)
	else:
		var d := Vector2(dest.x - position.x, dest.z - position.z); var L := d.length()
		if L > 4.0: acc = d / L * minf(1.0, L / 30.0); arrived = false
		else: arrived = true
		var want_alt := maxf(cruise, floor_h + 15.0)
		climb = clampf((want_alt - alt) * 0.3, -1.0, 1.0)
		if L > 8.0: yaw = _turn_toward(yaw, atan2(-d.y, d.x), 1.5 * dt)
		else: yaw = _turn_toward(yaw, _yaw_to(target.position) if _has_target() else dest_face, 1.0 * dt)
	vel += acc * 16.0 * dt
	vel *= pow(0.45, dt)
	if vel.length() > def.speed: vel = vel.normalized() * float(def.speed)
	var nx := position.x + vel.x * dt; var nz := position.z + vel.y * dt
	if grid.roof_at(nx, nz) > alt - 0.5: alt = minf(alt + 18.0 * dt, grid.roof_at(nx, nz) + 1.0); vel *= 0.8
	else: position.x = nx; position.z = nz
	alt += climb * 7.0 * dt
	alt = clampf(alt, grid.roof_at(position.x, position.z) if grid.is_land(position.x, position.z) else 3.0, 160.0)
	# tilt with speed, spin the rotors
	var fwd := vel.x * cos(yaw) - vel.y * sin(yaw); var side := vel.x * sin(yaw) + vel.y * cos(yaw)
	if model: model.rotation = Vector3(clampf(side * 0.012, -0.2, 0.2), 0, -clampf(fwd * 0.01, -0.25, 0.25))
	var spin := 26.0 if (alt > 0.2 or controlled) else 3.0
	if main_rotor: main_rotor.rotation.y += dt * spin
	if rotor_disc: rotor_disc.visible = spin > 10.0
	if tail_rotor: tail_rotor.rotation.z += dt * spin * 3.0

func _turn_toward(a: float, b: float, step: float) -> float:
	return a + clampf(angle_difference(a, b), -step, step)

# ---------- combat
## Units fight on their own: each picks the nearest alien it can see and shoots. A unit that stands where it was
## told and knows of an enemy it cannot see moves to a spot near its post (within its leash) that has a line of
## fire, and goes back to its post once things are quiet. Hold position: no moving, only shooting.
## Marines also take cover next to walls, throw themselves aside when a big bolt is coming, and when badly hit go
## down wounded instead of dying, until the medic or a buddy gets them up (Company runs the medics).
var combat: Combat
var medic := false
var cd := 0.0
var cd2 := 0.0
var target: Alien = null
var tt := 0.0
var lost_t := 0.0               # time since it last had a target in sight
var kills := 0
var down := false
var bleed := 0.0
var helped_by: Unit = null      # (wounded) who is coming to help
var reviving: Unit = null       # (helper) who it is helping
var revive_t := 0.0
var in_cover := false
var cover_pending := false
var cover_peek := Vector3.INF
var repo_t := 0.0
var dodge_t := 0.0
var dodge_wait := 0.0
var dodge_dir := Vector2.ZERO

func _has_target() -> bool:
	return target != null and is_instance_valid(target) and target.alive

func _yaw_to(p: Vector3) -> float:
	return atan2(-(p.z - position.z), p.x - position.x)

func _gun_range() -> float:
	match def.get("gun", "rifle"):
		"rifle": return 72.0
		"tank": return 95.0
		"bradley": return 88.0
		"mk19": return 85.0
		"m2": return 80.0
		_: return 110.0

func _think(dt: float) -> void:
	lost_t += dt; repo_t -= dt
	tt -= dt
	if tt > 0.0: return
	tt = randf_range(0.3, 0.5)
	var flying := kind == "heli" and alt > 5.0
	if kind == "heli" and not flying: target = null; return
	if def.get("gun", "") == "none": target = null; return      # civilians just keep walking
	var sight: float = def.sight
	target = combat.nearest_enemy(eye(), minf(sight, _gun_range()), not flying, def.get("gun", "") in ["tank", "apache"])
	if target: lost_t = 0.0
	if reviving or dodge_t > 0.0: return
	var hold: bool = platoon != null and platoon.hold
	if not arrived and not free_dest: return              # on the way where it was sent: shoot, keep moving
	if target == null:
		if free_dest and lost_t > 8.0:
			go_to(goal, goal_face, false)                    # quiet again: back to the post
		elif arrived and not hold and kind != "heli" and repo_t <= 0.0:
			repo_t = randf_range(5.0, 8.0)                   # look for a better spot now and then, not every moment
			var e := combat.nearest_any(position, sight)
			if e:
				var spot := _firing_spot(e)
				if spot != Vector3.INF: go_to(spot, atan2(-(e.position.z - spot.z), e.position.x - spot.x), true); combat.stats.repositioned += 1
	elif kind == "soldier" and arrived and not in_cover and not cover_pending:
		var c := _cover_spot(target, 3.0 if hold else float(def.leash))
		if c[0] != Vector3.INF:
			go_to(c[0], _yaw_to(target.position), true); cover_pending = true; cover_peek = c[1]; combat.stats.cover += 1

## a place near the post with a line of fire to e, that can be reached in a straight line
func _firing_spot(e: Alien) -> Vector3:
	var wide := kind == "vehicle"
	var leash: float = def.leash
	var best := Vector3.INF; var bd := INF
	for ring_i in 3:
		var r := leash * (0.35 + ring_i * 0.3)
		for k in 10:
			var a := k * TAU / 10.0 + ring_i * 0.3
			var p := Vector3(goal.x + cos(a) * r, 0, goal.z + sin(a) * r)
			if wide and not Platoon.free_spot(grid, p, true).is_equal_approx(p): continue
			if not wide and not grid.walkable(p.x, p.z): continue
			if not grid.los(p.x, p.z, e.position.x, e.position.z): continue
			if not grid.clear_path(position.x, position.z, p.x, p.z, wide): continue
			var d := p.distance_to(position)
			if d < bd: bd = d; best = p
	return best

## a spot close by, next to something solid, from which the enemy can still be shot; walls toward the enemy are best
## returns [spot, peek]: peek is where he leans out to shoot when the wall itself blocks the view (INF: no need)
func _cover_spot(t: Alien, reach: float) -> Array:
	var to_e := Vector2(t.position.x - position.x, t.position.z - position.z).normalized()
	var side := Vector3(-to_e.y, 0, to_e.x)
	var best := Vector3.INF; var bs := -INF; var best_peek := Vector3.INF
	for n in 50:
		var a := randf() * TAU; var r := randf_range(0.0, reach)
		var p := Vector3(position.x + cos(a) * r, 0, position.z + sin(a) * r)
		if p.distance_to(goal) > float(def.leash) or not grid.walkable(p.x, p.z): continue
		var wall := Vector2.ZERO
		for o in [Vector2(2.0, 0), Vector2(-2.0, 0), Vector2(0, 2.0), Vector2(0, -2.0), Vector2(1.5, 1.5), Vector2(-1.5, 1.5), Vector2(1.5, -1.5), Vector2(-1.5, -1.5)]:
			var k := grid.gi(p.x + o.x, p.z + o.y)
			if k >= 0 and grid.block[k] == 1: wall += o
		if wall == Vector2.ZERO: continue
		var peek := Vector3.INF
		if not grid.los(p.x, p.z, t.position.x, t.position.z):
			for sgn in [1.0, -1.0]:
				var q: Vector3 = p + side * 1.8 * sgn
				if grid.walkable(q.x, q.z) and grid.los(q.x, q.z, t.position.x, t.position.z): peek = q; break
			if peek == Vector3.INF: continue
		var score := wall.normalized().dot(to_e) - r * 0.05 + (0.3 if peek != Vector3.INF else 0.0)   # a wall in front, leaning out, is best
		if score > bs: bs = score; best = p; best_peek = peek
	return [best, best_peek]

## where this unit sees and shoots from: a Marine in cover leans out around the corner
func eye() -> Vector3:
	return cover_peek if (in_cover and cover_peek != Vector3.INF) else position

func _auto_fire() -> void:
	if not _has_target(): return
	var tp := target.position
	if Vector2(tp.x - position.x, tp.z - position.z).length() > _gun_range() * 1.1: return
	var aim := Vector3(tp.x, target.center_y(), tp.z)
	match kind:
		"soldier":
			if dodge_t > 0.0: return
			weapon_fire(aim, false, false)
		"vehicle":
			if turret and absf(angle_difference(yaw + turret_yaw, _yaw_to(tp))) > 0.12: return
			if turret == null and absf(angle_difference(yaw, _yaw_to(tp))) > 0.3: return
			weapon_fire(aim, false, def.gun == "tank" and target.type != "walker")
		"heli":
			if alt < 5.0: return
			weapon_fire(aim, false, false)
			if def.gun == "apache" and (target.type == "walker" or target.type == "spire") and randf() < 0.02: weapon_fire(aim, false, true)

func _manual_fire(input: Dictionary) -> void:
	var aim: Vector3 = input.get("aim", position)
	if input.get("fire", false): weapon_fire(aim, true, false)
	if input.get("fire2", false): weapon_fire(aim, true, true)

## fire the unit's weapon at a point. Vehicles shoot along the barrel and helicopters within a cone off the nose,
## out to the distance of the point.
func weapon_fire(to: Vector3, manual: bool, secondary: bool) -> void:
	var g: String = def.get("gun", "rifle")
	if g == "none": return
	var from := Vector3(position.x, alt + 1.6, position.z)
	if kind == "soldier":
		if cd > 0.0: return
		var e := eye(); from.x = e.x; from.z = e.z
		from.y = 1.0 if in_cover else 1.3
		combat.hitscan(from, to, {"range": 100.0, "spread": 0.03 if manual else 0.045, "dmg": 2.0}, self)
		if soldier: soldier.fire()
		cd = 0.1 if manual else randf_range(0.3, 0.7) * (1.0 if arrived else 2.0)
		return
	var base := yaw + turret_yaw if turret else yaw
	var want := _yaw_to(to)
	var cone := 0.0 if kind == "vehicle" else (1.8 if g == "doorguns" else (0.12 if secondary else 0.6))
	var a := base + clampf(angle_difference(base, want), -cone, cone)
	var dist := maxf(6.0, Vector2(to.x - position.x, to.z - position.z).length())
	var tgt := Vector3(position.x + cos(a) * dist, to.y, position.z - sin(a) * dist)
	var muzzle := func(d: float) -> Vector3: return Vector3(position.x + cos(a) * d, from.y + 0.6, position.z - sin(a) * d)
	var air := {"range": 220.0, "air": true}
	match g:
		"tank":
			if secondary:
				if cd2 > 0.0: return
				combat.hitscan(muzzle.call(2.2), tgt, {"range": 140.0, "spread": 0.02, "dmg": 2.0, "color": Color("#ffb347")}, self)
				cd2 = 0.07 if manual else 0.15
			else:
				if cd > 0.0: return
				var m: Vector3 = muzzle.call(7.5); m.y = 2.2
				combat.hitscan(m, tgt, {"range": 400.0, "spread": 0.003, "splash": 4.5, "edmg": 95.0, "color": Color("#ffd27a"), "tl": 0.12}, self)
				cd = 4.0
				for k in 10: combat.fx.puff(m, randf_range(0.6, 1.3), 2.0, 0.7)
				combat.fx.flash(m, 4.0)
		"bradley":
			if cd > 0.0: return
			combat.hitscan(muzzle.call(4.0), tgt, {"range": 200.0, "spread": 0.012, "splash": 2.2, "edmg": 14.0, "color": Color("#ffc25a"), "hurt_units": false}, self)
			cd = 0.28 if manual else 0.4
		"m2":
			if cd > 0.0: return
			combat.hitscan(muzzle.call(1.0), tgt, {"range": 140.0, "spread": 0.03, "dmg": 3.0, "color": Color("#ffb347")}, self)
			cd = 0.1 if manual else 0.16
		"mk19":
			if cd > 0.0: return
			combat.hitscan(muzzle.call(1.5), tgt, {"range": 160.0, "spread": 0.025, "splash": 3.2, "edmg": 18.0, "color": Color("#ffc25a"), "hurt_units": false, "tl": 0.1}, self)
			cd = 0.5 if manual else 0.8
		"doorguns":
			if cd > 0.0: return
			var o := air.duplicate(); o.merge({"spread": 0.05, "dmg": 1.0, "color": Color("#ffb347")})
			combat.hitscan(muzzle.call(1.5), tgt, o, self)
			cd = 0.07
		"apache":
			if secondary:
				if cd2 > 0.0: return
				var o := air.duplicate(); o.merge({"range": 500.0, "spread": 0.002, "splash": 9.0, "edmg": 130.0, "color": Color.WHITE, "tl": 0.3})
				combat.hitscan(muzzle.call(2.0), tgt, o, self)
				cd2 = 3.0
			else:
				if cd > 0.0: return
				var o := air.duplicate(); o.merge({"spread": 0.03, "splash": 1.2, "edmg": 3.0, "color": Color("#ffc25a"), "hurt_units": false})
				combat.hitscan(muzzle.call(3.0), tgt, o, self)
				cd = 0.22

# ---------- getting hurt
func take_damage(amt: float, big := false) -> void:
	if not alive: return
	if down:
		if big: die()
		return
	hp -= amt
	if combat: combat.unit_hit.emit(self)
	if hp > 0.0: return
	var chance: float = float(Defs.WOUNDS.down_chance) * (0.5 if big else 1.0)
	if kind == "soldier" and randf() < chance: go_down()
	else: die()

func go_down() -> void:
	down = true; hp = 1.0; bleed = Defs.WOUNDS.bleed; in_cover = false; cover_pending = false; target = null; dodge_t = 0.0
	if reviving: reviving.helped_by = null; reviving = null
	if soldier: soldier.lie = 1.0; soldier.animate(0.0, 0.0, false, false, true)
	if combat: combat.stats.down += 1
	if combat and not def.get("civ", false): combat.say("%s is down! %s" % [callsign, "Doc is hit!" if medic else "Corpsman up!"])

func revive() -> void:
	down = false; hp = Defs.WOUNDS.revive_hp; helped_by = null
	go_to(goal, goal_face, false)
	if combat: combat.stats.revived += 1
	if combat and not def.get("civ", false): combat.say("%s is back up." % callsign)

func die() -> void:
	alive = false; down = false; hp = 0.0; target = null
	set_selected(false)
	if reviving: reviving.helped_by = null; reviving = null
	if kind == "soldier":
		if soldier: soldier.lie = 1.0; soldier.animate(0.0, 0.0, false, false, true)
		if combat:
			combat.fx.scorch(position.x, position.z, 0.9, Color("#4a1414"))
			combat.stats.kia += 1
			if not def.get("civ", false): combat.say("%s is KIA." % callsign)
		return
	for mi in Models.meshes_of(self):
		if mi == ring: continue
		for s in mi.mesh.get_surface_count():
			var m := mi.get_active_material(s)
			if m: mi.set_surface_override_material(s, Models.burnt(m))
	if kind == "heli":
		alt = grid.roof_at(position.x, position.z); position.y = alt
		if model: model.rotation = Vector3(0.5, 0, 0.2)
	if combat:
		combat.fx.explosion(position + Vector3(0, 1, 0), 4.0)
		combat.fx.fire(Vector3(position.x, position.y + 1.0, position.z), 1.3, 90.0)     # the wreck burns for a while
		combat.say("We lost %s (%s)." % [callsign, def.name])

## a big bolt will land near: most Marines see it and throw themselves out of the way
func dodge_from(land: Vector3, eta: float) -> void:
	if down or controlled or not alive or randf() > float(Defs.WOUNDS.dodge_react): return
	var away := Vector2(position.x - land.x, position.z - land.z)
	if away.length() < 0.3: away = Vector2.from_angle(randf() * TAU)
	dodge_dir = away.normalized().rotated(randf_range(-0.5, 0.5))
	dodge_wait = minf(randf_range(0.12, 0.35), maxf(0.05, eta - 0.6))
	if combat: combat.stats.dodge += 1
