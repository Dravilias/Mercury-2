## Graphics settings (F10): pixel size, shadows, glow, contact shading. Changes apply at once and are saved.
class_name SettingsMenu
extends CanvasLayer

signal changed

func _init() -> void:
	layer = 20

func _ready() -> void:
	var panel := PanelContainer.new()
	var sb := StyleBoxFlat.new(); sb.bg_color = Color(0.05, 0.06, 0.05, 0.94); sb.set_content_margin_all(18)
	sb.border_color = Color("#ffd27a"); sb.set_border_width_all(1)
	panel.add_theme_stylebox_override("panel", sb)
	panel.set_anchors_preset(Control.PRESET_CENTER); panel.custom_minimum_size = Vector2(380, 0)
	panel.offset_left = -190; panel.offset_top = -130
	add_child(panel)
	var col := VBoxContainer.new(); col.add_theme_constant_override("separation", 10); panel.add_child(col)
	col.add_child(_label("GRAPHICS", 18, Color("#ffd27a")))
	var px_row := HBoxContainer.new(); col.add_child(px_row)
	var px_l := _label("", 15); px_l.custom_minimum_size = Vector2(150, 0); px_row.add_child(px_l)
	var slider := HSlider.new(); slider.min_value = 1.0; slider.max_value = 4.0; slider.step = 0.25
	slider.value = float(Game.settings.px); slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL; slider.focus_mode = Control.FOCUS_NONE
	px_row.add_child(slider)
	var show_px := func(v: float) -> void: px_l.text = "Pixel size  %.2f%s" % [v, "  (off)" if v <= 1.0 else ""]
	show_px.call(slider.value)
	slider.value_changed.connect(func(v: float):
		Game.settings.px = v; show_px.call(v); _commit())
	for item in [["shadows", "Shadows"], ["glow", "Glow on lights and fire"], ["ssao", "Soft contact shading"], ["edges", "Outline edges"]]:
		var cb := CheckBox.new(); cb.text = item[1]; cb.button_pressed = bool(Game.settings[item[0]]); cb.focus_mode = Control.FOCUS_NONE
		cb.add_theme_font_size_override("font_size", 15)
		var key: String = item[0]
		cb.toggled.connect(func(on: bool): Game.settings[key] = on; _commit())
		col.add_child(cb)
	var close := Button.new(); close.text = "Close (F10)"; close.focus_mode = Control.FOCUS_NONE
	close.pressed.connect(func(): visible = false)
	col.add_child(close)

func _commit() -> void:
	Game.save_settings()
	changed.emit()

func _label(t: String, size: int, col := Color("#d8dccb")) -> Label:
	var l := Label.new(); l.text = t; l.add_theme_font_size_override("font_size", size); l.add_theme_color_override("font_color", col)
	return l
