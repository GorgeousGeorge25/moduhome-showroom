#!/usr/bin/env python3
"""Build data/products.js (what the website reads) from data/products.json.
- one showroom item per DESIGN CODE printed on the photos (read on-device with tools/ocr_codes.swift);
  the source site repeats the same photos under many SEO page names, so photos are de-duplicated by content
- each design gets a showroom name from its measured colour (e.g. "Honey Oak"), named veneers keep their name
- assigns filter tags, picks hero / cover / visualiser texture images
- makes 600px thumbnails with macOS `sips` into assets/thumbs/
Usage: python3 -I tools/build_data.py [--images assets/clean]
  --images  folder to read photos from instead of assets/products (e.g. logo-free copies)
"""
import hashlib, json, os, re, subprocess, sys, time
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_ROOT = "assets/products"
IMG_ROOT = sys.argv[sys.argv.index("--images") + 1].rstrip("/") if "--images" in sys.argv else SRC_ROOT
THUMB_ROOT = "assets/thumbs"
LOG = os.path.join(ROOT, "logs", f"build-{datetime.now():%Y%m%d-%H%M%S}.log")

# hand-picked after reviewing the photos: (product id, image index). Empty -> automatic.
HERO_PICKS = [("dn7945", 0), ("dn1060-3a", 0), ("da7014", 2), ("dn7948", 0), ("dn8651l-006", 0), ("dn1011-42", 0)]
COVER_PICKS = {"floor": ("dn2001-544", 0), "wall": ("dn7949", 0), "acoustic": ("da7013", 1)}
# design id -> image index used on the visualiser surfaces (close-up texture shots, chosen from the contact sheets).
# Floors with 2+ photos use photo 2 (always a close-up); designs with only a room photo are left out of the visualiser.
TEXTURE_PICKS = {k: 0 for k in """dn5001-9 dn7020-2 dn8602-001 dn1021-4 dn8932-1 dn1038-1 dn1044-3 dn1021-2 dn8604-001 dn3016-2
  dn8604-002 dn8604-003 dn86240-007 dn86240-006 dn86247-007 dn86247-006 dn8604-008 dn8604-007 dn8604-009 dn86246-006
  dn86246-005 dn86246-004 dn86247-001 dn86247-002 dn86247-003 dn8604-010 dn8604-011 dn8604-012 dn86240-001 dn86240-002
  dn86240-004 dn86240-003 dn86240-005 dn86246-002 dn86246-001""".split()}
TEXTURE_PICKS.update({"dn9605-1": 2, "dn8604-006": 1, "da7001": 2, "da7013": 4, "da7014": 3, "da7012": 2})
NAME_OVERRIDES = {"da7014": "Walnut Slat", "dn7945": "Nero Marquina", "dn7948": "Calacatta Cream"}
EXCLUDE_IMAGES = {("dn5881-35", 1), ("dn86046-003", 1)}   # marketing graphic / installation diagram
CONTACT_BG = ""


def log(msg):
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    line = f"{datetime.now():%H:%M:%S} {msg}"
    print(line, flush=True)
    with open(LOG, "a") as f:
        f.write(line + "\n")


def tags_for(p):
    s = (p["id"] + " " + p["title"] + " " + p["description"]).lower()
    s = re.sub(r"stone[\s-]*(plastic|plasitc|polymer)", "spc", s)   # "Stone Plastic Composite" is the SPC material, not a stone look
    c, t = p["category"], []
    if c == "floor":
        if re.search(r"herringbone|chevron", s): t.append("herringbone")
        if re.search(r"veneer|engineered|hardwood|vspc|wspc|wood-rigid|rigid hybrid", s): t.append("veneer")
        if re.search(r"stone|tile|marble|square|grout|slate|concrete", s): t.append("stone")
        if not t:
            t.append("wood" if re.search(r"wood|oak|walnut|plank|timber", s) else "plank")
    elif c == "wall":
        if re.search(r"shower|bath", s): t.append("shower")
        if re.search(r"gloss|marble", s): t.append("marble")
        if re.search(r"engrav|continuous|pattern", s): t.append("pattern")
        if not t: t.append("panel")
    else:
        t.append("slat" if re.search(r"slat|wood", s) else "felt")
    return t


def nice_title(p):
    t = re.sub(r"\s+", " ", p["title"]).strip()
    t = re.sub(r"^(buy|china|cheap|best)\s+", "", t, flags=re.I)
    t = re.sub(r"\b(manufacturers?|suppliers?|factory|prices?|wholesale|china|for sale)\b", "", t, flags=re.I)
    t = re.sub(r"\s{2,}", " ", t).strip(" -,|")
    return t[:1].upper() + t[1:] if t else p["id"].replace("-", " ").title()


def family(p):
    """Readable product type key (translated on the site) + plank thickness in mm."""
    s = (p["id"] + " " + p["title"]).lower()
    mm = (re.search(r"(\d(?:\.\d)?)\s?mm", p["title"]) or [None, ""])[1]
    c = p["category"]
    if c == "acoustic":
        return "acoustic", ""
    if c == "wall":
        for k, rx in (("continuous", "continuous"), ("engraved", "engrav"), ("lightweight", "lightweight"),
                      ("gloss", "gloss"), ("shower", "shower")):
            if re.search(rx, s): return k, ""
        return "wallpanel", ""
    for k, rx in (("chevron", "chevron"), ("herringbone", "herringbone"), ("lspc", "lspc"), ("mini", "mini"),
                  ("bevel", "bevel"), ("square", "square"), ("unigrout", "unigrout"), ("unizip", "unizip"),
                  ("xpe", "xpe"), ("cork", "cork"), ("veneer", "veneer|vspc|wspc|engineered|hybrid|hardwood"),
                  ("stonetile", "stone|tile|marble|ceramic"), ("eir", "eir")):
        if re.search(rx, s): return k, mm
    return "plank", mm


def is_square(rel_img):
    out = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", os.path.join(ROOT, rel_img)],
                         capture_output=True, text=True).stdout
    w, h = (int(x) for x in re.findall(r"pixel(?:Width|Height): (\d+)", out)[:2])
    return 0.85 <= w / h <= 1.15


def is_table(rel_img):
    """Spec tables and layer diagrams are mostly pure white; real photos never pass 45%."""
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", os.path.join(ROOT, rel_img), "-vf", "scale=64:64,format=rgb24",
                          "-f", "rawvideo", "-"], capture_output=True).stdout
    px = [raw[i:i + 3] for i in range(0, len(raw) - 2, 3)]
    return sum(1 for r, g, b in px if min(r, g, b) >= 246) / max(1, len(px)) > 0.45


def texture(rel_img, key):
    """Centre crop of a close-up photo for the visualiser surfaces: avoids the printed code (bottom-right) and edges."""
    out = f"assets/textures/{key}.jpg"
    src, dst = os.path.join(ROOT, rel_img), os.path.join(ROOT, out)
    if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        r = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vf",
                            "crop=iw*0.62:ih*0.62:iw*0.12:ih*0.1,scale=640:640:flags=lanczos", "-q:v", "3", dst],
                           capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(r.stderr.strip()[-300:])
    return out


def thumb(rel_img):
    out = os.path.join(THUMB_ROOT, os.path.relpath(rel_img, IMG_ROOT))
    out = os.path.splitext(out)[0] + ".jpg"
    src, dst = os.path.join(ROOT, rel_img), os.path.join(ROOT, out)
    if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        r = subprocess.run(["sips", "-Z", "600", "-s", "format", "jpeg", "-s", "formatOptions", "72", src, "--out", dst],
                           capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(r.stderr.strip()[-300:])
    return out


OCR_FIX = {"DATOON": "DA7001", "DATOOM": "DA7001", "DA 13": "DA7013", "DN5517 11": "DN5517-11", "DN5517 14": "DN5517-11"}
FEATURE_WORDS = re.compile(r"^(cork|ixpe|weight reduction|no a/?b|waterproof.*)$", re.I)


def ocr(paths):
    """Read the printed design code of every photo with tools/ocr_codes.swift (Apple Vision, on-device)."""
    if not paths:
        return {}
    r = subprocess.run(["swift", os.path.join(ROOT, "tools", "ocr_codes.swift"), *paths], capture_output=True, text=True, cwd=ROOT)
    out = {}
    for line in r.stdout.splitlines():
        if "\t" in line:
            k, v = line.split("\t", 1)
            out[k] = v.strip()
    return out


def norm_code(t):
    t = t.replace("Đ", "D").replace("|", "").strip().rstrip(".")
    t = OCR_FIX.get(t, t)
    if not t or FEATURE_WORDS.match(t):
        return None
    if re.match(r"^D[A-Z]{1,3}\s?\d", t):                      # DN5603-53, DA7013, DJC86004-36 ...
        t = re.sub(r"\s*/\s*", " / ", t)
        return re.sub(r"^(D[A-Z]{1,3}\d+)\s+(\d+)$", r"\1-\2", t)
    if re.search(r"oak|walnut|teak|grey|white|smoked|gunstock|herringbone", t, re.I):   # named veneers
        t = re.sub(r"^e?gular\b|^Regular\b", "", t, flags=re.I)
        t = re.sub(r"\bAB\b", "", t).replace("-", " ")
        t = " ".join(w.capitalize() for w in t.split())
        # "Oak Smoked" -> "Smoked Oak"
        m = re.match(r"^Oak (.+)$", t)
        return f"{m.group(1)} Oak" if m else t
    return None


def mean_rgb(rel_img):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", os.path.join(ROOT, rel_img), "-vf",
                          "crop=iw*0.5:ih*0.5:iw*0.25:ih*0.25,scale=32:32,format=rgb24", "-f", "rawvideo", "-"],
                         capture_output=True).stdout
    n = len(raw) // 3
    return tuple(sum(raw[i::3]) / n / 255 for i in range(3))


def evocative(cat, tags, rgb):
    r, g, b = rgb
    L = 0.299 * r + 0.587 * g + 0.114 * b
    warm = r - b
    if cat == "acoustic":
        return "Black Slat" if L < 0.22 else "Walnut Slat" if L < 0.38 else "Smoked Oak Slat" if L < 0.58 else "Light Oak Slat"
    stone = cat == "wall" or "stone" in tags
    if stone:
        if L > 0.8:  return "Calacatta Cream" if warm > 0.06 else "Carrara White"
        if L > 0.62: return "Travertine" if warm > 0.07 else "Silver Grey"
        if L > 0.42: return "Taupe Stone" if warm > 0.07 else "Grigio Stone"
        if L > 0.22: return "Basalt"
        return "Nero Marquina"
    grey = warm < 0.06
    if L > 0.76: return "Frost Oak" if grey else "Nordic Oak"
    if L > 0.62: return "Ash Grey Oak" if grey else "Natural Oak" if warm < 0.16 else "Honey Oak"
    if L > 0.5:  return "Smoke Oak" if grey else "Sand Oak" if warm < 0.16 else "Amber Oak"
    if L > 0.36: return "Stone Grey Oak" if grey else "Chestnut" if warm > 0.22 else "Mocha Oak"
    if L > 0.24: return "Graphite Oak" if grey else "Walnut"
    return "Charcoal Oak" if grey else "Espresso"


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def main():
    t0 = time.time()
    raw = json.load(open(os.path.join(ROOT, "data", "products.json")))
    pages, seen_img, empty = [], set(), 0
    for p in raw["products"]:
        gal = [im for im in p["images"] if im["kind"] == "gallery"] or p["images"]
        if not gal or p["id"] == "index":
            empty += 1; continue
        imgs = []
        for im in gal:
            rel = im["file"].replace(SRC_ROOT, IMG_ROOT, 1)
            if not os.path.exists(os.path.join(ROOT, rel)):
                rel = im["file"]
            h = hashlib.md5(open(os.path.join(ROOT, im["file"]), "rb").read()).hexdigest()
            if h in seen_img:                        # same photo already used by another (SEO) page
                continue
            seen_img.add(h)
            if not is_square(rel) or is_table(rel):   # banners, spec tables, diagrams
                continue
            imgs.append(rel)
        if imgs:
            pages.append((p, imgs))
        else:
            empty += 1
    codes = ocr([i for _, imgs in pages for i in imgs])

    designs, order_keys = {}, []
    for p, imgs in pages:
        current, pending = None, []
        for rel in imgs:
            code = norm_code(codes.get(rel, ""))
            if code:
                key = slug(code)
                if key not in designs:
                    designs[key] = {"code": code, "page": p, "imgs": [], "pages": []}
                    order_keys.append(key)
                d = designs[key]
                if p["id"] not in d["pages"]:
                    d["pages"].append(p["id"])
                d["imgs"] += pending + [rel]; pending = []
                current = d
            elif current:
                current["imgs"].append(rel)
            else:
                pending.append(rel)
        if pending and current:
            current["imgs"] += pending

    products = []
    for key in order_keys:
        d = designs[key]; p = d["page"]
        imgs = [{"f": r, "t": thumb(r)} for n, r in enumerate(d["imgs"]) if (key, n) not in EXCLUDE_IMAGES]
        tags = tags_for(p)
        named = not re.match(r"^D[A-Z]", d["code"])
        ti = TEXTURE_PICKS.get(key, 1 if (p["category"] == "floor" and len(imgs) > 1) else None)
        tex = imgs[min(ti, len(imgs) - 1)] if ti is not None else None
        rgb = mean_rgb((tex or imgs[0])["f"])
        name = NAME_OVERRIDES.get(key) or (d["code"] if named else evocative(p["category"], tags, rgb))
        products.append({
            "id": key, "code": "" if named else d["code"], "cat": p["category"], "title": name,
            "fam": family(p)[0], "mm": family(p)[1], "desc": p["description"], "url": p["source_url"], "tags": tags,
            "imgs": imgs, "colors": [], "specs": [s for s in p.get("specs", []) if s[0].lower() not in ("color", "colour")],
            "tex": {"img": texture(tex["f"], key), "thumb": tex["t"]} if tex else None,
            "rgb": "#%02x%02x%02x" % tuple(int(c * 255) for c in rgb)})
    by = {p["id"]: p for p in products}
    order = {"floor": 0, "wall": 1, "acoustic": 2}
    products.sort(key=lambda p: order[p["cat"]])

    if HERO_PICKS:
        hero = [{"img": by[i]["imgs"][k]["f"], "title": f'{by[i]["title"]} · {by[i]["code"]}'.strip(" ·")} for i, k in HERO_PICKS if i in by]
    else:
        hero = []
        for c, n in (("floor", 3), ("wall", 1), ("acoustic", 1)):
            hero += [{"img": p["imgs"][0]["f"], "title": p["title"]} for p in products if p["cat"] == c][:n]
    covers = {}
    for c in order:
        if c in COVER_PICKS and COVER_PICKS[c][0] in by:
            i, k = COVER_PICKS[c]; covers[c] = by[i]["imgs"][k]["f"]
        else:
            first = next((p for p in products if p["cat"] == c), None)
            covers[c] = first["imgs"][0]["f"] if first else ""

    data = {"built": datetime.now().isoformat(timespec="seconds"), "products": products, "hero": hero, "covers": covers,
            "contactBg": CONTACT_BG}
    with open(os.path.join(ROOT, "data", "products.js"), "w") as f:
        f.write("/* generated by tools/build_data.py — do not edit by hand */\nwindow.MODU_DATA = ")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    counts = {c: sum(1 for p in products if p["cat"] == c) for c in order}
    nocode = sum(1 for p, imgs in pages for i in imgs if not norm_code(codes.get(i, "")))
    log(f"built {len(products)} designs {counts} from {len(pages)} pages; {sum(len(p['imgs']) for p in products)} photos "
        f"({nocode} without a printed code, attached to their page's design); {empty} pages empty; images from {IMG_ROOT}; {time.time()-t0:.0f}s")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        log(f"FATAL {e!r}")
        raise
