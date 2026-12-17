## The player's hands in command view: picks units with the mouse and keys, gives orders, and reads the keyboard
## while a unit is under direct control.
##   Left click: one unit. Double click: its whole platoon. Left drag: box. Shift adds. 1-8: platoons (twice: look at it).
##   Right click: move there. Right drag: move there and face the way you dragged.
##   G regroup, H hold position, T take/return direct control, Space look at the selection, Esc clear.
class_name Commander
extends Control

var company: Company
var rig: CameraRig
var view: SubViewport
var mission: Mission

var drag_from := Vector2.INF
var dragging := false
var rdrag_from := Vector2.INF
var mouse := Vector2.ZERO
var last_click_t := -10.0
var last_click_platoon = null
var last_key := -1
var last_key_t := -10.0

func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

## window position -> position on the low-resolution render
func to_view(p: Vector2) -> Vector2:
	return p * Vector2(view.size) / get_viewport_rect().size

func _now() -> float: return Time.get_ticks_msec() / 1000.0

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseMotion:
		mouse = e.position
		if drag_from != Vector2.INF and e.position.distance_to(drag_from) > 6.0: dragging = true
		if drag_from != Vector2.INF or rdrag_from != Vector2.INF: queue_redraw()
	if e is InputEventKey and e.pressed and not e.echo:
		_key(e)
		return
	if company.controlled or not (e is InputEventMouseButton): return
	var shift: bool = e.shift_pressed
	if e.button_index == MOUSE_BUTTON_LEFT:
		if e.pressed:
			drag_from = e.position; dragging = false
		elif drag_from != Vector2.INF:
			if dragging:
				var r := Rect2(to_view(drag_from), Vector2.ZERO).expand(to_view(e.position))
				company.select(company.units_in_screen_rect(rig.cam, r), shift)
			else:
				_click(e.position, shift)
			drag_from = Vector2.INF; dragging = false; queue_redraw()
	elif e.button_index == MOUSE_BUTTON_RIGHT:
		if e.pressed:
			rdrag_from = e.position
		elif rdrag_from != Vector2.INF:
			var target := rig.ground_point(to_view(rdrag_from))
			if e.position.distance_to(rdrag_from) > 14.0:
				var to := rig.ground_point(to_view(e.position))
				company.order_move(target, atan2(-(to.z - target.z), to.x - target.x))
			else:
				company.order_move(target)
			rdrag_from = Vector2.INF; queue_redraw()

func _click(p: Vector2, shift: bool) -> void:
	var u := company.unit_at_screen(rig.cam, to_view(p), 10.0)
	if u == null:
		if not shift: company.clear_selection()
		return
	var t := _now()
	if t - last_click_t < 0.35 and last_click_platoon == u.platoon:
		company.select_platoon(u.platoon, shift)
	else:
		var one: Array[Unit] = [u]
		if shift and company.selected.has(u):
			u.set_selected(false); company.selected.erase(u); company.selection_changed.emit()
		else:
			company.select(one, shift)
	last_click_t = t; last_click_platoon = u.platoon

func _key(e: InputEventKey) -> void:
	var k := e.keycode
	if k == KEY_T:
		company.toggle_control()
		rig.follow = company.controlled
		return
	if company.controlled: return
	if k >= KEY_1 and k <= KEY_9:
		var i := k - KEY_1
		if i >= company.platoons.size(): return
		var p: Platoon = company.platoons[i]
		var t := _now()
		if last_key == i and t - last_key_t < 0.4: rig.target = p.center() * Vector3(1, 0, 1)
		else: company.select_platoon(p, e.shift_pressed)
		last_key = i; last_key_t = t
	elif k == KEY_G: company.regroup()
	elif k == KEY_H: company.toggle_hold()
	elif k == KEY_ESCAPE: company.clear_selection()
	elif k == KEY_TAB and mission: mission.jump_hot()
	elif k == KEY_C and mission: mission.call_naval(rig.ground_point(to_view(mouse)))
	elif k == KEY_X and mission: mission.call_air(rig.ground_point(to_view(mouse)))
	elif k == KEY_SPACE and not company.selected.is_empty():
		var c := Vector3.ZERO
		for u in company.selected: c += u.position
		rig.target = c / company.selected.size() * Vector3(1, 0, 1)

## keyboard and mouse for the unit under direct control (relative to the camera)
func control_input() -> Dictionary:
	var u := company.controlled
	if u == null: return {}
	var f := rig.forward_dir(); var r := rig.right_dir()
	var v := Vector3.ZERO
	if Input.is_key_pressed(KEY_W): v += f
	if Input.is_key_pressed(KEY_S): v -= f
	if Input.is_key_pressed(KEY_D): v += r
	if Input.is_key_pressed(KEY_A): v -= r
	var aim := rig.ground_point(to_view(mouse))
	var inp := {"move": Vector2(v.x, v.z).normalized() if v != Vector3.ZERO else Vector2.ZERO, "aim": aim}
	inp.throttle = (1.0 if Input.is_key_pressed(KEY_W) else 0.0) - (1.0 if Input.is_key_pressed(KEY_S) else 0.0)
	inp.steer = (1.0 if Input.is_key_pressed(KEY_A) else 0.0) - (1.0 if Input.is_key_pressed(KEY_D) else 0.0)
	inp.fire = Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT)
	inp.fire2 = Input.is_mouse_button_pressed(MOUSE_BUTTON_RIGHT)
	inp.climb = (1.0 if Input.is_key_pressed(KEY_R) else 0.0) - (1.0 if Input.is_key_pressed(KEY_F) else 0.0)
	return inp

func _draw() -> void:
	if dragging and drag_from != Vector2.INF:
		var r := Rect2(drag_from, Vector2.ZERO).expand(mouse)
		draw_rect(r, Color(0.5, 0.9, 0.5, 0.12), true)
		draw_rect(r, Color(0.5, 0.9, 0.5, 0.9), false, 1.0)
	if rdrag_from != Vector2.INF and mouse.distance_to(rdrag_from) > 14.0:
		var c := Color("#ffd27a")
		draw_line(rdrag_from, mouse, c, 2.0)
		var d := (mouse - rdrag_from).normalized()
		draw_line(mouse, mouse - d.rotated(0.5) * 12.0, c, 2.0)
		draw_line(mouse, mouse - d.rotated(-0.5) * 12.0, c, 2.0)
