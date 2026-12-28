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
 *  Keeps underlying bare toes, toenails, sheer stockings and wet films visible inside.
 *  Includes physically grounded windshield-style inner condensation fogging (uShoeFog * uFogBuild):
 *   - Warm moisture accumulates on the cool enclosed inner toe-box & side walls (tapering clear at the ventilated open collar),
 *   - Where warm toes/knuckles/instep press flush against the inner PVC wall (uLobe / uRay), frost coalesces into
 *     glossy wiped contact-smear prints ringed by a bright milky frosted breath halo & coalesced micro-dew beads! */
const CRYSTAL_SHELL = {
  pars: /* glsl */`
    uniform vec3 uCrystalTint, uCrystalDeep, uCrystalRim;
    uniform float uCrystalOp, uShoeFog, uFogBuild, uFogTime, uHole, uBand, uAmber;
    uniform vec4 uLobe[4], uRay[5];
    uniform float uLobeA[4];
    float cH2(vec2 p){ vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
    // Ultra-fine microscopic coalesced condensation micro-beads inside fogged PVC/glass (realistic glistening sheen, NOT large polka dots)
    float cCondBeads(vec2 p, float scale){
      vec2 q = p*scale, i = floor(q), f = fract(q) - .5;
      float r = cH2(i + scale);
      if (r < .72) return 0.;
      vec2 c = (vec2(cH2(i + 3.1), cH2(i + 17.7)) - .5)*.62;
      float rad = .09 + .11*cH2(i + 7.3);
      return smoothstep(rad, rad*.25, length(f - c));
    }
    // Returns vec3(frostedMist, wipedContactSmear, haloEdge) on the inner clear wall!
    vec3 cFogField(vec3 r){
      float lvl = clamp(uShoeFog * (0.30 + 0.95 * uFogBuild), 0.0, 1.35);
      if (lvl < 0.005) return vec3(0.0);
      // Enclosed cavity mask: strongest inside warm toe box & lower sides; fades smoothly to clear near ventilated open topline
      float toeCav = smoothstep(.100, .168, r.z) * smoothstep(.007, .026, r.y) * (1. - smoothstep(.046, .064, r.y));
      float sideCav = smoothstep(.032, .092, r.z) * (1. - smoothstep(.145, .192, r.z)) * smoothstep(.007, .021, r.y) * (1. - smoothstep(.034, .056, r.y)) * smoothstep(.020, .034, abs(r.x));
      float cavity = clamp(toeCav + sideCav * 0.62, 0.0, 1.0);
      // Organic domain-warped car-windshield condensation clouding + fine frost grain + delicate vertical weep streaks
      vec3 warp = vec3(vn(r * 75.) - .5, vn(r * 75. + 5.2) - .5, vn(r * 75. + 11.7) - .5) * .009;
      vec3 rw = r + warp;
      float cloud = .40 + .60 * vn(rw * vec3(46., 42., 46.) + vec3(0., -uFogTime * 0.015, 0.));
      float blotch = .55 + .45 * vn(rw * vec3(115., 95., 115.) + 3.1);
      float grain = .65 + .35 * vn(r * vec3(340., 340., 340.));
      float streaks = .74 + .26 * vn(vec3(rw.x * 185., r.y * 32. - uFogTime * 0.04, rw.z * 185.));
      // Organic blotchy contact smears where warm toes & instep brush the inner PVC wall (NO geometric O-ring donuts!)
      float contact = 0.0;
      for (int i = 0; i < 4; i++) {
        vec3 dq = rw - uLobe[i].xyz;
        float w = exp(-dot(dq, dq) / max(uLobe[i].w * 1.65, 1e-4));
        contact = max(contact, w * (0.48 + clamp(uLobeA[i] * 120.0, 0.0, 0.42)));
      }
      for (int d = 0; d < 5; d++) {
        vec2 tipXZ = uRay[d].xy * 0.001 + uRay[d].zw * (0.034 - float(d) * 0.0038);
        float dToe = length((rw.xz - tipXZ) * vec2(0.95, 0.80));
        float yNear = smoothstep(.008, .024, r.y) * (1. - smoothstep(.034, .052, r.y));
        contact = max(contact, exp(-(dToe * dToe) / 0.00024) * yNear * (0.55 + 0.40 * blotch));
      }
      // Inside a contact smear: frost clears organically into a damp glossy patch; soft irregular breath mist clusters around its outer edge
      float smear = smoothstep(0.36, 0.84, contact) * cavity * clamp(lvl, 0., 1.);
      float halo = smoothstep(0.08, 0.44, contact) * (1.0 - smoothstep(0.42, 0.86, contact)) * blotch * cavity * clamp(lvl, 0., 1.);
      float frost = clamp(cavity * cloud * blotch * grain * streaks * lvl * 1.18 * (1.0 - 0.68 * smear) + halo * 0.30, 0.0, 1.0);
      return vec3(frost, smear, halo);
    }
    vec3 gFog; uniform vec4 uMess, uMess2;`,
  color: /* glsl */`
    if (uBand > .5) {
      vec2 q = vec2(vSeam.x, mod(vSeam.y - uHole + .0045, .009) - .0045);
      if (vSeam.y > uHole - .005 && length(q) < .00105) discard;
    }
    gFog = uBand > .5 ? vec3(0.) : cFogField(vRest);
    vec3 fogTint = mix(vec3(.92, .95, .98), vec3(.96, .84, .66), uAmber * 0.65);
    diffuseColor.rgb = mix(uCrystalTint, fogTint, gFog.x * mix(.65, .36, uAmber));`,
  rough: 'roughnessFactor = mix(mix(.040, .016, uAmber), mix(.52, .34, uAmber), gFog.x * (1. - .65 * gFog.y));',
  normal: /* glsl */`
    {
      float beadH = gFog.x * (cCondBeads(vRest.xz, 340.) * .00018 + (vn(vRest * 420.) - .5) * .00016);
      normal = bumpN(-vViewPosition, normal, (vn(vRest*vec3(110., 110., 110.)) - .5)*mix(.000040, .000014, uAmber) + beadH);
    }`,
  end: /* glsl */`
    {
      vec3 Vv = normalize(vViewPosition);
      vec3 Nv = normalize(normal);
      float ndv = abs(dot(Nv, Vv));
      float fres = pow(1. - ndv, mix(3.0, 2.1, uAmber));
      float edge = pow(1. - ndv, mix(5.0, 3.6, uAmber));
      float frost = gFog.x, smear = gFog.y, halo = gFog.z;
      vec3 wv = inverseTransformDirection(Vv, viewMatrix);
      vec3 wn = inverseTransformDirection(Nv, viewMatrix);
      vec3 wr = reflect(-wv, wn);
      // Razor-sharp glass specular + curved studio softbox window ribbons (softens over frosted condensation, razor-crisp over wiped wet toe smears!)
      float sharp = mix(1.0, 0.32, frost * (1.0 - 0.78 * smear));
      float lTop   = pow(max(dot(wr, normalize(vec3(.30, .92, .24))), 0.), mix(220., 380., uAmber) * sharp);
      float lWin   = pow(max(dot(wr, normalize(vec3(.55, .64, .54))), 0.), mix(60., 120., uAmber) * sharp);
      float lSide  = pow(max(dot(wr, normalize(vec3(.34, .14, .93))), 0.), mix(75., 150., uAmber) * sharp);
      float lRim   = pow(max(dot(wr, normalize(vec3(-.68, .50, -.54))), 0.), 72.);
      float broad  = pow(max(dot(wr, normalize(vec3(.38, .82, .42))), 0.), 14.);
      // Elongated overhead studio softbox bar reflection across curved vamp & counter
      vec3 sbZ = normalize(vec3(.24, .93, .26)), sbX = normalize(cross(vec3(0., 0., 1.), sbZ)), sbY = cross(sbZ, sbX);
      vec2 sbA = vec2(dot(wr, sbX) / .20, dot(wr, sbY) / .068); sbA *= sbA;
      float softStrip = dot(wr, sbZ) > 0. ? exp(-sbA.x * sbA.x - sbA.y * sbA.y) * mix(1.0, 0.35, frost * (1.0 - 0.78 * smear)) : 0.;

      // Subtle amber tortoise-resin organic optical depth & Beer-Lambert path darkening on curved walls
      float swirl = uAmber * (0.78 + 0.44 * vn(vRest * vec3(24., 20., 30.) + vec3(1.4)));
      float path = clamp(1.0 / max(ndv, 0.22) - 1.0, 0.0, 3.2);
      vec3 beerCol = mix(uCrystalTint, uCrystalDeep, clamp(path * 0.58 * swirl, 0.0, 1.0));
      float caustic = uAmber * pow(max(dot(-wv, normalize(vec3(.34, .78, .52) + wn * .42)), 0.), 2.4) * (0.36 + 0.72 * fres);

      // Subtle optical crystal dispersion on clear jelly rims + warm honey-gold internal scatter on amber
      vec3 prism = vec3(.96, .99, 1.04) + vec3(.09, -.01, -.08) * sin(vRest.z * 72. + ndv * 10.) * edge * (1. - uAmber);
      vec3 glassCol = mix(
        uCrystalTint * (.14 + .52 * fres) + uCrystalRim * (.44 * fres + .92 * edge) * prism,
        beerCol * (.52 + .54 * fres) + uCrystalRim * (.22 * fres + .68 * edge + caustic * 1.18),
        uAmber
      );
      // Windshield-style backlit milky condensation scatter + soft irregular frosted halo + ultra-fine sparkling micro-dew!
      float beads = (frost + halo) * max(cCondBeads(vRest.xz, 340.), cCondBeads(vRest.zy + .3, 460.) * .75);
      vec3 mistBase = mix(vec3(.90, .94, .99), vec3(.99, .84, .64), uAmber * 0.68);
      vec3 mistCol = mistBase * (frost * (.52 + .52 * fres + .44 * broad) + halo * .24) + vec3(1.0, .99, .97) * beads * (.16 + .72 * broad);
      vec3 specTint = mix(vec3(1.0, .995, .98), vec3(1.0, .93, .78), uAmber * 0.44);
      vec3 glints = specTint * (lTop * mix(3.4, 5.6, uAmber) + softStrip * mix(1.45, 2.2, uAmber) + lWin * mix(.40, 1.50, uAmber) + lSide * mix(1.65, 2.5, uAmber) + lRim * 1.05 + broad * mix(.06, .16, uAmber)) * (.40 + .60 * fres) * mix(1., .42, frost * (1. - .78 * smear));
      outgoingLight = outgoingLight * mix(.12 + .28 * fres, .20 + .34 * fres, uAmber) + glassCol + mistCol + glints;
      // Frosted inner condensation turns glass milky-translucent while wiped warm toe smears reveal damp clarity!
      float mistAlpha = (frost * mix(.58, .34, uAmber) + halo * mix(.18, .11, uAmber) + beads * .11) * (1.0 - 0.42 * smear);
      float baseA = mix(uCrystalOp, mix(.88, .95, uAmber), fres) + mistAlpha;
      diffuseColor.a = clamp(baseA + clamp(lTop + softStrip * .5 + lWin * .55 + lSide * .65, 0., 1.) * .56, .12, .97);
      // Squished interior liquid film + trapped glistening micro-bubbles pressed between foot/toes and clear Crystal Mary Jane wall (uMess2.w > 0)!
      if (uBand < .5 && uMess2.w > .001) {
        float wN1 = vn(vRest * vec3(48., 44., 48.) + vec3(2.1, -uFogTime * 0.04, 3.7));
        float wN2 = vn(vRest * vec3(98., 85., 98.) + vec3(wN1 * 2.2));
        float fillLim = .024 + uMess2.w * .044;
        float wallBand = smoothstep(.002, .010, vRest.y) * (1. - smoothstep(fillLim * .52, fillLim + .016 * (wN1 - .32), vRest.y));
        float pockets = smoothstep(.14, .78, wN1 * .52 + wN2 * .48 + (1. - smoothstep(.006, .030, vRest.y)) * .52);
        float sq = clamp(wallBand * pockets * (0.45 + 0.75 * uMess2.w), 0., 1.);
        float microBub = max(cCondBeads(vRest.xz + vec2(0., -uFogTime * .004), 175.), cCondBeads(vRest.zy + vec2(.23, -uFogTime * .003), 240.) * .8) * smoothstep(.18, .65, sq);
        float sqSpec = pow(max(dot(wr, normalize(vec3(.28, .92, .26))), 0.), 160.) * 2.6 + microBub * 1.45;
        vec3 sqCol = uMess.rgb * (.66 + .38 * wN2 - .14 * microBub) + vec3(1., .995, .985) * (sqSpec + fres * .58 + microBub * .42);
        float sqMix = clamp(sq * (.42 + .54 * uMess2.y), 0., .90);
        outgoingLight = mix(outgoingLight, sqCol, sqMix);
        diffuseColor.a = clamp(max(diffuseColor.a, sqMix * .92), .12, .98);
      }
    }`,
};

const CRYSTAL_SOLE = {
  pars: treadGLSL + ' uniform vec3 uSoleTint, uSoleRim; uniform float uAmber;',
  color: /* glsl */`
    float rubber = smoothstep(.52, .94, -vNr.y);
    float land = tread(vRest);
    float treadFace = rubber*max(1. - smoothstep(.062, .068, vRest.z), smoothstep(.112, .13, vRest.z));
    diffuseColor.rgb = mix(uSoleTint, uSoleTint*(.62 + .52*land), treadFace);`,
  rough: 'roughnessFactor = mix(mix(.08, .028, uAmber), .24 - .10*land, treadFace);',
  normal: 'normal = bumpN(-vViewPosition, normal, .00060*treadFace*land);',
  end: /* glsl */`
    {
      vec3 Vv = normalize(vViewPosition);
      vec3 Nv = normalize(normal);
      float ndv = abs(dot(Nv, Vv));
      float fres = pow(1. - ndv, 2.5);
      vec3 wr = reflect(-inverseTransformDirection(Vv, viewMatrix), inverseTransformDirection(Nv, viewMatrix));
      float glint = pow(max(dot(wr, normalize(vec3(.28, .93, .22))), 0.), mix(140., 280., uAmber))*3.4
                  + pow(max(dot(wr, normalize(vec3(.34, .12, .93))), 0.), 85.)*1.5;
      // Crystal-clear moulded PVC sole (jelly) vs glowing espresso-amber resin sole (amber)
      float edge = pow(1. - ndv, 3.8);
      vec3 body = mix(
        outgoingLight * .24 + uSoleTint * (.16 + .52 * fres) + uSoleRim * (.58 * fres * fres + .82 * edge),
        outgoingLight * .46 + uSoleTint * (.22 + .48 * fres) + uSoleRim * (.46 * fres * fres + .50 * edge),
        uAmber
      );
      outgoingLight = body + mix(vec3(.96, .99, 1.0), vec3(1.0, .92, .76), uAmber * .55) * glint * (.58 + .42 * fres);
      diffuseColor.a = clamp(mix(.28, .76, uAmber) + .46 * fres + clamp(glint, 0., 1.) * .38, .26, .97);
    }`,
};

function crystalMaterials(name, U, wet) {
  const isAmber = name === 'amber';
  const tint = isAmber ? rgb(0.42, 0.115, 0.006) : rgb(0.84, 0.92, 0.99);
  const deep = isAmber ? rgb(0.12, 0.020, 0.001) : rgb(0.72, 0.84, 0.96);
  const rim  = isAmber ? rgb(0.95, 0.38, 0.025) : rgb(0.92, 0.97, 1.0);
  const soleTint = isAmber ? rgb(0.16, 0.036, 0.003) : rgb(0.76, 0.87, 0.96);
  const soleRim  = isAmber ? rgb(0.88, 0.32, 0.018) : rgb(0.92, 0.97, 1.0);
  const baseOp = isAmber ? 0.42 : 0.14;
  const hole = { value: 0 };
  const mk = (key, extra = {}) => patch(
    P({
      color: tint, roughness: isAmber ? 0.02 : 0.06, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.02,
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
        uCrystalOp: { value: extra.thick ? Math.min(0.82, baseOp + 0.20) : (extra.band ? baseOp + 0.12 : baseOp) },
        uAmber: { value: isAmber ? 1 : 0 },
        uHole: extra.hole || { value: 9 }, uBand: { value: extra.band ? 1 : 0 },
      },
    },
  );
  const upper = mk('upper', { seam: true });
  const plain = mk('trim', { thick: isAmber });
  const strap = mk('strap', { band: true, hole }); strap.userData.hole = hole;
  const sole = patch(
    P({ color: soleTint, roughness: isAmber ? 0.05 : 0.16, clearcoat: 1, clearcoatRoughness: 0.035, transparent: true, depthWrite: true }),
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
