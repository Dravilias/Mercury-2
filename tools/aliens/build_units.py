# Builds the game-ready alien units and exports them to game/assets/alien_*.glb.
# Each file has a root with child meshes "Body", and for walking units "LegL"/"LegR" whose origins
# sit at the hip so the game can swing them.
# Run: blender -b --factory-startup -P tools/aliens/build_units.py -- <project_dir>
import bpy, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit

ROOT = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
A = os.path.join(ROOT, "game", "assets")

def bake_part(part_empty, name):
    """Apply modifiers and join everything under part_empty into one mesh named `name`,
    with its origin at the empty (the pivot)."""
    kids = [o for o in part_empty.children_recursive if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in kids:
        o.select_set(True)
    bpy.context.view_layer.objects.active = kids[0]
    bpy.ops.object.convert(target="MESH")  # applies bevel / weighted normal and bakes parent transforms
    kids = [o for o in bpy.context.selected_objects]
    for o in kids:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.context.view_layer.objects.active = kids[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object; ob.name = name; ob.data.name = name
    # move origin to the pivot
    bpy.context.scene.cursor.location = part_empty.matrix_world.translation
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return ob

def export(name, builder, **kw):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit.init(bpy.context.scene)
    root, parts = builder(**kw)
    bpy.context.view_layer.update()
    baked = [bake_part(e, nm) for nm, e in parts.items()]
    for e in [o for o in bpy.context.scene.objects if o.type == "EMPTY"]:
        bpy.data.objects.remove(e)
    for o, nm in zip(baked, parts):  # names were taken by the empties until now
        o.name = nm; o.data.name = nm
    bpy.ops.object.select_all(action="DESELECT")
    for o in baked:
        o.select_set(True)
    path = os.path.join(A, f"alien_{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in baked)
    print(f"EXPORT {name}: {tris} tris, parts {[o.name for o in baked]}")

export("trooper", kit.trooper)
export("leader", kit.trooper, leader=True)
export("walker", kit.walker)
export("drone", kit.drone)
export("pod", kit.drop_pod)
