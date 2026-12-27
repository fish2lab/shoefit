import { DepthTexture, FloatType, HalfFloatType, Matrix4 } from 'three';
import { ROOM, roomGLSL } from './looks.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

/** turns the sampling disks of every floor: the noise of many renders then averages out (core/still.js) */
export const TURN = { value: 0 };
export const NO_REFLECT = 1;                        // layer for things the floor should not mirror
/**
 * Colour and depth of the mirror image in a plane, from three.js Reflector. With the depth, a shader knows how far along the reflected
 * ray the picture lies, so it can blur by distance or follow a ray that left from another point or in another direction.
 *   seesAll  also show what is on the NO_REFLECT layer
 */
export function planar(geometry, { size = [1280, 720], clipBias = 0.0004, seesAll = false } = {}) {
  const mesh = new Reflector(geometry, { textureWidth: size[0], textureHeight: size[1], clipBias, multisample: 0 }), rt = mesh.getRenderTarget(), u = mesh.material.uniforms, render = mesh.onBeforeRender; mesh.material.dispose();
  rt.depthTexture = new DepthTexture(...size, FloatType); const uInv = { value: new Matrix4() }, uVP = { value: new Matrix4() };
  mesh.onBeforeRender = function (r, s, c) { const rc = mesh.getReflectionCamera(c); rc.layers.mask = c.layers.mask; if (!seesAll) rc.layers.disable(NO_REFLECT); render.call(mesh, r, s, c); uInv.value.copy(rc.projectionMatrix).invert().premultiply(rc.matrixWorld); uVP.value.multiplyMatrices(rc.projectionMatrix, rc.matrixWorldInverse); };
  return { mesh, target: rt, uniforms: { tRefl: { value: rt.texture }, tReflD: { value: rt.depthTexture }, uTM: u.textureMatrix, uInv, uVP, uTurn: TURN, ...ROOM } };
}
/** needs varying vec3 vW, the shaded point */
export const planarGLSL = /* glsl */`
      uniform sampler2D tRefl; uniform sampler2D tReflD; uniform mat4 uInv, uVP; uniform float uTurn; ${roomGLSL}
      float hh(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }
      float hitAt(vec2 b, float d){ vec4 w = uInv*vec4(vec3(b, d)*2.-1., 1.); return length(w.xyz/w.w - vW); }`;
