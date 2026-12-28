import { HalfFloatType, LinearFilter, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
/** Background blur (half-res golden-angle gather in linear light + full-res sharp subject composite), lifted blacks and vignette. */
export class LensPass extends Pass {
  constructor(depthOf, camera) {
    super(); this.depthOf = depthOf; this.camera = camera;
    const shared = {
      tDiffuse: { value: null }, tDepth: { value: null },
      uNF: { value: new Vector2() }, uFocus: { value: 1.1 }, uMax: { value: 0.017 }, uAspect: { value: 1 },
    };
    const vert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
    this.bokehRT = null;
    this.bokehMat = new ShaderMaterial({
      uniforms: shared,
      vertexShader: vert,
      fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform vec2 uNF; uniform float uFocus, uMax, uAspect;
      float coc(vec2 p){ float z = uNF.x*uNF.y/(uNF.y - texture2D(tDepth, p).r*(uNF.y - uNF.x)); return uMax*smoothstep(uFocus + .22, uFocus + 1.5, z)*step(z, 90.); }
      void main(){ float c = coc(vUv); vec3 a = texture2D(tDiffuse, vUv).rgb; float w = 1.;
        if (c > .0004) { float j = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))))*6.2831;
          for (int i = 0; i < 24; i++) { float r = sqrt((float(i)+.5)/24.)*c, t = float(i)*2.39996 + j; vec2 q = vUv + vec2(cos(t)/uAspect, sin(t))*r; float k = smoothstep(r*.55, r, coc(q) + .0002); a += texture2D(tDiffuse, q).rgb*k; w += k; } }
        gl_FragColor = vec4(a / w, c); }`,
    });
    this.bokehQuad = new FullScreenQuad(this.bokehMat);
    this.material = new ShaderMaterial({
      uniforms: { ...shared, tBokeh: { value: null }, uHaze: { value: 0.0042 }, uVignette: { value: 0.55 } },
      vertexShader: vert,
      fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tDiffuse, tDepth, tBokeh; uniform vec2 uNF; uniform float uFocus, uMax, uHaze, uVignette;
      float coc(vec2 p){ float z = uNF.x*uNF.y/(uNF.y - texture2D(tDepth, p).r*(uNF.y - uNF.x)); return uMax*smoothstep(uFocus + .22, uFocus + 1.5, z)*step(z, 90.); }
      void main(){ vec3 a = texture2D(tDiffuse, vUv).rgb;
        if (uMax > .0001) { float c = coc(vUv); if (c > .0003) a = mix(a, texture2D(tBokeh, vUv).rgb, smoothstep(.0003, .0024, c)); }
        vec2 v = (vUv - .5)*vec2(1., .92); a *= 1. - uVignette*smoothstep(.12, .62, dot(v, v)*1.35); a += uHaze*vec3(.92,.96,1.05);
        gl_FragColor = vec4(a, 1.); }`,
    });
    this.quad = new FullScreenQuad(this.material);
  }
  _ensureRT(w, h) {
    const bw = Math.max(2, w >> 1), bh = Math.max(2, h >> 1);
    if (this.bokehRT && this.bokehRT.width === bw && this.bokehRT.height === bh) return;
    this.bokehRT?.dispose();
    this.bokehRT = new WebGLRenderTarget(bw, bh, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  }
  setSize(w, h) { this.material.uniforms.uAspect.value = w / h; this._ensureRT(w, h); }
  render(renderer, write, read) {
    const u = this.material.uniforms; u.tDiffuse.value = read.texture; u.tDepth.value = this.depthOf(); u.uNF.value.set(this.camera.near, this.camera.far);
    if (u.uMax.value > 0.0001) {
      this._ensureRT(read.width, read.height);
      renderer.setRenderTarget(this.bokehRT); this.bokehQuad.render(renderer);
      u.tBokeh.value = this.bokehRT.texture;
    }
    renderer.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(renderer);
  }
  dispose() { this.bokehRT?.dispose(); this.bokehMat.dispose(); this.bokehQuad.dispose(); this.material.dispose(); this.quad.dispose(); }
}
