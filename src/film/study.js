import { DAY, board } from './board.js';
import { drift, lerp, mix } from './motion.js';
import { waveAt } from '../foot/toes.js';

// Two shots of what the toes can do, apart from the film: skin that folds, and a sheer knit that clears where it is stretched. Same grammar as shots.js,
// plus toes(t): the pose of the toes, see foot/toes.js.
const near = (w, z = 0) => [w.toes[0], w.toes[1], w.toes[2] + z];      // the leg swings: the camera goes with the toes
export const { shots: SHOTS, beats: BEATS, frames: FRAMES } = board([
  { id: 'wave', beats: 5, world: ['seat', { shoe: 'none', foot: 'bare' }], phase: 2, toes: (t) => waveAt(7.2 + t), light: (t, T) => ({ ...DAY, turn: lerp(0.5, -0.2, t / T), fill: 1.8 }),
    cam: (t, T, w) => mix({ at: near(w, -0.02), az: 46, el: 24, d: 0.46, ap: 5 }, { at: near(w, -0.01), az: 14, el: 18, d: 0.38, ap: 5 }, drift(t / T, 0.3)) },
  { id: 'curl', beats: 4, world: ['seat', { shoe: 'none', foot: 'thin' }], phase: 6, toes: (t) => (t > 0.5 && t < 1.9 ? 'curl' : 'rest'), light: (t, T) => ({ ...DAY, turn: lerp(0.7, 0, t / T), key: 1.2, fill: 1.5 }),
    cam: (t, T, w) => mix({ at: near(w, -0.02), az: 58, el: 28, d: 0.42, ap: 5 }, { at: near(w, -0.01), az: 30, el: 24, d: 0.34, ap: 5 }, drift(t / T, 0.3)) },
]);
export { BEAT, FPS, CYCLE, alive, phaseAt } from './board.js';
