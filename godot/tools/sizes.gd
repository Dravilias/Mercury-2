## Prints the size of models (headless): godot --headless --path godot --script res://tools/sizes.gd
extends SceneTree

func _init() -> void:
	for name in ["alien2_trooper", "alien2_walker", "alien2_spire", "alien2_drone", "m1a2", "uh60m", "ah64d"]:
		var n: Node3D = load("res://assets/models/%s.glb" % name).instantiate()
		var bb := AABB(); var first := true
		for mi in Models.meshes_of(n):
			var b := Models.local_xform(n, mi) * mi.mesh.get_aabb()
			bb = b if first else bb.merge(b); first = false
		var names := []
		for c in n.find_children("*", "Node3D", true, false): if not (c is MeshInstance3D): names.append(String(c.name))
		print("%s size %s  nodes %s" % [name, bb.size.snapped(Vector3(0.1, 0.1, 0.1)), str(names.slice(0, 12))])
		n.free()
	quit()
