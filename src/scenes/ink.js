import { Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, Raycaster, Vector2, Vector3 } from 'three';
import { CUT, makeChair } from '../env/chair.js';
import { makeFloor, PALE } from '../env/floor.js';
import { Leg } from '../foot/leg.js';
import { Swing } from '../foot/swing.js';
import { Drip } from '../fx/drip.js';
import { G, RHO } from '../fx/physics.js';
import { Soak, FLUIDS } from '../fx/soak.js';
import { makeSkin } from '../materials/index.js';

const SEAT = 0.650, KNEE = 0.700, Y = new Vector3(0, 1, 0);
const cams = {
  hero: { name: '流体', from: [1.06, 0.06, 0.74], at: [0.050, 0.385, 0.070] },
  run: { name: '液膜', from: [0.44, 0.06, 0.40], at: [0.078, 0.440, 0.046] },
  foot: { name: '脚背', from: [0.42, 0.20, 0.34], at: [0.070, 0.300, 0.110] },
  drip: { name: '滴落', from: [0.98, 0.30, 0.72], at: [0.060, 0.145, 0.085] },
  front: { name: '正面', from: [0.12, 0.10, 0.98], at: [0.050, 0.370, 0.060] },
  shoes: { name: '脱下鞋', from: [0.26, 0.32, 0.34], at: [-0.02, 0.042, 0.120] },
};
/** what the brush does by itself: points on the resting leg it passes (m, + x is the outside of it), ml. First down the shin, then across it: a wide edge breaks into several runs. Last over the instep, more than the toes can hold */
const STROKES = [{ at: 0.5, take: 1.3, way: [[0.036, 0.262, 0.060], [0.036, 0.215, 0.066]], ml: 0.30 }, { at: 3.6, take: 2.4, way: [[-0.012, 0.238, 0.092], [0.016, 0.236, 0.088], [0.034, 0.232, 0.066]], ml: 0.95 },
  { at: 7.4, take: 3.4, way: [[0.004, 0.078, 0.086], [0.014, 0.060, 0.112], [0.010, 0.040, 0.150]], ml: 1.10 }];
function makeBrush() {
  const g = new Group(), P = (c, o) => new MeshPhysicalMaterial({ color: new Color().setRGB(...c), ...o }), hair = P([0.010, 0.012, 0.022], { roughness: 0.32, sheen: 0.4 }), steel = P([0.55, 0.56, 0.58], { metalness: 1, roughness: 0.25 }), wood = P([0.018, 0.017, 0.020], { roughness: 0.3, clearcoat: 0.8 });
  const add = (geo, mat, y) => { const m = new Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); }; add(new LatheGeometry([[0, 0], [0.0009, 0.002], [0.0026, 0.009], [0.0036, 0.016], [0.0031, 0.022], [0.0024, 0.025]].map(([x, y]) => new Vector2(x, y)), 24), hair, 0); add(new CylinderGeometry(0.0031, 0.0026, 0.018, 24), steel, 0.033); add(new CylinderGeometry(0.0022, 0.0032, 0.130, 24), wood, 0.107); return g;
}
/** A leg at rest with liquid running down it: sheer nylon, cotton or bare skin, whichever it wears. The brush pours by itself first; after that, draw on the leg with the pointer. */
export default {
  id: 'ink', name: '流体与滴落', cams, cam: 'hero', panel: ['shoe-off', 'ink'], under: 2.3, over: 0.9, cut: CUT, state: { shoe: 'none', foot: 'thin' },
  create({ stage, head, S, gel, strings }) {
    const { renderer } = stage, soak = new Soak(renderer, { cols: 512, rows: 768, step: 1 / 1000, reach: 0.44, film: true }), worn = () => soak.uniforms, legs = [new Leg(head, 1), new Leg(head, -1)], chair = makeChair({ seat: SEAT }), floor = makeFloor(PALE), brush = makeBrush(), drip = new Drip(stage.scene, soak), ray = new Raycaster(), px = new Vector2(), el = renderer.domElement;
    chair.group.position.z = -0.075; stage.scene.add(chair.group, brush, ...legs.map((l) => l.group)); stage.dress({ floor }); let last = S.phase, clock = 0, hand = null, from = null, brushString = null, brushTipAnc = null; const near = legs[0], v = new Vector3(), n = new Vector3(), look = { sock: (U, cuff, sock) => sock.material(U, cuff, worn()), skin: (U, veiled, back) => makeSkin(U, veiled, back, S.foot === 'bare' ? worn() : null) };
    const syncDripMedium = (id) => {
      const f = FLUIDS[id] || FLUIDS.ink, mat = drip.balls.material;
      drip.HANG = 2 * Math.PI * 0.002 * f.gamma * 0.65 / (RHO * G);
      if (id === 'ink') { mat.color.setRGB(0.003, 0.010, 0.050); mat.transparent = false; mat.opacity = 1; mat.roughness = 0.06; mat.clearcoatRoughness = 0.03; }
      else if (id === 'cream') { mat.color.setRGB(...f.gelColor); mat.transparent = true; mat.opacity = 0.78; mat.roughness = 0.025; mat.clearcoatRoughness = 0.015; }
      else { mat.color.setRGB(...f.gelColor); mat.transparent = f.gelOpacity < 0.85; mat.opacity = Math.min(0.95, f.gelOpacity + 0.14); mat.roughness = 0.035; mat.clearcoatRoughness = 0.02; }
      mat.needsUpdate = true;
    };
    /** place on the tube nearest a point of the resting leg */
    const find = ([x, y, z]) => { const { bind, used, geometry } = near.outer, t = geometry.attributes.aTube.array; let best = 1, at = 0; for (let i = 0; i < used.length; i++) { if (!used[i]) continue; const d = (bind[i * 3] - x) ** 2 + (bind[i * 3 + 1] - y) ** 2 + (bind[i * 3 + 2] - z) ** 2; if (d < best) { best = d; at = i; } } return { i: at, u: Math.atan2(t[at * 3 + 1], t[at * 3]) / (2 * Math.PI), v: t[at * 3 + 2] }; };
    const touch = (e) => {
      const box = el.getBoundingClientRect();
      px.set((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2);
      ray.setFromCamera(px, stage.camera);
      const m = near.root.children.find((o) => o.geometry === near.outer.geometry);
      m.geometry.computeBoundingSphere();
      const h = ray.intersectObject(m, false)[0];
      if (!h) return null;
      const { a, b, c } = h.face, w = h.barycoord, t = m.geometry.attributes.aTube.array;
      const at = (k) => w.x * t[a * 3 + k] + w.y * t[b * 3 + k] + w.z * t[c * 3 + k];
      return { u: Math.atan2(at(1), at(0)) / (2 * Math.PI), v: at(2), p: m.worldToLocal(h.point), normal: h.normal };
    };
    const events = [];
    let pointer = null, lastFrame = performance.now();
    const sample = (e, point) => { events.push({ time: e.timeStamp, point }); e.stopImmediatePropagation(); };
    const down = (e) => {
      if (e.button || pointer !== null) return;
      if (S.tool && S.tool !== 'orbit' && S.tool !== 'fluid') return;
      const point = touch(e);
      if (point) { pointer = e.pointerId; clock = 99; el.setPointerCapture(pointer); sample(e, point); }
    };
    const move = (e) => { if (pointer === e.pointerId) sample(e, touch(e)); };
    const up = (e) => { if (pointer === e.pointerId) { pointer = null; sample(e, null); } };
    const reset = () => { clock = 0; hand = from = pointer = brushString = brushTipAnc = null; events.length = 0; lastFrame = performance.now(); drip.reset(); };
    addEventListener('pointercancel', up);
    el.addEventListener('pointerdown', down, true); el.addEventListener('pointermove', move, true); addEventListener('pointerup', up);
    // where the brush is after a share f of a stroke: it goes from vertex to vertex along the way, so it stays on the leg
    let strokes = []; const along = (s, f) => { s.line ||= Array.from({ length: 17 }, (_, j) => { const e = j / 16 * (s.way.length - 1), i = Math.min(s.way.length - 2, Math.floor(e)); return find(s.way[i].map((x, k) => x + (s.way[i + 1][k] - x) * (e - i))); }); const e = f * 16, j = Math.min(15, Math.floor(e)), w = e - j, { p } = near.outer, A = s.line[j], B = s.line[j + 1], g = (k) => p[A.i * 3 + k] * (1 - w) + p[B.i * 3 + k] * w; let du = B.u - A.u; du -= Math.round(du); return { i: A.i, u: A.u + du * w, v: A.v + (B.v - A.v) * w, p: new Vector3(g(0), g(1), g(2)) }; };
    const act = {
      legs, soak, drip, belt: 0,
      build() { legs.forEach((l, i) => { l.motion = null; l.anchor = { x: l.side * 0.082, z: 0 }; l.build(S.foot, S.shoe, i ? undefined : look); l.motion = new Swing(l, { knee: KNEE, lead: i ? 0.5 : 0, amp: 0.012, yaw: 0.12, seed: 1 + i }); l.motion.q = l.motion.f = -0.02 * i; l.motion.settle(l, S); }); this.clasp(); soak.wear(near); soak.setMedium(S.medium || 'ink'); syncDripMedium(S.medium || 'ink'); strokes = STROKES.map((s) => ({ ...s })); reset(); },
      setMedium(id) { soak.setMedium(id); syncDripMedium(id); this.again(); },
      clasp() { for (const l of legs) if (l.strap && l.strap.closed === S.open) { l.strap.closed = !S.open; if (!S.open) l.motion.settle(l, S); } },
      /** a fresh sock, and the brush starts over */
      again() { soak.clear(); gel?.clear(); strings?.clear(); reset(); },
      aim(name, out) { out.set(...cams[name].at); return out; }, advance(dt) { S.phase += dt * S.speed / 1.4; },
      update(dt) {
        const med = FLUIDS[S.medium || 'ink'] || FLUIDS.ink;
        const d = (S.phase - last) * 1.4, t = d > 0 && d < 0.5 ? d : 0; last = S.phase; for (const l of legs) { l.motion.update(t); l.update(0.15, dt, S); l.U.uCut.value = 0; } clock += t;
        const now = performance.now();
        let cursor = 0;
        for (const { time, point } of events) {
          const end = Math.max(cursor, Math.min(t, t * (time - lastFrame) / Math.max(now - lastFrame, 0.001)));
          const to = point || hand;
          if (hand && end > cursor) soak.pour(to.u, to.v, med.radius, med.rate, hand, cursor, end);
          cursor = end; hand = point;
        }
        events.length = 0; lastFrame = now;
        let tip = hand, on = !!hand;
        if (hand && t > cursor) soak.pour(hand.u, hand.v, med.radius, med.rate, hand, cursor, t);
        else if (!hand) for (const s of strokes) {
          const k = (clock - s.at) / s.take;
          if (k < -0.6 || k > 1.25) continue;
          const a = Math.max(clock - t, s.at), b = Math.min(clock, s.at + s.take);
          tip = { ...along(s, Math.min(1, Math.max(0, k))), off: Math.max(0, -k, k - 1) };
          if (b > a) {
            on = true;
            const boost = med.stringy > 0.5 ? 1.35 : 1.0;
            soak.pour(tip.u, tip.v, med.radius, (s.ml * boost) / s.take, along(s, (a - s.at) / s.take), a - clock + t, b - clock + t);
          }
        }
        soak.update(t); if (S.shoe === 'none') {
          drip.update(t, { sync: !!S.manual });
          // Spawn glistening hanging viscous pendant icicles beneath accumulating underside drops on stringy media (cream/honey/jelly)
          if (strings && med.stringy > 0.5) {
            for (const h of drip.hanging) {
              if (!h.pendant && h.i >= 0 && h.V > drip.HANG * 0.30) {
                h.pendant = true;
                strings.spawnPendant({ type: 'leg', leg: near, layer: near.outer, idx: h.i }, {
                  color: med.gelColor, opacity: Math.max(0.70, med.gelOpacity),
                  radius: 0.0017, length: 0.026 + Math.random() * 0.034, life: 8.5,
                });
              }
            }
          }
        } brush.visible = !!tip; if (tip) {
          v.copy(tip.p); if (tip.normal) n.copy(tip.normal); else n.fromArray(near.outer.nr, tip.i * 3);
          near.root.updateWorldMatrix(true, false); v.applyMatrix4(near.root.matrixWorld); n.transformDirection(near.root.matrixWorld);
          if (from && !hand) v.lerpVectors(from, v, on ? 0.7 : 1); from = v.clone();
          brush.position.copy(v).addScaledVector(n, 0.0005 + (tip.off || 0) * 0.12);
          brush.quaternion.setFromUnitVectors(Y, n.multiplyScalar(0.55).add(new Vector3(0.10, 0.80, 0.30)).normalize());
          if (strings && med.stringy > 0.5 && tip.off > 0.01 && tip.off < 0.16 && tip.i !== undefined) {
            if (!brushString || brushString.snapped) {
              brushTipAnc = { type: 'pointer', pos: brush.position.clone() };
              brushString = strings.spawn({ type: 'leg', leg: near, layer: near.outer, idx: tip.i }, brushTipAnc, {
                color: med.gelColor, opacity: Math.min(0.84, med.gelOpacity + 0.08), radius: 0.0016, maxLen: 0.095, sag: 0.010, life: 1.8,
              });
            } else if (brushTipAnc) {
              brushTipAnc.pos.copy(brush.position);
            }
          } else {
            if (brushString && !brushString.snapped) { brushString.snapped = true; brushString.snapT = 0; }
            brushString = null;
          }
        } else {
          if (brushString && !brushString.snapped) { brushString.snapped = true; brushString.snapT = 0; }
          from = null; brushString = null;
        }
      },
      read() { const r = soak.read(), f = (x, k = 2) => +x.toFixed(k); return { poured: f(soak.poured, 6), film: f(r.film), held: f(r.held), dye: f(r.dye), thickest: f(r.thickest, 0), wet: f(r.wet * 1e4, 1), stained: f(r.stained * 1e4, 1), ...drip.read() }; },
      dispose() { el.removeEventListener('pointerdown', down, true); el.removeEventListener('pointermove', move, true); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); for (const l of legs) { l.dispose(); l.group.removeFromParent(); } soak.dispose(); drip.dispose(); brush.removeFromParent(); brush.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); chair.dispose(); floor.dispose(); },
    };
    return act;
  },
};
