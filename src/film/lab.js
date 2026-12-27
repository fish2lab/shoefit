import { DAY, X, board, track } from './board.js';
import { drift, lerp, mix, pose, ramp, settle, smoother } from './motion.js';

/**
 * Shoefit II — New Features & Fixes Promo Reel (`reel=lab`).
 * 13 beat-locked shots (68 beats × 0.7 s = 47.6 s @ 30 fps, 1428 frames).
 * Pure JS (no Three.js imports) so Node cue extraction reads this storyboard directly.
 */
const cap = (text, opts = {}) => [{ text, x: 0.055, y: 0.915, size: 0.0265, in: 0.25, ...opts }];
const atSec = (s) => s / 1.4;

export const { shots: SHOTS, beats: BEATS, frames: FRAMES } = board([
  // =========================================================================
  // ACT I — 透明光学与微气候 (Beats 0–16, 11.2 s)
  // =========================================================================

  // 1. Optical Beer-Lambert Amber Loafer + dynamic inner toe-box condensation fogging
  {
    id: 'amber_open', beats: 5,
    world: ['tile', { move: 'walk', shoe: 'amber', foot: 'thin', fx: true, fogBuild: 0.14 }],
    phase: 0.95, warm: 1.4, rate: () => 0.48,
    onStep(t, _dt, w) { w.setFog(lerp(0.14, 0.92, ramp(t, 0.4, 3.1))); },
    light: (t, T) => ({
      ...DAY,
      fade: ramp(t, 0.05, 0.95),
      env: lerp(0.28, 0.72, ramp(t, 0.2, T)),
      turn: lerp(1.8, -0.35, drift(t / T, 0.25)),
      key: lerp(0.7, 1.65, ramp(t, 0.2, 2.2)),
      rim: 2.3, fill: 1.8, bloom: 0.18,
    }),
    cam: (t, T, w) => mix(
      { at: [X, 0.056, track(w, 0.105, 0.95)], az: 50, el: 16, d: 0.56, ap: 3.8 },
      { at: [X, 0.062, track(w, 0.095, 0.95)], az: -12, el: 13, d: 0.48, ap: 3.6 },
      drift(t / T, 0.25),
    ),
    type: cap('琥珀乐福　光学折射与内壁起雾', { in: 0.65 }),
    cues: [[0.15, 'lamp', 1]],
  },

  // 2. Crystal Mary Jane — dense condensation fogged -> hairdryer warm defrost sweep revealing toes!
  {
    id: 'jelly_walk', beats: 5,
    world: ['tile', { move: 'walk', shoe: 'jelly', foot: 'thin', fx: true, fogBuild: 0.96 }],
    phase: 2.15, warm: 1.4, rate: () => 0.50,
    onStep(t, _dt, w) {
      const clearU = ramp(t, 1.25, 2.85);
      w.setFog(lerp(0.96, 0.10, clearU));
    },
    light: (t, T) => ({
      ...DAY, env: 0.72, turn: lerp(-0.8, 0.9, t / T), key: 1.55, rim: 2.4, fill: 1.9, bloom: 0.20,
    }),
    cam: (t, T, w) => mix(
      { at: [X, 0.062, track(w, 0.108, 0.95)], az: -28, el: 18, d: 0.56, ap: 3.8 },
      { at: [X, 0.058, track(w, 0.120, 0.95)], az: 34, el: 22, d: 0.46, ap: 3.4 },
      drift(t / T, 0.28),
    ),
    type: cap('水晶玛丽珍　车窗雾痕 · 热风除雾', { in: 0.25 }),
    cues: [[1.25, 'dryer', 1.65]],
  },

  // 3. Transparent Rainbag on slowed 2.6 s seated leg swing — strictly bounded internal warm mist!
  {
    id: 'rainbag_mist', beats: 6,
    world: ['seat', { shoe: 'rainbag', foot: 'thin', fx: true, steam: true, steamIntensity: 1.15, fogBuild: 0.84 }],
    phase: 0.45, warm: 2.4, rate: () => 1.0,
    light: (t, T) => ({
      ...DAY, env: 0.56, turn: lerp(0.7, -0.5, t / T), key: 1.35, rim: 2.8, fill: 1.6, bloom: 0.18,
    }),
    cam: (t, T, w) => mix(
      { at: [0.055, 0.315, 0.075 + 0.35 * w.shoe], az: 48, el: 9, d: 0.84, ap: 4.8 },
      { at: [0.068, 0.305, 0.088 + 0.35 * w.shoe], az: 10, el: 13, d: 0.58, ap: 3.8 },
      drift(t / T, 0.28),
    ),
    type: cap('透明雨鞋套　边界内热气物理约束', { in: 0.30 }),
    cues: [[0.20, 'steam', 3.6]],
  },

  // =========================================================================
  // ACT II — 触觉、压强与夜雨玻璃 (Beats 16–32, 11.2 s)
  // =========================================================================

  // 4. Glass Floor Under-View — bare sole pressing, pad flattening, blanching & condensation halo
  {
    id: 'glass_under', beats: 5,
    world: ['glass', { shoe: 'none', foot: 'bare', wall: false }],
    phase: atSec(0.55), warm: 1.6, rate: () => 1.0,
    light: (t, T) => ({
      ...DAY, bg: [0.004, 0.005, 0.008], wall: 0, env: 0.45, turn: lerp(-0.4, 0.5, t / T),
      key: 1.25, rim: 2.1, fill: 1.9, vignette: 0.65, bloom: 0.14,
    }),
    cam: (t, T) => {
      const u = drift(t / T, 0.25);
      return {
        p: [lerp(0.28, 0.10, u), lerp(-0.88, -0.44, u), lerp(0.18, 0.16, u)],
        at: [lerp(0.02, 0.048, u), 0.0, lerp(0.02, 0.045, u)],
        fov: lerp(22, 24, u), ap: 4.2, roll: lerp(-1.5, 0.8, u),
      };
    },
    type: cap('玻璃地板仰视　足底压扁与水汽圈', { in: 0.25 }),
    cues: [[0.65, 'glass_lift', 1.5]],
  },

  // 5. Viscoelastic Memory Foam — bare foot deeply pressed, then lifts revealing crisp 5-toe 3D imprint rebounding!
  {
    id: 'foam_press', beats: 5,
    world: ['foam', { shoe: 'none', foot: 'bare', move: 'stand', substrate: 'foam' }],
    phase: atSec(0.45), warm: 0.8, rate: () => 1.0,
    light: (t, T) => ({
      ...DAY, env: 0.54, turn: lerp(0.6, -0.4, t / T), key: 1.85, rim: 2.2, fill: 1.35, vignette: 0.45,
    }),
    cam: (t, T) => mix(
      { at: [0.066, 0.024, 0.015], az: 36, el: 26, d: 0.76, ap: 5.0 },
      { at: [0.066, 0.008, -0.010], az: -12, el: 34, d: 0.52, ap: 3.6 },
      drift(t / T, 0.30),
    ),
    type: cap('记忆海绵　三维深压与缓回弹', { in: 0.25 }),
    cues: [[0.45, 'foam_lift', 1.4]],
  },

  // 6. Night Rain Windshield — crimson brake lights, golden streetlamp bokeh, warm foggy sock prints on slanted glass
  {
    id: 'windshield_night', beats: 6,
    world: ['windshield', { shoe: 'none', foot: 'thin', wall: false }],
    phase: 0.5, warm: 3.4, rate: () => 1.0,
    light: (t, T) => ({
      ...DAY, bg: [0.003, 0.004, 0.009], wall: 0, env: 0.16, turn: 0,
      key: 0.24, fill: 0.14, rim: 0.35, exposure: 1.18, vignette: 0.62, bloom: 0.30,
    }),
    cam: (t, T) => {
      const u = drift(t / T, 0.28);
      return {
        p: [lerp(0.02, 0.24, u), lerp(0.05, 0.14, u), lerp(-1.14, -0.62, u)],
        at: [lerp(0.00, 0.015, u), lerp(0.255, 0.282, u), 0.16],
        fov: lerp(30, 26, u), ap: 4.5, roll: lerp(-0.6, 0.8, u),
      };
    },
    type: cap('雨夜前挡风玻璃　冷玻璃哈气雾痕', { in: 0.35 }),
    cues: [[0.0, 'rain', 4.2]],
  },

  // =========================================================================
  // ACT III — 实体鞋：2mL 液柱 · 鞋内积液 · 实时解扣 · 透明鞋灌注 (Beats 32–49, 11.9 s)
  // =========================================================================

  // 7. Solid Black Patent Mary Jane — live ~2 mL water-gun jets pouring INTO hollow insole + strap filament + glossy outer rivulet!
  {
    id: 'shoe_pour', beats: 6,
    world: ['shoe', { shoe: 'maryjane', open: false, fx: true }],
    phase: 0, warm: 0.2, rate: () => 1.0,
    init(w, step) {
      // Seed gentle starter pool in back shoe so both shoes feel alive from frame 0
      w.pourShoe(1, [0.0, 0.082], [-0.04, 0.32, 0.05], 'cream', { volumeMl: 3.5 });
      step(0.60);
    },
    events: [
      [0.25, (w) => w.pourShoe(0, [0.000, 0.088], [0.06, 0.32, 0.08], 'cream', { volumeMl: 3.2 })],
      [0.85, (w) => w.pourShoe(0, [-0.005, 0.062], [0.05, 0.34, 0.06], 'cream', { volumeMl: 3.0 })],
      [1.45, (w) => w.pourShoe(0, [0.004, 0.118], [0.06, 0.32, 0.09], 'cream', { volumeMl: 3.0 })],
      [2.05, (w) => w.squirtStrap(0, [0.08, 0.22, 0.16], 'cream', { volumeMl: 2.0 })],
      [2.65, (w) => w.squirtShoe(0, [0.028, 0.000, 0.048], [0.22, 0.16, 0.22], 'cream', { volumeMl: 2.0 })],
    ],
    light: (t, T) => ({
      ...DAY, env: 0.68, turn: lerp(0.5, -0.5, t / T), key: 1.65, rim: 2.1, fill: 1.9, bloom: 0.16,
    }),
    cam: (t, T, w) => {
      const c = w.shoeCenter(0), u = drift(t / T, 0.25);
      return {
        p: [lerp(c[0] + 0.05, c[0] + 0.28, u), lerp(0.37, 0.30, u), lerp(c[2] + 0.22, c[2] + 0.34, u)],
        at: [lerp(c[0], 0.02, u), lerp(0.034, 0.042, u), lerp(c[2] + 0.005, 0.00, u)],
        fov: 25, ap: 3.6,
      };
    },
    type: cap('实体鞋　2 mL 水枪液柱 · 鞋内贴合积液', { in: 0.25 }),
    cues: [[0.25, 'squirt', 1], [0.85, 'squirt', 1], [1.45, 'squirt', 1], [2.05, 'squirt', 0.9], [2.65, 'squirt', 0.9]],
  },

  // 8. Live Unbuckling Close-Up — metal buckle opens cleanly over collar rim while viscous filament stretches into swirling pool!
  {
    id: 'shoe_unbuckle', beats: 5,
    world: ['shoe', { shoe: 'maryjane', open: false, fx: true }],
    phase: 0, warm: 0.2, rate: () => 1.0,
    init(w, step) {
      w.pourShoe(0, [0.000, 0.088], [0.04, 0.32, 0.06], 'cream', { volumeMl: 3.4 });
      step(0.18);
      w.pourShoe(0, [-0.004, 0.060], [0.04, 0.32, 0.06], 'cream', { volumeMl: 3.2 });
      step(0.18);
      w.pourShoe(0, [0.003, 0.118], [0.04, 0.32, 0.06], 'cream', { volumeMl: 3.2 });
      step(0.18);
      w.squirtStrap(0, [0.06, 0.20, 0.14], 'cream', { volumeMl: 2.0 });
      w.pourShoe(1, [0.000, 0.084], [-0.04, 0.32, 0.05], 'cream', { volumeMl: 4.5 });
      step(1.0);
    },
    events: [
      [0.85, (w) => w.setOpen(true)],
      [1.55, (w) => w.pourShoe(0, [0.002, 0.095], [0.06, 0.30, 0.08], 'cream', { volumeMl: 2.2 })],
    ],
    light: (t, T) => ({
      ...DAY, env: 0.70, turn: lerp(-0.6, 0.6, t / T), key: 1.55, rim: 2.2, fill: 1.85, bloom: 0.16,
    }),
    cam: (t, T, w) => {
      const c = w.shoeCenter(0), u = drift(t / T, 0.22);
      return {
        p: [lerp(c[0] + 0.19, c[0] + 0.25, u), lerp(0.19, 0.16, u), lerp(c[2] + 0.23, c[2] + 0.15, u)],
        at: [c[0] + 0.004, 0.046, c[2] - 0.008],
        fov: 24, ap: 3.0,
      };
    },
    type: cap('实时开关搭扣　扣带悬垂粘丝', { in: 0.25 }),
    cues: [[0.85, 'buckle', 1], [1.55, 'squirt', 0.9]],
  },

  // 9a. Solid Crystal Mary Jane filled inside + outer glossy rivulet (see swirling creamy pool straight through crystal wall!)
  {
    id: 'shoe_crystal', beats: 3,
    world: ['shoe', { shoe: 'jelly', open: false, fx: true }],
    phase: 0, warm: 0.2, rate: () => 1.0,
    init(w, step) {
      for (const zLoc of [0.058, 0.090, 0.124]) {
        w.pourShoe(0, [0.000, zLoc], [0.04, 0.32, 0.06], 'cream', { volumeMl: 3.4 });
        step(0.14);
      }
      w.pourShoe(1, [0.000, 0.085], [-0.04, 0.32, 0.06], 'cream', { volumeMl: 5.5 });
      w.squirtShoe(0, [0.026, -0.002, 0.042], [0.22, 0.16, 0.22], 'cream', { volumeMl: 2.0 });
      step(0.95);
    },
    events: [
      [0.30, (w) => w.pourShoe(0, [0.004, 0.102], [0.05, 0.32, 0.08], 'cream', { volumeMl: 2.4 })],
    ],
    light: (t, T) => ({
      ...DAY, env: 0.76, turn: lerp(0.9, -0.4, t / T), key: 1.60, rim: 2.5, fill: 1.9, bloom: 0.20,
    }),
    cam: (t, T) => {
      const u = drift(t / T, 0.22);
      return {
        p: [lerp(0.36, 0.42, u), lerp(0.30, 0.24, u), lerp(0.38, 0.28, u)],
        at: [0.005, 0.040, 0.005],
        fov: 25, ap: 3.6,
      };
    },
    type: cap('水晶实体鞋　透视内腔旋涡积液', { in: 0.20 }),
    cues: [[0.30, 'squirt', 0.9]],
  },

  // 9b. Solid Amber Loafer filled inside + collar drips & delicate clinging threads!
  {
    id: 'shoe_amber', beats: 3,
    world: ['shoe', { shoe: 'amber', open: false, fx: true }],
    phase: 0, warm: 0.2, rate: () => 1.0,
    init(w, step) {
      for (const zLoc of [0.058, 0.090, 0.122]) {
        w.pourShoe(0, [0.000, zLoc], [0.04, 0.32, 0.06], 'cream', { volumeMl: 3.2 });
        step(0.14);
      }
      w.pourShoe(1, [0.000, 0.084], [-0.04, 0.32, 0.06], 'cream', { volumeMl: 5.0 });
      w.squirtShoe(0, [0.025, 0.006, 0.032], [0.22, 0.16, 0.20], 'cream', { volumeMl: 2.0 });
      w.squirtShoe(0, [0.022, 0.008, -0.004], [0.22, 0.16, 0.16], 'cream', { volumeMl: 2.0 });
      step(1.0);
    },
    events: [
      [0.35, (w) => w.squirtShoe(1, [0.024, 0.004, 0.028], [0.20, 0.16, 0.20], 'cream', { volumeMl: 2.0 })],
    ],
    light: (t, T) => ({
      ...DAY, env: 0.74, turn: lerp(-0.5, 0.8, t / T), key: 1.65, rim: 2.4, fill: 1.8, bloom: 0.19,
    }),
    cam: (t, T) => {
      const u = drift(t / T, 0.22);
      return {
        p: [lerp(0.38, 0.30, u), lerp(0.28, 0.34, u), lerp(0.30, 0.40, u)],
        at: [0.005, 0.042, 0.005],
        fov: 25, ap: 3.6,
      };
    },
    type: cap('琥珀实体鞋　鞋口流挂与拉丝', { in: 0.20 }),
    cues: [[0.35, 'squirt', 0.9]],
  },

  // =========================================================================
  // ACT IV — 舒缓摆腿 · 悬垂拉丝 · 弯月液泊 (Beats 49–60, 7.7 s)
  // =========================================================================

  // 10. Slowed Seated Swing (0.48× dreamy slow-mo) — creamy jets coat hanging white-stockinged toes, forming vertical teardrops & U-loops above kicked-off shoes!
  {
    id: 'seat_drip', beats: 6,
    world: ['seat', { shoe: 'none', foot: 'thin', fx: true, takenOff: true, takenOffShoe: 'maryjane', steam: true, steamIntensity: 0.65 }],
    phase: 0.65, warm: 1.8, rate: () => 0.48,
    init(w, step) {
      w.pourShoe(0, [0.000, 0.088], [0.04, 0.26, 0.06], 'cream', { volumeMl: 4.2 });
      w.pourShoe(1, [0.000, 0.084], [-0.04, 0.26, 0.06], 'cream', { volumeMl: 2.4 });
      w.squirtFoot(0, [0.004, 0.018, 0.168], [0.24, 0.08, 0.20], 'cream', { volumeMl: 2.0 });
      step(0.95);
    },
    events: [
      [0.35, (w) => w.squirtFoot(0, [-0.004, 0.015, 0.142], [0.22, 0.06, 0.22], 'cream', { volumeMl: 2.0 })],
      [1.15, (w) => w.squirtFoot(0, [0.008, 0.022, 0.178], [0.20, 0.04, 0.24], 'cream', { volumeMl: 2.0 })],
      [2.05, (w) => w.squirtFoot(1, [-0.004, 0.018, 0.165], [-0.22, 0.06, 0.22], 'cream', { volumeMl: 2.0 })],
    ],
    light: (t, T) => ({
      ...DAY, env: 0.62, turn: lerp(0.5, -0.4, t / T), key: 1.55, rim: 2.5, fill: 1.8, bloom: 0.17,
    }),
    cam: (t, T, w) => mix(
      { at: [0.040, 0.205, 0.088 + 0.20 * w.shoe], az: 44, el: 7, d: 0.96, ap: 4.8 },
      { at: [0.045, 0.175, 0.085 + 0.18 * w.shoe], az: 16, el: 10, d: 0.80, ap: 4.2 },
      drift(t / T, 0.26),
    ),
    type: cap('舒缓摆腿　悬垂泪滴与 U 形拉丝', { in: 0.30 }),
    cues: [[0.35, 'squirt', 0.9], [1.15, 'squirt', 0.9], [2.05, 'squirt', 0.85], [2.65, 'drip', 1]],
  },

  // 11. Low Grazing Macro — Directional Crescent-Rimmed Glossy Floor Puddles + Kicked-Off Solid Shoes Filled with Warm Mist
  {
    id: 'puddle_macro', beats: 5,
    world: ['seat', { shoe: 'none', foot: 'thin', fx: true, takenOff: true, takenOffShoe: 'maryjane', steam: true, steamIntensity: 0.75 }],
    phase: 1.25, warm: 1.4, rate: () => 0.7,
    init(w, step) {
      for (const zLoc of [0.058, 0.090, 0.122]) {
        w.pourShoe(0, [0.000, zLoc], [0.04, 0.28, 0.06], 'cream', { volumeMl: 3.2 });
        step(0.14);
      }
      w.squirtStrap(0, [0.06, 0.22, 0.14], 'cream', { volumeMl: 2.0 });
      w.pourShoe(1, [0.000, 0.084], [-0.04, 0.28, 0.06], 'cream', { volumeMl: 4.2 });
      // Glossy crescent-rimmed floor puddles resting on the dark & light tiles right beside the kicked-off shoes
      w.puddle(-0.015, 0.145, 'cream', 0.032);
      w.puddle(0.030, 0.175, 'cream', 0.022);
      w.puddle(-0.048, 0.172, 'cream', 0.018);
      step(1.0);
    },
    events: [
      [1.10, (w) => w.squirtRay([-0.015, 0.28, 0.145], [-0.015, 0.0, 0.145], 'cream', { volumeMl: 1.4, speed: 1.9 })],
    ],
    light: (t, T) => ({
      ...DAY, env: 0.66, turn: lerp(-0.5, 0.6, t / T), key: 1.65, rim: 2.4, fill: 1.75, bloom: 0.18,
    }),
    cam: (t, T) => {
      const u = drift(t / T, 0.25);
      return {
        p: [lerp(0.22, 0.28, u), lerp(0.22, 0.30, u), lerp(0.36, 0.32, u)],
        at: [lerp(-0.01, -0.02, u), lerp(0.026, 0.042, u), lerp(0.135, 0.115, u)],
        fov: 25, ap: 3.4,
      };
    },
    type: cap('弯月高光液泊　鞋内余温微雾', { in: 0.25 }),
    cues: [[1.22, 'drip', 1.1]],
  },

  // =========================================================================
  // ACT V — 余韵与片尾字卡 (Beats 60–68, 5.6 s)
  // =========================================================================

  // 12. Serene Crane Pull-Back over Solid Black Patent Mary Janes (filled + filament + crescent puddle + delicate steam) -> Title Card
  {
    id: 'finale', beats: 8,
    world: ['shoe', { shoe: 'maryjane', open: true, fx: true, steam: true, steamIntensity: 0.60 }],
    phase: 0, warm: 0.2, rate: () => 1.0,
    init(w, step) {
      for (const zLoc of [0.058, 0.090, 0.122]) {
        w.pourShoe(0, [0.000, zLoc], [0.04, 0.30, 0.06], 'cream', { volumeMl: 3.2 });
        step(0.14);
      }
      w.squirtStrap(0, [0.06, 0.22, 0.14], 'cream', { volumeMl: 2.0 });
      w.squirtShoe(0, [0.030, -0.002, 0.045], [0.22, 0.16, 0.22], 'cream', { volumeMl: 2.0 });
      w.pourShoe(1, [0.000, 0.084], [-0.04, 0.30, 0.06], 'cream', { volumeMl: 4.5 });
      w.puddle(0.165, 0.055, 'cream', 0.030);
      w.puddle(0.195, 0.028, 'cream', 0.019);
      step(1.2);
    },
    light: (t, T) => ({
      ...DAY,
      fade: 1 - 0.78 * ramp(t, 1.9, 4.4),
      env: lerp(0.68, 0.34, ramp(t, 1.8, 4.4)),
      turn: lerp(0.3, -0.5, t / T),
      key: lerp(1.60, 0.55, ramp(t, 1.5, 4.2)),
      rim: lerp(2.2, 1.4, ramp(t, 1.8, 4.4)),
      vignette: lerp(0.48, 0.90, ramp(t, 1.6, 4.2)),
      bloom: 0.18,
    }),
    cam: (t, T) => {
      const u = settle(t / T, 1.9);
      return {
        p: [lerp(0.34, 0.56, u), lerp(0.28, 0.44, u), lerp(0.36, 0.58, u)],
        at: [lerp(0.01, -0.01, u), lerp(0.042, 0.030, u), lerp(0.005, -0.01, u)],
        fov: 25, ap: 4.5,
      };
    },
    end: true,
    type: 'end',
    endMeta: {
      in: 2.45,
      title: 'shoefit',
      sub: '透明光学 · 非牛顿流体 · 实体鞋交互',
      credit: 'three.js　WebGL2　Optics · SDF ShoePool · Tactile Lab　Piano: Salamander Grand, Alexander Holm, CC BY 3.0',
    },
  },
]);

export { BEAT, FPS, CYCLE, alive, phaseAt } from './board.js';
