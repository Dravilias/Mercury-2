# Hand-made, per-model cleanup recipes for downloaded models, applied by normalize_models.py.
# Every recipe is written after looking at that model's parts one by one (rendered in isolation) and checked
# with a before/after render. Nothing here is applied to a model that has no recipe.
#
#   "drop":   object names to delete (clutter: nets, bags, crates, loose props)
#   "colors": (optional) ordered (regex on object name, hex color) rules; the first match wins.
#             Objects matching no rule get "body". Each color becomes one flat matte material, like the
#             city vehicles, so tires stay black, glass dark and the body one clean color.
import re

RUBBER, HUB, GUNMETAL, BLACK, DARK, TAN = "#1c1c1b", "#3a3a37", "#3b3e3f", "#1a1a1a", "#2b2c2d", "#97886b"  # TAN = the Abrams paint, so every tan vehicle matches it

RECIPES = {
    "stryker": {
        "drop": ["Army_Bag_Map_02_0", "Bag_Map_02_0", "Bag001_Map_02_0", "Bag002_Map_02_0", "Box002_Map_02_0",
                 "Oil_Can_Map_02_0", "Oil_Can001_Map_02_0", "Oil_Can002_Map_02_0", "Oil_Can003_Map_02_0",
                 "Plane002_Map_02_0", "Tyre009_Map_02_0", "Tyre_Nuts001_Map_02_0",       # roof net, roof spare tire
                 "Wood_Crate_Map_02_0", "Wood_Crate001_Map_01_0", "Wood_Crate002_Map_02_0", "Wood_Crate003_Map_02_0"]
                + [f"Object{n}_Map_02_0" for n in range(150, 158)],                      # rear-deck stowage bundles
        # both texture layers are kept: some roof plates exist only in Map_02 (dropping it left holes);
        # with every material solid ("opaque") the two layers no longer flicker against each other
        "opaque": True,
        "flat": {"k": 5, "body": "#857759", "body_materials": ["Map_01"], "min_share": 0.0, "dark": -1},  # a shade deeper than TAN: the Abrams has shading baked into its texture   # hull camo -> one tan; tires/gun (Map_02) keep their colors
        "colors": [(r"^Tyre\d*_", RUBBER), (r"^(Rim|Tyre_Nuts|Wheel_Gauge)", HUB),     # black tires, dark hubs
                   (r"^(Turret|Object1(2[4-9]|3\d|49))_", GUNMETAL),                     # weapon station
                   (r"^(Head_Light|Mirror|Camera)", DARK),                               # lights, mirrors, camera
                   (r"_Map_02_0$", "#857759")],                                               # bolts and small fittings: hull color
    },
    "uh60m": {
        # external fuel tanks and the stub wings that carry them (loose pieces of the fuselage mesh, outside the body)
        "islands": {"Object_10": lambda c, s: abs(c.z) > 0.3 or (abs(c.z) > 0.2 and s.z > 0.25)},
        "flat": {"k": 4},
    },
    "m1a2": {"flat": {"k": 5}},
    "m2_bradley": {
        "drop": ["bagsbagsba_03 - Default_0", "Object05_03 - Default_0"],        # bags draped over the hull
        # body + turret (material 01): the whole woodland camo, black patches included, becomes tan;
        # tracks and skirts (02, 13) keep their own dark colors
        "flat": {"k": 5, "body": TAN, "body_materials": ["01_-_Default"], "dark": -1, "min_share": 0.02},
    },
    "hmmwv": {"flat": {"k": 4}},
    "hemtt": {"flat": {"k": 4}},
    "mtvr": {"flat": {"k": 5}},
    "aav7": {
        "drop": ["Object_3", "Object_14"],                                    # roof net, stowage kit
        "flat": {"k": 5, "body": TAN, "body_materials": ["aav_7a1_d", "aav_7a1_reactivearmor_d"], "dark": 0.01, "min_share": 0.05},
    },
    "himars": {
        # Object_8-10 (material "Default", textured) are the wheels: keep their own flat colors (black tires).
        # Object_13/14 (Material_147, plain cream) are the cab and launcher pod: paint them tan.
        "flat": {"k": 4},
        "material_colors": {"Material_147": TAN, "tire": RUBBER},
    },
    "ch47": {"flat": {"k": 4}},
    "ah64d": {"flat": {"k": 4}},
    # aircraft and ships: their own paint is already plain grey/black, so only flatten (no grain, grime or shine)
    **{n: {"flat": {"k": 5}} for n in ("sh60b", "uh60m_lowpoly", "v22", "fa18ef", "fa18c",
                                        "f16d", "f15e", "a10", "ac130", "ddg51", "cg47", "cvn69", "lha6")},
    "patriot": {"flat": {"k": 8, "body": TAN, "dark": -1, "min_share": 0.0, "keep_neutral_dark": True}},  # colored camo -> tan; grey-black tires stay
    "ch53": {"flat": {"k": 5, "body": "#7d8489", "body_materials": ["body"], "dark": 0.15, "min_share": 0.0}},  # camo -> Marine grey
    "mh6": {"flat": {"k": 4, "body": "#34373a", "body_materials": ["mat_0-ah6.jpg"], "dark": -1, "min_share": 0.0}},  # black Little Bird
    "f22": {"flat": {"k": 5, "body": "#8b9197", "dark": 0.12, "min_share": 0.0}},     # blotchy panels -> one grey
    "f35c": {"material_colors": {"Body": "#5f6469", "Interior": "#5f6469"}},            # main fuselage is "Interior" (white) -> F-35 dark grey
    "e2d": {"flat": {"k": 5, "body": "#c9cdd0", "body_materials": ["02___Default"], "dark": -1, "min_share": 0.0}},  # no spiral on the radar dome
    "m777": {"material_colors": {"lambert2SG.001": TAN}},                       # vertex-colored grey -> tan
}

def _lin(hexstr):
    h = hexstr.lstrip("#"); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

def _drop_islands(o, test):
    """Remove every loose piece of mesh `o` for which test(center, size) is true (local coordinates)."""
    import bmesh
    from mathutils import Vector
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    seen, kill = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, part = [v], []
        seen.add(v.index)
        while stack:
            u = stack.pop(); part.append(u)
            for e in u.link_edges:
                w = e.other_vert(u)
                if w.index not in seen:
                    seen.add(w.index); stack.append(w)
        lo = Vector((min(p.co.x for p in part), min(p.co.y for p in part), min(p.co.z for p in part)))
        hi = Vector((max(p.co.x for p in part), max(p.co.y for p in part), max(p.co.z for p in part)))
        if test((lo + hi) / 2, hi - lo):
            kill.extend(part)
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    bm.to_mesh(o.data); bm.free()

def _flatten(bpy, k=5, body=None, body_materials=None, dark=0.03, min_share=0.12, keep_neutral_dark=False):
    """Plain colors instead of photo textures: each color texture is split into k color regions (k-means), each
    region painted one solid color, and single stray pixels cleaned up. Optionally every large, non-dark region
    becomes `body` (merges camouflage into one paint). Normal maps off, matte finish."""
    import numpy as np
    done = set()
    mats = sorted(bpy.data.materials, key=lambda m: not (body_materials and m.name in body_materials))  # body first: shared textures get the body treatment
    for m in mats:
        if not m.use_nodes:
            continue
        nt = m.node_tree
        for n in nt.nodes:
            if n.type == "BSDF_PRINCIPLED":
                for l in list(n.inputs["Normal"].links) + list(n.inputs["Roughness"].links) + list(n.inputs["Metallic"].links):
                    nt.links.remove(l)
                n.inputs["Roughness"].default_value = 0.8; n.inputs["Metallic"].default_value = 0.0
        merge_here = body and (body_materials is None or m.name in body_materials)
        for n in nt.nodes:
            if n.type != "TEX_IMAGE" or not n.image or n.image.name in done or n.image.colorspace_settings.name != "sRGB":
                continue
            img = n.image; w, h = img.size
            if w * h == 0:
                continue
            done.add(img.name)
            px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
            rgb = px[..., :3].reshape(-1, 3)
            rng = np.random.default_rng(1)
            samp = rgb[rng.choice(len(rgb), min(40000, len(rgb)), replace=False)]
            kk = min(k, len(np.unique(samp.round(2), axis=0)))
            order = np.argsort(samp @ np.array([0.3, 0.59, 0.11], np.float32))
            cen = samp[order[np.linspace(0, len(order) - 1, kk).astype(int)]].copy()
            for _ in range(15):
                a = ((samp[:, None] - cen[None]) ** 2).sum(2).argmin(1)
                for j in range(kk):
                    if (a == j).any():
                        cen[j] = samp[a == j].mean(0)
            lab = np.empty(len(rgb), np.int32)
            for i in range(0, len(rgb), 250000):
                lab[i:i + 250000] = ((rgb[i:i + 250000, None] - cen[None]) ** 2).sum(2).argmin(1)
            lab = lab.reshape(h, w)
            votes = np.zeros((kk, h, w), np.int16)  # 3x3 majority vote removes single-pixel speckle
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    sh = np.roll(np.roll(lab, dy, 0), dx, 1)
                    for j in range(kk):
                        votes[j] += sh == j
            lab = votes.argmax(0)
            if merge_here:
                hb = body.lstrip("#"); bc = np.array([int(hb[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)  # 8-bit texture pixels hold screen (sRGB) values
                share = np.bincount(lab.ravel(), minlength=kk) / lab.size
                for j in range(kk):  # large regions that are not near-black (tracks, tires, gaps) become the paint
                    if keep_neutral_dark and cen[j].max() - cen[j].min() < 0.05 and cen[j].mean() < 0.35:
                        continue  # neutral grey-black: tires, rubber, gaps
                    if share[j] > min_share and cen[j] @ np.array([0.3, 0.59, 0.11], np.float32) > dark:
                        cen[j] = bc
            px[..., :3] = cen[lab]
            img.pixels.foreach_set(px.ravel()); img.update()

def apply(bpy, name, scene):
    """Run the recipe for `name` (if any) on the imported scene: drop clutter, then recolor by part."""
    r = RECIPES.get(name)
    if not r:
        return
    for o in [o for o in scene.objects if o.type == "MESH" and o.name in set(r.get("drop", []))]:
        bpy.data.objects.remove(o)
    keep = r.get("keep_layer")  # model built as two overlapping texture layers: keep one copy of each part
    if keep:
        other = {"Map_01": "Map_02", "Map_02": "Map_01"}[keep]
        names = {o.name for o in scene.objects}
        for o in [o for o in scene.objects if o.type == "MESH" and other in o.name and o.name.replace(other, keep) in names]:
            bpy.data.objects.remove(o)
    for oname, test in r.get("islands", {}).items():  # delete loose pieces of one mesh by position and size
        o = scene.objects.get(oname)
        if o:
            _drop_islands(o, test)
    if r.get("flat"):
        _flatten(bpy, **r["flat"])
    for mname, hexstr in r.get("material_colors", {}).items():  # untextured materials with a wrong color
        m = bpy.data.materials.get(mname)
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    for l in list(n.inputs["Base Color"].links):
                        m.node_tree.links.remove(l)
                    n.inputs["Base Color"].default_value = (*_lin(hexstr), 1)
    if r.get("opaque"):  # see-through materials sort badly in the game engine (flicker): make them solid
        for m in bpy.data.materials:
            m.blend_method = "OPAQUE"
            if m.use_nodes:
                for n in m.node_tree.nodes:
                    if n.type == "BSDF_PRINCIPLED":
                        for l in list(n.inputs["Alpha"].links):
                            m.node_tree.links.remove(l)
                        n.inputs["Alpha"].default_value = 1.0
    mats = {}
    def mat(hexstr):
        if hexstr not in mats:
            m = bpy.data.materials.new(f"Paint_{hexstr.lstrip('#')}"); m.use_nodes = True
            b = m.node_tree.nodes["Principled BSDF"]
            b.inputs["Base Color"].default_value = (*_lin(hexstr), 1)
            b.inputs["Roughness"].default_value = 0.85  # matte: no shiny speckles in sprites
            b.inputs["Metallic"].default_value = 0.0
            mats[hexstr] = m
        return mats[hexstr]
    if "colors" not in r:
        return  # keep the artist's original textures
    rules = [(re.compile(p), c) for p, c in r.get("colors", [])]
    for o in [o for o in scene.objects if o.type == "MESH"]:
        color = next((c for p, c in rules if p.search(o.name)), r.get("body"))
        if color is None:
            continue  # no rule for this part: it keeps its (flattened) texture
        o.data.materials.clear()
        o.data.materials.append(mat(color))
