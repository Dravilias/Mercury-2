## Command HUD: one card per platoon along the bottom (click to select, shift adds), what is selected top left,
## radio-style messages, and the controls.
class_name Hud
extends CanvasLayer

var company: Company
var rig: CameraRig
var cards: Array[Button] = []
var info: Label
var msg: Label
var msg_t := 0.0
var hints: Label
var refresh_t := 0.0

const BG := Color(0.06, 0.07, 0.06, 0.78)
const FG := Color("#d8dccb")
const SEL := Color("#7fe07f")

func setup(c: Company, r: CameraRig) -> void:
	company = c; rig = r
	var bar := HBoxContainer.new(); bar.add_theme_constant_override("separation", 6)
	bar.anchor_left = 0.5; bar.anchor_right = 0.5; bar.anchor_top = 1.0; bar.anchor_bottom = 1.0
	bar.grow_horizontal = Control.GROW_DIRECTION_BOTH; bar.grow_vertical = Control.GROW_DIRECTION_BEGIN
	bar.offset_top = -10.0; bar.offset_bottom = -10.0
	add_child(bar)
	for i in company.platoons.size():
		var b := Button.new(); b.custom_minimum_size = Vector2(126, 52); b.focus_mode = Control.FOCUS_NONE
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		_style(b)
		var p := company.platoons[i]
		b.pressed.connect(func(): company.select_platoon(p, Input.is_key_pressed(KEY_SHIFT)))
		bar.add_child(b); cards.append(b)
	info = _label(Vector2(12, 10), 15); info.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	msg = _label(Vector2(12, 0), 16); msg.set_anchors_preset(Control.PRESET_CENTER_TOP)
	msg.offset_left = -300.0; msg.offset_right = 300.0; msg.offset_top = 12.0; msg.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hints = _label(Vector2.ZERO, 12); hints.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	hints.offset_left = -360.0; hints.offset_right = -12.0; hints.offset_top = 10.0; hints.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	hints.modulate = Color(1, 1, 1, 0.85)
	_backing(hints); _backing(msg)
	msg.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	company.selection_changed.connect(_refresh)
	company.message.connect(say)
	_refresh()

func _style(b: Button) -> void:
	for st in ["normal", "hover", "pressed"]:
		var sb := StyleBoxFlat.new(); sb.bg_color = BG if st == "normal" else BG.lightened(0.12)
		sb.border_color = Color(1, 1, 1, 0.15); sb.set_border_width_all(1); sb.set_content_margin_all(6)
		b.add_theme_stylebox_override(st, sb)
	b.add_theme_font_size_override("font_size", 13)
	b.add_theme_color_override("font_color", FG); b.add_theme_color_override("font_hover_color", FG)

func _label(pos: Vector2, size: int) -> Label:
	var l := Label.new(); l.position = pos; l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", FG)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.8)); l.add_theme_constant_override("shadow_offset_x", 1); l.add_theme_constant_override("shadow_offset_y", 1)
	add_child(l); return l

## a dark backing under a label, so it reads over bright ground
func _backing(l: Label) -> void:
	var sb := StyleBoxFlat.new(); sb.bg_color = Color(0.05, 0.06, 0.05, 0.62)
	sb.content_margin_left = 8; sb.content_margin_right = 8; sb.content_margin_top = 3; sb.content_margin_bottom = 3
	l.add_theme_stylebox_override("normal", sb)

var objective_l: Label
var support_l: Label

func set_objective(text: String) -> void:
	if objective_l == null:
		objective_l = _label(Vector2(12, 96), 15); _backing(objective_l)
		objective_l.add_theme_color_override("font_color", Color("#ffe08a"))
	objective_l.text = text

func set_support(text: String) -> void:
	if support_l == null:
		support_l = _label(Vector2.ZERO, 13); support_l.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
		support_l.offset_left = -220.0; support_l.offset_right = -12.0; support_l.offset_top = -120.0; support_l.offset_bottom = -72.0
		support_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; _backing(support_l)
	support_l.text = text

func say(text: String) -> void:
	msg.text = text; msg_t = 3.5; msg.modulate.a = 1.0

func _process(dt: float) -> void:
	msg_t -= dt; msg.modulate.a = clampf(msg_t, 0.0, 1.0)
	refresh_t -= dt
	if refresh_t <= 0.0: refresh_t = 0.25; _refresh()

func _refresh() -> void:
	for i in cards.size():
		var p := company.platoons[i]; var alive := p.alive_units()
		var nsel := 0
		for u in alive: if company.selected.has(u): nsel += 1
		var det := 0
		for u in alive: if u.detached: det += 1
		var hurt := 0
		for u in alive: if u.down: hurt += 1
		if p.status != "landed":
			cards[i].text = "[%d] %s\n%s" % [i + 1, p.def.card, {"inbound": "inbound", "lost": "LOST", "destroyed": "no units left"}.get(p.status, "in reserve")]
			cards[i].add_theme_color_override("font_color", FG.darkened(0.45)); cards[i].add_theme_color_override("font_hover_color", FG.darkened(0.45))
			continue
		var tags := ("  HOLD" if p.hold else "") + ("  %d out" % det if det else "") + ("  %d down" % hurt if hurt else "")
		# key in brackets, then the platoon; below: how many are still alive, of what
		cards[i].text = "[%d] %s\n%d/%d %s%s" % [i + 1, p.def.card, alive.size(), p.def.count, p.def.men, tags]
		var col := SEL if nsel == alive.size() and nsel > 0 else (SEL.lerp(FG, 0.5) if nsel > 0 else FG)
		cards[i].add_theme_color_override("font_color", col); cards[i].add_theme_color_override("font_hover_color", col)
		var sb: StyleBoxFlat = cards[i].get_theme_stylebox("normal")
		sb.border_color = SEL if nsel > 0 else Color(1, 1, 1, 0.15)
	var s := company.selected
	if company.controlled:
		var u := company.controlled
		info.text = "DIRECT CONTROL\n%s — %s\nHP %d%%" % [u.callsign, u.def.name, int(100.0 * u.hp / u.max_hp)]
		hints.text = _control_hints(u.kind) + "\nT  back to command"
	elif s.is_empty():
		info.text = ""
		hints.text = "click / drag: select   1-9: platoons\nright click: move   right drag: move + face\nWASD pan   Q/E rotate   wheel zoom"
	else:
		if s.size() == 1:
			var u := s[0]
			var state := "WOUNDED, %d s" % int(u.bleed) if u.down else "HP %d%%   kills %d" % [int(100.0 * u.hp / u.max_hp), u.kills]
			info.text = "%s\n%s — %s%s\n%s" % [u.callsign, u.def.name, u.platoon.def.name, "  (alone)" if u.detached else "", state]
		else:
			var names := {}
			for u in s: names[u.platoon.def.name] = true
			info.text = "%d units\n%s" % [s.size(), ", ".join(PackedStringArray(names.keys()))]
		hints.text = "right click: move   right drag: move + face\nG regroup   H hold   T take control\nSpace: look   Esc: clear"

func _control_hints(kind: String) -> String:
	match kind:
		"vehicle": return "W/S drive   A/D steer\nmouse: turret"
		"heli": return "WASD fly   R/F climb\nmouse: nose"
		_: return "WASD move\nmouse: face"
