#!/usr/bin/env python3
"""Build the factory / quality media used by the new home page (index.html) from the raw
downloads in assets/factory-raw/ (made by tools/fetch_factory.py).

Usage:  python3 -I tools/build_factory.py          (run from the project folder; needs ffmpeg + macOS qlmanage)
Output: assets/factory/full/*.jpg   full-resolution photos, logos cropped away (lightbox)
        assets/factory/web/*.jpg    1600 px copies for the page
        assets/factory/film/        factory film (only the caption-free, logo-free shots), 1080p + 720p + poster
        assets/factory/certs/       certificate first pages (PNG→JPG) + the original PDFs
        logs/factory-build-*.log
Logos: DECNO marks are removed by CROPPING only (same rule as the product photos); photos where a
logo can't be cropped away (shirts, signs in the middle) are simply not used.
Certificates are third-party documents and are never altered.
"""
import os, shutil, subprocess, time
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "assets", "factory-raw")
OUT = os.path.join(ROOT, "assets", "factory")
FILM = os.path.join(RAW, "home__factory-film.mp4")

# name: (raw file, crop as fractions (left, top, right, bottom) or None)
PHOTOS = {
    "line-overview":   ("about-us-company-history__20250519-682aae3be7e39.jpg", (0, .14, 1, 1)),   # logo top-left
    "profiling":       ("about-us-company-history__20250519-682aaed2c420f.jpg", (0, .15, 1, 1)),   # logo top-left
    "plank-close":     ("about-us-company-history__20250519-682aaee5c41c3.jpg", (0, .17, 1, 1)),   # logo top-left
    "conveyor":        ("about-us__20250523-6830471f6f584.jpg", None),
    "lab":             ("about-us__20250522-682ec7e3d7576.jpg", None),
    "samples-meeting": ("about-us-decno-value__20250522-682ea5cac8b98.jpg", None),
    "fair-visitors":   ("about-us__20250522-682e989cce62f.jpg", None),
    "fair-wallpanel":  ("about-us__20250522-682e989d5a9b1.jpg", None),
    "hall-crane":      ("about-us-decno-value__20250617-6851089265541.png", None),
    "boards-stock":    ("about-us__20250523-683047dd6a292.png", (0, 0, .86, .95)),               # wall logo top-right, caption strip at the bottom
    "qc-tensile":      ("quality-control__20220408-624fdba46e00f.jpg", None),
    "qc-loading":      ("quality-control__20220408-624fde598f1d0.jpg", None),
    "qc-measure":      ("quality-control__20220408-624fde976d83b.jpg", None),
    "qc-gauge":        ("quality-control__20220408-624fdeae63fba.jpg", None),
    "qc-inspect":      ("quality-control__20220408-624fdec7a9e17.jpg", None),
}
# stills taken from the film (seconds) — only caption-free, logo-free shots
STILLS = {"film-robot": 21.0, "film-planks": 37.6, "film-warehouse": 46.5}
# (film-crew @27.2 s and film-lab @50.4 s were dropped: DECNO on a work jacket / lab coats)
# caption-free, logo-free stretches of the 59 s film (start, end in seconds), checked frame by frame
SEGMENTS = [(18.3, 22.9), (25.4, 26.9), (28.0, 38.3), (40.2, 48.0), (50.4, 52.95)]  # 26.9–28.0 cut: DECNO on a work jacket; 49.8–50.4 cut: logo on lab coats
# certificate: (raw pdf, output name) — the PDF names on the source site don't match their content
CERTS = [("certs/company-a.pdf", "iso-9001"), ("certs/company-b.pdf", "iso-14001"),
         ("certs/floorscore-vinyl.pdf", "ce-cpr-en14041"), ("certs/sgs-report.pdf", "sgs-spc-2024"),
         ("certs/ce-laminate.pdf", "sgs-phthalates-2020"), ("certs/iso9001.pdf", "floorscore-spc"),
         ("certs/iso14001.pdf", "floorscore-laminate")]

os.makedirs(os.path.join(ROOT, "logs"), exist_ok=True)
LOG = os.path.join(ROOT, "logs", f"factory-build-{datetime.now():%Y%m%d-%H%M%S}.log")
T0 = time.time()
errors = 0


def log(msg):
    line = f"{datetime.now():%H:%M:%S} {msg}"
    print(line, flush=True)
    with open(LOG, "a") as f:
        f.write(line + "\n")


def run(cmd):
    global errors
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        errors += 1
        log(f"ERROR {' '.join(cmd[:4])}…: {r.stderr.strip()[-600:]}")
    return r.returncode == 0


def ff(*args):
    return run(["ffmpeg", "-loglevel", "error", "-y", *args])


def main():
    for d in ("full", "web", "film", "certs"):
        os.makedirs(os.path.join(OUT, d), exist_ok=True)
    log("photos")
    for name, (src, crop) in PHOTOS.items():
        vf = []
        if crop:
            l, t, r, b = crop
            vf.append(f"crop=trunc(iw*{r-l}/2)*2:trunc(ih*{b-t}/2)*2:trunc(iw*{l}):trunc(ih*{t})")
        full = os.path.join(OUT, "full", name + ".jpg")
        web = os.path.join(OUT, "web", name + ".jpg")
        ff("-i", os.path.join(RAW, src), "-vf", ",".join(vf + ["format=yuvj444p"]) , "-q:v", "2", full)
        ff("-i", full, "-vf", "scale='min(1600,iw)':-2", "-q:v", "4", web)
        log(f"  {name} <- {src}")
    log("film stills")
    for name, t in STILLS.items():
        full = os.path.join(OUT, "full", name + ".jpg")
        ff("-ss", str(t), "-i", FILM, "-frames:v", "1", "-q:v", "2", full)
        ff("-i", full, "-vf", "scale='min(1600,iw)':-2", "-q:v", "4", os.path.join(OUT, "web", name + ".jpg"))
        log(f"  {name} @ {t}s")
    log("film")
    parts = "".join(f"[0:v]trim={a}:{b},setpts=PTS-STARTPTS[v{i}];" for i, (a, b) in enumerate(SEGMENTS))
    concat = "".join(f"[v{i}]" for i in range(len(SEGMENTS))) + f"concat=n={len(SEGMENTS)}:v=1:a=0[v]"
    for suffix, h, crf in (("", 810, 23), ("-720", 540, 25)):
        ff("-i", FILM, "-filter_complex", parts + concat + f";[v]scale=-2:{h}[o]", "-map", "[o]", "-an",
           "-c:v", "libx264", "-preset", "slow", "-crf", str(crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart",
           os.path.join(OUT, "film", f"factory{suffix}.mp4"))
    ff("-ss", str(SEGMENTS[0][0] + 0.4), "-i", FILM, "-frames:v", "1", "-q:v", "3", os.path.join(OUT, "film", "factory-poster.jpg"))
    log(f"  film: {sum(b - a for a, b in SEGMENTS):.1f} s from {len(SEGMENTS)} segments")
    log("certificates")
    tmp = os.path.join(OUT, "certs", "_render")
    os.makedirs(tmp, exist_ok=True)
    for src, name in CERTS:
        pdf = os.path.join(OUT, "certs", name + ".pdf")
        shutil.copyfile(os.path.join(RAW, src), pdf)
        run(["qlmanage", "-t", "-s", "2400", "-o", tmp, pdf])
        png = os.path.join(tmp, name + ".pdf.png")
        ff("-i", png, "-q:v", "3", os.path.join(OUT, "certs", name + ".jpg"))
        ff("-i", png, "-vf", "scale=600:-2", "-q:v", "4", os.path.join(OUT, "certs", name + "-thumb.jpg"))
        log(f"  {name} <- {src}")
    shutil.rmtree(tmp, ignore_errors=True)
    log(f"done in {time.time()-T0:.0f}s, errors: {errors}")


if __name__ == "__main__":
    main()
