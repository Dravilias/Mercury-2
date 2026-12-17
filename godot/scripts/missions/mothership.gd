## The finale: the mothership comes down over Foley Square and lowers a tether into the square. Three pylons around it
## (spires) feed its shield; while one stands the jets stay away. With the shield down, troops have to get under the
## tether and lase its core for the fleet: everything that flies or floats then hits the ship until it breaks, burns
## and goes down into the East River. Points come from the map definition ("mothership_mission").
class_name MothershipMission
extends Mission

const LASE_TIME := 120.0         # seconds of lasing with enough troops under the tether
const LASE_NEED := 4             # ground units within LASE_R of the anchor
const LASE_R := 60.0
const SHIP_BOTTOM := 150.0      # the hull's underside over the square

var M: Dictionary
var ANCHOR: Vector3
var pylons: Array[Alien] = []
var lase := 0.0                  # 0..1
var phase := "arrive"            # arrive, pylons, lase, falling, down
var beam: MeshInstance3D
var beam_mat: StandardMaterial3D
var shield: MeshInstance3D
var shield_mat: StandardMaterial3D
var box: AABB                    # the ship's hull, relative to its position
var shadow_off := Vector3.ZERO

func run() -> void:
	M = map.def.mothership_mission
	ANCHOR = spot(Vector3(M.anchor[0], 0, M.anchor[1]))
	for id in M.start:
		var s: Array = M.start[id]
		company.deploy(company.platoon(id), spot(Vector3(s[0], 0, s[1])), M.face, 30.0 if id == "apaches" else 0.0)
	started_ground = true
	rig.target = Vector3(M.cam[0], 0, M.cam[1]); rig.dist = 240.0; rig.dist_t = 200.0
	_measure_ship()
	_garrison()
	objective("Stand by. The mothership is moving.")
	radio("Mercury Actual", "All units, Mercury. The big one is moving. It's coming down over Foley Square.")
	await _ship_arrives()
	if over: return
	_build_beam()
	radio("Mercury Actual", "It's lowering something into the square. Three pylons around it are feeding a shield. Take them out.")
	await wait(3.0)
	radio("Mercury Air", "Nothing gets near that ship while the pylons are up. Tanks and Hellfires on the pylons.")
	phase = "pylons"
	for p in pylons: hot(p.position, "Shield pylon", false)
	if M.has("bravo"): bravo(M.bravo, M.face)
	_waves(); _pods(); _ship_fire()
	var left := pylons.size()
	while left > 0 and not over:
		objective("Destroy the shield pylons: %d left (sectors %s)." % [left, ", ".join(PackedStringArray(_pylon_sectors()))], true)
		await wait(1.0)
		var n := 0
		for p in pylons: if p.alive: n += 1
		if n < left:
			left = n
			shield_mat.albedo_color.a = 0.022 * left + 0.015
			fx.flash(mothership.position + box.get_center(), 30.0, Color("#ff5030"), 0.4)
			if left > 0: radio("Mercury Actual", "Pylon down! %s to go. The shield is flickering." % ["One", "Two"][left - 1])
	if over: return
	shield.visible = false
	_ship_blasts(6, 1.0)
	radio("Mercury Air", "The shield is down! Every gun in the fleet is waiting on you, Mercury.")
	await wait(3.0)
	radio("Mercury Actual", "We need the core lased. Get troops under the tether in sector %s and keep them there." % sector(ANCHOR))
	hot(ANCHOR, "The tether", false)
	phase = "lase"
	_counterattack()
	while lase < 1.0 and not over:
		await wait(0.5)
		var n := _ours_near(ANCHOR, LASE_R)
		var before := lase
		if n >= LASE_NEED: lase = minf(1.0, lase + 0.5 / LASE_TIME)
		else: lase = maxf(0.0, lase - 0.5 / LASE_TIME * 0.3)
		objective("Lase the core: %d%% (%d of %d units under the tether, sector %s). Air strikes available (X)." % [int(lase * 100.0), mini(n, LASE_NEED), LASE_NEED, sector(ANCHOR)], true)
		for mark in [0.25, 0.5, 0.75]:
			if before < mark and lase >= mark: _fleet_volley(mark)
		if before > 0.0 and lase == 0.0: radio("Mercury Guns", "Lost the laser! Get back under the tether!")
	if over: return
	await _ship_falls()
	if over: return
	finish(true, "The mothership is down. New York is ours.")

func _pylon_sectors() -> Array:
	var out: Array = []
	for p in pylons: if p.alive: out.append(sector(p.position))
	return out

func _garrison() -> void:
	for q in M.pylons:
		var at := spot(Vector3(q[0], 0, q[1]))
		pylons.append(combat.spawn("spire", at, {"hp": 650.0}))
		var gw := combat.spawn("walker", spot(at + Vector3(20, 0, 20))); gw.face = -M.face
		combat.spawn_squad(spot(at + Vector3(-14, 0, 14)), 5, at + Vector3(0, 0, 12))
	combat.spawn_squad(spot(ANCHOR + Vector3(-15, 0, 15)), 6, ANCHOR + Vector3(0, 0, 15))
	combat.spawn_squad(spot(ANCHOR + Vector3(15, 0, 15)), 6, ANCHOR + Vector3(10, 0, 15))
	for p in M.posts:
		var q := spot(Vector3(p[0], 0, p[1]))
		combat.spawn_squad(q, 5, q)
	for p in M.walkers:
		var w := combat.spawn("walker", spot(Vector3(p[0], 0, p[1]))); w.face = -M.face
	for i in 4:
		var d: Alien = combat.spawn("drone", ANCHOR + Vector3(-90 + i * 60, 0, 80)); d.alt = 18.0 + i * 3.0

# ---------- the ship
## the hull's box, relative to the ship's position (for blasts on it and the tether's length)
func _measure_ship() -> void:
	var first := true
	for mi in Models.meshes_of(mothership):
		var b: AABB = mi.global_transform * mi.get_aabb()
		box = b if first else box.merge(b); first = false
	box.position -= mothership.position
	shadow_off = ms_shadow.position - mothership.position
	if Game.args.has("test"): print("SHIP at %s box %s" % [mothership.position, box])

func _place_ship(p: Vector3) -> void:
	mothership.position = p
	ms_shadow.position = p + shadow_off
	if shield: shield.position = p + box.get_center()

## from where it hangs over the city it glides in and sinks over the square
func _ship_arrives() -> void:
	var from := mothership.position
	var to := ANCHOR + Vector3(0, SHIP_BOTTOM - box.position.y, 0) - Vector3(box.get_center().x, 0, box.get_center().z)
	var t := 0.0; var T := 25.0
	if Game.args.has("test"): T = 8.0
	while t < T and not over:
		var dt: float = await ticked
		t += dt
		var k := smoothstep(0.0, 1.0, t / T)
		_place_ship(from.lerp(to, k))
		rig.shake = maxf(rig.shake, 0.15)
	_place_ship(to)

func _build_beam() -> void:
	var bottom := mothership.position.y + box.position.y
	beam = MeshInstance3D.new(); var c := CylinderMesh.new()
	c.top_radius = 5.0; c.bottom_radius = 3.0; c.height = bottom; c.radial_segments = 12
	beam.mesh = c; beam.position = ANCHOR + Vector3(0, bottom / 2.0, 0)
	beam_mat = StandardMaterial3D.new(); beam_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	beam_mat.albedo_color = Color(1.0, 0.18, 0.06, 0.55); beam_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	beam_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD; beam_mat.disable_fog = true; beam_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	beam.material_override = beam_mat; beam.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	world.add_child(beam)
	map.grid.solid(ANCHOR.x - 3, ANCHOR.z - 3, ANCHOR.x + 3, ANCHOR.z + 3, 4.0)
	fx.scorch(ANCHOR.x, ANCHOR.z, 14.0, Color("#1a0d0a"))
	combat.boom(ANCHOR + Vector3(0, 1, 0), 9.0, 0.0, true)
	rig.shake = 0.6
	# the shield: a red skin around the hull, thinner with every pylon lost
	shield = MeshInstance3D.new(); var s := SphereMesh.new()
	var r := maxf(box.size.x, box.size.z) * 0.56
	s.radius = r; s.height = box.size.y * 1.8; s.radial_segments = 24; s.rings = 12
	shield.mesh = s
	shield_mat = StandardMaterial3D.new(); shield_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	shield_mat.albedo_color = Color(1.0, 0.25, 0.12, 0.08); shield_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	shield_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD; shield_mat.disable_fog = true; shield_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	shield.material_override = shield_mat; shield.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	world.add_child(shield)
	_place_ship(mothership.position)

func tick(dt: float) -> void:
	super.tick(dt)
	if beam and beam.visible:
		var k := 1.0 + sin(now() * 7.0) * 0.12
		beam.scale = Vector3(k, 1, k)
		if randf() < dt * 6.0:
			fx.spark(ANCHOR + Vector3(0, 1, 0), Vector3(randf_range(-6, 6), randf_range(4, 10), randf_range(-6, 6)), 0.5, Color("#ff5a30"), 0.4)

## a random point on the hull's underside, in the world
func _hull_point(under := true) -> Vector3:
	var p := box.position + Vector3(randf() * box.size.x, (randf_range(0.0, 0.35) if under else randf()) * box.size.y, randf() * box.size.z)
	return mothership.position + p.lerp(box.get_center(), 0.25)

func _ship_blasts(n: int, every: float) -> void:
	for i in n:
		if over and phase != "falling": return
		var p := _hull_point()
		fx.explosion(p, randf_range(6.0, 12.0))
		fx.flash(p, 20.0, Color("#ffb060"), 0.25)
		for k in 5: fx.puff(p + Vector3(randf_range(-6, 6), randf_range(-3, 3), randf_range(-6, 6)), randf_range(6, 10), randf_range(8, 14), 0.2, 1.0)
		await wait(every)

# ---------- what the ship does
## a beam from the hull onto our people, every half minute or so
func _ship_fire() -> void:
	var first := true
	while not over and phase in ["pylons", "lase"]:
		await wait(randf_range(14.0, 22.0))
		if over or not (phase in ["pylons", "lase"]): return
		var ground: Array[Unit] = []
		for u in company.units: if u.alive and not u.down and u.kind != "heli": ground.append(u)
		if ground.is_empty(): continue
		for k in (2 if phase == "lase" else 1):
			var t: Unit = ground.pick_random()
			var from := _hull_point()
			fx.flash(from, 25.0, Color("#ff4020"), 0.3)
			combat.fire_bolt(from, t.position + Vector3(randf_range(-4, 4), 0.5, randf_range(-4, 4)), 130.0, 40.0, 6.0, 0.0, true)
		if first: first = false; radio("Mercury Actual", "The ship is firing on the ground! Keep moving, don't bunch up!")

## drop pods: they streak down out of the hull and burst open with a squad, between the ship and our people
func _pods() -> void:
	while not over and phase in ["pylons", "lase"]:
		await wait(randf_range(24.0, 34.0))
		if over or not (phase in ["pylons", "lase"]): return
		if combat.enemies.size() > 90: continue
		var ours := _our_center()
		for k in 2:
			var at: Vector3
			if phase == "lase": at = ANCHOR + Vector3(randf_range(-60, 60), 0, randf_range(-70, -30))
			else:            # ahead of our lines, not on top of them
				var L := ours.distance_to(ANCHOR)
				at = ANCHOR + (ours - ANCHOR) / maxf(L, 1.0) * maxf(20.0, L - randf_range(80.0, 110.0)) + Vector3(randf_range(-40, 40), 0, randf_range(-20, 20))
			_pod(spot(at))
		hot(ours.lerp(ANCHOR, 0.5), "Drop pods inbound")

func _pod(at: Vector3) -> void:
	var from := _hull_point()
	var pod := MeshInstance3D.new(); var c := CapsuleMesh.new(); c.radius = 1.2; c.height = 4.0; pod.mesh = c
	pod.material_override = Paint.flat("#2a2a2e", 0.6); world.add_child(pod)
	var t := 0.0; var T := 2.2
	while t < T and not over:
		var dt: float = await ticked
		t += dt
		pod.position = from.lerp(at, t / T)
		if randf() < 0.7: fx.puff(pod.position + Vector3(0, 2, 0), randf_range(1.0, 1.8), 2.5, 0.3, 0.3)
	pod.position = at + Vector3(0, 1.2, 0)
	pod.rotation.z = randf_range(-0.3, 0.3)
	if over: return
	combat.boom(at + Vector3(0, 0.5, 0), 4.0, 0.0, true)
	combat.spawn_squad(at, 5)

func _waves() -> void:
	var n := 0
	while not over and phase in ["pylons", "lase"]:
		await wait(randf_range(22.0, 30.0))
		if over or phase == "falling": return
		if combat.enemies.size() > 90: continue
		n += 1
		var W: Array = M.waves
		var at := spot(Vector3(randf_range(W[0], W[1]), 0, W[2]))
		combat.spawn_squad(at, 5)
		if n % 3 == 0:
			var w := combat.spawn("walker", at); w.face = -M.face
		if n % 2 == 0:
			for i in 2:
				var d: Alien = combat.spawn("drone", at + Vector3(i * 10, 0, 0)); d.alt = 18.0 + i * 4.0
		hot(at, "Contact, enemy reinforcements")

## once the lasing starts they throw everything at the tether
func _counterattack() -> void:
	for k in 4:
		await wait(25.0)
		if over or phase != "lase": return
		var W: Array = M.waves
		for j in 3: combat.spawn_squad(spot(Vector3(randf_range(W[0], W[1]), 0, W[2])), 5)
		var w := combat.spawn("walker", spot(ANCHOR + Vector3(randf_range(-80, 80), 0, -150))); w.face = -M.face
		hot(ANCHOR + Vector3(0, 0, -80), "Enemy counterattack on the tether")

# ---------- the fleet hits the ship
func _fleet_volley(mark: float) -> void:
	var lines := {0.25: ["Mercury Guns", "Laser is good. Tomahawks away!"],
		0.5: ["Hornet 1-1", "Hornets in on the hull. Hitting it with everything."],
		0.75: ["Mercury Actual", "It's burning! Keep that laser on it!"]}
	radio(lines[mark][0], lines[mark][1])
	_missiles(6)
	if mark >= 0.5: _jets_over_ship()
	_ship_blasts(8, 0.6)

## missiles climbing from the sea onto the hull
func _missiles(n: int) -> void:
	for i in n:
		if over: return
		var from := ddg_pos + Vector3(randf_range(-20, 20), 14, 0)
		var to := _hull_point()
		var m := MeshInstance3D.new(); var c := CylinderMesh.new(); c.top_radius = 0.3; c.bottom_radius = 0.3; c.height = 3.0
		m.mesh = c; m.material_override = Paint.flat("#d8d8d0"); world.add_child(m)
		m.position = from
		_fly_missile(m, to)
		await wait(0.35)

func _fly_missile(m: Node3D, to: Vector3) -> void:
	var from := m.position
	var t := 0.0; var T := from.distance_to(to) / 260.0
	while t < T:
		var dt: float = await ticked
		t += dt
		var k := t / T
		var p := from.lerp(to, k) + Vector3(0, sin(k * PI) * 80.0, 0)
		var d := p - m.position
		m.position = p
		if d.length() > 0.01 and absf(d.normalized().y) < 0.99:
			m.look_at(p + d, Vector3.UP)
			m.rotate_object_local(Vector3.RIGHT, PI / 2.0)
		fx.puff(p, 1.2, 1.5, 0.85, 0.2)
	m.queue_free()
	fx.explosion(to, 8.0); fx.flash(to, 20.0, Color("#ffb060"), 0.2)

func _jets_over_ship() -> void:
	var c := mothership.position + box.get_center()
	for k in 4:
		var j := Models.instance("md_fa18ef"); world.add_child(j)
		var side := Vector3(k * 20.0 - 30.0, 0, 0)
		j.position = Vector3(c.x, c.y - 10.0, c.z + 900.0) + side + Vector3(0, 0, k * 30.0)
		var to := Vector3(c.x, c.y + 40.0, c.z - 1100.0) + side
		j.rotation.y = atan2(-(to.z - j.position.z), to.x - j.position.x)
		flights.append({"node": j, "path": [to], "speed": 170.0, "remove": true})

## the core gives: blasts all along the hull, the tether dies, the ship rolls over and goes down east into the river
func _ship_falls() -> void:
	phase = "falling"
	radio("Mercury Guns", "Core is breached! She's coming apart!")
	objective("The mothership is going down.")
	for sq in combat.squads: sq.broken = 999.0           # without the ship they break
	_ship_blasts(30, 0.4)
	await wait(4.0)
	beam.visible = false
	fx.flash(ANCHOR + Vector3(0, 10, 0), 40.0, Color("#ff5030"), 0.5)
	radio("Mercury Actual", "The tether is gone! Look at it!")
	var from := mothership.position
	var to := from + Vector3(900, -from.y - 60.0, -250)
	var t := 0.0; var T := 26.0
	while t < T:
		var dt: float = await ticked
		t += dt
		var k := t / T
		_place_ship(from.lerp(to, k * k))
		mothership.rotation = Vector3(0.0, k * 0.3, -k * 0.35)
		if randf() < dt * 5.0:
			var p := _hull_point(false)
			fx.explosion(p, randf_range(5.0, 10.0))
		if randf() < dt * 12.0:
			fx.puff(_hull_point(false), randf_range(8, 14), randf_range(10, 18), 0.15, 2.0)
		rig.shake = maxf(rig.shake, 0.2)
	var hit := to + Vector3(0, 40, 0)
	for k in 8: fx.explosion(hit + Vector3(randf_range(-60, 60), randf_range(0, 60), randf_range(-40, 40)), 30.0)
	fx.flash(hit, 80.0, Color("#ffd27a"), 1.0)
	mothership.visible = false; ms_shadow.visible = false
	rig.shake = 1.0
	smoke_cols.append(Vector3(hit.x, 0, hit.z))
	phase = "down"
	await wait(3.0)
	radio("Mercury Actual", "It's down. It's in the river. All units, Mercury... it's over. Well done, Marines.")
	await wait(4.0)

func _our_center() -> Vector3:
	var c := Vector3.ZERO; var n := 0
	for u in company.units:
		if u.alive and u.kind != "heli": c += u.position; n += 1
	return c / n if n > 0 else map.fob

func _ours_near(p: Vector3, r: float) -> int:
	var n := 0
	for u in company.units:
		if u.alive and not u.down and u.kind != "heli" and Vector2(u.position.x - p.x, u.position.z - p.z).length() < r: n += 1
	return n
