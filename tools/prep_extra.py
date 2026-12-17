# Builds derived assets from the normalized models in game/assets:
#  - ah6.glb: AH-6 attack Little Bird = MH-6 plus rocket pods and miniguns
#  - zombie_walk.glb: 8 baked frames of the zombie walk cycle (nodes "f0".."f7"),
#    reduced polycount, so the game can draw hundreds with instancing
# Run: blender -b --factory-startup -P tools/prep_extra.py -- <project_dir>
import bpy, bmesh, sys, os, math
from mathutils import Vector

ROOT = sys.argv[sys.argv.index("--") + 1]
A = os.path.join(ROOT, "game", "assets")

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def material(name, color, rough=0.5, metal=0.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m

def cyl(p0, p1, r, mat, verts=14, parent=None):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d.length, location=(p0 + p1) / 2)
    ob = bpy.context.active_object
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = d.to_track_quat("Z", "Y")
    ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    if parent:
        ob.parent = parent
    return ob

def box(c, s, mat, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c)
    ob = bpy.context.active_object
    ob.scale = s
    ob.data.materials.append(mat)
    if parent:
        ob.parent = parent
    return ob

# ------------------------------------------------------------------ AH-6
reset()
bpy.ops.import_scene.gltf(filepath=os.path.join(A, "mh6.glb"))
gun = material("GunMetal", (0.03, 0.03, 0.03), 0.35, 0.8)
pod = material("RocketPod", (0.05, 0.055, 0.045), 0.6, 0.1)
tip = material("RocketTip", (0.25, 0.22, 0.12), 0.5, 0.2)
holder = bpy.data.objects.new("AH6_Weapons", None)
bpy.context.scene.collection.objects.link(holder)
for s in (1, -1):
    # pylon arm out from the bench
    box((0.85, s * 1.85, 0.92), (0.35, 0.5, 0.08), gun, holder)
    # LAU-68 style 7-tube rocket pod, outboard
    cyl((0.0, s * 2.05, 0.78), (1.55, s * 2.05, 0.78), 0.2, pod, 18, holder)
    cyl((1.55, s * 2.05, 0.78), (1.62, s * 2.05, 0.78), 0.17, tip, 18, holder)
    for k in range(6):
        a = k * math.pi / 3
        cyl((1.6, s * 2.05 + 0.1 * math.cos(a), 0.78 + 0.1 * math.sin(a)),
            (1.64, s * 2.05 + 0.1 * math.cos(a), 0.78 + 0.1 * math.sin(a)), 0.035, gun, 8, holder)
    # M134 minigun, inboard under the pylon
    box((0.55, s * 1.62, 0.72), (0.55, 0.18, 0.2), gun, holder)
    for k in range(6):
        a = k * math.pi / 3
        cyl((0.8, s * 1.62 + 0.045 * math.cos(a), 0.7 + 0.045 * math.sin(a)),
            (1.75, s * 1.62 + 0.045 * math.cos(a), 0.7 + 0.045 * math.sin(a)), 0.016, gun, 6, holder)
    box((0.35, s * 1.62, 0.5), (0.3, 0.16, 0.22), gun, holder)  # ammo chute box
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=os.path.join(A, "ah6.glb"), export_format="GLB", use_selection=True)
print("AH6 done")

# ------------------------------------------------------------------ zombie walk frames
reset()
# bake from the original download: the resized copy has a parent scale that breaks the skinning
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "models", "zombie_hazmat.glb"))
arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
act = bpy.data.actions.get("Zombie_Walk_Root") or next(a for a in bpy.data.actions if "Walk" in a.name)
arm.animation_data_create()
arm.animation_data.action = act
f0, f1 = act.frame_range
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
N = 8
frames = []
for i in range(N):
    fr = f0 + (f1 - f0) * i / N
    bpy.context.scene.frame_set(int(fr), subframe=fr - int(fr))
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    mats = []
    for o in meshes:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        me.transform(o.matrix_world)
        # give every part's texture coordinates the same layer name so they survive the merge
        for extra in list(me.uv_layers)[1:]:
            me.uv_layers.remove(extra)
        if me.uv_layers:
            me.uv_layers[0].name = "UVMap"
        base = len(mats)
        for m in o.data.materials:
            mats.append(m)
        tmp = bmesh.new()
        tmp.from_mesh(me)
        for f in tmp.faces:
            f.material_index += base
        tmp.to_mesh(me)
        tmp.free()
        bm.from_mesh(me)
        ev.to_mesh_clear()
    out = bpy.data.meshes.new(f"f{i}")
    bm.to_mesh(out)
    bm.free()
    ob = bpy.data.objects.new(f"f{i}", out)
    for m in mats:
        out.materials.append(m)
    frames.append(ob)
for ob in frames:
    bpy.context.scene.collection.objects.link(ob)
# scale to 1.8 m tall (from the first frame), turn to face +X, then remove root motion:
# center each frame on its own footprint with the feet on the ground
# The downloaded suit contains a broken loose piece that renders as a big ball under the zombie.
# Drop any loose part that is roughly as wide as it is deep and wider than the body.
def drop_ball(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    seen, kill = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, island = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop(); island.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index); stack.append(h)
        vs = {v for g in island for v in g.verts}
        xs = [v.co.x for v in vs]; ys = [v.co.y for v in vs]; zz = [v.co.z for v in vs]
        dx, dy, dz = max(xs) - min(xs), max(ys) - min(ys), max(zz) - min(zz)
        island_dims.append((round(dx, 2), round(dy, 2), round(dz, 2), len(island)))
        if min(dx, dy) > 0.55 * max(dz, 1e-6) and len(island) > 50 and min(dx, dy) > ball_min:
            kill.extend(island)
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    bm.to_mesh(ob.data); bm.free()
    return len(kill)
island_dims = []
zs0 = [v.co.z for v in frames[0].data.vertices]
ball_min = 0.45 * (max(zs0) - min(zs0))
for ob in frames:
    removed = drop_ball(ob)
print("ISLANDS", sorted(island_dims, key=lambda d: -d[3])[:6], "removed faces f7:", removed)
zs = [v.co.z for v in frames[0].data.vertices]
k = 1.8 / (max(zs) - min(zs))
from mathutils import Matrix
M = Matrix.Rotation(math.radians(90), 4, "Z") @ Matrix.Scale(k, 4)
for ob in frames:
    ob.data.transform(M)
for ob in frames:
    vs = [v.co for v in ob.data.vertices]
    cx = sum(v.x for v in vs) / len(vs)
    cy = sum(v.y for v in vs) / len(vs)
    mz = min(v.z for v in vs)
    for v in ob.data.vertices:
        v.co.x -= cx; v.co.y -= cy; v.co.z -= mz
    md = ob.modifiers.new("Decimate", "DECIMATE")
    md.ratio = 0.3
# delete everything except the frames
for o in list(bpy.context.scene.objects):
    if o not in frames:
        bpy.data.objects.remove(o, do_unlink=True)
for o in frames:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(A, "zombie_walk.glb"), export_format="GLB", use_selection=True,
                          export_apply=True, export_animations=False)
print("ZOMBIE frames", len(frames), "tris/frame ~", int(sum(len(p.vertices) - 2 for p in frames[0].data.polygons) * 0.3))
