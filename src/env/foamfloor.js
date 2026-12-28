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
        uniform sampler2D tFoam, tStain;
        uniform float uBelt, uTravel, uPadMm, uMode, uGlow, uHasStain;
        uniform vec3 uSize;
        varying vec3 vWPos;
        varying vec2 vPadUv;
        varying float vEdgeMask;
        float fh2(vec2 p){ vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float fv2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(fh2(i), fh2(i + vec2(1., 0.)), f.x), mix(fh2(i + vec2(0., 1.)), fh2(i + 1.), f.x), f.y); }
        vec4 fData, fStain; float fDep, fBulge, fWarm, fGrain, fMelt, fRim, fSpark, fStainA; vec2 fSlope;`)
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
          float slopeMag = clamp(length(fSlope) * 1.4, 0.0, 1.0);
          // Deep sculpted cavity AO + subtle luminous raised-rim ridge
          float cavAO = 1.0 - 0.66 * pow(fDep, 0.66) + 0.18 * fBulge;
          fMelt = 0.0; fRim = 0.0; fSpark = 0.0;

          if (uMode < 0.5) {
            // Mode 0: Plush Memory Foam (warm ivory-oatmeal micro-velour, deep sculpted 5-toe cavities, warm body-heat peach blush & pillowy rim highlight)
            float velour = fv2(st * vec2(260.0, 920.0)) * 0.5 + fv2(st * vec2(780.0, 290.0)) * 0.5;
            vec3 foamBase = vec3(0.70, 0.66, 0.61) * (0.93 + 0.10 * fGrain + 0.055 * velour + 0.04 * micro);
            vec3 warmTint = vec3(0.86, 0.50, 0.43);
            vec3 col = mix(foamBase, warmTint, fWarm * 0.52 * (0.25 + 0.75 * pow(fDep, 0.55)));
            // Subtle crisp pillow rim highlight along displaced viscoelastic lips + stitched mat border
            float border = smoothstep(0.02, 0.20, vEdgeMask) * (1.0 - smoothstep(0.20, 0.52, vEdgeMask));
            float stitch = smoothstep(0.32, 0.36, vEdgeMask) * (1.0 - smoothstep(0.38, 0.42, vEdgeMask)) * (0.65 + 0.35 * sin((st.x + st.y) * 620.0));
            col *= (1.0 - 0.75 * pow(fDep, 0.62) + 0.28 * fBulge + 0.10 * slopeMag * (1.0 - fDep)) * (1.0 - 0.16 * border) * (1.0 - 0.14 * stitch);
            diffuseColor.rgb = col;
          } else if (uMode < 1.5) {
            // Mode 1: Fine Golden-Ivory Sand (granular relief + dark damp compacted toe wells + shimmering quartz crystals)
            fSpark = smoothstep(0.87, 0.995, fh2(floor(st * 1150.0))) * (1.0 - 0.55 * fDep);
            vec3 drySand = vec3(0.67, 0.56, 0.40) * (0.86 + 0.28 * fGrain + 0.08 * micro);
            vec3 dampSand = vec3(0.28, 0.21, 0.14) * (0.86 + 0.26 * fGrain);
            vec3 col = mix(drySand, dampSand, clamp(fDep * 0.82 + fWarm * 0.20, 0.0, 0.90));
            col += vec3(0.38, 0.34, 0.26) * fSpark * 0.65;
            diffuseColor.rgb = col * cavAO;
          } else {
            // Mode 2: Frosty Thermal Glacier Ice (crystalline frost -> organically feathered wet thaw rim -> deep dark refractive meltwater pool!)
            float frost = fv2(st * 170.0) * 0.55 + fv2(st * 580.0) * 0.45;
            float veins = smoothstep(0.54, 0.88, abs(fv2(st * 24.0 + vec2(fv2(st * 16.0) * 1.6)) - 0.5) * 2.0);
            fSpark = smoothstep(0.90, 0.996, fh2(floor(st * 980.0)));
            // Organic crystalline thaw edge: micro-frost roughness modulates melt threshold so edges look melted, NEVER a flat cutout decal!
            float rawMelt = clamp(fDep * 1.15 + fWarm * 0.88 + (frost - 0.5) * 0.18 * smoothstep(0.01, 0.20, fWarm + fDep), 0.0, 1.0);
            fMelt = smoothstep(0.08, 0.66, rawMelt);
            // Bright glossy crystalline thaw-rim & micro-beveled meniscus ringing the warm footprint
            fRim = smoothstep(0.03, 0.22, rawMelt) * (1.0 - smoothstep(0.28, 0.68, rawMelt));
            vec3 frosted = mix(vec3(0.73, 0.83, 0.92), vec3(0.48, 0.68, 0.84), veins * 0.42) * (0.92 + 0.16 * frost);
            // Deep refractive glacier-teal meltwater (darker in deep toe/heel center, translucent ice-cyan at thin edges)
            vec3 meltedEdge = vec3(0.07, 0.22, 0.34);
            vec3 meltedCore = vec3(0.010, 0.052, 0.105);
            vec3 melted = mix(meltedEdge, meltedCore, smoothstep(0.25, 0.95, rawMelt) * (0.55 + 0.45 * clamp(fDep * 2.2, 0.0, 1.0)));
            vec3 col = mix(frosted, melted, fMelt);
            // Delicate icy bright frost ridge right outside the wet melt line
            col = mix(col, vec3(0.86, 0.94, 0.99), fRim * 0.32 * frost);
            diffuseColor.rgb = col * mix(1.0, 0.72 + 0.28 * cavAO, fMelt);
          }
          // Glossy wet liquid footprint & overflow stain transferred from soiled unshod feet
          fStain = vec4(0.0); fStainA = 0.0;
          if (uHasStain > 0.5 && q.y > 0.002 && q.y < 0.998) {
            fStain = texture2D(tStain, q);
            fStainA = clamp(fStain.a * vEdgeMask, 0.0, 1.0);
            if (fStainA > 0.01) {
              float dampBase = uMode < 1.5 ? (1.0 - 0.38 * smoothstep(0.02, 0.60, fStainA)) : 1.0;
              float tintMix = smoothstep(0.04, 0.85, fStainA) * (0.45 + 0.48 * smoothstep(0.08, 0.70, fStainA));
              vec3 wetCol = mix(diffuseColor.rgb * dampBase, fStain.rgb * (0.86 + 0.14 * fGrain), tintMix);
              diffuseColor.rgb = mix(diffuseColor.rgb, wetCol, smoothstep(0.01, 0.22, fStainA));
            }
          }
        }`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
        if (uMode < 0.5) {
          roughnessFactor = mix(0.88, 0.70, fDep * 0.65) + (fGrain - 0.5) * 0.10;
        } else if (uMode < 1.5) {
          roughnessFactor = mix(0.94, 0.68, fDep * 0.55) + (fGrain - 0.5) * 0.14;
        } else {
          roughnessFactor = mix(0.44 + (fGrain - 0.5) * 0.16, 0.028, fMelt);
        }
        if (fStainA > 0.01) roughnessFactor = mix(roughnessFactor, 0.055, smoothstep(0.04, 0.55, fStainA));`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        {
          // Combine exact GPU heightfield slope + micro-grain texture into view-space normal (smooth mirror inside melted ice!)
          float gAmp = uMode < 0.5 ? 0.11 : uMode < 1.5 ? 0.30 : 0.18 * (1.0 - fMelt * 0.92);
          vec2 st = vec2(vWPos.x, vWPos.z + uTravel);
          vec2 gSlp = vec2(fv2(st * 720.0 + 3.1) - 0.5, fv2(st * 720.0 + 17.7) - 0.5) * gAmp;
          float slpGain = uMode > 1.5 ? mix(2.4, 3.2, fRim) : 2.55;
          vec3 wn = normalize(vec3(-(fSlope.x * slpGain + gSlp.x), 1.0, -(fSlope.y * slpGain + gSlp.y)));
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(wn, 0.0)).xyz), 0.92));
        }`)
      .replace('#include <lights_physical_fragment>', /* glsl */`#include <lights_physical_fragment>
        if (uMode > 1.5) {
          // Keep meltwater glossy yet optically deep (avoid washing out dark melted ice with flat ambient sky coat!)
          material.clearcoat = mix(0.18, 0.68, fMelt);
          material.clearcoatRoughness = mix(0.36, 0.04, fMelt);
          material.sheenColor = vec3(0.52, 0.76, 0.94) * (1.0 - 0.92 * fMelt);
        } else if (uMode > 0.5) {
          material.sheenColor = vec3(0.18, 0.15, 0.10);
        } else {
          // Soft plush memory-foam velour grazing sheen, subtly warmer near raised rims & flattened inside pressed cavities
          material.sheenColor = mix(vec3(0.90, 0.86, 0.80), vec3(0.95, 0.84, 0.78), fWarm * 0.4) * (1.0 - 0.52 * fDep + 0.15 * fBulge);
        }`)
      .replace('#include <opaque_fragment>', /* glsl */`{
        vec3 Vv = normalize(vViewPosition);
        vec3 Nv = normalize(normal);
        vec3 wv = inverseTransformDirection(Vv, viewMatrix);
        vec3 wn = inverseTransformDirection(Nv, viewMatrix);
        vec3 wr = reflect(-wv, wn);
        float ndv = max(dot(Nv, Vv), 0.0);
        float fres = pow(1.0 - ndv, 3.8);
        if (uMode > 1.5) {
          // Attenuate uniform studio sky dome inside deep melted water, then overlay razor-sharp directional key & meniscus highlights!
          outgoingLight *= mix(1.0, 0.42, fMelt * (1.0 - 0.5 * fres));
          vec3 keyL = normalize(vec3(0.28, 0.92, 0.26));
          vec3 winL = normalize(vec3(0.34, 0.28, 0.90));
          float slopeSpec = smoothstep(0.02, 0.35, length(fSlope));
          float poolSpec = pow(max(dot(wr, keyL), 0.0), 180.0) * 3.8 + pow(max(dot(wr, winL), 0.0), 90.0) * 1.8;
          float rimMeniscus = fRim * (0.12 + 1.8 * pow(max(dot(wr, keyL), 0.0), 48.0) + 0.65 * slopeSpec);
          float frostSparkle = fSpark * (1.0 - fMelt) * (0.24 + 2.2 * pow(max(dot(wr, keyL), 0.0), 22.0));
          outgoingLight += vec3(0.88, 0.96, 1.0) * (fMelt * (poolSpec + fres * 0.18) + rimMeniscus * 0.48 + frostSparkle * 0.42);
        } else if (uMode > 0.5) {
          // View-dependent shimmering quartz micro-glints on dry sunlit sand grains
          float glint = fSpark * pow(max(dot(wr, normalize(vec3(0.30, 0.91, 0.28))), 0.0), 32.0);
          outgoingLight += vec3(1.0, 0.95, 0.84) * glint * 1.35;
        }
        if (fStainA > 0.02) {
          vec3 keyL = normalize(vec3(0.28, 0.92, 0.26));
          float wetGlint = pow(max(dot(wr, keyL), 0.0), 150.0) * 2.8 + pow(max(dot(wr, normalize(vec3(0.34, 0.32, 0.88))), 0.0), 75.0) * 1.1;
          outgoingLight += vec3(1.0, 0.995, 0.985) * wetGlint * smoothstep(0.05, 0.55, fStainA) * (0.45 + 0.55 * fres);
        }
      }
      #include <opaque_fragment>`);
  };
  padMat.customProgramCacheKey = () => 'foam-floor-v2';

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
