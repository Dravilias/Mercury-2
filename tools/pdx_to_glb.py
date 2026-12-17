# Converts a Paradox (Clausewitz) .mesh with its .anim files into a .glb, using the io_pdx_mesh Blender add-on
# (GPL-3.0, used only as a converter; nothing of it ships with the game). Also renders a preview image.
# Run: blender -b --factory-startup --python tools/pdx_to_glb.py -- <addon dir> <mesh> <out.glb> <preview.png> [texture.dds] [anim ...]
import sys, os, math
import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
addon_dir, mesh_path, out_glb, preview = argv[:4]
rest = argv[4:]
tex = next((a for a in rest if a.lower().endswith(".dds")), None)
anims = [a for a in rest if a.lower().endswith(".anim")]
sys.path.insert(0, addon_dir)

bpy.ops.wm.read_factory_settings(use_empty=True)
from io_pdx_mesh.pdx_blender import blender_import_export as bie
# Blender 4.2+ dropped Material.shadow_method, which the add-on still sets: give it a harmless stand-in
if not hasattr(bpy.types.Material, 'shadow_method'): bpy.types.Material.shadow_method = bpy.props.StringProperty()

bie.import_meshfile(mesh_path, imp_mesh=True, imp_skel=True, imp_locs=False, join_materials=True)
for o in list(bpy.data.objects):        # the game's collision box is not part of the model
    if o.type == "MESH" and o.name.lower().startswith("collision"): bpy.data.objects.remove(o)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
print("IMPORTED meshes:", [(o.name, len(o.data.polygons)) for o in meshes], "armatures:", [(a.name, len(a.data.bones)) for a in arms])

# the texture: the mesh names its own; point every image node at the .dds we were given
if tex:
    img = bpy.data.images.load(os.path.abspath(tex))
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        nt = m.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            for n in list(nt.nodes): nt.nodes.remove(n)
            out = nt.nodes.new("ShaderNodeOutputMaterial"); bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
            nt.links.new(bsdf.outputs[0], out.inputs[0])
        tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = img
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])

for i, a in enumerate(anims):
    try:
        bie.import_animfile(a, frame_start=1)
        act = arms[0].animation_data.action if arms and arms[0].animation_data else None
        if act:
            act.name = os.path.splitext(os.path.basename(a))[0]
            arms[0].animation_data.action = None
            tr = arms[0].animation_data.nla_tracks.new(); tr.name = act.name; tr.strips.new(act.name, 1, act)
        print("ANIM", a, "ok", act.name if act else None)
    except Exception as ex:
        print("ANIM", a, "failed:", ex)

# size in meters (Paradox units are not meters: report, the game scales on import)
import mathutils
pts = [o.matrix_world @ mathutils.Vector(c) for o in meshes for c in o.bound_box]
lo = mathutils.Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = mathutils.Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
print("SIZE", tuple(round(v, 3) for v in (hi - lo)))

# crowds: cut the mesh down to a few thousand polygons (DECIMATE env var: target face count)
target = int(os.environ.get("DECIMATE", "0"))
for o in meshes:
    if target and len(o.data.polygons) > target:
        md = o.modifiers.new("dec", "DECIMATE"); md.ratio = target / len(o.data.polygons)
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier="dec")
        print("DECIMATED", o.name, len(o.data.polygons))
if arms: print("BONES", [b.name for b in arms[0].data.bones])
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", export_animations=True, export_nla_strips=True)
print("EXPORTED", out_glb, os.path.getsize(out_glb))

# preview: front three-quarter, flat light
scn = bpy.context.scene
scn.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
scn.render.resolution_x, scn.render.resolution_y = 640, 640
c = (lo + hi) / 2; size = max(hi - lo)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scn.collection.objects.link(cam); scn.camera = cam
cam.location = c + mathutils.Vector((size * 1.6, -size * 1.6, size * 0.6))
cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); scn.collection.objects.link(sun); sun.rotation_euler = (0.8, 0.2, 0.6)
scn.world = bpy.data.worlds.new("w"); scn.world.color = (0.5, 0.55, 0.6)
scn.render.filepath = preview
bpy.ops.render.render(write_still=True)
print("PREVIEW", preview)
