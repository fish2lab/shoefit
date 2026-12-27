import { ss } from '../foot/layer.js';
import { makeThick, makeThin } from '../materials/index.js';
import { ankleCloth } from './ankle.js';
import { cuffBite } from './cuff.js';

/**
 * What a foot can wear. A new sock is one entry: a baked tube, a thickness, an offset field and a material.
 *   t        fabric thickness, m             lift     how much it raises the foot: on the insole / on the bare floor
 *   slip     extra heel lift per shoe, deg   band     the elastic band and the flesh under it, see cuff.js
 *   indent   how far a strap sinks in, m     wrinkle  amplitude of the ankle folds, m
 *   toes     how much travel it leaves the toes, how far it ties them together, its thickness (foot/toes.js)
 */
export const SOCKS = {
  bare: { name: '裸足', t: 0, lift: [0, 0.0003], indent: 0.0002, wrinkle: 0 },
  thin: {
    name: '薄白丝', mesh: 'sockThin', t: 0.0002, lift: [0, 0.0002], indent: 0.0002, wrinkle: 0.0002, toes: { room: 0.85, tie: 0.50, t: 0.0003 }, rigidCalf: true, veil: true, band: { at: 0.520, width: 0.014, lip: 0.021, girth: 0.235, modulus: 160, soft: 15, hard: 24 },
    material: makeThin,
    offset: ({ cols, t, bite }) => (i) => { const r = i / cols | 0; return r < 2 ? t * r * 0.5 : t + Math.min(0, bite(i)); },
  },
  thick: {
    name: '厚白袜', mesh: 'sockThick', t: 0.0024, lift: [0.0014, 0.0024], slip: { maryjane: 1.3, loafer: 0.4 } /* the pile springs back and eats part of the gap */, indent: 0.0008, wrinkle: 0.0005, toes: { room: 0.70, tie: 0.55, t: 0.0024 }, band: { at: 0.266, width: 0.020, lip: 0.026, girth: 0.176, modulus: 170, soft: 25, hard: 90 },
    skinAbove: 0.250, material: makeThick, cloth: ankleCloth,
    // stiffness zones: tight ribbed cuff, softer slightly loose shaft, snug foot. The rim is rolled: half a thickness out at the edge, the inner wall (shell.js) closes it
    offset: ({ cols, t, y, along, cuff, bite }) => (i) => { const r = i / cols | 0, z = ribs(along(i), y(i), cuff), wall = t * z.wall, e = r < 4 ? 0.5 + 0.5 * Math.sqrt(1 - (1 - r / 4) ** 2) : 1; return e * wall + z.loose + Math.min(0, bite(i)); },
  },
};

/** the thick sock's knit by zone. v: distance from the rim, y: height. wall: thickness against `t`, stiff: against the shaft, loose: how far it stands off, m */
export function ribs(v, y, cuff) { const c = 1 - ss(cuff - 0.006, cuff + 0.006, v), foot = 1 - ss(0.060, 0.090, y); return { wall: 1 - 0.40 * c, stiff: 1 + 1.8 * c + 0.5 * foot, loose: 0.0016 * ss(cuff, cuff + 0.02, v) * ss(0.075, 0.16, y) }; }
/** the band of a sock on this leg, or null */
export const biteOf = (sock, bind) => (sock.band ? cuffBite(sock.band, bind) : null);

/** bind-pose offset of the skin under a sock: a veiled foot sits just inside the knit, and the cuff bites in. In a toe box the toes
 *  are pushed together and need room to stay under the knit; without a shoe they fill it */
export const skinOffset = (sock, bind, shod = true, bite = null) => (i) => {
  const y = bind[i * 3 + 1], o = sock.veil ? -0.00062 - (shod ? 0.0012 : 0.0002) * ss(0.156, 0.180, bind[i * 3 + 2]) * (y < 0.08) : 0; return bite ? o + bite.at(bind[i * 3], y, bind[i * 3 + 2]) : o;
};
