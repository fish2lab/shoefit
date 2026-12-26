import { Reflector } from 'three/addons/objects/Reflector.js';
import { PlaneGeometry, MeshStandardMaterial, Color, ShaderChunk } from 'three';
/** Belt: lit standard floor + three.js Reflector texture, blurred in-shader. */
export function makeFloor() {
  const refl = new Reflector(new PlaneGeometry(7, 7), { textureWidth: 1024, textureHeight: 768, clipBias: 0.0005, multisample: 0 });
  const u = refl.material.uniforms, uBelt = { value: 0 }; refl.rotation.x = -Math.PI / 2; refl.receiveShadow = true;
  const m = new MeshStandardMaterial({ color: new Color().setRGB(0.026, 0.029, 0.036), roughness: 0.85, metalness: 0, envMapIntensity: 0.3 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tRefl: { value: refl.getRenderTarget().texture }, uTM: u.textureMatrix, uBelt });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uTM; varying vec4 vR; varying vec2 vFl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = uTM*vec4(position,1.); vFl = vec2(position.x, -position.y);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tRefl; uniform float uBelt; varying vec4 vR; varying vec2 vFl;\nfloat hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }\nfloat vn2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q = vec2(vFl.x, vFl.y + uBelt); vec2 cell = q/vec2(.60,.4958333); vec2 e = abs(fract(cell) - .5); vec2 fwq = fwidth(cell); float seam = max(smoothstep(.5 - .0032 - fwq.x, .5 - .0016, e.x), smoothstep(.5 - .0032 - fwq.y, .5 - .0016, e.y));
        vec2 id = floor(cell); float sp = vn2(q*38.)*.5 + vn2(q*160.)*.5; diffuseColor.rgb *= mix(.92, 1.07, hh(mod(id, 12.)))*mix(.95, 1.05, sp); diffuseColor.rgb *= 1. - .55*seam;`)
      // the figure is cut above the knee: let its shadow dissolve before that cut lands on the floor
      .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace(/(directLight\.color \*= )(\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*);/, '$1 mix(1., $2, 1. - smoothstep(.22, .52, length((vFl - vec2(-.10, -.10))*vec2(1.,.75))));'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= mix(.97, 1.04, vn2(q*60.));')
      .replace('#include <opaque_fragment>', `
        { vec2 b = vR.xy/vR.w; float fres = pow(1. - max(dot(normal, normalize(vViewPosition)), 0.), 4.); vec3 acc = vec3(0.); float w = 0.; float j = hh(gl_FragCoord.xy)*6.2831;
          for (int i = 0; i < 20; i++){ float r = sqrt((float(i)+.5)/20.); float a = float(i)*2.39996 + j; acc += min(texture2D(tRefl, b + vec2(cos(a), sin(a)*1.5)*r*.0085).rgb, vec3(3.)); w += 1.; }
          outgoingLight += acc/w * (.16 + .62*fres) * (1. - seam*.8); }
        #include <opaque_fragment>`);
  };
  refl.material = m;
  return { mesh: refl, set belt(v) { uBelt.value = v % 5.95; } };
}
