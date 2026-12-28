# Bugfix Report (2026-12-29)

Three user-reported bugs from `shoefit.fcsu.dev` reproduced, root-caused, fixed in atomic commits on `main`, and verified against `tools/readings.mjs`, `tools/check.js`, `tools/liquid.js`, and dedicated 3D geometric / runtime probes.

---

## 1. Cold-load missing foot/leg collider (`0dd72f1`)

- **Symptom**: On initial page load (`foam`, `shoe: 'none'`), squirted liquid passed straight through the bare/socked foot and leg onto the floor until the user switched to another scene and back.
- **Root causes**:
  1. `Leg.build()` skipped `surface()` / `surfaceFinish()` when `!on` (`shoe === 'none'`), leaving `outer.p` all zeros at construction time.
  2. `src/main.js` called `draw()` before `sim()`, caching a degenerate `boundingSphere(center=(0,0,0), radius=0)` on `outer.geometry`; `TactileLab.pick()` only checked `if (!boundingSphere)` and therefore skipped raycast intersections permanently.
  3. `TactileLab.pick()` raycasted against unbent shoe-rest vertices while the GPU vertex shader bent toes/foot by `uBeta` (up to `34°`) and skinned calf vertices via `uLeg[0..1]`, causing mid-stride picks to miss the rendered silhouette.
- **Fix** (`src/foot/leg.js`, `src/foot/layer.js`, `src/interact/tools.js`, `src/main.js`):
  - Initialize unshod `Leg.build()` with `pose(0.15, 0) → surface(...) → surfaceFinish()`.
  - Add `Layer.invalidateBounds()` / rebuild bounding sphere in `finish()` and run `sim(0)` before the initial `draw()` in `main.js`.
  - Build a lightweight CPU raycast proxy (`_pickMeshFor`) matching the exact GPU `toBend` (`uLeg` + `uBeta` around `uHinge`) deformation.
- **Before → After**:
  - Cold-load `foam` 6-point leg/ankle/foot raycast probes: `0/6 hit (bsR = 0.000, floor miss)` → **`6/6 hit ("leg", bsR = 0.295)`**.
  - Mid-stride (`beta = 23.1°`) pick error: `3932.9 mm` (floor miss) → **`0.0 mm`**.

---

## 2. Liquid detaching & whipping off walking stockings (`533eab0`)

- **Symptom**: In `wet` (thin white stockings, `shoe: 'none'`), splats/rivulets/strands on the walking shin swung far away from the stocking during leg swing and snapped back like rubber bands.
- **Root causes**:
  1. `Strings.update()` integrated `pendant.tip` and `bridge.mid` in absolute world space with soft springs (`k = 52 / 72`), accumulating up to `260 mm` world-space lag behind a swinging shin before snapping back.
  2. `GelSystem` spawned mid-air `bridge` ropes between two splats on the *same* moving leg (`sameLegSurface`) and spawned hanging `pendant` strands on tilted upright shins (`tipNrm.y < -0.06`).
  3. `GelSystem` / `TactileLab` only checked singular `act.soak` (`ink.js`), ignoring `wet.js`'s `act.soaks` array so squirts/dabs never soaked the stocking beneath rivulets in `wet`.
- **Fix** (`src/fx/strings.js`, `src/fx/gel.js`, `src/interact/tools.js`):
  - Rewrote `Strings.update()` to integrate sway/sag as a bounded local displacement relative to the instantaneous surface anchor (`anchor + offset`, hard-clamped in length) instead of world-space free springs.
  - Added `sameLegSurface(a, b)` guard preventing mid-air same-leg bridges, tightened pendant spawn to genuinely downward-facing undersides (`tipNrm.y < -0.42`), and projected splat tangents onto the moving leg's anatomical axis (`surfaceTangent`).
  - Wired `soakForLeg(act.soak, act.soaks, leg)` so fluid squirts/dabs physically wet stockings in both `ink` and `wet`.
- **Before → After** (`wet`, `shoe: 'none'`, `foot: 'thin'`, 60 walking frames):
  - Max pendant / bridge lag off surface: `260.0 mm` / `232.2 mm` → **`0.00 mm`**.
  - Max splat / rivulet surface error across gait: **`0.00 mm` / `0.00 mm`**.

---

## 3. Rain-cover shoe bag (`rainbag`) clipping leg, sock, and shoe (`f96c40a`)

- **Symptom**: Wearing `rainbag` ("塑料雨套") produced severe clipping between the plastic envelope / rubber band and the Mary Jane shoe, ankle, shin, and thick socks during walking, bending, and sitting.
- **Root causes**:
  1. `buildRainBag()` built a static shell from barefoot `sockThin` rest vertices, ignoring the Mary Jane heel elevation (`h0 = 10.5 mm`, `phi = 17.3°`), sole/heel/upper/strap silhouette, and thick-sock wall thickness.
  2. Vertex attribute `aS` was clamped to `<= 1` above `y = 0.17 m` (zero `uLeg` shin skinning between `y = 0.06..0.17 m`), detaching the upper sleeve from the leaning calf (`47–79 mm` penetration).
  3. The rubber band was a rigid horizontal torus at fixed radius, clipping thick socks by `23.5 mm` and floating on leaning shins.
- **Fix** (`src/shoe/rainbag.js`, `src/foot/leg.js`):
  - Replaced static shell with a conformal dynamic `RainBag` class updated every frame in shoe-rest space: wraps pre-indexed static shoe parts (`sole`, `heel`, `upper`, `trim`) + live deformed `leg.outer` (+ `Sock.t` wall clearance for thick socks) + live `leg.strap`, sharing the exact GPU `bendWeight` toe-break.
  - Eliminated UV seam derivative spike with duplicated seam column (`STRIDE = COLS + 1`) and seam-averaged normals.
  - Projected cinch/cuff rings and elastic band orthogonally (`d - (d·T)T`) onto the plane perpendicular to the leaning shin tangent `T` with upward calf-taper compensation.
  - Registered `leg.parts.rainbag = this.rainbag.mesh` so liquid tools raycast and attach cleanly to the plastic cover.
- **Before → After** (13-case 3D radial containment audit across `walk`, `seat`, `wet`, `tile` × `bare`/`thin`/`thick` × gait phases `0.00/0.25/0.62/0.90` + open strap):
  - Leg/sock minimum clearance: `-47.0 mm` to `-79.0 mm` (severe clip) → **`+3.05 mm` to `+7.07 mm`** (all 13/13 positive; thick-sock outer shell clearance `+3.41 mm` to `+4.67 mm`).
  - Shoe / strap minimum clearance: **`+3.03 mm`** / **`+5.89 mm` to `+9.77 mm`**.
  - `rainbag` raycast pick: `{ kind: "part", part: "rainbag" }`.
  - Audited other shoes (`maryjane`, `loafer`, `jelly`, `amber`) across `walk`/`seat`/`tile`: `tools/check.js` `throughMM` stays `0.17–1.00 mm` (within `1.8 mm` upper wall).

---

## 4. In-shoe liquid spreading into an unphysical flat sheet (volume & rheology mismatch)

- **Symptom**: Even a single `0.3 mL` drip or `2.0 mL` squirt inside a resting shoe immediately flooded wall-to-wall across the entire insole (including uphill over the sloped heel), violating liquid volume (~30–100× overstated) and liquid viscosity/texture.
- **Root causes**:
  1. `ShoePool` in `src/shoe/takenoff.js` floored `uSpread` at `0.16` (`reach = 0.016 + uSpread * 0.165` stretched by `1/0.82` along `Z` → `11–15 cm` diameter from one drop) and saturated `uFill = 1.0` at only `14 mL`, whereas true baked cavity integration measures `141.6 cm²` (`maryjane`) and `147.7 cm²` (`loafer`) insole area (`~58 mL` for `10 mm` forefoot depth, `~238 mL` before reaching the heel seat).
  2. `POOL_VERT` lifted the entire mesh via `max(seatY + 0.0006 + fillH*0.45, ...)` across the whole sloped heel/arch instead of separating localized capillary deposits from a true horizontal hydrostatic plane `y = V^{-1}(basinMl)`.
  3. Only a single `vec2 uOrigin` was stored (multiple squirts slid one giant sheet around), and `addLiquid` ignored `GEL_STYLES` rheology (`slump` / `stringy`) while inside-shoe splash sparks double-counted `+0.48 mL` back into `hitTestDrop`.
- **Fix** (`src/shoe/takenoff.js`, `src/fx/gel.js`):
  - Replaced `ShoePool` with a two-regime, strictly volume- and rheology-conserving solver on a `24 × 64` wall-tapered conformal mesh:
    - Up to `16` localized 3D meniscus-domed deposits (`V = h_0 (0.65\pi r^2 + 1.35 r \cdot \text{span})`), with smooth analytic insole + dome normals (zero `dFdx/dFdy` triangle faceting).
    - Per-deposit rheology (`slump`, `stringy`) drives thickness, capillary retention, and downhill creep speed (`jelly` stays compact & tall, `cream`/`honey` creep slowly, `clear`/`ink` run thinly downhill).
    - Precomputed 56-level exact cavity hydrostatic lookup table `V(y)` from `Last` SDF; a flat horizontal liquid plane appears **only** where `yWater = V^{-1}(basinMl) > insole(z)`.
  - Guarded inside-shoe ballistic sparks (`fromInside = true`) so 1 squirt deposits **exactly `2.00 mL`**.
- **Before → After** (`scene: 'shoe'`, `maryjane` / `jelly` / `loafer`):
  - `0.3 mL` single drip: wall-to-wall flooded sheet → **`r = 8.7 mm`, `h = 1.94 mm` localized drop, `basinMl = 0`**.
  - `2.0 mL` single squirt (`_fireGel`): `15 cm` flat sheet, `2.48 mL` double-counted → **exact `2.00 mL`** (`jelly`: `h = 2.44 mm, span = 3.6 mm`; `cream`: `h = 2.28 mm, span = 3.8 mm`; `clear`: `h = 1.24 mm, span = 12.1 mm`).
  - Heavy hydrostatic fills: `60 mL` in `jelly` → `yWater = 22.6 mm` (voxel ground truth `58.3 mL → 22.5 mm`), `75 mL` in `maryjane` → `25.0 mm`, `35 mL` in `loafer` → `17.8 mm`.

---

## 5. Resting Mary Jane shoes overlapping stepping feet

- **Symptom**: In `foam` and `tile` (`shoe: 'none'`), the kicked-off shoes placed at `(-0.24, 0, 0.04)` and `(-0.14, 0, -0.09)` clipped both the backward-stepping left foot and each other.
- **Root cause**: Left foot (`leg 1`) outer edge sweeps down to `x = -0.143 m` (`z ∈ [-0.112, 0.362]` in `stand`, `[-0.347, 0.438]` in `walk`), while `pairs[1]` reached `x = -0.078 m` (`-58.6 mm` overlap) and `pairs[0]`/`pairs[1]` overlapped each other by `-37.1 mm`.
- **Fix** (`src/shoe/takenoff.js`, `src/scenes/foam.js`, `src/scenes/tile.js`):
  - Repositioned resting pair in `foam` / `tile` to `(-0.262, baseY, 0.075)` and `(-0.252, baseY, -0.215)` (`baseY = 0.007` on memory foam pad, `0` on tiles), with `shoes` (`鞋旁`) close-up camera framing both insoles.
- **Before → After** (36-phase full gait/step 3D AABB sweep audit):
  - `foam-stand` / `foam-walk` / `tile-stand` / `tile-walk` foot-to-shoe clearance: `-58.6 / -49.3 / -54.2 / -49.3 mm` → **`+42.9 / +57.7 / +52.9 / +57.7 mm`**.
  - Shoe-to-shoe clearance: `-37.1 mm` → **`+63.3 mm`**.

---

## 6. Dirty-shoe `命令穿上` / `命令脱下` feature (Mary Jane & Crystal Mary Jane)

- **Scope** (`src/fx/wearmess.js`, `src/fx/foam.js`, `src/env/foamfloor.js`, `src/materials/{patch,skin,knit,leather}.js`, `src/main.js`, `src/ui/{panel,icons}.js`, `index.html`):
  - Active for `maryjane` and `jelly` (hidden for `loafer`/`amber`/`rainbag`); works directly inside `foam`/`tile`/`seat`/`ink` and carries soiled shoes seamlessly from standalone `shoe` (`实体鞋`) into the active foot scene.
  - **`命令穿上`**: Preserves exact per-shoe liquid state, coats foot/stocking (`uMess`) and Crystal Mary Jane inner wall (`uMess2.w`), spawns volume- & `stringy`-scaled dynamic collar/heel/strap filaments (`strings`), and squeezes excess volume (`>= 3.5 mL`) over the vamp/quarter/heel rim as 3D rivulets + floor/foam overflow puddles.
  - **`命令脱下`**: Restores leftover cavity liquid into the kicked-off shoes, pulls foot-to-shoe & hanging toe/sole viscous filaments, preserves wet/tinted foot coating, and transfers progressively depleting glossy colored 5-toe footprints + lift-off filaments onto Memory Foam / Fine Sand / Thermal Ice (`Foam.stain` `1024×320` GPU pass, `0 ms` overhead when clean) and checkerboard tiles (`Damp` + `GelSystem` floor smears).

---

## 7. Mirror scene (`mirror`) missing taken-off shoes

- **Symptom**: Entering `镜前` (`mirror`) unshod (`shoe: 'none'`) showed no resting kicked-off shoes on the floor, and transitioning from standalone `实体鞋` (`shoe`) via `命令穿上` skipped `mirror`.
- **Root cause**: `TakenOffShoes.place()` (`src/shoe/takenoff.js`) whitelisted `['shoe', 'seat', 'ink', 'tile', 'foam']` and omitted `'mirror'`; `src/main.js` `lastFootScene` likewise omitted `'mirror'`.
- **Fix** (`src/shoe/takenoff.js`, `src/scenes/mirror.js`, `src/main.js`):
  - Added `TakenOffShoes.restPose(sceneId)` as single source of truth including `'mirror'` (`[-0.245, 0, 0.065, ry: 0.14]` & `[-0.368, 0, 0.015, ry: 0.03]`), visible both directly in `hero` and reflected in the beveled glass mirror; added `shoes` (`鞋旁`) camera preset to `mirror.js` and added `'mirror'` to `lastFootScene`.
- **Verification** (36-phase full 14 s `STEPS` 3D vertex sweep):
  - Foot-to-shoe clearance: **`+68.1 mm`**.
  - Shoe-to-shoe clearance: **`+41.1 mm`**.
  - Shoe-to-mirror plane clearance: **`+243.7 mm`**.

---

## 8. Regression Suite Verification

- `node tools/readings.mjs`: **100% bit-identical** on every physical reading against pre-fix baseline (`docs/metrics.json` / `docs/fit.json` unaffected).
- `ego-browser nodejs < tools/check.js`: **`ok`** — 12/12 shoe/sock/fit combos green, 11/11 scenes `finite: true, glError: 0, leaked: [0, 0]`.
- `tools/liquid.js` (`light`, `transfer`):
  - `light`: `thin { dry: 0.628, wet: 0.822 }`, `thick { brightness: 0.74 }` (identical to `docs/liquid.json`).
  - `transfer`: `bare`/`thin`/`thick` × `still`/`slide`/`lift` all balanced within `0.022%` (`< 1%` bound).
