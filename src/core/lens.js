import { ShaderMaterial, Vector2 } from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
/** Background blur (golden-angle gather, in linear light so highlights keep their weight), lifted blacks and vignette. */
export class LensPass extends Pass {
  constructor(depthOf, camera) {
    super(); this.depthOf = depthOf; this.camera = camera;
    this.material = new ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uNF: { value: new Vector2() }, uFocus: { value: 1.1 }, uMax: { value: 0.017 }, uAspect: { value: 1 }, uHaze: { value: 0.0042 }, uVignette: { value: 0.55 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform vec2 uNF; uniform float uFocus, uMax, uAspect, uHaze, uVignette;
      float coc(vec2 p){ float z = uNF.x*uNF.y/(uNF.y - texture2D(tDepth, p).r*(uNF.y - uNF.x)); return uMax*smoothstep(uFocus + .22, uFocus + 1.5, z)*step(z, 90.) ; }
      void main(){ float c = coc(vUv); vec3 a = texture2D(tDiffuse, vUv).rgb; float w = 1.;
        if (c > .0004) { float j = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))))*6.2831;
          for (int i = 0; i < 44; i++) { float r = sqrt((float(i)+.5)/44.)*c, t = float(i)*2.39996 + j; vec2 q = vUv + vec2(cos(t)/uAspect, sin(t))*r; float k = smoothstep(r*.55, r, coc(q) + .0002); a += texture2D(tDiffuse, q).rgb*k; w += k; } }
        a /= w; vec2 v = (vUv - .5)*vec2(1., .92); a *= 1. - uVignette*smoothstep(.12, .62, dot(v, v)*1.35); a += uHaze*vec3(.92,.96,1.05);
        gl_FragColor = vec4(a, 1.); }`,
    });
    this.quad = new FullScreenQuad(this.material);
  }
  setSize(w, h) { this.material.uniforms.uAspect.value = w / h; }
  render(renderer, write, read) {
    const u = this.material.uniforms; u.tDiffuse.value = read.texture; u.tDepth.value = this.depthOf(); u.uNF.value.set(this.camera.near, this.camera.far);
    renderer.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(renderer);
  }
}
