import { Reflector } from 'three/addons/objects/Reflector.js';
import { ShaderChunk, PlaneGeometry, MeshLambertMaterial, Color, Matrix4, DepthTexture, FloatType } from 'three';
/** dry finish: one even polish */
const POLISHED = { key: 'polished', shade: /* glsl */`
        { vec2 b = vR.xy/vR.w; vec3 eye = normalize(vW - cameraPosition), rr = vec3(eye.x, -eye.y, eye.z); float D = length(vW - cameraPosition), j = hh(gl_FragCoord.xy)*6.2831, foc = uFoc;
          float L = 0., n = 0.; for (int i = 0; i < 8; i++) { float r = sqrt((float(i)+.5)/8.)*.030, a = float(i)*2.39996 + j; vec2 q = b + vec2(cos(a)*.6, sin(a)*1.4)*r; float d = texture2D(tReflD, q).r; if (d < 1.) { L += hitAt(q, d); n += 1.; } }
          L = n > 0. ? L/n : 0.; float rad = clamp(.040*L/(D + L)*foc, .0006, .05); vec3 acc = vec3(0.);
          for (int i = 0; i < 28; i++){ float r = sqrt((float(i)+.5)/28.), a = float(i)*2.39996 + j; vec2 o = vec2(cos(a)*.75, sin(a)*1.9)*r*rad, q = b + o;
            acc += texture2D(tReflD, q).r < 1. ? min(texture2D(tRefl, q).rgb, vec3(2.)) : softbox(normalize(rr + vec3(0., -o.y*.35, o.x*.35))); }
          float fres = .30 + .62*pow(1. - max(rr.y, 0.), 5.);
          float sh = getShadowMask(), pool = 1. + 1.9*smoothstep(-.55, .32, vW.x);      // the lamps sit over the walker
          outgoingLight = diffuseColor.rgb*pool*mix(.30, 1., sh) + acc/28.*fres*mix(.72, 1., sh); }` };

/**
 * Polished studio floor. three.js Reflector supplies colour and depth of the mirror image; the shader blurs each reflection by
 * how far the reflected point sits above the floor (sharp at the contact, soft up the leg) and fills empty rays with a soft box.
 * A finish is {key, shade: GLSL that sets outgoingLight, pars?, uniforms?}.
 */
export const NO_REFLECT = 1;                        // layer for things the floor should not mirror
export function makeFloor(finish = POLISHED) {
  const refl = new Reflector(new PlaneGeometry(14, 14), { textureWidth: 1280, textureHeight: 720, clipBias: 0.0004, multisample: 0 }), rt = refl.getRenderTarget();
  rt.depthTexture = new DepthTexture(1280, 720, FloatType);
  const u = refl.material.uniforms, uInv = { value: new Matrix4() }, uVP = { value: new Matrix4() }, uGlow = { value: 1 }; refl.rotation.x = -Math.PI / 2; refl.receiveShadow = true;
  const render = refl.onBeforeRender;
  refl.onBeforeRender = function (r, s, c) { const rc = refl.getReflectionCamera(c); rc.layers.mask = c.layers.mask; rc.layers.disable(NO_REFLECT); render.call(refl, r, s, c); uInv.value.copy(rc.projectionMatrix).invert().premultiply(rc.matrixWorld); uVP.value.multiplyMatrices(rc.projectionMatrix, rc.matrixWorldInverse); };
  const m = new MeshLambertMaterial({ color: new Color().setRGB(0.0118, 0.0136, 0.0168) });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tRefl: { value: rt.texture }, tReflD: { value: rt.depthTexture }, uTM: u.textureMatrix, uInv, uVP, uGlow }, finish.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uTM; varying vec4 vR; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = uTM*vec4(position,1.); vW = (modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', /* glsl */`#include <shadowmap_pars_fragment>
      uniform sampler2D tRefl; uniform sampler2D tReflD; uniform mat4 uInv, uVP; uniform float uGlow, uFoc; varying vec4 vR; varying vec3 vW;
      float hh(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }
      vec3 softbox(vec3 r){ float az = atan(r.z, -r.x)*(1. - smoothstep(.55, .92, r.y)); float e = pow(smoothstep(.17,.37,r.y), 1.25); return vec3(.78,.86,1.)*uGlow*e*(.05 + .24*exp(-pow((az - .05)/.34, 2.)) ); }
      ${ShaderChunk.shadowmask_pars_fragment}
      float hitAt(vec2 b, float d){ vec4 w = uInv*vec4(vec3(b, d)*2.-1., 1.); return length(w.xyz/w.w - vW); }
      ${finish.pars || ''}`)
      .replace('#include <opaque_fragment>', finish.shade + `
        #include <opaque_fragment>`);
    s.uniforms.uFoc = floor.foc;
  };
  m.customProgramCacheKey = () => 'floor' + finish.key; refl.material = m;
  const floor = { mesh: refl, foc: { value: 3 }, glow: uGlow, dispose() { refl.dispose(); m.dispose(); refl.geometry.dispose(); } }; return floor;
}
