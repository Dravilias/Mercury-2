# Top-down preview of a converted OSM map (game/maps/*.json): land, parks, roads, buildings shaded by height,
# a 100 m grid with coordinates, and an optional rectangle (the playable region).
# Run: python tools/osm_preview.py game/maps/lower_manhattan.json out.png [x0 z0 x1 z1]
import json, sys
from PIL import Image, ImageDraw

src, dst = sys.argv[1], sys.argv[2]
rect = [float(v) for v in sys.argv[3:7]] if len(sys.argv) >= 7 else None
d = json.load(open(src, encoding="utf-8"))
X0, Z0, X1, Z1 = -1000, -1000, 1000, 1000
S = 0.6  # pixels per meter
W, H = int((X1 - X0) * S), int((Z1 - Z0) * S)
img = Image.new("RGB", (W, H), (44, 74, 82))
g = ImageDraw.Draw(img)
P = lambda p: ((p[0] - X0) * S, (p[1] - Z0) * S)
for poly in d.get("land", []):
    g.polygon([P(p) for p in poly], fill=(120, 116, 100))
for pk in d["parks"]:
    if len(pk["p"]) > 2: g.polygon([P(p) for p in pk["p"]], fill=(80, 120, 60))
for r in d["roads"]:
    if len(r["p"]) > 1:
        col = (60, 60, 60) if r["k"] not in ("footway", "pedestrian", "service") else (150, 145, 130)
        g.line([P(p) for p in r["p"]], fill=col, width=max(1, int(r["w"] * S)))
for b in d["buildings"]:
    h = min(1.0, b["h"] / 200.0)
    c = int(200 - 140 * h)
    g.polygon([P(p) for p in b["p"]], fill=(c, c - 10, c - 25))
for v in range(-1000, 1001, 100):
    g.line([P((v, Z0)), P((v, Z1))], fill=(255, 255, 255) if v == 0 else (90, 90, 90), width=1)
    g.line([P((X0, v)), P((X1, v))], fill=(255, 255, 255) if v == 0 else (90, 90, 90), width=1)
    g.text(P((v + 3, Z0 + 3)), str(v), fill=(255, 255, 0))
    g.text(P((X0 + 3, v + 3)), str(v), fill=(255, 255, 0))
if rect:
    g.rectangle([P((rect[0], rect[1])), P((rect[2], rect[3]))], outline=(255, 60, 60), width=3)
img.save(dst)
print("saved", dst, img.size)
