# Makes the in-flight version of each jet: landing gear (and gear doors) removed, canopy closed.
# Reads game/assets/<jet>.glb (the parked version, gear down) and writes game/assets/<jet>_flying.glb.
# Each entry was worked out by looking at that model's parts (rendered in isolation / side views):
#   "drop":  objects to delete
#   "boxes": world-space boxes (x0, x1, y0, y1, z0, z1); faces lying entirely inside are deleted
#   nothing: the model is already in flight configuration and is copied as is
# (The F-35C is handled by tools/fix_f35c.py, which writes f35c_parked.glb and f35c_flying.glb itself.)
# Run after normalize_models.py: blender -b --factory-startup -P tools/make_flying.py -- <project_dir> [jet ...]
import bpy, bmesh, os, sys, shutil
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
ROOT = os.path.abspath(args[0]); ONLY = set(args[1:])
A = os.path.join(ROOT, "game", "assets")

FA18C_GEAR = [f"{p}_Material #26_0" for p in ("gear_l", "gear_r", "nose_gear", "nose_gear2", "gear_l_door1", "gear_l_door2",
              "gear_l_door3", "gear_r_door1", "gear_r_door2", "gear_r_door3", "nose_gear_door1", "nose_gear_door2", "nose_gear_door3")]
JETS = {
    "fa18c": {"drop": FA18C_GEAR},                               # gear legs and doors are separate, named parts
    "f16d": {"drop": ["Object_9", "Object_11", "Object_21"]},   # 9 = main gear, 11 = nose gear, 21 = stray strut to the ground
    "e2d": {"boxes": [(4.9, 8.6, -0.6, 0.6, -0.1, 1.22),         # nose gear, strut and open doors (nose belly sits higher)
                      (-0.35, 0.85, 2.85, 3.6, -0.1, 1.25),      # main gear under the left nacelle
                      (-0.35, 0.85, -3.6, -2.85, -0.1, 1.25)]},  # main gear under the right nacelle
    "fa18ef": {}, "f15e": {}, "f22": {}, "a10": {}, "ac130": {},  # already gear-up / gear in pods
}

def delete_in_boxes(boxes):
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
        mw = o.matrix_world
        bm = bmesh.new(); bm.from_mesh(o.data)
        kill = []
        for f in bm.faces:
            ws = [mw @ v.co for v in f.verts]
            for x0, x1, y0, y1, z0, z1 in boxes:
                if all(x0 <= w.x <= x1 and y0 <= w.y <= y1 and z0 <= w.z <= z1 for w in ws):
                    kill.append(f); break
        if kill:
            bmesh.ops.delete(bm, geom=kill, context="FACES")
            bm.to_mesh(o.data)
        bm.free()

for jet, r in JETS.items():
    if ONLY and jet not in ONLY:
        continue
    src, dst = os.path.join(A, f"{jet}.glb"), os.path.join(A, f"{jet}_flying.glb")
    if not r:
        shutil.copyfile(src, dst); print("COPIED", jet); continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name in set(r.get("drop", []))]:
        bpy.data.objects.remove(o)
    if r.get("boxes"):
        delete_in_boxes(r["boxes"])
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
    print("FLYING", jet)
