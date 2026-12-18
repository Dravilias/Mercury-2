# Street and park trees for Mercury 2, built in Blender by script (no downloads): a tapered, slightly bent trunk,
# three to five branches leaving it at two thirds of its height, and a crown of irregular, faceted leaf clumps
# (displaced icospheres) around the branch ends and over the crown's envelope. Lower clumps get the darker green.
# One mesh per tree, materials Bark / LeafDark / LeafLight. Real size, standing on z = 0.
# Writes game/assets/tree_<kind>.glb and a preview render per tree in tools/trees/preview/.
# Run: blender -b --factory-startup -P tools/trees/build_trees.py -- "<project dir>"
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Matrix, noise

ROOT = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
OUT = os.path.join(ROOT, "game", "assets")
PREV = os.path.join(ROOT, "tools", "trees", "preview")
os.makedirs(PREV, exist_ok=True)

# kind: trunk height, trunk radius, branches, crown radius (xy), crown height, clump count, clump size, crown shape
KINDS = {
    "oak":     dict(th=3.0, tr=0.32, nb=6, cr=4.0, ch=5.2, nc=36, cs=1.05, flat=0.95, seed=3),
    "plane":   dict(th=4.0, tr=0.28, nb=5, cr=3.8, ch=4.4, nc=32, cs=1.0, flat=0.85, seed=8),
    "locust":  dict(th=3.4, tr=0.2, nb=5, cr=3.2, ch=3.8, nc=38, cs=0.72, flat=0.75, seed=13),
    "young":   dict(th=2.2, tr=0.12, nb=3, cr=1.5, ch=3.2, nc=16, cs=0.62, flat=1.2, seed=21),
}
COLORS = {"Bark": (0.16, 0.13, 0.10), "LeafDark": (0.06, 0.12, 0.03), "LeafLight": (0.13, 0.22, 0.05)}

def mat(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*COLORS[name], 1); b.inputs["Roughness"].default_value = 0.9
    return m

def tube(bm, p0, p1, r0, r1, seg, mat_index):
    """a tapered tube from p0 to p1 (closed at the top)"""
    d = (p1 - p0); L = d.length; z = d.normalized()
    x = z.cross(Vector((0, 0, 1)) if abs(z.z) < 0.9 else Vector((1, 0, 0))).normalized(); y = z.cross(x)
    rings = []
    for k, (p, r) in enumerate(((p0, r0), (p1, r1))):
        rings.append([bm.verts.new(p + (x * math.cos(a) + y * math.sin(a)) * r) for a in (i * 2 * math.pi / seg for i in range(seg))])
    for i in range(seg):
        f = bm.faces.new((rings[0][i], rings[0][(i + 1) % seg], rings[1][(i + 1) % seg], rings[1][i])); f.material_index = mat_index
    f = bm.faces.new(rings[1]); f.material_index = mat_index

def clump(bm, c, size, rng, mat_index, squash):
    """an irregular leaf clump: an icosphere pushed in and out by noise, flattened a little"""
    res = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=size)
    vs = res["verts"]
    off = Vector((rng.uniform(0, 100), rng.uniform(0, 100), rng.uniform(0, 100)))
    for v in vs:
        n = noise.noise(v.co * 1.7 / size + off)
        v.co = v.co * (1.0 + 0.5 * n + rng.uniform(-0.12, 0.12))
        v.co.z *= squash
        v.co += c
    for f in {f for v in vs for f in v.link_faces}: f.material_index = mat_index

def build(kind, P):
    rng = random.Random(P["seed"])
    bm = bmesh.new()
    th, tr = P["th"], P["tr"]
    # trunk: three bent segments
    pts = [Vector((0, 0, 0))]
    lean = Vector((rng.uniform(-0.15, 0.15), rng.uniform(-0.15, 0.15), 0))
    for k in range(1, 4):
        pts.append(Vector((0, 0, th * k / 3)) + lean * (k / 3) ** 2 + Vector((rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), 0)))
    for k in range(3):
        tube(bm, pts[k], pts[k + 1], tr * (1.15 - 0.2 * k), tr * (0.95 - 0.2 * k), 7, 0)
    top = pts[-1]
    # branches up and out to the crown, each ending in a few clumps
    ends = []
    for b in range(P["nb"]):
        a = b * 2 * math.pi / P["nb"] + rng.uniform(-0.3, 0.3)
        start = Vector((0, 0, th * rng.uniform(0.62, 0.95))) + lean * 0.6
        out = Vector((math.cos(a), math.sin(a), 0)) * P["cr"] * rng.uniform(0.45, 0.7)
        end = start + out + Vector((0, 0, P["ch"] * rng.uniform(0.35, 0.65)))
        tube(bm, start, end, tr * 0.55, tr * 0.18, 5, 0)
        ends.append(end)
    tube(bm, top, top + Vector((0, 0, P["ch"] * 0.55)), tr * 0.6, tr * 0.2, 5, 0)
    ends.append(top + Vector((0, 0, P["ch"] * 0.55)))
    # crown: clumps at the branch ends and over an ellipsoid envelope
    cz = th + P["ch"] * 0.45
    centers = []
    for e in ends:
        centers.append(e + Vector((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(-0.2, 0.4))))
    while len(centers) < P["nc"]:
        u = rng.uniform(0, 2 * math.pi); v = rng.uniform(-0.6, 1.0)
        r = rng.uniform(0.7, 1.0) ** 0.5
        centers.append(Vector((math.cos(u) * math.sqrt(1 - v * v) * P["cr"] * r, math.sin(u) * math.sqrt(1 - v * v) * P["cr"] * r, cz + v * P["ch"] * 0.5 * r)))
    lo = min(c.z for c in centers); hi = max(c.z for c in centers)
    for c in centers:
        light = (c.z - lo) / max(hi - lo, 0.01) + rng.uniform(-0.25, 0.25) > 0.45
        clump(bm, c, P["cs"] * rng.uniform(0.8, 1.25), rng, 2 if light else 1, 0.75 * P["flat"])
    me = bpy.data.meshes.new(f"tree_{kind}"); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = False
    ob = bpy.data.objects.new(f"tree_{kind}", me); bpy.context.scene.collection.objects.link(ob)
    for n in ("Bark", "LeafDark", "LeafLight"): me.materials.append(mat(n))
    return ob

def render(ob, path):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    sc.render.resolution_x = 420; sc.render.resolution_y = 420
    if not sc.world:
        w = bpy.data.worlds.new("w"); w.use_nodes = True; sc.world = w
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.6, 0.68, 0.75, 1)
    if "sun" not in bpy.data.objects:
        sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(sun)
        sun.rotation_euler = (math.radians(50), 0, math.radians(35)); sun.data.energy = 4
    cam = bpy.data.objects.get("cam") or bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    if cam.name not in sc.collection.objects: sc.collection.objects.link(cam)
    sc.camera = cam
    h = ob.dimensions.z
    cam.location = Vector((h * 1.3, -h * 1.6, h * 0.9)); cam.rotation_euler = (Vector((0, 0, h * 0.45)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 40
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
for kind, P in KINDS.items():
    for o in list(bpy.context.scene.objects):
        if o.name.startswith("tree_"): bpy.data.objects.remove(o)
    ob = build(kind, P)
    bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f"tree_{kind}.glb"), export_format="GLB", use_selection=True)
    render(ob, os.path.join(PREV, f"tree_{kind}.png"))
    print(f"TREE {kind}: {len(ob.data.polygons)} faces, size {[round(v, 1) for v in ob.dimensions]}")
