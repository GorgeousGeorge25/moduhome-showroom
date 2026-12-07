#!/usr/bin/env python3
"""Remove the manufacturer logo from the top-left corner of product photos (800x800).
Uses only ffmpeg (already on this Mac). Two methods:
  delogo : ffmpeg's delogo filter (interpolates from the box border)
  clone  : copies the patch right below the logo over it with feathered edges
Usage:
  python3 -I tools/remove_logo.py sample <out_dir> <img> [<img> ...]   -> before / A / B comparison sheets
  python3 -I tools/remove_logo.py apply  <method> <src_root> <dst_root> -> processes every image, keeps folders
Only runs on images where the orange logo square is detected; others are copied unchanged.
Use only with the rights holder's approval to alter the photos.
"""
import os, shutil, subprocess, sys, time
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG = os.path.join(ROOT, "logs", f"remove-logo-{datetime.now():%Y%m%d-%H%M%S}.log")
# logo box on an 800x800 image (scaled for other sizes)
BOX = dict(x=24, y=32, w=262, h=82)
FEATHER = 14
CROP_KEEP = 0.855   # share of the side kept by the crop method (logo band is <14% of the side)


def is_square(w, h):
    return 0.85 <= w / h <= 1.15


def log(msg):
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    line = f"{datetime.now():%H:%M:%S} {msg}"
    print(line, flush=True)
    with open(LOG, "a") as f:
        f.write(line + "\n")


def run(args):
    r = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *args], capture_output=True)
    if r.returncode:
        raise RuntimeError(r.stderr.decode()[-400:])
    return r.stdout


def size(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-of", "csv=p=0", path], capture_output=True, text=True).stdout.strip()
    w, h = out.split(",")[:2]
    return int(w), int(h)


def scaled_box(w):
    k = w / 800
    return {key: int(round(v * k)) for key, v in BOX.items()}


def _pixels(path, x, y, cw, ch):
    raw = run(["-i", path, "-vf", f"crop={cw}:{ch}:{x}:{y},format=rgb24", "-f", "rawvideo", "-"])
    return [raw[i:i + 3] for i in range(0, len(raw) - 2, 3)]


def has_logo(path):
    """Two logo styles, both in the top-left corner:
    1) orange square + white DECNO text (floors, wall panels)
    2) white label with black DECNO text (acoustic panels)"""
    w, h = size(path)
    k = w / 800
    px = _pixels(path, int(36 * k), int(44 * k), max(4, int(18 * k)), max(4, int(18 * k)))
    if sum(1 for r, g, b in px if r > 190 and 70 < g < 170 and b < 90) / max(1, len(px)) > 0.5:
        return True
    # label: strip just inside the left/top edge of the white box should be near-white,
    # and the text band inside it should have a solid share of dark pixels
    edge = _pixels(path, int(12 * k), int(16 * k), int(220 * k), max(2, int(4 * k)))
    text = _pixels(path, int(30 * k), int(28 * k), int(200 * k), int(36 * k))
    white = sum(1 for r, g, b in edge if min(r, g, b) > 225) / max(1, len(edge))
    dark = sum(1 for r, g, b in text if max(r, g, b) < 80) / max(1, len(text))
    return white > 0.85 and dark > 0.12


def remove(src, dst, method):
    w, h = size(src)
    b = scaled_box(w)
    q = ["-q:v", "2"] if dst.lower().endswith((".jpg", ".jpeg")) else []
    if method == "delogo":
        run(["-i", src, "-vf", f"delogo=x={b['x']}:y={b['y']}:w={b['w']}:h={b['h']}", *q, dst])
    elif method == "clone":
        f = FEATHER
        # patch from directly below the logo, with alpha that fades out at the edges
        alpha = (f"255*min(1\\,min(min(X\\,W-1-X)\\,min(Y\\,H-1-Y))/{f})")
        fc = (f"[0:v]split[base][p];"
              f"[p]crop={b['w'] + 2*f}:{b['h'] + 2*f}:{b['x'] - f}:{b['y'] + b['h']},vflip,format=rgba,"
              f"geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='{alpha}'[patch];"
              f"[base][patch]overlay={b['x'] - f}:{b['y'] - f}:format=auto,format=yuvj444p")
        run(["-i", src, "-filter_complex", fc, *q, dst])
    elif method == "crop":
        # square crop that starts below/right of the logo box, scaled back to the original size
        # every product photo is square with the logo in the top-left; keep the bottom-right 85.5%
        side = min(w, h)
        c = int(side * CROP_KEEP)
        run(["-i", src, "-vf", f"crop={c}:{c}:{w - c}:{h - c},scale={side}:{side}:flags=lanczos", *q, dst])
    else:
        raise ValueError(method)


def sample(out_dir, imgs):
    os.makedirs(out_dir, exist_ok=True)
    for i, src in enumerate(imgs, 1):
        tag = f"{i:02d}"
        a, bb, cc = (os.path.join(out_dir, f"{tag}-{m}.jpg") for m in "ABC")
        remove(src, a, "delogo"); remove(src, bb, "clone"); remove(src, cc, "crop")
        # side by side: original | A delogo | B clone   (+ a 2x zoom strip of the corner)
        # 2x2 sheet: original | A delogo / B clone | C crop, each labelled
        lab = lambda i, t: (f"[{i}:v]scale=800:800,drawbox=x=0:y=740:w=800:h=60:color=black@0.6:t=fill,"
                            f"drawtext=text='{t}':x=20:y=755:fontsize=30:fontcolor=white[v{i}];")
        fc = (lab(0, "Original") + lab(1, "A - delogo") + lab(2, "B - clone patch") + lab(3, "C - crop")
              + "[v0][v1]hstack[t];[v2][v3]hstack[b];[t][b]vstack")
        run(["-i", src, "-i", a, "-i", bb, "-i", cc, "-filter_complex", fc, "-q:v", "3", os.path.join(out_dir, f"compare-{tag}.jpg")])
        for x in (a, bb, cc):
            os.remove(x)
        log(f"sample {tag}: {os.path.relpath(src, ROOT)}")


def apply(method, src_root, dst_root):
    t0, n, done, skipped, errors = time.time(), 0, 0, 0, 0
    for d, _, files in os.walk(src_root):
        for fn in sorted(files):
            if not fn.lower().endswith((".jpg", ".jpeg", ".png")):
                continue
            n += 1
            src = os.path.join(d, fn)
            dst = os.path.join(dst_root, os.path.relpath(src, src_root))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            try:
                w, h = size(src)
                if method == "crop" and is_square(w, h):
                    remove(src, dst, method); done += 1
                elif method != "crop" and w >= 400 and has_logo(src):
                    remove(src, dst, method); done += 1
                else:
                    shutil.copy2(src, dst); skipped += 1
            except Exception as e:
                errors += 1
                log(f"ERROR {src}: {e}")
                shutil.copy2(src, dst)
    log(f"apply {method}: {n} images, {done} cleaned, {skipped} copied unchanged (non-square or no logo), {errors} errors, {time.time()-t0:.0f}s")


if __name__ == "__main__":
    if len(sys.argv) >= 4 and sys.argv[1] == "sample":
        sample(sys.argv[2], sys.argv[3:])
    elif len(sys.argv) == 5 and sys.argv[1] == "apply":
        apply(sys.argv[2], sys.argv[3], sys.argv[4])
    else:
        print(__doc__); sys.exit(2)
