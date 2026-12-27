import { AdditiveBlending, FloatType, HalfFloatType, NearestFilter, LinearFilter, RawShaderMaterial, ShaderChunk, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', X = new Vector3(), Y = new Vector3();
const R = (i, k) => { const g = [0.7548776662466927, 0.5698402909980532, 0.6180339887498949][k]; return ((i + 0.5) * g) % 1; };
/** Noise that is fixed to the pixel does not average out over the samples of a frame: move it with the lens, which every material can see as cameraPosition. */
const SEED = 'floor(fract(cameraPosition.xz*7919.)*64.)';
export const seedNoise = (glsl) => glsl.replaceAll('gl_FragCoord.xy', `(gl_FragCoord.xy + ${SEED})`);

/** Fills the space between neighbouring lens samples: a disc 1/sqrt(samples) the size of the real circle of confusion, so a few dozen samples look like a continuous blur. */
class GapPass extends Pass {
  constructor(depthOf, camera) { super(); this.depthOf = depthOf; this.camera = camera; this.u = { tDiffuse: { value: null }, tDepth: { value: null }, uNF: { value: new Vector2() }, uAspect: { value: 1 }, uFocus: { value: 1 }, uK: { value: 0 }, uTurn: { value: 0 } };
    this.quad = new FullScreenQuad(new ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform vec2 uNF; uniform float uAspect, uFocus, uK, uTurn;
      float coc(vec2 p){ float z = uNF.x*uNF.y/(uNF.y - texture2D(tDepth, p).r*(uNF.y - uNF.x)); return min(uK*abs(z - uFocus)/z, .03); }
      void main(){ float c = coc(vUv), w = 1.; vec3 a = min(texture2D(tDiffuse, vUv).rgb, vec3(24.));
        if (c > .0003) for (int i = 0; i < 14; i++) { float r = sqrt((float(i) + .5)/14.)*c, t = float(i)*2.39996 + uTurn; vec2 q = vUv + vec2(cos(t)/uAspect, sin(t))*r; float k = smoothstep(r*.4, r, coc(q) + .0002); a += min(texture2D(tDiffuse, q).rgb, vec3(24.))*k; w += k; }
        gl_FragColor = vec4(a/w, 1.); }` })); }
  render(renderer, write, read) { const u = this.u; u.tDiffuse.value = read.texture; u.tDepth.value = this.depthOf(); u.uNF.value.set(this.camera.near, this.camera.far); renderer.setRenderTarget(write); this.quad.render(renderer); }
}

/**
 * Film camera for offline frames. A frame is many full renders of the scene: each at its own moment of the open shutter, from its own point
 * on the lens and with its own sub-pixel offset, summed in linear light. Motion blur, depth of field and edges are therefore the real integral, not a filter.
 */
export class FilmCamera {
  constructor(stage) {
    this.stage = stage; const { renderer: r, composer, camera } = stage; ShaderChunk.shadowmap_pars_fragment = seedNoise(ShaderChunk.shadowmap_pars_fragment);
    const ao = composer.passes[0]; this.gap = new GapPass(() => ao.beautyRenderTarget.depthTexture, camera); composer.passes.length = 0; composer.addPass(ao); composer.addPass(this.gap); composer.renderToScreen = false;
    const w = r.domElement.width, h = r.domElement.height, sum = () => new WebGLRenderTarget(w, h, { type: FloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.sum = [sum()]; this.gap.u.uAspect.value = w / h; this.size = [w, h];
    this.add = new FullScreenQuad(new ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: VERT, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform float k; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb*k, 1.); }', blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false }));
    this.bloom = new UnrealBloomPass(new Vector2(w, h), 0.16, 0.75, 1.0);
    this.print = new FullScreenQuad(new RawShaderMaterial({ uniforms: { tA: { value: null }, tB: { value: null }, uLine: { value: new Vector3(0, 0, -1) }, uGlow: { value: 0 }, toneMappingExposure: { value: 1 }, uFade: { value: 1 }, uVignette: { value: 0.5 }, uSeed: { value: 0 }, uAspect: { value: w / h }, uPx: { value: 1080 / h } },
      vertexShader: 'precision highp float; attribute vec3 position; attribute vec2 uv; varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', depthTest: false, depthWrite: false, fragmentShader: /* glsl */`
      precision highp float; uniform sampler2D tA, tB; uniform vec3 uLine; uniform float uGlow, uFade, uVignette, uSeed, uAspect, uPx; varying vec2 vUv;
      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031 + uSeed); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
      float g1(vec2 p){ return h(p) + h(p + 57.) - 1.; }
      void main(){ vec2 c = vUv - .5; float side = dot(vec3(vUv.x*uAspect, vUv.y, 1.), uLine), b = smoothstep(-.0008, .0008, side);
        vec3 a = mix(texture2D(tA, vUv).rgb, texture2D(tB, vUv).rgb, b) + uGlow*vec3(.30, .62, 1.)*(exp(-abs(side)/.0011)*1.6 + exp(-abs(side)/.018)*.10);
        a *= 1. - uVignette*smoothstep(.10, .62, dot(c*vec2(1., .92), c*vec2(1., .92))*1.35); a = a*uFade + .0030*vec3(.92, .96, 1.05)*uFade;
        a = AgXToneMapping(a); float l = dot(a, vec3(.2126, .7152, .0722)); a = mix(vec3(l), a, 1.22); a = max(a, 0.); a = a*(1. + .10*(a - .35));      // AgX is flat by design: put back some saturation and slope
        vec3 s = sRGBTransferOETF(vec4(a, 1.)).rgb; vec2 px = floor(gl_FragCoord.xy*uPx); s += (g1(gl_FragCoord.xy)*.6 + g1(px)*.4)*.014*(1. - .5*s) + (h(gl_FragCoord.xy + 9.) - .5)/255.;
        gl_FragColor = vec4(s, 1.); }` }));
    this.print.material.defines = {};
  }
  /** sample i of n. view: {p, at, fov, roll, ap (mm), rack (m added to the focus distance)} in world space */
  aim(view, i, n) {
    const { stage: { camera: c, floor }, size: [w, h], gap } = this, k = (i * 7) % n, a = Math.sqrt((k + 0.5) / n) * view.ap / 1000, th = k * 2.399963 + view.turn, focus = Math.hypot(...view.p.map((v, j) => v - view.at[j])) + (view.rack || 0);
    c.fov = view.fov; c.updateProjectionMatrix(); c.up.set(0, 1, 0); if (Math.abs(view.p[0] - view.at[0]) + Math.abs(view.p[2] - view.at[2]) < 1e-4) c.up.set(-1, 0, 0); c.position.set(...view.p); c.lookAt(...view.at); if (view.roll) c.rotateZ(view.roll * Math.PI / 180); c.updateMatrixWorld();
    const ox = Math.cos(th) * a, oy = Math.sin(th) * a, e = c.projectionMatrix.elements; X.setFromMatrixColumn(c.matrixWorld, 0); Y.setFromMatrixColumn(c.matrixWorld, 1); c.position.addScaledVector(X, ox).addScaledVector(Y, oy); c.updateMatrixWorld();
    e[8] = -e[0] * ox / focus + (R(i, 0) - 0.5) * 2 / w; e[9] = -e[5] * oy / focus + (R(i, 1) - 0.5) * 2 / h; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); if (floor) floor.foc.value = e[5] / 2;
    gap.u.uFocus.value = focus; gap.u.uK.value = view.ap / 1000 / (2 * focus * Math.tan(view.fov * Math.PI / 360)) * 1.45 / Math.sqrt(n); gap.u.uTurn.value = i * 1.7;
  }
  begin(layers) {
    const r = this.stage.renderer;
    if (layers && this.sum.length === 1) this.sum.push(this.sum[0].clone());
    if (!layers && this.sum.length === 2) this.sum.pop().dispose();
    for (const t of this.sum) { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); }
  }
  expose(k, layer = 0) { const { stage: { renderer: r, composer } } = this; composer.render(1 / 60); const auto = r.autoClear; r.autoClear = false; this.add.material.uniforms.t.value = composer.readBuffer.texture; this.add.material.uniforms.k.value = k; r.setRenderTarget(this.sum[layer]); this.add.render(r); r.autoClear = auto; }
  /** develop to the canvas. line: [a, b, c] splits the picture where a x + b y + c > 0 (x in heights) shows layer 1 */
  develop({ exposure = 1, fade = 1, vignette = 0.5, bloom = 0.16, line, glow = 0, seed = 0 }) {
    const { stage: { renderer: r }, sum, print } = this, u = print.material.uniforms; this.bloom.strength = bloom; for (const t of line ? sum : [sum[0]]) this.bloom.render(r, null, t, 0, false);
    u.tA.value = sum[0].texture; u.tB.value = (sum[1] ?? sum[0]).texture; u.uLine.value.set(...(line || [0, 0, -1])); u.uGlow.value = line ? glow : 0; u.toneMappingExposure.value = exposure; u.uFade.value = fade; u.uVignette.value = vignette; u.uSeed.value = seed; r.setRenderTarget(null); print.render(r);
  }
}
