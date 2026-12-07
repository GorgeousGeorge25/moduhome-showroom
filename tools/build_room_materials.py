#!/usr/bin/env python3
"""Build the material textures for the photo room tool (room-tool/).

Only photos shot PERPENDICULAR to the surface (flat, straight-on, even focus) are used; angled or room shots
would look wrong when the tool lays them onto the floor/wall plane. The picks below were chosen by eye from
contact sheets of all 284 product photos (see VERSION_HISTORY.md, v0.3.0).

For every pick:
  - crop away the printed design code (bottom strip) from the logo-free copy in assets/clean/
  - flatten the photographer's lighting fall-off (divide by a very wide blur) so tiles don't show brightness steps
  - planks: find the dark seams between plank rows, crop the texture to whole rows and record each row's edges,
    so the tool can lay rows one by one with random staggering and real plank widths
  - write room-tool/materials/<id>.jpg, a small swatch, and room-tool/js/materials.js (metadata the tool reads)

Usage: python3 -I tools/build_room_materials.py      (needs ffmpeg; no other dependencies)
"""
import json, os, re, subprocess, sys, time
from datetime import datetime
from statistics import median

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "room-tool", "materials")
LOG = os.path.join(ROOT, "logs", f"room-materials-{datetime.now():%Y%m%d-%H%M%S}.log")

# (design id, photo index, kind). kind: plank = wood plank rows; tile = stone/marble tile or sheet with joints.
PICKS = [
    ("dn1011-42", 3, "plank"), ("dn2066-29b", 3, "plank"), ("dn5603-129by", 3, "plank"), ("dn5881-90-2", 3, "plank"),
    ("dn86412l-002", 2, "plank"), ("dn5603-53", 7, "plank"), ("dn5531-02", 1, "plank"), ("dn5881-32-1", 3, "plank"),
    ("dn3315-8", 3, "plank"), ("dn3052-3", 3, "plank"), ("dn94303-6k", 2, "plank"), ("dn9415-26", 2, "plank"),
    ("dn94304-8k", 1, "plank"), ("dn2033-7", 1, "plank"), ("dn1023-3", 3, "plank"), ("dn5881-32", 3, "plank"),
    ("dn5880-68by", 1, "plank"), ("dn5880-04", 1, "plank"), ("dn1060-3a", 3, "plank"), ("dn5880-29", 3, "plank"),
    ("dn8651l-006", 3, "plank"),
    ("dn5001-9", 1, "tile"), ("dn7020-2", 0, "tile"), ("dn8602-001", 1, "tile"), ("dn1021-4", 1, "tile"),
    ("dn8932-1", 0, "tile"), ("dn8604-001", 0, "tile"), ("dn3016-2", 0, "tile"), ("dn1038-1", 0, "tile"),
    ("dn1044-3", 0, "tile"),
    # wall panels (all flat studio scans)
    ("dn8604-002", 0, "tile"), ("dn8604-003", 0, "tile"), ("dn86240-007", 0, "tile"), ("dn86240-006", 0, "tile"),
    ("dn86247-007", 0, "tile"), ("dn86247-006", 0, "tile"), ("dn8604-006", 1, "tile"), ("dn8604-008", 1, "tile"),
    ("dn8604-007", 0, "tile"), ("dn8604-009", 0, "tile"), ("dn86246-006", 0, "tile"), ("dn86246-005", 0, "tile"),
    ("dn86246-004", 0, "tile"), ("dn86247-001", 0, "tile"), ("dn86247-002", 0, "tile"), ("dn86247-003", 0, "tile"),
    ("dn8604-010", 0, "tile"), ("dn8604-011", 0, "tile"), ("dn8604-012", 0, "tile"), ("dn86240-001", 0, "tile"),
    ("dn86240-002", 0, "tile"), ("dn86240-004", 0, "tile"), ("dn86240-003", 0, "tile"), ("dn86240-005", 0, "tile"),
    ("dn86246-002", 0, "tile"), ("dn86246-001", 0, "tile"),
]
# y positions (in the 800 px photo) of the seams between plank rows, marked by hand on contact sheets with
# candidate lines (automatic detection confused wood grain with seams). Planks not listed have seams too faint
# to mark: the tool tiles them mirrored, without row staggering.
SEAMS = {
    "dn5603-129by": [180, 382, 591], "dn5881-90-2": [147, 395, 609], "dn5603-53": [164, 498],
    "dn5531-02": [102, 360, 614], "dn5881-32-1": [200, 423, 652], "dn3315-8": [150, 372, 631],
    "dn3052-3": [74, 380, 627], "dn2066-29b": [63, 498], "dn2033-7": [140, 317, 467, 624],
    "dn5881-32": [219, 436, 664], "dn5880-04": [160, 460], "dn5880-29": [168, 462], "dn8651l-006": [16, 226, 455],
}
PLANK_W = 0.18      # m, common width of the SPC planks (1230 x 180 mm); used to give the texture real scale
FLOOR_TILE = 0.61   # m, stone-look SPC tiles (610 x 305 / 610 x 610)
WALL_SHEET = (1.22, 2.44)  # m, SPC wall panel sheet (w, h)
KEEP_H = 0.88       # keep the top 88 % of the photo: the design code is printed in the bottom strip


def log(msg):
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    line = f"{datetime.now():%H:%M:%S} {msg}"
    print(line, flush=True)
    with open(LOG, "a") as f:
        f.write(line + "\n")


def ff(args, data=False):
    r = subprocess.run(["ffmpeg", "-loglevel", "error", "-y"] + args, capture_output=True)
    if r.returncode:
        raise RuntimeError(r.stderr.decode(errors="replace").strip()[-400:])
    return r.stdout if data else None


def size_of(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-of", "csv=p=0", path], capture_output=True, text=True).stdout.strip()
    w, h = out.split(",")[:2]
    return int(w), int(h)


def gray(path, crop):
    w, h = crop[2], crop[3]
    raw = ff(["-i", path, "-vf", f"crop={w}:{h}:{crop[0]}:{crop[1]},format=gray", "-f", "rawvideo", "-"], data=True)
    return raw, w, h


def flatten(src, crop, dst, out_w):
    """Crop, divide out large-scale lighting, scale. Per-channel means keep the true colour."""
    x, y, w, h = crop
    # channel means first
    raw = ff(["-i", src, "-vf", f"crop={w}:{h}:{x}:{y},scale=64:64,format=gbrp", "-f", "rawvideo", "-"], data=True)
    n = 64 * 64
    means = [sum(raw[i * n:(i + 1) * n]) / n for i in range(3)]  # g, b, r planes
    sig = max(w, h) / 2.5
    expr = [f"clip(A*{m:.2f}/max(B,1),0,255)" for m in means]
    flt = (f"[0]crop={w}:{h}:{x}:{y},format=gbrp,split[a][b];[b]gblur=sigma={sig:.0f}[bl];"
           f"[a][bl]blend=c0_expr='{expr[0]}':c1_expr='{expr[1]}':c2_expr='{expr[2]}',"
           f"scale={out_w}:-2:flags=lanczos,format=yuvj444p")
    ff(["-i", src, "-filter_complex", flt, "-q:v", "2", dst])


def products():
    s = open(os.path.join(ROOT, "data", "products.js")).read()
    d = json.loads(s[s.index("{"):s.rstrip().rstrip(";").rindex("}") + 1])
    return {p["id"]: p for p in d["products"]}


def lv_names():
    s = open(os.path.join(ROOT, "js", "i18n.js")).read()
    return dict(re.findall(r'"name\.([^"]+)":\s*"([^"]+)"', s))


def main():
    t0 = time.time()
    log(f"start: {len(PICKS)} picks -> {os.path.relpath(OUT, ROOT)}")
    os.makedirs(os.path.join(OUT, "sw"), exist_ok=True)
    prods, lv = products(), lv_names()
    items, row_px_per_m, pending = [], [], []
    for pid, idx, kind in PICKS:
        p = prods.get(pid)
        if not p or idx >= len(p["imgs"]):
            log(f"SKIP {pid}#{idx}: not in data/products.js")
            continue
        src = os.path.join(ROOT, p["imgs"][idx]["f"])
        W, H = size_of(src)
        crop = (0, 0, W, int(H * KEEP_H) // 2 * 2)
        item = {"id": pid, "code": p["code"], "cat": "wall" if p["cat"] == "wall" else "floor", "kind": kind,
                "name": p["title"], "name_lv": lv.get(p["title"], p["title"]), "src": f"{pid}.jpg", "sw": f"sw/{pid}.jpg"}
        if kind == "plank":
            rows = [round(r * H / 800) for r in SEAMS.get(pid, [])]
            if rows:
                top, bot = rows[0], rows[-1]
                crop = (0, top, W, (bot - top) // 2 * 2)
                item["rows"] = [round((r - top) / (bot - top), 4) for r in rows]
                item["texH_m"] = round((len(rows) - 1) * PLANK_W, 4)
                row_px_per_m.append((bot - top) / ((len(rows) - 1) * PLANK_W))
                log(f"{pid}#{idx}: {len(rows) - 1} plank row(s), seams at {rows}")
            else:
                pending.append(item)
                log(f"{pid}#{idx}: no marked seams; mirrored tiling at the median plank scale")
        else:
            item["texH_m"] = FLOOR_TILE if item["cat"] == "floor" else WALL_SHEET[0]
            item["tile_m"] = [FLOOR_TILE, FLOOR_TILE] if item["cat"] == "floor" else list(WALL_SHEET)
            log(f"{pid}#{idx}: tile, {item['tile_m']} m")
        item["_crop"], item["_src"] = crop, src
        items.append(item)
    if row_px_per_m:
        med = median(row_px_per_m)
        for it in pending:
            it["texH_m"] = round(it["_crop"][3] / med, 4)
            it["rows"] = None
    for it in items:
        dst = os.path.join(OUT, it["src"])
        flatten(it["_src"], it["_crop"], dst, 1024 if it["_crop"][2] >= 1024 else it["_crop"][2])
        tw, th = size_of(dst)
        it["px"] = [tw, th]
        it["texW_m"] = round(it["texH_m"] * tw / th, 4)
        ff(["-i", dst, "-vf", "crop=min(iw\\,ih):min(iw\\,ih),scale=160:160", "-q:v", "4", os.path.join(OUT, it["sw"])])
        it.pop("_crop"); it.pop("_src")
    out_js = os.path.join(ROOT, "room-tool", "js", "materials.js")
    os.makedirs(os.path.dirname(out_js), exist_ok=True)
    with open(out_js, "w") as f:
        f.write("/* generated by tools/build_room_materials.py — do not edit by hand */\n")
        f.write("window.ROOM_MATERIALS = " + json.dumps({"built": datetime.now().isoformat(timespec="seconds"),
                                                       "items": items}, ensure_ascii=False) + ";\n")
    log(f"done: {len(items)} materials ({sum(1 for i in items if i['cat'] == 'floor')} floor, "
        f"{sum(1 for i in items if i['cat'] == 'wall')} wall) in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        log(f"ERROR: {e!r}")
        sys.exit(1)
