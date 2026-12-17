# Prints size, triangle count and animations for every .glb in models/.
# Run: blender -b --factory-startup -P tools/inspect_models.py -- <models_dir>
import bpy, sys, os, json
from mathutils import Vector

d = sys.argv[sys.argv.index("--") + 1]
report = {}
for f in sorted(os.listdir(d)):
    if not f.endswith(".glb"):
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(d, f))
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    tris = 0
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH":
            continue
        for c in ob.bound_box:
            w = ob.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
        tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    size = hi - lo
    report[f] = {
        "size_xyz_m": [round(v, 2) for v in size],
        "tris": tris,
        "meshes": sum(1 for o in bpy.context.scene.objects if o.type == "MESH"),
        "anims": [a.name for a in bpy.data.actions][:20],
    }
print("REPORT" + json.dumps(report))
