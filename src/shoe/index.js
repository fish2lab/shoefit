import { BufferGeometry, BufferAttribute } from 'three';
import { bendWeight } from '../foot/layer.js';

/** Shoe types. Geometry, cavity field and topline are baked per name (tools/bake.py); this is how each one moves.
 *  bend: toe-break limit, deg    slip: heel lift of the preset curve, deg    mass: kg behind the toe break    stiff: sole bending, N m / rad (both estimates) */
export const SHOES = {
  maryjane: { name: '玛丽珍', slip: 5.4, mass: 0.19, stiff: 2.2, bend: 13, pitch: 1, crease: 0.0001, strap: true, detail: 'buckle' },
  loafer: { name: '乐福鞋', slip: 5.6, mass: 0.15, stiff: 3.0, bend: 24, pitch: 1.12, crease: 0.0011, aim: -0.016, detail: 'top' },
  none: { name: '脱鞋', slip: 0, bend: 34, pitch: 1.25, crease: 0.0001, aim: -0.030 },
};

/** render geometry of one baked shoe part, with the toe-break weight every layer shares */
export function partGeometry(q, mtpZ) {
  const g = new BufferGeometry(), s = new Float32Array(q.pos.length / 3); for (let i = 0; i < s.length; i++) s[i] = bendWeight(q.pos[i * 3 + 2], mtpZ);
  g.setAttribute('position', new BufferAttribute(q.pos, 3)); g.setAttribute('normal', new BufferAttribute(q.nrm, 3)); g.setAttribute('aS', new BufferAttribute(s, 1)); if (q.seam) g.setAttribute('aSeam', new BufferAttribute(q.seam, 2)); g.setIndex(new BufferAttribute(q.idx, 1)); return g;
}

/** soft spots of the upper: they give way where the foot presses, at the throat and either side of the ball */
export function lobesOf(info) {
  const { rim } = info, top = rim.reduce((a, b) => (b[2] > a[2] ? b : a)), side = (s, z) => rim.filter((p) => Math.sign(p[0] + 0.004) === s).reduce((a, b) => (Math.abs(b[2] - z) < Math.abs(a[2] - z) ? b : a));
  const L = (p, r, y) => ({ x: p[0], y: p[1] - y, z: p[2], r2: r * r, a: 0, sum: 0, cnt: 0 }); return [L(top, 0.030, 0), L(side(-1, 0.086), 0.028, 0.006), L(side(1, 0.086), 0.028, 0.006)];
}
