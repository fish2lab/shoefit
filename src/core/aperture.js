import { ShaderMaterial, Vector2, Vector3 } from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

// What a picture made of many full renders needs, each from its own point on the lens: used by the film (src/film/camera.js) and by a page at rest (still.js).
export const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const X = new Vector3(), Y = new Vector3(), R = (i, k) => { const g = [0.7548776662466927, 0.5698402909980532, 0.6180339887498949][k]; return ((i + 0.5) * g) % 1; };

/** Moves a placed camera to sample i of n of a lens of radius ap mm, sharp at `focus` m, with its own sub-pixel offset. */
export function shift(c, i, n, { ap, turn, focus, w, h }) {
  const k = (i * 7) % n, a = Math.sqrt((k + 0.5) / n) * ap / 1000, th = k * 2.399963 + turn;
  const ox = Math.cos(th) * a, oy = Math.sin(th) * a, e = c.projectionMatrix.elements; X.setFromMatrixColumn(c.matrixWorld, 0); Y.setFromMatrixColumn(c.matrixWorld, 1); c.position.addScaledVector(X, ox).addScaledVector(Y, oy); c.updateMatrixWorld();
  e[8] = -e[0] * ox / focus + (R(i, 0) - 0.5) * 2 / w; e[9] = -e[5] * oy / focus + (R(i, 1) - 0.5) * 2 / h; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
}

/** Fills the space between neighbouring lens samples: a disc 1/sqrt(samples) the size of the real circle of confusion, so a few dozen samples look like a continuous blur. */
export class GapPass extends Pass {
  constructor(depthOf, camera) { super(); this.depthOf = depthOf; this.camera = camera; this.u = { tDiffuse: { value: null }, tDepth: { value: null }, uNF: { value: new Vector2() }, uAspect: { value: 1 }, uFocus: { value: 1 }, uK: { value: 0 }, uTurn: { value: 0 } };
    this.quad = new FullScreenQuad(new ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform vec2 uNF; uniform float uAspect, uFocus, uK, uTurn;
      float coc(vec2 p){ float z = uNF.x*uNF.y/(uNF.y - texture2D(tDepth, p).r*(uNF.y - uNF.x)); return min(uK*abs(z - uFocus)/z, .03); }
      void main(){ float c = coc(vUv), w = 1.; vec3 a = min(texture2D(tDiffuse, vUv).rgb, vec3(24.));
        if (c > .0003) for (int i = 0; i < 14; i++) { float r = sqrt((float(i) + .5)/14.)*c, t = float(i)*2.39996 + uTurn; vec2 q = vUv + vec2(cos(t)/uAspect, sin(t))*r; float k = smoothstep(r*.4, r, coc(q) + .0002); a += min(texture2D(tDiffuse, q).rgb, vec3(24.))*k; w += k; }
        gl_FragColor = vec4(a/w, 1.); }` })); }
  aim(i, n, { ap, focus, fov }) { const { u } = this; u.uFocus.value = focus; u.uK.value = ap / 1000 / (2 * focus * Math.tan(fov * Math.PI / 360)) * 1.45 / Math.sqrt(n); u.uTurn.value = i * 1.7; }
  render(renderer, write, read) { const u = this.u; u.tDiffuse.value = read.texture; u.tDepth.value = this.depthOf(); u.uNF.value.set(this.camera.near, this.camera.far); renderer.setRenderTarget(write); this.quad.render(renderer); }
}
