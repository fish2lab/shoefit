import { DataTexture, DataUtils, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, RGBAFormat, RedFormat, RepeatWrapping, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, Color } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { soleHeightMaterial } from '../materials/index.js';
import { waterStep } from '../vendor/water.js';

/**
 * Standing water on a floor that moves past the walker. State lives in floor coordinates and wraps after `length` metres; the strip that
 * is about to come into view is wiped, so nothing the walker did returns from the front.
 *   pond   still-water depth, mm (baked once)          state  wave height, velocity, volume the soles displace
 *   sole   height of the lowest sole surface, mm, seen from under the floor, with its tread and how wet it is
 *   film   thin water left on dry floor: sole prints and landed drops, evaporating
 */
const N = [768, 512], FINE = 2, STEP = 1 / 120, SPEED = 0.26, DROPS = 24;    // SPEED m/s: slowest ripples on shallow water travel near 0.23
const target = (w, h) => { const t = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }); t.texture.wrapS = RepeatWrapping; return t; };
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const FRAME = /* glsl */`varying vec2 vUv; uniform sampler2D tPond, tSole; uniform float uBelt; uniform vec3 uSize; uniform vec4 uDrop[${DROPS}]; uniform int uDrops;
  float depthAt(vec2 q){ return texture2D(tPond, q).r; }
  float along(vec2 q){ return mod(q.x*uSize.x - uBelt + .5*uSize.x, uSize.x) - .5*uSize.x; }                 // metres ahead of the walker
  vec4 soleAt(vec2 q){ return texture2D(tSole, vec2(along(q)/uSize.x + .5, 1. - q.y)); }`;

export class Water {
  /** depth(z, x) in mm, z periodic in `length`; `center` is the x of the middle of the strip */
  constructor(renderer, { length, center, depth, step = STEP }) {
    this.step = step; const fine = step / STEP;              // the update is tuned at STEP; slow motion needs shorter steps, with the losses spread over them
    this.renderer = renderer; this.length = length; this.width = length * N[1] / N[0]; this.center = center; this.depth = depth; this.time = 0; this.drops = [];
    const d = new Uint16Array(N[0] * N[1]); for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) d[j * N[0] + i] = DataUtils.toHalfFloat(depth((i + 0.5) / N[0] * length, ((j + 0.5) / N[1] - 0.5) * this.width + center));
    const pond = this.pond = new DataTexture(d, ...N, RedFormat, HalfFloatType); pond.wrapS = RepeatWrapping; pond.minFilter = pond.magFilter = LinearFilter; pond.needsUpdate = true;
    this.state = [target(...N), target(...N)]; this.film = [target(N[0] * FINE, N[1] * FINE), target(N[0] * FINE, N[1] * FINE)];
    this.sole = new WebGLRenderTarget(N[0] * FINE, N[1] * FINE, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
    // looking straight up through the floor: z to the right, -x up
    const W = this.width / 2, L = length / 2, cam = this.cam = new OrthographicCamera(-L, L, W, -W, 0.5, 1.6); cam.position.set(center, -1, 0); cam.up.set(-1, 0, 0); cam.lookAt(center, 0, 0); cam.updateMatrixWorld(); this.under = new Scene(); this.soles = [];
    this.u = { tPond: { value: pond }, tSole: { value: this.sole.texture }, uBelt: { value: 0 }, uSize: { value: new Vector3(length, this.width, center) }, uDrop: { value: Array.from({ length: DROPS }, () => new Vector4()) }, uDrops: { value: 0 }, tState: { value: null }, tFilm: { value: null } };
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
    this.print = pass(/* glsl */`uniform sampler2D tFilm; uniform float uKeep;
      void main(){ float f = texture2D(tFilm, vUv).r*uKeep, d = depthAt(vUv); vec4 s = soleAt(vUv);
        if (s.r < 3.) f = max(f, s.b*mix(.30, 1., s.g)*(1. - smoothstep(1.4, 3., s.r)));
        for (int i = 0; i < ${DROPS}; i++) { if (i >= uDrops) break; vec2 e = vUv - uDrop[i].xy; e.x -= floor(e.x + .5); f = max(f, .9*(1. - smoothstep(.75, 1., length(e*uSize.xy)/(uDrop[i].z*1.7)))); }
        if (along(vUv) > .5*uSize.x - .10) f = 0.;
        gl_FragColor = vec4(f, 0., 0., 1.); }`, { uKeep: { value: 1 } });
    /** what a floor shader needs to sample the water, see WET_FLOOR */
    this.uniforms = { tPond: this.u.tPond, tWave: { value: null }, tFilm: this.u.tFilm, uBelt: this.u.uBelt, uWater: { value: new Vector4(length, this.width, center, N[0] / length / 1000) } };
    for (const t of [...this.state, ...this.film]) this.clear(t);
  }
  clear(t) { const { renderer: r } = this, was = r.getRenderTarget(), c = r.getClearColor(new Color()), a = r.getClearAlpha(); r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); r.setRenderTarget(was); r.setClearColor(c, a); }
  /** legs whose soles touch this water; call after every Leg.build. wet: {value: 0..1} per leg */
  wade(legs, wets) {
    this.under.clear(); this.soles = legs.flatMap((l, i) => ['sole', 'heel'].filter((k) => l.parts[k]).map((k) => { const src = l.parts[k], o = new Mesh(src.geometry, soleHeightMaterial(l.U, wets[i])); o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; o.frustumCulled = false; this.under.add(o); return { src, o }; }));
  }
  /** still depth under a world point, mm */
  at(z, x, belt) { return this.depth((((z + belt) % this.length) + this.length) % this.length, x); }
  /** a drop of radius r (m) landing at world (x, z) with some strength (mm of dent) */
  drop(x, z, belt, r, strength) { if (this.drops.length < DROPS) this.drops.push([(((z + belt) / this.length) % 1 + 1) % 1, (x - this.center) / this.width + 0.5, r, strength]); }
  update(dt, belt, keep = 5) {
    const { renderer: r, u, state, film } = this, was = r.getRenderTarget(), c = r.getClearColor(new Color()), a = r.getClearAlpha(), shadows = r.shadowMap.autoUpdate; u.uBelt.value = ((belt % this.length) + this.length) % this.length;
    for (const { src, o } of this.soles) { src.updateWorldMatrix(true, false); o.matrixWorld.copy(src.matrixWorld); }
    r.shadowMap.autoUpdate = false; r.setRenderTarget(this.sole); r.setClearColor(new Color(1000, 0, 0), 1); r.clear(); const ac = r.autoClear; r.autoClear = false; r.render(this.under, this.cam); r.autoClear = ac; r.setClearColor(c, a); r.shadowMap.autoUpdate = shadows;
    const { step } = this;
    this.time = Math.min(this.time + dt, 4 * STEP); const wet = this.time >= step; u.uDrops.value = wet ? this.drops.length : 0; if (wet) { this.drops.forEach((q, i) => u.uDrop.value[i].set(...q)); this.drops.length = 0; }
    let first = 1; while (this.time >= step) { this.time -= step; this.wave.material.uniforms.uFirst.value = first; first = 0; u.tState.value = state[0].texture; r.setRenderTarget(state[1]); this.wave.render(r); state.reverse(); }
    this.print.material.uniforms.uKeep.value = Math.exp(-dt / keep); u.tFilm.value = film[0].texture; r.setRenderTarget(film[1]); this.print.render(r); film.reverse(); u.tFilm.value = film[0].texture; this.uniforms.tWave.value = state[0].texture; r.setRenderTarget(was);
  }
  dispose() { this.pond.dispose(); this.sole.dispose(); for (const t of [...this.state, ...this.film]) t.dispose(); for (const q of [this.wave, this.print]) { q.material.dispose(); q.dispose(); } for (const { o } of this.soles) o.material.dispose(); }
}
