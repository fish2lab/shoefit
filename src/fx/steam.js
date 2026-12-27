import {
  InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry,
  Quaternion, ShaderMaterial, Vector3,
} from 'three';

const MAX_WISPS = 48;
const _sc = new Vector3(), _q = new Quaternion(), _m = new Matrix4();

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
    // Delicate translucent curling filament of warm vapor — restrained, silky, never smoky!
    vec2 q = p * vec2(2.6, 1.8) + vec2(seed * 3.7 + sin(p.y * 3.0 + age * 2.0) * 0.25, -age * 1.9);
    float w1 = fbm(q);
    float w2 = fbm(q * 1.9 + vec2(w1 * 1.2, -age * 1.4));
    float mask = smoothstep(1.0, 0.18, r);
    float ribbon = smoothstep(0.38, 0.84, w2) * mask * mask;
    float env = smoothstep(0.0, 0.28, age) * (1.0 - smoothstep(0.45, 1.0, age));
    float alpha = clamp(ribbon * env * op, 0.0, 0.24);
    if (alpha < 0.002) discard;
    vec3 col = mix(vec3(0.88, 0.91, 0.96), vec3(0.99, 0.97, 0.95), smoothstep(-0.6, 0.8, p.y));
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Restrained volumetric warm vapor wisps:
 *  - Gently rises from warm freshly-taken-off shoes resting beside the feet,
 *  - Escapes subtly from inside the sealed transparent rain-bag mouth (rainbag),
 *  - Optionally curls softly off warm bare feet / damp stockings / warm shoe collars when toggled on.
 */
export class Steam {
  constructor() {
    this.enabled = false;
    this.wisps = [];
    this.cool = 0;
    this.shoeCool = 0;
    this.bagCool = 0;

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

  emit(worldPos, { opacity = 0.16, width = 0.036, height = 0.064, speed = 0.038 } = {}) {
    if (this.wisps.length >= MAX_WISPS) this.wisps.shift();
    this.wisps.push({
      pos: worldPos.clone(),
      vel: new Vector3((Math.random() - 0.5) * 0.011, speed * (0.78 + Math.random() * 0.44), (Math.random() - 0.5) * 0.011),
      age: 0,
      life: 2.2 + Math.random() * 1.4,
      w0: width * (0.75 + Math.random() * 0.45),
      h0: height * (0.75 + Math.random() * 0.45),
      seed: Math.random() * 20,
      spin: (Math.random() - 0.5) * 0.45,
      spinVel: (Math.random() - 0.5) * 0.16,
      opacity,
    });
  }

  update(dt, legs = [], { auto = false, intensity = 1, takenOff = null } = {}) {
    const h = Math.min(Math.max(dt, 1e-4), 0.04);

    // 1. Subtle restrained vapor from freshly taken-off shoes resting beside bare/socked feet (always gently visible when taken off, slightly richer if steam toggled on)
    const shoeOpenings = takenOff?.openings?.() || [];
    if (shoeOpenings.length) {
      this.shoeCool -= h;
      if (this.shoeCool <= 0) {
        this.shoeCool = this.enabled ? 0.24 : 0.42;
        const pt = shoeOpenings[Math.floor(Math.random() * shoeOpenings.length)].clone();
        pt.x += (Math.random() - 0.5) * 0.024;
        pt.z += (Math.random() - 0.5) * 0.045;
        this.emit(pt, {
          opacity: this.enabled ? 0.22 : 0.14,
          width: 0.032, height: 0.056, speed: 0.032,
        });
      }
    }

    // 2. Trapped warm vapor inside the transparent plastic rain-bag (rainbag): faint mist drifting inside the lower bag & out the ruffled top opening!
    const bagLegs = legs.filter((l) => l?.Shoe?.rainbag);
    if (bagLegs.length) {
      this.bagCool -= h;
      if (this.bagCool <= 0) {
        this.bagCool = this.enabled ? 0.22 : 0.38;
        const leg = bagLegs[Math.floor(Math.random() * bagLegs.length)];
        leg.root.updateWorldMatrix(true, false);
        const inside = Math.random() < 0.65;
        const lp = inside
          ? new Vector3((Math.random() - 0.5) * 0.036, 0.10 + Math.random() * 0.11, 0.02 + Math.random() * 0.05)
          : new Vector3((Math.random() - 0.5) * 0.042, 0.275 + Math.random() * 0.025, 0.015 + Math.random() * 0.03);
        leg.toWorld(lp, 0.5);
        this.emit(lp, {
          opacity: this.enabled ? 0.20 : 0.13,
          width: inside ? 0.028 : 0.034,
          height: inside ? 0.048 : 0.056,
          speed: inside ? 0.022 : 0.034,
        });
      }
    }

    // 3. Explicit user-toggled warm vapor (or foot-on-ice thermal contact): delicate restrained curls off feet / shoe collars
    if ((this.enabled || auto) && legs.length) {
      this.cool -= h;
      if (this.cool <= 0) {
        this.cool = 0.24 / Math.max(0.5, intensity);
        const leg = legs[Math.floor(Math.random() * legs.length)];
        if (leg?.root && leg.outer) {
          leg.root.updateWorldMatrix(true, false);
          const shod = leg.shoe !== 'none';
          const localPt = shod
            ? new Vector3((Math.random() - 0.5) * 0.034, 0.056 + Math.random() * 0.018, 0.030 + Math.random() * 0.075)
            : new Vector3((Math.random() - 0.5) * 0.040, 0.024 + Math.random() * 0.038, 0.055 + Math.random() * 0.135);
          leg.toWorld(localPt, 0.5);
          this.emit(localPt, {
            opacity: (shod ? 0.17 : 0.19) * intensity,
            width: 0.034, height: 0.062, speed: 0.038,
          });
        }
      }
    }

    let keep = 0;
    const meta = this.aMeta.array;
    for (let i = 0; i < this.wisps.length; i++) {
      const w = this.wisps[i];
      w.age += h;
      if (w.age >= w.life) continue;
      const t = w.age / w.life;
      w.pos.x += (w.vel.x + Math.sin(w.age * 1.6 + w.seed) * 0.009) * h;
      w.pos.y += w.vel.y * (1 - 0.30 * t) * h;
      w.pos.z += (w.vel.z + Math.cos(w.age * 1.4 + w.seed) * 0.009) * h;
      w.spin += w.spinVel * h;
      const grow = 0.80 + 1.15 * t;
      _sc.set(w.w0 * grow, w.h0 * grow, 1);
      _m.compose(w.pos, _q, _sc);
      this.mesh.setMatrixAt(keep, _m);
      const o = keep * 4;
      meta[o] = t; meta[o + 1] = w.seed; meta[o + 2] = w.spin; meta[o + 3] = w.opacity;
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
