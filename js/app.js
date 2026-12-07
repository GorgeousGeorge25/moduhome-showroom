/* ModuHome showroom — vanilla JS, no dependencies */
(() => {
  "use strict";
  const CFG = window.MODU_CONFIG || {};
  const DATA = window.MODU_DATA || { products: [], hero: [], covers: {} };
  const P = DATA.products;
  const byId = Object.fromEntries(P.map(p => [p.id, p]));
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover:hover) and (pointer:fine)").matches;
  const CATS = ["floor", "wall", "acoustic"];
  const nameOf = p => { const k = "name." + p.title; const v = t(k); return v === k ? p.title : v; };
  const famOf = p => t("fam." + p.fam) + (p.mm ? ` · ${p.mm} mm` : "");

  /* ---------------- i18n ---------------- */
  let lang = localStorage.getItem("modu.lang") || CFG.defaultLang || "en";
  const t = (k, vars) => {
    let s = (I18N[lang] && I18N[lang][k]) ?? I18N.en[k] ?? k;
    if (vars && typeof s === "string") for (const v in vars) s = s.replace(`{${v}}`, vars[v]);
    return s;
  };
  function applyLang() {
    document.documentElement.lang = lang;
    $$("[data-i18n]").forEach(el => (el.textContent = t(el.dataset.i18n)));
    $$("[data-i18n-html]").forEach(el => {
      el.innerHTML = t(el.dataset.i18nHtml);
      if (el.classList.contains("reveal-words") || el.classList.contains("hero__title")) splitWords(el);
    });
    $$("[data-i18n-ph]").forEach(el => (el.placeholder = t(el.dataset.i18nPh)));
    $$(".lang button").forEach(b => b.classList.toggle("is-on", b.dataset.lang === lang));
    buildMarquee(); buildLayers(); buildCollections(); buildFilters(); renderGrid(true); renderVzPanel(); renderSamples();
    $$(".reveal-words, .hero__title").forEach(el => io.observe(el));
  }
  $$(".lang button").forEach(b => b.addEventListener("click", () => {
    lang = b.dataset.lang; localStorage.setItem("modu.lang", lang); applyLang();
  }));

  function splitWords(el) {
    // wrap each word of text nodes in .w>span, keep <br> and <em>
    const walk = node => {
      [...node.childNodes].forEach(n => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(part => {
            if (!part) return;
            if (/^\s+$/.test(part)) return frag.append(" ");
            const w = document.createElement("span"); w.className = "w";
            const i = document.createElement("span"); i.textContent = part; w.append(i); frag.append(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && n.tagName !== "BR") walk(n);
      });
    };
    walk(el);
    $$(".w>span", el).forEach((s, i) => (s.style.transitionDelay = `${i * 0.06}s`));
  }

  /* ---------------- reveal observer ---------------- */
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("is-shown"); io.unobserve(e.target); }
  }), { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });

  /* ---------------- back button / swipe-back closes overlays ----------------
     Opening the quick view, sample list or menu adds a history entry, so Android's back button,
     iOS Safari's swipe-back and the browser back button close the overlay instead of leaving the page. */
  const overlays = []; // open overlays, newest last
  const isOpen = name => overlays.some(o => o.name === name);
  function overlayOpened(name, close) {
    overlays.push({ name, close });
    history.pushState({ moduOverlay: name, n: overlays.length }, "");
  }
  function overlayClose(name) { // close buttons: step back through history; popstate does the closing
    const top = overlays[overlays.length - 1];
    if (top && top.name === name && history.state && history.state.moduOverlay === name) { history.back(); return true; }
    const i = overlays.findIndex(o => o.name === name); if (i >= 0) overlays.splice(i, 1);
    return false;
  }
  addEventListener("popstate", () => { const top = overlays.pop(); if (top) top.close(); });
  if (history.state && history.state.moduOverlay) history.replaceState(null, ""); // reloaded while an overlay was open

  /* ---------------- image loading: cache, background queue, feedback ----------------
     Works from file:// too (plain Image objects, no fetch).
     1. loader waits only for what the first screen needs (first hero photo + 3 collection covers)
     2. everything else is preloaded in the background, 4 at a time, in priority order
     3. a thin top bar + "Loading images n / total" pill show while that runs
     4. every picture shows a shimmer placeholder until its own photo has arrived */
  const IMG = new Map(), READY = new Set(), LOADING = new Set();
  let userBusy = 0; // loads the visitor is waiting on right now (quick view, visualiser)
  function loadImg(src, user) {
    if (!src) return Promise.resolve(false);
    if (IMG.has(src)) return IMG.get(src);
    if (user) userBusy++;
    const pr = new Promise(res => {
      const i = new Image(); LOADING.add(i); // hold a reference so the browser cannot drop the request
      i.onload = () => { LOADING.delete(i); res(true); }; i.onerror = () => { LOADING.delete(i); res(false); };
      i.src = src;
    }).then(ok => {
      if (user) { userBusy--; pump(); }
      if (ok) READY.add(src); else IMG.delete(src); // failed: allow a retry later
      const d = DEF.get(src); if (d) { DEF.delete(src); d(ok); }
      return ok;
    });
    IMG.set(src, pr);
    return pr;
  }
  const conn = navigator.connection || {};
  const slowNet = !!(conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ""));
  const Q = [], DEF = new Map(); let qOpen = false, qActive = 0, qDone = 0, qTotal = 0, qStart = 0;
  // add to the background queue; front = move to the head of the line (something visible now)
  function preload(srcs, front) {
    const list = [...new Set(srcs)].filter(s => s && !IMG.has(s)); // skip loaded / already loading
    const fresh = list.filter(s => !Q.includes(s));
    if (front) { list.forEach(s => { const i = Q.indexOf(s); if (i >= 0) Q.splice(i, 1); }); Q.unshift(...list); }
    else Q.push(...fresh);
    if (!fresh.length) return pump();
    qTotal += fresh.length;
    if (!qStart && qOpen) { qStart = performance.now(); setTimeout(bgProgress, 1600); }
    pump();
  }
  // promise for a picture that waits its turn in the queue (nothing starts before the loader is done)
  function want(src) {
    if (IMG.has(src)) return IMG.get(src);
    const pr = new Promise(res => { const old = DEF.get(src); DEF.set(src, ok => { old && old(ok); res(ok); }); });
    preload([src], qOpen);
    return pr;
  }
  function openQueue() { qOpen = true; qStart = performance.now(); setTimeout(bgProgress, 1600); pump(); }
  function pump() {
    if (!qOpen) return;
    const limit = userBusy ? 1 : 4; // step aside while the visitor waits for something
    while (qActive < limit && Q.length) {
      const s = Q.shift(); qActive++;
      loadImg(s).then(() => { qActive--; qDone++; bgProgress(); pump(); });
    }
  }
  function bgProgress() {
    const bar = $("#bgBar"), pill = $("#bgPill");
    const busy = qTotal > 0 && qDone < qTotal;
    bar.style.transform = `scaleX(${qTotal ? (qDone / qTotal).toFixed(3) : 0})`;
    bar.parentElement.classList.toggle("is-on", busy);
    if (busy) {
      $("span", pill).textContent = t("load.bg", { n: qDone, total: qTotal });
      if (performance.now() - qStart > 1500) pill.classList.add("is-on"); // quick batches stay silent
    } else if (qTotal) {
      pill.classList.remove("is-on"); qDone = qTotal = qStart = 0;
    }
  }
  // <img> tags: load/error do not bubble, so listen in the capture phase
  function markImg(img) {
    const ok = img.naturalWidth > 0;
    img.classList.remove("is-loaded", "is-error");
    img.classList.add(ok ? "is-loaded" : "is-error");
    const box = img.closest(".ph");
    if (box && !img.classList.contains("alt")) setPh(box, ok);
  }
  ["load", "error"].forEach(ev => document.addEventListener(ev, e => {
    if (e.target.tagName === "IMG" && e.target.id !== "qvImg") markImg(e.target);
  }, true));
  const settleImgs = root => $$("img:not(.is-loaded):not(.is-error)", root).forEach(i => i.complete && i.getAttribute("src") && markImg(i));
  function setPh(el, ok) {
    el.classList.remove("is-loaded", "is-error");
    el.classList.add(ok ? "is-loaded" : "is-error");
    if (ok) delete el.dataset.err; else el.dataset.err = t("load.err");
  }
  // background-image elements: shimmer, then fade the photo in
  function bgImg(el, src, now) {
    if (!el || !src) return Promise.resolve(false);
    el.dataset.want = src;
    if (READY.has(src)) { el.style.backgroundImage = `url('${src}')`; setPh(el, true); return Promise.resolve(true); }
    el.classList.remove("is-loaded", "is-error");
    return (now ? loadImg(src) : want(src)).then(ok => {
      if (el.dataset.want !== src) return ok; // a newer picture was asked for meanwhile
      if (ok) el.style.backgroundImage = `url('${src}')`;
      setPh(el, ok); return ok;
    });
  }

  /* ---------------- loader ---------------- */
  function runLoader(done) {
    const imgs = [DATA.hero[0] && DATA.hero[0].img, ...CATS.map(c => DATA.covers[c])].filter(Boolean);
    let loaded = 0, shown = 0, finished = false;
    const total = Math.max(imgs.length, 1);
    const countEl = $("#loadCount");
    const tick = () => {
      const target = Math.round((loaded / total) * 100);
      shown += Math.max(0.6, (target - shown) * 0.12);
      shown = Math.min(shown, target);
      countEl.textContent = Math.round(shown);
      if (shown >= 100) return setTimeout(finish, 250);
      requestAnimationFrame(tick);
    };
    const finish = () => {
      if (finished) return; finished = true; openQueue();
      $(".loader").classList.add("is-done"); document.body.classList.remove("is-loading"); done();
    };
    if (!imgs.length) return finish();
    imgs.forEach(src => loadImg(src).then(() => loaded++));
    setTimeout(() => (loaded = total), 6000); // never block longer than 6 s: the rest shows shimmers
    requestAnimationFrame(tick);
  }
  function startBackground() {
    const first = P.filter(p => p.cat === "floor" && p.tex).map(p => p.tex.thumb || p.imgs[0].t);
    const vzTex = [vz.floor, vz.wall, vz.acoustic].map(id => byId[id] && texOf(byId[id]).img);
    // must-have, in page order: rest of the hero, first page of the showroom, the visualiser room
    preload([...DATA.hero.slice(1).map(h => h.img), ...$$("#grid .card__media img:not(.alt)").map(i => i.getAttribute("src")),
      ...vzTex, ...first, contactSrc], true);
    want(contactSrc).then(ok => ok && ($("#contactBg").style.backgroundImage = `url('${contactSrc}')`));
    const decor = decorList[0]; if (decor) { decorSrc = texOf(decor).img; want(decorSrc).then(ok => ok && setDecor()); }
    preload(decorList.map(p => texOf(p).img));
    if (slowNet) return; // data saver / 2G: everything else loads only when scrolled to
    preload(P.map(p => p.imgs[0].t)); // every card thumbnail, so filters and "Show more" are instant
    if (innerWidth < 640) return;     // phones stop here (~12 MB); desktops also warm hover photos and textures
    preload([...P.filter(p => p.tex).map(p => p.tex.thumb || p.imgs[0].t), ...P.filter(p => p.imgs[1]).map(p => p.imgs[1].t),
      ...P.filter(p => p.tex).map(p => texOf(p).img)]);
  }

  /* ---------------- hero slideshow ---------------- */
  let heroI = -1, heroTimer;
  function buildHero() {
    const m = $("#heroMedia");
    m.innerHTML = DATA.hero.map(() => `<div class="hero__slide ph ph--dark"></div>`).join("");
    $$(".hero__slide", m).forEach((s, i) => bgImg(s, DATA.hero[i].img));
    nextHero();
  }
  const heroBad = new Set();
  function nextHero(tries = 0) {
    const slides = $$(".hero__slide");
    if (!slides.length || tries >= slides.length) return;
    const n = (heroI + 1) % slides.length, src = DATA.hero[n].img;
    if (heroBad.has(n)) { heroI = n; return nextHero(tries + 1); }
    if (!READY.has(src) && heroI >= 0) {
      // next photo not here yet: keep the current one and pulse the progress line until it arrives
      const bar = $("#heroBar"); bar.classList.remove("is-run"); bar.classList.add("is-wait");
      clearTimeout(heroTimer);
      loadImg(src).then(ok => { bar.classList.remove("is-wait"); if (!ok) { heroBad.add(n); heroI = n; } nextHero(ok ? tries : tries + 1); });
      return;
    }
    const prev = $(".hero__slide.is-in");
    heroI = n;
    slides.forEach(s => s.classList.remove("is-out"));
    if (prev && prev !== slides[heroI]) { prev.classList.remove("is-in"); prev.classList.add("is-out"); }
    void slides[heroI].offsetWidth;
    slides[heroI].classList.add("is-in");
    $("#heroIdx").textContent = String(heroI + 1).padStart(2, "0") + " / " + String(slides.length).padStart(2, "0");
    $("#heroName").textContent = DATA.hero[heroI].title;
    const bar = $("#heroBar"); bar.classList.remove("is-run"); void bar.offsetWidth; bar.classList.add("is-run");
    clearTimeout(heroTimer); heroTimer = setTimeout(nextHero, 7000);
  }

  /* ---------------- marquee ---------------- */
  function buildMarquee() {
    const items = t("marquee");
    const row = items.map(s => `<span>${s}</span>`).join("");
    $("[data-i18n-marquee]").innerHTML = row + row;
  }

  /* ---------------- collections ---------------- */
  function buildCollections() {
    $("#colGrid").innerHTML = CATS.map((c, i) => {
      const n = P.filter(p => p.cat === c).length;
      return `<a class="col-card reveal" href="#showroom" data-cat="${c}" data-cursor="${t("col.explore")}">
        <div class="col-card__img ph"></div>
        <span class="col-card__n">0${i + 1}</span>
        <h3>${t("cat." + c)}</h3><p>${t("catd." + c)}</p>
        <div class="col-card__go"><span>${t("col.explore")} →</span><b>${n} ${t("col.items")}</b></div></a>`;
    }).join("");
    $$(".col-card").forEach((el, i) => { el.style.transitionDelay = `${i * 0.12}s`; io.observe(el); bgImg($(".col-card__img", el), DATA.covers[CATS[i]], true); });
  }
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-cat],[data-filter-link]");
    if (!a) return;
    setCat(a.dataset.cat || a.dataset.filterLink);
  });

  /* ---------------- anatomy ----------------
     One row per layer, top (UV) to bottom (underlay): a 3D plate with its number printed on it,
     and the name + description right next to it. Scrolling explodes the stack apart. */
  let decorSrc = "";
  const setDecor = () => { const d = $('.layer[data-k="2"] .plate'); if (d) d.style.backgroundImage = `url('${decorSrc}')`; decorTone(); };
  /* 03 decor film: cycles through real wood and stone textures from the product photos */
  let decorList = [], decorI = 0, decorT = null;
  const lum = p => { const h = (p.rgb || "#888888").replace("#", ""); return parseInt(h.slice(0, 2), 16) * .3 + parseInt(h.slice(2, 4), 16) * .59 + parseInt(h.slice(4, 6), 16) * .11; };
  // CFG.decorPicks (hand-picked, most grain, light/dark alternating); fallback: the 10 most textured floor/wall designs
  // from data/grain.js, split into light and dark halves and interleaved so the colour changes every time
  function pickDecors() {
    decorList = (CFG.decorPicks || []).map(id => byId[id]).filter(p => p && p.tex);
    if (decorList.length >= 2) return;
    const G = window.MODU_GRAIN || {};
    const top = P.filter(p => p.cat !== "acoustic" && p.tex).sort((x, y) => (G[y.id] || 0) - (G[x.id] || 0)).slice(0, 10).sort((x, y) => lum(y) - lum(x));
    const light = top.slice(0, 5), dark = top.slice(5);
    decorList = light.flatMap((p, k) => [p, dark[k]]).filter(Boolean);
  }
  // light texture -> dark words on it, dark texture -> light words (phones print the text on the plate)
  function decorTone(p) {
    p = p || decorList[decorI]; const li = $('.layer[data-k="2"]');
    if (li && p) li.classList.toggle("is-light", lum(p) > 130);
  }
  function decorName() {
    const el = $(".layer__now"), p = decorList[decorI];
    if (el && p) el.textContent = `${t("ana.showing")} ${nameOf(p)}${p.code ? " · " + p.code : ""}`;
  }
  function decorTick() {
    const plate = $('.layer[data-k="2"] .plate'); if (!plate || decorList.length < 2) return;
    const n = (decorI + 1) % decorList.length, src = texOf(decorList[n]).img;
    want(src).then(ok => {
      if (!ok) { decorI = n; return; }
      // texture and its name crossfade together: name fades out, swaps at the midpoint, fades back in
      const fx = $(".fx", plate), now = $(".layer__now"); fx.style.backgroundImage = `url('${src}')`; fx.classList.add("is-in");
      if (now) now.classList.add("is-out");
      setTimeout(() => { decorI = n; decorName(); decorTone(); if (now) now.classList.remove("is-out"); }, 480);
      setTimeout(() => { plate.style.backgroundImage = `url('${src}')`; fx.classList.remove("is-in"); }, 950);
    });
  }
  /* layer drawings (SVG in the plate's own plane) */
  // 04 core: atom lattice that a pressure wave lights up but cannot dent. CFG.coreLattice: "hex" (honeycomb) or "triangle"
  function latticeSVG(kind) {
    const W = 310, H = 100, hit = [205, 50], pts = new Map(), bonds = new Set();
    const key = (x, y) => `${Math.round(x * 2) / 2},${Math.round(y * 2) / 2}`;
    const add = (v1, v2) => { const k1 = key(...v1), k2 = key(...v2); pts.set(k1, v1); pts.set(k2, v2); bonds.add(k1 < k2 ? k1 + "|" + k2 : k2 + "|" + k1); };
    if (kind === "triangle") {
      const sp = 22, list = [];
      for (let r = 0; r * sp * 0.866 <= H + sp; r++) for (let c = -1; c * sp <= W + sp; c++) list.push([c * sp + (r % 2 ? sp / 2 : 0), r * sp * 0.866]);
      list.forEach((v, i) => list.slice(i + 1).forEach(w => { if (Math.hypot(w[0] - v[0], w[1] - v[1]) < sp * 1.05) add(v, w); }));
    } else {
      const sd = 12, cw = sd * 1.5, ch = sd * Math.sqrt(3); // flat-top hexagons
      for (let c = -1; c * cw <= W + sd; c++) for (let r = -1; r * ch <= H + ch; r++) {
        const cx = c * cw, cy = r * ch + (Math.abs(c % 2) ? ch / 2 : 0);
        const vs = [0, 1, 2, 3, 4, 5].map(k => [cx + sd * Math.cos(k * Math.PI / 3), cy + sd * Math.sin(k * Math.PI / 3)]);
        vs.forEach((v, k) => add(v, vs[(k + 1) % 6]));
      }
    }
    let path = "", atoms = "", i = 0;
    bonds.forEach(bk => { const [k1, k2] = bk.split("|"), v1 = pts.get(k1), v2 = pts.get(k2); path += `M${v1[0].toFixed(1)} ${v1[1].toFixed(1)}L${v2[0].toFixed(1)} ${v2[1].toFixed(1)}`; });
    pts.forEach(([x, y]) => {
      if (x < -6 || x > W + 6 || y < -6 || y > H + 6) return;
      const d = (Math.hypot(x - hit[0], y - hit[1]) / 2500).toFixed(3), j = (-(i++ * 0.137) % 0.5).toFixed(2);
      atoms += `<circle class="at" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${kind === "triangle" ? 3.4 : 2.8}" style="animation-delay:${j}s,${d}s"/>`;
    });
    return `<svg class="lat lat--${kind === "triangle" ? "tri" : "hex"}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g class="lat__g">` +
      `<path class="bond" d="${path}"/>${atoms}</g><circle class="imp" cx="${hit[0]}" cy="${hit[1]}" r="12"/></svg>`;
  }
  const LATTICE = latticeSVG(CFG.coreLattice === "triangle" ? "triangle" : "hex");
  // 05 underlay: shoe prints walk across in one direction; each fades as the next lands, its sound rings die out fast
  const STEPS = [[46, 64, 1], [116, 38, -1], [186, 64, 1], [256, 38, -1]], STEP_T = 0.8;
  const FOOTSTEPS = (() => {
    const shoe = m => `<g transform="scale(1 ${m})"><path class="sole" d="M-2 -9C8 -11 22 -10.5 27 -4.5C30 0 28.5 6 22 8C14 10.5 4 10 -2 8.5Q-4 0 -2 -9Z"/>` +
      `<path class="sole" d="M-27 -6.5C-22 -8.5 -14 -8.5 -11 -6.5L-11 6.5C-14 8.5 -22 8.5 -27 6.5C-29.5 3 -29.5 -3 -27 -6.5Z"/>` +
      `<path class="tread" d="M3 -8.5V8.5M8 -9.5V9.5M13 -9.5V9.5M18 -9V9M23 -6V6M-24 -5.5V5.5M-19 -7V7M-14 -7V7"/></g>`;
    return `<svg class="steps" viewBox="0 0 310 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">` + STEPS.map(([x, y, m], n) =>
      `<g class="ring" style="--dl:${(n * STEP_T).toFixed(1)}s" transform="translate(${x} ${y})"><circle r="34"/><circle r="34"/><circle r="34"/></g>` +
      `<g class="foot" style="--dl:${(n * STEP_T).toFixed(1)}s" transform="translate(${x} ${y}) scale(1.25)">${shoe(m)}</g>`).join("") + `</svg>`;
  })();
  // front edge of the underlay in thin slices, so it dents only where a shoe lands (nearer steps dent deeper)
  const SQUEEZE_EDGE = (() => {
    const N = 48; let out = "";
    for (let k = 0; k < N; k++) {
      const x = (k + 0.5) / N * 310; let best = null;
      STEPS.forEach(([sx, sy], n) => { const a = Math.exp(-((x - sx) ** 2) / (2 * 20 ** 2)) * (sy > 50 ? 1 : 0.55); if (!best || a > best[0]) best = [a, n]; });
      out += `<b style="--a:${best[0].toFixed(2)};--dl:${(best[1] * STEP_T).toFixed(1)}s"></b>`;
    }
    return `<i class="edge edge--seg">${out}</i>`;
  })();
  function buildLayers() {
    const L = t("layers");
    if (!decorList.length) pickDecors();
    $("#layers").innerHTML = L.map(([b, s], i) => `<li class="layer" data-k="${i}" style="--i:${i}">
      <div class="layer__plate" aria-hidden="true"><div class="plate"><i class="fx">${i === 3 ? LATTICE : i === 4 ? FOOTSTEPS : ""}</i><span class="plate__n">0${i + 1}</span>${i === 4 ? SQUEEZE_EDGE : '<i class="edge"></i>'}<i class="edge edge--r"></i></div></div>
      <div class="layer__txt"><span class="layer__n">0${i + 1}</span><div><b>${b}</b><small>${s}</small>${i === 2 ? '<em class="layer__now"></em>' : ""}</div></div></li>`).join("");
    const cur = decorList[decorI]; if (cur && READY.has(texOf(cur).img)) { decorSrc = texOf(cur).img; setDecor(); } else if (decorSrc && READY.has(decorSrc)) setDecor();
    decorTone();
    decorName();
  }
  function anatomyScroll() {
    const sec = $("#anatomy"), r = sec.getBoundingClientRect();
    const pinned = innerWidth > 900 && innerHeight > 620;
    // pinned (desktop): explode during the first 60% of the pinned scroll; phones: while the section scrolls into view
    let p = pinned ? -r.top / Math.max(1, r.height - innerHeight) / 0.6 : (innerHeight - r.top) / (innerHeight * 0.75);
    p = Math.min(1, Math.max(0, p));
    const e = 1 - Math.pow(1 - p, 3);
    const L = $("#layers"), row = L.firstElementChild;
    L.style.setProperty("--e", e.toFixed(3));
    const live = e > 0.6 && r.bottom > 0 && r.top < innerHeight; // per-layer animations only while opened and on screen
    L.classList.toggle("is-live", live);
    if (live && !decorT && !reduce) decorT = setInterval(decorTick, 3800);
    if (!live && decorT) { clearInterval(decorT); decorT = null; }
    if (row) L.style.setProperty("--rh", row.offsetHeight + "px");
  }
  let counted = false;
  function countUp() {
    if (counted) return; counted = true;
    $$("[data-count]").forEach(el => {
      const end = parseFloat(el.dataset.count), dec = +el.dataset.dec || 0, t0 = performance.now();
      const step = now => {
        const k = Math.min(1, (now - t0) / 1600), v = end * (1 - Math.pow(1 - k, 3));
        el.textContent = v.toFixed(dec); if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }
  new IntersectionObserver(es => es.forEach(e => e.isIntersecting && countUp()), { threshold: 0.3 }).observe($(".stats"));

  /* ---------------- showroom grid ---------------- */
  const state = { cat: "all", tag: null, q: "", shown: 0 };
  const PAGE = () => (innerWidth < 640 ? 10 : 16);
  function filtered() {
    const q = state.q.trim().toLowerCase();
    return P.filter(p => (state.cat === "all" || p.cat === state.cat) &&
      (!state.tag || p.tags.includes(state.tag)) &&
      (!q || [p.title, nameOf(p), p.code, famOf(p), I18N.en["fam." + p.fam], ...p.tags.map(x => t("tag." + x) + " " + I18N.en["tag." + x]), t("cat." + p.cat), I18N.en["cat." + p.cat]].join(" ").toLowerCase().includes(q)));
  }
  function buildFilters() {
    $("#catFilters").innerHTML = ["all", ...CATS].map(c => {
      const n = c === "all" ? P.length : P.filter(p => p.cat === c).length;
      return `<button class="chip ${state.cat === c ? "is-on" : ""}" data-c="${c}" role="tab" aria-selected="${state.cat === c}">${t("cat." + c)} <sup>${n}</sup></button>`;
    }).join("");
    const pool = P.filter(p => state.cat === "all" || p.cat === state.cat);
    const freq = {}; pool.forEach(p => p.tags.forEach(g => (freq[g] = (freq[g] || 0) + 1)));
    const tags = Object.keys(freq).sort((a, b) => freq[b] - freq[a]); // most common styles first
    // long lists (all categories) show the top 5 plus a "+N more" chip instead of scrolling sideways
    const FEW = 5, long = tags.length > FEW + 1;
    let shown = long && !state.tagsAll ? tags.slice(0, FEW) : tags;
    if (state.tag && !shown.includes(state.tag)) shown = [...shown, state.tag];
    $("#tagFilters").innerHTML = tags.length > 1 ? shown.map(g => `<button class="chip ${state.tag === g ? "is-on" : ""}" data-g="${g}">${t("tag." + g)}</button>`).join("") +
      (long ? `<button class="chip chip--more" data-more>${state.tagsAll ? t("sr.less") : t("sr.moretags", { n: tags.length - shown.length })}</button>` : "") : "";
  }
  $("#catFilters").addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (b) setCat(b.dataset.c, false); });
  $("#tagFilters").addEventListener("click", e => {
    if (e.target.closest("[data-more]")) { state.tagsAll = !state.tagsAll; buildFilters(); return; }
    const b = e.target.closest("[data-g]"); if (!b) return;
    state.tag = state.tag === b.dataset.g ? null : b.dataset.g; buildFilters(); renderGrid(true);
  });
  let qTimer;
  $("#search").addEventListener("input", e => { clearTimeout(qTimer); qTimer = setTimeout(() => { state.q = e.target.value; renderGrid(true); }, 160); });
  function setCat(c, scroll = true) {
    if (!c) return;
    state.cat = c; state.tag = null; state.tagsAll = false; buildFilters(); renderGrid(true);
    if (scroll) $("#showroom").scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  }
  function cardHTML(p) {
    const a = p.imgs[0], b = p.imgs[1];
    const inS = samples.includes(p.id);
    return `<article class="card" data-id="${p.id}" data-cursor="${t("card.view")}" tabindex="0" aria-label="${esc(nameOf(p))}">
      <div class="card__media ph"><img src="${a.t}" alt="${esc(nameOf(p) + " " + p.code)}" loading="lazy" decoding="async">${b ? `<img class="alt" src="${b.t}" alt="" loading="lazy" decoding="async">` : ""}
      <button class="card__add ${inS ? "is-added" : ""}" data-add="${p.id}">${inS ? t("card.added") : t("card.add")}</button></div>
      <div class="card__body"><div><h3 class="card__title"><i class="dot" style="background:${p.rgb}"></i>${esc(nameOf(p))}</h3><div class="card__cat">${esc(p.code || t("cat." + p.cat))}</div><div class="card__fam">${esc(famOf(p))}</div></div>
      <span class="card__count">${t("card.imgs", { n: p.imgs.length })}</span></div></article>`;
  }
  function renderGrid(reset) {
    const list = filtered(), g = $("#grid");
    if (reset) { state.shown = 0; g.innerHTML = ""; }
    const next = list.slice(state.shown, state.shown + PAGE());
    state.shown += next.length;
    g.insertAdjacentHTML("beforeend", next.map(cardHTML).join(""));
    if (!list.length) g.innerHTML = `<p class="empty">${t("sr.none")}</p>`;
    $$(".card:not(.is-shown)", g).forEach((c, i) => { c.style.transitionDelay = `${(i % 4) * 0.07}s`; io.observe(c); });
    settleImgs(g);
    $("#resultCount").textContent = t("sr.count", { n: list.length });
    $(".grid-more").hidden = state.shown >= list.length;
  }
  $("#loadMore").addEventListener("click", () => renderGrid(false));
  $("#grid").addEventListener("click", e => {
    const add = e.target.closest("[data-add]");
    if (add) { e.stopPropagation(); toggleSample(add.dataset.add); return; }
    const c = e.target.closest(".card"); if (c) openQV(c.dataset.id);
  });
  $("#grid").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.classList.contains("card")) openQV(e.target.dataset.id); });

  /* ---------------- quick view ---------------- */
  let qvP = null, qvI = 0, lastFocus = null;
  function openQV(id) {
    qvP = byId[id]; if (!qvP) return; qvI = 0; lastFocus = document.activeElement;
    const qv = $("#qv");
    $("#qvCat").textContent = t("cat." + qvP.cat);
    $("#qvTitle").textContent = nameOf(qvP);
    $("#qvTags").innerHTML = [qvP.code && `<span class="code">${esc(qvP.code)}</span>`, `<span>${esc(famOf(qvP))}</span>`, ...qvP.tags.map(g => `<span>${t("tag." + g)}</span>`)].filter(Boolean).join("");
    $("#qvDesc").textContent = t("famd." + qvP.fam);
    $("#qvSrc").href = qvP.url; $("#qvSrc").hidden = !CFG.showManufacturerLink;
    const cols = qvP.colors || [];
    $("#qvColorsWrap").hidden = !cols.length;
    $("#qvColors").innerHTML = cols.map((c, i) => c.t
      ? `<button class="sw-c" data-ci="${i}" title="${esc(c.code)}"><img class="ph-img" src="${c.t}" alt="${esc(c.code)}" loading="lazy"><span>${esc(c.code)}</span></button>`
      : `<span class="sw-code">${esc(c.code)}</span>`).join("");
    const specs = qvP.specs || [];
    $("#qvSpecsWrap").hidden = !specs.length;
    $("#qvSpecs").innerHTML = specs.map(([k, v]) => { const key = "spec." + k.trim().replace(/:$/, "").toLowerCase(), lab = t(key);
      return `<div><dt>${esc(lab === key ? k : lab)}</dt><dd>${esc(v)}</dd></div>`; }).join("");
    $("#qvThumbs").innerHTML = qvP.imgs.map((im, i) => `<button data-i="${i}" aria-label="Image ${i + 1}"><img class="ph-img" src="${im.t}" alt="" loading="lazy"></button>`).join("");
    settleImgs($("#qv"));
    preload(qvP.imgs.map(im => im.f), true); // the other large photos of this design, next in line
    showQVImg(0); syncQVAdd(); $("#qvTry").hidden = !qvP.tex;
    clearTimeout(qvHideT); $(".qv__panel").scrollTop = 0;
    qv.hidden = false; document.body.classList.add("no-scroll");
    requestAnimationFrame(() => qv.classList.add("is-open"));
    $(".qv__close", qv).focus({ preventScroll: true });
    if (!isOpen("qv")) overlayOpened("qv", closeQVNow);
  }
  let qvHideT;
  const closeQV = () => overlayClose("qv") || closeQVNow();
  function closeQVNow() {
    const qv = $("#qv"); qv.classList.remove("is-open"); $("#qvZoom").classList.remove("is-zoom");
    document.body.classList.remove("no-scroll");
    clearTimeout(qvHideT); qvHideT = setTimeout(() => (qv.hidden = true), 450);
    lastFocus && lastFocus.focus && lastFocus.focus({ preventScroll: true });
  }
  function showQVImg(i) {
    qvI = (i + qvP.imgs.length) % qvP.imgs.length;
    qvShow(qvP.imgs[qvI].f, nameOf(qvP));
    $$("#qvThumbs button").forEach((b, k) => b.classList.toggle("is-on", k === qvI));
    const on = $(`#qvThumbs button[data-i="${qvI}"]`); on && on.scrollIntoView({ block: "nearest", inline: "center" });
    $("#qvZoom").classList.remove("is-zoom");
    const multi = qvP.imgs.length > 1; $("#qvPrev").hidden = $("#qvNext").hidden = !multi;
  }
  let qvTok = 0;
  function qvShow(src, alt) {
    const img = $("#qvImg"), z = $("#qvZoom"), tok = ++qvTok;
    delete z.dataset.err;
    if (!READY.has(src)) { img.style.opacity = 0; z.classList.add("is-busy"); } // spinner while the large photo loads
    loadImg(src, true).then(ok => {
      if (tok !== qvTok) return; // visitor already moved on to another photo
      z.classList.remove("is-busy");
      if (!ok) { img.style.opacity = 0; z.dataset.err = t("load.err"); return; }
      img.src = src; img.alt = alt; img.style.opacity = 1;
    });
  }
  function syncQVAdd() {
    if (!qvP) return; const b = $("#qvAdd"), on = samples.includes(qvP.id);
    b.textContent = on ? t("qv.added") : t("qv.add"); b.classList.toggle("is-added", on);
  }
  $("#qvThumbs").addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) showQVImg(+b.dataset.i); });
  $("#qvColors").addEventListener("click", e => {
    const b = e.target.closest("[data-ci]"); if (!b) return;
    const c = qvP.colors[+b.dataset.ci];
    qvShow(c.f, c.code);
    $$("#qvColors .sw-c").forEach(x => x.classList.toggle("is-on", x === b));
    $$("#qvThumbs button").forEach(x => x.classList.remove("is-on"));
    $("#qvZoom").classList.remove("is-zoom");
    if (innerWidth <= 900) $(".qv__panel").scrollTo({ top: 0, behavior: "smooth" });
  });
  $("#qvPrev").addEventListener("click", () => showQVImg(qvI - 1));
  $("#qvNext").addEventListener("click", () => showQVImg(qvI + 1));
  $$("#qv [data-close]").forEach(b => b.addEventListener("click", closeQV));
  $("#qvAdd").addEventListener("click", () => toggleSample(qvP.id));
  $("#qvTry").addEventListener("click", () => {
    const p = qvP; closeQV();
    if (!p.tex) { toast(t("vz.notex")); return; }
    if (p.cat === "floor") vz.floor = p.id; else if (p.cat === "wall") vz.wall = p.id; else vz.acoustic = p.id;
    vzSlot = p.cat === "floor" ? "floor" : p.cat; renderVzPanel(); applyRoom();
    setTimeout(() => $("#visualiser").scrollIntoView({ behavior: reduce ? "auto" : "smooth" }), 300);
  });
  // zoom: mouse follows; touch tap toggles + drag pans
  const zoom = $("#qvZoom");
  const setOrigin = (x, y) => {
    const r = zoom.getBoundingClientRect();
    $("#qvImg").style.transformOrigin = `${((x - r.left) / r.width) * 100}% ${((y - r.top) / r.height) * 100}%`;
  };
  if (finePointer) {
    zoom.addEventListener("mouseenter", () => zoom.classList.add("is-zoom"));
    zoom.addEventListener("mouseleave", () => zoom.classList.remove("is-zoom"));
    zoom.addEventListener("mousemove", e => setOrigin(e.clientX, e.clientY));
  } else {
    let sx = 0, moved = false;
    zoom.addEventListener("touchstart", e => { sx = e.touches[0].clientX; moved = false; }, { passive: true });
    zoom.addEventListener("touchmove", e => {
      moved = true; const tt = e.touches[0];
      if (zoom.classList.contains("is-zoom")) { e.preventDefault(); setOrigin(tt.clientX, tt.clientY); }
    }, { passive: false });
    zoom.addEventListener("touchend", e => {
      const dx = e.changedTouches[0].clientX - sx;
      if (!zoom.classList.contains("is-zoom") && Math.abs(dx) > 50) return showQVImg(qvI + (dx < 0 ? 1 : -1));
      if (!moved) { const tt = e.changedTouches[0]; setOrigin(tt.clientX, tt.clientY); zoom.classList.toggle("is-zoom"); }
    });
  }

  function swipeClose(panel, axis, close, skip) {
    let s0 = null, d = 0;
    panel.addEventListener("touchstart", e => {
      if (innerWidth > 900 || (skip && skip(e))) { s0 = null; return; }
      const tt = e.touches[0]; s0 = [tt.clientX, tt.clientY]; d = 0;
    }, { passive: true });
    panel.addEventListener("touchmove", e => {
      if (!s0) return;
      const tt = e.touches[0], dx = tt.clientX - s0[0], dy = tt.clientY - s0[1];
      d = axis === "y" ? dy : dx;
      const other = axis === "y" ? Math.abs(dx) : Math.abs(dy);
      if (d <= 0 || other > Math.abs(d) || (axis === "y" && panel.scrollTop > 0)) { d = 0; panel.style.transform = ""; return; }
      panel.style.transition = "none";
      panel.style.transform = axis === "y" ? `translateY(${d}px)` : `translateX(${d}px)`;
    }, { passive: true });
    panel.addEventListener("touchend", () => {
      if (!s0) return; s0 = null;
      panel.style.transition = ""; panel.style.transform = "";
      if (d > 110) close();
    });
  }
  swipeClose($(".qv__panel"), "y", () => closeQV(), e => $(".qv__panel").scrollTop > 0 || !!e.target.closest(".qv__zoom.is-zoom,.qv__thumbs,.qv__colors"));

  /* ---------------- samples ---------------- */
  let samples = JSON.parse(localStorage.getItem("modu.samples") || "[]").filter(id => byId[id]);
  const MAX = CFG.maxSamples || 8;
  function toggleSample(id) {
    const i = samples.indexOf(id);
    if (i >= 0) { samples.splice(i, 1); toast(t("sm.removed")); }
    else {
      if (samples.length >= MAX) return toast(t("sm.full", { n: MAX }));
      samples.push(id); toast(`${t("sm.added")} · ${nameOf(byId[id])}`);
      const b = $("#sampleCount"); b.classList.remove("is-pop"); void b.offsetWidth; b.classList.add("is-pop");
    }
    localStorage.setItem("modu.samples", JSON.stringify(samples));
    renderSamples(); syncQVAdd();
    $$(`[data-add="${id}"]`).forEach(b => { const on = samples.includes(id); b.classList.toggle("is-added", on); b.textContent = on ? t("card.added") : t("card.add"); });
  }
  function renderSamples() {
    $("#sampleCount").textContent = samples.length;
    $("#sampleList").innerHTML = samples.map(id => {
      const p = byId[id];
      return `<li><img class="ph-img" src="${p.imgs[0].t}" alt=""><div><b>${esc(nameOf(p))}</b><small>${esc([p.code, t("cat." + p.cat)].filter(Boolean).join(" · "))}</small></div><button data-rm="${id}" aria-label="Remove">×</button></li>`;
    }).join("");
    $("#sampleEmpty").hidden = samples.length > 0;
    settleImgs($("#sampleList"));
  }
  $("#sampleList").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (b) toggleSample(b.dataset.rm); });
  const drawer = $("#drawer");
  const openDrawer = () => {
    const fromMenu = isOpen("menu");
    if (fromMenu) closeMenuNow(true); // opened from the menu: the drawer takes over the menu's history entry
    drawer.classList.add("is-open"); drawer.setAttribute("aria-hidden", "false"); document.body.classList.add("no-scroll");
    if (isOpen("drawer")) return;
    if (fromMenu) { overlays.push({ name: "drawer", close: closeDrawerNow }); history.replaceState({ moduOverlay: "drawer", n: overlays.length }, ""); }
    else overlayOpened("drawer", closeDrawerNow);
  };
  const closeDrawerNow = () => { drawer.classList.remove("is-open"); drawer.setAttribute("aria-hidden", "true"); document.body.classList.remove("no-scroll"); };
  const closeDrawer = () => overlayClose("drawer") || closeDrawerNow();
  swipeClose($(".drawer__panel"), "x", () => closeDrawer(), e => !!e.target.closest("input,textarea"));
  $("#openSamples").addEventListener("click", openDrawer);
  $$("[data-open-samples]").forEach(b => b.addEventListener("click", openDrawer));
  $$("[data-close-drawer]").forEach(b => b.addEventListener("click", closeDrawer));
  $("#sampleForm").addEventListener("submit", e => {
    e.preventDefault();
    if (!samples.length) return toast(t("sm.needone"));
    const f = new FormData(e.target);
    const lines = samples.map((id, i) => { const p = byId[id]; return `${i + 1}. ${nameOf(p)}${p.code ? " — " + p.code : ""} (${famOf(p)})`; });
    const body = [`${t("sm.name")}: ${f.get("name")}`, `${t("sm.email")}: ${f.get("email")}`, `${t("sm.phone")}: ${f.get("phone") || "-"}`, "",
      ...lines, "", f.get("note") || ""].join("\n");
    location.href = `mailto:${CFG.email}?subject=${encodeURIComponent(t("sm.subject") + " — ModuHome")}&body=${encodeURIComponent(body)}`;
  });

  /* ---------------- visualiser ---------------- */
  const pick = (c, pref) => ((pref && P.find(p => p.id === pref && p.tex)) || P.find(p => p.cat === c && p.tex) || {}).id;
  const vz = { floor: pick("floor", "dn2066-29b"), wall: pick("wall", "dn86240-004"), acoustic: pick("acoustic", "da7013") };
  let vzSlot = "floor";
  const slotCat = { floor: "floor", wall: "wall", acoustic: "acoustic" };
  function texOf(p) { const x = p.tex || {}; return { img: x.img || p.imgs[0].f, pos: x.pos || "50% 50%", size: x.size || null }; }
  let vzBusy = 0;
  function setTex(el, p, tile) {
    if (!p) return;
    const x = texOf(p), stage = $("#vzStage");
    el.dataset.want = x.img;
    if (!READY.has(x.img)) { el.classList.add("is-fade"); vzBusy++; stage.classList.add("is-busy"); } // spinner on the room
    const waited = !READY.has(x.img);
    (qOpen ? loadImg(x.img, true) : want(x.img)).then(ok => {
      if (waited && --vzBusy <= 0) { vzBusy = 0; stage.classList.remove("is-busy"); }
      if (el.dataset.want !== x.img) return;
      if (!ok) { toast(t("load.err")); el.classList.remove("is-fade"); return; }
      el.classList.add("is-fade");
      el.style.backgroundImage = `url('${x.img}')`;
      el.style.backgroundSize = tile ? "340px 340px" : "cover";
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove("is-fade")));
    });
  }
  function applyRoom() {
    setTex($("#texFloor"), byId[vz.floor], true);
    setTex($("#texFeature"), byId[vz.wall]);
    setTex($("#texRight"), byId[vz.acoustic]);
    renderVzCurrent();
  }
  function renderVzPanel() {
    $$(".vz__tabs button").forEach(b => b.classList.toggle("is-on", b.dataset.slot === vzSlot));
    const list = P.filter(p => p.cat === slotCat[vzSlot] && p.tex);
    $("#vzSwatches").innerHTML = list.map(p => `<button class="sw ph ph--dark ${vz[vzSlot] === p.id ? "is-on" : ""}" data-id="${p.id}" title="${esc(nameOf(p) + " " + p.code)}" aria-label="${esc(nameOf(p) + " " + p.code)}"></button>`).join("");
    $$("#vzSwatches .sw").forEach(b => { const p = byId[b.dataset.id]; bgImg(b, (p.tex && p.tex.thumb) || p.imgs[0].t); });
    renderVzCurrent();
  }
  function renderVzCurrent() {
    const row = (k, id) => `<div><span>${t("vz." + k)}</span><b>${id ? esc(nameOf(byId[id]) + (byId[id].code ? " · " + byId[id].code : "")) : "—"}</b></div>`;
    $("#vzCurrent").innerHTML = row("floor", vz.floor) + row("wall", vz.wall) + row("acoustic", vz.acoustic) +
      `<button class="btn btn--light" id="vzAdd">${t("vz.addall")}</button><small style="opacity:.5">${t("vz.note")}</small>`;
  }
  $(".vz__tabs").addEventListener("click", e => { const b = e.target.closest("[data-slot]"); if (b) { vzSlot = b.dataset.slot; renderVzPanel(); } });
  $("#vzSwatches").addEventListener("click", e => {
    const b = e.target.closest("[data-id]"); if (!b) return;
    vz[vzSlot] = b.dataset.id; $$(".sw").forEach(s => s.classList.toggle("is-on", s === b)); applyRoom();
  });
  $("#vzCurrent").addEventListener("click", e => {
    if (!e.target.closest("#vzAdd")) return;
    [vz.floor, vz.wall, vz.acoustic].filter(Boolean).forEach(id => { if (!samples.includes(id)) toggleSample(id); });
  });
  // drag to rotate
  (() => {
    const stage = $("#vzStage"), room = $("#room");
    let ry = 0, rx = 0, sx = 0, sy = 0, dragging = false, b0 = [0, 0];
    const set = () => { room.style.setProperty("--ry", ry + "deg"); room.style.setProperty("--rx", rx + "deg"); };
    stage.addEventListener("pointerdown", e => { dragging = true; sx = e.clientX; sy = e.clientY; b0 = [ry, rx]; room.classList.add("is-drag"); stage.setPointerCapture(e.pointerId); });
    stage.addEventListener("pointermove", e => {
      if (!dragging) return;
      ry = Math.max(-20, Math.min(20, b0[0] + (e.clientX - sx) * 0.1));
      rx = Math.max(-8, Math.min(6, b0[1] - (e.clientY - sy) * 0.05)); set();
    });
    const end = () => { if (!dragging) return; dragging = false; room.classList.remove("is-drag"); ry *= 0.6; rx = 0; set(); };
    stage.addEventListener("pointerup", end); stage.addEventListener("pointercancel", end);
    // gentle idle sway until first interaction
    let idle = true, t0 = performance.now();
    stage.addEventListener("pointerdown", () => (idle = false), { once: true });
    const sway = now => { if (!idle) return; if (!reduce && isVisible(stage)) { ry = Math.sin((now - t0) / 2600) * 7; set(); } requestAnimationFrame(sway); };
    requestAnimationFrame(sway);
  })();
  function isVisible(el) { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }
  function sizeRoom() {
    const st = $("#vzStage"), s = st.clientWidth / 1000;
    $("#room").style.setProperty("--s", s.toFixed(3));
    st.style.perspective = (760 * s).toFixed(0) + "px";
  }

  /* ---------------- nav, menu, cursor, parallax ---------------- */
  const nav = $("#nav"); let lastY = 0;
  function onScroll() {
    const y = scrollY;
    nav.classList.toggle("is-solid", y > innerHeight * 0.75 - 80);
    nav.classList.toggle("is-hidden", y > lastY && y > innerHeight && !document.body.classList.contains("menu-open"));
    lastY = y;
    anatomyScroll();
    if (!reduce) {
      $$(".col-card__img").forEach(el => { const r = el.parentElement.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) el.style.transform = `translateY(${((r.top + r.height / 2 - innerHeight / 2) * -0.08).toFixed(1)}px)`; });
      const cb = $("#contactBg"), r = cb.parentElement.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) cb.style.transform = `translateY(${(r.top * -0.15).toFixed(1)}px)`;
      const hm = $("#heroMedia");
      if (y < innerHeight) {
        hm.style.transform = `translateY(${(y * 0.35).toFixed(1)}px)`;
        const k = Math.min(1, y / (innerHeight * 0.55));
        $(".hero__inner").style.cssText = `opacity:${(1 - k).toFixed(3)};transform:translateY(${(-y * 0.18).toFixed(1)}px)`;
        $(".hero__meta").style.opacity = (1 - k).toFixed(3);
      }
    }
    // active link
    const ids = ["collections", "showroom", "visualiser", "anatomy", "contact"];
    let cur = ""; ids.forEach(id => { const s = document.getElementById(id); if (s.getBoundingClientRect().top < innerHeight * 0.4) cur = id; });
    $$(".nav__links a").forEach(a => a.classList.toggle("is-active", a.getAttribute("href") === "#" + cur));
  }
  let ticking = false;
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { onScroll(); ticking = false; }); } }, { passive: true });
  addEventListener("resize", () => { sizeRoom(); onScroll(); });

  const burger = $("#burger"), menu = $("#menu");
  const menuNow = open => {
    burger.setAttribute("aria-expanded", open); menu.classList.toggle("is-open", open); nav.classList.remove("is-hidden");
    menu.setAttribute("aria-hidden", !open); document.body.classList.toggle("menu-open", open); document.body.classList.toggle("no-scroll", open);
  };
  let menuGo = null; // section to scroll to once the menu has closed
  function closeMenuNow(silent) {
    menuNow(false);
    if (silent) { const i = overlays.findIndex(o => o.name === "menu"); if (i >= 0) overlays.splice(i, 1); }
    if (menuGo) { const el = document.querySelector(menuGo); menuGo = null; el && setTimeout(() => el.scrollIntoView({ behavior: reduce ? "auto" : "smooth" }), 60); }
  }
  const setMenu = open => {
    if (open) { menuNow(true); overlayOpened("menu", closeMenuNow); }
    else overlayClose("menu") || closeMenuNow();
  };
  burger.addEventListener("click", () => setMenu(!menu.classList.contains("is-open")));
  // menu links: close the menu (which also undoes its history entry), then scroll — no extra "#hash" entry
  $$("#menu a").forEach(a => a.addEventListener("click", e => { e.preventDefault(); menuGo = a.getAttribute("href"); setMenu(false); }));

  if (finePointer && !reduce) {
    const cur = $(".cursor"), lab = $(".cursor__label"); let mx = -100, my = -100, cx = -100, cy = -100;
    addEventListener("mousemove", e => { mx = e.clientX; my = e.clientY; cur.classList.add("is-on");
      const h = e.target.closest("[data-cursor]"); cur.classList.toggle("is-big", !!h); if (h) lab.textContent = h.dataset.cursor; });
    document.addEventListener("mouseleave", () => cur.classList.remove("is-on"));
    const loop = () => { cx += (mx - cx) * 0.2; cy += (my - cy) * 0.2; cur.style.transform = `translate(${cx}px,${cy}px)`; requestAnimationFrame(loop); };
    loop();
  }

  addEventListener("keydown", e => {
    if (e.key === "Escape") { if (!$("#qv").hidden) closeQV(); else if (drawer.classList.contains("is-open")) closeDrawer(); else if (menu.classList.contains("is-open")) setMenu(false); }
    if (!$("#qv").hidden && qvP) { if (e.key === "ArrowRight") showQVImg(qvI + 1); if (e.key === "ArrowLeft") showQVImg(qvI - 1); }
  });

  let toastT;
  function toast(msg) { const el = $("#toast"); el.textContent = msg; el.classList.add("is-on"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("is-on"), 2200); }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  /* ---------------- boot ---------------- */
  $("#year").textContent = new Date().getFullYear();
  $("#ftMail").textContent = CFG.email; $("#ftMail").href = "mailto:" + CFG.email; $("#ftPhone").textContent = CFG.phone;
  const contactSrc = DATA.contactBg || (DATA.hero[1] || DATA.hero[0] || {}).img || "";
  applyLang(); applyRoom(); sizeRoom(); onScroll();
  runLoader(() => { buildHero(); startBackground(); setTimeout(() => $(".hero__title") && $(".hero__title").classList.add("is-shown"), 200); });
})();
