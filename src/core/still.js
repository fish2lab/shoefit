import { Camera, FloatType, HalfFloatType, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, Vector3, Quaternion, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { TURN } from '../env/planar.js';
import { GapPass, VERT, shift } from './aperture.js';

/** REST: ms without a change before it starts. SAMPLES: renders in the finished picture, one per frame. FIRST: how many it takes before the mean is cleaner than the live picture. SPREAD: blur radius of what is infinitely far, in picture heights */
const REST = 400, SAMPLES = 32, FIRST = 8, SPREAD = 0.017, rad = Math.PI / 180;
const quad = (uniforms, body, o) => new FullScreenQuad(new ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: `varying vec2 vUv; ${body}`, depthTest: false, depthWrite: false, ...o }));

/**
 * The picture of a page at rest. While nothing moves, one more render per frame, each from another point on the lens, is added to a mean in linear light:
 * true depth of field in front of and behind the focus, smooth edges and shadows. When it is complete, nothing is drawn at all until something changes.
 */
export class Still {
  constructor(stage) {
    this.stage = stage; const { composer, camera, lens } = stage, ao = composer.passes[0]; this.gap = new GapPass(() => ao.beautyRenderTarget.depthTexture, camera); this.passes = [ao, stage.contact, this.gap]; this.output = composer.passes[composer.passes.indexOf(lens) + 1];
    this.add = quad({ t: { value: null }, k: { value: 1 } }, 'uniform sampler2D t; uniform float k; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, k); }', { blending: NormalBlending, transparent: true });
    // the noise of a single render also hid the steps of an 8 bit screen in the dark: put half a step back
    this.show = quad({ tLive: { value: null }, tMean: { value: null }, k: { value: 1 } }, `uniform sampler2D tLive, tMean; uniform float k; float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
      void main(){ gl_FragColor = vec4(mix(texture2D(tLive, vUv).rgb, texture2D(tMean, vUv).rgb, k) + (h(gl_FragCoord.xy) - .5)/255., 1.); }`);
    this.at = new Vector3(); this.to = new Quaternion(); this.wake();
  }
  /** Has the driver build, in the background, what only the resting picture uses: made on first use, each of these programs holds the page up for some 45 ms. */
  warm() {
    const { stage: { renderer: r, composer } } = this, was = r.getRenderTarget(), eye = new Camera(), m = new Mesh(new PlaneGeometry(2, 2)), from = [this.gap.quad, this.add, this.show, ...composer.passes.slice(1)], all = new Set(from.flatMap((o) => Object.values(o).concat(o.material)).filter((v) => v?.isMaterial));
    for (const t of [composer.readBuffer, null]) { r.setRenderTarget(t); for (const q of all) if (t ? q !== this.show.material : q === this.show.material) { m.material = q; r.compile(m, eye); } } r.setRenderTarget(was); m.geometry.dispose();
  }
  /** something changed: back to the live picture */
  wake() { this.n = 0; this.since = performance.now(); }
  get done() { return this.n >= SAMPLES; }
  /** true if the camera has moved since the last call */
  moved() { const { at, to, stage: { camera: c } } = this, m = at.distanceTo(c.position) > 1e-5 || 1 - Math.abs(to.dot(c.quaternion)) > 1e-10; if (m) { at.copy(c.position); to.copy(c.quaternion); } return m; }
  /** Draws what this frame needs and returns true, or returns false: the page is not at rest yet, draw it live. */
  next(focus, blur) { if (this.moved()) this.wake(); if (this.done) return true; if (!this.n && performance.now() - this.since < REST) return false; this.expose(focus, blur); if (this.n >= FIRST) this.present(); return true; }
  /** the whole picture at once, for captures */
  settle(focus, blur) { this.wake(); while (!this.done) this.expose(focus, blur); this.present(); }
  render(passes) { const { composer } = this.stage, was = composer.passes; composer.passes = passes; composer.renderToScreen = false; composer.render(1 / 60); composer.passes = was; composer.renderToScreen = true; return composer.readBuffer.texture; }
  put(t, target, k) { const { renderer: r } = this.stage, u = this.add.material.uniforms, auto = r.autoClear; r.autoClear = false; u.t.value = t; u.k.value = k; r.setRenderTarget(target); this.add.render(r); r.autoClear = auto; }
  expose(focus, blur) {
    const { stage, gap, n } = this, { camera: c, lights: { key } } = stage, { width: w, height: h } = stage.composer.readBuffer;
    if (!n) {
      if (this.mean?.width !== w || this.mean?.height !== h) { this.mean?.dispose(); this.live?.dispose(); this.mean = new WebGLRenderTarget(w, h, { type: FloatType, depthBuffer: false }); this.live = new WebGLRenderTarget(w, h, { type: HalfFloatType, depthBuffer: false }); gap.u.uAspect.value = w / h; }
      stage.focus(focus, blur); this.put(this.render(stage.composer.passes), this.live, 1);
    }
    const d = c.position.distanceTo(focus), fov = c.fov, ap = blur ? SPREAD * 2 * d * Math.tan(fov * rad / 2) * 1000 : 0, turn = n * 2.399963;
    key.shadow.radius = stage.shadow + turn / (2 * Math.PI) % 1; TURN.value = turn; this.eye ||= new Vector3(); this.eye.copy(c.position);
    shift(c, n, SAMPLES, { ap, turn: 0, focus: d, w, h }); gap.aim(n, SAMPLES, { ap, focus: d, fov }); this.put(this.render(this.passes), this.mean, 1 / (n + 1));
    c.position.copy(this.eye); c.updateProjectionMatrix(); c.updateMatrixWorld(); key.shadow.radius = stage.shadow; TURN.value = 0; this.n++;
  }
  /** the mean through the same print as the live picture, faded in over it */
  present() {
    const { stage: { renderer: r, composer: { renderTarget1: a, renderTarget2: b }, lens }, output, show, n } = this, u = show.material.uniforms, max = lens.material.uniforms.uMax; max.value = 0; lens.renderToScreen = output.renderToScreen = false; lens.render(r, a, this.mean); output.render(r, b, a);
    const k = (n - FIRST + 1) / (SAMPLES - FIRST + 1); u.tLive.value = this.live.texture; u.tMean.value = b.texture; u.k.value = k * k * (3 - 2 * k); r.setRenderTarget(null); show.render(r);
  }
}
