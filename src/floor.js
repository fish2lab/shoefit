import { Reflector } from 'three/addons/objects/Reflector.js';
import { PlaneGeometry, MeshStandardMaterial, Color, ShaderChunk } from 'three';
/** Belt: lit standard floor + three.js Reflector texture, blurred in-shader. */
export function makeFloor() {
  const refl = new Reflector(new PlaneGeometry(7, 7), { textureWidth: 1024, textureHeight: 768, clipBias: 0.0005, multisample: 0 });
  const u = refl.material.uniforms, uBelt = { value: 0 }; refl.rotation.x = -Math.PI / 2; refl.receiveShadow = true;
  const m = new MeshStandardMaterial({ color: new Color().setRGB(0.026, 0.029, 0.036), roughness: 0.87, metalness: 0, envMapIntensity: 0.08 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tRefl: { value: refl.getRenderTarget().texture }, uTM: u.textureMatrix, uBelt });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uTM; varying vec4 vR; varying vec2 vFl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = uTM*vec4(position,1.); vFl = vec2(position.x, -position.y);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tRefl; uniform float uBelt; varying vec4 vR; varying vec2 vFl;\nfloat hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }\nfloat vn2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q = vec2(vFl.x, vFl.y + uBelt); float sp = vn2(q*26.)*.45 + vn2(q*175.)*.55;
        diffuseColor.rgb *= mix(.78,1.04,sp)*(.52+.7*exp(-vFl.x*vFl.x*6.));`)
      // Preserve the key shadow across the specular floor fill as well.
      .replace('#include <lights_fragment_begin>', 'float shade=1.;\n' + ShaderChunk.lights_fragment_begin.replace(
        /(directLight\.color \*= )(\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*);/,
        'shade = mix(1., $2, 1.-smoothstep(.12,.32,abs(vFl.x))); $1 shade;'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= mix(.97, 1.04, vn2(q*60.));')
      .replace('#include <opaque_fragment>', `
        { vec2 b = vR.xy/vR.w; float fres = pow(1. - max(dot(normal, normalize(vViewPosition)), 0.), 4.); vec3 acc = vec3(0.); float w = 0.; float j = hh(gl_FragCoord.xy)*6.2831;
          for (int i = 0; i < 20; i++){ float r = sqrt((float(i)+.5)/20.); float a = float(i)*2.39996 + j; acc += min(texture2D(tRefl, b + vec2(cos(a), sin(a)*1.5)*r*.014).rgb, vec3(3.)); w += 1.; }
          outgoingLight = outgoingLight*.61 + acc/w * (.18 + .32*fres);
          outgoingLight *= mix(.68,1.,shade);
 }
        #include <opaque_fragment>`);
  };
  refl.material = m;
  return { mesh: refl, set belt(v) { uBelt.value = v % 5.95; } };
}
