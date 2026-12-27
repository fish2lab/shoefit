import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from 'three';
/**
 * The inside of a thick sock: a second wall one fabric thickness under the outer one, joined to it by the rolled rim. The wall is thinner where
 * the shoe presses on it. Drawn from the rim down to `deep` rows, the part one can look into; the thickness is known everywhere.
 */
const FLOOR = 0.35;                                  // a terry knit packs down to about a third of its loose height
export class Shell {
  constructor(layer, { cols, thickness, deep = 12 }) {
    this.layer = layer; this.cols = cols; this.deep = deep; this.t0 = thickness; const n = cols * (deep + 1), K = layer.geometry.attributes.aKnit.array, idx = []; this.p = new Float32Array(n * 3); this.nr = new Float32Array(n * 3);
    for (let r = 0; r < deep; r++) for (let c = 0; c < cols; c++) { const a = r * cols + c, b = r * cols + (c + 1) % cols; idx.push(a, b, a + cols, b, b + cols, a + cols); }
    const g = this.geometry = new BufferGeometry(), dyn = (a, k) => new BufferAttribute(a, k).setUsage(DynamicDrawUsage), take = (A, k) => new BufferAttribute(A.slice(0, n * k), k);
    g.setAttribute('position', dyn(this.p, 3)); g.setAttribute('normal', dyn(this.nr, 3)); g.setAttribute('aS', dyn(layer.s.subarray(0, n), 1)); g.setAttribute('aRest', take(layer.bind, 3)); g.setAttribute('aPress', new BufferAttribute(new Float32Array(n), 1)); g.setAttribute('aKnit', take(K, 3)); g.setIndex(idx);
  }
  /** wall thickness at vertex i now: the fabric and the flesh under it share what the shoe takes away, the fabric taking `share` */
  wall(i, share = 0.45) { const t = this.t0[i]; return Math.max(FLOOR * t, t - share * this.layer.press[i]); }
  update() {
    const { layer: { p: P, sn: N }, p, nr, cols } = this; for (let i = 0; i < p.length / 3; i++) { const r = i / cols | 0, a = i * 3, t = this.wall(i) * Math.min(1, r / 3); for (let k = 0; k < 3; k++) { p[a + k] = P[a + k] - N[a + k] * t; nr[a + k] = -N[a + k]; } }
    const A = this.geometry.attributes; A.position.needsUpdate = A.normal.needsUpdate = A.aS.needsUpdate = true;
  }
}
