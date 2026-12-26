import { MeshPhysicalMaterial, MeshStandardMaterial, MeshDepthMaterial, RGBADepthPacking, ShaderChunk, Color, Vector2, Vector4, DoubleSide } from 'three';

/** uniforms shared by everything that lives in one shoe's rest space */
export const footUniforms = () => ({ uCut: { value: 0 }, uBeta: { value: 0 }, uHinge: { value: new Vector2() }, uLobe: { value: [new Vector4(), new Vector4(), new Vector4()] }, uLobeA: { value: [0, 0, 0] }, uCrease: { value: 0 } });

const VERT_PARS = /* glsl */`
attribute float aS; uniform float uBeta; uniform vec2 uHinge; uniform vec4 uLobe[3]; uniform float uLobeA[3]; uniform float uCrease; uniform float uShoe;
vec2 rot2(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(c*v.x - s*v.y, s*v.x + c*v.y); }
void creaseH(vec3 p, out float h, out float dz){ h = 0.; dz = 0.; for (int i = 0; i < 3; i++){ float c = uHinge.y + .013 - .0085*float(i) + p.x*(i==1?-.10:.08), w = .0019; float e = (p.z - c)/w; float g = exp(-e*e)*(i==1?1.:.7); h -= g; dz += g*2.*e/w; } }
vec3 toBend(vec3 p, vec3 n){
  if (uShoe != 0.) {
    vec3 d = normalize(vec3(p.x, p.y - uHinge.x - .012, 0.) + 1e-5);
    for (int i = 0; i < 3; i++) { vec3 q = p - uLobe[i].xyz; p += d * uLobeA[i] * exp(-dot(q, q) / uLobe[i].w); }
    float h, dz; creaseH(p, h, dz); float m = uCrease * smoothstep(uHinge.x + .012, uHinge.x + .026, p.y); p += d * h * m;
  }
  p.yz = rot2(p.yz - uHinge, uBeta * aS) + uHinge; return p; }
vec3 toBendN(vec3 p, vec3 n){
  if (uShoe != 0.) { float h, dz; creaseH(p, h, dz); n = normalize(n - sign(uShoe) * vec3(0., 0., dz * uCrease * smoothstep(uHinge.x + .012, uHinge.x + .026, p.y))); }
  n.yz = rot2(n.yz, uBeta * aS); return n; }
`;
const NOISE = /* glsl */`
float h13(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y)*p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 bumpN(vec3 P, vec3 N, float h){ vec3 sx = dFdx(P), sy = dFdy(P), r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1); vec3 g = sign(det)*(dFdx(h)*r1 + dFdy(h)*r2); return normalize(abs(det)*N - g); }
`;

const cutaway = shoe => (shoe ? `if(uCut>.5 && vRest.x > -.004 && vRest.z < .057 + .20*vRest.y ${shoe < 0 ? '&& vSeat < .62' : ''}) discard;\n` : '');
/** opts: {shoe, vary, frag:{pars,color,normal,rough,end}, sss} */
function patch(mat, U, o = {}) {
  const shoe = { value: o.shoe || 0 };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uShoe: shoe }, o.uniforms || {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS + '\nvarying float vSeat; varying vec3 vRest; varying float vPress; varying vec3 vKnit;' + (o.dyn ? 'attribute vec3 aRest; attribute float aPress;' : '') + (o.knit ? 'attribute vec3 aKnit;' : ''))
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = toBendN(position, objectNormal);')
      .replace('#include <begin_vertex>', `vec3 transformed = toBend(position, normal); vSeat = normal.y; vRest = ${o.dyn ? 'aRest' : 'position'}; vPress = ${o.dyn ? 'aPress' : '0.'}; vKnit = ${o.knit ? 'aKnit' : 'vec3(0.)'};`);
    if (o.key === 'strap') s.vertexShader = 'varying vec2 vBand;\n' + s.vertexShader.replace('vSeat = normal.y;', 'vBand = uv; vSeat = normal.y;');
    const f = o.frag || {};
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uCut; varying float vSeat; varying vec3 vRest; varying float vPress; varying vec3 vKnit;\n' + NOISE + (f.pars || ''))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + cutaway(o.shoe) + (f.color || ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (f.rough || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (f.normal || ''))
      .replace('#include <opaque_fragment>', (f.end || '') + `\n{ vec3 wn = inverseTransformDirection(normal, viewMatrix); outgoingLight *= mix(${o.dyn ? '.62' : '.16'}, 1., smoothstep(-.95, ${o.dyn ? '.35' : '.05'}, wn.y)); }   // the env map knows nothing about the dark floor below\n#include <opaque_fragment>`);
    if (o.sss) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
      // per-channel wrap = cheap pre-integrated scattering: red bleeds furthest past the terminator
      `vec3 sw = vec3(${o.sss.join(',')}); vec3 wr = saturate((dot(geometryNormal, directLight.direction) + sw) / ((1. + sw)*(1. + sw))); reflectedLight.directDiffuse += wr * directLight.color * diffuseBRDF * (1.0 - F);`));
  };
  mat.customProgramCacheKey = () => (o.key || 'plain') + (o.shoe || 0);
  return mat;
}
export function depthMaterial(U, shoe = 0) {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uShoe: { value: shoe } });
    const vary = 'varying vec3 vRest; varying float vSeat;\n';
    s.vertexShader = vary + s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', 'vRest = position; vSeat = normal.y; vec3 transformed = toBend(position, normal);');
    s.fragmentShader = vary + 'uniform float uCut;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n'+cutaway(shoe));
  };
  m.customProgramCacheKey = () => 'depth' + shoe;
  return m;
}

const SKIN = {
  color: /* glsl */`
  { vec3 r = vRest; float n = vn(r*55.)*.6 + vn(r*170.)*.4;
    float warm = smoothstep(.195,.235,r.z)*.75 + exp(-dot(r-vec3(0.,.02,-.004),r-vec3(0.,.02,-.004))/.0011)*.8 + exp(-pow((r.y-.082)/.02,2.))*smoothstep(.022,.040,abs(r.x+.008))*.55 + smoothstep(.40,.46,r.y)*.35 + exp(-pow((r.y-.004)/.010,2.))*.6;
    vec3 c = diffuseColor.rgb * mix(.86, 1.08, n);
    c = mix(c, c*vec3(1.0,.74,.70), clamp(warm*(.7+.6*n),0.,1.)*.80);
    float pr = clamp(vPress/.0030, 0., 1.);
    c = mix(c, c*vec3(1.0,.70,.66), smoothstep(.02,.5,pr)*.55); c = mix(c, c*vec3(1.08,1.06,1.0), smoothstep(.55,1.,pr)*.6);
    float vein = smoothstep(.56,.5,abs(vn(vec3(r.x*70.,r.y*26.,r.z*26.)+vn(r*60.)*1.4)-.5)+.5)*smoothstep(.05,.08,r.y)*(1.-smoothstep(.12,.17,r.y)); c = mix(c, c*vec3(.90,.97,1.02), vein*.30);
    diffuseColor.rgb = c; }`,
  rough: 'roughnessFactor *= mix(.88, 1.12, vn(vRest*420.));',
  normal: 'normal = bumpN(-vViewPosition, normal, vn(vRest*900.)*.00005 + vn(vRest*2200.)*.000018);',
};
const KNIT_PARS = /* glsl */`
uniform float uCuff; uniform float uDenier;
float ang(){ return atan(vKnit.y, vKnit.x) / 6.2831853; }
float fw(){ float a = ang(); return min(fwidth(a), fwidth(fract(a + .5))); }
float stitch(float u, float r, out float gap){ float x = fract(u) - .5; float leg = 1. - pow(abs(abs(x) - .25)*4., 2.); float y = r + abs(x)*1.1; float l = 1. - pow(abs(fract(y) - .5)*2., 2.); gap = clamp(leg*.65 + .35, 0., 1.)*clamp(l*.75 + .35, 0., 1.); return leg*.65 + l*leg*.5; }
`;
const THICK = {
  pars: KNIT_PARS,
  color: /* glsl */`
  float ku = ang()*150., kr = vKnit.z/.00165, kgap; float inCuff = 1. - smoothstep(uCuff - .0015, uCuff + .0015, vKnit.z);
  float kfade = 1. - smoothstep(.055, .14, max(fw()*150., fwidth(kr))); float kh = stitch(ku, kr, kgap);
  float rib = .5 + .5*cos(ang()*6.2831853*50.); float rfade = 1. - smoothstep(.3, .9, fw()*50.); rib = mix(.5, smoothstep(.12, .75, rib), rfade);
  float welt = exp(-pow((vKnit.z - uCuff)/.0012, 2.));
  float ao = mix(.93, mix(.66, 1., kgap), kfade); ao *= mix(1., mix(.63, 1.04, rib), max(inCuff,.48)); ao *= 1. - .22*welt; ao *= 1. - .16*smoothstep(0., .003, vPress);
  diffuseColor.rgb *= vec3(ao, ao*.995, ao*.985);`,
  normal: 'normal = bumpN(-vViewPosition, normal, kh*.00042*kfade + rib*max(inCuff,.38)*.00088 - welt*.0006 + vn(vRest*1500.)*.00006);',
};
const THIN = {
  pars: KNIT_PARS,
  color: /* glsl */`
  float ku = ang()*280., kr = vKnit.z/.00055, kgap; float kfade = 1. - smoothstep(.08, .22, max(fw()*280., fwidth(kr))); float kh = stitch(ku, kr, kgap);
  float inCuff = 1. - smoothstep(uCuff - .001, uCuff + .001, vKnit.z);`,
  normal: 'normal = bumpN(-vViewPosition, normal, kh*.00006*kfade);',
  end: /* glsl */`
  { // Beer-Lambert through the yarn layer: longer path at grazing angles -> whiter silhouette
    float nv = max(abs(dot(normal, normalize(vViewPosition))), .10); float reinforce = smoothstep(.205, .222, vRest.z)*.9 + inCuff*1.6 + smoothstep(.0,.0025,vPress)*-.18;
    float wrinkle = .075*cos(ang()*6.2831853*110.)*(1.-smoothstep(.21,.48,fw()*110.)); float tau = uDenier*(1. + reinforce + wrinkle)*mix(1., mix(.45, 1.45, kgap), kfade);
    diffuseColor.a = 1. - exp(-tau/pow(nv, .9)); }`,
};
const LEATHER = {
  pars: 'uniform float uGrain;',
  end: `{
    // Long softboxes reflected in the lacquer, in world space.
    vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
    float strip = exp(-pow(abs(dot(r,normalize(vec3(.12,1.,.18)))-.42)*13.,2.));
    float edge = exp(-pow(abs(r.z+.65)*21.,2.))*smoothstep(.0,.5,r.y);
    outgoingLight += (vec3(.74,.80,.95)*strip + vec3(1.,.76,.58)*edge)*(.32-.18*uGrain)
      * smoothstep(-.15,.32,r.y);
  }`,
  normal: 'normal = bumpN(-vViewPosition, normal, (vn(vRest*240.)*.00006 + vn(vRest*1300.)*.000022)*uGrain);\n',
  rough: 'roughnessFactor *= mix(.8, 1.25, vn(vRest*90.));',
};
const LINING = { end: 'if(uCut>.5) outgoingLight = mix(outgoingLight*.36, vec3(.46,.23,.093),smoothstep(.63,.95,vSeat));', color: 'diffuseColor.rgb *= mix(.86, 1.06, vn(vRest*vec3(900.,900.,300.)))*mix(.9,1.05,vn(vRest*60.));', normal: 'normal = bumpN(-vViewPosition, normal, vn(vRest*1100.)*.00005);' };
const SOLE = { color: 'diffuseColor.rgb *= mix(.85, 1.1, vn(vRest*vec3(300.,1500.,300.)));', normal: 'normal = bumpN(-vViewPosition, normal, vn(vRest*700.)*.00006 + sin(vRest.y*2400.)*.000016);' };

const P = (o) => new MeshPhysicalMaterial(o);
export const makeSkin = (U) => patch(P({ color: new Color().setRGB(0.74, 0.443, 0.36), roughness: 0.50, specularIntensity: 0.55, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new Color(0.9, 0.6, 0.5) }), U, { dyn: true, sss: [0.42, 0.16, 0.10], frag: SKIN, key: 'skin' });
export const makeThick = (U, cuff) => patch(P({ color: new Color().setRGB(0.74, 0.73, 0.71), roughness: 0.95, specularIntensity: 0.25, sheen: 0.7, sheenRoughness: 0.65, sheenColor: new Color(0.5, 0.5, 0.52) }), U, { dyn: true, knit: true, sss: [0.18, 0.17, 0.16], frag: THICK, key: 'thick', uniforms: { uCuff: { value: cuff }, uDenier: { value: 0 } } });
export const makeThin = (U, cuff) => patch(P({ color: new Color().setRGB(0.84, 0.84, 0.86), roughness: 0.42, specularIntensity: 0.5, sheen: 0.55, sheenRoughness: 0.35, sheenColor: new Color(0.65, 0.66, 0.72), transparent: true, depthWrite: true }), U, { dyn: true, knit: true, sss: [0.22, 0.18, 0.16], frag: THIN, key: 'thin', uniforms: { uCuff: { value: cuff }, uDenier: { value: 0.46 } } });

export function shoeMaterials(name, U) {
  const mj = name === 'maryjane';
  const leather = () => patch(P(mj ? { color: 0x14121b, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.15, specularIntensity: 0.7 } : { color: new Color().setRGB(0.070, 0.014, 0.012), roughness: 0.36, clearcoat: 0.65, clearcoatRoughness: 0.17 }), U, { shoe: 1, frag: LEATHER, key: 'leather' + name, uniforms: { uGrain: { value: mj ? 0.22 : 0.9 } } });
  const lining = patch(P({ color: mj ? new Color().setRGB(0.42, 0.31, 0.22) : new Color().setRGB(0.50, 0.35, 0.21), roughness: 0.72, side: DoubleSide }), U, { shoe: -1, frag: LINING, key: 'lining' });
  const sole = patch(P({ color: mj ? 0x111114 : new Color().setRGB(0.030, 0.014, 0.010), roughness: 0.52, clearcoat: 0.15, clearcoatRoughness: 0.4 }), U, { frag: SOLE, key: 'sole' });
  const L = leather();
  return { upper: L, trim: L, saddle: L, lining, sole, heel: sole, strap: patch(L.clone(), U, { frag: { ...LEATHER, pars: LEATHER.pars+' varying vec2 vBand;', color: `
      float edgeThread = 1.-smoothstep(.013,.03,abs(abs(vBand.x)*80.-.38));
      float thread = edgeThread*smoothstep(-.48,-.2,sin(vBand.y*1963.5));
      diffuseColor.rgb += vec3(.125,.076,.048)*thread;
    ` }, key: 'strap', uniforms: { uGrain: { value: 0.4 } } }) };
}
export const makeMetal = (U) => patch(new MeshStandardMaterial({ color: new Color().setRGB(0.86, 0.63, 0.30), metalness: 1, roughness: 0.2 }), U, { key: 'metal' });
