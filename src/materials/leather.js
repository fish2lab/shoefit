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

/** Transparent crystal PVC & jewel-grade optical amber resin/jelly shoe shader:
 *  Keeps underlying bare toes, toenails, sheer transparent stockings and wet films 100% visible inside.
 *  Amber mode uses true Beer-Lambert optical thickness dichroism (clear golden-champagne center -> deep luminous cognac-amber curved walls & apron rim). */
const CRYSTAL_SHELL = {
  pars: /* glsl */`
    uniform vec3 uCrystalTint, uCrystalDeep, uCrystalRim; uniform float uCrystalOp, uShoeFog, uHole, uBand, uAmber;
    float cFogField(vec3 r){
      float toe = smoothstep(.135, .205, r.z)*smoothstep(.012, .036, r.y);
      float breath = .55 + .45*vn(r*vec3(85., 65., 85.));
      float micro = .65 + .35*vn(r*vec3(420., 420., 420.));
      return toe*breath*micro*uShoeFog*mix(1., .42, uAmber);
    }`,
  color: /* glsl */`
    if (uBand > .5) {
      vec2 q = vec2(vSeam.x, mod(vSeam.y - uHole + .0045, .009) - .0045);
      if (vSeam.y > uHole - .005 && length(q) < .00105) discard;
    }
    float cFog = uBand > .5 ? 0. : cFogField(vRest);
    diffuseColor.rgb = mix(uCrystalTint, vec3(.93, .95, .98), cFog*.55);`,
  rough: 'roughnessFactor = mix(mix(.045, .022, uAmber), .44, uBand > .5 ? 0. : cFogField(vRest));',
  normal: 'normal = bumpN(-vViewPosition, normal, (vn(vRest*vec3(110., 110., 110.)) - .5)*mix(.000045, .000018, uAmber));',
  end: /* glsl */`
    {
      vec3 Vv = normalize(vViewPosition);
      vec3 Nv = normalize(normal);
      float ndv = abs(dot(Nv, Vv));
      float fres = pow(1. - ndv, mix(3.2, 2.4, uAmber));
      float edge = pow(1. - ndv, mix(5.2, 4.0, uAmber));
      float fog = uBand > .5 ? 0. : cFogField(vRest);
      // Curved optical reflection of studio key strip + tall side softbox + cool rear rim
      vec3 wv = inverseTransformDirection(Vv, viewMatrix);
      vec3 wn = inverseTransformDirection(Nv, viewMatrix);
      vec3 wr = reflect(-wv, wn);
      float lTop = pow(max(dot(wr, normalize(vec3(.28, .93, .22))), 0.), mix(160., 280., uAmber));
      float lStrip = pow(max(dot(wr, normalize(vec3(.45, .78, -.10))), 0.), 42.);
      float lSide = pow(max(dot(wr, normalize(vec3(.34, .12, .93))), 0.), mix(65., 110., uAmber));
      float lRim = pow(max(dot(wr, normalize(vec3(-.68, .50, -.54))), 0.), 55.);

      // Subtle organic amber resin internal swirl & beveled seam gleam
      float swirl = uAmber * (0.75 + 0.50 * vn(vRest * vec3(28., 22., 34.) + vec3(1.4)));
      // Optical Beer-Lambert path length through curved resin shell (1/ndv)
      float path = clamp(1.0 / max(ndv, 0.22) - 1.0, 0.0, 3.2);
      vec3 beerCol = mix(uCrystalTint, uCrystalDeep, clamp(path * 0.42 * swirl, 0.0, 1.0));
      // Warm backlit molten honey-amber caustic glow inside curved walls!
      float internalGlow = uAmber * pow(max(dot(-wv, normalize(vec3(.28, .85, .22) + wn * .45)), 0.), 2.4) * (0.35 + 0.65 * fres);

      vec3 prism = vec3(.95, .98, 1.04) + vec3(.06, -.02, -.05)*sin(vRest.z*60. + ndv*8.)*edge*(1. - uAmber);
      vec3 glassCol = mix(
        uCrystalTint*(.18 + .55*fres) + uCrystalRim*(.38*fres + .72*edge)*prism,
        beerCol*(.26 + .68*fres) + uCrystalRim*(.28*fres + .88*edge + internalGlow*1.15),
        uAmber
      );
      vec3 mistCol = vec3(.88, .91, .95)*fog*(.35 + .45*fres);
      vec3 specTint = mix(vec3(1.0, .99, .97), vec3(1.0, .94, .82), uAmber * 0.55);
      vec3 glints = specTint*(lTop*mix(3.2, 4.6, uAmber) + lStrip*mix(.15, .55, uAmber) + lSide*mix(1.55, 2.2, uAmber) + lRim*.80)*(.42 + .58*fres);
      outgoingLight = outgoingLight*(.14 + .32*fres) + glassCol + mistCol + glints;
      // Straight-on: crisp jewel transparency; grazing walls & penny saddle: deep glossy amber thickness!
      float baseA = mix(uCrystalOp, mix(.88, .93, uAmber), fres) + fog*.30;
      diffuseColor.a = clamp(baseA + clamp(lTop + lSide*.75, 0., 1.)*.65, .10, .96);
    }`,
};

const CRYSTAL_SOLE = {
  pars: treadGLSL + ' uniform vec3 uSoleTint, uSoleRim; uniform float uAmber;',
  color: /* glsl */`
    float rubber = smoothstep(.52, .94, -vNr.y);
    float land = tread(vRest);
    float treadFace = rubber*max(1. - smoothstep(.062, .068, vRest.z), smoothstep(.112, .13, vRest.z));
    diffuseColor.rgb = mix(uSoleTint, uSoleTint*(.62 + .52*land), treadFace);`,
  rough: 'roughnessFactor = mix(mix(.08, .035, uAmber), .26 - .10*land, treadFace);',
  normal: 'normal = bumpN(-vViewPosition, normal, .00060*treadFace*land);',
  end: /* glsl */`
    {
      vec3 Vv = normalize(vViewPosition);
      vec3 Nv = normalize(normal);
      float ndv = abs(dot(Nv, Vv));
      float fres = pow(1. - ndv, 2.6);
      vec3 wr = reflect(-inverseTransformDirection(Vv, viewMatrix), inverseTransformDirection(Nv, viewMatrix));
      float glint = pow(max(dot(wr, normalize(vec3(.28, .93, .22))), 0.), mix(140., 240., uAmber))*3.0
                  + pow(max(dot(wr, normalize(vec3(.34, .12, .93))), 0.), 75.)*1.4;
      // Rich translucent espresso-amber jelly sole with glowing honey rim edges
      vec3 body = outgoingLight*mix(.72, .52, uAmber) + uSoleTint*(.18 + .42*fres) + uSoleRim*(.45*fres*fres);
      outgoingLight = body + mix(vec3(.96, .98, 1.), vec3(1.0, .92, .76), uAmber*.6)*glint*(.45 + .55*fres);
      diffuseColor.a = clamp(mix(.56, .68, uAmber) + .34*fres + clamp(glint, 0., 1.)*.35, .52, .96);
    }`,
};

function crystalMaterials(name, U, wet) {
  const isAmber = name === 'amber';
  const tint = isAmber ? rgb(0.74, 0.34, 0.04) : rgb(0.84, 0.92, 0.99);
  const deep = isAmber ? rgb(0.32, 0.075, 0.008) : rgb(0.72, 0.84, 0.96);
  const rim  = isAmber ? rgb(1.0, 0.56, 0.08) : rgb(0.92, 0.97, 1.0);
  const soleTint = isAmber ? rgb(0.24, 0.065, 0.009) : rgb(0.62, 0.72, 0.82);
  const soleRim  = isAmber ? rgb(0.95, 0.44, 0.05) : rgb(0.88, 0.94, 1.0);
  const baseOp = isAmber ? 0.19 : 0.14;
  const hole = { value: 0 };
  const mk = (key, extra = {}) => patch(
    P({
      color: tint, roughness: isAmber ? 0.025 : 0.06, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.025,
      specularIntensity: 1, transparent: true, depthWrite: false, side: DoubleSide,
    }),
    U,
    {
      shoe: extra.band ? 0 : 1,
      ...extra,
      frag: CRYSTAL_SHELL,
      key: `crystal-${name}-${key}`,
      uniforms: {
        uCrystalTint: { value: tint }, uCrystalDeep: { value: deep }, uCrystalRim: { value: rim },
        uCrystalOp: { value: extra.band ? baseOp + 0.12 : baseOp },
        uAmber: { value: isAmber ? 1 : 0 },
        uHole: extra.hole || { value: 9 }, uBand: { value: extra.band ? 1 : 0 },
      },
    },
  );
  const upper = mk('upper', { seam: true });
  const plain = mk('trim');
  const strap = mk('strap', { band: true, hole }); strap.userData.hole = hole;
  const sole = patch(
    P({ color: soleTint, roughness: isAmber ? 0.06 : 0.16, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, depthWrite: true }),
    U,
    { frag: wet ? joined(CRYSTAL_SOLE, SOLE_WET) : CRYSTAL_SOLE, key: `crystal-sole-${name}${wet ? '+wet' : ''}`, uniforms: { uSoleTint: { value: soleTint }, uSoleRim: { value: soleRim }, uAmber: { value: isAmber ? 1 : 0 }, ...(wet && { uWet: wet }) } },
  );
  // lining is omitted (null) so the interior stays completely hollow and transparent!
  return { upper, trim: plain, thread: null, saddle: plain, lining: null, sole, heel: sole, strap };
}

/** wet: {value: 0..1} adds water to the finish; leave it out for a dry shoe, whose shader is then unchanged */
export function shoeMaterials(name, U, wet) {
  if (name === 'jelly' || name === 'amber') return crystalMaterials(name, U, wet);
  const mj = name === 'maryjane' || name === 'rainbag';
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
export const makeMetal = (U, chrome = false) => patch(new MeshStandardMaterial(chrome ? { color: rgb(0.84, 0.87, 0.91), metalness: 1, roughness: 0.08 } : { color: rgb(0.66, 0.45, 0.16), metalness: 1, roughness: 0.20 }), U, { key: chrome ? 'chrome' : 'metal' });
