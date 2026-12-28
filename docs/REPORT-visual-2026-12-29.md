# Visual Upgrade Report (2026-12-29)

Four targeted optical and material upgrades implemented on top of the three bug fixes, keeping `tools/readings.mjs`, `tools/check.js`, and `tools/liquid.js` (`light` / `transfer`) strictly non-regressing.

---

## 1. Wet Thin Stocking Translucency, Capillary Front & Silky Cling Sheen (`src/materials/wet.js`)

- **Problem**: Wet patches on thin white stockings dimmed neutrally toward flat gray, clear-water surface films stepped opacity up to `0.60` (making wet clear water look more opaque than dry yarn), and water-saturated knit (`sat > 0.2`, `film == 0`) lost all wet sheen once excess surface film wicked into the yarns.
- **Upgrade**:
  - Added organic capillary wicking-front darkening (`capFront`) at the wet/dry boundary (`sat ∈ [0.04, 0.80]`) and warm skin-through yarn tinting + subtle rosy bounce under wet thin nylon (`kind === 'thin'`).
  - Fixed clear-water `film` opacity lift from fixed `film * 0.60` to `film * mix(0.15, 0.62, uFilmOpt.w)`, keeping clear water films glassy and transparent while preserving thick creamy/gel coverage.
  - Added an overhead studio softbox reflection strip (`softbox(wr)`) alongside `window(wr)`, plus a damp-nylon clinging satin sheen active on wet thin stockings even after excess surface film drains (`sat > 0.18`).
- **Verification (`tools/liquid.js`)**:
  - `light`: `thin { dry: 0.628, wet: 0.822 }`, `thick { brightness: 0.74 }` (exact match to `docs/liquid.json`).
  - `transfer`: balanced within `0.022%` across `bare`/`thin`/`thick` × `still`/`slide`/`lift`.

---

## 2. Crisp Transparent-Shell DOF & Crystal/Amber/Rainbag Optics (`src/materials/patch.js`, `src/foot/leg.js`, `src/materials/leather.js`, `src/shoe/rainbag.js`, `src/shoe/takenoff.js`)

- **Problem**: Transparent footwear shells (`jelly`, `amber`, `rainbag`) use `depthWrite: false`, leaving distant studio wall depth in `ao.beautyRenderTarget.depthTexture`; `LensPass` then computed a large Circle of Confusion and smeared in-focus shoe heel counters and plastic rainbags into fuzzy bokeh halos. Additionally, `jelly`'s clear sole read as flat matte grey.
- **Upgrade**:
  - Added `clearDepthMaterial(U, shoe)` (`transparent: true, colorWrite: false, depthWrite: true, side: DoubleSide`), attached at `renderOrder = 10` on layer `NO_REFLECT` with `userData.noAO = true` for `jelly`, `amber`, `rainbag`, and taken-off clear shoes. `N8AOPass` skips it (no AO halo), all transparent shading (`renderOrder <= 7`) blends cleanly beforehand, and `LensPass` reads exact shell depth so transparent footwear stays razor-sharp against bokeh backgrounds.
  - Upgraded `CRYSTAL_SHELL` and `CRYSTAL_SOLE` with studio softbox bar reflections, crystal edge prism dispersion (`jelly`), translucent crystal ice-PVC sole (`baseA 0.28 + 0.46 fres`), warmer honey-gold caustics (`amber`), and clearer contrast between frosted toe-box condensation and wiped warm-toe contact smears.
  - Added subtle polyethylene thin-film iridescence and tall studio window crease highlights to `rainbag`.

---

## 3. Studio Softbox Reflections & Contact Depth on 3D Liquid & Insole Pools (`src/fx/gel.js`, `src/shoe/takenoff.js`)

- **Problem**: 3D surface rivulets, splats, and taken-off shoe insole pools relied on point-like directional light speculars and had faint contrast over bright white stockings.
- **Upgrade**:
  - Added elongated studio softbox + side-window reflection ribbons (`winRibbon`, `boxRibbon`, `boxBar`) to `RIV_FRAG`, `SPLAT_FRAG`, and `POOL_FRAG`.
  - Deepened contact-meniscus undercut shading (`undercutDark`, `wallMeniscus`) and warm creamy-ivory / Beer-Lambert core depth so translucent liquids pop cleanly even on thin white stockings and inside leather insoles.

---

## 4. Opening Scene (`foam`) Tactile Substrates (`src/env/foamfloor.js`)

- **Problem**: On the opening `foam` scene, thermal `ice` footprints read as a flat powder-blue cutout decal because `MeshPhysicalMaterial` clearcoat + flat `fres` reflected the bright studio ceiling dome uniformly across the melted pool; `foam` and `sand` had mild cavity contrast.
- **Upgrade**:
  - **Memory Foam**: Micro-velour nap texture, deeper 5-toe sculpted cavity shading, warmer body-heat peach blush (`fWarm`) inside fresh impressions, raised viscoelastic pillow rim highlights, and stitched pad edge bevel.
  - **Fine Sand**: View-dependent shimmering quartz grain glints and richer moist compacted toe-well contrast.
  - **Thermal Ice**: Frost-noise-feathered organic thaw transition, attenuation of flat ceiling sky washout inside the melted footprint, deep glacial indigo-teal meltwater core, bright icy thaw-edge meniscus, and crisp directional key/window specular glints.

---

## Regression Suite

- `node tools/readings.mjs`: 100% bit-identical to baseline (`docs/metrics.json`, `docs/fit.json` unchanged).
- `ego-browser nodejs < tools/check.js`: `ok` — 12/12 shoe/sock/fit combos green, 11/11 scenes `finite: true, glError: 0, leaked: [0, 0]`.
- `tools/liquid.js` (`light`, `transfer`): exact match (`thin dry 0.628 / wet 0.822`, `thick brightness 0.74`, transfer delta `< 0.022%`).
