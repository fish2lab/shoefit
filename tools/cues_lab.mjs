// Extract beat-locked storyboard cues for the lab promo reel: node tools/cues_lab.mjs > cues_lab.json
import { SHOTS, FPS, BEAT, FRAMES, phaseAt } from '../src/film/lab.js';

const cues = [];
for (const s of SHOTS) {
  const t0 = s.start * BEAT;
  for (const [t, name, k] of s.cues || []) {
    cues.push({ t: +(t0 + t).toFixed(4), name, k, shot: s.id });
  }
  // Extract gentle footstep cues only for walking tile shots
  const [world, o] = s.world;
  if (world === 'tile' && o.move === 'walk') {
    let a = phaseAt(s, 0) - 1e-4;
    for (let f = 0; f < s.frames * 4; f++) {
      const t = f / FPS / 4, b = phaseAt(s, t);
      for (const [name, at] of [['heel', 0], ['toe', 0.095]]) {
        for (let n = Math.ceil((a - at) * 2 - 1e-9); (n / 2 + at) <= b; n++) {
          if (n / 2 + at > a) {
            cues.push({
              t: +(t0 + t).toFixed(4), name, near: n % 2 === 0,
              shoe: o.shoe || 'all', foot: o.foot, slow: +s.rate(t).toFixed(2), shot: s.id,
            });
          }
        }
      }
      a = b;
    }
  }
}

console.log(JSON.stringify({
  seconds: +(FRAMES / FPS).toFixed(4),
  beat: BEAT,
  frames: FRAMES,
  fps: FPS,
  shots: SHOTS.map((s) => ({ id: s.id, start: s.start, t: +(s.start * BEAT).toFixed(4), beats: s.beats })),
  cues: cues.sort((a, b) => a.t - b.t),
}, null, 2));
