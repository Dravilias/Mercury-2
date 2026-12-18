# Copies the game-ready models the Godot project uses from game/assets into godot/assets/models.
# game/assets stays the single source (Blender scripts write there); run this after changing a model.
# Run: python tools/sync_godot_assets.py
import os, shutil, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "game", "assets")
DST = os.path.join(ROOT, "godot", "assets", "models")
MODELS = [
    "m1a2", "m2_bradley", "hmmwv", "stryker", "uh60m", "ah64d", "cvn69", "ddg51", "civ_ferry",
    "fa18c", "e2d", "f35c_parked", "fa18ef_flying", "a10_flying", "f16d_flying",
    "alien2_trooper", "alien2_leader", "alien2_walker", "alien2_drone", "alien2_recon", "alien2_pod", "alien2_spire", "alien2_mothership",
    "tree_oak", "tree_plane", "tree_locust", "tree_young",
    "civ_sedan", "civ_taxi", "civ_suv", "civ_pickup", "civ_police", "civ_box_truck", "civ_ambulance", "civ_city_bus", "civ_school_bus",
]
os.makedirs(DST, exist_ok=True)
copied = 0
for m in MODELS:
    s, d = os.path.join(SRC, m + ".glb"), os.path.join(DST, m + ".glb")
    if not os.path.exists(s):
        print("missing", m); continue
    if not os.path.exists(d) or os.path.getmtime(s) > os.path.getmtime(d) or os.path.getsize(s) != os.path.getsize(d):
        shutil.copy2(s, d); copied += 1
print(f"synced {copied} of {len(MODELS)} models into {DST}")
sys.exit(0)
