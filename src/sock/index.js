import { ss } from '../foot/layer.js';
import { makeThick, makeThin } from '../materials/index.js';
import { ankleCloth } from './ankle.js';

/**
 * What a foot can wear. A new sock is one entry: a baked tube, a thickness, an offset field and a material.
 *   t        fabric thickness, m             lift     how much it raises the foot: on the insole / on the bare floor
 *   slip     extra heel lift per shoe, deg   squeeze  [y, width, depth, y of the bulge, height]: the cuff biting into the calf
 *   indent   how far a strap sinks in, m     wrinkle  amplitude of the ankle folds, m
 *   toes     how much travel it leaves the toes, how far it ties them together, its thickness (foot/toes.js)
 */
export const SOCKS = {
  bare: { name: '裸足', t: 0, lift: [0, 0.0003], indent: 0.0002, wrinkle: 0 },
  thin: {
    name: '薄白丝', mesh: 'sockThin', t: 0.0003, lift: [0, 0.0003], indent: 0.0002, wrinkle: 0.0002, toes: { room: 0.85, tie: 0.50, t: 0.0003 }, rigidCalf: true, veil: true, squeeze: [0.520, 0.014, 0.0012, 0.541, 0.0008],
    material: makeThin,
    offset: ({ cols, t, y }) => (i) => { const r = i / cols | 0; return r < 2 ? t * r * 0.5 : t - 0.0010 * Math.exp(-(((y(i) - 0.520) / 0.014) ** 2)); },
  },
  thick: {
    name: '厚白袜', mesh: 'sockThick', t: 0.0024, lift: [0.0014, 0.0024], slip: { maryjane: 1.3, loafer: 0.4 } /* the pile springs back and eats part of the gap */, indent: 0.0008, wrinkle: 0.0005, toes: { room: 0.70, tie: 0.55, t: 0.0024 }, squeeze: [0.254, 0.022, 0.0016, 0.287, 0.0009],
    skinAbove: 0.250, material: makeThick, cloth: ankleCloth,
    // stiffness zones: tight ribbed cuff, softer slightly loose shaft, snug foot
    offset: ({ cols, t, y, along, cuff }) => (i) => { const r = i / cols | 0, v = along(i), e = r < 4 ? Math.sqrt(1 - (1 - r / 4) ** 2) : 1, cz = 1 - ss(cuff - 0.006, cuff + 0.006, v), loose = ss(cuff, cuff + 0.02, v) * ss(0.075, 0.16, y(i)); return e * t - 0.0004 * (1 - e) - 0.0012 * cz * e + 0.0016 * loose; },
  },
};

/** bind-pose offset of the skin under a sock: a veiled foot sits just inside the knit, and the cuff bites in. In a toe box the toes
 *  are pushed together and need room to stay under the knit; without a shoe they fill it */
export const skinOffset = (sock, bind, shod = true) => (i) => {
  const y = bind[i * 3 + 1], q = sock.squeeze; let o = sock.veil ? -0.00062 - (shod ? 0.0012 : 0.0002) * ss(0.156, 0.180, bind[i * 3 + 2]) * (y < 0.08) : 0;
  if (q) { o -= q[2] * Math.exp(-(((y - q[0]) / q[1]) ** 2)); o += q[4] * Math.exp(-(((y - q[3]) / 0.008) ** 2)); } return o;
};
