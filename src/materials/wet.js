import { requireSlot } from './patch.js';
import { soakGLSL } from '../fx/soak.js';
/**
 * What liquid does to the look of the thing it is on (state from fx/soak.js: film, water held, two dyes, micrometres).
 *  - Wet fibres scatter less: nylon or cotton (1.53) against water reflects 0.5 % where against air it is 4.4 %. The knit lets more light through and turns
 *    darker, by uSoak.y, the share of scattering left: docs/DESIGN-liquid-2026-12-27.md, 2.5
 *  - Dye absorbs along the way in and out: exp(-2 e m), one e per dye and colour, per micrometre of undiluted ink
 *  - A film hides the stitches and shines like water: smooth, 2 % at normal incidence, its slope from the solved thickness
 */
const PARS = /* glsl */`${soakGLSL}
  uniform float uInked, uWindow; uniform vec3 uAbsorbA, uAbsorbB, uFilmTint; uniform vec4 uFilmOpt;
  vec4 lq; float sat, film, dome, thickBody, gelCov, milk, wetSlope, capFront, damp; vec3 dyed(vec2 m){ return uAbsorbA*m.x + uAbsorbB*m.y; }
  // what a tall window beside the lens + overhead studio softbox throw back off the wet film and clinging damp nylon
  float window(vec3 r){ vec3 z = normalize(vec3(.34, .10, .94)), x = normalize(cross(vec3(0., 1., 0.), z)); vec2 a = vec2(dot(r, x), r.y - z.y)/vec2(.055, .26); a *= a; return dot(r, z) > 0. ? exp(-a.x*a.x - a.y*a.y) : 0.; }
  float softbox(vec3 r){ vec3 z = normalize(vec3(.24, .94, .24)), x = normalize(cross(vec3(0., 0., 1.), z)), y = cross(z, x); vec2 a = vec2(dot(r, x)/.22, dot(r, y)/.085); a *= a; return dot(r, z) > 0. ? exp(-a.x*a.x - a.y*a.y) : 0.; }`;
const FETCH = /* glsl */` lq = soakAt(vec2(0.)); sat = clamp(lq.g/uSoak.x, 0., 1.); capFront = smoothstep(.04, .28, sat)*(1. - smoothstep(.38, .80, sat)); damp = smoothstep(.18, .90, sat); film = smoothstep(4.*uFilmOpt.x, 58.*uFilmOpt.x, lq.r); dome = smoothstep(28., 240., lq.r); thickBody = smoothstep(70., 410., lq.r); milk = smoothstep(.62, .88, dot(uFilmTint, vec3(.3, .5, .2))); gelCov = uFilmOpt.w * smoothstep(.03, .95, (1. - exp(-lq.r * .0038)) * (0.20 + 0.80 * thickBody)) * film; wetSlope = 0.; vec3 ink = dyed(lq.ba) + (uAbsorbA + uAbsorbB)*lq.r*uInked;`;
// Over the height of a loop, about 40 um, a film is flat and the stitches under it no longer count. The directions around and along the tube come from the solver's own map of where the tube is
const NORMAL = /* glsl */`if (lq.r > 2.) { vec2 q = tubeAt(), o = vec2(1., 0.); vec2 g = 1.5*uGrid; vec3 a = (textureLod(tWhere, q + vec2(g.x, 0.), 0.).xyz - textureLod(tWhere, q - vec2(g.x, 0.), 0.).xyz)/(2.*g.x), b = (textureLod(tWhere, q + vec2(0., g.y), 0.).xyz - textureLod(tWhere, q - vec2(0., g.y), 0.).xyz)/(2.*g.y);      // m per turn, per length
  vec2 s = vec2(soakAt(o).r - soakAt(-o).r, soakAt(o.yx).r - soakAt(-o.yx).r)*.5e-6*uSoak.zw*uFilmOpt.z; vec3 lean = (viewMatrix*vec4(a*s.x/max(dot(a, a), 1e-9) + b*s.y/max(dot(b, b), 1e-9), 0.)).xyz; float l = length(lean); lean *= min(1., .98/max(l, 1e-6));
  wetSlope = clamp(l, 0., 1.);
  vec3 up = normalize((viewMatrix*vec4(cross(b, a), 0.)).xyz); up *= sign(dot(up, nonPerturbedNormal)); normal = normalize(mix(normal, normalize(up - lean), film)); }`;
const shineFor = (dampSheen) => /* glsl */`{ vec3 Vv = normalize(vViewPosition); float ndv = max(dot(normal, Vv), 0.), fr = .025 + .975*pow(1. - ndv, 4.4);
  vec3 wv = inverseTransformDirection(Vv, viewMatrix), wWetN = normalize(inverseTransformDirection(normal, viewMatrix));
  vec3 wBaseN = normalize(inverseTransformDirection(nonPerturbedNormal, viewMatrix));
  vec3 wr = reflect(-wv, wWetN);
  // Contact / refraction undercut shadow beneath the downward-facing convex belly & thick rim edges of veins/drops
  vec3 keyDir = normalize(vec3(.28, .90, .34));
  float slopeShade = clamp((dot(wBaseN, keyDir) - dot(wWetN, keyDir)) * 2.05, 0., 1.);
  float edgeRim = smoothstep(.07, .50, wetSlope) * (.36 + .64 * max(0., -wWetN.y + .28));
  float undercut = dome * film * (0.14 + 0.30 * uFilmOpt.w) * clamp(slopeShade * 0.85 + edgeRim * 0.58, 0., 1.);
  outgoingLight *= 1.0 - undercut;
  // Thickness-graded warm creamy opalescence: thin edges stay silky glassy, thick pooled veins glow luminous ivory
  float rimGlow = pow(1. - ndv, 2.2);
  float litWrap = 0.56 + 0.44 * max(dot(wWetN, keyDir), 0.);
  vec3 pearlCol = mix(outgoingLight * 1.12, uFilmTint * (0.74 + 0.26 * litWrap + 0.16 * rimGlow), 0.74);
  float pearlMix = clamp((0.10 + 0.56 * thickBody + 0.16 * wetSlope) * uFilmOpt.w * film, 0., 0.70);
  vec3 jewelCol = outgoingLight * mix(vec3(1.), uFilmTint * 0.94, 0.62) + uFilmTint * (0.14 + 0.28 * dome + 0.38 * rimGlow) * 0.55;
  outgoingLight = mix(mix(outgoingLight, jewelCol, gelCov), mix(outgoingLight, pearlCol, pearlMix), milk);
  // Razor-sharp pure-white dielectric specular streaks & studio softbox ribbons along convex crests
  float upSpec = pow(max(dot(wr, normalize(vec3(.26, .92, .28))), 0.), mix(220., 560., dome));
  float sideSpec = pow(max(dot(wr, normalize(vec3(.36, .16, .92))), 0.), mix(160., 380., dome));
  float pinGlint = pow(max(dot(wr, normalize(vec3(.26, .92, .28))), 0.), 900.) * 5.2;
  float boxStrip = softbox(wr) * mix(1.4, 2.8, dome);
  float glints = upSpec * 2.9 + sideSpec * 1.85 + pinGlint + boxStrip;
  vec3 specTint = mix(vec3(1.0, .995, .985), uFilmTint, 0.08 * (1. - milk));
  outgoingLight += specTint * (film * fr * window(wr) * 12.0 * uWindow * uFilmOpt.y + film * glints * uFilmOpt.y);
  // Silky clinging wet-nylon satin sheen even where excess surface film has drained into the knit (thin stockings only)
  ${dampSheen ? `float clingSheen = damp * (1. - film * .55);
  outgoingLight += vec3(.96, .94, .95) * clingSheen * (fr * (window(wr) * 2.4 * uWindow + softbox(wr) * .65) + pow(max(dot(wr, keyDir), 0.), 46.) * .16 + rimGlow * .055);` : ''} }`;
const roughFor = (kind) => kind === 'thin'
  ? 'roughnessFactor = mix(mix(roughnessFactor, .24, sat), mix(.052, .016, clamp(uFilmOpt.y - 1., 0., 1.)), film);'
  : 'roughnessFactor = mix(mix(roughnessFactor, roughnessFactor*.72, sat), mix(.060, .018, clamp(uFilmOpt.y - 1., 0., 1.)), film);';
const PHYS = 'material.sheenColor *= 1. - .85*max(sat, film);';
/** adds liquid to the options of patch(). kind: skin, thin, thick */
export function wetted(o, soak, kind) {
  if (!soak) return o; const f = o.frag;
  const color = { skin: 'diffuseColor.rgb *= exp(-2.*ink)*(1. - .08*sat); diffuseColor.rgb = mix(diffuseColor.rgb, uFilmTint*mix(.88, .96, milk), gelCov*mix(.50, .16, milk));',
    // wet sheer nylon darkens slightly along its capillary wicking front and warms gently over skin instead of turning flat gray
    thin: 'vec3 yarn = diffuseColor.rgb; diffuseColor.rgb *= exp(-2.*ink)*mix(vec3(1.), vec3(.90, .81, .76), sat)*(1. - .14*capFront); diffuseColor.rgb = mix(diffuseColor.rgb, uFilmTint*mix(.92, .97, milk), gelCov*mix(.52, .18, milk));',
    // Kubelka-Munk: a pile this deep only shows its outer layers, so what counts is absorption against scattering; over skin, S t = 4 dry
    thick: 'float St = 4.*mix(1., uSoak.y, sat), Rw = St/(1. + St); vec3 sk = vec3(.69, .402, .315), wet = Rw + (1. - Rw)*(1. - Rw)*sk/(1. - Rw*sk), dry = .8 + .04*sk/(1. - .8*sk), ks = ink/St; diffuseColor.rgb *= wet/dry*(1. + ks - sqrt(ks*ks + 2.*ks)); diffuseColor.rgb = mix(diffuseColor.rgb, uFilmTint*mix(.90, .97, milk), gelCov*mix(.50, .18, milk));' }[kind];
  const stitches = kind === 'skin' ? '' : 'ink *= mix(mix(1., .62 + .62*kgap, kfade), 1., film);';      // yarn holds the dye, the gaps between show skin
  const frag = { ...f, pars: f.pars + PARS, color: f.color + FETCH + stitches + color, rough: f.rough + roughFor(kind), normal: f.normal + NORMAL, phys: (f.phys || '') + PHYS, end: (f.end || '') + shineFor(kind === 'thin') };
  if (kind === 'thin') for (const slot of ['/*nap*/', '/*tau*/', '/*alpha*/']) requireSlot(frag.end, slot);
  if (kind === 'thin') frag.end = frag.end.replace('/*nap*/', '*(1. - .88*max(sat, film))').replace('/*tau*/', 'tau *= mix(1., uSoak.y, sat);').replace('/*alpha*/', /* glsl */`{ vec3 back = exp(-2.*ink); float least = min(back.r, min(back.g, back.b)), a = diffuseColor.a, b = 1. - (1. - a)*least; vec3 lit = totalDiffuse/max(diffuseColor.rgb, vec3(1e-4));
      outgoingLight = (outgoingLight*mix(a, 1., film) + (1. - a)*(back - least)*lit*vec3(.74, .435, .36)*(1. - .42*film))/max(b, .02);
      outgoingLight += vec3(.028, .013, .010)*damp*(1. - film*uFilmOpt.w)*(1. - a)*lit;
      diffuseColor.a = b; if (film > 0.) { float up = max(b, film*mix(.15, .62, uFilmOpt.w)); outgoingLight *= b/up; diffuseColor.a = up; } }`);
  // a wet sheer knit is drawn onto the skin: sock/cling.js. From a quarter full, when the pores between the loops begin to join up
  const cling = kind !== 'thin' ? ['', ''] : [' attribute vec4 aCling; uniform sampler2D tSoak; uniform vec4 uSoak;', /* glsl */` if (aCling.x > 0.) { float held = textureLod(tSoak, vec2(atan(aTube.y, aTube.x)/6.2831853, aTube.z), 0.).g/uSoak.x, k = smoothstep(.18, .55, held);
    transformed = toBend(position - normal*aCling.x*k, normal); vNormal = normalize(normalMatrix*toBendN(position, normalize(mix(normal, aCling.yzw, k)))); }`];
  return { ...o, frag, vert: { pars: (o.vert?.pars || '') + ' attribute vec3 aTube; varying vec3 vTube;' + cling[0], main: (o.vert?.main || '') + ' vTube = aTube;' + cling[1] }, uniforms: { ...o.uniforms, ...soak }, key: o.key + '-wet' };
}
