import { Matrix4, ShaderMaterial, Vector3 } from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { TURN } from '../env/planar.js';
import { VERT } from './aperture.js';
/**
 * The last centimetre of the key light's shadow: under a strap, between toes, where a sole meets the floor. A texel of the shadow map is 0.6 mm wide and its bias
 * lifts it off the surface, so there the map says lit. This follows the depth picture towards the light instead. The shaded colour is all it has to work on:
 * k is how much of that the key gives at most, less where the surface turns from it.
 */
const REACH = 0.012, THICK = 0.007, STEPS = 12;
export class ContactPass extends Pass {
  constructor(depthOf, camera, key) {
    super(); this.depthOf = depthOf; this.camera = camera; this.key = key; this.u = { tDiffuse: { value: null }, tDepth: { value: null }, uP: { value: new Matrix4() }, uQ: { value: new Matrix4() }, uL: { value: new Vector3() }, k: { value: 0.5 }, uTurn: TURN };
    this.quad = new FullScreenQuad(new ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform mat4 uP, uQ; uniform vec3 uL; uniform float k, uTurn;
      vec3 at(vec2 q){ vec4 p = uQ*vec4(vec3(q, texture2D(tDepth, q).r)*2. - 1., 1.); return p.xyz/p.w; }
      // the neighbour on the side where depth runs on, not over an edge
      vec3 side(vec3 p, vec2 e){ vec3 a = at(vUv + e) - p, b = p - at(vUv - e); return abs(a.z) < abs(b.z) ? a : b; }
      void main(){ vec4 c = texture2D(tDiffuse, vUv); gl_FragColor = c; if (texture2D(tDepth, vUv).r >= 1.) return;
        vec3 p = at(vUv); if (p.z < -2.6) return; vec2 px = 1./vec2(textureSize(tDepth, 0)); vec3 n = normalize(cross(side(p, vec2(px.x, 0.)), side(p, vec2(0., px.y)))); float nl = dot(n, uL); if (nl <= .02) return;
        float mm = -p.z*px.y*uQ[1][1]*2., dark = 0., j = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uTurn*.61803); vec3 o = p + n*(.00025 + mm);      // mm: width of a pixel here, m
        for (int i = 0; i < ${STEPS}; i++) { float t = (float(i) + j)/${STEPS}., s = t*t*${REACH}; vec3 r = o + uL*s; vec4 q = uP*vec4(r, 1.); float d = at(q.xy/q.w*.5 + .5).z - r.z; if (d > .0002 + mm + s*.04 && d < ${THICK}) dark = max(dark, 1. - t*t); }
        gl_FragColor.rgb *= 1. - k*smoothstep(.02, .35, nl)*dark; }` }));
  }
  render(renderer, write, read) {
    const { u, camera: c, key } = this; u.tDiffuse.value = read.texture; u.tDepth.value = this.depthOf(); u.uP.value.copy(c.projectionMatrix); u.uQ.value.copy(c.projectionMatrixInverse); u.uL.value.copy(key.position).sub(key.target.position).transformDirection(c.matrixWorldInverse);
    renderer.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(renderer);
  }
}
