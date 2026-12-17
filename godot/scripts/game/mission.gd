## A mission: its script (run), and the parts every mission shares —
## getting platoons there (Black Hawk insertion, the ferry, helicopters flying in from the carrier),
## the radio, hot spots the camera can jump to (Tab), naval gunfire on call (C), the battle beyond the map
## (jets crossing, smoke over other districts, the mothership), and the end (all ground forces lost = failure).
class_name Mission
extends Node

signal ticked(dt: float)
signal ended(won: bool)

var company: Company
var allies: Company             # Bravo Company, run by the mission script
var civilians: Company          # civilians to be evacuated (EvacMission)
var combat: Combat
var fx: Fx
var map: Maps.Built
var rig: CameraRig
var hud: Hud
var world: Node3D

var over := false
var won := false
var started_ground := false     # once ground forces have landed, losing them all ends the mission
var hotspots: Array = []        # [pos, sim time, text]
var hot_i := 0
var last_call := -100.0
var naval_cd := 0.0
const NAVAL_CD := 25.0
var flights: Array = []         # transport helicopters and jets in the air: {node, path, speed, ...}
var smoke_cols: Array[Vector3] = []
var ferry_busy := false
var transports_n := 0
var jet_t := 8.0
var salvo_t := 6.0
var carrier_pos := Vector3.ZERO
var mothership: Node3D          # the mothership over the city, and the slab that throws its shadow
var ms_shadow: Node3D
var ddg_pos := Vector3.ZERO

func begin(c: Company, cb: Combat, f: Fx, m: Maps.Built, r: CameraRig, h: Hud, w: Node3D) -> void:
	company = c; combat = cb; fx = f; map = m; rig = r; hud = h; world = w
	carrier_pos = (map.fleet.carrier as Node3D).position * Vector3(1, 0, 1)
	ddg_pos = (map.fleet.ddg as Node3D).position * Vector3(1, 0, 1)
	combat.unit_hit.connect(_on_unit_hit)
	voice = RadioVoice.new(); add_child(voice)
	combat.message.connect(func(t: String): voice.say("Squad", t))     # the men's own shouts: dropped when the channel is busy
	_build_backdrop()
	run()

## the mission's own script; await wait()/wait_until() inside
func run() -> void:
	pass

func now() -> float: return combat.time

func wait(sec: float) -> void:
	var t := now() + sec
	while now() < t and not over: await ticked

func wait_until(cond: Callable, timeout := INF) -> bool:
	var t := now() + timeout
	while not over and now() < t:
		if cond.call(): return true
		await ticked
	return false

var voice: RadioVoice

func radio(who: String, text: String) -> void:
	hud.say("%s: %s" % [who, text])
	if voice == null: voice = RadioVoice.new(); add_child(voice)
	voice.say(who, text)
	if Game.args.has("test"): print("  [%5.1f] RADIO %s: %s" % [now(), who, text])

func objective(text: String, quiet := false) -> void:
	hud.set_objective(text)
	if Game.args.has("test") and not quiet: print("  [%5.1f] OBJECTIVE %s" % [now(), text])

func finish(win: bool, text: String) -> void:
	if over: return
	over = true; won = win
	hud.set_objective(("MISSION COMPLETE\n" if win else "MISSION FAILED\n") + text)
	radio("HQ", text)
	ended.emit(win)

# ---------- per frame (sim time)
func tick(dt: float) -> void:
	naval_cd = maxf(0.0, naval_cd - dt)
	_tick_flights(dt)
	_tick_backdrop(dt)
	air_cd = maxf(0.0, air_cd - dt)
	var air_txt := "LOCKED (spire up)" if air_locked() else ("READY" if air_cd <= 0.0 else "%d s" % ceili(air_cd))
	hud.set_support("[C] Naval guns: %s\n[X] Air strike: %s\n[Tab] Next contact" % ["READY" if naval_cd <= 0.0 else "%d s" % ceili(naval_cd), air_txt])
	if started_ground and not over:
		# lost only when nobody is left ashore (the wounded still count) and nobody is on the way
		var ground := 0
		for u in company.units: if u.alive and u.kind != "heli": ground += 1
		var coming := false
		for p in company.platoons: if p.status == "inbound": coming = true
		if ground == 0 and not coming: finish(false, "All ground forces lost.")
	ticked.emit(dt)

# ---------- hot spots and the camera
func sector(p: Vector3) -> String:
	# a grid of 8 x 8 sectors over the playable region (A1 in the north-west corner)
	var r: Array = map.def.get("region", [-240.0, -260.0, 240.0, 160.0])
	var col := clampi(int((p.x - r[0]) / (r[2] - r[0]) * 8.0), 0, 7); var row := clampi(int((p.z - r[1]) / (r[3] - r[1]) * 8.0), 0, 7)
	return "%s%d" % ["ABCDEFGH"[col], row + 1]

func hot(p: Vector3, text: String, announce := true) -> void:
	for h in hotspots:
		if (h[0] as Vector3).distance_to(p) < 45.0 and now() - h[1] < 25.0:
			h[0] = p; h[1] = now(); return
	hotspots.append([p, now(), text])
	if hotspots.size() > 12: hotspots.pop_front()
	if announce and now() - last_call > 8.0:
		last_call = now(); radio("HQ", "%s, sector %s." % [text, sector(p)])

func jump_hot() -> void:
	if hotspots.is_empty(): return
	# newest first, then older ones on repeated presses
	hot_i = (hot_i + 1) % hotspots.size()
	var h: Array = hotspots[hotspots.size() - 1 - hot_i]
	rig.target = (h[0] as Vector3) * Vector3(1, 0, 1); rig.dist_t = minf(rig.dist_t, 90.0)

func _on_unit_hit(u: Unit) -> void:
	if u.platoon: hot(u.position, "%s under fire" % u.platoon.def.name)

# ---------- naval gunfire
func call_naval(target: Vector3) -> bool:
	if naval_cd > 0.0 or over: return false
	naval_cd = NAVAL_CD
	var from := ddg_pos + Vector3(0, 12, 0)
	combat.naval_salvo(from, target, 4)
	radio("Mercury Guns", "Shot, over. Rounds on the way, sector %s." % sector(target))
	return true

# ---------- air strikes: two Hornets come in from the sea and lay a stick of bombs across the target.
## Denied while any spire stands (it would shoot them down).
var air_cd := 0.0
const AIR_CD := 40.0

func air_locked() -> bool:
	for e in combat.enemies: if e.alive and e.type == "spire": return true
	return false

func call_air(target: Vector3) -> bool:
	if over: return false
	if air_locked():
		radio("Mercury Air", "Negative, the spire is still up. No jets until it's down.")
		return false
	if air_cd > 0.0: return false
	air_cd = AIR_CD
	var dir := (target - carrier_pos); dir.y = 0.0; dir = dir.normalized()
	var alt := 60.0; var speed := 170.0
	var start := target - dir * 900.0 + Vector3(0, alt, 0)
	for k in 2:
		var side := Vector3(-dir.z, 0, dir.x) * (k * 14.0 - 7.0)
		var j := Models.instance("md_fa18ef"); world.add_child(j)
		j.position = start + side - dir * k * 30.0
		var to := target + dir * 1100.0 + Vector3(0, alt + 20.0, 0) + side
		j.rotation.y = atan2(-(to.z - j.position.z), to.x - j.position.x)
		flights.append({"node": j, "path": [to], "speed": speed, "remove": true})
	radio("Hornet 1-1", "Hornets inbound, sector %s. Bombs on the line in %d." % [sector(target), int(900.0 / speed)])
	for i in 6:
		var p := target + dir * (i - 2.5) * 9.0
		_bomb(p, (900.0 + (i - 2.5) * 9.0) / speed + 0.6)
	return true

func _bomb(p: Vector3, delay: float) -> void:
	await wait(delay)
	if over: return
	combat.boom(p, 8.0, 90.0, true)
	for k in 6: fx.puff(p + Vector3(randf_range(-3, 3), randf_range(1, 4), randf_range(-3, 3)), randf_range(3, 4.5), randf_range(5, 8), 0.25, 1.5)
	rig.shake = maxf(rig.shake, clampf(0.8 - rig.target.distance_to(p) / 250.0, 0.0, 0.8))

# ---------- transports
## a Black Hawk flies from the carrier, sets down at the LZ, the platoon gets out, it flies back
func heli_insert(p: Platoon, lz: Vector3, face: float, who: Company = null) -> void:
	if who == null: who = company
	p.status = "inbound"
	# the transport is a real target: shot down on the way in, it takes the platoon with it
	var start := carrier_pos + Vector3(randf_range(-20, 20), 40, 0)
	var bh := Unit.new(); world.add_child(bh)
	bh.setup("uh60m", map.grid, start, PI / 2.0)
	transports_n += 1
	bh.callsign = "Dustoff %d" % transports_n; bh.combat = combat; bh.alt = start.y; bh.position = start
	combat.transports.append(bh)
	var f := {"node": bh, "path": [lz + Vector3(0, 30, 0), lz + Vector3(0, 0.3, 0)], "speed": 32.0, "rotor": true}
	flights.append(f)
	while not f.get("done", false) and not over and bh.alive: await ticked
	if not bh.alive:
		p.status = "lost"
		radio("Mercury Actual", "%s is down with %s aboard!" % [bh.callsign, p.def.name])
		hot(bh.position, "Helicopter down")
		return
	await wait(1.5)
	if not bh.alive or over: p.status = "lost"; return
	who.deploy(p, lz, face)
	radio(p.def.name, p.def.ack[0])
	await wait(1.5)
	f.path = [lz + Vector3(0, 35, 0), start]; f.done = false; f.remove = true

## orders for the computer's platoons (Bravo): move these platoons there, side by side
func send(c: Company, ids: Array, to: Vector3, face = null) -> void:
	c.clear_selection()
	for id in ids:
		var p := c.platoon(id)
		if p and p.status == "landed": c.select_platoon(p, true)
	if not c.selected.is_empty(): c.order_move(to, face)
	c.clear_selection()

## Bravo Company on the flank: they start where the map says (B: start, street, route) and push along its route,
## one leg at a time
func bravo(B: Dictionary, face: float) -> void:
	var at := Vector3(B.start[0], 0, B.start[1])
	allies.deploy(allies.platoon("b_sq1"), spot(at), face)
	allies.deploy(allies.platoon("b_sq2"), spot(at + Vector3(20, 0, 15)), face)
	allies.deploy(allies.platoon("b_tanks"), spot(at + Vector3(0, 0, 35)), face)
	allies.deploy(allies.platoon("b_mech"), spot(at + Vector3(20, 0, 45)), face)
	radio("Bravo Actual", "Mercury, Bravo. We'll take %s on your left." % B.get("street", "the next street"))
	for leg in B.route:
		await wait(40.0)
		if over: return
		send(allies, ["b_tanks", "b_mech", "b_sq1", "b_sq2"], spot(Vector3(leg[0], 0, leg[1])), face)

## a walkable spot near p
func spot(p: Vector3) -> Vector3:
	var q := map.grid.free_spot(p.x, p.z)
	return Vector3(q.x, 0, q.y)

## amphibious landing: amtracs swim from the LHD's stern to the shore, climb out, and the platoon they carry gets out
## beside them. water_at: a point in the water off the beach; beach: on land, where they come ashore
func amphib_landing(carried: Platoon, amtracs: Platoon, water_at: Vector3, beach: Vector3, face: float) -> void:
	carried.status = "inbound"; amtracs.status = "inbound"
	var lhd: Node3D = map.fleet.get("lhd")
	var start := (lhd.position * Vector3(1, 0, 1)) if lhd else water_at + (water_at - beach).normalized() * 600.0
	var boats: Array = []
	for i in 2:
		var b := Models.instance("md_aav7"); world.add_child(b)
		var side := Vector3(-(beach - water_at).z, 0, (beach - water_at).x).normalized() * (i * 14.0 - 7.0)
		b.position = start + side + Vector3(0, -1.6, i * 20.0)
		var f := {"node": b, "path": [water_at + side + Vector3(0, -1.6, 0), beach + side], "speed": 8.0, "spray": true}
		flights.append(f); boats.append([b, f])
	radio("Amtrac 1", "Amtracs away from the well deck. Feet wet.")
	var all_done := func() -> bool:
		for bf in boats: if not bf[1].get("done", false): return false
		return true
	while not all_done.call() and not over: await ticked
	for bf in boats: flights.erase(bf[1]); bf[0].queue_free()
	if over: return
	var land := Platoon.free_spot(map.grid, beach, true)
	company.deploy(amtracs, land, face)
	company.deploy(carried, spot(land + (land - water_at).normalized() * 12.0), face)
	radio(amtracs.def.name, amtracs.def.ack[0])
	radio(carried.def.name, carried.def.ack[0])

## helicopters of the company fly in from the carrier to a point
func fly_in(p: Platoon, to: Vector3, face: float) -> void:
	company.deploy(p, carrier_pos + Vector3(0, 0, -60), PI / 2.0, 30.0)
	company.select_platoon(p); company.order_move(to, face); company.clear_selection()
	radio(p.def.name, p.def.ack[0])

## the ferry brings platoons from the sea to the dock; they drive off onto the pier
func ferry_delivery(ps: Array, drop: Array, face: float) -> void:
	var ferry: Node3D = map.fleet.ferry
	var F: Array = map.def.fleet.ferry
	var dock := Vector3(F[0], -0.6, F[1])
	for p in ps: p.status = "inbound"
	while ferry_busy and not over: await ticked        # one ferry: the next trip waits for it
	ferry_busy = true
	ferry.position = dock + Vector3(0, 0, 400)
	var f := {"node": ferry, "path": [dock], "speed": 9.0, "rotor": false, "turn": false}
	flights.append(f)
	while not f.get("done", false) and not over: await ticked
	await wait(2.0)
	for i in ps.size():
		company.deploy(ps[i], drop[i], face)
		radio(ps[i].def.name, ps[i].def.ack[0])
		await wait(1.0)
	await wait(4.0)
	f.path = [dock + Vector3(0, 0, 400)]; f.done = false
	while not f.get("done", false) and not over: await ticked
	flights.erase(f)
	ferry_busy = false

func _tick_flights(dt: float) -> void:
	for i in range(flights.size() - 1, -1, -1):
		var f: Dictionary = flights[i]
		var n: Node3D = f.node
		if n is Unit:
			var u := n as Unit
			if not u.alive:                      # shot down: it fell where it was; the wreck stays
				flights.remove_at(i); combat.transports.erase(u); continue
			u.alt = n.position.y
		if f.get("rotor", false):
			for r in ["MainRotor", "TailRotor"]:
				var rn := n.find_child(r, true, false) as Node3D
				if rn: rn.rotate_object_local(Vector3.UP if r == "MainRotor" else Vector3.BACK, dt * 26.0)
		if f.get("done", false): continue
		var path: Array = f.path
		if path.is_empty():
			f.done = true
			if f.get("remove", false):
				if n is Unit: combat.transports.erase(n)
				n.queue_free(); flights.remove_at(i)
			continue
		var to: Vector3 = path[0]
		var d := to - n.position; var L := d.length()
		if f.get("spray", false) and randf() < dt * 8.0:     # a wake behind swimming amtracs
			fx.puff(n.position + Vector3(randf_range(-1.5, 1.5), 1.4, randf_range(-1.5, 1.5)), randf_range(0.8, 1.4), 1.5, 0.95, 0.4)
		var spd: float = f.speed * (clampf(L / 25.0, 0.25, 1.0) if path.size() == 1 else 1.0)
		if L < 0.5:
			path.pop_front()
			continue
		n.position += d / L * minf(L, spd * dt)
		var flat := Vector2(d.x, d.z)
		if flat.length() > 2.0 and f.get("turn", true):
			var want := atan2(-d.z, d.x)
			n.rotation.y += clampf(angle_difference(n.rotation.y, want), -1.2 * dt, 1.2 * dt)

# ---------- the battle beyond the map
func _build_backdrop() -> void:
	var ms := Models.instance("alien2_mothership")
	ms.scale = Vector3.ONE * 6.0; ms.position = Vector3(-40, 230, -480)
	for mi in Models.meshes_of(ms):
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		for s in mi.mesh.get_surface_count():
			var m := mi.mesh.surface_get_material(s) as StandardMaterial3D
			if m:
				var d := m.duplicate() as StandardMaterial3D; d.disable_fog = true
				if not m.resource_name.to_lower().contains("glow"):      # dark gunmetal, not pure black: lit and shadowed faces read from the street
					d.albedo_color = Color(0.36, 0.37, 0.41).lerp(d.albedo_color, 0.15); d.metallic = 0.15; d.roughness = 0.55
					d.emission_enabled = true; d.emission = Color(0.13, 0.14, 0.16); d.emission_energy_multiplier = 1.0      # sky light on its shaded side
					d.rim_enabled = true; d.rim = 0.35; d.rim_tint = 0.6
				mi.set_surface_override_material(s, d)
	world.add_child(ms); mothership = ms
	# its shadow: a vast shadow-only slab high over the northern districts
	var slab := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(520, 4, 300); slab.mesh = bm
	slab.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY
	slab.position = Vector3(-20, 160, -300); world.add_child(slab); ms_shadow = slab
	smoke_cols = [Vector3(-180, 0, -330), Vector3(60, 0, -420), Vector3(260, 0, -300), Vector3(-320, 0, -120)]

func _tick_backdrop(dt: float) -> void:
	# other districts burning: columns of smoke on the horizon
	for c in smoke_cols:
		if randf() < dt * 2.5:
			fx.puff(c + Vector3(randf_range(-6, 6), randf_range(0, 4), randf_range(-6, 6)), randf_range(6, 10), randf_range(12, 18), randf_range(0.12, 0.25), 4.0)
	# jets crossing toward the alien lines
	jet_t -= dt
	if jet_t <= 0.0:
		jet_t = randf_range(14.0, 30.0)
		var model: String = ["md_fa18ef", "md_f16", "md_a10"].pick_random()
		var x := randf_range(-200, 200); var alt := 40.0 if model == "md_a10" else randf_range(55, 90)
		for k in 2:
			var j := Models.instance(model); world.add_child(j)
			j.position = Vector3(x + k * 18.0, alt + k * 4.0, 650 + k * 25.0)
			var to := Vector3(x + randf_range(-150, 150), alt, -1100)
			j.rotation.y = atan2(-(to.z - j.position.z), to.x - j.position.x)
			flights.append({"node": j, "path": [to], "speed": 110.0 if model == "md_a10" else 170.0, "remove": true})
		# and somewhere past the map, their bombs
		var far := Vector3(randf_range(-250, 250), 0, randf_range(-480, -330))
		_far_blast(far, 6.0)
	# the destroyer keeps firing at targets beyond the map
	salvo_t -= dt
	if salvo_t <= 0.0:
		salvo_t = randf_range(7.0, 14.0)
		fx.flash(ddg_pos + Vector3(30, 14, 0), 6.0, Color("#ffd27a"), 0.2)
		for k in 4: fx.puff(ddg_pos + Vector3(30 + randf_range(-3, 3), 14, randf_range(-3, 3)), randf_range(2, 3), 3.0, 0.75)
		_far_blast(Vector3(randf_range(-300, 300), 0, randf_range(-520, -320)), 5.0, 4.0)

func _far_blast(p: Vector3, r: float, delay := 2.5) -> void:
	await wait(delay)
	fx.explosion(p, r)
	for k in 6: fx.puff(p + Vector3(randf_range(-r, r), randf_range(1, r), randf_range(-r, r)), r * 0.9, randf_range(6, 10), 0.2, 2.0)
