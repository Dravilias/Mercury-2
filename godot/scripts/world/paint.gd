## Painted textures and flat-colored materials in the look-test style: asphalt, sidewalk, grass, dirt lots,
## concrete, house siding with windows, roof shingles. Made once and shared by every mission.
class_name Paint
extends RefCounted

static var _tex := {}
static var _mat := {}

static func srgb(hex: String) -> Color:
	return Color(hex)  # Godot colors are sRGB; the renderer converts

static func _noise_image(size: int, base: String, spread: float, count: int, dot: float, seed := 1) -> Image:
	var img := Image.create(size, size, false, Image.FORMAT_RGBA8)
	img.fill(Color(base))
	var rng := RandomNumberGenerator.new(); rng.seed = seed
	for i in count:
		var v := (rng.randf() - 0.5) * spread
		var c := Color(1, 1, 1, absf(v)) if v > 0.0 else Color(0, 0, 0, absf(v))
		var s := int(maxf(1.0, dot * (0.5 + rng.randf())))
		var x := rng.randi_range(0, size - 1); var y := rng.randi_range(0, size - 1)
		img.blend_rect(_dot(s, c), Rect2i(0, 0, s, s), Vector2i(x, y))
	return img

static var _dots := {}
static func _dot(s: int, c: Color) -> Image:
	var key := "%d_%s" % [s, c.to_html()]
	if not _dots.has(key):
		var d := Image.create(s, s, false, Image.FORMAT_RGBA8); d.fill(c); _dots[key] = d
	return _dots[key]

static func texture(name: String) -> Texture2D:
	if _tex.has(name): return _tex[name]
	var img: Image
	match name:
		"grass":
			img = _noise_image(256, "#6c7444", 0.10, 3000, 2)
			var rng := RandomNumberGenerator.new(); rng.seed = 3
			for i in 500:
				var c := Color(0.235, 0.282, 0.141, 0.22) if rng.randf() < 0.55 else Color(0.588, 0.518, 0.337, 0.22)
				var r := rng.randi_range(1, 4)
				img.blend_rect(_dot(r, c), Rect2i(0, 0, r, r), Vector2i(rng.randi_range(0, 255), rng.randi_range(0, 255)))
		"asphalt": img = _noise_image(128, "#46494d", 0.08, 900, 2)
		"sidewalk":
			img = _noise_image(64, "#98948a", 0.06, 200, 2)
			for x in [0, 16, 32, 48]:     # square slabs: seams both ways, faint (one-way seams read as stripes)
				for t in 64:
					img.set_pixel(x, t, img.get_pixel(x, t).darkened(0.1)); img.set_pixel(t, x, img.get_pixel(t, x).darkened(0.1))
		"lot": img = _noise_image(128, "#a89a7a", 0.10, 600, 3)
		"concrete":   # plazas and paved lots: darker than before (the bright grey flattened every wide shot), stained
			img = _noise_image(128, "#86857f", 0.07, 500, 2)
			var rng2 := RandomNumberGenerator.new(); rng2.seed = 11
			for i in 14:
				var r := rng2.randi_range(6, 18)
				img.blend_rect(_dot(r, Color(0.2, 0.19, 0.17, 0.045)), Rect2i(0, 0, r, r), Vector2i(rng2.randi_range(0, 127), rng2.randi_range(0, 127)))
			for x in [0, 32, 64, 96]:
				img.fill_rect(Rect2i(x, 0, 1, 128), Color(0.4, 0.4, 0.38)); img.fill_rect(Rect2i(0, x, 128, 1), Color(0.4, 0.4, 0.38))
		"gravel": img = _noise_image(64, "#77736c", 0.16, 900, 1, 5)
	img.generate_mipmaps()          # without them distant ground shimmers
	var t := ImageTexture.create_from_image(img)
	_tex[name] = t
	return t

## a matte material: color or a tiled painted texture (uv scale = tiles per meter handled by triplanar world mapping)
static func ground(name: String, meters_per_tile: float) -> StandardMaterial3D:
	var key := "g_%s_%s" % [name, meters_per_tile]
	if _mat.has(key): return _mat[key]
	var m := StandardMaterial3D.new()
	m.albedo_texture = texture(name)
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	m.uv1_triplanar = true; m.uv1_world_triplanar = true
	m.uv1_scale = Vector3.ONE / meters_per_tile
	m.roughness = 0.95
	_mat[key] = m
	return m

static func flat(hex: String, rough := 0.95) -> StandardMaterial3D:
	var key := "f_%s_%s" % [hex, rough]
	if _mat.has(key): return _mat[key]
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(hex); m.roughness = rough
	_mat[key] = m
	return m

static func flat_shaded(hex: String) -> StandardMaterial3D:
	var key := "fs_" + hex
	if _mat.has(key): return _mat[key]
	var m := flat(hex).duplicate()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_PER_PIXEL
	_mat[key] = m
	return m

## house walls: siding with three windows and a door, tiled along each wall (one tile = 10 x 5 m)
static func wall(hex: String) -> StandardMaterial3D:
	var key := "w_" + hex
	if _mat.has(key): return _mat[key]
	var img := Image.create(128, 64, false, Image.FORMAT_RGBA8)
	img.fill(Color(hex))
	for y in range(0, 64, 4): img.fill_rect(Rect2i(0, y, 128, 1), Color(Color(hex).darkened(0.07)))
	for x in [14, 50, 86]:
		img.fill_rect(Rect2i(x - 2, 16, 24, 22), Color("#e8e4d8"))
		img.fill_rect(Rect2i(x, 18, 20, 18), Color("#2c3640"))
		img.fill_rect(Rect2i(x, 18, 20, 4), Color("#4a535c"))
	img.fill_rect(Rect2i(112, 28, 12, 36), Color("#5a4634"))
	var m := StandardMaterial3D.new()
	m.albedo_texture = ImageTexture.create_from_image(img)
	m.roughness = 0.9
	_mat[key] = m
	return m

static func roof(hex: String) -> StandardMaterial3D:
	var key := "r_" + hex
	if _mat.has(key): return _mat[key]
	var img := _noise_image(64, hex, 0.08, 120, 2, hex.hash())
	for y in range(0, 64, 6): img.fill_rect(Rect2i(0, y, 64, 1), Color(hex).darkened(0.16))
	var m := StandardMaterial3D.new()
	m.albedo_texture = ImageTexture.create_from_image(img)
	m.roughness = 0.9
	_mat[key] = m
	return m
