## The company: spawns the platoons, keeps the selection, turns clicks into orders, runs every unit each frame.
## Orders: a whole platoon moves in formation; units picked out of a platoon are detached and go alone until
## regrouped (G). Several platoons ordered at once spread out side by side. T takes direct control of one unit.
class_name Company
extends Node3D

signal selection_changed
signal message(text: String)

var grid: NavGrid
var platoons: Array[Platoon] = []
var units: Array[Unit] = []
var selected: Array[Unit] = []
var controlled: Unit = null
var markers: Array = []          # [MeshInstance3D, time left]
var combat: Combat

signal platoon_arrived(p: Platoon)

## every platoon of the company exists from the start (its card, its key); its units appear when it arrives
var allied := false             # Bravo Company: run by the computer, not selectable

func setup(g: NavGrid, defs: Array = Defs.PLATOONS) -> void:
	grid = g
	for d in defs:
		var p := Platoon.new(d); p.status = "reserve"; platoons.append(p)

## the whole company on the map at its start positions (tests, skirmish)
func spawn(map_id: String, g: NavGrid) -> void:
	setup(g)
	var starts: Dictionary = Defs.STARTS[map_id]
	for p in platoons:
		var s: Array = starts[p.id]
		deploy(p, Vector3(s[0], 0, s[1]), s[2])

func platoon(id: String) -> Platoon:
	for p in platoons: if p.id == id: return p
	return null

## the platoon's units appear in formation around center (alt: helicopters arriving in the air)
var strength := {}               # platoon id -> how many it has left (the campaign roster); missing = full

func deploy(p: Platoon, center: Vector3, face: float, alt := 0.0) -> void:
	var d := p.def
	var n: int = mini(int(d.count), int(strength.get(p.id, d.count)))
	if n <= 0: p.status = "destroyed"; return
	p.pos = center; p.face = face; p.status = "landed"
	var wide: bool = Defs.UNITS[d.unit].kind == "vehicle"
	var taken := []
	for i in n:
		var u := Unit.new()
		var at := Platoon.slot_world(d.formation, center, face, i, d.count, grid, wide, taken, 1.0)
		add_child(u)
		u.setup(d.unit, grid, at, face)
		u.rig()
		u.platoon = p; u.slot = i
		u.callsign = d.names[i] if d.has("names") else "%s %d" % [Defs.UNITS[d.unit].name, i + 1]
		if d.get("medic", false) and i == n - 1: u.make_medic()
		if i == 0 and u.soldier and not u.def.get("civ", false): u.soldier.make_leader()
		if alt > 0.0: u.alt = alt; u.position.y = alt
		u.combat = combat
		p.units.append(u); units.append(u)
	platoon_arrived.emit(p)

# ---------- selection
func select(list: Array[Unit], add := false) -> void:
	if not add:
		for u in selected: u.set_selected(false)
		selected.clear()
	for u in list:
		if u.alive and not selected.has(u): selected.append(u); u.set_selected(true)
	selection_changed.emit()

func select_platoon(p: Platoon, add := false) -> void:
	select(p.alive_units(), add)

func clear_selection() -> void:
	var none: Array[Unit] = []
	select(none)

## platoons wholly selected, and the leftover single units grouped by platoon
func _split_selection() -> Dictionary:
	var whole: Array[Platoon] = []; var parts := {}
	for p in platoons:
		var alive := p.alive_units(); if alive.is_empty(): continue
		var picked: Array[Unit] = []
		for u in alive: if selected.has(u): picked.append(u)
		if picked.is_empty(): continue
		if picked.size() == alive.size(): whole.append(p)
		else: parts[p] = picked
	return {"whole": whole, "parts": parts}

# ---------- orders
## move the selection to a point; facing: from the group's center toward the point (or given)
func order_move(target: Vector3, face = null) -> void:
	if selected.is_empty(): return
	var split := _split_selection()
	var groups: Array = []   # [platoon, units, detached]
	for p in split.whole: groups.append([p, p.alive_units(), false])
	for p in split.parts: groups.append([p, split.parts[p], true])
	var c := Vector3.ZERO; for u in selected: c += u.position
	c /= selected.size()
	var f: float = face if face != null else atan2(-(target.z - c.z), target.x - c.x)
	var d := Platoon.dirs(f)
	var taken := []
	# several groups: side by side across the line of advance, infantry and armor mixed in the order picked
	for gi in groups.size():
		var g: Array = groups[gi]; var p: Platoon = g[0]; var list: Array[Unit] = g[1]; var det: bool = g[2]
		var spacing := 34.0 if p.def.formation != "blob" else 18.0
		var center := target + d[1] * (gi - (groups.size() - 1) / 2.0) * spacing
		var wide: bool = list[0].kind == "vehicle"
		var fld := PackedInt32Array()
		if list[0].kind != "heli":
			var cx := center.x; var cz := center.z
			var near := func(k: int) -> bool:
				var q := grid.cell_pos(k)
				return absf(q.x - cx) < 12.0 and absf(q.y - cz) < 12.0
			fld = grid.flow(near, wide)
		if not det:
			p.pos = center; p.face = f; p.field = fld
			for u in list: u.detached = false
		var n := list.size()
		for i in n:
			var u := list[i]
			var slot_i: int = u.slot if not det else i
			var slot_n: int = p.def.count if not det else n
			var goal := Platoon.slot_world(p.def.formation, center, f, slot_i, slot_n, grid, wide, taken, u.radius * 0.9)
			if det: u.detached = true
			u.order(goal, f, fld)
		_marker(center)
	var first: Platoon = groups[0][0]
	message.emit("%s: moving" % (first.def.name if groups.size() == 1 else "%d groups" % groups.size()))

## detached units of the selected platoons go back to their formation slots
func regroup() -> void:
	var done := {}
	for u in selected:
		var p: Platoon = u.platoon
		if done.has(p): continue
		done[p] = true
		var wide: bool = u.kind == "vehicle"
		var taken := []
		for m in p.alive_units(): if not m.detached: taken.append([m.goal, m.radius * 0.9])
		for m in p.alive_units():
			if m.detached:
				m.detached = false
				m.order(Platoon.slot_world(p.def.formation, p.pos, p.face, m.slot, p.def.count, grid, wide, taken, m.radius * 0.9), p.face, p.field)
	if done.size(): message.emit("Regrouping on the platoon")

func toggle_hold() -> void:
	var ps := {}
	for u in selected: ps[u.platoon] = true
	for p in ps:
		p.hold = not p.hold
		message.emit("%s: %s" % [p.def.name, "holding position" if p.hold else "free to engage"])

## take direct control of the selected unit (or give it back)
func toggle_control() -> void:
	if controlled:
		controlled.controlled = false
		controlled.order(controlled.position if controlled.detached else controlled.goal, controlled.yaw, controlled.field)
		var u := controlled; controlled = null
		var one: Array[Unit] = [u]
		message.emit("Back to command view"); select(one); return
	if selected.is_empty(): return
	var u: Unit = selected[0]
	controlled = u; u.controlled = true; u.detached = true
	message.emit("Direct control: %s (T to return)" % u.callsign)

# ---------- per frame
func tick(dt: float, input: Dictionary) -> void:
	for u in units:
		u.tick(dt, input if u == controlled else {})
	_separate()
	_medics(dt)
	var lost := false
	for u in selected.duplicate():
		if not u.alive: selected.erase(u); lost = true
	if lost: selection_changed.emit()
	if controlled and not controlled.alive:
		controlled.controlled = false; controlled = null; message.emit("Direct control lost")
	for i in range(markers.size() - 1, -1, -1):
		markers[i][1] -= dt
		var m: MeshInstance3D = markers[i][0]
		m.transparency = 1.0 - clampf(markers[i][1] / 1.5, 0.0, 1.0)
		if markers[i][1] <= 0.0: m.queue_free(); markers.remove_at(i)

## ground vehicles and soldiers do not drive through each other
func _separate() -> void:
	for i in units.size():
		var a := units[i]
		if not a.alive or a.kind == "heli": continue
		for j in range(i + 1, units.size()):
			var b := units[j]
			if not b.alive or b.down or a.down or b.kind == "heli" or (a.kind == "soldier") != (b.kind == "soldier"): continue
			var d := Vector2(b.position.x - a.position.x, b.position.z - a.position.z)
			var min_d := (a.radius + b.radius) * 0.9
			var L := d.length()
			if L < min_d and L > 0.001:
				var push := d / L * (min_d - L) * 0.5
				if grid.walkable(a.position.x - push.x, a.position.z - push.y): a.position.x -= push.x; a.position.z -= push.y
				if grid.walkable(b.position.x + push.x, b.position.z + push.y): b.position.x += push.x; b.position.z += push.y

func _marker(p: Vector3) -> void:
	var mi := MeshInstance3D.new(); var t := TorusMesh.new(); t.inner_radius = 3.0; t.outer_radius = 3.5; t.rings = 32; t.ring_segments = 3
	mi.mesh = t; mi.scale = Vector3(1, 0.03, 1)
	var m := StandardMaterial3D.new(); m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; m.albedo_color = Color("#ffd27a"); m.no_depth_test = true
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mi.material_override = m; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi); mi.global_position = Vector3(p.x, 0.2, p.z)
	markers.append([mi, 1.5])

## the unit under a point on the screen (within a few pixels), using the camera that renders the world
func unit_at_screen(cam: Camera3D, view_pos: Vector2, max_px: float) -> Unit:
	var best: Unit = null; var bd := max_px
	for u in units:
		if not u.alive or cam.is_position_behind(u.global_position): continue
		var sp := cam.unproject_position(u.global_position + Vector3(0, 1.0 if u.kind == "soldier" else 1.5, 0))
		var d := sp.distance_to(view_pos)
		if d < bd: bd = d; best = u
	return best

func units_in_screen_rect(cam: Camera3D, r: Rect2) -> Array[Unit]:
	var out: Array[Unit] = []
	for u in units:
		if u.alive and not cam.is_position_behind(u.global_position) and r.has_point(cam.unproject_position(u.global_position)): out.append(u)
	return out

# ---------- the wounded
## every wounded Marine gets one helper: the squad's medic if he is up and free, otherwise the nearest free buddy.
## The helper runs over, works on him for a few seconds, and he is back up; then the helper returns to his post.
func _medics(dt: float) -> void:
	for p in platoons:
		if p.def.unit != "marine": continue
		for w in p.units:
			if not (w.alive and w.down): continue
			var h := w.helped_by
			if h == null or not h.alive or h.down or h.reviving != w:
				h = _helper_for(p, w)
				w.helped_by = h
				if h == null: continue
				h.reviving = w; h.revive_t = 0.0
				h.go_to(w.position + (h.position - w.position).normalized() * 0.9, h._yaw_to(w.position), true)
				if h.medic: message.emit("%s: on my way to %s." % [h.callsign, w.callsign])
			if Vector2(h.position.x - w.position.x, h.position.z - w.position.z).length() < 1.8:
				h.revive_t += dt
				if h.revive_t >= float(Defs.WOUNDS.revive_time):
					h.reviving = null; h.revive_t = 0.0
					w.revive()
					h.go_to(h.goal, h.goal_face, false)

func _helper_for(p: Platoon, w: Unit) -> Unit:
	var free := func(u: Unit) -> bool:
		return u != w and u.alive and not u.down and not u.controlled and u.reviving == null and u.position.distance_to(w.position) < 60.0
	for u in p.units: if u.medic and free.call(u): return u
	var best: Unit = null; var bd := INF
	for u in p.units:
		if free.call(u):
			var d := u.position.distance_to(w.position)
			if d < bd: bd = d; best = u
	return best
