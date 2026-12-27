/**
 * Interactive analytical SDF stocking tears & tension-driven ladder propagation.
 * Inspired by FizzEat/stocking-tears-web (MIT): almond-shaped opening with curled elastic rim
 * and vertical needle-tapered ladders that grow when the knitted tube stretches during gait.
 */
const MAX_TEARS = 8;

export class Tears {
  constructor(tension, U) {
    this.tension = tension;
    this.U = U;
    this.list = [];
    this.send();
  }

  /** Create or widen an almond tear at knit turn `a` (0..1) and distance along tube `v` (m). */
  rip(a, v, rx = 0.0085, ry = 0.015) {
    a = ((a % 1) + 1) % 1;
    v = Math.max(0.03, Math.min(0.60, v));
    // If close to an existing tear, enlarge it instead of stacking duplicates
    for (const t of this.list) {
      let da = Math.abs(t.a - a);
      if (da > 0.5) da = 1 - da;
      if (da * 0.22 < t.rx + 0.014 && Math.abs(t.v - v) < t.ry + 0.018) {
        t.rx = Math.min(0.036, t.rx + rx * 0.55);
        t.ry = Math.min(0.055, t.ry + ry * 0.65);
        t.up = Math.max(0.025, Math.min(t.up, t.v - t.ry - 0.012));
        t.down = Math.min(0.61, Math.max(t.down, t.v + t.ry + 0.014));
        t.ladW = Math.min(0.0048, t.ladW + 0.0005);
        this.send();
        return t;
      }
    }
    if (this.list.length >= MAX_TEARS) this.list.shift();
    const tear = {
      a, v, rx, ry,
      up: Math.max(0.025, v - ry - 0.015),
      down: Math.min(0.61, v + ry + 0.018),
      ladW: 0.0018 + Math.random() * 0.0012,
      age: 0,
    };
    this.list.push(tear);
    this.send();
    return tear;
  }

  /** Clear/repair all tears on this leg. */
  clear() {
    this.list.length = 0;
    this.send();
  }

  /** Propagate ladders and gently open rips under live gait strain from Tension. */
  update(dt) {
    if (!this.list.length || !(dt > 0)) return;
    const ten = this.tension;
    const K = ten?.layer?.knit, cols = ten?.cols || 1, aArr = ten?.a, worn = ten?.worn;
    const rowOf = (v) => {
      if (!ten) return 0;
      let lo = ten.from, hi = ten.to - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (K[m * cols * 2 + 1] < v) lo = m + 1; else hi = m; }
      return lo;
    };
    for (const t of this.list) {
      t.age += dt;
      // Fast initial elastic snap-open over first 0.25 s, then slow creep driven by live tension
      const snap = t.age < 0.25 ? dt * 0.022 : 0;
      t.rx = Math.min(0.038, t.rx + snap * 0.55);
      t.ry = Math.min(0.058, t.ry + snap * 0.85);
      if (ten && aArr) {
        const c = Math.round(t.a * cols) % cols;
        const rUp = rowOf(t.up), rDn = rowOf(t.down);
        const sUp = aArr[(rUp * cols + c) * 2] * (0.55 + 0.45 * Math.min(1.3, (worn[rUp] || 1) / 1.4));
        const sDn = aArr[(rDn * cols + c) * 2] * (0.55 + 0.45 * Math.min(1.3, (worn[rDn] || 1) / 1.4));
        t.up = Math.max(0.028, t.up - dt * 0.08 * Math.max(0, Math.min(0.14, sUp - 0.99)) - snap * 1.4);
        t.down = Math.min(0.605, t.down + dt * 0.08 * Math.max(0, Math.min(0.14, sDn - 0.99)) + snap * 1.4);
      } else {
        t.up = Math.max(0.028, t.up - snap * 1.4);
        t.down = Math.min(0.605, t.down + snap * 1.4);
      }
    }
    this.send();
  }

  send() {
    this.U.uTearCount.value = this.list.length;
    for (let i = 0; i < MAX_TEARS; i++) {
      const t = this.list[i];
      if (t) {
        this.U.uTearData.value[i].set(t.a, t.v, t.rx, t.ry);
        this.U.uTearLad.value[i].set(t.up, t.down, t.ladW, Math.min(1, t.age * 4));
      } else {
        this.U.uTearData.value[i].set(0, 0, 0, 0);
        this.U.uTearLad.value[i].set(0, 0, 0, 0);
      }
    }
  }
}
