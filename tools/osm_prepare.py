# Prepares a converted OSM map (game/maps/<name>.json, from tools/osm_to_map.py) for the Godot game:
# roads are cut to the parts on land (no roads drawn across the water, e.g. tunnels), building outlines get one
# winding and lose tiny slivers, coastlines are thinned. Output: godot/maps/<name>.json.
# Run: python tools/osm_prepare.py game/maps/lower_manhattan.json godot/maps/lower_manhattan.json
import json, sys, math
from PIL import Image, ImageDraw

src, dst = sys.argv[1], sys.argv[2]
d = json.load(open(src, encoding="utf-8"))
EXT = 1100.0        # the data covers about +-1000 m around the origin
RES = 2.0           # land mask resolution, meters per pixel
N = int(EXT * 2 / RES)
mask = Image.new("L", (N, N), 0)
g = ImageDraw.Draw(mask)
px = lambda p: ((p[0] + EXT) / RES, (p[1] + EXT) / RES)
for poly in d.get("land", []):
    g.polygon([px(p) for p in poly], fill=255)
M = mask.load()

def on_land(x, z):
    i, j = int((x + EXT) / RES), int((z + EXT) / RES)
    return 0 <= i < N and 0 <= j < N and M[i, j] > 0

def area(poly):
    s = 0.0
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        s += a[0] * b[1] - b[0] * a[1]
    return s / 2.0

def thin(poly, step):
    out = [poly[0]]
    for p in poly[1:]:
        if math.dist(p, out[-1]) >= step: out.append(p)
    return out

out = {"origin": d["origin"], "attribution": d["attribution"], "land": [], "buildings": [], "roads": [], "parks": []}
for poly in d.get("land", []):
    p = thin(poly, 3.0)
    if area(p) < 0: p = p[::-1]
    out["land"].append(p)
for b in d["buildings"]:
    p = b["p"]
    if len(p) < 3 or abs(area(p)) < 20.0: continue
    if area(p) < 0: p = p[::-1]            # one winding for all outlines
    out["buildings"].append({"p": p, "h": b["h"], "mh": b.get("mh", 0), "n": b.get("n", "")})
cut = 0
for r in d["roads"]:
    run = []
    pts = r["p"]
    for i, p in enumerate(pts):
        land = on_land(*p)
        if land: run.append(p)
        if (not land or i == len(pts) - 1) and len(run) > 1:
            out["roads"].append({"p": run, "w": r["w"], "k": r["k"], "n": r.get("n", "")}); run = []
        elif not land:
            if run: cut += 1
            run = []
for pk in d["parks"]:
    p = pk["p"]
    if len(p) < 3: continue
    if area(p) < 0: p = p[::-1]
    out["parks"].append({"p": p, "n": pk.get("n", "")})
json.dump(out, open(dst, "w", encoding="utf-8"), separators=(",", ":"))
print(f"land {len(out['land'])}, buildings {len(out['buildings'])}, roads {len(out['roads'])} ({cut} cut at the water), parks {len(out['parks'])}")
