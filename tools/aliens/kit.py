# Shared building kit for the alien machines (see docs/alien-faction-design.md).
# Every unit is built from the same chamfered prisms, beams and joints so the faction stays consistent.
# Units are meters. +X is forward, +Z is up. Legs are built under their own pivot so the game can swing them.
import bpy, bmesh, math
from mathutils import Vector

scene = None
M = {}

def init(sc):
    """Create the shared materials. Kept simple so they export cleanly to glTF."""
    global scene
    scene = sc
    def principled(name, base, rough, metal, emit=None, strength=0.0):
        m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*base, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
        if emit:
            b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = strength
        return m
    M["armor"] = principled("AlienArmor", (0.022, 0.023, 0.027), 0.45, 0.4)
    M["mech"] = principled("AlienMech", (0.06, 0.06, 0.066), 0.38, 0.8)
    M["visor"] = principled("AlienVisor", (0.005, 0.005, 0.006), 0.1, 0.6)
    M["glow"] = principled("AlienGlow", (0.04, 0.0, 0.0), 0.5, 0.0, (1.0, 0.07, 0.025), 12)

def _finish(ob, mat, parent, bevel=0.0):
    ob.data.materials.append(M[mat])
    for p in ob.data.polygons:
        p.use_smooth = True
    if bevel:
        b = ob.modifiers.new("Bevel", "BEVEL"); b.width = bevel; b.segments = 2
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

def cyl(name, p0, p1, r, mat, parent, verts=10):
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=d.length)
    ob = _obj(name, bm); ob.rotation_mode = "QUATERNION"; ob.rotation_quaternion = d.to_track_quat("Z", "Y"); ob.location = (p0 + p1) / 2
    return _finish(ob, mat, parent)

def empty(name, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None); scene.collection.objects.link(e); e.location = loc; e.parent = parent
    return e

def leg(parent, s, hip, knee, ankle, foot, k, p):
    """Reverse-knee leg, all parts under `parent` (the leg pivot, placed at the hip)."""
    hip, knee, ankle, foot = (Vector(q) for q in (hip, knee, ankle, foot))
    cyl(f"{p}HipJoint", hip + Vector((0, -0.09 * k, 0)), hip + Vector((0, 0.09 * k, 0)), 0.09 * k, "mech", parent, 12)
    beam(f"{p}Thigh", hip, knee, 0.13 * k, 0.15 * k, "mech", parent, 0.01 * k)
    beam(f"{p}ThighPlate", hip, knee, 0.18 * k, 0.07 * k, "armor", parent, 0.012 * k, offset=(0.07 * k, 0, 0.02 * k))
    cyl(f"{p}Knee", knee + Vector((0, -0.08 * k, 0)), knee + Vector((0, 0.08 * k, 0)), 0.08 * k, "mech", parent, 12)
    beam(f"{p}Shin", knee, ankle, 0.11 * k, 0.12 * k, "mech", parent, 0.01 * k)
    beam(f"{p}ShinGuard", knee, ankle, 0.16 * k, 0.06 * k, "armor", parent, 0.012 * k, offset=(-0.06 * k, 0, -0.03 * k))
    cyl(f"{p}Ankle", ankle + Vector((0, -0.06 * k, 0)), ankle + Vector((0, 0.06 * k, 0)), 0.06 * k, "mech", parent, 10)
    beam(f"{p}Meta", ankle, foot + Vector((-0.05 * k, 0, 0.05 * k)), 0.09 * k, 0.09 * k, "mech", parent, 0.008 * k)
    fx, fy, fz = foot
    prism(f"{p}Foot", [(fx - 0.12 * k, fz), (fx + 0.16 * k, fz), (fx + 0.1 * k, fz + 0.07 * k), (fx - 0.08 * k, fz + 0.09 * k)], "y", fy - 0.09 * k, fy + 0.09 * k, "armor", parent, 0.01 * k)
    for t in (-1, 1):
        prism(f"{p}Claw{t}", [(fx + 0.14 * k, fz), (fx + 0.3 * k, fz), (fx + 0.16 * k, fz + 0.05 * k)], "y", fy + t * 0.055 * k - 0.025 * k, fy + t * 0.055 * k + 0.025 * k, "mech", parent, 0.005 * k)
    prism(f"{p}Spur", [(fx - 0.1 * k, fz), (fx - 0.24 * k, fz), (fx - 0.1 * k, fz + 0.05 * k)], "y", fy - 0.025 * k, fy + 0.025 * k, "mech", parent, 0.005 * k)

# ------------------------------------------------------------------ units
def trooper(leader=False):
    """Robot trooper, ~2.5 m. Returns (root, {'Body': empty, 'LegL': empty, 'LegR': empty})."""
    k = 1.05
    S = lambda q: tuple(v * k for v in q)
    root = empty("Trooper"); body = empty("Body", parent=root)
    legs = {}
    for s, nm in ((1, "LegL"), (-1, "LegR")):
        hip = S((0, 0.15 * s, 1.02))
        piv = empty(nm, hip, root)
        rel = lambda q: tuple(a - b for a, b in zip(S(q), hip))
        leg(piv, s, rel((0, 0.15 * s, 1.02)), rel((0.2, 0.17 * s, 0.62)), rel((-0.16, 0.17 * s, 0.25)), rel((0.04, 0.17 * s, 0.0)), k, nm)
        legs[nm] = piv
    g = body
    box("Pelvis", S((0, 0, 1.06)), S((0.3, 0.38, 0.16)), "mech", g, 0.015)
    prism("Torso", [S((-0.17, 1.12)), S((0.12, 1.12)), S((0.2, 1.48)), S((0.1, 1.74)), S((-0.18, 1.72)), S((-0.22, 1.38))], "y", -0.23 * k, 0.23 * k, "mech", g, 0.015)
    prism("Chest", [S((0.05, 1.42)), S((0.24, 1.47)), S((0.15, 1.77)), S((-0.02, 1.77))], "y", -0.21 * k, 0.21 * k, "armor", g, 0.015)
    for s in (1, -1):
        prism(f"Rib{s}", [S((-0.15, 1.2)), S((0.14, 1.2)), S((0.2, 1.44)), S((-0.2, 1.42))], "y", s * 0.21 * k, s * 0.27 * k, "armor", g, 0.012)
        prism(f"Pauldron{s}", [S((-0.15, 1.6)), S((0.16, 1.62)), S((0.11, 1.79)), S((-0.2, 1.75))], "y", s * 0.25 * k, s * 0.43 * k, "armor", g, 0.012)
    prism("Abdomen", [S((-0.13, 1.12)), S((0.11, 1.12)), S((0.14, 1.26)), S((-0.15, 1.26))], "y", -0.17 * k, 0.17 * k, "armor", g, 0.01)
    # bigger sensor head so it reads from the game camera
    prism("Head", [S((-0.15, 1.76)), S((0.24, 1.78)), S((0.33, 1.86)), S((0.15, 1.98)), S((-0.17, 1.94))], "y", -0.15 * k, 0.15 * k, "armor", g, 0.012)
    prism("Visor", [S((0.24, 1.79)), S((0.33, 1.86)), S((0.24, 1.9))], "y", -0.12 * k, 0.12 * k, "visor", g, 0.004)
    box("SensorUnder", S((0.2, 0, 1.765)), S((0.14, 0.17, 0.012)), "glow", g, 0)
    prism("Pack", [S((-0.38, 1.32)), S((-0.18, 1.3)), S((-0.18, 1.72)), S((-0.31, 1.76)), S((-0.42, 1.6))], "y", -0.17 * k, 0.17 * k, "armor", g, 0.012)
    box("PackVent", S((-0.29, 0, 1.305)), S((0.15, 0.26, 0.012)), "glow", g, 0)
    for s in (1, -1):
        prism(f"Fin{s}", [S((-0.35, 1.72)), S((-0.2, 1.74)), S((-0.48, 2.0))], "y", s * 0.08 * k - 0.014, s * 0.08 * k + 0.014, "armor", g, 0.004)
    for s, side in ((-1, "R"), (1, "L")):
        sh = Vector(S((0.0, 0.35 * s, 1.63))); el = Vector(S((0.06, 0.37 * s, 1.32))); hand = Vector(S((0.36, 0.31 * s, 1.3)))
        cyl(f"Shoulder{side}", sh + Vector((0, -0.08 * s, 0)), sh + Vector((0, 0.08 * s, 0)), 0.08 * k, "mech", g, 10)
        beam(f"UpperArm{side}", sh, el, 0.11 * k, 0.11 * k, "mech", g, 0.008)
        beam(f"Forearm{side}", el, hand, 0.15 * k, 0.14 * k, "armor", g, 0.012)
    prism("Rifle", [S((0.1, 1.23)), S((0.8, 1.25)), S((0.85, 1.31)), S((0.52, 1.37)), S((0.12, 1.37))], "y", -0.38 * k, -0.24 * k, "armor", g, 0.01)
    box("Muzzle", S((0.86, -0.31, 1.285)), S((0.012, 0.07, 0.04)), "glow", g, 0)
    box("RifleCell", S((0.44, -0.31, 1.228)), S((0.24, 0.06, 0.01)), "glow", g, 0)
    for t in (-1, 0, 1):
        beam(f"Claw{t}", S((0.36, 0.31 + 0.035 * t, 1.3)), S((0.48, 0.31 + 0.05 * t, 1.22)), 0.03 * k, 0.035 * k, "mech", g, 0.004)
    box("BellyGlow", S((0, 0, 1.115)), S((0.16, 0.2, 0.012)), "glow", g, 0)
    if leader:
        # command fin on the left shoulder and a heavier cannon block on the left arm
        prism("CommandFin", [S((-0.2, 1.78)), S((0.05, 1.8)), S((-0.32, 2.35))], "y", 0.3 * k, 0.34 * k, "armor", g, 0.006)
        prism("Cannon", [S((0.08, 1.22)), S((0.72, 1.24)), S((0.76, 1.3)), S((0.5, 1.4)), S((0.1, 1.4))], "y", 0.24 * k, 0.42 * k, "armor", g, 0.012)
        box("CannonPort", S((0.77, 0.33, 1.29)), S((0.012, 0.1, 0.06)), "glow", g, 0)
        box("CannonCell", S((0.4, 0.33, 1.215)), S((0.24, 0.1, 0.012)), "glow", g, 0)
    return root, {"Body": body, **legs}

def walker():
    """Tank-sized walker, ~6.5 m. Thicker, longer legs and a lower hull than the style test."""
    root = empty("Walker"); body = empty("Body", parent=root); k = 4.2; dz = -0.45
    legs = {}
    for s, nm in ((1, "LegL"), (-1, "LegR")):
        hip = Vector((-0.3, 1.45 * s, 3.4))
        piv = empty(nm, hip, root)
        rel = lambda q: tuple(Vector(q) - hip)
        leg(piv, s, rel((-0.3, 1.45 * s, 3.4)), rel((0.9, 1.6 * s, 2.15)), rel((-0.7, 1.6 * s, 0.85)), rel((0.2, 1.6 * s, 0.0)), k, nm)
        cyl(f"{nm}PistonA", rel((-0.05, 1.3 * s, 3.1)), rel((0.75, 1.38 * s, 2.35)), 0.09, "mech", piv, 8)
        cyl(f"{nm}PistonB", rel((0.7, 1.85 * s, 1.95)), rel((-0.5, 1.85 * s, 1.0)), 0.08, "mech", piv, 8)
        legs[nm] = piv
    g = body
    Z = lambda q: [(x, z + dz) for x, z in q]
    prism("HullCore", Z([(-2.0, 3.5), (1.5, 3.5), (2.3, 4.15), (1.6, 4.95), (-1.5, 5.05), (-2.3, 4.3)]), "y", -1.15, 1.15, "mech", g, 0.04)
    prism("Glacis", Z([(1.1, 4.0), (2.45, 4.2), (1.7, 5.05), (0.9, 5.05)]), "y", -1.05, 1.05, "armor", g, 0.05)
    prism("Deck", Z([(-1.6, 4.95), (0.85, 4.95), (0.85, 5.18), (-1.4, 5.22)]), "y", -1.1, 1.1, "armor", g, 0.05)
    prism("Rear", Z([(-2.45, 4.25), (-2.0, 3.45), (-1.6, 3.45), (-1.6, 5.0), (-1.75, 5.0)]), "y", -1.0, 1.0, "armor", g, 0.05)
    for s in (1, -1):
        prism(f"Skirt{s}", Z([(-2.1, 3.55), (1.6, 3.55), (2.2, 4.1), (1.6, 4.85), (-1.5, 4.9), (-2.2, 4.3)]), "y", s * 1.15, s * 1.3, "armor", g, 0.05)
    prism("Head", Z([(1.7, 4.3), (2.8, 4.35), (3.05, 4.55), (2.5, 4.8), (1.7, 4.75)]), "y", -0.45, 0.45, "armor", g, 0.04)
    prism("Visor", Z([(2.75, 4.37), (3.05, 4.55), (2.8, 4.65)]), "y", -0.38, 0.38, "visor", g, 0.01)
    box("SensorUnder", (2.45, 0, 4.33 + dz), (0.45, 0.55, 0.03), "glow", g, 0)
    for s in (1, -1):
        y = 1.9 * s
        prism(f"GunHouse{s}", Z([(-0.9, 4.05), (1.4, 4.05), (1.7, 4.3), (1.4, 4.75), (-0.8, 4.75)]), "y", y - 0.32, y + 0.32, "armor", g, 0.04)
        prism(f"Barrel{s}", Z([(1.4, 4.25), (3.6, 4.28), (3.7, 4.38), (3.6, 4.5), (1.4, 4.55)]), "y", y - 0.14, y + 0.14, "mech", g, 0.02)
        box(f"Muzzle{s}", (3.71, y, 4.39 + dz), (0.03, 0.18, 0.13), "glow", g, 0)
        box(f"GunCell{s}", (0.4, y, 4.03 + dz), (1.4, 0.32, 0.03), "glow", g, 0)
        prism(f"Fin{s}", Z([(-1.4, 5.15), (-0.5, 5.2), (-1.8, 5.65)]), "y", s * 0.5 - 0.05, s * 0.5 + 0.05, "armor", g, 0.015)
    box("BellyVent", (-0.2, 0, 3.49 + dz), (2.6, 1.6, 0.03), "glow", g, 0)
    box("RearVent", (-2.25, 0, 3.6 + dz), (0.3, 1.4, 0.03), "glow", g, 0)
    return root, {"Body": body, **legs}

def drone():
    """Flat arrowhead recon/attack drone, ~2 m, hovers. Glow underneath."""
    root = empty("Drone"); g = empty("Body", parent=root)
    prism("Hull", [(1.1, 0), (-0.6, 0.85), (-0.35, 0), (-0.6, -0.85)], "z", -0.12, 0.12, "armor", g, 0.03)
    prism("Spine", [(0.9, 0), (-0.3, 0.3), (-0.5, 0), (-0.3, -0.3)], "z", 0.12, 0.26, "armor", g, 0.02)
    prism("Sensor", [(0.75, 0.0), (1.05, 0.0), (0.8, 0.08)], "y", -0.12, 0.12, "visor", g, 0.01)
    for s in (1, -1):
        prism(f"Fin{s}", [(-0.25, 0.12), (-0.55, 0.12), (-0.7, 0.45)], "y", s * 0.35 - 0.02, s * 0.35 + 0.02, "armor", g, 0.005)
        box(f"Pod{s}", (0.05, 0.5 * s, -0.16), (0.7, 0.16, 0.14), "mech", g, 0.02)
        box(f"PodPort{s}", (0.41, 0.5 * s, -0.16), (0.01, 0.1, 0.08), "glow", g, 0)
    prism("UnderGlow", [(0.6, 0), (-0.4, 0.55), (-0.25, 0), (-0.4, -0.55)], "z", -0.135, -0.125, "glow", g, 0)
    return root, {"Body": g}

def drop_pod():
    """Angular capsule, ~5.5 m, lands nose-first; four armor panels split open around a glowing core."""
    root = empty("DropPod"); g = empty("Body", parent=root)
    # octagonal core, tapered to a buried nose
    bm = bmesh.new(); rings = []
    for z, r in ((0.0, 0.25), (0.9, 1.0), (4.2, 1.15), (5.3, 0.55)):
        rings.append([bm.verts.new((r * math.cos(i * math.pi / 4 + math.pi / 8), r * math.sin(i * math.pi / 4 + math.pi / 8), z)) for i in range(8)])
    for a, b in zip(rings, rings[1:]):
        for i in range(8):
            bm.faces.new((a[i], a[(i + 1) % 8], b[(i + 1) % 8], b[i]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _finish(_obj("Core", bm), "glow", g, 0)
    for i in range(4):
        a = i * math.pi / 2
        hinge = empty(f"PanelHinge{i}", (0, 0, 0.6), g); hinge.rotation_euler = (0, 0, a)
        tilt = empty(f"PanelTilt{i}", parent=hinge); tilt.rotation_euler = (0, math.radians(-12), 0)
        prism(f"Panel{i}", [(0.35, -0.2), (1.25, 0.4), (1.4, 3.7), (0.85, 4.95), (0.35, 4.75)], "y", -0.62, 0.62, "armor", tilt, 0.05)
        prism(f"PanelRib{i}", [(1.25, 0.6), (1.5, 0.8), (1.6, 3.5), (1.38, 3.7)], "y", -0.14, 0.14, "mech", tilt, 0.02)
    prism("Cap", [(-0.6, 5.2), (0.6, 5.2), (0.35, 5.7), (-0.35, 5.7)], "y", -0.6, 0.6, "armor", g, 0.04)
    return root, {"Body": g}
