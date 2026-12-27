import {
  InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry,
  Quaternion, ShaderMaterial, Vector3,
} from 'three';

const MAX_WISPS = 48;
const _sc = new Vector3(), _q = new Quaternion(), _m = new Matrix4();
const _lp = new Vector3(), _wp = new Vector3();

const STEAM_VERT = /* glsl */`
  attribute vec4 aMeta; // x: age 0..1, y: seed, z: spin, w: opacity
  varying vec2 vUv;
  varying vec4 vMeta;
  void main() {
    vUv = uv;
    vMeta = aMeta;
    vec3 center = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float sx = length(instanceMatrix[0].xyz);
    float sy = length(instanceMatrix[1].xyz);
    float ang = aMeta.z;
    float c = cos(ang), s = sin(ang);
    vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * vec2(sx, sy);
    vec4 mv = viewMatrix * vec4(center, 1.0);
    mv.xy += p;
    gl_Position = projectionMatrix * mv;
  }
`;

const STEAM_FRAG = /* glsl */`
  varying vec2 vUv;
  varying vec4 vMeta;
  float h2(vec2 p){ vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y); }
  float fbm(vec2 p){
    float s = 0.0, a = 0.55;
    for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.08 + vec2(1.7, 3.1); a *= 0.5; }
    return s;
  }
  void main() {
    float age = vMeta.x, seed = vMeta.y, op = vMeta.w;
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p * vec2(1.25, 0.92));
    if (r > 1.0) discard;
    vec2 q = p * vec2(2.6, 1.8) + vec2(seed * 3.7 + sin(p.y * 3.0 + age * 2.0) * 0.25, -age * 1.9);
    float w1 = fbm(q);
    float w2 = fbm(q * 1.9 + vec2(w1 * 1.2, -age * 1.4));
    float mask = smoothstep(1.0, 0.18, r);
    float ribbon = smoothstep(0.38, 0.84, w2) * mask * mask;
    float env = smoothstep(0.0, 0.28, age) * (1.0 - smoothstep(0.45, 1.0, age));
    float alpha = clamp(ribbon * env * op, 0.0, 0.22);
    if (alpha < 0.002) discard;
    vec3 col = mix(vec3(0.88, 0.91, 0.96), vec3(0.99, 0.97, 0.95), smoothstep(-0.6, 0.8, p.y));
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Physically constrained volumetric warm vapor wisps:
 *  - Sealed rain-cover bag (`rainbag`): impermeable PE film traps ALL moisture inside below the rubber-band
 *    cinch (y < 0.258 m), condensing onto the inner plastic wall instead of passing through the bag boundary!
 *    Internal wisps (if any) are strictly tracked in leg-local space and clamped inside the inner bag radius
 *    and below the cinch, fading out upon reaching the sealed top boundary — never piercing outside the bag!
 *  - Transparent / opaque enclosed shoes: vapor NEVER escapes through the solid toe box or side vamp; it only
 *    vents gently upward from the open collar / lifted heel gap (while enclosed moisture condenses on clear shoe walls).
 *  - Freshly taken-off shoes & bare/socked feet: gentle restrained warm curls rise freely upward.
 */
export class Steam {
  constructor() {
    this.enabled = false;
    this.wisps = [];
    this.cool = 0;
    this.shoeCool = 0;
    this.bagCool = 0;
    this.prevBelt = 0;

    const geo = this.geometry = new PlaneGeometry(1, 1);
    this.aMeta = new InstancedBufferAttribute(new Float32Array(MAX_WISPS * 4), 4).setUsage(35048);
    geo.setAttribute('aMeta', this.aMeta);
    this.material = new ShaderMaterial({
      vertexShader: STEAM_VERT, fragmentShader: STEAM_FRAG,
      transparent: true, depthWrite: false,
    });
    this.mesh = new InstancedMesh(geo, this.material, MAX_WISPS);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.userData.noAO = true;
  }

  get active() { return this.wisps.length > 0; }

  clear() {
    this.wisps.length = 0;
    this.mesh.count = 0;
  }

  /** Emit either a free world-space wisp or a strictly contained leg-local trapped wisp (e.g. inside rainbag). */
  emit(pos, { opacity = 0.15, width = 0.032, height = 0.056, speed = 0.034, life = 2.4, trapLeg = null, maxY = Infinity, maxR = Infinity } = {}) {
    if (this.wisps.length >= MAX_WISPS) this.wisps.shift();
    this.wisps.push({
      pos: pos.clone(),
      vel: new Vector3((Math.random() - 0.5) * (trapLeg ? 0.004 : 0.010), speed * (0.78 + Math.random() * 0.44), (Math.random() - 0.5) * (trapLeg ? 0.004 : 0.010)),
      age: 0,
      life: life * (0.82 + Math.random() * 0.36),
      w0: width * (0.78 + Math.random() * 0.40),
      h0: height * (0.78 + Math.random() * 0.40),
      seed: Math.random() * 20,
      spin: (Math.random() - 0.5) * 0.40,
      spinVel: (Math.random() - 0.5) * 0.14,
      opacity,
      trapLeg,
      maxY,
      maxR,
    });
  }

  update(dt, legs = [], { auto = false, intensity = 1, takenOff = null, belt = 0, sceneId = '' } = {}) {
    const h = Math.min(Math.max(dt, 1e-4), 0.04);
    const dBelt = belt - this.prevBelt;
    this.prevBelt = belt;

    // 1. Freshly taken-off shoes resting beside bare/socked feet: gentle restrained wisps rising right off open insoles
    //    (skip out-of-focus background shoes in `ink` when user hasn't explicitly toggled steam ON)
    const shoeOpenings = (sceneId === 'ink' && !this.enabled) ? [] : (takenOff?.openings?.() || []);
    if (shoeOpenings.length) {
      this.shoeCool -= h;
      if (this.shoeCool <= 0) {
        this.shoeCool = this.enabled ? 0.30 : 0.55;
        const pt = shoeOpenings[Math.floor(Math.random() * shoeOpenings.length)].clone();
        pt.x += (Math.random() - 0.5) * 0.018;
        pt.z += (Math.random() - 0.5) * 0.036;
        this.emit(pt, {
          opacity: this.enabled ? 0.16 : 0.09,
          width: 0.024, height: 0.038, speed: 0.024, life: 1.5,
        });
      }
    }

    // 2. Sealed Rain-Cover Bag (`rainbag`):
    //    STRICT PHYSICAL CONTAINMENT — moisture stays trapped INSIDE the sealed plastic walls below the rubber-band cinch (y < 0.242 m)!
    //    Zero wisps escape sideways or through the sealed toe/ankle walls. Wisps live in leg-local space clamped strictly inside the shin/ankle chamber!
    const bagLegs = legs.filter((l) => l?.Shoe?.rainbag);
    if (bagLegs.length) {
      this.bagCool -= h;
      if (this.bagCool <= 0) {
        this.bagCool = this.enabled ? 0.30 : 0.52;
        const leg = bagLegs[Math.floor(Math.random() * bagLegs.length)];
        // Spawn strictly inside the warm ankle-to-shin air pocket centered on shin axis (x=0, z=0.052)
        const ang = Math.random() * Math.PI * 2;
        const rad = 0.010 + Math.random() * 0.014;
        const localStart = new Vector3(Math.cos(ang) * rad, 0.088 + Math.random() * 0.085, 0.052 + Math.sin(ang) * rad);
        this.emit(localStart, {
          opacity: this.enabled ? 0.16 : 0.10,
          width: 0.017, height: 0.028, speed: 0.016, life: 1.7,
          trapLeg: leg, maxY: 0.238, maxR: 0.030,
        });
      }
    }

    // 3. Explicit user-toggled warm vapor (or foot-on-ice thermal contact):
    //    Obeys physical enclosure boundaries for every footwear type!
    if ((this.enabled || auto) && legs.length) {
      this.cool -= h;
      if (this.cool <= 0) {
        this.cool = 0.26 / Math.max(0.5, intensity);
        const leg = legs[Math.floor(Math.random() * legs.length)];
        if (leg?.root && leg.outer) {
          // If wearing sealed rainbag, DO NOT emit outside-wall shoe-collar steam! (Handled strictly inside by #2 above)
          if (!leg.Shoe.rainbag) {
            leg.root.updateWorldMatrix(true, false);
            const shod = leg.shoe !== 'none';
            if (shod) {
              // Enclosed shoe: vapor ONLY escapes through the open collar / lifted heel gap (z: 0.015..0.085, NEVER through solid toe box!)
              const gapBoost = Math.min(1, leg.heelGap() * 120);
              const localPt = new Vector3(
                (Math.random() - 0.5) * 0.028,
                0.062 + Math.random() * 0.012,
                0.018 + Math.random() * 0.068,
              );
              leg.toWorld(localPt, 0.25);
              this.emit(localPt, {
                opacity: (0.12 + 0.05 * gapBoost) * intensity,
                width: 0.028, height: 0.052, speed: 0.034,
              });
            } else {
              // Bare or socked foot: warm vapor rises freely off toes, arch, and heel
              const localPt = new Vector3(
                (Math.random() - 0.5) * 0.038,
                0.024 + Math.random() * 0.036,
                0.045 + Math.random() * 0.140,
              );
              leg.toWorld(localPt, 0.5);
              this.emit(localPt, {
                opacity: 0.17 * intensity,
                width: 0.032, height: 0.058, speed: 0.036,
              });
            }
          }
        }
      }
    }

    let keep = 0;
    const meta = this.aMeta.array;
    for (let i = 0; i < this.wisps.length; i++) {
      const w = this.wisps[i];
      w.age += h;
      if (w.age >= w.life) continue;
      // If trapped inside a sealed rainbag, drop wisp if leg no longer wears rainbag
      if (w.trapLeg && !w.trapLeg.Shoe?.rainbag) continue;
      const t = w.age / w.life;

      if (w.trapLeg) {
        // Integrate strictly inside leg-local space bounded by the sealed plastic wall & rubber band ceiling!
        w.pos.x += (w.vel.x + Math.sin(w.age * 2.0 + w.seed) * 0.003) * h;
        w.pos.y += w.vel.y * (1 - 0.45 * t) * h;
        w.pos.z += (w.vel.z + Math.cos(w.age * 1.8 + w.seed) * 0.003) * h;
        // Clamp radially inside inner bag radius around shin axis (0, y, 0.052)
        const dx = w.pos.x, dz = w.pos.z - 0.052;
        const r = Math.hypot(dx, dz);
        if (r > w.maxR) {
          const s = w.maxR / r;
          w.pos.x *= s; w.pos.z = 0.052 + dz * s;
          w.vel.x *= -0.4; w.vel.z *= -0.4;
        }
        // Stop cleanly under the rubber-band cinch ceiling (condenses on upper inner wall instead of clipping out!)
        let ceilFade = 1;
        if (w.pos.y > w.maxY) {
          w.pos.y = w.maxY;
          w.vel.y = 0;
          ceilFade = Math.max(0, 1 - (t - 0.45) * 2.2);
        }
        // Transform with the exact shin bone (uLeg[1]) above the ankle so trapped steam rides inside the flexing bag!
        w.trapLeg.root.updateWorldMatrix(true, false);
        _lp.copy(w.pos);
        const shinM = w.trapLeg.U?.uLeg?.value?.[1];
        if (shinM && w.pos.y > 0.11) {
          const blend = Math.min(1, (w.pos.y - 0.11) / 0.06);
          _wp.copy(_lp).applyMatrix4(shinM);
          _lp.lerp(_wp, blend);
        }
        _wp.copy(_lp).applyMatrix4(w.trapLeg.root.matrixWorld);
        const grow = 0.72 + 0.36 * t; // stays compact inside sealed plastic walls!
        _sc.set(w.w0 * grow, w.h0 * grow, 1);
        _m.compose(_wp, _q, _sc);
        this.mesh.setMatrixAt(keep, _m);
        const o = keep * 4;
        meta[o] = t; meta[o + 1] = w.seed; meta[o + 2] = w.spin; meta[o + 3] = w.opacity * ceilFade;
      } else {
        // Scroll free wisps with treadmill belt so walking shoes don't leave ghost smudges hovering behind!
        if (dBelt) w.pos.z -= dBelt * 0.65;
        w.pos.x += (w.vel.x + Math.sin(w.age * 1.6 + w.seed) * 0.008) * h;
        w.pos.y += w.vel.y * (1 - 0.30 * t) * h;
        w.pos.z += (w.vel.z + Math.cos(w.age * 1.4 + w.seed) * 0.008) * h;
        w.spin += w.spinVel * h;
        const grow = 0.80 + 1.05 * t;
        _sc.set(w.w0 * grow, w.h0 * grow, 1);
        _m.compose(w.pos, _q, _sc);
        this.mesh.setMatrixAt(keep, _m);
        const o = keep * 4;
        meta[o] = t; meta[o + 1] = w.seed; meta[o + 2] = w.spin; meta[o + 3] = w.opacity;
      }
      this.wisps[keep++] = w;
    }
    this.wisps.length = keep;
    this.mesh.count = keep;
    if (keep > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.aMeta.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
