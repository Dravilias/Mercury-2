# Gives the Millennium Dawn ground vehicles a tan (desert) paint job by rewriting the texture inside each .glb;
# geometry, nodes and materials stay exactly as converted by tools/pdx_vehicle.py.
#   Abrams, Humvee: the mod's own desert textures (data/dl_md_vehicles/*desert*.dds), then the tan pass below for
#                   the parts still painted green
#   Stryker, Bradley, AAV: no desert texture in the mod; the camo is repainted tan
# Tan pass: colored camo pixels (green, olive, brown) become the approved sand tan #97886b with their light and
# shade kept but compressed; black camo blotches inside painted areas become a darker tan; neutral parts (black
# tyres, grey metal, glass) are left alone.
# Also writes the PNG that Godot extracted from each .glb (godot/assets/models/<model>_<image>.png).
# Originals: backup/md_vehicles_green/. Run: python tools/tan_vehicles.py
import io, json, os, struct
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "game", "assets", "md")
GD = os.path.join(ROOT, "godot", "assets", "models")
DESERT = {"md_m1a2": "M1A2_diffuse_desert.dds", "md_hmmwv": "Hummer_desert_diffuse.dds"}
MODELS = ["md_m1a2", "md_hmmwv", "md_m2_bradley", "md_stryker", "md_aav7"]
TAN = np.array([0x97, 0x88, 0x6b], np.float32) / 255.0

def box_blur(a, r):
    """mean over a (2r+1)^2 window (summed-area table)"""
    p = np.pad(a, r + 1, mode="edge").cumsum(0).cumsum(1)
    k = 2 * r + 1
    return (p[k:, k:] - p[:-k, k:] - p[k:, :-k] + p[:-k, :-k])[: a.shape[0], : a.shape[1]] / (k * k)

WIDE = {"md_m2_bradley", "md_aav7"}    # dark blue-black woodland camo: any mid-dark paint counts, not just green and brown

def tan_pass(img, wide=False):
    a = np.asarray(img.convert("RGB"), np.float32) / 255.0
    mx, mn = a.max(2), a.min(2)
    sat = (mx - mn) / np.maximum(mx, 1e-4)
    lum = a @ np.array([0.299, 0.587, 0.114], np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # camo colors: noticeably saturated and not blue/red (green, olive, khaki, brown)
    painted = (sat > 0.12) & (b < g + 0.02) & ~((r > g * 1.35) & (r > 0.45))
    if wide: painted |= (lum > 0.05) & (lum < 0.5) & (sat < 0.45)
    near = box_blur(painted.astype(np.float32), max(4, img.width // 256))
    blotch = (~painted) & (lum > 0.02) & (lum < 0.42) & (near > 0.35)   # dark camo patches inside painted panels
    ref = np.median(lum[painted]) if painted.any() else 0.4
    shade = np.clip(1.0 + (lum / max(ref, 1e-3) - 1.0) * 0.45, 0.6, 1.3)
    out = a.copy()
    out[painted] = TAN * shade[painted][:, None]
    out[blotch] = TAN * np.clip(0.62 + lum[blotch] * 0.9, 0.62, 0.95)[:, None]
    # soften the seams between repainted and untouched pixels
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)), painted.mean(), blotch.mean()

def read_glb(path):
    b = open(path, "rb").read()
    jlen = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20:20 + jlen])
    off = 20 + jlen
    blen = struct.unpack("<I", b[off:off + 4])[0]
    return j, bytearray(b[off + 8: off + 8 + blen])

def write_glb(path, j, binbuf):
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    while len(binbuf) % 4: binbuf += b"\0"
    total = 12 + 8 + len(js) + 8 + len(binbuf)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(binbuf), 0x004E4942)); f.write(binbuf)

def replace_image(j, binbuf, idx, png):
    """put new PNG bytes for image idx at the end of the buffer (old bytes are left unused)"""
    bv = j["bufferViews"][j["images"][idx]["bufferView"]]
    while len(binbuf) % 4: binbuf += b"\0"
    bv["byteOffset"] = len(binbuf); bv["byteLength"] = len(png)
    binbuf += png
    j["buffers"][0]["byteLength"] = len(binbuf)
    return binbuf

for m in MODELS:
    path = os.path.join(SRC, m + ".glb")
    j, binbuf = read_glb(os.path.join(ROOT, "backup", "md_vehicles_green", m + ".glb"))   # always from the original
    img_def = j["images"][0]
    bv = j["bufferViews"][img_def["bufferView"]]
    src = Image.open(io.BytesIO(bytes(binbuf[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]])))
    if m in DESERT:
        d = Image.open(os.path.join(ROOT, "data", "dl_md_vehicles", DESERT[m])).convert("RGB")
        src = d.resize(src.size) if d.size != src.size else d
    new, p, bl = tan_pass(src, m in WIDE)
    buf = io.BytesIO(); new.save(buf, "PNG")
    binbuf = replace_image(j, binbuf, 0, buf.getvalue())
    write_glb(path, j, binbuf)
    name = os.path.splitext(img_def.get("name", "tex"))[0]
    gpng = os.path.join(GD, f"{m}_{name}.png")
    if os.path.exists(gpng): new.save(gpng)
    new.save(os.path.join(ROOT, "docs", "godot_shots", "qa", f"tan_{m}.png"))
    print(f"{m}: {'desert texture + ' if m in DESERT else ''}tan pass, painted {p:.0%}, blotches {bl:.0%}, godot png {'updated' if os.path.exists(gpng) else 'MISSING ' + gpng}")
