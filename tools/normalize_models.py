# Scales every downloaded model to its real-world size, centers it, puts it on the ground,
# and exports a game-ready copy to game/assets/. Also renders a top and side thumbnail
# of each into game/assets/thumbs/ so orientation can be checked.
# Run: blender -b --factory-startup -P tools/normalize_models.py -- <project_dir> [only_name ...]
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import model_recipes
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index("--") + 1:]
ROOT = args[0]
ONLY = set(args[1:])
SRC = os.path.join(ROOT, "models")
OUT = os.path.join(ROOT, "game", "assets")
THUMBS = os.path.join(OUT, "thumbs")
os.makedirs(THUMBS, exist_ok=True)

# target size in meters: ("length", m) = longest horizontal extent, ("height", m) = vertical extent
TARGETS = {
    "uh60m_lowpoly": ("length", 19.76),
    "uh60m": ("length", 19.76),
    "ah64d": ("length", 17.73),
    "mh6": ("length", 9.94),
    "sh60b": ("length", 19.75),
    "m1a2": ("length", 9.77),
    "m2_bradley": ("length", 6.55),
    "hmmwv": ("length", 4.57),
    "cvn69": ("length", 332.8),
    "ddg51": ("length", 155.3),
    "fa18ef": ("length", 18.31),
    "fa18c": ("length", 17.1),
    "f16d": ("length", 15.06),
    "a10": ("length", 16.26),
    # military set 2 (longest horizontal extent: wingspan or rotor span where that is longer than the body)
    "cg47": ("length", 172.8),
    "lha6": ("length", 257.3),
    "f35c": ("length", 15.7),
    "e2d": ("length", 24.56),
    "v22": ("length", 25.8),
    "aav7": ("length", 8.16),
    "ch53": ("length", 26.9),
    "m777": ("length", 10.2),
    "mtvr": ("length", 7.98),
    "stryker": ("length", 6.95),
    "himars": ("length", 7.0),
    "patriot": ("length", 16.0),  # M983 tractor + M901 launcher trailer
    "hemtt": ("length", 10.17),
    "ch47": ("length", 30.1),
    "f15e": ("length", 19.43),
    "f22": ("length", 18.92),
    "ac130": ("length", 40.4),
    "zombie_hazmat": ("height", 1.8),
    "zombies_polyart": ("height", 1.8),
}

# which way each model's nose points after import, as a Blender Z rotation (degrees) that turns it to face +X
# (+X in Blender exports as +X in glTF/three.js, the game's forward axis)
FACE = {
    "a10": -90, "ah64d": 0, "m1a2": 90, "m2_bradley": 90, "hmmwv": 90, "uh60m": 90, "uh60m_lowpoly": 90,
    "sh60b": 90, "cvn69": -90, "ddg51": 90, "f16d": -90, "fa18c": 90, "fa18ef": 0, "mh6": -137,
    "zombie_hazmat": 90, "zombies_polyart": 0,
    "cg47": -90, "lha6": 180, "f35c": 90, "e2d": 90, "v22": -90, "aav7": 90, "ch53": 90, "m777": 180, "mtvr": 90,
    "stryker": -90, "himars": -90, "patriot": 0, "hemtt": 90, "ch47": -90, "f15e": 90, "f22": 180, "ac130": 180,
}
# meshes to delete after import: ground discs and loose props that come with some downloads
DROP = {"aav7": ["Object_2"], "himars": ["Object_5"]}
MAX_TEX = 1024

def bounds(objs):
    lo, hi = Vector((1e18,) * 3), Vector((-1e18,) * 3)
    for ob in objs:
        if ob.type != "MESH":
            continue
        for c in ob.bound_box:
            w = ob.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    return lo, hi

def thumb(name, view):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "TEXTURE"
    scene.render.resolution_x = 480
    scene.render.resolution_y = 360
    lo, hi = bounds(scene.objects)
    c = (lo + hi) / 2
    size = max(hi - lo)
    cam_data = bpy.data.cameras.new("c")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = size * 1.15
    cam = bpy.data.objects.new("c", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    if view == "top":
        cam.location = c + Vector((0, 0, size * 3))
        cam.rotation_euler = (0, 0, 0)
    else:  # side: looking along -Y at the X/Z plane
        cam.location = c + Vector((0, -size * 3, 0))
        cam.rotation_euler = (math.radians(90), 0, 0)
    cam_data.clip_end = size * 10
    scene.render.filepath = os.path.join(THUMBS, f"{name}_{view}.png")
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)

for f in sorted(os.listdir(SRC)):
    if not f.endswith(".glb"):
        continue
    name = f[:-4]
    if ONLY and name not in ONLY:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, f))
    scene = bpy.context.scene
    for o in [o for o in scene.objects if o.type == "MESH" and o.name in DROP.get(name, [])]:
        bpy.data.objects.remove(o)
    model_recipes.apply(bpy, name, scene)  # hand-made per-model cleanup (tools/model_recipes.py)
    tops = [o for o in scene.objects if o.parent is None]
    pivot = bpy.data.objects.new("Pivot", None)
    scene.collection.objects.link(pivot)
    for o in tops:
        o.parent = pivot
    bpy.context.view_layer.update()
    lo, hi = bounds(scene.objects)
    size = hi - lo
    mode, target = TARGETS[name]
    current = max(size.x, size.y) if mode == "length" else size.z
    s = target / current
    pivot.scale = (s, s, s)
    pivot.rotation_euler = (0, 0, math.radians(FACE.get(name, 0)))
    for img in bpy.data.images:
        if img.size[0] > MAX_TEX or img.size[1] > MAX_TEX:
            k = MAX_TEX / max(img.size)
            img.scale(max(1, int(img.size[0] * k)), max(1, int(img.size[1] * k)))
    bpy.context.view_layer.update()
    lo, hi = bounds(scene.objects)
    pivot.location = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    bpy.context.view_layer.update()
    lo, hi = bounds(scene.objects)
    print(f"NORM {name}: scale {s:.5g} -> size {tuple(round(v, 2) for v in (hi - lo))}")
    for o in scene.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f), export_format="GLB", use_selection=True,
                              export_animations=True, export_apply=False)
    thumb(name, "top")
    thumb(name, "side")
