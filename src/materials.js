import { MeshPhysicalMaterial, MeshStandardMaterial, MeshDepthMaterial, RGBADepthPacking, ShaderChunk, Color, Vector2, Vector4, DoubleSide, TextureLoader, RepeatWrapping, SRGBColorSpace } from 'three';

/** uniforms shared by everything that lives in one shoe's rest space */
export const footUniforms = () => ({ uCut: { value: 0 }, uBeta: { value: 0 }, uHinge: { value: new Vector2() }, uLobe: { value: [new Vector4(), new Vector4(), new Vector4()] }, uLobeA: { value: [0, 0, 0] }, uCrease: { value: 0 } });

// ---------------------------------------------------------------- Poly Haven maps, CC0
const T = {};
export async function loadTextures() {
  const names = ['cotton_jersey_diff', 'cotton_jersey_rough', 'jersey_melange_diff', 'jersey_melange_nor_gl', 'crepe_satin_nor_gl', 'crepe_satin_rough', 'fabric_leather_01_diff', 'fabric_leather_01_nor_gl', 'fabric_leather_02_diff'];
  const load = new TextureLoader();
  await Promise.all(names.map(async (n) => {
    const t = await load.loadAsync(`/assets/tex/${n}.jpg`);
    t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8;
    if (n.endsWith('_diff')) t.colorSpace = SRGBColorSpace;
    T[n] = { value: t };
  }));
}

// ---------------------------------------------------------------- deformation shared by all layers of one shoe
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

const FRAG_PARS = /* glsl */`
uniform float uCut; varying float vSeat; varying vec3 vRest; varying vec3 vNr; varying float vPress; varying vec3 vKnit; varying vec2 vSeam;
float h13(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y)*p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 bumpN(vec3 P, vec3 N, float h){ vec3 sx = dFdx(P), sy = dFdy(P), r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1); vec3 g = sign(det)*(dFdx(h)*r1 + dFdy(h)*r2); return normalize(abs(det)*N - g); }
/* tangent-space normal with explicit uv derivatives, after three.js getTangentFrame */
vec3 mapN(vec3 P, vec3 N, vec2 dx, vec2 dy, vec2 m){
  vec3 q0 = dFdx(P), q1 = dFdy(P), a = cross(q1, N), b = cross(N, q0);
  vec3 t = a*dx.x + b*dy.x, u = a*dx.y + b*dy.y; float d = max(dot(t,t), dot(u,u)), s = d == 0. ? 0. : inversesqrt(d);
  return normalize(N + (t*m.x + u*m.y)*s); }
/* two planar projections of a map in shoe rest space: sides and top */
vec4 planar(sampler2D t, float size){ float w = smoothstep(.35,.75,abs(vNr.x)); return mix(texture2D(t, vRest.xz/size), texture2D(t, vRest.zy/size), w); }
vec3 planarN(sampler2D t, vec3 P, vec3 N, float size, float k){
  float w = smoothstep(.35,.75,abs(vNr.x)); vec2 a = vRest.xz/size, b = vRest.zy/size;
  vec2 ma = texture2D(t, a).xy*2.-1., mb = texture2D(t, b).xy*2.-1.;
  return normalize(mix(mapN(P, N, dFdx(a), dFdy(a), ma*k), mapN(P, N, dFdx(b), dFdy(b), mb*k), w)); }
`;

const cutaway = (shoe) => (shoe ? `if(uCut>.5 && vRest.x > -.004 && vRest.z < .057 + .20*vRest.y ${shoe < 0 ? '&& vSeat < .62' : ''}) discard;\n` : '');

/** opts: {shoe, dyn, knit, seam, band, frag:{pars,color,normal,rough,coat,end}, sss, uniforms, key} */
function patch(mat, U, o = {}) {
  const shoe = { value: o.shoe || 0 };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uShoe: shoe }, o.uniforms || {});
    const attr = (o.dyn ? 'attribute vec3 aRest; attribute float aPress;' : '') + (o.knit ? 'attribute vec3 aKnit;' : '') + (o.seam ? 'attribute vec2 aSeam;' : '');
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS + '\nvarying float vSeat; varying vec3 vRest; varying vec3 vNr; varying float vPress; varying vec3 vKnit; varying vec2 vSeam;' + attr)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = toBendN(position, objectNormal);')
      .replace('#include <begin_vertex>', `vec3 transformed = toBend(position, normal); vSeat = normal.y; vNr = normal; vRest = ${o.dyn ? 'aRest' : 'position'}; vPress = ${o.dyn ? 'aPress' : '0.'}; vKnit = ${o.knit ? 'aKnit' : 'vec3(0.)'}; vSeam = ${o.seam ? 'aSeam' : o.band ? 'uv' : 'vec2(0.)'};`);
    const f = o.frag || {};
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS + (f.pars || ''))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + cutaway(o.shoe) + (f.color || ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (f.rough || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (f.normal || ''))
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + (f.coat || ''))
      // the image-based light knows nothing about the dark floor below
      .replace('#include <opaque_fragment>', (f.end || '') + `\n{ vec3 wn = inverseTransformDirection(normal, viewMatrix); outgoingLight *= mix(${o.dyn ? '.66' : '.45'}, 1., smoothstep(-.95, ${o.dyn ? '.30' : '.0'}, wn.y)); }\n#include <opaque_fragment>`);
    if (o.wax) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replaceAll(/RE_Direct\( directLight,[^;]*;/g, (m) => m +
      ` { vec3 wd = reflect(-geometryViewDir, geometryNormal) - directLight.direction; reflectedLight.directSpecular += directLight.color*(${o.wax}*exp(-2.85*dot(wd, wd))*saturate(dot(geometryNormal, directLight.direction))); }`));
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
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uShoe: { value: shoe } });
    const vary = 'varying vec3 vRest; varying float vSeat;\n';
    s.vertexShader = vary + s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', 'vRest = position; vSeat = normal.y; vec3 transformed = toBend(position, normal);');
    s.fragmentShader = vary + 'uniform float uCut;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + cutaway(shoe));
  };
  m.customProgramCacheKey = () => 'depth' + shoe;
  return m;
}

// ---------------------------------------------------------------- skin
const SKIN = {
  color: /* glsl */`
  { vec3 r = vRest; float n = vn(r*55.)*.6 + vn(r*170.)*.4;
    float warm = smoothstep(.195,.235,r.z)*.75 + exp(-dot(r-vec3(0.,.02,-.004),r-vec3(0.,.02,-.004))/.0011)*.8 + exp(-pow((r.y-.082)/.02,2.))*smoothstep(.022,.040,abs(r.x+.008))*.55 + smoothstep(.40,.46,r.y)*.35 + exp(-pow((r.y-.004)/.010,2.))*.6;
    vec3 c = diffuseColor.rgb * mix(.88, 1.07, n);
    c = mix(c, c*vec3(1.0,.74,.70), clamp(warm*(.7+.6*n),0.,1.)*.62);
    float pr = clamp(vPress/.0030, 0., 1.);
    c = mix(c, c*vec3(1.0,.74,.70), smoothstep(.02,.5,pr)*.45); c = mix(c, c*vec3(1.08,1.06,1.0), smoothstep(.55,1.,pr)*.6);
    float vein = smoothstep(.56,.5,abs(vn(vec3(r.x*70.,r.y*26.,r.z*26.)+vn(r*60.)*1.4)-.5)+.5)*smoothstep(.05,.08,r.y)*(1.-smoothstep(.12,.17,r.y)); c = mix(c, c*vec3(.90,.97,1.02), vein*.22);
    diffuseColor.rgb = c; }`,
  rough: 'roughnessFactor *= mix(.88, 1.12, vn(vRest*420.));',
  normal: 'normal = bumpN(-vViewPosition, normal, vn(vRest*900.)*.00005 + vn(vRest*2200.)*.000018);',
};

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
  float kfade = course(2.4*max(kfw*150., fwidth(kr))); float kh = stitch(ku, kr, kgap);
  float welt = exp(-pow((vKnit.z - uCuff)/.0012, 2.));
  float yarn = dot(textureGrad(tDet, kuv, kx, ky).rgb, vec3(.333))/.24;       // melange: slub contrast only, colour stays white
  float ao = mix(.96, mix(.86, 1., kgap), kfade)*mix(1., clamp(yarn, .55, 1.35), .16); ao *= 1. - .22*welt; ao *= 1. - .14*smoothstep(0., .003, vPress);
  diffuseColor.rgb *= vec3(ao, ao*.993, ao*.98);`,
  rough: 'roughnessFactor = clamp(roughnessFactor*mix(.8, 1.15, textureGrad(tRgh, kuv, kx, ky).r), .5, 1.);',
  normal: /* glsl */`{ vec2 m = textureGrad(tNor, kuv, kx, ky).xy*2.-1.; normal = mapN(-vViewPosition, normal, kx, ky, m*.75);
  normal = bumpN(-vViewPosition, normal, kh*.00017*kfade - welt*.0006); }`,
};
const THIN = {
  pars: KNIT_PARS,
  color: /* glsl */`
  ${knitUv('5.', '.050')}
  float ku = ang()*150., kr = vKnit.z/.00125, kgap; float kfade = course(max(kfw*150., fwidth(kr))); float kh = stitch(ku, kr, kgap);
  float inCuff = 1. - smoothstep(uCuff - .001, uCuff + .001, vKnit.z);
  diffuseColor.rgb *= 1. + .42*(kgap - .62)*kfade + .07*cos(6.2831853*kr)*course(fwidth(kr));`,
  rough: 'roughnessFactor = clamp(roughnessFactor*mix(.75, 1.2, textureGrad(tRgh, kuv, kx, ky).r), .25, 1.);',
  normal: /* glsl */`{ vec2 m = textureGrad(tNor, kuv, kx, ky).xy*2.-1.; normal = mapN(-vViewPosition, normal, kx, ky, m*.9);
  normal = bumpN(-vViewPosition, normal, kh*.00007*kfade); }`,
  end: /* glsl */`
  { // Beer-Lambert through the yarn: longer path at grazing angles gives the whiter silhouette, stretched knit over the calf is sheerer than on the foot
    float nv = max(abs(dot(normal, normalize(vViewPosition))), .12);
    float body = mix(1.10, .24, smoothstep(.050, .19, vRest.y)) + smoothstep(.205, .222, vRest.z)*.7 + exp(-dot(vRest.yz-vec2(.012,.006),vRest.yz-vec2(.012,.006))/.0006)*.35 + inCuff*1.6;
    float tau = uDenier*(body - .18*smoothstep(.0,.0025,vPress))*mix(1., mix(.40, 1.45, kgap), kfade);
    diffuseColor.a = 1. - exp(-tau/pow(nv, .85));
    float glint = step(.90, h13(vec3(floor(ku*2.), floor(kr*2.), 3.)))*pow(1. - nv, 1.3)*kfade; outgoingLight += glint*vec3(.62,.62,.64); diffuseColor.a = max(diffuseColor.a, glint); }`,
};

// ---------------------------------------------------------------- leather, lining, sole
// Hide grain after Humanoit src/clothing/night/moto-leather.js (azakhary, MIT): one height field drives slope, dye and roughness together,
// so pores stay registered (cells 1.2 / 0.4 mm here, three times finer than theirs: this is a close-up); plus its broad, weak reflection from the waxed layer under the clear coat (`wax` in patch()).
const LEATHER = {
  pars: /* glsl */`uniform float uGrain; uniform float uDye; uniform float uStitch; uniform float uHole; uniform sampler2D tDet;
  float h12(vec2 p){ vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
  float resolved(vec2 p){ vec2 f = fwidth(p); return exp2(-2.*dot(f, f)); }
  vec3 hideGrain(vec2 p){ vec2 q = floor(p), f = fract(p), s = f*f*(3.-2.*f); float a = h12(q), b = h12(q+vec2(1,0)), c = h12(q+vec2(0,1)), d = h12(q+1.);
    return vec3(6.*f*(1.-f)*vec2(mix(b-a,d-c,s.y), mix(c-a,d-b,s.x)), mix(mix(a,b,s.x),mix(c,d,s.x),s.y)-.5); }
  vec4 hide(vec2 uv){ vec2 p = uv*vec2(288.,361.); vec3 cloud = hideGrain(p*.75 + 7.), macro = hideGrain(p*.19), skin = hideGrain(p*3. + macro.xy*.37)*resolved(p*3.), pore = hideGrain(p*8. + skin.xy*.19)*resolved(p*8.);
    return vec4(-(.34*skin.xy + .23*pore.xy + .11*macro.xy), .24*macro.z + .42*cloud.z + .36*skin.z + .22*pore.z, .092*(skin.z + macro.z) + .058*pore.z); }
  vec4 gHide; vec2 gA, gB; float gW;
  vec3 hideN(vec3 P, vec3 N, float k){ return normalize(mix(mapN(P, N, dFdx(gA), dFdy(gA), gHide.xy*k), mapN(P, N, dFdx(gB), dFdy(gB), gHide.xy*k), gW)); }`,
  color: /* glsl */`
  gW = smoothstep(.35,.75,abs(vNr.x)); gA = uStitch < 0. ? vSeam : vRest.xz; gB = uStitch < 0. ? vSeam : vRest.zy; gHide = mix(hide(gA), hide(gB), gW);
  { float m = dot(planar(tDet, .24).rgb, vec3(.4,.4,.2))/.17; diffuseColor.rgb *= mix(1., clamp(m*m, .3, 2.2), .35)*max(.25, 1. + uDye*gHide.z); }
  float thread = 0., groove = 0.; vec2 sm = uStitch < 0. ? vec2(vSeam.y, abs(vSeam.x)) : vSeam;
  if (uStitch != 0. && fwidth(sm.x) < .004) { float d = abs(sm.y - abs(uStitch)), f = fract(sm.x/.0023), w = max(fwidth(sm.y), .00010);
    thread = (1. - smoothstep(.00007, .00007 + w, d))*smoothstep(.0,.10,f)*(1. - smoothstep(.58,.70,f)); if (uStitch < 0.) thread *= .30*step(vSeam.y, uHole - .012); groove = 1. - smoothstep(.0002, .0007, d); }
  diffuseColor.rgb = mix(diffuseColor.rgb*(1. - .35*groove), vec3(.150,.120,.098), thread*.8);
  if (uStitch < 0.) { vec2 q = vec2(vSeam.x, mod(vSeam.y - uHole + .0045, .009) - .0045); if (vSeam.y > uHole - .005) diffuseColor.rgb *= smoothstep(.0008, .0012, length(q)); }`,
  rough: 'roughnessFactor = mix(clamp(roughnessFactor - gHide.w, .08, 1.), .8, thread);',
  normal: 'normal = hideN(-vViewPosition, normal, uGrain); normal = bumpN(-vViewPosition, normal, (thread*.00022 - groove*.00012));',
  coat: 'clearcoatNormal = hideN(-vViewPosition, clearcoatNormal, .45*uGrain); clearcoatNormal = bumpN(-vViewPosition, clearcoatNormal, (thread*.0002 - groove*.00012));',
};
const LINING = {
  pars: 'uniform sampler2D tNor; uniform sampler2D tDet;',
  color: 'diffuseColor.rgb *= clamp(dot(planar(tDet, .12).rgb, vec3(.333))/.13, .5, 1.6);',
  normal: 'normal = planarN(tNor, -vViewPosition, normal, .12, .6);',
  end: 'if(uCut>.5) outgoingLight = mix(outgoingLight*.36, vec3(.46,.23,.093),smoothstep(.63,.95,vSeat));',
};
const SOLE = { color: 'diffuseColor.rgb *= mix(.88, 1.08, vn(vRest*vec3(300.,1500.,300.)));', normal: 'normal = bumpN(-vViewPosition, normal, vn(vRest*700.)*.00004);' };

const P = (o) => new MeshPhysicalMaterial(o), rgb = (r, g, b) => new Color().setRGB(r, g, b);
export const makeSkin = (U, veiled) => patch(P({ color: veiled ? rgb(0.72, 0.430, 0.365) : rgb(0.70, 0.435, 0.355), roughness: 0.50, specularIntensity: 0.5, sheen: 0.25, sheenRoughness: 0.5, sheenColor: rgb(0.9, 0.6, 0.5) }), U, { dyn: true, sss: veiled ? [0.30, 0.17, 0.13] : [0.40, 0.16, 0.10], frag: SKIN, key: 'skin' });
export const makeThick = (U, cuff) => patch(P({ color: rgb(0.80, 0.79, 0.785), roughness: 0.95, specularIntensity: 0.25, sheen: 0.6, sheenRoughness: 0.65, sheenColor: rgb(0.45, 0.45, 0.48) }), U, { dyn: true, knit: true, sss: [0.20, 0.18, 0.17], frag: THICK, key: 'thick', uniforms: { uCuff: { value: cuff }, uDenier: { value: 0 }, tNor: T.jersey_melange_nor_gl, tDet: T.jersey_melange_diff, tRgh: T.cotton_jersey_rough } });
export const makeThin = (U, cuff) => patch(P({ color: rgb(0.64, 0.575, 0.585), roughness: 0.46, specularIntensity: 0.45, sheen: 0.45, sheenRoughness: 0.38, sheenColor: rgb(0.62, 0.62, 0.68), transparent: true, depthWrite: true }), U, { dyn: true, knit: true, sss: [0.24, 0.19, 0.17], frag: THIN, key: 'thin', uniforms: { uCuff: { value: cuff }, uDenier: { value: 0.50 }, tNor: T.crepe_satin_nor_gl, tDet: T.cotton_jersey_diff, tRgh: T.crepe_satin_rough } });

export function shoeMaterials(name, U) {
  const mj = name === 'maryjane';
  const maps = { tDet: T.fabric_leather_02_diff };
  const leather = (o) => patch(P(mj ? { color: rgb(0.0088, 0.0060, 0.0155), roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.13, specularIntensity: 0.6 } : { color: rgb(0.066, 0.0145, 0.0125), roughness: 0.46, clearcoat: 0.6, clearcoatRoughness: 0.20 }), U,
    { shoe: 1, frag: LEATHER, wax: mj ? '.009' : '.012', ...o, uniforms: { ...maps, uGrain: { value: mj ? 0.30 : 0.26 }, uDye: { value: mj ? 2.0 : 0.9 }, uHole: o.hole || { value: 9 }, uStitch: { value: o.seam ? 0.0026 : o.band ? -0.0037 : 0 } } });
  const hole = { value: 0 }, plain = leather({ key: 'leather' + name }), upper = leather({ key: 'leatherSeam' + name, seam: true });
  const strap = leather({ key: 'strap', band: true, shoe: 0, hole }); strap.userData.hole = hole;
  const lining = patch(P({ color: mj ? rgb(0.62, 0.40, 0.21) : rgb(0.50, 0.35, 0.21), roughness: 0.72, side: DoubleSide }), U, { shoe: -1, frag: LINING, key: 'lining', uniforms: { tNor: T.fabric_leather_01_nor_gl, tDet: T.fabric_leather_01_diff } });
  const sole = patch(P({ color: mj ? rgb(0.034, 0.033, 0.037) : rgb(0.030, 0.014, 0.010), roughness: 0.6, specularIntensity: 0.45 }), U, { frag: SOLE, key: 'sole' });
  return { upper, trim: plain, saddle: plain, lining, sole, heel: sole, strap };
}
export const makeMetal = (U) => patch(new MeshStandardMaterial({ color: rgb(0.66, 0.45, 0.16), metalness: 1, roughness: 0.20 }), U, { key: 'metal' });
