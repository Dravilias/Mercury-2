# Numbers the candidate pieces found by tools/inspect_parts.py on its renders and stacks the three views.
# Run: python tools/annotate_parts.py <parts_dir> <asset> [out.png]
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

d, name = sys.argv[1], sys.argv[2]
out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(d, f"{name}_sheet.png")
info = json.load(open(os.path.join(d, f"{name}_parts.json")))
try:
    font = ImageFont.truetype("arial.ttf", 18)
except OSError:
    font = ImageFont.load_default()
ims = []
for vn in ("side", "front", "below"):
    im = Image.open(os.path.join(d, f"{name}_{vn}.png")).convert("RGB"); g = ImageDraw.Draw(im)
    g.text((8, 6), f"{name} {vn}", fill=(0, 0, 0), font=font)
    placed = []
    for p in info["parts"]:
        x, y = p["px"][vn]
        dy = 0
        while any(abs(x - a) < 22 and abs(y + dy - b) < 18 for a, b in placed):
            dy -= 18
        placed.append((x, y + dy))
        g.text((x + 3, y + dy - 22), str(p["i"]), fill=(0, 0, 0), font=font, stroke_width=2, stroke_fill=(255, 255, 255))
    ims.append(im)
W = max(i.width for i in ims); sheet = Image.new("RGB", (W, sum(i.height for i in ims)), "white"); y = 0
for i in ims:
    sheet.paste(i, (0, y)); y += i.height
sheet.save(out)
for p in info["parts"]:
    print(p["i"], p["obj"], "verts", p["verts"], "c", [round(v, 2) for v in p["c"]], "s", [round(v, 2) for v in p["s"]])
