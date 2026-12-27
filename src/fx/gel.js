import {
  InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Raycaster,
  ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { evalAnchor } from './strings.js';

const MAX_BLOBS = 260;
const UP = new Vector3(0, 1, 0);
const _p = new Vector3(), _n = new Vector3(), _v = new Vector3(), _dir = new Vector3();
const _t1 = new Vector3(), _t2 = new Vector3(), _acc = new Vector3(), _sc = new Vector3();
const _q = new Quaternion(), _m = new Matrix4();

/** Preset liquid/gel squirt styles for the water-gun / squeeze-bottle tool */
export const GEL_STYLES = {
  jelly: { name: '樱花啫喱', color: [1.0, 0.56, 0.74], opacity: 0.66, jiggle: 0.9, slump: 0.48, stringy: 0.95, radius: 0.0052 },
  clear: { name: '晶透水液', color: [0.82, 0.94, 1.0], opacity: 0.46, jiggle: 0.6, slump: 0.85, stringy: 0.55, radius: 0.0046 },
  honey: { name: '拉丝蜂蜜', color: [0.95, 0.50, 0.04], opacity: 0.78, jiggle: 0.5, slump: 0.62, stringy: 1.0,  radius: 0.0050 },
  cream: { name: '奶白乳液', color: [0.98, 0.96, 0.91], opacity: 0.90, jiggle: 0.7, slump: 0.42, stringy: 0.72, radius: 0.0054 },
  ink:   { name: '浓墨水柱', color: [0.04, 0.09, 0.26], opacity: 0.88, jiggle: 0.5, slump: 0.78, stringy: 0.45, radius: 0.0046 },
};

const GEL_VERT = /* glsl */`
  attribute vec4 aTint;
  attribute vec4 aWobble; // xyz: subtle liquid ripple/jiggle, w: splat blend (0 = flying jet streak, 1 = flat wet splash)
  attribute vec4 aSeed;   // x: phase1, y: phase2, z: streak irregularity, w: downward drip runlet elongation
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vTint;
  varying float vThick;
  varying float vSplat;
  varying float vEdge;

  vec3 deform(vec3 p, vec4 wob, vec4 sd) {
    float splat = wob.w;
    // Ultra-sleek flat wet liquid film profile on impact (hugging surface tightly, never a chunky lump!)
    float yFlat = mix(p.y, max(p.y, -0.02) * 0.62 + 0.02, splat);
    float rXZ = length(p.xz);
    float ang = atan(p.z, p.x);

    // Directional splash taper: broader rounded head at +X (impact/drip front), tapered wet tail at -X!
    float tail = mix(1.0, 0.72 + 0.38 * smoothstep(-0.9, 0.7, p.x), splat);
    float ripple = 1.0 + sd.z * splat * (
      0.16 * sin(ang * 2.0 + sd.x) +
      0.11 * sin(ang * 4.0 + sd.y) +
      0.06 * cos(ang * 6.0 - sd.x)
    ) * smoothstep(0.18, 0.96, rXZ);
    vec3 q = vec3(p.x * ripple, yFlat, p.z * ripple * tail);

    // Gravity runlet elongation along local +X (down-slope / impact splash trail)
    float run = sd.w * splat;
    q.x += run * smoothstep(-0.35, 0.95, p.x) * (0.35 + 0.65 * smoothstep(-0.02, 0.55, q.y));
    // Slight bulb at the leading drip tip
    float headBulb = 1.0 + 0.24 * clamp(run * 0.4, 0.0, 1.0) * smoothstep(0.25, 0.95, p.x);
    q.y *= headBulb;

    // Subtle elastic surface quiver on impact / step
    float flex = smoothstep(0.0, 0.6, q.y);
    q.x += wob.x * flex * 0.24;
    q.z += wob.z * flex * 0.24;
    float sy = clamp(1.0 + wob.y * 0.25 * flex, 0.72, 1.32);
    q.y *= sy;
    return q;
  }

  void main() {
    vTint = aTint;
    vSplat = aWobble.w;
    vec3 p = deform(position, aWobble, aSeed);
    vec3 n0 = normalize(position);
    vec3 tA = normalize(abs(n0.y) < 0.9 ? cross(vec3(0.0, 1.0, 0.0), n0) : cross(vec3(1.0, 0.0, 0.0), n0));
    vec3 tB = cross(n0, tA);
    float eps = 0.035;
    vec3 dA = deform(normalize(position + tA * eps), aWobble, aSeed) - p;
    vec3 dB = deform(normalize(position + tB * eps), aWobble, aSeed) - p;
    vec3 nLoc = normalize(cross(dA, dB));
    if (dot(nLoc, n0) < 0.0) nLoc = -nLoc;

    vThick = smoothstep(0.0, 0.55, p.y);
    vEdge = smoothstep(0.45, 0.98, length(position.xz));
    vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
    vWPos = wp.xyz;
    vWNrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * nLoc);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GEL_FRAG = /* glsl */`
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vTint;
  varying float vThick;
  varying float vSplat;
  varying float vEdge;

  void main() {
    vec3 N = normalize(vWNrm);
    vec3 V = normalize(cameraPosition - vWPos);
    float ndv = max(dot(N, V), 0.0);
    float fres = pow(1.0 - ndv, 3.2);
    float rim = pow(1.0 - ndv, 1.6);
    vec3 R = reflect(-V, N);

    // Razor-sharp wet liquid specular highlights (key softbox + side window + rim)
    vec3 L1 = normalize(vec3(0.30, 0.92, 0.24));
    vec3 L2 = normalize(vec3(-0.70, 0.50, -0.50));
    vec3 L3 = normalize(vec3(0.35, 0.14, 0.92));
    float spec1 = pow(max(dot(R, L1), 0.0), 320.0) * 5.2;
    float spec2 = pow(max(dot(R, L2), 0.0), 110.0) * 1.2;
    float spec3 = pow(max(dot(R, L3), 0.0), 180.0) * 3.0;
    float card = pow(max(dot(R, L1), 0.0), 32.0) * 0.36 + pow(max(dot(R, L3), 0.0), 26.0) * 0.28;

    // Bright internal refraction edge crescent + dark contact meniscus shadow so thin splashes read cleanly
    float caustic = pow(max(dot(-V, normalize(L1 + N * 0.55)), 0.0), 2.8) * 1.2;
    vec3 tint = vTint.rgb;
    vec3 deepTint = tint * tint * 0.52;
    float isOpaque = smoothstep(0.84, 0.94, vTint.a);
    vec3 body = mix(tint * 0.42, deepTint, rim * 0.8 + vEdge * 0.35) + tint * caustic * (0.7 + 0.3 * (1.0 - isOpaque));
    body *= mix(0.55, 1.0, smoothstep(0.0, 0.28, vThick));
    vec3 milkyBody = tint * (0.52 + 0.48 * max(dot(N, L1), 0.0));
    vec3 baseCol = mix(body, milkyBody, isOpaque);

    vec3 specCol = vec3(1.0, 0.99, 0.98) * (spec1 + spec2 + spec3) + mix(vec3(0.95, 0.98, 1.0), tint, 0.22) * (fres * 1.15 + card);
    vec3 col = baseCol + specCol;

    // Translucent thin wet liquid film: clear center letting skin/weave show through, glossy highlight + crisp meniscus rim
    float clearA = mix(vTint.a * 0.26, min(0.88, vTint.a * 0.96), rim * 0.72 + vEdge * 0.38);
    float alpha = mix(clearA, vTint.a * (0.72 + 0.28 * vThick), isOpaque);
    // Taper alpha smoothly to zero at very outer feather edge so splats merge naturally into skin/stocking
    float feather = 1.0 - smoothstep(0.86, 1.0, vEdge) * 0.45 * vSplat;
    alpha = clamp((alpha + fres * 0.55 + clamp(spec1 + spec3, 0.0, 1.0) * 0.88) * feather, 0.08, 0.97);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Water-gun / Squeeze-bottle Liquid & Gel Squirt System (小水枪液柱与细密飞溅).
 * Fires rapid coherent high-speed liquid jet streams that flatten on impact into sleek, thin
 * directional splash streaks, gravity runlets, radial fine micro-mist droplets, and delicate strings.
 */
export class GelSystem {
  constructor() {
    this.blobs = [];
    this.ray = new Raycaster();
    this.prevBelt = 0;

    const geo = this.geometry = new SphereGeometry(1, 22, 16);
    this.aTint = new InstancedBufferAttribute(new Float32Array(MAX_BLOBS * 4), 4).setUsage(35048);
    this.aWobble = new InstancedBufferAttribute(new Float32Array(MAX_BLOBS * 4), 4).setUsage(35048);
    this.aSeed = new InstancedBufferAttribute(new Float32Array(MAX_BLOBS * 4), 4).setUsage(35048);
    geo.setAttribute('aTint', this.aTint);
    geo.setAttribute('aWobble', this.aWobble);
    geo.setAttribute('aSeed', this.aSeed);

    this.material = new ShaderMaterial({
      vertexShader: GEL_VERT, fragmentShader: GEL_FRAG,
      transparent: true, depthWrite: false,
    });

    this.mesh = new InstancedMesh(geo, this.material, MAX_BLOBS);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.userData.noAO = true;
  }

  get active() { return this.blobs.length > 0; }

  /** Fire a coherent water-gun squirt burst (multiple fast slender jet pulses + fine mist) from nozzle toward target! */
  squirt(origin, target, styleId = 'jelly', { count = 4, speed = 4.6, spread = 0.018, onHit = null } = {}) {
    const st = GEL_STYLES[styleId] || GEL_STYLES.jelly;
    let first = null;
    for (let k = 0; k < count; k++) {
      const jitter = new Vector3(
        (Math.random() - 0.5) * spread,
        (Math.random() - 0.5) * spread,
        (Math.random() - 0.5) * spread,
      );
      const aim = target.clone().add(jitter);
      const dist = Math.max(0.05, origin.distanceTo(aim));
      const spd = speed * (0.90 + Math.random() * 0.22);
      const flightT = Math.min(0.32, dist / spd);
      const vel = aim.sub(origin).divideScalar(flightT);
      vel.y += 0.5 * 7.8 * flightT;

      // Stagger each pulse along the stream so it reads as a continuous arched liquid squirt jet!
      const startPos = origin.clone().addScaledVector(vel, k * 0.0085);
      const r = st.radius * (k === 0 ? 0.95 + Math.random() * 0.30 : 0.45 + Math.random() * 0.55);
      const b = this._push({
        styleId, st,
        colorArr: st.color.slice(), opacity: st.opacity,
        attached: false, anchor: null,
        pos: startPos, prevPos: startPos.clone(), vel,
        nrm: new Vector3(0, 1, 0),
        tanDir: new Vector3(0, -1, 0),
        radius: r, streak: 1.0, height: r * 0.25,
        splatT: 0, slump: 0, age: 0, stringCool: 0,
        wob: new Vector3(), wobVel: new Vector3(),
        prevAnchPos: new Vector3(), prevAnchVel: new Vector3(), hasPrevAnch: false,
        seed: [Math.random() * 6.28, Math.random() * 6.28, 0.5 + Math.random() * 0.5, 0],
        satellites: k === 0 ? 9 : 3,
        onHit: k === 0 ? onHit : null,
      });
      if (!first) first = b;
    }
    return first;
  }

  /** Backwards-compatible alias launching a lively water-gun squirt burst. */
  launch(origin, target, styleId = 'jelly', opts = {}) {
    return this.squirt(origin, target, styleId, { count: opts.count ?? 5, speed: opts.speed ?? 4.6, onHit: opts.onHit });
  }

  /** Directly place a thin glossy directional liquid splash streak + fine spray droplets on an anchor. */
  attach(anchor, styleId = 'jelly', { radius, impact = 1.0, soak = null, strings = null, satellites = 7, hitUv = null, splashDir = null } = {}) {
    const st = GEL_STYLES[styleId] || GEL_STYLES.jelly;
    if (!evalAnchor(anchor, _p, _n)) return null;
    const r = radius ?? (st.radius * (0.85 + Math.random() * 0.45));
    // Project splash direction onto surface tangent plane (default downward gravity runlet)
    const dir = (splashDir ? splashDir.clone() : new Vector3((Math.random() - 0.5) * 0.5, -1, (Math.random() - 0.5) * 0.5));
    dir.addScaledVector(_n, -dir.dot(_n));
    if (dir.lengthSq() < 1e-6) dir.set(0, -1, 0).addScaledVector(_n, _n.y);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();

    const streak = 1.55 + Math.random() * 1.45;
    const flatH = Math.min(0.0022, r * (0.18 + Math.random() * 0.08)); // ultra-sleek 0.8..2.2 mm flat liquid film!
    const blob = this._push({
      styleId, st,
      colorArr: st.color.slice(), opacity: st.opacity,
      attached: true, anchor,
      pos: _p.clone(), prevPos: _p.clone(), vel: new Vector3(),
      nrm: _n.clone(),
      tanDir: dir,
      radius: r * 1.25, streak, height: flatH,
      splatT: 0.25, slump: 0.15 + Math.random() * 0.25, age: 0, stringCool: 0.25,
      wob: new Vector3(0, -0.35 * impact, 0),
      wobVel: new Vector3((Math.random() - 0.5) * 6 * impact, 8 * impact, (Math.random() - 0.5) * 6 * impact),
      prevAnchPos: _p.clone(), prevAnchVel: new Vector3(), hasPrevAnch: true,
      seed: [Math.random() * 6.28, Math.random() * 6.28, 0.55 + Math.random() * 0.5, 0],
      satellites: 0, onHit: null,
    });

    if (soak && anchor.type === 'leg' && soak.leg === anchor.leg && hitUv) {
      soak.splat(hitUv.u, hitUv.v, Math.max(0.004, r * 1.1), 0.055 * (r / 0.006) ** 1.5);
    }

    // Fan out fine directional water-gun micro-droplet spray!
    if (satellites > 0) {
      _t1.copy(dir);
      _t2.crossVectors(_n, _t1).normalize();
      for (let k = 0; k < satellites; k++) {
        // Biased forward fan along splashDir + radial mist
        const ang = (Math.random() - 0.5) * Math.PI * 1.7;
        const spd = 0.45 + Math.random() * 1.05;
        const vOut = new Vector3()
          .addScaledVector(_t1, Math.cos(ang) * spd)
          .addScaledVector(_t2, Math.sin(ang) * spd)
          .addScaledVector(_n, 0.12 + Math.random() * 0.26);
        const satPos = _p.clone().addScaledVector(_n, 0.003).addScaledVector(vOut, 0.008);
        const sat = this._push({
          styleId, st,
          colorArr: st.color.slice(), opacity: st.opacity * 0.90,
          attached: false, anchor: null,
          pos: satPos, prevPos: satPos.clone(), vel: vOut,
          nrm: _n.clone(),
          tanDir: dir.clone(),
          radius: r * (0.22 + Math.random() * 0.26), streak: 1.3 + Math.random() * 0.9, height: Math.min(0.0012, r * 0.16),
          splatT: 0, slump: 0, age: 0, stringCool: 1,
          wob: new Vector3(), wobVel: new Vector3(),
          prevAnchPos: new Vector3(), prevAnchVel: new Vector3(), hasPrevAnch: false,
          seed: [Math.random() * 6.28, Math.random() * 6.28, 0.4 + Math.random() * 0.4, 0],
          satellites: 0, onHit: null,
        });
        if (strings && st.stringy > 0.55 && k < 2 && sat) sat.parentAnchor = anchor;
      }
    }
    return blob;
  }

  _push(blob) {
    if (this.blobs.length >= MAX_BLOBS) {
      const idx = this.blobs.findIndex((b) => b.attached && b.radius < 0.004);
      this.blobs.splice(idx >= 0 ? idx : 0, 1);
    }
    this.blobs.push(blob);
    return blob;
  }

  _targets(legs) {
    const list = [];
    for (const leg of legs || []) {
      if (!leg?.root) continue;
      leg.root.updateWorldMatrix(true, false);
      const outerMesh = leg.root.children.find((o) => o.isMesh && o.geometry === leg.outer?.geometry);
      if (outerMesh) {
        if (!outerMesh.geometry.boundingSphere) outerMesh.geometry.computeBoundingSphere();
        list.push({ mesh: outerMesh, type: 'leg', leg, layer: leg.outer });
      }
      for (const k of ['upper', 'sole', 'heel', 'strap', 'trim', 'saddle']) {
        const m = leg.parts?.[k];
        if (m?.isMesh) {
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          list.push({ mesh: m, type: 'part', leg });
        }
      }
    }
    return list;
  }

  clear() {
    this.blobs.length = 0;
    this.mesh.count = 0;
  }

  update(dt, { legs = [], soak = null, strings = null, belt = 0 } = {}) {
    const dBelt = belt - this.prevBelt;
    this.prevBelt = belt;
    const h = Math.min(Math.max(dt, 1e-4), 0.035);
    const hasFlying = this.blobs.some((b) => !b.attached);
    const targets = hasFlying ? this._targets(legs) : null;
    const targetMeshes = targets ? targets.map((t) => t.mesh) : null;

    let keep = 0;
    for (let i = 0; i < this.blobs.length; i++) {
      const b = this.blobs[i];
      b.age += h;
      b.stringCool = Math.max(0, b.stringCool - h);

      if (!b.attached) {
        b.prevPos.copy(b.pos);
        b.vel.y -= 7.8 * h;
        b.pos.addScaledVector(b.vel, h);
        if (dBelt) b.pos.z -= dBelt;

        _dir.subVectors(b.pos, b.prevPos);
        const segLen = _dir.length();
        let landed = false;
        if (segLen > 1e-5 && targetMeshes && targetMeshes.length) {
          this.ray.set(b.prevPos, _dir.divideScalar(segLen));
          this.ray.near = 0;
          this.ray.far = segLen + b.radius * 0.8;
          const hits = this.ray.intersectObjects(targetMeshes, false);
          if (hits.length) {
            const hit = hits[0];
            const info = targets.find((t) => t.mesh === hit.object);
            const f = hit.face;
            const bc = hit.barycoord || { x: 1, y: 0, z: 0 };
            const anchor = info.type === 'leg'
              ? { type: 'leg', leg: info.leg, layer: info.layer, idx: [f.a, f.b, f.c], bary: [bc.x, bc.y, bc.z] }
              : { type: 'part', leg: info.leg, mesh: info.mesh, idx: [f.a, f.b, f.c], bary: [bc.x, bc.y, bc.z] };
            let hitUv = null;
            if (info.type === 'leg' && info.mesh.geometry.attributes.aTube) {
              const tArr = info.mesh.geometry.attributes.aTube.array;
              const at = (k) => bc.x * tArr[f.a * 3 + k] + bc.y * tArr[f.b * 3 + k] + bc.z * tArr[f.c * 3 + k];
              hitUv = { u: Math.atan2(at(1), at(0)) / (2 * Math.PI), v: at(2) };
            }
            this._stick(b, anchor, { soak, strings, hitUv });
            landed = true;
          }
        }
        if (!landed && b.pos.y <= 0.001) {
          b.pos.y = 0.0005;
          const anchor = { type: 'world', pos: b.pos.clone(), normal: new Vector3(0, 1, 0), scrolls: true };
          this._stick(b, anchor, { soak, strings });
          landed = true;
        }
        if (!landed && (b.age > 2.8 || b.pos.y < -1)) continue;
      } else {
        if (dBelt && b.anchor?.scrolls) b.anchor.pos.z -= dBelt;
        if (!evalAnchor(b.anchor, _p, _n)) continue;

        if (b.hasPrevAnch) {
          _v.subVectors(_p, b.prevAnchPos).divideScalar(h);
          _acc.subVectors(_v, b.prevAnchVel).divideScalar(h);
          if (_acc.lengthSq() > 900) _acc.set(0, 0, 0);
          b.prevAnchVel.copy(_v);
        } else {
          _acc.set(0, 0, 0);
          b.hasPrevAnch = true;
        }
        b.prevAnchPos.copy(_p);
        b.pos.copy(_p);
        b.nrm.copy(_n);

        b.splatT = Math.min(1, b.splatT + h * 16);

        // Gravity runlet: thin liquid streaks gradually glide downward along sloped shins & ankles!
        const slope = Math.sqrt(Math.max(0, 1 - _n.y * _n.y));
        if (slope > 0.20 && b.st.slump > 0.01) {
          b.slump = Math.min(2.6, b.slump + h * b.st.slump * slope * (0.45 + b.radius * 45));
        }

        // Subtle surface quiver on impact / step acceleration
        const kSpring = 180;
        const damp = Math.exp(-5.5 * h);
        const downTan = _t1.set(0, -1, 0).addScaledVector(_n, _n.y);
        if (downTan.lengthSq() > 1e-6) downTan.normalize();
        else downTan.set(1, 0, 0);
        _t2.crossVectors(_n, downTan).normalize();
        b.wobVel.x += (-kSpring * b.wob.x - _acc.dot(downTan) * 0.03 * b.st.jiggle) * h;
        b.wobVel.y += (-kSpring * 1.2 * b.wob.y - _acc.dot(_n) * 0.04 * b.st.jiggle) * h;
        b.wobVel.z += (-kSpring * b.wob.z - _acc.dot(_t2) * 0.03 * b.st.jiggle) * h;
        b.wobVel.multiplyScalar(damp);
        b.wob.addScaledVector(b.wobVel, h);
        b.wob.clampScalar(-0.65, 0.65);
      }

      this.blobs[keep++] = b;
    }
    this.blobs.length = keep;

    const tint = this.aTint.array, wob = this.aWobble.array, seed = this.aSeed.array;
    for (let i = 0; i < this.blobs.length; i++) {
      const b = this.blobs[i];
      if (!b.attached) {
        // Fast slender coherent water-gun jet streak in flight (stretched 3.5x..6x along velocity!)
        const spd = b.vel.length();
        const stretch = 1.6 + Math.min(4.8, spd * 0.85);
        const inv = 1 / Math.pow(stretch, 0.42);
        if (spd > 1e-4) _q.setFromUnitVectors(UP, _v.copy(b.vel).divideScalar(spd));
        else _q.identity();
        _sc.set(b.radius * 0.68 * inv, b.radius * stretch, b.radius * 0.68 * inv);
        _m.compose(b.pos, _q, _sc);
      } else {
        // Surface-aligned directional splash basis: +Y = surface normal, +X = blended impact direction & down-gravity runlet
        const down = _t1.set(0, -1, 0).addScaledVector(b.nrm, b.nrm.y);
        const hasSlope = down.lengthSq() > 0.04;
        if (hasSlope) down.normalize();
        else down.copy(b.tanDir).addScaledVector(b.nrm, -b.tanDir.dot(b.nrm)).normalize();
        // Smoothly turn splash tail toward gravity as runlet creeps down vertical shin
        if (hasSlope && b.slump > 0.15) {
          down.lerp(b.tanDir, Math.exp(-b.slump * 1.2)).addScaledVector(b.nrm, -0);
          down.addScaledVector(b.nrm, -down.dot(b.nrm));
          if (down.lengthSq() > 1e-6) down.normalize();
        } else if (b.tanDir.lengthSq() > 0.1) {
          down.copy(b.tanDir).addScaledVector(b.nrm, -b.tanDir.dot(b.nrm));
          if (down.lengthSq() > 1e-6) down.normalize();
        }
        _t2.crossVectors(down, b.nrm).normalize();

        const rW = b.radius * (0.78 + 0.22 * b.splatT);
        const rL = rW * (1.0 + (b.streak - 1.0) * b.splatT);
        const ht = b.height * (1.25 - 0.25 * b.splatT);
        _p.copy(b.pos).addScaledVector(b.nrm, -0.00025);
        _m.makeBasis(
          down.multiplyScalar(rL),
          _v.copy(b.nrm).multiplyScalar(ht),
          _t2.multiplyScalar(rW * 0.82),
        );
        _m.setPosition(_p);
      }
      this.mesh.setMatrixAt(i, _m);
      const o = i * 4;
      tint[o] = b.colorArr[0]; tint[o + 1] = b.colorArr[1]; tint[o + 2] = b.colorArr[2]; tint[o + 3] = b.opacity;
      wob[o] = b.wob.x; wob[o + 1] = b.wob.y; wob[o + 2] = b.wob.z; wob[o + 3] = b.attached ? b.splatT : 0;
      seed[o] = b.seed[0]; seed[o + 1] = b.seed[1]; seed[o + 2] = b.seed[2]; seed[o + 3] = b.slump;
    }

    this.mesh.count = this.blobs.length;
    if (this.blobs.length > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.aTint.needsUpdate = true;
      this.aWobble.needsUpdate = true;
      this.aSeed.needsUpdate = true;
    }
  }

  _stick(b, anchor, { soak, strings, hitUv } = {}) {
    const spd = b.vel.length();
    const imp = Math.min(2.0, Math.max(0.5, spd * 0.35));
    b.attached = true;
    b.anchor = anchor;
    evalAnchor(anchor, b.pos, b.nrm);
    b.prevAnchPos.copy(b.pos);
    b.prevAnchVel.set(0, 0, 0);
    b.hasPrevAnch = true;
    b.splatT = 0.14;

    // Project incoming water-gun velocity onto the surface to get authentic directional splatter streak orientation!
    const tanV = b.vel.clone().addScaledVector(b.nrm, -b.vel.dot(b.nrm));
    const tanSpd = tanV.length();
    if (tanSpd > 0.15) b.tanDir.copy(tanV).divideScalar(tanSpd);
    else {
      b.tanDir.set(0, -1, 0).addScaledVector(b.nrm, b.nrm.y);
      if (b.tanDir.lengthSq() < 1e-5) b.tanDir.set(Math.cos(b.seed[0]), 0, Math.sin(b.seed[0]));
      b.tanDir.normalize();
    }

    const r0 = b.radius;
    // Sleek flat directional splash mark (1.5x..3.2x elongated, only 0.7..2.0 mm thin!)
    b.radius = r0 * (1.25 + 0.45 * imp);
    b.streak = 1.45 + Math.min(2.1, tanSpd * 0.45) + Math.random() * 0.6;
    b.height = Math.min(0.0020, r0 * (0.20 + 0.06 * Math.random()));
    b.wob.set(0, -0.4 * imp, 0);
    b.wobVel.set((Math.random() - 0.5) * 6 * imp, 8 * imp, (Math.random() - 0.5) * 6 * imp);

    if (soak && anchor.type === 'leg' && soak.leg === anchor.leg && hitUv) {
      soak.splat(hitUv.u, hitUv.v, Math.max(0.004, r0 * 1.4), 0.055 * (r0 / 0.005) ** 1.5);
    }

    if (b.parentAnchor && strings) {
      strings.spawn(b.parentAnchor, anchor, {
        color: b.colorArr, opacity: Math.min(0.86, b.opacity + 0.08),
        radius: Math.max(0.00075, r0 * 0.22), maxLen: 0.14, sag: 0.012,
      });
      b.parentAnchor = null;
    }

    // Burst radial high-speed water-gun micro-droplet spray along the splash plane!
    if (b.satellites > 0) {
      const cnt = b.satellites;
      b.satellites = 0;
      _t1.copy(b.tanDir);
      _t2.crossVectors(b.nrm, _t1).normalize();
      for (let k = 0; k < cnt; k++) {
        const fan = (Math.random() - 0.5) * (tanSpd > 0.6 ? 2.2 : Math.PI * 2);
        const vMag = 0.45 + Math.random() * 1.15;
        const vOut = new Vector3()
          .addScaledVector(_t1, Math.cos(fan) * vMag)
          .addScaledVector(_t2, Math.sin(fan) * vMag)
          .addScaledVector(b.nrm, 0.14 + Math.random() * 0.30);
        const p0 = b.pos.clone().addScaledVector(b.nrm, 0.003).addScaledVector(vOut, 0.006);
        this._push({
          styleId: b.styleId, st: b.st,
          colorArr: b.colorArr.slice(), opacity: b.opacity * 0.88,
          attached: false, anchor: null,
          pos: p0, prevPos: p0.clone(), vel: vOut,
          nrm: b.nrm.clone(),
          tanDir: b.tanDir.clone(),
          radius: r0 * (0.28 + Math.random() * 0.34), streak: 1.4, height: Math.min(0.0012, r0 * 0.16),
          splatT: 0, slump: 0, age: 0, stringCool: 1,
          wob: new Vector3(), wobVel: new Vector3(),
          prevAnchPos: new Vector3(), prevAnchVel: new Vector3(), hasPrevAnch: false,
          seed: [Math.random() * 6.28, Math.random() * 6.28, 0.45 + Math.random() * 0.45, 0],
          satellites: 0, onHit: null,
          parentAnchor: (strings && b.st.stringy > 0.55 && k < 2) ? anchor : null,
        });
      }
    }
    b.onHit?.(b, anchor);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
