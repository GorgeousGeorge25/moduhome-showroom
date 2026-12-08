/* ModuHome room tool — camera calibration from the OLD floor in the photo.
   The joints of the floor that is already there (plank edges, plank ends, tile joints, wood grain) run in two
   directions that are square to each other on the real floor. In the photo each family of joints meets in its own
   vanishing point, and both points lie on the eye-level line (the horizon). From those two points we get:
     · eye level (camera pitch) and the tilt of the horizon (camera roll),
     · the lens (focal length) when both families are visible,
     · the direction the old planks / tiles run on the floor (yaw) — the new floor is laid the same way.
   Steps: 1) find straight line pieces inside the floor (a small "line segment detector": pixels with the same edge
   direction are grown into thin rectangles); 2) search camera pitch / roll / lens / floor direction for the setting
   whose two vanishing points the most line pieces point at (coarse grid, then local refinement). Weak priors keep
   roll near 0 and the lens near the EXIF / default value when the photo does not show enough to measure them.
   Pure functions, no DOM: window.FloorCalib (browser) or module.exports (Node tests).
   The camera model is the one in room.js (rayOf) and render.js (ray): image → roll → pitch. */
"use strict";
(function (root) {
const DEG = Math.PI / 180;

/* ---------- 1. line pieces on the floor ---------- */
// gray, mask: Float32Array W*H (mask 0..1 = floor). Returns segments in full-resolution pixels.
function segments(gray, mask, W, H, opt) {
  opt = opt || {};
  const target = opt.side || 800;
  const k = Math.min(1, target / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k);
  // area-average downscale
  const g = new Float32Array(w * h), m = new Float32Array(w * h), cnt = new Float32Array(w * h);
  for (let y = 0; y < H; y++) {
    const yy = Math.min(h - 1, Math.floor(y * k));
    for (let x = 0; x < W; x++) {
      const i = yy * w + Math.min(w - 1, Math.floor(x * k)), j = y * W + x;
      g[i] += gray[j]; m[i] += mask[j]; cnt[i]++;
    }
  }
  for (let i = 0; i < w * h; i++) { g[i] /= cnt[i] || 1; m[i] /= cnt[i] || 1; }
  // light 3x3 blur against noise / JPEG blocks
  const gs = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const wt = (dx ? 1 : 2) * (dy ? 1 : 2); s += g[yy * w + xx] * wt; n += wt;
    }
    gs[y * w + x] = s / n;
  }
  // inside the floor only, away from its outline (the outline follows furniture, not joints)
  const er = Math.max(2, Math.round(Math.max(w, h) / 220));
  const inside = new Uint8Array(w * h);
  { // erosion by a square of radius er, via running row/col minima on a binary map
    const b = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) b[i] = opt.rest ? (m[i] < .3 ? 1 : 0) : (m[i] > .6 ? 1 : 0);
    const t = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { let run = 0; for (let x = 0; x < w; x++) { run = b[y * w + x] ? run + 1 : 0; t[y * w + x] = run; } }
    const rowOk = new Uint8Array(w * h);   // b is 1 on [x-er, x+er]
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const xe = Math.min(w - 1, x + er); rowOk[y * w + x] = (t[y * w + xe] >= xe - Math.max(0, x - er) + 1) ? 1 : 0; }
    for (let x = 0; x < w; x++) { let run = 0; const col = new Uint16Array(h);
      for (let y = 0; y < h; y++) { run = rowOk[y * w + x] ? run + 1 : 0; col[y] = run; }
      for (let y = 0; y < h; y++) { const ye = Math.min(h - 1, y + er); inside[y * w + x] = col[ye] >= ye - Math.max(0, y - er) + 1 ? 1 : 0; }
    }
  }
  // gradient (Sobel) → level-line orientation in [0, π)
  const mag = new Float32Array(w * h), ang = new Float32Array(w * h), GX = new Float32Array(w * h), GY = new Float32Array(w * h);
  const all = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!inside[i]) continue;
    const gx = gs[i + 1 - w] + 2 * gs[i + 1] + gs[i + 1 + w] - gs[i - 1 - w] - 2 * gs[i - 1] - gs[i - 1 + w];
    const gy = gs[i + w - 1] + 2 * gs[i + w] + gs[i + w + 1] - gs[i - w - 1] - 2 * gs[i - w] - gs[i - w + 1];
    GX[i] = gx; GY[i] = gy; mag[i] = Math.hypot(gx, gy); all.push(mag[i]);
  }
  // edge threshold follows the surface's own contrast (dark or matt floors have faint joints)
  all.sort((a, b) => a - b);
  const thr = opt.thr || Math.max(.012, Math.min(.05, all.length ? all[Math.floor(all.length * .7)] : .045));
  const cand = [];
  for (let i = 0; i < w * h; i++) {
    if (mag[i] < thr) { mag[i] = 0; continue; }
    let a = Math.atan2(GX[i], -GY[i]); if (a < 0) a += Math.PI; if (a >= Math.PI) a -= Math.PI;
    ang[i] = a; cand.push(i);
  }
  cand.sort((a, b) => mag[b] - mag[a]);
  // region growing: neighbours whose orientation is within tau of the region's
  const used = new Uint8Array(w * h), tau = 22.5 * DEG, ct = Math.cos(2 * tau);
  const segs = [], stack = [], reg = [];
  const minLen = Math.max(10, Math.max(w, h) * .018);
  for (const s0 of cand) {
    if (used[s0]) continue;
    used[s0] = 1; reg.length = 0; stack.length = 0; stack.push(s0);
    let c2 = Math.cos(2 * ang[s0]), s2 = Math.sin(2 * ang[s0]);
    while (stack.length) {
      const i = stack.pop(); reg.push(i);
      const x = i % w, y = (i / w) | 0;
      const rn = Math.hypot(c2, s2), rc = c2 / rn, rs = s2 / rn;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx, yy = y + dy; if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= h - 1) continue;
        const j = yy * w + xx;
        if (used[j] || !mag[j]) continue;
        const a2 = 2 * ang[j];
        if (Math.cos(a2) * rc + Math.sin(a2) * rs < ct) continue;
        used[j] = 1; stack.push(j); c2 += Math.cos(a2); s2 += Math.sin(a2);
      }
      if (reg.length > 20000) break;
    }
    if (reg.length < 10) continue;
    // weighted moments → rectangle
    let sw = 0, sx = 0, sy = 0;
    for (const i of reg) { const wt = mag[i]; sw += wt; sx += (i % w) * wt; sy += ((i / w) | 0) * wt; }
    const mx = sx / sw, my = sy / sw;
    let xx = 0, yy = 0, xy = 0;
    for (const i of reg) { const wt = mag[i], dx = (i % w) - mx, dy = ((i / w) | 0) - my; xx += dx * dx * wt; yy += dy * dy * wt; xy += dx * dy * wt; }
    const th = .5 * Math.atan2(2 * xy, xx - yy), ux = Math.cos(th), uy = Math.sin(th);
    let lo = 1e9, hi = -1e9, wlo = 1e9, whi = -1e9;
    for (const i of reg) {
      const dx = (i % w) - mx, dy = ((i / w) | 0) - my, a = dx * ux + dy * uy, b = -dx * uy + dy * ux;
      if (a < lo) lo = a; if (a > hi) hi = a; if (b < wlo) wlo = b; if (b > whi) whi = b;
    }
    const len = hi - lo + 1, wid = whi - wlo + 1;
    if (len < minLen || len < 4 * wid || reg.length < .35 * len * wid) continue;
    const cx = mx + ux * (lo + hi) / 2, cy = my + uy * (lo + hi) / 2;
    segs.push({ x: cx / k, y: cy / k, dx: ux, dy: uy, len: len / k, x0: (cx - ux * len / 2) / k, y0: (cy - uy * len / 2) / k,
                x1: (cx + ux * len / 2) / k, y1: (cy + uy * len / 2) / k, w: len });
  }
  // texture direction: in each small patch of the floor the grain and joints share one dominant direction
  // (structure tensor). Coherent patches count as short, lighter-weighted line pieces — this is what makes dark,
  // matt or hand-scraped floors measurable when their joints are too faint to be found as lines.
  if (!opt.rest && opt.texture !== false) {
    const ps = Math.max(14, Math.round(Math.max(w, h) / 45));
    for (let py = 1; py + ps < h - 1; py += ps) for (let px = 1; px + ps < w - 1; px += ps) {
      let j11 = 0, j22 = 0, j12 = 0, nIn = 0;
      for (let y = py; y < py + ps; y++) for (let x = px; x < px + ps; x++) {
        const i = y * w + x; if (!inside[i]) continue;
        nIn++; const gx = GX[i], gy = GY[i]; j11 += gx * gx; j22 += gy * gy; j12 += gx * gy;
      }
      if (nIn < ps * ps * .95) continue;
      const tr = j11 + j22; if (tr < 1e-6) continue;
      const coh = Math.sqrt((j11 - j22) ** 2 + 4 * j12 * j12) / tr;
      if (coh < .3) continue;
      const tg = .5 * Math.atan2(2 * j12, j11 - j22), ux = -Math.sin(tg), uy = Math.cos(tg);   // along the grain
      const cx = (px + ps / 2) / k, cy = (py + ps / 2) / k, L = ps / k;
      segs.push({ x: cx, y: cy, dx: ux, dy: uy, len: L, x0: cx - ux * L / 2, y0: cy - uy * L / 2, x1: cx + ux * L / 2, y1: cy + uy * L / 2,
                  w: ps * coh * .6, tex: true });
    }
  }
  // a single very long line must not outvote everything else
  segs.sort((a, b) => b.w - a.w);
  const cap = Math.max(w, h) * .2;
  segs.forEach(s => { s.w = Math.min(s.w, cap); });
  const lines = segs.filter(s => !s.tex).slice(0, opt.max || 300), tex = segs.filter(s => s.tex).slice(0, 600);
  // texture patches are many and each less exact than a real joint: together they weigh 30% of the joints,
  // but never less than a fixed amount, so on floors with few visible joints they carry the measurement
  const wl = lines.reduce((a, s) => a + s.w, 0), wt = tex.reduce((a, s) => a + s.w, 0);
  if (wt > 0) { const kt = Math.min(1, Math.max(.3 * wl, 1.2 * Math.max(w, h)) / wt); tex.forEach(s => { s.w *= kt; }); }
  return lines.concat(tex);
}

/* ---------- 2. camera from the two vanishing points ---------- */
// same model as room.js rayOf(): image (dx,dy,1) → rotate by roll → rotate by pitch → world (X right, Y down, Z forward)
function project(D, P, W, H) {
  const cp = Math.cos(P.pitch), sp = Math.sin(P.pitch), cr = Math.cos(P.roll), sr = Math.sin(P.roll);
  const ry = D[1] * cp - D[2] * sp, z = D[1] * sp + D[2] * cp, rx = D[0];
  const x = cr * rx + sr * ry, y = -sr * rx + cr * ry;
  return [W / 2 * z + P.f * x, H / 2 * z + P.f * y, z];       // homogeneous image point
}
function vps(P, W, H) {
  const a = P.yaw;
  return [project([Math.sin(a), 0, Math.cos(a)], P, W, H), project([Math.cos(a), 0, -Math.sin(a)], P, W, H)];
}
function rayOf(x, y, P, W, H) {
  let dx = (x - W / 2) / P.f, dy = (y - H / 2) / P.f;
  const cr = Math.cos(P.roll), sr = Math.sin(P.roll);
  [dx, dy] = [cr * dx - sr * dy, sr * dx + cr * dy];
  const cp = Math.cos(P.pitch), sp = Math.sin(P.pitch);
  return [dx, dy * cp + sp, -dy * sp + cp];
}
// 1/(1+(err/σ)²) where err = angle between the segment and the direction to the vanishing point
function agree(s, v, sig2) {
  const ddx = v[0] - s.x * v[2], ddy = v[1] - s.y * v[2];
  const cr = s.dx * ddy - s.dy * ddx, nn = ddx * ddx + ddy * ddy;
  if (nn < 1e-12) return 0;
  return 1 / (1 + cr * cr / nn / sig2);
}
function score(P, segs, ctx, sig) {
  const [va, vb] = vps(P, ctx.W, ctx.H), sig2 = sig * sig;
  let s = 0;
  for (const g of segs) { const a = agree(g, va, sig2), b = agree(g, vb, sig2); s += g.w * (a > b ? a : b); }
  if (ctx.room.length) {
    // the rest of the room: upright edges (door frames, corners) meet straight below / above, the others
    // (skirting, window and furniture edges) mostly in the floor's two points — at a lower weight
    // upright edges either meet below (a photo taken looking down) or stay parallel (architectural renders and
    // corrected photos keep verticals straight): accept both, so uprights fix the tilt without forcing eye level
    const vv = project([0, 1, 0], P, ctx.W, ctx.H), vp = project([0, 1, 0], { ...P, pitch: 0 }, ctx.W, ctx.H);
    for (const g of ctx.room) {
      const a = agree(g, va, sig2), b = agree(g, vb, sig2), c = Math.max(agree(g, vv, sig2), agree(g, vp, sig2));
      s += ctx.kRoom * g.w * Math.max(a, b, c);
    }
  }
  // priors: level camera, lens close to the expected one
  let pr = (P.roll / (3 * DEG)) ** 2 * ctx.kRoll + (Math.log(P.f / ctx.f0) / ctx.fTol) ** 2 * ctx.kF;
  // eye level: only a weak pull toward the usual guess (a little above where the floor ends), for floors whose
  // joints all run across the view and so say nothing about it
  if (ctx.yh0 != null) { const p0 = Math.atan((ctx.H / 2 - ctx.yh0) / P.f); pr += ((P.pitch - p0) / (20 * DEG)) ** 2 * .003; }
  return s - ctx.wTot * pr;
}
function horizonOk(P, ctx) {
  // every visible bit of floor must be below eye level
  for (const p of ctx.top) { const d = rayOf(p[0], p[1], P, ctx.W, ctx.H); if (d[1] < -1e-3) return false; }
  return true;
}
/* segs from segments(); opt: { W, H, f0 (px), fExif (bool), top: [[x,y]…] highest floor pixels } */
function fit(segs, opt) {
  const W = opt.W, H = opt.H, diag = Math.hypot(W, H);
  if (!segs || segs.length < 6) return null;
  const use = segs;
  const room = (opt.room || []).slice(0, 200), kRoom = .5;
  const wTot = use.reduce((a, s) => a + s.w, 0) + kRoom * room.reduce((a, s) => a + s.w, 0);
  const ctx = { W, H, f0: opt.f0, wTot, kRoll: opt.kRoll ?? .04, kF: opt.kF ?? .05, fTol: opt.fExif ? .08 : .25, top: opt.top || [], room, kRoom, yh0: opt.yh0 };
  // coarse grid
  const fs = opt.fExif ? [.92, 1, 1.08] : [.7, .82, 1, 1.18, 1.4];
  const cands = [];
  for (const fk of fs) {
    const f = opt.f0 * fk;
    for (let pd = 0; pd <= 75; pd += 1.5) {
      const pitch = pd * DEG;
      for (let rd = -6; rd <= 6; rd += 2) {
        const P0 = { f, pitch, roll: rd * DEG, yaw: 0 };
        if (!horizonOk(P0, ctx)) continue;
        for (let yd = 0; yd < 90; yd += 3) {
          const P = { f, pitch, roll: rd * DEG, yaw: yd * DEG };
          cands.push([score(P, use, ctx, 2 * DEG), P]);
        }
      }
    }
  }
  if (!cands.length) return null;
  cands.sort((a, b) => b[0] - a[0]);
  // refine the best distinct starts (Nelder–Mead over pitch, roll, log-lens, yaw; kernel narrows as it converges)
  const starts = opt.starts ? opt.starts.slice() : [];
  for (const c of cands) {
    if (starts.length >= 10) break;
    if (starts.some(s => Math.abs(s.pitch - c[1].pitch) < 3 * DEG && Math.abs(s.roll - c[1].roll) < 1.5 * DEG &&
                         Math.abs(((s.yaw - c[1].yaw) / DEG + 135) % 90 - 45) < 5)) continue;
    starts.push(c[1]);
  }
  const toP = (v) => ({ pitch: v[0], roll: v[1], f: opt.f0 * Math.exp(v[2]), yaw: v[3] });
  const valid = (P) => P.pitch >= 0 && P.pitch <= 80 * DEG && Math.abs(P.roll) <= 8 * DEG &&
                       P.f >= .45 * opt.f0 && P.f <= 2.2 * opt.f0 && horizonOk(P, ctx);
  let best = null;
  for (const st of starts) {
    let x0 = [st.pitch, st.roll, Math.log(st.f / opt.f0), st.yaw], res = null;
    for (const [sig, sc] of [[1.5, 1], [.9, .5], [.6, .25]]) {
      const f = (v) => { const P = toP(v); return valid(P) ? -score(P, use, ctx, sig * DEG) : 1e12; };
      res = nelderMead(f, x0, [1.5 * DEG * sc, 1 * DEG * sc, .08 * sc, 1.5 * DEG * sc], 160);
      x0 = res.x;
    }
    if (!best || -res.v > best.s) best = { s: -res.v, P: toP(res.x) };
  }
  const P = best.P;
  P.yaw = ((P.yaw % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
  // how well the result is supported
  const [va, vb] = vps(P, W, H), t2 = (1.5 * DEG) ** 2;
  let nA = 0, nB = 0, wA = 0, wB = 0;
  const lab = segs.map(g => {
    const a = agree(g, va, t2), b = agree(g, vb, t2);
    if (Math.max(a, b) < .5) return 0;
    if (a >= b) { nA++; wA += g.w; return 1; } nB++; wB += g.w; return 2;
  });
  const wAll = segs.reduce((a, s) => a + s.w, 0);
  const vv = project([0, 1, 0], P, W, H), vq = project([0, 1, 0], { ...P, pitch: 0 }, W, H);
  const labR = room.map(g => { const a = agree(g, va, t2), b = agree(g, vb, t2), c = Math.max(agree(g, vv, t2), agree(g, vq, t2));
    const m = Math.max(a, b, c); return m < .5 ? 0 : m === c ? 3 : m === a ? 1 : 2; });
  const nV = labR.filter(l => l === 3).length;
  const frac = (wA + wB) / wAll;
  let wl = 0, wlIn = 0, wt = 0, wtIn = 0;
  segs.forEach((g, i) => { if (g.tex) { wt += g.w; if (lab[i]) wtIn += g.w; } else { wl += g.w; if (lab[i]) wlIn += g.w; } });
  const fracLines = wl ? wlIn / wl : 0, fracTex = wt ? wtIn / wt : 0;
  return {
    pitch: P.pitch, roll: P.roll, f: P.f, yaw: P.yaw,       // yaw: world angle of family A (0..90°)
    major: wA >= wB ? 0 : 1,                                  // which family carries more (long plank joints, grain)
    nA, nB, frac, fracLines, fracTex, ok: nA + nB >= 8 && frac >= .3,
    lensMeasured: Math.min(nA, nB) >= 4 || (Math.max(nA, nB) >= 4 && nV >= 4),   // needs two independent directions
    vpA: va, vpB: vb, segs, lab, room, labR, nV, diag,
  };
}

function nelderMead(f, x0, step, iters) {
  const n = x0.length;
  let pts = [x0.slice()];
  for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += step[i]; pts.push(p); }
  let vals = pts.map(f);
  for (let it = 0; it < iters; it++) {
    const ord = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]);
    pts = ord.map(i => pts[i]); vals = ord.map(i => vals[i]);
    const c = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += pts[i][j] / n;
    const wv = pts[n], mv = (t) => c.map((ci, j) => ci + t * (wv[j] - ci));
    const xr = mv(-1), fr = f(xr);
    if (fr < vals[0]) { const xe = mv(-2), fe = f(xe); if (fe < fr) { pts[n] = xe; vals[n] = fe; } else { pts[n] = xr; vals[n] = fr; } }
    else if (fr < vals[n - 1]) { pts[n] = xr; vals[n] = fr; }
    else {
      const xc = mv(fr < vals[n] ? -.5 : .5), fc = f(xc);
      if (fc < Math.min(fr, vals[n])) { pts[n] = xc; vals[n] = fc; }
      else for (let i = 1; i <= n; i++) { pts[i] = pts[i].map((v, j) => pts[0][j] + .5 * (v - pts[0][j])); vals[i] = f(pts[i]); }
    }
  }
  let bi = 0; vals.forEach((v, i) => { if (v < vals[bi]) bi = i; });
  return { x: pts[bi], v: vals[bi] };
}

const api = { segments, fit, project, vps, rayOf };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.FloorCalib = api;
})(typeof window !== "undefined" ? window : globalThis);
