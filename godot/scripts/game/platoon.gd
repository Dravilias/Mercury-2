## A platoon: the unit of command. It holds a formation around its ordered point, facing the ordered way;
## its members share one flow field to get there. Members sent alone (detached) go their own way until regrouped.
class_name Platoon
extends RefCounted

var def: Dictionary
var id: String
var units: Array[Unit] = []
var pos := Vector3.ZERO         # formation center
var face := 0.0                 # formation facing
var field := PackedInt32Array()
var status := ""                # reserve (not here yet), inbound (on its way), landed
var hold := false               # hold position: do not move on their own (used by the combat AI)
var kills := 0
var vet := 0

func _init(d: Dictionary) -> void:
	def = d; id = d.id

func alive_units() -> Array[Unit]:
	var out: Array[Unit] = []
	for u in units: if u.alive: out.append(u)
	return out

func center() -> Vector3:
	var a := alive_units(); if a.is_empty(): return pos
	var c := Vector3.ZERO
	for u in a: c += u.position
	return c / a.size()

## formation offsets: (right, forward) in meters for member i of n
static func slot_offset(formation: String, i: int, n: int) -> Vector2:
	var m := (n - 1) / 2.0
	match formation:
		"wedge": return Vector2((i - m) * 11.0, -absf(i - m) * 6.0)
		"line": return Vector2((i - m) * 26.0, 0.0)
		_: # blob: a loose spiral, the squad leader in front
			if i == 0: return Vector2(0, 2.0)
			var r := 1.6 + sqrt(float(i)) * 1.6; var a := i * 2.4
			return Vector2(cos(a) * r, sin(a) * r - 1.0)

static func dirs(f: float) -> Array[Vector3]:
	return [Vector3(cos(f), 0, -sin(f)), Vector3(sin(f), 0, cos(f))] # forward, right

## world position of a formation slot, moved to the nearest walkable/drivable spot
## taken: spots already given out in this order (with their radius), so two units never get the same place
static func slot_world(formation: String, center_p: Vector3, f: float, i: int, n: int, grid: NavGrid, wide: bool, taken: Array = [], room := 0.0) -> Vector3:
	var o := slot_offset(formation, i, n); var d := dirs(f)
	var p := center_p + d[1] * o.x + d[0] * o.y
	var q := free_spot(grid, p, wide, taken, room)
	taken.append([q, room])
	return q

static func free_spot(grid: NavGrid, p: Vector3, wide: bool, taken: Array = [], room := 0.0) -> Vector3:
	# vehicles need room for the whole hull, not just the center
	var ok := func(x: float, z: float) -> bool:
		for t in taken:
			if Vector2(x - t[0].x, z - t[0].z).length() < room + t[1]: return false
		if not wide: return grid.walkable(x, z)
		return grid.drivable(x, z) and grid.drivable(x + 3.0, z) and grid.drivable(x - 3.0, z) and grid.drivable(x, z + 3.0) and grid.drivable(x, z - 3.0)
	if ok.call(p.x, p.z): return p
	var r := 2.0
	while r < 40.0:
		var a := 0.0
		while a < TAU:
			var q := Vector3(p.x + cos(a) * r, 0, p.z + sin(a) * r)
			if ok.call(q.x, q.z): return q
			a += 0.5
		r += 2.0
	return p
