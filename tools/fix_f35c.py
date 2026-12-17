# Makes the two F-35C versions from the normalized download: removes the open (raised) canopy, the open doors
# and the loose weapons under the belly, and adds a closed canopy. Writes
#   f35c_parked.glb  gear down (carrier deck)
#   f35c.glb / f35c_flying.glb  gear also removed (flight)
# Source: game/assets/f35c.glb fresh from normalize_models.py (it is overwritten). Run once after normalizing:
#   blender -b --factory-startup -P tools/fix_f35c.py -- <project_dir>
import bpy, bmesh, os, sys
ROOT = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
PATH = os.path.join(ROOT, "game", "assets", "f35c.glb")
GEAR = {"Object_19"}                # landing gear (reaches the ground)
REMOVE = {"Object_3", "Object_9",    # canopy glass and frame, raised open
          "Object_10", "Object_11",  # open doors behind the cockpit
          "Object_14", "Object_16", "Object_7", "Object_6", "Object_8"}  # open bay doors and weapons under the belly
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=PATH)
for o in [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name in REMOVE]:
    bpy.data.objects.remove(o)
# closed canopy: a tapered glass bubble over the cockpit
glass = bpy.data.materials.new("CanopyGlass"); glass.use_nodes = True
b = glass.node_tree.nodes["Principled BSDF"]
b.inputs["Base Color"].default_value = (0.03, 0.035, 0.03, 1); b.inputs["Roughness"].default_value = 0.08; b.inputs["Metallic"].default_value = 0.6
bm = bmesh.new()
# (x, half width, base on the cockpit sill, top), measured by casting rays down onto the fuselage without a canopy:
# the sill drops from ~3.5 m behind the seat to ~2.9 m at the windscreen
stations = [(6.75, 0.05, 2.86, 2.9), (6.3, 0.38, 2.9, 3.28), (5.5, 0.57, 2.95, 3.62), (4.7, 0.58, 3.02, 3.78),
            (3.95, 0.5, 3.25, 3.84), (3.35, 0.3, 3.55, 3.8), (3.0, 0.05, 3.66, 3.7)]
rings = []
for x, hw, base, top in stations:
    rings.append([bm.verts.new((x, -hw, base)), bm.verts.new((x, -hw * 0.8, top - (top - base) * 0.25)), bm.verts.new((x, 0, top)),
                  bm.verts.new((x, hw * 0.8, top - (top - base) * 0.25)), bm.verts.new((x, hw, base))])
for a, c in zip(rings, rings[1:]):
    for i in range(4):
        bm.faces.new((a[i], a[i + 1], c[i + 1], c[i]))
bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new("Canopy"); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new("Canopy", me); bpy.context.scene.collection.objects.link(ob); me.materials.append(glass)
for p in me.polygons:
    p.use_smooth = True
# removing the open doors behind the cockpit exposes a lift-fan cavity (x 2.1..3.2): skin it over with a hatch
# curved like the spine around it (3.76 m on the centerline, 3.62 m at the edges; probed with rays from above)
bm = bmesh.new()
sec = [(-0.58, 3.6), (-0.3, 3.73), (0.0, 3.77), (0.3, 3.73), (0.58, 3.6)]
rows = [[bm.verts.new((x, y, z)) for y, z in sec] for x in (2.0, 3.3)]
for i in range(len(sec) - 1):
    bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
for f in bm.faces:  # the hatch is seen from above
    if f.normal.z < 0:
        f.normal_flip()
me = bpy.data.meshes.new("FanHatch"); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new("FanHatch", me); bpy.context.scene.collection.objects.link(ob)
me.materials.append(bpy.data.materials["Body"])
bpy.ops.export_scene.gltf(filepath=PATH.replace(".glb", "_parked.glb"), export_format="GLB")
for o in [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name in GEAR]:
    bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=PATH, export_format="GLB")
bpy.ops.export_scene.gltf(filepath=PATH.replace(".glb", "_flying.glb"), export_format="GLB")
print("FIXED", PATH)
