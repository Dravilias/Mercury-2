## The model library: game-ready .glb files (real-world size, facing +X, standing on y = 0) imported by Godot.
## Material fixes the art direction needs are applied once per model, the first time it is loaded.
class_name Models
extends RefCounted

const DIR := "res://assets/models/"
static var _scenes := {}
static var _burnt := {}
const GLOW := Color(1.0, 0.07, 0.025)

static func scene(name: String) -> PackedScene:
	if not _scenes.has(name):
		var ps: PackedScene = load(DIR + name + ".glb")
		assert(ps != null, "missing model " + name)
		_scenes[name] = ps
		_fix_materials(name, ps.instantiate())
	return _scenes[name]

static func instance(name: String) -> Node3D:
	return scene(name).instantiate()

## every MeshInstance3D below node
static func meshes_of(node: Node) -> Array[MeshInstance3D]:
	var out: Array[MeshInstance3D] = []
	var stack: Array[Node] = [node]
	while stack:
		var n: Node = stack.pop_back()
		if n is MeshInstance3D: out.append(n)
		stack.append_array(n.get_children())
	return out

## transform of a node relative to an ancestor, without the nodes being in the scene tree
static func local_xform(ancestor: Node3D, node: Node3D) -> Transform3D:
	var xf := Transform3D.IDENTITY
	var n: Node = node
	while n and n != ancestor:
		if n is Node3D: xf = (n as Node3D).transform * xf
		n = n.get_parent()
	return xf

## alien glow parts shine red without lighting; strong metal is toned down (reads grey under the low sun);
## see-through body parts would flicker, so they are made solid (glass stays clear)
static func _fix_materials(name: String, probe: Node) -> void:
	var alien := name.begins_with("alien")
	for mi in meshes_of(probe):
		for s in mi.mesh.get_surface_count():
			var m := mi.mesh.surface_get_material(s) as StandardMaterial3D
			if m == null: continue
			if alien and m.resource_name.to_lower().contains("glow"):
				m.albedo_color = Color.BLACK; m.emission_enabled = true; m.emission = GLOW; m.emission_energy_multiplier = 4.0
			elif m.metallic > 0.5 and not alien:
				m.metallic = 0.4
			if name.begins_with("civ_") and name != "civ_ferry":   # city cars: muted, dusty paint, so the military vehicles stand out
				var c := m.albedo_color
				var grey := c.r * 0.3 + c.g * 0.59 + c.b * 0.11
				m.albedo_color = Color(lerpf(c.r, grey, 0.45), lerpf(c.g, grey, 0.45), lerpf(c.b, grey, 0.45), c.a).darkened(0.1)
				m.roughness = maxf(m.roughness, 0.7)
			if m.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED and not m.resource_name.to_lower().contains("glass"):
				m.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED
	probe.free()

static func burnt(m: Material) -> Material:
	if not _burnt.has(m):
		var d := m.duplicate() as StandardMaterial3D
		if d: d.albedo_color = d.albedo_color * Color(0.22, 0.22, 0.22, 1.0)
		_burnt[m] = d if d else m
	return _burnt[m]
