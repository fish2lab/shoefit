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

## 4. Regression Suite Verification

- `node tools/readings.mjs`: **100% bit-identical** on every physical reading against pre-fix baseline (`docs/metrics.json` / `docs/fit.json` unaffected).
- `ego-browser nodejs < tools/check.js`: **`ok`** — 12/12 shoe/sock/fit combos green, 11/11 scenes `finite: true, glError: 0, leaked: [0, 0]`.
- `tools/liquid.js` (`light`, `transfer`):
  - `light`: `thin { dry: 0.628, wet: 0.822 }`, `thick { brightness: 0.74 }` (identical to `docs/liquid.json`).
  - `transfer`: `bare`/`thin`/`thick` × `still`/`slide`/`lift` all balanced within `0.022%` (`< 1%` bound).
