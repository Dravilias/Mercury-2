## RTS camera: orbits a target point on the ground. WASD/arrows pan relative to the view, Q/E or middle-drag rotate,
## mouse wheel zooms. Same convention as the browser version: offset = (cos az cos el, sin el, sin az cos el) * dist.
class_name CameraRig
extends Node3D

var cam: Camera3D
var target := Vector3.ZERO
var az := PI - 0.55
var el := 0.95
var dist := 120.0
var dist_t := 120.0
var shake := 0.0
var follow: Node3D = null          # when set, the camera follows this node (direct control)
var pan_enabled := true
var lift := 0.0                     # extra elevation needed to see over the buildings around the target
var free_spot: Callable             # (x, z) -> the nearest open spot (Vector2)
var height_at: Callable              # (x, z) -> the height of whatever stands there (roofs), for not clipping into buildings

const MIN_DIST := 18.0
const MAX_DIST := 600.0

func _ready() -> void:
	cam = Camera3D.new(); cam.fov = 32.0; cam.near = 1.0; cam.far = 6000.0
	add_child(cam)

func forward_dir() -> Vector3: return Vector3(-cos(az), 0, -sin(az))
func right_dir() -> Vector3: var f := forward_dir(); return Vector3(-f.z, 0, f.x)

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseButton and e.pressed:
		if e.button_index == MOUSE_BUTTON_WHEEL_UP: dist_t = clampf(dist_t * 0.89, MIN_DIST, MAX_DIST)
		elif e.button_index == MOUSE_BUTTON_WHEEL_DOWN: dist_t = clampf(dist_t * 1.12, MIN_DIST, MAX_DIST)
	elif e is InputEventMouseMotion and Input.is_mouse_button_pressed(MOUSE_BUTTON_MIDDLE):
		az += e.relative.x * 0.006; el = clampf(el - e.relative.y * 0.004, 0.35, 1.45)

func _process(dt: float) -> void:
	if pan_enabled and follow == null:
		var v := Vector3.ZERO
		if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP): v += forward_dir()
		if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN): v -= forward_dir()
		if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): v += right_dir()
		if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): v -= right_dir()
		if v != Vector3.ZERO: target += v.normalized() * dist * 1.1 * dt
	if pan_enabled:
		if Input.is_key_pressed(KEY_Q): az -= 1.6 * dt
		if Input.is_key_pressed(KEY_E): az += 1.6 * dt
	if follow:
		target = target.lerp(follow.global_position * Vector3(1, 0.7, 1), minf(1.0, dt * 5.0))
	dist += (dist_t - dist) * minf(1.0, dt * 4.0)
	shake = maxf(0.0, shake - dt * 2.0)
	# zoomed in, the camera comes down toward street level and the horizon (the sky, the mothership, smoke over the
	# other districts) comes into view; zoomed out it looks down on the battle like a map
	var k := clampf((dist - 22.0) / 130.0, 0.0, 1.0)
	var s := k * k * (3.0 - 2.0 * k)
	var e := lerpf(minf(0.2, el), el, s)
	var jitter := Vector3(randf() - 0.5, randf() - 0.5, randf() - 0.5) * shake * 1.2 if shake > 0.0 else Vector3.ZERO
	# close in, the point we look at must be in the street, not inside a building: slide it to the nearest open spot
	if height_at.is_valid() and free_spot.is_valid() and dist_t < 110.0 and float(height_at.call(target.x, target.z)) > 3.0:
		var q: Vector2 = free_spot.call(target.x, target.z)
		target = target.lerp(Vector3(q.x, target.y, q.y), minf(1.0, dt * 6.0))
	# between tall buildings the camera rises (looks down into the street) rather than going through a wall
	var need := e
	if height_at.is_valid():
		while need < 1.45 and not _clear(need): need += 0.06
	lift = lerpf(lift, need - e, minf(1.0, dt * 5.0)) if need - e < lift else need - e   # rise at once, settle slowly
	var e2 := minf(e + lift, 1.45)
	var off := Vector3(cos(az) * cos(e2), sin(e2), sin(az) * cos(e2)) * dist
	var pos := target + off
	if height_at.is_valid() and not _clear(e2):     # even straight down is blocked (an overhang): come in closer
		for i in range(1, 13):
			var p := target.lerp(target + off, i / 12.0)
			var h := float(height_at.call(p.x, p.z))
			if h > 4.0 and p.y < h + 2.0:
				pos = target.lerp(target + off, maxf(i - 1, 1) / 12.0); break
	cam.global_position = pos + jitter
	# close in and low, look up a little toward the horizon; not when the camera had to rise out of a canyon
	var look_up := (1.0 - s) * dist * 0.18 * clampf(1.0 - lift / 0.3, 0.0, 1.0)
	cam.look_at(target + Vector3(0, look_up, 0), Vector3.UP)

## is the line from the target to the camera at elevation e clear of buildings?
func _clear(e: float) -> bool:
	var off := Vector3(cos(az) * cos(e), sin(e), sin(az) * cos(e)) * dist
	for i in range(1, 13):
		var p := target + off * (i / 12.0)
		var h := float(height_at.call(p.x, p.z))
		if h > 4.0 and p.y < h + 2.0: return false      # buildings only: cars and rubble don't count
	return true

## the point on the ground (y = 0) under a position on the low-resolution render
func ground_point(view_pos: Vector2) -> Vector3:
	var o := cam.project_ray_origin(view_pos); var d := cam.project_ray_normal(view_pos)
	if absf(d.y) < 1e-5: return target
	return o + d * (-o.y / d.y)
