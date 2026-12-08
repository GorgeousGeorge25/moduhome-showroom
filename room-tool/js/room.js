/* ModuHome room tool — app logic.
   Flow: photo → on-device segmentation embedding (sam-worker.js) → the floor is found automatically from a point near
   the bottom of the photo; the visitor taps to add / remove areas or to pick walls → masks are refined along the
   photo's edges (guided filter) → wall planes are fitted from the line where each wall meets the floor →
   render.js draws the chosen materials in true perspective with the photo's own lighting. */
"use strict";
(function () {
const $ = (s) => document.querySelector(s);
const MAX_SIDE = 1600;               // working resolution (long side)
const CAM_H = 1.45;                  // assumed camera height above the floor, metres
const PLANK_LEN = 1.22;              // m
const DEMOS = [
  "../assets/clean/floor/spc-deco-floor/01.jpg", "../assets/clean/floor/spc-eir-flooring/01.jpg",
  "../assets/clean/floor/spc-vinyl-plank/01.jpg", "../assets/clean/floor/spc-floors/01.jpg",
];
const MATS = (window.ROOM_MATERIALS || { items: [] }).items;
const DEG = Math.PI / 180;
const DEBUG = /[?&]debug\b/.test(location.search);   // ?debug: draw the old floor's detected lines

/* ---------- i18n ---------- */
const T = {
  en: {
    title: "Try it in your room", "start.eyebrow": "Your room · our surfaces",
    "start.h": "See the floor <em>before</em> you lay it.",
    "start.lead": "Take a photo of your room, tap the floor or a wall, and pick a surface. Your photo never leaves this device.",
    "start.upload": "Upload or take a photo", "start.tip": "Tip: stand in a corner, hold the phone level at chest height, show plenty of floor.",
    "start.demo": "…or try one of our rooms", "s.floor": "Floor", "s.wall": "Walls", "area.label": "Area",
    "area.add": "＋ Add", "area.remove": "− Remove", "area.undo": "Undo", "area.clear": "Clear", "area.newwall": "New wall",
    "mat.label": "Surface", "adj.title": "Fine-tune perspective",
    "adj.note": "Move the sliders until the grid lines run along the lines of your room.",
    "adj.horizon": "Eye level", "adj.fov": "Lens (wide ↔ normal)", "adj.roll": "Tilt", "dir.label": "Pattern direction", "dir.along": "Along the wall", "dir.across": "Toward the wall",
    "adj.size": "Pattern size", "adj.light": "Brightness", "adj.reset": "Reset", "act.compare": "Compare",
    "act.save": "Save image", "act.new": "New photo", privacy: "Runs entirely in your browser. Photos are not uploaded or stored.",
    "busy.model": "Loading the room scanner…", "busy.embed": "Scanning your photo…", "busy.mask": "Finding the area…",
    "hint.floor": "Tap the floor to select it. Tap ＋/− to add or remove parts.",
    "hint.floorOk": "Floor selected. Pick a surface from the list — or tap the photo to fix the area.",
    "hint.wall": "Tap a wall to select it.", "hint.wallOk": "Wall selected. Tap another wall, or pick a panel.",
    "hint.remove": "Tap where the selection went too far.", "hint.nofloor": "Couldn't find the floor — tap on it.",
    "note.floor": "Selected {p}% of the photo.", "note.wall": "{n} wall plane(s) found.", "note.none": "Nothing selected yet.",
    "f.all": "All", "f.plank": "Wood", "f.tile": "Stone", "err.webgl": "Your browser can't run this tool (WebGL2 missing).",
    "err.load": "Couldn't open that image.", "err.model": "The room scanner failed to load: ",
  },
  lv: {
    title: "Izmēģini savā telpā", "start.eyebrow": "Tava telpa · mūsu virsmas",
    "start.h": "Ieraugi grīdu, <em>pirms</em> to ieklāj.",
    "start.lead": "Nofotografē telpu, pieskaries grīdai vai sienai un izvēlies virsmu. Foto nepamet šo ierīci.",
    "start.upload": "Augšupielādē vai uzņem foto", "start.tip": "Padoms: nostājies stūrī, turi telefonu taisni krūšu augstumā, lai redzama daudz grīdas.",
    "start.demo": "…vai izmēģini mūsu telpas", "s.floor": "Grīda", "s.wall": "Sienas", "area.label": "Laukums",
    "area.add": "＋ Pievienot", "area.remove": "− Noņemt", "area.undo": "Atsaukt", "area.clear": "Notīrīt", "area.newwall": "Jauna siena",
    "mat.label": "Virsma", "adj.title": "Precizēt perspektīvu",
    "adj.note": "Bīdi slīdņus, līdz režģa līnijas sakrīt ar telpas līnijām.",
    "adj.horizon": "Acu augstums", "adj.fov": "Objektīvs (plats ↔ normāls)", "adj.roll": "Slīpums", "dir.label": "Raksta virziens", "dir.along": "Gar sienu", "dir.across": "Pret sienu",
    "adj.size": "Raksta izmērs", "adj.light": "Gaišums", "adj.reset": "Atiestatīt", "act.compare": "Salīdzināt",
    "act.save": "Saglabāt attēlu", "act.new": "Jauns foto", privacy: "Darbojas tikai tavā pārlūkā. Foto netiek augšupielādēti vai glabāti.",
    "busy.model": "Ielādē telpas skeneri…", "busy.embed": "Skenē foto…", "busy.mask": "Meklē laukumu…",
    "hint.floor": "Pieskaries grīdai, lai to atlasītu. Ar ＋/− pievieno vai noņem daļas.",
    "hint.floorOk": "Grīda atlasīta. Izvēlies virsmu sarakstā — vai pieskaries foto, lai labotu laukumu.",
    "hint.wall": "Pieskaries sienai, lai to atlasītu.", "hint.wallOk": "Siena atlasīta. Pieskaries citai sienai vai izvēlies paneli.",
    "hint.remove": "Pieskaries vietai, kur atlase aizgājusi par tālu.", "hint.nofloor": "Grīdu neizdevās atrast — pieskaries tai.",
    "note.floor": "Atlasīti {p}% no foto.", "note.wall": "Atrastas sienu plaknes: {n}.", "note.none": "Vēl nekas nav atlasīts.",
    "f.all": "Visas", "f.plank": "Koks", "f.tile": "Akmens", "err.webgl": "Tavs pārlūks nevar darbināt šo rīku (nav WebGL2).",
    "err.load": "Neizdevās atvērt attēlu.", "err.model": "Neizdevās ielādēt telpas skeneri: ",
  },
};
const EMBED = /[?&]embed\b/.test(location.search);   // opened inside the showroom page (index.html#visualiser)
let lang = (new URLSearchParams(location.search).get("lang") || localStorage.getItem("modu.lang") || navigator.language || "en")
  .slice(0, 2) === "lv" ? "lv" : "en";
const t = (k, v) => (T[lang][k] || T.en[k] || k).replace(/\{(\w+)\}/g, (_, n) => v && v[n] != null ? v[n] : "");
function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-html]").forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll(".rt-lang button").forEach(b => b.classList.toggle("is-on", b.dataset.lang === lang));
  if (S.img) { renderMats(); updateHint(); updateNote(); }
}

/* ---------- state ---------- */
const S = {
  img: null, W: 0, H: 0, gray: null, rgb: null, focal35: 26, exifFocal: null,
  surface: "floor", tool: "add",
  floor: { ops: [], alpha: null }, walls: [], wallCur: -1, planes: [], wallIndex: null,
  mat: { floor: null, wall: null }, filter: { floor: "all", wall: "all" },
  adj: { horizon: 0, fov: 26, roll: 0, size: 1, light: 1 }, across: true, calib: null, edgeLine: null, userAdj: false, userDir: false,
  split: 0, gridUntil: 0, tintUntil: 0, embedded: false, jobs: 0,
};
let R = null, worker = null, workerReady = null, msgId = 0;
const pending = new Map();

/* ---------- worker ---------- */
function startWorker() {
  if (workerReady) return workerReady;
  worker = new Worker("js/sam-worker.js");
  workerReady = new Promise((res, rej) => {
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") { console.info("[room] scanner ready in", m.ms, "ms; threads", m.threads, m.decIn); res(); }
      else if (m.type === "error" && m.id == null) rej(new Error(m.message));
      else if (m.id != null && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        m.type === "error" ? p.rej(new Error(m.message)) : p.res(m);
      }
    };
    worker.onerror = (e) => rej(new Error(e.message || "worker failed"));
  });
  worker.postMessage({ type: "init" });
  return workerReady;
}
function call(msg, transfer) {
  const id = ++msgId;
  return new Promise((res, rej) => { pending.set(id, { res, rej }); worker.postMessage({ ...msg, id }, transfer || []); });
}

/* ---------- busy / hints ---------- */
function busy(on, key) {
  S.jobs += on ? 1 : -1;
  $("#busy").hidden = S.jobs <= 0;
  if (on && key) $("#busyText").textContent = t(key);
}
function hint(k) { $("#hint").textContent = k ? t(k) : ""; }
function updateHint() {
  if (S.tool === "remove") return hint("hint.remove");
  if (S.surface === "floor") hint(S.floor.alpha ? "hint.floorOk" : "hint.floor");
  else hint(S.walls.length ? "hint.wallOk" : "hint.wall");
}
function updateNote() {
  let txt = t("note.none");
  if (S.surface === "floor" && S.floor.alpha) {
    let s = 0; for (let i = 0; i < S.floor.alpha.length; i += 7) s += S.floor.alpha[i];
    txt = t("note.floor", { p: Math.round(100 * s * 7 / S.floor.alpha.length) });
  } else if (S.surface === "wall" && S.walls.length) txt = t("note.wall", { n: S.planes.length });
  $("#areaNote").textContent = txt;
}
function showErr(msg) { const e = $("#err"); e.textContent = msg; e.hidden = false; clearTimeout(showErr.t); showErr.t = setTimeout(() => e.hidden = true, 7000); }

/* ---------- EXIF focal length (35 mm equivalent) ---------- */
function exifFocal35(buf) {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xFFD8) return null;
    let o = 2;
    while (o < v.byteLength - 4) {
      const mk = v.getUint16(o), len = v.getUint16(o + 2);
      if (mk === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
        const ts = o + 10, le = v.getUint16(ts) === 0x4949;
        const g16 = (p) => v.getUint16(p, le), g32 = (p) => v.getUint32(p, le);
        const ifd = (start) => { const n = g16(start), r = {}; for (let i = 0; i < n; i++) { const e = start + 2 + i * 12; r[g16(e)] = e; } return r; };
        const i0 = ifd(ts + g32(ts + 4));
        if (!i0[0x8769]) return null;
        const ex = ifd(ts + g32(i0[0x8769] + 8));
        if (ex[0xA405]) { const f = g16(ex[0xA405] + 8); return f > 8 && f < 200 ? f : null; }
        return null;
      }
      if ((mk & 0xFF00) !== 0xFF00) break;
      o += 2 + len;
    }
  } catch (e) { /* no EXIF */ }
  return null;
}

/* ---------- camera model ---------- */
function cam() {
  const diag = Math.hypot(S.W, S.H);
  const focal = S.adj.fov / 43.27 * diag;
  const yh = S.H / 2 - S.adj.horizon * S.H;          // horizon (eye level) row
  return { focal, pitch: Math.atan((S.H / 2 - yh) / focal), roll: S.adj.roll * Math.PI / 180, camH: CAM_H / S.adj.size };
}
function rayOf(x, y, c) {
  let dx = (x - S.W / 2) / c.focal, dy = (y - S.H / 2) / c.focal;
  const cr = Math.cos(c.roll), sr = Math.sin(c.roll);
  [dx, dy] = [cr * dx - sr * dy, sr * dx + cr * dy];
  const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
  return [dx, dy * cp + sp, -dy * sp + cp];
}
function toFloor(x, y, c) {
  const d = rayOf(x, y, c);
  if (d[1] <= 1e-4) return null;
  const k = c.camH / d[1];
  return [d[0] * k, d[2] * k];
}

function floorTopRow(F) {
  const rows = [];
  for (let x = 0; x < S.W; x += 4) { for (let y = 0; y < S.H; y++) if (F[y * S.W + x] > .5) { rows.push(y); break; } }
  rows.sort((a, b) => a - b);
  return rows.length ? rows[Math.floor(rows.length * .5)] : S.H * .5;
}
/* Eye level, horizon tilt, lens and the direction of the old floor, measured from the old floor's joints
   (calib.js). If the old floor shows too few straight lines, eye level falls back to a little above where the floor
   ends, the lens to EXIF / 26 mm and tilt to 0. keepUser: leave sliders / direction the visitor has set alone. */
function autoPerspective(keepUser) {
  const F = S.floor.alpha; if (!F) return;
  const t0 = performance.now();
  S.edgeLine = floorEdgeLine(F);
  const userSet = keepUser && S.userAdj;
  let res = null;
  if (!userSet && window.FloorCalib) {
    try {
      const segs = FloorCalib.segments(S.gray, F, S.W, S.H, { side: 1000 });
      const room = FloorCalib.segments(S.gray, F, S.W, S.H, { side: 1000, rest: true });
      const top = [];
      for (let x = 0; x < S.W; x += Math.max(4, Math.round(S.W / 60))) { for (let y = 0; y < S.H; y++) if (F[y * S.W + x] > .5) { top.push([x, y]); break; } }
      const diag = Math.hypot(S.W, S.H), fov0 = S.exifFocal || 26;
      res = FloorCalib.fit(segs, { W: S.W, H: S.H, f0: fov0 / 43.27 * diag, fExif: !!S.exifFocal, top, room, kRoll: .015,
                               yh0: floorTopRow(F) - .3 * fov0 / 43.27 * diag });
      if (res && /[?&]debug=force\b/.test(location.search)) res.ok = true;   // testing: show the measurement even if weak
      if (res && res.ok) {
        const mm = Math.max(14, Math.min(50, res.f / diag * 43.27));
        const f = mm / 43.27 * diag;
        S.adj.fov = Math.round(mm * 2) / 2;
        S.adj.roll = Math.max(-8, Math.min(8, res.roll / DEG));
        S.adj.horizon = Math.max(-1, Math.min(1, f * Math.tan(res.pitch) / S.H));
      }
    } catch (e) { console.warn("[room] floor calibration failed", e); res = null; }
  }
  if (!userSet) {
    S.calib = res && res.ok ? res : null; S.calibDbg = res;
    if (!S.calib) {
      // no usable lines on the old floor: eye level a little above where the floor ends
      const c0 = cam(), yh = floorTopRow(F) - .3 * c0.focal;
      S.adj.horizon = Math.max(-1, Math.min(1, (S.H / 2 - yh) / S.H));
    }
    syncSliders();
  }
  // default direction: like the old floor's long joints if visible, otherwise running away from the camera
  if (!(keepUser && S.userDir)) {
    const ax = wallAxis();
    if (S.calib) {
      const old = S.calib.yaw + S.calib.major * Math.PI / 2;
      const diff = Math.abs(((old - ax.yaw) % Math.PI + Math.PI * 1.5) % Math.PI - Math.PI / 2);
      S.across = diff > Math.PI / 4;
    } else S.across = Math.abs(Math.sin(ax.yaw)) > .7;
    syncDir();
  }
  const r = S.calib;
  console.info("[room] perspective", r ? "from old floor" : "fallback", Math.round(performance.now() - t0) + " ms",
    r ? { pitch: +(r.pitch / DEG).toFixed(2), roll: +(r.roll / DEG).toFixed(2), lensMm: S.adj.fov, yaw: +(r.yaw / DEG).toFixed(2),
          lines: r.nA + "+" + r.nB, upright: r.nV, explained: +r.frac.toFixed(2), exLines: +r.fracLines.toFixed(2), exTex: +r.fracTex.toFixed(2), lensMeasured: r.lensMeasured } : (res ? { lines: res.nA + "+" + res.nB, explained: +res.frac.toFixed(2), exLines: +res.fracLines.toFixed(2), exTex: +res.fracTex.toFixed(2), pitch: +(res.pitch / DEG).toFixed(2), yaw: +(res.yaw / DEG).toFixed(2) } : "too few lines"),
    "axis", wallAxis());
}
/* the straight line where the floor stops at the back (wall base / skirting), in image coordinates */
function floorEdgeLine(F) {
  const pts = [];
  for (let x = 0; x < S.W; x += 2) {
    for (let y = 0; y < S.H; y++) if (F[y * S.W + x] > .5) { if (y > 2) pts.push([x, y]); break; }
  }
  if (pts.length < 20) return null;
  const L = fitLine(pts, Math.max(2, S.W * .003), 300);
  return L && L.inl.length >= Math.max(20, pts.length * .15) ? L : null;
}
/* Planks and tiles are always laid square to the walls. Returns the wall direction on the floor (yaw, radians).
   Sources, best first: a wall the visitor marked (its fitted plane), the old floor's joints (calib.js), the
   floor's back edge, a wall facing the camera. The old floor was laid square to the same walls and its many joints
   give a more exact direction than one wall line, so a marked wall within 12° of it is snapped to it; a marked
   wall further off wins (old floor laid on the diagonal). The floor's back edge only picks which of the two old
   floor directions counts as "along the wall": it often runs along furniture, so it never overrides the joints.
   (Herringbone / chevron old floors fail calib.js's consistency check and are not used.) */
function wallAxis() {
  const c = cam(), fl = S.calib ? S.calib.yaw : null, Q = Math.PI / 2;
  const offOld = (yaw) => { const k = Math.round((yaw - fl) / Q); return { d: yaw - (fl + k * Q), snapped: fl + k * Q }; };
  const pl = S.planes.find(p => !p.flat);
  if (pl) {
    const yaw = Math.atan2(pl.dir[0], pl.dir[1]);
    if (fl == null) return { yaw, from: "wall" };
    const o = offOld(yaw);
    return Math.abs(o.d) < 12 * DEG ? { yaw: o.snapped, from: "wall + old floor" } : { yaw, from: "wall" };
  }
  let edge = null;
  const L = S.edgeLine;
  if (L) {
    const p0 = toFloor(L.x0, L.m * L.x0 + L.c, c), p1 = toFloor(L.x1, L.m * L.x1 + L.c, c);
    if (p0 && p1 && Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > .3) edge = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
  }
  if (fl != null) {
    if (edge != null) return { yaw: offOld(edge).snapped, from: "old floor" + (Math.abs(offOld(edge).d) < 12 * DEG ? " + edge" : "") };
    return { yaw: Math.abs(Math.sin(fl)) >= Math.abs(Math.sin(fl + Q)) ? fl : fl + Q, from: "old floor" };
  }
  if (edge != null) return { yaw: edge, from: "edge" };
  return { yaw: Math.PI / 2, from: "default" };
}
function plankYaw() { return wallAxis().yaw + (S.across ? Math.PI / 2 : 0); }
function syncDir() { document.querySelectorAll("[data-dir]").forEach(b => b.classList.toggle("is-on", (b.dataset.dir === "across") === !!S.across)); }

/* ---------- image helpers ---------- */
function boxBlur(src, w, h, r, out) {
  // separable running-sum box filter, edge-normalised
  const tmp = new Float32Array(w * h); out = out || new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = 0, n = 0;
    for (let x = 0; x < Math.min(r, w); x++) { s += src[o + x]; n++; }
    for (let x = 0; x < w; x++) {
      if (x + r < w) { s += src[o + x + r]; n++; }
      if (x - r - 1 >= 0) { s -= src[o + x - r - 1]; n--; }
      tmp[o + x] = s / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let y = 0; y < Math.min(r, h); y++) { s += tmp[y * w + x]; n++; }
    for (let y = 0; y < h; y++) {
      if (y + r < h) { s += tmp[(y + r) * w + x]; n++; }
      if (y - r - 1 >= 0) { s -= tmp[(y - r - 1) * w + x]; n--; }
      out[y * w + x] = s / n;
    }
  }
  return out;
}
function guided(I, p, w, h, r, eps) {
  const n = w * h, Ip = new Float32Array(n), II = new Float32Array(n);
  for (let i = 0; i < n; i++) { Ip[i] = I[i] * p[i]; II[i] = I[i] * I[i]; }
  const mI = boxBlur(I, w, h, r), mP = boxBlur(p, w, h, r), mIp = boxBlur(Ip, w, h, r), mII = boxBlur(II, w, h, r);
  const a = Ip, b = II;
  for (let i = 0; i < n; i++) {
    const v = mII[i] - mI[i] * mI[i], cv = mIp[i] - mI[i] * mP[i];
    a[i] = cv / (v + eps); b[i] = mP[i] - a[i] * mI[i];
  }
  const ma = boxBlur(a, w, h, r), mb = boxBlur(b, w, h, r), q = mI;
  for (let i = 0; i < n; i++) q[i] = Math.min(1, Math.max(0, ma[i] * I[i] + mb[i]));
  return q;
}
/* SAM low-res logits (side x side over the padded 1024 square) → soft mask at working resolution */
function logitsToAlpha(logit, side, rw, rh) {
  const W = S.W, H = S.H, a = new Float32Array(W * H);
  const sx = rw / W * side / 1024, sy = rh / H * side / 1024;
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(side - 1.001, (y + .5) * sy - .5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(side - 1.001, (x + .5) * sx - .5)), x0 = fx | 0, tx = fx - x0;
      const i = y0 * side + x0;
      const l = (logit[i] * (1 - tx) + logit[i + 1] * tx) * (1 - ty) + (logit[i + side] * (1 - tx) + logit[i + side + 1] * tx) * ty;
      a[y * W + x] = 1 / (1 + Math.exp(-l * 1.5));
    }
  }
  return a;
}
function refine(a) {
  const r = Math.max(3, Math.round(Math.max(S.W, S.H) / 240));
  const q = guided(S.gray, a, S.W, S.H, r, 0.0008);
  for (let i = 0; i < q.length; i++) { const v = (q[i] - .25) / .5; q[i] = v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v); }
  return q;
}

/* ---------- segmentation ---------- */
async function runMask(points, prefer) {
  busy(true, "busy.mask");
  try {
    const m = await call({ type: "mask", points });
    const area = m.masks.map(mk => { let s = 0; for (let i = 0; i < mk.length; i++) if (mk[i] > 0) s++; return s; });
    const best = Math.max(...m.scores);
    let k = m.scores.indexOf(best);
    // add: prefer the biggest confident mask (a whole floor / wall); remove: the smallest (the rug, the table)
    let pick = -1;
    m.masks.forEach((_, i) => {
      if (m.scores[i] < best - .06 || area[i] < 30) return;
      if (pick < 0 || (prefer === "large" ? area[i] > area[pick] : area[i] < area[pick])) pick = i;
    });
    if (pick >= 0) k = pick;
    return refine(logitsToAlpha(m.masks[k], m.side, m.w, m.h));
  } finally { busy(false); }
}
/* each tap selects its own region; a surface = the regions added minus the regions removed, in tap order */
function compose(surf) {
  if (!surf.ops.length) { surf.alpha = null; return; }
  const n = S.W * S.H, a = new Float32Array(n);
  surf.ops.forEach(op => {
    const m = op.a;
    if (op.l) for (let i = 0; i < n; i++) { const v = m[i] / 255; if (v > a[i]) a[i] = v; }
    else for (let i = 0; i < n; i++) a[i] *= 1 - m[i] / 255;
  });
  surf.alpha = a;
}
async function addOp(surf, x, y, l) {
  const a = await runMask([[x, y, 1]], l ? "large" : "small");
  const u8 = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) u8[i] = a[i] * 255 + .5;
  surf.ops.push({ l, x, y, a: u8 });
  compose(surf);
}
const newSurface = () => ({ ops: [], alpha: null });

/* ---------- walls: planes from the wall/floor contact line ---------- */
function fitLine(pts, thr, iters) {
  let best = null;
  for (let it = 0; it < iters; it++) {
    const a = pts[(Math.random() * pts.length) | 0], b = pts[(Math.random() * pts.length) | 0];
    if (a === b || Math.abs(a[0] - b[0]) < 8) continue;
    const m = (b[1] - a[1]) / (b[0] - a[0]), c = a[1] - m * a[0];
    const nrm = Math.sqrt(1 + m * m);
    const inl = pts.filter(p => Math.abs(p[1] - (m * p[0] + c)) / nrm < thr);
    if (!best || inl.length > best.inl.length) best = { m, c, inl };
  }
  if (!best) return null;
  // least-squares polish
  const n = best.inl.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
  best.inl.forEach(([x, y]) => { sx += x; sy += y; sxx += x * x; sxy += x * y; });
  const den = n * sxx - sx * sx;
  if (Math.abs(den) > 1e-6) { best.m = (n * sxy - sx * sy) / den; best.c = (sy - best.m * sx) / n; }
  best.x0 = Math.min(...best.inl.map(p => p[0])); best.x1 = Math.max(...best.inl.map(p => p[0]));
  return best;
}
function buildPlanes() {
  const W = S.W, H = S.H, c = cam(), F = S.floor.alpha;
  S.planes = []; S.wallIndex = new Uint8Array(W * H);
  const step = 2, look = Math.max(10, Math.round(H / 35));   // skirting boards sit between wall and floor
  S.walls.forEach((wall) => {
    const A = wall.alpha;
    if (!A) return;
    const pts = []; let colsWithWall = 0, lowest = [];
    for (let x = 0; x < W; x += step) {
      let yb = -1;
      for (let y = H - 1; y >= 0; y--) if (A[y * W + x] > .5) { yb = y; break; }
      if (yb < 0) continue;
      colsWithWall++; lowest.push(yb);
      if (!F) continue;
      let fl = 0;
      for (let y = yb + 1; y <= Math.min(H - 1, yb + look); y++) if (F[y * W + x] > .5) { fl = 1; break; }
      if (fl) pts.push([x, yb]);
    }
    const segs = [];
    let rest = pts.slice();
    const minInl = Math.max(14, colsWithWall * .06);
    for (let k = 0; k < 3 && rest.length >= minInl; k++) {
      const L = fitLine(rest, Math.max(2.5, W * .004), 260);
      if (!L || L.inl.length < minInl) break;
      segs.push(L);
      const set = new Set(L.inl);
      rest = rest.filter(p => !set.has(p));
    }
    const planes = [];
    if (segs.length) {
      segs.sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
      // column ranges: split adjacent segments where their lines cross (the room corner)
      const cuts = [];
      for (let i = 0; i < segs.length - 1; i++) {
        const a = segs[i], b = segs[i + 1];
        let xc = Math.abs(a.m - b.m) > 1e-4 ? (b.c - a.c) / (a.m - b.m) : (a.x1 + b.x0) / 2;
        if (!(xc > a.x0 - W * .2 && xc < b.x1 + W * .2)) xc = (a.x1 + b.x0) / 2;
        cuts.push(xc);
      }
      segs.forEach((L, i) => {
        const xa = i ? cuts[i - 1] : 0, xb = i < cuts.length ? cuts[i] : W;
        const p0 = toFloor(L.x0, L.m * L.x0 + L.c, c), p1 = toFloor(L.x1, L.m * L.x1 + L.c, c);
        if (!p0 || !p1) return;
        const dx = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dx, dz);
        if (len < 1e-3) return;
        planes.push({ A: p0, dir: [dx / len, dz / len], xa, xb });
      });
    }
    if (!planes.length) {
      // contact line hidden (furniture): assume the wall faces the camera, standing where its lowest part is
      lowest.sort((a, b) => a - b);
      const yb = lowest.length ? lowest[Math.floor(lowest.length * .9)] : H * .7;
      const p = toFloor(W / 2, Math.min(H - 1, yb + 2), c);
      const Z = p ? p[1] : 4;
      planes.push({ A: [0, Z], dir: [1, 0], xa: 0, xb: W, flat: true });
    }
    planes.forEach(pl => {
      if (S.planes.length >= 4) return;
      const idx = S.planes.length; S.planes.push(pl);
      for (let y = 0; y < H; y++) for (let x = Math.max(0, Math.floor(pl.xa)); x < Math.min(W, Math.ceil(pl.xb)); x++) {
        const i = y * W + x; if (A[i] > .02) S.wallIndex[i] = idx;
      }
    });
  });
  // keep along-wall texture continuous around corners
  for (let i = 1; i < S.planes.length; i++) S.planes[i].off = (S.planes[i - 1].off || 0) + 7.3 * i;
}

/* ---------- label + shading textures ---------- */
function wallAlpha() {
  const n = S.W * S.H, a = new Float32Array(n);
  S.walls.forEach(w => { if (w.alpha) for (let i = 0; i < n; i++) if (w.alpha[i] > a[i]) a[i] = w.alpha[i]; });
  return a;
}
function shadeOf(alpha) {
  // smooth lighting of a surface: masked blur of the photo's luminance, normalised to mean 1 over the surface
  const W = S.W, H = S.H, n = W * H, r = Math.max(4, Math.round(Math.max(W, H) / 70));
  const LM = new Float32Array(n), M = new Float32Array(n);
  let sl = 0, sm = 0;
  for (let i = 0; i < n; i++) { const m = alpha ? alpha[i] : 0; LM[i] = S.lum[i] * m; M[i] = m; sl += LM[i]; sm += m; }
  const out = new Float32Array(n);
  if (sm < 50) { out.fill(1); return { s: out, mean: 0 }; }
  let a = LM, b = M;
  for (let k = 0; k < 3; k++) { a = boxBlur(a, W, H, r); b = boxBlur(b, W, H, r); }
  const mean = sl / sm;
  for (let i = 0; i < n; i++) out[i] = b[i] > 1e-4 ? Math.min(1.9, Math.max(.12, a[i] / b[i] / mean)) : 1;
  return { s: out, mean };
}
function updateSurfaces() {
  if (!R) return;
  const n = S.W * S.H, lab = new Uint8Array(n * 4), F = S.floor.alpha, Wa = wallAlpha();
  for (let i = 0; i < n; i++) {
    let f = F ? F[i] : 0, w = Wa[i];
    if (f && w) { if (f >= w) w = Math.max(0, w - f); else f = Math.max(0, f - w); }
    lab[i * 4] = f * 255; lab[i * 4 + 1] = w * 255; lab[i * 4 + 2] = (S.wallIndex ? S.wallIndex[i] : 0) * 85; lab[i * 4 + 3] = 255;
  }
  R.setLabel(lab);
  const sf = shadeOf(F), sw = shadeOf(S.walls.length ? Wa : null), sh = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { sh[i * 2] = sf.s[i]; sh[i * 2 + 1] = sw.s[i]; }
  R.setShade(sh);
  updateNote();
  draw();
}

/* ---------- materials ---------- */
const texCache = new Map();
function loadImg(src) {
  return new Promise((res, rej) => { const im = new Image(); im.decoding = "async"; im.onload = () => res(im); im.onerror = rej; im.src = src; });
}
async function setMaterial(slot, id) {
  const m = MATS.find(x => x.id === id);
  if (!m) return;
  S.mat[slot] = m;
  renderMats();
  const src = "materials/" + m.src;
  let im = texCache.get(src);
  if (!im) { busy(true); try { im = await loadImg(src); texCache.set(src, im); } finally { busy(false); } }
  if (S.mat[slot] !== m) return;
  R.setMaterial(slot, im);
  draw();
}
function matState(m) {
  if (!m) return null;
  if (m.kind === "plank") {
    const known = Array.isArray(m.rows) && m.rows.length >= 2;
    return { kindN: known ? 0 : 1, rows: known ? m.rows : [0, 1], rowsN: known ? m.rows.length - 1 : 1,
             texM: [m.texW_m, m.texH_m], tile: [1, 1] };
  }
  const tile = m.tile_m || [0.61, 0.61];
  // the texture covers a little more than one tile across, so each tile can show a different part of it
  const k = tile[0] * 1.3 / m.texW_m;
  return { kindN: 2, rows: [0, 1], rowsN: 1, texM: [m.texW_m * k, m.texH_m * k], tile };
}
function renderMats() {
  const slot = S.surface, list = MATS.filter(m => m.cat === slot);
  const kinds = [...new Set(list.map(m => m.kind))];
  const fl = $("#filter");
  fl.innerHTML = kinds.length > 1 ? ["all", ...kinds].map(k =>
    `<button data-f="${k}" class="${S.filter[slot] === k ? "is-on" : ""}">${t("f." + k)}</button>`).join("") : "";
  const shown = list.filter(m => S.filter[slot] === "all" || m.kind === S.filter[slot]);
  $("#mats").innerHTML = shown.map(m => `<button data-id="${m.id}" class="${S.mat[slot] && S.mat[slot].id === m.id ? "is-on" : ""}"
     title="${lang === "lv" ? m.name_lv : m.name} · ${m.code}" aria-label="${lang === "lv" ? m.name_lv : m.name} ${m.code}">
     <img src="materials/${m.sw}" alt="" loading="lazy"></button>`).join("");
  const cur = S.mat[slot];
  $("#current").innerHTML = cur ? `<small>${cur.code}</small>${lang === "lv" ? cur.name_lv : cur.name}` : "";
}

/* ---------- drawing ---------- */
let raf = 0;
function draw() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    if (!R || !S.img) return;
    const c = cam(), now = performance.now();
    const exp = S.exposure * S.adj.light;
    const gain = S.tint.map(v => v * exp);
    const grid = now < S.gridUntil ? 1 : 0, tint = now < S.tintUntil ? .35 : 0;
    R.draw({
      focal: c.focal, pitch: c.pitch, roll: c.roll, camH: c.camH, gainF: gain, gainW: gain, split: S.split,
      floor: S.floor.alpha && S.mat.floor ? matState(S.mat.floor) : null,
      wall: S.walls.length && S.mat.wall ? matState(S.mat.wall) : null,
      tint, active: S.surface, grid, plankLen: PLANK_LEN, yaw: plankYaw(), off: [0.37, 0.11],
      walls: S.planes,
    });
    drawOverlay();
    if (grid || tint) draw();
  });
}
function drawOverlay() {
  const ov = $("#ov"), g = ov.getContext("2d");
  if (ov.width !== S.W || ov.height !== S.H) { ov.width = S.W; ov.height = S.H; }
  g.clearRect(0, 0, S.W, S.H);
  const sc = S.W / ov.getBoundingClientRect().width || 1;
  const ops = S.surface === "floor" ? S.floor.ops : (S.walls[S.wallCur] || { ops: [] }).ops;
  ops.forEach(({ x, y, l }) => {
    g.beginPath(); g.arc(x, y, 9 * sc, 0, Math.PI * 2);
    g.fillStyle = l ? "rgba(176,100,58,.92)" : "rgba(25,24,22,.85)"; g.fill();
    g.lineWidth = 2 * sc; g.strokeStyle = "#fff"; g.stroke();
    g.fillStyle = "#fff"; g.fillRect(x - 4.5 * sc, y - 1 * sc, 9 * sc, 2 * sc);
    if (l) g.fillRect(x - 1 * sc, y - 4.5 * sc, 2 * sc, 9 * sc);
  });
  if (DEBUG && S.calibDbg) {
    // detected line pieces of the old floor: orange = family A, blue = family B, grey = not used
    const C = S.calibDbg;
    C.segs.forEach((sg, i) => {
      const l = C.lab[i];
      g.strokeStyle = l === 1 ? "rgba(255,120,40,.95)" : l === 2 ? "rgba(40,160,255,.95)" : "rgba(200,200,200,.5)";
      g.lineWidth = (l ? 2.5 : 1) * sc; g.beginPath(); g.moveTo(sg.x0, sg.y0); g.lineTo(sg.x1, sg.y1); g.stroke();
    });
    C.room.forEach((sg, i) => {   // rest of the room: green = upright, orange/blue = along the floor's directions
      const l = C.labR[i]; if (!l) return;
      g.strokeStyle = l === 3 ? "rgba(60,220,90,.95)" : l === 1 ? "rgba(255,120,40,.7)" : "rgba(40,160,255,.7)";
      g.lineWidth = 2 * sc; g.beginPath(); g.moveTo(sg.x0, sg.y0); g.lineTo(sg.x1, sg.y1); g.stroke();
    });
  }
  if (DEBUG && S.floor.alpha && window.FloorCalib) {
    // the directions the NEW planks will take (white), from the camera and yaw actually used for drawing
    const c = cam(), P = { f: c.focal, pitch: c.pitch, roll: c.roll, yaw: plankYaw() };
    const V = FloorCalib.vps(P, S.W, S.H), st = Math.round(Math.max(S.W, S.H) / 16), F = S.floor.alpha;
    g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 1.5 * sc;
    for (let y = st / 2; y < S.H; y += st) for (let x = st / 2; x < S.W; x += st) {
      if (F[(y | 0) * S.W + (x | 0)] < .5) continue;
      V.forEach(v => {
        let dx = v[0] - x * v[2], dy = v[1] - y * v[2]; const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n;
        g.beginPath(); g.moveTo(x - dx * st * .4, y - dy * st * .4); g.lineTo(x + dx * st * .4, y + dy * st * .4); g.stroke();
      });
    }
  }
  if (performance.now() < S.gridUntil) {
    const yh = S.H / 2 - S.adj.horizon * S.H;
    g.setLineDash([10 * sc, 8 * sc]); g.lineWidth = 2 * sc; g.strokeStyle = "rgba(255,210,140,.95)";
    const rl = S.adj.roll * Math.PI / 180;
    g.beginPath(); g.moveTo(0, yh - Math.tan(rl) * S.W / 2); g.lineTo(S.W, yh + Math.tan(rl) * S.W / 2); g.stroke(); g.setLineDash([]);
  }
}

/* ---------- photo loading ---------- */
async function openPhoto(blobOrUrl) {
  let blob = blobOrUrl;
  try {
    if (typeof blobOrUrl === "string") blob = await (await fetch(blobOrUrl)).blob();
    const focal = exifFocal35(await blob.slice(0, 256 * 1024).arrayBuffer());
    let bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
    // our demo rooms carry the design code in the bottom strip: leave it out
    if (typeof blobOrUrl === "string" && blobOrUrl.includes("/assets/clean/")) bmp = await createImageBitmap(bmp, 0, 0, bmp.width, Math.round(bmp.height * .88));
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const W = Math.round(bmp.width * k), H = Math.round(bmp.height * k);
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const g = cv.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, W, H);
    Object.assign(S, { img: cv, W, H, exifFocal: focal, floor: newSurface(), walls: [], wallCur: -1,
                       planes: [], wallIndex: null, split: 0, embedded: false });
    S.adj = { horizon: 0, fov: focal || 26, roll: 0, size: 1, light: 1 }; S.calib = null; S.edgeLine = null; S.userAdj = false; S.userDir = false;
    syncSliders();
    const px = g.getImageData(0, 0, W, H).data, n = W * H;
    S.gray = new Float32Array(n); S.lum = new Float32Array(n);
    const avg = [0, 0, 0], lums = new Float32Array(Math.ceil(n / 13));
    for (let i = 0, j = 0; i < n; i++) {
      const r = px[i * 4] / 255, gg = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255;
      S.gray[i] = .299 * r + .587 * gg + .114 * b; S.lum[i] = .2126 * r + .7152 * gg + .0722 * b;
      if (i % 13 === 0) { avg[0] += r; avg[1] += gg; avg[2] += b; lums[j++] = S.lum[i]; }
    }
    // room exposure (bright point of the photo) and a gentle share of its colour cast
    lums.sort(); const p92 = lums[Math.floor(lums.length * .92)];
    S.exposure = Math.min(1.08, Math.max(.6, p92 / .82));
    const m = (avg[0] + avg[1] + avg[2]) / 3;
    S.tint = avg.map(v => 1 + (v / m - 1) * .3);
    $("#start").hidden = true; $("#edit").hidden = false;
    if (!R) R = new RoomRenderer($("#gl"));
    R.setPhoto(cv, W, H);
    fitCanvas();
    setSurface("floor");
    updateSurfaces();
    const pre = MATS.find(x => x.id === S.preset); S.preset = null;
    if (pre && pre.cat === "floor") await setMaterial("floor", pre.id);
    else if (!S.mat.floor) await setMaterial("floor", (MATS.find(x => x.id === "dn5881-32-1") || MATS[0]).id);
    if (pre && pre.cat === "wall") setMaterial("wall", pre.id);
    else if (!S.mat.wall) setMaterial("wall", (MATS.find(x => x.cat === "wall") || {}).id);
    S.preWall = !!(pre && pre.cat === "wall");
    // scan
    busy(true, "busy.model");
    try { await startWorker(); } catch (e) { busy(false); showErr(t("err.model") + e.message); return; }
    $("#busyText").textContent = t("busy.embed");
    const bmp2 = await createImageBitmap(cv);
    try { await call({ type: "embed", bitmap: bmp2 }, [bmp2]); S.embedded = true; } finally { busy(false); }
    // automatic floor guess: a point low in the middle of the photo
    await addOp(S.floor, W * .5, H * .9, 1);
    const a = S.floor.alpha;
    let cover = 0; for (let i = 0; i < a.length; i += 5) cover += a[i];
    cover = cover * 5 / a.length;
    if (cover > .04 && cover < .8) { S.tintUntil = performance.now() + 1400; autoPerspective(); }
    else { S.floor = newSurface(); hint("hint.nofloor"); }
    updateSurfaces(); updateHint();
    if (S.preWall) setSurface("wall");   // came from a wall panel: next tap picks a wall
  } catch (e) {
    console.error(e); showErr(t("err.load") + " " + (e.message || ""));
  }
}
function fitCanvas() {
  const st = $("#stage").getBoundingClientRect(), wrap = $("#wrap");
  if (!S.W) return;
  const k = Math.min(st.width / S.W, st.height / S.H);
  wrap.style.width = Math.floor(S.W * k) + "px"; wrap.style.height = Math.floor(S.H * k) + "px";
  $("#gl").style.width = "100%"; $("#gl").style.height = "100%";
  draw();
}

/* ---------- interaction ---------- */
function setSurface(s) {
  S.surface = s;
  document.querySelectorAll("[data-surface]").forEach(b => b.classList.toggle("is-on", b.dataset.surface === s));
  $("#newWall").hidden = s !== "wall";
  $("#dirRow").hidden = s !== "floor";
  renderMats(); updateHint(); updateNote();
  S.tintUntil = performance.now() + 900; draw();
}
async function tap(x, y) {
  if (!S.embedded || S.jobs > 0) return;
  const add = S.tool === "add" ? 1 : 0;
  if (S.surface === "floor") {
    if (!add && !S.floor.ops.length) return;
    await addOp(S.floor, x, y, add);
    if (S.floor.alpha) autoPerspective(true);   // more floor = more old joints to measure
    if (S.walls.length) buildPlanes();
  } else {
    let w = S.walls[S.wallCur];
    if (!w) { if (!add) return; w = newSurface(); S.walls.push(w); S.wallCur = S.walls.length - 1; }
    await addOp(w, x, y, add);
    buildPlanes();
  }
  S.tintUntil = performance.now() + 1200;
  updateSurfaces(); updateHint();
}
function undo() {
  if (S.jobs > 0) return;
  if (S.surface === "floor") { S.floor.ops.pop(); compose(S.floor); if (S.floor.alpha) autoPerspective(true); if (S.walls.length) buildPlanes(); }
  else {
    const w = S.walls[S.wallCur]; if (!w) return;
    w.ops.pop(); compose(w);
    if (!w.ops.length) { S.walls.splice(S.wallCur, 1); S.wallCur = S.walls.length - 1; }
    buildPlanes();
  }
  updateSurfaces(); updateHint();
}
function clearSurface() {
  if (S.surface === "floor") S.floor = newSurface();
  else { S.walls = []; S.wallCur = -1; S.planes = []; S.wallIndex = null; }
  updateSurfaces(); updateHint();
}
function syncSliders() { ["horizon", "fov", "roll", "size", "light"].forEach(k => { $("#" + k).value = S.adj[k]; }); }

function bind() {
  applyLang();
  if (EMBED) {
    document.body.classList.add("rt-embed");
    // the showroom hands over the visitor's photo (or a demo room) and the product they came from
    addEventListener("message", (e) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== "modu-room") return;
      const d = e.data;
      if (d.lang && d.lang !== lang) { lang = d.lang === "lv" ? "lv" : "en"; applyLang(); }
      if (d.preset) S.preset = d.preset;
      if (d.file) openPhoto(d.file);
      else if (d.url) openPhoto(d.url);
      else if (!d.keep) { $("#edit").hidden = true; $("#start").hidden = false; S.img = null; }
    });
    $("#close").onclick = () => parent.postMessage({ type: "modu-room-close" }, location.origin);
    parent.postMessage({ type: "modu-room-ready" }, location.origin);
  }
  document.querySelectorAll(".rt-lang button").forEach(b => b.onclick = () => {
    lang = b.dataset.lang; localStorage.setItem("modu.lang", lang); applyLang();
  });
  $("#demos").innerHTML = DEMOS.map((d, i) => `<button data-demo="${i}" aria-label="Demo room ${i + 1}">
    <img src="${d.replace("/clean/", "/thumbs/")}" alt="" loading="lazy"></button>`).join("");
  $("#demos").onclick = (e) => { const b = e.target.closest("[data-demo]"); if (b) openPhoto(DEMOS[+b.dataset.demo]); };
  $("#file").onchange = (e) => { const f = e.target.files[0]; if (f) openPhoto(f); e.target.value = ""; };
  const drop = $("#drop");
  ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("is-over"); }));
  drop.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f && f.type.startsWith("image/")) openPhoto(f); });

  document.querySelectorAll("[data-surface]").forEach(b => b.onclick = () => setSurface(b.dataset.surface));
  $("#tool").onclick = (e) => {
    const b = e.target.closest("[data-tool]"); if (!b) return;
    S.tool = b.dataset.tool;
    document.querySelectorAll("[data-tool]").forEach(x => x.classList.toggle("is-on", x === b));
    updateHint();
  };
  $("#undo").onclick = undo; $("#clear").onclick = clearSurface;
  $("#newWall").onclick = () => { S.wallCur = S.walls.length; S.tool = "add";
    document.querySelectorAll("[data-tool]").forEach(x => x.classList.toggle("is-on", x.dataset.tool === "add")); hint("hint.wall"); };
  $("#filter").onclick = (e) => { const b = e.target.closest("[data-f]"); if (b) { S.filter[S.surface] = b.dataset.f; renderMats(); } };
  $("#mats").onclick = (e) => { const b = e.target.closest("[data-id]"); if (b) setMaterial(S.surface, b.dataset.id); };

  ["horizon", "fov", "roll", "size", "light"].forEach(k => {
    $("#" + k).addEventListener("input", (e) => {
      S.adj[k] = +e.target.value;
      if (k === "horizon" || k === "fov" || k === "roll") S.userAdj = true;
      if (k !== "light") S.gridUntil = performance.now() + 1500;
      if (k === "horizon" || k === "fov" || k === "roll" || k === "size") { if (S.walls.length) buildPlanes(); }
      if (S.walls.length && (k === "horizon" || k === "fov" || k === "roll")) updateSurfaces(); else draw();
    });
  });
  $("#resetAdj").onclick = () => { S.adj = { horizon: 0, fov: S.exifFocal || 26, roll: 0, size: 1, light: 1 }; S.userAdj = false; S.userDir = false;
    autoPerspective(); if (S.walls.length) { buildPlanes(); updateSurfaces(); } else draw(); };
  $("#dir").onclick = (e) => { const b = e.target.closest("[data-dir]"); if (!b) return;
    S.across = b.dataset.dir === "across"; S.userDir = true; syncDir(); S.gridUntil = performance.now() + 1200; draw(); };

  // tap on the photo (ignore drags)
  const ov = $("#ov"); let down = null;
  ov.addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; });
  ov.addEventListener("pointerup", e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
    const r = ov.getBoundingClientRect();
    tap((e.clientX - r.left) / r.width * S.W, (e.clientY - r.top) / r.height * S.H);
    down = null;
  });

  // compare slider
  const sp = $("#split");
  $("#compare").onclick = () => {
    const on = sp.hidden; sp.hidden = !on; $("#compare").classList.toggle("is-on", on);
    S.split = on ? .5 : 0; sp.style.left = "50%"; draw();
  };
  let dragging = false;
  sp.addEventListener("pointerdown", e => { dragging = true; sp.setPointerCapture(e.pointerId); });
  sp.addEventListener("pointermove", e => {
    if (!dragging) return;
    const r = $("#wrap").getBoundingClientRect();
    S.split = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); sp.style.left = S.split * 100 + "%"; draw();
  });
  sp.addEventListener("pointerup", () => { dragging = false; });

  $("#save").onclick = () => {
    const keep = S.split; S.split = 0; S.gridUntil = 0; S.tintUntil = 0;
    R.draw && draw();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      $("#gl").toBlob(b => {
        const a = document.createElement("a"); a.href = URL.createObjectURL(b);
        const m = S.mat.floor ? S.mat.floor.code : "room";
        a.download = `ModuHome-${m}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        S.split = keep; draw();
      }, "image/jpeg", .92);
    }));
  };
  $("#restart").onclick = () => { $("#edit").hidden = true; $("#start").hidden = false; S.img = null; };
  window.addEventListener("resize", fitCanvas);
  if (!document.createElement("canvas").getContext("webgl2")) showErr(t("err.webgl"));
}
bind();
window.__room = S; // for debugging in the browser console
if (DEBUG) window.__roomDraw = draw;
})();
