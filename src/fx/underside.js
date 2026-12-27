import { BufferAttribute, Color, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, Scene, WebGLRenderTarget } from 'three';
import { soleHeightMaterial } from '../materials/index.js';
/**
 * What touches the floor, seen from under it: red = height of the lowest surface in mm, green = tread, blue = how wet it is, alpha = pressure in kPa, feet only.
 * A strip `length` along the walk and `width` across, centred on x = center. Shoes show their sole and heel, a foot without a shoe its sock or skin.
 */
export class Underside {
  constructor(renderer, { length, width, center, size }) {
    this.renderer = renderer; this.target = new WebGLRenderTarget(...size, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
    // looking straight up through the floor: z to the right, -x up
    const W = width / 2, L = length / 2, cam = this.cam = new OrthographicCamera(-L, L, W, -W, 0.5, 1.6); cam.position.set(center, -1, 0); cam.up.set(-1, 0, 0); cam.lookAt(center, 0, 0); cam.updateMatrixWorld(); this.scene = new Scene(); this.soles = [];
  }
  /** call after every Leg.build. wets: {value} per leg; soaks: fx/soak.js per leg, for feet without shoes */
  wade(legs, wets, soaks = []) {
    for (const { o } of this.soles) o.material.dispose(); this.scene.clear(); this.feet = legs.filter((l) => !l.parts.sole); for (const l of this.feet) l.outer.geometry.setAttribute('aLoad', new BufferAttribute(new Float32Array(l.outer.n), 1));
    this.soles = legs.flatMap((l, i) => { const shod = ['sole', 'heel'].filter((k) => l.parts[k]).map((k) => l.parts[k]); return (shod.length ? shod : l.root.children.filter((m) => m.geometry === l.outer.geometry)).map((src) => { const o = new Mesh(src.geometry, soleHeightMaterial(l.U, wets[i], !shod.length, !shod.length && soaks[i] ? soaks[i].offered : null)); o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; o.frustumCulled = false; this.scene.add(o); return { src, o }; }); });
  }
  render() {
    for (const l of this.feet || []) { const a = l.outer.geometry.attributes.aLoad; if (l.lastP != null) l.soleOf.solve(l.lastP, false); for (let i = 0; i < a.count; i++) a.array[i] = l.soleOf.p[i] / 1000; a.needsUpdate = true; }
    const { renderer: r } = this, was = r.getRenderTarget(), c = r.getClearColor(new Color()), a = r.getClearAlpha(), shadows = r.shadowMap.autoUpdate, ac = r.autoClear;
    for (const { src, o } of this.soles) { src.updateWorldMatrix(true, false); o.matrixWorld.copy(src.matrixWorld); }
    r.shadowMap.autoUpdate = false; r.setRenderTarget(this.target); r.setClearColor(new Color(1000, 0, 0), 1); r.clear(); r.autoClear = false; r.render(this.scene, this.cam); r.autoClear = ac; r.setClearColor(c, a); r.shadowMap.autoUpdate = shadows; r.setRenderTarget(was);
  }
  dispose() { this.target.dispose(); for (const { o } of this.soles) o.material.dispose(); }
}
/** the strip in floor coordinates q = (along the belt, across), both 0..1; uSize = (length, width, center) */
export const underGLSL = /* glsl */`uniform sampler2D tSole; uniform float uBelt; uniform vec3 uSize;
  float along(vec2 q){ return mod(q.x*uSize.x - uBelt + .5*uSize.x, uSize.x) - .5*uSize.x; }                 // metres ahead of the walker
  vec4 soleAt(vec2 q){ return texture2D(tSole, vec2(along(q)/uSize.x + .5, 1. - q.y)); }`;
