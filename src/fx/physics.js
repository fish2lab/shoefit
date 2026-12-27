/**
 * Water at room conditions: every number the wet effects use, and the closed forms they are checked against. SI units unless a name says otherwise.
 * Derivations and sources: docs/DESIGN-liquid-2026-12-27.md. (m) measured by someone, (e) estimate.
 */
export const G = 9.81, RHO = 1000;
/** the room. layer: thickness of still air the vapour has to cross, from laminar flow at 0.25 m/s over 0.1 m (Sh = 0.664 Re^1/2 Sc^1/3) */
export const AIR = { T: 21, RH: 0.5, D: 2.5e-5, layer: 0.0045 };
export const WATER = { gamma: 0.072, mu: 1.0e-3 }, INK = { gamma: 0.045, mu: 2.5e-3 };      // ink: a thin writing ink with wetting agent (e)
/** Heat: effusivity J/m2/K/s^.5 of tile and skin (m, Qualicer), diffusivity of tile m2/s, depth of the four nodes the floor keeps, m */
export const TILE = { e: 1509, a: 6.5e-7, nodes: [0.00015, 0.0009, 0.0027, 0.0080] }, SKIN = { e: 1167, T: 31 }, WOOLLY = 0.05 /* W/m/K, dry knit */;
/**
 * Knits as porous sheets. wick: Washburn constant L / sqrt(t), m/s^.5; rise: height at which it stops, m; hold: water it keeps when lifted out, m (litres per m2 / 1000)
 *   thin   wick (m) from nylon/spandex plain knit, five runs with L dL/dt = 0.15-0.17 cm2/s; rise, hold (e): some 25 g/m2 of yarn
 *   thick  wick, rise (m) from 100 % cotton jersey, 360 g/m2, 2 mm; hold (e): 3.3 g/g
 *   bare   the horny layer: soaks up a little, spreads nothing
 */
export const KNITS = { bare: { wick: 0, rise: 1, hold: 4e-6, pores: 5e-6 }, thin: { wick: 0.0056, rise: 0.05, hold: 30e-6, pores: 170e-6 }, thick: { wick: 0.0032, rise: 0.12, hold: 1200e-6, pores: 2170e-6 } };
/** permeability falls as saturation^M; XI: front of s_t = (D s^M s_x)_x, s(0) = 1, sits at XI sqrt(D t), solved numerically for M = 3 */
export const M = 3, XI = 0.872;
/** diffusivity m2/s at full saturation and conductivity x thickness m2/s of a knit, from its three measured numbers */
export const wickOf = (k) => { const D = (k.wick / XI) ** 2; return { D, K: D * k.hold / k.rise }; };

/** saturated vapour, kg/m3 (Magnus) */
export const csat = (T) => 610.94 * Math.exp(17.625 * T / (T + 243.04)) / (461.5 * (T + 273.15));
/** evaporation of a wide wet surface at T into the room through the still layer, m/s of water */
export const evaporation = (T = AIR.T, layer = AIR.layer) => AIR.D * (csat(T) - AIR.RH * csat(AIR.T)) / layer / RHO;
/** how much faster it goes at a distance x inside a straight edge: exact for a half plane under a layer of still air */
export const edgeGain = (x, layer = AIR.layer) => 1 / Math.sqrt(1 - Math.exp(-Math.PI * x / layer));
/** two half spaces brought together, and the surface of one after a contact that lasted tau and ended t - tau ago, as a share of that step */
export const contactT = (a, b) => (a.e * a.T + b.e * b.T) / (a.e + b.e), afterglow = (t, tau) => (t <= tau ? 1 : 2 / Math.PI * Math.asin(Math.sqrt(tau / t)));
/** front after t in a knit: level, and rising against gravity (implicit form solved by bisection) */
export const washburn = (k, t) => k.wick * Math.sqrt(t);
export const rising = (k, t) => { const a = k.wick ** 2 / 2, b = a / k.rise; let lo = 0, hi = k.rise * (1 - 1e-9); for (let i = 0; i < 60; i++) { const h = (lo + hi) / 2; (-h - k.rise * Math.log(1 - h / k.rise)) / b < t ? lo = h : hi = h; } return lo; };
/** film running down a wall: mean speed (Nusselt), in-plane length of the ridge at its front, and the spacing of the fingers it breaks into (12 to 14 times that, Kondic & Diez 2001) */
export const nusselt = (h, l = INK, sin = 1) => RHO * G * sin * h * h / (3 * l.mu), ridge = (h, l = INK, sin = 1) => Math.cbrt(l.gamma * h / (RHO * G * sin)), FINGERS = [11.8, 2.6, 14];
/** front of a fixed volume A (m2 per metre of width) let go on a wall (Huppert 1982) */
export const huppert = (A, t, l = INK, sin = 1) => Math.cbrt(9 * A * A * RHO * G * sin * t / (4 * l.mu));

const f = (v) => { const s = String(v); return /[.e]/.test(s) ? s : s + '.'; };
/** the same laws for shaders. Lengths of water in micrometres, temperatures in degrees above the room */
export const airGLSL = /* glsl */`
  float csat(float T){ return 610.94*exp(17.625*T/(T + 243.04))/(461.5*(T + 273.15)); }
  // um/s given up by a wide wet surface that is dT warmer than the room; negative: dew
  float evaporation(float dT){ return ${f(AIR.D * 1e6 / AIR.layer / RHO)}*(csat(${f(AIR.T)} + dT) - ${f(AIR.RH * csat(AIR.T))}); }`;
