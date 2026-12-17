# Finds loose mesh pieces that hang low on a normalized model (landing gear, gear doors, stores under the belly)
# and renders them highlighted, so each one can be judged by eye before a recipe removes it.
# Run: blender -b --factory-startup -P tools/inspect_parts.py -- <project_dir> <asset> [max_low_z] [out_dir]
#   max_low_z: pieces whose lowest point is below this height (m) are candidates (default 0.35 * belly height)
# Writes <out_dir>/<asset>_parts.json (index, object, center, size, image positions) and <asset>_{side,front,below}.png;
# tools/annotate_parts.py numbers the pieces on the images.
import bpy, bmesh, sys, os, json, math
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
ROOT, NAME = args[0], args[1]
OUT = args[3] if len(args) > 3 else os.path.join(ROOT, "game", "assets", "thumbs", "parts")
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "game", "assets", NAME + ".glb"))
scene = bpy.context.scene
meshes = [o for o in scene.objects if o.type == "MESH"]
lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
H = hi.z - lo.z
MAXZ = float(args[2]) if len(args) > 2 and args[2] != "-" else 0.2 * H

PAL = [(1, .1, .1), (1, .6, 0), (1, 1, 0), (.2, 1, .2), (0, .8, 1), (.3, .3, 1), (.8, 0, 1), (1, .4, .7), (.6, .3, 0), (1, 1, 1)]
parts = []
for o in meshes:
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)  # imports split vertices along UV seams: weld so pieces stay whole
    bm.verts.ensure_lookup_table()
    seen, islands = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, isl = [v], []
        seen.add(v.index)
        while stack:
            u = stack.pop(); isl.append(u)
            for e in u.link_edges:
                w = e.other_vert(u)
                if w.index not in seen:
                    seen.add(w.index); stack.append(w)
        islands.append(isl)
    kill = []
    for li, isl in enumerate(islands):
        a = Vector((min(p.co.x for p in isl), min(p.co.y for p in isl), min(p.co.z for p in isl)))
        b = Vector((max(p.co.x for p in isl), max(p.co.y for p in isl), max(p.co.z for p in isl)))
        if a.z < MAXZ and (b - a).length < 0.6 * (hi - lo).length:
            idx = len(parts)
            parts.append({"i": idx, "obj": o.name, "island": li, "verts": len(isl), "lo": list(a), "hi": list(b),
                          "c": list((a + b) / 2), "s": list(b - a)})
            # copy the island into its own colored object
            nb = bmesh.new(); m = {}
            for p in isl:
                m[p.index] = nb.verts.new(p.co)
            fs = set(f for p in isl for f in p.link_faces)
            for f in fs:
                try:
                    nb.faces.new([m[v.index] for v in f.verts])
                except ValueError:
                    pass
            me = bpy.data.meshes.new(f"P{idx}"); nb.to_mesh(me); nb.free()
            ob = bpy.data.objects.new(f"P{idx}", me); scene.collection.objects.link(ob); ob.color = (*PAL[idx % len(PAL)], 1)
            kill.extend(isl)
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    bm.transform(o.matrix_world.inverted()); bm.to_mesh(o.data); bm.free()
    o.color = (0.55, 0.57, 0.6, 1)
print(f"PARTS {NAME}: H={H:.2f} maxz={MAXZ:.2f} candidates={len(parts)}")

scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"; scene.display.shading.color_type = "OBJECT"
scene.display.shading.show_cavity = True
scene.render.resolution_x, scene.render.resolution_y = 1400, 700
c = (lo + hi) / 2; size = max(hi - lo)
cd = bpy.data.cameras.new("c"); cd.type = "ORTHO"; cd.clip_end = size * 10
cam = bpy.data.objects.new("c", cd); scene.collection.objects.link(cam); scene.camera = cam
views = {
    "side": (Vector((0, -1, 0)), (math.radians(90), 0, 0), lambda p: (p[0], p[2])),
    "front": (Vector((1, 0, 0)), (math.radians(90), 0, math.radians(90)), lambda p: (p[1], p[2])),
    "below": (Vector((0, 0, -1)), (math.radians(180), 0, 0), lambda p: (p[0], -p[1])),
}
for vn, (d, rot, proj) in views.items():
    ext = (hi - lo)
    wv = {"side": (ext.x, ext.z), "front": (ext.y, ext.z), "below": (ext.x, ext.y)}[vn]
    cd.ortho_scale = max(wv[0], wv[1] * 2) * 1.1
    focus = c.copy()
    if vn != "below":
        focus.z = lo.z + ext.z * 0.5
    cam.location = focus + d * size * 3; cam.rotation_euler = rot
    scene.render.filepath = os.path.join(OUT, f"{NAME}_{vn}.png")
    bpy.ops.render.render(write_still=True)
    s = cd.ortho_scale; W, Hh = scene.render.resolution_x, scene.render.resolution_y
    fc = proj(focus)
    for p in parts:
        u, v = proj(p["c"])
        p.setdefault("px", {})[vn] = [W / 2 + (u - fc[0]) / s * W, Hh / 2 - (v - fc[1]) / s * W]
json.dump({"name": NAME, "H": H, "lo": list(lo), "hi": list(hi), "parts": parts}, open(os.path.join(OUT, f"{NAME}_parts.json"), "w"), indent=1)
