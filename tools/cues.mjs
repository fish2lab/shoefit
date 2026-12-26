// What the film's sound needs to know, computed from the storyboard: node tools/cues.mjs > cues.json
import { SHOTS, FPS, BEAT, FRAMES, phaseAt } from '../src/film/shots.js';
const cues = [], wet = (p) => { const q = ((p % 3) + 3) % 3; return q < 0.75 || q > 2.9 || (q > 1.95 && q < 2.05); };      // steps that land in a puddle, see ponds() in scenes/wet.js
for (const s of SHOTS) {
  const t0 = s.start * BEAT; for (const [t, name, k] of s.cues || []) cues.push({ t: t0 + t, name, k }); const [world, o] = s.world; if (world === 'still') continue;
  let a = phaseAt(s, 0) - 1e-4; for (let f = 0; f < s.frames * 4; f++) { const t = f / FPS / 4, b = phaseAt(s, t); for (const [name, at] of [['heel', 0], ['toe', 0.095]]) for (let n = Math.ceil((a - at) * 2 - 1e-9); (n / 2 + at) <= b; n++) if (n / 2 + at > a) cues.push({ t: t0 + t, name, near: n % 2 === 0, shoe: o.shoe || 'all', foot: o.foot, wet: world === 'wet' && wet(n / 2), slow: +s.rate(t).toFixed(2), shot: s.id }); a = b; }
}
console.log(JSON.stringify({ seconds: FRAMES / FPS, beat: BEAT, shots: SHOTS.map((s) => ({ id: s.id, t: s.start * BEAT, beats: s.beats })), cues: cues.sort((a, b) => a.t - b.t) }));
