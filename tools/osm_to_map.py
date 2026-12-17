# Converts an Overpass OpenStreetMap export into a compact map file for the game.
# Output units are meters around an origin; +X is east, -Z is north (three.js convention).
# Run: python tools/osm_to_map.py data/lower_manhattan_osm.json game/maps/lower_manhattan.json
import json, math, sys, random

src, dst = sys.argv[1], sys.argv[2]
osm = json.load(open(src, encoding="utf-8"))
LAT0, LON0 = 40.7080, -74.0090
KX = math.cos(math.radians(LAT0)) * 111320.0
KZ = 110540.0
random.seed(68)

def xy(p):
    return [round((p["lon"] - LON0) * KX, 1), round(-(p["lat"] - LAT0) * KZ, 1)]

def num(v):
    try:
        return float(str(v).split(";")[0].replace("m", "").strip())
    except Exception:
        return None

ROAD_W = {"motorway": 14, "trunk": 14, "primary": 13, "secondary": 11, "tertiary": 10, "residential": 8,
          "unclassified": 8, "service": 5, "pedestrian": 6, "footway": 3}
out = {"origin": [LAT0, LON0], "attribution": "Map data (c) OpenStreetMap contributors, ODbL",
       "buildings": [], "roads": [], "parks": []}
for e in osm["elements"]:
    if e.get("type") != "way" or "geometry" not in e:
        continue
    t = e.get("tags", {})
    pts = [xy(p) for p in e["geometry"]]
    if "building" in t:
        if len(pts) < 4:
            continue
        h = num(t.get("height"))
        if h is None and t.get("building:levels"):
            lv = num(t["building:levels"])
            h = lv * 3.6 if lv else None
        if h is None:
            h = random.choice([14, 18, 22, 28, 35, 45])
        mh = num(t.get("min_height")) or 0
        out["buildings"].append({"p": pts[:-1], "h": round(h, 1), "mh": round(mh, 1),
                                 "n": t.get("name", "")[:40]})
    elif "highway" in t:
        # tunnels and underpasses are underground: not drawn, not driven on
        if t.get("tunnel") in ("yes", "building_passage", "culvert") or str(t.get("layer", "0")).strip().startswith("-"):
            continue
        out["roads"].append({"p": pts, "w": ROAD_W.get(t["highway"], 6), "k": t["highway"],
                             "n": t.get("name", "")[:40]})
    elif t.get("leisure") == "park":
        out["parks"].append({"p": pts[:-1], "n": t.get("name", "")[:40]})

# land polygons from the coastline: chain the coastline ways, then close each open chain
# through points on its land side (OSM coastlines keep land on the left)
CLOSE = {  # chain start lat/lon rounded -> extra lat/lon points appended after the chain end
    "manhattan": ((40.7282, -74.0114), [(40.745, -73.9812), (40.745, -74.0114)]),
    "brooklyn": ((40.7059, -73.9808), [(40.675, -74.0074), (40.675, -73.960), (40.7059, -73.960)]),
    "new_jersey": ((40.7047, -74.0413), [(40.736, -74.065), (40.7047, -74.065)]),
}
if len(sys.argv) > 3:
    co = json.load(open(sys.argv[3], encoding="utf-8"))
    ws = [[(p["lat"], p["lon"]) for p in e["geometry"]] for e in co["elements"]]
    chains = []
    while ws:
        c = ws.pop(0)
        grown = True
        while grown:
            grown = False
            for w in ws:
                if w[0] == c[-1]:
                    c += w[1:]; ws.remove(w); grown = True; break
                if w[-1] == c[0]:
                    c = w[:-1] + c; ws.remove(w); grown = True; break
        chains.append(c)
    out["land"] = []
    for c in chains:
        if c[0] != c[-1]:
            key = next((k for k, (s, _) in CLOSE.items() if abs(s[0] - c[0][0]) < 2e-4 and abs(s[1] - c[0][1]) < 2e-4), None)
            if not key:
                continue
            c = c + CLOSE[key][1]
        else:
            c = c[:-1]
        out["land"].append([xy({"lat": a, "lon": b}) for a, b in c])

json.dump(out, open(dst, "w", encoding="utf-8"), separators=(",", ":"))
print("land polygons", len(out.get("land", [])))
hs = sorted(b["h"] for b in out["buildings"])
print(f"buildings {len(out['buildings'])} (height median {hs[len(hs)//2]} max {hs[-1]}), roads {len(out['roads'])}, parks {len(out['parks'])}")
