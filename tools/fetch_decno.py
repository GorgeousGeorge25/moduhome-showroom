#!/usr/bin/env python3
"""Fetch SPC flooring, SPC wall panel and acoustic panel product data + images
from decnofloorings.com into this project.

Usage:  python3 -I tools/fetch_decno.py            (run from the project folder)
Output: assets/products/<category>/<slug>/NN.jpg, data/products.json, logs/fetch-*.log
Polite: one request at a time with a short pause. Re-running skips files already present.
"""
import html, json, os, re, sys, time, urllib.request
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://www.decnofloorings.com"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36"
PAUSE = 0.4

# listing pages to scan (pagination index_N is followed automatically)
LISTINGS = ["spc-wall-panel", "wall-panels", "acoustic-panels", "spc", "new-spc-flooring",
            "spc-tile", "hardwood-spc", "eir-spc-flooring", "spc-floor", "4mm-spc-flooring",
            "4.5mm-spc-flooring", "5mm-spc-flooring", "6mm-spc-flooring", "wood-veneer-spc"]
# product folder on the site -> our showroom category
CATEGORY = {"spc-wall-panel": "wall", "acoustic-panels": "acoustic"}
FLOOR_DIRS = {"spc", "new-spc-flooring", "spc-tile", "hardwood-spc", "eir-spc-flooring",
              "spc-floor", "4mm-spc-flooring", "4.5mm-spc-flooring", "5mm-spc-flooring",
              "6mm-spc-flooring", "wood-veneer-spc", "spc-flooring-with-xpe"}

os.makedirs(os.path.join(ROOT, "logs"), exist_ok=True)
LOG = os.path.join(ROOT, "logs", f"fetch-{datetime.now():%Y%m%d-%H%M%S}.log")
T0 = time.time()
DOWNLOAD_COLORS = "--colors" in sys.argv   # colour swatches are only recorded unless this flag is given
DONE = {}                                  # source URL -> saved file (site repeats the same photos on SEO pages)
stats = {"pages": 0, "images_new": 0, "images_skipped": 0, "errors": 0}


def log(msg):
    line = f"{datetime.now():%H:%M:%S} {msg}"
    print(line, flush=True)
    with open(LOG, "a") as f:
        f.write(line + "\n")


def get(url, binary=False):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=40) as r:
        data = r.read()
    time.sleep(PAUSE)
    stats["pages"] += not binary
    return data if binary else data.decode("utf-8", "replace")


def category_of(folder):
    if folder in CATEGORY:
        return CATEGORY[folder]
    return "floor" if folder in FLOOR_DIRS else None


def scan_listings():
    products, seen_pages = {}, set()
    queue = [f"{BASE}/{c}/" for c in LISTINGS]
    while queue:
        url = queue.pop(0)
        if url in seen_pages:
            continue
        seen_pages.add(url)
        try:
            page = get(url)
        except Exception as e:
            stats["errors"] += 1
            log(f"ERROR listing {url}: {e!r}")
            continue
        for folder, slug in re.findall(r'href="(?:https://www\.decnofloorings\.com)?/([A-Za-z0-9.\-]+)/([A-Za-z0-9_\-]+)\.html"', page):
            if slug.startswith("index_"):
                if folder in LISTINGS:
                    queue.append(f"{BASE}/{folder}/{slug}.html")
                continue
            cat = category_of(folder)
            if cat:
                products.setdefault(f"{BASE}/{folder}/{slug}.html", (cat, folder, slug))
    log(f"listing pages scanned: {len(seen_pages)}, product pages found: {len(products)}")
    return products


def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def parse_product(page):
    title = clean((re.search(r'<h1 class="pro-title">(.*?)</h1>', page, re.S) or [None, ""])[1])
    desc = clean((re.search(r'name="description" content="([^"]*)"', page) or [None, ""])[1])
    gallery = re.findall(r"largeimage:\s*'([^']+)'", page)
    # images inside the product description body (scenes, structure, specs)
    body = re.findall(r'src="(https://www\.decnofloorings\.com/data/upload/ueditor/[^"]+\.(?:jpe?g|png))"', page)
    alts = dict(re.findall(r'<img src="([^"]+)" alt="([^"]*)"', page))
    seen, imgs = set(), []
    for kind, lst in (("gallery", gallery), ("detail", body)):
        for u in lst:
            if u not in seen:
                seen.add(u)
                imgs.append({"src": u, "kind": kind, "alt": clean(alts.get(u, ""))})
    # colour range: <li class="list-item"> <a href="IMG"> ... <p class="item-title">CODE</p>
    colors, seenc = [], set()
    for href, code in re.findall(r'<div class="item-pic">\s*<a href="([^"]+\.(?:jpe?g|png))".*?<p class="item-title">([^<]+)</p>', page, re.S):
        code = clean(code)
        if href not in seen and href not in seenc and re.match(r"^[A-Z]{1,4}[- ]?\d", code):
            seenc.add(href)
            colors.append({"src": href, "code": code})
    # first specification table: two-column rows
    specs = []
    tbl = re.search(r"<table.*?</table>", page, re.S)
    if tbl:
        for row in re.findall(r"<tr>(.*?)</tr>", tbl.group(0), re.S):
            cells = [clean(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
            if len(cells) == 2 and cells[0] and cells[1] and len(cells[0]) < 40:
                specs.append(cells)
    return title, desc, imgs, colors, specs


def main():
    log(f"start; project={ROOT}")
    products = scan_listings()
    out = []
    for i, (url, (cat, folder, slug)) in enumerate(sorted(products.items()), 1):
        try:
            title, desc, imgs, colors, specs = parse_product(get(url))
        except Exception as e:
            stats["errors"] += 1
            log(f"ERROR product {url}: {e!r}")
            continue
        d = os.path.join("assets", "products", cat, slug.lower())
        os.makedirs(os.path.join(ROOT, d), exist_ok=True)
        saved = []
        for n, im in enumerate(imgs, 1):
            ext = os.path.splitext(im["src"])[1].lower().replace("jpeg", "jpg")
            rel = f"{d}/{n:02d}{ext}"
            path = os.path.join(ROOT, rel)
            if im["src"] in DONE:
                rel = DONE[im["src"]]; stats["images_skipped"] += 1
            elif os.path.exists(path) and os.path.getsize(path) > 0:
                stats["images_skipped"] += 1
            else:
                try:
                    data = get(im["src"], binary=True)
                    if len(data) < 2000:
                        raise ValueError(f"too small ({len(data)} bytes)")
                    with open(path, "wb") as f:
                        f.write(data)
                    stats["images_new"] += 1
                except Exception as e:
                    stats["errors"] += 1
                    log(f"ERROR image {im['src']}: {e!r}")
                    continue
            DONE.setdefault(im["src"], rel)
            saved.append({"file": rel, "kind": im["kind"], "alt": im["alt"], "source": im["src"]})
        csaved = []
        for c in colors:
            ext = os.path.splitext(c["src"])[1].lower().replace("jpeg", "jpg")
            safe = re.sub(r"[^A-Za-z0-9_-]+", "_", c["code"])
            rel = f"{d}/colors/{safe}{ext}"
            path = os.path.join(ROOT, rel)
            if c["src"] in DONE:
                rel = DONE[c["src"]]; stats["images_skipped"] += 1
            elif not DOWNLOAD_COLORS:
                rel = None
            elif os.path.exists(path) and os.path.getsize(path) > 0:
                stats["images_skipped"] += 1
            else:
                try:
                    os.makedirs(os.path.dirname(path), exist_ok=True)
                    data = get(c["src"], binary=True)
                    if len(data) < 2000:
                        raise ValueError(f"too small ({len(data)} bytes)")
                    with open(path, "wb") as f:
                        f.write(data)
                    stats["images_new"] += 1
                except Exception as e:
                    stats["errors"] += 1
                    log(f"ERROR colour {c['src']}: {e!r}")
                    continue
            if rel:
                DONE.setdefault(c["src"], rel)
            csaved.append({"file": rel, "code": c["code"], "source": c["src"]})
        out.append({"id": slug.lower(), "category": cat, "title": title or slug,
                    "description": desc, "source_url": url, "images": saved,
                    "colors": csaved, "specs": specs})
        log(f"[{i}/{len(products)}] {cat:8} {slug}: {len(saved)} images, {len(csaved)} colours, {len(specs)} specs")
    os.makedirs(os.path.join(ROOT, "data"), exist_ok=True)
    with open(os.path.join(ROOT, "data", "products.json"), "w") as f:
        json.dump({"fetched": datetime.now().isoformat(timespec="seconds"), "source": BASE,
                   "products": out}, f, indent=1, ensure_ascii=False)
    log(f"done in {time.time()-T0:.0f}s; products={len(out)} {stats}")
    return 1 if stats["errors"] and not out else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        log(f"FATAL {e!r}")
        raise
