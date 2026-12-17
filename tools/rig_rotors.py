# Splits moving parts that are baked into one body mesh into their own nodes, each with its origin at its pivot:
#   helicopters: "MainRotor" (spins about the vertical axis) and "TailRotor" (about the lateral axis), origin at the hub
#   Abrams: "Turret" (traverses about the vertical axis), origin on the turret ring
# The blades are loose pieces inside one body mesh; which pieces belong to which rotor was read off a list of the
# mesh's loose pieces and checked in the model-check page. Edits game/assets/<name>.glb in place:
# run it again after re-normalizing uh60m, ah64d or m1a2.
# Run: blender -b --factory-startup -P tools/rig_rotors.py -- <project_dir> [name ...]
import bpy, os, sys
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
ROOT, ONLY = args[0], set(args[1:])
A = os.path.join(ROOT, "game", "assets")

RIGS = {
    # Object_6 ("pal" texture) holds both rotors: four main blades at z 3.55-3.87 around the hub at x 1.89,
    # the hub fittings above z 3.4 near it, and the tail rotor blades around x -8.5
    "uh60m": {"mesh": "Object_6",
              "MainRotor": ((1.89, 0.0, 3.7), lambda lo, hi, c: lo.z > 3.4 and c.x > -7.0),
              "TailRotor": ((-8.52, -0.33, 3.9), lambda lo, hi, c: c.x < -7.0)},
    # Object_8: four main blades at z 3.3-3.7 around x 1.9 plus the hub cap; the tail rotor is the X of four blades
    # and its hub on the left side of the fin top (y 0.33..0.9), around x -7.5, z 2.96 (not the fin itself, y ~0)
    "ah64d": {"mesh": "Object_8",
              "MainRotor": ((1.89, 0.0, 3.6), lambda lo, hi, c: lo.z > 3.25 and (max(hi - lo) > 4 or (c - Vector((1.89, 0, c.z))).length < 1.2)),
              "TailRotor": ((-7.49, 0.6, 2.96), lambda lo, hi, c: c.x < -6.0 and lo.y > 0.3 and lo.z > 2.0)},
    # Object_5 is hull and turret in one: every piece starting above the 1.45 m hull deck is turret (body, gun,
    # roof sights, machine guns); Object_3/4 are the commander's sight and gun on the roof
    "m1a2": {"mesh": "Object_5", "extra": ["Object_3", "Object_4"],
             "Turret": ((-0.7, 0.0, 1.6), lambda lo, hi, c: lo.z > 1.45)},
}

def groups(o):
    """Loose pieces of o as lists of vertex indices, joining vertices that share a position (world coords)."""
    mw = o.matrix_world; W = [mw @ v.co for v in o.data.vertices]
    parent = list(range(len(W)))
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]; i = parent[i]
        return i
    first = {}
    for i, w in enumerate(W):
        k = (round(w.x / 0.002), round(w.y / 0.002), round(w.z / 0.002))
        if k in first:
            parent[find(i)] = find(first[k])
        else:
            first[k] = i
    for e in o.data.edges:
        a, b = find(e.vertices[0]), find(e.vertices[1])
        if a != b:
            parent[a] = b
    g = {}
    for i in range(len(W)):
        g.setdefault(find(i), []).append(i)
    return list(g.values()), W

for name, rig in RIGS.items():
    if ONLY and name not in ONLY:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(A, name + ".glb"))
    src = bpy.data.objects[rig["mesh"]]
    for part in [p for p in ("MainRotor", "TailRotor", "Turret") if p in rig]:
        hub, test = rig[part]
        gs, W = groups(src)
        pick = set()
        for g in gs:
            lo = Vector((min(W[i].x for i in g), min(W[i].y for i in g), min(W[i].z for i in g)))
            hi = Vector((max(W[i].x for i in g), max(W[i].y for i in g), max(W[i].z for i in g)))
            if test(lo, hi, (lo + hi) / 2):
                pick.update(g)
        for v in src.data.vertices:
            v.select = v.index in pick
        for f in src.data.polygons:
            f.select = all(src.data.vertices[i].select for i in f.vertices)
        bpy.ops.object.select_all(action="DESELECT"); src.select_set(True); bpy.context.view_layer.objects.active = src
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.separate(type="SELECTED"); bpy.ops.object.mode_set(mode="OBJECT")
        new = [o for o in bpy.context.selected_objects if o != src][0]
        # bake the parent transforms into the mesh and put the origin at the hub, so the node has no rotation or scale
        mw = new.matrix_world.copy(); new.parent = None; new.matrix_world = mw
        bpy.ops.object.select_all(action="DESELECT"); new.select_set(True); bpy.context.view_layer.objects.active = new
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        bpy.context.scene.cursor.location = Vector(hub); bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        new.name = part; new.data.name = part
        for extra in rig.get("extra", []):  # whole objects that ride on this part
            o = bpy.data.objects[extra]; mw = o.matrix_world.copy(); o.parent = new; o.matrix_world = mw
        print(f"RIG {name} {part}: {len(pick)} verts, hub {hub}")
    bpy.ops.export_scene.gltf(filepath=os.path.join(A, name + ".glb"), export_format="GLB", export_apply=False)
