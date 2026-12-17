# Mercury 2 - alien faction style test: robot trooper, walker and drop pod,
# built from the rules in docs/alien-faction-design.md, rendered next to the Humvee and Abrams.
# Run: blender -b --factory-startup -P tools/aliens/faction_test.py -- <project_dir>
# Units are meters. +X is forward, +Z is up.
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

ROOT = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
OUT = os.path.join(ROOT, "prototypes", "alien-test")
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- materials
def mat_armor(name, base, rough, metal, edge):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.5; ramp.color_ramp.elements[1].position = 0.6
    ramp.color_ramp.elements[0].color = (*base, 1); ramp.color_ramp.elements[1].color = (*edge, 1)
    nt.links.new(geo.outputs["Pointiness"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 6; nz.inputs["Detail"].default_value = 8
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value = rough - 0.08; mr.inputs["To Max"].default_value = rough + 0.1
    nt.links.new(nz.outputs["Fac"], mr.inputs["Value"]); nt.links.new(mr.outputs["Result"], b.inputs["Roughness"])
    b.inputs["Metallic"].default_value = metal
    return m

def mat_glow(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.05, 0.0, 0.0, 1)
    b.inputs["Emission Color"].default_value = (*color, 1); b.inputs["Emission Strength"].default_value = strength
    return m

def mat_plain(name, color, rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    return m

ARMOR = mat_armor("AlienArmor", (0.016, 0.017, 0.02), 0.42, 0.35, (0.07, 0.072, 0.08))
MECH = mat_armor("AlienMech", (0.045, 0.045, 0.05), 0.35, 0.85, (0.12, 0.12, 0.13))
VISOR = mat_plain("Visor", (0.004, 0.004, 0.005), 0.08, 0.6)
GLOW = mat_glow("RedGlow", (1.0, 0.07, 0.025), 30)
GLOW_SOFT = mat_glow("RedGlowSoft", (1.0, 0.09, 0.03), 8)

# ---------------------------------------------------------------- geometry helpers
def finish(ob, mat, parent, bevel=0.0, segs=2):
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.use_smooth = True
    if bevel:
        b = ob.modifiers.new("Bevel", "BEVEL"); b.width = bevel; b.segments = segs
        b.limit_method = "ANGLE"; b.angle_limit = math.radians(35); b.harden_normals = True
        ob.modifiers.new("WN", "WEIGHTED_NORMAL").keep_sharp = True
    ob.parent = parent
    return ob

def new_obj(name, bm):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    return ob

def prism(name, pts, axis, a0, a1, mat, parent, bevel=0.02):
    """Extrude a 2D outline. axis 'y': pts (x,z) extruded along y. 'z': pts (x,y) along z. 'x': pts (y,z) along x."""
    bm = bmesh.new()
    P = {"y": lambda u, v, w: (u, w, v), "z": lambda u, v, w: (u, v, w), "x": lambda u, v, w: (w, u, v)}[axis]
    lo = [bm.verts.new(P(u, v, a0)) for u, v in pts]
    hi = [bm.verts.new(P(u, v, a1)) for u, v in pts]
    bm.faces.new(lo); bm.faces.new(hi[::-1])
    n = len(pts)
    for i in range(n):
        bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(new_obj(name, bm), mat, parent, bevel)

def box(name, c, s, mat, parent, bevel=0.02, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * s[0], v.co.y * s[1], v.co.z * s[2]))
    ob = new_obj(name, bm); ob.location = c; ob.rotation_euler = rot
    return finish(ob, mat, parent, bevel)

def beam(name, p0, p1, w, h, mat, parent, bevel=0.02, offset=(0, 0, 0)):
    """Chamfered box spanning p0->p1, w wide (sideways), h thick."""
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * d.length, v.co.y * w, v.co.z * h))
    ob = new_obj(name, bm)
    ob.rotation_mode = "QUATERNION"; ob.rotation_quaternion = d.to_track_quat("X", "Z")
    ob.location = (p0 + p1) / 2 + Vector(offset)
    return finish(ob, mat, parent, bevel)

def cyl(name, p0, p1, r, mat, parent, verts=10, bevel=0.0):
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=d.length)
    ob = new_obj(name, bm); ob.rotation_mode = "QUATERNION"; ob.rotation_quaternion = d.to_track_quat("Z", "Y"); ob.location = (p0 + p1) / 2
    return finish(ob, mat, parent, bevel)

def group(name, loc=(0, 0, 0), rot_z=0.0):
    e = bpy.data.objects.new(name, None); scene.collection.objects.link(e); e.location = loc; e.rotation_euler = (0, 0, rot_z)
    return e

def underlight(parent, loc, power, size, kind="POINT"):
    ld = bpy.data.lights.new("Under", kind); ld.color = (1.0, 0.12, 0.05); ld.energy = power
    if kind == "AREA":
        ld.size = size
    else:
        ld.shadow_soft_size = size
    lo = bpy.data.objects.new("Under", ld); scene.collection.objects.link(lo); lo.location = loc; lo.parent = parent
    return lo

def leg(parent, s, hip, knee, ankle, foot, k, prefix):
    """Reverse-knee leg. k = scale factor for thickness. s = side (+1/-1)."""
    hip, knee, ankle, foot = (Vector(p) for p in (hip, knee, ankle, foot))
    cyl(f"{prefix}HipJoint{s}", hip + Vector((0, -0.09 * k * s, 0)), hip + Vector((0, 0.09 * k * s, 0)), 0.09 * k, MECH, parent, 12)
    beam(f"{prefix}Thigh{s}", hip, knee, 0.13 * k, 0.15 * k, MECH, parent, 0.01 * k)
    beam(f"{prefix}ThighPlate{s}", hip, knee, 0.17 * k, 0.07 * k, ARMOR, parent, 0.012 * k, offset=(0.07 * k, 0, 0.02 * k))
    cyl(f"{prefix}Knee{s}", knee + Vector((0, -0.08 * k * s, 0)), knee + Vector((0, 0.08 * k * s, 0)), 0.075 * k, MECH, parent, 12)
    beam(f"{prefix}Shin{s}", knee, ankle, 0.11 * k, 0.12 * k, MECH, parent, 0.01 * k)
    beam(f"{prefix}ShinGuard{s}", knee, ankle, 0.15 * k, 0.06 * k, ARMOR, parent, 0.012 * k, offset=(-0.06 * k, 0, -0.03 * k))
    cyl(f"{prefix}Ankle{s}", ankle + Vector((0, -0.06 * k * s, 0)), ankle + Vector((0, 0.06 * k * s, 0)), 0.055 * k, MECH, parent, 10)
    beam(f"{prefix}Meta{s}", ankle, foot + Vector((-0.05 * k, 0, 0.05 * k)), 0.09 * k, 0.09 * k, MECH, parent, 0.008 * k)
    # foot: wedge plate with two front claws and a rear spur
    fx, fy, fz = foot
    prism(f"{prefix}Foot{s}", [(fx - 0.12 * k, fz), (fx + 0.16 * k, fz), (fx + 0.1 * k, fz + 0.07 * k), (fx - 0.08 * k, fz + 0.09 * k)],
          "y", fy - 0.09 * k, fy + 0.09 * k, ARMOR, parent, 0.01 * k)
    for t in (-1, 1):
        prism(f"{prefix}Claw{s}{t}", [(fx + 0.14 * k, fz), (fx + 0.3 * k, fz), (fx + 0.16 * k, fz + 0.05 * k)], "y",
              fy + t * 0.055 * k - 0.025 * k, fy + t * 0.055 * k + 0.025 * k, MECH, parent, 0.005 * k)
    prism(f"{prefix}Spur{s}", [(fx - 0.1 * k, fz), (fx - 0.24 * k, fz), (fx - 0.1 * k, fz + 0.05 * k)], "y", fy - 0.025 * k, fy + 0.025 * k, MECH, parent, 0.005 * k)

# ---------------------------------------------------------------- robot trooper (~2.4 m)
def trooper(loc, rot_z=0.0, k=1.0, prefix="T"):
    g = group(prefix + "Trooper", loc, rot_z)
    S = lambda p: tuple(v * k for v in p)
    for s in (1, -1):
        leg(g, s, S((0, 0.15 * s, 1.02)), S((0.2, 0.17 * s, 0.62)), S((-0.16, 0.17 * s, 0.25)), S((0.04, 0.17 * s, 0.0)), k, prefix)
    box(prefix + "Pelvis", S((0, 0, 1.06)), S((0.3, 0.38, 0.16)), MECH, g, 0.015 * k)
    # wedge torso, then separate armor plates with gaps over it
    prism(prefix + "Torso", [S((-0.17, 1.12)), S((0.12, 1.12)), S((0.2, 1.48)), S((0.1, 1.74)), S((-0.18, 1.72)), S((-0.22, 1.38))],
          "y", -0.22 * k, 0.22 * k, MECH, g, 0.015 * k)
    prism(prefix + "Chest", [S((0.05, 1.42)), S((0.23, 1.47)), S((0.14, 1.76)), S((-0.02, 1.76))], "y", -0.2 * k, 0.2 * k, ARMOR, g, 0.015 * k)
    for s in (1, -1):
        prism(f"{prefix}Rib{s}", [S((-0.15, 1.2)), S((0.14, 1.2)), S((0.2, 1.44)), S((-0.2, 1.42))], "y",
              s * 0.2 * k, s * 0.26 * k, ARMOR, g, 0.012 * k)
        prism(f"{prefix}Pauldron{s}", [S((-0.14, 1.6)), S((0.14, 1.62)), S((0.1, 1.76)), S((-0.18, 1.72))], "y",
              s * 0.25 * k, s * 0.4 * k, ARMOR, g, 0.012 * k)
    prism(prefix + "Abdomen", [S((-0.13, 1.12)), S((0.11, 1.12)), S((0.14, 1.26)), S((-0.15, 1.26))], "y", -0.17 * k, 0.17 * k, ARMOR, g, 0.01 * k)
    # low wedge sensor head; the red "eye" glows only on its underside
    prism(prefix + "Head", [S((-0.12, 1.77)), S((0.2, 1.79)), S((0.27, 1.85)), S((0.12, 1.93)), S((-0.14, 1.9))], "y", -0.12 * k, 0.12 * k, ARMOR, g, 0.012 * k)
    prism(prefix + "Visor", [S((0.2, 1.8)), S((0.27, 1.85)), S((0.2, 1.88))], "y", -0.1 * k, 0.1 * k, VISOR, g, 0.004 * k)
    box(prefix + "SensorUnder", S((0.17, 0, 1.775)), S((0.12, 0.14, 0.012)), GLOW, g, 0)
    # back power unit with vents that glow downward
    prism(prefix + "Pack", [S((-0.36, 1.32)), S((-0.18, 1.3)), S((-0.18, 1.7)), S((-0.3, 1.74)), S((-0.4, 1.6))], "y", -0.16 * k, 0.16 * k, ARMOR, g, 0.012 * k)
    box(prefix + "PackVent", S((-0.28, 0, 1.305)), S((0.14, 0.24, 0.012)), GLOW, g, 0)
    for s in (1, -1):
        prism(f"{prefix}Fin{s}", [S((-0.34, 1.7)), S((-0.2, 1.72)), S((-0.46, 1.98))], "y", s * 0.08 * k - 0.012 * k, s * 0.08 * k + 0.012 * k, ARMOR, g, 0.004 * k)
    # arms: right arm is the rifle, left arm a three-claw hand
    for s, side in ((-1, "R"), (1, "L")):
        sh = Vector(S((0.0, 0.34 * s, 1.62))); el = Vector(S((0.06, 0.36 * s, 1.32)))
        cyl(f"{prefix}Shoulder{side}", sh + Vector((0, -0.07 * k * s, 0)), sh + Vector((0, 0.07 * k * s, 0)), 0.07 * k, MECH, g, 10)
        beam(f"{prefix}UpperArm{side}", sh, el, 0.09 * k, 0.09 * k, MECH, g, 0.008 * k)
        hand = Vector(S((0.36, 0.3 * s, 1.3)))
        beam(f"{prefix}Forearm{side}", el, hand, 0.13 * k, 0.12 * k, ARMOR, g, 0.012 * k)
    # rifle housing on the right forearm, glowing only inside the muzzle and underneath
    prism(prefix + "Rifle", [S((0.1, 1.24)), S((0.78, 1.26)), S((0.82, 1.31)), S((0.5, 1.36)), S((0.12, 1.36))], "y", -0.36 * k, -0.24 * k, ARMOR, g, 0.01 * k)
    box(prefix + "Muzzle", S((0.83, -0.3, 1.285)), S((0.012, 0.06, 0.035)), GLOW, g, 0)
    box(prefix + "RifleCell", S((0.42, -0.3, 1.237)), S((0.22, 0.05, 0.01)), GLOW, g, 0)
    for t in (-1, 0, 1):
        beam(f"{prefix}Claw{t}", S((0.36, 0.3 + 0.035 * t, 1.3)), S((0.48, 0.3 + 0.05 * t, 1.22)), 0.025 * k, 0.03 * k, MECH, g, 0.004 * k)
    box(prefix + "BellyGlow", S((0, 0, 1.12)), S((0.16, 0.2, 0.012)), GLOW_SOFT, g, 0)
    underlight(g, S((0, 0, 0.95)), 18 * k * k, 0.1 * k)
    return g

# ---------------------------------------------------------------- walker (tank-sized, ~6.5 m)
def walker(loc, rot_z=0.0):
    g = group("Walker", loc, rot_z); k = 3.3
    for s in (1, -1):
        leg(g, s, (-0.3, 1.25 * s, 3.55), (0.75, 1.4 * s, 2.2), (-0.65, 1.4 * s, 0.85), (0.15, 1.4 * s, 0.0), k, "W")
        # hydraulic pistons along thigh and shin
        cyl(f"WPistonA{s}", (-0.05, 1.12 * s, 3.25), (0.6, 1.2 * s, 2.45), 0.07, MECH, g, 8)
        cyl(f"WPistonB{s}", (0.55, 1.6 * s, 2.0), (-0.45, 1.6 * s, 1.0), 0.06, MECH, g, 8)
    # hull: wedge core with separate armor plates and gaps
    prism("WHullCore", [(-2.0, 3.5), (1.5, 3.5), (2.3, 4.15), (1.6, 4.95), (-1.5, 5.05), (-2.3, 4.3)], "y", -1.15, 1.15, MECH, g, 0.04)
    prism("WGlacis", [(1.1, 4.0), (2.45, 4.2), (1.7, 5.05), (0.9, 5.05)], "y", -1.05, 1.05, ARMOR, g, 0.05)
    prism("WDeck", [(-1.6, 4.95), (0.85, 4.95), (0.85, 5.18), (-1.4, 5.22)], "y", -1.1, 1.1, ARMOR, g, 0.05)
    prism("WRear", [(-2.45, 4.25), (-2.0, 3.45), (-1.6, 3.45), (-1.6, 5.0), (-1.75, 5.0)], "y", -1.0, 1.0, ARMOR, g, 0.05)
    for s in (1, -1):
        prism(f"WSkirt{s}", [(-2.1, 3.55), (1.6, 3.55), (2.2, 4.1), (1.6, 4.85), (-1.5, 4.9), (-2.2, 4.3)], "y", s * 1.15, s * 1.32, ARMOR, g, 0.05)
        prism(f"WSkirtLow{s}", [(-1.8, 3.35), (1.3, 3.35), (1.6, 3.6), (-1.9, 3.6)], "y", s * 1.0, s * 1.2, ARMOR, g, 0.03)
    # sensor head, like the trooper's, with glow underneath
    prism("WHead", [(1.7, 4.3), (2.8, 4.35), (3.05, 4.55), (2.5, 4.8), (1.7, 4.75)], "y", -0.42, 0.42, ARMOR, g, 0.04)
    prism("WVisor", [(2.75, 4.37), (3.05, 4.55), (2.8, 4.65)], "y", -0.36, 0.36, VISOR, g, 0.01)
    box("WSensorUnder", (2.45, 0, 4.33), (0.4, 0.5, 0.03), GLOW, g, 0)
    # twin bolt cannons with glow in the muzzles and charge cells underneath
    for s in (1, -1):
        y = 1.72 * s
        prism(f"WGunHouse{s}", [(-0.9, 4.05), (1.4, 4.05), (1.7, 4.3), (1.4, 4.75), (-0.8, 4.75)], "y", y - 0.3, y + 0.3, ARMOR, g, 0.04)
        prism(f"WBarrel{s}", [(1.4, 4.25), (3.6, 4.28), (3.7, 4.38), (3.6, 4.5), (1.4, 4.55)], "y", y - 0.13, y + 0.13, MECH, g, 0.02)
        box(f"WMuzzle{s}", (3.71, y, 4.39), (0.03, 0.17, 0.13), GLOW, g, 0)
        box(f"WGunCell{s}", (0.4, y, 4.04), (1.4, 0.3, 0.03), GLOW, g, 0)
    # dorsal fins and rear vents
    for s in (1, -1):
        prism(f"WFin{s}", [(-1.4, 5.15), (-0.4, 5.2), (-1.9, 5.9)], "y", s * 0.5 - 0.05, s * 0.5 + 0.05, ARMOR, g, 0.015)
    box("WBellyVent", (-0.2, 0, 3.49), (2.6, 1.6, 0.03), GLOW, g, 0)
    box("WRearVent", (-2.25, 0, 3.6), (0.3, 1.4, 0.03), GLOW_SOFT, g, 0)
    underlight(g, (0, 0, 3.2), 900, 1.8, "AREA").rotation_euler = (0, 0, 0)
    return g

# ---------------------------------------------------------------- drop pod (~5 m), landed nose-first, split open
def drop_pod(loc, rot_z=0.0):
    g = group("DropPod", loc, rot_z)
    tilt = group("PodTilt"); tilt.parent = g; tilt.rotation_euler = (math.radians(9), math.radians(-6), 0)
    core = [(-0.7, -0.6), (0.0, -1.4), (0.7, -0.6)]
    box("PodCore", (0, 0, 1.9), (1.2, 1.2, 3.2), GLOW_SOFT, tilt, 0)
    # four angular petals hinged at the buried nose, opened outward
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        petal = group(f"PetalPivot{i}"); petal.parent = tilt; petal.location = (0, 0, 0.2)
        petal.rotation_euler = (0, 0, a)
        hinge = group(f"PetalHinge{i}"); hinge.parent = petal; hinge.rotation_euler = (0, math.radians(-14 - 6 * (i % 2)), 0)
        prism(f"Petal{i}", [(0.15, 0.0), (1.0, 0.6), (1.15, 3.4), (0.75, 4.6), (0.15, 4.2)], "y", -0.55, 0.55, ARMOR, hinge, 0.05)
        prism(f"PetalRib{i}", [(1.0, 0.8), (1.25, 1.0), (1.35, 3.2), (1.12, 3.4)], "y", -0.12, 0.12, MECH, hinge, 0.02)
        box(f"PetalInnerGlow{i}", (0.2, 0, 2.2), (0.02, 0.7, 3.0), GLOW, hinge, 0)
    underlight(g, (0, 0, 1.2), 600, 0.6)
    # crater: scorched disc and broken asphalt chunks
    bpy.ops.mesh.primitive_circle_add(vertices=40, radius=4.2, fill_type="NGON", location=(loc[0], loc[1], 0.004))
    c = bpy.context.active_object; c.data.materials.append(mat_plain("Scorch", (0.008, 0.007, 0.006), 0.95))
    import random; random.seed(7)
    rubble = mat_plain("Rubble", (0.06, 0.058, 0.055), 0.9)
    for n in range(26):
        a = random.uniform(0, 2 * math.pi); r = random.uniform(2.2, 4.6); sz = random.uniform(0.15, 0.6)
        box(f"Chunk{n}", (loc[0] + math.cos(a) * r, loc[1] + math.sin(a) * r, sz * 0.25), (sz, sz * random.uniform(0.6, 1.2), sz * 0.35), rubble, None, 0.02,
            rot=(random.uniform(-0.6, 0.6), random.uniform(-0.6, 0.6), random.uniform(0, 3)))
    return g

# ---------------------------------------------------------------- street set
asphalt = bpy.data.materials.new("Asphalt"); asphalt.use_nodes = True; nt = asphalt.node_tree; b = nt.nodes["Principled BSDF"]
nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 3; nz.inputs["Detail"].default_value = 12
ramp = nt.nodes.new("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].color = (0.035, 0.035, 0.037, 1); ramp.color_ramp.elements[1].color = (0.075, 0.074, 0.072, 1)
nt.links.new(nz.outputs["Fac"], ramp.inputs["Fac"]); nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = 0.93
bpy.ops.mesh.primitive_plane_add(size=300, location=(0, 0, 0)); bpy.context.active_object.data.materials.append(asphalt)
paint = mat_plain("LanePaint", (0.55, 0.42, 0.12), 0.8)
for i in range(-12, 13):
    box(f"Lane{i}", (i * 6.0, 0, 0.003), (3.0, 0.15, 0.006), paint, None, 0)
curb = mat_plain("Concrete", (0.16, 0.155, 0.15), 0.9)
for s in (1, -1):
    box(f"Sidewalk{s}", (0, s * 11, 0.08), (300, 4, 0.16), curb, None, 0.02)

# scale references from the game's own models (already real-world size, facing +X)
def import_ref(path, loc, rot_z):
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in scene.objects if o not in before]
    root = group("Ref_" + os.path.basename(path), loc, rot_z)
    for o in new:
        if o.parent is None:
            o.parent = root
    return root

A = os.path.join(ROOT, "game", "assets")
import_ref(os.path.join(A, "hmmwv.glb"), (-3.0, 5.0, 0), math.radians(200))
import_ref(os.path.join(A, "m1a2.glb"), (13.0, 6.0, 0), math.radians(195))

# the alien units
trooper((-1.5, -1.0, 0), math.radians(160))
trooper((0.8, -3.2, 0), math.radians(175), prefix="T2")
trooper((-4.0, -3.6, 0), math.radians(150), prefix="T3")
walker((7.0, -3.5, 0), math.radians(165))
drop_pod((-12.0, -2.0, 0))

# ---------------------------------------------------------------- light and render
world = bpy.data.worlds.new("Sky"); scene.world = world; world.use_nodes = True; wn = world.node_tree
sky = wn.nodes.new("ShaderNodeTexSky"); sky.sky_type = "NISHITA"; sky.sun_disc = False; sky.sun_elevation = math.radians(14)
sky.air_density = 2.0; sky.dust_density = 4.0
wn.nodes["Background"].inputs["Strength"].default_value = 0.08
wn.links.new(sky.outputs["Color"], wn.nodes["Background"].inputs["Color"])
sd = bpy.data.lights.new("Sun", "SUN"); sd.energy = 2.2; sd.angle = math.radians(2); sd.color = (1.0, 0.72, 0.48)
sun = bpy.data.objects.new("Sun", sd); scene.collection.objects.link(sun)
sv = Vector((-math.cos(math.radians(16)) * 0.6, math.cos(math.radians(16)) * 0.8, math.sin(math.radians(16))))
sun.rotation_mode = "QUATERNION"; sun.rotation_quaternion = (-sv).to_track_quat("-Z", "Y")

scene.render.engine = "CYCLES"; scene.cycles.device = "CPU"; scene.cycles.samples = 72; scene.cycles.use_denoising = True
scene.render.resolution_x = 1600; scene.render.resolution_y = 900
scene.view_settings.view_transform = "AgX"
try:
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    pass
cd = bpy.data.cameras.new("Cam"); cam = bpy.data.objects.new("Cam", cd); scene.collection.objects.link(cam); scene.camera = cam
tgt = bpy.data.objects.new("Tgt", None); scene.collection.objects.link(tgt)
tc = cam.constraints.new("TRACK_TO"); tc.target = tgt; tc.track_axis = "TRACK_NEGATIVE_Z"; tc.up_axis = "UP_Y"
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "alien_faction_test.blend"))

def shot(name, look, az, el, dist, lens):
    tgt.location = look
    cam.location = Vector(look) + Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el))) * dist
    cd.lens = lens; cd.clip_end = 2000
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)

only = sys.argv[sys.argv.index("--") + 2] if len(sys.argv) > sys.argv.index("--") + 2 else None
if only in (None, "game"):
    shot("game_angle.png", (0.0, -1.0, 1.0), math.radians(-60), math.radians(48), 52, 40)
if only in (None, "hero"):
    shot("hero.png", (1.0, -2.5, 2.2), math.radians(-25), math.radians(7), 16, 30)
print("DONE")
