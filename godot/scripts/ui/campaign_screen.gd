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

func setup(campaign: Campaign) -> void:
	c = campaign
	var left := PanelContainer.new(); left.add_theme_stylebox_override("panel", _box())
	left.position = Vector2(20, 20); left.custom_minimum_size = Vector2(360, 0)
	add_child(left)
	var col := VBoxContainer.new(); col.add_theme_constant_override("separation", 6); left.add_child(col)
	col.add_child(_label("MERCURY 2", 26, OPEN))
	col.add_child(_label("Day %d of the counteroffensive" % c.day, 15))
	if c.held.has("mothership"):
		var v := _label("VICTORY. The mothership is down and the city is ours.", 15, HELD); v.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		col.add_child(v)
	col.add_child(_label(" ", 8))
	col.add_child(_label("THE COMPANY", 14, OPEN))
	for d in Defs.PLATOONS:
		var r: Dictionary = c.roster[d.id]
		var stars := "*".repeat(c.vet(d.id))
		col.add_child(_label("%-20s %d/%d %s" % [d.name, int(r.alive), int(d.count), stars], 13, FG if int(r.alive) > 0 else ENEMY))
	col.add_child(_label(" ", 8))
	col.add_child(_label("SO FAR", 14, OPEN))
	var recent: Array = c.history.slice(maxi(0, c.history.size() - 6))
	if recent.is_empty(): col.add_child(_label("Nothing yet. The city is theirs.", 13))
	for h in recent: col.add_child(_label("Day %d: %s" % [int(h[0]), h[1]], 13))
	col.add_child(_label(" ", 8))
	var nb := Button.new(); nb.text = "New campaign"; nb.focus_mode = Control.FOCUS_NONE; _style(nb)
	nb.pressed.connect(func(): new_campaign.emit())
	col.add_child(nb)

	map_area = Control.new(); map_area.set_anchors_preset(Control.PRESET_FULL_RECT)
	map_area.offset_left = 400; map_area.offset_top = 20; map_area.offset_right = -20; map_area.offset_bottom = -150
	map_area.draw.connect(_draw_map); map_area.gui_input.connect(_map_input)
	add_child(map_area)

	var bottom := PanelContainer.new(); bottom.add_theme_stylebox_override("panel", _box())
	bottom.set_anchors_preset(Control.PRESET_BOTTOM_WIDE); bottom.offset_left = 400; bottom.offset_right = -20; bottom.offset_top = -130; bottom.offset_bottom = -20
	add_child(bottom)
	var row := HBoxContainer.new(); row.add_theme_constant_override("separation", 16); bottom.add_child(row)
	brief = _label("Pick a district on the map.", 14); brief.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	brief.size_flags_horizontal = Control.SIZE_EXPAND_FILL; row.add_child(brief)
	go = Button.new(); go.text = "Launch"; go.disabled = true; go.custom_minimum_size = Vector2(140, 44); go.focus_mode = Control.FOCUS_NONE; _style(go)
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
	map_area.draw_rect(Rect2(Vector2.ZERO, s), Color(0.12, 0.13, 0.1, 0.85))
	map_area.draw_rect(Rect2(0, s.y * 0.9, s.x, s.y * 0.1), Color("#2c4a52"))        # the harbor
	var font := ThemeDB.fallback_font
	map_area.draw_string(font, Vector2(16, s.y - 12), "THE FLEET", HORIZONTAL_ALIGNMENT_LEFT, -1, 13, Color("#9ec2cc"))
	for d in Campaign.DISTRICTS:
		for n in d.next: map_area.draw_line(_pt(d), _pt(Campaign.district(n)), Color(1, 1, 1, 0.18), 2.0)
	for d in Campaign.DISTRICTS:
		var st := _status(d.id)
		var col: Color = {"held": HELD, "open": OPEN, "enemy": ENEMY, "none": NONE}[st]
		var p := _pt(d)
		map_area.draw_circle(p, 16.0 if d.id == picked else 12.0, col)
		map_area.draw_circle(p, 6.0, Color(0, 0, 0, 0.5))
		var label: String = d.name + ("" if d.mission != "" else "  (not built yet)")
		var w := font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, 15).x
		var at := p + Vector2(20, 5) if p.x + 20.0 + w < map_area.size.x - 8.0 else p + Vector2(-20.0 - w, 5)
		map_area.draw_string(font, at, label, HORIZONTAL_ALIGNMENT_LEFT, -1, 15, col)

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
