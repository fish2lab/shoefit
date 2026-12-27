import { DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, Matrix4, MeshPhysicalMaterial, Quaternion, Vector3 } from 'three';
import { bendWeight } from '../foot/layer.js';

const MAX = 420, RIM = 28, G = 9.8, Y = new Vector3(0, 1, 0);
/** small seeded generator, so that a scripted capture replays */
const random = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** outline of what a shoe, a sock or a foot stands on, rest space: the outermost downward-facing vertex in each direction from the long axis. The arch, and the sole above a heel, never touch */
function rim(leg) {
  const best = Array.from({ length: RIM }, () => ({ d: -1 }));
  const skins = leg.info ? ['sole', 'heel'].map((k) => leg.head.meshes[`${leg.meshKey || leg.shoe}.${k}`]) : [{ pos: leg.outer.base.pos, nrm: leg.outer.bn }];
  for (const { pos: P, nrm: Q } of skins) { for (let i = 0; i < P.length; i += 3) { if (Q[i + 1] > -0.7 || P[i + 1] > 0.009) continue; const x = P[i] + 0.004, z = P[i + 2] - 0.112, a = Math.atan2(x * 2.4, z), b = best[Math.floor((a / (2 * Math.PI) + 0.5) * RIM) % RIM], d = Math.hypot(x * 2.4, z); if (d > b.d) Object.assign(b, { d, p: new Vector3(P[i], P[i + 1], P[i + 2]), out: new Vector3(x, 0, z * 0.45).normalize() }); } }
  return best.filter((b) => b.p).map((b) => ({ ...b, w: bendWeight(b.p.z, leg.M.z), now: new Vector3(), was: null }));
}

/** clear water on a dark set: what shows is the reflected lamp, and its light gathered on the far side of the drop */
export function clearWater() {
  const mat = new MeshPhysicalMaterial({ color: 0x3a464d, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.55, depthWrite: false, envMapIntensity: 1.8 });
  mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float edge = 1. - abs(dot(normal, normalize(vViewPosition))); outgoingLight = outgoingLight*mix(.25, 1., edge*edge) + reflectedLight.directSpecular + vec3(.55, .62, .70)*pow(max(-normal.y, 0.), 2.5)*(1. - .5*edge); diffuseColor.a = clamp(.05 + .35*edge*edge + dot(outgoingLight, vec3(.5)), 0., 1.);\n#include <opaque_fragment>'); };
  return mat;
}

/** Drops thrown up where a sole meets standing water. Ballistic, in the walker's frame; where one lands it goes back into the water. */
export class Splash {
  constructor(scene, water) {
    this.scene = scene; this.water = water; this.rnd = random(7); this.live = []; this.legs = [];
    this.mesh = new InstancedMesh(new IcosahedronGeometry(1, 2), clearWater(), MAX); this.mesh.instanceMatrix.setUsage(DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 3; scene.add(this.mesh);
  }
  /** follow these shoes; call after every Leg.build. update() writes how wet each sole is into wets[i].value. drips: feet without shoes let go of their own water, fx/drip.js */
  wade(legs, wets, drips = false) { this.drips = drips; this.legs = legs.map((leg, i) => ({ leg, wet: wets[i], rim: rim(leg), hit: 0 })); }
  throw(p, v, r) { if (this.live.length < MAX) this.live.push({ p: p.clone(), v, r }); }
  update(dt, belt, speed) {
    const { water, rnd, live } = this, side = () => rnd() * 2 - 1;
    for (const L of this.legs) {
      L.hit = 0; if (!(dt > 0)) continue;
      const { leg, wet } = L, flip = leg.side; leg.yaw.updateWorldMatrix(true, false); let deepest = 0, touch = 0;
      for (const b of L.rim) {
        leg.toWorld(b.now.copy(b.p), b.w); const d = water.at(b.now.z, b.now.x, belt), y = b.now.y * 1000; if (y < 1.5) { touch++; deepest = Math.max(deepest, d); }
        if (b.was && b.was.distanceTo(b.now) < 0.2) {
          const vy = (b.now.y - b.was.y) / dt, fore = (b.now.z - b.was.z) / dt + speed, sink = Math.min(1, d / 2.5); let n = 0, k = 0;
          if (d > 0.3 && y < d + 0.8 && vy < -0.06) { k = Math.min(1.6, -vy / 0.35); n = 1500 * k * sink * dt; }                     // pressed out sideways as the sole comes down
          else if (d > 0.3 && y > d * 0.5 && y < d + 9 && vy > 0.12) { k = Math.min(1, vy / 0.8); n = 220 * k * sink * dt; }              // dragged up and dropped as it leaves
          for (let q = Math.floor(n + rnd()); q > 0; q--) {
            const s = Math.min(1.5, k) * (0.30 + 1.15 * rnd() ** 2), v = b.out.clone(); v.x *= flip; v.multiplyScalar(vy < 0 ? s : 0.12).add(new Vector3(side() * 0.12, vy < 0 ? s * (0.55 + 1.05 * rnd()) : 0.15 + 0.45 * vy * rnd(), side() * 0.14 + 0.3 * fore - speed)); this.throw(b.now.clone().setY(d / 1000 + 0.001), v, 0.00045 + 0.0017 * rnd() ** 3); if (vy < 0) L.hit += k * sink;
          }
        }
        // a wet sole drips while it swings
        if (!this.drips && y > 12 && wet.value > 0.2 && rnd() < 0.35 * wet.value * dt) this.throw(b.now, new Vector3(0, -0.05, (b.now.z - (b.was?.z ?? b.now.z)) / dt * 0.6), 0.0009 + 0.0006 * rnd());
        (b.was ||= new Vector3()).copy(b.now);
      }
      if (touch && deepest > 0.3) wet.value = 1; else if (touch) L.pressed = true; else if (L.pressed) { L.pressed = false; wet.value *= 0.62; }      // every dry step leaves some of the water behind
    }
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), u = new Vector3(); let n = 0;
    for (let i = live.length - 1; i >= 0; i--) {
      const o = live[i]; o.v.y -= G * dt; o.p.addScaledVector(o.v, dt); const d = water.at(o.p.z, o.p.x, belt);
      if (o.p.y <= d / 1000) { water.drop(o.p.x, o.p.z, belt, o.r, d > 0.3 ? Math.min(1.6, o.r * 900) : 0); live.splice(i, 1); continue; }
      const v = o.v.length(), k = 1 + Math.min(1.1, v * 0.55); q.setFromUnitVectors(Y, u.copy(o.v).divideScalar(v || 1)); this.mesh.setMatrixAt(n++, m.compose(o.p, q, s.set(o.r / Math.sqrt(k), o.r * k, o.r / Math.sqrt(k))));
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true;
  }
  reset() { this.live.length = 0; this.mesh.count = 0; for (const L of this.legs) { L.pressed = false; for (const b of L.rim) b.was = null; } }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}
