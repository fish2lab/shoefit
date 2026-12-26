import { DAY, X, board, onFloor, track } from './board.js';
import { drift, lerp, mix, pose, ramp, settle, smoother } from './motion.js';

// Close-ups of shoes and soles from many cameras, on the tiles, on the chair and at the mirror. Same grammar as shots.js.
const wear = (shoe, foot, o) => ({ shoe, foot, ...o }), walk = (shoe, foot) => ['tile', wear(shoe, foot, { move: 'walk' })], stand = (shoe, foot) => ['tile', wear(shoe, foot, { move: 'stand' })], at = (s) => s / 1.4;
export const { shots: SHOTS, beats: BEATS, frames: FRAMES } = board([
  // ---- walking on the tiles
  { id: 'low', beats: 4, world: walk('maryjane', 'thin'), cam: (t, T, w) => { const u = t / T; return { p: [lerp(0.34, 0.44, u), lerp(0.030, 0.055, smoother(u)), onFloor(w, 1.30)], at: [X, lerp(0.095, 0.078, u), track(w, 0.13, 0.95)], fov: lerp(17, 30, smoother(u * 1.3)), ap: 7, roll: lerp(-1, 0.4, u) }; } },
  { id: 'side', beats: 3, world: walk('maryjane', 'thin'), cam: (t, T, w) => mix({ at: [X, 0.074, track(w, 0.11)], az: 26, el: 7, d: 0.86, ap: 6 }, { at: [X, 0.064, track(w, 0.08)], az: -24, el: 12, d: 0.62, ap: 5 }, drift(t / T, 0.25)) },
  { id: 'toeoff', beats: 3, world: walk('maryjane', 'thin'), phase: 4.44, rate: () => 0.30, light: (t, T) => ({ ...DAY, turn: lerp(-0.5, 0.3, t / T), fill: 2.6 }), cam: (t, T, w) => mix({ at: [X, 0.040, track(w, 0.090, 1)], az: -58, el: 5, d: 0.52, ap: 4 }, { at: [X, 0.056, track(w, 0.100, 1)], az: -80, el: 8, d: 0.46, ap: 4 }, drift(t / T, 0.3)) },
  { id: 'vamp', beats: 2, world: walk('maryjane', 'thin'), phase: 6.10, rate: () => 0.30, light: (t, T) => ({ ...DAY, turn: lerp(0.9, -0.4, t / T), key: 1.2, fill: 1.4 }), cam: (t, T, w) => mix({ at: [X, 0.060, track(w, 0.165, 1)], az: 58, el: 34, d: 0.29, ap: 3.2 }, { at: [X + 0.01, 0.070, track(w, 0.110, 1)], az: 22, el: 26, d: 0.27, ap: 3.2 }, drift(t / T, 0.2)) },
  { id: 'saddle', beats: 2, world: walk('loafer', 'thick'), phase: 7.12, rate: () => 0.30, light: (t, T) => ({ ...DAY, turn: lerp(1.2, -0.3, t / T), key: 1.2, fill: 1.4 }), cam: (t, T, w) => mix({ at: [X, 0.058, track(w, 0.120, 1)], az: 70, el: 36, d: 0.33, ap: 3.4 }, { at: [X, 0.060, track(w, 0.110, 1)], az: 30, el: 24, d: 0.31, ap: 3.4 }, drift(t / T, 0.2)) },
  // ---- a foot is lifted, and what it leaves dries up
  { id: 'lift', beats: 4, world: stand('none', 'bare'), phase: at(1.15), warm: 1.1, cam: (t, T) => mix({ at: [X, 0.050, 0.02], az: 34, el: 13, d: 0.92, ap: 6 }, { at: [X, 0.004, 0.00], az: 8, el: 36, d: 0.70, ap: 6 }, smoother(t / T)) },
  { id: 'print', beats: 8, world: stand('none', 'bare'), phase: at(3.1), warm: 3.05, light: () => ({ ...DAY, key: 1.3 }), cam: (t, T) => mix({ at: [0.066, 0, 0.035], az: 20, el: 46, d: 0.56, ap: 4 }, { at: [0.074, 0, 0.045], az: -10, el: 38, d: 0.42, ap: 4 }, drift(t / T, 0.35)) },
  // ---- on the chair
  { id: 'swing', beats: 5, world: ['seat', wear('maryjane', 'thin')], phase: 1, cam: (t, T) => mix({ at: [0, 0.300, 0.05], az: 44, el: 3, d: 1.35, ap: 7 }, { at: [0.02, 0.310, 0.06], az: 12, el: 5, d: 0.98, ap: 7 }, drift(t / T, 0.25)) },
  { id: 'under', beats: 4, world: ['seat', wear('maryjane', 'thin')], phase: 5, light: (t, T) => ({ ...DAY, turn: lerp(0.4, -0.3, t / T), fill: 2.6 }), cam: (t, T, w) => mix({ at: [0.05, 0.285, 0.06 + 0.35 * w.shoe], az: 62, el: -26, d: 0.66, ap: 5 }, { at: [0.05, 0.290, 0.05 + 0.35 * w.shoe], az: 14, el: -20, d: 0.56, ap: 5 }, drift(t / T, 0.3)) },
  { id: 'sole', beats: 3, world: ['seat', wear('loafer', 'thick')], phase: 8, light: (t, T) => ({ ...DAY, turn: lerp(-0.6, 0.2, t / T), fill: 2.6 }), cam: (t, T, w) => mix({ at: [0.07, 0.270, 0.09 + 0.6 * w.shoe], az: 84, el: -34, d: 0.46, ap: 4 }, { at: [0.07, 0.275, 0.07 + 0.6 * w.shoe], az: 40, el: -30, d: 0.42, ap: 4 }, drift(t / T, 0.3)) },
  // ---- at the mirror
  { id: 'mirror', beats: 5, world: ['mirror', wear('maryjane', 'thin')], phase: at(1.0), warm: 1, cam: (t, T) => mix({ at: [-0.03, 0.105, -0.06], az: 50, el: 13, d: 1.22, ap: 9 }, { at: [-0.04, 0.100, -0.10], az: 28, el: 9, d: 0.98, ap: 9 }, drift(t / T, 0.25)) },
  { id: 'behind', beats: 3, world: ['mirror', wear('maryjane', 'thin')], phase: at(1.9), rate: () => 0.40, warm: 1.8, cam: (t, T) => mix({ at: [-0.14, 0.095, -0.38], az: 54, el: 8, d: 0.66, ap: 7, rack: 0.50 }, { at: [-0.13, 0.090, -0.38], az: 40, el: 10, d: 0.56, ap: 7, rack: 0.50 }, drift(t / T, 0.3)) },
  { id: 'bevel', beats: 2, world: ['mirror', wear('maryjane', 'thin')], phase: at(4.0), warm: 1.4, cam: (t, T) => mix({ at: [0.085, 0.070, -0.62], az: 58, el: 14, d: 0.52, ap: 3 }, { at: [0.105, 0.050, -0.63], az: 40, el: 18, d: 0.40, ap: 3 }, drift(t / T, 0.2)) },
  // ---- up and away
  { id: 'above', beats: 4, world: walk('maryjane', 'thin'), cam: (t, T, w) => { const u = settle(t / T, 2.0); return pose({ at: [lerp(X, 0.02, u), lerp(0.06, 0, u), track(w, 0.10)], az: lerp(24, 4, u), el: lerp(24, 47, u), d: lerp(0.62, 1.10, u), ap: 7 }); }, light: (t, T) => ({ ...DAY, fade: 1 - ramp(t, T - 0.7, T - 0.05) }) },
]);
export { BEAT, FPS, CYCLE, alive, phaseAt } from './board.js';
