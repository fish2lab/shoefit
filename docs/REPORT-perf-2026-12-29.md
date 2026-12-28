# Performance Optimization Report — Round 2 (2026-12-29)

Measured on Apple M5 Pro (WebGL2 / ANGLE Metal, solo GPU via `tools/bench.js`, `frames: 40`, `2880×1800` Retina DPR=2) before and after Round 2 render + simulation optimizations, with zero degradation to `docs/metrics.json`, `docs/fit.json`, `tools/check.js`, `tools/liquid.js`, or visual parity.

---

## 1. Summary of Targeted Waterfall Optimizations

### Render Pipeline (`perf(render)`)
1. **Half-res bokeh gather + full-res subject composite (`src/core/lens.js`)**: Moved `LensPass` background blur from full-res `44`-tap gather to half-res (`w/2 × h/2`, `HalfFloatType`) `24`-tap gather with a full-res sharp foreground composite (bypassing half-res pass when `uMax <= 0` for `Still.present()`). Cut `lens` pass from `3.3–4.1 ms → 1.1–1.3 ms` on `seat`/`ink` and `1.8–2.0 ms → 0.6–0.8 ms` on `walk`/`wet`.
2. **Floor reflection early-out & shader pruning (`src/env/floor.js`, `src/env/wetfloor.js`, `src/env/tiles.js`, `src/env/planar.js`)**:
   - Exact early-out on unreflected floor pixels (`n == 0` skips the 24–28-tap reflection blur loop → single `softbox(rr)`), 16-tap Vogel blur where `n > 0`.
   - Cached 4-neighbor `surf()` reads once in `wetfloor.js` and skipped when `pool <= 0.001` (saves 10–18 texture fetches/px).
   - Guarded 9-cell Voronoi `beads()` on `w > 0.015`, `grain` on `w > 0.`, and grout noise on `tile < 0.999` in `tiles.js`.
   - Lowered default planar reflection target from `1280×720 → 960×540`.
3. **Leaner shadow / AO / contact sampling (`src/vendor/pcss.js`, `src/core/stage.js`, `src/core/contact.js`, `src/foot/leg.js`)**:
   - PCSS `findBlocker` `12 → 8` taps, PCF `24 → 16` taps.
   - N8AO `aoSamples` `16 → 12`, `denoiseSamples` `8 → 6`.
   - `ContactPass` depth march `STEPS` `12 → 8`.
   - Skipped redundant shadow map draw on `sockThin` (`castShadow = !(S.veil && this.skin)`) since `this.skin` already casts the identical leg silhouette (**`-267k` shadow triangles/frame**).

### Simulation Pipeline (`perf(sim)`)
4. **Extremal-hull `RainBag` envelope (`src/shoe/rainbag.js`)**: Replaced naive `i % stride` (~9,942 vertices/leg) with constructor-time bind-pose `(44 height bands × 60 angular sectors)` extremal-hull decimation (`<= 2,640` exact hull vertices/leg), static-shoe fast path with 3-bin dilation, and `Math.sqrt` replacing `Math.hypot`. Cut `RainBag.update()` from `0.540 ms → 0.194 ms`/leg (`2.8×` faster) while *improving* 13-case radial containment (`+4.16..+6.94 mm`).
5. **Skinning & cling hot loops (`src/foot/layer.js`, `src/sock/cling.js`)**: Added 1-bone fast path in `Layer.update()`, hoisted `checkCalf` in `Layer.finish()`, and unrolled `Cling` inner loops removing ~40k per-frame `[A, B, C]` array allocations.

---

## 2. Before vs. After — `2880×1800` Retina (DPR=2, `frames: 40`)

| Scene / Shoe (`thin`) | `full` Before | `full` After | Δ `full` | `draw` Before → After | `sim` Before → After | `over16` (/40) | `ktris` Before → After |
| --- | ---: | ---: | ---: | :---: | :---: | :---: | :---: |
| `walk / maryjane` | 16.2 ms | **12.1 ms** | **-25.3%** | 10.8 → **7.2 ms** | 3.6 → 3.5 ms | 11 → **0** | 1202k → **935k** |
| `walk / none` | 14.8 ms | **10.5 ms** | **-29.1%** | 10.8 → **7.0 ms** | 2.6 → 2.5 ms | 0 → **0** | 972k → **705k** |
| `walk / rainbag` | 17.9 ms | **13.4 ms** | **-25.1%** | 11.7 → **8.1 ms** | 4.5 → **3.8 ms** | 39 → **0** | 1239k → **972k** |
| `wet / maryjane` | 17.7 ms | **13.7 ms** | **-22.6%** | 11.7 → **7.9 ms** | 4.8 → 4.7 ms | 40 → **0** | 1433k → **1166k** |
| `wet / none` | 19.3 ms | **15.6 ms** | **-19.2%** | 12.0 → **7.9 ms** | 5.6 → 6.0 ms | 40 → **13** | 988k → **722k** |
| `wet / rainbag` | 20.8 ms | **15.7 ms** | **-24.5%** | 12.7 → **8.9 ms** | 6.5 → **5.3 ms** | 40 → **10** | 1505k → **1238k** |
| `tile / maryjane` | 19.0 ms | **14.5 ms** | **-23.7%** | 13.5 → **9.0 ms** | 4.6 → 4.6 ms | 40 → **0** | 1429k → **1162k** |
| `tile / none` | 18.1 ms | **13.4 ms** | **-26.0%** | 14.2 → **9.7 ms** | 2.9 → 2.8 ms | 40 → **0** | 1533k → **1276k** |
| `tile / rainbag` | 22.3 ms | **16.8 ms** | **-24.7%** | 15.0 → **10.7 ms** | 6.3 → **5.2 ms** | 40 → **31** | 1502k → **1235k** |
| `seat / maryjane` | 16.9 ms | **12.9 ms** | **-23.7%** | 11.0 → **6.9 ms** | 4.8 → 4.8 ms | 33 → **0** | 1432k → **1166k** |
| `seat / none` | 14.8 ms | **10.5 ms** | **-29.1%** | 11.0 → **6.8 ms** | 2.7 → 2.7 ms | 0 → **0** | 1338k → **1082k** |
| `seat / rainbag` | 20.0 ms | **14.7 ms** | **-26.5%** | 11.9 → **8.0 ms** | 6.7 → **5.2 ms** | 40 → **0** | 1505k → **1239k** |
| `ink / maryjane` | 19.5 ms | **15.8 ms** | **-19.0%** | 11.3 → **8.1 ms** | 6.1 → 6.1 ms | 40 → **1** | 1433k → **1166k** |
| `ink / none` | 17.9 ms | **14.1 ms** | **-21.2%** | 11.2 → **7.4 ms** | 4.5 → 4.5 ms | 40 → **8** | 1233k → **977k** |
| `ink / rainbag` | 21.9 ms | **17.5 ms** | **-20.1%** | 12.2 → **9.0 ms** | 7.8 → **6.5 ms** | 40 → **40** | 1506k → **1239k** |

- **Total dropped 60 fps frames (`over16`) across all 600 benchmark frames**: **`483/600` (80.5%) → `103/600` (17.2%)**; **9/15 scenarios at `0/40`** (and `10/15` ≤ `1/40`) even at full `2880×1800` Retina!
- **`foam` scene at `2880×1800` Retina (clean, `Foam.stain` bypassed)**: `foam` **`12.2 ms`** (`p95 12.9`, `over16 0`), `sand` **`12.0 ms`** (`p95 12.3`, `over16 0`), `ice` **`12.5 ms`** (`p95 12.6`, `over16 0`).
- **Standard `1440×900` (DPR=1)**: `walk` `6.3–8.7 ms`, `wet` `10.1–10.7 ms`, `tile` `8.3–13.0 ms` (all `0/40` `over16` except `wet/none` `6/40` due to `S.manual` sync readback).

---

## 3. Remaining Known Weak Spots
- `wet/none` p95 (`27.9 ms` @ 2880×1800) reflects `Soak` synchronous `readPixels` under `S.manual = true` benchmark mode (interactive frames use async PBO).
- `ink/rainbag` (`17.5 ms` @ 2880×1800) and `tile/rainbag` (`16.8 ms`) sit ~0.8–1.5 ms above 16.67 ms at full Retina because both run full `512×768` GPU `Soak` / `2560×384` `Damp` passes plus 2-leg `RainBag` + planar reflection simultaneously.

## 4. Verification
- `node tools/readings.mjs`: 100% bit-identical to pre-optimization baseline.
- `ego-browser nodejs < tools/check.js`: `ok` (12/12 combos, 11/11 scenes `finite: true, glError: 0, leaked: [0, 0]`).
- `tools/liquid.js` (`light`, `transfer`): exact parity (`thin {dry: 0.628, wet: 0.822}`, `thick {brightness: 0.74}`, transfer `< 0.022%`).
- 13-case `RainBag` 3D containment: `+4.16..+6.94 mm` leg, `+3.12 mm` shoe, `+4.24..+4.54 mm` thick-sock shell.
