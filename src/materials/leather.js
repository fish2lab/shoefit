import { MeshStandardMaterial, DoubleSide } from 'three';
import { patch, P, rgb, treadGLSL } from './patch.js';
import { T } from './textures.js';

// ---------------------------------------------------------------- leather, lining, sole
// Hide grain after Humanoit src/clothing/night/moto-leather.js (azakhary, MIT): one height field drives slope, dye and roughness together,
// so pores stay registered (cells 1.2 / 0.4 mm here, three times finer than theirs: this is a close-up); plus its broad, weak reflection from the waxed layer under the clear coat (`wax` in patch()).
const LEATHER = {
  pars: /* glsl */`uniform float uGrain; uniform float uPolish; uniform float uDye; uniform float uStitch; uniform float uHole; uniform sampler2D tDet;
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
  // More buffing over the crown and counter, a softer finish at the flex line.
  float polish = uPolish + .45*smoothstep(.155,.207,vRest.z) + .26*(1.-smoothstep(.01,.055,vRest.z));
  float thread = 0., groove = 0.; vec2 sm = uStitch < 0. ? vec2(vSeam.y, abs(vSeam.x)) : vSeam;
  if (uStitch != 0. && fwidth(sm.x) < .004) { float d = abs(sm.y - abs(uStitch)), f = fract(sm.x/.0023), w = max(fwidth(sm.y), .00010);
    thread = (1. - smoothstep(.00007, .00007 + w, d))*smoothstep(.0,.10,f)*(1. - smoothstep(.58,.70,f)); if (uStitch < 0.) thread *= .78*step(vSeam.y, uHole - .012); groove = 1. - smoothstep(.0002, .0007, d); }
  diffuseColor.rgb = mix(diffuseColor.rgb*(1. - .35*groove), vec3(.135,.090,.062), thread*.9);
  if (uStitch < 0.) { vec2 q = vec2(vSeam.x, mod(vSeam.y - uHole + .0045, .009) - .0045); if (vSeam.y > uHole - .005) diffuseColor.rgb *= smoothstep(.0008, .0012, length(q)); }`,
  rough: 'roughnessFactor = mix(clamp(roughnessFactor - gHide.w - .075*polish, .08, 1.), .8, thread);',
  normal: 'normal = hideN(-vViewPosition, normal, uGrain); normal = bumpN(-vViewPosition, normal, (thread*.00022 - groove*.00012));',
  coat: 'clearcoatNormal = hideN(-vViewPosition, clearcoatNormal, (.39-.30*polish)*uGrain); clearcoatNormal = bumpN(-vViewPosition, clearcoatNormal, (thread*.0002 - groove*.00012));',
  phys: 'material.clearcoatRoughness = mix(clamp(material.clearcoatRoughness + .65*gHide.w - .083*polish,.065,.42),.55,thread);',
};
/** Sessile drops on the finish: spherical caps on three jittered grids, denser toward the sole and the toe, where spray lands. Replaces the coat's normal and roughness inside each drop. */
const BEADS = {
  pars: /* glsl */`
  uniform float uWet; vec3 gBead;
  vec3 beads(vec2 p, vec2 fw, float cell, float cover){ vec2 q = p/cell, i = floor(q), f = q - i; float a = h12(i + 3.1), b = h12(i + 17.3), c = h12(i + 41.7), r = mix(.13, .42, c*c); vec2 d = (f - .5 - (vec2(a, b) - .5)*(1. - 2.*r))/r; d.y *= mix(.8, 1.15, b); float t = atan(d.y, d.x), e = length(d)*(1. + .07*sin(2.*t + a*6.) + .035*sin(3.*t + b*6.));
    float seen = 1. - smoothstep(.10, .34, max(fw.x, fw.y)/(cell*r)); return h12(i + 7.7) > cover || e > 1. ? vec3(0.) : vec3(d*mix(.30, .85, e*e), 1. - smoothstep(.90, 1., e))*seen; }`,
  color: /* glsl */`
  { vec2 p = gW > .5 ? gB : gA, fw = gW > .5 ? fwidth(gB) : fwidth(gA); float lie = uWet*(.35 + .65*max(smoothstep(.075, .02, vRest.y), smoothstep(.13, .22, vRest.z)));
    gBead = beads(p, fw, .0105, lie*.55); if (gBead.z == 0.) gBead = beads(p + .37, fw, .0052, lie*.75); if (gBead.z == 0.) gBead = beads(p + .71, fw, .0026, lie*.85);
    float rim = dot(gBead.xy, gBead.xy); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*(1. - .55*smoothstep(.25, .7, rim)) + vec3(.020, .022, .026)*max(0., -gBead.y)*(1. - smoothstep(.4, .7, rim)), gBead.z); }`,
  rough: 'roughnessFactor = mix(roughnessFactor, .16, gBead.z);',
  coat: '{ vec3 q = mix(mapN(-vViewPosition, nonPerturbedNormal, dFdx(gA), dFdy(gA), gBead.xy), mapN(-vViewPosition, nonPerturbedNormal, dFdx(gB), dFdy(gB), gBead.xy), step(.5, gW)); clearcoatNormal = normalize(mix(clearcoatNormal, q, gBead.z)); }',
  phys: 'material.clearcoat = mix(material.clearcoat, 1., gBead.z); material.clearcoatRoughness = mix(material.clearcoatRoughness, .035, max(gBead.z, uWet*.6*smoothstep(.030, .014, vRest.y)));',
};
const joined = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, (a[k] || '') + '\n' + (b[k] || '')]));
const LINING = {
  pars: 'uniform sampler2D tNor; uniform sampler2D tDet;',
  color: 'diffuseColor.rgb *= clamp(dot(planar(tDet, .12).rgb, vec3(.333))/.13, .5, 1.6);',
  normal: 'normal = planarN(tNor, -vViewPosition, normal, .12, .6);',
  end: 'if(uCut>.5) outgoingLight = mix(outgoingLight*.36, vec3(.46,.23,.093),smoothstep(.63,.95,vSeat));',
};
const SOLE = {
  pars: treadGLSL,
  color: /* glsl */`
  float rubber = smoothstep(.52,.94,-vNr.y);
  float grain = vn(vRest*vec3(365.,1550.,365.))-.5;
  float land = tread(vRest);
  float treadFace = rubber*max(1.-smoothstep(.062,.068,vRest.z),smoothstep(.112,.13,vRest.z));
  float stack = (1.-smoothstep(.061,.070,vRest.z))*smoothstep(.006,.008,vRest.y)*(1.-rubber);
  float layer = fract(vRest.y/.0024+.10*grain);
  float line = (1.-smoothstep(.025,.20,abs(layer-.5)))*stack;
  diffuseColor.rgb *= (1.+.39*grain)*(1.-.24*line);
  diffuseColor.rgb *= mix(vec3(1.),vec3(1.08,.95,.84),stack);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.013,.012,.013)*(.92+.36*grain+land*1.25),treadFace);`,
  rough: 'roughnessFactor = mix(.50-.08*stack,.78-.14*land,treadFace) + .20*grain;',
  normal: /* glsl */`
  normal = bumpN(-vViewPosition,normal,.00004*grain - .000041*line + .00061*treadFace*land);`,
};

const SOLE_WET = { pars: 'uniform float uWet;', color: 'float soak = uWet*(1. - smoothstep(.004, .022, vRest.y + .004*vn(vRest*120.))); diffuseColor.rgb *= mix(1., .55, soak);', rough: 'roughnessFactor = mix(roughnessFactor, .10, soak);' };

/** wet: {value: 0..1} adds water to the finish; leave it out for a dry shoe, whose shader is then unchanged */
export function shoeMaterials(name, U, wet) {
  const mj = name === 'maryjane';
  const maps = { tDet: T.fabric_leather_02_diff };
  const leather = (o) => patch(P(mj ? { color: rgb(.0055, .0042, .0081), roughness: 0.42, clearcoat: 1, clearcoatRoughness: .16, specularIntensity: 0.6 } : { color: rgb(.052, .0098, .009), roughness: 0.46, clearcoat: .78, clearcoatRoughness: .185 }), U,
    { shoe: 1, wax: mj ? '.009' : '.012', ...o, frag: wet ? joined(LEATHER, BEADS) : LEATHER, key: o.key + (wet ? '+wet' : ''), uniforms: { ...maps, ...(wet && { uWet: wet }), uPolish: { value: mj ? .61 : .18 }, uGrain: { value: mj ? .17 : .24 }, uDye: { value: mj ? 2.0 : 0.9 }, uHole: o.hole || { value: 9 }, uStitch: { value: o.seam ? 0.0026 : o.band ? -0.0037 : 0 } } });
  const hole = { value: 0 }, plain = leather({ key: 'leather' + name }), upper = leather({ key: 'leatherSeam' + name, seam: true });
  const strap = leather({ key: 'strap', band: true, shoe: 0, hole }); strap.userData.hole = hole;
  const lining = patch(P({ color: mj ? rgb(0.62, 0.40, 0.21) : rgb(0.50, 0.35, 0.21), roughness: 0.72, side: DoubleSide }), U, { shoe: -1, frag: LINING, key: 'lining', uniforms: { tNor: T.fabric_leather_01_nor_gl, tDet: T.fabric_leather_01_diff } });
  const sole = patch(P({ color: mj ? rgb(.019, .0175, .021) : rgb(0.030, 0.014, 0.010), roughness: 0.6, specularIntensity: 0.45 }), U, { frag: wet ? joined(SOLE, SOLE_WET) : SOLE, key: wet ? 'sole+wet' : 'sole', uniforms: wet ? { uWet: wet } : {} });
  const thread = !mj && patch(P({color: rgb(.115,.040,.021), roughness: .71, sheen: .22}), U, {shoe: 1, key: 'apronThread'});
  return { upper, trim: plain, thread, saddle: plain, lining, sole, heel: sole, strap };
}
export const makeMetal = (U) => patch(new MeshStandardMaterial({ color: rgb(0.66, 0.45, 0.16), metalness: 1, roughness: 0.20 }), U, { key: 'metal' });
