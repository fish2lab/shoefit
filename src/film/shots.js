import { breath, drift, glide, leave, lerp, mix, pose, ramp, settle, smoother, spring, through } from './motion.js';

// The storyboard. One beat is one step: a cycle is 1.40 s with two heel strikes, so 0.70 s, 85.7 bpm, 21 frames at 30 fps. Every cut is on a step.
export const FPS = 30, BEAT = 0.7, CYCLE = 1.4;
/**
 * {id, beats, world: [name, options], phase: gait phase at the cut in (default: in step with the film), rate(t): speed of the walk, warm: seconds walked before,
 *  cam(t, T, w): an orbit pose or {p, at} (motion.js); `at` is in world space, w.shoe = z of the near shoe, w.belt = metres walked since the cut in,
 *  light(t, T): see LIGHT in index.js, spread(part, t), wipe(t): z of the scan plane past the near shoe, type: captions, cues: sounds that are not steps}
 */
const track = (w, z = 0.12, k = 0.9) => w.shoe * k + z, X = 0.05;
/** where a camera standing on the floor is, for a walker who has gone `belt` metres since it was put down */
const onFloor = (w, z) => z - w.belt;
const NAME = { maryjane: '玛丽珍', loafer: '乐福鞋', thin: '薄白丝', thick: '厚白袜', bare: '裸足' };
const wear = (shoe, foot) => ({ shoe, foot }), worn = (shoe, foot) => [{ text: `${NAME[shoe]}　${NAME[foot]}`, x: 0.055, y: 0.915, size: 0.0265, in: -1 }], only = (foot, at = -1) => [{ text: NAME[foot], x: 0.055, y: 0.915, size: 0.0265, in: at }];

/** the orbit that runs through every change of clothes: the camera never stops, only the shoe does */
const RING = (b, o) => (t, T, w) => { const s = b + t / BEAT; return pose({ az: -46 + s * 10.2, el: 9 + 5 * Math.sin(s * 0.55), ...o, d: o.d * Math.exp(-0.05 * t), at: [X + (o.x || 0), o.y, track(w, o.z ?? 0.12)] }); };
const DAY = { env: 0.62, turn: 0, key: 1.5, rim: 1.9, fill: 2.2, glow: 1 };

export const SHOTS = [
  // ---- the lamp comes on
  { id: 'edge', beats: 4, world: ['still', wear('maryjane')], light: (t, T) => ({ ...DAY, fade: ramp(t, 0.15, 1.3), env: lerp(0.10, 0.62, ramp(t, 0.4, T)), turn: lerp(2.5, 0.25, drift(t / T, 0.2)), key: 0.25, rim: lerp(2.6, 1.6, t / T), fill: lerp(0.0, 0.5, ramp(t, 1, T)), glow: 0.5 }),
    cam: (t, T) => mix({ at: [0.030, 0.020, 0.118], az: 52, el: 4, d: 0.34, ap: 5 }, { at: [0.030, 0.034, -0.045], az: 14, el: 9, d: 0.40, ap: 5 }, drift(t / T, 0.25)) },
  { id: 'buckle', beats: 2, world: ['still', wear('maryjane')], light: (t, T) => ({ ...DAY, turn: lerp(-0.9, 0.7, t / T), key: 1.0, fill: 1.0 }),
    cam: (t, T, w) => { const u = drift(t / T, 0.2), [x, y, z] = w.buckle; return mix({ at: [x, y - 0.004, z + 0.012], az: 40, el: 30, d: 0.20, ap: 3.2, rack: 0.03 }, { at: [x, y, z], az: 8, el: 18, d: 0.165, ap: 3.2, rack: 0 }, u, ramp(t, 0, T * 0.8)); } },
  { id: 'saddle', beats: 2, world: ['still', wear('loafer')], light: (t, T) => ({ ...DAY, turn: lerp(1.3, -0.5, t / T), key: 1.1, fill: 1.0 }),
    cam: (t, T) => mix({ at: [0.004, 0.070, 0.055], az: 74, el: 34, d: 0.27, ap: 3.4 }, { at: [0.012, 0.066, 0.020], az: 38, el: 26, d: 0.25, ap: 3.4 }, drift(t / T, 0.2)) },
  { id: 'parts', beats: 4, world: ['still', wear('maryjane')], light: (t, T) => ({ ...DAY, turn: lerp(0.8, -0.2, t / T), key: 1.7 }),
    spread(k, t) { const order = { heel: 0, sole: 1, lining: 2, upper: 2.6, trim: 3.4, saddle: 3.4, strap: 4.2, buckle: 5 }, t0 = 1.05 + order[k] * 0.175; return 1 - spring(t - t0, 2.6, 0.80) + 0.05 * Math.sin(t * 1.3 + order[k]) * (1 - ramp(t, 0.8, t0 + 0.05)); }, lift: (t) => 0.070 * (1 - spring(t - 2.1, 2.0, 0.95)),
    cues: [0, 1, 2, 3.4, 4.2, 5].map((k) => [1.05 + k * 0.175 + 0.13, 'tap', 0.5 + k * 0.08]),
    cam: (t, T) => mix({ at: [0, 0.140, 0.004], az: 50, el: 13, d: 1.22, ap: 6 }, { at: [0, 0.066, 0.006], az: 4, el: 8, d: 0.80, ap: 6 }, ramp(t, 0.9, T + 0.3) * 0.9 + 0.1 * t / T) },

  // ---- first statement: it walks
  { id: 'arrive', beats: 5, world: ['walk', wear('maryjane', 'thin')], light: (t) => { const u = ramp(t, 0.2, 2.6); return { ...DAY, env: lerp(0.26, 0.62, u), key: lerp(0.25, 1.5, u), fill: lerp(0.25, 2.2, u), rim: lerp(3.4, 1.9, u), wall: lerp(1.5, 1, u) }; }, type: worn('maryjane', 'thin').map((q) => ({ ...q, in: 1.4 })),
    cam: (t, T, w) => { const u = t / T, y = 0.040 + 0.02 * smoother(u); return { p: [lerp(0.20, 0.46, u), y, onFloor(w, 1.62)], at: [lerp(0.03, 0.05, u), lerp(0.105, 0.085, smoother(u * 1.6)), track(w, 0.13, 0.95)], fov: lerp(15, 28, smoother(u * 1.35)), ap: 7, roll: lerp(-1.2, 0.4, u) }; } },
  { id: 'beside', beats: 6, world: ['walk', wear('maryjane', 'thin')], light: () => DAY, type: worn('maryjane', 'thin'),
    cam: (t, T, w) => through([[0, { at: [X, 0.082, track(w)], az: 40, el: 7, d: 1.12, ap: 7 }], [1.9, { at: [X, 0.085, track(w)], az: 6, el: 10, d: 0.98, ap: 7 }], [T, { at: [X, 0.074, track(w, 0.055)], az: -44, el: 12, d: 0.62, ap: 6 }]], t) },

  // ---- without the shoe: the foot itself, how it bends, and what the knit does to it
  { id: 'foot', beats: 4, world: ['walk', wear('none', 'bare')], light: (t, T) => ({ ...DAY, turn: lerp(0.5, -0.2, t / T), fill: 1.8 }), type: only('bare'),
    cam: (t, T, w) => through([[0, { at: [X, 0.078, track(w)], az: 48, el: 9, d: 1.02, ap: 7 }], [T, { at: [X, 0.066, track(w, 0.10)], az: -26, el: 11, d: 0.74, ap: 6 }]], t) },
  { id: 'bend', beats: 2, world: ['walk', wear('none', 'bare')], phase: 13.28, rate: () => 0.32, light: (t, T) => ({ ...DAY, turn: lerp(0.9, 0.3, t / T), key: 1.3, fill: 1.4 }), type: only('bare'),
    cam: (t, T, w) => mix({ at: [X, 0.058, track(w, 0.135, 1)], az: 24, el: 8, d: 0.60, ap: 4.5 }, { at: [X, 0.062, track(w, 0.135, 1)], az: 2, el: 11, d: 0.54, ap: 4.5 }, drift(t / T, 0.3)) },
  { id: 'dress', beats: 3, world: ['scan', { ...wear('none', 'bare'), over: 'thin' }], phase: 14.06, rate: () => 0.33, wipe: (t, T) => lerp(0.34, -0.30, t / 1.75), cues: [[0.15, 'sweep', 1.2]], type: only('thin', 1.0), light: (t, T) => ({ ...DAY, turn: lerp(-0.2, 0.5, t / T), key: 1.3 }),
    cam: (t, T, w) => mix({ at: [X, 0.080, track(w, 0.110, 1)], az: -14, el: 10, d: 0.78, ap: 5 }, { at: [X, 0.068, track(w, 0.128, 1)], az: 16, el: 14, d: 0.60, ap: 4.5 }, drift(t / T, 0.3)) },
  { id: 'knit', beats: 3, world: ['walk', wear('none', 'thin')], phase: 16.16, rate: () => 0.16, type: only('thin'), light: (t, T) => ({ ...DAY, env: 0.42, turn: lerp(1.6, -0.3, t / T), key: 0.85, rim: 3.0, fill: 0.55 }),
    cam: (t, T, w) => mix({ at: [X, 0.060, track(w, 0.118, 1)], az: 40, el: 30, d: 0.115, ap: 1.5 }, { at: [X, 0.078, track(w, 0.070, 1)], az: 4, el: 15, d: 0.34, ap: 3 }, smoother(t / T * 0.9 + 0.05)) },

  // ---- second statement: a change of clothes on the step
  { id: 'swap1', beats: 2, world: ['walk', wear('loafer', 'thick')], cam: RING(0, { d: 0.98, y: 0.090, ap: 7 }), type: worn('loafer', 'thick') },
  { id: 'swap2', beats: 2, world: ['walk', wear('maryjane', 'thick')], cam: RING(2, { d: 0.56, y: 0.066, z: 0.10, ap: 5.5 }), type: worn('maryjane', 'thick') },
  { id: 'swap3', beats: 2, world: ['walk', wear('loafer', 'thin')], cam: RING(4, { d: 1.02, y: 0.088, ap: 7 }), type: worn('loafer', 'thin') },
  ...[['maryjane', 'thin', 0.60, 0.070, 0.15], ['loafer', 'thick', 0.60, 0.064, 0.15], ['maryjane', 'thick', 0.92, 0.086, 0.12], ['loafer', 'thin', 0.92, 0.086, 0.12], ['maryjane', 'thin', 0.92, 0.086, 0.12]].map(([shoe, foot, d, y, z], i) =>
    ({ id: 'beat' + (i + 1), beats: 1, world: ['walk', wear(shoe, foot)], cam: RING(6 + i, { d, y, z, ap: 6 }), type: worn(shoe, foot) })),

  // ---- through the leather
  { id: 'scan', beats: 4, world: ['scan', wear('maryjane', 'thin')], rate: (t) => lerp(1, 0.42, ramp(t, 0.1, 1.1)), wipe: (t, T) => lerp(0.52, -0.62, t / 2.7), light: (t) => ({ ...DAY, key: lerp(1.5, 1.0, ramp(t, 0.4, 2)), glow: lerp(1, 0.5, ramp(t, 0.4, 2)) }), cues: [[0.5, 'sweep', 1.6]],
    cam: (t, T, w) => mix({ at: [X, 0.086, track(w)], az: 28, el: 9, d: 0.92, ap: 5 }, { at: [X, 0.074, track(w, 0.10)], az: -12, el: 13, d: 0.68, ap: 4 }, drift(t / T, 0.3)), type: [{ text: '鞋腔间隙', x: 0.055, y: 0.915, size: 0.0265, in: 1.5, ramp: 'gap', from: '0', to: '12 mm' }] },
  { id: 'gap', beats: 3, world: ['scan', wear('loafer', 'thin')], wipe: () => -9, rate: () => 0.62, phase: 0.36, light: () => ({ ...DAY, key: 1.0, glow: 0.5 }), type: [{ text: '鞋腔间隙', x: 0.055, y: 0.915, size: 0.0265, in: -1, ramp: 'gap', from: '0', to: '12 mm' }],
    cam: (t, T, w) => mix({ at: [X, 0.080, track(w, 0.060, 1)], az: -58, el: 14, d: 0.50, ap: 3.5 }, { at: [X, 0.070, track(w, 0.12, 1)], az: 18, el: 24, d: 0.56, ap: 3.5 }, drift(t / T, 0.3)) },
  { id: 'march', beats: 4, world: ['march', {}], light: () => ({ ...DAY, key: 1.1, glow: 0.35, vignette: 0.8 }),
    cam: (t, T) => { const u = settle(t / T, 3.2); return pose({ at: [lerp(0.06, 0.15, u), 0.02, lerp(0.04, 0.16, u)], az: lerp(-52, -20, u), el: lerp(34, 68, u), d: lerp(0.80, 3.5, u) * Math.exp(0.05 * t), fov: 17.4, ap: 7 }); } },

  // ---- water
  { id: 'splash', beats: 5, world: ['wet', wear('maryjane', 'thin')], phase: 2.5, warm: 3.2, rate: (t) => 1 - 0.92 * ramp(t, 0.60, 0.80) * (1 - ramp(t, 2.75, 3.45)), type: [{ text: '1/12 速', x: 0.055, y: 0.915, size: 0.0265, in: 0.8, out: 2.75 }], cues: [[0.70, 'splash', 1]],
    cam: (t, T, w) => through([[0, { at: [X, 0.060, track(w, 0.08, 0.75)], az: 18, el: 6.5, d: 0.92, ap: 5 }], [0.72, { at: [X, 0.050, track(w, 0.05, 0.9)], az: 2, el: 6, d: 0.60, ap: 4.5 }], [2.5, { at: [X, 0.044, track(w, 0.035, 0.9)], az: -52, el: 9, d: 0.50, ap: 4.5 }], [T, { at: [X, 0.060, track(w, 0.08, 0.9)], az: -66, el: 11, d: 0.74, ap: 5 }]], t) },
  { id: 'ripple', beats: 2, world: ['wet', wear('maryjane', 'thin')], phase: 3.0, warm: 2.8, cam: (t, T, w) => pose({ at: [X - 0.02, 0.018, track(w, 0.06, 0.8)], az: lerp(-34, -4, t / T), el: lerp(40, 30, t / T), d: 0.86 * Math.exp(-0.06 * t), ap: 6 }) },
  { id: 'beads', beats: 2, world: ['wet', wear('maryjane', 'thin')], phase: 4.10, warm: 3.0, rate: () => 0.36, light: (t, T) => ({ ...DAY, key: 0.8, bloom: 0.10, turn: lerp(-0.5, 0.4, t / T) }), cam: (t, T, w) => mix({ at: [X, 0.050, w.shoe + 0.175], az: 62, el: 30, d: 0.30, ap: 3.2 }, { at: [X, 0.052, w.shoe + 0.150], az: 24, el: 24, d: 0.27, ap: 3.2 }, drift(t / T, 0.2)) },
  { id: 'cross', beats: 2, world: ['wet', wear('loafer', 'thick')], phase: 6.0, warm: 2.8, cam: (t, T, w) => pose({ at: [X, 0.070, track(w, 0.11)], az: lerp(-8, -30, t / T), el: 8, d: 0.98 * Math.exp(-0.07 * t), ap: 6 }) },

  // ---- it walks out of the light; the prints stay
  { id: 'leave', beats: 9, world: ['wet', wear('maryjane', 'thin')], phase: 4.0, warm: 3.4, rate: (t) => (t < 2.38 ? 1 : 0), light: (t, T) => ({ ...DAY, fade: 1 - 0.80 * ramp(t, 2.3, 4.6), key: lerp(1.5, 0.5, ramp(t, 1.6, 4)), vignette: lerp(0.5, 0.9, ramp(t, 2, 4)) }),
    cam: (t, T, w) => { const u = settle(t / T, 1.8); return { p: [lerp(0.66, 0.74, u), lerp(0.26, 0.52, u), onFloor(w, lerp(-0.10, 0.04, u))], at: [0.0, lerp(0.05, 0.0, u), onFloor(w, lerp(0.56, 0.51, u))], fov: 24, ap: 5 }; }, end: true, type: 'end' },
].map((s) => ({ rate: () => 1, light: () => DAY, warm: 1.4, ...s }));

let at = 0;
for (const s of SHOTS) { s.start = at; s.frames = Math.round(s.beats * BEAT * FPS); s.T = s.beats * BEAT; s.phase ??= at / 2; at += s.beats; }
export const BEATS = at, FRAMES = Math.round(at * BEAT * FPS);
/** hand-held breath, scaled with distance; none in the ceiling shot */
export const alive = (id, film, d) => (id === 'march' ? [0, 0, 0] : breath(film, 0.0011 * d));
/** gait phase t seconds into a shot */
export function phaseAt(s, t) { const n = Math.max(1, Math.ceil(t * 240)); let p = 0; for (let i = 0; i < n; i++) p += s.rate((i + 0.5) / n * t); return s.phase + p * t / n / CYCLE; }
