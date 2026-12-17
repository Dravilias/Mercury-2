## Command HUD: one card per platoon along the bottom (click to select, shift adds), what is selected top left,
## radio-style messages top center, the objective under the selection, support calls bottom right, and the controls
## top right (shown when they change, fading after a few seconds; F1 pins them).
## Every text sits on a dark plate so it reads over a white sky or bright concrete.
class_name Hud
extends CanvasLayer

var company: Company
var rig: CameraRig
var cards: Array[Button] = []
var card_name: Array[Label] = []
var card_state: Array[Label] = []
var info: Label
var msg: Label
var msg_t := 0.0
var hints: Label
var hints_t := 6.0
var hints_pinned := false
var refresh_t := 0.0

const BG := Color(0.05, 0.06, 0.05, 0.86)
const FG := Color("#eef0e6")
const DIM := Color("#a9ad9f")
const SEL := Color("#7fe07f")
const AMBER := Color("#ffc84a")
const RED := Color("#ff6a50")
const HINT_W := 330.0          # the controls box on the right; the radio banner keeps clear of it

func setup(c: Company, r: CameraRig) -> void:
	company = c; rig = r
	var bar := HBoxContainer.new(); bar.add_theme_constant_override("separation", 6)
	bar.anchor_left = 0.5; bar.anchor_right = 0.5; bar.anchor_top = 1.0; bar.anchor_bottom = 1.0
	bar.grow_horizontal = Control.GROW_DIRECTION_BOTH; bar.grow_vertical = Control.GROW_DIRECTION_BEGIN
	bar.offset_top = -10.0; bar.offset_bottom = -10.0
	add_child(bar)
	for i in company.platoons.size():
		var b := Button.new(); b.custom_minimum_size = Vector2(128, 54); b.focus_mode = Control.FOCUS_NONE
		_style(b)
		var p := company.platoons[i]
		b.pressed.connect(func(): company.select_platoon(p, Input.is_key_pressed(KEY_SHIFT)))
		# inside: the hotkey on a dark badge, the platoon's name, its state below
		var row := HBoxContainer.new(); row.set_anchors_preset(Control.PRESET_FULL_RECT); row.offset_left = 6; row.offset_top = 5
		row.add_theme_constant_override("separation", 6); row.mouse_filter = Control.MOUSE_FILTER_IGNORE; b.add_child(row)
		var badge := Label.new(); badge.text = str(i + 1); badge.add_theme_font_size_override("font_size", 13)
		var bs := StyleBoxFlat.new(); bs.bg_color = Color(0, 0, 0, 0.75); bs.set_content_margin_all(3); bs.content_margin_left = 6; bs.content_margin_right = 6
		badge.add_theme_stylebox_override("normal", bs); badge.add_theme_color_override("font_color", AMBER)
		badge.size_flags_vertical = Control.SIZE_SHRINK_BEGIN; badge.mouse_filter = Control.MOUSE_FILTER_IGNORE; row.add_child(badge)
		var col := VBoxContainer.new(); col.add_theme_constant_override("separation", -2); col.mouse_filter = Control.MOUSE_FILTER_IGNORE; row.add_child(col)
		var nl := Label.new(); nl.add_theme_font_size_override("font_size", 15); nl.mouse_filter = Control.MOUSE_FILTER_IGNORE; col.add_child(nl)
		var sl := Label.new(); sl.add_theme_font_size_override("font_size", 13); sl.mouse_filter = Control.MOUSE_FILTER_IGNORE; col.add_child(sl)
		bar.add_child(b); cards.append(b); card_name.append(nl); card_state.append(sl)
	info = _label(Vector2(12, 10), 15); info.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	# radio banner: centered, never under the controls box (both sides keep its width free), wraps instead of running off
	msg = _label(Vector2.ZERO, 16); msg.anchor_left = 0.0; msg.anchor_right = 1.0
	msg.offset_left = HINT_W + 24.0; msg.offset_right = -(HINT_W + 24.0); msg.offset_top = 10.0
	msg.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; msg.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	hints = _label(Vector2.ZERO, 13); hints.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	hints.offset_left = -HINT_W - 12.0; hints.offset_right = -12.0; hints.offset_top = 10.0; hints.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_backing(hints, 0.9, 12); _backing(msg, 0.8, 10)
	msg.visible = false
	company.selection_changed.connect(_refresh)
	company.message.connect(say)
	_refresh()

func _style(b: Button) -> void:
	for st in ["normal", "hover", "pressed"]:
		var sb := StyleBoxFlat.new(); sb.bg_color = BG if st == "normal" else BG.lightened(0.12)
		sb.border_color = Color(1, 1, 1, 0.15); sb.set_border_width_all(1); sb.set_content_margin_all(6)
		b.add_theme_stylebox_override(st, sb)

func _label(pos: Vector2, size: int) -> Label:
	var l := Label.new(); l.position = pos; l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", FG)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.8)); l.add_theme_constant_override("shadow_offset_x", 1); l.add_theme_constant_override("shadow_offset_y", 1)
	add_child(l); return l

## a dark plate under a label, so it reads over a white sky or bright ground; it fades with its text
func _backing(l: Control, alpha := 0.8, pad := 8) -> void:
	var sb := StyleBoxFlat.new(); sb.bg_color = Color(0.04, 0.05, 0.04, alpha)
	sb.content_margin_left = pad; sb.content_margin_right = pad; sb.content_margin_top = pad * 0.5; sb.content_margin_bottom = pad * 0.5
	l.add_theme_stylebox_override("normal", sb)

var objective_l: Label
var support_l: RichTextLabel
var support_panel: PanelContainer

func set_objective(text: String) -> void:
	if objective_l == null:
		objective_l = _label(Vector2(12, 96), 16); _backing(objective_l, 0.8, 10)
		objective_l.add_theme_color_override("font_color", Color("#ffe08a"))
		objective_l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; objective_l.custom_minimum_size = Vector2(430, 0); objective_l.size = Vector2(430, 0)
		objective_l.max_lines_visible = 3
	objective_l.text = text

## support calls, each line colored by state: READY green, cooling down amber, LOCKED red
func set_support(text: String) -> void:
	if support_l == null:
		support_panel = PanelContainer.new()
		var sb := StyleBoxFlat.new(); sb.bg_color = Color(0.04, 0.05, 0.04, 0.86); sb.set_content_margin_all(8); sb.border_color = Color(1, 1, 1, 0.12); sb.set_border_width_all(1)
		support_panel.add_theme_stylebox_override("panel", sb)
		support_panel.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
		support_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN; support_panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
		support_panel.offset_right = -12.0; support_panel.offset_bottom = -78.0      # clear of the card bar
		add_child(support_panel)
		support_l = RichTextLabel.new(); support_l.bbcode_enabled = true; support_l.fit_content = true; support_l.scroll_active = false
		support_l.custom_minimum_size = Vector2(250, 0); support_l.add_theme_font_size_override("normal_font_size", 14)
		support_l.add_theme_color_override("default_color", FG)
		support_panel.add_child(support_l)
	var out := PackedStringArray()
	for line in text.split("\n"):
		var c := FG
		if line.contains("READY"): c = SEL
		elif line.contains("LOCKED"): c = RED
		elif line.ends_with(" s"): c = AMBER
		var parts := line.split(": ", true, 1)
		if parts.size() == 2: out.append("[right]%s: [color=#%s]%s[/color][/right]" % [parts[0], c.to_html(false), parts[1]])
		else: out.append("[right][color=#%s]%s[/color][/right]" % [DIM.to_html(false), line])
	support_l.text = "\n".join(out)

func say(text: String) -> void:
	msg.text = text; msg_t = 4.5; msg.modulate.a = 1.0; msg.visible = true

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo and e.keycode == KEY_F1:
		hints_pinned = not hints_pinned; hints_t = 6.0
		get_viewport().set_input_as_handled()

func _process(dt: float) -> void:
	msg_t -= dt; msg.modulate.a = clampf(msg_t / 0.4, 0.0, 1.0)      # holds, then fades in its last 0.4 s
	msg.visible = msg_t > 0.0
	hints_t -= dt
	hints.modulate.a = 1.0 if hints_pinned else clampf(hints_t / 0.6, 0.0, 1.0)
	refresh_t -= dt
	if refresh_t <= 0.0: refresh_t = 0.25; _refresh()

func _set_hints(t: String) -> void:
	if hints.text != t: hints.text = t + "\nF1: keep this shown"; hints_t = 6.0

func _refresh() -> void:
	for i in cards.size():
		var p := company.platoons[i]; var alive := p.alive_units()
		var nsel := 0
		for u in alive: if company.selected.has(u): nsel += 1
		var det := 0
		for u in alive: if u.detached: det += 1
		var hurt := 0
		for u in alive: if u.down: hurt += 1
		card_name[i].text = p.def.card
		var sb: StyleBoxFlat = cards[i].get_theme_stylebox("normal")
		if p.status != "landed":
			card_state[i].text = {"inbound": "inbound", "lost": "LOST", "destroyed": "no units left"}.get(p.status, "in reserve")
			var c: Color = {"inbound": AMBER, "lost": RED, "destroyed": RED}.get(p.status, DIM.darkened(0.25))
			card_state[i].add_theme_color_override("font_color", c)
			card_name[i].add_theme_color_override("font_color", FG if p.status == "inbound" else DIM)
			sb.border_color = Color(1, 1, 1, 0.1)
			continue
		var tags := ("  HOLD" if p.hold else "") + ("  %d out" % det if det else "") + ("  %d down" % hurt if hurt else "")
		card_state[i].text = "%d/%d %s%s" % [alive.size(), p.def.count, p.def.men, tags]
		card_state[i].add_theme_color_override("font_color", AMBER if hurt else DIM)
		var col := SEL if nsel == alive.size() and nsel > 0 else (SEL.lerp(FG, 0.5) if nsel > 0 else FG)
		card_name[i].add_theme_color_override("font_color", col)
		sb.border_color = SEL if nsel > 0 else Color(1, 1, 1, 0.15)
	var s := company.selected
	if company.controlled:
		var u := company.controlled
		info.text = "DIRECT CONTROL\n%s — %s\nHP %d%%" % [u.callsign, u.def.name, int(100.0 * u.hp / u.max_hp)]
		_set_hints(_control_hints(u.kind) + "\nT  back to command")
	elif s.is_empty():
		info.text = ""
		_set_hints("click / drag: select   1-9: platoons\nright click: move   right drag: move + face\nWASD pan   Q/E rotate   wheel zoom")
	else:
		if s.size() == 1:
			var u := s[0]
			var state := "WOUNDED, %d s" % int(u.bleed) if u.down else "HP %d%%   kills %d" % [int(100.0 * u.hp / u.max_hp), u.kills]
			info.text = "%s\n%s — %s%s\n%s" % [u.callsign, u.def.name, u.platoon.def.name, "  (alone)" if u.detached else "", state]
		else:
			var names := {}
			for u in s: names[u.platoon.def.name] = true
			info.text = "%d units\n%s" % [s.size(), ", ".join(PackedStringArray(names.keys()))]
		_set_hints("right click: move   right drag: move + face\nG regroup   H hold   T take control\nSpace: look   Esc: clear")

func _control_hints(kind: String) -> String:
	match kind:
		"vehicle": return "W/S drive   A/D steer\nmouse: turret"
		"heli": return "WASD fly   R/F climb\nmouse: nose"
		_: return "WASD move\nmouse: face"
