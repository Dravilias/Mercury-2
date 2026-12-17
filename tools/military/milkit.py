# Military vehicles that have no usable free model: built here from the shared primitives
# (tools/aliens/kit2.py) and materials (tools/city/civkit.py), or kitbashed onto a downloaded model.
#   rhib()    Combatant Craft Assault / RHIB, ~12 m
#   mkvi()    Mark VI patrol boat, ~26 m
#   mrzr()    Polaris MRZR light tactical vehicle, ~3.6 m
#   lcac()    LCAC hovercraft, ~26 m
#   shorad()  Stryker M-SHORAD: the downloaded Stryker with an air-defense turret
#   m88()     M88 recovery vehicle: the Abrams hull with the turret cut off and an M88 casemate, boom and blade
# Units are meters. +X is forward, +Z is up. Every builder returns its root empty.
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "aliens"))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "city"))
import bpy, bmesh
from mathutils import Vector
import kit2, civkit
from kit2 import M, prism, box, beam, cyl, empty
from civkit import _start, paint, side_panel, wheel

ASSETS = os.path.join(os.path.dirname(os.path.dirname(HERE)), "game", "assets")
NAVY = "#5d6670"; NAVY_DARK = "#3c434b"; OD = "#4d5232"; TAN = "#a38f68"

def m2_gun(name, x, y, z, g, yaw=0.0):
    """A pintle-mounted .50 cal: post, receiver, barrel, ammo can."""
    pv = empty(name, (x, y, z), g, (0, 0, yaw))
    cyl(name + "Post", (0, 0, 0), (0, 0, 0.45), 0.04, "civ_trim", pv, 8)
    box(name + "Recv", (0.05, 0, 0.55), (0.55, 0.15, 0.17), "civ_trim", pv, 0.01)
    cyl(name + "Barrel", (0.3, 0, 0.55), (1.35, 0, 0.55), 0.025, "civ_trim", pv, 8)
    box(name + "Can", (0.05, 0.15, 0.48), (0.28, 0.11, 0.18), paint(OD), pv, 0.01)
    return pv

def _hull(name, stations, mat, g, chine=0.35):
    """Boat hull lofted through stations (x, half_beam, keel_z, deck_z); deep-V bottom with a hard chine."""
    bm = bmesh.new(); rings = []
    for x, hb, kz, dz in stations:
        cz = kz + (dz - kz) * chine
        pts = [(x, 0, kz), (x, -hb * 0.92, cz), (x, -hb, dz), (x, hb, dz), (x, hb * 0.92, cz)]
        rings.append([bm.verts.new(p) for p in pts])
    n = 5
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = kit2._finish(kit2._obj(name, bm), mat, g, 0.03)
    for p in ob.data.polygons:
        p.use_smooth = False
    return ob

# ------------------------------------------------------------------ boats
def _rail(name, pts, z, h, g, mat="civ_alu", step=1.2):
    """Deck railing along a polyline of (x, y) points: posts every `step` m and a top rail."""
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        A, B = Vector((a[0], a[1], z + h)), Vector((b[0], b[1], z + h))
        beam(f"{name}Top{i}", A, B, 0.04, 0.04, mat, g, 0)
        n = max(1, int((B - A).length / step))
        for k in range(n + 1):
            p = A.lerp(B, k / n)
            cyl(f"{name}Post{i}_{k}", (p.x, p.y, z), (p.x, p.y, z + h), 0.025, mat, g, 6)

def rhib():
    g = _start("RHIB"); hullc = paint("#4a5159", 0.6, 0.1); grey = paint("#8a939b", 0.55, 0.15); collar = paint("#24282c", 0.8, 0)
    deck = paint("#5c646b", 0.85, 0); white = paint("#e9ebec", 0.5, 0.1)
    _hull("Hull", [(-6.0, 1.35, -0.25, 0.9), (-2.0, 1.4, -0.45, 0.9), (2.5, 1.3, -0.5, 0.95), (4.8, 0.85, -0.2, 1.05), (6.2, 0.05, 0.35, 1.15)], hullc, g)
    box("NonSkid", (-1.5, 0, 0.91), (8.4, 2.2, 0.03), deck, g, 0)  # inside the full-beam part of the hull only
    for s in (1, -1):  # foam collar along both sides
        beam(f"Collar{s}", (-5.9, s * 1.42, 1.0), (3.6, s * 1.4, 1.02), 0.34, 0.34, collar, g, 0.1)
        beam(f"CollarBow{s}", (3.6, s * 1.4, 1.02), (6.1, s * 0.12, 1.15), 0.32, 0.32, collar, g, 0.1)
    # cabin with a sloped front window band, side windows and a door
    prism("Cabin", [(-1.6, 0.95), (2.2, 0.95), (2.7, 1.55), (2.3, 2.25), (-1.5, 2.3)], "y", -1.0, 1.0, grey, g, 0.04)
    prism("CabinGlass", [(2.21, 1.6), (2.62, 1.6), (2.32, 2.15), (2.0, 2.15)], "y", -0.92, 0.92, "civ_glass", g, 0)
    side_panel("CabinWin", 0.3, 1.9, 1.65, 2.05, 1.0, "civ_glass", g)
    side_panel("CabinDoor", -1.2, -0.3, 1.0, 2.1, 1.0, paint("#737c84", 0.55, 0.1), g)
    box("CabinRoof", (0.4, 0, 2.33), (3.6, 1.9, 0.06), grey, g, 0.02)
    box("Raft", (-0.6, 0, 2.5), (1.2, 0.7, 0.3), white, g, 0.08)
    # stern arch with radar, lights and antennas
    for s in (1, -1):
        beam(f"ArchLeg{s}", (-4.6, s * 1.15, 1.0), (-4.3, s * 0.9, 3.0), 0.1, 0.1, "civ_alu", g, 0.01)
    beam("ArchTop", (-4.3, -0.9, 3.0), (-4.3, 0.9, 3.0), 0.1, 0.1, "civ_alu", g, 0.01)
    cyl("Radome", (-4.3, 0, 3.05), (-4.3, 0, 3.3), 0.4, white, g, 16, bevel=0.04)
    for s in (1, -1):
        cyl(f"Whip{s}", (-4.3, s * 0.8, 3.05), (-4.5, s * 0.8, 4.8), 0.012, "civ_trim", g, 6)
        box(f"NavLight{s}", (2.0, s * 1.02, 2.1), (0.1, 0.04, 0.08), "civ_red" if s > 0 else paint("#18c23a"), g, 0)
    box("SearchLight", (2.4, 0, 2.3), (0.2, 0.25, 0.18), "civ_head", g, 0.02)
    for x in (-2.6, -3.4):  # jockey seats behind the cabin
        box(f"Seat{x}", (x, 0, 1.25), (0.5, 0.6, 0.6), collar, g, 0.05)
    m2_gun("GunBow", 3.6, 0, 1.0, g)
    m2_gun("GunAftL", -5.0, 0.8, 1.0, g, math.pi * 0.75)
    m2_gun("GunAftR", -5.0, -0.8, 1.0, g, -math.pi * 0.75)
    for s in (1, -1):  # waterjet nozzles and stern bitts
        box(f"Jet{s}", (-6.1, s * 0.6, 0.15), (0.4, 0.45, 0.4), "civ_trim", g, 0.03)
        cyl(f"Bitt{s}", (-5.7, s * 1.0, 0.92), (-5.7, s * 1.0, 1.15), 0.06, "civ_alu", g, 8)
    return g

def mkvi():
    g = _start("MarkVI"); grey = paint("#8c959d", 0.55, 0.15); hullc = paint("#737c85", 0.55, 0.15)
    deck = paint("#555c63", 0.85, 0); white = paint("#eceeef", 0.5, 0.1); black = paint("#202326", 0.7, 0)
    st = [(-13.0, 2.75, 0.0, 2.2), (-6.0, 2.85, -0.6, 2.2), (4.0, 2.7, -0.75, 2.35), (9.5, 1.8, -0.4, 2.6), (13.2, 0.05, 0.9, 2.9)]
    _hull("Hull", st, hullc, g)
    box("NonSkid", (-4.0, 0, 2.21), (17.0, 5.0, 0.03), deck, g, 0)  # inside the full-beam part of the hull only
    # deckhouse, bridge with wraparound windows, bridge wings
    prism("House", [(-4.5, 2.2), (3.5, 2.2), (4.6, 3.4), (3.8, 4.9), (-4.2, 4.9)], "y", -2.1, 2.1, grey, g, 0.06)
    prism("Bridge", [(1.0, 4.9), (3.7, 4.9), (4.2, 5.4), (3.6, 6.3), (1.2, 6.3)], "y", -1.7, 1.7, grey, g, 0.05)
    prism("BridgeGlass", [(3.72, 5.4), (4.15, 5.4), (3.62, 6.2), (3.3, 6.2)], "y", -1.6, 1.6, "civ_glass", g, 0)
    side_panel("HouseWin", -2.5, 3.0, 3.6, 4.2, 2.1, "civ_glass", g)
    side_panel("BridgeWin", 1.5, 3.4, 5.5, 6.1, 1.7, "civ_glass", g)
    side_panel("HouseDoor", -3.8, -3.0, 2.3, 4.2, 2.1, paint("#6f7880", 0.55, 0.1), g)
    for s in (1, -1):
        box(f"Wing{s}", (2.6, s * 2.2, 5.0), (1.4, 1.0, 0.12), grey, g, 0.02)
    box("BridgeRoof", (2.3, 0, 6.35), (2.6, 3.4, 0.08), grey, g, 0.02)
    # mast with radar, lights and antennas
    beam("MastPole", (0.5, 0, 6.3), (0.2, 0, 10.2), 0.25, 0.25, grey, g, 0.02)
    beam("Yard", (0.3, -1.6, 9.2), (0.3, 1.6, 9.2), 0.12, 0.12, grey, g, 0.01)
    box("Radar", (0.3, 0, 9.8), (0.4, 2.4, 0.15), black, g, 0.02)
    cyl("Dome", (0.25, 0, 10.2), (0.25, 0, 10.6), 0.38, white, g, 16, bevel=0.04)
    for s in (1, -1):
        cyl(f"Whip{s}", (0.3, s * 1.5, 9.25), (0.2, s * 1.5, 11.5), 0.015, black, g, 6)
        box(f"NavLight{s}", (3.0, s * 2.71, 5.1), (0.15, 0.05, 0.1), "civ_red" if s > 0 else paint("#18c23a"), g, 0)
    box("Searchlight", (3.6, 0, 6.5), (0.3, 0.35, 0.25), "civ_head", g, 0.02)
    # exhaust stacks and life rafts on the house roof
    for s in (1, -1):
        box(f"Exhaust{s}", (-3.6, s * 1.4, 5.25), (0.7, 0.5, 0.7), black, g, 0.04)
        for i in range(2):
            cyl(f"Raft{s}{i}", (-2.4 + i * 1.3, s * 1.5, 5.15), (-1.4 + i * 1.3, s * 1.5, 5.15), 0.32, white, g, 12, bevel=0.04)
    for x, yaw in ((8.2, 0.0), (-9.2, math.pi)):  # Mk38 25 mm gun mounts fore and aft
        mount = empty(f"Mk38{x}", (x, 0, 2.28), g, (0, 0, yaw))
        cyl(f"Mk38Base{x}", (0, 0, 0), (0, 0, 0.5), 0.7, deck, mount, 16, bevel=0.03)
        prism(f"Mk38House{x}", [(-0.7, 0.5), (0.8, 0.5), (1.0, 0.9), (0.6, 1.4), (-0.6, 1.4)], "y", -0.6, 0.6, grey, mount, 0.04)
        cyl(f"Mk38Barrel{x}", (0.9, 0, 1.0), (3.2, 0, 1.05), 0.06, black, mount, 10)
        box(f"Mk38Eye{x}", (0.2, 0.75, 1.25), (0.4, 0.3, 0.3), black, mount, 0.02)
        box(f"Mk38Ammo{x}", (-0.3, -0.75, 0.9), (0.6, 0.3, 0.4), grey, mount, 0.02)
    for s in (1, -1):
        m2_gun(f"Gun50{s}", -1.0, s * 2.35, 2.25, g, s * math.pi / 2)
    # deck railings following the hull edge (posts stay inside the beam)
    for s in (1, -1):
        _rail(f"Rail{s}", [(-12.6, s * 2.6), (-6.0, s * 2.7), (4.0, s * 2.55), (9.3, s * 1.65), (12.4, s * 0.35)], 2.22, 0.9, g)
    _rail("RailStern", [(-12.6, 2.6), (-12.6, -2.6)], 2.22, 0.9, g)
    # small boat and davit on the stern, anchor and bow number
    box("SternBoat", (-11.2, 1.2, 2.65), (3.2, 1.3, 0.55), paint("#24282c", 0.8, 0), g, 0.15)
    beam("Davit", (-10.0, -0.2, 2.2), (-10.6, 0.8, 4.0), 0.12, 0.12, "civ_alu", g, 0.01)
    for s in (1, -1):
        box(f"Anchor{s}", (10.5, s * 1.45, 1.8), (0.6, 0.05, 0.4), black, g, 0.02)
        for i, x in enumerate((7.2, 6.6)):  # white hull number blocks
            box(f"Num{s}{i}", (x, s * 2.2, 1.95), (0.4, 0.04, 0.6), white, g, 0)
    box("Transom", (-13.05, 0, 1.4), (0.1, 5.0, 1.4), hullc, g, 0.02)
    return g

# ------------------------------------------------------------------ ground
def mrzr():
    g = _start("MRZR"); body = paint(TAN, 0.6, 0.2); frame = "civ_trim"
    wh = [(1.15, 0.33), (-1.1, 0.33)]
    prism("Tub", [(-1.75, 0.38), (1.55, 0.38), (1.8, 0.75), (1.55, 0.92), (0.9, 0.85), (-1.75, 0.85)], "y", -0.72, 0.72, body, g, 0.03)
    box("Hood", (1.25, 0, 0.98), (0.75, 1.2, 0.2), body, g, 0.03)
    box("Bed", (-1.35, 0, 0.92), (0.8, 1.35, 0.1), frame, g, 0.01)
    for s in (1, -1):
        for x in (0.25, -0.55):  # seats
            box(f"Seat{x}{s}", (x, s * 0.33, 1.0), (0.45, 0.45, 0.1), frame, g, 0.02)
            box(f"Back{x}{s}", (x - 0.24, s * 0.33, 1.25), (0.08, 0.42, 0.45), frame, g, 0.02)
        # roll cage
        beam(f"CageA{s}", (0.75, s * 0.62, 0.9), (0.35, s * 0.6, 1.85), 0.05, 0.05, frame, g, 0.01)
        beam(f"CageTop{s}", (0.35, s * 0.6, 1.85), (-0.95, s * 0.6, 1.85), 0.05, 0.05, frame, g, 0.01)
        beam(f"CageB{s}", (-0.95, s * 0.6, 1.85), (-1.05, s * 0.62, 0.9), 0.05, 0.05, frame, g, 0.01)
        box(f"Can{s}", (-1.6, s * 0.45, 1.12), (0.25, 0.15, 0.35), paint(OD), g, 0.01)
    for x in (0.35, -0.95):
        beam(f"CageX{x}", (x, -0.6, 1.85), (x, 0.6, 1.85), 0.05, 0.05, frame, g, 0.01)
    box("Grille", (1.82, 0, 0.62), (0.04, 0.9, 0.2), frame, g, 0.01)
    for s in (1, -1):
        box(f"Head{s}", (1.82, s * 0.45, 0.8), (0.04, 0.16, 0.08), "civ_head", g, 0.005)
    beam("Antenna", (-1.6, 0.6, 1.0), (-1.7, 0.6, 2.6), 0.015, 0.015, frame, g, 0)
    for xc, r in wh:
        wheel(f"W{xc}", xc, 0.82, r, 0.26, g)
    return g

def lcac():
    g = _start("LCAC"); grey = paint("#9aa1a7", 0.55, 0.15); dark = paint("#5d646a", 0.7, 0.05); skirt = paint("#1d1f21", 0.85, 0)
    deck = paint("#6b7177", 0.9, 0); yellow = paint("#e8b20e", 0.6, 0.1); white = paint("#eceeef", 0.5, 0.1)
    L, W = 13.2, 7.1
    def plan(dl, dw):
        l, w = L + dl, W + dw
        return [(l, -w + 1.5), (l, w - 1.5), (l - 1.2, w), (-l + 1.2, w), (-l, w - 1.5), (-l, -w + 1.5), (-l + 1.2, -w), (l - 1.2, -w)]
    # inflated skirt: two rounded bags, the lower one bulging out past the hull
    for name, pl, z0, z1, bev in (("SkirtLow", plan(0.35, 0.35), 0.0, 1.0, 0.45), ("SkirtHigh", plan(0.1, 0.1), 0.8, 1.6, 0.3)):
        ob = prism(name, pl, "z", z0, z1, skirt, g, bev)
        ob.modifiers["Bevel"].segments = 5
    prism("Hull", plan(-0.4, -0.2), "z", 1.5, 2.3, grey, g, 0.06)
    box("CargoDeck", (0, 0, 2.31), (21.5, 8.2, 0.03), deck, g, 0)
    for s in (1, -1):
        box(f"DeckEdge{s}", (0, s * 4.0, 2.33), (21.5, 0.15, 0.02), yellow, g, 0)
    for i in range(7):  # yellow tie-down lines
        box(f"Tie{i}", (-9 + i * 3, 0, 2.33), (0.08, 7.8, 0.01), yellow, g, 0)
    for s in (1, -1):  # side structures with windows, doors, intakes and the bow thrusters
        box(f"Side{s}", (-1.0, s * 5.6, 3.5), (20.5, 2.6, 2.4), grey, g, 0.06)
        for x in (5.0, 6.4, 7.8):
            box(f"SideWin{s}{x}", (x, s * 6.91, 4.15), (0.9, 0.02, 0.5), "civ_glass", g, 0)
            box(f"InWin{s}{x}", (x, s * 4.29, 4.15), (0.9, 0.02, 0.5), "civ_glass", g, 0)
        box(f"Door{s}", (1.5, s * 6.91, 3.3), (0.9, 0.02, 1.6), dark, g, 0)
        box(f"Intake{s}", (-6.5, s * 5.6, 4.75), (3.6, 2.2, 0.12), dark, g, 0.02)
        for i in range(6):
            box(f"IntakeSlat{s}{i}", (-8.0 + i * 0.6, s * 5.6, 4.85), (0.08, 2.0, 0.08), grey, g, 0)
        th = empty(f"Thruster{s}", (7.0, s * 5.6, 4.7), g)
        cyl(f"ThrBase{s}", (0, 0, 0), (0, 0, 0.5), 0.8, grey, th, 20, bevel=0.03)
        cyl(f"ThrNozzle{s}", (0, 0, 1.0), (-1.2, 0, 1.0), 0.7, grey, th, 20, bevel=0.04)
        cyl(f"ThrHole{s}", (-1.21, 0, 1.0), (-1.22, 0, 1.0), 0.55, skirt, th, 20)
        box(f"ThrNeck{s}", (0, 0, 0.75), (0.7, 0.7, 0.6), grey, th, 0.03)
        # big ducted propellers at the stern: ring, hub, blades and a rear guard grille
        duct = empty(f"Duct{s}", (-12.0, s * 3.6, 4.4), g, (0, math.pi / 2, 0))
        cyl(f"DuctRing{s}", (0, 0, -0.9), (0, 0, 0.9), 2.7, grey, duct, 32, bevel=0.06)
        cyl(f"DuctInner{s}", (0, 0, -0.92), (0, 0, 0.92), 2.5, dark, duct, 32)
        cyl(f"Hub{s}", (0, 0, -0.6), (0, 0, 0.5), 0.55, grey, duct, 16, bevel=0.05)
        cyl(f"Spinner{s}", (0, 0, 0.5), (0, 0, 0.95), 0.5, grey, duct, 16, r2=0.1)
        for k in range(5):
            a = k * 2 * math.pi / 5 + 0.3
            beam(f"Blade{s}{k}", (0.5 * math.cos(a), 0.5 * math.sin(a), 0.1), (2.45 * math.cos(a), 2.45 * math.sin(a), 0.1), 0.5, 0.06, skirt, duct, 0.01)
        for k in range(-4, 5):  # guard grille on the rear face
            beam(f"Grille{s}{k}", (k * 0.55, -2.6, -0.95), (k * 0.55, 2.6, -0.95), 0.05, 0.05, dark, duct, 0)
        for k in (-1, 1):  # twin rudders behind each duct
            box(f"Rudder{s}{k}", (-13.4, s * 3.6 + k * 1.1, 4.4), (0.9, 0.1, 4.6), grey, g, 0.03)
    # control cab with wraparound glass on the starboard side, mast and lights
    box("ControlCab", (6.5, -5.6, 5.3), (3.0, 2.2, 1.3), grey, g, 0.05)
    box("CabGlass", (8.02, -5.6, 5.45), (0.04, 2.0, 0.6), "civ_glass", g, 0)
    for s in (1, -1):
        box(f"CabSideGlass{s}", (6.8, -5.6 + s * 1.11, 5.45), (2.0, 0.02, 0.6), "civ_glass", g, 0)
    beam("Mast", (5.6, -5.6, 5.95), (5.6, -5.6, 8.0), 0.12, 0.12, grey, g, 0.01)
    box("Radar", (5.6, -5.6, 7.6), (0.3, 1.6, 0.12), skirt, g, 0.02)
    box("MastLight", (5.6, -5.6, 8.05), (0.15, 0.15, 0.15), "civ_head", g, 0)
    for s in (1, -1):
        box(f"Nav{s}", (8.2, s * 6.9, 4.8), (0.15, 0.05, 0.12), "civ_red" if s > 0 else paint("#18c23a"), g, 0)
        for i, x in enumerate((-3.0, -2.2)):  # white hull number blocks
            box(f"Num{s}{i}", (x, s * 6.91, 3.9), (0.5, 0.02, 0.9), white, g, 0)
    # bow ramp (lowered visor) and stern ramp
    box("BowRamp", (12.95, 0, 2.5), (0.3, 7.8, 0.8), dark, g, 0.03)
    box("SternRamp", (-12.95, 0, 2.5), (0.3, 7.8, 0.8), dark, g, 0.03)
    for s in (1, -1):
        box(f"BowHinge{s}", (12.7, s * 3.0, 2.95), (0.3, 0.4, 0.2), grey, g, 0.02)
    return g

# ------------------------------------------------------------------ kitbash on downloaded models
def _import(glb, name):
    bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, glb))
    root = empty(name)
    for o in list(bpy.context.scene.objects):
        if o.parent is None and o is not root:
            o.parent = root
    bpy.context.view_layer.update()
    return root

def _roof(x, y, top=20.0):
    hit, loc, *_ = bpy.context.scene.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((x, y, top)), Vector((0, 0, -1)))
    return loc.z if hit else None

def shorad():
    kit2.init(bpy.context.scene); g = _start("ShoradBuild")
    root = _import("stryker.glb", "MSHORAD"); g.parent = root
    od = paint("#4f5434", 0.7, 0.1); dark = paint("#2e3121", 0.7, 0.1)
    z = max(v for v in (_roof(-0.6, 0.0), _roof(-0.6, 0.5), _roof(-0.6, -0.5)) if v is not None)
    t = empty("Turret", (-0.6, 0, z), g)
    cyl("Ring", (0, 0, 0), (0, 0, 0.2), 0.85, dark, t, 20, bevel=0.03)
    prism("House", [(-0.9, 0.2), (0.75, 0.2), (1.0, 0.55), (0.8, 0.95), (-0.85, 0.95)], "y", -0.65, 0.65, od, t, 0.04)
    cyl("Cannon", (0.9, 0, 0.6), (2.6, 0, 0.62), 0.05, "civ_trim", t, 10)
    cyl("CannonShroud", (0.9, 0, 0.6), (1.5, 0, 0.6), 0.09, dark, t, 10)
    box("Sight", (0.5, 0.35, 1.08), (0.35, 0.3, 0.28), dark, t, 0.02)
    box("SightGlass", (0.69, 0.35, 1.08), (0.02, 0.22, 0.16), "civ_glass", t, 0)
    # Stinger pod on the left, Hellfire rails on the right
    box("StingerPod", (0.0, 0.98, 0.65), (1.4, 0.32, 0.42), od, t, 0.03)
    for i in range(4):
        cyl(f"StingerTube{i}", (0.71, 0.9 + (i % 2) * 0.16, 0.55 + (i // 2) * 0.2), (0.73, 0.9 + (i % 2) * 0.16, 0.55 + (i // 2) * 0.2), 0.065, "civ_trim", t, 10)
    box("HellfireArm", (0.0, -0.85, 0.65), (0.3, 0.3, 0.2), dark, t, 0.02)
    for k in (0, 1):
        beam(f"HellfireRail{k}", (-0.6, -1.1, 0.5 + k * 0.32), (0.8, -1.1, 0.5 + k * 0.32), 0.12, 0.05, dark, t, 0.01)
        cyl(f"Hellfire{k}", (-0.55, -1.1, 0.42 + k * 0.32), (1.0, -1.1, 0.42 + k * 0.32), 0.09, paint("#585b4c"), t, 10, r2=0.06)
    cyl("Antenna", (-0.8, 0.4, 0.95), (-0.9, 0.4, 2.2), 0.015, "civ_trim", t, 6)
    return root

def _cut(root, point, normal):
    """Delete all geometry on the `normal` side of a world-space plane from every mesh under root."""
    for o in [o for o in root.children_recursive if o.type == "MESH"]:
        bm = bmesh.new(); bm.from_mesh(o.data)
        mw = o.matrix_world; inv = mw.inverted()
        p = inv @ Vector(point); n = (mw.to_3x3().transposed() @ Vector(normal)).normalized()  # world normal -> local: M^T n
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=p, plane_no=n, clear_outer=True)
        bm.to_mesh(o.data); bm.free()

def m88():
    kit2.init(bpy.context.scene); g = _start("M88Build")
    root = _import("m1a2.glb", "M88"); g.parent = root
    _cut(root, (0, 0, 1.85), (0, 0, 1))   # turret
    _cut(root, (3.0, 0, 0), (1, 0, 0))    # what is left of the gun barrel past the bow
    bpy.context.view_layer.update()
    g.location = (-0.95, 0, 0.15)  # the parts below are laid out for a hull from -3.9 to 4.0 m with its deck at 1.7 m
    od = paint("#a8916a", 0.75, 0.1); dark = paint("#7a6a4c", 0.75, 0.1)  # matches the Abrams desert tan
    # tall boxy casemate over the front two thirds, sloped glacis, cupola and hatches
    prism("Casemate", [(-1.2, 1.7), (3.3, 1.7), (3.7, 2.0), (2.9, 3.05), (-1.2, 3.05)], "y", -1.6, 1.6, od, g, 0.05)
    cyl("Cupola", (0.2, 0.7, 3.05), (0.2, 0.7, 3.35), 0.45, dark, g, 14, bevel=0.03)
    for i in range(5):
        a = i * 2 * math.pi / 5
        box(f"Vision{i}", (0.2 + 0.46 * math.cos(a), 0.7 + 0.46 * math.sin(a), 3.25), (0.06, 0.12, 0.06), "civ_glass", g, 0)
    m2_gun("CupolaGun", 0.2, 0.7, 3.35, g)
    # A-frame boom lying forward over the casemate
    for s in (1, -1):
        beam(f"Boom{s}", (-1.0, s * 1.35, 2.0), (4.2, s * 0.35, 3.2), 0.22, 0.22, dark, g, 0.02)
    beam("BoomTip", (4.2, -0.4, 3.2), (4.2, 0.4, 3.2), 0.24, 0.24, dark, g, 0.02)
    cyl("Hook", (4.25, 0, 3.05), (4.25, 0, 2.7), 0.06, "civ_trim", g, 8)
    # dozer / stabilizing blade on the bow
    prism("Blade", [(4.15, 0.3), (4.45, 0.35), (4.55, 1.25), (4.3, 1.3)], "y", -1.75, 1.75, dark, g, 0.03)
    for s in (1, -1):
        beam(f"BladeArm{s}", (3.2, s * 1.4, 0.9), (4.25, s * 1.4, 0.75), 0.18, 0.18, dark, g, 0.02)
    # rear deck: spare power pack box, tow bars, winch
    box("Pack", (-2.8, 0, 2.0), (1.6, 2.4, 0.6), od, g, 0.04)
    for s in (1, -1):
        beam(f"TowBar{s}", (-3.6, s * 0.9, 1.9), (-2.0, s * 0.9, 1.9), 0.1, 0.1, "civ_trim", g, 0.01)
    box("Winch", (2.0, 0, 1.25), (0.8, 1.2, 0.5), dark, g, 0.03)
    # detail: hatches, panel seams, headlights, smoke launchers, tow cables, stowage and grab handles
    black = paint("#2a2a26", 0.7, 0)
    for x in (-0.6, 2.2):
        box(f"Seam{x}", (x, 0, 3.07), (0.05, 3.1, 0.02), dark, g, 0)
    for s in (1, -1):
        box(f"SideSeam{s}", (1.0, s * 1.61, 2.4), (4.2, 0.02, 0.04), dark, g, 0)
        box(f"SideHatch{s}", (0.6, s * 1.61, 2.35), (0.9, 0.03, 0.9), dark, g, 0.01)
        box(f"Head{s}", (3.62, s * 1.3, 2.05), (0.08, 0.22, 0.14), "civ_head", g, 0.01)
        for k in range(3):  # smoke grenade launchers on the front corners
            cyl(f"Smoke{s}{k}", (2.9, s * (1.35 + k * 0.08), 2.85 + k * 0.06), (3.15, s * (1.4 + k * 0.08), 2.95 + k * 0.06), 0.05, black, g, 8)
        cyl(f"TowCable{s}", (-1.1, s * 1.66, 2.1), (2.6, s * 1.66, 2.1), 0.05, black, g, 8)
        box(f"ToolBox{s}", (-2.8, s * 1.55, 1.95), (1.2, 0.3, 0.35), od, g, 0.02)
        beam(f"Grab{s}", (1.8, s * 1.62, 2.8), (2.6, s * 1.62, 2.8), 0.03, 0.03, black, g, 0)
        cyl(f"BoomRam{s}", (0.2, s * 1.0, 2.2), (2.2, s * 0.75, 2.95), 0.07, "civ_alu", g, 8)
    cyl("HatchRound", (1.6, -0.6, 3.1), (1.6, -0.6, 3.16), 0.38, dark, g, 14, bevel=0.01)
    box("Stowage", (-2.8, 0, 2.38), (1.2, 1.6, 0.2), paint("#6b6a4a", 0.8, 0), g, 0.04)
    return root
