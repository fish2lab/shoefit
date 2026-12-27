import { Color, FloatType, HalfFloatType, LinearFilter, RGBAFormat, RepeatWrapping, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Underside, underGLSL } from './underside.js';
import { AIR, SKIN, TILE, WOOLLY, airGLSL, contactT, csat } from './physics.js';
/**
 * The trace a warm, moist sole leaves on a cold glazed floor, and its drying: docs/DESIGN-liquid-2026-12-27.md, 3. In floor coordinates
 *   state   red: water left by contact, um; green: dew, um, from the vapour that crosses the gap where the sole is near but does not touch
 *   heat    the floor under each point, degrees above the room at four depths: a touched tile stays warm for seconds, and warm water dries faster and takes no dew
 *   edge    share of wet floor within a few millimetres. Vapour leaves through a layer of still air; along an edge it can also leave sideways, so prints dry from the outline inwards
 * Kept in full floats: what dries in one short step is less than the smallest step of a half float.
 */
const LENGTH = 2.4, WIDTH = 0.36, N = [2560, 384], VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** um on offer per kind of sole; how near saturation the air at its surface is; thickness of dry knit or rubber between skin and floor, m (estimates) */
export const MOISTURE = { bare: 1.0, thin: 0.72, thick: 0.34, shoe: 0.26 }, VAPOUR = { bare: 1, thin: 0.85, thick: 0.6, shoe: 0 }, COVER = { bare: 0, thin: 0.0002, thick: 0.0012, shoe: 0.006 };
/** m: reach of the blur that finds the edges */
export const SIGMA = 0.0021;
const n1 = (v) => { const s = String(v); return /[.e]/.test(s) ? s : s + '.'; }, k = TILE.e * Math.sqrt(TILE.a), LATENT = 2.45e6 * 1e-3;      // W/m/K; J/m2 for each um of water
/** the tile as four slabs, solved implicitly: nodes, the slabs around them, the way down to the cold floor below */
const [z0, z1, z2, z3] = TILE.nodes, CAP = [(z0 + z1) / 2, (z2 - z0) / 2, (z3 - z1) / 2, 1.6 * z3 - (z2 + z3) / 2], LINK = [z1 - z0, z2 - z1, z3 - z2, 1.2 * z3];
export const edgeGLSL = /* glsl */`
  // 1/sqrt(1 - exp(-pi x/layer)) is exact for a straight edge at a distance x; x is read off a Gaussian blur of what is wet, where it would be for a straight edge
  float edgeGain(float c){ c = clamp(c, .02, .9999); float y = 2.*c - 1., l = log(1. - y*y), t = 4.3308 + .5*l, x = sign(y)*sqrt(sqrt(t*t - l/.147) - t)*${n1(SIGMA * Math.SQRT2)};
    return 1./sqrt(1. - exp(-${n1(Math.PI / AIR.layer)}*max(x - .00018, .00020)))*max(1., .5/c); }`;      // .18 mm: a cell at the edge is a mean over .94 mm, and the flux there rises steeply
export class Damp {
  constructor(renderer, { center = 0 } = {}) {
    this.renderer = renderer; const make = (w, h, type = FloatType) => { const t = new WebGLRenderTarget(w, h, { type, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }); t.texture.wrapS = RepeatWrapping; return t; };
    this.under = new Underside(renderer, { length: LENGTH, width: WIDTH, center, size: N }); this.state = [make(...N), make(...N)]; this.heat = [make(N[0] / 2, N[1] / 2), make(N[0] / 2, N[1] / 2)]; this.edge = [make(...N, HalfFloatType), make(...N, HalfFloatType)]; this.wets = [{ value: 0 }, { value: 0 }];
    this.uniforms = { uTravel: { value: 0 }, tDamp: { value: this.state[0].texture }, uBelt: { value: 0 }, uSize: { value: new Vector3(LENGTH, WIDTH, center) } };
    const own = this.own = { ...this.uniforms, tDamp: { value: null }, tHeat: { value: null }, tEdge: { value: null }, tSole: { value: this.under.target.texture }, uDt: { value: 0 }, uKind: { value: new Vector2(1, 0) }, uBlow: { value: new Vector4(0, 0, 0.09, 0) } }, pass = (body, more = {}) => new FullScreenQuad(new ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VERT, uniforms: { ...own, ...more }, fragmentShader: /* glsl */`varying vec2 vUv; ${underGLSL} uniform sampler2D tDamp, tHeat, tEdge; uniform float uDt; uniform vec2 uKind; uniform vec4 uBlow; ${airGLSL} ${edgeGLSL}
      // localized warm airflow boost from the interactive hairdryer (world x, z, radius m, strength 0..1)
      float blowAt(vec2 q){ if (uBlow.w <= 1e-4) return 0.; vec2 wp = vec2((q.y - .5)*uSize.y + uSize.z, along(q)); vec2 d = wp - uBlow.xy; return uBlow.w*exp(-dot(d, d)/max(uBlow.z*uBlow.z, 1e-5)); }
      // um/s that dries here; dT: degrees above the room, up: how freely the air reaches it
      float drying(vec2 q, float dT, float gap){ float bw = blowAt(q); return evaporation(dT + 14.*bw)*edgeGain(texture2D(tEdge, q).r)*smoothstep(3., 14., gap)*(1. + 24.*bw); }
      float touching(float gap){ return 1. - smoothstep(.30, 1., gap); }
      ${body}` }));
    this.blow = own.uBlow.value;
    // uKind: activity of the vapour at the sole, resistance of what it wears as metres of tile
    this.warm = pass(/* glsl */`void main(){ vec4 T = texture2D(tHeat, vUv), f = soleAt(vUv); vec2 s = texture2D(tDamp, vUv).rg; float on = touching(f.r), a = ${n1(TILE.a)}*uDt;
        vec4 cap = vec4(${CAP.map(n1).join(', ')}), lk = vec4(${LINK.map(n1).join(', ')}), dn = a/(cap*lk); vec3 up = a/(cap.yzw*lk.xyz); float src = on*a/((${n1(z0)} + uKind.y)*cap.x);
        float wet = min(s.r + s.g, drying(vUv, T.x, f.r)*uDt); vec4 b = vec4(1. + dn.x + src, 1. + dn.y + up.x, 1. + dn.z + up.y, 1. + dn.w + up.z), d = T; d.x += src*${n1(contactT(SKIN, { ...TILE, T: AIR.T }) - AIR.T)} - wet*${n1(LATENT * TILE.a / k)}/cap.x;
        float m = up.x/b.x; b.y -= m*dn.x; d.y += m*d.x; m = up.y/b.y; b.z -= m*dn.y; d.z += m*d.y; m = up.z/b.z; b.w -= m*dn.z; d.w += m*d.z;
        T.w = d.w/b.w; T.z = (d.z + dn.z*T.w)/b.z; T.y = (d.y + dn.y*T.z)/b.y; T.x = (d.x + dn.x*T.y)/b.x; gl_FragColor = along(vUv) > .5*uSize.x - .10 ? vec4(0.) : T; }`);
    this.blur = pass(/* glsl */`uniform vec2 uStep; uniform float uFirst; void main(){ float sum = 0., n = 0.; for (int i = -5; i <= 5; i++) { vec2 q = vUv + uStep*float(i); float x = length(uStep*uSize.xy)*float(i)/${n1(SIGMA)}, w = exp(-.5*x*x); vec2 s = uFirst > .5 ? texture2D(tDamp, q).rg : texture2D(tEdge, q).rg; sum += w*(uFirst > .5 ? smoothstep(.0, .02, s.r + s.g) : s.r); n += w; } gl_FragColor = vec4(sum/n, 0., 0., 1.); }`, { uStep: { value: new Vector2() }, uFirst: { value: 1 } });
    this.pass = pass(/* glsl */`void main(){ vec2 s = texture2D(tDamp, vUv).rg; vec4 f = soleAt(vUv); float touch = touching(f.r), dT = texture2D(tHeat, vUv).x;
        s.r += max(f.b*mix(.12, 1., f.g)*touch - s.r, 0.)*(1. - exp(-uDt/.20));
        // across the gap: from skin at ${SKIN.T} degrees to a floor that is colder than its dew point, D dc/gap. Further out than some 8 mm the room gets in between
        if (uKind.x > 0. && f.r < 25.) { float J = ${n1(AIR.D * 1e6)}*(uKind.x*${n1(+csat(SKIN.T).toFixed(6))} - csat(${n1(AIR.T)} + dT))/max(f.r, .3); s.g = max(0., s.g + J*exp(-f.r*f.r/64.)*(1. - touch)*uDt); }
        float J = drying(vUv, dT, f.r)*uDt, dew = min(s.g, J); s.g -= dew; s.r = max(0., s.r - (J - dew));
        gl_FragColor = along(vUv) > .5*uSize.x - .10 ? vec4(0.) : vec4(s, 0., 1.); }`);
    this.clear();
  }
  clear() { const { renderer: r } = this, was = r.getRenderTarget(), c = r.getClearColor(new Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); for (const t of [...this.state, ...this.heat, ...this.edge]) { r.setRenderTarget(t); r.clear(); } r.setRenderTarget(was); r.setClearColor(c, a); }
  wade(legs) { const kind = (l) => (l.shoe === 'none' ? l.foot : 'shoe'), one = kind(legs[0]); legs.forEach((l, i) => { this.wets[i].value = MOISTURE[kind(l)]; }); this.own.uKind.value.set(VAPOUR[one], COVER[one] / WOOLLY * k * SKIN.e / (SKIN.e + TILE.e)); this.under.wade(legs, this.wets); }
  update(dt, belt) {
    const { renderer: r, state, heat, edge, own, uniforms: u } = this, was = r.getRenderTarget(), ac = r.autoClear, b = this.blur.material.uniforms, draw = (pass, to) => { r.setRenderTarget(to); pass.render(r); }; this.uniforms.uTravel.value = belt; u.uBelt.value = ((belt % LENGTH) + LENGTH) % LENGTH; this.under.render(); r.autoClear = false;
    own.uDt.value = dt; own.tDamp.value = state[0].texture; b.uFirst.value = 1; b.uStep.value.set(1 / N[0], 0); draw(this.blur, edge[0]); own.tEdge.value = edge[0].texture; b.uFirst.value = 0; b.uStep.value.set(0, 1 / N[1]); draw(this.blur, edge[1]); own.tEdge.value = edge[1].texture;
    own.tHeat.value = heat[0].texture; draw(this.warm, heat[1]); heat.reverse(); own.tHeat.value = heat[0].texture; draw(this.pass, state[1]); state.reverse(); u.tDamp.value = state[0].texture; r.setRenderTarget(was); r.autoClear = ac;
  }
  /** a texture back on the CPU: slow, for checks */
  sample(t = this.state[0]) { const a = new Float32Array(t.width * t.height * 4); this.renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, a); return a; }
  dispose() { this.under.dispose(); for (const t of [...this.state, ...this.heat, ...this.edge]) t.dispose(); for (const p of [this.pass, this.warm, this.blur]) { p.material.dispose(); p.dispose(); } }
}
