/* ModuHome home page (index.html): factory film hero, process, quality control, certificates, people, lightbox.
   Texts live in js/i18n.js (keys home.*, proc.*, q.*, c.*, p.*, cta.*, lb.*); certificates are listed in js/config.js. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const CFG = window.MODU_CONFIG || {}, I18N = window.I18N;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const conn = navigator.connection || {};
  const lowData = conn.saveData || /(^|-)2g$/.test(conn.effectiveType || "");
  const F = "assets/factory/";
  let lang = "en";
  try { lang = localStorage.getItem("modu.lang") || CFG.defaultLang || "en"; } catch (e) { lang = CFG.defaultLang || "en"; }
  const t = k => (I18N[lang] && I18N[lang][k] !== undefined ? I18N[lang][k] : I18N.en[k] !== undefined ? I18N.en[k] : k);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* ---------------- content ---------------- */
  // process steps: picture per step (texts in proc.steps)
  const STEPS = ["line-overview", "boards-stock", "plank-close", "film-robot", "profiling", "film-warehouse"];
  const CHECKS = ["qc-measure", "qc-gauge", "qc-tensile", "qc-inspect", "qc-loading"];
  const PEOPLE = ["samples-meeting", "fair-visitors", "fair-wallpanel"];
  const certs = (CFG.certificates || []).filter(c => c.show);

  function build() {
    $("#marquee").innerHTML = (row => row + row)(t("home.marquee").map(s => `<span>${esc(s)}</span>`).join(""));
    $("#steps").innerHTML = t("proc.steps").map(([h, p], i) => `
      <li class="step reveal">
        <div class="step__media ph-bg zoomable" tabindex="0" role="button" data-full="${F}full/${STEPS[i]}.jpg" data-cap="${esc(h)}" aria-label="${esc(h)}">
          <img src="${F}web/${STEPS[i]}.jpg" alt="${esc(h)}" loading="lazy" decoding="async"></div>
        <div class="step__text"><span class="step__n">${String(i + 1).padStart(2, "0")}</span><h3>${esc(h)}</h3><p>${esc(p)}</p></div>
      </li>`).join("");
    $("#qGrid").innerHTML = `
      <figure class="hq__lab ph-bg zoomable reveal" tabindex="0" role="button" data-full="${F}full/lab.jpg" data-cap="${esc(t("q.lab"))}" aria-label="${esc(t("q.lab"))}">
        <img src="${F}web/lab.jpg" alt="${esc(t("q.lab"))}" loading="lazy" decoding="async"><figcaption>${esc(t("q.lab"))}</figcaption></figure>` +
      t("q.checks").map(([h, p], i) => `
      <article class="check reveal">
        <div class="check__img ph-bg zoomable" tabindex="0" role="button" data-full="${F}full/${CHECKS[i]}.jpg" data-cap="${esc(h)}" aria-label="${esc(h)}">
          <img src="${F}web/${CHECKS[i]}.jpg" alt="${esc(h)}" loading="lazy" decoding="async"></div>
        <div class="check__body"><small>${String(i + 1).padStart(2, "0")}</small><h3>${esc(h)}</h3><p>${esc(p)}</p></div>
      </article>`).join("");
    $("#certGrid").innerHTML = certs.map(c => {
      const [h, p] = c[lang] || c.en;
      return `<article class="cert reveal">
        <button type="button" class="cert__doc zoomable" data-full="${F}certs/${c.id}.jpg" data-cap="${esc(h)}" data-sub="${esc(p)}" aria-label="${esc(t("c.view") + ": " + h)}">
          <img src="${F}certs/${c.id}-thumb.jpg" alt="${esc(h)}" loading="lazy" decoding="async"><span>${esc(t("c.view"))}</span></button>
        <h3>${esc(h)}</h3><p>${esc(p)}</p>
        <a class="cert__pdf" href="${F}certs/${c.id}.pdf" target="_blank" rel="noopener">${esc(t("c.pdf"))} ↗</a>
      </article>`;
    }).join("");
    $("#peopleGrid").innerHTML = t("p.caps").map((cap, i) => `
      <figure class="hp__item ph-bg zoomable reveal" tabindex="0" role="button" data-full="${F}full/${PEOPLE[i]}.jpg" data-cap="${esc(cap)}" aria-label="${esc(cap)}">
        <img src="${F}web/${PEOPLE[i]}.jpg" alt="${esc(cap)}" loading="lazy" decoding="async"><figcaption>${esc(cap)}</figcaption></figure>`).join("");
    $(".hbreak__img").dataset.cap = t("proc.break");
    $$(".reveal").forEach((el, i) => io.observe(el));
  }

  /* ---------------- language ---------------- */
  function splitWords(el) {
    const walk = node => [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) return frag.append(" ");
          const w = document.createElement("span"); w.className = "w";
          const s = document.createElement("span"); s.textContent = part; w.append(s); frag.append(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && n.tagName !== "BR") walk(n);
    });
    walk(el);
    $$(".w>span", el).forEach((s, i) => (s.style.transitionDelay = `${i * 0.06}s`));
  }
  function applyLang() {
    document.documentElement.lang = lang;
    $$("[data-i18n]").forEach(el => (el.textContent = t(el.dataset.i18n)));
    $$("[data-i18n-html]").forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); splitWords(el); io.observe(el); });
    $$("[data-i18n-aria]").forEach(el => el.setAttribute("aria-label", t(el.dataset.i18nAria)));
    $$(".lang button").forEach(b => b.classList.toggle("is-on", b.dataset.lang === lang));
    filmLabel();
    build();
  }
  $$(".lang button").forEach(b => b.addEventListener("click", () => {
    lang = b.dataset.lang;
    try { localStorage.setItem("modu.lang", lang); } catch (e) { /* private mode: language just isn't remembered */ }
    applyLang();
  }));

  /* ---------------- reveal ---------------- */
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("is-shown"); io.unobserve(e.target); } }),
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });

  /* ---------------- film ---------------- */
  const film = $("#film"), filmBtn = $("#filmBtn");
  let userPaused = reduce || lowData, filmVisible = true;
  function filmLabel() {
    filmBtn.setAttribute("aria-pressed", String(userPaused));
    $("span", filmBtn).textContent = t(userPaused ? "home.play" : "home.pause");
  }
  function filmSync() {
    if (!userPaused && filmVisible && !document.hidden) {
      if (film.preload !== "auto") film.preload = "auto";
      const p = film.play(); if (p) p.catch(() => { userPaused = true; filmLabel(); });
    } else film.pause();
  }
  filmBtn.addEventListener("click", () => { userPaused = !userPaused; filmLabel(); filmSync(); });
  // only plays while the hero is on screen and the tab is visible: nothing runs when it isn't seen
  new IntersectionObserver(es => { filmVisible = es[0].isIntersecting; filmSync(); }, { threshold: 0.05 }).observe($(".hhero"));
  document.addEventListener("visibilitychange", filmSync);

  /* ---------------- nav, menu, parallax ---------------- */
  const nav = $("#nav"); let lastY = 0;
  const ids = ["process", "quality", "certificates", "people"];
  function onScroll() {
    const y = scrollY;
    nav.classList.toggle("is-solid", y > innerHeight * 0.75 - 80);
    nav.classList.toggle("is-hidden", y > lastY && y > innerHeight && !document.body.classList.contains("menu-open"));
    lastY = y;
    if (!reduce) {
      [$(".hbreak__img"), $("#contactBg")].forEach(el => {
        const r = el.parentElement.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight) el.style.transform = `translateY(${((r.top + r.height / 2 - innerHeight / 2) * -0.12).toFixed(1)}px)`;
      });
      if (y < innerHeight) {
        const k = Math.min(1, y / (innerHeight * 0.55));
        $(".hero__inner").style.cssText = `opacity:${(1 - k).toFixed(3)};transform:translateY(${(-y * 0.18).toFixed(1)}px)`;
        $(".hhero__meta").style.opacity = (1 - k).toFixed(3);
      }
    }
    let cur = ""; ids.forEach(id => { if (document.getElementById(id).getBoundingClientRect().top < innerHeight * 0.4) cur = id; });
    $$(".nav__links a").forEach(a => a.classList.toggle("is-active", a.getAttribute("href") === "#" + cur));
  }
  let ticking = false;
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { onScroll(); ticking = false; }); } }, { passive: true });
  addEventListener("resize", onScroll);

  const burger = $("#burger"), menu = $("#menu");
  function setMenu(open) {
    burger.setAttribute("aria-expanded", open); menu.classList.toggle("is-open", open); menu.setAttribute("aria-hidden", !open);
    nav.classList.remove("is-hidden"); document.body.classList.toggle("menu-open", open); document.body.classList.toggle("no-scroll", open);
  }
  burger.addEventListener("click", () => setMenu(!menu.classList.contains("is-open")));
  $$("#menu a").forEach(a => a.addEventListener("click", e => {
    const href = a.getAttribute("href");
    if (!href.startsWith("#")) return setMenu(false);
    e.preventDefault(); setMenu(false);
    setTimeout(() => $(href).scrollIntoView({ behavior: reduce ? "auto" : "smooth" }), 60);
  }));

  /* ---------------- lightbox (full-resolution pictures) ---------------- */
  const lb = $("#lb"), lbImg = $("#lbImg"), lbCap = $("#lbCap");
  let items = [], idx = 0, lastFocus = null;
  function show(i) {
    idx = (i + items.length) % items.length;
    const el = items[idx], src = el.dataset.full;
    lb.classList.add("is-busy"); lbImg.classList.add("is-loading");
    const thumb = $("img", el); if (thumb && !lbImg.src.endsWith(src)) lbImg.src = thumb.currentSrc || thumb.src;
    const full = new Image();
    full.onload = () => { if (items[idx] !== el) return; lbImg.src = src; lbImg.classList.remove("is-loading"); lb.classList.remove("is-busy"); };
    full.onerror = () => { lb.classList.remove("is-busy"); lbImg.classList.remove("is-loading"); lbCap.innerHTML = esc(t("load.err")); };
    full.src = src;
    lbImg.alt = el.dataset.cap || "";
    lbCap.innerHTML = esc(el.dataset.cap || "") + (el.dataset.sub ? `<small>${esc(el.dataset.sub)}</small>` : "");
    [items[(idx + 1) % items.length], items[(idx - 1 + items.length) % items.length]].forEach(n => { if (n) new Image().src = n.dataset.full; });
  }
  function open(el) {
    items = $$("[data-full]").filter(n => n.offsetParent !== null || n.classList.contains("hbreak__img"));
    // keep certificates and photos as separate sets
    const certSet = el.classList.contains("cert__doc");
    items = items.filter(n => n.classList.contains("cert__doc") === certSet);
    lastFocus = document.activeElement;
    lb.hidden = false; requestAnimationFrame(() => lb.classList.add("is-open"));
    document.body.classList.add("no-scroll");
    show(items.indexOf(el));
    $("#lbClose").focus();
  }
  function close() {
    lb.classList.remove("is-open"); document.body.classList.remove("no-scroll");
    setTimeout(() => { lb.hidden = true; lbImg.removeAttribute("src"); }, 300);
    lastFocus && lastFocus.focus && lastFocus.focus();
  }
  document.addEventListener("click", e => { const el = e.target.closest("[data-full]"); if (el) { e.preventDefault(); open(el); } });
  document.addEventListener("keydown", e => {
    if (!lb.hidden) {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") show(idx + 1);
      else if (e.key === "ArrowLeft") show(idx - 1);
      return;
    }
    if (e.key === "Escape" && menu.classList.contains("is-open")) return setMenu(false);
    const el = e.target.closest && e.target.closest("[data-full][role=button]");
    if (el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(el); }
  });
  $("#lbClose").addEventListener("click", close);
  $("#lbPrev").addEventListener("click", () => show(idx - 1));
  $("#lbNext").addEventListener("click", () => show(idx + 1));
  lb.addEventListener("click", e => { if (e.target === lb || e.target.classList.contains("lb__stage")) close(); });
  let sx = null;
  lb.addEventListener("touchstart", e => (sx = e.touches[0].clientX), { passive: true });
  lb.addEventListener("touchend", e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1)); sx = null; });
  $(".hbreak__img").setAttribute("role", "button"); $(".hbreak__img").tabIndex = 0; $(".hbreak__img").classList.add("zoomable");

  /* ---------------- footer ---------------- */
  const mail = $("#ftMail"); mail.textContent = CFG.email || ""; mail.href = "mailto:" + (CFG.email || "");
  $("#ftPhone").textContent = CFG.phone || "";
  $("#year").textContent = new Date().getFullYear();

  applyLang();
  onScroll();
})();
