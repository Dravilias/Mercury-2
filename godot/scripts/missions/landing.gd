## Mission 1, the landing. The city has fallen; all we have is the fleet. Black Hawks put two squads of Marines on the
## ferry terminal under the guns of the destroyer, the Apaches come in from the carrier, and once the terminal is ours
## the ferry brings the armor. Then the push to the shore drive, and holding it against the counterattack.
class_name LandingMission
extends Mission

const LZ := Vector3(0, 0, 112)
const SHORE := Vector3(0, 0, 70)          # the shore drive in front of the terminal

func run() -> void:
	_garrison()
	(map.fleet.ferry as Node3D).position = Vector3(0, -0.6, 520)     # the ferry is out at sea with the fleet
	rig.target = Vector3(0, 0, 150); rig.dist = 260.0; rig.dist_t = 170.0
	objective("Land on the ferry terminal and clear it.")
	radio("Mercury Actual", "All units, this is Mercury. The city is lost. We are taking it back, starting with that pier.")
	# the destroyer softens up the pier before the helicopters go in
	await wait(2.0)
	radio("Mercury Guns", "Preparing the LZ. Splash in five.")
	for t in [Vector3(-35, 0, 105), Vector3(30, 0, 95), Vector3(0, 0, 40)]:
		combat.naval_salvo(ddg_pos + Vector3(0, 12, 0), t, 3)
		await wait(1.5)
	await wait(4.0)
	radio("Mercury Guns", "Naval gunfire is yours now: press C on a target. Mind our own people.")
	heli_insert(company.platoon("sq1"), LZ + Vector3(-18, 0, 8), PI / 2.0)
	heli_insert(company.platoon("sq2"), LZ + Vector3(18, 0, 8), PI / 2.0)
	await wait(9.0)
	fly_in(company.platoon("apaches"), LZ + Vector3(0, 0, -10), PI / 2.0)
	await wait_until(func(): return company.platoon("sq1").status != "inbound" and company.platoon("sq2").status != "inbound")
	if company.platoon("sq1").status == "lost" and company.platoon("sq2").status == "lost":
		finish(false, "Both chalks went down. The landing failed."); return
	started_ground = true
	# 1. the terminal
	var cleared := await wait_until(func(): return _aliens_near(LZ, 55.0) == 0, 600.0)
	if over: return
	if not cleared: finish(false, "We could not take the pier."); return
	radio("Mercury Actual", "Pier is clear. Ferry is coming in with the armor. Hold that pier.")
	objective("Hold the terminal until the ferry docks.")
	_waves(true)
	ferry_delivery([company.platoon("tanks"), company.platoon("mech")], [LZ + Vector3(-20, 0, 4), LZ + Vector3(20, 0, 4)], PI / 2.0)
	await wait_until(func(): return company.platoon("mech").status == "landed")
	if over: return
	fly_in(company.platoon("lift"), LZ + Vector3(-30, 0, 20), PI / 2.0)
	ferry_delivery([company.platoon("strykers"), company.platoon("scouts")], [LZ + Vector3(-20, 0, 4), LZ + Vector3(20, 0, 4)], PI / 2.0)
	# 2. the shore drive
	objective("Push to the shore drive and clear it.")
	radio("Mercury Actual", "Armor is ashore. Push up to the shore drive.")
	var taken := await wait_until(func(): return _ours_near(SHORE, 25.0) >= 8 and _aliens_near(SHORE, 60.0) == 0, 900.0)
	if over: return
	if not taken: finish(false, "The push stalled."); return
	# 3. the counterattack
	objective("Hold the shore drive: counterattack incoming (3:00).")
	radio("Mercury Actual", "They are massing north of you. Hold the line, three minutes.")
	_counterattack()
	var t_end := now() + 180.0
	while now() < t_end and not over:
		await wait(1.0)
		objective("Hold the shore drive: counterattack incoming (%d:%02d)." % [int(t_end - now()) / 60, int(t_end - now()) % 60], true)
	if over: return
	finish(true, "Beachhead secured. Well done, Marines.")

## who holds the terminal and the shore when we arrive
func _garrison() -> void:
	combat.spawn_squad(Vector3(-35, 0, 105), 4, Vector3(-35, 0, 105))
	combat.spawn_squad(Vector3(30, 0, 95), 4, Vector3(30, 0, 95))
	combat.spawn_squad(Vector3(-40, 0, 70), 4, Vector3(-40, 0, 70))
	combat.spawn_squad(Vector3(45, 0, 72), 4, Vector3(45, 0, 72))
	combat.spawn_squad(Vector3(0, 0, 40), 5)
	for i in 2:
		var d: Alien = combat.spawn("drone", Vector3(-30 + i * 60, 0, 60)); d.alt = 18.0

## from the north, every half minute or so, until the mission ends
func _waves(first: bool) -> void:
	var n := 0
	while not over:
		await wait(32.0 if first and n == 0 else randf_range(28.0, 40.0))
		if over: return
		n += 1
		var x := randf_range(-150, 150)
		var at := Vector3(x, 0, -150)
		combat.spawn_squad(at, 4 + mini(n / 3, 2))
		if n % 3 == 2 and company.platoon("tanks").status == "landed":
			var w := combat.spawn("walker", at + Vector3(-20, 0, -30)); w.face = -PI / 2.0
		if n % 3 == 0: combat.spawn_squad(at + Vector3(40, 0, -20), 4)
		if n % 4 == 0:
			for i in 2:
				var d: Alien = combat.spawn("drone", at + Vector3(i * 10, 0, 0)); d.alt = 16.0 + i * 4.0
		hot(at, "Contact, enemy infantry moving south")

func _counterattack() -> void:
	for k in 3:
		if over: return
		for x in [-90.0, -20.0, 50.0, 120.0]: combat.spawn_squad(Vector3(x + randf_range(-15, 15), 0, -120 - k * 20), 5)
		var w := combat.spawn("walker", Vector3(randf_range(-60, 60), 0, -150))
		w.face = -PI / 2.0
		for i in 3:
			var d: Alien = combat.spawn("drone", Vector3(-40 + i * 40, 0, -100)); d.alt = 16.0 + i * 3.0
		hot(Vector3(0, 0, -120), "Large enemy force moving on the shore drive")
		await wait(55.0)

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
