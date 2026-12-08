# ModuHome showroom — version history

## HANDOVER (read this first)
- **What it is:** a static, animated, responsive showroom website for ModuHome covering SPC flooring, SPC wall panels and acoustic panels. Products and photos come from decnofloorings.com (manufacturer DECNO). The user says the customer has approval to use and alter the photos.
- **Two pages (since v0.4.0):** `index.html` is the new HOME page (factory film, how it's made, quality control, certificates, people, links into the products); `products.html` is the former showroom (collections, product grid, quick view, samples, room tool) — unchanged apart from a "Factory & quality" nav/menu/footer link, `products.html?cat=floor|wall|acoustic#showroom` deep links, and a jump to `#section` once the loader finishes.
- **How to open:** double-click `index.html` in a normal browser. There's no build step and no outside libraries; it works offline. To preview inside Claude's browser pane, use `.claude/launch.json` (a Python web server on 127.0.0.1:8765, test only; stop it afterwards).
- **The showroom unit is a DESIGN CODE** (e.g. DN5603-53), read from the code printed on each photo. Decno repeats the same photos under many SEO page names, so photos are de-duplicated by content. That gives 138 designs: 77 floor, 50 wall, 11 acoustic.
- **Names:** each design gets a showroom name from its measured colour (e.g. "Honey Oak" / LV "Medus ozols"). Real veneer names are kept. Manual overrides live in `NAME_OVERRIDES` in `tools/build_data.py`.
- **Logos:** the user chose method **C (crop)**. Every square photo is cropped to its bottom-right 85.5% and scaled back, which removes both DECNO logo styles (orange square; white label on acoustic). All 493 cropped photos were checked on contact sheets, and no logo remains. Wide images (banners/diagrams) and spec-table screenshots are excluded from the site.
- **Files:**
  - `index.html`, `css/style.css`, `js/app.js` (all behaviour), `js/i18n.js` (EN/LV strings, names, product types, spec labels).
  - `js/config.js`: **the e-mail and phone are placeholders and must be replaced**; also `showManufacturerLink` (off).
  - `data/products.json` is the raw download; `data/products.js` is generated and is what the site reads.
  - `assets/products/` holds the original downloads (with logos, 246 MB; kept so everything can be rebuilt). `assets/clean/` holds the cropped copies the site uses. `assets/thumbs/` has the 600px thumbnails, `assets/textures/` the visualiser texture crops, `assets/brand/` the favicon.
  - `tools/fetch_decno.py` is the polite downloader (`--colors` would also download colour swatches; not done, the user hasn't approved it).
  - `tools/remove_logo.py apply crop assets/products assets/clean` removes the logos.
  - `tools/build_data.py --images assets/clean` builds the data, thumbnails and textures, and reads codes via `tools/ocr_codes.swift` (Apple Vision, on-device).
  - Hand picks (`HERO_PICKS`, `COVER_PICKS`, `TEXTURE_PICKS`, `EXCLUDE_IMAGES`) are at the top of `build_data.py`.
  - `logs/` has one log per tool run.
- **Full rebuild:** `python3 -I tools/fetch_decno.py` → `python3 -I tools/remove_logo.py apply crop assets/products assets/clean` → `python3 -I tools/build_data.py --images assets/clean`. Then bump `?v=` in `index.html`.
- **Loading (v0.1.8):**
  - The intro screen waits only for the first hero photo and the 3 collection covers (6 s at most).
  - Everything else preloads in the background, 4 pictures at a time, in page order (`preload()` / `startBackground()` in `js/app.js`). Phones preload ~188 pictures (~14 MB), desktops ~294; data-saver/2G connections preload only the essentials.
  - Feedback: a thin top bar plus a "Loading images n / total" pill (shown only if loading takes over 1.5 s). Every picture has a shimmer placeholder (`.ph`, `.ph-img`) until it arrives, or an "Image unavailable" note if it fails. Spinners show on the quick-view photo and on the visualiser room. The hero waits (pulsing line) if the next slide isn't loaded yet.
- **Live site (GitHub Pages):** https://gorgeousgeorge25.github.io/moduhome-showroom/ — repo https://github.com/GorgeousGeorge25/moduhome-showroom (PUBLIC, branch `main`, served from root; `.nojekyll` present). To update: commit, then `git push` (SSH push failed here, so the remote is HTTPS; push with `git -c credential.helper='!gh auth git-credential' push`). Pages rebuilds in ~2 min. `.gitignore` keeps `assets/products/`, `logs/` and `.claude/` out of the repo.
- **Home page media (v0.4.0):** `tools/fetch_factory.py` crawled decnofloorings.com's company pages (about, history, value, quality control, certificates, testing reports, service, innovations, all news/industry-news articles) into `assets/factory-raw/` (100 images + the 59 s homepage factory film `test2.mp4` + 12 certificate PDFs; 73 MB; git-ignored; list in `data/factory_raw.json`). For every `/data/watermark/…` image the `/data/upload/…` original was fetched instead (no watermark, larger). `tools/build_factory.py` makes `assets/factory/` from it: `full/` (max resolution, used by the lightbox), `web/` (1600 px, used on the page), `film/` (26.7 s cut of the film: only shots with no burned-in captions and no readable DECNO marks; 1080p 14.8 MB + 720p 6.1 MB for phones + poster), `certs/` (first page as JPG + thumb + the original PDF). Picks, crops, film segments and the certificate mapping are tables at the top of `build_factory.py`. Logos removed by CROPPING only (line-overview, profiling, plank-close: top strip; boards-stock: right edge); photos with a logo that can't be cropped (shirts, lab coats, signs, trade-fair stands with DECNO banners, silos, buildings) were left out.
  - Certificates are shown unaltered (they name DECNO Group, the manufacturer). Which ones show is set in `certificates` in `js/config.js`. Only CE/EN 14041 (2019), SGS SPC test report (2024) and SGS phthalates test (2020) are on; **ISO 9001/14001 (valid to 21 May 2026) and FloorScore SPC/laminate (valid to 31 Aug 2022) are EXPIRED and switched off** — get current copies from the manufacturer. The PDF names on Decno's own site don't match their content (and its 4 "2025 test reports" are one identical file); the mapping in `build_factory.py` is by actual content.
  - `js/home.js` (all home behaviour), `css/home.css` (home styles on top of `css/style.css`), texts in `js/i18n.js` (`home.*`, `proc.*`, `q.*`, `c.*`, `p.*`, `cta.*`, `lb.*`, EN + LV). The film plays only while the hero is on screen and the tab is visible; it does not autoplay with reduced-motion or data-saver; there is a Pause/Play button. Language is shared with the products page (`localStorage` `modu.lang`).
- **Photo room tool (`room-tool/`) — since v0.3.1 it IS the showroom's visualiser.** The `#visualiser` section on `index.html` is an upload card (own file input, drag-and-drop, 4 demo rooms). Choosing a photo opens `room-tool/index.html?embed=1&lang=..` in a full-screen iframe overlay (`#roomOv`, created on first use, so the ~29 MB model loads only for visitors who try it). `js/app.js` hands over the photo with `postMessage({type:"modu-room", file|url, preset, lang})`; the tool answers `modu-room-ready` / `modu-room-close` (same-origin only). Back button / × close the overlay. Quick view's "Try in your room" shows only for designs in `ROOM_MATERIALS` and opens the tool with that design preselected (wall panels → walls tab). The old 3D CSS room is gone; `assets/textures/` is still used by the 03 decor film. Standalone use still works (`room-tool/index.html` without `?embed`).
- **Photo room tool details (v0.3.0):** the visitor uploads a room photo, taps floor/walls, picks a ModuHome surface; it is drawn in true perspective with the photo's own lighting. Everything runs in the browser; photos are never uploaded.
  - **Needs a web server** (GitHub Pages or `.claude/launch.json` → http://127.0.0.1:8765/room-tool/); opening `room-tool/index.html` by double-click will NOT load the model.
  - `room-tool/js/sam-worker.js`: segmentation in a Web Worker with **SlimSAM-77** (Apache-2.0, `room-tool/models/slimsam/`, from huggingface.co/Xenova/slimsam-77-uniform) on **ONNX Runtime Web 1.31.1** (MIT, `room-tool/vendor/`). SegFormer/ADE20K (used by the open-source HF floor visualisers) was rejected: NVIDIA non-commercial licence.
  - `room-tool/js/room.js`: each tap = its own SAM region; a surface = added regions minus removed regions (`compose`). Masks refined with a guided filter. **Camera from the old floor (v0.4.1, `room-tool/js/calib.js`):** line pieces of the old floor's joints + texture-direction patches (structure tensor) + upright edges of the room → search for eye level, tilt, lens and floor direction whose two square vanishing points they agree with (`autoPerspective`). If too little agrees (herringbone, curved wide-angle renders, plain floors) → fallback: eye level 0.3·focal above the floor's back edge, tilt 0, lens EXIF/26 mm. Re-measured after each floor tap unless the visitor moved a perspective slider. `?debug` on the tool URL draws the detected lines (orange/blue = the two floor directions, green = uprights) and the new plank directions (white); `?debug=force` also uses weak measurements. Regression test: `node tools/test_floor_calib.js`. Wall planes from RANSAC lines on the wall/floor contact (`buildPlanes`, ≤4 planes; no contact visible → wall facing the camera). **User rule: planks/tiles are always square to the walls** (`wallAxis()`: marked wall plane (snapped to the old floor's direction if within 12°) → old floor's joints (the floor's back edge only picks which of the two is "along the wall") → floor back edge → facing wall); the visitor only chooses "Along the wall / Toward the wall".
  - `room-tool/js/render.js`: WebGL2 per-pixel ray casting onto the floor / wall planes; planks laid row by row from the marked rows with random stagger, 1.22 m planks, thin bevel joints; tiles 0.61 m (floor) and 1.22×2.44 m sheets (walls). Lighting = masked blur of the photo's luminance, normalised.
  - Materials: **only photos shot straight-on (perpendicular)** — 30 floors + 26 wall panels, hand-picked from contact sheets of all 284 photos. Built by `python3 -I tools/build_room_materials.py` (crop the code strip, flatten lighting, crop planks to hand-marked seams in `SEAMS`) → `room-tool/materials/` + `room-tool/js/materials.js`. Angled close-ups, room shots, herringbone/diagonal planks, subway tile and acoustic slats are NOT included (they would tile wrongly).
- **Delivery:** `index.html` / `products.html` alone do NOT work. The customer needs the whole folder (as a zip) or a hosted copy. `assets/products/` and `assets/factory-raw/` (the originals with logos) are not needed by the site and should be left out.
- **Open items:** real e-mail and phone in `js/config.js`; hosting/deployment (not started); optional colour-swatch download; optional self-hosted web fonts (the site currently uses the system serif and sans fonts).

## Versions (newest first)

### v0.4.1 — 2026-12-08
- **Room tool: new floor now follows the angle of the old floor** (user request: "analyse the original floor texture to angle and place the tiles as if the floor is replaced").
  - New `room-tool/js/calib.js`: finds straight line pieces in the old floor (a small line-segment detector), the dominant grain/joint direction in small patches (for dark or matt floors whose joints are faint), and upright edges in the rest of the room. Then searches camera pitch (eye level), roll (tilt), lens and the floor direction so that the two square floor directions' vanishing points match the most lines (coarse grid + Nelder–Mead). Gives eye level, tilt and lens (before, tilt was always 0 and lens always 26 mm/EXIF) and the exact direction of the old planks.
  - `room.js`: `autoPerspective()` uses it (≈0.4 s once per photo, again after each floor tap unless the visitor moved a slider); old single-vanishing-point `estimateHorizon` removed. `wallAxis()`: the old floor's joints now beat the floor's back edge (which often follows a sofa); a marked wall still wins if it is >12° off (diagonal old floors). Default "along / toward" follows the old floor's long joints. `?debug` / `?debug=force` overlays (see handover). Script cache-bust `?v=0.4.1`.
  - New `tools/test_floor_calib.js` (synthetic floors with a known camera; all 6 cases pass: mean joint-direction error 0.05–0.5°, max 2.5°).
- **Tested** in Claude's browser pane (Chromium) via the local test server on the 4 demo rooms + 10 more room photos from `assets/clean/floor/`: 8 of 14 measured from the old floor and visually checked (debug overlay: new plank directions on top of the old joints); the kitchen (`pressed-bevel-spc-flooring`) and the curved-sofa room (`rigid-core-vinyl-flooring`) were clearly wrong before and are right now. 6 fell back to the old guess — 2 are herringbone (correctly refused), 1 is a curved wide-angle render (demo room 4). Wall tap still fits a plane (snapped to the old floor's direction). Opened through `products.html` → demo room 4 in the overlay. No console errors.
- **NOT tested:** real phone photos (all test photos are renders), Safari/Firefox, phones' speed (the measurement takes ~0.4 s on this Mac). Distance/plank size is still not measured (camera height is assumed 1.45 m), and the new joints are not lined up with the old joint positions (different plank widths make that meaningless).

### v0.4.0 — 2026-12-08
- **New home page** (`index.html`) built from Decno's factory and quality material (user request); the product showroom moved to **`products.html`**.
  - Sections: hero with the factory film (Pause/Play) · marquee · "How it's made" (6 steps, photos) · full-width conveyor photo · "Quality control" (lab + 5 checks) · "Certificates & test reports" (3 documents, view full size or open PDF) · "People" (samples meeting, 2 trade-fair photos) · call to action into the products (`products.html?cat=…#showroom`) · footer. Every photo opens full resolution in a lightbox (arrows, swipe, Esc).
  - New tools: `tools/fetch_factory.py` (crawler, log `logs/factory-fetch-*.log`), `tools/build_factory.py` (crops/resizes, film cut, certificate renders, log `logs/factory-build-*.log`).
  - `products.html`: "Factory & quality" link added to nav, mobile menu and footer (new "Company" column); `?cat=` deep link; jumps to `#showroom` after the loader; menu links to other pages now navigate instead of being swallowed. `.footer__cols` now auto-fits 3 columns; nav link gap 18 px ≤1100 px. Credits line now also covers factory photos, film and certificates. Cache-bust `?v=0.4.0`.
  - `.gitignore`: `assets/factory-raw/`.
- **Tested** in Claude's browser pane (Chromium) via the local test server: home at 1024 px and 375×812 (EN + LV), film plays (1080p on desktop, 720p file on phone) and pauses when scrolled away, every section renders, lightbox opens the full-resolution photo (e.g. 4374 px) and certificate, next/Esc work, no horizontal scroll on phone, no console errors; products page at 375×812 with `?cat=wall#showroom` lands on the showroom filtered to 50 wall panels; mobile-menu link back to the home page navigates; products nav fits at 920 px and 1280 px in Latvian. Every crop and film segment was checked on contact sheets/zoomed frames for remaining logos.
- **NOT tested:** real phones, Safari/iOS (video autoplay rules), Firefox, the live GitHub Pages copy (not pushed). Small DECNO nameplates on some machines may still pass by briefly in the film (they're a few pixels and in motion); the two clearly readable ones (work jacket, lab coats) were cut.

### v0.3.1 — 2026-12-07
- The old 3D room visualiser on the showroom page is **replaced by the photo room tool** (user request). New upload card in `#visualiser` (upload / drag a photo, 4 demo rooms, 3 steps, privacy note); the tool opens in a full-screen overlay on top of the page. EN/LV texts updated (`vz.*`), quick-view button now "Try in your room" / "Izmēģināt savā telpā".
- Removed: the 3D room markup, its JS (drag-rotate, swatches, texture loading) and CSS.
- `room-tool`: new embed mode (`?embed=1`): close button instead of the language switch, follows the showroom's language live, accepts a photo/demo/preselected design from the page. Language now shared with the showroom (`localStorage` key `modu.lang`).
- **Tested** in Claude's browser pane (Chromium) at 800×600 and 375×812 via the local test server: section renders (LV + EN), demo room opens and floor is replaced, an uploaded file opens, × and browser Back close the overlay and restore scrolling, quick view of wall panel DN8604-002 → tool opens on the walls tab with it preselected and a wall tap applies it, switching language with the tool open keeps the edit, no console errors.
- **NOT tested:** real phone / Safari / Firefox, the live GitHub Pages copy (not pushed yet).

### v0.3.0 — 2026-12-07
- New standalone **photo room tool** in `room-tool/` (see handover). Upload a photo (or try 4 demo rooms) → floor found automatically → tap to add/remove areas, tap walls → pick a floor and a wall panel → compare slider, save as JPG. EN/LV.
- Downloaded (user approved, ~29 MB): SlimSAM-77 quantized ONNX (8.9 + 4.9 MB) + configs; ONNX Runtime Web 1.31.1 wasm build (14.8 MB) + licence.
- New `tools/build_room_materials.py` (log in `logs/room-materials-*.log`).
- Floor pattern locked square to the walls (user feedback: panels are never laid at a random angle).
- **Tested** in Claude's browser pane (Chromium) at 1280×800 and 375×812: all 4 demo rooms, walls on both sides of a door, a 4032×3024 photo (whole scan 3.6 s, each tap < 1 s, 1600 px working size), no console errors.
- **NOT tested:** real phone photos from a real phone, Safari/iOS, Firefox, the remove (−) tool on a rug, the LV texts on screen, very dark rooms. Eye level is a guess when the old floor shows no lines running away from the camera — then the sliders under "Fine-tune perspective" are needed.

### v0.2.5 — 2026-12-07
- **03 decor film:**
  - cycles only through close-ups with the most visible grain or veining, light and dark alternating, in the order set in `CFG.decorPicks` (`js/config.js`): Sand oak, black marble, honey oak, grey marble, light oak, graphite oak, amber oak, concrete, grey oak, knotty oak;
  - to choose them, the new `tools/measure_grain.py` scores every texture image (mean brightness change between neighbouring pixels on a 128×128 greyscale copy, via ffmpeg) into `data/grain.js` (`window.MODU_GRAIN`); then the top ones were checked by eye. Room scenes and photos with props scored high but were left out, and so were the acoustic slats, which aren't decor films. If `decorPicks` is emptied, the site picks the 10 most textured floor/wall designs from `grain.js` itself and interleaves light and dark;
  - phones: the dark wash over the texture is gone; there's only a faint fade at the left edge. The text colour follows the texture: `.is-light` on the layer (brightness > 130) gives dark text with a light halo, and dark textures get white text with a shadow;
  - the "Shown: name · code" caption now fades out and back in with the texture crossfade (it swaps at the midpoint, 480 ms).
- **04 core:** the lattice flashes. The wave reaches every atom within 0.08 s (it was 0.8 s); atoms and bonds peak at 1.5% of the 2.6 s cycle and are back by 6%; a bright burst fills the surface behind the honeycomb while the bonds snap dark.
- **Tested** in the preview at 375×812: a light texture (amber oak, Sand oak) and a dark one (graphite oak); the caption fades; the flash frame at 42 ms shows a bright surface with a dark honeycomb; `MODU_GRAIN` loads with 83 entries. At 1280×720 the desktop layout is unchanged.
- **Not tested:** a real phone, Safari; every one of the 10 textures under text (5 were seen).
- **Housekeeping:** a test web server on 127.0.0.1:8765, started by the Claude app's preview but no longer tracked by it, was found still running and stopped. The patch script and contact sheets are in the Trash folder `ModuHome-loading-test-2026-12-07`.

### v0.2.4 — 2026-12-07
- **Layer section on phones** (anything ≤900px wide or ≤620px tall):
  - each layer is now a full-width slab with its number, name and description printed on the slab itself (it was a small plate with the text beside it);
  - each slab tilts back 16° and keeps its front edge, so it still reads as 3D;
  - per-layer text colour plus a soft gradient behind the words keep them readable over each surface and its animation: dark text on UV/wear/core, white on decor/underlay;
  - the slabs start stacked and spread apart as the section scrolls in, like before; the right edge is hidden on phones;
  - CSS only (the v0.2.4 block at the end of `css/style.css`); the desktop is untouched.
- **Tested** in the preview at 375×812: the whole section, from title to stats, fits one screen, all five texts are readable (including the light and dark decor textures), and the animations still run behind the text. At 1280×720 the desktop layout is unchanged.
- **Not tested:** a real phone, Safari/iOS (which handles 3D transforms a little differently), and landscape phones.

### v0.2.3 — 2026-12-07
- **Layer section:**
  - plates are sized from the row height, so the bottom layer never leaves the screen (at 1280×720 the last plate ends at 687 of 720 px);
  - shorter pin (200vh) and smaller gaps between sections;
  - phone section is 772 px (fits 812).
- **03 Decor:** cycles every 3.8 s through real textures from the product photos (6 floors spread from light to dark, plus 3 wall stones), crossfading, with a "Shown: name · code" line under the description (EN/LV `ana.showing`).
- **04 Core:** half the thickness (8 px) and a honeycomb (hex) atom lattice. The earlier triangle lattice is kept: set `coreLattice: "triangle"` in `js/config.js` to switch back (the switch was not tested in a browser, only the default hex).
- **05 Underlay:** shoe prints with tread walk left→right across the board (4 steps, 0.8 s apart); each fades as the next lands, with sound rings that die out fast. The front edge is built from 48 slices that dent only under the shoe that just landed (nearer steps dent deeper). The whole-plate squish was removed.
- **Collection cards:** all the same height (the staggered offsets are gone). On desktop with a mouse, the card you point at widens and shows its description.
- **Loader:** in-flight picture requests are now held in a Set so the browser can't drop them (a one-off 6 s loader stall was seen in testing and could not be reproduced afterwards; loads then finished in about 2.2 s).
- Tested in Claude's browser pane at 1280×720 and 375×812.

### v0.2.2 — 2026-12-07
- Layer animations, two replaced:
  - **04 SPC core:** an atom lattice (`LATTICE` SVG in `js/app.js`). A pressure wave lights the atoms up but the lattice barely gives (hardness). This replaces the water drops.
  - **05 IXPE underlay:** left and right bare footprints step across (`FOOTSTEPS` SVG). Their sound rings fade within a short distance (absorbed) and the pad squishes in time with each step.
- Checked in Claude's browser pane at 1280×800 and 375×812 (animation frames frozen and inspected).

### v0.2.1 — 2026-12-07
- Removed the flat sofa and plant drawings from the room visualiser (they slid around unrealistically when the room rotated).

### v0.2.0 — 2026-12-07
- **Readability:**
  - small accent text uses a darker shade (`--accent-ink`) on light backgrounds;
  - the hero has a stronger shade and text shadow behind its text;
  - the "+ Sample" button is solid with a shadow;
  - secondary text on dark sections is brighter;
  - the nav has a soft shadow over photos.
- **Hero:** removed the small text above the title.
- **Layer section rebuilt:**
  - title on top, one row per layer (a 3D plate with its number, plus the name and description beside it);
  - the stats moved up beside the title;
  - desktop: the section pins and the stack opens as you scroll;
  - phones: the whole section fits one screen;
  - edges hang below each plate like real thickness;
  - per-layer animations: UV light glint, wear-layer shield ripple, decor texture contrast, core water beading off, underlay squish. They run only while the stack is open and on screen, and are off with reduced motion.
- **Latvian:** "yr" → "gadi" (`ana.u3`).
- **Back button:** Android back, iOS swipe-back and browser back close the quick view, sample list and menu instead of leaving the page. Menu links close the menu, then scroll, with no extra history entry.
- **Phones:**
  - the quick view is a bottom sheet with a grabber; pull down to close;
  - swipe the sample list right to close;
  - the close button stays visible while scrolling;
  - no sticky hover effects on touch;
  - safe-area padding; the page behind overlays is locked on iOS.
- **Filters:** they wrap instead of scrolling sideways. Phones get a 2×2 category grid. Long style lists show the top 5 plus "+N more".
- **Tested:**
  - in Claude's browser pane at 1280×800 and 375×812, in LV;
  - back/close flows checked through the history API (quick view, menu, menu link, drawer, menu → drawer).
- **NOT tested:** a real iPhone or Android phone (touch swipe gestures were not exercised, only their code paths), Safari.

### v0.1.9 — 2026-12-07
- Published to GitHub as a public repo and hosted on GitHub Pages. Live site checked: all 290 background pictures loaded with 0 errors, and the counter hid itself. The e-mail and phone are still placeholders on the live site.

### v0.1.8 — 2026-12-07
- Priority loading, a background preload queue and loading feedback (top bar, pill, shimmer placeholders, spinners, error placeholder, hero waits for its next photo). New EN/LV strings `load.bg` / `load.err`. `?v=` bumped to 0.1.8.
- Tested over a simulated slow connection (~1.5 Mbit/s per picture plus 250 ms delay, a 127.0.0.1 test server that has since been stopped) at desktop and 375 px mobile, in EN and LV. Checked:
  - the queue finishes (294/294) and the pill hides itself;
  - every card leaves its shimmer state;
  - the swatch tab switch jumps the queue;
  - the quick-view spinner appears and clears;
  - a missing picture shows "Image unavailable".
- NOT tested: opening `index.html` directly as a file (headless browser unavailable here), Safari, real phones.

### v0.1.7 — 2026-12-07
- Tested at desktop (1440×900) and mobile (375×812) in Claude's browser pane, both EN and LV. Fixed:
  - language toggle contrast
  - hidden-button CSS override
  - toast peeking at the bottom of the screen
  - stale cache (added `?v=` tags)
  - visualiser room geometry rebuilt as a proper 3D box, with clean texture crops
  - header overflowing on mobile
  - menu close button hidden after scrolling
  - mobile swatch list height
  - layer stack clipping
  - spec label translations
  - hero text fading on scroll
- Manufacturer link made optional (off by default).

### v0.1.0–0.1.6 — 2026-12-07
- First build:
  - preloader
  - hero slideshow (clip-path wipe and Ken Burns)
  - marquee
  - three collection cards with parallax
  - scroll-driven exploded "anatomy of a plank"
  - showroom grid (category and style filters, search across EN/LV names and codes, load more)
  - quick view (gallery, hover/tap zoom, swipe, specs)
  - 3D CSS room visualiser (floor / feature wall / acoustic wall, drag to rotate)
  - sample list (localStorage, max 8, mailto form)
  - EN/LV switch, custom cursor, mobile menu, reduced-motion support
- Downloaded 115 Decno pages (625 files, 246 MB). The logo-removal comparison (A delogo / B clone / C crop) led the user to choose C. Products were restructured per design code using OCR.
