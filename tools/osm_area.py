# Converts an Overpass export of any area into a Godot map file (godot/maps/<name>.json), in one step:
# buildings (heights from height / building:levels, else a guess), roads (tunnels dropped, cut at the water), parks,
# and land polygons built from the OSM coastline clipped to the area's box (land lies left of the coastline).
# Coordinates: meters around the box center, +X east, +Z south.
# Run: python -I tools/osm_area.py <overpass.json> <out.json> <south> <west> <north> <east>
import json, sys, math, random
from PIL import Image, ImageDraw

src, dst = sys.argv[1], sys.argv[2]
S, W, N, E = (float(v) for v in sys.argv[3:7])
osm = json.load(open(src, encoding="utf-8"))
LAT0, LON0 = (S + N) / 2.0, (W + E) / 2.0
KX = math.cos(math.radians(LAT0)) * 111320.0
KZ = 110540.0
random.seed(int(abs(LAT0 * 1000)))

def xz(lat, lon):
    return [round((lon - LON0) * KX, 1), round(-(lat - LAT0) * KZ, 1)]

def num(v):
    try: return float(str(v).split(";")[0].replace("m", "").strip())
    except Exception: return None

def area(poly):
    s = 0.0
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        s += a[0] * b[1] - b[0] * a[1]
    return s / 2.0

ROAD_W = {"motorway": 14, "trunk": 14, "primary": 13, "secondary": 11, "tertiary": 10, "residential": 8,
          "unclassified": 8, "service": 5, "pedestrian": 6, "footway": 3}
out = {"origin": [LAT0, LON0], "attribution": "Map data (c) OpenStreetMap contributors, ODbL",
       "land": [], "buildings": [], "roads": [], "parks": []}
coast = []
for e in osm["elements"]:
    if e.get("type") != "way" or "geometry" not in e: continue
    t = e.get("tags", {})
    ll = [(p["lat"], p["lon"]) for p in e["geometry"]]
    if t.get("natural") == "coastline":
        coast.append(ll); continue
    inside = [p for p in ll if S <= p[0] <= N and W <= p[1] <= E]
    if not inside: continue
    pts = [xz(*p) for p in ll]
    if "building" in t:
        if len(pts) < 4: continue
        h = num(t.get("height"))
        if h is None and t.get("building:levels"):
            lv = num(t["building:levels"]); h = lv * 3.4 if lv else None
        if h is None:
            kind = t.get("building", "yes")
            h = {"house": 8, "residential": 11, "apartments": 14, "garage": 3.5, "shed": 3, "warehouse": 9,
                 "industrial": 10, "commercial": 12, "retail": 6}.get(kind, random.choice([8, 10, 12, 14]))
        p = pts[:-1]
        if len(p) < 3 or abs(area(p)) < 20.0: continue
        if area(p) < 0: p = p[::-1]
        out["buildings"].append({"p": p, "h": round(h, 1), "mh": round(num(t.get("min_height")) or 0, 1), "n": t.get("name", "")[:40]})
    elif "highway" in t:
        if t.get("tunnel") in ("yes", "building_passage", "culvert") or str(t.get("layer", "0")).strip().startswith("-"): continue
        out["roads"].append({"p": pts, "w": ROAD_W.get(t["highway"], 6), "k": t["highway"], "n": t.get("name", "")[:40]})
    elif t.get("leisure") == "park" and len(pts) > 3:
        p = pts[:-1]
        if area(p) < 0: p = p[::-1]
        out["parks"].append({"p": p, "n": t.get("name", "")[:40]})

# ---- land from the coastline, in lon/lat (x = lon, y = lat: land is on the left of the line's direction)
chains = [c[:] for c in coast]
merged = True
while merged:
    merged = False
    for i in range(len(chains)):
        for j in range(len(chains)):
            if i != j and chains[i][-1] == chains[j][0]:
                chains[i] = chains[i] + chains[j][1:]; chains.pop(j); merged = True; break
        if merged: break

PER = 2 * ((E - W) + (N - S))
def perim(p):   # counterclockwise position along the box edge: bottom (west->east), right, top (east->west), left
    lat, lon = p
    if abs(lat - S) < 1e-9: return lon - W
    if abs(lon - E) < 1e-9: return (E - W) + (lat - S)
    if abs(lat - N) < 1e-9: return (E - W) + (N - S) + (E - lon)
    return 2 * (E - W) + (N - S) + (N - lat)
def corner_between(t0, t1):   # box corners passed going CCW from t0 to t1
    cs = [((S, E), E - W), ((N, E), (E - W) + (N - S)), ((N, W), 2 * (E - W) + (N - S)), ((S, W), 0.0)]
    span = (t1 - t0) % PER
    out_c = []
    for c, tc in cs:
        d = (tc - t0) % PER
        if 0 < d < span: out_c.append((d, c))
    return [c for d, c in sorted(out_c)]
def inside(p): return S <= p[0] <= N and W <= p[1] <= E
def clip_seg(a, b):   # Liang-Barsky in (lon, lat)
    x0, y0, x1, y1 = a[1], a[0], b[1], b[0]
    dx, dy = x1 - x0, y1 - y0
    t0, t1 = 0.0, 1.0
    for p, q in ((-dx, x0 - W), (dx, E - x0), (-dy, y0 - S), (dy, N - y0)):
        if abs(p) < 1e-15:
            if q < 0: return None
            continue
        r = q / p
        if p < 0: t0 = max(t0, r)
        else: t1 = min(t1, r)
        if t0 > t1: return None
    snap = lambda lat, lon: (min(max(lat, S), N), min(max(lon, W), E))
    return snap(y0 + t0 * dy, x0 + t0 * dx), snap(y0 + t1 * dy, x0 + t1 * dx), t0, t1

pieces, rings = [], []
for c in chains:
    closed = c[0] == c[-1]
    if closed and all(inside(p) for p in c):
        rings.append(c[:-1]); continue
    cur = None
    for i in range(len(c) - 1):
        r = clip_seg(c[i], c[i + 1])
        if r is None:
            continue
        pa, pb, t0, t1 = r
        if cur is None:
            cur = [pa] if t0 > 0 or not inside(c[i]) else [c[i]]
            if not inside(c[i]) or t0 > 0: cur_entry = True
            else: cur_entry = False
        cur.append(pb)
        if t1 < 1.0:   # leaves the box
            if cur_entry: pieces.append(cur)
            cur = None
    # a piece that starts or ends inside the box (the data stops there) is dropped
land = []
used = [False] * len(pieces)
for si in range(len(pieces)):
    if used[si]: continue
    poly = []; i = si
    for _ in range(len(pieces) + 1):
        used[i] = True
        poly += pieces[i]
        t_exit = perim(pieces[i][-1])
        best, bd = None, None
        for j in range(len(pieces)):
            d = (perim(pieces[j][0]) - t_exit) % PER
            if (not used[j] or j == si) and (bd is None or d < bd): best, bd = j, d
        poly += corner_between(t_exit, perim(pieces[best][0]))
        if best == si: break
        i = best
    land.append(poly)
land += rings
if not land:   # no coastline crosses the box: all land
    land = [[(S, W), (S, E), (N, E), (N, W)]]
for poly in land:
    p = [xz(*q) for q in poly]
    thin = [p[0]]
    for q in p[1:]:
        if math.dist(q, thin[-1]) >= 3.0: thin.append(q)
    if len(thin) < 3: continue
    if area(thin) < 0: thin = thin[::-1]
    out["land"].append(thin)

# ---- roads: only the parts on land
ext = max((E - W) * KX, (N - S) * KZ) / 2.0 + 100.0
RES = 2.0; NPX = int(ext * 2 / RES)
mask = Image.new("L", (NPX, NPX), 0); g = ImageDraw.Draw(mask)
px = lambda p: ((p[0] + ext) / RES, (p[1] + ext) / RES)
for poly in out["land"]: g.polygon([px(p) for p in poly], fill=255)
M = mask.load()
def on_land(x, z):
    i, j = int((x + ext) / RES), int((z + ext) / RES)
    return 0 <= i < NPX and 0 <= j < NPX and M[i, j] > 0
roads = []
for r in out["roads"]:
    run = []
    for i, p in enumerate(r["p"]):
        ok = on_land(*p)
        if ok: run.append(p)
        if (not ok or i == len(r["p"]) - 1) and len(run) > 1:
            roads.append({"p": run, "w": r["w"], "k": r["k"], "n": r["n"]}); run = []
        elif not ok: run = []
out["roads"] = roads
json.dump(out, open(dst, "w", encoding="utf-8"), separators=(",", ":"))
hs = sorted(b["h"] for b in out["buildings"]) or [0]
print(f"{dst}: land {len(out['land'])} ({len(pieces)} coast pieces, {len(rings)} islands), buildings {len(out['buildings'])} "
      f"(median {hs[len(hs)//2]} m, max {hs[-1]} m), roads {len(out['roads'])}, parks {len(out['parks'])}; box {round(2*ext-200)} m")
