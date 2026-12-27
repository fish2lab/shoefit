import { Transfer } from './transfer.js';
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, RedFormat, RepeatWrapping, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, Color } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Underside, underGLSL } from './underside.js';
import { waterStep } from '../vendor/water.js';
import { AIR, evaporation } from './physics.js';

/**
 * Standing water on a floor that moves past the walker. State lives in floor coordinates and wraps after `length` metres; the strip that
 * is about to come into view is wiped, so nothing the walker did returns from the front.
 *   pond   still-water depth, mm (baked once)          state  wave height, velocity, volume the soles displace
 *   sole   height of the lowest sole surface, mm, seen from under the floor, with its tread and how wet it is
 *   film   red: water left on dry stone by soles and landed drops, um, evaporating by the law of fx/physics.js; green: fraction of available donor volume transferred this frame
 * Evaporation is sped up by `lapse`, because a wet print on stone really takes minutes; nothing else is.
 */
const N = [768, 512], FINE = 2, STEP = 1 / 120, SPEED = 0.26, DROPS = 24, KEEPS = 60, SHOE = 40, SPREAD = 2e-4;    // SPREAD m: how thick a drop lies on this stone once it has spread (estimate). SPEED m/s: slowest ripples on shallow water travel near 0.23. KEEPS um: what this stone can hold as a film; SHOE um: what a soaked rubber sole leaves (estimates)
const target = (w, h) => { const t = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }); t.texture.wrapS = RepeatWrapping; return t; };
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const FRAME = /* glsl */`varying vec2 vUv; uniform sampler2D tPond; ${underGLSL} uniform vec4 uDrop[${DROPS}]; uniform float uLeaves[${DROPS}]; uniform int uDrops;
  float depthAt(vec2 q){ return texture2D(tPond, q).r; }`;

// Integral mean of 1/sqrt(1 - exp(-pi*x/layer)) from the edge
// to the first cell boundary. The bulk enhancement remains empirical.
export function edgeMean(cell) {
  const x = Math.PI * cell / AIR.layer;
  return 2 * Math.atanh(Math.sqrt(-Math.expm1(-x))) / x;
}

export class Water {
  /** depth(z, x) in mm, z periodic in `length`; `center` is the x of the middle of the strip */
  constructor(renderer, { length, center, depth, step = STEP }) {
    this.step = step; const fine = step / STEP;              // the update is tuned at STEP; slow motion needs shorter steps, with the losses spread over them
    this.renderer = renderer; this.length = length; this.width = length * N[1] / N[0]; this.center = center; this.depth = depth; this.time = 0; this.drops = []; this.lapse = 60;
    const d = new Uint16Array(N[0] * N[1]); for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) d[j * N[0] + i] = DataUtils.toHalfFloat(depth((i + 0.5) / N[0] * length, ((j + 0.5) / N[1] - 0.5) * this.width + center));
    const pond = this.pond = new DataTexture(d, ...N, RedFormat, HalfFloatType); pond.wrapS = RepeatWrapping; pond.minFilter = pond.magFilter = LinearFilter; pond.needsUpdate = true;
    this.state = [target(...N), target(...N)]; this.film = [target(N[0] * FINE, N[1] * FINE), target(N[0] * FINE, N[1] * FINE)];
    this.under = new Underside(renderer, { length, width: this.width, center, size: [N[0] * FINE, N[1] * FINE] });
    this.u = { tPond: { value: pond }, tSole: { value: this.under.target.texture }, uBelt: { value: 0 }, uSize: { value: new Vector3(length, this.width, center) }, uDrop: { value: Array.from({ length: DROPS }, () => new Vector4()) }, uLeaves: { value: new Float32Array(DROPS) }, uDrops: { value: 0 }, tState: { value: null }, tFilm: { value: null } };
    const pass = (body, own) => new FullScreenQuad(new ShaderMaterial({ uniforms: { ...this.u, ...own }, vertexShader: VERT, fragmentShader: FRAME + body, depthTest: false, depthWrite: false }));
    this.wave = pass(/* glsl */`uniform sampler2D tState; uniform vec2 uCell; uniform float uK, uFirst, uFine; ${waterStep}
      float taken(vec2 q){ float d = depthAt(q); return clamp(d - soleAt(q).r, 0., d); }
      void main(){ vec4 s = texture2D(tState, vUv); float d = depthAt(vUv);
        if (uFirst > .5) {
          float mine = taken(vUv), ring = 0.; for (int i = 0; i < 8; i++) { float a = float(i)*.785398; vec2 q = vUv + vec2(cos(a), sin(a))*uCell*4.5; ring += taken(q) - texture2D(tState, q).b; }
          s.r += s.b - mine + ring*.125*.9; s.b = mine;
          for (int i = 0; i < ${DROPS}; i++) { if (i >= uDrops) break; vec2 e = vUv - uDrop[i].xy; e.x -= floor(e.x + .5); s.r -= waterDrop(length(e*uSize.xy), uDrop[i].z*4.)*uDrop[i].w; }
        }
        waterUpdate(s, vUv, uCell, uK, pow(mix(.955, .9935, smoothstep(.1, 1.5, d)), uFine)); s.r = clamp(s.r*(1. - .0005*uFine), -d, 1.5*d + .8)*smoothstep(.0, .25, d);
        if (along(vUv) > .5*uSize.x - .10) s = vec4(0.);
        gl_FragColor = s; }`, { uCell: { value: new Vector2(1 / N[0], 1 / N[1]) }, uFine: { value: fine }, uK: { value: 4 * (SPEED * step * N[0] / length) ** 2 }, uFirst: { value: 0 } });
    this.print = pass(/* glsl */`uniform sampler2D tFilm, tStock; uniform float uGone, uPay; uniform vec4 uOffer; uniform vec2 uFine2;      // uOffer: um per unit of blue, share left between the treads, mm where it touches fully and not at all
      void main(){ vec2 was = texture2D(tFilm, vUv).rg; float d = depthAt(vUv), f = was.r; vec4 s = soleAt(vUv);
        // a cell with a dry one beside it loses its vapour sideways too: average over the actual wet cell
        float beside = min(min(texture2D(tFilm, vUv + vec2(uFine2.x, 0.)).r, texture2D(tFilm, vUv - vec2(uFine2.x, 0.)).r), min(texture2D(tFilm, vUv + vec2(0., uFine2.y)).r, texture2D(tFilm, vUv - vec2(0., uFine2.y)).r)), touch = 1. - smoothstep(uOffer.z, uOffer.w, s.r);
        f = max(0., f - uGone*(beside < .05 ? ${edgeMean(length / (FINE * N[0])).toFixed(6)} : 1.05)*(1. - touch)); float had = f;
        float want = max(0., min(s.b*uOffer.x*mix(uOffer.y, 1., s.g), ${KEEPS.toFixed(1)})*touch - had);
        float stock = uPay > .5 ? texture2D(tStock, vUv).r : 0.;
        float took = uPay > .5 ? min(stock, want) : want;
        f += took;
        // Puddles replenish the film. Droplets and the moving window are
        // separate sources and sinks, never charged to the donor.
        float share = stock > 0. && d <= .05 ? took/stock : 0.;
        for (int i = 0; i < ${DROPS}; i++) { if (i >= uDrops) break; vec2 e = vUv - uDrop[i].xy; e.x -= floor(e.x + .5); if (uLeaves[i] > 0.) { float r = length(e*uSize.xy)/uDrop[i].z; f += uLeaves[i]*max(0., 1. - r*r); } else f = max(f, ${SHOE.toFixed(1)}*(1. - smoothstep(.75, 1., length(e*uSize.xy)/(uDrop[i].z*1.7)))); }
        if (along(vUv) > .5*uSize.x - .10) f = 0.;
        gl_FragColor = vec4(f, share, 0., 1.); }`, { uGone: { value: 0 }, uPay: { value: 0 }, tStock: { value: null }, uOffer: { value: new Vector4(SHOE, 0.30, 1.4, 3.0) }, uFine2: { value: new Vector2(1 / N[0] / FINE, 1 / N[1] / FINE) } });
    /** what a floor shader needs to sample the water, see WET_FLOOR */
    this.uniforms = { uTravel: { value: 0 }, tPond: this.u.tPond, tWave: { value: null }, tFilm: this.u.tFilm, uBelt: this.u.uBelt, uWater: { value: new Vector4(length, this.width, center, N[0] / length / 1000) } };
    for (const t of [...this.state, ...this.film]) this.clear(t);
  }
  clear(t) { const { renderer: r } = this, was = r.getRenderTarget(), c = r.getClearColor(new Color()), a = r.getClearAlpha(); r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); r.setRenderTarget(was); r.setClearColor(c, a); }
  /** legs whose soles touch this water; call after every Leg.build. wet: {value: 0..1} per leg, for shoes; soaks: fx/soak.js per leg, for feet without */
  wade(legs, wets, soaks) {
    this.under.wade(legs, wets, soaks);
    this.soaks = soaks;
    if (soaks) this.transfer ??= new Transfer(this.film[0].width, this.film[0].height, this.u);
    else { this.transfer?.dispose(); this.transfer = null; }
    const p = this.print.material.uniforms;
    p.uOffer.value.set(...(soaks ? [1, 1, 0.4, 1.4] : [SHOE, 0.30, 1.4, 3.0]));
    p.uPay.value = soaks ? 1 : 0;
    p.tStock.value = this.transfer?.stock.texture ?? null;
  }
  /** still depth under a world point, mm */
  at(z, x, belt) { return this.depth((((z + belt) % this.length) + this.length) % this.length, x); }
  /** a drop of radius r (m) landing at world (x, z) with some strength (mm of dent) */
  /** V m3 of water let go by a sock: all of it is there afterwards, spread flat */
  pour(x, z, belt, V, strength) {
    if (this.drops.length >= DROPS) return false; const { length: L, width: W } = this, [nx, ny] = N.map((n) => n * FINE), u = (((z + belt) / L) % 1 + 1) % 1, v = (x - this.center) / W + 0.5, r = Math.max(1.6 * L / nx, Math.sqrt(2 * V / (Math.PI * SPREAD))); let sum = 0;
    for (let j = Math.floor((v - r / W) * ny); j <= (v + r / W) * ny; j++) for (let i = Math.floor((u - r / L) * nx); i <= (u + r / L) * nx; i++) sum += Math.max(0, 1 - ((((i + 0.5) / nx - u) * L) ** 2 + (((j + 0.5) / ny - v) * W) ** 2) / (r * r));
    this.drops.push([u, v, r, strength, V * 1e6 / (sum * L / nx * W / ny)]); return true;
  }
  drop(x, z, belt, r, strength) { if (this.drops.length < DROPS) this.drops.push([(((z + belt) / this.length) % 1 + 1) % 1, (x - this.center) / this.width + 0.5, r, strength]); }
  update(dt, belt) {
    const { renderer: r, u, state, film } = this, was = r.getRenderTarget(); this.uniforms.uTravel.value = belt; u.uBelt.value = ((belt % this.length) + this.length) % this.length;
    this.under.render();
    const { step } = this;
    this.time = Math.min(this.time + dt, 4 * STEP); const wet = this.time >= step; u.uDrops.value = wet ? this.drops.length : 0; if (wet) { this.drops.forEach((q, i) => { u.uDrop.value[i].set(q[0], q[1], q[2], q[3]); u.uLeaves.value[i] = q[4] || 0; }); this.drops.length = 0; }
    let first = 1; while (this.time >= step) { this.time -= step; this.wave.material.uniforms.uFirst.value = first; first = 0; u.tState.value = state[0].texture; r.setRenderTarget(state[1]); this.wave.render(r); state.reverse(); }
    if (this.transfer) { this.clear(this.transfer.stock); this.transfer.collect(r, this.soaks); }
    const p = this.print.material.uniforms; p.uGone.value = evaporation() * 1e6 * this.lapse * dt; u.tFilm.value = film[0].texture; r.setRenderTarget(film[1]); this.print.render(r); film.reverse(); u.tFilm.value = film[0].texture; this.uniforms.tWave.value = state[0].texture;
    this.transfer?.pay(r, this.soaks, film[0]);
    r.setRenderTarget(was);
  }
  dispose() { this.transfer?.dispose(); this.pond.dispose(); this.under.dispose(); for (const t of [...this.state, ...this.film]) t.dispose(); for (const q of [this.wave, this.print]) { q.material.dispose(); q.dispose(); } }
}
