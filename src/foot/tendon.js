/**
 * What the tendons do when the toes point down. Two bones blended by weight fold the ankle like a hose: a notch above the heel, a corner at the foot of
 * the shin. In a leg the Achilles stays taut between calf and heel bone and the extensors run straight from shin to instep, so the outline is a wide curve.
 * Both hollows are filled up to one cubic each, which leaves the outline of the bare foot on the shin and meets it again on the heel or the instep. The fill depends only on where a point is and how far the foot is pointed: skin and
 * sock move together. Nothing happens on a bare foot that stands or walks; in a raised heel it is faint, and nothing is shifted inside the shoe.
 */
const DEG = Math.PI / 180, LO = -0.060, STEP = 0.003, ROWS = 66, SHIN = [0.095, 0.085], INSTEP = 0.009, ROUND = 0.85;      // heights above the ankle, m; SHIN: where the curves in front and behind leave it, ROUND: how far past its steepest point on the heel the one behind lands
export const ANGLES = [0, 10, 20, 30, 40].map((a) => a * DEG), FROM = 14 * DEG, FULL = 28 * DEG;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const blur = (v, s) => v.map((_, i) => { let sum = 0, w = 0; for (let j = -24; j <= 24; j++) { const k = Math.exp(-0.5 * (j * STEP / s) ** 2); sum += k * v[Math.min(ROWS - 1, Math.max(0, i + j))]; w += k; } return sum / w; });
const at = (v, y) => { const u = Math.min(ROWS - 1.001, Math.max(0, (y - LO) / STEP)), i = u | 0; return v[i] + (v[i + 1] - v[i]) * (u - i); };
/** a point of the bind shape with the foot pointed by a, in the frame of the shin, from the ankle */
const point = (p, w, i, ankle, a) => { const y = p[i * 3 + 1] - ankle[1], z = p[i * 3 + 2] - ankle[2], k = 1 - w[i * 4] - w[i * 4 + 1], c = Math.cos(a), s = Math.sin(a); return [y + k * (c * y - s * z - y), z + k * (s * y + c * z - z)]; };

const cache = new WeakMap();
/** per angle: outline of the skin in front and behind, and how much each is filled */
function outlines(head) {
  if (cache.has(head)) return cache.get(head); const { pos, w, idx } = head.meshes.skin, n = pos.length / 3, out = ANGLES.map((a) => {
    const front = Array(ROWS).fill(-1), back = Array(ROWS).fill(1), at3 = Array.from({ length: n }, (_, i) => point(pos, w, i, head.ankle, a));
    for (let t = 0; t < idx.length; t++) {      // where every edge crosses the height of a row
      let p = at3[idx[t]], q = at3[idx[t % 3 === 2 ? t - 2 : t + 1]]; if (p[0] > q[0]) [p, q] = [q, p];
      for (let j = Math.max(0, Math.ceil((p[0] - LO) / STEP)), e = Math.min(ROWS - 1, (q[0] - LO) / STEP); j <= e; j++) { const z = p[1] + (q[1] - p[1]) * (LO + j * STEP - p[0]) / (q[0] - p[0] || 1); front[j] = Math.max(front[j], z); back[j] = Math.min(back[j], z); }
    }
    const f = blur(front, 0.004), b = blur(back, 0.004), slope = (v, y) => (at(v, y + 0.004) - at(v, y - 0.004)) / 0.008; let heel = 0.02, most = -1; for (let y = 0.02; y > -0.03; y -= STEP) if (slope(b, y) > most) { most = slope(b, y); heel = y; } while (heel > -0.03 && slope(b, heel) > ROUND * most) heel -= STEP / 4;
    const fill = (v, y0, y1, sign) => { const h = y1 - y0, z0 = at(v, y0), z1 = at(v, y1), m0 = slope(v, y0) * h, m1 = slope(v, y1) * h; return blur(v.map((z, i) => { const t = (LO + i * STEP - y0) / h; return t <= 0 || t >= 1 ? 0 : sign * (z0 + t * (m0 + t * (3 * (z1 - z0) - 2 * m0 - m1 + t * (2 * (z0 - z1) + m0 + m1))) - z); }), 0.004); };
    return { front, back, fill: [fill(f, INSTEP, SHIN[0], 1), fill(b, heel, SHIN[1], -1)] };
  });
  cache.set(head, out); return out;
}
/** forward shift of every point of a surface, in the frame of the shin, one value per angle */
export function tendons(head, pos, w) {
  const O = outlines(head), K = ANGLES.length, n = pos.length / 3, d = new Float32Array(n * K);
  for (let i = 0; i < n; i++) if (pos[i * 3 + 1] < head.ankle[1] + 0.12) for (let k = 1; k < K; k++) { const [y, z] = point(pos, w, i, head.ankle, ANGLES[k]), { front, back, fill } = O[k], f = at(front, y), b = at(back, y), t = (z - b) / (f - b); d[i * K + k] = at(fill[0], y) * ss(0, 1, t) - at(fill[1], y) * (1 - ss(0, 1, t)); }
  return d;
}
/** [index into ANGLES, share of the next one, strength] for a foot pointed by a */
export function pointed(a) { const s = ss(FROM, FULL, a), u = Math.min(ANGLES.length - 1.001, Math.max(0, a / (10 * DEG))), k = u | 0; return [k, u - k, s]; }
