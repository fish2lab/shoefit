import { Vector3 } from 'three';
import { bendWeight } from '../foot/layer.js';

/**
 * Sound of what is on screen: soles on the floor, water, drops, rainbag plastic rustle, and buckle clasps.
 * Triggered physically from sole/footfall contact & stance loading, with matched cadence across shod, socked, and bare feet.
 */
const TAU = 2 * Math.PI, VARIANTS = 4;
const DOWN_SHOD = 0.0022, UP_SHOD = 0.0065;
const DOWN_BARE = 0.0055, UP_BARE = 0.0110;
const random = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** every sound as mono samples at rate sr: {name: [Float32Array per variant]} */
export function recipes(sr) {
  const rnd = random(5), make = (d, f) => { const x = new Float32Array(Math.round(d * sr)); for (let i = 0; i < x.length; i++) x[i] = f(i / sr, i); return x; };
  const noise = (d, lo, hi) => { const a = 1 - Math.exp(-TAU * hi / sr), b = 1 - Math.exp(-TAU * lo / sr); let p = 0, q = 0, r = 0; return make(d, () => { p += a * (rnd() * 2 - 1 - p); q += a * (p - q); r += b * (q - r); return (q - r) * 1.6; }); };
  const modes = (t, f, tau, amp, k) => f.reduce((s, v, i) => s + amp[i] * Math.sin(TAU * v * k * t) * Math.exp(-t / tau[i]), 0), onset = (t) => Math.min(1, t / 0.0008);
  const bubble = (x, at, f, tau, g) => { for (let i = Math.floor(at * sr), j = 0; i < x.length && j < tau * 6 * sr; i++, j++) { const t = j / sr; x[i] += g * Math.sin(TAU * f * (t + 1.6 * t * t)) * Math.exp(-t / tau) * Math.min(1, t / 0.001); } };
  const knock = (f, tau, amp, lo, hi, fall, hiss) => () => { const k = 0.96 + 0.08 * rnd(), n = noise(0.16, lo, hi); return make(0.16, (t, i) => (modes(t, f, tau, amp, k) + n[i] * Math.exp(-t / fall) * hiss) * onset(t)); };
  const spray = (d, count) => () => { const n = noise(d, 1400, 9000), x = make(d, (t, i) => n[i] * Math.exp(-t / (d * 0.22)) * Math.min(1, t / 0.004) * 0.5); for (let k = 0; k < count; k++) bubble(x, (0.01 + 0.6 * rnd()) * d, 500 + 1800 * rnd(), 0.016, 0.15 + 0.35 * rnd()); return x; };
  const clicks = (list) => () => { const n = noise(0.2, 1800, 9000), k = 0.98 + 0.04 * rnd(); return make(0.2, (t, i) => list.reduce((s, [at, g, f]) => (t < at ? s : s + g * (modes(t - at, [f, f * 1.83, f * 2.71], [0.010, 0.006, 0.004], [0.6, 0.35, 0.2], k) + n[i] * Math.exp(-(t - at) / 0.0015))), 0)); };
  const all = {
    // Warm stacked-heel leather/rubber click on polished studio floor (less hollow woodblock, richer natural transient)
    heel: knock([122, 285, 760, 1480], [0.022, 0.013, 0.007, 0.0038], [1.0, 0.65, 0.44, 0.24], 700, 4400, 0.0045, 1.55),
    // Crisper hard ceramic tile heel strike
    tileHeel: knock([165, 480, 1180, 2420], [0.020, 0.012, 0.0075, 0.004], [0.8, 0.72, 0.58, 0.34], 1100, 6200, 0.0035, 1.75),
    // Slightly brighter polymer heel click for crystal Mary Jane / amber Loafer
    crystalHeel: knock([150, 420, 1060, 2150], [0.022, 0.014, 0.008, 0.0045], [0.85, 0.70, 0.52, 0.28], 1000, 5600, 0.0038, 1.65),
    // Soft rolling forefoot leather/rubber sole placement
    toe: knock([96, 215, 520], [0.022, 0.011, 0.006], [0.85, 0.38, 0.16], 360, 2100, 0.012, 0.85),
    // Bare skin soft pad pat on smooth floor (subtle fleshy contact + micro-adhesion)
    barePat: knock([78, 158, 420], [0.028, 0.014, 0.006], [0.90, 0.42, 0.18], 280, 2400, 0.014, 0.85),
    // Sheer nylon stocking soft silky brush-pat
    thinPat: knock([74, 142], [0.026, 0.012], [0.75, 0.30], 500, 3200, 0.016, 0.95),
    // Thick cotton sock plush muffled thud
    thickPat: knock([68, 128], [0.032, 0.014], [1.0, 0.36], 180, 1200, 0.018, 0.55),
    // Glass pane resonance
    pane: knock([212, 548, 1240, 2310], [0.065, 0.040, 0.018, 0.009], [0.48, 0.34, 0.15, 0.06], 900, 4000, 0.0025, 0.25),
    // Subtle crinkled polyethylene rain-bag rustle during steps
    rustle: () => { const n = noise(0.18, 2200, 8800); return make(0.18, (t, i) => n[i] * Math.sin(Math.min(1, t / 0.16) * Math.PI) * (0.55 + 0.45 * Math.sin(t * 78)) * Math.exp(-t / 0.085)); },
    // Memory foam plush thump, fine sand crunch, thermal ice tap
    foam: knock([66, 118], [0.042, 0.018], [1.0, 0.32], 140, 800, 0.025, 0.45),
    sand: () => { const n = noise(0.16, 1800, 7400); return make(0.16, (t, i) => n[i] * Math.exp(-t / 0.042) * Math.min(1, t / 0.012)); },
    ice: knock([1180, 2360, 3840], [0.024, 0.014, 0.008], [0.65, 0.42, 0.22], 1400, 6800, 0.005, 0.7),
    splash: spray(0.5, 14), wet: spray(0.22, 4),
    drip: () => { const x = make(0.14, () => 0); bubble(x, 0, 900 + 700 * rnd(), 0.012, 0.8); bubble(x, 0.004, 210, 0.010, 0.4); return x; },
    open: clicks([[0, 0.5, 2300], [0.045, 0.9, 3100]]), close: clicks([[0, 0.4, 2900], [0.07, 1, 2100]]),
  };
  return Object.fromEntries(Object.entries(all).map(([k, f]) => [k, Array.from({ length: VARIANTS }, () => { const x = f(), top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1, end = Math.round(0.008 * sr); for (let i = 0; i < x.length; i++) x[i] *= 0.9 / top * Math.min(1, (x.length - 1 - i) / end); return x; })]));
}

/** the lowest points of what this leg stands on, rest space, under the heel and under the ball */
function zones(leg) {
  const bins = [Array(8), Array(8)], skins = leg.info ? ['sole', 'heel'].map((k) => leg.head.meshes[`${leg.meshKey || leg.shoe}.${k}`]) : [leg.outer.base];
  for (const { pos: P } of skins) for (let i = 0; i < P.length; i += 3) { const z = P[i + 2], g = z < 0.055 ? 0 : z > 0.115 ? 1 : -1; if (g < 0 || P[i + 1] > 0.022) continue; const b = Math.min(7, Math.max(0, Math.floor(g ? (z - 0.115) / 0.013 : (z + 0.02) / 0.0095))), o = bins[g][b]; if (!o || P[i + 1] < o.y) bins[g][b] = new Vector3(P[i], P[i + 1], z); }
  return bins.map((b) => ({ at: b.filter(Boolean).map((p) => ({ p, w: bendWeight(p.z, leg.M.z) })), y: null, down: true }));
}

/** What made a noise since the last call: [{name, gain, x}]. No audio in here, so scripts can check it. */
export class Listener {
  constructor() { this.v = new Vector3(); this.reset(); }
  reset() { this.legs = null; this.open = null; this.quiet = 0; }
  hear(act, S, dt, glass) {
    const out = [], { v } = this, key = act.legs.map((l) => l.shoe + l.foot + S.scene + S.substrate).join();
    if (this.key !== key || !this.legs || this.legs.some((q, i) => q.leg !== act.legs[i])) {
      this.key = key;
      this.legs = act.legs.filter((l) => l.outer).map((leg) => ({ leg, zones: zones(leg), loadDown: true, toeDone: true, cool: 0 }));
    }
    if (!(dt > 0)) return out;
    const isTile = S.scene === 'tile', isFoam = S.scene === 'foam', sub = S.substrate || 'foam';
    for (const L of this.legs) {
      const { leg, zones } = L;
      if (!leg.group.visible || leg.motion) continue;
      leg.yaw.updateWorldMatrix(true, false);
      L.cool = Math.max(0, L.cool - dt);

      // Compute lowest world y for heel (0) and forefoot (1)
      const ys = [Infinity, Infinity], xs = [0, 0], zs = [0, 0];
      zones.forEach((z, k) => {
        for (const { p, w } of z.at) { leg.toWorld(v.copy(p), w); if (v.y < ys[k]) { ys[k] = v.y; xs[k] = v.x; zs[k] = v.z; } }
      });

      const shod = !!leg.info;
      const wNow = leg.weight(leg.lastP ?? 0);

      // 1. Primary heel-strike detection:
      //    - Shod: exact outsole clearance crossing DOWN_SHOD OR stance GRF rising edge (eliminates missed steps in Stand/slow gait)
      //    - Unshod (bare / thin / thick): GRF stance onset (wNow > 0.08) synchronized with heel descent so bare/sock steps stay 100% on-beat with shod steps!
      const heelZ = zones[0];
      const heelFast = heelZ.y === null ? 0 : Math.max(0, (heelZ.y - ys[0]) / dt);
      const heelHit = shod
        ? (heelZ.y !== null && Math.abs(heelZ.y - ys[0]) < 0.06 && ys[0] < DOWN_SHOD && !heelZ.down)
        : ((!L.loadDown && wNow > 0.08 && ys[0] < 0.020) || (heelZ.y !== null && Math.abs(heelZ.y - ys[0]) < 0.06 && ys[0] < DOWN_BARE && !heelZ.down && wNow > 0.02));

      if (heelHit && L.cool <= 0) {
        heelZ.down = true;
        L.loadDown = true;
        L.toeDone = false;
        L.cool = 0.24; // prevent double-chatter within one step
        const g = Math.min(1, 0.36 + heelFast / 0.55);
        const x = xs[0];
        if (isFoam) {
          out.push({ name: sub === 'sand' ? 'sand' : sub === 'ice' ? 'ice' : 'foam', gain: g * (sub === 'ice' ? 0.32 : 0.42), x });
        } else if (shod) {
          const heelName = isTile ? 'tileHeel' : leg.Shoe.clear ? 'crystalHeel' : 'heel';
          out.push({ name: heelName, gain: g * 0.48, x });
          if (leg.Shoe.rainbag) out.push({ name: 'rustle', gain: g * 0.16, x });
        } else {
          const patName = leg.foot === 'bare' ? 'barePat' : leg.foot === 'thick' ? 'thickPat' : 'thinPat';
          out.push({ name: patName, gain: g * 0.38, x });
        }
        if (glass) out.push({ name: 'pane', gain: g * 0.24, x });
        if (act.water && act.water.at(zs[0], x, act.belt) > 0.3) out.push({ name: 'wet', gain: 0.24 * g, x });
      } else {
        if (ys[0] > (shod ? UP_SHOD : UP_BARE)) heelZ.down = false;
        else if (heelZ.y === null) heelZ.down = ys[0] < (shod ? DOWN_SHOD : DOWN_BARE);
        if (wNow < 0.02 && ys[0] > 0.008) L.loadDown = false;
      }

      // 2. Soft forefoot roll-down (only once per step, shortly after heel strike as ball settles onto floor)
      const toeZ = zones[1];
      const toeFast = toeZ.y === null ? 0 : Math.max(0, (toeZ.y - ys[1]) / dt);
      if (shod && !isFoam && !L.toeDone && L.cool < 0.17 && toeZ.y !== null && Math.abs(toeZ.y - ys[1]) < 0.05 && ys[1] < DOWN_SHOD + 0.0012 && !toeZ.down) {
        toeZ.down = true;
        L.toeDone = true;
        const g = Math.min(0.65, 0.20 + toeFast / 0.65);
        out.push({ name: 'toe', gain: g * 0.22, x: xs[1] });
        if (glass) out.push({ name: 'pane', gain: g * 0.10, x: xs[1] });
      } else if (ys[1] > UP_SHOD) {
        toeZ.down = false;
      } else if (toeZ.y === null) {
        toeZ.down = ys[1] < DOWN_SHOD;
      }

      heelZ.y = ys[0];
      toeZ.y = ys[1];
    }

    this.quiet -= dt;
    const hit = act.splash?.legs.reduce((m, l) => Math.max(m, l.hit), 0) || 0;
    if (hit > 0.5 && this.quiet <= 0) { this.quiet = 0.22; out.push({ name: 'splash', gain: Math.min(0.5, 0.14 + 0.03 * hit), x: 0 }); }
    for (const h of (act.drips || [act.drip]).flatMap((d) => d?.hits || [])) if (h.V > 5e-9) out.push({ name: 'drip', gain: Math.min(0.32, 0.12 * Math.cbrt(h.V / 1e-8)), x: h.p.x });
    const open = act.legs.some((l) => l.strap) ? !!S.open : null;
    if (this.open !== null && open !== null && open !== this.open) out.push({ name: open ? 'open' : 'close', gain: 0.38, x: 0 });
    this.open = open;
    return out;
  }
}

/** Plays them. A browser only lets this start from a click. */
export class Sound {
  constructor() { this.on = false; this.listener = new Listener(); this.turn = 0; }
  toggle() { this.on = !this.on; if (this.on) { this.start(); this.listener.reset(); this.ctx.resume().catch(() => {}); } else this.ctx?.suspend().catch(() => {}); return this.on; }
  setEnabled(on) { if (this.on !== !!on) this.toggle(); return this.on; }
  start() {
    if (this.ctx) return; const c = this.ctx = new AudioContext(), sr = c.sampleRate, buffer = (chs) => { const b = c.createBuffer(chs.length, chs[0].length, sr); chs.forEach((x, i) => b.copyToChannel(x, i)); return b; }; this.bank = Object.fromEntries(Object.entries(recipes(sr)).map(([k, l]) => [k, l.map((x) => buffer([x]))]));
    // a small hard room
    const rnd = random(9), tail = () => { let q = 0; const x = new Float32Array(Math.round(sr * 0.55)); for (let i = 0; i < x.length; i++) { const t = i / sr; q += 0.45 * (rnd() * 2 - 1 - q); x[i] = q * Math.exp(-t / 0.10) * Math.min(1, t / 0.012); } return x; }, room = c.createConvolver(); room.buffer = buffer([tail(), tail()]);
    this.out = c.createGain(); this.out.gain.value = 2.1; this.out.connect(c.createDynamicsCompressor()).connect(c.destination); this.send = c.createGain(); this.send.gain.value = 0.28; this.send.connect(room).connect(this.out);
  }
  play({ name, gain, x }, slow) {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    const c = this.ctx, list = this.bank[name]; if (!list) return;
    const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = list[this.turn++ % list.length]; s.playbackRate.value = slow; g.gain.value = gain; p.pan.value = Math.max(-0.55, Math.min(0.55, x * 2.5));
    s.connect(g).connect(p); p.connect(this.out); p.connect(this.send); s.start();
  }
  /** once a frame, after the scene has moved */
  update(act, S, dt, glass) { if (!this.on) return; for (const e of this.listener.hear(act, S, dt, glass)) this.play(e, Math.max(0.55, Math.min(1.15, S.speed)) ** 0.45); }
}
