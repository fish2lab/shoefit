import { ankleCloth } from './knit.js';
import { Group, Mesh, BufferGeometry, BufferAttribute, Matrix4, Vector3, CatmullRomCurve3, TubeGeometry, CylinderGeometry, MeshBasicMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Last } from './last.js';
import { Layer, bendWeight, ss } from './layer.js';
import { Strap } from './strap.js';
import { footUniforms, makeSkin, makeThick, makeThin, shoeMaterials, makeMetal, depthMaterial } from './materials.js';
import { rootPose, heelSlip, heelLoad, load, shankLean, thighLean, lateral } from './gait.js';

const SLIP = { maryjane: 5.2, loafer: 5.6, none: 0 }, BEND = { maryjane: 27, loafer: 31, none: 36 };
const row = (m) => { const e = m.elements; return [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]]; };
const about = (ang, p) => new Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new Matrix4().makeRotationX(ang)).multiply(new Matrix4().makeTranslation(-p.x, -p.y, -p.z));

function buckleGeometry() {
  // rounded-square frame + bar + prong, X = across the strap, Z = along it, Y = outward
  const w = 0.010, l = 0.009, pts = []; for (let i = 0; i < 40; i++) { const a = i / 40 * 2 * Math.PI, k = 0.42, c = Math.cos(a), s = Math.sin(a); pts.push(new Vector3(Math.sign(c) * Math.abs(c) ** k * w, 0.0004 - 0.0007 * c * c, Math.sign(s) * Math.abs(s) ** k * l)); }
  const frame = new TubeGeometry(new CatmullRomCurve3(pts, true), 96, 0.00142, 14, true);
  const bar = new CylinderGeometry(0.0007, 0.0007, 2 * w, 8).rotateZ(Math.PI / 2); const prong = new CylinderGeometry(0.0006, 0.00075, 0.0108, 12).rotateX(Math.PI / 2 - 0.10).translate(0, 0.0021, 0.0042);
  return mergeGeometries([frame, bar, prong].map((g) => { const q = g.toNonIndexed(); q.deleteAttribute('uv'); return q; }));
}

/** One leg wearing one foot covering and one shoe. */
export class Leg {
  constructor(head, side) { this.head = head; this.side = side; this.group = new Group(); this.group.scale.x = side; this.yaw = new Group(); this.group.add(this.yaw); this.root = new Group(); this.root.matrixAutoUpdate = false; this.yaw.add(this.root); this.lasts = {}; }

  build(foot, shoe) {
    const { head } = this; this.foot = foot; this.shoe = shoe; this.dispose(); const U = this.U = footUniforms();
    const info = this.info = head.shoes[shoe === 'none' ? 'loafer' : shoe]; const phi = this.phi = shoe === 'none' ? 0 : info.phi, h0 = this.h0 = shoe === 'none' ? (foot === 'thick' ? 0.0024 : 0.0003) : info.h0 - 0.001 + (foot === 'thick' ? 0.0014 : 0);
    this.last = shoe === 'none' ? null : (this.lasts[shoe] ||= new Last(info)); this.M = new Vector3(...head.mtp); this.A = new Vector3(...head.ankle); this.K = new Vector3(...head.knee);
    U.uHinge.value.set(shoe === 'none' ? 0 : info.h0, this.M.z); this.geo = shoe === 'none' ? { zb: 0, zt: head.len, zPivot: head.len - 0.035 } : { zb: info.zb, zt: info.zt, zPivot: this.M.z + 0.040 }; Object.assign(this.geo, { up: shoe === 'maryjane' ? 0.56 : 0.62, down: shoe === 'maryjane' ? 0.62 : 0.68, bend: BEND[shoe], hy: this.U.uHinge.value.x, hz: this.M.z });   // a raised heel lands flatter and already starts pitched
    this.t = foot === 'thick' ? 0.0024 : foot === 'thin' ? 0.0003 : 0;
    const m = head.meshes, add = (geom, mat, shoeSign = 0, cast = true) => { const o = new Mesh(geom, mat); o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = true; o.customDepthMaterial = depthMaterial(U, shoeSign); this.root.add(o); return o; };
    // ---- skin and sock layers
    const cuffY = 0.285; const filt = foot === 'thick' ? (p, i) => p[i + 1] > cuffY - 0.02 : null;
    this.skin = new Layer(m.skin, head, filt, { rigidCalf: true }); this.skinMat = makeSkin(U); add(this.skin.geometry, this.skinMat);
    const by = this.skin.bind, squeeze = foot === 'thick' ? [0.268, 0.022, 0.0016, 0.302, 0.0009] : foot === 'thin' ? [0.545, 0.014, 0.0012, 0.566, 0.0008] : null;
    this.skinOff = (i) => { let o = foot === 'thin' ? -0.00062 - 0.0019 * ss(0.170, 0.195, by[i * 3 + 2]) * (by[i * 3 + 1] < 0.08) : 0; if (squeeze) { const y = by[i * 3 + 1]; o -= squeeze[2] * Math.exp(-(((y - squeeze[0]) / squeeze[1]) ** 2)); o += squeeze[4] * Math.exp(-(((y - squeeze[3]) / 0.008) ** 2)); } return o; };
    this.skin.bakeOffsets(this.skinOff);
    this.sock = null; this.ankleCloth = null;
    if (foot !== 'bare') {
      const sm = m[foot === 'thick' ? 'sockThick' : 'sockThin'], cuff = sm.cuff, NU = sm.cols, T = this.t; this.sock = new Layer(sm, head, null, { rigidCalf: foot === 'thin' }); const K = this.sock.knit;
      const mesh = add(this.sock.geometry, foot === 'thick' ? makeThick(U, cuff) : makeThin(U, cuff)); if (foot === 'thin') mesh.renderOrder = 2;
      // stiffness zones: tight ribbed cuff, softer slightly loose shaft, snug foot
      const sy = this.sock.bind; this.sockOff = foot === 'thick'
        ? (i) => { const r = i / NU | 0, v = K[i * 2 + 1], y = sy[i * 3 + 1], e = r < 4 ? Math.sqrt(1 - (1 - r / 4) ** 2) : 1; const cz = 1 - ss(cuff - 0.006, cuff + 0.006, v); const loose = ss(cuff, cuff + 0.02, v) * ss(0.075, 0.16, y); return e * T - 0.0004 * (1 - e) - 0.0012 * cz * e + 0.0016 * loose; }
        : (i) => { const r = i / NU | 0; return r < 2 ? T * r * 0.5 : T - 0.0010 * Math.exp(-(((sy[i * 3 + 1] - 0.545) / 0.014) ** 2)); };
      this.sock.bakeOffsets(this.sockOff); if (foot === 'thick') this.ankleCloth = ankleCloth(this.sock, NU);
    }
    // ---- shoe
    this.strap = null; this.lobes = null;
    if (this.last) {
      const mats = shoeMaterials(shoe, U); this.shoeMeshes = {};
      for (const k of info.parts) { const q = m[`${shoe}.${k}`], g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(q.pos, 3)); g.setAttribute('normal', new BufferAttribute(q.nrm, 3)); g.setIndex(new BufferAttribute(q.idx, 1)); const s = new Float32Array(q.pos.length / 3); for (let i = 0; i < s.length; i++) s[i] = bendWeight(q.pos[i * 3 + 2], this.M.z); g.setAttribute('aS', new BufferAttribute(s, 1)); this.shoeMeshes[k] = add(g, mats[k], k === 'sole' || k === 'heel' ? 0 : k === 'lining' ? -1 : 1); }
      const rim = info.rim, top = rim.reduce((a, b) => (b[2] > a[2] ? b : a)), sideAt = (s, z) => rim.filter((p) => Math.sign(p[0] + 0.004) === s).reduce((a, b) => (Math.abs(b[2] - z) < Math.abs(a[2] - z) ? b : a));
      const L = (p, r, y) => ({ x: p[0], y: p[1] - y, z: p[2], r2: r * r, a: 0, sum: 0, cnt: 0 }); this.lobes = [L(top, 0.030, 0), L(sideAt(-1, 0.095), 0.030, 0.006), L(sideAt(1, 0.095), 0.030, 0.006)];
      this.lobes.forEach((l, i) => U.uLobe.value[i].set(l.x, l.y, l.z, l.r2));
      this.surface(0, 0.3, 0); this.surfaceFinish();
      if (shoe === 'maryjane') {
        const outer = this.sock || this.skin; this.strap = new Strap(this.last, outer); this.strap.candidates(outer, m['maryjane.upper']); this.strap.indent = foot === 'thick' ? 0.0022 : 0.0025;
        if (foot === 'thin') { const s2 = this.strap, keep = [s2.cand, s2.dent, s2.layer, s2.stat]; s2.candidates(this.skin, m['maryjane.upper']); this.skinDent = s2.dent; [s2.cand, s2.dent, s2.layer, s2.stat] = keep; }
        this.strap.settle();
        for (const r of this.strap.meshes) add(r.geometry, mats.strap);
        const bg = buckleGeometry(); bg.setAttribute('aS', new BufferAttribute(new Float32Array(bg.attributes.position.count), 1));
        this.bucklePivot = new Group(); this.buckle = new Mesh(bg, makeMetal(footUniforms())); this.buckle.castShadow = true; this.buckle.matrixAutoUpdate = false; this.bucklePivot.matrixAutoUpdate = false; this.bucklePivot.add(this.buckle); this.root.add(this.bucklePivot); this.buckle.frustumCulled = false;
      }
    }
    // the visible leg ends above the knee; an invisible caster keeps its shadow from ending there too
    const cap = this.cap = new Mesh(new CylinderGeometry(0.075, 0.066, 0.9, 24).translate(0, 1.03, 0.004), new MeshBasicMaterial({ colorWrite: false, depthWrite: false })); cap.position.x = this.K.x; cap.castShadow = true; cap.frustumCulled = false; cap.userData.noAO = true; this.capPivot = new Group(); this.capPivot.matrixAutoUpdate = false; this.capPivot.add(cap); this.yaw.children.filter((c) => c.isGroup && c !== this.root).forEach((c) => this.yaw.remove(c)); this.yaw.add(this.capPivot);
  }
  dispose() { for (const o of [...this.root.children]) { this.root.remove(o); o.traverse((q) => { q.geometry?.dispose(); q.material?.dispose(); q.customDepthMaterial?.dispose(); }); } }

  /** solve skeleton for phase p; everything below is in shoe rest space (rear frame), bend is applied on the GPU */
  pose(p, slipScale) {
    const { M, A, K, phi, h0, shoe, head } = this; const slip = heelSlip(p, SLIP[shoe] + (shoe !== 'none' && this.foot === 'thick' ? 1.3 : 0) /* the pile springs back and eats part of the gap */) * slipScale * Math.PI / 180, pose = rootPose(p, this.geo, new Matrix4()), beta = pose.beta, root = pose.m; this.beta = beta; this.slip = slip; this.relax = Math.min(1, slip / 0.045);
    const up = new Matrix4().makeTranslation(0, h0, 0), foot = new Matrix4().makeTranslation(0, h0 - 0.012 * slip, 0.067 * slip).multiply(about(phi + slip, M)); const hinge = new Vector3(0, this.U.uHinge.value.x, M.z), Bend = about(beta, hinge);
    const zc = root.elements[14]; root.elements[14] = 0; this.zc = zc;
    const world = root.clone().multiply(Bend), ank = A.clone().applyMatrix4(foot), wa = ank.clone().applyMatrix4(world);
    const aS = shankLean(p) - Math.atan2(K.z - A.z, K.y - A.y), aT = thighLean(p);
    const mk = (pw, ang, pb) => new Matrix4().makeTranslation(pw.x, pw.y, pw.z).multiply(new Matrix4().makeRotationX(ang)).multiply(new Matrix4().makeTranslation(-pb.x, -pb.y, -pb.z));
    const inv = world.clone().invert(), shinW = mk(wa, aS, A), kW = K.clone().applyMatrix4(shinW), thighW = mk(kW, aT, K);
    this.bones = [row(inv.clone().multiply(thighW)), row(inv.clone().multiply(shinW)), row(foot), row(up)];
    this.capPivot?.matrix.copy(thighW); if (this.capPivot) this.capPivot.matrixWorldNeedsUpdate = true; this.world = world; this.rootM = root;
    this.root.matrix.copy(root); this.root.matrixWorldNeedsUpdate = true; this.group.position.set(this.side * lateral(p), 0, zc); this.yaw.rotation.y = 0.075 + .04 * Math.sin(2*Math.PI*(p-.42));
    this.U.uBeta.value = beta; this.U.uCrease.value = this.shoe === 'loafer' ? 0.0011 * Math.min(1, beta / 0.35) : 0.0001 * Math.min(1, beta / 0.35);
    this.bones0 = up; return this;
  }
  surface(p, slipScale, dt) {
    this.pose(p, slipScale); const ld = heelLoad(p) * 0.6 + load(p) * 0.4, { last, lobes, t } = this; const dorsi = Math.max(0, this.bones[1][9]);   // shin pitch relative to the foot
    // loaded heel sinks into the insole: shift the foot bones down a touch and let the last push the pad flat
    const sink = 0.0016 * ld; const b = this.bones.map((q) => q.slice()); for (const k of [0, 1, 2]) b[k][7] -= sink * (k === 2 ? 1 : 1);
    if (lobes && dt > 0) { lobes.forEach((l, i) => { const want = l.cnt ? Math.min(0.006, 0.83 * l.sum / l.cnt) : 0; l.a += (want - l.a) * Math.min(1, dt * 20); this.U.uLobeA.value[i] = l.a; }); }
    const base = { last, load: ld, spread: 0.0014, bulge: 0.35, dent: 0.0002 };
    if (this.sock) this.sock.update(b, { ...base, lobes, relax: this.relax, clear: 0.0003, wrinkle: (this.foot === 'thick' ? 0.0011 : 0.0002) * (0.35 + 0.65 * Math.min(1, dorsi * 2.4)) });
    this.ankleCloth?.(dt);    this.skin.update(b, { ...base, lobes: this.sock ? null : lobes, relax: this.relax, clear: this.sock ? 0.0007 : 0.0003 });
    if (this.sock && lobes) this.skin.maxPen = this.sock.maxPen;
  }
  surfaceFinish() { this.sock?.finish(); this.skin.finish(); }
  update(p, dt, slipScale, slack) {
    this.surface(p, slipScale, dt); if (!this.strap) this.surfaceFinish();   // with a strap, normals are rebuilt once, after its imprint
    if (this.strap) {
      const s = this.strap; s.slack = slack; const g = new Vector3(0, -9.8, 0).transformDirection(this.world.clone().invert()).multiplyScalar(9.8); const outer = this.sock || this.skin;
      if (dt > 0) s.step(Math.min(dt, 1 / 40), g);
      s.dentLayer(outer, s.dent, 0, this.foot === 'thick' ? 0.0055 : 0.0042, this.foot === 'thick' ? 0.0009 : 0.0016); outer.finish(); if (this.foot === 'thick') this.skin.finish();
      if (this.foot === 'thin') { s.dentLayer(this.skin, this.skinDent, 0.0010, 0.0042, 0.0016); this.skin.finish(); }
      s.render(this.buckle); this.bucklePivot.matrix.copy(about(this.beta, new Vector3(0, this.U.uHinge.value.x, this.M.z))); this.bucklePivot.matrixWorldNeedsUpdate = true;
    }
  }
  /** mid-line section inside the shoe: [z, underside of foot or sock, insole] in rest space, metres */
  section() { const q = (this.sock || this.skin).geometry.attributes.position.array, lo = new Map(); for (let i = 0; i < q.length; i += 3) if (Math.abs(q[i]) < 0.009 && q[i + 1] < 0.11) { const k = Math.round(q[i + 2] / 0.005); if (!(lo.get(k) < q[i + 1])) lo.set(k, q[i + 1]); } return [...lo].sort((a, b) => a[0] - b[0]).map(([k, y]) => [k * 0.005, y, this.last.insole(k * 0.005)]); }
  /** measured on the deformed surface under the calcaneus, not on the bones */
  heelGap() { if (!this.last) return 0; const g = this.section().filter((q) => q[0] > 0.018 && q[0] < 0.046).map((q) => q[1] - q[2]); return Math.max(0, Math.min(...g) - 0.0003); }
  /** world position of a rest-space point on the rear shoe */
  worldPoint(v) { return v.clone().applyMatrix4(this.world).applyMatrix4(this.yaw.matrixWorld); }
}
