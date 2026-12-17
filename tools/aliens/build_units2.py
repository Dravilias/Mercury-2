# Exports the detailed alien designs (kit2.py) as game models: game/assets/alien2_*.glb.
# Same conventions as build_units.py: one mesh per moving part, each with its origin at its pivot and no rotation,
#   Body               everything that does not move on its own
#   LegL / LegR        walking units; origin at the hip, the game swings them about the lateral axis
#   SpireHead          spire head, turns about the vertical axis (origin on the column axis)
#   SpireGuns          spire guns, elevate about the lateral axis (origin at the trunnion), modelled at 45 degrees up
#   Rubble             pod and spire: street debris thrown up on landing (shown only once it has landed)
#   Petal0..3          drop pod armor petals, origin at the petal's lower outer hinge; they open by rotating about
#                      the horizontal axis tangent to the pod (petal i sits at angle i * 90 degrees around +X)
# kit2's node-based armor shading does not survive glTF, so every material is replaced by a plain one with the
# same base color, roughness and metalness; glow materials keep their red emission (the game matches /glow/i).
# Run: blender -b --factory-startup -P tools/aliens/build_units2.py -- <project_dir>
import bpy, os, sys, math
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit2

ROOT = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
A = os.path.join(ROOT, "game", "assets")

PLAIN = {  # (base color, roughness, metalness) — the base colors kit2 uses, without the edge-highlight ramp
    "Armor": ((0.018, 0.019, 0.023), 0.45, 0.4), "ArmorPlate": ((0.026, 0.027, 0.032), 0.4, 0.45),
    "Mech": ((0.055, 0.055, 0.06), 0.36, 0.85), "Recess": ((0.006, 0.006, 0.007), 0.7, 0.2),
    "Visor": ((0.004, 0.004, 0.005), 0.08, 0.7),
}

def plain_materials():
    for m in bpy.data.materials:
        if m.name in PLAIN:
            base, rough, metal = PLAIN[m.name]
            nt = m.node_tree
            for n in [n for n in nt.nodes if n.type not in ("BSDF_PRINCIPLED", "OUTPUT_MATERIAL")]:
                nt.nodes.remove(n)
            b = nt.nodes["Principled BSDF"]
            b.inputs["Base Color"].default_value = (*base, 1); b.inputs["Roughness"].default_value = rough
            b.inputs["Metallic"].default_value = metal

def ancestors(o):
    while o.parent:
        o = o.parent; yield o.name

def bake(objs, name, pivot):
    """Apply modifiers, join objs into one mesh `name` with no rotation and its origin at `pivot`."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target="MESH")
    objs = list(bpy.context.selected_objects)
    for o in objs:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.context.scene.cursor.location = Vector(pivot)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    ob.name = name + "_tmp"; ob.data.name = name
    return ob

def export(fname, builder, groups, **kw):
    """groups: list of (part name, pivot, test(object) -> bool); the first match wins, the rest is Body."""
    if os.environ.get("ONLY") and os.environ["ONLY"] != fname:      # ONLY=<name>: export just that one
        return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit2.init(bpy.context.scene)
    builder(**kw)
    plain_materials()
    bpy.context.view_layer.update()
    parts = {}
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
        nm = next((g for g, _, t in groups if t(o)), "Body")
        parts.setdefault(nm, []).append(o)
    pivots = {g: p for g, p, _ in groups}; pivots["Body"] = (0, 0, 0)
    baked = [bake(objs, nm, pivots[nm]) for nm, objs in parts.items()]
    for e in [o for o in bpy.context.scene.objects if o.type == "EMPTY"]:
        bpy.data.objects.remove(e)
    for o in baked:
        o.name = o.data.name
    bpy.ops.object.select_all(action="DESELECT")
    for o in baked:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(A, f"alien2_{fname}.glb"), export_format="GLB", use_selection=True, export_apply=True)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in baked)
    dims = [round(v, 2) for v in Vector(map(max, *[o.matrix_world @ Vector(c) for o in baked for c in o.bound_box])) - Vector(map(min, *[o.matrix_world @ Vector(c) for o in baked for c in o.bound_box]))]
    print(f"EXPORT alien2_{fname}: {tris} tris, size {dims}, parts {sorted(o.name for o in baked)}")

k = 1.05
legs_trooper = [("LegL", (0, 0.15 * k, 1.02 * k), lambda o: o.name.startswith("L1")),
                ("LegR", (0, -0.15 * k, 1.02 * k), lambda o: o.name.startswith("L-1"))]
export("trooper", kit2.trooper, legs_trooper)
export("leader", kit2.trooper, legs_trooper, leader=True)
export("walker", kit2.walker, [
    ("LegL", (-0.3, 1.45, 3.4), lambda o: o.name.startswith(("WL1", "WPistonA1", "WPistonB1"))),
    ("LegR", (-0.3, -1.45, 3.4), lambda o: o.name.startswith(("WL-1", "WPistonA-1", "WPistonB-1")))])
export("drone", kit2.drone_attack, [])
export("recon", kit2.drone_recon, [])
export("spire", kit2.spire, [
    ("SpireGuns", (0.2, 0, 13.7), lambda o: "SpireGuns" in ancestors(o)),
    ("SpireHead", (0, 0, 12.6), lambda o: "SpireHead" in ancestors(o)),
    ("Rubble", (0, 0, 0), lambda o: o.name.startswith("Rubble"))])
export("pod", kit2.drop_pod, [
    (f"Petal{i}", (1.3 * math.cos(i * math.pi / 2), 1.3 * math.sin(i * math.pi / 2), 0.6),
     (lambda i: lambda o: f"Tilt{i}" in ancestors(o) or o.name == f"Claw{i}")(i)) for i in range(4)]
    + [("Rubble", (0, 0, 0), lambda o: o.name.startswith("Rubble"))])
export("mothership", kit2.mothership, [
    (sec, (x, 0, 20), (lambda sec: lambda o: sec in ancestors(o))(sec)) for sec, x in (("Bow", 38), ("Mid", 0), ("Stern", -38))])
