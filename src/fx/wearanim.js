import { Matrix4, Quaternion, Vector3 } from 'three';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const smoother = (x) => { const t = clamp01(x); return t * t * t * (t * (t * 6 - 15) + 10); };
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);

const _m = new Matrix4(), _s = new Matrix4(), _p = new Vector3(), _q = new Quaternion(), _sc = new Vector3();

/** Extract exact rigid world `{ pos, quat }` of a `Leg.root` with its mirror scale `side` factored out,
 *  so a `TakenOffShoes` pair (`scale.x = side`) placed at `{ pos, quat }` matches `leg.root.matrixWorld` bit-for-bit! */
function legRigidPose(leg, outPos, outQuat) {
  leg.group.updateMatrixWorld(true);
  _s.makeScale(leg.side, 1, 1);
  _m.multiplyMatrices(leg.root.matrixWorld, _s);
  _m.decompose(outPos, outQuat, _sc);
}

/**
 * Choreographed multi-stage physical animation controller for:
 *  - `wear`   (`命令穿上`): reluctant toe curl -> lift & point toes over opening -> slide into shoe ->
 *                           seamless zero-pop handoff at high heel-slip -> staggered heel squish into liquid ->
 *                           rim overflow + strings + buckle clasp -> settle!
 *  - `remove` (`命令脱下`): unbuckle -> staggered heel peel upward pulling viscous heel-gap strings ->
 *                           seamless zero-pop handoff leaving shoes right beneath feet -> lift & pull back
 *                           stretching long foot-to-shoe strings while shoes glide cleanly aside ->
 *                           wet foot plants onto floor/foam/mirror stamping stained prints!
 *  - `squish` (`命令踩挤`): rhythmic double heel-pump + toe-squirm pulse inside Mary Jane / Crystal Mary Jane,
 *                           pumping inner squished liquid, rim beads, heel-gap strings & wet squelch!
 *  - `pose`   (`命令抬脚`): lift & angle the unshod foot gracefully toward the camera/mirror, fanning & curling
 *                           all 5 toes (and stretching sticky lift-off threads off stained foam/tile)!
 */
export class WearAnimator {
  constructor() {
    this.job = null;
  }

  get active() { return !!this.job; }
  get mode() { return this.job?.mode || null; }

  /** Cancel any in-flight sequence cleanly (e.g. on scene switch or manual scrub). */
  cancel(legs = []) {
    if (!this.job) return;
    for (const l of legs || []) if (l) l.anim = null;
    this.job = null;
  }

  /** Start `命令穿上` choreography (~1.85 s). */
  startWear({
    legs, takenOff, sceneId, targetShoe, dirtyMl = 0, keepOpen = false,
    onSwapToWorn, onSquish, onBuckle, onDone,
  }) {
    this.cancel(legs);
    const seated = sceneId === 'seat' || sceneId === 'ink';
    const shoeStart = [0, 1].map((i) => {
      const g = takenOff?.pairs?.[i]?.group;
      if (g) {
        g.updateMatrixWorld(true);
        return { pos: g.position.clone(), quat: g.quaternion.clone() };
      }
      const r = takenOff?.restPose?.(sceneId)?.[i] || { x: -0.25, y: 0, z: 0, ry: 0 };
      return { pos: new Vector3(r.x, r.y, r.z), quat: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), r.ry) };
    });
    const shoeTarget = [0, 1].map((i) => {
      const pos = new Vector3(), quat = new Quaternion();
      if (legs?.[i]) legRigidPose(legs[i], pos, quat);
      if (!seated) pos.y = sceneId === 'foam' ? 0.006 : 0;
      return { pos, quat };
    });

    this.job = {
      mode: 'wear',
      t: 0, dur: 1.85,
      sceneId, seated, targetShoe, dirtyMl, keepOpen,
      shoeStart, shoeTarget,
      opened: false, swapped: false,
      squished: [false, false],
      buckled: [false, false],
      onSwapToWorn, onSquish, onBuckle, onDone,
    };
  }

  /** Start `命令脱下` choreography (~1.75 s). */
  startRemove({
    legs, takenOff, sceneId, dirtyMl = 0,
    onUnbuckle, onPeel, onSwapToBare, onAfterSwapToBare, onPlant, onDone,
  }) {
    this.cancel(legs);
    const seated = sceneId === 'seat' || sceneId === 'ink';
    const rest = takenOff?.restPose?.(sceneId) || [{ x: -0.25, y: 0, z: 0.05, ry: 0.16 }, { x: -0.35, y: 0, z: -0.05, ry: 0.04 }];
    const shoeEnd = rest.map((r) => ({
      pos: new Vector3(r.x, r.y, r.z),
      quat: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), r.ry),
    }));

    this.job = {
      mode: 'remove',
      t: 0, dur: 1.75,
      sceneId, seated, dirtyMl,
      shoeStart: null, shoeEnd,
      unbuckled: [false, false],
      peeled: [false, false],
      swapped: false,
      planted: [false, false],
      onUnbuckle, onPeel, onSwapToBare, onAfterSwapToBare, onPlant, onDone,
    };
  }

  /** Start `命令踩挤` (double heel-pump + toe-squirm inside worn Mary Jane / Crystal Mary Jane, ~1.60 s). */
  startSquish({ legs, dirtyMl = 0, onPulse, onDone }) {
    this.cancel(legs);
    this.job = {
      mode: 'squish',
      t: 0, dur: 1.60,
      dirtyMl,
      pulsed: [false, false, false],
      onPulse, onDone,
    };
  }

  /** Start `命令抬脚` (gracefully lift & angle unshod foot to showcase sole/toes + fan/curl, ~2.15 s). */
  startPose({ legs, sceneId, onLift, onPlant, onDone }) {
    this.cancel(legs);
    this.job = {
      mode: 'pose',
      t: 0, dur: 2.15,
      sceneId, seated: sceneId === 'seat' || sceneId === 'ink',
      lifted: false, planted: false,
      onLift, onPlant, onDone,
    };
  }

  /** Advance active animation one step; call right BEFORE `act.update(dt)` so `leg.anim` takes effect this frame! */
  update(dt, { legs, takenOff, S }) {
    const j = this.job;
    if (!j) return;
    const h = Math.min(Math.max(dt, 1e-4), 0.04);
    j.t += h;
    const u = clamp01(j.t / j.dur);

    if (j.mode === 'wear') this._stepWear(j, u, legs, takenOff, S);
    else if (j.mode === 'remove') this._stepRemove(j, u, legs, takenOff, S);
    else if (j.mode === 'squish') this._stepSquish(j, u, legs);
    else if (j.mode === 'pose') this._stepPose(j, u, legs);

    if (u >= 1) {
      for (const l of legs || []) if (l) l.anim = null;
      const done = j.onDone;
      this.job = null;
      done?.();
    }
  }

  _stepWear(j, u, legs, takenOff, S) {
    // Open straps on resting shoes right at launch
    if (!j.opened && u >= 0.03) {
      j.opened = true;
      takenOff?.setOpen(true);
      j.onBuckle?.(false);
    }

    if (u < 0.50) {
      // Phase 1: resting shoes glide into alignment under feet while feet stay lifted & pulled BACK behind the collar,
      // then slide diagonally forward-down into the open throat (NEVER cutting through the closed vamp roof!).
      const moveK = smoother(u / 0.36);
      if (takenOff?.pairs?.length >= 2) {
        for (let i = 0; i < 2; i++) {
          const g = takenOff.pairs[i].group;
          if (j.seated && legs?.[i]) {
            legRigidPose(legs[i], _p, _q);
            j.shoeTarget[i].pos.copy(_p);
            j.shoeTarget[i].quat.copy(_q);
          }
          g.position.lerpVectors(j.shoeStart[i].pos, j.shoeTarget[i].pos, moveK);
          if (j.seated) g.position.y += Math.sin(moveK * Math.PI) * 0.035;
          g.quaternion.slerpQuaternions(j.shoeStart[i].quat, j.shoeTarget[i].quat, moveK);
        }
        takenOff.group.updateMatrixWorld(true);
      }

      const shyCurl = j.dirtyMl >= 0.5 ? 0.62 : 0.22;
      for (let i = 0; i < (legs?.length || 0); i++) {
        const leg = legs[i];
        if (!leg) continue;
        const lag = i * 0.06;
        const li = clamp01((u - lag) / (0.50 - lag));
        // 0..0.46: lift high & draw heel/foot backward behind collar; 0.46..1.0: slide diagonally along the open throat into the vamp!
        const liftUp = smoother(li / 0.44);
        const slideIn = smoother((li - 0.44) / 0.56);
        const clearH = liftUp * (1 - slideIn * 0.88);
        const backZ = liftUp * (1 - slideIn);
        const curlWave = shyCurl * Math.sin(clamp01(li * 1.15) * Math.PI) + (j.dirtyMl >= 2 ? 0.16 * Math.sin(u * 26 + i * 2) : 0);
        if (j.seated) {
          leg.anim = {
            dy: clearH * 0.060,
            dzLocal: -backZ * 0.070,
            pitch: liftUp * (0.28 - slideIn * 0.08),
            shank: -clearH * 0.14,
            unweight: 1,
            toeOverride: { toe: [curlWave * 0.9, curlWave, curlWave * 1.05, curlWave * 0.95, curlWave * 0.85], fan: j.dirtyMl >= 2 ? 0.22 * clearH : 0 },
          };
        } else {
          leg.anim = {
            dy: clearH * 0.105,
            dzLocal: -backZ * 0.095,
            pitch: liftUp * (0.30 - slideIn * 0.10),
            shank: -clearH * 0.18,
            thigh: clearH * 0.09,
            unweight: smooth(li / 0.16),
            toeOverride: { toe: [curlWave * 0.85, curlWave, curlWave * 1.05, curlWave, curlWave * 0.9], fan: j.dirtyMl >= 2 ? 0.26 * liftUp * (1 - slideIn) : 0 },
          };
        }
      }
      return;
    }

    // Handoff at u = 0.50: swap to worn shoes at exact raised-heel slip so transition is visually seamless!
    if (!j.swapped) {
      j.swapped = true;
      for (const l of legs || []) if (l) l.anim = null;
      j.onSwapToWorn?.();
      // Keep straps open right after rebuild until heel finishes pressing down
      for (const l of legs || []) {
        if (l?.strap) l.strap.closed = false;
      }
    }

    // Phase 2 (0.50 -> 1.00): staggered heel squish down into the liquid-filled insole, overflow, strap buckle & settle!
    const p2 = clamp01((u - 0.50) / 0.50);
    for (let i = 0; i < (legs?.length || 0); i++) {
      const leg = legs[i];
      if (!leg) continue;
      const startSlip = i === 0 ? 0.21 : 0.26;
      const delay = i * 0.14;
      const press = smoother((p2 - delay) / 0.44);
      const slipNow = startSlip * (1 - press);
      const settleBounce = Math.sin(clamp01((p2 - delay - 0.36) / 0.26) * Math.PI) * 0.008;

      // Trigger squish liquid overflow + strings + foley right as heel presses past 55% into insole!
      if (!j.squished[i] && press >= 0.52) {
        j.squished[i] = true;
        j.onSquish?.(i);
      }
      // Snap Mary Jane buckle shut once heel seats (unless user explicitly chose unbuckled)
      if (!j.buckled[i] && press >= 0.92) {
        j.buckled[i] = true;
        if (leg.strap && !j.keepOpen) leg.strap.closed = true;
        if (!j.keepOpen) j.onBuckle?.(true);
      }

      // Reflexive toe squirm inside wet shoe right on squish!
      const squirmEnv = Math.sin(clamp01((p2 - delay - 0.12) / 0.65) * Math.PI);
      const squirmAmp = (j.dirtyMl >= 0.5 ? 0.72 : 0.22) * squirmEnv;
      const toes = [0, 1, 2, 3, 4].map((d) => squirmAmp * (0.65 + 0.35 * Math.sin(u * 22 + d * 0.9 + i * 1.4)));
      leg.anim = {
        slip: Math.max(0, slipNow),
        dy: Math.max(0, (1 - press) * (j.seated ? 0.006 : 0.010) - settleBounce * 0.25),
        pitch: (1 - press) * 0.06,
        shank: -(1 - press) * 0.05,
        toeOverride: squirmEnv > 0.02 ? { toe: toes, fan: j.dirtyMl >= 1.5 ? 0.22 * squirmEnv : 0 } : null,
      };
    }
  }

  _stepRemove(j, u, legs, takenOff, S) {
    if (u < 0.44) {
      // Phase 1: staggered unbuckle -> heel lifts steadily out of collar, stretching wet heel-gap strings!
      const p1 = clamp01(u / 0.44);
      for (let i = 0; i < (legs?.length || 0); i++) {
        const leg = legs[i];
        if (!leg) continue;
        const lag = i * 0.12;
        if (!j.unbuckled[i] && p1 >= 0.06 + lag * 0.6) {
          j.unbuckled[i] = true;
          if (leg.strap) leg.strap.closed = false;
          j.onUnbuckle?.(i);
        }
        const peel = smoother((p1 - 0.14 - lag) / (0.86 - lag));
        if (!j.peeled[i] && peel >= 0.38) {
          j.peeled[i] = true;
          j.onPeel?.(i);
        }
        const curl = (j.dirtyMl >= 0.5 ? 0.48 : 0.20) * peel;
        leg.anim = {
          slip: peel * 0.27,
          pitch: peel * 0.08,
          shank: -peel * 0.08,
          toeOverride: { toe: [curl, curl * 1.05, curl, curl * 0.95, curl * 0.9], fan: 0 },
        };
      }
      return;
    }

    // Handoff at u = 0.44: capture exact worn-shoe world transforms, switch to unshod, spawn resting shoes right under feet!
    if (!j.swapped) {
      j.swapped = true;
      j.shoeStart = [0, 1].map((i) => {
        const pos = new Vector3(), quat = new Quaternion();
        if (legs?.[i]) legRigidPose(legs[i], pos, quat);
        return { pos, quat };
      });
      for (const l of legs || []) if (l) l.anim = null;
      j.onSwapToBare?.();
      if (takenOff?.pairs?.length >= 2) {
        takenOff.setOpen(true);
        for (let i = 0; i < 2; i++) {
          takenOff.pairs[i].group.position.copy(j.shoeStart[i].pos);
          takenOff.pairs[i].group.quaternion.copy(j.shoeStart[i].quat);
        }
        takenOff.group.updateMatrixWorld(true);
      }
      j.onAfterSwapToBare?.();
    }

    // Phase 2 (0.44 -> 1.00): unshod feet pull cleanly BACK & UP out of the open collar first (zero vamp clipping!),
    // stretching long foot-to-shoe strings, THEN resting shoes glide cleanly aside before wet feet lower & plant!
    const p2 = clamp01((u - 0.44) / 0.56);
    if (takenOff?.pairs?.length >= 2 && j.shoeStart) {
      // Wait until toes slide clear of the vamp throat (p2 >= 0.34) before gliding the kicked-off shoes aside!
      const glideK = smoother((p2 - 0.34) / 0.54);
      for (let i = 0; i < 2; i++) {
        const g = takenOff.pairs[i].group;
        g.position.lerpVectors(j.shoeStart[i].pos, j.shoeEnd[i].pos, glideK);
        if (!j.seated) g.position.y += Math.sin(glideK * Math.PI) * 0.008;
        g.quaternion.slerpQuaternions(j.shoeStart[i].quat, j.shoeEnd[i].quat, glideK);
      }
      takenOff.group.updateMatrixWorld(true);
    }

    for (let i = 0; i < (legs?.length || 0); i++) {
      const leg = legs[i];
      if (!leg) continue;
      const lag = i * 0.08;
      const lp = clamp01((p2 - lag * 0.4) / (1 - lag * 0.4));
      // Diagonal exit out of vamp (0..0.44: slide back -95mm & lift +105mm), hover clear while shoe slides aside (0.44..0.68), then lower & plant (0.68..1.0)!
      const exitOut = smoother(lp / 0.40);
      const returnDown = smoother((lp - 0.62) / 0.36);
      const liftArc = exitOut * (1 - returnDown);
      const land = smooth((lp - 0.80) / 0.18);
      if (!j.planted[i] && lp >= 0.88) {
        j.planted[i] = true;
        j.onPlant?.(i);
      }
      const dripCurl = (j.dirtyMl >= 0.5 ? 0.54 : 0.18) * liftArc;
      if (j.seated) {
        leg.anim = {
          dy: liftArc * 0.062,
          dzLocal: -liftArc * 0.072,
          pitch: liftArc * 0.24,
          shank: -liftArc * 0.15,
          unweight: 1,
          toeOverride: { toe: [dripCurl * 0.8, dripCurl, dripCurl * 1.1, dripCurl, dripCurl * 0.85], fan: 0.25 * liftArc },
        };
      } else {
        leg.anim = {
          dy: liftArc * 0.105,
          dzLocal: -liftArc * 0.095,
          pitch: liftArc * 0.26,
          shank: -liftArc * 0.18,
          thigh: liftArc * 0.09,
          unweight: 1 - land,
          toeOverride: { toe: [dripCurl * 0.75, dripCurl, dripCurl * 1.05, dripCurl, dripCurl * 0.85], fan: j.dirtyMl >= 1 ? 0.30 * liftArc : 0 },
        };
      }
    }
  }

  _stepSquish(j, u, legs) {
    // Rhythmic two-beat heel-slip pump + curling toes against wet insole / clear PVC wall!
    const env = Math.sin(u * Math.PI);
    for (let i = 0; i < (legs?.length || 0); i++) {
      const leg = legs[i];
      if (!leg) continue;
      const offset = i * 0.16;
      const w1 = Math.sin(clamp01((u - offset) / 0.42) * Math.PI);
      const w2 = Math.sin(clamp01((u - 0.38 - offset) / 0.42) * Math.PI);
      const pump = Math.max(w1, w2 * 0.92);
      const toes = [0, 1, 2, 3, 4].map((d) => (0.55 + 0.45 * Math.sin(u * 18 + d * 0.8 + i * 1.6)) * env);
      leg.anim = {
        slip: pump * 0.21,
        pitch: pump * 0.045,
        shank: -pump * 0.04,
        toeOverride: { toe: toes, fan: 0.32 * pump },
      };
    }
    const beats = [0.22, 0.56, 0.78];
    for (let b = 0; b < beats.length; b++) {
      if (!j.pulsed[b] && u >= beats[b]) {
        j.pulsed[b] = true;
        j.onPulse?.(b % Math.max(1, legs?.length || 1), b);
      }
    }
  }

  _stepPose(j, u, legs) {
    const leg = legs?.[0];
    if (!leg) return;
    const up = smoother(u / 0.28);
    const down = smoother((u - 0.72) / 0.28);
    const hold = up * (1 - down);

    if (!j.lifted && u >= 0.12) { j.lifted = true; j.onLift?.(0); }
    if (!j.planted && u >= 0.90) { j.planted = true; j.onPlant?.(0); }

    // Graceful wave of curling & fanning all 5 toes while the sole & toes are on display!
    const mid = clamp01((u - 0.20) / 0.56);
    const toes = [0, 1, 2, 3, 4].map((d) => {
      const ph = mid * Math.PI * 2.2 - d * 0.45;
      return hold * (0.28 + 0.58 * Math.sin(ph));
    });
    const fan = hold * (0.45 + 0.45 * Math.sin(mid * Math.PI * 1.6));

    if (j.seated) {
      leg.anim = {
        dy: hold * 0.040,
        dzLocal: hold * 0.060,
        pitch: -hold * 0.36,
        roll: hold * 0.32,
        shank: hold * 0.20,
        unweight: 1,
        toeOverride: { toe: toes, fan },
      };
    } else {
      leg.anim = {
        dy: hold * 0.112,
        dzLocal: hold * 0.074,
        pitch: -hold * 0.45,
        roll: hold * 0.34,
        dyaw: hold * 0.30,
        shank: hold * 0.26,
        thigh: -hold * 0.14,
        unweight: smooth(u / 0.14) * (1 - smooth((u - 0.84) / 0.16)),
        toeOverride: { toe: toes, fan },
      };
    }
  }
}
