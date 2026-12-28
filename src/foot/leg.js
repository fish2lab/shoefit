import { Group, Mesh, Matrix4, Vector3, Vector4, CylinderGeometry, MeshBasicMaterial } from 'three';
import { Layer } from './layer.js';
import { HeelSlip } from './slip.js';
import { Toes, ToeSkin, poseOf } from './toes.js';
import { rootPose, heelSlip, heelLoad, load, shankLean, thighLean, lateral, onSpot, onBelt, outsole, phaseLimit } from './gait.js';
import { SOCKS, skinOffset, biteOf, ribs } from '../sock/index.js';
import { Tension, Ladders } from '../sock/tension.js';
import { Tears } from '../interact/tear.js';
import { Shell } from '../sock/shell.js';
import { SHOES, partGeometry, lobesOf } from '../shoe/index.js';
import { buildRainBag } from '../shoe/rainbag.js';
import { Last, Topline } from '../shoe/last.js';
import { Sole } from './sole.js';
import { Strap } from '../shoe/strap.js';
import { buckleGeometry, keeperGeometry } from '../shoe/hardware.js';
import { footUniforms, makeSkin, shoeMaterials, makeMetal, depthMaterial, clearDepthMaterial } from '../materials/index.js';
import { NO_REFLECT } from '../env/floor.js';

const give = (l) => (l.cnt ? Math.min(0.006, 0.83 * l.sum / l.cnt) : 0);      // the upper takes most of the overlap, the foot the rest
const BURIED = 0.015, SPARE = 0.03;      // m below the topline, rad of heel lift (4 mm at the heel)
const row = (m) => { const e = m.elements; return [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]]; };
const MM = new Vector4(1000, 1000, 1, 1), DOWN = new Vector3(0, -9.8, 0);
const about = (ang, p) => new Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new Matrix4().makeRotationX(ang)).multiply(new Matrix4().makeTranslation(-p.x, -p.y, -p.z));
/**
 * Default look: the real materials. A scene swaps any of these to render the same foot, sock and shoe differently.
 *   under  also solve and draw the skin below a sock      calf  the leg above the shoe casts a shadow
 *   probe  write clearance to the shoe per vertex (Layer.fit)      a shoe part whose material is missing is not drawn
 */
export const LOOK = { skin: makeSkin, sock: (U, cuff, sock) => sock.material(U, cuff), shoe: shoeMaterials, metal: makeMetal, under: true, calf: true, probe: false };

/**
 * One leg wearing one sock and one shoe.
 *   build(foot, shoe, look)  names from SOCKS and SHOES, look overrides LOOK
 *   update(p, dt, o)  solve gait phase p. o: {fit: 'force' | 'curve', mu: friction of the upper, slip: scale of the preset curve, slack: strap,
 *                    toes: a pose by name or {toe: [5] -1 lifted .. 1 curled, fan}, see foot/toes.js; runs: ladders in a sheer sock}
 *   anchor  null: walks on the belt; {x, z}: steps in place there; with {dx, dz, yaw, turn} too: stands there, and a cycle carries it dx, dz further and turns it
 *   motion  replaces the walk: {root(leg, ankle), shank, thigh, yaw, open(leg), felt}, see swing.js
 *   sway    extra lean of the shank, rad
 */
export class Leg {
  constructor(head, side) { this.head = head; this.side = side; this.anchor = null; this.motion = null; this.anim = null; this.sway = 0; this.group = new Group(); this.group.scale.x = side; this.yaw = new Group(); this.group.add(this.yaw); this.root = new Group(); this.root.matrixAutoUpdate = false; this.yaw.add(this.root); this.capPivot = new Group(); this.capPivot.matrixAutoUpdate = false; this.yaw.add(this.capPivot); this.lasts = {}; }

  build(foot, shoe, look) {
    const { head } = this, m = head.meshes, S = this.Sock = SOCKS[foot], K = this.Shoe = SHOES[shoe], on = shoe !== 'none', meshKey = K.mesh || shoe; this.foot = foot; this.shoe = shoe; this.meshKey = meshKey; this.look = look = { ...LOOK, ...look }; this.slipModel = null; this.slip = 0; this.support = null; this.dispose(); const U = this.U = footUniforms();
    const info = this.info = on ? head.shoes[meshKey] : null; this.phi = on ? info.phi : 0; this.h0 = on ? info.h0 - 0.001 + S.lift[0] : S.lift[1];
    this.last = on ? (this.lasts[meshKey] ||= new Last(info)) : null; this.M = new Vector3(...head.mtp); this.A = new Vector3(...head.ankle); this.K = new Vector3(...head.knee);
    U.uHinge.value.set(on ? info.h0 : 0, this.M.z); this.geo = { ...(on ? { zb: info.zb, zt: info.zt, zPivot: this.M.z + 0.030, toeY: info.toeY } : { zb: 0, zt: head.len, zPivot: head.len - 0.035, toeY: 0.004 }), pitch: K.pitch, bend: K.bend, hy: U.uHinge.value.x, hz: this.M.z };
    if (on) this.geo.sole = outsole(m[`${meshKey}.sole`], m[`${meshKey}.heel`], this.geo);
    const add = (geom, mat, shoeSign = 0, cast = true) => { const o = new Mesh(geom, mat); o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = true; o.customDepthMaterial = depthMaterial(U, shoeSign); this.root.add(o); return o; };
    // ---- skin and sock layers
    this.skin = null; this.sock = null; this.ankleCloth = null; this.tension = null; this.ladders = null; this.tears = null; this.shell = null; this.cling = null; this.pressure = null; const bite = this.bite = biteOf(S, m.skin.pos);
    if (look.under || !S.mesh) { this.skin = new Layer(m.skin, head, S.skinAbove ? (p, i) => p[i + 1] > S.skinAbove : null, { rigidCalf: true, probe: look.probe && !S.mesh }); add(this.skin.geometry, look.skin(U, !!S.veil, S.veil && !on ? 0.0015 : 0), 0, look.calf); this.skin.bakeOffsets(skinOffset(S, this.skin.bind, on, bite)); if (S.veil) this.skin.shrink(); }
    if (S.mesh) {
      const q = m[S.mesh]; this.sock = new Layer(q, head, null, { thickness: S.t, rigidCalf: !!S.rigidCalf, probe: look.probe }); const { bind, knit } = this.sock;
      const mesh = add(this.sock.geometry, look.sock(U, q.cuff, S), 0, look.calf && !(S.veil && this.skin)); if (S.veil) mesh.renderOrder = 2;
      this.sock.bakeOffsets(S.offset({ cols: q.cols, cuff: q.cuff, t: S.t, y: (i) => bind[i * 3 + 1], along: (i) => knit[i * 2 + 1], bite: (i) => bite.at(bind[i * 3], bind[i * 3 + 1], bind[i * 3 + 2]) }));
      if (S.veil) { this.tension = new Tension(this.sock, q); this.ladders = new Ladders(this.tension, U); this.tears = new Tears(this.tension, U); }
      if (S.cloth) { const zone = (i) => ribs(knit[i * 2 + 1], bind[i * 3 + 1], q.cuff); this.ankleCloth = S.cloth(this.sock, q.cols, (i) => zone(i).stiff); this.shell = new Shell(this.sock, { cols: q.cols, thickness: Float32Array.from({ length: this.sock.n }, (_, i) => S.t * zone(i).wall) }); add(this.shell.geometry, look.sock(U, q.cuff, S), 0, false); }
    }
    this.outer = this.sock || this.skin; this.under = this.sock ? this.skin : null;
    if (!on) { this.outer.bindFloor(); this.under?.bindFloor(); }
    else { this.pose(0.15, 0); if (this.skin && !S.skinAbove) { this.skin.mould(this.bones, { last: this.last, load: 0, spread: 0, dent: 0.0002, relax: 0, clear: S.mesh ? 0.0007 : 0.0003 }, !!S.mesh); } }
    this.toes = new Toes(head); this.toeSkins = []; this.toes.rays.forEach((r, d) => { U.uRay.value[d].set(r.at[0][0], r.at[0][2], r.dx, r.dz).multiply(MM); U.uKnuckle.value[d].set(r.s[1], r.s[2] ?? r.s[1], r.at[1][1], 0).multiplyScalar(1000); }); const follow = (l, name, o) => { const t = new ToeSkin(this.toes, l, m[name], o); this.toeSkins.push(t); return t; }, flesh = this.skin && !S.skinAbove ? follow(this.skin, 'skin', { skin: true }) : null; if (this.sock) follow(this.sock, S.mesh, { under: flesh, wall: S.t > 0.001 });
    if (!on) { this.lastP = 0.15; this.pose(0.15, 0); this.surface(0.15, 0, {}); this.surfaceFinish(); }
    // ---- shoe
    this.strap = null; this.lobes = null; this.topline = null; this.rainbag = null; this.parts = {};
    if (on) {
      const mats = look.shoe(shoe, U);
      const stampClear = (geom, shoeSign = 0) => {
        const st = new Mesh(geom, clearDepthMaterial(U, shoeSign));
        st.frustumCulled = false; st.castShadow = false; st.receiveShadow = false;
        st.renderOrder = 10; st.userData.noAO = true; st.layers.set(NO_REFLECT);
        this.root.add(st);
      };
      for (const k of info.parts) if (mats[k]) {
        const isClearPart = K.clear && k !== 'sole' && k !== 'heel';
        const sign = k === 'sole' || k === 'heel' ? 0 : k === 'lining' ? -1 : 1;
        const gPart = partGeometry(m[`${meshKey}.${k}`], this.M.z);
        const o = add(gPart, mats[k], sign, !isClearPart);
        if (K.clear) { o.renderOrder = (k === 'sole' || k === 'heel') ? 3 : 4; if (isClearPart) stampClear(gPart, sign); }
        this.parts[k] = o;
      }
      this.topline = new Topline(); this.lobes = lobesOf(info, this.last); this.lobes.forEach((l, i) => U.uLobe.value[i].set(l.x, l.y, l.z, l.r2));
      const model = new HeelSlip(head, `${meshKey}-${foot}`, this.geo, K, (p, s) => this.probe(p, s)); this.slip = 0; this.surface(0.15, 0, {}); this.surfaceFinish(); if (K.strap) this.buildStrap(add, mats); this.slipModel = model; this.lastP = 0.15; this.learn();      // the pose everything was fitted in: the first update walks the strap from here to wherever the gait is
      if (K.rainbag) { this.rainbag = buildRainBag(this); this.root.add(this.rainbag.mesh, this.rainbag.band); this.parts.rainbag = this.rainbag.mesh; stampClear(this.rainbag.geometry, 0); }
    }
    // the visible leg ends above the knee; an invisible caster keeps its shadow from ending there too
    this.capPivot.clear(); if (look.calf) { const cap = new Mesh(new CylinderGeometry(0.075, 0.066, 0.9, 24).translate(0, 1.03, 0.004), new MeshBasicMaterial({ colorWrite: false, depthWrite: false })); cap.position.x = this.K.x; cap.castShadow = true; cap.frustumCulled = false; cap.userData.noAO = true; this.capPivot.add(cap); }
  }
  /** one quiet cycle: how hard a resting big toe already presses on the upper. Leaves the leg as it was */
  learn() {
    const toe = this.lobes.find((l) => l.toe), skin = this.Sock.veil && this.under, open = skin && new Float32Array(skin.n).fill(-1); toe.rest = 1; let rest = 0, slip = 0;
    for (let k = 0; k <= 14; k++) { this.surface((0.15 + k / 14) % 1, 1 / 20, {}); rest = Math.max(rest, give(toe)); slip = Math.max(slip, this.slip); if (skin) for (const i of skin.live) open[i] = Math.max(open[i], this.last.rim(skin.p[i * 3], skin.p[i * 3 + 1], skin.p[i * 3 + 2])); } toe.rest = rest + 0.0002;
    // skin that stays this far below the topline is never seen through the sock; with transparent shoes or high heel lift, all of it stays drawn
    if (skin && !this.Shoe.clear) { this.seen = slip + SPARE; skin.bury(Uint8Array.from(open, (c, i) => (skin.held[i] && c < -BURIED ? 1 : 0))); if (this.skinDent) this.skinDent = this.skinDent.filter((i) => !skin.deep[i]); }
    else if (skin) { this.seen = 0; }
    for (const l of this.lobes) l.a = 0; this.topline.v.fill(0); this.topline.force = 0; this.slipModel.s = 0; this.slipModel.p = 0.15; this.slip = 0; this.toeTime = 0; this.surface(0.15, 0, {}); this.surfaceFinish();
  }
  buildStrap(add, mats) {
    const { outer, under, look } = this, upper = this.head.meshes[`${this.meshKey}.upper`], s = this.strap = new Strap(this.last, outer); s.lieOn(outer, upper); this.dents = s.near(outer, 0.022); s.indent = this.Sock.indent;
    if (this.Sock.veil && under) this.skinDent = s.near(under, 0.022);
    s.settle(); this.strapHole = mats.strap.userData.hole; for (const r of s.meshes) { const m = add(r.geometry, mats.strap, 0, !this.Shoe.clear); if (this.Shoe.clear) m.renderOrder = 4; }
    const pivot = this.bucklePivot = new Group(), rigid = (g, mat) => { const o = new Mesh(g, mat); o.castShadow = true; o.matrixAutoUpdate = false; o.frustumCulled = false; if (this.Shoe.clear) o.renderOrder = 5; pivot.add(o); return o; };
    pivot.matrixAutoUpdate = false; this.root.add(pivot); this.buckle = rigid(buckleGeometry(), look.metal(footUniforms(), !!this.Shoe.clear)); this.keeper = rigid(keeperGeometry(), mats.trim);
  }
  dispose() { for (const o of [...this.root.children, ...this.capPivot.children]) { o.removeFromParent(); o.traverse((q) => { q.geometry?.dispose(); q.material?.dispose(); q.customDepthMaterial?.dispose(); }); } }

  /** contact of the outer layer with the shoe at a given phase and heel lift */
  probe(p, lift) {
    const force = { y: this.h0 + this.M.y, z: this.M.z, moment: 0, grip: 0 }; this.pose(p, lift);
    this.outer.update(this.bones, { last: this.last, load: 0, spread: 0, dent: 0.0002, relax: this.relax, clear: 0.0003, force }); return force;
  }
  /** heel lift in radians: force balance, or the preset curve kept for comparison */
  lift(p, dt, { fit = 'force', mu = 0.3, slip = 1 }) {
    if (this.anim?.slip != null) return this.anim.slip;
    if (!this.slipModel) return 0; if (fit === 'curve' && !this.motion) return heelSlip(p, this.Shoe.slip + (this.Sock.slip?.[this.meshKey] || 0)) * slip * Math.PI / 180;
    const s = this.strap, how = { mu, support: this.support, strap: !!s?.closed, scale: 0.955 + (s?.slack || 0), length: s?.L, lever: 0.095 }; return this.motion ? this.slipModel.hang(dt, this.motion.open(this), how) : this.slipModel.at(p, dt, how);
  }
  /** solve skeleton for phase p; everything below is in shoe rest space (rear frame), bend is applied on the GPU */
  pose(p, slip = this.slip) {
    const { M, A, K, phi, h0, Shoe, motion, anim } = this, up = new Matrix4().makeTranslation(0, h0, 0), foot = new Matrix4().makeTranslation(0, h0 - 0.012 * slip, 0.067 * slip).multiply(about(phi + slip, M)); this.slip = slip; this.relax = Math.min(1, slip / 0.045);
    const pose = motion ? motion.root(this, A.clone().applyMatrix4(foot)) : rootPose(p, this.geo, new Matrix4()), beta = pose.beta, root = pose.m; this.beta = beta; const hinge = new Vector3(0, this.U.uHinge.value.x, M.z), Bend = about(beta, hinge);
    const zc = root.elements[14]; root.elements[14] = 0; this.zc = zc;
    if (anim) {
      if (anim.pitch) root.multiply(about(anim.pitch, new Vector3(0, 0.018, M.z)));
      if (anim.roll) root.multiply(new Matrix4().makeTranslation(0, 0.025, 0.10).multiply(new Matrix4().makeRotationZ(anim.roll)).multiply(new Matrix4().makeTranslation(0, -0.025, -0.10)));
      if (anim.dy) root.elements[13] += anim.dy;
      if (anim.dzLocal) root.elements[14] += anim.dzLocal;
    }
    const world = root.clone().multiply(Bend), ank = A.clone().applyMatrix4(foot), wa = ank.clone().applyMatrix4(world);
    const aS = (motion ? motion.shank : shankLean(p)) + this.sway + (anim?.shank || 0) - Math.atan2(K.z - A.z, K.y - A.y), aT = (motion ? motion.thigh : thighLean(p)) + (anim?.thigh || 0); this.knee = aT - aS;
    const mk = (pw, ang, pb) => new Matrix4().makeTranslation(pw.x, pw.y, pw.z).multiply(new Matrix4().makeRotationX(ang)).multiply(new Matrix4().makeTranslation(-pb.x, -pb.y, -pb.z));
    const inv = world.clone().invert(), shinW = mk(wa, aS, A), kW = K.clone().applyMatrix4(shinW), thighW = mk(kW, aT, K);
    this.bones = [row(inv.clone().multiply(thighW)), row(inv.clone().multiply(shinW)), row(foot), row(up)];
    this.capPivot.matrix.copy(thighW); this.capPivot.matrixWorldNeedsUpdate = true; this.world = world; this.rootM = root;
    this.root.matrix.copy(root); this.root.matrixWorldNeedsUpdate = true;
    const a = this.anchor; if (motion) { this.group.position.set(a.x, 0, a.z + zc); this.yaw.rotation.y = motion.yaw; }
    else if (a && 'dz' in a) { const s = onSpot(p, this.geo, zc), t = a.yaw + s.through * a.turn; this.group.position.set(a.x + s.through * a.dx + s.slide * Math.sin(t) * this.side, 0, a.z + s.through * a.dz + s.slide * Math.cos(t)); this.yaw.rotation.y = t; }
    else if (a) { this.group.position.set(a.x, 0, a.z); this.yaw.rotation.y = 0; }
    else if (this.geo.sole) { const s = onBelt(p, this.geo, zc); this.group.position.set(this.side * s.x, 0, s.z); this.yaw.rotation.y = s.yaw; }
    else { this.group.position.set(this.side * lateral(p), 0, zc); this.yaw.rotation.y = 0.075 + .04 * Math.sin(2*Math.PI*(p-.42)); }
    if (anim) {
      if (anim.dx) this.group.position.x += anim.dx;
      if (anim.dz) this.group.position.z += anim.dz;
      if (anim.dyaw) this.yaw.rotation.y += anim.dyaw;
    }
    this.U.uBeta.value = beta; this.U.uCrease.value = Shoe.crease * Math.min(1, beta / 0.35);
    return this;
  }
  /** Ground reaction in body weights. Stand assigns a complementary pair. */
  weight(p) {
    const w = this.motion ? 0 : this.support ?? load(p);
    return this.anim?.unweight ? w * (1 - this.anim.unweight) : w;
  }
  /** toes: straight on in the bind shape, so everything after it (skinning, contact with the shoe, the floor) sees the bent toe */
  wiggle(p, dt, o) {
    const shod = !!this.last, e = this.rootM?.elements, y = this.h0, z = this.M.z, how = shod ? { room: [0.07, 0.35], ground: 1, floor: [0, 1, 0] } : this.motion ? {} : { ground: Math.min(1, Math.max(0, this.weight(p) * 8)), floor: [e[13] + e[5] * y, e[5], e[9]] };
    this.toeTime = (this.toeTime || 0) + dt; this.toes.drive(this.anim?.toeOverride || poseOf(o, this.toeTime), dt, { ...how, snap: o.snap, knit: this.Sock.toes }); for (const t of this.toeSkins) t.update(); this.toes.uniforms(this.U);
  }
  surface(p, dt, o) {
    if (this.last) this.wiggle(p, dt, o); this.pose(p, this.lift(p, dt, o)); if (!this.last) this.wiggle(p, dt, o); const w = this.weight(p), heel = heelLoad(p, w), ld = heel * 0.6 + w * 0.4, { last, lobes } = this; const dorsi = Math.max(0, this.bones[1][9]);   // shin pitch relative to the foot
    // loaded heel sinks into the insole: shift the foot bones down a touch and let the last push the pad flat
    const sink = 0.0016 * ld; const b = this.bones.map((q) => q.slice()); for (const k of [0, 1, 2]) b[k][7] -= sink;
    if (lobes && dt > 0) { lobes.forEach((l, i) => { const want = l.toe ? Math.max(0, give(l) - l.rest) : give(l); l.a += (want - l.a) * Math.min(1, dt * 20); this.U.uLobeA.value[i] = l.a; }); this.topline.settle(Math.min(1, dt * 20)); }
    const base = { last, load: ld, spread: 0.0014, dent: 0.0002, topline: this.topline };
    for (const k of [0, 1]) this.U.uLeg.value[k].set(...b[k], 0, 0, 0, 1);
    this.under?.bare(this.U.uCut.value > 0.5 || this.slip > this.seen); this.outer.update(b, { ...base, lobes, tally: true, relax: this.relax, clear: 0.0003, wrinkle: this.Sock.wrinkle * Math.min(1, dorsi * 2.4) });
    this.ankleCloth?.(dt); this.under?.update(b, { ...base, lobes: lobes?.map((l) => ({ ...l })), relax: this.relax, clear: 0.0007 + (this.Sock.veil ? this.Sock.t : 0) });
    if (!last) {
      const weight = Math.max(0, w);
      this.outer.plant(this, weight, heel);
      this.under?.plant(this, weight, heel);
    }
  }
  surfaceFinish() { this.outer.finish(); this.under?.finish(); }
  /** what the knit does once the surface is final */
  knit(dt, { runs = 0 }) { this.tension?.update(this.beta, this.U.uHinge.value, this.knee); if (this.ladders) { const l = this.ladders; if (l.list.length > runs) l.clear(); while (l.list.length < Math.min(3, runs)) l.snag(); l.update(dt); } this.tears?.update(dt); this.shell?.update(); this.cling?.update(); }
  update(p, dt, o) {
    // a scrubbed phase teleports the foot: put the strap back in its fitted pose and walk it to the new phase instead of letting it be run over
    const jump = (q) => q - Math.round(q); if (this.strap && dt > 0 && Math.abs(jump(p - (this.lastP ?? p))) > phaseLimit(dt)) { this.strap.reset(); const d = jump(p - 0.15); for (let k = 0; k < 8; k++) { this.lastP = 0.15 + d * k / 8; this.update(((this.lastP % 1) + 1) % 1, 1 / 60, o); } }
    this.lastP = p; this.options = o; this.lastDt = dt;
    this.surface(p, dt, o); if (!this.strap) { this.surfaceFinish(); this.knit(dt, o); }   // with a strap, normals are rebuilt once, after its imprint
    if (this.strap) {
      const s = this.strap; s.slack = o.slack || 0; const felt = this.motion?.felt || DOWN, g = felt.clone().transformDirection(this.world.clone().invert()).multiplyScalar(felt.length()), { outer, under } = this;
      s.advance(dt, g);
      s.dentLayer(outer, this.dents, 0, 0.0100); outer.finish(); if (this.Sock.veil && under) s.dentLayer(under, this.skinDent, 0.0010, 0.0100); under?.finish(); this.knit(dt, o);
      s.render(this.buckle, this.keeper); this.strapHole.value = s.hole; this.bucklePivot.matrix.copy(about(this.beta, new Vector3(0, this.U.uHinge.value.x, this.M.z))); this.bucklePivot.matrixWorldNeedsUpdate = true;
    }
    this.rainbag?.update(this);
  }
  /** what the sock reports: knit stretch in %, the band's pressure and dents, the wall of a thick sock where the shoe presses hardest */
  sockRead() {
    const { bite, tension, shell, ladders, sock, Sock } = this, mm = (v) => +(v * 1000).toFixed(2), r = {}; if (bite) r.band = { kPa: +(bite.pressure / 1000).toFixed(2), back: mm(bite.back), front: mm(bite.front) }; if (tension) { r.stretch = tension.read(); if (ladders.length) r.ladder = mm(ladders.length); }
    if (shell) { let thin = 1; for (let i = sock.cols * 4; i < sock.rows * sock.cols; i++) thin = Math.min(thin, shell.wall(i)); r.wall = { loose: mm(Sock.t), least: mm(thin) }; } return r;
  }
  /** pressure under the foot, made when first asked for */
  get soleOf() { return (this.pressure ||= new Sole(this)); }
  /** force through the layers: {sole: pressure under the foot (sole.js), rim: the topline biting, vamp: how far the foot lifts the upper at the throat and over the big toe, mm} */
  loadRead(p) {
    const mm = (v) => +(v * 1000).toFixed(2), s = this.soleOf.solve(p), r = { sole: s && { N: Math.round(s.N), kPa: Math.round(s.peak / 1000), cm2: +(s.area * 1e4).toFixed(1), cop: Math.round(s.cop * 1000), toes: Math.round(s.toes * 100), sock: mm(s.sock) } };
    if (this.topline) { const t = this.topline.read(HeelSlip.material.tissue); r.rim = { mm: mm(t.rise), kPa: +t.kPa.toFixed(2), N: +t.N.toFixed(2) }; r.vamp = { throat: mm(this.lobes[0].a), toe: mm(this.lobes[3].a) }; } return r;
  }
  /** mid-line section inside the shoe: [z, underside of foot or sock, insole] in rest space, metres */
  section() { const q = this.outer.p, lo = new Map(); for (let i = 0; i < q.length; i += 3) if (Math.abs(q[i]) < 0.009 && q[i + 1] < 0.11) { const k = Math.round(q[i + 2] / 0.005); if (!(lo.get(k) < q[i + 1])) lo.set(k, q[i + 1]); } return [...lo].sort((a, b) => a[0] - b[0]).map(([k, y]) => [k * 0.005, y, this.last.insole(k * 0.005)]); }
  /** measured on the deformed surface under the calcaneus, not on the bones */
  heelGap() { if (!this.last) return 0; const g = this.section().filter((q) => q[0] > 0.018 && q[0] < 0.046).map((q) => q[1] - q[2]); return Math.max(0, Math.min(...g) - 0.0003); }
  /** rest-space point of the shoe -> world, through toe-break, pitch and yaw */
  toWorld(v, weight = 1) { return v.applyMatrix4(about(this.beta * weight, new Vector3(0, this.U.uHinge.value.x, this.M.z))).applyMatrix4(this.rootM).applyMatrix4(this.yaw.matrixWorld); }
}
