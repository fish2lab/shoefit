import { ShaderChunk, PlaneGeometry, MeshLambertMaterial, Color } from 'three';
import { planar, planarGLSL } from './planar.js';
export { NO_REFLECT } from './planar.js';
/** dry finish: one even polish. day: how much of a look's daylight it returns, against the dark floor */
const polished = (key, color, day) => ({ key, color, shade: /* glsl */`
        { vec2 b = vR.xy/vR.w; vec3 eye = normalize(vW - cameraPosition), rr = vec3(eye.x, -eye.y, eye.z); float D = length(vW - cameraPosition), j = hh(gl_FragCoord.xy)*6.2831 + uTurn, foc = uFoc;
          float L = 0., n = 0.; float d0 = texture2D(tReflD, b).r; if (d0 < 1.) { L += hitAt(b, d0); n += 1.; }
          for (int i = 0; i < 8; i++) { float r = sqrt((float(i)+.5)/8.)*.030, a = float(i)*2.39996 + j; vec2 q = b + vec2(cos(a)*.6, sin(a)*1.4)*r; float d = texture2D(tReflD, q).r; if (d < 1.) { L += hitAt(q, d); n += 1.; } }
          vec3 reflCol;
          if (n > 0.) {
            L /= n; float rad = clamp(.040*L/(D + L)*foc, .0006, .05); vec3 acc = vec3(0.);
            for (int i = 0; i < 16; i++){ float r = sqrt((float(i)+.5)/16.), a = float(i)*2.39996 + j; vec2 o = vec2(cos(a)*.75, sin(a)*1.9)*r*rad, q = b + o;
              acc += texture2D(tReflD, q).r < 1. ? min(texture2D(tRefl, q).rgb, vec3(2.)) : softbox(normalize(rr + vec3(0., -o.y*.35, o.x*.35))); }
            reflCol = acc * (1. / 16.);
          } else { reflCol = softbox(rr); }
          float fres = .30 + .62*pow(1. - max(rr.y, 0.), 5.);
          float sh = getShadowMask(), pool = uRoom > 0. ? 1. : 1. + 1.9*smoothstep(-.55, .32, vW.x);      // the lamps sit over the walker
          outgoingLight = diffuseColor.rgb*pool*(uRoom > 0. ? ${day.toFixed(3)} : 1.)*mix(uShade, uSun, sh) + reflCol*fres*mix(.72, 1., sh); }` });
const DARK = polished('polished', [0.0118, 0.0136, 0.0168], 1);
/** glazed white, for liquids that would not show on the dark one */
export const PALE = polished('pale', [0.150, 0.147, 0.140], 0.075);

/**
 * Polished studio floor. three.js Reflector supplies colour and depth of the mirror image; the shader blurs each reflection by
 * how far the reflected point sits above the floor (sharp at the contact, soft up the leg) and fills empty rays with a soft box.
 * A finish is {key, shade: GLSL that sets outgoingLight, color?, pars?, uniforms?}.
 */
export function makeFloor(finish = DARK) {
  const { mesh: refl, uniforms } = planar(new PlaneGeometry(14, 14)), uGlow = { value: 1 }; refl.rotation.x = -Math.PI / 2; refl.receiveShadow = true;
  const m = new MeshLambertMaterial({ color: new Color().setRGB(...(finish.color ?? DARK.color)) });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { uGlow }, finish.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uTM; varying vec4 vR; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = uTM*vec4(position,1.); vW = (modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', /* glsl */`#include <shadowmap_pars_fragment>
      uniform float uGlow, uFoc; varying vec4 vR; varying vec3 vW; ${planarGLSL}
      vec3 softbox(vec3 r){ if (uRoom > 0.) return roomAt(r, 2.); float az = atan(r.z, -r.x)*(1. - smoothstep(.55, .92, r.y)); float e = pow(smoothstep(.17,.37,r.y), 1.25); return vec3(.78,.86,1.)*uGlow*e*(.05 + .24*exp(-pow((az - .05)/.34, 2.)) ); }
      ${ShaderChunk.shadowmask_pars_fragment}
      ${finish.pars || ''}`)
      .replace('#include <opaque_fragment>', finish.shade + `
        #include <opaque_fragment>`);
    s.uniforms.uFoc = floor.foc;
  };
  m.customProgramCacheKey = () => 'floor' + finish.key; refl.material = m;
  const floor = { mesh: refl, foc: { value: 3 }, glow: uGlow, dispose() { refl.dispose(); m.dispose(); refl.geometry.dispose(); } }; return floor;
}
