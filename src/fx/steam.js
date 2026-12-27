import {
  InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry,
  Quaternion, ShaderMaterial, Vector3,
} from 'three';

const MAX_WISPS = 56;
const _pos = new Vector3(), _sc = new Vector3(), _q = new Quaternion(), _m = new Matrix4();

const STEAM_VERT = /* glsl */`
  attribute vec4 aMeta; // x: age 0..1, y: seed, z: spin, w: opacity
  varying vec2 vUv;
  varying vec4 vMeta;
  void main() {
    vUv = uv;
    vMeta = aMeta;
    // Camera-facing billboard quad scaled by instanceMatrix scale & translated to instanceMatrix position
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
    float r = length(p);
    if (r > 1.0) discard;
    // Soft curling volumetric vapor plume (never a hard dot!)
    vec2 q = p * 2.1 + vec2(seed * 3.7, -age * 2.2);
    float w1 = fbm(q);
    float w2 = fbm(q * 1.8 + vec2(w1 * 1.4, -age * 1.6));
    float mask = smoothstep(1.0, 0.08, r);
    float cloud = smoothstep(0.22, 0.70, w2) * mask * (0.45 + 0.55 * mask);
    // Smooth fade-in and gentle dissipation
    float env = smoothstep(0.0, 0.18, age) * (1.0 - smoothstep(0.42, 1.0, age));
    float alpha = clamp(cloud * env * op, 0.0, 0.65);
    if (alpha < 0.004) discard;
    // Soft luminous backlit warm-ivory vapor mist
    vec3 col = mix(vec3(0.90, 0.93, 0.98), vec3(1.0, 0.98, 0.95), smoothstep(-0.6, 0.8, p.y)) * 1.15;
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Volumetric warm thermal steam wisps rising gently off warm bare feet, damp stockings,
 * freshly-worn shoe collars (heel-slip gap), and foot-on-ice thermal contact.
 */
export class Steam {
  constructor() {
    this.enabled = false;
    this.wisps = [];
    this.cool = 0;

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

  emit(worldPos, { opacity = 0.26, size = 0.048, speed = 0.075 } = {}) {
    if (this.wisps.length >= MAX_WISPS) this.wisps.shift();
    this.wisps.push({
      pos: worldPos.clone(),
      vel: new Vector3((Math.random() - 0.5) * 0.022, speed * (0.75 + Math.random() * 0.5), (Math.random() - 0.5) * 0.022),
      age: 0,
      life: 1.8 + Math.random() * 1.4,
      size0: size * (0.7 + Math.random() * 0.5),
      seed: Math.random() * 20,
      spin: (Math.random() - 0.5) * 2.4,
      spinVel: (Math.random() - 0.5) * 0.45,
      opacity,
    });
  }

  update(dt, legs = [], { auto = false, intensity = 1 } = {}) {
    const h = Math.min(Math.max(dt, 1e-4), 0.04);
    const shouldEmit = this.enabled || auto;

    if (shouldEmit && legs.length) {
      this.cool -= h;
      if (this.cool <= 0) {
        this.cool = 0.065 / Math.max(0.4, intensity);
        const leg = legs[Math.floor(Math.random() * legs.length)];
        if (leg?.root && leg.outer) {
          leg.root.updateWorldMatrix(true, false);
          // Pick either the warm shoe collar/heel-slip opening, or bare/socked instep & toes!
          const shod = leg.shoe !== 'none';
          const localPt = shod
            ? new Vector3((Math.random() - 0.5) * 0.042, 0.058 + Math.random() * 0.025, 0.025 + Math.random() * 0.085)
            : new Vector3((Math.random() - 0.5) * 0.045, 0.025 + Math.random() * 0.045, 0.055 + Math.random() * 0.145);
          leg.toWorld(localPt, 0.5);
          this.emit(localPt, {
            opacity: (shod ? 0.52 : 0.56) * intensity,
            size: shod ? 0.062 : 0.072,
            speed: 0.075,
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
      // Gentle buoyancy + horizontal curling drift
      w.pos.x += (w.vel.x + Math.sin(w.age * 2.1 + w.seed) * 0.015) * h;
      w.pos.y += w.vel.y * (1 - 0.35 * t) * h;
      w.pos.z += (w.vel.z + Math.cos(w.age * 1.8 + w.seed) * 0.015) * h;
      w.spin += w.spinVel * h;
      const s = w.size0 * (0.75 + 1.65 * t);
      _sc.set(s, s * 1.25, 1);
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
