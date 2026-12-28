import { ROOM } from '../env/looks.js';
import { MeshPhysicalMaterial, MeshDepthMaterial, RGBADepthPacking, ShaderChunk, ShaderMaterial, Color, Matrix4, Vector2, Vector4, DoubleSide } from 'three';

const five = () => Array.from({ length: 5 }, () => new Vector4());
const eight = () => Array.from({ length: 8 }, () => new Vector4());
/** uniforms shared by everything that lives in one shoe's rest space */
export const footUniforms = () => ({ uCut: { value: 0 }, uBeta: { value: 0 }, uHinge: { value: new Vector2() }, uLobe: { value: five().slice(1) }, uLobeA: { value: [0, 0, 0, 0] }, uCrease: { value: 0 },
  uToe: { value: five() }, uRay: { value: five() }, uLeg: { value: [new Matrix4(), new Matrix4()] }, uKnuckle: { value: five() },
  uRun: { value: [new Vector4(), new Vector4(), new Vector4()] },      // ladders in a sheer knit, sock/tension.js
  uTearCount: { value: 0 }, uTearData: { value: eight() }, uTearLad: { value: eight() },
  uStockCol: { value: new Color().setRGB(0.745, 0.711, 0.674) }, uStockNap: { value: new Color().setRGB(0.103, 0.114, 0.139) }, uStockDenier: { value: 0.50 },
  uShoeFog: { value: 0.42 }, uFogBuild: { value: 0.55 }, uFogTime: { value: 0 }, uFlush: { value: 0 },
  uMess: { value: new Vector4(0.985, 0.968, 0.925, 0) }, uMess2: { value: new Vector4(0.032, 0.78, 0.54, 0) } });

// ---------------------------------------------------------------- deformation shared by all layers of one shoe
export const VERT_PARS = /* glsl */`
attribute float aS; uniform float uBeta; uniform vec2 uHinge; uniform vec4 uLobe[4]; uniform float uLobeA[4]; uniform float uCrease; uniform float uShoe; uniform mat4 uLeg[2];
/* aS above 1: the leg above the ankle, which foot/layer.js leaves to its two bones, thigh and shin */
vec3 legged(vec3 v, float w){ float t = aS - 2.; return aS > 1.5 ? (t*(uLeg[0]*vec4(v, w)) + (1. - t)*(uLeg[1]*vec4(v, w))).xyz : v; }
vec2 rot2(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(c*v.x - s*v.y, s*v.x + c*v.y); }
void creaseH(vec3 p, out float h, out float dz){ h = 0.; dz = 0.; for (int i = 0; i < 3; i++){ float c = uHinge.y + .013 - .0085*float(i) + p.x*(i==1?-.10:.08), w = .0019; float e = (p.z - c)/w; float g = exp(-e*e)*(i==1?1.:.7); h -= g; dz += g*2.*e/w; } }
vec3 toBend(vec3 p, vec3 n){
  p = legged(p, 1.);
  if (uShoe != 0.) {
    vec3 d = normalize(vec3(p.x, p.y - uHinge.x - .012, 0.) + 1e-5);
    for (int i = 0; i < 4; i++) { vec3 q = p - uLobe[i].xyz; p += d * uLobeA[i] * exp(-dot(q, q) / uLobe[i].w); }
    float h, dz; creaseH(p, h, dz); float m = uCrease * smoothstep(uHinge.x + .012, uHinge.x + .026, p.y); p += d * h * m;
  }
  p.yz = rot2(p.yz - uHinge, uBeta * min(aS, 1.)) + uHinge; return p; }
vec3 toBendN(vec3 p, vec3 n){
  n = legged(n, 0.);
  if (uShoe != 0.) { float h, dz; creaseH(p, h, dz); n = normalize(n - sign(uShoe) * vec3(0., 0., dz * uCrease * smoothstep(uHinge.x + .012, uHinge.x + .026, p.y))); }
  n.yz = rot2(n.yz, uBeta * min(aS, 1.)); return n; }
`;

const FRAG_PARS = /* glsl */`
uniform float uCut, uUnder; varying float vSeat; varying vec3 vRest; varying vec3 vNr; varying float vPress; varying vec3 vKnit; varying vec2 vSeam;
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

/** A silent miss still compiles but leaves a pass with different geometry or light. */
export function requireSlot(source, marker, expected = 1) {
  const count = typeof marker === 'string' ? source.split(marker).length - 1 : (source.match(marker) || []).length;
  if (count !== expected) throw Error(`shader slot ${marker}: expected ${expected}, found ${count}`);
}
function checkIncludes(source, slots) { for (const slot of slots) requireSlot(source, '#include <' + slot + '>'); }

export function patchVertex(s, o) {
  checkIncludes(s.vertexShader, ['common', 'beginnormal_vertex', 'begin_vertex', ...(o.back ? ['project_vertex'] : [])]);
  const attr = (o.dyn ? 'attribute vec3 aRest; attribute float aPress;' : '') + (o.knit ? 'attribute vec3 aKnit;' : '') + (o.seam ? 'attribute vec2 aSeam;' : '');
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\n' + VERT_PARS + '\nvarying float vSeat; varying vec3 vRest; varying vec3 vNr; varying float vPress; varying vec3 vKnit; varying vec2 vSeam;' + attr + (o.vert?.pars || ''))
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = toBendN(position, objectNormal);')
    .replace('#include <begin_vertex>', `vec3 transformed = toBend(position, normal); vNr = aS > 1.5 ? normalize(legged(normal, 0.)) : normal; vSeat = vNr.y; vRest = ${o.dyn ? 'aRest' : 'position'}; vPress = ${o.dyn ? 'aPress' : '0.'}; vKnit = ${o.knit ? 'aKnit' : 'vec3(0.)'}; vSeam = ${o.seam ? 'aSeam' : o.band ? 'uv' : 'vec2(0.)'};` + (o.vert?.main || ''));
  if (o.back) s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n{ vec4 q = projectionMatrix*(mvPosition - vec4(0., 0., ${o.back.toFixed(5)}, 0.)); gl_Position.z = q.z/q.w*gl_Position.w; }`);
}

/** opts: {shoe, dyn, knit, seam, band, back: metres the surface yields in depth to a sheer layer lying on it, vert:{pars,main}, frag:{pars,color,normal,rough,coat,phys,end}, sss, wax,
 *  glow: metres of flesh that let 1/e of red, green, blue through (needs vThick), uniforms, key} */
export function patch(mat, U, o = {}) {
  const shoe = { value: o.shoe || 0 };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uShoe: shoe, uUnder: ROOM.uUnder }, o.uniforms || {});
    patchVertex(s, o);
    checkIncludes(s.fragmentShader, ['common', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_maps', 'clearcoat_normal_fragment_maps', 'lights_physical_fragment', 'opaque_fragment']);
    if (o.glow || o.wax) checkIncludes(s.fragmentShader, ['lights_fragment_begin']);
    if (o.glow) requireSlot(ShaderChunk.lights_fragment_begin, 'getDirectionalLightInfo( directionalLight, directLight );');
    if (o.wax) requireSlot(ShaderChunk.lights_fragment_begin, /RE_Direct\( directLight,[^;]*;/g, 4);
    if (o.sss) {
      checkIncludes(s.fragmentShader, ['lights_physical_pars_fragment']);
      requireSlot(ShaderChunk.lights_physical_pars_fragment, 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );');
    }
    const f = o.frag || {};
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS + (f.pars || ''))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + cutaway(o.shoe) + (f.color || ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (f.rough || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (f.normal || ''))
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + (f.coat || ''))
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + (f.phys || ''))
      // the image-based light knows nothing about the dark floor below
      .replace('#include <opaque_fragment>', (f.end || '') + `\n{ vec3 wn = inverseTransformDirection(normal, viewMatrix); outgoingLight *= mix(1. - uUnder*${o.dyn ? '.34' : '.55'}, 1., smoothstep(-.95, ${o.dyn ? '.30' : '.0'}, wn.y)); }\n#include <opaque_fragment>`);
    if (o.wax) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replaceAll(/RE_Direct\( directLight,[^;]*;/g, (m) => m +
      ` { vec3 wd = reflect(-geometryViewDir, geometryNormal) - directLight.direction; reflectedLight.directSpecular += directLight.color*(${o.wax}*exp(-2.85*dot(wd, wd))*saturate(dot(geometryNormal, directLight.direction))); }`));
    // Light through the flesh. The bake holds the mean distance to the far side; for a ball that makes the path along the light 1.5 t |N.L|, and the
    // light enters over there at the same angle. Taken before the shadow map: a toe's own shadow is what lies in the path. The lobe, bent
    // towards the normal, is backTranslucency() of subsurface-scattering-wax-skin (MIT, vendor/LICENSE.wax-skin).
    if (o.glow) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', () => ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', (m) => m + /* glsl */`
      { float c = max(-dot(geometryNormal, directLight.direction), 0.); if (c > 0.) {
        float lobe = .45 + 1.1*pow(saturate(dot(geometryViewDir, -normalize(directLight.direction + .25*geometryNormal))), 3.);
        reflectedLight.directDiffuse += directionalLight.color*BRDF_Lambert(material.diffuseContribution)*(c*lobe)*exp(-1.5*vThick*c/vec3(${o.glow.join(',')})); } }`));
    if (o.sss) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
      // per-channel wrap = cheap pre-integrated scattering: red bleeds furthest past the terminator
      `vec3 sw = vec3(${o.sss.join(',')})${o.glow ? '*(1. + .3*(1. - smoothstep(.010, .018, vThick)))' : ''}; vec3 wr = saturate((dot(geometryNormal, directLight.direction) + sw) / ((1. + sw)*(1. + sw))); reflectedLight.directDiffuse += wr * directLight.color * diffuseBRDF * (1.0 - F);`));
  };
  const key = JSON.stringify([o.key, shoe.value, o.dyn, o.knit, o.band, o.seam, o.back, o.sss, o.glow, o.wax]);
  mat.customProgramCacheKey = () => key;
  return mat;
}
export function depthMaterial(U, shoe = 0) {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uShoe: { value: shoe } });
    checkIncludes(s.vertexShader, ['common', 'begin_vertex']);
    checkIncludes(s.fragmentShader, ['clipping_planes_fragment']);
    const vary = 'varying vec3 vRest; varying float vSeat;\n';
    s.vertexShader = vary + s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', 'vRest = position; vSeat = normal.y; vec3 transformed = toBend(position, normal);');
    s.fragmentShader = vary + 'uniform float uCut;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + cutaway(shoe));
  };
  m.customProgramCacheKey = () => 'depth' + shoe;
  return m;
}
/** Depth-only stamp for transparent shells (`jelly`, `amber`, `rainbag`): rendered at `renderOrder = 10`
 *  after all transparent blending so N8AO skips it (`transparent: true`) while LensPass reads crisp shell depth! */
export function clearDepthMaterial(U, shoe = 0) {
  return new ShaderMaterial({
    uniforms: { ...U, uShoe: { value: shoe } },
    vertexShader: `${VERT_PARS}
      varying vec3 vRest; varying float vSeat;
      void main() { vRest = position; vSeat = normal.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(toBend(position, normal), 1.); }`,
    fragmentShader: `uniform float uCut; varying vec3 vRest; varying float vSeat;
      void main() { ${cutaway(shoe)} gl_FragColor = vec4(0.); }`,
    transparent: true, colorWrite: false, depthWrite: true, side: DoubleSide,
  });
}

// Same millimetre layout on the moulded rubber and on the wet print.
export const treadGLSL = /* glsl */`
  float tread(vec3 p) {
    float bar = smoothstep(.18, .34, abs(fract((p.z + 6.*p.x*p.x)/.0085) - .5));
    float rib = smoothstep(.10, .24, abs(fract(p.x/.021) - .5));
    return bar*rib;
  }`;

/** underside of a sole, or of a foot without a shoe, for fx/underside.js: red = height above the floor in mm, green = tread, blue = how wet it is, alpha = how hard a bare or stockinged sole presses, kPa. Where it does it is on the floor: the solved surface leaves out how far the foot sinks. soak {uniforms, glsl, offer}: blue is what the sock gives off, um */
export function soleHeightMaterial(U, wet, skin = false, soak = null) {
  return new ShaderMaterial({ side: DoubleSide, uniforms: { ...U, uShoe: { value: 0 }, uWet: wet, ...soak?.uniforms }, vertexShader: VERT_PARS + 'attribute float aLoad; varying float vLoad;' + (soak ? 'attribute vec3 aTube; varying vec3 vTube;' : '') + 'varying vec3 vQ; varying float vY; void main(){' + (soak ? 'vTube = aTube;' : '') + ' vec4 w = modelMatrix*vec4(toBend(position, normal), 1.); vQ = position; vY = w.y; vLoad = aLoad; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`varying vec3 vQ; varying float vY, vLoad; uniform float uWet;
      ${treadGLSL} ${soak ? soak.glsl : ''}
      void main(){ gl_FragColor = vec4(${skin ? 'vY*1000.*(1. - smoothstep(2., 9., vLoad))' : 'vY*1000.'}, ${skin ? '1.' : 'tread(vQ)'}, ${soak ? soak.offer : 'uWet'}, ${skin ? 'vLoad' : '0.'}); }` });
}

export const P = (o) => new MeshPhysicalMaterial(o), rgb = (r, g, b) => new Color().setRGB(r, g, b);
