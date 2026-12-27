import { patch, P, rgb } from './patch.js';
import { T } from './textures.js';
import { wetted } from './wet.js';

// ---------------------------------------------------------------- knits: yarn coordinates come from the baked sock tube
const KNIT_PARS = /* glsl */`
uniform float uCuff; uniform float uDenier; uniform sampler2D tNor; uniform sampler2D tDet; uniform sampler2D tRgh;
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
  diffuseColor.rgb *= vec3(ao, ao*.993, ao*.98);`,
  rough: 'roughnessFactor = clamp(roughnessFactor*mix(.8, 1.15, textureGrad(tRgh, kuv, kx, ky).r), .5, 1.);',
  normal: /* glsl */`{ vec2 m = textureGrad(tNor, kuv, kx, ky).xy*2.-1.; normal = mapN(-vViewPosition, normal, kx, ky, m*.75);
  normal = bumpN(-vViewPosition, normal, kh*.00018*kfade + .00016*rib - welt*.0006); }`,
};
// Opacity, gloss and rim light from the stretch at each vertex: idea and signs from 790395245/stocking-tension (MIT), numbers fitted to this look.
const THIN = {
  pars: KNIT_PARS + `varying vec2 vStretch; uniform vec4 uRun[3];
  // x: 1 inside a ladder, y: the loops curled up along its edge
  vec2 ladder(float a, float v, float px){ vec2 o = vec2(0.); for (int i = 0; i < 3; i++) { vec4 r = uRun[i]; if (r.w <= 0.) continue; float q = (v - .5*(r.y + r.z))/(.5*(r.z - r.y)); if (abs(q) > 1.) continue;
    float d = abs(fract(a - r.x + .5) - .5)*232., w = r.w*sqrt(1. - q*q)*(.86 + .14*sin(v*900.)), s = max(.5, px); o = max(o, vec2(1. - smoothstep(w - s, w + s, d), exp(-pow((d - w - .3)/(.55 + .5*px), 2.))/(1. + px))); } return o; }`,
  color: /* glsl */`
  ${knitUv('5.', '.050')}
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
  float rung = mix(.30, smoothstep(.55, .95, abs(cos(3.14159265*kr))), course(fwidth(kr)));
  diffuseColor.rgb *= 1. + .45*(kgap - .62)*kfade + .055*cos(6.2831853*kr)*kfade;`,
  rough: 'roughnessFactor = clamp(roughnessFactor*mix(.75, 1.2, textureGrad(tRgh, kuv, kx, ky).r) - .30*open, .25, 1.);',
  normal: /* glsl */`{ vec2 m = textureGrad(tNor, kuv, kx, ky).xy*2.-1.; normal = mapN(-vViewPosition, normal, kx, ky, m*.52);
  normal = bumpN(-vViewPosition, normal, kh*.000039*kfade*(1.-run.x) + seam*.00016 + run.y*.00012); }`,
  end: /* glsl */`
  { // Beer-Lambert through the yarn: longer path at grazing angles gives the whiter silhouette, stretched knit over the calf is sheerer than on the foot
    float nv = max(abs(dot(nonPerturbedNormal, normalize(vViewPosition))), .13);
    // A soft silvery grazing lobe, strongest along the stretched ankle.
    float nap = pow(1.-nv,2.)*(1.-.68*toe)*(1.+1.4*open)*(1.-.8*run.x);
    outgoingLight += vec3(.103,.114,.139)*nap/*nap*/;
    float body = mix(.81,.42,smoothstep(.050,.17,vRest.y)) + 1.94*toe + .63*heel + inCuff*1.6 + seam*.84;
    float tau = uDenier*(body - .14*smoothstep(.0,.0025,vPress))*mix(1., mix(.57-.5*open,1.36+.4*open,kgap),kfade)/(pow(give,1.35)*pow(wide,.8));
    tau = mix(tau, uDenier*.95*rung, run.x) + uDenier*.75*run.y;
    /*tau*/ diffuseColor.a = 1.-exp(-tau/pow(nv,.78));
    float fiber = smoothstep(.72,.99,h13(vec3(floor(ku),floor(kr),3.)));
    outgoingLight += vec3(.44,.45,.49)*smoothstep(.03,.34,dot(outgoingLight,vec3(.3333)))*fiber*pow(1.-nv,1.5)*kfade*mix(1., .5*pow(clamp(kh/1.15,0.,1.),4.), 1.-smoothstep(.04,.22,max(kfw*232.,fwidth(kr)))); /*alpha*/ }`,
};

/** soak: uniforms of fx/soak.js if this sock can get wet */
export const makeThick = (U, cuff, soak) => patch(P({ color: rgb(0.80, 0.79, 0.785), roughness: 0.95, specularIntensity: 0.25, sheen: 0.6, sheenRoughness: 0.65, sheenColor: rgb(0.45, 0.45, 0.48) }), U, wetted({ dyn: true, knit: true, sss: [0.20, 0.18, 0.17], frag: THICK, key: 'thick', uniforms: { uCuff: { value: cuff }, uDenier: { value: 0 }, tNor: T.jersey_melange_nor_gl, tDet: T.jersey_melange_diff, tRgh: T.cotton_jersey_rough } }, soak, 'thick'));
export const makeThin = (U, cuff, soak) => patch(P({ color: rgb(.745, .711, .674), roughness: .54, specularIntensity: 0.45, sheen: 0.45, sheenRoughness: 0.38, sheenColor: rgb(0.62, 0.62, 0.68), transparent: true, depthWrite: true }), U, wetted({ dyn: true, knit: true, sss: [0.24, 0.19, 0.17], vert: { pars: 'attribute vec2 aStretch; varying vec2 vStretch;', main: 'vStretch = aStretch;' }, frag: THIN, key: 'thin', uniforms: { uCuff: { value: cuff }, uDenier: { value: 0.50 }, tNor: T.crepe_satin_nor_gl, tDet: T.cotton_jersey_diff, tRgh: T.crepe_satin_rough } }, soak, 'thin'));
