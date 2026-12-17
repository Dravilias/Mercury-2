## The battle: alien squads and machines and what they do, their energy bolts, our hitscan fire and explosions,
## and who gets hurt. Aliens act as squads: they advance on the objective behind their leader, take cover and fire
## when they see us, and fall back for a while when the leader dies. Walkers advance and shell; drones circle and
## harass, preferring helicopters; recon drones spot (our units they see are easier to hit).
class_name Combat
extends Node3D

signal message(text: String)
signal unit_hit(u: Unit)
signal spire_fell(e: Alien)
var spires_down := 0

var grid: NavGrid
var company: Company
var fx: Fx
var enemies: Array[Alien] = []
var squads: Array = []        # {members: Array[Alien], leader: Alien, broken: float, hold: Vector3 or null}
var bolts: Array = []         # {p, v, dmg, splash, life, big}
var objective := Vector3.ZERO
var flow_obj := PackedInt32Array()
var flow_wide := PackedInt32Array()   # for walkers: only where a big machine fits
var time := 0.0
var kills := 0
var flags := {}
var stats := {"shots": 0, "bolts": 0, "cover": 0, "dodge": 0, "down": 0, "revived": 0, "kia": 0, "repositioned": 0}

func setup(g: NavGrid, c: Company, f: Fx, obj: Vector3, obj_r: float) -> void:
	grid = g; company = c; fx = f; objective = obj
	var ox := obj.x; var oz := obj.z; var rr := obj_r + 12.0
	var near := func(k: int) -> bool:
		var q := grid.cell_pos(k)
		return Vector2(q.x - ox, q.y - oz).length() < rr
	flow_obj = grid.flow(near)
	flow_wide = grid.flow(near, true)
	company.combat = self
	for u in company.units: u.combat = self

## what the aliens can shoot at and hit: the company, and the transports in the air
var transports: Array[Unit] = []

var allies: Company = null
var civilians: Company = null

func targets() -> Array[Unit]:
	if transports.is_empty() and allies == null and civilians == null: return company.units
	var out: Array[Unit] = company.units.duplicate()
	if allies: out.append_array(allies.units)
	if civilians: out.append_array(civilians.units)
	for u in transports: if u.alive: out.append(u)
	return out

func say(text: String) -> void:
	message.emit(text)

# ---------- spawning
func spawn(type: String, pos: Vector3, extra := {}) -> Alien:
	var e := Alien.new()
	add_child(e)
	e.setup(type, pos, atan2(-(objective.z - pos.z), objective.x - pos.x))
	for k in extra: e.set(k, extra[k])
	if type == "spire":
		grid.solid(pos.x - 2.6, pos.z - 2.6, pos.x + 2.6, pos.z + 2.6, 18.0)
		fx.scorch(pos.x, pos.z, 8.0, Color("#151210"))
	enemies.append(e)
	return e

func spawn_squad(at: Vector3, size := 4, hold = null) -> Dictionary:
	var sq := {"members": [], "leader": null, "broken": 0.0, "hold": hold}
	var around := func(r: float) -> Vector3:
		var p := grid.free_spot(at.x + randf_range(-r, r), at.z + randf_range(-r, r)); return Vector3(p.x, 0, p.y)
	var l := spawn("leader", around.call(5.0), {"squad": sq, "slot": -1})
	sq.leader = l; sq.members.append(l)
	for i in size: sq.members.append(spawn("trooper", around.call(10.0), {"squad": sq, "slot": i}))
	squads.append(sq)
	return sq

# ---------- our fire
## a hitscan shot. opt: range, spread, dmg, splash, edmg, air (fired from the air: ignores walls), width, color, tl
func hitscan(from: Vector3, to: Vector3, opt: Dictionary, by: Unit = null) -> Vector3:
	stats.shots += 1
	var a := atan2(to.z - from.z, to.x - from.x) + randf_range(-opt.spread, opt.spread)
	var dx := cos(a); var dz := sin(a)
	var rng: float = opt.range
	var best := minf(rng, Vector2(to.x - from.x, to.z - from.z).length() + 0.5) if (opt.get("splash", 0.0) > 0.0 or opt.get("air", false)) else rng
	if not opt.get("air", false):
		var s := 1.5
		while s < best:
			var k := grid.gi(from.x + dx * s, from.z + dz * s)
			if k >= 0 and grid.block[k] == 1 and grid.hgt[k] > 1.6: best = s; break
			s += 1.5
	var hit: Alien = null; var w: float = opt.get("width", 0.45)
	for e in enemies:
		if not e.alive: continue
		var px := e.position.x - from.x; var pz := e.position.z - from.z; var t := px * dx + pz * dz
		if t < 0.5 or t > best: continue
		if absf(px * dz - pz * dx) < w + float(e.def.r) * 0.6: best = t; hit = e
	var hy := hit.center_y() if hit else (0.2 if opt.get("air", false) else maxf(0.2, from.y - best * 0.01))
	var end := Vector3(from.x + dx * best, hy, from.z + dz * best)
	fx.tracer(from, end, opt.get("color", Color("#ffe9a0")), opt.get("tl", 0.06))
	fx.spark(from + Vector3(dx, 0, dz) * 0.6, Vector3.ZERO, 0.35, Color("#fff3b0"), 0.05, 0.0)
	if opt.get("splash", 0.0) > 0.0:
		boom(end, opt.splash, opt.get("edmg", opt.splash * 12.0), opt.get("hurt_units", true), by)
	elif hit:
		fx.spark(end, Vector3(randf_range(-2, 2), randf_range(1, 3), randf_range(-2, 2)), 0.25, Color("#ffd9a0"), 0.12)
		damage_enemy(hit, opt.get("dmg", 1.0), false, by)
	else:
		fx.spark(Vector3(end.x, 0.2, end.z), Vector3(randf_range(-1, 1), 2, randf_range(-1, 1)), 0.2, Color("#c9c0a0"), 0.12)
	return end

## an explosion: looks, damage to aliens, and (unless hurt_units is false) to our units close to it
func boom(p: Vector3, r: float, edmg: float, hurt_units := true, by: Unit = null) -> void:
	fx.explosion(p, r)
	if edmg > 0.0:
		for e in enemies:
			if not e.alive: continue
			var ey := e.alt if e.air else (minf(p.y, 6.0) if e.type == "spire" else 0.0)
			var d := Vector2(e.position.x - p.x, e.position.z - p.z).length(); var R: float = r + float(e.def.r)
			if d < R and absf(ey - p.y) < r + 3.0: damage_enemy(e, edmg * (1.0 - d / R * 0.6), true, by)
	if hurt_units:
		for u in targets():
			if u.alive and u.alt < 4.0 and Vector2(u.position.x - p.x, u.position.z - p.z).length() < r * 0.7:
				u.take_damage(80.0 if u.kind == "soldier" else 30.0, true)

func damage_enemy(e: Alien, amt: float, explosive: bool, by: Unit) -> void:
	if not e.alive: return
	var k: float
	if explosive and e.type == "walker": k = 1.0 if amt >= 55.0 else 0.35
	elif explosive and e.type == "spire": k = 0.8 if amt >= 55.0 else 0.2
	else: k = 1.0 if explosive else float(e.def.armor)
	e.hp -= amt * k
	if e.hp <= 0.0: kill_enemy(e, by)

func kill_enemy(e: Alien, by: Unit) -> void:
	e.alive = false; kills += 1
	if by and by.platoon: by.kills += 6 if e.type == "spire" else (4 if e.type == "walker" else 1)
	var p := Vector3(e.position.x, e.center_y(), e.position.z)
	if e.type == "spire":
		_spire_falls(e)
	elif e.type == "walker":
		boom(p, 6.0, 0.0, false)
		for k in 18: fx.puff(p + Vector3(randf_range(-3, 3), randf_range(-1, 2), randf_range(-3, 3)), randf_range(2, 3.5), randf_range(6, 10), 0.18)
		fx.fire(Vector3(e.position.x, 1.0, e.position.z), 1.4, 75.0)     # a dead walker burns
		for mi in Models.meshes_of(e.body):
			for s in mi.mesh.get_surface_count(): mi.set_surface_override_material(s, Models.burnt(mi.mesh.surface_get_material(s)))
		e.halo.visible = false
		e.rotation.z = 0.12
	else:
		for k in 16: fx.spark(p + Vector3(0, 0.6, 0), Vector3(randf_range(-5, 5), randf_range(2, 7), randf_range(-5, 5)), randf_range(0.3, 0.8), Color("#ff5a30") if randf() < 0.6 else Color("#2a2a2e"), randf_range(0.1, 0.3))
		fx.flash(p + Vector3(0, 1, 0), 1.5, Color("#ff6a40"))
		if not e.air: fx.scorch(p.x, p.z, 0.9, Color("#141212"))
		e.visible = false; e.set_meta("gone", true)        # freed when the list is next cleaned (it may still be iterated)
	if e.squad:
		var sq: Dictionary = e.squad
		sq.members.erase(e)
		if sq.leader == e:
			sq.leader = null; sq.broken = 12.0
			if not flags.has("leader"): flags.leader = true; say("Got their leader! That squad is pulling back.")

## the nearest alien within range (seen: with a clear line of fire from the ground). weights favor what the gun is for
func nearest_enemy(from: Vector3, rng: float, need_los: bool, prefer_big := false) -> Alien:
	var best: Alien = null; var bd := rng * rng
	for e in enemies:
		if not e.alive: continue
		var d := Vector2(e.position.x - from.x, e.position.z - from.z).length_squared()
		if prefer_big and (e.type == "walker" or e.type == "spire"): d *= 0.3
		elif e.type == "spire": d *= 2.5                         # small arms don't waste themselves on it
		if d < bd and (not need_los or e.air or grid.los(from.x, from.z, e.position.x, e.position.z)):
			bd = d; best = e
	return best

## any alien within range, seen or not (to know where to move to get a shot)
## a spire comes down: blasts up its length, smoke, the head gone, the stump leaning and sunk, its glow dimmed
func _spire_falls(e: Alien) -> void:
	for i in 5:
		fx.explosion(e.position + Vector3(randf_range(-3, 3), randf_range(2, 14), randf_range(-3, 3)), 7.0)
	for k in 40: fx.puff(e.position + Vector3(randf_range(-4, 4), randf_range(2, 16), randf_range(-4, 4)), randf_range(2.5, 4.5), randf_range(8, 14), 0.22, 1.5)
	if e.head: e.head.visible = false
	e.body.rotation = Vector3(0.18, 0, 0.12); e.body.position.y = -3.0
	e.halo.visible = false
	for mi in Models.meshes_of(e.body):
		for s in mi.mesh.get_surface_count(): mi.set_surface_override_material(s, Models.burnt(mi.mesh.surface_get_material(s)))
	spires_down += 1
	spire_fell.emit(e)

func nearest_any(from: Vector3, rng: float) -> Alien:
	return nearest_enemy(from, rng, false)

# ---------- alien fire
func fire_bolt(from: Vector3, to: Vector3, speed: float, dmg: float, splash: float, spread: float, big: bool) -> void:
	stats.bolts += 1
	var d := (to - from).normalized()
	d += Vector3(randf_range(-spread, spread), randf_range(-spread, spread) * 0.5, randf_range(-spread, spread)); d = d.normalized()
	if bolts.size() > 590: bolts.pop_front()
	bolts.append({"p": from, "v": d * speed, "dmg": dmg, "splash": splash, "life": 4.0, "big": big})
	fx.spark(from, Vector3.ZERO, 0.9 if big else 0.4, Color("#ff5030"), 0.06, 0.0)
	if big:
		# Marines near where it will land see it coming and throw themselves aside
		var land := from + d * from.distance_to(to)
		for u in targets():
			if u.kind == "soldier" and u.alive and not u.down and Vector2(u.position.x - land.x, u.position.z - land.z).length() < splash + 2.5:
				u.dodge_from(land, from.distance_to(to) / speed)

func _bolt_impact(b: Dictionary, unit: Unit) -> void:
	var p: Vector3 = b.p
	for k in (14 if b.big else 6):
		fx.spark(Vector3(p.x, maxf(0.2, p.y), p.z), Vector3(randf_range(-4, 4), randf_range(1, 5), randf_range(-4, 4)), randf_range(0.2, 0.45), Color("#ff4a2a") if randf() < 0.5 else Color("#ffb070"), 0.3 if b.big else 0.15)
	if p.y < 1.5: fx.scorch(p.x, p.z, 1.6 if b.big else 0.5)
	if b.splash > 0.0:
		fx.flash(p + Vector3(0, 1, 0), 3.0, Color("#ff7040"))
		for k in 4: fx.puff(p + Vector3(randf_range(-1, 1), 1, randf_range(-1, 1)), randf_range(1.0, 1.8), 3.0, 0.3)
		for u in targets():
			if not u.alive: continue
			var d := Vector3(u.position.x - p.x, u.alt + 1.0 - p.y, u.position.z - p.z).length()
			var R: float = b.splash + u.radius
			if d < R: u.take_damage(b.dmg * (1.0 - d / R * 0.6) * float(u.def.armor), b.dmg >= 40.0)
	elif unit:
		unit.take_damage(b.dmg * float(unit.def.armor), false)

# ---------- naval gunfire: shells arc in from the ship, then the explosion (it hurts our own too: danger close)
var shells: Array = []         # {from, to, t, dur}

func naval_salvo(from: Vector3, to: Vector3, n: int) -> void:
	for i in n:
		var tp := to + Vector3(randf_range(-6, 6), 0, randf_range(-6, 6))
		shells.append({"from": from, "to": tp, "t": -i * 0.5, "dur": 3.0 + from.distance_to(tp) / 400.0, "fired": false})

func _update_shells(dt: float) -> void:
	var keep: Array = []
	for s in shells:
		s.t += dt
		if s.t < 0.0: keep.append(s); continue
		if not s.fired:
			s.fired = true
			fx.flash(s.from + Vector3(0, 2, 0), 6.0, Color("#ffd27a"), 0.15)
			for k in 4: fx.puff(s.from + Vector3(randf_range(-2, 2), 2, randf_range(-2, 2)), randf_range(2, 3), 3.0, 0.75)
		var k: float = s.t / s.dur
		# a standing spire shoots most shells out of the sky on their way down near it
		if k > 0.6 and not s.get("checked", false):
			s.checked = true
			for e in enemies:
				if e.alive and e.type == "spire" and Vector2(e.position.x - s.to.x, e.position.z - s.to.z).length() < 150.0 and randf() < 0.8:
					s.intercepted = true; break
		if s.get("intercepted", false) and k > 0.72:
			var hp: Vector3 = (s.from as Vector3).lerp(s.to, k) + Vector3(0, sin(k * PI) * (s.from as Vector3).distance_to(s.to) * 0.22, 0)
			fx.flash(hp, 4.0, Color("#ff6a40"), 0.12)
			for n in 10: fx.spark(hp, Vector3(randf_range(-6, 6), randf_range(-3, 5), randf_range(-6, 6)), 0.35, Color("#ff7a40"), 0.3)
			fx.puff(hp, 2.0, 3.0, 0.4, 0.5)
			if not flags.has("intercept"): flags.intercept = true; say("Mercury Guns: rounds intercepted! The spire is shooting our shells down.")
			continue
		if k >= 1.0:
			boom(s.to, 7.0, 75.0, true)
			for n in 8: fx.puff(s.to + Vector3(randf_range(-3, 3), randf_range(1, 4), randf_range(-3, 3)), randf_range(2.5, 4), randf_range(4, 7), 0.3, 1.5)
			continue
		var from: Vector3 = s.from; var to: Vector3 = s.to
		var p := from.lerp(to, k) + Vector3(0, sin(k * PI) * from.distance_to(to) * 0.22, 0)
		fx.spark(p, Vector3.ZERO, 0.3, Color("#ffd27a"), 0.08, 0.0)
		keep.append(s)
	shells = keep

func _update_bolts(dt: float) -> void:
	var keep: Array = []
	for b in bolts:
		b.life -= dt; b.p += b.v * dt
		var p: Vector3 = b.p
		var hit: bool = b.life <= 0.0 or p.y <= 0.1 or p.y < grid.roof_at(p.x, p.z) - 0.2
		var unit: Unit = null
		if not hit:
			for u in targets():
				if not u.alive or u.down: continue
				var cy := u.alt + (0.9 if u.kind == "soldier" and u.in_cover else (1.1 if u.kind == "soldier" else 1.6))
				if absf(p.x - u.position.x) < u.radius + 0.6 and absf(p.z - u.position.z) < u.radius + 0.6 and absf(p.y - cy) < (1.1 if u.kind == "soldier" else 1.8):
					# a Marine in cover is often saved by the wall in front of him
					if u.in_cover and randf() < float(Defs.WOUNDS.cover_block): hit = true; break
					hit = true; unit = u; break
		if hit: _bolt_impact(b, unit)
		else: keep.append(b)
	bolts = keep

# ---------- alien behavior
func _pick_target(e: Alien, rng: float) -> Unit:
	var best: Unit = null; var bd := rng * rng
	for u in targets():
		if not u.alive or u.down: continue
		var d := Vector2(u.position.x - e.position.x, u.position.z - e.position.z).length_squared()
		var flying := u.kind == "heli" and u.alt > 3.0
		if e.type == "spire":
			if not flying: continue
			if u.alt < 12.0 and not grid.los(e.position.x, e.position.z, u.position.x, u.position.z): continue   # low behind the houses: hidden
		if flying and e.type == "drone": d *= 0.4                # the drones hunt aircraft
		if d > bd: continue
		var exposed := flying and u.alt > grid.roof_at(u.position.x, u.position.z) + 2.0
		if e.type != "drone" and e.type != "spire" and not exposed and not grid.los(e.position.x, e.position.z, u.position.x, u.position.z): continue
		bd = d; best = u
	return best

func _fits(e: Alien, x: float, z: float) -> bool:
	if e.type != "walker": return grid.walkable(x, z)
	return grid.drivable(x, z) and grid.drivable(x + 3.5, z) and grid.drivable(x - 3.5, z) and grid.drivable(x, z + 3.5) and grid.drivable(x, z - 3.5)

func _move_toward(e: Alien, t: Vector3, speed: float, dt: float) -> bool:
	var d := Vector2(t.x - e.position.x, t.z - e.position.z); var L := d.length()
	if L < 0.3: e.moving = false; return true
	var s := minf(L, speed * dt) / L
	var nx := e.position.x + d.x * s; var nz := e.position.z + d.y * s
	if _fits(e, nx, nz): e.position.x = nx; e.position.z = nz
	elif _fits(e, nx, e.position.z): e.position.x = nx
	elif _fits(e, e.position.x, nz): e.position.z = nz
	e.moving = true; e.face = atan2(-d.y, d.x)
	return false

func _step(e: Alien, field: PackedInt32Array, away := false) -> Vector3:
	var s := grid.step(field, e.position.x, e.position.z, away)
	return Vector3.INF if s.x == INF else Vector3(s.x, 0, s.y)

func _find_cover(e: Alien, t: Unit) -> Variant:
	for n in 14:
		var a := randf() * TAU; var r := randf_range(2, 10)
		var x := e.position.x + cos(a) * r; var z := e.position.z + sin(a) * r
		if not grid.walkable(x, z): continue
		var near := false
		for o in [Vector2(2.5, 0), Vector2(-2.5, 0), Vector2(0, 2.5), Vector2(0, -2.5)]:
			var k := grid.gi(x + o.x, z + o.y)
			if k >= 0 and grid.block[k] == 1: near = true; break
		if near and grid.los(x, z, t.position.x, t.position.z): return Vector3(x, 0, z)
	return null

func _trooper_fire(e: Alien, t: Unit, acc: float) -> void:
	var m := Vector3(e.position.x + cos(e.yaw) * 0.95 + sin(e.yaw) * 0.33, 1.37, e.position.z - sin(e.yaw) * 0.95 + cos(e.yaw) * 0.33)
	fire_bolt(m, Vector3(t.position.x, t.alt + 1.1, t.position.z), 65.0, 12.0 if e.type == "leader" else 9.0, 0.0, 0.04 * acc, false)
	e.burst -= 1
	if e.burst > 0: e.cd = 0.17
	else: e.burst = 3; e.cd = randf_range(1.4, 2.4)

func tick(dt: float) -> void:
	time += dt
	for sq in squads: if sq.broken > 0.0: sq.broken -= dt
	var spotted := {}
	for e in enemies: if e.alive and e.type == "recon" and e.target: spotted[e.target] = true
	for e in enemies:
		if not e.alive: continue
		e.cd -= dt; e.tt -= dt
		if e.tt <= 0.0:
			e.tt = randf_range(0.4, 0.7)
			e.target = _pick_target(e, 120.0 if e.type == "recon" else float(e.def.range) * 1.25)
		var t: Unit = e.target if (e.target and e.target.alive and not e.target.down) else null
		var dist := Vector2(t.position.x - e.position.x, t.position.z - e.position.z).length() if t else INF
		var acc := 0.5 if (t and spotted.has(t)) else 1.0
		var sq = e.squad
		var broken: bool = sq != null and sq.broken > 0.0
		e.moving = false
		if e.type == "spire":
			if t and dist < float(e.def.range):
				var want := atan2(-(t.position.z - e.position.z), t.position.x - e.position.x)
				e.yaw += clampf(angle_difference(e.yaw, want), -1.2 * dt, 1.2 * dt); e.face = e.yaw
				e.aim_pitch = clampf(atan2(t.alt - 14.0, dist) - PI / 4.0, -0.7, 0.6)
				if e.cd <= 0.0 and absf(angle_difference(e.yaw, want)) < 0.15:
					e.side = -e.side
					var m := Vector3(e.position.x + cos(e.yaw) * 4.0 - sin(e.yaw) * 1.55 * e.side, 17.5, e.position.z - sin(e.yaw) * 4.0 - cos(e.yaw) * 1.55 * e.side)
					var lead := t.vel * 0.6 if t.kind == "heli" else Vector2.ZERO
					fire_bolt(m, Vector3(t.position.x + lead.x, t.alt + 1.0, t.position.z + lead.y), 90.0, 28.0, 3.5, 0.035, true)
					e.cd = 1.8
					if not flags.has("spire_fire"): flags.spire_fire = true; say("Taking fire from the spire! Helicopters, stay low behind the houses!")
			else:
				e.yaw += dt * 0.25; e.face = e.yaw; e.aim_pitch = -0.4
			continue
		if e.air:
			var gp: Vector3; var galt: float
			if t:
				var a := time * 0.6 + e.phase; var R := 45.0 if e.type == "recon" else 24.0
				gp = Vector3(t.position.x + cos(a) * R, 0, t.position.z + sin(a) * R); galt = maxf(t.alt + 10.0, 26.0 if e.type == "recon" else 18.0)
			else:
				gp = Vector3(objective.x + cos(e.phase) * 110.0, 0, objective.z - 80.0 + sin(e.phase) * 50.0); galt = 26.0
			galt = maxf(galt, grid.roof_at(e.position.x, e.position.z) + 10.0)
			var d := Vector2(gp.x - e.position.x, gp.z - e.position.z); var L := maxf(d.length(), 0.001)
			var stp := minf(L, float(e.def.speed) * dt)
			e.position.x += d.x / L * stp; e.position.z += d.y / L * stp
			e.alt += (galt - e.alt) * minf(1.0, dt * 0.8)
			e.face = atan2(-(t.position.z - e.position.z), t.position.x - e.position.x) if t else atan2(-d.y, d.x)
			if e.type == "drone" and t and dist < float(e.def.range) and e.cd <= 0.0:
				e.side = -e.side
				fire_bolt(Vector3(e.position.x - sin(e.yaw) * 0.75 * e.side, e.alt - 0.3, e.position.z - cos(e.yaw) * 0.75 * e.side), Vector3(t.position.x, t.alt + 1.0, t.position.z), 75.0, 4.0, 0.0, 0.04, false)
				e.cd = randf_range(0.7, 1.1)
		elif e.type == "walker":
			if t and dist < float(e.def.range):
				if dist > 65.0:
					var s := _step(e, flow_wide)
					if s != Vector3.INF: _move_toward(e, s, float(e.def.speed) * 0.6, dt)
				e.face = atan2(-(t.position.z - e.position.z), t.position.x - e.position.x)
				if e.cd <= 0.0 and absf(angle_difference(e.yaw, e.face)) < 0.25:
					e.side = -e.side
					var sc: float = e.def.get("scale", 1.0)
					var m := Vector3(e.position.x + (cos(e.yaw) * 3.7 - sin(e.yaw) * 1.9 * e.side) * sc, 3.94 * sc, e.position.z + (-sin(e.yaw) * 3.7 - cos(e.yaw) * 1.9 * e.side) * sc)
					fire_bolt(m, Vector3(t.position.x, t.alt + 1.0, t.position.z), 55.0, 45.0, 4.0, 0.03 * acc, true); e.cd = 1.5
			else:
				var s := _step(e, flow_wide)
				if s != Vector3.INF: _move_toward(e, s, float(e.def.speed), dt)
		else: # trooper or leader
			if broken:
				var s := _step(e, flow_obj, true)
				if s != Vector3.INF: _move_toward(e, s, float(e.def.speed) * 1.2, dt)
				if t and dist < float(e.def.range) and e.cd <= 0.0 and randf() < 0.3: _trooper_fire(e, t, acc * 2.0)
			elif t and dist < float(e.def.range):
				if e.goal == null and not e.in_cover and randf() < 0.6: e.goal = _find_cover(e, t)
				if e.goal != null and _move_toward(e, e.goal, float(e.def.speed) * 1.3, dt): e.goal = null; e.in_cover = true
				if not e.moving: e.face = atan2(-(t.position.z - e.position.z), t.position.x - e.position.x)
				if e.cd <= 0.0: _trooper_fire(e, t, acc)
			else:
				e.in_cover = false; e.goal = null
				var tp := Vector3.INF
				var lead: Alien = sq.leader if (sq and sq.leader and sq.leader.alive and sq.leader != e) else null
				if sq and sq.hold != null:
					var a := (e.slot + 1) * 1.25; tp = sq.hold + Vector3(cos(a) * 6.0, 0, sin(a) * 6.0)
					if Vector2(tp.x - e.position.x, tp.z - e.position.z).length() < 1.0 or not grid.walkable(tp.x, tp.z): tp = Vector3.INF
				else:
					if lead:
						var a := lead.yaw + PI + (e.slot - 1.5) * 0.7; var r := 3.0 + (e.slot % 2) * 2.0
						tp = Vector3(lead.position.x + cos(a) * r, 0, lead.position.z - sin(a) * r)
						if not grid.walkable(tp.x, tp.z): tp = Vector3.INF
					if tp == Vector3.INF: tp = _step(e, flow_obj)
				if tp != Vector3.INF: _move_toward(e, tp, float(e.def.speed), dt)
		if e.moving: e.phase += dt * float(e.def.speed) * (1.1 if e.type == "walker" else 2.6)
	# separate the dead from the living
	var live: Array[Alien] = []
	for e in enemies:
		if e.alive: live.append(e)
		elif e.get_meta("gone", false): e.queue_free()
	enemies = live
	var sqs: Array = []
	for sq in squads: if not sq.members.is_empty(): sqs.append(sq)
	squads = sqs
	_update_bolts(dt)
	_update_shells(dt)

func draw(dt: float) -> void:
	for e in enemies: e.draw(time, dt)
	fx.tick(dt, bolts)
