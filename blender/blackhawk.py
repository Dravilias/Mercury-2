# Mercury 2 - UH-60M Black Hawk, built procedurally.
# Run: blender -b -P blackhawk.py -- <output_dir> [render]
# Units are meters. +X is forward (nose), +Y is the aircraft's left, +Z is up.
import bpy, bmesh, math, os, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.dirname(os.path.abspath(__file__))
DO_RENDER = "norender" not in argv
os.makedirs(os.path.join(OUT, "renders"), exist_ok=True)
os.makedirs(os.path.join(OUT, "models"), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
ROOT = bpy.data.objects.new("UH-60M", None)
scene.collection.objects.link(ROOT)
PARTS = []

# ---------------------------------------------------------------- materials
def material(name, color, rough=0.5, metal=0.0, var=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = 3.0
    if var:
        # subtle paint fade and grime so the olive drab isn't flat
        tc = nt.nodes.new("ShaderNodeTexCoord")
        nz = nt.nodes.new("ShaderNodeTexNoise")
        nz.inputs["Scale"].default_value = 0.7
        nz.inputs["Detail"].default_value = 8
        nt.links.new(tc.outputs["Object"], nz.inputs["Vector"])
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.35
        ramp.color_ramp.elements[1].position = 0.7
        ramp.color_ramp.elements[0].color = (*[c * (1 - var) for c in color], 1)
        ramp.color_ramp.elements[1].color = (*[min(1, c * (1 + var)) for c in color], 1)
        nt.links.new(nz.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
        rr = nt.nodes.new("ShaderNodeMapRange")
        rr.inputs["To Min"].default_value = rough - 0.08
        rr.inputs["To Max"].default_value = rough + 0.12
        nt.links.new(nz.outputs["Fac"], rr.inputs["Value"])
        nt.links.new(rr.outputs["Result"], b.inputs["Roughness"])
    return m

OD = material("OliveDrab", (0.072, 0.078, 0.05), 0.5, var=0.07)
GLASS = material("Glass", (0.008, 0.011, 0.013), 0.05)
INTERIOR = material("Interior", (0.006, 0.006, 0.006), 0.9)
METAL = material("DarkMetal", (0.035, 0.035, 0.033), 0.4, 0.7)
TIRE = material("Tire", (0.012, 0.012, 0.012), 0.85)
BLADE = material("Blade", (0.032, 0.034, 0.028), 0.45, var=0.1)
SOOT = material("Soot", (0.015, 0.014, 0.013), 0.8)
INK = material("Marking", (0.006, 0.006, 0.005), 0.6)
REDLIGHT = material("AntiCollision", (0.3, 0.01, 0.01), 0.3, emit=(1, 0.05, 0.03))

def finish(ob, mats, smooth=True, parent=ROOT):
    for m in mats:
        ob.data.materials.append(m)
    if smooth and hasattr(ob.data, "polygons"):
        for p in ob.data.polygons:
            p.use_smooth = True
    ob.parent = parent
    PARTS.append(ob)
    return ob

def link(ob):
    scene.collection.objects.link(ob)
    return ob

# ---------------------------------------------------------------- lofting
def catmull(keys, samples=30):
    out = []
    n = len(keys)
    for i in range(n - 1):
        p0, p1, p2, p3 = keys[max(i - 1, 0)], keys[i], keys[i + 1], keys[min(i + 2, n - 1)]
        for s in range(samples):
            t = s / samples
            out.append(tuple(0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t
                                    + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
                                    + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t ** 3)
                       for k in range(len(p1))))
    out.append(tuple(keys[-1]))
    return out

def resample(dense, step):
    # stations at even spacing along the first value, for even face sizes
    xs = [d[0] for d in dense]
    x0, x1 = xs[0], xs[-1]
    sign = 1 if x1 > x0 else -1
    count = max(2, int(abs(x1 - x0) / step))
    out, j = [], 0
    for i in range(count + 1):
        x = x0 + sign * abs(x1 - x0) * i / count
        while j < len(dense) - 2 and (dense[j + 1][0] - x) * sign < 0:
            j += 1
        a, b = dense[j], dense[j + 1]
        t = 0 if b[0] == a[0] else (x - a[0]) / (b[0] - a[0])
        t = max(0, min(1, t))
        out.append(tuple(a[k] + (b[k] - a[k]) * t for k in range(len(a))))
    return out

def loft(name, keys, mats, N=48, step=0.07, assign=None, yoff=0.0, subsurf=2):
    """keys: (x, width, height, z_bottom, squareness[, y_center]). Rings are superellipses."""
    keys = [k if len(k) == 6 else (*k, 0.0) for k in keys]
    st = resample(catmull(keys), step)
    bm = bmesh.new()
    rings = []
    for (x, w, h, zb, n, yc) in st:
        zc = zb + h / 2
        ring = []
        for i in range(N):
            t = 2 * math.pi * i / N
            c, s = math.cos(t), math.sin(t)
            y = w / 2 * math.copysign(abs(c) ** (2 / n), c)
            z = zc + h / 2 * math.copysign(abs(s) ** (2 / n), s)
            ring.append(bm.verts.new((x, y + yoff + yc, z)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(N):
            bm.faces.new((a[i], a[(i + 1) % N], b[(i + 1) % N], b[i]))
    for ring in (rings[0], rings[-1]):
        c = sum((v.co for v in ring), Vector()) / N
        cv = bm.verts.new(c)
        for i in range(N):
            bm.faces.new((ring[i], ring[(i + 1) % N], cv))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    finish(ob, mats)
    if assign:
        lookup = sorted(st, key=lambda s: s[0])
        def at(x):
            if x <= lookup[0][0]:
                return lookup[0]
            for a, b in zip(lookup, lookup[1:]):
                if a[0] <= x <= b[0]:
                    t = (x - a[0]) / (b[0] - a[0] or 1)
                    return tuple(a[k] + (b[k] - a[k]) * t for k in range(6))
            return lookup[-1]
        for p in me.polygons:
            c = p.center
            _, w, h, zb, _, yc = at(c.x)
            p.material_index = assign(c.x, c.y - yoff - yc, c.z, w, h, zb)
    if subsurf:
        md = ob.modifiers.new("Subdivision", "SUBSURF")
        md.levels = 1
        md.render_levels = subsurf
    return ob

def prism(name, pts, axis, a0, a1, mat, bevel=0.03, segs=3):
    """Extrude a 2D outline. axis 'y': pts are (x,z), extruded from y=a0 to a1.
    axis 'z': pts are (x,y), extruded from z=a0 to a1."""
    bm = bmesh.new()
    def P(u, v, w):
        return (u, w, v) if axis == "y" else (u, v, w)
    lo = [bm.verts.new(P(u, v, a0)) for u, v in pts]
    hi = [bm.verts.new(P(u, v, a1)) for u, v in pts]
    bm.faces.new(lo)
    bm.faces.new(hi[::-1])
    n = len(pts)
    for i in range(n):
        bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    finish(ob, [mat], smooth=True)
    if bevel:
        md = ob.modifiers.new("Bevel", "BEVEL")
        md.width = bevel
        md.segments = segs
        md.limit_method = "ANGLE"
        md.harden_normals = False
    return ob

def cyl(name, p0, p1, r, mat, verts=20, r2=None, bevel=0.0):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r if r2 is None else r2,
                                    depth=d.length, location=(p0 + p1) / 2)
    ob = bpy.context.active_object
    ob.name = name
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = d.to_track_quat("Z", "Y")
    finish(ob, [mat])
    if bevel:
        md = ob.modifiers.new("Bevel", "BEVEL")
        md.width = bevel
        md.segments = 3
        md.limit_method = "ANGLE"
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    except Exception:
        pass
    return ob

def sphere(name, loc, r, mat, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=20, ring_count=12)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = scale
    finish(ob, [mat])
    return ob

# ---------------------------------------------------------------- fuselage
# x, width, height, belly z, squareness
FUSE = [
    (7.38, 0.30, 0.34, 1.26, 2.0),
    (7.18, 0.98, 1.02, 0.98, 2.4),
    (6.80, 1.58, 1.62, 0.80, 2.6),
    (6.20, 1.96, 2.00, 0.72, 2.8),
    (5.40, 2.16, 2.20, 0.70, 2.8),
    (4.40, 2.32, 2.40, 0.70, 3.0),
    (2.50, 2.36, 2.42, 0.70, 3.2),
    (0.30, 2.36, 2.42, 0.70, 3.2),
    (-0.90, 2.25, 2.25, 0.84, 3.0),
    (-2.00, 1.70, 1.75, 1.22, 2.6),
    (-3.00, 1.06, 1.14, 1.70, 2.3),
    (-4.50, 0.86, 0.90, 1.85, 2.2),
    (-6.50, 0.70, 0.75, 1.95, 2.1),
    (-8.10, 0.56, 0.62, 2.02, 2.1),
    (-8.50, 0.20, 0.30, 2.18, 2.0),
]

def fuse_mat(x, y, z, w, h, zb):
    r = (z - zb) / max(h, 1e-3)
    side = abs(y) > 0.8 * w / 2
    # cockpit glazing: windscreen, eyebrow and side windows, with a center post and a door pillar
    if 4.35 < x < 6.95 and 0.47 < r < 0.93:
        if abs(y) < 0.07 and x > 5.5:
            return 0
        if 5.33 < x < 5.5 and side:
            return 0
        return 1
    if side and 3.62 < x < 4.3 and 0.5 < r < 0.88:
        return 1  # cockpit door window
    if side and 0.45 < x < 2.35 and 0.1 < r < 0.87:
        return 2  # open cabin door
    if side and 2.5 < x < 3.25 and 0.43 < r < 0.82:
        return 2  # open crew-chief window (gunner position)
    if side and ((-0.2 < x < 0.32) or (-0.98 < x < -0.45)) and 0.5 < r < 0.78:
        return 1  # cabin windows
    return 0

loft("Fuselage", FUSE, [OD, GLASS, INTERIOR], N=56, step=0.06, assign=fuse_mat)

# door frame lip around the open cabin door and the slid-back door panel
for s in (1, -1):
    prism(f"DoorPanel{s}", [(-1.45, 0.92), (0.38, 0.92), (0.38, 2.66), (-1.45, 2.66)], "y",
          s * 1.17, s * 1.215, OD, bevel=0.015)
    prism(f"DoorTrack{s}", [(-1.5, 2.7), (2.4, 2.7), (2.4, 2.76), (-1.5, 2.76)], "y",
          s * 1.16, s * 1.2, METAL, bevel=0.0)
    prism(f"DoorPanelWindow{s}", [(-0.9, 1.75), (-0.2, 1.75), (-0.2, 2.3), (-0.9, 2.3)], "y",
          s * 1.214, s * 1.22, GLASS, bevel=0.0)

# upper deck fairing between the engines
loft("DeckFairing", [
    (3.45, 0.40, 0.20, 3.00, 2.4),
    (3.05, 1.05, 0.52, 2.96, 3.0),
    (2.20, 1.30, 0.66, 2.96, 3.2),
    (0.00, 1.32, 0.68, 2.96, 3.2),
    (-1.60, 1.10, 0.58, 2.94, 3.0),
    (-2.70, 0.45, 0.28, 2.62, 2.4),
], [OD], N=40)

# engine nacelles with dark intakes and outward-turned exhausts
for s in (1, -1):
    loft(f"Engine{s}", [
        (2.28, 0.48, 0.48, 3.16, 2.0),
        (2.05, 0.78, 0.78, 3.00, 2.0),
        (0.60, 0.86, 0.86, 2.96, 2.0),
        (-0.80, 0.82, 0.82, 2.98, 2.0),
        (-1.45, 0.56, 0.56, 3.10, 2.0),
    ], [OD, INTERIOR], N=36, yoff=s * 0.8,
        assign=lambda x, y, z, w, h, zb: 1 if x > 2.2 else 0)
    cyl(f"Exhaust{s}", (-1.35, s * 0.86, 3.38), (-2.2, s * 1.25, 3.3), 0.3, SOOT, r2=0.26)
    cyl(f"ExhaustLip{s}", (-2.15, s * 1.23, 3.3), (-2.23, s * 1.265, 3.3), 0.29, INTERIOR)

# main rotor: mast, swashplate, hub and four blades
MAST = Vector((1.75, 0, 0))
cyl("Mast", (1.75, 0, 3.55), (1.75, 0, 4.1), 0.17, METAL)
cyl("Swashplate", (1.75, 0, 3.72), (1.75, 0, 3.8), 0.42, METAL)
cyl("Hub", (1.75, 0, 3.98), (1.75, 0, 4.22), 0.46, METAL, bevel=0.03)
cyl("HubCap", (1.75, 0, 4.22), (1.75, 0, 4.36), 0.3, METAL, r2=0.12)
ROTOR = link(bpy.data.objects.new("MainRotor", None))
ROTOR.location = (1.75, 0, 4.1)
ROTOR.parent = ROOT
for k in range(4):
    b = loft(f"Blade{k}", [
        (0.35, 0.20, 0.16, -0.08, 2.0),
        (0.90, 0.30, 0.12, -0.06, 2.0),
        (1.40, 0.53, 0.075, -0.0375, 2.0),
        (7.40, 0.53, 0.065, -0.0325, 2.0),
        (7.95, 0.42, 0.05, -0.025, 2.0, 0.08),
        (8.18, 0.16, 0.03, -0.015, 2.0, 0.2),
    ], [BLADE], N=16, step=0.12, subsurf=1)
    b.parent = ROTOR
    b.rotation_euler = (0, math.radians(2.0), math.radians(22 + 90 * k))
    arm = cyl(f"HubArm{k}", (0, 0, 0), (0.75, 0, 0), 0.11, METAL)
    arm.parent = ROTOR
    arm.location = Vector((0.37 * math.cos(math.radians(22 + 90 * k)), 0.37 * math.sin(math.radians(22 + 90 * k)), 0))
    arm.rotation_quaternion = Vector((math.cos(math.radians(22 + 90 * k)), math.sin(math.radians(22 + 90 * k)), 0)).to_track_quat("Z", "Y")

# tail: swept fin, stabilator, canted tail rotor on the right side
prism("TailFin", [(-7.0, 2.25), (-8.48, 4.5), (-9.28, 4.5), (-8.5, 2.25)], "y", -0.14, 0.14, OD, bevel=0.06)
prism("FinCap", [(-8.48, 4.5), (-9.28, 4.5), (-9.3, 4.6), (-8.55, 4.6)], "y", -0.1, 0.1, OD, bevel=0.03)
prism("Stabilator", [(-8.45, -2.2), (-9.45, -2.2), (-9.45, 2.2), (-8.45, 2.2)], "z", 2.30, 2.42, OD, bevel=0.04)
cyl("StabPivot", (-8.95, -0.3, 2.36), (-8.95, 0.3, 2.36), 0.12, OD)
sphere("BeaconTop", (-8.9, 0, 4.66), 0.07, REDLIGHT)
TR = link(bpy.data.objects.new("TailRotor", None))
TR.location = (-8.95, -0.42, 3.95)
TR.rotation_euler = (0, 0, 0)
TR.parent = ROOT
gearbox = cyl("TailGearbox", (-8.95, -0.12, 3.95), (-8.95, -0.42, 3.95), 0.16, METAL)
for k in range(4):
    a = math.radians(15 + 90 * k)
    bl = prism(f"TRBlade{k}", [(0.1, -0.12), (1.68, -0.1), (1.68, 0.1), (0.1, 0.12)], "z", -0.02, 0.02, BLADE, bevel=0.01, segs=1)
    bl.parent = TR
    bl.rotation_euler = (math.radians(90), 0, 0)
    bl.rotation_mode = "XYZ"
    bl.rotation_euler = (math.radians(90), a, 0)
TR.rotation_euler = (math.radians(-20), 0, 0)

# landing gear
for s in (1, -1):
    cyl(f"MainWheel{s}", (3.35, s * 1.36, 0.34), (3.35, s * 1.58, 0.34), 0.34, TIRE, verts=28, bevel=0.06)
    cyl(f"MainHub{s}", (3.35, s * 1.35, 0.34), (3.35, s * 1.6, 0.34), 0.16, METAL)
    cyl(f"MainStrut{s}", (3.35, s * 1.3, 0.42), (3.05, s * 1.02, 1.35), 0.07, METAL)
    cyl(f"MainBrace{s}", (3.35, s * 1.3, 0.38), (4.05, s * 0.85, 0.78), 0.06, METAL)
    cyl(f"DragBeam{s}", (3.35, s * 1.3, 0.38), (3.35, 0, 0.72), 0.06, METAL)
cyl("TailWheel", (-5.45, -0.1, 0.2), (-5.45, 0.1, 0.2), 0.2, TIRE, verts=22, bevel=0.04)
cyl("TailFork", (-5.45, 0, 0.28), (-5.2, 0, 1.0), 0.06, METAL)
cyl("TailStrut", (-5.2, 0, 1.0), (-5.0, 0, 1.92), 0.08, METAL)

# details: wire cutters, pitot tubes, door guns, antennas, steps
cyl("WireCutterTop", (5.5, 0, 2.95), (6.15, 0, 3.15), 0.03, METAL, r2=0.01)
cyl("WireCutterBelly", (4.6, 0, 0.72), (5.3, 0, 0.45), 0.03, METAL, r2=0.01)
for s in (1, -1):
    cyl(f"Pitot{s}", (6.6, s * 0.42, 2.18), (7.25, s * 0.42, 2.18), 0.025, METAL)
    cyl(f"M240{s}", (2.85, s * 0.95, 1.95), (3.95, s * 1.42, 1.9), 0.04, INK)
    cyl(f"M240Box{s}", (2.85, s * 0.95, 1.92), (3.05, s * 1.05, 1.92), 0.09, INK)
    prism(f"Step{s}", [(4.3, 0.95), (4.8, 0.95), (4.8, 1.0), (4.3, 1.0)], "y", s * 1.1, s * 1.3, METAL, bevel=0.0)
cyl("AntennaTop", (-2.1, 0, 2.95), (-2.6, 0, 3.4), 0.025, METAL)
cyl("AntennaBelly", (-1.2, 0, 0.86), (-1.6, 0, 0.5), 0.025, METAL)

# U.S. ARMY on both sides of the tail boom
for s in (1, -1):
    cu = bpy.data.curves.new(f"Army{s}", "FONT")
    cu.body = "U.S. ARMY"
    cu.size = 0.36
    cu.extrude = 0.004
    cu.align_x = "CENTER"
    t = link(bpy.data.objects.new(f"ArmyText{s}", cu))
    t.location = (-4.9, s * 0.452, 2.16)
    t.rotation_euler = (math.radians(90), 0, 0 if s < 0 else math.radians(180))
    finish(t, [INK], smooth=False)

# ---------------------------------------------------------------- export model
bpy.ops.object.select_all(action="DESELECT")
for ob in PARTS:
    if ob.type == "FONT":
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        bpy.ops.object.convert(target="MESH")
        ob.select_set(False)
for ob in scene.objects:
    ob.select_set(ob is ROOT or ob.parent is not None)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "models", "uh60m.glb"), export_format="GLB",
                          use_selection=True, export_apply=True)
bpy.ops.object.select_all(action="DESELECT")

# ---------------------------------------------------------------- stage
ground_mat = bpy.data.materials.new("Concrete")
ground_mat.use_nodes = True
nt = ground_mat.node_tree
b = nt.nodes["Principled BSDF"]
nz = nt.nodes.new("ShaderNodeTexNoise")
nz.inputs["Scale"].default_value = 0.35
nz.inputs["Detail"].default_value = 10
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (0.11, 0.105, 0.095, 1)
ramp.color_ramp.elements[1].color = (0.2, 0.19, 0.17, 1)
nt.links.new(nz.outputs["Fac"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
b.inputs["Roughness"].default_value = 0.92
bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, 0))
ground = bpy.context.active_object
ground.data.materials.append(ground_mat)
# a painted landing circle and slab joints for scale
paint = material("Paint", (0.6, 0.55, 0.38), 0.7)
bpy.ops.mesh.primitive_circle_add(vertices=64, radius=9.5, fill_type="NOTHING", location=(1.5, 0, 0.005))
ring = bpy.context.active_object
bpy.ops.object.convert(target="CURVE")
ring.data.bevel_depth = 0.12
ring.scale.z = 0.02
ring.data.materials.append(paint)
for i in range(-6, 7):
    for horiz in (True, False):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(i * 6 if not horiz else 0, i * 6 if horiz else 0, 0.003))
        j = bpy.context.active_object
        j.scale = (80, 0.04, 1) if horiz else (0.04, 80, 1)
        j.data.materials.append(INTERIOR)

world = bpy.data.worlds.new("Sky")
scene.world = world
world.use_nodes = True
wn = world.node_tree
sky = wn.nodes.new("ShaderNodeTexSky")
sky.sky_type = "NISHITA"
sky.sun_disc = False
sky.sun_elevation = math.radians(40)
sky.air_density = 1.2
sky.dust_density = 1.5
bg = wn.nodes["Background"]
bg.inputs["Strength"].default_value = 0.22
wn.links.new(sky.outputs["Color"], bg.inputs["Color"])

sun_data = bpy.data.lights.new("Sun", "SUN")
sun_data.energy = 4.2
sun_data.angle = math.radians(1.5)
sun_data.color = (1.0, 0.93, 0.82)
sun = link(bpy.data.objects.new("Sun", sun_data))
sun.rotation_mode = "QUATERNION"

def aim_sun(az, el):
    v = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
    sun.rotation_quaternion = (-v).to_track_quat("-Z", "Y")
    sky.sun_rotation = az + math.pi / 2

target = link(bpy.data.objects.new("CamTarget", None))
cam_data = bpy.data.cameras.new("Cam")
cam = link(bpy.data.objects.new("Cam", cam_data))
scene.camera = cam
tt = cam.constraints.new("TRACK_TO")
tt.target = target
tt.track_axis = "TRACK_NEGATIVE_Z"
tt.up_axis = "UP_Y"

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 80
scene.cycles.use_denoising = True
scene.render.resolution_x = 1600
scene.render.resolution_y = 900
scene.render.image_settings.file_format = "PNG"
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    pass

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "models", "uh60m.blend"))

def shot(fname, cam_dir_az, cam_el, dist, look_at, ortho=None, lens=50, sun_az=-1.4, sun_el=0.7, lift=0.0, rotor_spin=0.0):
    ROOT.location = (0, 0, lift)
    ROTOR.rotation_euler = (0, 0, rotor_spin)
    target.location = look_at
    d = Vector((math.cos(cam_el) * math.cos(cam_dir_az), math.cos(cam_el) * math.sin(cam_dir_az), math.sin(cam_el)))
    cam.location = Vector(look_at) + d * dist
    if ortho:
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = ortho
    else:
        cam_data.type = "PERSP"
        cam_data.lens = lens
    cam_data.clip_end = 1000
    aim_sun(sun_az, sun_el)
    scene.render.filepath = os.path.join(OUT, "renders", fname)
    bpy.ops.render.render(write_still=True)

if DO_RENDER:
    # 1: the game camera - angled top-down, orthographic, front-right three-quarter
    shot("uh60m_game_angle.png", math.radians(-42), math.radians(48), 80, (0.6, 0, 1.6), ortho=23,
         sun_az=math.radians(-70), sun_el=math.radians(42))
    # 2: side view in flight, like the reference photo
    shot("uh60m_side.png", math.radians(88), math.radians(-4), 40, (0.0, 0, 8.4), lens=58,
         sun_az=math.radians(60), sun_el=math.radians(38), lift=6.0, rotor_spin=math.radians(10))
print("DONE", OUT)
