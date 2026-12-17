## Evacuation: civilians are holed up in the district; boats come into a pier to take them off. The company has to
## clear and hold the way from their shelter to the pier while groups walk down to the water and the boats come and
## go. The aliens shoot at civilians too, and so do our own guns if called in too close. Points come from the map
## definition ("evac_mission").
class_name EvacMission
extends Mission

var E: Dictionary
var SHELTER: Vector3
var DOCK: Vector3
var saved := 0
var lost := 0
var out := 0
var boat_docked := false
var last_load := -1

func run() -> void:
	E = map.def.evac_mission
	SHELTER = spot(Vector3(E.shelter[0], 0, E.shelter[1]))
	DOCK = spot(Vector3(E.dock[0], 0, E.dock[1]))
	for id in E.start:
		var s: Array = E.start[id]
		company.deploy(company.platoon(id), spot(Vector3(s[0], 0, s[1])), E.face, 30.0 if id == "apaches" else 0.0)
	started_ground = true
	_garrison()
	rig.target = Vector3(E.cam[0], 0, E.cam[1]); rig.dist = 200.0; rig.dist_t = 170.0
	var total: int = E.total; var need: int = E.need
	objective("Clear the way from %s to the pier." % E.shelter_name)
	radio("Mercury Actual", "There are %d civilians holed up at %s. Boats are coming to the pier. Clear the way." % [total, E.shelter_name])
	hot(SHELTER, "Civilians", false); hot(DOCK, "Evacuation pier", false)
	_waves()
	if E.has("bravo"): _bravo()
	await wait_until(func(): return _aliens_near(SHELTER, 70.0) == 0 and _aliens_near(DOCK, 70.0) == 0, 240.0)
	if over: return
	radio("Mercury Actual", "Good enough. Get them moving. Boats are on the way.")
	_boats()
	_groups(total)
	while not over:
		await wait(1.0)
		lost = 0
		for u in civilians.units: if not u.alive and not u.get_meta("saved", false): lost += 1
		objective("Evacuate the civilians: %d saved, %d lost (need %d of %d)." % [saved, lost, need, total], true)
		if lost > total - need: finish(false, "Too many civilians died. %d saved, %d lost." % [saved, lost]); return
		if saved >= need and out >= total and (_civs_left() == 0 or last_load == 0): break
		if saved + lost >= total: break
	if over: return
	if saved >= need: finish(true, "%d civilians saved, %d lost. The Seaport is ours." % [saved, lost])
	else: finish(false, "Only %d civilians made it out." % saved)

## groups of ten leave the shelter for the pier, one every so often
func _groups(total: int) -> void:
	var group := 0
	while out < total and not over:
		var p := Platoon.new(Defs.CIV_GROUP); p.id = "civ%d" % group; civilians.platoons.append(p)
		civilians.deploy(p, SHELTER, -E.face)
		out += p.alive_units().size()
		civilians.select_platoon(p); civilians.order_move(DOCK, E.face); civilians.clear_selection()
		if group == 0: radio("Civilians", "We're coming out! Don't shoot!")
		group += 1
		await wait(14.0)

## boats come into the pier, take whoever is waiting, and go
func _boats() -> void:
	var boat := Models.instance("civ_ferry"); world.add_child(boat)
	var B: Array = E.boat
	var berth := Vector3(B[0], -0.6, B[1])
	var away := berth + (Vector3(B[3], 0, B[4]) if B.size() > 4 else Vector3(0, 0, 450))   # the way out to open water
	boat.rotation.y = B[2]
	while not over:
		boat.position = away
		var f := {"node": boat, "path": [berth], "speed": 11.0, "turn": false}
		flights.append(f)
		while not f.get("done", false) and not over: await ticked
		flights.erase(f)
		radio("Boat", "Alongside the pier. Send them down!")
		var cap: int = E.boat_cap; var t_leave := now() + 30.0
		while now() < t_leave and cap > 0 and not over:
			for u in civilians.units:
				if u.alive and not u.down and u.position.distance_to(DOCK) < 35.0 and cap > 0:
					u.alive = false; u.visible = false; u.set_meta("saved", true); cap -= 1; saved += 1
			await wait(0.5)
		last_load = int(E.boat_cap) - cap
		radio("Boat", "Casting off with %d aboard." % last_load)
		# anyone who stopped short of the pier: keep coming
		for u in civilians.units:
			if u.alive and not u.down and u.position.distance_to(DOCK) >= 35.0 and u.arrived:
				u.order(DOCK + Vector3(randf_range(-6, 6), 0, randf_range(-6, 6)), E.face, PackedInt32Array())
		var g := {"node": boat, "path": [away], "speed": 11.0, "turn": false}
		flights.append(g)
		while not g.get("done", false) and not over: await ticked
		flights.erase(g)
		await wait(float(E.boat_every) - 60.0)

func _civs_left() -> int:
	var n := 0
	for u in civilians.units: if u.alive: n += 1
	return n

func _garrison() -> void:
	for p in E.posts:
		var q := spot(Vector3(p[0], 0, p[1]))
		combat.spawn_squad(q, 5, q)
	for p in E.walkers:
		var w := combat.spawn("walker", spot(Vector3(p[0], 0, p[1]))); w.face = -E.face
	for i in 2:
		var d: Alien = combat.spawn("drone", SHELTER + Vector3(-40 + i * 80, 0, -50)); d.alt = 18.0

func _waves() -> void:
	var n := 0
	while not over:
		await wait(randf_range(26.0, 36.0))
		if over: return
		if combat.enemies.size() > 90: continue
		n += 1
		var W: Array = E.waves
		var at := spot(Vector3(randf_range(W[0], W[1]), 0, W[2]))
		combat.spawn_squad(at, 4 + mini(n / 3, 2))
		if n % 2 == 0: combat.spawn_squad(spot(at + Vector3(randf_range(-60, 60), 0, 0)), 4)
		if n % 3 == 0:
			var w := combat.spawn("walker", spot(at)); w.face = -E.face
		if n % 3 == 1:
			for i in 2:
				var d: Alien = combat.spawn("drone", at + Vector3(i * 10, 0, 0)); d.alt = 16.0 + i * 4.0
		hot(at, "Contact, enemy moving on the evacuation")

func _bravo() -> void:
	var B: Dictionary = E.bravo
	var at := Vector3(B.start[0], 0, B.start[1])
	allies.deploy(allies.platoon("b_sq1"), spot(at), E.face)
	allies.deploy(allies.platoon("b_sq2"), spot(at + Vector3(15, 0, 15)), E.face)
	allies.deploy(allies.platoon("b_tanks"), spot(at + Vector3(-10, 0, 30)), E.face)
	radio("Bravo Actual", "Bravo is on %s, covering your flank." % B.get("street", "the next street"))
	for leg in B.route:
		await wait(45.0)
		if over: return
		send(allies, ["b_tanks", "b_sq1", "b_sq2"], spot(Vector3(leg[0], 0, leg[1])), E.face)

func _aliens_near(p: Vector3, r: float) -> int:
	var n := 0
	for e in combat.enemies:
		if e.alive and not e.air and Vector2(e.position.x - p.x, e.position.z - p.z).length() < r: n += 1
	return n
