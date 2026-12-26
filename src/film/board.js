import { breath } from './motion.js';

export const FPS = 30, BEAT = 0.7, CYCLE = 1.4;      // one beat is one step: a cycle is 1.40 s with two heel strikes, so 85.7 bpm, 21 frames a beat
export const DAY = { env: 0.62, turn: 0, key: 1.5, rim: 1.9, fill: 2.2, glow: 1 }, X = 0.05;      // X: the near shoe's place across the walk
export const track = (w, z = 0.12, k = 0.9) => w.shoe * k + z;
/** where a camera standing on the floor is, for a walker who has gone `belt` metres since it was put down */
export const onFloor = (w, z) => z - w.belt;
/** lays shots end to end, in step with the walk unless they say otherwise */
export function board(list) {
  let at = 0; const shots = list.map((q) => { const s = { rate: () => 1, light: () => DAY, warm: 1.4, ...q, start: at, frames: Math.round(q.beats * BEAT * FPS), T: q.beats * BEAT }; s.phase ??= at / 2; at += s.beats; return s; }); return { shots, beats: at, frames: Math.round(at * BEAT * FPS) };
}
/** hand-held breath, scaled with distance; none in the ceiling shot */
export const alive = (id, film, d) => (id === 'march' ? [0, 0, 0] : breath(film, 0.0011 * d));
/** gait phase t seconds into a shot */
export function phaseAt(s, t) { const n = Math.max(1, Math.ceil(t * 240)); let p = 0; for (let i = 0; i < n; i++) p += s.rate((i + 0.5) / n * t); return s.phase + p * t / n / CYCLE; }
