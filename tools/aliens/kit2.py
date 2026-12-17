# Detailed alien faction kit (second pass). Same design language as kit.py / docs/alien-faction-design.md,
# with a full detail layer: layered armor plates with gaps, vent banks, cooling rings, pistons,
# sensor lenses, hover pads and red glow only underneath and in openings.
# Units are meters. +X is forward, +Z is up. Every builder returns its root empty.
import bpy, bmesh, math, random
from mathutils import Vector

scene = None
M = {}

def init(sc):
    global scene
    scene = sc
    def armor(name, base, rough, metal, edge):
        m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.5; ramp.color_ramp.elements[1].position = 0.58
        ramp.color_ramp.elements[0].color = (*base, 1); ramp.color_ramp.elements[1].color = (*edge, 1)
        nt.links.new(geo.outputs["Pointiness"], ramp.inputs["Fac"]); nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
        nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 9; nz.inputs["Detail"].default_value = 10
        mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value = rough - 0.1; mr.inputs["To Max"].default_value = rough + 0.12
        nt.links.new(nz.outputs["Fac"], mr.inputs["Value"]); nt.links.new(mr.outputs["Result"], b.inputs["Roughness"])
        b.inputs["Metallic"].default_value = metal
        return m
    def flat(name, base, rough, metal):
        m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*base, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
        return m
    def glow(name, strength):
        m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (0.04, 0, 0, 1)
        b.inputs["Emission Color"].default_value = (1.0, 0.07, 0.025, 1); b.inputs["Emission Strength"].default_value = strength
        return m
    M["armor"] = armor("Armor", (0.018, 0.019, 0.023), 0.42, 0.4, (0.085, 0.088, 0.096))
    M["plate"] = armor("ArmorPlate", (0.026, 0.027, 0.032), 0.36, 0.45, (0.1, 0.1, 0.11))
    M["mech"] = armor("Mech", (0.055, 0.055, 0.06), 0.34, 0.85, (0.16, 0.16, 0.17))
    M["dark"] = flat("Recess", (0.006, 0.006, 0.007), 0.7, 0.2)
    M["visor"] = flat("Visor", (0.004, 0.004, 0.005), 0.06, 0.7)
    M["glow"] = glow("Glow", 18)
    M["glowsoft"] = glow("GlowSoft", 6)

def _finish(ob, mat, parent, bevel=0.0, segs=2):
    ob.data.materials.append(M[mat])
    for p in ob.data.polygons:
        p.use_smooth = True
    if bevel:
        b = ob.modifiers.new("Bevel", "BEVEL"); b.width = bevel; b.segments = segs
        b.limit_method = "ANGLE"; b.angle_limit = math.radians(35); b.harden_normals = True
        ob.modifiers.new("WN", "WEIGHTED_NORMAL").keep_sharp = True
    ob.parent = parent
    return ob

def _obj(name, bm):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    return ob

def prism(name, pts, axis, a0, a1, mat, parent, bevel=0.02):
    bm = bmesh.new()
    P = {"y": lambda u, v, w: (u, w, v), "z": lambda u, v, w: (u, v, w), "x": lambda u, v, w: (w, u, v)}[axis]
    lo = [bm.verts.new(P(u, v, a0)) for u, v in pts]; hi = [bm.verts.new(P(u, v, a1)) for u, v in pts]
    bm.faces.new(lo); bm.faces.new(hi[::-1])
    for i in range(len(pts)):
        bm.faces.new((lo[i], lo[(i + 1) % len(pts)], hi[(i + 1) % len(pts)], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _finish(_obj(name, bm), mat, parent, bevel)

def box(name, c, s, mat, parent, bevel=0.02, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * s[0], v.co.y * s[1], v.co.z * s[2]))
    ob = _obj(name, bm); ob.location = c; ob.rotation_euler = rot
    return _finish(ob, mat, parent, bevel)

def beam(name, p0, p1, w, h, mat, parent, bevel=0.02, offset=(0, 0, 0)):
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * d.length, v.co.y * w, v.co.z * h))
    ob = _obj(name, bm); ob.rotation_mode = "QUATERNION"; ob.rotation_quaternion = d.to_track_quat("X", "Z")
    ob.location = (p0 + p1) / 2 + Vector(offset)
    return _finish(ob, mat, parent, bevel)

def cyl(name, p0, p1, r, mat, parent, verts=12, r2=None, bevel=0.0):
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
    ob = _obj(name, bm); ob.rotation_mode = "QUATERNION"; ob.rotation_quaternion = d.to_track_quat("Z", "Y"); ob.location = (p0 + p1) / 2
    return _finish(ob, mat, parent, bevel)

def empty(name, loc=(0, 0, 0), parent=None, rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None); scene.collection.objects.link(e); e.location = loc; e.rotation_euler = rot; e.parent = parent
    return e

# ------------------------------------------------------------------ detail helpers
def vents(name, c, length, width, n, depth, mat, parent, along="x", glow_under=False):
    """A bank of n slats with dark gaps between, centered at c."""
    cx, cy, cz = c
    box(name + "Base", (cx, cy, cz), (length if along == "x" else width, width if along == "x" else length, depth * 0.5), "dark", parent, 0)
    step = length / n
    for i in range(n):
        o = -length / 2 + step * (i + 0.5)
        if along == "x":
            box(f"{name}S{i}", (cx + o, cy, cz + depth * 0.25), (step * 0.55, width * 0.96, depth), mat, parent, depth * 0.15)
        else:
            box(f"{name}S{i}", (cx, cy + o, cz + depth * 0.25), (width * 0.96, step * 0.55, depth), mat, parent, depth * 0.15)
    if glow_under:
        box(name + "Glow", (cx, cy, cz - depth * 0.3), (length * 0.9 if along == "x" else width * 0.8, width * 0.8 if along == "x" else length * 0.9, depth * 0.2), "glow", parent, 0)

def rings(name, p0, p1, r, n, mat, parent):
    p0, p1 = Vector(p0), Vector(p1)
    for i in range(n):
        t = (i + 0.5) / n; c = p0.lerp(p1, t); d = (p1 - p0).normalized() * (p1 - p0).length / n * 0.22
        cyl(f"{name}{i}", c - d, c + d, r, mat, parent, 12)

def bolts(name, p0, p1, n, size, parent):
    p0, p1 = Vector(p0), Vector(p1)
    for i in range(n):
        box(f"{name}{i}", tuple(p0.lerp(p1, (i + 0.5) / n)), (size, size, size), "mech", parent, size * 0.3)

def lenses(name, c, n, spacing, r, parent, axis="y"):
    for i in range(n):
        o = (i - (n - 1) / 2) * spacing
        p = Vector(c) + (Vector((0, o, 0)) if axis == "y" else Vector((o, 0, 0)))
        box(f"{name}{i}", tuple(p), (r, r, r * 0.4), "glow", parent, 0)

def leg(parent, s, hip, knee, ankle, foot, k, p):
    """Detailed reverse-knee leg."""
    hip, knee, ankle, foot = (Vector(q) for q in (hip, knee, ankle, foot))
    cyl(f"{p}Hip", hip + Vector((0, -0.1 * k, 0)), hip + Vector((0, 0.1 * k, 0)), 0.1 * k, "mech", parent, 14)
    cyl(f"{p}HipCap", hip + Vector((0, 0.1 * k * s, 0)), hip + Vector((0, 0.13 * k * s, 0)), 0.07 * k, "plate", parent, 6)
    beam(f"{p}Thigh", hip, knee, 0.13 * k, 0.15 * k, "mech", parent, 0.01 * k)
    beam(f"{p}ThighPlateA", hip.lerp(knee, 0.05), hip.lerp(knee, 0.55), 0.19 * k, 0.07 * k, "plate", parent, 0.012 * k, offset=(0.075 * k, 0, 0.03 * k))
    beam(f"{p}ThighPlateB", hip.lerp(knee, 0.58), hip.lerp(knee, 0.95), 0.17 * k, 0.06 * k, "armor", parent, 0.012 * k, offset=(0.07 * k, 0, 0.025 * k))
    cyl(f"{p}Knee", knee + Vector((0, -0.085 * k, 0)), knee + Vector((0, 0.085 * k, 0)), 0.085 * k, "mech", parent, 14)
    prism(f"{p}KneeCap", [(knee.x + 0.02 * k, knee.z + 0.1 * k), (knee.x + 0.2 * k, knee.z), (knee.x + 0.05 * k, knee.z - 0.12 * k)], "y", knee.y - 0.07 * k, knee.y + 0.07 * k, "plate", parent, 0.008 * k)
    beam(f"{p}Shin", knee, ankle, 0.11 * k, 0.12 * k, "mech", parent, 0.01 * k)
    beam(f"{p}ShinGuard", knee.lerp(ankle, 0.08), knee.lerp(ankle, 0.85), 0.17 * k, 0.06 * k, "plate", parent, 0.012 * k, offset=(-0.065 * k, 0, -0.035 * k))
    # hydraulic piston between thigh and shin
    cyl(f"{p}Piston", hip.lerp(knee, 0.35) + Vector((-0.06 * k, 0.09 * k * s, 0)), knee.lerp(ankle, 0.45) + Vector((0.05 * k, 0.09 * k * s, 0)), 0.025 * k, "mech", parent, 8)
    cyl(f"{p}PistonSleeve", hip.lerp(knee, 0.35) + Vector((-0.06 * k, 0.09 * k * s, 0)), hip.lerp(knee, 0.85) + Vector((-0.02 * k, 0.09 * k * s, 0)), 0.04 * k, "mech", parent, 8)
    cyl(f"{p}Ankle", ankle + Vector((0, -0.065 * k, 0)), ankle + Vector((0, 0.065 * k, 0)), 0.065 * k, "mech", parent, 12)
    beam(f"{p}Meta", ankle, foot + Vector((-0.05 * k, 0, 0.06 * k)), 0.095 * k, 0.095 * k, "mech", parent, 0.008 * k)
    fx, fy, fz = foot
    prism(f"{p}Foot", [(fx - 0.13 * k, fz), (fx + 0.17 * k, fz), (fx + 0.11 * k, fz + 0.08 * k), (fx - 0.09 * k, fz + 0.1 * k)], "y", fy - 0.1 * k, fy + 0.1 * k, "plate", parent, 0.01 * k)
    for t in (-1, 0, 1):
        prism(f"{p}Claw{t}", [(fx + 0.15 * k, fz), (fx + 0.33 * k, fz), (fx + 0.17 * k, fz + 0.055 * k)], "y", fy + t * 0.065 * k - 0.022 * k, fy + t * 0.065 * k + 0.022 * k, "mech", parent, 0.005 * k)
    prism(f"{p}Spur", [(fx - 0.1 * k, fz), (fx - 0.27 * k, fz), (fx - 0.1 * k, fz + 0.055 * k)], "y", fy - 0.025 * k, fy + 0.025 * k, "mech", parent, 0.005 * k)

# ------------------------------------------------------------------ units
def trooper(leader=False):
    k = 1.05; S = lambda q: tuple(v * k for v in q)
    root = empty("Trooper"); g = root
    for s in (1, -1):
        leg(g, s, S((0, 0.15 * s, 1.02)), S((0.2, 0.17 * s, 0.62)), S((-0.16, 0.17 * s, 0.25)), S((0.04, 0.17 * s, 0.0)), k, f"L{s}")
    box("Pelvis", S((0, 0, 1.06)), S((0.3, 0.38, 0.16)), "mech", g, 0.015)
    for s in (1, -1):  # hip skirt plates
        prism(f"Tasset{s}", [S((-0.12, 0.95)), S((0.14, 0.97)), S((0.12, 1.12)), S((-0.13, 1.12))], "y", s * 0.19 * k, s * 0.24 * k, "plate", g, 0.01)
    prism("TassetFront", [S((0.14, 0.93)), S((0.2, 0.98)), S((0.17, 1.12)), S((0.12, 1.12))], "y", -0.1 * k, 0.1 * k, "plate", g, 0.008)
    prism("Torso", [S((-0.17, 1.12)), S((0.12, 1.12)), S((0.2, 1.48)), S((0.1, 1.74)), S((-0.18, 1.72)), S((-0.22, 1.38))], "y", -0.22 * k, 0.22 * k, "mech", g, 0.015)
    # layered chest: upper plate, two angled side plates, segmented abdomen
    prism("ChestUpper", [S((0.06, 1.52)), S((0.25, 1.55)), S((0.16, 1.77)), S((-0.02, 1.78))], "y", -0.17 * k, 0.17 * k, "plate", g, 0.014)
    for s in (1, -1):
        prism(f"ChestSide{s}", [S((0.0, 1.4)), S((0.22, 1.44)), S((0.2, 1.6)), S((-0.02, 1.62))], "y", s * 0.17 * k, s * 0.235 * k, "armor", g, 0.012)
        prism(f"Rib{s}", [S((-0.15, 1.2)), S((0.12, 1.2)), S((0.17, 1.38)), S((-0.19, 1.37))], "y", s * 0.2 * k, s * 0.26 * k, "plate", g, 0.012)
    for i, (z0, z1) in enumerate(((1.13, 1.21), (1.23, 1.31), (1.33, 1.4))):
        prism(f"Abs{i}", [S((-0.1, z0)), S((0.13 + i * 0.02, z0)), S((0.15 + i * 0.02, z1)), S((-0.1, z1))], "y", -0.13 * k, 0.13 * k, "plate", g, 0.008)
    box("Collar", S((0.02, 0, 1.79)), S((0.24, 0.3, 0.05)), "mech", g, 0.01)
    # pauldrons in two tiers with a small fin
    for s in (1, -1):
        prism(f"PauldronLow{s}", [S((-0.16, 1.56)), S((0.17, 1.58)), S((0.12, 1.74)), S((-0.21, 1.7))], "y", s * 0.25 * k, s * 0.45 * k, "plate", g, 0.012)
        prism(f"PauldronHigh{s}", [S((-0.12, 1.7)), S((0.12, 1.72)), S((0.08, 1.82)), S((-0.16, 1.79))], "y", s * 0.27 * k, s * 0.4 * k, "armor", g, 0.01)
        prism(f"PauldronFin{s}", [S((-0.14, 1.79)), S((0.02, 1.81)), S((-0.22, 1.93))], "y", s * 0.36 * k - 0.012, s * 0.36 * k + 0.012, "armor", g, 0.004)
    # sensor head: wedge, brow plate, cheek plates, three lenses underneath
    prism("Head", [S((-0.15, 1.78)), S((0.24, 1.8)), S((0.33, 1.87)), S((0.15, 1.98)), S((-0.17, 1.94))], "y", -0.14 * k, 0.14 * k, "armor", g, 0.012)
    prism("Brow", [S((0.05, 1.95)), S((0.3, 1.88)), S((0.33, 1.91)), S((0.12, 2.0))], "y", -0.11 * k, 0.11 * k, "plate", g, 0.006)
    for s in (1, -1):
        prism(f"Cheek{s}", [S((0.0, 1.79)), S((0.26, 1.81)), S((0.22, 1.9)), S((0.0, 1.92))], "y", s * 0.14 * k, s * 0.17 * k, "plate", g, 0.006)
    prism("Visor", [S((0.24, 1.81)), S((0.33, 1.87)), S((0.24, 1.9))], "y", -0.12 * k, 0.12 * k, "visor", g, 0.004)
    lenses("Lens", S((0.22, 0, 1.783)), 3, 0.07 * k, 0.04 * k, g)
    # back power unit with heat-sink fins and a vent bank glowing downward
    prism("Pack", [S((-0.38, 1.3)), S((-0.18, 1.28)), S((-0.18, 1.72)), S((-0.31, 1.77)), S((-0.42, 1.6))], "y", -0.17 * k, 0.17 * k, "armor", g, 0.012)
    for i in range(6):
        y = (-0.125 + i * 0.05) * k
        prism(f"Sink{i}", [S((-0.4, 1.45)), S((-0.28, 1.45)), S((-0.33, 1.7)), S((-0.43, 1.66))], "y", y - 0.008, y + 0.008, "mech", g, 0.002)
    vents("PackVent", S((-0.29, 0, 1.29)), 0.16 * k, 0.28 * k, 5, 0.02 * k, "mech", g, along="x", glow_under=True)
    box("BellyGlow", S((0, 0, 1.113)), S((0.16, 0.2, 0.012)), "glow", g, 0)
    # arms
    for s, side in ((-1, "R"), (1, "L")):
        sh = Vector(S((0.0, 0.36 * s, 1.63))); el = Vector(S((0.06, 0.38 * s, 1.32))); hand = Vector(S((0.36, 0.32 * s, 1.3)))
        cyl(f"Shoulder{side}", sh + Vector((0, -0.08 * s, 0)), sh + Vector((0, 0.08 * s, 0)), 0.085 * k, "mech", g, 12)
        beam(f"UpperArm{side}", sh, el, 0.11 * k, 0.11 * k, "mech", g, 0.008)
        beam(f"UpperArmPlate{side}", sh.lerp(el, 0.15), sh.lerp(el, 0.85), 0.13 * k, 0.05 * k, "plate", g, 0.008, offset=(0, 0.06 * k * s, 0))
        cyl(f"Elbow{side}", el + Vector((0, -0.07 * s, 0)), el + Vector((0, 0.07 * s, 0)), 0.07 * k, "mech", g, 12)
        beam(f"Forearm{side}", el, hand, 0.15 * k, 0.14 * k, "armor", g, 0.012)
        beam(f"ForearmPlate{side}", el.lerp(hand, 0.1), el.lerp(hand, 0.8), 0.17 * k, 0.05 * k, "plate", g, 0.01, offset=(0, 0, 0.07 * k))
    # rifle: receiver, shroud with cooling rings, muzzle glow, coil and power cell glowing underneath
    prism("Receiver", [S((0.12, 1.22)), S((0.5, 1.23)), S((0.54, 1.36)), S((0.14, 1.38))], "y", -0.39 * k, -0.24 * k, "armor", g, 0.01)
    prism("Shroud", [S((0.5, 1.25)), S((0.86, 1.265)), S((0.9, 1.31)), S((0.86, 1.34)), S((0.5, 1.35))], "y", -0.36 * k, -0.27 * k, "plate", g, 0.008)
    rings("CoolRing", S((0.56, -0.315, 1.3)), S((0.84, -0.315, 1.3)), 0.058 * k, 4, "mech", g)
    box("Muzzle", S((0.91, -0.315, 1.3)), S((0.012, 0.06, 0.04)), "glow", g, 0)
    box("Coil", S((0.62, -0.315, 1.243)), S((0.26, 0.05, 0.01)), "glow", g, 0)
    box("Cell", S((0.25, -0.315, 1.2)), S((0.14, 0.1, 0.06)), "mech", g, 0.006)
    box("CellGlow", S((0.25, -0.315, 1.168)), S((0.1, 0.07, 0.006)), "glow", g, 0)
    for t in (-1, 0, 1):
        beam(f"Claw{t}", S((0.36, 0.32 + 0.035 * t, 1.3)), S((0.49, 0.32 + 0.05 * t, 1.21)), 0.03 * k, 0.035 * k, "mech", g, 0.004)
    if leader:
        prism("CommandFin", [S((-0.22, 1.8)), S((0.05, 1.82)), S((-0.36, 2.42))], "y", 0.31 * k, 0.35 * k, "plate", g, 0.006)
        cyl("Antenna1", S((-0.3, -0.12, 1.75)), S((-0.36, -0.12, 2.3)), 0.008 * k, "mech", g, 6)
        cyl("Antenna2", S((-0.3, -0.05, 1.75)), S((-0.34, -0.05, 2.15)), 0.008 * k, "mech", g, 6)
        prism("Cannon", [S((0.06, 1.2)), S((0.74, 1.22)), S((0.78, 1.29)), S((0.52, 1.42)), S((0.08, 1.42))], "y", 0.25 * k, 0.44 * k, "plate", g, 0.012)
        rings("CannonRing", S((0.48, 0.345, 1.3)), S((0.72, 0.345, 1.3)), 0.08 * k, 3, "mech", g)
        box("CannonPort", S((0.79, 0.345, 1.28)), S((0.012, 0.1, 0.06)), "glow", g, 0)
        box("CannonCell", S((0.4, 0.345, 1.195)), S((0.26, 0.11, 0.012)), "glow", g, 0)
        for s in (1, -1):  # back cape plates
            prism(f"Cape{s}", [S((-0.42, 1.05)), S((-0.3, 1.05)), S((-0.3, 1.62)), S((-0.4, 1.62))], "y", s * 0.06 * k, s * 0.2 * k, "plate", g, 0.008)
    return root

def drone_recon():
    root = empty("ReconDrone"); g = root
    prism("Hull", [(0.85, 0), (-0.45, 0.62), (-0.25, 0), (-0.45, -0.62)], "z", -0.08, 0.08, "armor", g, 0.02)
    prism("Top", [(0.65, 0), (-0.25, 0.38), (-0.38, 0), (-0.25, -0.38)], "z", 0.08, 0.16, "plate", g, 0.015)
    prism("Spine", [(0.45, 0), (-0.2, 0.1), (-0.32, 0), (-0.2, -0.1)], "z", 0.16, 0.23, "armor", g, 0.01)
    box("SensorTurret", (0.35, 0, -0.14), (0.2, 0.16, 0.12), "mech", g, 0.015)
    box("SensorLens", (0.46, 0, -0.15), (0.02, 0.09, 0.06), "visor", g, 0)
    box("SensorGlow", (0.35, 0, -0.205), (0.12, 0.09, 0.008), "glow", g, 0)
    for sx, sy in ((0.2, 0.36), (0.2, -0.36), (-0.35, 0.42), (-0.35, -0.42)):
        cyl(f"Thruster{sx}{sy}", (sx, sy, -0.12), (sx, sy, 0.02), 0.09, "mech", g, 10)
        cyl(f"ThrusterGlow{sx}{sy}", (sx, sy, -0.13), (sx, sy, -0.12), 0.065, "glow", g, 10)
    for s in (1, -1):
        prism(f"Fin{s}", [(-0.25, 0.08), (-0.5, 0.08), (-0.6, 0.32)], "y", s * 0.2 - 0.012, s * 0.2 + 0.012, "plate", g, 0.004)
    cyl("Antenna", (-0.15, 0.05, 0.2), (-0.3, 0.05, 0.55), 0.008, "mech", g, 6)
    return root

def drone_attack():
    root = empty("AttackDrone"); g = root
    prism("Hull", [(1.5, 0), (-0.9, 1.25), (-0.55, 0), (-0.9, -1.25)], "z", -0.14, 0.14, "armor", g, 0.04)
    prism("Dorsal", [(1.15, 0), (-0.45, 0.6), (-0.7, 0), (-0.45, -0.6)], "z", 0.14, 0.32, "plate", g, 0.03)
    prism("DorsalRidge", [(0.7, 0), (-0.4, 0.18), (-0.6, 0), (-0.4, -0.18)], "z", 0.32, 0.44, "armor", g, 0.02)
    prism("Visor", [(1.1, 0), (1.42, 0), (1.15, 0.12)], "y", -0.2, 0.2, "visor", g, 0.01)
    for s in (1, -1):
        y = 0.75 * s
        box(f"GunPod{s}", (0.35, y, -0.3), (1.2, 0.26, 0.22), "plate", g, 0.025)
        cyl(f"Barrel{s}", (0.9, y, -0.3), (1.45, y, -0.3), 0.06, "mech", g, 10)
        rings(f"GunRing{s}", (0.95, y, -0.3), (1.35, y, -0.3), 0.085, 3, "mech", g)
        box(f"GunPort{s}", (1.46, y, -0.3), (0.012, 0.08, 0.08), "glow", g, 0)
        box(f"GunCell{s}", (0.3, y, -0.415), (0.8, 0.16, 0.01), "glow", g, 0)
        cyl(f"Nacelle{s}", (-0.55, 0.95 * s, -0.25), (-0.55, 0.95 * s, 0.05), 0.2, "mech", g, 12)
        cyl(f"NacelleGlow{s}", (-0.55, 0.95 * s, -0.265), (-0.55, 0.95 * s, -0.25), 0.15, "glow", g, 12)
        prism(f"Fin{s}", [(-0.4, 0.14), (-0.9, 0.14), (-1.1, 0.7)], "y", s * 0.4 - 0.02, s * 0.4 + 0.02, "plate", g, 0.006)
    vents("BellyVent", (0.0, 0, -0.16), 0.9, 0.5, 6, 0.03, "mech", g, along="x", glow_under=True)
    return root

def walker():
    root = empty("Walker"); g = root; k = 4.2; dz = -0.45
    for s in (1, -1):
        leg(g, s, (-0.3, 1.45 * s, 3.4), (0.9, 1.6 * s, 2.15), (-0.7, 1.6 * s, 0.85), (0.2, 1.6 * s, 0.0), k, f"WL{s}")
        cyl(f"WPistonA{s}", (-0.05, 1.3 * s, 3.1), (0.75, 1.38 * s, 2.35), 0.09, "mech", g, 8)
        cyl(f"WPistonB{s}", (0.7, 1.85 * s, 1.95), (-0.5, 1.85 * s, 1.0), 0.08, "mech", g, 8)
    Z = lambda q: [(x, z + dz) for x, z in q]
    prism("HullCore", Z([(-2.0, 3.5), (1.5, 3.5), (2.3, 4.15), (1.6, 4.95), (-1.5, 5.05), (-2.3, 4.3)]), "y", -1.15, 1.15, "mech", g, 0.04)
    # glacis split into upper and lower plates
    prism("GlacisLow", Z([(1.1, 3.95), (2.45, 4.15), (2.1, 4.5), (1.0, 4.45)]), "y", -1.05, 1.05, "plate", g, 0.04)
    prism("GlacisHigh", Z([(1.0, 4.52), (2.05, 4.57), (1.7, 5.05), (0.9, 5.05)]), "y", -1.0, 1.0, "armor", g, 0.04)
    # deck in three panels with gaps
    for i, (x0, x1) in enumerate(((-1.55, -0.75), (-0.7, 0.1), (0.15, 0.85))):
        prism(f"Deck{i}", Z([(x0, 4.95), (x1, 4.95), (x1, 5.18), (x0, 5.2)]), "y", -1.08, 1.08, "plate", g, 0.04)
    prism("Rear", Z([(-2.45, 4.25), (-2.0, 3.45), (-1.6, 3.45), (-1.6, 5.0), (-1.75, 5.0)]), "y", -1.0, 1.0, "armor", g, 0.05)
    for s in (1, -1):
        prism(f"Skirt{s}", Z([(-2.1, 3.55), (1.6, 3.55), (2.2, 4.1), (1.6, 4.85), (-1.5, 4.9), (-2.2, 4.3)]), "y", s * 1.15, s * 1.3, "plate", g, 0.05)
        bolts(f"SkirtBolt{s}", (-1.6, s * 1.32, 3.75 + dz), (1.4, s * 1.32, 3.75 + dz), 7, 0.07, g)
        prism(f"SkirtUpper{s}", Z([(-1.3, 4.6), (1.3, 4.6), (1.1, 4.9), (-1.2, 4.95)]), "y", s * 1.0, s * 1.2, "armor", g, 0.03)
    # missile pod on the back: a box with a grid of dark tubes
    box("MissilePod", (-1.0, 0, 5.45 + dz), (1.1, 1.3, 0.5), "armor", g, 0.04)
    for i in range(3):
        for j in range(4):
            cyl(f"Tube{i}{j}", (-1.2 + i * 0.22, -0.45 + j * 0.3, 5.66 + dz), (-1.2 + i * 0.22, -0.45 + j * 0.3, 5.72 + dz), 0.08, "dark", g, 8)
    # sensor head with visor, side pods and a short mast
    prism("Head", Z([(1.7, 4.3), (2.8, 4.35), (3.05, 4.55), (2.5, 4.8), (1.7, 4.75)]), "y", -0.45, 0.45, "armor", g, 0.04)
    prism("HeadBrow", Z([(2.2, 4.72), (2.95, 4.55), (3.02, 4.62), (2.4, 4.85)]), "y", -0.38, 0.38, "plate", g, 0.02)
    prism("Visor", Z([(2.75, 4.37), (3.05, 4.55), (2.8, 4.65)]), "y", -0.38, 0.38, "visor", g, 0.01)
    lenses("HeadLens", (2.55, 0, 4.315 + dz), 4, 0.2, 0.09, g)
    for s in (1, -1):
        box(f"SensorPod{s}", (2.1, 0.55 * s, 4.65 + dz), (0.45, 0.18, 0.22), "plate", g, 0.02)
    cyl("Mast", (1.8, -0.2, 4.8 + dz), (1.6, -0.2, 5.6 + dz), 0.025, "mech", g, 6)
    # twin bolt cannons: housings, shrouds, cooling rings, muzzle brakes
    for s in (1, -1):
        y = 1.9 * s
        prism(f"GunHouse{s}", Z([(-0.9, 4.05), (1.4, 4.05), (1.7, 4.3), (1.4, 4.75), (-0.8, 4.75)]), "y", y - 0.32, y + 0.32, "plate", g, 0.04)
        prism(f"GunTop{s}", Z([(-0.6, 4.75), (1.1, 4.75), (0.9, 4.9), (-0.5, 4.9)]), "y", y - 0.24, y + 0.24, "armor", g, 0.02)
        prism(f"Barrel{s}", Z([(1.4, 4.25), (3.5, 4.28), (3.55, 4.38), (3.5, 4.5), (1.4, 4.55)]), "y", y - 0.14, y + 0.14, "mech", g, 0.02)
        rings(f"GunRing{s}", (1.6, y, 4.39 + dz), (3.2, y, 4.39 + dz), 0.2, 4, "mech", g)
        box(f"Brake{s}", (3.62, y, 4.39 + dz), (0.22, 0.34, 0.3), "plate", g, 0.02)
        box(f"Muzzle{s}", (3.74, y, 4.39 + dz), (0.02, 0.18, 0.13), "glow", g, 0)
        box(f"GunCell{s}", (0.4, y, 4.03 + dz), (1.4, 0.32, 0.03), "glow", g, 0)
        prism(f"Fin{s}", Z([(-1.4, 5.15), (-0.5, 5.2), (-1.8, 5.65)]), "y", s * 0.5 - 0.05, s * 0.5 + 0.05, "armor", g, 0.015)
    vents("BellyVentA", (0.4, 0, 3.47 + dz), 1.6, 1.4, 7, 0.06, "mech", g, along="x", glow_under=True)
    vents("BellyVentB", (-1.3, 0, 3.47 + dz), 0.9, 1.4, 4, 0.06, "mech", g, along="x", glow_under=True)
    box("RearVent", (-2.25, 0, 3.6 + dz), (0.3, 1.4, 0.03), "glow", g, 0)
    return root

def carrier():
    """Troop carrier: a low hovering slab, ~10 m."""
    root = empty("Carrier"); g = root; h = 1.3
    plan = [(5.2, 0), (3.6, 1.9), (-4.6, 1.9), (-5.0, 1.4), (-5.0, -1.4), (-4.6, -1.9), (3.6, -1.9)]
    prism("Hull", plan, "z", h, h + 1.2, "armor", g, 0.06)
    prism("Belly", [(4.8, 0), (3.4, 1.6), (-4.4, 1.6), (-4.7, 1.2), (-4.7, -1.2), (-4.4, -1.6), (3.4, -1.6)], "z", h - 0.3, h, "mech", g, 0.04)
    for i, (x0, x1) in enumerate(((-4.4, -2.2), (-2.1, 0.1), (0.2, 2.4))):
        prism(f"DeckPlate{i}", [(x1, 1.5), (x0, 1.5), (x0, -1.5), (x1, -1.5)], "z", h + 1.2, h + 1.38, "plate", g, 0.04)
    prism("Bow", [(5.0, 0), (3.5, 1.4), (2.5, 1.4), (2.5, -1.4), (3.5, -1.4)], "z", h + 1.2, h + 1.5, "plate", g, 0.04)
    for s in (1, -1):
        prism(f"Skirt{s}", [(-4.6, h - 0.1), (3.4, h - 0.1), (4.0, h + 0.5), (3.5, h + 1.15), (-4.4, h + 1.15)], "y", s * 1.9, s * 2.1, "plate", g, 0.05)
        bolts(f"SkirtBolt{s}", (-4.0, s * 2.12, h + 0.25), (3.0, s * 2.12, h + 0.25), 9, 0.08, g)
        vents(f"SideVent{s}", (-2.6, s * 1.6, h + 1.42), 1.4, 0.35, 5, 0.05, "mech", g)
    # small turret up front
    box("TurretBase", (1.6, 0, h + 1.6), (1.2, 1.0, 0.35), "armor", g, 0.04)
    prism("Turret", [(1.0, h + 1.75), (2.3, h + 1.8), (2.5, h + 2.0), (1.2, h + 2.15)], "y", -0.45, 0.45, "plate", g, 0.03)
    for s in (1, -1):
        cyl(f"TurretBarrel{s}", (2.3, 0.18 * s, h + 1.93), (3.6, 0.18 * s, h + 1.93), 0.06, "mech", g, 8)
        box(f"TurretPort{s}", (3.61, 0.18 * s, h + 1.93), (0.01, 0.09, 0.09), "glow", g, 0)
    prism("Visor", [(4.6, h + 0.7), (5.15, h + 0.75), (4.7, h + 1.05)], "y", -0.6, 0.6, "visor", g, 0.01)
    # rear ramp outline and hover pads underneath
    prism("Ramp", [(-5.0, h + 0.1), (-4.85, h + 0.1), (-4.85, h + 1.1), (-5.0, h + 1.1)], "y", -1.1, 1.1, "plate", g, 0.02)
    box("RampGlow", (-5.02, 0, h + 0.12), (0.03, 2.0, 0.06), "glow", g, 0)
    for x in (3.0, -3.4):
        for s in (1, -1):
            cyl(f"Pad{x}{s}", (x, 1.15 * s, h - 0.55), (x, 1.15 * s, h - 0.25), 0.55, "mech", g, 16)
            cyl(f"PadGlow{x}{s}", (x, 1.15 * s, h - 0.57), (x, 1.15 * s, h - 0.55), 0.42, "glow", g, 16)
    box("BellyGlow", (0, 0, h - 0.32), (6.0, 1.2, 0.02), "glowsoft", g, 0)
    return root

def fighter():
    """Blade-shaped fighter, ~16 m, shown in flight."""
    root = empty("Fighter", (0, 0, 3.0)); g = root
    wing = [(4.5, 0), (-2.5, 7.8), (-4.2, 7.6), (-3.2, 3.2), (-5.6, 2.2), (-5.6, -2.2), (-3.2, -3.2), (-4.2, -7.6), (-2.5, -7.8)]
    prism("Wing", wing, "z", -0.12, 0.12, "armor", g, 0.04)
    prism("WingPlate", [(3.2, 0), (-2.3, 6.4), (-3.3, 6.2), (-2.8, 1.5), (-2.8, -1.5), (-3.3, -6.2), (-2.3, -6.4)], "z", 0.12, 0.2, "plate", g, 0.03)
    prism("Spine", [(8.0, 0), (5.5, 0.85), (-5.0, 1.1), (-6.2, 0.7), (-6.2, -0.7), (-5.0, -1.1), (5.5, -0.85)], "z", -0.3, 0.45, "armor", g, 0.05)
    prism("SpineTop", [(6.5, 0), (4.5, 0.55), (-3.5, 0.7), (-4.5, 0), (-3.5, -0.7), (4.5, -0.55)], "z", 0.45, 0.75, "plate", g, 0.04)
    prism("Visor", [(6.4, 0.45), (8.05, 0.0), (6.6, 0.62)], "y", -0.5, 0.5, "visor", g, 0.01)
    for s in (1, -1):
        cyl(f"Engine{s}", (-6.4, 1.05 * s, 0.05), (-2.5, 1.05 * s, 0.05), 0.55, "mech", g, 12)
        cyl(f"Nozzle{s}", (-6.55, 1.05 * s, 0.05), (-6.4, 1.05 * s, 0.05), 0.45, "glow", g, 12)
        box(f"WeaponPod{s}", (0.4, 3.6 * s, -0.3), (3.2, 0.32, 0.3), "plate", g, 0.03)
        box(f"WeaponTip{s}", (2.02, 3.6 * s, -0.3), (0.02, 0.18, 0.16), "glow", g, 0)
        prism(f"Fin{s}", [(-3.0, 0.4), (-5.4, 0.4), (-6.0, 2.0)], "y", s * 1.9 - 0.05, s * 1.9 + 0.05, "plate", g, 0.01)
    for s in (1, -1):
        prism(f"Canard{s}", [(4.6, 0.8 * s), (3.3, 2.6 * s), (2.6, 2.5 * s), (3.0, 0.8 * s)], "z", 0.0, 0.1, "plate", g, 0.01)
    box("BellyGlow", (0.0, 0, -0.32), (7.0, 0.5, 0.02), "glow", g, 0)
    return root

def warship():
    """Alien warship riding low in the water, ~150 m."""
    root = empty("Warship"); g = root
    hull = [(76, 0), (55, 9), (-60, 11), (-74, 8), (-74, -8), (-60, -11), (55, -9)]
    prism("Hull", hull, "z", -2, 7, "armor", g, 0.4)
    prism("HullUpper", [(60, 0), (45, 6.5), (-55, 8), (-66, 5), (-66, -5), (-55, -8), (45, -6.5)], "z", 7, 10, "plate", g, 0.3)
    for i, (x0, x1, w, z0, z1) in enumerate(((-30, 18, 6.5, 10, 17), (-22, 8, 4.8, 17, 23), (-16, 0, 3.2, 23, 28))):
        prism(f"Tier{i}", [(x1 + 4, 0), (x1, w), (x0, w), (x0 - 3, 0), (x0, -w), (x1, -w)], "z", z0, z1, "plate" if i % 2 == 0 else "armor", g, 0.25)
    prism("Spire", [(-6, 0), (-9, 1.2), (-12, 0), (-9, -1.2)], "z", 28, 44, "armor", g, 0.12)
    prism("Visor", [(18, 13), (22.5, 10), (22, 15)], "y", -5.5, 5.5, "visor", g, 0.05)
    for x in (38, 26, -44):
        box(f"TurretBase{x}", (x, 0, 11), (7, 6, 2), "mech", g, 0.2)
        rot = 0 if x > 0 else math.pi
        tur = empty(f"Turret{x}", (x, 0, 12.4), g, (0, 0, rot))
        prism(f"TurretHouse{x}", [(-3, 0), (3.5, 0), (4.5, 1.6), (-2.5, 2.2)], "y", -2.6, 2.6, "plate", tur, 0.15)
        for s in (1, -1):
            cyl(f"TBarrel{x}{s}", (4, 1.0 * s, 1.0), (13, 1.0 * s, 1.0), 0.38, "mech", tur, 10)
            box(f"TPort{x}{s}", (13.05, 1.0 * s, 1.0), (0.08, 0.5, 0.5), "glow", tur, 0)
    for x in range(-58, -48, 3):  # missile cells
        for y in (-4.5, -1.5, 1.5, 4.5):
            box(f"Cell{x}{y}", (x, y, 10.05), (2.2, 2.2, 0.2), "dark", g, 0)
    for s in (1, -1):
        box(f"Waterline{s}", (-2, s * 10.4, 0.4), (120, 0.3, 0.5), "glow", g, 0)
        vents(f"FlankVent{s}", (-38, s * 8.6, 9.4), 16, 1.2, 8, 0.3, "mech", g)
    return root

def drop_pod():
    root = empty("DropPod"); g = root
    bm = bmesh.new(); rings_ = []
    for z, r in ((0.0, 0.25), (0.9, 1.0), (4.2, 1.15), (5.3, 0.55)):
        rings_.append([bm.verts.new((r * math.cos(i * math.pi / 4 + math.pi / 8), r * math.sin(i * math.pi / 4 + math.pi / 8), z)) for i in range(8)])
    for a, b in zip(rings_, rings_[1:]):
        for i in range(8):
            bm.faces.new((a[i], a[(i + 1) % 8], b[(i + 1) % 8], b[i]))
    bm.faces.new(rings_[0][::-1]); bm.faces.new(rings_[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _finish(_obj("Core", bm), "mech", g, 0)  # dark core; the glow shows only through the petal gaps
    for i in range(4):
        a = i * math.pi / 2
        hinge = empty(f"Hinge{i}", (0, 0, 0.6), g, (0, 0, a))
        tilt = empty(f"Tilt{i}", parent=hinge, rot=(0, math.radians(-6), 0))
        seam = empty(f"Seam{i}", (0, 0, 0), hinge, (0, 0, math.pi / 4))
        box(f"SeamGlow{i}", (1.02, 0, 2.6), (0.05, 0.12, 3.4), "glow", seam, 0)
        prism(f"Panel{i}", [(0.35, -0.2), (1.3, 0.4), (1.45, 3.7), (0.9, 4.95), (0.35, 4.75)], "y", -0.62, 0.62, "armor", tilt, 0.05)
        prism(f"PanelOuter{i}", [(1.32, 0.7), (1.5, 0.85), (1.6, 3.3), (1.45, 3.55)], "y", -0.5, 0.5, "plate", tilt, 0.03)
        prism(f"PanelRib{i}", [(1.5, 0.9), (1.7, 1.1), (1.75, 3.1), (1.58, 3.3)], "y", -0.12, 0.12, "mech", tilt, 0.02)
        bolts(f"PanelBolt{i}", (1.62, -0.38, 1.0), (1.7, -0.38, 3.2), 4, 0.07, tilt)
        bolts(f"PanelBoltB{i}", (1.62, 0.38, 1.0), (1.7, 0.38, 3.2), 4, 0.07, tilt)
        box(f"Inner{i}", (0.25, 0, 2.3), (0.03, 0.8, 3.2), "glow", tilt, 0)
        beam(f"Claw{i}", (1.0, 0, 0.5), (2.2, 0, -0.2), 0.18, 0.14, "mech", hinge, 0.02)
    prism("Cap", [(-0.6, 5.2), (0.6, 5.2), (0.35, 5.75), (-0.35, 5.75)], "y", -0.6, 0.6, "plate", g, 0.04)
    cyl("CapAntenna", (0.2, 0, 5.75), (0.25, 0, 6.6), 0.02, "mech", g, 6)
    random.seed(4)
    for n in range(22):
        a = random.uniform(0, 6.28); r = random.uniform(2.3, 4.2); sz = random.uniform(0.15, 0.5)
        box(f"Rubble{n}", (math.cos(a) * r, math.sin(a) * r, sz * 0.25), (sz, sz * random.uniform(0.6, 1.2), sz * 0.35), "dark", g, 0.02,
            rot=(random.uniform(-0.6, 0.6), random.uniform(-0.6, 0.6), random.uniform(0, 3)))
    return root

def _clip_x(pts, x0, x1):
    """The part of a convex outline between x0 and x1 (Sutherland-Hodgman against two vertical lines)."""
    def cut(poly, keep, xc):
        out = []
        for i, a in enumerate(poly):
            b = poly[(i + 1) % len(poly)]
            ka, kb = keep(a[0]), keep(b[0])
            if ka:
                out.append(a)
            if ka != kb:
                t = (xc - a[0]) / (b[0] - a[0]); out.append((xc, a[1] + t * (b[1] - a[1])))
        return out
    return cut(cut(pts, lambda x: x >= x0, x0), lambda x: x <= x1, x1)

def _half_width(pts, x):
    """How far the outline reaches to each side at x (for ribs and light rows)."""
    ys = []
    for i, a in enumerate(pts):
        b = pts[(i + 1) % len(pts)]
        if (a[0] - x) * (b[0] - x) <= 0 and a[0] != b[0]:
            ys.append(a[1] + (x - a[0]) / (b[0] - a[0]) * (b[1] - a[1]))
    return (min(ys), max(ys)) if ys else (0.0, 0.0)

def mothership():
    """Mothership at 1:10 scale (the real thing is ~1.1 km long). Three hull sections (Bow, Mid, Stern, each under
    its own empty) so the game can break it apart as it falls. The underside carries the detail seen from the street:
    transverse ribs, two keels, armor plates, rows of red lights along the edges, drop bays, gun blisters, and the
    tether mount (an octagonal cone under the middle, its glowing tip is the lowest point of the ship)."""
    root = empty("Mothership", (0, 0, 20))
    SLAB = [(57, 0), (52, 30), (-52, 33), (-57, 26), (-57, -26), (-52, -33), (52, -30)]
    TIERA = [(44, 0), (40, 24), (-44, 26), (-48, 0), (-44, -26), (40, -24)]
    TIERB = [(28, 0), (24, 15), (-30, 16), (-34, 0), (-30, -16), (24, -15)]
    BRIDGE = [(10, 0), (6, 5), (-12, 5), (-14, 0), (-12, -5), (6, -5)]
    rnd = random.Random(7)
    for sec, x0, x1 in (("Bow", 19.3, 60), ("Mid", -18.7, 18.7), ("Stern", -60, -19.3)):
        g = empty(sec, (0, 0, 0), root)
        for nm, pts, z0, z1, mat, bev in (("Slab", SLAB, -3.5, 3.5, "armor", 0.3), ("TierA", TIERA, 3.5, 6, "plate", 0.25),
                                          ("TierB", TIERB, 6, 8.5, "armor", 0.2), ("Bridge", BRIDGE, 8.5, 11, "plate", 0.15)):
            part = _clip_x(pts, x0, x1)
            if len(part) >= 3:
                prism(f"{sec}{nm}", part, "z", z0, z1, mat, g, bev)
        # the seam between sections: a dark recess, so the joints read before the ship breaks
        for xs in (x0, x1):
            if abs(xs) < 30:
                lo, hi = _half_width(SLAB, xs)
                box(f"{sec}Seam{xs}", (xs, (lo + hi) / 2, 0), (0.5, hi - lo - 0.6, 7.2), "dark", g, 0)
        xa, xb = max(x0, -56), min(x1, 56)
        # transverse ribs every 6 m and armor plates between them
        x = xa + 2.5
        while x < xb - 1.5:
            lo, hi = _half_width(SLAB, x)
            beam(f"{sec}Rib{x:.0f}", (x, lo + 1.2, -3.9), (x, hi - 1.2, -3.9), 0.9, 0.8, "plate", g, 0.1)
            px = x + 3
            plo, phi = _half_width(SLAB, min(px + 2.5, 55.5)) if px > 0 else _half_width(SLAB, max(px - 2.5, -55.5))
            for y in range(int(max(lo, plo)) + 5, int(min(hi, phi)) - 6, 7):
                if rnd.random() < 0.7 and px + 2.4 < xb and px - 2.4 > xa:
                    box(f"{sec}Plate{x:.0f}_{y}", (px, y + 2, -3.72), (rnd.uniform(3.2, 4.6), rnd.uniform(3, 5.0), 0.35), "mech" if rnd.random() < 0.3 else "plate", g, 0.05)
            x += 6
        # two keels along the length
        for y in (-12, 12):
            beam(f"{sec}Keel{y}", (xa + 1, y, -4.4), (xb - 1, y, -4.4), 1.6, 1.4, "armor", g, 0.15)
            beam(f"{sec}KeelGlow{y}", (xa + 2, y, -5.12), (xb - 2, y, -5.12), 0.35, 0.06, "glowsoft", g, 0)
        # rows of red lights along both long edges, and a glowing strip around the underside rim
        x = xa + 1.5
        while x < xb - 1:
            lo, hi = _half_width(SLAB, x)
            for y in (lo + 2.2, hi - 2.2, lo + 5.5, hi - 5.5):
                box(f"{sec}Light{x:.0f}_{y:.0f}", (x, y, -3.58), (0.8, 0.8, 0.1), "glow", g, 0)
            x += 3
        part = _clip_x(SLAB, x0, x1)
        for i, a in enumerate(part):
            b = part[(i + 1) % len(part)]
            if abs(a[0] - b[0]) < 0.01 and abs(a[0]) < 30:
                continue                                # no rim across a seam
            c = Vector(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0)).normalized() * 1.0
            beam(f"{sec}Rim{i}", (a[0] - c.x, a[1] - c.y, -3.58), (b[0] - c.x, b[1] - c.y, -3.58), 0.3, 0.08, "glowsoft", g, 0)
    # drop bays fore and aft: a glowing well with a heavy frame
    for sec, x in (("Bow", 34), ("Stern", -34)):
        g = bpy.data.objects[sec]
        box(f"{sec}Bay", (x, 0, -3.62), (9, 6, 0.08), "glowsoft", g, 0)
        for dy in (-3.4, 3.4):
            beam(f"{sec}BayFrame{dy}", (x - 5, dy, -4.0), (x + 5, dy, -4.0), 0.8, 0.9, "plate", g, 0.08)
        for dx in (-5, 5):
            beam(f"{sec}BayFrameX{dx}", (x + dx, -3.8, -4.0), (x + dx, 3.8, -4.0), 0.8, 0.9, "plate", g, 0.08)
        # gun blisters on the corners of the section
        for y in (-20, 20):
            prism(f"{sec}Blister{y}", [(x - 3, y - 2), (x + 3, y - 2), (x + 4, y), (x + 3, y + 2), (x - 3, y + 2), (x - 4, y)], "z", -5.4, -3.5, "armor", g, 0.1)
            box(f"{sec}BlisterGlow{y}", (x + 4.05, y, -4.6), (0.08, 1.4, 0.5), "glow", g, 0)
    # the tether mount under the middle
    g = bpy.data.objects["Mid"]
    _shaft("MidMount", [(-3.5, 6.0), (-5.5, 4.2), (-7.5, 2.2), (-8.2, 1.4)], 8, "armor", g, math.pi / 8)
    for i in range(8):
        a = i * math.pi / 4 + math.pi / 8
        beam(f"MidMountStrut{i}", (7.5 * math.cos(a), 7.5 * math.sin(a), -3.7), (2.6 * math.cos(a), 2.6 * math.sin(a), -7.2), 0.5, 0.5, "plate", g, 0.05)
    cyl("MidMountRing", (0, 0, -6.4), (0, 0, -6.0), 3.6, "glowsoft", g, 16)
    cyl("MidMountTip", (0, 0, -8.35), (0, 0, -8.2), 1.2, "glow", g, 12)
    # top: a trench of greebles (seen from the skyline shots)
    for x in range(-40, 37, 8):
        sec = "Bow" if x > 19 else ("Stern" if x < -19 else "Mid")
        box(f"{sec}Greeble{x}", (x, 21 if x % 16 else -21, 6.4), (random.uniform(3, 6), random.uniform(2, 4), random.uniform(0.6, 1.6)), "mech", bpy.data.objects[sec], 0.05)
    return root

def _shaft(name, rings_, n, mat, parent, rot=0.0):
    """A closed tapered n-sided column through (z, radius) rings."""
    bm = bmesh.new(); R = []
    for z, r in rings_:
        R.append([bm.verts.new((r * math.cos(i * 2 * math.pi / n + rot), r * math.sin(i * 2 * math.pi / n + rot), z)) for i in range(n)])
    for a, b in zip(R, R[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(R[0][::-1]); bm.faces.new(R[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = _finish(_obj(name, bm), mat, parent, 0.03)
    for p in ob.data.polygons:  # faceted, not smooth: the faction is all hard angles
        p.use_smooth = False
    return ob

def spire():
    """Anti-air spire, ~19 m. Lands like a drop pod, anchors with four claws and shoots down aircraft
    with a twin emitter head. The head turns on the empty "SpireHead"; the guns elevate on "SpireGuns"."""
    root = empty("Spire"); g = root
    # foot: low octagonal plate sunk into the street, glowing seam underneath
    _shaft("Foot", [(0.0, 3.4), (0.5, 3.2), (0.8, 2.6)], 8, "mech", g, math.pi / 8)
    box("FootGlow", (0, 0, 0.04), (5.4, 5.4, 0.05), "glowsoft", g, 0, rot=(0, 0, math.pi / 4))
    # four anchor legs with claws driven into the ground
    for i in range(4):
        arm = empty(f"Anchor{i}", (0, 0, 0), g, (0, 0, i * math.pi / 2 + math.pi / 4))
        prism(f"AnchorArm{i}", [(1.6, 3.2), (2.4, 3.0), (4.6, 0.9), (4.9, 0.0), (4.2, 0.0), (3.6, 0.9)], "y", -0.35, 0.35, "plate", arm, 0.05)
        prism(f"AnchorRib{i}", [(2.3, 2.9), (2.6, 2.95), (4.5, 1.1), (4.2, 1.0)], "y", -0.12, 0.12, "mech", arm, 0.02)
        cyl(f"AnchorPiston{i}", (1.4, 0, 1.2), (3.3, 0, 1.9), 0.09, "mech", arm, 8)
        prism(f"AnchorClaw{i}", [(4.2, 0.05), (5.3, -0.4), (4.9, 0.25)], "y", -0.28, 0.28, "mech", arm, 0.02)
        box(f"AnchorGlow{i}", (4.4, 0, 0.12), (0.6, 0.3, 0.04), "glow", arm, 0)
    # tapered core column; a dark inner shaft shows through the gaps between the armor plates
    _shaft("Core", [(0.6, 1.5), (9.0, 1.05), (13.0, 0.8)], 6, "dark", g)
    for i in range(3):  # glowing seams in the three gaps
        seam = empty(f"SeamPivot{i}", (0, 0, 0), g, (0, 0, i * 2 * math.pi / 3 + math.pi / 3))
        box(f"Seam{i}", (1.2, 0, 4.8), (0.05, 0.1, 6.6), "glow", seam, 0, rot=(0, math.radians(-2.5), 0))
    for i in range(3):  # three long armor plates, each wrapping a third of the column
        pv = empty(f"PlatePivot{i}", (0, 0, 0), g, (0, 0, i * 2 * math.pi / 3))
        prism(f"Plate{i}", [(1.15, 0.9), (1.75, 1.4), (1.45, 8.2), (1.05, 10.4), (0.85, 9.6), (1.0, 1.4)], "y", -0.85, 0.85, "armor", pv, 0.05)
        prism(f"PlateOuter{i}", [(1.72, 2.0), (1.95, 2.3), (1.7, 6.8), (1.5, 7.0)], "y", -0.55, 0.55, "plate", pv, 0.03)
        bolts(f"PlateBolt{i}", (1.98, -0.4, 2.6), (1.76, -0.4, 6.4), 5, 0.08, pv)
        bolts(f"PlateBoltB{i}", (1.98, 0.4, 2.6), (1.76, 0.4, 6.4), 5, 0.08, pv)
        vents(f"PlateVent{i}", (1.4, 0, 9.0), 0.9, 0.55, 4, 0.05, "mech", pv, along="x")
    # collar: carries the head, glow under it
    _shaft("Collar", [(10.6, 1.25), (11.4, 1.55), (12.0, 1.35)], 6, "plate", g)
    box("CollarGlow", (0, 0, 10.55), (1.9, 1.9, 0.06), "glow", g, 0, rot=(0, 0, math.pi / 4))
    _shaft("Bearing", [(12.0, 1.0), (12.6, 1.0)], 12, "mech", g)
    # head
    head = empty("SpireHead", (0, 0, 12.6), g)
    prism("HeadHouse", [(-1.6, 0.0), (1.3, 0.0), (1.8, 0.7), (1.1, 1.9), (-1.2, 2.1), (-1.9, 1.0)], "y", -1.05, 1.05, "armor", head, 0.05)
    prism("HeadBrow", [(0.4, 1.9), (1.1, 1.88), (1.85, 0.75), (2.0, 0.95), (1.3, 2.05), (0.4, 2.15)], "y", -0.85, 0.85, "plate", head, 0.03)
    prism("HeadVisor", [(1.55, 0.55), (1.95, 0.8), (1.6, 1.15)], "y", -0.6, 0.6, "visor", head, 0.01)
    lenses("HeadLens", (1.62, 0, 0.42), 3, 0.32, 0.1, head)
    for s in (1, -1):
        box(f"HeadCheek{s}", (0.0, 1.1 * s, 0.9), (2.4, 0.18, 1.3), "plate", head, 0.03)
        vents(f"HeadVent{s}", (-0.9, 0.6 * s, 2.12), 0.9, 0.4, 4, 0.05, "mech", head, along="x")
        prism(f"Radar{s}", [(-1.4, 2.0), (-0.6, 2.0), (-1.2, 4.1), (-1.7, 4.0)], "y", s * 0.45 - 0.05, s * 0.45 + 0.05, "plate", head, 0.01)
        box(f"RadarTip{s}", (-1.45, s * 0.45, 4.03), (0.18, 0.04, 0.05), "glow", head, 0)
    # twin emitter guns on the head's sides, elevated 45 degrees for anti-air fire
    cradle = empty("SpireGuns", (0.2, 0, 1.1), head, (0, math.radians(-45), 0))
    for s in (1, -1):
        y = 1.55 * s
        box(f"GunTrunnion{s}", (0, 1.25 * s, 0), (0.5, 0.35, 0.5), "mech", cradle, 0.03)
        prism(f"GunBody{s}", [(-1.2, -0.32), (1.4, -0.3), (1.7, 0.0), (1.4, 0.32), (-1.0, 0.35)], "y", y - 0.3, y + 0.3, "plate", cradle, 0.04)
        cyl(f"GunBarrel{s}", (1.6, y, 0), (5.6, y, 0), 0.13, "mech", cradle, 10)
        rings(f"GunRing{s}", (2.2, y, 0), (4.4, y, 0), 0.18, 3, "mech", cradle)
        prism(f"GunBrake{s}", [(5.5, -0.2), (6.0, -0.15), (6.0, 0.15), (5.5, 0.2)], "y", y - 0.22, y + 0.22, "plate", cradle, 0.02)
        box(f"GunMuzzle{s}", (6.02, y, 0), (0.02, 0.18, 0.14), "glow", cradle, 0)
        box(f"GunCell{s}", (0.2, y, -0.33), (1.6, 0.36, 0.03), "glow", cradle, 0)
    # rubble thrown up when it landed
    random.seed(9)
    for n in range(26):
        a = random.uniform(0, 6.28); r = random.uniform(3.6, 6.0); sz = random.uniform(0.2, 0.6)
        box(f"Rubble{n}", (math.cos(a) * r, math.sin(a) * r, sz * 0.25), (sz, sz * random.uniform(0.6, 1.2), sz * 0.35), "dark", g, 0.02,
            rot=(random.uniform(-0.6, 0.6), random.uniform(-0.6, 0.6), random.uniform(0, 3)))
    return root
