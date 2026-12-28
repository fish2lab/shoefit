import { Vector3 } from 'three';
import { evalAnchor } from './strings.js';

const _p = new Vector3(), _n = new Vector3(), _q = new Vector3();

/** Supported shoe styles for the `命令穿上` / `命令脱下` dirty-wear workflow. */
export const COMMAND_SHOES = new Set(['maryjane', 'jelly']);

const emptyLoad = () => ({
  ml: 0, basinMl: 0,
  color: [0.985, 0.968, 0.925], opacity: 0.78, stringy: 0.95, slump: 0.54,
  deposits: [],
});

const emptyFoot = () => ({
  ml: 0, maxMl: 0,
  color: [0.985, 0.968, 0.925], opacity: 0.78, stringy: 0.95, slump: 0.54,
});

/** Find closest used vertex index on `leg.outer` near target shoe-rest `(tx, ty, tz)`. */
function findLegVertex(leg, tx, ty, tz) {
  const l = leg?.outer;
  if (!l?.bind || !l.used) return -1;
  const B = l.bind, used = l.used;
  let best = -1, bestD = 1e9;
  for (let i = 0; i < l.n; i++) {
    if (!used[i]) continue;
    const k = i * 3;
    const dx = B[k] - tx, dy = B[k + 1] - ty, dz = B[k + 2] - tz;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Find closest vertex index on a mesh geometry near local `(tx, ty, tz)`. */
function findMeshVertex(mesh, tx, ty, tz, minY = -1) {
  const pos = mesh?.geometry?.attributes?.position?.array;
  if (!pos) return -1;
  const n = pos.length / 3;
  let best = -1, bestD = 1e9;
  for (let i = 0; i < n; i++) {
    const k = i * 3, y = pos[k + 1];
    if (y < minY) continue;
    const dx = pos[k] - tx, dy = y - ty, dz = pos[k + 2] - tz;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/**
 * Dirty-shoe wear & removal physics controller (`命令穿上` / `命令脱下`):
 *  - Supports Mary Jane (`maryjane`) and Crystal Mary Jane (`jelly`).
 *  - Persists exact per-shoe liquid volume, tint, rheology (`slump`, `stringy`), and localized deposits across
 *    put-on / take-off transitions.
 *  - Putting on a soiled shoe (`onWear`): coats the foot/stocking & clear-shoe inner wall (`uMess` / `uMess2`),
 *    bridges viscous heel/instep/strap filaments (`strings`) scaled by `ml * stringy`, and squeezes excess
 *    volume (`ml >= 3.5 mL`) over the collar/vamp rim as 3D rivulets + floor/foam overflow puddles.
 *  - Taking off a soiled shoe (`onRemove`): restores remaining liquid back into the resting `TakenOffShoes`,
 *    pulls viscous foot-to-shoe & hanging toe/sole filaments, and preserves the wet/soiled coating on the bare
 *    or socked feet.
 *  - Stepping unshod onto Memory Foam / Sand / Ice (`act.foam`) or Tile/Studio floors (`act.damp` / `gel`)
 *    transfers progressively depleting colored wet 5-toe footprints & lift-off viscous filaments!
 */
export class ShoeMess {
  constructor() {
    this.shoeLoad = [emptyLoad(), emptyLoad()];
    this.footMess = [emptyFoot(), emptyFoot()];
    this.preferredShoe = 'maryjane';
    this._wasDown = [false, false];
    this._stepCool = [0, 0];
    this._pumpCool = [0, 0];
    this._dripCool = [0, 0];
    this._prevGap = [0, 0];
    this._soleIdx = [null, null];
  }

  get active() {
    return this.shoeLoad.some((s) => s.ml > 0.04) || this.footMess.some((f) => f.ml > 0.04);
  }

  /** Total liquid currently inside resting or worn shoes (mL) for UI feedback badge. */
  totalShoeMl(takenOff = null) {
    if (takenOff?.group?.visible && takenOff.pairs.length) {
      return takenOff.pairs.reduce((s, p) => s + (p.pool?.fillMl || 0), 0);
    }
    return this.shoeLoad.reduce((s, x) => s + x.ml, 0);
  }

  totalFootMl() {
    return this.footMess.reduce((s, x) => s + x.ml, 0);
  }

  /** Capture live liquid state from visible `TakenOffShoes` right before `命令穿上`. */
  captureFromTakenOff(takenOff) {
    if (!takenOff?.pairs?.length) return;
    const snap = takenOff.exportState();
    for (let i = 0; i < 2; i++) {
      this.shoeLoad[i] = snap[i] ? { ...snap[i], color: snap[i].color.slice(), deposits: snap[i].deposits.map((d) => ({ ...d })) } : emptyLoad();
    }
  }

  /** Push current foot & clear-shoe wall coating uniforms onto live `legs`. */
  applyUniforms(legs, shoeId) {
    const isClear = shoeId === 'jelly';
    const wearing = COMMAND_SHOES.has(shoeId);
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (!leg?.U) continue;
      const fm = this.footMess[i] || emptyFoot();
      const sl = this.shoeLoad[i] || emptyLoad();
      const footAmt = fm.ml > 0.03 ? Math.min(1, 0.24 + Math.pow(fm.ml / 7.5, 0.65) * 0.76) : 0;
      const reachY = 0.020 + Math.min(0.046, fm.ml * 0.0038);
      const wallAmt = (wearing && isClear && sl.ml > 0.12) ? Math.min(1, 0.22 + Math.pow(sl.ml / 12, 0.60) * 0.78) : 0;
      const col = fm.ml > sl.ml * 0.25 ? fm.color : sl.color;
      const opac = fm.ml > sl.ml * 0.25 ? fm.opacity : sl.opacity;
      const slump = fm.ml > sl.ml * 0.25 ? fm.slump : sl.slump;
      leg.U.uMess.value.set(col[0], col[1], col[2], footAmt);
      leg.U.uMess2.value.set(reachY, opac, slump, wallAmt);
    }
  }

  /** Triggered when the user clicks `命令穿上` (putting on dirty Mary Jane / Crystal Mary Jane). */
  onWear(legs, { shoeId, gel, strings, act, audio }) {
    this._soleIdx = [null, null];
    this._wasDown = [false, false];
    let maxMl = 0;

    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      const sl = this.shoeLoad[i];
      if (!leg || !sl || sl.ml <= 0.05) continue;
      maxMl = Math.max(maxMl, sl.ml);
      const total = sl.ml;

      // 1. Displace insole liquid onto the entering foot/stocking (socks absorb more than bare skin)
      const isSock = leg.foot === 'thin' || leg.foot === 'thick';
      const soakFrac = isSock ? 0.56 : 0.40;
      const capMl = isSock ? 10.0 : 6.0;
      const gained = Math.min(capMl - this.footMess[i].ml, total * soakFrac);
      if (gained > 0.02) {
        const prev = this.footMess[i].ml;
        const totF = prev + gained;
        const w = prev < 0.02 ? 1 : gained / totF;
        for (let c = 0; c < 3; c++) this.footMess[i].color[c] += (sl.color[c] - this.footMess[i].color[c]) * w;
        this.footMess[i].opacity = prev < 0.02 ? sl.opacity : this.footMess[i].opacity + (sl.opacity - this.footMess[i].opacity) * w;
        this.footMess[i].stringy = prev < 0.02 ? sl.stringy : this.footMess[i].stringy + (sl.stringy - this.footMess[i].stringy) * w;
        this.footMess[i].slump = prev < 0.02 ? sl.slump : this.footMess[i].slump + (sl.slump - this.footMess[i].slump) * w;
        this.footMess[i].ml = totF;
        this.footMess[i].maxMl = Math.max(this.footMess[i].maxMl, totF);
      }

      // Compute hydraulic squeeze-out overflow above the shoe cavity's ~3.5 mL interstitial capacity
      const overflowMl = Math.max(0, total - 3.5);
      // Remaining liquid trapped inside shoe cavity walls/insole
      const remainMl = Math.max(0.15, total - Math.max(0, gained) - overflowMl * 0.42);
      sl.ml = remainMl;
      sl.deposits.length = 0;

      // Wet active Soak canvas if present (ink / wet scenes)
      const legSoak = act?.soak?.leg === leg ? act.soak : act?.soaks?.find((s) => s?.leg === leg);
      if (legSoak) {
        for (let k = 0; k < 4; k++) {
          legSoak.splat(k * 0.25 + 0.1, 0.05 + k * 0.04, 0.018, Math.min(0.85, total * 0.14));
        }
      }

      const upper = leg.parts?.upper;
      const strap = leg.parts?.strap;

      // 2. Volume-scaled collar / vamp / heel rim OVERFLOW (`ml >= 3.5 mL`)
      if (overflowMl > 0.05 && upper && gel) {
        const rimTargets = [
          [0.032, 0.058, 0.088],  // lateral quarter rim
          [-0.030, 0.058, 0.082], // medial quarter rim
          [0.004, 0.046, 0.132],  // vamp throat front lip
          [0.018, 0.078, 0.024],  // lateral heel counter
          [-0.018, 0.076, 0.026], // medial heel counter
          [0.028, 0.052, 0.112],  // outer forefoot rim
          [-0.026, 0.052, 0.110], // inner forefoot rim
          [0.000, 0.082, 0.014],  // back heel rim
        ];
        const nRiv = Math.min(rimTargets.length, Math.max(1, Math.round(1 + overflowMl * 0.42)));
        for (let r = 0; r < nRiv; r++) {
          const [tx, ty, tz] = rimTargets[r];
          const vi = findMeshVertex(upper, tx, ty, tz, 0.032);
          if (vi < 0) continue;
          const anc = { type: 'part', leg, mesh: upper, idx: vi };
          gel.spawnCustomRivulet(anc, {
            color: sl.color, opacity: sl.opacity, slump: sl.slump, stringy: sl.stringy,
            length: 0.032 + Math.min(0.045, overflowMl * 0.0038) + Math.random() * 0.014,
            width: 0.0028 + Math.min(0.0022, overflowMl * 0.00018),
            sway: (Math.random() - 0.5) * 0.55,
            startProgress: 0.28,
          });
          // Heavy overflow drips straight onto the floor / memory foam around the shoe!
          if (overflowMl >= 4.5 && r < Math.min(4, Math.floor(overflowMl / 3.2))) {
            if (evalAnchor(anc, _p)) {
              const px = _p.x + (Math.random() - 0.5) * 0.018;
              const pz = _p.z + (Math.random() - 0.5) * 0.018;
              if (act?.foam) {
                act.foam.splatStain(px, pz, 0.018 + Math.min(0.022, overflowMl * 0.0012), sl.color, Math.min(0.9, 0.45 + overflowMl * 0.03));
              } else {
                gel.spawnFloorPuddle(new Vector3(px, 0.0004, pz), sl.color, sl.opacity, 0.014 + Math.min(0.018, overflowMl * 0.0011));
              }
            }
          }
        }
      }

      // 3. Volume- & rheology-scaled VISCOUS STRINGS bridging foot/stocking <-> shoe collar & strap (`ml >= 1.5 mL && stringy > 0.35`)
      if (total >= 1.5 && sl.stringy > 0.35 && strings && upper) {
        const pairs = [
          // [legTarget, shoeMesh, shoeTarget, sag]
          [[0.000, 0.072, 0.018], upper, [0.000, 0.080, 0.010], 0.008],   // heel lift gap
          [[0.022, 0.064, 0.082], upper, [0.032, 0.058, 0.085], 0.009],   // outer quarter rim
          [[-0.020, 0.064, 0.080], upper, [-0.030, 0.058, 0.082], 0.009], // inner quarter rim
          [[0.002, 0.056, 0.118], upper, [0.002, 0.044, 0.132], 0.010],   // vamp throat
          [[0.008, 0.068, 0.066], strap || upper, [0.010, 0.078, 0.066], 0.012], // Mary Jane strap
          [[-0.014, 0.072, 0.030], upper, [-0.022, 0.076, 0.024], 0.009], // medial heel gap
          [[0.014, 0.072, 0.030], upper, [0.022, 0.076, 0.024], 0.009],   // lateral heel gap
        ];
        const nStr = Math.min(pairs.length, Math.max(1, Math.round(1 + (total - 1.5) * 0.45 * sl.stringy)));
        for (let s = 0; s < nStr; s++) {
          const [lt, sm, st, sag] = pairs[s];
          const li = findLegVertex(leg, lt[0], lt[1], lt[2]);
          const si = findMeshVertex(sm, st[0], st[1], st[2], 0.025);
          if (li < 0 || si < 0) continue;
          const aLeg = { type: 'leg', leg, layer: leg.outer, idx: li };
          const aShoe = { type: 'part', leg, mesh: sm, idx: si };
          strings.spawn(aLeg, aShoe, {
            color: sl.color, opacity: Math.min(0.90, sl.opacity + 0.12),
            radius: 0.0014 + Math.min(0.0010, total * 0.00008),
            maxLen: 0.11, sag: sag * 1.15, life: 18,
          });
        }
      }
    }

    this.applyUniforms(legs, shoeId);
    if (audio) {
      if (maxMl > 0.15) (audio.squelch ? audio.squelch(Math.min(1, 0.38 + maxMl * 0.07)) : audio.splat(Math.min(1, 0.35 + maxMl * 0.06)));
      audio.buckle(true);
    }
  }

  /** Spawn stretching heel-gap & collar filaments as the heel peels upward inside a dirty shoe (during `命令脱下` / `命令踩挤`). */
  spawnPeelStrings(leg, idx, { strings, gel, audio, squeezeRim = false } = {}) {
    const sl = this.shoeLoad[idx];
    const fm = this.footMess[idx];
    const ml = Math.max(sl?.ml || 0, fm?.ml || 0);
    if (!leg?.parts?.upper || ml < 0.8) return;
    const src = (sl?.ml || 0) >= (fm?.ml || 0) ? sl : fm;
    const upper = leg.parts.upper;
    if (src.stringy > 0.30 && strings) {
      const pairs = [
        [[0.000, 0.068, 0.016], upper, [0.000, 0.078, 0.010], 0.008],
        [[0.018, 0.064, 0.036], upper, [0.026, 0.070, 0.030], 0.009],
        [[-0.018, 0.064, 0.036], upper, [-0.026, 0.070, 0.030], 0.009],
        [[0.014, 0.058, 0.088], upper, [0.028, 0.056, 0.088], 0.010],
      ];
      const n = Math.min(pairs.length, Math.max(1, Math.round(1 + ml * 0.35 * src.stringy)));
      for (let k = 0; k < n; k++) {
        const [lt, sm, st, sag] = pairs[k];
        const li = findLegVertex(leg, lt[0], lt[1], lt[2]);
        const si = findMeshVertex(sm, st[0], st[1], st[2], 0.028);
        if (li < 0 || si < 0) continue;
        strings.spawn(
          { type: 'leg', leg, layer: leg.outer, idx: li },
          { type: 'part', leg, mesh: sm, idx: si },
          { color: src.color, opacity: Math.min(0.90, src.opacity + 0.10), radius: 0.0012 + Math.min(0.0008, ml * 0.00007), maxLen: 0.12, sag, life: 9 },
        );
      }
    }
    if (squeezeRim && ml >= 2.2 && gel) {
      const sideSign = Math.random() < 0.5 ? 1 : -1;
      const si = findMeshVertex(upper, sideSign * 0.030, 0.058, 0.082 + Math.random() * 0.03, 0.034);
      if (si >= 0) {
        gel.spawnCustomRivulet({ type: 'part', leg, mesh: upper, idx: si }, {
          color: src.color, opacity: src.opacity, slump: src.slump, stringy: src.stringy,
          length: 0.032 + Math.min(0.035, ml * 0.003), width: 0.0026 + Math.min(0.0014, ml * 0.00014),
          sway: (Math.random() - 0.5) * 0.45, startProgress: 0.25,
        });
      }
    }
    if (audio) (audio.squelch ? audio.squelch(Math.min(1, 0.32 + ml * 0.06)) : audio.splat(0.55));
  }

  /** Triggered when the user clicks `命令脱下` (taking off dirty Mary Jane / Crystal Mary Jane). */
  onRemove(legs, { gel, strings, takenOff, act, audio }) {
    this._soleIdx = [null, null];
    this._wasDown = [false, false];

    // 1. Restore leftover cavity liquid back into resting TakenOffShoes so they stay visibly dirty on the floor!
    if (takenOff) {
      takenOff.importState(this.shoeLoad);
      takenOff.update(1 / 60, { drying: false, fog: 0.42 });
    }

    let maxMl = 0;
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      const fm = this.footMess[i];
      if (!leg || !fm || fm.ml <= 0.05) continue;
      maxMl = Math.max(maxMl, fm.ml);

      // Clinging 3D viscous rivulets & beads on the freshly unshod toes, instep, and heel!
      if (gel) {
        const footSpots = [
          [0.004, 0.036, 0.145],  // instep/forefoot
          [-0.016, 0.022, 0.185], // big toe
          [0.018, 0.024, 0.165],  // outer toes
          [0.002, 0.042, 0.025],  // heel side
        ];
        const nRiv = Math.min(footSpots.length, Math.max(1, Math.round(1 + fm.ml * 0.35)));
        for (let r = 0; r < nRiv; r++) {
          const [tx, ty, tz] = footSpots[r];
          const vi = findLegVertex(leg, tx, ty, tz);
          if (vi < 0) continue;
          gel.spawnCustomRivulet({ type: 'leg', leg, layer: leg.outer, idx: vi }, {
            color: fm.color, opacity: fm.opacity, slump: fm.slump, stringy: fm.stringy,
            length: 0.028 + Math.min(0.032, fm.ml * 0.0035),
            width: 0.0024 + Math.min(0.0016, fm.ml * 0.00018),
            sway: (Math.random() - 0.5) * 0.45,
            startProgress: 0.32,
          });
        }
      }

      // Pull-off VISCOUS STRINGS between the unshod dirty foot and the kicked-off shoe (plus hanging toe/sole pendants!)
      if (fm.ml >= 1.2 && fm.stringy > 0.35 && strings) {
        const pair = takenOff?.group?.visible ? takenOff.pairs[i] : null;
        const shoeMesh = pair?.parts?.strap || pair?.parts?.upper || null;
        const footPts = [
          [0.000, 0.010, 0.035],  // heel underside
          [0.002, 0.010, 0.115],  // arch underside
          [-0.014, 0.012, 0.185], // big toe pad
          [0.016, 0.012, 0.165],  // outer ball
        ];
        const nPend = Math.min(footPts.length, Math.max(1, Math.round(1 + (fm.ml - 1.0) * 0.45 * fm.stringy)));
        for (let k = 0; k < nPend; k++) {
          const [tx, ty, tz] = footPts[k];
          const li = findLegVertex(leg, tx, ty, tz);
          if (li < 0) continue;
          const fAnc = { type: 'leg', leg, layer: leg.outer, idx: li };
          let bridged = false;
          if (shoeMesh && evalAnchor(fAnc, _p)) {
            const si = findMeshVertex(shoeMesh, 0, 0.055, 0.085, 0.025);
            if (si >= 0) {
              const sAnc = { type: 'mesh', mesh: shoeMesh, idx: si };
              if (evalAnchor(sAnc, _q) && _p.distanceTo(_q) < 0.34) {
                strings.spawn(fAnc, sAnc, {
                  color: fm.color, opacity: Math.min(0.88, fm.opacity + 0.08),
                  radius: 0.0012 + Math.min(0.0010, fm.ml * 0.00010),
                  maxLen: 0.38, sag: 0.024, life: 12,
                });
                bridged = true;
              }
            }
          }
          if (!bridged && evalAnchor(fAnc, _p) && _p.y > 0.022) {
            strings.spawnPendant(fAnc, {
              color: fm.color, opacity: Math.min(0.88, fm.opacity + 0.08),
              radius: 0.0014 + Math.min(0.0009, fm.ml * 0.00008),
              length: 0.024 + Math.min(0.036, fm.ml * 0.004),
              life: 14,
            });
          }
        }
      }
    }

    this.applyUniforms(legs, 'none');
    if (audio) {
      if (maxMl > 0.15) (audio.squelch ? audio.squelch(Math.min(0.95, 0.34 + maxMl * 0.06)) : audio.splat(Math.min(0.95, 0.30 + maxMl * 0.05)));
      audio.buckle(false);
    }
  }

  /** Cache sole/heel/ball/toe vertex indices for a leg (used to track ground contact & lift-off strings). */
  _ensureSoleIdx(i, leg) {
    if (this._soleIdx[i]?.leg === leg && this._soleIdx[i]?.layer === leg.outer) return this._soleIdx[i];
    const pts = {
      leg, layer: leg.outer,
      heel: findLegVertex(leg, 0.000, 0.004, 0.028),
      ball: findLegVertex(leg, 0.000, 0.004, 0.145),
      toe:  findLegVertex(leg, -0.015, 0.006, 0.192),
    };
    this._soleIdx[i] = pts;
    return pts;
  }

  /** Per-frame dynamic dirty-wear & ground/foam transfer update. */
  update(dt, { legs, S, act, gel, strings, takenOff }) {
    if (!this.active || !legs?.length) return;
    const h = Math.min(Math.max(dt, 1e-4), 0.05);
    const wearing = COMMAND_SHOES.has(S.shoe);

    // 1. Wearing dirty Mary Jane / Crystal Mary Jane: heel-slip pumping squeezes extra rim beads & heel-gap filaments
    if (wearing) {
      for (let i = 0; i < legs.length; i++) {
        const leg = legs[i], sl = this.shoeLoad[i];
        if (!leg || !sl || sl.ml <= 0.5) continue;
        this._pumpCool[i] = Math.max(0, this._pumpCool[i] - h);
        const gap = leg.heelGap ? leg.heelGap() : 0;
        const rising = gap > 0.0055 && this._prevGap[i] <= 0.0055;
        this._prevGap[i] = gap;
        if (rising && this._pumpCool[i] <= 0 && leg.parts?.upper) {
          this._pumpCool[i] = 1.6;
          if (sl.stringy > 0.35 && strings && sl.ml >= 1.5) {
            const li = findLegVertex(leg, 0, 0.068, 0.016);
            const si = findMeshVertex(leg.parts.upper, 0, 0.078, 0.010, 0.04);
            if (li >= 0 && si >= 0) {
              strings.spawn(
                { type: 'leg', leg, layer: leg.outer, idx: li },
                { type: 'part', leg, mesh: leg.parts.upper, idx: si },
                { color: sl.color, opacity: Math.min(0.88, sl.opacity + 0.08), radius: 0.0011, maxLen: 0.09, sag: 0.007, life: 8 },
              );
            }
          }
          if (sl.ml >= 5.5 && gel) {
            const si = findMeshVertex(leg.parts.upper, (Math.random() < 0.5 ? 1 : -1) * 0.028, 0.060, 0.075, 0.035);
            if (si >= 0) {
              gel.spawnCustomRivulet({ type: 'part', leg, mesh: leg.parts.upper, idx: si }, {
                color: sl.color, opacity: sl.opacity, slump: sl.slump, stringy: sl.stringy,
                length: 0.035, width: 0.0028, sway: (Math.random() - 0.5) * 0.4,
              });
              sl.ml = Math.max(0.5, sl.ml - 0.45);
            }
          }
        }
      }
      this.applyUniforms(legs, S.shoe);
      return;
    }

    // 2. Unshod (`S.shoe === 'none'`) after taking off dirty shoes: stain Memory Foam / Sand / Ice & Tile / Floor + pull lift-off strings!
    if (S.shoe !== 'none') return;

    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i], fm = this.footMess[i];
      if (!leg || !fm || fm.ml <= 0.04) {
        if (act?.foam) act.foam.setFootStain(i, [0, 0, 0], 0, leg?.root?.position?.x || 0);
        continue;
      }
      this._stepCool[i] = Math.max(0, this._stepCool[i] - h);
      this._dripCool[i] = Math.max(0, this._dripCool[i] - h);

      const idx = this._ensureSoleIdx(i, leg);
      const aHeel = idx.heel >= 0 ? { type: 'leg', leg, layer: leg.outer, idx: idx.heel } : null;
      const aBall = idx.ball >= 0 ? { type: 'leg', leg, layer: leg.outer, idx: idx.ball } : null;
      const aToe  = idx.toe  >= 0 ? { type: 'leg', leg, layer: leg.outer, idx: idx.toe  } : null;

      let minY = 9, footX = 0, contactAnc = null, contactPos = null;
      for (const a of [aHeel, aBall, aToe]) {
        if (a && evalAnchor(a, _p)) {
          footX = _p.x;
          if (_p.y < minY) { minY = _p.y; contactAnc = a; contactPos = _p.clone(); }
        }
      }

      const touchThresh = act?.foam ? 0.015 : 0.0085;
      const isDown = minY < touchThresh;

      // (a) Memory Foam / Fine Sand / Thermal Ice: real GPU 5-toe footprint stain transfer!
      if (act?.foam) {
        const strength = isDown ? Math.min(1.0, 0.25 + (fm.ml / 4.5) * 0.75) : 0;
        act.foam.setFootStain(i, fm.color, strength, footX);
        if (isDown) {
          // Gradually deplete footMess as liquid absorbs into the foam/sand (lasts ~4-6 full steps!)
          fm.ml = Math.max(0, fm.ml - h * (0.28 + 0.14 * fm.slump));
        }
      }

      // (b) Hard floor (`tile` / `walk` / `wet`): stamp volume-scaled glossy puddles/smears at heel, ball & toes on landing!
      if (isDown && !this._wasDown[i] && this._stepCool[i] <= 0 && !act?.foam) {
        this._stepCool[i] = 0.55;
        if (act?.damp?.wets?.[i]) {
          act.damp.wets[i].value = Math.min(2.8, 0.8 + fm.ml * 0.32);
        }
        if (gel) {
          const printPts = [aHeel, aBall, aToe];
          const radScale = Math.min(1.0, 0.38 + fm.ml * 0.08);
          for (const a of printPts) {
            if (a && evalAnchor(a, _p) && _p.y < 0.022) {
              const ox = (Math.random() - 0.5) * 0.008, oz = (Math.random() - 0.5) * 0.008;
              gel.spawnFloorPuddle(new Vector3(_p.x + ox, 0.0004, _p.z + oz), fm.color, Math.min(0.76, fm.opacity * 0.82), 0.0085 * radScale + Math.random() * 0.0035);
            }
          }
        }
        fm.ml = Math.max(0, fm.ml - Math.min(fm.ml * 0.26, 0.65));
      }

      // (c) Sticky LIFT-OFF STRINGS stretching from the freshly stained foam/floor footprint up to the lifting sole/toes!
      if (!isDown && this._wasDown[i] && fm.ml >= 1.1 && fm.stringy > 0.35 && strings) {
        const liftAnchors = [aToe, aBall, aHeel].filter(Boolean);
        const nLift = Math.min(liftAnchors.length, Math.max(1, Math.round(1 + fm.ml * 0.30 * fm.stringy)));
        for (let k = 0; k < nLift; k++) {
          const a = liftAnchors[k];
          if (!evalAnchor(a, _p)) continue;
          const floorY = act?.foam ? 0.006 : 0.0006;
          const gAnc = { type: 'world', pos: new Vector3(_p.x, floorY, _p.z), normal: new Vector3(0, 1, 0), scrolls: (act?.belt || 0) > 0 };
          strings.spawn(a, gAnc, {
            color: fm.color, opacity: Math.min(0.88, fm.opacity + 0.08),
            radius: 0.0011 + Math.min(0.0009, fm.ml * 0.00009),
            maxLen: 0.14, sag: 0.010, life: 6.5,
          });
        }
        if (act?.foam && contactPos && fm.ml >= 2.2) {
          act.foam.splatStain(contactPos.x, contactPos.z, 0.018, fm.color, Math.min(0.85, 0.30 + fm.ml * 0.08));
        }
      }

      // (d) Hanging unshod dirty feet (`seat` / `ink`): occasional viscous drip pendants off sole/toes!
      if (minY > 0.10 && fm.ml >= 2.2 && fm.stringy > 0.35 && this._dripCool[i] <= 0 && strings && contactAnc) {
        this._dripCool[i] = 2.8 + Math.random() * 1.8;
        strings.spawnPendant(contactAnc, {
          color: fm.color, opacity: Math.min(0.88, fm.opacity + 0.08),
          radius: 0.0013 + Math.min(0.0008, fm.ml * 0.00008),
          length: 0.026 + Math.min(0.032, fm.ml * 0.0035),
          life: 11,
        });
        fm.ml = Math.max(0, fm.ml - 0.25);
      }

      this._wasDown[i] = isDown;
    }

    this.applyUniforms(legs, 'none');
  }

  clear(legs = [], act = null) {
    this.shoeLoad = [emptyLoad(), emptyLoad()];
    this.footMess = [emptyFoot(), emptyFoot()];
    this._wasDown = [false, false];
    this._soleIdx = [null, null];
    act?.foam?.clearStain?.();
    if (legs?.length) this.applyUniforms(legs, 'none');
  }
}
