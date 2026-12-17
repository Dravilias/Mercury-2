# Civilian clothes for the Millennium Dawn Marine model (md_marine_2): the same mesh and skeleton, its desert
# texture repainted region by region (the atlas is labeled: torso, sleeves, collar, legs, boots, helmet, gear).
# Shirt regions and the vest/gear become a shirt or jacket color, legs trousers, boots dark shoes, the helmet hair;
# face and hands stay. The fabric's light and shade are kept, so folds and seams still read.
# Writes godot/assets/civ/civ_<n>.png (512 px). Run: python tools/civ_textures.py
import os, random
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data", "dl_md", "USA_MDmarine_2_diffuse_desert.dds")
OUT = os.path.join(ROOT, "godot", "assets", "civ")
# regions in the 1024 px atlas: (x0, y0, x1, y1)
SHIRT = [(405, 405, 610, 960), (760, 415, 1024, 778), (195, 815, 375, 1005), (340, 0, 1024, 410)]
LEGS = [(705, 778, 1024, 985)]
SHOES = [(655, 415, 770, 590)]
HAIR = [(0, 0, 340, 410)]
SHIRTS = ["#a8302a", "#d8d4c8", "#2c3a5a", "#c9a23a", "#4a6a3a", "#6a3a6a", "#7a7a7a", "#7fa0c0", "#8a5a3a", "#262628", "#c8603a", "#e8e4dc"]
TROUSERS = ["#3a4a6a", "#2f3d5a", "#b8a27a", "#26262a", "#5a5a5e", "#5a4632"]
HAIRS = ["#1c1814", "#3a2a1e", "#5a3e26", "#a8884e", "#8a8a86"]

def hexc(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255.0

def paint(a, rects, color, contrast):
    for x0, y0, x1, y1 in rects:
        reg = a[y0:y1, x0:x1]
        lum = reg @ np.array([0.299, 0.587, 0.114], np.float32)
        mask = lum > 0.035                                    # leave the black background between islands
        if not mask.any(): continue
        ref = np.median(lum[mask])
        shade = np.clip(1.0 + (lum / max(ref, 1e-3) - 1.0) * contrast, 0.45, 1.35)
        reg[mask] = (color * shade[mask][:, None])

base = np.asarray(Image.open(SRC).convert("RGB").resize((1024, 1024)), np.float32) / 255.0
os.makedirs(OUT, exist_ok=True)
rng = random.Random(4)
for n in range(10):
    a = base.copy()
    paint(a, SHIRT, hexc(SHIRTS[n % len(SHIRTS)]), 0.6)
    paint(a, LEGS, hexc(rng.choice(TROUSERS)), 0.6)
    paint(a, SHOES, hexc(rng.choice(["#2a2420", "#3a3a3a", "#5a4430", "#d8d8d4"])), 0.4)
    paint(a, HAIR, hexc(rng.choice(HAIRS)), 0.3)
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, f"civ_{n}.png"))
print("wrote", 10, "civilian textures to", OUT)
