## The spire mission: an alien anti-air spire keeps every jet off the city. The company fights its way to it and
## brings it down — tanks, naval guns, Hellfires, whatever reaches it; then the Hornets are cleared in (X) and the
## district has to be held. Where everything stands comes from the map ("spire_mission" in its definition), so the
## same mission runs on any map; the default is the harbor test map.
class_name SpireMission
extends Mission

const HARBOR := {
	"spire": [110.0, -125.0], "face": PI / 2.0, "cam": [40.0, 40.0],
	"start": {"sq1": [-40.0, 66.0], "sq2": [40.0, 66.0], "tanks": [0.0, 58.0], "mech": [-90.0, 70.0], "strykers": [90.0, 70.0],
		"scouts": [0.0, 82.0], "lift": [-20.0, 122.0], "apaches": [0.0, 95.0]},
	"posts": [[60.0, -40.0], [140.0, -40.0], [100.0, -5.0], [20.0, -30.0], [160.0, -90.0], [60.0, -95.0]],
	"walkers": [[110.0, -80.0], [30.0, -100.0]],
	"waves": [-150.0, 180.0, -210.0],        # x from, x to, z: where reinforcements come from
}
var P: Dictionary
var SPIRE: Vector3

func run() -> void:
	P = map.def.get("spire_mission", HARBOR)
	SPIRE = Vector3(P.spire[0], 0, P.spire[1])
	_start_positions()
	_garrison()
	started_ground = true
	rig.target = Vector3(P.cam[0], 0, P.cam[1]); rig.dist = 200.0; rig.dist_t = 170.0
	objective("Destroy the spire (sector %s)." % sector(SPIRE))
	radio("Mercury Actual", "The spire keeps our jets out of the sky. Take it down.")
	await wait(3.0)
	radio("Mercury Air", "Helicopters: stay low behind the buildings near the spire. Small arms won't hurt it, use tanks and the guns.")
	hot(SPIRE, "Enemy spire", false)
	_waves()
	if P.has("bravo"): bravo(P.bravo, P.face)
	var fell := await wait_until(func(): return combat.spires_down > 0, 1200.0)
	if over: return
	if not fell: finish(false, "The spire still stands."); return
	radio("Mercury Air", "Spire is down! The sky is ours. Hornets are cleared hot: press X on a target.")
	objective("Hold the spire district (3:00). Air strikes available (X).")
	_counterattack()
	var t_end := now() + 180.0
	while now() < t_end and not over:
		await wait(1.0)
		objective("Hold the spire district (%d:%02d). Air strikes available (X)." % [int(t_end - now()) / 60, int(t_end - now()) % 60], true)
	if over: return
	finish(true, "Spire destroyed, the district is ours. The air belongs to us now.")

func _start_positions() -> void:
	for id in P.start:
		var s: Array = P.start[id]
		company.deploy(company.platoon(id), _spot(Vector3(s[0], 0, s[1])), P.face, 30.0 if id == "apaches" else 0.0)

func _garrison() -> void:
	combat.spawn("spire", SPIRE)
	combat.spawn_squad(_spot(SPIRE + Vector3(-12, 0, 14)), 5, SPIRE + Vector3(0, 0, 12))
	combat.spawn_squad(_spot(SPIRE + Vector3(14, 0, 12)), 5, SPIRE + Vector3(10, 0, 14))
	for i in 2:
		var r: Alien = combat.spawn("recon", SPIRE + Vector3(randf_range(-10, 10), 0, randf_range(-10, 10))); r.alt = 16.0 + i * 4.0
	for p in P.posts:
		var q := _spot(Vector3(p[0], 0, p[1]))
		combat.spawn_squad(q, 5, q)
	for p in P.walkers:
		var w := combat.spawn("walker", _spot(Vector3(p[0], 0, p[1]))); w.face = -P.face
	for i in 3:
		var d: Alien = combat.spawn("drone", SPIRE + Vector3(-50 + i * 50, 0, 60)); d.alt = 16.0 + i * 3.0

func _wave_spot() -> Vector3:
	var W: Array = P.waves
	return _spot(Vector3(randf_range(W[0], W[1]), 0, W[2]))

func _waves() -> void:
	var n := 0
	while not over:
		await wait(randf_range(24.0, 34.0))
		if over: return
		if combat.enemies.size() > 90: continue          # the streets are full already
		n += 1
		var at := _wave_spot()
		combat.spawn_squad(at, 4 + mini(n / 3, 2))
		combat.spawn_squad(_wave_spot(), 4)
		if n % 3 == 0:
			var w := combat.spawn("walker", _wave_spot()); w.face = -P.face
		if n % 2 == 0:
			for i in 2:
				var d: Alien = combat.spawn("drone", at + Vector3(i * 10, 0, 0)); d.alt = 16.0 + i * 4.0
		hot(at, "Contact, enemy reinforcements")

func _counterattack() -> void:
	for k in 3:
		if over: return
		for j in 3: combat.spawn_squad(_wave_spot(), 5)
		var w := combat.spawn("walker", _wave_spot()); w.face = -P.face
		hot(_wave_spot(), "Enemy counterattack")
		await wait(55.0)

func _spot(p: Vector3) -> Vector3:
	var q := map.grid.free_spot(p.x, p.z)
	return Vector3(q.x, 0, q.y)
