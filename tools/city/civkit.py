# City vehicle kit: police, fire, ambulance, buses, traffic and the commuter ferry.
# Built from the same primitives as the alien kit (tools/aliens/kit2.py) so everything shares one
# construction style: side-profile bodies with wheel arches cut in, glass greenhouses with painted
# pillars and roof, separate wheels, lights and livery panels. No textures, no logos or real agency markings.
# Units are meters. +X is forward, +Z is up, -Y is the right (curb) side. Every builder returns its root empty.
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "aliens"))
import bpy
import kit2
from kit2 import M, prism, box, beam, cyl, empty

def _lin(hexstr):
    h = hexstr.lstrip("#"); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

def _flat(key, color, rough, metal=0.0, coat=0.0):
    m = bpy.data.materials.new(key); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal; b.inputs["Coat Weight"].default_value = coat
    M[key] = m

def _light(key, color, strength):
    m = bpy.data.materials.new(key); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Emission Color"].default_value = (*color, 1); b.inputs["Emission Strength"].default_value = strength
    M[key] = m

def _start(name):
    """Fresh civilian materials for this build (the scene is reset between units), returns the root."""
    for k in [k for k in M if k.startswith(("paint_", "civ_"))]:
        del M[k]
    _flat("civ_glass", (0.012, 0.016, 0.02), 0.05, 0.0, 0.0)
    _flat("civ_trim", (0.022, 0.022, 0.024), 0.55)
    _flat("civ_rubber", (0.012, 0.012, 0.013), 0.9)
    _flat("civ_rim", (0.45, 0.45, 0.47), 0.3, 0.9)
    _flat("civ_chrome", (0.75, 0.75, 0.78), 0.15, 1.0)
    _flat("civ_alu", (0.5, 0.52, 0.55), 0.35, 0.8)
    _light("civ_head", (1.0, 0.95, 0.85), 2.5)
    _light("civ_tail", (0.8, 0.02, 0.01), 2.0)
    _light("civ_red", (1.0, 0.03, 0.02), 10)
    _light("civ_blue", (0.02, 0.12, 1.0), 10)
    _light("civ_amber", (1.0, 0.45, 0.02), 6)
    _light("civ_sign", (1.0, 0.9, 0.7), 3)
    return empty(name)

def paint(hexstr, rough=0.32, coat=0.7):
    key = "paint_" + hexstr
    if key not in M:
        _flat(key, _lin(hexstr), rough, 0.0, coat)
    return key

# ------------------------------------------------------------------ shared parts
def side_profile(clear, front, rear, wheels, top):
    """Side outline: the bottom edge runs front to rear at height `clear` with an arch over every wheel
    (xc, r); `top` continues from the rear bottom, over the top, back down to the front."""
    pts = [(front, clear)]
    for xc, r in sorted(wheels, reverse=True):
        R = r + 0.07
        a0 = math.asin(max(-1.0, min(1.0, (clear - r) / R)))
        for k in range(11):
            a = a0 + (math.pi - 2 * a0) * k / 10
            pts.append((xc + R * math.cos(a), r + R * math.sin(a)))
    pts.append((rear, clear))
    return pts + top

def wheel(name, xc, half_w, r, width, g, dual=False):
    for s in (1, -1):
        for d in ((0, 1) if dual else (0,)):
            yo = s * (half_w - width / 2 - 0.02 - d * (width + 0.03))
            cyl(f"{name}Tire{s}{d}", (xc, yo - width / 2, r), (xc, yo + width / 2, r), r, "civ_rubber", g, 18, bevel=r * 0.12)
            if d == 0:
                y_out = yo + s * width / 2
                cyl(f"{name}Rim{s}", (xc, y_out - s * 0.01, r), (xc, y_out + s * 0.012, r), r * 0.6, "civ_rim", g, 14, bevel=0.01)
                cyl(f"{name}Hub{s}", (xc, y_out, r), (xc, y_out + s * 0.03, r), r * 0.2, "civ_trim", g, 8, bevel=0.005)

def axles(name, wheels, half_w, width, g, dual_from=None):
    for i, (xc, r) in enumerate(wheels):
        wheel(f"{name}{i}", xc, half_w, r, width, g, dual=dual_from is not None and xc <= dual_from)

def lights_front(x, z, half_w, g, w=0.32, h=0.12):
    for s in (1, -1):
        box(f"Head{s}", (x, s * (half_w - 0.08 - w / 2), z), (0.06, w, h), "civ_head", g, 0.01)

def lights_rear(x, z, half_w, g, w=0.3, h=0.12):
    for s in (1, -1):
        box(f"Tail{s}", (x, s * (half_w - 0.06 - w / 2), z), (0.05, w, h), "civ_tail", g, 0.01)

def lightbar(x, z, width, g, colors=("civ_red", "civ_blue"), depth=0.3):
    box("BarBase", (x, 0, z), (depth + 0.04, width + 0.04, 0.06), "civ_trim", g, 0.01)
    box("BarL", (x, width / 4, z + 0.07), (depth, width / 2 - 0.02, 0.1), colors[0], g, 0.01)
    box("BarR", (x, -width / 4, z + 0.07), (depth, width / 2 - 0.02, 0.1), colors[1], g, 0.01)

def mirrors(x, z, half_w, mat, g, size=(0.16, 0.12, 0.1)):
    for s in (1, -1):
        box(f"Mirror{s}", (x, s * (half_w + size[1] / 2 + 0.02), z), size, mat, g, 0.01)

def side_panel(name, x0, x1, z0, z1, half_w, mat, g, thick=0.012):
    """A flat livery panel or window laid onto both flat body sides."""
    for s in (1, -1):
        box(f"{name}{s}", ((x0 + x1) / 2, s * (half_w + thick / 2), (z0 + z1) / 2), (x1 - x0, thick, z1 - z0), mat, g, 0)

def greenhouse(glass, roof, half_w, pillars, body, g):
    """Glass cabin (profile `glass`), painted roof (profile `roof`) and pillars, set in from the body side."""
    prism("Glass", glass, "y", -(half_w - 0.1), half_w - 0.1, "civ_glass", g, 0.02)
    prism("Roof", roof, "y", -(half_w - 0.08), half_w - 0.08, body, g, 0.02)
    for s in (1, -1):
        y = s * (half_w - 0.095)
        for i, p in enumerate(pillars):
            if p[0] == "beam":
                beam(f"Pillar{i}{s}", (p[1], y, p[2]), (p[3], y, p[4]), 0.05, 0.08, body, g, 0.01)
            else:  # ("plate", profile)
                prism(f"Pillar{i}{s}", p[1], "y", y - 0.03, y + 0.03, body, g, 0.01)

# ------------------------------------------------------------------ cars
def sedan(color="#23324a", taxi=False):
    g = _start("Taxi" if taxi else "Sedan"); P = paint("#f2b705" if taxi else color); W = 0.92
    wh = [(1.45, 0.33), (-1.42, 0.33)]
    prism("Body", side_profile(0.2, 2.42, -2.42, wh, [(-2.46, 0.55), (-2.42, 0.92), (-2.2, 1.0), (-1.7, 0.98), (0.95, 0.95),
          (1.5, 0.9), (2.25, 0.82), (2.46, 0.68), (2.46, 0.4)]), "y", -W, W, P, g, 0.05)
    greenhouse([(-1.72, 0.96), (-1.05, 1.4), (0.3, 1.43), (0.98, 0.96)], [(-1.1, 1.38), (0.36, 1.41), (0.31, 1.46), (-1.05, 1.44)], W,
               [("beam", 0.98, 0.96, 0.33, 1.43), ("beam", -0.27, 0.96, -0.3, 1.42),
                ("plate", [(-1.72, 0.96), (-1.25, 0.96), (-0.95, 1.4), (-1.06, 1.41)])], P, g)
    box("Grille", (2.45, 0, 0.6), (0.05, 0.8, 0.14), "civ_trim", g, 0.01)
    box("BumperF", (2.44, 0, 0.36), (0.1, 2 * W - 0.1, 0.16), "civ_trim", g, 0.02)
    box("BumperR", (-2.44, 0, 0.42), (0.1, 2 * W - 0.1, 0.16), "civ_trim", g, 0.02)
    lights_front(2.43, 0.72, W, g); lights_rear(-2.45, 0.86, W, g)
    mirrors(0.85, 1.02, W, P, g)
    for x in (0.35, -0.65):
        side_panel(f"Handle{x}", x - 0.08, x + 0.08, 0.84, 0.87, W, "civ_trim", g)
    axles("W", wh, W, 0.23, g)
    if taxi:  # roof sign and a dark side band
        box("SignMount", (-0.4, 0, 1.47), (0.3, 0.12, 0.04), "civ_trim", g, 0.005)
        box("Sign", (-0.4, 0, 1.57), (0.62, 0.22, 0.17), "civ_sign", g, 0.02)
        side_panel("Band", -2.2, 2.2, 0.62, 0.68, W, "civ_trim", g)
    return g

def suv(color="#9aa0a6", police=None):
    g = _start("SUV" if police is None else "Police"); W = 1.0
    body = paint({"ny": "#f4f4f2", "la": "#111214"}.get(police, color))
    roofc = paint("#f4f4f2") if police else body
    wh = [(1.5, 0.38), (-1.55, 0.38)]
    prism("Body", side_profile(0.28, 2.52, -2.52, wh, [(-2.56, 0.6), (-2.52, 1.05), (-2.4, 1.1), (1.2, 1.06), (1.8, 1.02),
          (2.4, 0.95), (2.56, 0.8), (2.56, 0.45)]), "y", -W, W, body, g, 0.05)
    greenhouse([(-2.42, 1.1), (-2.32, 1.72), (0.55, 1.76), (1.22, 1.08)], [(-2.37, 1.7), (0.6, 1.74), (0.55, 1.8), (-2.32, 1.77)], W,
               [("beam", 1.22, 1.08, 0.56, 1.75), ("beam", 0.0, 1.08, -0.02, 1.74), ("beam", -1.25, 1.1, -1.25, 1.73),
                ("plate", [(-2.42, 1.1), (-2.02, 1.1), (-1.97, 1.72), (-2.33, 1.72)])], roofc, g)
    for s in (1, -1):
        beam(f"RoofRail{s}", (-2.1, s * 0.72, 1.83), (0.3, s * 0.72, 1.83), 0.04, 0.04, "civ_trim", g, 0.005)
    box("Grille", (2.57, 0, 0.72), (0.05, 1.0, 0.24), "civ_trim", g, 0.01)
    box("BumperF", (2.55, 0, 0.45), (0.12, 2 * W - 0.1, 0.2), "civ_trim", g, 0.02)
    box("BumperR", (-2.55, 0, 0.5), (0.12, 2 * W - 0.1, 0.2), "civ_trim", g, 0.02)
    lights_front(2.55, 0.86, W, g, 0.34, 0.1)
    for s in (1, -1):
        box(f"Tail{s}", (-2.54, s * 0.84, 1.2), (0.05, 0.12, 0.3), "civ_tail", g, 0.01)
    mirrors(1.1, 1.15, W, body, g)
    axles("W", wh, W, 0.26, g)
    if police == "ny":  # white with a blue band
        side_panel("Band", -2.3, 2.35, 0.72, 0.9, W, paint("#1f4fa8"), g)
        side_panel("BandThin", -2.3, 2.35, 0.94, 0.97, W, paint("#1f4fa8"), g)
    if police == "la":  # black with white doors and roof
        side_panel("Doors", -1.3, 1.15, 0.4, 1.06, W, paint("#f4f4f2"), g)
    if police:
        lightbar(-0.35, 1.84, 1.4, g)
        for s in (1, -1):  # push bar
            box(f"PushBarV{s}", (2.66, s * 0.38, 0.75), (0.06, 0.06, 0.55), "civ_trim", g, 0.01)
        box("PushBarH", (2.68, 0, 0.88), (0.06, 0.9, 0.06), "civ_trim", g, 0.01)
    return g

def police(livery="ny"):
    return suv(police=livery)

def pickup(color="#7a1f1c"):
    g = _start("Pickup"); P = paint(color); W = 1.0
    wh = [(1.95, 0.42), (-1.75, 0.42)]
    prism("Body", side_profile(0.35, 2.96, -2.96, wh, [(-2.99, 0.55), (-2.96, 0.9), (-0.92, 0.9), (-0.92, 1.22), (1.05, 1.2),
          (1.6, 1.17), (2.8, 1.1), (2.99, 0.95), (2.99, 0.55)]), "y", -W, W, P, g, 0.05)
    greenhouse([(-0.9, 1.22), (-0.86, 1.9), (0.45, 1.93), (1.05, 1.22)], [(-0.89, 1.88), (0.5, 1.91), (0.45, 1.97), (-0.86, 1.95)], W,
               [("beam", 1.05, 1.22, 0.46, 1.92), ("beam", 0.08, 1.22, 0.06, 1.92),
                ("plate", [(-0.9, 1.22), (-0.68, 1.22), (-0.66, 1.9), (-0.86, 1.9)])], P, g)
    for s in (1, -1):
        box(f"BedWall{s}", (-1.93, s * (W - 0.05), 1.07), (2.02, 0.1, 0.36), P, g, 0.02)
    box("Tailgate", (-2.92, 0, 1.07), (0.1, 2 * W, 0.36), P, g, 0.02)
    box("BedLiner", (-1.93, 0, 0.91), (1.95, 2 * W - 0.2, 0.02), "civ_trim", g, 0)
    box("Grille", (2.99, 0, 0.92), (0.05, 1.2, 0.36), "civ_chrome", g, 0.01)
    box("BumperF", (2.98, 0, 0.55), (0.14, 2 * W, 0.2), "civ_chrome", g, 0.02)
    box("BumperR", (-2.98, 0, 0.6), (0.14, 2 * W, 0.18), "civ_chrome", g, 0.02)
    lights_front(2.98, 1.0, W, g, 0.3, 0.16)
    for s in (1, -1):
        box(f"Tail{s}", (-2.98, s * 0.92, 1.05), (0.05, 0.12, 0.3), "civ_tail", g, 0.01)
    mirrors(1.0, 1.32, W, "civ_trim", g, (0.18, 0.16, 0.22))
    axles("W", wh, W, 0.28, g)
    return g

# ------------------------------------------------------------------ trucks
def box_truck():
    g = _start("BoxTruck"); cab = paint("#e9e9e6"); boxc = paint("#f3f3f1", 0.5, 0.2)
    wh = [(3.0, 0.45), (-2.1, 0.45)]
    box("Frame", (-0.4, 0, 0.78), (7.6, 0.9, 0.24), "civ_trim", g, 0.02)
    prism("Cab", side_profile(0.55, 4.15, 2.0, [wh[0]], [(2.0, 2.55), (2.2, 2.62), (3.9, 2.58), (4.15, 2.3), (4.2, 1.5), (4.2, 0.75)]),
          "y", -1.0, 1.0, cab, g, 0.05)
    box("Windshield", (4.18, 0, 1.92), (0.05, 1.75, 0.72), "civ_glass", g, 0.01)
    side_panel("CabWin", 3.0, 3.95, 1.6, 2.25, 1.0, "civ_glass", g)
    box("GrilleCab", (4.21, 0, 1.15), (0.04, 1.2, 0.4), "civ_trim", g, 0.01)
    box("BumperF", (4.2, 0, 0.62), (0.16, 2.0, 0.2), "civ_trim", g, 0.02)
    lights_front(4.2, 0.95, 1.0, g, 0.28, 0.14)
    mirrors(3.9, 2.0, 1.0, "civ_trim", g, (0.08, 0.1, 0.45))
    box("Box", (-1.1, 0, 2.35), (6.2, 2.45, 2.6), boxc, g, 0.04)
    box("BoxSkirt", (-1.1, 0, 0.98), (6.0, 2.3, 0.16), "civ_trim", g, 0.01)
    for z in (1.12, 3.6):
        side_panel(f"Rail{z}", -4.2, 2.0, z - 0.03, z + 0.03, 1.225, "civ_alu", g)
    box("RearDoor", (-4.22, 0, 2.3), (0.03, 2.25, 2.4), "civ_alu", g, 0.01)
    for i in range(6):
        box(f"DoorRib{i}", (-4.24, 0, 1.3 + i * 0.4), (0.02, 2.2, 0.03), "civ_trim", g, 0)
    lights_rear(-4.22, 1.15, 1.2, g)
    axles("W", wh, 1.1, 0.26, g, dual_from=0)
    return g

def semi():
    g = _start("Semi"); cab = paint("#1d3b6e"); trailer = paint("#e6e7e8", 0.5, 0.1)
    fw, dr = (9.4, 0.52), [(5.2, 0.52), (3.9, 0.52)]
    box("Rails", (6.0, 0, 1.0), (6.0, 1.0, 0.3), "civ_trim", g, 0.02)
    prism("Hood", side_profile(0.75, 10.55, 8.2, [fw], [(8.2, 2.15), (10.25, 2.05), (10.6, 1.75), (10.6, 0.9)]), "y", -1.15, 1.15, cab, g, 0.06)
    prism("Cab", [(5.0, 1.0), (5.0, 3.85), (6.4, 3.95), (7.2, 3.12), (7.95, 3.04), (8.25, 2.2), (8.25, 1.0)], "y", -1.2, 1.2, cab, g, 0.06)
    prism("Windshield", [(8.27, 2.2), (7.97, 3.02), (7.93, 3.0), (8.23, 2.2)], "y", -1.08, 1.08, "civ_glass", g, 0)
    side_panel("CabWin", 7.2, 7.95, 2.3, 2.95, 1.2, "civ_glass", g)
    box("Grille", (10.62, 0, 1.35), (0.05, 1.1, 0.95), "civ_chrome", g, 0.01)
    box("BumperF", (10.62, 0, 0.75), (0.18, 2.4, 0.3), "civ_chrome", g, 0.03)
    lights_front(10.55, 1.55, 1.15, g, 0.28, 0.16)
    mirrors(8.1, 2.4, 1.2, "civ_chrome", g, (0.08, 0.1, 0.5))
    for s in (1, -1):
        cyl(f"Tank{s}", (6.1, s * 0.95, 0.9), (7.5, s * 0.95, 0.9), 0.32, "civ_chrome", g, 16, bevel=0.03)
        cyl(f"Stack{s}", (4.9, s * 1.1, 1.6), (4.9, s * 1.1, 4.25), 0.09, "civ_chrome", g, 10)
        box(f"Step{s}", (7.6, s * 1.2, 0.75), (0.6, 0.15, 0.06), "civ_alu", g, 0.01)
    box("FifthWheel", (4.4, 0, 1.18), (1.0, 0.9, 0.08), "civ_trim", g, 0.01)
    axles("T", [fw] + dr, 1.25, 0.3, g, dual_from=6.0)
    # 53 ft trailer
    box("Trailer", (-2.4, 0, 2.7), (16.2, 2.6, 2.9), trailer, g, 0.05)
    for i in range(13):
        side_panel(f"Rib{i}", 4.9 - i * 1.2 - 0.03, 4.9 - i * 1.2 + 0.03, 1.3, 4.1, 1.3, "civ_alu", g)
    side_panel("TrailerRail", -10.4, 5.6, 1.25, 1.35, 1.3, "civ_alu", g)
    box("TrailerFrame", (-9.2, 0, 1.1), (2.6, 1.0, 0.3), "civ_trim", g, 0.01)
    for s in (1, -1):
        box(f"Skirt{s}", (-3.5, s * 1.22, 0.95), (6.5, 0.04, 0.55), "civ_trim", g, 0.01)
        box(f"Landing{s}", (3.2, s * 0.85, 0.7), (0.14, 0.14, 1.1), "civ_alu", g, 0.01)
    box("RearDoors", (-10.52, 0, 2.7), (0.04, 2.5, 2.8), "civ_alu", g, 0.01)
    box("DoorSplit", (-10.55, 0, 2.7), (0.02, 0.04, 2.8), "civ_trim", g, 0)
    box("Underride", (-10.3, 0, 0.75), (0.12, 2.4, 0.12), "civ_trim", g, 0.01)
    lights_rear(-10.55, 1.35, 1.3, g)
    axles("R", [(-8.6, 0.5), (-9.9, 0.5)], 1.3, 0.3, g, dual_from=0)
    return g

# ------------------------------------------------------------------ emergency
def ambulance():
    g = _start("Ambulance"); white = paint("#f4f4f2"); red = paint("#c4161c")
    wh = [(2.55, 0.4), (-1.55, 0.4)]
    prism("Cab", side_profile(0.35, 3.45, 0.9, [wh[0]], [(0.9, 2.45), (1.05, 2.5), (1.55, 2.48), (2.05, 1.55), (3.3, 1.32),
          (3.48, 1.05), (3.5, 0.6)]), "y", -1.0, 1.0, white, g, 0.05)
    prism("Windshield", [(1.56, 2.4), (2.04, 1.58), (2.0, 1.56), (1.52, 2.4)], "y", -0.92, 0.92, "civ_glass", g, 0)
    side_panel("CabWin", 1.0, 1.75, 1.65, 2.3, 1.0, "civ_glass", g)
    box("Grille", (3.5, 0, 0.95), (0.04, 0.9, 0.3), "civ_chrome", g, 0.01)
    box("BumperF", (3.5, 0, 0.55), (0.14, 2.0, 0.2), "civ_chrome", g, 0.02)
    lights_front(3.48, 1.08, 1.0, g, 0.26, 0.14)
    mirrors(1.95, 1.75, 1.0, "civ_trim", g, (0.08, 0.1, 0.35))
    box("Module", (-1.25, 0, 1.95), (4.3, 2.4, 2.2), white, g, 0.05)
    side_panel("Stripe", -3.4, 0.9, 1.35, 1.6, 1.2, red, g)
    side_panel("CabStripe", 0.9, 3.3, 1.15, 1.32, 1.0, red, g)
    side_panel("SideWin", -0.4, 0.4, 2.1, 2.6, 1.2, "civ_glass", g)
    side_panel("Compartment", -3.0, -2.0, 0.95, 1.3, 1.2, "civ_alu", g)
    for s in (1, -1):  # warning lights on the module corners
        box(f"WarnF{s}", (0.85, s * 1.05, 3.08), (0.08, 0.3, 0.1), "civ_red", g, 0.01)
        box(f"WarnR{s}", (-3.37, s * 1.05, 3.0), (0.06, 0.3, 0.12), "civ_red", g, 0.01)
        box(f"WarnSide{s}", (-1.25, s * 1.21, 2.95), (0.3, 0.03, 0.1), "civ_red", g, 0.01)
        box(f"RearWin{s}", (-3.41, s * 0.55, 2.3), (0.02, 0.5, 0.45), "civ_glass", g, 0)
    box("WarnCenter", (0.85, 0, 3.08), (0.08, 0.5, 0.1), "civ_head", g, 0.01)
    lightbar(1.2, 2.5, 1.5, g, ("civ_red", "civ_red"), 0.25)
    box("RearStep", (-3.5, 0, 0.62), (0.3, 1.9, 0.08), "civ_alu", g, 0.01)
    lights_rear(-3.4, 1.05, 1.2, g)
    axles("W", wh, 1.1, 0.25, g, dual_from=0)
    return g

def fire_engine(ladder=False):
    g = _start("LadderTruck" if ladder else "FireEngine"); red = paint("#a8100f"); white = paint("#f4f4f2"); W = 1.25
    F, R = (6.1, -6.2) if ladder else (5.2, -5.2)
    fw = (F - 1.4, 0.55); rw = [(-2.6, 0.55), (-3.95, 0.55)] if ladder else [(-2.3, 0.55)]
    prism("Cab", side_profile(0.6, F, F - 2.9, [fw], [(F - 2.9, 3.05), (F - 0.6, 3.05), (F - 0.1, 2.62), (F + 0.05, 1.5), (F + 0.05, 0.7)]),
          "y", -W, W, red, g, 0.05)
    box("CabRoof", (F - 1.75, 0, 3.08), (2.3, 2 * W - 0.04, 0.06), white, g, 0.01)
    box("Windshield", (F + 0.07, 0, 2.05), (0.03, 2.2, 0.75), "civ_glass", g, 0)
    prism("UpperGlass", [(F - 0.6, 3.0), (F - 0.1, 2.6), (F - 0.13, 2.58), (F - 0.63, 2.98)], "y", -1.1, 1.1, "civ_glass", g, 0)
    side_panel("WinFront", F - 1.1, F - 0.25, 1.8, 2.6, W, "civ_glass", g)
    side_panel("WinCrew", F - 2.6, F - 1.4, 1.8, 2.75, W, "civ_glass", g)
    side_panel("CabStripe", F - 2.9, F, 1.0, 1.12, W, white, g)
    box("Grille", (F + 0.08, 0, 1.2), (0.03, 1.3, 0.5), "civ_chrome", g, 0.01)
    box("BumperF", (F + 0.25, 0, 0.75), (0.5, 2 * W, 0.3), "civ_chrome", g, 0.03)
    lights_front(F + 0.08, 1.0, W, g, 0.3, 0.16)
    mirrors(F - 0.2, 2.2, W, "civ_chrome", g, (0.08, 0.1, 0.45))
    lightbar(F - 0.5, 3.12, 2.0, g, ("civ_red", "civ_red"), 0.3)
    box("PumpPanel", (F - 3.3, 0, 1.6), (0.8, 2 * W - 0.05, 1.9), "civ_chrome", g, 0.02)
    prism("Body", side_profile(0.7, F - 3.7, R, rw, [(R, 2.7), (F - 3.7, 2.7)]), "y", -W, W, red, g, 0.04)
    x0, x1 = R + 0.3, F - 3.9
    n = 3 if not ladder else 4
    step = (x1 - x0) / n
    for i in range(n):  # roll-up compartment doors
        side_panel(f"Comp{i}", x0 + i * step + 0.08, x0 + (i + 1) * step - 0.08, 1.2, 2.55, W, "civ_alu", g)
    side_panel("BodyStripe", R, F - 3.7, 1.0, 1.12, W, white, g)
    if not ladder:
        box("HoseBed", (R + 2.5, 0, 2.78), (4.6, 2.2, 0.16), "civ_trim", g, 0.01)
        for i in range(5):
            box(f"Hose{i}", (R + 2.5, -0.8 + i * 0.4, 2.9), (4.4, 0.34, 0.12), paint("#d8c9a0", 0.8, 0), g, 0.03)
        for s in (1, -1):  # ground ladders on the side rack
            beam(f"Ladder{s}", (R + 0.4, s * 1.32, 2.4), (F - 4.0, s * 1.32, 2.4), 0.06, 0.3, "civ_alu", g, 0.01)
    else:
        cyl("Turntable", (R + 1.5, 0, 2.7), (R + 1.5, 0, 2.95), 1.0, "civ_alu", g, 20, bevel=0.03)
        box("Pedestal", (R + 1.5, 0, 3.25), (1.0, 1.1, 0.6), red, g, 0.03)
        box("LadderRest", (F - 1.6, 0, 3.3), (0.3, 1.0, 0.45), "civ_alu", g, 0.02)
        L0, L1 = R + 1.2, F + 0.9
        for sec, (hw, z) in enumerate(((0.55, 3.55), (0.45, 3.62))):  # two nested ladder sections
            a, b = (L0, L1) if sec == 0 else (L0 + 4.0, L1 + 0.4)
            for s in (1, -1):
                beam(f"Rail{sec}{s}", (a, s * hw, z), (b, s * hw, z), 0.06, 0.08, "civ_alu", g, 0.01)
                beam(f"TopRail{sec}{s}", (a + 0.3, s * hw, z + 0.42), (b - 0.3, s * hw, z + 0.42), 0.05, 0.05, "civ_alu", g, 0.01)
                for k in range(int((b - a - 0.6) / 1.2) + 1):
                    x = a + 0.3 + k * 1.2
                    beam(f"Truss{sec}{s}{k}", (x, s * hw, z), (x + 0.6, s * hw, z + 0.42), 0.03, 0.03, "civ_alu", g, 0)
            for k in range(int((b - a) / 0.36)):
                x = a + 0.18 + k * 0.36
                cyl(f"Rung{sec}{k}", (x, -hw, z), (x, hw, z), 0.022, "civ_alu", g, 6)
        for s in (1, -1):
            box(f"Outrigger{s}", (R + 1.5, s * 1.35, 0.85), (0.35, 0.3, 0.6), "civ_trim", g, 0.01)
    for s in (1, -1):
        box(f"WarnRear{s}", (R - 0.02, s * 1.05, 2.5), (0.05, 0.2, 0.15), "civ_red", g, 0.01)
    lights_rear(R - 0.02, 1.0, W, g)
    axles("W", [fw] + rw, 1.25, 0.32, g, dual_from=0)
    return g

# ------------------------------------------------------------------ buses
def city_bus():
    g = _start("CityBus"); white = paint("#eef0f2"); blue = paint("#1f4f9c"); F, R, W = 6.1, -6.1, 1.28
    wh = [(3.9, 0.5), (-1.9, 0.5)]
    prism("Body", side_profile(0.32, F, R, wh, [(R - 0.02, 0.9), (R, 2.95), (R + 0.3, 3.05), (F - 0.35, 3.05), (F + 0.02, 2.85), (F + 0.06, 0.9)]),
          "y", -W, W, white, g, 0.06)
    box("Windshield", (F + 0.05, 0, 1.85), (0.03, 2.3, 1.55), "civ_glass", g, 0)
    box("DestSign", (F + 0.06, 0, 2.75), (0.02, 1.7, 0.22), "civ_amber", g, 0)
    side_panel("Windows", R + 0.5, F - 1.9, 1.3, 2.55, W, "civ_glass", g)
    side_panel("DriverWin", F - 1.0, F - 0.2, 1.3, 2.55, W, "civ_glass", g)
    x = R + 0.5
    while x < F - 1.9:  # window pillars
        side_panel(f"Post{x:.1f}", x - 0.05, x + 0.05, 1.3, 2.55, W + 0.008, white, g)
        x += 1.4
    for i, xc in enumerate((F - 1.45, -0.6)):  # doors on the curb side
        box(f"Door{i}", (xc, -(W + 0.008), 1.55), (1.1, 0.016, 2.3), "civ_glass", g, 0)
        box(f"DoorSplit{i}", (xc, -(W + 0.018), 1.55), (0.04, 0.01, 2.3), "civ_trim", g, 0)
    side_panel("Skirt", R, F, 0.45, 0.95, W, blue, g)
    box("SkirtFront", (F + 0.07, 0, 0.7), (0.02, 2.4, 0.5), blue, g, 0)
    box("Roof AC", (-1.6, 0, 3.2), (3.2, 1.9, 0.3), white, g, 0.06)
    box("RearWin", (R - 0.02, 0, 2.3), (0.03, 2.0, 0.6), "civ_glass", g, 0)
    lights_front(F + 0.06, 0.75, W, g, 0.28, 0.14); lights_rear(R - 0.03, 1.1, W, g, 0.22, 0.3)
    mirrors(F - 0.1, 2.4, W, "civ_trim", g, (0.08, 0.1, 0.4))
    axles("W", wh, W, 0.3, g, dual_from=0)
    return g

def school_bus():
    g = _start("SchoolBus"); yel = paint("#f5b301"); F, R, W = 5.5, -5.5, 1.22
    fw, rw = (4.55, 0.5), (-2.2, 0.5)
    prism("Hood", side_profile(0.6, F, 3.95, [fw], [(3.95, 1.65), (5.25, 1.55), (5.56, 1.3), (5.56, 0.75)]), "y", -1.05, 1.05, yel, g, 0.06)
    prism("Body", side_profile(0.62, 4.05, R, [rw], [(R - 0.02, 2.6), (R + 0.25, 3.0), (3.8, 3.0), (4.05, 2.72)]), "y", -W, W, yel, g, 0.08)
    box("Windshield", (4.07, 0, 2.2), (0.03, 2.1, 0.82), "civ_glass", g, 0)
    box("Grille", (5.57, 0, 1.0), (0.04, 0.9, 0.45), "civ_chrome", g, 0.01)
    box("BumperF", (5.6, 0, 0.65), (0.14, 2.3, 0.22), "civ_trim", g, 0.02)
    box("BumperR", (R - 0.06, 0, 0.75), (0.14, 2.4, 0.22), "civ_trim", g, 0.02)
    x = -4.9
    while x < 3.3:  # passenger windows
        side_panel(f"Win{x:.1f}", x, x + 0.68, 1.85, 2.52, W, "civ_glass", g)
        x += 0.8
    for z in (1.0, 1.35, 1.72):  # black rub rails
        side_panel(f"Rub{z}", R + 0.05, 4.0, z - 0.03, z + 0.03, W, "civ_trim", g)
    box("Door", (3.55, -(W + 0.008), 1.75), (0.75, 0.016, 2.0), "civ_glass", g, 0)
    box("RearWin", (R - 0.02, 0, 2.25), (0.03, 1.6, 0.5), "civ_glass", g, 0)
    for s in (1, -1):  # roof warning lights, amber outside red
        for xx, sgn in ((3.95, 1), (R + 0.05, -1)):
            box(f"WarnA{xx}{s}", (xx, s * 0.55, 2.82), (0.05, 0.18, 0.16), "civ_amber", g, 0.01)
            box(f"WarnR{xx}{s}", (xx, s * 0.85, 2.82), (0.05, 0.18, 0.16), "civ_red", g, 0.01)
    box("StopArm", (3.35, W + 0.06, 1.8), (0.32, 0.02, 0.32), "civ_red", g, 0.01)
    lights_front(5.56, 1.2, 1.05, g, 0.22, 0.14); lights_rear(R - 0.03, 1.2, W, g, 0.2, 0.2)
    mirrors(5.0, 2.0, 1.05, "civ_trim", g, (0.08, 0.12, 0.3))
    axles("W", [fw, rw], W, 0.3, g, dual_from=0)
    return g

# ------------------------------------------------------------------ ferry
def ferry():
    """Double-ended commuter ferry, ~90 m, orange, both ends identical."""
    g = _start("Ferry"); orange = paint("#e8601c", 0.45, 0.3); hull = paint("#2a2d33", 0.6, 0.1); white = paint("#eceae4", 0.5, 0.1)
    def plan(L, Wd, taper):
        return [(L, 0), (L - taper, Wd * 0.85), (L - taper * 1.6, Wd), (-L + taper * 1.6, Wd), (-L + taper, Wd * 0.85),
                (-L, 0), (-L + taper, -Wd * 0.85), (-L + taper * 1.6, -Wd), (L - taper * 1.6, -Wd), (L - taper, -Wd * 0.85)]
    prism("Hull", plan(45, 10, 7), "z", -3, 1.5, hull, g, 0.2)
    prism("HullUpper", plan(45, 10, 7), "z", 1.5, 3.4, orange, g, 0.15)
    prism("Rubrail", plan(45.3, 10.25, 7), "z", 3.4, 3.7, "civ_trim", g, 0.05)
    prism("Deck1", plan(41, 9.2, 6), "z", 3.7, 7.4, orange, g, 0.15)
    prism("Deck2", plan(36, 8.2, 5), "z", 7.4, 10.8, orange, g, 0.12)
    prism("Deck3", plan(22, 6.0, 3), "z", 10.8, 13.2, white, g, 0.1)
    for deck, (x0, half, z0, z1) in enumerate(((33, 9.2, 4.8, 6.6), (29, 8.2, 8.4, 10.1), (17, 6.0, 11.5, 12.7))):
        x = -x0
        while x < x0:
            side_panel(f"Win{deck}{x:.0f}", x, x + 1.3, z0, z1, half, "civ_glass", g, 0.03)
            x += 1.9
    for e in (1, -1):  # pilot houses and bow ramps at both ends
        box(f"Pilot{e}", (e * 19, 0, 14.6), (5, 9, 2.8), white, g, 0.08)
        box(f"PilotGlass{e}", (e * 21.53, 0, 14.9), (0.06, 8.2, 1.2), "civ_glass", g, 0)
        side_panel(f"PilotSide{e}", e * 19 - 2.2, e * 19 + 2.2, 14.5, 15.5, 4.5, "civ_glass", g, 0.03)
        box(f"Ramp{e}", (e * 43.5, 0, 3.6), (3, 7, 0.3), "civ_trim", g, 0.05)
        box(f"Stack{e}", (e * 7, 0, 15), (3, 2.2, 3.6), white, g, 0.08)
        box(f"StackTop{e}", (e * 7, 0, 16.9), (3.1, 2.3, 0.3), hull, g, 0.03)
        box(f"Light{e}", (e * 21.6, 0, 16.2), (0.3, 0.6, 0.3), "civ_head", g, 0.02)
    cyl("Mast", (0, 0, 13.2), (0, 0, 23), 0.3, white, g, 10)
    beam("Yard", (0, -3, 21), (0, 3, 21), 0.2, 0.2, white, g, 0.02)
    for s in (1, -1):  # life raft canisters and rails
        for i in range(8):
            cyl(f"Raft{s}{i}", (-14 + i * 4, s * 7.6, 11.2), (-12.8 + i * 4, s * 7.6, 11.2), 0.55, white, g, 12, bevel=0.05)
        side_panel(f"Rail2{s}", -34, 34, 11.0, 11.12, 8.6, white, g, 0.06)
    return g
