## Navigation grid in meters: land/water, blocked cells with their height (buildings, cars, pods), line of sight,
## breadth-first flow fields that units walk down. World axes: +X east, +Z south (toward the sea), +Y up.
class_name NavGrid
extends RefCounted

var x0: float
var z0: float
var cs: float
var w: int
var h: int
var n: int
var land: PackedByteArray
var block: PackedByteArray
var wide_block: PackedByteArray   # vehicles: blocked if the cell or a neighbor is blocked (keeps them clear of obstacles)
var hgt: PackedFloat32Array

const NB8 := [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1), Vector2i(1, 1), Vector2i(1, -1), Vector2i(-1, 1), Vector2i(-1, -1)]

func _init(bx0: float, bz0: float, bx1: float, bz1: float, cell := 2.0) -> void:
	x0 = bx0; z0 = bz0; cs = cell
	w = int(round((bx1 - bx0) / cell)); h = int(round((bz1 - bz0) / cell)); n = w * h
	land = PackedByteArray(); land.resize(n)
	block = PackedByteArray(); block.resize(n)
	hgt = PackedFloat32Array(); hgt.resize(n)

func gi(x: float, z: float) -> int:
	var i := int(floor((x - x0) / cs)); var j := int(floor((z - z0) / cs))
	if i < 0 or j < 0 or i >= w or j >= h: return -1
	return j * w + i

func cell_pos(k: int) -> Vector2:
	return Vector2(x0 + (k % w + 0.5) * cs, z0 + (k / w + 0.5) * cs)

func walkable(x: float, z: float) -> bool:
	var k := gi(x, z)
	return k >= 0 and land[k] == 1 and block[k] == 0

func drivable(x: float, z: float) -> bool:
	var k := gi(x, z)
	if k < 0 or land[k] == 0: return false
	return (wide_block[k] == 0) if wide_block.size() == n else (block[k] == 0)

func is_land(x: float, z: float) -> bool:
	var k := gi(x, z)
	return k >= 0 and land[k] == 1

func roof_at(x: float, z: float) -> float:
	var k := gi(x, z)
	return 0.0 if k < 0 else hgt[k]

## calls f(k) for every cell whose center lies inside the rectangle
func each_cell(ax: float, az: float, bx: float, bz: float, f: Callable) -> void:
	var zz := minf(az, bz) + 1.0
	while zz < maxf(az, bz):
		var xx := minf(ax, bx) + 1.0
		while xx < maxf(ax, bx):
			var k := gi(xx, zz)
			if k >= 0: f.call(k)
			xx += cs
		zz += cs

func solid(ax: float, az: float, bx: float, bz: float, height: float) -> void:
	each_cell(ax, az, bx, bz, func(k): block[k] = 1; hgt[k] = maxf(hgt[k], height))

func clear(ax: float, az: float, bx: float, bz: float) -> void:
	each_cell(ax, az, bx, bz, func(k): block[k] = 0; hgt[k] = 0.0)

func los(ax: float, az: float, bx: float, bz: float) -> bool:
	var d := Vector2(bx - ax, bz - az).length()
	var steps := int(ceil(d / 1.5))
	for s in range(1, steps):
		var t := float(s) / steps
		var k := gi(ax + (bx - ax) * t, az + (bz - az) * t)
		if k >= 0 and block[k] == 1: return false
	return true

## a straight run with no obstacle; wide: room for a vehicle all the way
func clear_path(ax: float, az: float, bx: float, bz: float, wide: bool) -> bool:
	if not wide: return los(ax, az, bx, bz)
	var d := Vector2(bx - ax, bz - az).length()
	var steps := int(ceil(d / 1.5))
	for s in range(1, steps + 1):
		var t := float(s) / steps
		if not drivable(ax + (bx - ax) * t, az + (bz - az) * t): return false
	return true

## the nearest cell (within r cells) that the field reaches, for a unit that ended up off it; INF when none
func back_on(field: PackedInt32Array, x: float, z: float, r := 5) -> Vector2:
	var k := gi(x, z)
	if k < 0: return Vector2(INF, INF)
	var ci := k % w; var cj := k / w
	var best := 1 << 30; var bk := -1
	for dj in range(-r, r + 1):
		for di in range(-r, r + 1):
			var ii := ci + di; var jj := cj + dj
			if ii < 0 or jj < 0 or ii >= w or jj >= h: continue
			var f := field[jj * w + ii]
			if f < 0: continue
			var score := f + (absi(di) + absi(dj)) * 3
			if score < best: best = score; bk = jj * w + ii
	return Vector2(INF, INF) if bk < 0 else cell_pos(bk)

func free_spot(x: float, z: float) -> Vector2:
	if walkable(x, z): return Vector2(x, z)
	var r := 2.0
	while r < 60.0:
		var a := 0.0
		while a < TAU:
			var p := Vector2(x + cos(a) * r, z + sin(a) * r)
			if walkable(p.x, p.y): return p
			a += 0.4
		r += 2.0
	return Vector2(x, z)

func build_wide() -> void:
	wide_block = PackedByteArray(); wide_block.resize(n)
	for j in h:
		for i in w:
			var b := 0
			for dj in range(-1, 2):
				for di in range(-1, 2):
					var ii := i + di; var jj := j + dj
					if ii < 0 or jj < 0 or ii >= w or jj >= h: b = 1; continue
					var k := jj * w + ii
					if block[k] == 1 or land[k] == 0: b = 1
			wide_block[j * w + i] = b

## distance in cells from every reachable cell to the cells where seed(k) is true; -1 = unreachable
func flow(seed: Callable, wide := false) -> PackedInt32Array:
	var bl := wide_block if (wide and wide_block.size() == n) else block
	var f := PackedInt32Array(); f.resize(n); f.fill(-1)
	var q := PackedInt32Array(); q.resize(n)
	var head := 0; var tail := 0
	for k in n:
		if land[k] == 1 and bl[k] == 0 and seed.call(k):
			f[k] = 0; q[tail] = k; tail += 1
	var nb := [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1]
	while head < tail:
		var k: int = q[head]; head += 1
		var d := f[k] + 1; var i := k % w
		for m in 8:
			var kk: int = k + nb[m]
			if kk < 0 or kk >= n or absi(kk % w - i) > 1: continue
			if f[kk] != -1 or land[kk] == 0 or bl[kk] == 1: continue
			if m >= 4 and (bl[k + nb[1 if (m & 1) else 0]] == 1 or bl[k + (w if m < 6 else -w)] == 1): continue # no corner cutting
			f[kk] = d; q[tail] = kk; tail += 1
	return f

## next cell toward the seed (or away from it) as world coordinates; Vector2(INF, INF) when there is none
func step(field: PackedInt32Array, x: float, z: float, away := false) -> Vector2:
	var k := gi(x, z)
	if k < 0 or (not away and field[k] <= 0): return Vector2(INF, INF)
	var ci := k % w; var cj := k / w
	var best := field[k]; var bi := -1; var bj := -1
	for o in NB8:
		var ii: int = ci + o.x; var jj: int = cj + o.y
		if ii < 0 or jj < 0 or ii >= w or jj >= h: continue
		var dd := field[jj * w + ii]
		if (dd > best) if away else (dd >= 0 and dd < best):
			best = dd; bi = ii; bj = jj
	if bi < 0: return Vector2(INF, INF)
	return Vector2(x0 + (bi + 0.5) * cs, z0 + (bj + 0.5) * cs)
