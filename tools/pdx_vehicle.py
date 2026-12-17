# Converts a Paradox vehicle .mesh (Millennium Dawn, CC BY-SA 4.0) into a game-ready .glb like the rest of the library:
# real length, standing on the ground, facing +X, and its moving parts split out of the skinned mesh as nodes named
# like the game expects (Turret with the barrel under it, MainRotor, TailRotor), each pivoting at its bone.
# Run: blender -b --factory-startup --python tools/pdx_vehicle.py -- <addon dir> <mesh> <out.glb> <preview.png> <length m> <dds> [dds2 ...]
import sys, os, math
import bpy, bmesh, mathutils

argv = sys.argv[sys.argv.index("--") + 1:]
addon_dir, mesh_path, out_glb, preview, length = argv[:5]
length = float(length)
textures = argv[5:]
sys.path.insert(0, addon_dir)
bpy.ops.wm.read_factory_settings(use_empty=True)
from io_pdx_mesh.pdx_blender import blender_import_export as bie
if not hasattr(bpy.types.Material, "shadow_method"): bpy.types.Material.shadow_method = bpy.props.StringProperty()
# some files hold empty mesh blocks (no geometry): give them one tiny triangle, removed below with the collision boxes
_create = bie.create_mesh
def _safe_create(pdx_mesh, name=None):
    if not hasattr(pdx_mesh, "p"):
        pdx_mesh.p = [0.0] * 9; pdx_mesh.tri = [0, 1, 2]; pdx_mesh.n = [0.0, 1.0, 0.0] * 3
    return _create(pdx_mesh, name=name)
bie.create_mesh = _safe_create
bie.import_meshfile(mesh_path, imp_mesh=True, imp_skel=True, imp_locs=False, join_materials=False)
for o in list(bpy.data.objects):
    if o.type == "MESH" and (o.name.lower().startswith("collision") or len(o.data.polygons) <= 12): bpy.data.objects.remove(o)   # collision boxes
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
print("IMPORTED", [(o.name, len(o.data.polygons), [m.name for m in o.data.materials]) for o in meshes], "bones", [b.name for b in arm.data.bones] if arm else None)

# textures: the first .dds on every material, a second one on materials whose name mentions "wheel"
imgs = [bpy.data.images.load(os.path.abspath(t)) for t in textures]
for o in meshes:
    for i, m in enumerate(o.data.materials):
        if m is None or not m.use_nodes: continue
        nt = m.node_tree
        for n in list(nt.nodes): nt.nodes.remove(n)
        out = nt.nodes.new("ShaderNodeOutputMaterial"); bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs[0], out.inputs[0])
        img = imgs[1] if len(imgs) > 1 and "wheel" in m.name.lower() else imgs[0]
        tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = img
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.8; bsdf.inputs["Metallic"].default_value = 0.0

# split the moving parts: the vertices mostly weighted to a bone become their own object
SPLIT = {"turret": "Turret", "barrel_base": "Barrel", "barrel": "Barrel", "rotor": "MainRotor", "back_rotor": "TailRotor"}
parts = {}
for o in meshes:
    names = {vg.index: vg.name for vg in o.vertex_groups}
    for bone, part in SPLIT.items():
        if bone not in names.values(): continue
        gi = next(i for i, n in names.items() if n == bone)
        bm = bmesh.new(); bm.from_mesh(o.data)
        deform = bm.verts.layers.deform.active
        sel = set()
        for v in bm.verts:
            w = v[deform]
            if w and max(w.items(), key=lambda kv: kv[1])[0] == gi: sel.add(v.index)
        bm.free()
        if not sel: continue
        bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="DESELECT"); bpy.ops.object.mode_set(mode="OBJECT")
        for v in o.data.vertices: v.select = v.index in sel
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_linked(delimit=set()); bpy.ops.mesh.separate(type="SELECTED"); bpy.ops.object.mode_set(mode="OBJECT")
        new = [x for x in bpy.context.selected_objects if x != o][0]
        new.name = part; parts[part] = (new, bone)
        print("SPLIT", bone, "->", part, len(new.data.polygons))

# bake everything to plain meshes (no armature), at rest
for o in [x for x in bpy.data.objects if x.type == "MESH"]:
    for md in list(o.modifiers): o.modifiers.remove(md)
    o.parent = None; o.vertex_groups.clear()
heads = {b.name: (arm.matrix_world @ b.head_local) for b in arm.data.bones} if arm else {}
if arm: bpy.data.objects.remove(arm)

# turn to face +X (the model looks down -Y in Blender), scale to the real length, stand on the ground
objs = [x for x in bpy.data.objects if x.type == "MESH"]
rot = mathutils.Matrix.Rotation(math.pi / 2, 4, "Z")
for o in objs: o.data.transform(o.matrix_world); o.matrix_world = mathutils.Matrix.Identity(4); o.data.transform(rot)
heads = {k: rot @ v for k, v in heads.items()}
pts = [v.co for o in objs for v in o.data.vertices]
lo = mathutils.Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = mathutils.Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
k = length / max(hi.x - lo.x, hi.y - lo.y)
shift = mathutils.Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
for o in objs: o.data.transform(mathutils.Matrix.Scale(k, 4) @ mathutils.Matrix.Translation(-shift))
heads = {n: (h - shift) * k for n, h in heads.items()}
# each part pivots at its bone: move its origin there
for part, (o, bone) in parts.items():
    h = heads.get(bone)
    if h is None: continue
    o.data.transform(mathutils.Matrix.Translation(-h)); o.location = h
if "Barrel" in parts and "Turret" in parts:
    b, t = parts["Barrel"][0], parts["Turret"][0]
    b.parent = t; b.location = b.location - t.location
size = (hi - lo) * k
print("SIZE m", tuple(round(v, 2) for v in size))
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB")
print("EXPORTED", out_glb, os.path.getsize(out_glb))

scn = bpy.context.scene
scn.render.engine = "BLENDER_EEVEE_NEXT"
scn.render.resolution_x, scn.render.resolution_y = 640, 480
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scn.collection.objects.link(cam); scn.camera = cam
L = max(size); cam.location = mathutils.Vector((L * 0.9, -L * 1.1, L * 0.6)); c = mathutils.Vector((0, 0, size.z / 2))
cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); scn.collection.objects.link(sun); sun.rotation_euler = (0.8, 0.2, 0.6)
scn.world = bpy.data.worlds.new("w"); scn.world.color = (0.5, 0.55, 0.6)
scn.render.filepath = preview; bpy.ops.render.render(write_still=True)
