## Downed bird: a Black Hawk goes down over City Hall Park. Its crew (four men, two hurt) holds out at the wreck.
## Fight up from the south, reach them, keep the park while the medevac bird comes in, and get them out.
## Lose the crew or the medevac and the mission fails. No spire here: the Hornets are cleared (X).
## Points come from the map definition ("rescue_mission").
class_name RescueMission
extends Mission

const CREW_DEF := {"id": "crew", "name": "Super Six-Four", "short": "CREW", "card": "Crew", "men": "crew", "unit": "marine", "count": 4,
	"formation": "blob", "names": ["CW3 Durant", "CW2 Field", "SSG Yates", "SGT Bell"], "ack": ["Super Six-Four, we're alive!"], "move": ["Moving!"], "medic": false}

var R: Dictionary
var SITE: Vector3
var crew: Platoon

func run() -> void:
	R = map.def.rescue_mission
	SITE = spot(Vector3(R.site[0], 0, R.site[1]))
	for id in R.start:
		var s: Array = R.start[id]
		company.deploy(company.platoon(id), spot(Vector3(s[0], 0, s[1])), R.face, 30.0 if id == "apaches" else 0.0)
	started_ground = true
	rig.target = Vector3(R.cam[0], 0, R.cam[1]); rig.dist = 220.0; rig.dist_t = 180.0
	_garrison()
	radio("Mercury Actual", "All units, Mercury. We have a bird going down near City Hall.")
	await _crash()
	if over: return
	objective("Reach the crash site in City Hall Park (sector %s)." % sector(SITE))
	radio("Super Six-Four", "Mercury, Super Six-Four, we're down in the park! Two wounded, they're all around us!")
	hot(SITE, "Crash site", false)
	_waves()
	var reached := await wait_until(func(): return _ours_near(SITE, 35.0) >= 4, 900.0)
	if over: return
	if not reached: finish(false, "We never reached the crash site."); return
	radio("Mercury Actual", "You're at the wreck. Medevac is spinning up. Hold the park.")
	objective("Hold the park: the medevac is inbound.")
	await wait(40.0)
	if over: return
	var lz := Platoon.free_spot(map.grid, SITE + Vector3(25, 0, 25), false)
	radio("Dustoff 7", "Dustoff seven, two minutes out. Keep their heads down.")
	await wait(20.0)
	var ok := await _medevac(lz)
	if over: return
	if not ok: finish(false, "The medevac went down."); return
	finish(true, "Super Six-Four is out. Nobody gets left behind.")

## a Black Hawk crosses the city, is hit, spins down into the park; its crew climbs out of the wreck
func _crash() -> void:
	var start := SITE + Vector3(-500, 60, 300)
	var bh := Models.instance("md_uh60m"); world.add_child(bh)
	bh.position = start
	var f := {"node": bh, "path": [SITE + Vector3(-60, 45, 40), SITE + Vector3(0, 1.0, 0)], "speed": 40.0, "rotor": true}
	flights.append(f)
	while not f.get("done", false) and not over:
		if bh.position.distance_to(SITE) < 90.0:
			bh.rotation.y += 0.25           # spinning down, smoking
			fx.puff(bh.position + Vector3(0, 2, 0), randf_range(1.5, 2.5), 4.0, 0.2, 1.0)
		await ticked
	flights.erase(f)
	combat.boom(SITE + Vector3(0, 1, 0), 6.0, 60.0, false)
	for mi in Models.meshes_of(bh):
		for k in mi.mesh.get_surface_count(): mi.set_surface_override_material(k, Models.burnt(mi.mesh.surface_get_material(k)))
	bh.rotation = Vector3(0.35, bh.rotation.y, 0.2)
	map.grid.solid(SITE.x - 4, SITE.z - 4, SITE.x + 4, SITE.z + 4, 4.0)
	_burn(bh)
	# the crash site reads without the objective text: a gouge torn along the approach, rotor blades and panels
	# thrown ahead of it, and a column of smoke that stands over the park
	var dir := Vector3(60, 0, -40).normalized()          # the last leg of its path, from SITE + (-60, 45, 40)
	for k in 6: fx.scorch(SITE.x - dir.x * k * 4.0, SITE.z - dir.z * k * 4.0, 5.0 - k * 0.5, Color("#2a1f16"))
	var dark := Paint.flat("#1e2022", 0.6); var olive := Models.burnt(Paint.flat("#4a4e3a", 0.8))
	for k in 9:
		var p := SITE + dir * randf_range(4, 22) + Vector3(randf_range(-9, 9), 0, randf_range(-9, 9))
		var mi := MeshInstance3D.new(); var bm := BoxMesh.new()
		bm.size = Vector3(randf_range(3.5, 7.0), 0.08, 0.5) if k < 4 else Vector3(randf_range(0.8, 2.2), randf_range(0.1, 0.6), randf_range(0.8, 1.8))
		mi.mesh = bm; mi.material_override = dark if k < 4 else olive
		mi.position = Vector3(p.x, 0.15, p.z); mi.rotation = Vector3(randf_range(-0.2, 0.2), randf() * TAU, randf_range(-0.2, 0.2))
		world.add_child(mi)
	smoke_cols.append(SITE)
	crew = Platoon.new(CREW_DEF); crew.hold = true; allies.platoons.append(crew)
	allies.deploy(crew, spot(SITE + Vector3(8, 0, 8)), R.face)
	for i in [1, 3]: crew.units[i].go_down()
	_watch_crew()

func _burn(n: Node3D) -> void:
	while not over:
		fx.puff(n.position + Vector3(randf_range(-2, 2), 3, randf_range(-2, 2)), randf_range(1.5, 2.5), randf_range(5, 8), 0.15, 2.0)
		await wait(0.4)

func _watch_crew() -> void:
	while not over:
		await wait(1.0)
		var alive := 0
		for u in crew.units: if (u.alive and u.visible) or u.get_meta("saved", false): alive += 1
		if alive == 0: finish(false, "We lost the crew of Super Six-Four."); return

## the medevac lands, the crew (and their wounded) get aboard, it lifts off; it can be shot down
func _medevac(lz: Vector3) -> bool:
	var start := carrier_pos + Vector3(0, 40, 0)
	var bh := Unit.new(); world.add_child(bh)
	bh.setup("uh60m", map.grid, start, PI / 2.0)
	bh.callsign = "Dustoff 7"; bh.combat = combat; bh.alt = start.y; bh.position = start
	combat.transports.append(bh)
	var f := {"node": bh, "path": [lz + Vector3(0, 30, 0), lz + Vector3(0, 0.3, 0)], "speed": 34.0, "rotor": true}
	flights.append(f)
	while not f.get("done", false) and not over and bh.alive: await ticked
	if not bh.alive or over: return false
	radio("Dustoff 7", "On the ground! Get them aboard!")
	objective("Get the crew to the medevac.")
	crew.hold = false
	for u in crew.units:
		if u.alive:
			if u.down: u.revive()      # carried: their buddies bring them
			u.order(lz + Vector3(randf_range(-3, 3), 0, randf_range(-3, 3)), R.face, PackedInt32Array())
	var t_end := now() + 45.0
	while now() < t_end and not over and bh.alive:
		var left := 0
		for u in crew.units:
			if not u.alive or not u.visible: continue
			if u.position.distance_to(lz) < 7.0: u.visible = false; u.alive = false; u.set_meta("saved", true)
			else: left += 1
		if left == 0: break
		await wait(0.5)
	if not bh.alive or over: return false
	radio("Dustoff 7", "Everyone's aboard. Lifting!")
	f.path = [lz + Vector3(0, 40, 0), start]; f.done = false; f.remove = true
	while not f.get("done", false) and not over and bh.alive:
		if bh.position.distance_to(lz) > 300.0: break
		await ticked
	return bh.alive

func _garrison() -> void:
	for p in R.posts:
		var q := spot(Vector3(p[0], 0, p[1]))
		combat.spawn_squad(q, 5, q)
	for p in R.walkers:
		var w := combat.spawn("walker", spot(Vector3(p[0], 0, p[1]))); w.face = -R.face
	for i in 3:
		var d: Alien = combat.spawn("drone", SITE + Vector3(-60 + i * 60, 0, -60)); d.alt = 18.0

func _waves() -> void:
	var n := 0
	while not over:
		await wait(randf_range(22.0, 32.0))
		if over: return
		if combat.enemies.size() > 90: continue
		n += 1
		var W: Array = R.waves
		var at := spot(Vector3(randf_range(W[0], W[1]), 0, W[2]))
		combat.spawn_squad(at, 5)
		if n % 2 == 0: combat.spawn_squad(spot(at + Vector3(randf_range(-60, 60), 0, 0)), 4)
		if n % 3 == 0:
			var w := combat.spawn("walker", at); w.face = -R.face
		hot(at, "Enemy moving on the crash site")

func _ours_near(p: Vector3, r: float) -> int:
	var n := 0
	for u in company.units:
		if u.alive and not u.down and u.kind != "heli" and Vector2(u.position.x - p.x, u.position.z - p.z).length() < r: n += 1
	return n
