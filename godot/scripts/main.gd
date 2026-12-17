## Main scene. The 3D world renders into a small SubViewport (window size / px) that is shown scaled up with
## nearest-neighbor filtering: the whole scene becomes chunky pixels, the approved Mercury 2 look.
## Lighting follows the look test: warm low sun with long soft shadows, cool sky fill, ACES tone mapping.
extends Node

var view: SubViewport
var screen: TextureRect
var world: Node3D
var rig: CameraRig
var sun: DirectionalLight3D
var env: Environment
var map: Maps.Built
var company: Company
var allies: Company
var civilians: Company
var campaign_mode := false
var campaign_screen: CampaignScreen
var MISSIONS := {"landing": [LandingMission, "harbor"], "spire": [SpireMission, "harbor"], "battery": [BatteryMission, "battery"], "fidi": [SpireMission, "fidi"], "seaport": [EvacMission, "seaport"], "jersey": [SpireMission, "jersey"], "red_hook": [EvacMission, "red_hook"], "civic": [RescueMission, "civic"], "mothership": [MothershipMission, "mothership"]}
var mission: Mission
var combat: Combat
var fx: Fx
var commander: Commander
var hud: Hud
var sim_time := 0.0
var timescale := 1.0
var prof := [0, 0, 0, 0]

const LIGHT := { # the approved "day" preset (look test: sun 1.1, hemisphere 0.32, exposure 1.05)
	"sun": "#fff0d4", "sun_energy": 1.35, "sky": "#c8d8f0", "ground": "#5e5640", "ambient": 0.17, "bg": "#9fb0b8",
	"sun_from": Vector3(-60, 70, -35), "exposure": 0.74, "fog": [500.0, 2600.0],
}

func _ready() -> void:
	view = SubViewport.new()
	view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	view.msaa_3d = Viewport.MSAA_DISABLED
	add_child(view)
	screen = TextureRect.new()
	screen.texture = view.get_texture()
	screen.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	screen.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	screen.stretch_mode = TextureRect.STRETCH_SCALE
	screen.set_anchors_preset(Control.PRESET_FULL_RECT)
	screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(screen)
	get_viewport().size_changed.connect(_resize)
	_resize()

	world = Node3D.new(); view.add_child(world)
	_setup_light()
	rig = CameraRig.new(); world.add_child(rig)
	view.audio_listener_enable_3d = true

	var t0 := Time.get_ticks_msec()
	# which map: the mission's (MISSIONS: id -> [class, map]), or --map=<id> to just look at one
	var map_id := "harbor"
	var want: String = Game.args.get("mission", Game.next.get("mission", Game.args.get("test", "")))
	if MISSIONS.has(want): map_id = MISSIONS[want][1]
	if Game.args.has("map"): map_id = Game.args.map
	map = Maps.build_any(Maps.DEFS[map_id], world, [[110.0, -125.0]])
	print("MAP built in %d ms" % (Time.get_ticks_msec() - t0))
	rig.target = map.fob
	rig.height_at = func(x: float, z: float) -> float: return map.grid.roof_at(x, z)
	rig.free_spot = func(x: float, z: float) -> Vector2: return map.grid.free_spot(x, z)

	company = Company.new(); world.add_child(company)
	# normal play is the campaign: the campaign map, or the mission picked on it. --mission=<id> plays one mission;
	# the older tests start with the whole company ashore
	var mission_id := ""
	if Game.args.has("mission"): mission_id = Game.args.mission
	elif Game.args.has("test"): mission_id = Game.args.test if MISSIONS.has(Game.args.test) else ""
	elif Game.args.has("map"): mission_id = ""
	else:
		campaign_mode = true
		if Game.campaign == null: Game.campaign = Campaign.load_or_new()
		if Game.campaign == null: Game.campaign = Campaign.fresh(); Game.campaign.save()
		mission_id = Game.next.get("mission", "")
	if Game.args.has("map"): company.setup(map.grid)
	elif mission_id == "" and not campaign_mode: company.spawn("harbor", map.grid)
	else: company.setup(map.grid)
	if campaign_mode and mission_id != "":
		for id in Game.campaign.roster: company.strength[id] = int(Game.campaign.roster[id].alive)
	commander = Commander.new(); commander.company = company; commander.rig = rig; commander.view = view
	add_child(commander)
	fx = Fx.new(); world.add_child(fx)
	combat = Combat.new(); world.add_child(combat)
	combat.setup(map.grid, company, fx, map.fob, map.fob_r)
	allies = Company.new(); allies.allied = true; world.add_child(allies)
	allies.setup(map.grid, Defs.ALLY_PLATOONS); allies.combat = combat; combat.allies = allies
	civilians = Company.new(); civilians.allied = true; world.add_child(civilians)
	civilians.setup(map.grid, []); civilians.combat = combat; combat.civilians = civilians
	hud = Hud.new(); add_child(hud); hud.setup(company, rig)
	combat.message.connect(hud.say)
	if Game.args.has("test"): combat.message.connect(func(t): print("  [%5.1f] %s" % [sim_time, t]))
	timescale = float(Game.args.get("timescale", "1"))
	if MISSIONS.has(mission_id):
		mission = MISSIONS[mission_id][0].new(); add_child(mission)
		mission.allies = allies; mission.civilians = civilians
		commander.mission = mission
		mission.begin(company, combat, fx, map, rig, hud, world)
		if campaign_mode: mission.ended.connect(_mission_over)
	elif campaign_mode:
		_show_campaign()
	if Game.args.has("cam"):
		var c: PackedStringArray = Game.args.cam.split(",")
		rig.target = Vector3(c[0].to_float(), 0, c[1].to_float()); rig.dist = c[2].to_float(); rig.dist_t = rig.dist
		if c.size() > 3: rig.az = c[3].to_float()
		if c.size() > 4: rig.el = c[4].to_float()
	if Game.args.has("test"): _run_test(Game.args.test)
	elif Game.args.has("shot"): _screenshot_after(int(Game.args.get("frames", "20")), Game.args.shot)

func _process(dt: float) -> void:
	if campaign_screen: rig.az += dt * 0.03          # the city turns slowly behind the campaign map
	var step := minf(dt, 0.05) * timescale
	sim_time += step
	var inp := commander.control_input()
	var n := ceili(timescale)          # big time steps would let units skip through walls
	var t0 := Time.get_ticks_usec()
	for i in n:
		company.tick(step / n, inp)
		allies.tick(step / n, {})
		civilians.tick(step / n, {})
	var t1 := Time.get_ticks_usec()
	for i in n:
		combat.tick(step / n)
	var t2 := Time.get_ticks_usec()
	if mission: mission.tick(step)
	combat.draw(step)
	if Game.args.has("test"):
		prof[0] += t1 - t0; prof[1] += t2 - t1; prof[2] += Time.get_ticks_usec() - t2; prof[3] += 1
		if prof[3] == 300:
			print("  perf per frame: units %.1f ms, aliens %.1f ms, draw %.1f ms, %d fps" % [prof[0] / 300000.0, prof[1] / 300000.0, prof[2] / 300000.0, Engine.get_frames_per_second()])
			prof = [0, 0, 0, 0]

# ---------- the campaign loop: map -> mission -> debrief -> map (each step reloads the scene)
func _show_campaign() -> void:
	hud.visible = false
	rig.target = Vector3(0, 0, 0); rig.dist = 520.0; rig.dist_t = 520.0; rig.pan_enabled = false
	campaign_screen = CampaignScreen.new(); add_child(campaign_screen)
	campaign_screen.setup(Game.campaign)
	campaign_screen.launch.connect(func(id: String):
		Game.next = {"district": id, "mission": Campaign.district(id).mission}
		get_tree().reload_current_scene())
	campaign_screen.new_campaign.connect(func():
		Game.campaign = Campaign.fresh(); Game.campaign.save(); Game.next = {}
		get_tree().reload_current_scene())

func _mission_over(won: bool) -> void:
	var id: String = Game.next.get("district", "battery")
	var lines: Array = Game.campaign.record(id, won, company)
	await get_tree().create_timer(3.0).timeout
	CampaignScreen.debrief(self, won, Campaign.district(id).name, lines, func():
		Game.next = {}
		get_tree().reload_current_scene())

func _resize() -> void:
	var px: float = Game.settings.px
	var s := get_viewport().get_visible_rect().size
	view.size = Vector2i(maxi(64, int(s.x / px)), maxi(64, int(s.y / px)))

func _setup_light() -> void:
	env = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(LIGHT.bg)
	var sky := Sky.new(); var sm := ProceduralSkyMaterial.new()
	sm.sky_top_color = Color(LIGHT.sky); sm.sky_horizon_color = Color(LIGHT.sky).lerp(Color(LIGHT.ground), 0.35)
	sm.ground_bottom_color = Color(LIGHT.ground); sm.ground_horizon_color = Color(LIGHT.ground).lerp(Color(LIGHT.sky), 0.35)
	sky.sky_material = sm; env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = LIGHT.ambient
	env.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = LIGHT.exposure
	env.fog_enabled = true
	env.fog_mode = Environment.FOG_MODE_DEPTH
	env.fog_light_color = Color(LIGHT.bg)
	env.fog_depth_begin = LIGHT.fog[0]; env.fog_depth_end = LIGHT.fog[1]
	var we := WorldEnvironment.new(); we.environment = env; world.add_child(we)
	sun = DirectionalLight3D.new()
	sun.light_color = Color(LIGHT.sun); sun.light_energy = LIGHT.sun_energy
	sun.shadow_enabled = Game.settings.shadows
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_max_distance = 420.0
	sun.shadow_blur = 1.5
	world.add_child(sun)
	sun.look_at_from_position(LIGHT.sun_from, Vector3.ZERO, Vector3.UP)

## scripted checks: give orders as a player would, then save screenshots at set times (sim seconds)
func _run_test(name: String) -> void:
	var base: String = Game.args.get("out", "test")
	var P := func(id: String) -> Platoon:
		for p in company.platoons: if p.id == id: return p
		return null
	await get_tree().process_frame
	match name:
		"orders":
			company.select_platoon(P.call("tanks")); company.order_move(Vector3(0, 0, 10))
			company.select_platoon(P.call("sq1")); company.order_move(Vector3(-25, 0, 70))
			company.select_platoon(P.call("sq2")); company.order_move(Vector3(25, 0, 70), 0.0)
			company.select_platoon(P.call("apaches")); company.order_move(Vector3(-60, 0, -40))
			var lone: Unit = P.call("scouts").units[1]
			var one: Array[Unit] = [lone]; company.select(one); company.order_move(Vector3(110, 0, 10))
			company.select_platoon(P.call("tanks"))
			await _until(2.0); await _shot(base + "_a.png")
			await _until(40.0)
			rig.target = Vector3(10, 0, 20); rig.dist = 150.0; rig.dist_t = 150.0
			await _until(41.0); await _shot(base + "_b.png")
			# one tank sent alone, then the platoon regroups
			var t4: Unit = P.call("tanks").units[3]
			var t: Array[Unit] = [t4]; company.select(t); company.order_move(Vector3(55, 0, -40))
			await _until(70.0); await _shot(base + "_c.png")
			company.select_platoon(P.call("tanks")); company.regroup()
			await _until(95.0); await _shot(base + "_d.png")
		"landing":
			if Game.args.has("shots"): _landing_shots(base)
			# a stand-in player: lands, sends the squads onto the pier, calls the guns on clusters, pushes the armor up
			var orders_given := {}
			var t := 0.0
			while not mission.over and t < 1300.0:
				await _until(t)
				var sq_landed: bool = company.platoon("sq1").status == "landed" and company.platoon("sq2").status == "landed"
				if sq_landed and not orders_given.has("pier"):
					orders_given.pier = true
					company.select_platoon(company.platoon("sq1")); company.order_move(Vector3(-25, 0, 100))
					company.select_platoon(company.platoon("sq2")); company.order_move(Vector3(25, 0, 100))
				if company.platoon("mech").status == "landed" and not orders_given.has("push"):
					orders_given.push = true
					await _until(t + 15.0)
					company.clear_selection()
					for id in ["sq1", "sq2", "tanks", "mech"]: company.select_platoon(company.platoon(id), true)
					company.order_move(Vector3(0, 0, 66))
				if company.platoon("scouts").status == "landed" and not orders_given.has("push2"):
					orders_given.push2 = true
					company.clear_selection()
					for id in ["strykers", "scouts"]: company.select_platoon(company.platoon(id), true)
					company.order_move(Vector3(0, 0, 80))
				company.clear_selection()
				if mission.naval_cd <= 0.0 and sq_landed:
					var best: Alien = null; var bd := INF
					for e in combat.enemies:
						if e.air: continue
						var safe := true
						for u in company.units: if u.alive and u.position.distance_to(e.position) < 25.0: safe = false; break
						var d := e.position.distance_to(Vector3(0, 0, 100))
						if safe and d < bd and d < 160.0: bd = d; best = e
					if best: mission.call_naval(best.position)
				if int(t) % 15 == 0:
					var up := 0; var dn := 0; var dead := 0
					for u in company.units:
						if not u.alive: dead += 1
						elif u.down: dn += 1
						else: up += 1
					print("t=%4d  ours: %d up, %d down, %d dead   aliens %d (killed %d)" % [int(t), up, dn, dead, combat.enemies.size(), combat.kills])
				t += 1.0
			print("MISSION %s at %.0f s" % ["WON" if mission.won else ("FAILED" if mission.over else "UNFINISHED"), sim_time])
		"civic":
			if Game.args.has("shots"): _civic_shots(base)
			# a stand-in player: everyone up Broadway to the park, Hornets on clusters away from our people
			await _until(4.0)
			company.clear_selection()
			for id in ["sq1", "sq2", "tanks", "mech", "strykers", "amtracs"]: company.select_platoon(company.platoon(id), true)
			company.order_move(mission.SITE + Vector3(0, 0, 40))
			company.select_platoon(company.platoon("apaches")); company.order_move(mission.SITE + Vector3(0, 0, 90))
			company.clear_selection()
			var t := 5.0
			while not mission.over and t < 1200.0:
				await _until(t)
				if mission.air_cd <= 0.0:
					var best: Alien = null; var bd := INF
					for e in combat.enemies:
						if e.air: continue
						var safe := true
						for u in combat.targets(): if u.alive and u.position.distance_to(e.position) < 40.0: safe = false; break
						if safe and e.position.distance_to(mission.SITE) < bd: bd = e.position.distance_to(mission.SITE); best = e
					if best and bd < 250.0: mission.call_air(best.position)
				if int(t) % 20 == 0:
					var up := 0; var dead := 0
					for u in company.units:
						if u.alive: up += 1
						else: dead += 1
					print("t=%4d  ours %d up %d dead  aliens %d (killed %d)" % [int(t), up, dead, combat.enemies.size(), combat.kills])
				t += 1.0
			print("MISSION %s at %.0f s" % ["WON" if mission.won else ("FAILED" if mission.over else "UNFINISHED"), sim_time])
		"mothership":
			if Game.args.has("shots"): _mothership_shots(base)
			# a stand-in player: armor and squads on the nearest pylon, then everyone under the tether, Hornets on clusters
			var t := 2.0
			var goal := Vector3.INF
			while not mission.over and t < float(Game.args.get("maxt", "1800")):
				await _until(t)
				var want: Vector3 = mission.ANCHOR
				if mission.phase == "pylons":
					var bd := INF; var home := company.platoon("tanks").center()
					for p in mission.pylons:
						if p.alive and p.position.distance_to(home) < bd: bd = p.position.distance_to(home); want = p.position
				if mission.phase in ["pylons", "lase"] and want.distance_to(goal) > 1.0:
					goal = want
					var home := company.platoon("sq1").center()
					company.clear_selection()
					for id in ["tanks", "mech", "strykers", "amtracs"]: company.select_platoon(company.platoon(id), true)
					company.order_move(want + (home - want).normalized() * (20.0 if mission.phase == "lase" else 45.0))
					company.clear_selection()
					for id in ["sq1", "sq2", "scouts"]: company.select_platoon(company.platoon(id), true)
					company.order_move(want + (home - want).normalized() * (10.0 if mission.phase == "lase" else 55.0))
					company.select_platoon(company.platoon("apaches")); company.order_move(want + (home - want).normalized() * 90.0)
					company.clear_selection()
				if mission.phase == "lase" and mission.air_cd <= 0.0:
					var best: Alien = null; var bd2 := INF
					for e in combat.enemies:
						if e.air or not e.alive: continue
						var safe := true
						for u in combat.targets(): if u.alive and u.position.distance_to(e.position) < 40.0: safe = false; break
						var d: float = e.position.distance_to(mission.ANCHOR)
						if safe and d < bd2 and d < 220.0: bd2 = d; best = e
					if best: mission.call_air(best.position)
				if int(t) % 15 == 0:
					var up := 0; var dn := 0; var dead := 0
					for u in company.units:
						if not u.alive: dead += 1
						elif u.down: dn += 1
						else: up += 1
					var py := 0
					for p in mission.pylons: if p.alive: py += 1
					if Game.args.has("dbg"):
						var ds := []
						for u in company.units: if u.alive and u.kind != "heli": ds.append("%s:%d" % [u.platoon.id, int(u.position.distance_to(mission.ANCHOR))])
						print("   near anchor: ", " ".join(PackedStringArray(ds)))
					print("t=%4d  %s  ours: %d up, %d down, %d dead   aliens %d (killed %d)   pylons %d  lase %d%%" % [int(t), mission.phase, up, dn, dead, combat.enemies.size(), combat.kills, py, int(mission.lase * 100.0)])
				t += 1.0
			print("MISSION %s at %.0f s" % ["WON" if mission.won else ("FAILED" if mission.over else "UNFINISHED"), sim_time])
		"spire", "fidi", "jersey":
			if Game.args.has("shots"): _spire_shots(base)
			# a stand-in player: armor and squads up the cross street, guns on the spire, then the Hornets on clusters
			var t := 0.0
			var stage := 0
			while not mission.over and t < 1500.0:
				await _until(t)
				var spire_up := mission.air_locked()
				if stage == 0 and t >= 2.0:
					stage = 1
					company.clear_selection()
					for id in ["tanks", "mech", "strykers"]: company.select_platoon(company.platoon(id), true)
					var sp: Vector3 = mission.SPIRE; var home: Vector3 = company.platoon("tanks").center()
					company.order_move(home.lerp(sp, 0.6))
					company.clear_selection()
					for id in ["sq1", "sq2"]: company.select_platoon(company.platoon(id), true)
					company.order_move(home.lerp(sp, 0.65))
					company.select_platoon(company.platoon("apaches")); company.order_move(home.lerp(sp, 0.35))
				if stage == 1 and t >= 90.0 and spire_up:
					stage = 2
					company.clear_selection()
					for id in ["tanks", "mech"]: company.select_platoon(company.platoon(id), true)
					company.order_move(company.platoon("sq1").center().lerp(mission.SPIRE, 0.7))
				if stage <= 2 and not spire_up:
					stage = 3
					company.clear_selection()
					for id in ["sq1", "sq2", "tanks", "mech", "strykers"]: company.select_platoon(company.platoon(id), true)
					company.order_move(mission.SPIRE + Vector3(0, 0, 25))
				company.clear_selection()
				if spire_up and mission.naval_cd <= 0.0:
					mission.call_naval(mission.SPIRE)
				if not spire_up and mission.air_cd <= 0.0:
					var best: Alien = null; var bd := INF
					for e in combat.enemies:
						if e.air: continue
						var safe := true
						for u in company.units: if u.alive and u.position.distance_to(e.position) < 35.0: safe = false; break
						var d := e.position.distance_to(mission.SPIRE)
						if safe and d < bd and d < 200.0: bd = d; best = e
					if best: mission.call_air(best.position)
				if int(t) % 15 == 0:
					var up := 0; var dn := 0; var dead := 0
					for u in company.units:
						if not u.alive: dead += 1
						elif u.down: dn += 1
						else: up += 1
					var sp := "down"
					for e in combat.enemies: if e.type == "spire": sp = "%d hp" % int(e.hp)
					print("t=%4d  ours: %d up, %d down, %d dead   aliens %d (killed %d)   spire %s" % [int(t), up, dn, dead, combat.enemies.size(), combat.kills, sp])
				t += 1.0
			print("MISSION %s at %.0f s" % ["WON" if mission.won else ("FAILED" if mission.over else "UNFINISHED"), sim_time])
			if Game.args.has("campaign"):
				var cp := Campaign.fresh()
				for line in cp.record("spire", mission.won, company): print("DEBRIEF ", line)
				print("CAMPAIGN day %d held %s open %s roster %s" % [cp.day, str(cp.held.keys()), str(cp.available()), str(cp.roster)])
		"battery":
			if Game.args.has("shots"): _battery_shots(base)
			# a stand-in player: Marines spread over the park, guns on clusters, then everyone up State Street
			var done := {}
			var t := 0.0
			while not mission.over and t < 1400.0:
				await _until(t)
				var sq_landed: bool = company.platoon("sq1").status == "landed" and company.platoon("sq2").status == "landed"
				if sq_landed and not done.has("park"):
					done.park = true
					company.select_platoon(company.platoon("sq1")); company.order_move(Vector3(-490, 0, 500))
					company.select_platoon(company.platoon("sq2")); company.order_move(Vector3(-430, 0, 590))
				if company.platoon("mech").status == "landed" and not done.has("push"):
					done.push = true
					await _until(t + 15.0)
					company.clear_selection()
					for id in ["sq1", "sq2", "tanks", "mech"]: company.select_platoon(company.platoon(id), true)
					company.order_move(BatteryMission.BOWLING + Vector3(0, 0, 30))
				if company.platoon("scouts").status == "landed" and not done.has("push2"):
					done.push2 = true
					company.clear_selection()
					for id in ["strykers", "scouts"]: company.select_platoon(company.platoon(id), true)
					company.order_move(BatteryMission.BOWLING + Vector3(0, 0, 90))
				company.clear_selection()
				if mission.naval_cd <= 0.0 and sq_landed:
					var best: Alien = null; var bd := INF
					for e in combat.enemies:
						if e.air: continue
						var safe := true
						for u in company.units: if u.alive and u.position.distance_to(e.position) < 25.0: safe = false; break
						var d := e.position.distance_to(BatteryMission.PARK)
						if safe and d < bd and d < 260.0: bd = d; best = e
					if best: mission.call_naval(best.position)
				if int(t) % 15 == 0:
					var up := 0; var dn := 0; var dead := 0
					for u in company.units:
						if not u.alive: dead += 1
						elif u.down: dn += 1
						else: up += 1
					print("t=%4d  ours: %d up, %d down, %d dead   aliens %d (killed %d)" % [int(t), up, dn, dead, combat.enemies.size(), combat.kills])
				t += 1.0
			print("MISSION %s at %.0f s" % ["WON" if mission.won else ("FAILED" if mission.over else "UNFINISHED"), sim_time])
		"seaport", "red_hook":
			# a stand-in player: the squads hold Fulton Street, the armor the pier head, guns on clusters away from people
			var E: Dictionary = map.def.evac_mission
			var shelter := Vector3(E.shelter[0], 0, E.shelter[1]); var dock := Vector3(E.dock[0], 0, E.dock[1])
			company.clear_selection()
			for id in ["sq1", "sq2", "strykers"]: company.select_platoon(company.platoon(id), true)
			company.order_move(shelter.lerp(dock, 0.25))
			company.clear_selection()
			for id in ["tanks", "mech", "scouts"]: company.select_platoon(company.platoon(id), true)
			company.order_move(shelter.lerp(dock, 0.7))
			company.select_platoon(company.platoon("apaches")); company.order_move(shelter.lerp(dock, 0.5))
			company.clear_selection()
			var t := 0.0
			while not mission.over and t < 1400.0:
				await _until(t)
				if mission.naval_cd <= 0.0:
					var best: Alien = null; var bd := INF
					for e in combat.enemies:
						if e.air: continue
						var safe := true
						for u in combat.targets(): if u.alive and u.position.distance_to(e.position) < 30.0: safe = false; break
						var d := e.position.distance_to(shelter)
						if safe and d < bd and d < 220.0: bd = d; best = e
					if best: mission.call_naval(best.position)
				if int(t) % 20 == 0:
					var up := 0; var dead := 0
					for u in company.units:
						if not u.alive: dead += 1
						else: up += 1
					var near := 0; var moving := 0; var held := 0
					for e in combat.enemies:
						if e.position.distance_to(shelter) < 150.0: near += 1
						if e.moving: moving += 1
						if e.squad and e.squad.hold != null: held += 1
					print("t=%4d  ours: %d up, %d dead   aliens %d (near %d, moving %d, posted %d)   saved %d lost %d out %d" % [int(t), up, dead, combat.enemies.size(), near, moving, held, mission.saved, mission.lost, mission.out])
				t += 1.0
			print("MISSION %s at %.0f s" % ["WON" if mission.won else ("FAILED" if mission.over else "UNFINISHED"), sim_time])
		"fight":
			# alien squads, a walker and drones come at the company from the north; nobody gives orders
			company.select_platoon(P.call("sq1")); company.order_move(Vector3(-25, 0, 66))
			company.select_platoon(P.call("sq2")); company.order_move(Vector3(25, 0, 66))
			company.select_platoon(P.call("tanks")); company.order_move(Vector3(0, 0, 50))
			company.select_platoon(P.call("apaches")); company.order_move(Vector3(0, 0, 90))
			company.clear_selection()
			await _until(25.0)
			for x in [-60.0, 0.0, 60.0]: combat.spawn_squad(Vector3(x, 0, -40), 4)
			await _until(45.0)
			combat.spawn("walker", Vector3(10, 0, -60))
			for i in 3:
				var d := combat.spawn("drone", Vector3(-20 + i * 20, 0, -50)); d.alt = 14.0 + i * 4.0
			await _until(60.0)
			for x in [-110.0, 110.0]: combat.spawn_squad(Vector3(x, 0, 10), 5)
			var t := 70.0
			while t <= 200.0:
				await _until(t)
				var up := 0; var dn := 0; var dead := 0
				for u in company.units:
					if not u.alive: dead += 1
					elif u.down: dn += 1
					else: up += 1
				print("t=%3d  ours: %d up, %d down, %d dead   aliens left %d   killed %d   bolts %d" % [int(t), up, dn, dead, combat.enemies.size(), combat.kills, combat.bolts.size()])
				t += 15.0
			if Game.args.has("shot"): await _shot(base + "_fight.png")
		"turret":
			# one walker off to the side of the tanks; log a tank's turret angle before and after the kill
			var tk: Unit = P.call("tanks").units[0]
			var w := combat.spawn("walker", tk.position + Vector3(-60, 0, -40))
			w.hp = 60.0
			var t := 0.0
			while t < 20.0:
				await _until(t)
				print("t=%5.2f turret %6.1f deg  node %6.1f  target %s  walker %s" % [t, rad_to_deg(tk.turret_yaw), rad_to_deg(tk.turret.rotation.y), tk._has_target(), w.alive])
				t += 0.25
		"battle":
			# a heavy attack from three sides on the company spread across the shore drive; nobody gives orders
			company.select_platoon(P.call("sq1")); company.order_move(Vector3(-40, 0, 66))
			company.select_platoon(P.call("sq2")); company.order_move(Vector3(40, 0, 66))
			company.select_platoon(P.call("tanks")); company.order_move(Vector3(0, 0, 60))
			company.select_platoon(P.call("mech")); company.order_move(Vector3(-90, 0, 70))
			company.select_platoon(P.call("strykers")); company.order_move(Vector3(90, 0, 70))
			company.select_platoon(P.call("apaches")); company.order_move(Vector3(0, 0, 95))
			company.clear_selection()
			if Game.args.has("shots"): _battle_shots(base)
			await _until(25.0)
			for x in [-100.0, -55.0, -10.0, 35.0, 80.0]: combat.spawn_squad(Vector3(x, 0, -20), 5)
			combat.spawn_squad(Vector3(-160, 0, 0), 5); combat.spawn_squad(Vector3(160, 0, 0), 5)
			combat.spawn("walker", Vector3(-55, 0, -20)); combat.spawn("walker", Vector3(55, 0, -20))
			for i in 6:
				var dr: Alien = combat.spawn("drone", Vector3(-60 + i * 24, 0, -30)); dr.alt = 14.0 + (i % 3) * 4.0
			combat.spawn("recon", Vector3(0, 0, -20))
			var t := 30.0
			while t <= 180.0:
				await _until(t)
				if is_equal_approx(t, 50.0):     # second wave
					for x in [-80.0, -30.0, 20.0, 70.0]: combat.spawn_squad(Vector3(x, 0, -60), 5)
					combat.spawn_squad(Vector3(-160, 0, 40), 5); combat.spawn_squad(Vector3(160, 0, 40), 5)
					combat.spawn("walker", Vector3(0, 0, -80))
				var up := 0; var dn := 0; var dead := 0
				for u in company.units:
					if not u.alive: dead += 1
					elif u.down: dn += 1
					else: up += 1
				print("t=%3d  ours: %d up, %d down, %d dead   aliens %d (killed %d)   %s" % [int(t), up, dn, dead, combat.enemies.size(), combat.kills, str(combat.stats)])
				t += 10.0
			if Game.args.has("shot"): await _shot(base + "_battle.png")
		"horde":
			# performance: about 300 aliens at once against the company
			for i in 50: combat.spawn_squad(Vector3(randf_range(-220, 220), 0, randf_range(-240, -60)), 5)
			print("HORDE spawned %d" % combat.enemies.size())
			var t := 5.0
			while t <= 60.0:
				await _until(t)
				print("t=%3d aliens %d bolts %d" % [int(t), combat.enemies.size(), combat.bolts.size()])
				t += 10.0
		"marines":
			# the figure in its poses, side by side, for screenshots
			var at := Vector3(-460, 0, 520)
			var poses := [["stand", 0.0, false, false, false], ["aim", 0.0, true, false, false], ["walk", 1.5, false, false, false],
				["run", 4.2, false, false, false], ["kneel", 0.0, true, true, false], ["down", 0.0, false, false, true]]
			var figs := []
			for i in poses.size():
				var r = MdSoldier.new() if Game.args.has("md") else SoldierRig.new()
				world.add_child(r); r.build("#b98d6c")
				if i == 1: r.make_leader()
				if i == 4: r.make_medic()
				r.position = at + Vector3(0, 0, (i - 2.5) * 1.6); figs.append(r)
			var civ := SoldierRig.new(); world.add_child(civ); civ.build("#8a5a3c", true, "#3a6a9a", "#2e2e33"); civ.position = at + Vector3(0, 0, 5.6); figs.append(civ)
			for k in 120:
				for i in poses.size():
					var p: Array = poses[i]
					var rr = figs[i]; rr.lie = 1.0 if p[4] else 0.0
					rr.animate(1.0 / 60.0, p[1], p[2], p[3], p[4])
				(figs[6] as SoldierRig).animate(1.0 / 60.0, 1.5, false, false, false)
				await get_tree().process_frame
			for v in [["side", 0.35, 0.15, 15.0], ["front", 0.6, 0.2, 6.0], ["street", PI / 2.0 + 0.6, 0.35, 12.0], ["far", 0.8, 0.9, 45.0]]:
				rig.target = at + Vector3(0, 0.9, 1.6 if v[0] == "front" else 0.0); rig.dist = v[3]; rig.dist_t = v[3]; rig.az = v[1]; rig.el = v[2]
				for k in 10: await get_tree().process_frame
				await _shot("%s_%s.png" % [base, v[0]])
		"headon":
			# two armored groups swap ends of the same cross street
			_place(P.call("tanks"), Vector3(55, 0, -150), -PI / 2.0)
			_place(P.call("mech"), Vector3(45, 0, 40), PI / 2.0); _place(P.call("strykers"), Vector3(65, 0, 40), PI / 2.0)
			company.select_platoon(P.call("tanks")); company.order_move(Vector3(55, 0, 40))
			company.select_platoon(P.call("mech")); company.select_platoon(P.call("strykers"), true); company.order_move(Vector3(55, 0, -150))
			await _watch(150.0)
		"funnel":
			# the whole ground company at once, from the base to one avenue in the north-west
			company.clear_selection()
			for id in ["sq1", "sq2", "tanks", "mech", "strykers", "scouts"]: company.select_platoon(P.call(id), true)
			company.order_move(Vector3(-110, 0, -80))
			await _watch(180.0)
		"swap":
			# infantry and armor cross each other: squads go south to the base, tanks and Bradleys north past them
			_place(P.call("sq1"), Vector3(-55, 0, -40), -PI / 2.0); _place(P.call("sq2"), Vector3(-55, 0, -20), -PI / 2.0)
			company.select_platoon(P.call("sq1")); company.select_platoon(P.call("sq2"), true); company.order_move(Vector3(0, 0, 100))
			company.select_platoon(P.call("tanks")); company.select_platoon(P.call("mech"), true); company.order_move(Vector3(-55, 0, -60))
			await _watch(150.0)
	if combat.kills > 0:
		var line := "KILLS:"
		for p in company.platoons:
			var k := 0
			for u in p.units: k += u.kills
			line += "  %s %d" % [p.id, k]
		print(line)
	for p in company.platoons:
		var arrived := 0
		for u in p.units: if u.arrived: arrived += 1
		for u in p.units: if not u.arrived: print("  not there: %s at (%.0f, %.0f) goal (%.0f, %.0f) spd %.1f" % [u.callsign, u.position.x, u.position.z, u.goal.x, u.goal.z, u.spd])
		print("TEST %s center=(%.0f, %.0f) arrived %d/%d" % [p.id, p.center().x, p.center().z, arrived, p.units.size()])
	await RenderingServer.frame_post_draw
	get_tree().quit()

## put a platoon in formation somewhere (tests only)
func _place(p: Platoon, at: Vector3, face: float) -> void:
	p.pos = at; p.face = face
	var wide: bool = p.units[0].kind == "vehicle"
	for u in p.units:
		u.position = Platoon.slot_world(p.def.formation, at, face, u.slot, p.def.count, map.grid, wide)
		u.yaw = face; u.goal = u.position; u.goal_face = face; u.arrived = true; u.spd = 0.0

## run until t, printing every 10 s how many have arrived and who has not moved for 10 s while not there
func _watch(t_end: float) -> void:
	var last := {}
	var t := 10.0
	while t <= t_end:
		await _until(t)
		var arrived := 0; var stuck: Array[String] = []
		for u in company.units:
			if u.arrived: arrived += 1
			elif last.has(u) and u.position.distance_to(last[u]) < 1.0: stuck.append("%s (%.0f, %.0f)" % [u.callsign, u.position.x, u.position.z])
			last[u] = u.position
		print("t=%3d arrived %d/%d%s" % [int(t), arrived, company.units.size(), ("  STUCK: " + ", ".join(stuck)) if stuck.size() else ""])
		t += 10.0

## screenshots during the battle test: wide views and close-ups where the fighting is
func _battle_shots(base: String) -> void:
	# [time, what to look at, distance, name]; "fight": a Marine and the alien he is shooting at; "walker": the nearest walker
	var plan := [[33.0, "fight", 45.0, "close1"], [36.0, "wide", 150.0, "wide1"], [40.0, "fight", 40.0, "close2"],
		[56.0, "walker", 60.0, "walker"], [62.0, "fight", 40.0, "close3"], [70.0, "cover", 30.0, "cover"], [98.0, "fight", 45.0, "late"]]
	for p in plan:
		await _until(p[0] - 0.6)
		var at := Vector3(0, 0, 45)
		match p[1]:
			"fight", "cover":
				for u in company.units:
					if u.alive and u.kind == "soldier" and u._has_target() and (p[1] == "fight" or u.in_cover):
						at = u.target.position.lerp(u.position, 0.3) if p[1] == "fight" else u.position
						break
			"walker":
				for e in combat.enemies: if e.type == "walker": at = e.position; break
		at.y = 0.0
		rig.target = at; rig.dist = p[2]; rig.dist_t = p[2]
		await _until(p[0])
		await _shot("%s_%s.png" % [base, p[3]])
	if Game.args.has("shotsonly"): get_tree().quit()

func _landing_shots(base: String) -> void:
	# [time, look at, distance, name]
	# [time, look at (or "heli": the first transport in the air, "aliens": where most of them are), distance, name]
	var plan := [[8.5, Vector3(-10, 0, 95), 120.0, "prep"], [17.0, "heli", 60.0, "insert"], [33.0, Vector3(0, 0, 100), 60.0, "pier"],
		[45.0, Vector3(0, 0, 105), 28.0, "horizon"], [70.0, Vector3(0, 0, 140), 90.0, "ferry"], [95.0, Vector3(0, 0, 60), 220.0, "wide"],
		[170.0, "aliens", 90.0, "counter"]]
	for p in plan:
		await _until(p[0] - 0.5)
		var at = p[1]
		if at is String and at == "heli":
			at = Vector3(0, 0, 120)
			for f in mission.flights: if f.get("rotor", false): at = (f.node as Node3D).position; break
		elif at is String:
			var c := Vector3.ZERO; var n := 0
			for e in combat.enemies: if not e.air: c += e.position; n += 1
			at = c / maxi(n, 1)
		rig.target = at; rig.dist = p[2]; rig.dist_t = p[2]
		await _until(p[0])
		await _shot("%s_%s.png" % [base, p[3]])
	if Game.args.has("shotsonly"): get_tree().quit()

func _spire_shots(base: String) -> void:
	await get_tree().process_frame
	var sp: Vector3 = mission.SPIRE; var home: Vector3 = company.platoon("tanks").center()
	var plan := [[6.0, sp + Vector3(0, 0, 40), 30.0, "spire_close"], [40.0, home.lerp(sp, 0.4), 110.0, "advance"], [100.0, home.lerp(sp, 0.8), 70.0, "spire_fight"],
		[150.0, home.lerp(sp, 0.6), 30.0, "street"], [200.0, sp, 160.0, "after"]]
	for p in plan:
		await _until(p[0] - 0.5)
		rig.target = p[1]; rig.dist = p[2]; rig.dist_t = p[2]
		await _until(p[0])
		await _shot("%s_%s.png" % [base, p[3]])
	if Game.args.has("shotsonly"): get_tree().quit()

func _battery_shots(base: String) -> void:
	var plan := [[9.0, Vector3(-460, 0, 560), 150.0, "prep"], [26.0, Vector3(-470, 0, 540), 40.0, "lz"], [33.0, Vector3(-720, 0, 660), 60.0, "amphib"], [57.0, Vector3(-630, 0, 605), 45.0, "ashore"], [45.0, Vector3(-460, 0, 560), 70.0, "park"],
		[90.0, Vector3(-380, 0, 720), 90.0, "ferry"], [140.0, Vector3(-420, 0, 420), 60.0, "state_st"], [200.0, Vector3(-415, 0, 350), 35.0, "bowling"]]
	for p in plan:
		await _until(p[0] - 0.5)
		rig.target = p[1]; rig.dist = p[2]; rig.dist_t = p[2]
		await _until(p[0])
		await _shot("%s_%s.png" % [base, p[3]])
	if Game.args.has("shotsonly"): get_tree().quit()

func _civic_shots(base: String) -> void:
	await get_tree().process_frame
	var site: Vector3 = mission.SITE
	var plan := [[12.0, site + Vector3(-30, 0, 30), 70.0, "crash"], [60.0, site + Vector3(0, 0, 60), 60.0, "push"], [190.0, site + Vector3(25, 0, 25), 45.0, "medevac"]]
	for p in plan:
		await _until(p[0] - 0.5)
		rig.target = p[1]; rig.dist = p[2]; rig.dist_t = p[2]
		await _until(p[0])
		await _shot("%s_%s.png" % [base, p[3]])
	if Game.args.has("shotsonly"): get_tree().quit()

func _mothership_shots(base: String) -> void:
	await get_tree().process_frame
	var A: Vector3 = mission.ANCHOR
	var look := func(at: Vector3, dist: float, el: float, az := PI / 2.0) -> void:
		rig.target = at; rig.dist = dist; rig.dist_t = dist; rig.el = el; rig.az = az
	look.call(A + Vector3(0, 150, 350), 420.0, 0.02)
	await _until(7.0); await _shot(base + "_arrive.png")
	await _until(13.0); await _shot(base + "_tether.png")
	await _until(38.0)
	var pl: Vector3 = mission.pylons[0].position
	for p in mission.pylons: if p.alive: pl = p.position; break
	look.call(pl + Vector3(0, 0, 40), 110.0, 0.45)
	await _until(40.0); await _shot(base + "_pylon.png")
	while mission.phase != "lase" and not mission.over: await get_tree().process_frame
	var t0 := sim_time
	look.call(A + Vector3(0, 0, 30), 120.0, 0.35, PI / 2.0 + 0.5)
	await _until(t0 + 25.0); await _shot(base + "_lase.png")
	while mission.lase < 0.52 and not mission.over: await get_tree().process_frame
	look.call(A + Vector3(0, 150, 350), 420.0, 0.02)
	await _until(sim_time + 2.5); await _shot(base + "_volley.png")
	while mission.phase != "falling" and not mission.over: await get_tree().process_frame
	t0 = sim_time
	for k in [8.0, 18.0, 27.0]:
		await _until(t0 + k - 0.3)
		var m: Vector3 = mission.mothership.position
		look.call(Vector3(m.x - 150.0, maxf(40.0, m.y + 60.0), A.z + 450.0), 560.0, 0.02)
		await _until(t0 + k); await _shot("%s_fall%d.png" % [base, int(k)])
	if Game.args.has("shotsonly"): get_tree().quit()

func _until(t: float) -> void:
	while sim_time < t: await get_tree().process_frame

func _shot(path: String) -> void:
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(path)
	print("SHOT %s at %.1f s" % [path, sim_time])

func _screenshot_after(frames: int, path: String) -> void:
	for i in frames: await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.save_png(path)
	print("SHOT saved ", path)
	get_tree().quit()
