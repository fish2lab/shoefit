import {
  Color, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry,
} from 'three';

/**
 * True 3D vertex-displaced viscoelastic cushion floor (Memory Foam / Fine Sand / Thermal Melting Ice).
 * Renders a high-density 240x120 mat displaced directly by Foam's GPU heightfield, surrounded by a clean studio floor.
 * Exposes { mesh, mat, foc, glow, dispose() } compatible with Stage.dress({ floor }).
 */
export function makeFoamFloor(foam) {
  const group = new Group();
  const W = foam.uniforms.uSize.value.y; // 0.72 m across
  const L = 1.96;                        // 1.96 m along the walk strip

  // Dark matte studio surround under the tactile cushion pad
  const surroundGeo = new PlaneGeometry(14, 14);
  surroundGeo.rotateX(-Math.PI / 2);
  const surroundMat = new MeshStandardMaterial({
    color: new Color().setRGB(0.015, 0.017, 0.021),
    roughness: 0.78, metalness: 0.05,
  });
  const surround = new Mesh(surroundGeo, surroundMat);
  surround.position.y = -0.0008;
  surround.receiveShadow = true;
  group.add(surround);

  // High-density vertex-displaced viscoelastic cushion strip
  const padGeo = new PlaneGeometry(W, L, 160, 340);
  padGeo.rotateX(-Math.PI / 2);
  const uGlow = { value: 1 };

  const padMat = new MeshPhysicalMaterial({
    color: new Color().setRGB(0.76, 0.72, 0.67),
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.55,
    sheenRoughness: 0.65,
    sheenColor: new Color().setRGB(0.88, 0.84, 0.79),
    clearcoat: 0.02,
    clearcoatRoughness: 0.25,
  });

  padMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, foam.uniforms, { uGlow });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', /* glsl */`#include <common>
        uniform sampler2D tFoam;
        uniform float uBelt, uTravel, uPadMm, uMode;
        uniform vec3 uSize;
        varying vec3 vWPos;
        varying vec2 vPadUv;
        varying float vEdgeMask;
        float foamEdge(vec2 p){
          vec2 e = 1.0 - smoothstep(vec2(${(W * 0.5 - 0.045).toFixed(4)}, ${(L * 0.5 - 0.075).toFixed(4)}), vec2(${(W * 0.5).toFixed(4)}, ${(L * 0.5).toFixed(4)}), abs(p));
          return e.x * e.y;
        }
        float sampleHeightM(vec2 wp, float mask){
          vec2 q = vec2((wp.y + uBelt) / uSize.x, (wp.x - uSize.z) / uSize.y + 0.5);
          vec4 f = (q.y > 0.005 && q.y < 0.995) ? texture2D(tFoam, q) : vec4(0.0);
          float hMm = uPadMm - (f.r + f.g) + f.b * 0.72;
          return max(0.0, hMm) * 0.001 * mask;
        }`)
      .replace('#include <beginnormal_vertex>', /* glsl */`#include <beginnormal_vertex>
        {
          float mask = foamEdge(position.xz);
          float eps = 0.0035;
          float h0 = sampleHeightM(position.xz, mask);
          float hx = sampleHeightM(position.xz + vec2(eps, 0.0), foamEdge(position.xz + vec2(eps, 0.0)));
          float hz = sampleHeightM(position.xz + vec2(0.0, eps), foamEdge(position.xz + vec2(0.0, eps)));
          objectNormal = normalize(vec3(-(hx - h0) / eps, 1.0, -(hz - h0) / eps));
        }`)
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        vEdgeMask = foamEdge(position.xz);
        vPadUv = vec2((position.z + uBelt) / uSize.x, (position.x - uSize.z) / uSize.y + 0.5);
        transformed.y += sampleHeightM(position.xz, vEdgeMask);
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);

    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        uniform sampler2D tFoam;
        uniform float uBelt, uTravel, uPadMm, uMode, uGlow;
        uniform vec3 uSize;
        varying vec3 vWPos;
        varying vec2 vPadUv;
        varying float vEdgeMask;
        float fh2(vec2 p){ vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float fv2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(fh2(i), fh2(i + vec2(1., 0.)), f.x), mix(fh2(i + vec2(0., 1.)), fh2(i + 1.), f.x), f.y); }
        vec4 fData; float fDep, fBulge, fWarm, fGrain; vec2 fSlope;`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        {
          vec2 st = vec2(vWPos.x, vWPos.z + uTravel);
          vec2 q = vec2((vWPos.z + uBelt) / uSize.x, (vWPos.x - uSize.z) / uSize.y + 0.5);
          fData = (q.y > 0.002 && q.y < 0.998) ? texture2D(tFoam, q) : vec4(0.0);
          fDep = clamp((fData.r + fData.g) / max(uPadMm, 1.0), 0.0, 1.0) * vEdgeMask;
          fBulge = clamp(fData.b / 3.5, 0.0, 1.0) * vEdgeMask;
          fWarm = clamp(fData.a, 0.0, 1.0) * vEdgeMask;
          // High-res height gradient directly from tFoam for ultra-sharp toe-pad & shoe-tread contours
          vec2 dq = vec2(1.0 / 512.0, 1.0 / 160.0);
          vec4 dR = texture2D(tFoam, q + vec2(dq.x, 0.0)), dL = texture2D(tFoam, q - vec2(dq.x, 0.0));
          vec4 dU = texture2D(tFoam, q + vec2(0.0, dq.y)), dD = texture2D(tFoam, q - vec2(0.0, dq.y));
          float hR = -(dR.r + dR.g) + dR.b * 0.72, hL = -(dL.r + dL.g) + dL.b * 0.72;
          float hU = -(dU.r + dU.g) + dU.b * 0.72, hD = -(dD.r + dD.g) + dD.b * 0.72;
          fSlope = vec2((hU - hD) / (2.0 * dq.y * uSize.y * 1000.0), (hR - hL) / (2.0 * dq.x * uSize.x * 1000.0)) * vEdgeMask;
          fGrain = fv2(st * 420.0) * 0.55 + fv2(st * 1350.0) * 0.45;
          float micro = fv2(st * 85.0) - 0.5;
          // Cavity ambient occlusion inside deep toe/heel/tread imprints makes 3D depth unmistakable
          float cavAO = 1.0 - 0.62 * pow(fDep, 0.72) + 0.14 * fBulge;

          if (uMode < 0.5) {
            // Mode 0: Plush Memory Foam (warm ivory-oatmeal viscoelastic velour with deep sculpted cavity shading & warm 31C blush)
            vec3 foamBase = vec3(0.68, 0.64, 0.59) * (0.94 + 0.12 * fGrain + 0.04 * micro);
            vec3 warmTint = vec3(0.76, 0.49, 0.44);
            vec3 col = mix(foamBase, warmTint, fWarm * 0.34 * (0.35 + 0.65 * fDep));
            float border = smoothstep(0.02, 0.22, vEdgeMask) * (1.0 - smoothstep(0.22, 0.55, vEdgeMask));
            col *= (1.0 - 0.68 * pow(fDep, 0.68) + 0.16 * fBulge) * (1.0 - 0.18 * border);
            diffuseColor.rgb = col;
          } else if (uMode < 1.5) {
            // Mode 1: Fine Golden-Ivory Sand (granular relief + dark damp compacted wells + dry sunlit ridges)
            float sparkle = smoothstep(0.86, 0.99, fh2(floor(st * 900.0)));
            vec3 drySand = vec3(0.66, 0.56, 0.41) * (0.86 + 0.28 * fGrain + 0.08 * micro);
            vec3 dampSand = vec3(0.32, 0.25, 0.17) * (0.88 + 0.24 * fGrain);
            vec3 col = mix(drySand, dampSand, clamp(fDep * 0.78 + fWarm * 0.18, 0.0, 0.88));
            col += vec3(0.34, 0.31, 0.25) * sparkle * (1.0 - 0.6 * fDep);
            diffuseColor.rgb = col * cavAO;
          } else {
            // Mode 2: Frosty Thermal Ice (crystalline frosted pale glacier blue -> melts into dark mirror-glossy teal pool!)
            float frost = fv2(st * 190.0) * 0.6 + fv2(st * 680.0) * 0.4;
            vec3 frosted = vec3(0.64, 0.77, 0.88) * (0.90 + 0.20 * frost);
            vec3 melted = vec3(0.08, 0.22, 0.34) * (0.88 + 0.22 * fGrain);
            float melt = clamp(fDep * 1.05 + fWarm * 0.72, 0.0, 1.0);
            diffuseColor.rgb = mix(frosted, melted, smoothstep(0.06, 0.58, melt)) * mix(1.0, cavAO, 0.75);
          }
        }`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
        if (uMode < 0.5) {
          roughnessFactor = mix(0.88, 0.74, fDep * 0.6) + (fGrain - 0.5) * 0.10;
        } else if (uMode < 1.5) {
          roughnessFactor = mix(0.94, 0.72, fDep * 0.5) + (fGrain - 0.5) * 0.14;
        } else {
          float melt = clamp(fDep * 0.95 + fWarm * 0.65, 0.0, 1.0);
          roughnessFactor = mix(0.46 + (fGrain - 0.5) * 0.16, 0.05, smoothstep(0.06, 0.55, melt));
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        {
          // Combine exact GPU heightfield slope + micro-grain texture into view-space normal
          float gAmp = uMode < 0.5 ? 0.09 : uMode < 1.5 ? 0.28 : 0.16 * (1.0 - clamp(fDep + fWarm, 0.0, 1.0));
          vec2 st = vec2(vWPos.x, vWPos.z + uTravel);
          vec2 gSlp = vec2(fv2(st * 720.0 + 3.1) - 0.5, fv2(st * 720.0 + 17.7) - 0.5) * gAmp;
          vec3 wn = normalize(vec3(-(fSlope.x * 2.35 + gSlp.x), 1.0, -(fSlope.y * 2.35 + gSlp.y)));
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(wn, 0.0)).xyz), 0.92));
        }`)
      .replace('#include <lights_physical_fragment>', /* glsl */`#include <lights_physical_fragment>
        if (uMode > 1.5) {
          float melt = smoothstep(0.08, 0.55, clamp(fDep * 0.95 + fWarm * 0.65, 0.0, 1.0));
          material.clearcoat = mix(0.25, 1.0, melt);
          material.clearcoatRoughness = mix(0.32, 0.04, melt);
          material.sheenColor = vec3(0.42, 0.68, 0.86) * (1.0 - 0.8 * melt);
        } else if (uMode > 0.5) {
          material.sheenColor = vec3(0.18, 0.15, 0.10);
        } else {
          // Soft plush memory-foam velour grazing sheen, flattened slightly inside pressed cavities
          material.sheenColor = vec3(0.88, 0.84, 0.78) * (1.0 - 0.55 * fDep);
        }`);
  };
  padMat.customProgramCacheKey = () => 'foam-floor-v1';

  const pad = new Mesh(padGeo, padMat);
  pad.receiveShadow = true;
  group.add(pad);

  return {
    mesh: group,
    pad,
    foc: { value: 3 },
    glow: uGlow,
    dispose() {
      surroundGeo.dispose(); surroundMat.dispose();
      padGeo.dispose(); padMat.dispose();
    },
  };
}
