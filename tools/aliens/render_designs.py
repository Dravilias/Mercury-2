# Renders the detailed alien designs (tools/aliens/kit2.py) for review:
#  - <unit>_hi.png: clean high-resolution angled view
#  - <unit>_raw0..3.png: sprite renders from four directions, transparent background, fixed meters per pixel
#    (DENSITY), same lights for every unit. tools/aliens/pixelize.py then applies the shared palette and
#    outline and writes <unit>_px0..3.png, so every sprite in the game looks alike.
# Output: prototypes/alien-designs/.
# Run: blender -b --factory-startup -P tools/aliens/render_designs.py -- <project_dir> [unit ...]
import bpy, os, sys, math
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit2
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "city"))
import civkit
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "military"))
import milkit

args = sys.argv[sys.argv.index("--") + 1:]
ROOT = os.path.abspath(args[0]); ONLY = set(args[1:]) - {"sprites"}
SPRITES_ONLY = "sprites" in args[1:]  # skip the slow high-resolution renders
OUT = os.path.join(ROOT, "prototypes", "alien-designs"); os.makedirs(OUT, exist_ok=True)

UNITS = [  # name, builder, kwargs, ground, underlight power
    ("trooper", kit2.trooper, {}, "street", 40),
    ("leader", kit2.trooper, {"leader": True}, "street", 45),
    ("recon_drone", kit2.drone_recon, {}, "street", 30),
    ("attack_drone", kit2.drone_attack, {}, "street", 120),
    ("walker", kit2.walker, {}, "street", 900),
    ("carrier", kit2.carrier, {}, "street", 1400),
    ("fighter", kit2.fighter, {}, "street", 900),
    ("drop_pod", kit2.drop_pod, {}, "street", 700),
    ("spire", kit2.spire, {}, "street", 1200),
    ("warship", kit2.warship, {}, "water", 0),
    ("mothership", kit2.mothership, {}, "dusk", 0),
    ("abrams_reference", None, {"glb": "m1a2.glb"}, "street", 0),
    # US forces, rendered from the game models the same way
    ("us_bradley", None, {"glb": "m2_bradley.glb"}, "street", 0),
    ("us_humvee", None, {"glb": "hmmwv.glb"}, "street", 0),
    ("us_blackhawk", None, {"glb": "uh60m.glb"}, "street", 0),
    ("us_apache", None, {"glb": "ah64d.glb"}, "street", 0),
    ("us_ah6", None, {"glb": "ah6.glb"}, "street", 0),
    ("us_mh6", None, {"glb": "mh6.glb"}, "street", 0),
    ("us_seahawk", None, {"glb": "sh60b.glb"}, "water", 0),
    ("us_fa18e", None, {"glb": "fa18ef.glb"}, "street", 0),
    ("us_fa18c", None, {"glb": "fa18c.glb"}, "street", 0),
    ("us_f16", None, {"glb": "f16d.glb"}, "street", 0),
    ("us_a10", None, {"glb": "a10.glb"}, "street", 0),
    ("us_destroyer", None, {"glb": "ddg51.glb"}, "water", 0),
    ("us_carrier", None, {"glb": "cvn69.glb"}, "water", 0),
    # military set 2: downloaded (normalized in game/assets) and built (tools/military/milkit.py)
    ("us_cruiser", None, {"glb": "cg47.glb"}, "water", 0),
    ("us_lha", None, {"glb": "lha6.glb"}, "water", 0),
    ("us_mkvi", milkit.mkvi, {}, "water", 0),
    ("us_rhib", milkit.rhib, {}, "water", 0),
    ("us_lcac", milkit.lcac, {}, "water", 0),
    ("us_aav7", None, {"glb": "aav7.glb"}, "street", 0),
    ("us_stryker", None, {"glb": "stryker.glb"}, "street", 0),
    ("us_shorad", milkit.shorad, {}, "street", 0),
    ("us_m88", milkit.m88, {}, "street", 0),
    ("us_himars", None, {"glb": "himars.glb"}, "street", 0),
    ("us_patriot", None, {"glb": "patriot.glb"}, "street", 0),
    ("us_m777", None, {"glb": "m777.glb"}, "street", 0),
    ("us_mtvr", None, {"glb": "mtvr.glb"}, "street", 0),
    ("us_hemtt", None, {"glb": "hemtt.glb"}, "street", 0),
    ("us_mrzr", milkit.mrzr, {}, "street", 0),
    ("us_osprey", None, {"glb": "v22.glb"}, "street", 0),
    ("us_ch53", None, {"glb": "ch53.glb"}, "street", 0),
    ("us_ch47", None, {"glb": "ch47.glb"}, "street", 0),
    ("us_f35c", None, {"glb": "f35c.glb"}, "street", 0),
    ("us_f15e", None, {"glb": "f15e.glb"}, "street", 0),
    ("us_f22", None, {"glb": "f22.glb"}, "street", 0),
    ("us_e2d", None, {"glb": "e2d.glb"}, "street", 0),
    ("us_ac130", None, {"glb": "ac130.glb"}, "street", 0),
    # city vehicles (tools/city/civkit.py)
    ("civ_police", civkit.police, {}, "street", 0),
    ("civ_police_la", civkit.police, {"livery": "la"}, "street", 0),
    ("civ_fire_engine", civkit.fire_engine, {}, "street", 0),
    ("civ_ladder_truck", civkit.fire_engine, {"ladder": True}, "street", 0),
    ("civ_ambulance", civkit.ambulance, {}, "street", 0),
    ("civ_city_bus", civkit.city_bus, {}, "street", 0),
    ("civ_school_bus", civkit.school_bus, {}, "street", 0),
    ("civ_taxi", civkit.sedan, {"taxi": True}, "street", 0),
    ("civ_sedan", civkit.sedan, {}, "street", 0),
    ("civ_suv", civkit.suv, {}, "street", 0),
    ("civ_pickup", civkit.pickup, {}, "street", 0),
    ("civ_box_truck", civkit.box_truck, {}, "street", 0),
    ("civ_semi", civkit.semi, {}, "street", 0),
    ("civ_ferry", civkit.ferry, {}, "water", 0),
]
# meters per sprite pixel: one scale for everything that fights in the streets, one for ships and the mothership
DENSITY = {"us_cruiser": 0.6, "us_lha": 0.6, "civ_ferry": 0.6, "warship": 0.6, "mothership": 0.6, "us_destroyer": 0.6, "us_carrier": 0.6}
UNIT_DENSITY = 0.06
HOVER = {"recon_drone": 2.2, "attack_drone": 3.5,
         "us_blackhawk": 4, "us_apache": 4, "us_ah6": 3, "us_mh6": 3, "us_seahawk": 6,
         "us_fa18e": 6, "us_fa18c": 6, "us_f16": 6, "us_a10": 6,
         "us_destroyer": -7, "civ_ferry": -2.6, "us_cruiser": -9, "us_lha": -8,
         "us_osprey": 4, "us_ch53": 4, "us_ch47": 4, "us_f35c": 6, "us_f15e": 6, "us_f22": 6, "us_e2d": 6, "us_ac130": 8, "us_carrier": -10}  # negative = draft below the waterline

def material(name, color, rough, metal=0.0, noise=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if noise:
        nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 2.5; nz.inputs["Detail"].default_value = 10
        r = nt.nodes.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].color = (*[c * (1 - noise) for c in color], 1); r.color_ramp.elements[1].color = (*[c * (1 + noise) for c in color], 1)
        nt.links.new(nz.outputs["Fac"], r.inputs["Fac"]); nt.links.new(r.outputs["Color"], b.inputs["Base Color"])
    else:
        b.inputs["Base Color"].default_value = (*color, 1)
    return m

TAN = "#b49c72"
# Per-vehicle paint, applied only where a side-by-side check showed it looks better than the original texture.
PAINT = {}  # superseded by per-part recipes in tools/model_recipes.py

def _srgb(hexstr):
    h = hexstr.lstrip("#"); return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]

def _box_blur(img, r):
    """Separable box blur of a 2D array with radius r (edge-clamped), via cumulative sums."""
    import numpy as np
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]; pad[axis] = (r + 1, r)
        c = np.cumsum(np.pad(img, pad, mode="edge"), axis=axis)
        hi = np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis); lo = np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)
        img = (hi - lo) / (2 * r + 1)
    return img

def paint_model(paint_hex, detail_gain=1.2, dark_level=0.35):
    """Repaint a downloaded model in one simple color: textures keep only fine detail (seams, bolts, edges) and
    dark parts (glass, tires); untextured and vertex-colored parts get the paint; metal is toned down."""
    import numpy as np
    lin = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in _srgb(paint_hex)]
    imgs = {}
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        nt = m.node_tree
        for n in nt.nodes:
            if n.type == "TEX_IMAGE" and n.image and n.image.colorspace_settings.name == "sRGB" and n.image.size[0] * n.image.size[1]:
                imgs[n.image.name] = n.image
            if n.type == "BSDF_PRINCIPLED":
                for l in list(n.inputs["Normal"].links) + list(n.inputs["Metallic"].links):
                    nt.links.remove(l)
                n.inputs["Metallic"].default_value = min(n.inputs["Metallic"].default_value, 0.25)
                bc = n.inputs["Base Color"]
                if bc.is_linked and bc.links[0].from_node.type in ("VERTEX_COLOR", "ATTRIBUTE"):
                    nt.links.remove(bc.links[0])
                if not bc.is_linked:
                    c = bc.default_value
                    if 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.05:
                        bc.default_value = (*lin, 1)
    main = np.array(_srgb(paint_hex), np.float32)
    for img in imgs.values():
        w, h = img.size
        px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
        L = px[..., :3] @ np.array([0.299, 0.587, 0.114], np.float32)
        med = max(float(np.median(L)), 0.02); k = max(1, w // 512)
        shade = np.clip((_box_blur(L, max(6, w // 48)) / med) ** 0.1, 0.9, 1.08)
        detail = np.clip(1 + detail_gain * (_box_blur(L, k) - _box_blur(L, 4 * k)) / med, 0.6, 1.4)
        out = main[None, None, :] * (shade * detail)[..., None]
        dark = np.clip((dark_level * med - L) / (0.15 * med), 0, 1)[..., None]
        px[..., :3] = np.clip(out * (1 - dark) + L[..., None] * dark, 0, 1)
        img.pixels.foreach_set(px.ravel()); img.update()

def stage(ground, extent):
    sc = bpy.context.scene
    world = bpy.data.worlds.new("W"); sc.world = world; world.use_nodes = True
    bg = world.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (0.05, 0.055, 0.07, 1) if ground != "dusk" else (0.12, 0.08, 0.06, 1); bg.inputs["Strength"].default_value = 1.0
    size = max(60.0, extent * 6)
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, 0 if ground != "dusk" else -5))
    pl = bpy.context.active_object
    if ground == "water":
        pl.data.materials.append(material("Water", (0.012, 0.022, 0.03), 0.12, 0.0))
    elif ground == "dusk":
        pl.data.materials.append(material("CityHaze", (0.03, 0.028, 0.026), 0.9, 0.0, 0.3))
    else:
        pl.data.materials.append(material("Asphalt", (0.05, 0.05, 0.052), 0.9, 0.0, 0.35))
    sd = bpy.data.lights.new("Sun", "SUN"); sd.energy = 3.2; sd.angle = math.radians(3); sd.color = (1.0, 0.9, 0.8)
    sun = bpy.data.objects.new("Sun", sd); sc.collection.objects.link(sun)
    v = Vector((math.cos(math.radians(45)) * math.cos(math.radians(-15)), math.cos(math.radians(45)) * math.sin(math.radians(-15)), math.sin(math.radians(45))))
    sun.rotation_mode = "QUATERNION"; sun.rotation_quaternion = (-v).to_track_quat("-Z", "Y")
    fd = bpy.data.lights.new("Fill", "SUN"); fd.energy = 0.6; fd.color = (0.6, 0.7, 1.0)
    fill = bpy.data.objects.new("Fill", fd); sc.collection.objects.link(fill)
    fv = Vector((-0.5, 0.7, 0.5)); fill.rotation_mode = "QUATERNION"; fill.rotation_quaternion = (-fv).to_track_quat("-Z", "Y")

def mesh_bounds():
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for o in bpy.context.scene.objects:
        if o.type != "MESH" or o.name.startswith(("Plane", "Rubble")):
            continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    return lo, hi

def camera(center, extent):
    sc = bpy.context.scene
    cd = bpy.data.cameras.new("Cam"); cd.type = "ORTHO"; cd.ortho_scale = extent * 1.45; cd.clip_end = 100000
    cam = bpy.data.objects.new("Cam", cd); sc.collection.objects.link(cam); sc.camera = cam
    el, az = math.radians(35), math.radians(-45)
    d = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
    cam.location = center + d * extent * 8
    cam.rotation_mode = "QUATERNION"; cam.rotation_quaternion = (-d).to_track_quat("-Z", "Y")
    return cam

def render(path, w, h, samples, pixel):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.render.resolution_x = w; sc.render.resolution_y = h; sc.render.resolution_percentage = 100
    sc.cycles.filter_width = 0.01 if pixel else 1.5  # near-zero filter gives hard pixel edges
    sc.render.use_freestyle = False
    sc.render.film_transparent = pixel
    for o in sc.objects:
        if o.name.startswith(("Plane", "Rubble", "Under")):
            water = o.type == "MESH" and o.data.materials and o.data.materials[0].name.startswith("Water")
            o.hide_render = pixel and not water
            if water:
                o.is_holdout = pixel  # ships keep their waterline: the hull below is cut out, not drawn
    sc.view_settings.view_transform = "AgX"
    try:
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

for name, builder, kw, ground, under in UNITS:
    if ONLY and name not in ONLY:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit2.init(bpy.context.scene)
    if builder:
        root = builder(**kw)
        if name in HOVER:
            root.location.z = HOVER[name]
    else:
        bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "game", "assets", kw["glb"]))
        root = kit2.empty("ModelRoot")
        for o in list(bpy.context.scene.objects):
            if o.parent is None and o is not root:
                o.parent = root
        bpy.context.view_layer.update()
        root.location.z = -mesh_bounds()[0].z + HOVER.get(name, 0)  # sit on the ground, then lift/sink
    if name in PAINT:
        paint_model(*PAINT[name])
    bpy.context.view_layer.update()
    lo, hi = mesh_bounds(); center = (lo + hi) / 2; extent = max((hi - lo).x, (hi - lo).y, (hi - lo).z)
    stage(ground, extent)
    if under:
        ld = bpy.data.lights.new("Under", "POINT"); ld.color = (1.0, 0.12, 0.05); ld.energy = under; ld.shadow_soft_size = extent * 0.1
        lo_ = bpy.data.objects.new("Under", ld); bpy.context.scene.collection.objects.link(lo_); lo_.location = (center.x, center.y, max(0.25, lo.z * 0.5 + 0.2))
    cam = camera(center, extent)
    if not SPRITES_ONLY:
        render(os.path.join(OUT, f"{name}_hi.png"), 1000, 750, 64, False)
    dens = DENSITY.get(name, UNIT_DENSITY)
    W = int(math.ceil(extent * 1.15 / dens)) + 8
    cam.data.ortho_scale = W * dens
    for f in range(4):
        root.rotation_euler = (0, 0, math.radians(90 * f))  # 3/4 views, front-right first
        bpy.context.view_layer.update()
        lo2, hi2 = mesh_bounds(); c2 = (lo2 + hi2) / 2
        d = cam.location - center; cam.location = c2 + d; center = c2
        render(os.path.join(OUT, f"{name}_raw{f}.png"), W, W, 32, True)
    root.rotation_euler = (0, 0, 0)
    print("RENDERED", name, "extent", round(extent, 1))
print("DONE")
