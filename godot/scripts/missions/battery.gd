## The Battery (Lower Manhattan, from OpenStreetMap). The first real ground of the counteroffensive: Black Hawks put
## the Marines down on the lawns of Battery Park under the destroyer's guns; when the park is clear the ferry brings
## the armor into the Whitehall terminal; then up State Street to Bowling Green, and hold it.
class_name BatteryMission
extends Mission

const LZ_A := Vector3(-505, 0, 515)
const LZ_B := Vector3(-440, 0, 560)
const PARK := Vector3(-465, 0, 540)
const DROP_A := Vector3(-405, 0, 700)       # the plaza in front of the ferry terminal
const DROP_B := Vector3(-345, 0, 690)
const BOWLING := Vector3(-415, 0, 335)

func run() -> void:
	_garrison()
	rig.target = Vector3(-420, 0, 700); rig.dist = 320.0; rig.dist_t = 220.0
	objective("Land in Battery Park and clear it.")
	radio("Mercury Actual", "All units, Mercury. This is Manhattan. We go in at the Battery, under the guns.")
	await wait(2.0)
	radio("Mercury Guns", "Preparing the LZ. Splash in five.")
	for t in [Vector3(-500, 0, 480), Vector3(-420, 0, 600), Vector3(-470, 0, 625)]:
		combat.naval_salvo(ddg_pos + Vector3(0, 12, 0), t, 3)
		await wait(1.5)
	await wait(3.0)
	radio("Mercury Guns", "Naval gunfire is yours now: press C on a target. Mind our own people.")
	heli_insert(company.platoon("sq1"), LZ_A, -PI / 2.0 + 0.6)
	amphib_landing(company.platoon("sq2"), company.platoon("amtracs"), Vector3(-700, 0, 640), Vector3(-620, 0, 600), -0.3)
	await wait(12.0)
	fly_in(company.platoon("apaches"), PARK + Vector3(0, 0, 60), PI / 2.0)
	_bravo()
	await wait_until(func(): return company.platoon("sq1").status != "inbound")
	if company.platoon("sq1").status == "lost" and company.platoon("sq2").status == "lost":
		finish(false, "Both chalks went down. The landing failed."); return
	started_ground = true
	# 1. the park
	var cleared := await wait_until(func(): return _aliens_near(PARK, 110.0) == 0, 600.0)
	if over: return
	if not cleared: finish(false, "We could not take the park."); return
	radio("Mercury Actual", "Battery Park is ours. The ferry is coming into Whitehall with the armor.")
	objective("Hold the park until the ferry docks at Whitehall.")
	_waves()
	ferry_delivery([company.platoon("tanks"), company.platoon("mech")], [DROP_A, DROP_B], PI / 2.0)
	await wait_until(func(): return company.platoon("mech").status == "landed")
	if over: return
	fly_in(company.platoon("lift"), PARK + Vector3(-20, 0, 40), PI / 2.0)
	ferry_delivery([company.platoon("strykers"), company.platoon("scouts")], [DROP_A, DROP_B], PI / 2.0)
	# 2. Bowling Green
	objective("Take Bowling Green.")
	radio("Mercury Actual", "Armor is ashore. Push up State Street and take Bowling Green.")
	hot(BOWLING, "Objective Bowling Green", false)
	var taken := await wait_until(func(): return _ours_near(BOWLING, 45.0) >= 8 and _aliens_near(BOWLING, 70.0) == 0, 900.0)
	if over: return
	if not taken: finish(false, "The push stalled."); return
	# 3. the counterattack down Broadway
	objective("Hold Bowling Green (3:00).")
	radio("Mercury Actual", "They're coming down Broadway. Hold Bowling Green, three minutes.")
	_counterattack()
	var t_end := now() + 180.0
	while now() < t_end and not over:
		await wait(1.0)
		objective("Hold Bowling Green (%d:%02d)." % [int(t_end - now()) / 60, int(t_end - now()) % 60], true)
	if over: return
	finish(true, "The Battery is ours. First ground in Manhattan.")

## Bravo Company lands at Pier A on the Hudson side and fights up West Street, on your left
func _bravo() -> void:
	radio("Bravo Actual", "Mercury, Bravo. We're going in at Pier A, on your left flank.")
	heli_insert(allies.platoon("b_sq1"), spot(Vector3(-700, 0, 340)), PI / 2.0, allies)
	heli_insert(allies.platoon("b_sq2"), spot(Vector3(-675, 0, 295)), PI / 2.0, allies)
	await wait(30.0)
	send(allies, ["b_sq1", "b_sq2"], spot(Vector3(-640, 0, 250)), PI / 2.0)
	await wait(60.0)
	if over: return
	allies.deploy(allies.platoon("b_tanks"), spot(Vector3(-700, 0, 360)), PI / 2.0)
	allies.deploy(allies.platoon("b_mech"), spot(Vector3(-690, 0, 320)), PI / 2.0)
	radio("Bravo Actual", "Bravo armor is ashore at Pier A. Pushing up West Street.")
	send(allies, ["b_tanks", "b_mech", "b_sq1", "b_sq2"], spot(Vector3(-600, 0, 240)), PI / 2.0)
	for u in allies.units: u.combat = combat
	await wait(90.0)
	if over: return
	send(allies, ["b_tanks", "b_mech", "b_sq1", "b_sq2"], spot(Vector3(-520, 0, 260)), PI / 2.0)

func _garrison() -> void:
	for p in [Vector3(-525, 0, 470), Vector3(-415, 0, 600), Vector3(-480, 0, 640)]:
		combat.spawn_squad(p, 4, p)
	for p in [Vector3(-385, 0, 690), Vector3(-350, 0, 520), Vector3(-430, 0, 390)]:
		combat.spawn_squad(p, 5, p)
	combat.spawn_squad(BOWLING + Vector3(10, 0, 0), 5, BOWLING)
	for i in 2:
		var d: Alien = combat.spawn("drone", PARK + Vector3(-40 + i * 80, 0, -60)); d.alt = 18.0

func _waves() -> void:
	var n := 0
	while not over:
		await wait(randf_range(26.0, 36.0))
		if over: return
		n += 1
		var at := Vector3(randf_range(-560, -200), 0, 225)
		at = _spot(at)
		combat.spawn_squad(at, 4 + mini(n / 3, 2))
		if n % 2 == 0: combat.spawn_squad(_spot(at + Vector3(randf_range(-60, 60), 0, 0)), 4)
		if n % 3 == 2 and company.platoon("tanks").status == "landed":
			var w := combat.spawn("walker", _spot(Vector3(-380, 0, 230))); w.face = -PI / 2.0
		if n % 4 == 0:
			for i in 2:
				var d: Alien = combat.spawn("drone", at + Vector3(i * 10, 0, 0)); d.alt = 16.0 + i * 4.0
		hot(at, "Contact, enemy coming south")

func _counterattack() -> void:
	for k in 3:
		if over: return
		for x in [-520.0, -400.0, -280.0]: combat.spawn_squad(_spot(Vector3(x + randf_range(-20, 20), 0, 225)), 5)
		var w := combat.spawn("walker", _spot(Vector3(-385, 0, 225))); w.face = -PI / 2.0
		for i in 3:
			var d: Alien = combat.spawn("drone", Vector3(-460 + i * 40, 0, 240)); d.alt = 16.0 + i * 3.0
		hot(Vector3(-400, 0, 240), "Large enemy force on Broadway")
		await wait(55.0)

## a walkable spot near p (the street grid of a real city has buildings everywhere)
func _spot(p: Vector3) -> Vector3:
	var q := map.grid.free_spot(p.x, p.z)
	return Vector3(q.x, 0, q.y)

func _aliens_near(p: Vector3, r: float) -> int:
	var n := 0
	for e in combat.enemies:
		if e.alive and not e.air and Vector2(e.position.x - p.x, e.position.z - p.z).length() < r: n += 1
	return n

func _ours_near(p: Vector3, r: float) -> int:
	var n := 0
	for u in company.units:
		if u.alive and not u.down and u.kind != "heli" and Vector2(u.position.x - p.x, u.position.z - p.z).length() < r: n += 1
	return n
