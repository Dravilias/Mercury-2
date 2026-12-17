## Prints a model's skeleton: bone, parent, rest position in model space (headless).
extends SceneTree
func _init() -> void:
	var n: Node3D = load("res://assets/models/md_marine_2.glb").instantiate()
	var sk: Skeleton3D = n.find_children("*", "Skeleton3D", true, false)[0]
	print("skeleton path ", n.get_path_to(sk), " xform ", Models.local_xform(n, sk).basis.get_euler(), " scale ", Models.local_xform(n, sk).basis.get_scale())
	for b in sk.get_bone_count():
		var g := sk.get_bone_global_rest(b)
		print("%2d %-18s parent %2d  pos %s" % [b, sk.get_bone_name(b), sk.get_bone_parent(b), (Models.local_xform(n, sk) * g.origin).snapped(Vector3(0.01, 0.01, 0.01))])
	for mi in Models.meshes_of(n): print("mesh ", mi.name, " aabb ", (Models.local_xform(n, mi) * mi.get_aabb()))
	n.free(); quit()
