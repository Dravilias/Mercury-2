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
var MISSIONS := {"battery": [BatteryMission, "battery"], "fidi": [SpireMission, "fidi"], "seaport": [EvacMission, "seaport"], "jersey": [SpireMission, "jersey"], "red_hook": [EvacMission, "red_hook"], "civic": [RescueMission, "civic"], "mothership": [MothershipMission, "mothership"]}
var mission: Mission
var combat: Combat
var fx: Fx
var commander: Commander
var hud: Hud
var sim_time := 0.0
var timescale := 1.0
var prof := [0, 0, 0, 0]

## time of day per map ("light" in the map definition): a low sun (20-35 degrees) with long shadows, warm light,
## cool sky fill in the shadows, a warm or cool haze on the horizon. The camera mostly looks east-north-east, so the
## sun comes from the south and the side: faces are lit, shadows fall across the view.
const LIGHTS := {
	"morning": {"sun": "#ffecc8", "sun_energy": 1.8, "sky": "#9ab8e0", "ground": "#5e5640", "ambient": 0.25, "bg": "#cfd6da",
		"sun_from": Vector3(50, 42, 60), "exposure": 0.76, "fog": [500.0, 4200.0]},
	"golden": {"sun": "#ffd09a", "sun_energy": 1.9, "sky": "#8fb0d8", "ground": "#5e5640", "ambient": 0.24, "bg": "#d9cbb4",
		"sun_from": Vector3(-30, 40, 70), "exposure": 0.78, "fog": [450.0, 4000.0]},
	"dusk": {"sun": "#ffb070", "sun_energy": 1.75, "sky": "#8a9cc4", "ground": "#4a4036", "ambient": 0.3, "bg": "#d0a890",
		"sun_from": Vector3(-80, 38, 35), "exposure": 0.92, "fog": [420.0, 3800.0]},
	"haze": {"sun": "#ffe2b8", "sun_energy": 1.6, "sky": "#a8bccc", "ground": "#5e5640", "ambient": 0.27, "bg": "#c9c2b4",
		"sun_from": Vector3(-40, 52, 50), "exposure": 0.78, "fog": [380.0, 3500.0]},
}
var LIGHT: Dictionary = LIGHTS.golden

## the map this run builds: the mission's, or --map=<id> to just look at one
func _map_id() -> String:
	var id := "battery"
	var want: String = Game.args.get("mission", Game.next.get("mission", Game.args.get("test", "")))
	if MISSIONS.has(want): id = MISSIONS[want][1]
	if Game.args.has("map"): id = Game.args.map
	return id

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
	LIGHT = LIGHTS.get(Game.args.get("light", Maps.DEFS[_map_id()].get("light", "golden")), LIGHTS.golden)
	_setup_light()
	rig = CameraRig.new(); world.add_child(rig)
	apply_settings()
	view.audio_listener_enable_3d = true

	var t0 := Time.get_ticks_msec()
	# which map: the mission's (MISSIONS: id -> [class, map]), or --map=<id> to just look at one
	var map_id := _map_id()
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
	else: company.setup(map.grid)
	if campaign_mode and mission_id != "":
		for id in Game.campaign.roster: company.strength[id] = int(Game.campaign.roster[id].alive)
	commander = Commander.new(); commander.company = company; commander.rig = rig; commander.view = view
	add_child(commander)
	fx = Fx.new(); world.add_child(fx)
	for f in map.fires: fx.fire(f, randf_range(0.7, 1.2))
	combat = Combat.new(); world.add_child(combat)
	combat.setup(map.grid, company, fx, map.fob, map.fob_r)
	allies = Company.new(); allies.allied = true; world.add_child(allies)
	allies.setup(map.grid, Defs.ALLY_PLATOONS); allies.combat = combat; combat.allies = allies
	civilians = Company.new(); civilians.allied = true; world.add_child(civilians)
	civilians.setup(map.grid, []); civilians.combat = combat; combat.civilians = civilians
	hud = Hud.new(); add_child(hud); hud.combat = combat; hud.view = view; hud.setup(company, rig)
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
		if c.size() > 4: rig.el = c[4].to_float(); rig.cinematic = true     # QA views may go to street level
	# watchdog: test and screenshot runs always close, even if a mission never reaches its last shot
	# (--quit_s=<real seconds>; default 360 s for windowed shot runs, none for plain play)
	var limit := float(Game.args.get("quit_s", "360" if (Game.args.has("shot") or Game.args.has("shots")) else "0"))
	if limit > 0.0:
		get_tree().create_timer(limit, true, false, true).timeout.connect(func():
			print("WATCHDOG: quitting after %d s" % int(limit)); get_tree().quit())
	if Game.args.has("test"): _run_test(Game.args.test)
	elif Game.args.has("shot"): _screenshot_after(int(Game.args.get("frames", "20")), Game.args.shot)

var settings_menu: SettingsMenu

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo and e.keycode == KEY_F10:
		if settings_menu == null:
			settings_menu = SettingsMenu.new(); add_child(settings_menu); settings_menu.changed.connect(apply_settings)
		else: settings_menu.visible = not settings_menu.visible
		get_viewport().set_input_as_handled()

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
	# buildings in front of what the camera looks at turn see-through (wider when zoomed out)
	OsmMap.see_through_at(rig.cam.global_position if rig.cam else rig.global_position, rig.target + Vector3(0, 2, 0), 0.0 if (campaign_screen or rig.dist > 260.0) else clampf(rig.dist * 0.2, 10.0, 40.0))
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
	var px: float = clampf(float(Game.settings.px), 1.0, 4.0)
	var s := get_viewport().get_visible_rect().size
	view.size = Vector2i(maxi(64, int(s.x / px)), maxi(64, int(s.y / px)))

func _setup_light() -> void:
	env = Environment.new()
	# the sky behind everything, so the skyline fades into it instead of ending at a hard edge
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new(); var sm := ProceduralSkyMaterial.new()
	sm.sky_top_color = Color(LIGHT.sky).darkened(0.12); sm.sky_horizon_color = Color(LIGHT.bg)
	sm.ground_bottom_color = Color(LIGHT.ground); sm.ground_horizon_color = Color(LIGHT.bg)
	sm.sun_angle_max = 20.0
	sky.sky_material = sm; env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = LIGHT.ambient
	env.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = LIGHT.exposure
	# haze: distance fades toward the horizon color; the sky takes some of it too
	env.fog_enabled = true
	env.fog_mode = Environment.FOG_MODE_DEPTH
	env.fog_light_color = Color(LIGHT.bg)
	env.fog_depth_begin = LIGHT.fog[0]; env.fog_depth_end = LIGHT.fog[1]; env.fog_depth_curve = 1.4
	env.fog_sky_affect = 0.5
	env.fog_aerial_perspective = 0.35
	# glow: only what is brighter than white (emissive alien lights, flashes, the tether) blooms
	env.glow_intensity = 0.7; env.glow_strength = 1.0; env.glow_bloom = 0.0
	env.glow_hdr_threshold = 1.0; env.glow_blend_mode = Environment.GLOW_BLEND_MODE_ADDITIVE
	for i in 7: env.set_glow_level(i, i in [1, 2, 3])
	# soft contact shading
	env.ssao_radius = 1.4; env.ssao_intensity = 1.8; env.ssao_power = 1.4; env.ssao_detail = 0.4; env.ssao_light_affect = 0.15
	# grade: a little less saturation, a little more contrast (warm light and cool sky fill do the rest)
	env.adjustment_enabled = true; env.adjustment_saturation = 1.08; env.adjustment_contrast = 1.12
	var we := WorldEnvironment.new(); we.environment = env; world.add_child(we)
	sun = DirectionalLight3D.new()
	sun.light_color = Color(LIGHT.sun); sun.light_energy = LIGHT.sun_energy
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_max_distance = 420.0
	sun.shadow_blur = 1.5
	sun.shadow_bias = 0.15; sun.shadow_normal_bias = 2.5     # the low sun stripes the ground (acne) without these
	sun.shadow_opacity = 0.88          # shadows never go pure black (sky light still reaches them)
	world.add_child(sun)
	sun.look_at_from_position(LIGHT.sun_from, Vector3.ZERO, Vector3.UP)
	apply_settings()

## the graphics settings (F10 menu): pixel size, shadows, glow, contact shading
var edges: MeshInstance3D

func apply_settings() -> void:
	var S: Dictionary = Game.settings
	if edges == null and rig and rig.cam:     # the silhouette pass: a quad that covers the screen, drawn last
		edges = MeshInstance3D.new(); var q := QuadMesh.new(); q.size = Vector2(2, 2); edges.mesh = q
		var m := ShaderMaterial.new(); m.shader = load("res://shaders/edges.gdshader"); m.render_priority = 127
		edges.material_override = m; edges.extra_cull_margin = 16384.0; edges.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		rig.cam.add_child(edges); edges.position = Vector3(0, 0, -2)
	if edges: edges.visible = bool(S.get("edges", true))
	sun.shadow_enabled = S.shadows
	env.glow_enabled = S.glow
	env.ssao_enabled = S.ssao
	_resize()

## scripted checks: give orders as a player would, then save screenshots at set times (sim seconds)
func _run_test(name: String) -> void:
	var base: String = Game.args.get("out", "test")
	var P := func(id: String) -> Platoon:
		for p in company.platoons: if p.id == id: return p
		return null
	await get_tree().process_frame
	match name:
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
			for c in 2:      # two civilians in plain clothes (the same Millennium Dawn figure)
				var civ := MdSoldier.new(); world.add_child(civ); civ.build("", true); civ.position = at + Vector3(0, 0, 5.6 + c * 1.6); figs.append(civ)
			for k in 120:
				for i in poses.size():
					var p: Array = poses[i]
					var rr = figs[i]; rr.lie = 1.0 if p[4] else 0.0
					rr.animate(1.0 / 60.0, p[1], p[2], p[3], p[4])
				for c in 2: figs[6 + c].animate(1.0 / 60.0, 1.5 * c, false, false, false)
				await get_tree().process_frame
			for v in [["side", 0.35, 0.15, 15.0], ["front", 0.6, 0.2, 6.0], ["street", PI / 2.0 + 0.6, 0.35, 12.0], ["far", 0.8, 0.9, 45.0]]:
				rig.target = at + Vector3(0, 0.9, 1.6 if v[0] == "front" else 0.0); rig.dist = v[3]; rig.dist_t = v[3]; rig.az = v[1]; rig.el = v[2]; rig.cinematic = true
				for k in 10: await get_tree().process_frame
				await _shot("%s_%s.png" % [base, v[0]])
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
	if DisplayServer.get_name() != "headless": await RenderingServer.frame_post_draw   # headless never draws: it would wait forever
	get_tree().quit()

func _spire_shots(base: String) -> void:
	await get_tree().process_frame
	var sp: Vector3 = mission.SPIRE; var home: Vector3 = company.platoon("tanks").center()
	var plan := [[6.0, sp + Vector3(0, 0, 40), 30.0, "spire_close"], [40.0, home.lerp(sp, 0.4), 110.0, "advance"], [100.0, home.lerp(sp, 0.8), 70.0, "spire_fight"],
		[150.0, home.lerp(sp, 0.6), 30.0, "street"], [200.0, sp, 160.0, "after"]]
	for p in plan:
		await _until(p[0] - 0.5)
		rig.target = _on_action(p[1]); rig.dist = p[2]; rig.dist_t = p[2]
		await _until(p[0])
		await _shot("%s_%s.png" % [base, p[3]])
	if Game.args.has("shotsonly"): get_tree().quit()

## test screenshots: look where our ground units near the planned point are (the plan was written for the old camera
## and often framed empty ground)
func _on_action(at: Vector3) -> Vector3:
	var c := Vector3.ZERO; var n := 0
	for u in company.units:
		if u.alive and u.kind != "heli" and u.position.distance_to(at) < 150.0: c += u.position; n += 1
	return Vector3(c.x / n, 0, c.z / n) if n > 0 else at

func _battery_shots(base: String) -> void:
	var plan := [[9.0, Vector3(-460, 0, 560), 150.0, "prep"], [26.0, Vector3(-470, 0, 540), 40.0, "lz"], [33.0, Vector3(-720, 0, 660), 60.0, "amphib"], [57.0, Vector3(-630, 0, 605), 45.0, "ashore"], [45.0, Vector3(-460, 0, 560), 70.0, "park"],
		[90.0, Vector3(-380, 0, 720), 90.0, "ferry"], [140.0, Vector3(-420, 0, 420), 60.0, "state_st"], [200.0, Vector3(-415, 0, 350), 35.0, "bowling"]]
	for p in plan:
		await _until(p[0] - 0.5)
		rig.target = _on_action(p[1]); rig.dist = p[2]; rig.dist_t = p[2]
		await _until(p[0])
		await _shot("%s_%s.png" % [base, p[3]])
	if Game.args.has("shotsonly"): get_tree().quit()

func _civic_shots(base: String) -> void:
	await get_tree().process_frame
	var site: Vector3 = mission.SITE
	var plan := [[30.0, site + Vector3(0, 0, 8), 55.0, "crash"], [60.0, site + Vector3(0, 0, 60), 60.0, "push"], [190.0, site + Vector3(25, 0, 25), 45.0, "medevac"]]
	for p in plan:
		await _until(p[0] - 0.5)
		rig.target = _on_action(p[1]); rig.dist = p[2]; rig.dist_t = p[2]
		await _until(p[0])
		await _shot("%s_%s.png" % [base, p[3]])
	if Game.args.has("shotsonly"): get_tree().quit()

func _mothership_shots(base: String) -> void:
	await get_tree().process_frame
	var A: Vector3 = mission.ANCHOR
	var look := func(at: Vector3, dist: float, el: float, az := PI / 2.0) -> void:
		rig.target = at; rig.dist = dist; rig.dist_t = dist; rig.el = el; rig.az = az; rig.cinematic = true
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
