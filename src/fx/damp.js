import { Color, FloatType, LinearFilter, RGBAFormat, RepeatWrapping, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Underside, underGLSL } from './underside.js';
/**
 * The trace of moisture a sole leaves on a cold, glazed floor, and its drying. State, in floor coordinates:
 *   red    water left by contact, micrometres. It passes over while the sole is down, and evaporates at a constant flux that is highest
 *          along the rim, so a print does not fade evenly: thin parts such as the arch go first and the outline shrinks inwards.
 *   green  condensation 0..1 from the warm air caught under the arch and around the edge; goes much faster
 * Kept in full floats: what dries in one short step is less than the smallest step of a half float.
 * A damp skin leaves about 1 um, which still air takes near 0.1 um/s from: some ten seconds. These are estimates, not measurements.
 */
const LENGTH = 2.4, WIDTH = 0.36, N = [2560, 384], VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** um on offer per kind of sole */
export const MOISTURE = { bare: 1.0, thin: 0.72, thick: 0.34, shoe: 0.26 };
export class Damp {
  constructor(renderer, { center = 0, dry = 0.115 } = {}) {
    this.renderer = renderer; const make = () => { const t = new WebGLRenderTarget(...N, { type: FloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }); t.texture.wrapS = RepeatWrapping; return t; };
    this.under = new Underside(renderer, { length: LENGTH, width: WIDTH, center, size: N }); this.state = [make(), make()]; this.wets = [{ value: 0 }, { value: 0 }];
    this.uniforms = { tDamp: { value: this.state[0].texture }, uBelt: { value: 0 }, uSize: { value: new Vector3(LENGTH, WIDTH, center) } };
    this.pass = new FullScreenQuad(new ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VERT, uniforms: { ...this.uniforms, tDamp: { value: null }, tSole: { value: this.under.target.texture }, uCell: { value: new Vector2(1 / N[0], 1 / N[1]) }, uDt: { value: 0 }, uDry: { value: dry } }, fragmentShader: /* glsl */`varying vec2 vUv; ${underGLSL} uniform sampler2D tDamp; uniform vec2 uCell; uniform float uDt, uDry;
      void main(){ vec2 s = texture2D(tDamp, vUv).rg; vec4 f = soleAt(vUv); float touch = 1. - smoothstep(.30, 1.0, f.r), near = exp(-f.r*f.r/12.)*(1. - touch);
        s.r += max(f.b*mix(.12, 1., f.g)*touch - s.r, 0.)*(1. - exp(-uDt/.20));
        s.g = max(s.g*exp(-uDt/1.5), 0.); s.g += (min(1., f.b*1.1)*max(near, touch*.6) - s.g)*step(s.g, near + touch)*(1. - exp(-uDt/.35));
        float mean = 0.; for (int i = 0; i < 8; i++) { float a = float(i)*.785398; mean += texture2D(tDamp, vUv + vec2(cos(a), sin(a))*uCell*3.5).r; }
        float rim = clamp(1. - mean*.125/(s.r + .03), 0., 1.); s.r = max(0., s.r - uDry*(.62 + 3.2*rim)*uDt*(1. - touch));
        if (along(vUv) > .5*uSize.x - .10) s = vec2(0.);
        gl_FragColor = vec4(s, 0., 1.); }` })); this.clear();
  }
  clear() { const { renderer: r } = this, was = r.getRenderTarget(), c = r.getClearColor(new Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); for (const t of this.state) { r.setRenderTarget(t); r.clear(); } r.setRenderTarget(was); r.setClearColor(c, a); }
  wade(legs) { legs.forEach((l, i) => { this.wets[i].value = l.shoe === 'none' ? MOISTURE[l.foot] : MOISTURE.shoe; }); this.under.wade(legs, this.wets); }
  update(dt, belt) {
    const { renderer: r, state, pass, uniforms: u } = this, was = r.getRenderTarget(), p = pass.material.uniforms; u.uBelt.value = ((belt % LENGTH) + LENGTH) % LENGTH; this.under.render();
    p.tDamp.value = state[0].texture; p.uDt.value = dt; r.setRenderTarget(state[1]); pass.render(r); state.reverse(); u.tDamp.value = state[0].texture; r.setRenderTarget(was);
  }
  dispose() { this.under.dispose(); for (const t of this.state) t.dispose(); this.pass.material.dispose(); this.pass.dispose(); }
}
