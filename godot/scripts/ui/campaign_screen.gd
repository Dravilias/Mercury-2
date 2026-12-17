## The campaign map between missions: the city's districts (held, open to attack, enemy, not built yet), the
## company's strength and veterancy, what happened so far. Pick an open district, read the brief, launch.
class_name CampaignScreen
extends CanvasLayer

signal launch(district_id: String)
signal new_campaign

var c: Campaign
var map_area: Control
var brief: Label
var go: Button
var picked := ""

const BG := Color(0.05, 0.06, 0.05, 0.88)
const FG := Color("#d8dccb")
const HELD := Color("#7fe07f")
const OPEN := Color("#ffd27a")
const ENEMY := Color("#e0503a")
const NONE := Color("#6c6c66")
const LABEL := Color("#9ca3af")

const BLUR := """shader_type canvas_item;
uniform sampler2D screen : hint_screen_texture, filter_linear_mipmap;
void fragment() { COLOR = vec4(textureLod(screen, SCREEN_UV, 4.0).rgb * 0.38 + vec3(0.02, 0.03, 0.03), 1.0); }"""

func setup(campaign: Campaign) -> void:
	c = campaign
	# behind everything: the city, blurred and darkened, so it sets the mood without showing through the gaps
	var back := ColorRect.new(); back.set_anchors_preset(Control.PRESET_FULL_RECT); back.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sm := ShaderMaterial.new(); var sh := Shader.new(); sh.code = BLUR; sm.shader = sh; back.material = sm
	add_child(back)
	var left := PanelContainer.new(); left.add_theme_stylebox_override("panel", _box())
	left.position = Vector2(20, 20); left.custom_minimum_size = Vector2(360, 0)
	add_child(left)
	var col := VBoxContainer.new(); col.add_theme_constant_override("separation", 6); left.add_child(col)
	col.add_child(_label("MERCURY 2", 30, OPEN))
	col.add_child(_label("Day %d of the counteroffensive" % c.day, 16, LABEL))
	if c.held.has("mothership"):
		var v := _label("VICTORY. The mothership is down and the city is ours.", 15, HELD); v.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		col.add_child(v)
	col.add_child(_label(" ", 8))
	col.add_child(_label("THE COMPANY", 15, OPEN))
	for d in Defs.PLATOONS:
		var r: Dictionary = c.roster[d.id]
		var stars := "*".repeat(c.vet(d.id))
		var row := HBoxContainer.new(); col.add_child(row)
		var nl := _label(d.name, 15, LABEL); nl.size_flags_horizontal = Control.SIZE_EXPAND_FILL; row.add_child(nl)
		row.add_child(_label("%d/%d %s" % [int(r.alive), int(d.count), stars], 15, Color.WHITE if int(r.alive) > 0 else ENEMY))
	col.add_child(_label(" ", 8))
	col.add_child(_label("SO FAR", 15, OPEN))
	var recent: Array = c.history.slice(maxi(0, c.history.size() - 6))
	if recent.is_empty(): col.add_child(_label("Nothing yet. The city is theirs.", 14, LABEL))
	for h in recent:
		var hl := _label("Day %d: %s" % [int(h[0]), h[1]], 14, LABEL); hl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; col.add_child(hl)
	col.add_child(_label(" ", 8))
	var nb := Button.new(); nb.text = "New campaign"; nb.focus_mode = Control.FOCUS_NONE; _style(nb)
	nb.pressed.connect(func(): new_campaign.emit())
	col.add_child(nb)

	map_area = Control.new(); map_area.set_anchors_preset(Control.PRESET_FULL_RECT)
	map_area.offset_left = 400; map_area.offset_top = 20; map_area.offset_right = -20; map_area.offset_bottom = -170
	map_area.draw.connect(_draw_map); map_area.gui_input.connect(_map_input)
	add_child(map_area)

	var bottom := PanelContainer.new(); bottom.add_theme_stylebox_override("panel", _box())
	bottom.set_anchors_preset(Control.PRESET_BOTTOM_WIDE); bottom.offset_left = 400; bottom.offset_right = -20; bottom.offset_top = -150; bottom.offset_bottom = -20
	add_child(bottom)
	# the briefing and the button that launches it, together
	var row := VBoxContainer.new(); row.add_theme_constant_override("separation", 8); bottom.add_child(row)
	brief = _label("Pick a district on the map.", 15); brief.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	brief.size_flags_horizontal = Control.SIZE_EXPAND_FILL; brief.size_flags_vertical = Control.SIZE_EXPAND_FILL; row.add_child(brief)
	go = Button.new(); go.text = "Launch the operation"; go.disabled = true; go.custom_minimum_size = Vector2(220, 40); go.focus_mode = Control.FOCUS_NONE; _style(go)
	go.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	go.pressed.connect(func(): if picked != "": launch.emit(picked))
	row.add_child(go)
	var open := c.available()
	for id in open:
		if Campaign.district(id).mission != "": _pick(id); break

func _status(id: String) -> String:
	if c.held.has(id): return "held"
	if Campaign.district(id).mission == "": return "none"
	if c.available().has(id): return "open"
	return "enemy"

func _pt(d: Dictionary) -> Vector2:
	var s := map_area.size
	return Vector2(40 + float(d.x) * (s.x - 80), 30 + float(d.y) * (s.y - 60))

func _draw_map() -> void:
	var s := map_area.size
	map_area.draw_rect(Rect2(Vector2.ZERO, s), Color(0.1, 0.12, 0.11, 0.92))
	map_area.draw_rect(Rect2(0, s.y * 0.9, s.x, s.y * 0.1), Color("#23404a"))        # the harbor
	var font := ThemeDB.fallback_font
	for d in Campaign.DISTRICTS:
		for n in d.next: map_area.draw_line(_pt(d), _pt(Campaign.district(n)), Color(1, 1, 1, 0.22), 2.0)
	for d in Campaign.DISTRICTS:
		var st := _status(d.id)
		var col: Color = {"held": HELD, "open": OPEN, "enemy": ENEMY, "none": NONE}[st]
		var p := _pt(d)
		if d.id == picked:      # the selected district: a white ring around it
			map_area.draw_arc(p, 22.0, 0.0, TAU, 32, Color.WHITE, 3.0)
		match st:              # each state its own shape: held a disc, open a ring, enemy a diamond, not built a square
			"held": map_area.draw_circle(p, 12.0, col)
			"open":
				map_area.draw_circle(p, 13.0, Color(0, 0, 0, 0.6)); map_area.draw_arc(p, 12.0, 0.0, TAU, 32, col, 4.0)
				map_area.draw_circle(p, 5.0, col)
			"enemy": map_area.draw_colored_polygon(PackedVector2Array([p + Vector2(0, -13), p + Vector2(13, 0), p + Vector2(0, 13), p + Vector2(-13, 0)]), col)
			_: map_area.draw_rect(Rect2(p - Vector2(7, 7), Vector2(14, 14)), col)
	# names last, on dark plates above their nodes, so no line runs through them
	for d in Campaign.DISTRICTS:
		var st := _status(d.id)
		var p := _pt(d)
		var label: String = d.name + ("" if d.mission != "" else "  (not built yet)")
		var w := font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
		var at := Vector2(clampf(p.x - w / 2.0, 6.0, s.x - w - 6.0), p.y - 26.0)
		if at.y < 18.0: at.y = p.y + 38.0
		map_area.draw_rect(Rect2(at + Vector2(-6, -16), Vector2(w + 12, 22)), Color(0.03, 0.04, 0.04, 0.85))
		var tc: Color = Color("#f2f2ea") if st in ["open", "held"] else Color("#c9c9c0")
		if d.id == picked: tc = Color.WHITE
		map_area.draw_string_outline(font, at, label, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 3, Color(0, 0, 0, 0.9))
		map_area.draw_string(font, at, label, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, tc)
	# legend
	var lx := 14.0; var ly := s.y * 0.9 - 14.0
	for item in [["held", HELD], ["open to attack", OPEN], ["enemy", ENEMY]]:
		map_area.draw_circle(Vector2(lx + 6, ly - 5), 5.0, item[1])
		map_area.draw_string(font, Vector2(lx + 16, ly), item[0], HORIZONTAL_ALIGNMENT_LEFT, -1, 14, LABEL)
		lx += 24.0 + font.get_string_size(item[0], HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x

func _map_input(e: InputEvent) -> void:
	if e is InputEventMouseButton and e.pressed and e.button_index == MOUSE_BUTTON_LEFT:
		for d in Campaign.DISTRICTS:
			if _pt(d).distance_to(e.position) < 22.0: _pick(d.id); return

func _pick(id: String) -> void:
	var d := Campaign.district(id)
	var st := _status(id)
	picked = id if st == "open" else ""
	var state: String = {"held": "Held by us.", "open": "Open to attack.", "enemy": "Enemy territory: take a neighboring district first.", "none": "This mission is not built yet."}[st]
	brief.text = "%s — %s\n%s" % [d.name, state, d.brief]
	go.disabled = picked == ""
	map_area.queue_redraw()

func _label(t: String, size: int, col := FG) -> Label:
	var l := Label.new(); l.text = t; l.add_theme_font_size_override("font_size", size); l.add_theme_color_override("font_color", col)
	return l

func _box() -> StyleBoxFlat:
	var sb := StyleBoxFlat.new(); sb.bg_color = BG; sb.set_content_margin_all(14); sb.border_color = Color(1, 1, 1, 0.12); sb.set_border_width_all(1)
	return sb

func _style(b: Button) -> void:
	for st in ["normal", "hover", "pressed", "disabled"]:
		var sb := StyleBoxFlat.new(); sb.bg_color = Color(0.1, 0.11, 0.09) if st != "hover" else Color(0.18, 0.19, 0.15)
		sb.border_color = OPEN if st != "disabled" else NONE; sb.set_border_width_all(1); sb.set_content_margin_all(8)
		b.add_theme_stylebox_override(st, sb)
	b.add_theme_color_override("font_color", FG); b.add_theme_font_size_override("font_size", 15)

## the end-of-mission report, over the battlefield
static func debrief(parent: Node, won: bool, district_name: String, lines: Array, on_continue: Callable) -> void:
	var layer := CanvasLayer.new(); layer.layer = 5; parent.add_child(layer)
	var panel := PanelContainer.new()
	var sb := StyleBoxFlat.new(); sb.bg_color = BG; sb.set_content_margin_all(18); sb.border_color = HELD if won else ENEMY; sb.set_border_width_all(2)
	panel.add_theme_stylebox_override("panel", sb)
	panel.set_anchors_preset(Control.PRESET_CENTER); panel.custom_minimum_size = Vector2(560, 0)
	panel.offset_left = -280; panel.offset_top = -180
	layer.add_child(panel)
	var col := VBoxContainer.new(); col.add_theme_constant_override("separation", 6); panel.add_child(col)
	var t := Label.new(); t.text = ("MISSION COMPLETE: " if won else "MISSION FAILED: ") + district_name
	t.add_theme_font_size_override("font_size", 22); t.add_theme_color_override("font_color", HELD if won else ENEMY); col.add_child(t)
	for line in lines:
		var l := Label.new(); l.text = line; l.add_theme_font_size_override("font_size", 14); l.add_theme_color_override("font_color", FG)
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; col.add_child(l)
	var b := Button.new(); b.text = "Continue"; b.focus_mode = Control.FOCUS_NONE; b.custom_minimum_size = Vector2(140, 40)
	b.pressed.connect(on_continue); col.add_child(b)
