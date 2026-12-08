#!/usr/bin/env python3
"""Crawl decnofloorings.com company pages (about, quality control, certificates, service,
innovation, news) for factory / production / quality photos and the homepage factory film.

Usage:  python3 -I tools/fetch_factory.py        (run from the project folder)
Output: assets/factory-raw/<page>__<file>  +  data/factory_raw.json (source page per image)
        logs/factory-fetch-*.log
For every image the site serves from /data/watermark/..., the same file under /data/upload/...
is tried first: that is the original upload (no DECNO watermark, usually larger).
Polite: one request at a time with a short pause. Re-running skips files already present.
"""
import json, os, re, time, urllib.request
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://www.decnofloorings.com"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36"
PAUSE = 0.4
OUT = os.path.join(ROOT, "assets", "factory-raw")
PAGES = ["", "about-us/", "about-us/company-history/", "about-us/decno-value/", "about-us/panorama/",
         "certificate/", "company-certification/", "qualification-certification/", "quality-control/",
         "testing-reports/", "service/", "innovations/", "innovations/2026-innovative-spc-flooring.html",
         "innovations/spc-wall-panels.html", "innovations/unizip-spc-flooring.html"]
NEWS = ["news-events/", "industry-news/"]          # listing + pagination + every article
# images present on every page (header, footer, menu banners) — not content
CHROME = {"20191029/5db7f660bc237", "20191029/5db7f6770e4f0", "20210825/6125f481360c9",
          "20260922/6ab1f4e09b893", "20260922/6ab1f54e82600"}
VIDEO = "/test2.mp4"

os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.join(ROOT, "logs"), exist_ok=True)
LOG = os.path.join(ROOT, "logs", f"factory-fetch-{datetime.now():%Y%m%d-%H%M%S}.log")
T0 = time.time()
stats = {"pages": 0, "new": 0, "skipped": 0, "original": 0, "watermarked": 0, "errors": 0}


def log(msg):
    line = f"{datetime.now():%H:%M:%S} {msg}"
    print(line, flush=True)
    with open(LOG, "a") as f:
        f.write(line + "\n")


def get(url, binary=False):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    time.sleep(PAUSE)
    if not binary:
        stats["pages"] += 1
    return data if binary else data.decode("utf-8", "replace")


def page_name(path):
    return re.sub(r"[^a-z0-9]+", "-", path.lower().replace(".html", "")).strip("-") or "home"


def collect_pages():
    pages = [BASE + "/" + p for p in PAGES]
    for listing in NEWS:
        queue, seen = [f"{BASE}/{listing}"], set()
        while queue:
            url = queue.pop(0)
            if url in seen:
                continue
            seen.add(url)
            try:
                html = get(url)
            except Exception as e:
                stats["errors"] += 1
                log(f"ERROR listing {url}: {e!r}")
                continue
            for slug in re.findall(rf'href="(?:{re.escape(BASE)})?/{re.escape(listing)}([A-Za-z0-9_\-.]+\.html)"', html):
                full = f"{BASE}/{listing}{slug}"
                if slug.startswith("index_"):
                    queue.append(full)
                elif full not in pages:
                    pages.append(full)
    return pages


def main():
    log("start")
    manifest_path = os.path.join(ROOT, "data", "factory_raw.json")
    manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) else {}
    done = {v["key"] for v in manifest.values()}
    for url in collect_pages():
        try:
            html = get(url)
        except Exception as e:
            stats["errors"] += 1
            log(f"ERROR page {url}: {e!r}")
            continue
        name = page_name(url[len(BASE) + 1:])
        title = (re.search(r"<title>(.*?)</title>", html, re.S) or [None, ""])[1].strip()
        found = re.findall(r'(?:src|data-original|href)="(?:https?://www\.decnofloorings\.com)?/data/(watermark|upload)/(\d{8}/[0-9a-f]+)\.(jpe?g|png|webp)"', html, re.I)
        for kind, key, ext in found:
            if key in CHROME or key in done:
                continue
            done.add(key)
            fname = f"{name}__{key.replace('/', '-')}.{ext.lower()}"
            dest = os.path.join(OUT, fname)
            if os.path.exists(dest):
                stats["skipped"] += 1
                continue
            data, src = None, None
            for variant in ("upload", "watermark") if kind == "watermark" else ("upload",):
                try:
                    data = get(f"{BASE}/data/{variant}/{key}.{ext}", binary=True)
                    src = variant
                    break
                except Exception as e:
                    log(f"  {variant} missing for {key}: {e!r}")
            if not data:
                stats["errors"] += 1
                continue
            with open(dest, "wb") as f:
                f.write(data)
            stats["new"] += 1
            stats["original" if src == "upload" else "watermarked"] += 1
            manifest[fname] = {"key": key, "page": url, "title": title, "variant": src, "bytes": len(data)}
            log(f"  saved {fname} ({len(data)//1024} KB, {src}) from {url}")
    vdest = os.path.join(OUT, "home__factory-film.mp4")
    if not os.path.exists(vdest):
        try:
            data = get(BASE + VIDEO, binary=True)
            open(vdest, "wb").write(data)
            manifest["home__factory-film.mp4"] = {"key": "video", "page": BASE + "/", "variant": "upload", "bytes": len(data)}
            log(f"  saved factory film ({len(data)//1048576} MB)")
        except Exception as e:
            stats["errors"] += 1
            log(f"ERROR video: {e!r}")
    json.dump(manifest, open(manifest_path, "w"), indent=1)
    log(f"done in {time.time()-T0:.0f}s: {stats}")


if __name__ == "__main__":
    main()
