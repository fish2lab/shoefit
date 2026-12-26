import { BufferAttribute, CatmullRomCurve3, SphereGeometry, TubeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** hardware rides on the strap, it does not bend with the shoe */
const rigid = (g) => g.setAttribute('aS', new BufferAttribute(new Float32Array(g.attributes.position.count), 1));

/** Six-petal frame welded to a round inner ring, short prong resting on the ring. X = across the strap, Y = outward, Z = toward the tail. Proportions measured on the reference: 2.3 / 1.5 strap widths. */
export function buckleGeometry() {
  const ring = (f, n = 144) => new CatmullRomCurve3(Array.from({ length: n }, (_, i) => f(i / n * 2 * Math.PI)), true);
  const petal = (a) => { const r = 0.0084 + 0.0020 * Math.sqrt(Math.abs(Math.cos(3 * a))); return new Vector3(r * Math.sin(a), 0, r * Math.cos(a)); }, inner = (a) => new Vector3(0.0072 * Math.sin(a), 0.0003, 0.0072 * Math.cos(a));
  const parts = [new TubeGeometry(ring(petal), 240, 0.00098, 12, true), new TubeGeometry(ring(inner), 120, 0.00086, 12, true),
    new TubeGeometry(new CatmullRomCurve3([[0, -.0006, .0002], [0, .0005, .0012], [0, .0010, .0040], [0, .0012, .0078]].map((q) => new Vector3(...q))), 20, 0.00055, 10, false), new SphereGeometry(0.00055, 10, 8).translate(0, .0012, .0078)];
  return rigid(mergeGeometries(parts.map((g) => { const q = g.toNonIndexed(); q.deleteAttribute('uv'); return q; })));
}
/** leather loop that holds the strap end, right above the buckle */
export function keeperGeometry() {
  const w = 0.0055, h = 0.0017, pts = Array.from({ length: 48 }, (_, i) => { const a = i / 48 * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), k = 0.30; return new Vector3(Math.sign(c) * Math.abs(c) ** k * w, Math.sign(s) * Math.abs(s) ** k * h, 0); });
  return rigid(new TubeGeometry(new CatmullRomCurve3(pts, true), 96, 0.0007, 8, true).scale(1, 1, 1.7));
}
