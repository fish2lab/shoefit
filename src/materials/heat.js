import { MeshStandardMaterial, MeshBasicMaterial, DataTexture, DoubleSide, LinearFilter, SRGBColorSpace } from 'three';
import { patch, patchVertex, requireSlot, rgb } from './patch.js';

/** What the fit view can paint. One hue per quantity, dark = 0 so an exact fit recedes. `max` and `line` (contour spacing) in millimetres, or in `unit`: then the surface carries value / 1000. */
export const HEAT = {
  gap: { name: '间隙', note: '袜面到鞋腔的距离', sign: 1, max: 12, line: 2, stops: ['#0b2340', '#0e3d7e', '#1757ac', '#2370cd', '#519ced', '#9dc8f7', '#e6f1fe'] },
  load: { name: '足底压强', note: '承重时经袜和鞋垫传到地面', unit: 'kPa', sign: 1, max: 200, line: 40, stops: ['#10241c', '#0f4a3a', '#15755a', '#2fa07a', '#74c7a4', '#b9e3cf', '#effaf4'] },
  press: { name: '压入', note: '袜面被鞋腔推回的深度', sign: -1, max: 6, line: 1, stops: ['#2b1408', '#6b2c0e', '#a8441a', '#e76624', '#f39a68', '#fbd0b5', '#fff0e6'] },
};
/** ramp colour at t in 0..1, sRGB bytes */
export function rampAt(kind, t) { const s = HEAT[kind].stops, u = Math.max(0, Math.min(1, t)) * (s.length - 1), i = Math.min(s.length - 2, u | 0), c = (h, k) => parseInt(h.slice(1 + k * 2, 3 + k * 2), 16); return [0, 1, 2].map((k) => Math.round(c(s[i], k) + (c(s[i + 1], k) - c(s[i], k)) * (u - i))); }
const ramps = {};
function rampTexture(kind) { if (ramps[kind]) return ramps[kind]; const d = new Uint8Array(256 * 4); for (let i = 0; i < 256; i++) d.set([...rampAt(kind, i / 255), 255], i * 4); const t = ramps[kind] = new DataTexture(d, 256, 1); t.colorSpace = SRGBColorSpace; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t; }

/** A Leg look: the outer layer painted with its clearance to the shoe, inside a shoe reduced to its silhouette. `cut` = height the leg is trimmed at, m. */
export function heatLook(cut = 0.122) {
  const u = { tRamp: { value: null }, uScale: { value: 1 }, uLine: { value: 1 }, uTop: { value: cut } };
  const heat = (U) => patch(new MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: DoubleSide }), U, { dyn: true, key: 'heat', uniforms: u,
    vert: { pars: 'attribute vec2 aFit; varying vec2 vFit;', main: 'vFit = aFit;' },
    frag: { pars: 'varying vec2 vFit; uniform sampler2D tRamp; uniform float uScale, uLine, uTop;', color: 'if (vRest.y > uTop) discard;' } });
  const paint = (m) => { const base = m.onBeforeCompile; m.onBeforeCompile = (s) => { base(s); requireSlot(s.fragmentShader, '#include <opaque_fragment>'); s.fragmentShader = s.fragmentShader.replace(/#include <opaque_fragment>/, /* glsl */`
      { // almost unlit, so a colour on the foot is the colour in the legend
        float v = vFit.x*uScale, q = vFit.x*uLine, w = fwidth(q), line = (1. - smoothstep(.6*w, 1.5*w, abs(fract(q + .5) - .5)))*step(.02, v)*(1. - smoothstep(.25, .5, w));
        vec3 c = texture2D(tRamp, vec2(clamp(v, 0., 1.)*.996 + .002, .5)).rgb; c *= mix(1., .72, line);
        float cover = 1. - smoothstep(-.0012, .0004, vFit.y), nv = abs(dot(normal, normalize(vViewPosition)));
        outgoingLight = mix(vec3(.105,.115,.125)*(.55 + .6*nv), c*(.80 + .20*nv), cover); if (!gl_FrontFacing) outgoingLight = vec3(.030,.034,.038); }
      #include <opaque_fragment>`); }; return m; };
  const ghost = (U, k, shoe = 1) => { const m = new MeshBasicMaterial({ color: rgb(0.50, 0.60, 0.68), transparent: true, depthWrite: false }); m.onBeforeCompile = (s) => { patchGhost(s, U, shoe, k); }; m.customProgramCacheKey = () => 'ghost' + shoe + k; return m; };
  return {
    look: { under: false, calf: false, probe: true, skin: (U) => paint(heat(U)), sock: (U) => paint(heat(U)), metal: (U) => ghost(U, 0.9, 0),
      shoe(name, U) { const strap = ghost(U, 0.55, 0); strap.userData.hole = { value: 0 }; return { upper: ghost(U, 0.46), trim: ghost(U, 0.40), saddle: ghost(U, 0.30), sole: ghost(U, 0.60, 0), heel: ghost(U, 0.50, 0), strap }; } },
    show(kind) { const h = HEAT[kind]; u.tRamp.value = rampTexture(kind); u.uScale.value = h.sign * 1000 / h.max; u.uLine.value = h.sign * 1000 / h.line; },
  };
}
/** rim-lit shell: opacity rises toward the silhouette */
function patchGhost(s, U, shoe, k) {
  Object.assign(s.uniforms, U, { uShoe: { value: shoe } });
  patchVertex(s, { shoe });
  requireSlot(s.vertexShader, '#include <project_vertex>');
  requireSlot(s.fragmentShader, '#include <common>');
  requireSlot(s.fragmentShader, '#include <opaque_fragment>');
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGn, vGv;').replace('#include <project_vertex>', '#include <project_vertex>\nvGn = normalMatrix*toBendN(position, normal); vGv = -mvPosition.xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGn, vGv;').replace('#include <opaque_fragment>', `float gr = 1. - abs(dot(normalize(vGn), normalize(vGv))); diffuseColor.a = ${k.toFixed(2)}*(.10 + .90*pow(gr, 2.2));\n#include <opaque_fragment>`);
}
