import { BufferAttribute, BufferGeometry, Color, DataTexture, FloatType, LinearFilter, NearestFilter, OrthographicCamera, Points, RGBAFormat, RepeatWrapping, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { VERT_PARS as bendGLSL } from '../materials/patch.js';
import { KNIT, PACK } from '../foot/sole.js';
import { Cling } from '../sock/cling.js';
import { AIR, G, INK, KNITS, M, RHO, WATER, evaporation, wickOf } from './physics.js';

/**
 * Liquid on and in what a leg wears, solved on the tube of the sock: u around, v from a line on the shin to the toes. Thicknesses in micrometres.
 *   red    film running on the surface: lubrication theory, driven by gravity along the leg and by surface tension
 *   green  water held in the knit: Darcy flow with a straight retention curve, psi = rise (s - 1), and permeability ~ s^M. Pulls itself along (Washburn) and stops at `rise`
 *   blue, alpha  two dyes, as micrometres of undiluted ink. The fibre holds on to them, so they fall behind the water: the first a lot, the second hardly
 * Every exchange between two cells is worked out the same way from both sides and is at most a quarter of what the giving cell has: nothing is made, nothing is lost, nothing gets
 * negative, whatever the step. Without a sock the same tube carries the film over the skin, which soaks up next to nothing.
 */
/** m: the thickest film whose surface tension is still followed exactly; the blur is set for it */
const THICK = 3.2e-4;
/** um: the film a leg brings up out of water, sqrt(mu z / rho g t) for 2 cm and 0.3 s, a little drained (a knit also brings what is loose between its loops, pores - hold, which then runs off: estimate); and how much of the water in the outer 40 um of yarn a floor takes at a touch (estimate) */
const DRAG = 50, TOUCH = 0.25;
/** cells the blur may reach to either side: 2.5 sigma where the cells are smallest, on the toes. Cut short, it lets ripples of one cell through and they grow */
const WIDE = 16;
const VERT = 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', RETARD = [3.0, 1.15], SPOTS = 6;
const n1 = (v) => { const s = String(v); return /[.e]/.test(s) ? s : s + '.'; };
const target = (w, h, filter = LinearFilter) => { const t = new WebGLRenderTarget(w, h, { type: FloatType, format: RGBAFormat, minFilter: filter, magFilter: filter, depthBuffer: false }); t.texture.wrapS = RepeatWrapping; return t; };
const COMMON = /* glsl */`precision highp float; uniform ivec2 uN; ivec2 wrap(ivec2 c){ return ivec2((c.x + uN.x)%uN.x, clamp(c.y, 0, uN.y - 1)); }`;

const STEP = /* glsl */`${COMMON}
  uniform sampler2D tState, tDrive, tCell, tSmooth; uniform float uDrag, uDt, uHold, uRise, uK, uSuck, uDry, uInk, uMu, uGamma; uniform vec4 uSpot[${SPOTS}]; uniform int uSpots;
  struct Cell { vec4 s; vec4 m; float P, fine; };                                // m: width and length in m, how well its yarn conducts
  float soft(ivec2 c){ return texelFetch(tSmooth, wrap(c), 0).r*1e-6; }
  Cell cell(ivec2 c){ ivec2 q = wrap(c); Cell k; k.s = texelFetch(tState, q, 0); k.m = texelFetch(tCell, q, 0); k.P = k.fine = 0.;
    #ifdef FILM
      float h = soft(c); k.fine = k.s.r*1e-6 - h; k.P = -uGamma*((soft(c + ivec2(1, 0)) + soft(c - ivec2(1, 0)) - 2.*h)/(k.m.x*k.m.x) + (soft(c + ivec2(0, 1)) + soft(c - ivec2(0, 1)) - 2.*h)/(k.m.y*k.m.y)) + ${n1(RHO * G)}*texelFetch(tDrive, q, 0).z*h;
    #endif
    return k; }
  float cube(float x){ return x*x*x; } float both(float a, float b){ return .5*a*b*(a + b); }      // no surface tension through a dry spot
  // what goes from A to B in one step, um m2. d: distance, l: length of the edge between them, up: how steeply it climbs from A to B
  vec4 through(Cell A, Cell B, float d, float l, float up, float ease){
    float a = min(A.s.g/uHold, 1.), b = min(B.s.g/uHold, 1.), areaA = A.m.x*A.m.y, areaB = B.m.x*B.m.y, K = uK*1e6*ease*.5*(A.m.z + B.m.z);
    float draw = K*uRise*(a - b)/d*.5*(cube(a) + cube(b))*l*uDt; draw = clamp(draw, -.125*max(b - a, 0.)*uHold*areaB, .125*max(a - b, 0.)*uHold*areaA);
    float fall = -K*up*cube(up < 0. ? a : b)*l*uDt, w = clamp(draw + fall, -.24*B.s.g*areaB, .24*A.s.g*areaA);
    vec4 from = w > 0. ? A.s : B.s; float share = w/max(from.g, 1e-6); vec4 o = vec4(0., w, from.ba*vec2(${(1 / RETARD[0]).toFixed(4)}, ${(1 / RETARD[1]).toFixed(4)})*share);
    #ifdef FILM
      float ha = A.s.r*1e-6, hb = B.s.r*1e-6, all = up < 0. ? A.s.r*areaA : B.s.r*areaB, down = ${n1(RHO * G)}*abs(up)*cube(up < 0. ? ha : hb)/(3.*uMu)*1e6*l*uDt, x = down/max(.3*all, 1e-20);
      down /= sqrt(sqrt(1. + x*x*x*x));                                             // never faster than .3 cells a step, and smoothly so: a hard stop makes ripples
      float pull = -both(min(ha, THICK), min(hb, THICK))*(B.P - A.P)/d/(3.*uMu)*1e6*l*uDt + .04*(A.fine - B.fine)*1e6*min(areaA, areaB);      // the blurred film cannot see a ripple of one cell: level it
      o.r = clamp((up < 0. ? down : -down) + pull, -(up > 0. ? .4 : .1)*B.s.r*areaB, (up < 0. ? .4 : .1)*A.s.r*areaA);
    #endif
    return o; }
  void main(){
    ivec2 c = ivec2(gl_FragCoord.xy); Cell o = cell(c), L = cell(c - ivec2(1, 0)), R = cell(c + ivec2(1, 0)); vec4 dr = texelFetch(tDrive, c, 0), s = o.s, F = vec4(0.);
    F += through(L, o, .5*(L.m.x + o.m.x), .5*(L.m.y + o.m.y), texelFetch(tDrive, wrap(c - ivec2(1, 0)), 0).x, COURSE) - through(o, R, .5*(o.m.x + R.m.x), .5*(o.m.y + R.m.y), dr.x, COURSE);
    if (c.y > 0) { Cell D = cell(c - ivec2(0, 1)); F += through(D, o, .5*(D.m.y + o.m.y), .5*(D.m.x + o.m.x), texelFetch(tDrive, c - ivec2(0, 1), 0).y, 1.); }
    if (c.y < uN.y - 1) { Cell T = cell(c + ivec2(0, 1)); F -= through(o, T, .5*(o.m.y + T.m.y), .5*(o.m.x + T.m.x), dr.y, 1.); }
    s += F/(o.m.x*o.m.y);
    // poured on
    vec2 q = (vec2(c) + .5)/vec2(uN); for (int i = 0; i < ${SPOTS}; i++) { if (i >= uSpots) break; vec4 b = uSpot[i]; vec2 e = q - b.xy; e.x -= floor(e.x + .5); e *= o.m.xy*vec2(uN); float r = dot(e, e)/(b.z*b.z); if (r < 6.) s.r += b.w*uDt*exp(-r); }
    // the film goes into the knit through its thickness, w = suck sqrt(t), until that is full; what is squeezed out comes back
    float hold = uHold*min(dr.w, 1.), rate = uSuck*uSuck*uDt/(2.*max(s.g, 1.)), into = min(min(s.r, max(hold - s.g, 0.)), rate); if (s.g > hold) { float back = s.g - hold; s.r += back; s.g = hold; s.ba -= min(s.ba, vec2(back*uInk)); } s.r -= into; s.g += into; s.ba += into*uInk;
    float out_ = uDry*uDt; if (dr.w > 1.5) { s.g += min(rate, max(hold - s.g, 0.)); s.r = uDrag; out_ = 0.; }      // under water: it drinks as fast as its thickness lets it
    float off = min(s.r, out_); s.r -= off; s.g = max(0., s.g - (out_ - off));
    gl_FragColor = max(s, 0.); }`;

export class Soak {
  /** cols, rows: cells; step: s; reach: how far up from the toes the tube goes, m; film: solve the running film too; liquid: whose tension and viscosity, INK also stains */
  constructor(renderer, { cols = 256, rows = 384, step = 1 / 240, reach = 0.42, film = false, liquid = film ? INK : WATER } = {}) {
    Object.assign(this, { renderer, cols, rows, step, longest: step, reach, film, clock: 0, spots: [], lapse: 1, liquid, ink: liquid === INK ? 1 : 0 }); this.state = [target(cols, rows), target(cols, rows)]; this.drive = target(cols, rows, NearestFilter);
    const N = { value: new Vector2(cols, rows) }, pass = (uniforms, fragmentShader, defines = {}) => new FullScreenQuad(new ShaderMaterial({ depthTest: false, depthWrite: false, defines, vertexShader: VERT, fragmentShader, uniforms: { uN: N, ...uniforms } }));
    this.uniforms = { tSoak: { value: this.state[0].texture }, uSoak: { value: new Vector4(1, 1, 0, 0) }, uInked: { value: this.ink }, tWhere: { value: null }, uGrid: { value: new Vector2(1, 1) }, uWindow: { value: this.ink } };       // hold um, scatter left when wet, cols, rows: for the materials
    this.main = pass({ tState: { value: null }, tDrive: { value: this.drive.texture }, tCell: { value: null }, tSmooth: { value: null }, uDrag: { value: DRAG }, uDt: { value: step }, uHold: { value: 1 }, uRise: { value: 1 }, uK: { value: 0 }, uSuck: { value: 0 }, uDry: { value: 0 }, uInk: { value: 1 }, uMu: { value: liquid.mu }, uGamma: { value: liquid.gamma }, uSpot: { value: Array.from({ length: SPOTS }, () => new Vector4()) }, uSpots: { value: 0 } }, STEP, { COURSE: '.7', THICK, ...(film ? { FILM: 1 } : {}) });
    // Surface tension acts at fourth order and would need steps of microseconds. The film it is read from is blurred just enough to stay stable where it is: sigma^4 = 1.1 gamma M(h) dt, about one cell,
    // half the length of the ridge it shapes (docs/DESIGN-liquid-2026-12-27.md, 1.3)
    if (film) { this.smooth = [target(cols, rows, NearestFilter), target(cols, rows, NearestFilter)]; this.blur = pass({ tState: { value: null }, tCell: { value: null }, uAxis: { value: new Vector2(1, 0) }, tFilm: { value: null }, uSigma: { value: 5e-4 } }, `${COMMON} uniform sampler2D tState, tCell, tFilm; uniform vec2 uAxis; uniform float uSigma; float film(ivec2 c){ return texelFetch(tFilm, wrap(c), 0).r; }
      void main(){ ivec2 c = ivec2(gl_FragCoord.xy), a = ivec2(uAxis); vec2 m = texelFetch(tCell, c, 0).xy; float d = dot(m, uAxis), h = max(film(c), max(max(film(c + ivec2(1, 0)), film(c - ivec2(1, 0))), max(film(c + ivec2(0, 1)), film(c - ivec2(0, 1))))), s = uSigma*pow(clamp(h*1e-6/THICK, .02, 1.), .75), k = .5*d*d/(s*s), sum = 0., n = 0.; int R = clamp(int(ceil(2.5*s/d)), 2, ${WIDE}); for (int i = -R; i <= R; i++) { float w = exp(-k*float(i*i)); sum += w*texelFetch(tState, wrap(c + a*i), 0).r; n += w; } gl_FragColor = vec4(sum/n, 0., 0., 1.); }`, { THICK }); }
    this.points = new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: {}, vertexShader: bendGLSL + 'attribute vec2 aCell; attribute float aLoad; varying vec4 vAt; uniform vec2 uGrid; void main(){ vAt = vec4((modelMatrix*vec4(toBend(position, normal), 1.)).xyz, aLoad); gl_PointSize = 1.; gl_Position = vec4((aCell + .5)/uGrid*2. - 1., 0., 1.); }', fragmentShader: 'varying vec4 vAt; void main(){ gl_FragColor = vAt; }' });
    this.lay = pass({ tWhere: { value: null }, tCell: { value: null }, tPond: { value: null }, tWave: { value: null }, uBelt: { value: 0 }, uWater: { value: new Vector4(1, 1, 0, 0) }, uGrid: { value: new Vector2() }, uSquash: { value: new Vector3(9, 0, 1) } }, `${COMMON} uniform sampler2D tWhere, tCell, tPond, tWave; uniform vec2 uGrid; uniform vec3 uSquash; uniform vec4 uWater; uniform float uBelt;
      void main(){ vec2 n = vec2(uN), q = gl_FragCoord.xy/n, g = 1./uGrid, h = .5/n; vec2 m = texelFetch(tCell, ivec2(gl_FragCoord.xy), 0).xy*n; vec4 here = texture2D(tWhere, q);
        vec2 e = vec2(q.x + h.x, q.x), f = vec2(q.y, min(q.y + h.y, 1.)); float du = texture2D(tWhere, vec2(e.x + g.x, f.x)).y - texture2D(tWhere, vec2(e.x - g.x, f.x)).y, dv = texture2D(tWhere, vec2(q.x, f.y + g.y)).y - texture2D(tWhere, vec2(q.x, f.y - g.y)).y;
        vec3 a = texture2D(tWhere, q + vec2(g.x, 0.)).xyz - texture2D(tWhere, q - vec2(g.x, 0.)).xyz, b = texture2D(tWhere, q + vec2(0., g.y)).xyz - texture2D(tWhere, q - vec2(0., g.y)).xyz, k = cross(a, b);
        float p = max(here.w, 0.), left = clamp(uSquash.x - p*uSquash.y/(uSquash.z + p), 0., 1.), third = SIDE*k.y/max(length(k), 1e-12);      // left: pores under a load against what the free knit holds
        #ifdef WADES
          vec2 f2 = vec2((here.z + uBelt)/uWater.x, (here.x - uWater.z)/uWater.y + .5); float d = texture2D(tPond, f2).r; if (d > .05 && here.y*1000. < d + texture2D(tWave, f2).r) left = 2.;
        #endif
        gl_FragColor = vec4(clamp(du/(2.*g.x*m.x), -1., 1.), clamp(dv/(2.*g.y*m.y), -1., 1.), third, left); }`, { SIDE: '1.' });
    this.scene = new Scene(); this.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  /** follow this leg; call after Leg.build */
  wear(leg) {
    this.unwear(); this.leg = leg; leg.outer.whole(); const { head, side, outer } = leg, knit = !!leg.sock, name = leg.Sock.mesh || 'sockThin', q = head.meshes[name], C = q.cols, all = q.rows, v = (r) => q.knit[r * C * 2 + 1]; let r0 = 0; while (v(all - 1) - v(r0) > this.reach) r0++; const R = all - r0; this.grid = { C, R, r0, v0: v(r0), v1: v(all - 1) };
    // cells of the tube against vertices of the surface: the sock's own, or for skin the nearest ones
    this.map = null; if (!knit) this.map = nearest(q.pos, r0 * C, all * C, outer);
    const tube = new Float32Array(outer.n * 3), put = (i, c, r) => { const a = (c + 0.5) / C * 2 * Math.PI; tube[i * 3] = Math.cos(a); tube[i * 3 + 1] = Math.sin(a); tube[i * 3 + 2] = (r - r0 + 0.5) / R; };
    if (knit) { for (let r = 0; r < all; r++) for (let c = 0; c < C; c++) put(r * C + c, c, r); for (let i = all * C; i < outer.n; i++) put(i, -0.5, all - 1); } else blend(outer, q, C, all, r0, R, tube);
    outer.geometry.setAttribute('aTube', new BufferAttribute(tube, 3)); if (leg.Sock.veil && leg.under && !leg.last) leg.cling = new Cling(outer, leg.under, q);
    // ---- static: size of the cells, and an uneven yarn
    const P = q.pos, at = (c, r) => ((r + r0) * C + (c + C) % C) * 3, len = (a, b) => Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), hu = new Float32Array(C * R), hv = new Float32Array(C * R); for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const u = Math.max(0, r - 1), w = Math.min(R - 1, r + 1); hu[r * C + c] = len(at(c - 1, r), at(c + 1, r)) / 2 * C; hv[r * C + c] = len(at(c, u), at(c, w)) / (w - u) * R; }
    const cell = new Float32Array(this.cols * this.rows * 4), mix = (f, x, y) => { x -= 0.5; y = Math.min(R - 1, Math.max(0, y - 0.5)); const i = Math.floor(x), j = Math.min(R - 2, Math.floor(y)), s = x - i, t = y - j, g = (a, b) => f[b * C + (a + C) % C]; return (g(i, j) * (1 - s) + g(i + 1, j) * s) * (1 - t) + (g(i, j + 1) * (1 - s) + g(i + 1, j + 1) * s) * t; }, wales = Float32Array.from({ length: 256 }, (_, i) => hash(i, 3)), K = this.knit = KNITS[leg.foot];
    for (let j = 0; j < this.rows; j++) for (let i = 0; i < this.cols; i++) { const k = (j * this.cols + i) * 4, x = (i + 0.5) / this.cols, y = (j + 0.5) / this.rows; cell[k] = Math.max(1.2e-4, mix(hu, x * C, y * R) / this.cols); cell[k + 1] = mix(hv, x * C, y * R) / this.rows; cell[k + 2] = knit ? 1 + 0.9 * (wales[Math.floor(x * 232) & 255] - 0.5) + 0.7 * (noise(x * 40, y * 25, 40) - 0.5) : 1; }
    if (this.film) {
      this.pitch = [Infinity, Infinity];
      for (let k = 0; k < cell.length; k += 4) for (let a = 0; a < 2; a++) this.pitch[a] = Math.min(this.pitch[a], cell[k + a]);
    }
    this.cell = new DataTexture(cell, this.cols, this.rows, RGBAFormat, FloatType); this.cell.wrapS = RepeatWrapping; this.cell.needsUpdate = true;
    // ---- moving: where each vertex of the tube is, and how hard it is pressed
    const g = this.geometry = new BufferGeometry(), aCell = new Float32Array(C * R * 2), n = C * R; for (let i = 0; i < n; i++) { aCell[i * 2] = i % C; aCell[i * 2 + 1] = i / C | 0; } this.load = new Float32Array(n);
    if (knit) { const src = outer.geometry.attributes, off = r0 * C; g.setIndex(new BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i + off), 1)); const full = new Float32Array(outer.n * 2); full.set(aCell, off * 2); this.load = new Float32Array(outer.n); g.setAttribute('position', src.position); g.setAttribute('normal', src.normal); g.setAttribute('aS', src.aS); g.setAttribute('aCell', new BufferAttribute(full, 2)); }
    else { this.copy = { p: new Float32Array(n * 3), s: new Float32Array(n) }; g.setAttribute('position', new BufferAttribute(this.copy.p, 3)); g.setAttribute('normal', new BufferAttribute(this.copy.p, 3)); g.setAttribute('aS', new BufferAttribute(this.copy.s, 1)); g.setAttribute('aCell', new BufferAttribute(aCell, 2)); }
    g.setAttribute('aLoad', new BufferAttribute(this.load, 1)); this.where = target(C, R); Object.assign(this.points.uniforms, leg.U, { uShoe: { value: 0 }, uGrid: { value: new Vector2(C, R) } }); this.points.uniformsNeedUpdate = true; const o = this.dots = new Points(g, this.points); o.frustumCulled = false; o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; this.scene.add(o);
    // ---- numbers of this knit
    const u = this.main.material.uniforms, { K: k, D } = wickOf(K), t = leg.Sock.t || 1; this.pace(D, (v(all - 1) - v(r0)) / this.rows); u.uHold.value = K.hold * 1e6; u.uDrag.value = this.film && knit ? Math.min(THICK * 1e6, DRAG + (K.pores - K.hold) * 1e6) : DRAG; u.uRise.value = K.rise; u.uK.value = k; u.uSuck.value = (knit ? K.hold / t * K.wick : 4e-6) * 1e6; u.uDry.value = 0; u.tCell.value = this.cell; if (this.blur) this.blur.material.uniforms.tCell.value = this.cell;
    const l = this.lay.material.uniforms; l.tWhere.value = this.uniforms.tWhere.value = this.where.texture; this.uniforms.uGrid.value.set(1 / C, 1 / R); l.tCell.value = this.cell; l.uGrid.value.set(C, R); const L = PACK * (leg.Sock.t || 0); l.uSquash.value.set(knit ? K.pores / K.hold : 9, knit ? L / K.hold : 0, KNIT * 1e6 * Math.max(L, 1e-6)); this.lay.material.defines.SIDE = side > 0 ? '1.' : '-1.'; this.lay.material.needsUpdate = true;
    this.uniforms.uSoak.value.set(K.hold * 1e6, knit ? (leg.Sock.veil ? 0.38 : 0.20) : 1, this.cols, this.rows); this.clear(); return this;
  }
  /** stands in this water: fx/water.js */
  wade(water, belt) { const l = this.lay.material, u = l.uniforms, w = water.uniforms; if (!l.defines.WADES) { l.defines.WADES = 1; l.needsUpdate = true; } u.tPond.value = w.tPond.value; u.tWave.value = w.tWave.value; u.uBelt.value = belt; u.uWater.value.copy(w.uWater.value); }
  /** for fx/underside.js: um a floor gets where it is touched: half the film, for that is how a film between two faces parts, and some of what is in the outer yarn */
  get offered() { return { uniforms: this.uniforms, glsl: 'precision highp sampler2D; ' + soakGLSL + ' float offered(){ vec4 l = soakAt(vec2(0.)); return .5*l.r + ' + n1(TOUCH) + '*min(l.g/uSoak.x, 1.)*min(uSoak.x, 40.); }', offer: 'offered()' }; }
  /** no leg: a plain strip of this knit, width x length m, going down with the given slope; the first rows stand in water if fed. For checking against the closed forms */
  flat({ knit, width, length, slope = 0, fed = 0, facing = 0, rough = 0, t = 1 }) {
    const { cols, rows } = this, a = new Float32Array(cols * rows * 4), b = new Float32Array(cols * rows * 4), u = this.main.material.uniforms, { K, D } = wickOf(knit); this.pace(D, length / rows); for (let i = 0; i < a.length; i += 4) { a[i] = width / cols; a[i + 1] = length / rows; a[i + 2] = 1; a[i + 3] = 1; b[i + 1] = -slope; b[i + 2] = facing; b[i + 3] = i / 4 < fed * cols ? 2 : 1; }
    this.unwear(); this.knit = knit; this.grid = { v0: 0, v1: length, C: cols, R: rows }; const tex = (d) => { const x = new DataTexture(d, cols, rows, RGBAFormat, FloatType); x.needsUpdate = true; return x; }; this.cell = tex(a); u.tCell.value = this.cell; u.tDrive.value = this.fixed = tex(b); if (this.blur) this.blur.material.uniforms.tCell.value = this.cell; u.uHold.value = knit.hold * 1e6; u.uRise.value = knit.rise; u.uK.value = K; u.uSuck.value = knit.hold / t * knit.wick * 1e6; u.uDry.value = 0; this.clear(); return this;
  }
  unwear() { if (this.fixed) { this.fixed.dispose(); this.fixed = null; this.main.material.uniforms.tDrive.value = this.drive.texture; } this.dots?.removeFromParent(); this.geometry?.dispose(); this.cell?.dispose(); this.where?.dispose(); this.leg = this.copy = null; }
  clear() { const { renderer: r } = this, was = r.getRenderTarget(), c = r.getClearColor(new Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); for (const t of this.state) { r.setRenderTarget(t); r.clear(); } r.setRenderTarget(was); r.setClearColor(c, a); this.clock = this.poured = this.spots.length = 0; this.main.material.uniforms.uSpots.value = 0; }
  /** tube coordinates (u, v), both 0..1, of a point in distance along the tube from the toes (m) and turns around it */
  spot(turn, up) { const { v0, v1 } = this.grid; return [turn - Math.floor(turn), 1 - up / (v1 - v0)]; }
  /** Segment times are seconds within the coming frame. An unfinished
   * substep keeps its time and dose, including a pen-up between two ticks. */
  pour(u, v, r, rate, from = { u, v }, begin = 0, end = null) {
    const du = u - from.u;
    this.spots.push({ u: from.u, v: from.v, du: du - Math.round(du), dv: v - from.v, r, rate, begin, end });
  }
  // Integral of the shader's truncated Gaussian on the actual, nonuniform
  // tube grid. Using pi*r² loses ink on strongly tapered sections.
  footprint(u, v, r) {
    const { cols, rows, cell, pitch } = this, c = cell.image.data;
    const x = (u - Math.floor(u)) * cols - 0.5, y = v * rows - 0.5;
    const w = Math.min(Math.sqrt(6) * r / pitch[0], cols / 2), h = Math.sqrt(6) * r / pitch[1];
    let area = 0;
    for (let j = Math.max(0, Math.ceil(y - h)); j < rows && j <= y + h; j++) {
      for (let i = Math.ceil(x - w); i < x + w; i++) {
        const k = (j * cols + (i + cols) % cols) * 4, a = c[k], b = c[k + 1];
        const d = (((i - x) * a) ** 2 + ((j - y) * b) ** 2) / (r * r);
        if (d < 6) area += a * b * Math.exp(-d);
      }
    }
    return area;
  }
  feed() {
    const { spots, step } = this, { uSpots, uSpot } = this.main.material.uniforms;
    let n = 0, keep = 0;
    for (const s of spots) {
      const a = Math.max(0, s.begin), b = Math.min(step, s.end);
      if (b > a) {
        const t = ((a + b) * 0.5 - s.begin) / (s.end - s.begin);
        const u = s.u + s.du * t, v = s.v + s.dv * t, ml = (b - a) * s.rate;
        // In case of >6 input events in one millisecond, retain excess
        // volume at the last spot rather than dropping it.
        if (n < SPOTS) uSpot.value[n++].set(u, v, s.r, ml);
        else uSpot.value[n - 1].w += ml;
        this.poured += ml;
      }
      s.begin -= step; s.end -= step;
      if (s.end > 1e-12) spots[keep++] = s;
    }
    spots.length = keep;
    uSpots.value = n;
    for (let i = 0; i < n; i++) {
      const p = uSpot.value[i], area = this.footprint(p.x, p.y, p.z);
      p.w = area ? p.w / (step * area) : 0;
    }
  }
  /** the pose, once a frame; then as many steps as fit into dt */
  update(dt) {
    const { renderer: r, leg, state, main, lay, drive, where, step, copy, map } = this; if (!leg) { if (this.fixed) this.run(dt); return; } const was = r.getRenderTarget(), ac = r.autoClear, u = main.material.uniforms, root = leg.root; root.updateWorldMatrix(true, false); this.dots.matrixWorld.copy(root.matrixWorld);
    if (copy) { const { p, s, bind } = leg.outer, { j, w, rest } = map, q = copy.p; for (let i = 0; i < copy.s.length; i++) { let x = 0, y = 0, z = 0, t = 0; for (let k = i * 4; k < i * 4 + 4; k++) { const a = j[k] * 3, f = w[k]; x += f * (p[a] - bind[a]); y += f * (p[a + 1] - bind[a + 1]); z += f * (p[a + 2] - bind[a + 2]); t += f * s[j[k]]; } q[i * 3] = rest[i * 3] + x; q[i * 3 + 1] = rest[i * 3 + 1] + y; q[i * 3 + 2] = rest[i * 3 + 2] + z; copy.s[i] = t; } this.geometry.attributes.position.needsUpdate = this.geometry.attributes.aS.needsUpdate = true; }
    r.autoClear = false; r.setRenderTarget(where); r.render(this.scene, this.cam); r.setRenderTarget(drive); lay.render(r);
    u.uDry.value = this.dry * this.lapse; u.uInk.value = this.ink; for (const s of this.spots) {
      if (!s.queued) { s.begin += this.clock; s.end = (s.end ?? dt) + this.clock; s.queued = true; }
    }
    this.clock += this.film ? dt : Math.min(dt, 1 / 20);
    while (this.clock + 1e-12 >= step) {
      this.clock = Math.max(0, this.clock - step);
      if (this.spots.length || u.uSpots.value) this.feed();
      this.advance();
    }
    this.uniforms.tSoak.value = state[0].texture; r.setRenderTarget(was); r.autoClear = ac;
  }
  /** steps without looking at the leg again */
  run(seconds) { const { renderer: r, state } = this, was = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; this.main.material.uniforms.uDry.value = this.dry * this.lapse; for (let n = Math.round(seconds / this.step); n > 0; n--) this.advance(); this.uniforms.tSoak.value = state[0].texture; r.setRenderTarget(was); r.autoClear = ac; }
  advance() {
    const { renderer: r, state, main, blur, smooth, step } = this, u = main.material.uniforms;
    if (blur) { const b = blur.material.uniforms, { gamma, mu } = this.liquid, mob = THICK ** 3 / (3 * mu); b.uSigma.value = (1.1 * gamma * mob * step) ** 0.25; b.tState.value = b.tFilm.value = state[0].texture; b.uAxis.value.set(1, 0); r.setRenderTarget(smooth[0]); blur.render(r); b.tState.value = smooth[0].texture; b.uAxis.value.set(0, 1); r.setRenderTarget(smooth[1]); blur.render(r); u.tSmooth.value = smooth[1].texture; }
    u.tState.value = state[0].texture; r.setRenderTarget(state[1]); main.render(r); state.reverse();
  }
  /** short enough that the limit in through() never bites: then the front is right, not just stable */
  pace(D, d) { this.step = Math.min(this.longest, D ? 0.12 * d * d / D : 1); this.main.material.uniforms.uDt.value = this.step; }
  /** what a sock loses to the air: it is warmed by the leg and moves through the room */
  dry = evaporation(30, AIR.layer) * 1e6;
  /** state back on the CPU: slow, for read-outs and checks */
  sample() { const { renderer: r, state, cols, rows } = this, a = new Float32Array(cols * rows * 4); r.readRenderTargetPixels(state[0], 0, 0, cols, rows, a); return a; }
  /** totals in ml, and how far up each part has got: distance from the toes in m of the highest wet and the highest dyed cell */
  read() {
    const a = this.sample(), c = this.cell.image.data, { cols, rows } = this, { v0, v1 } = this.grid, o = { film: 0, held: 0, dye: 0, fast: 0, thickest: 0, wet: 0, stained: 0 }; let top = rows;
    for (let i = 0; i < a.length; i += 4) { const S = c[i] * c[i + 1]; o.film += a[i] * S; o.held += a[i + 1] * S; o.dye += a[i + 2] * S; o.fast += a[i + 3] * S; o.thickest = Math.max(o.thickest, a[i]); if (a[i + 1] > 0.05 * this.knit.hold * 1e6) { o.wet += S; top = Math.min(top, Math.floor(i / 4 / cols)); } if (a[i + 2] > 0.05 * this.knit.hold * 1e6) o.stained += S; } o.top = top < rows ? (1 - top / rows) * (v1 - v0) : 0; return o;
  }
  dispose() { this.unwear(); for (const t of [...this.state, this.drive, ...(this.smooth || [])]) t.dispose(); for (const p of [this.main, this.lay, this.blur]) if (p) { p.material.dispose(); p.dispose(); } this.points.dispose(); }
}
const hash = (i, j) => { let a = Math.imul(i + 1, 374761393) + Math.imul(j + 1, 668265263) | 0; a = Math.imul(a ^ (a >>> 13), 1274126177); return ((a ^ (a >>> 16)) >>> 0) / 4294967296; };
/** value noise, periodic in x */
const noise = (x, y, nx) => { const i = Math.floor(x), j = Math.floor(y), s = (t) => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j), h = (p, q) => hash(((p % nx) + nx) % nx, q); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
function buckets(P, use, cell) { const g = new Map(), key = (x, y, z) => (Math.floor(x / cell) + 512) * 1048576 + (Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512; for (let i = 0; i < P.length / 3; i++) if (use(i)) { const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); g.has(k) ? g.get(k).push(i) : g.set(k, [i]); } return (x, y, z, n) => { const out = []; for (let r = 1; r < 6 && out.length < n; r++) { out.length = 0; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) for (const j of g.get(key(x + a * cell, y + b * cell, z + c * cell)) || []) out.push([(P[j * 3] - x) ** 2 + (P[j * 3 + 1] - y) ** 2 + (P[j * 3 + 2] - z) ** 2, j]); } return out.sort((p, q) => p[0] - q[0]).slice(0, n); }; }
/** points from..to of Q ride on the skin: each moves like the four used vertices nearest to it */
function nearest(Q, from, to, { bind, used }) { const near = buckets(bind, (i) => used[i], 0.004), n = to - from, j = new Uint32Array(n * 4), w = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const a = (i + from) * 3, l = near(Q[a], Q[a + 1], Q[a + 2], 4), sum = l.reduce((t, [d]) => t + 1 / (d + 1e-7), 0); l.forEach(([d, v], k) => { j[i * 4 + k] = v; w[i * 4 + k] = 1 / (d + 1e-7) / sum; }); } return { j, w, rest: Q.slice(from * 3, to * 3) }; }
/** tube coordinates for skin: from the four nearest points of the tube, weighted by distance */
function blend(outer, q, C, all, r0, R, tube) { const near = buckets(q.pos, (i) => i < all * C && i >= r0 * C, 0.004), B = outer.bind; for (let i = 0; i < outer.n; i++) { if (!outer.used[i]) continue; const l = near(B[i * 3], B[i * 3 + 1], B[i * 3 + 2], 4); let w = 0, x = 0, y = 0, t = 0; for (const [d, j] of l) { const k = 1 / (d + 1e-8), a = (j % C + 0.5) / C * 2 * Math.PI; w += k; x += k * Math.cos(a); y += k * Math.sin(a); t += k * ((j / C | 0) - r0 + 0.5) / R; } if (w) { const n = Math.hypot(x, y) || 1; tube[i * 3] = x / n; tube[i * 3 + 1] = y / n; tube[i * 3 + 2] = t / w; } } }
/** a fragment looks its liquid up with soakAt(); needs the attribute aTube */
export const soakGLSL = /* glsl */`uniform sampler2D tSoak; uniform vec4 uSoak; varying vec3 vTube; uniform sampler2D tWhere; uniform vec2 uGrid;
  vec2 tubeAt(){ return vec2(atan(vTube.y, vTube.x)/6.2831853, vTube.z); }
  vec4 soakAt(vec2 o){ vec2 q = tubeAt() + o/uSoak.zw; return vTube.z < .004 ? vec4(0.) : textureLod(tSoak, q, 0.); }`;
