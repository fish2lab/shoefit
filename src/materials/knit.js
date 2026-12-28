import { patch, P, rgb } from './patch.js';
import { T } from './textures.js';
import { wetted } from './wet.js';

// ---------------------------------------------------------------- knits: yarn coordinates come from the baked sock tube
const KNIT_PARS = /* glsl */`
uniform float uCuff; uniform float uDenier; uniform sampler2D tNor; uniform sampler2D tDet; uniform sampler2D tRgh;
uniform vec4 uMess, uMess2;
float gMessMask = 0.;
float ang(){ return atan(vKnit.y, vKnit.x) / 6.2831853; }
vec2 dA(float a){ float b = fract(a + .5); vec2 g = vec2(dFdx(a), dFdy(a)), h = vec2(dFdx(b), dFdy(b)); return dot(g,g) < dot(h,h) ? g : h; }   // no derivative spike at the seam
float course(float footprint){ return exp2(-4.1*footprint*footprint); }
float stitch(float u, float r, out float gap){ float x = fract(u) - .5; float leg = 1. - pow(abs(abs(x) - .25)*4., 2.); float y = r + abs(x)*1.1; float l = 1. - pow(abs(fract(y) - .5)*2., 2.); gap = clamp(leg*.65 + .35, 0., 1.)*clamp(l*.75 + .35, 0., 1.); return leg*.65 + l*leg*.5; }
`;
const knitUv = (n, h) => `vec2 kd = dA(ang()); vec2 kuv = vec2(ang()*${n}, vKnit.z/${h}), kx = vec2(kd.x*${n}, dFdx(vKnit.z)/${h}), ky = vec2(kd.y*${n}, dFdy(vKnit.z)/${h}); float kfw = abs(kd.x) + abs(kd.y);`;
const THICK = {
  pars: KNIT_PARS,
  color: /* glsl */`
  ${knitUv('2.', '.150')}
  float ku = ang()*150., kr = vKnit.z/.00165, kgap; float inCuff = 1. - smoothstep(uCuff - .0015, uCuff + .0015, vKnit.z);
  float kfade = course(1.38*max(kfw*150., fwidth(kr))); float kh = stitch(ku, kr, kgap);
  float welt = exp(-pow((vKnit.z - uCuff)/.0012, 2.));
  float yarn = dot(textureGrad(tDet, kuv, kx, ky).rgb, vec3(.333))/.24;       // melange: slub contrast only, colour stays white
  float rib = (.72+.28*inCuff)*cos(6.2831853*ku/3.)*course(kfw*50.);
  float ao = (.96+.058*rib)*mix(.96, mix(.72, 1., kgap), kfade)*mix(1., clamp(yarn, .55, 1.35), .16); ao *= 1. - .22*welt; ao *= 1. - .14*smoothstep(0., .003, vPress);
  diffuseColor.rgb *= vec3(ao, ao*.993, ao*.98);
  if (uMess.w > .001) {
    float nM = vn(vRest * vec3(46., 42., 46.) + vec3(1.4, 0.5, 2.7));
    float reach = uMess2.x;
    float lowFoot = 1. - smoothstep(reach * .50, reach + .020 * (nM - .3), vRest.y);
    float patchM = smoothstep(.16, .76, nM * .75 + (1. - smoothstep(0., .022, vRest.y)) * .55);
    gMessMask = clamp(lowFoot * patchM * uMess.w, 0., 1.);
    vec3 mCol = mix(diffuseColor.rgb * .56, uMess.rgb * 1.02, clamp(uMess2.y * (.48 + .52 * gMessMask), 0., .92));
    diffuseColor.rgb = mix(diffuseColor.rgb, mCol, gMessMask * (.45 + .50 * uMess2.y));
  }`,
  rough: 'roughnessFactor = clamp(roughnessFactor*mix(.8, 1.15, textureGrad(tRgh, kuv, kx, ky).r), .5, 1.); if (gMessMask > .01) roughnessFactor = mix(roughnessFactor, .09, gMessMask);',
  normal: /* glsl */`{ vec2 m = textureGrad(tNor, kuv, kx, ky).xy*2.-1.; normal = mapN(-vViewPosition, normal, kx, ky, m*.75);
  normal = bumpN(-vViewPosition, normal, kh*.00018*kfade + .00016*rib - welt*.0006); }`,
};
/** Stocking colorway presets (applied dynamically via per-leg uniforms on thin stockings) */
export const STOCKING_TINTS = {
  white: { name: '白丝', color: [0.745, 0.711, 0.674], nap: [0.103, 0.114, 0.139], denier: 0.50 },
  black: { name: '黑丝', color: [0.012, 0.011, 0.016], nap: [0.014, 0.015, 0.020], denier: 0.92 },
  nude:  { name: '肉丝', color: [0.620, 0.420, 0.340], nap: [0.082, 0.064, 0.052], denier: 0.38 },
  milk:  { name: '奶白', color: [0.830, 0.785, 0.705], nap: [0.112, 0.106, 0.094], denier: 0.70 },
};

// Opacity, gloss and rim light from the stretch at each vertex: idea and signs from 790395245/stocking-tension (MIT), numbers fitted to this look.
// Interactive analytical almond SDF tears & rolled rims inspired by FizzEat/stocking-tears-web (MIT).
const THIN = {
  pars: KNIT_PARS + `varying vec2 vStretch; uniform vec4 uRun[3]; uniform int uTearCount; uniform vec4 uTearData[8], uTearLad[8]; uniform vec3 uStockCol, uStockNap; uniform float uStockDenier;
  // x: 1 inside a ladder, y: the loops curled up along its edge
  vec2 ladder(float a, float v, float px){ vec2 o = vec2(0.); for (int i = 0; i < 3; i++) { vec4 r = uRun[i]; if (r.w <= 0.) continue; float q = (v - .5*(r.y + r.z))/(.5*(r.z - r.y)); if (abs(q) > 1.) continue;
    float d = abs(fract(a - r.x + .5) - .5)*232., w = r.w*sqrt(1. - q*q)*(.86 + .14*sin(v*900.)), s = max(.5, px); o = max(o, vec2(1. - smoothstep(w - s, w + s, d), exp(-pow((d - w - .3)/(.55 + .5*px), 2.))/(1. + px))); } return o; }
  // returns vec3(hole 0..1, rolledRim 0..1, tearLadder 0..1)
  vec3 evalTears(float a, float v, float px){
    vec3 res = vec3(0.);
    if (uTearCount <= 0) return res;
    float girth = mix(.225, .175, smoothstep(.05, .42, v));
    for (int i = 0; i < 8; i++) {
      if (i >= uTearCount) break;
      vec4 td = uTearData[i], tl = uTearLad[i];
      if (td.z <= 1e-5) continue;
      float dx = (fract(a - td.x + .5) - .5)*girth;
      float dy = v - td.y;
      float rx = td.z, ry = td.w;
      float vf = clamp(abs(dy)/max(ry, 1e-4), 0., 1.);
      float halfW = rx*pow(max(0., 1. - vf*vf), .70)*(.93 + .07*sin(v*640. + float(i)*3.7));
      float sdf = abs(dy) < ry ? (abs(dx) - halfW) : length(vec2(max(abs(dx) - .0004, 0.), abs(dy) - ry));
      float fw = max(.00035, px*.0008);
      float hole = 1. - smoothstep(-fw, fw, sdf);
      // occasional taut bridging threads stretched across the open rip
      float bridge = smoothstep(.78, .96, abs(sin((v*1450. + float(i)*2.1))))*smoothstep(.002, .016, rx)*exp(-abs(dy)/max(ry*.55, .003));
      hole *= 1. - .68*bridge*(1. - smoothstep(.006, .022, rx));
      float rim = exp(-pow((sdf - .0013)/.0016, 2.))*smoothstep(-.0005, .0003, sdf);
      // vertical needle-tapered ladder extending above and below the almond tear
      float lad = 0.;
      if (v > tl.x && v < tl.y && sdf > -.0002) {
        float span = v < td.y ? clamp((td.y - v)/max(td.y - tl.x, 1e-4), 0., 1.) : clamp((v - td.y)/max(tl.y - td.y, 1e-4), 0., 1.);
        float lw = tl.z*pow(max(0., 1. - span), .65)*(.88 + .12*sin(v*850.));
        lad = (1. - smoothstep(lw - fw, lw + fw, abs(dx)))*smoothstep(.0, .002, sdf + .001);
        rim = max(rim, exp(-pow((abs(dx) - lw - .0006)/.0009, 2.))*.55*(1. - span));
      }
      res.x = max(res.x, hole);
      res.y = max(res.y, rim);
      res.z = max(res.z, lad);
    }
    return res;
  }`,
  color: /* glsl */`
  ${knitUv('5.', '.050')}
  diffuseColor.rgb = uStockCol;
  float ku = ang()*232., kr = vKnit.z/.00079, kgap;
  float kfade = course(max(kfw*232., fwidth(kr))); float kh = stitch(ku, kr, kgap);
  float inCuff = 1. - smoothstep(uCuff - .001, uCuff + .001, vKnit.z);
  // Reinforcement follows the diagonal toe line. Smooth out the polar
  // UV singularity on the very tip, where the wale spacing collapses.
  float distal = vRest.z + max(0.,vRest.x+.021)*.37;
  float toe = smoothstep(.183,.188,distal);
  float seam = (1.-smoothstep(.0003,.0011,abs(distal-.186)));
  float heel = 1.-smoothstep(.022,.041,length(vRest.yz-vec2(.012,.007)));
  kfade *= 1.-smoothstep(.194,.220,distal);
  float give = vStretch.x > .01 ? clamp(vStretch.x, .6, 2.) : 1., wide = max(vStretch.y, .5);      // area against as worn; stitch size against its neighbours
  float open = max(0., give - 1.); vec2 run = ladder(ang(), vKnit.z, kfw*232.);
  vec3 tear = evalTears(ang(), vKnit.z, kfw*232.);
  run.x = max(run.x, tear.z); run.y = max(run.y, tear.y);
  float rung = mix(.30, smoothstep(.55, .95, abs(cos(3.14159265*kr))), course(fwidth(kr)));
  diffuseColor.rgb *= (1. + .45*(kgap - .62)*kfade + .055*cos(6.2831853*kr)*kfade)*(1. - .14*tear.y);
  if (uMess.w > .001) {
    float nM = vn(vRest * vec3(50., 46., 50.) + vec3(1.8, 0.4, 2.3));
    float reach = uMess2.x;
    float lowFoot = 1. - smoothstep(reach * .50, reach + .018 * (nM - .3), vRest.y);
    float patchM = smoothstep(.15, .74, nM * .72 + (1. - smoothstep(0., .022, vRest.y)) * .58);
    gMessMask = clamp(lowFoot * patchM * uMess.w, 0., 1.);
    // Wet cling translucency + creamy/cherry/honey/ink tint on thin stocking
    vec3 mCol = mix(diffuseColor.rgb * .76, uMess.rgb * 1.04, clamp(uMess2.y * (.52 + .48 * gMessMask), 0., .94));
    diffuseColor.rgb = mix(diffuseColor.rgb, mCol, gMessMask * (.45 + .52 * uMess2.y));
  }`,
  rough: 'roughnessFactor = clamp(roughnessFactor*mix(.75, 1.2, textureGrad(tRgh, kuv, kx, ky).r) - .30*open, .25, 1.); if (gMessMask > .01) roughnessFactor = mix(roughnessFactor, .07, gMessMask);',
  phys: 'material.sheenColor *= mix(vec3(.08, .08, .10), vec3(1.), smoothstep(.04, .55, dot(uStockCol, vec3(.3333)))); if (gMessMask > .01) material.specularColorBlended *= 1. + .95*gMessMask;',
  normal: /* glsl */`{ vec2 m = textureGrad(tNor, kuv, kx, ky).xy*2.-1.; normal = mapN(-vViewPosition, normal, kx, ky, m*.52);
  normal = bumpN(-vViewPosition, normal, kh*.000039*kfade*(1.-run.x) + seam*.00016 + run.y*.00014 + tear.y*.00024); }`,
  end: /* glsl */`
  { // Beer-Lambert through the yarn: longer path at grazing angles gives the whiter silhouette, stretched knit over the calf is sheerer than on the foot
    float nv = max(abs(dot(nonPerturbedNormal, normalize(vViewPosition))), .13);
    // A soft silvery grazing lobe, strongest along the stretched ankle.
    float nap = pow(1.-nv,2.)*(1.-.68*toe)*(1.+1.4*open)*(1.-.8*run.x)*(1.-tear.x);
    outgoingLight += uStockNap*nap/*nap*/;
    float den = uStockDenier > .01 ? uStockDenier : uDenier;
    float body = mix(.81,.42,smoothstep(.050,.17,vRest.y)) + 1.94*toe + .63*heel + inCuff*1.6 + seam*.84;
    float tau = den*(body - .14*smoothstep(.0,.0025,vPress))*mix(1., mix(.57-.5*open,1.36+.4*open,kgap),kfade)/(pow(give,1.35)*pow(wide,.8));
    tau = mix(tau, den*.95*rung, run.x) + den*.75*run.y + den*1.35*tear.y;
    tau *= (1. - tear.x);
    /*tau*/ diffuseColor.a = (1.-exp(-tau/pow(nv,.78)))*(1. - smoothstep(.82, .98, tear.x));
    float fiber = smoothstep(.72,.99,h13(vec3(floor(ku),floor(kr),3.)));
    float tintLum = mix(.14, 1., smoothstep(.04, .55, dot(uStockCol, vec3(.3333))));
    outgoingLight += vec3(.44,.45,.49)*tintLum*smoothstep(.03,.34,dot(outgoingLight,vec3(.3333)))*fiber*pow(1.-nv,1.5)*kfade*mix(1., .5*pow(clamp(kh/1.15,0.,1.),4.), 1.-smoothstep(.04,.22,max(kfw*232.,fwidth(kr))))*(1.-tear.x); /*alpha*/ }`,
};

/** soak: uniforms of fx/soak.js if this sock can get wet */
export const makeThick = (U, cuff, soak) => patch(P({ color: rgb(0.80, 0.79, 0.785), roughness: 0.95, specularIntensity: 0.25, sheen: 0.6, sheenRoughness: 0.65, sheenColor: rgb(0.45, 0.45, 0.48) }), U, wetted({ dyn: true, knit: true, sss: [0.20, 0.18, 0.17], frag: THICK, key: 'thick', uniforms: { uCuff: { value: cuff }, uDenier: { value: 0 }, tNor: T.jersey_melange_nor_gl, tDet: T.jersey_melange_diff, tRgh: T.cotton_jersey_rough } }, soak, 'thick'));
export const makeThin = (U, cuff, soak) => patch(P({ color: rgb(.745, .711, .674), roughness: .54, specularIntensity: 0.45, sheen: 0.45, sheenRoughness: 0.38, sheenColor: rgb(0.62, 0.62, 0.68), transparent: true, depthWrite: true }), U, wetted({ dyn: true, knit: true, sss: [0.24, 0.19, 0.17], vert: { pars: 'attribute vec2 aStretch; varying vec2 vStretch;', main: 'vStretch = aStretch;' }, frag: THIN, key: 'thin', uniforms: { uCuff: { value: cuff }, uDenier: { value: 0.50 }, tNor: T.crepe_satin_nor_gl, tDet: T.cotton_jersey_diff, tRgh: T.crepe_satin_rough } }, soak, 'thin'));
