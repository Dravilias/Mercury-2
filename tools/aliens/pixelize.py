# Turns the raw sprite renders (<unit>_raw0..3.png from render_designs.py) into final pixel sprites that all
# share one look:
#  - hard alpha (no half-transparent edge pixels)
#  - one shared palette for every unit of both factions (built from all renders together), with the alien
#    red glow colors always kept
#  - the same 1-pixel dark outline around every sprite
#  - cropped to the content with a small margin
# Also writes lineup_units.png and lineup_ships.png: every unit side by side at the same scale.
# Run: python tools/aliens/pixelize.py <project_dir>
import os, sys, glob
from PIL import Image

ROOT = os.path.abspath(sys.argv[1])
DIR = os.path.join(ROOT, "prototypes", "alien-designs")
COLORS = 96
OUTLINE = (12, 13, 15)
GLOW = [(255, 70, 40), (220, 40, 25), (150, 25, 18), (255, 150, 110),  # alien glow
        (40, 90, 255), (150, 180, 255), (255, 160, 30), (255, 245, 225)]  # police blue, amber, headlights
SHIPS = {"us_cruiser", "us_lha", "civ_ferry", "warship", "mothership", "us_destroyer", "us_carrier"}

raws = sorted(glob.glob(os.path.join(DIR, "*_raw[0-3].png")))
if not raws:
    sys.exit("no raw renders found")

def hard(im):
    im = im.convert("RGBA")
    a = im.getchannel("A").point(lambda v: 255 if v >= 128 else 0)
    im.putalpha(a)
    return im

images = {p: hard(Image.open(p)) for p in raws}

# shared palette: median cut over every opaque pixel of every sprite. A full run (all units) builds it and saves
# it as palette.png; a run with only a few re-rendered units reuses the saved one so they match the rest.
PAL_FILE = os.path.join(DIR, "palette.png")
if len(images) < 100 and os.path.exists(PAL_FILE):
    palette = Image.open(PAL_FILE)
    palette.load()
else:
    pixels = []
    for im in images.values():
        pixels.extend(px[:3] for px in im.getdata() if px[3])
    step = max(1, len(pixels) // 400000)
    sample = pixels[::step]
    side = int(len(sample) ** 0.5) + 1
    mosaic = Image.new("RGB", (side, side))
    mosaic.putdata(sample + [sample[-1]] * (side * side - len(sample)))
    pal_img = mosaic.quantize(colors=COLORS - len(GLOW) - 1, method=Image.Quantize.MEDIANCUT)
    pal = pal_img.getpalette()[: (COLORS - len(GLOW) - 1) * 3]
    for c in GLOW + [OUTLINE]:
        pal += list(c)
    pal += [0, 0, 0] * (256 - len(pal) // 3)
    palette = Image.new("P", (1, 1)); palette.putpalette(pal)
    palette.save(PAL_FILE)

def finish(im):
    alpha = im.getchannel("A")
    q = im.convert("RGB").quantize(palette=palette, dither=Image.Dither.NONE).convert("RGBA")
    q.putalpha(alpha)
    # 1-pixel outline: transparent pixels that touch an opaque one
    w, h = q.size; src = alpha.load(); out = q.load()
    for y in range(h):
        for x in range(w):
            if src[x, y]:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and src[nx, ny]:
                    out[x, y] = (*OUTLINE, 255); break
    bb = q.getbbox()
    if bb:
        q = q.crop((max(0, bb[0] - 2), max(0, bb[1] - 2), min(w, bb[2] + 2), min(h, bb[3] + 2)))
    return q

final = {}
for p, im in images.items():
    out = finish(im)
    dst = p.replace("_raw", "_px")
    out.save(dst)
    final[dst] = out
    os.remove(p)  # raw renders are intermediates
print("sprites", len(final))

# lineups: first direction of every unit, bottoms aligned, same scale
def lineup(names, path, gap=10, scale=1):
    paths = [os.path.join(DIR, n + "_px0.png") for n in names]
    ims = [Image.open(p).convert("RGBA") for p in paths if os.path.exists(p)]  # all sprites on disk, not only this run
    if not ims:
        return
    W = sum(i.width for i in ims) + gap * (len(ims) + 1); H = max(i.height for i in ims) + 2 * gap
    sheet = Image.new("RGBA", (W, H), (30, 32, 34, 255)); x = gap
    for i in ims:
        sheet.alpha_composite(i, (x, H - gap - i.height)); x += i.width + gap
    sheet = sheet.resize((W * scale, H * scale), Image.NEAREST)
    sheet.save(path)

order = ["trooper", "leader", "recon_drone", "attack_drone", "walker", "drop_pod", "spire", "carrier", "fighter",
         "us_humvee", "abrams_reference", "us_bradley", "us_mh6", "us_ah6", "us_blackhawk", "us_seahawk", "us_apache",
         "us_f16", "us_a10", "us_fa18c", "us_fa18e",
         "us_mrzr", "us_m777", "us_aav7", "us_stryker", "us_shorad", "us_m88", "us_himars", "us_mtvr", "us_hemtt", "us_patriot",
         "us_rhib", "us_osprey", "us_ch53", "us_ch47", "us_f35c", "us_f22", "us_f15e", "us_e2d", "us_mkvi", "us_lcac", "us_ac130",
         "civ_sedan", "civ_taxi", "civ_police", "civ_police_la", "civ_suv", "civ_pickup", "civ_ambulance", "civ_box_truck",
         "civ_fire_engine", "civ_ladder_truck", "civ_school_bus", "civ_city_bus", "civ_semi"]
lineup(order, os.path.join(DIR, "lineup_units.png"))
lineup(["civ_ferry", "us_destroyer", "us_cruiser", "us_lha", "warship", "us_carrier", "mothership"], os.path.join(DIR, "lineup_ships.png"), scale=1)
print("DONE")
