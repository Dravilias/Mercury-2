# Turns the soft-top utility Humvee into an up-armored gun truck (M1151 style):
# removes the canvas cover and soft doors, adds armored doors, a hard roof, a turret ring,
# a gunner shield with armored glass and an M2 .50 cal machine gun.
# The turret is one object named "M2Turret" with its origin on the ring center; the game rotates it there.
# Source: game/assets/hmmwv_softtop.glb  ->  game/assets/hmmwv.glb
# Run: blender -b --factory-startup -P tools/build_hmmwv_gun.py -- <project_dir>
import bpy, os, sys, math
from mathutils import Vector

ROOT = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
SRC = os.path.join(ROOT, "game", "assets", "hmmwv_softtop.glb")
OUT = os.path.join(ROOT, "game", "assets", "hmmwv.glb")

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
col = bpy.context.scene.collection

# canvas cover + soft doors are all in the "mat4" mesh
for o in list(bpy.context.scene.objects):
    if o.type == "MESH" and "mat4_D" in o.name:
        bpy.data.objects.remove(o)

# sample the body texture so the new armor matches the paint
def body_color():
    for m in bpy.data.materials:
        if "mat1_D" in m.name and m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image:
                    px = n.image.pixels[:]; k = len(px) // 4; step = max(1, k // 20000)
                    s = [0.0, 0.0, 0.0]; c = 0
                    for i in range(0, k, step):
                        s[0] += px[i * 4]; s[1] += px[i * 4 + 1]; s[2] += px[i * 4 + 2]; c += 1
                    lin = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4  # texture pixels are sRGB
                    return tuple(lin(v / c) for v in s)
    return (0.33, 0.24, 0.13)

def mat(name, color, rough, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    return m

TAN = mat("ArmorTan", body_color(), 0.8)
DARKTAN = mat("ArmorTanDark", tuple(c * 0.7 for c in body_color()), 0.85)
GLASS = mat("ArmorGlass", (0.015, 0.02, 0.022), 0.2, 0.0)
GUN = mat("GunMetal", (0.025, 0.025, 0.024), 0.45, 0.8)

def finish(o, m, bevel=0.012):
    o.data.materials.append(m)
    if bevel:
        bv = o.modifiers.new("B", "BEVEL"); bv.width = bevel; bv.segments = 1; bv.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)
    return o

def box(size, loc, m, rot=(0, 0, 0), bevel=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, m, bevel)

def cyl(r, length, loc, m, axis="Z", verts=16, bevel=0.0):
    rot = {"X": (0, math.pi / 2, 0), "Y": (math.pi / 2, 0, 0), "Z": (0, 0, 0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=length, vertices=verts, location=loc, rotation=rot)
    return finish(bpy.context.active_object, m, bevel)

body = []
# hard roof over cabin and cargo area
ROOF = 1.80
body.append(box((2.95, 2.16, 0.08), (-0.71, 0, ROOF + 0.04), TAN, bevel=0.02))
# rear wall with a small window
body.append(box((0.07, 2.12, 0.86), (-2.16, 0, ROOF - 0.43), TAN))
body.append(box((0.02, 0.5, 0.2), (-2.20, 0.45, ROOF - 0.3), GLASS, bevel=0))
body.append(box((0.02, 0.5, 0.2), (-2.20, -0.45, ROOF - 0.3), GLASS, bevel=0))
for side in (1, -1):
    y = side * 1.07
    # armored doors (front, rear) and cargo side panel, separated by small gaps
    for x0, x1, z0 in ((0.02, 0.74, 0.62), (-0.86, -0.02, 0.62), (-2.18, -0.90, 1.0)):
        cx, w = (x0 + x1) / 2, x1 - x0
        body.append(box((w, 0.08, ROOF - z0), (cx, y, (ROOF + z0) / 2), TAN))
        if z0 < 0.9:  # door: thick armored window, handle, hinge strips
            body.append(box((w - 0.2, 0.02, 0.3), (cx, y + side * 0.045, ROOF - 0.24), GLASS, bevel=0))
            body.append(box((w - 0.12, 0.03, 0.04), (cx, y + side * 0.05, ROOF - 0.45), DARKTAN, bevel=0))
            body.append(box((0.1, 0.04, 0.03), (x0 + 0.14, y + side * 0.06, 1.2), GUN, bevel=0))
            body.append(box((0.04, 0.04, 0.12), (x1 - 0.05, y + side * 0.055, 1.45), DARKTAN, bevel=0))
            body.append(box((0.04, 0.04, 0.12), (x1 - 0.05, y + side * 0.055, 0.85), DARKTAN, bevel=0))
        else:  # cargo side: stowage box
            body.append(box((w - 0.25, 0.06, 0.28), (cx, y + side * 0.06, 1.3), DARKTAN))
# roof details: antenna mounts, hatch outline
for x, y in ((-1.9, 0.9), (-1.9, -0.9)):
    body.append(cyl(0.05, 0.08, (x, y, ROOF + 0.12), GUN))
    body.append(cyl(0.008, 1.0, (x, y, ROOF + 0.65), GUN, verts=6))
for o in body:
    o.name = "ArmorKit"

# turret: ring, gunner shield with armored glass, M2 .50 cal
TX, TZ = -0.35, ROOF + 0.08
parts = []
parts.append(cyl(0.62, 0.12, (TX, 0, TZ + 0.06), DARKTAN, verts=28, bevel=0.01))
SH = 0.62  # shield height
parts.append(box((0.06, 1.0, SH), (TX + 0.55, 0, TZ + 0.12 + SH / 2), TAN, rot=(0, math.radians(-8), 0)))
parts.append(box((0.05, 0.82, 0.22), (TX + 0.59, 0, TZ + 0.12 + SH + 0.1), GLASS, rot=(0, math.radians(-8), 0), bevel=0))
for side in (1, -1):
    a = side * math.radians(38)
    parts.append(box((0.06, 0.55, SH - 0.05), (TX + 0.38, side * 0.66, TZ + 0.12 + SH / 2), TAN, rot=(0, 0, a)))
    parts.append(box((0.05, 0.4, 0.2), (TX + 0.40, side * 0.69, TZ + 0.12 + SH + 0.08), GLASS, rot=(0, 0, a), bevel=0))
    parts.append(box((0.55, 0.06, SH - 0.15), (TX - 0.05, side * 0.6, TZ + 0.12 + (SH - 0.15) / 2), TAN))
GZ = TZ + 0.5  # gun height
parts.append(cyl(0.045, 0.34, (TX + 0.05, 0, TZ + 0.29), GUN))                       # pintle post
parts.append(box((0.14, 0.12, 0.08), (TX + 0.05, 0, GZ - 0.12), GUN, bevel=0.005))     # cradle
parts.append(box((0.6, 0.16, 0.19), (TX + 0.08, 0, GZ), GUN, bevel=0.01))              # receiver
parts.append(box((0.22, 0.17, 0.05), (TX + 0.14, 0, GZ + 0.11), GUN, bevel=0.005))     # feed cover
parts.append(cyl(0.05, 0.34, (TX + 0.55, 0, GZ), GUN, axis="X"))                        # barrel support
parts.append(cyl(0.024, 1.05, (TX + 1.2, 0, GZ), GUN, axis="X", verts=10))              # barrel
parts.append(cyl(0.034, 0.1, (TX + 1.72, 0, GZ), GUN, axis="X", verts=10))              # flash hider
parts.append(cyl(0.035, 0.08, (TX + 0.95, 0, GZ), GUN, axis="X", verts=10))             # carrying handle base
parts.append(box((0.03, 0.03, 0.12), (TX + 0.95, 0, GZ + 0.08), GUN, bevel=0))
for side in (1, -1):                                                                     # spade grips
    parts.append(box((0.12, 0.03, 0.03), (TX - 0.27, side * 0.06, GZ), GUN, bevel=0))
    parts.append(box((0.03, 0.03, 0.12), (TX - 0.33, side * 0.06, GZ), GUN, bevel=0))
parts.append(box((0.3, 0.13, 0.2), (TX + 0.12, 0.17, GZ - 0.06), DARKTAN))              # ammo can
parts.append(box((0.08, 0.06, 0.04), (TX + 0.12, 0.09, GZ + 0.04), GUN, bevel=0))      # belt feed

bpy.ops.object.select_all(action="DESELECT")
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
turret = bpy.context.active_object; turret.name = "M2Turret"; turret.data.name = "M2Turret"
bpy.context.scene.cursor.location = (TX, 0, TZ)
bpy.ops.object.origin_set(type="ORIGIN_CURSOR")

bpy.ops.object.select_all(action="DESELECT")
for o in body:
    o.select_set(True)
bpy.context.view_layer.objects.active = body[0]
bpy.ops.object.join()
bpy.context.active_object.name = "ArmorKit"

for o in bpy.context.scene.objects:
    if o.type == "MESH":
        o.data.update()
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_apply=True)
print("BUILT", OUT)
