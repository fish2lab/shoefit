import {
  InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Raycaster,
  ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { evalAnchor } from './strings.js';

const MAX_BLOBS = 140;
const UP = new Vector3(0, 1, 0);
const _p = new Vector3(), _n = new Vector3(), _v = new Vector3(), _dir = new Vector3();
const _t1 = new Vector3(), _t2 = new Vector3(), _acc = new Vector3(), _sc = new Vector3();
const _q = new Quaternion(), _m = new Matrix4();

/** Preset elastic gel / jelly / honey splatter styles */
export const GEL_STYLES = {
  jelly: { name: '樱花果冻', color: [1.0, 0.52, 0.72], opacity: 0.72, jiggle: 1.0, slump: 0.08, stringy: 1.0, radius: 0.013 },
  clear: { name: '晶透啫喱', color: [0.78, 0.92, 1.0], opacity: 0.52, jiggle: 1.15, slump: 0.14, stringy: 0.95, radius: 0.013 },
  honey: { name: '拉丝蜂蜜', color: [0.95, 0.52, 0.04], opacity: 0.82, jiggle: 0.65, slump: 0.36, stringy: 1.0, radius: 0.012 },
  cream: { name: '浓稠奶盖', color: [0.98, 0.95, 0.89], opacity: 0.94, jiggle: 0.82, slump: 0.16, stringy: 0.65, radius: 0.014 },
  ink:   { name: '浓墨凝胶', color: [0.04, 0.08, 0.24], opacity: 0.92, jiggle: 0.72, slump: 0.22, stringy: 0.50, radius: 0.012 },
};

const GEL_VERT = /* glsl */`
  attribute vec4 aTint;
  attribute vec4 aWobble;
  attribute vec4 aSeed;
  varying vec3 vWPos;
  varying vec3 vWNrm;
  varying vec4 vTint;
  varying float vThick;
  varying float vSplat;

  // Smooth surface-tension rounded liquid dome + damped elastic jelly wobble
  vec3 deform(vec3 p, vec4 wob, vec4 sd) {
    float splat = wob.w; // 0 = flying drop, 1 = flattened domed splat
    // Smooth convex sessile drop profile (realistic high contact angle hugging skin/stocking)
    float yFlat = mix(p.y, max(p.y, -0.05) * 0.88 + 0.05, splat);
    float rXZ = length(p.xz);
    float ang = atan(p.z, p.x);
    // Gentle organic non-circular curvature (surface tension keeps margins smooth & rounded!)
    float lobe = 1.0 + sd.z * splat * (
      0.11 * sin(ang * 2.0 + sd.x) +
      0.07 * sin(ang * 3.0 + sd.y) +
      0.035 * cos(ang * 5.0 - sd.x)
    ) * smoothstep(0.20, 0.96, rXZ);
    // Subtle sessile meniscus bead bulge near the base rim
    float pinch = 1.0 + 0.14 * splat * (1.0 - smoothstep(0.0, 0.42, yFlat)) * smoothstep(-0.08, 0.08, yFlat);
    vec3 q = vec3(p.x * lobe * pinch, yFlat, p.z * lobe * pinch);

    // Gravitational teardrop slump along local +X (aligned to down-slope tangent)
    float slump = sd.w * splat;
    q.x += slump * (0.20 + 0.80 * smoothstep(-0.04, 0.85, q.y)) * (0.35 + 0.65 * smoothstep(-0.3, 0.8, p.x));

    // Elastic jelly shear & volume-conserving squash/stretch wobble
    float flex = smoothstep(-0.04, 0.85, q.y);
    q.x += wob.x * flex * 0.55;
    q.z += wob.z * flex * 0.55;
    float sy = clamp(1.0 + wob.y * 0.42 * flex, 0.58, 1.55);
    float sLat = inversesqrt(sy);
    q.y *= sy;
    q.x *= sLat;
    q.z *= sLat;
    return q;
  }

  void main() {
    vTint = aTint;
    vSplat = aWobble.w;
    vec3 p = deform(position, aWobble, aSeed);
    // Approximate perturbed normal via two small tangent finite differences on the unit sphere
    vec3 n0 = normalize(position);
    vec3 tA = normalize(abs(n0.y) < 0.9 ? cross(vec3(0.0, 1.0, 0.0), n0) : cross(vec3(1.0, 0.0, 0.0), n0));
    vec3 tB = cross(n0, tA);
    float eps = 0.03;
    vec3 dA = deform(normalize(position + tA * eps), aWobble, aSeed) - p;
    vec3 dB = deform(normalize(position + tB * eps), aWobble, aSeed) - p;
    vec3 nLoc = normalize(cross(dA, dB));
    if (dot(nLoc, n0) < 0.0) nLoc = -nLoc;

    vThick = smoothstep(-0.04, 0.78, p.y);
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

  void main() {
    vec3 N = normalize(vWNrm);
    vec3 V = normalize(cameraPosition - vWPos);
    float ndv = max(dot(N, V), 0.0);
    float fres = pow(1.0 - ndv, 3.4);
    float rim = pow(1.0 - ndv, 1.8);
    vec3 R = reflect(-V, N);

    // Studio key softbox + tall window card + cool rear rim
    vec3 L1 = normalize(vec3(0.30, 0.92, 0.24));
    vec3 L2 = normalize(vec3(-0.70, 0.50, -0.50));
    vec3 L3 = normalize(vec3(0.35, 0.14, 0.92));

    // Pinpoint wet mirror specular highlights + soft studio card reflection
    float spec1 = pow(max(dot(R, L1), 0.0), 260.0) * 4.5;
    float spec2 = pow(max(dot(R, L2), 0.0), 90.0) * 1.1;
    float spec3 = pow(max(dot(R, L3), 0.0), 150.0) * 2.6;
    float card = pow(max(dot(R, L1), 0.0), 28.0) * 0.34 + pow(max(dot(R, L3), 0.0), 22.0) * 0.26;

    // Convex lens caustic crescent: light focused through the gel dome glows brightly along the far base rim!
    float caustic = pow(max(dot(-V, normalize(L1 + N * 0.55)), 0.0), 2.6) * 1.15
                  + pow(max(dot(N, -L1) * 0.5 + 0.5, 0.0), 2.8) * 0.55 * (1.0 - ndv);

    // Rich jewel-like Beer-Lambert glassy gel shading (clear center letting skin/knit show through, rich dark-saturated edge!)
    vec3 tint = vTint.rgb;
    vec3 deepTint = tint * tint * 0.55; // deeper richer hue at optical path rim (e.g. rich burnt amber for honey, ruby-rose for jelly)
    float isOpaqueCream = smoothstep(0.88, 0.96, vTint.a);
    vec3 glassBody = mix(tint * 0.45, deepTint, rim * 0.85) + tint * caustic * (0.75 + 0.35 * (1.0 - isOpaqueCream));
    // Dark refracted meniscus shadow right at the contact margin makes droplets pop off pale skin/white stockings!
    float baseShadow = mix(0.45, 1.0, smoothstep(0.0, 0.26, vThick));
    glassBody *= mix(baseShadow, 1.0, isOpaqueCream * 0.5);

    vec3 creamBody = tint * (0.48 + 0.52 * max(dot(N, L1), 0.0));
    vec3 bodyCol = mix(glassBody, creamBody, isOpaqueCream);

    vec3 specCol = vec3(1.0, 0.99, 0.97) * (spec1 + spec2 + spec3) + mix(vec3(0.95, 0.98, 1.0), tint, 0.25) * (fres * 1.05 + card);
    vec3 col = bodyCol + specCol;

    // Glassy transparency: clear center so stocking/skin shows through, rich opaque meniscus rim + blinding wet specular!
    float clearAlpha = mix(vTint.a * 0.36, min(0.92, vTint.a * 1.08), rim * 0.82 + (1.0 - vThick) * 0.28);
    float alpha = mix(clearAlpha, vTint.a, isOpaqueCream);
    alpha = clamp(alpha + fres * 0.52 + clamp(spec1 + spec3, 0.0, 1.0) * 0.82, 0.14, 0.98);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * 3D Elastic Gel / Jelly Splatter Engine.
 * Launches soft-body translucent gel globs that fly, burst into organic multi-lobe domes + satellite micro-splats,
 * attach to moving skinned legs/shoes/floor, wobble dynamically with impact & gait acceleration,
 * feed Soak fluid thickness, and spin 3D viscous filaments via Strings.
 */
export class GelSystem {
  constructor() {
    this.blobs = [];
    this.ray = new Raycaster();
    this.prevBelt = 0;

    const geo = this.geometry = new SphereGeometry(1, 32, 22);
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

  /** Launch a ballistic gel/jelly glob from origin toward target. */
  launch(origin, target, styleId = 'jelly', { speed = 2.6, radius, satellites = 7, onHit = null } = {}) {
    const st = GEL_STYLES[styleId] || GEL_STYLES.jelly;
    const dist = Math.max(0.05, origin.distanceTo(target));
    const flightT = Math.min(0.45, dist / speed);
    const vel = target.clone().sub(origin).divideScalar(flightT);
    vel.y += 0.5 * 6.8 * flightT; // slight gravity compensation so shot hits target cleanly

    const r = radius ?? (st.radius * (0.85 + Math.random() * 0.35));
    const blob = this._push({
      styleId, st,
      colorArr: st.color.slice(), opacity: st.opacity,
      attached: false, anchor: null,
      pos: origin.clone(), prevPos: origin.clone(), vel,
      nrm: new Vector3(0, 1, 0),
      radius: r, height: r,
      splatT: 0, slump: 0, age: 0, stringCool: 0,
      wob: new Vector3(), wobVel: new Vector3(),
      prevAnchPos: new Vector3(), prevAnchVel: new Vector3(), hasPrevAnch: false,
      seed: [Math.random() * 6.28, Math.random() * 6.28, 0.55 + Math.random() * 0.45, 0],
      satellites, onHit,
    });
    return blob;
  }

  /** Directly place an already-landed jiggling gel splat on a surface anchor. */
  attach(anchor, styleId = 'jelly', { radius, impact = 1.0, soak = null, strings = null, satellites = 6, hitUv = null } = {}) {
    const st = GEL_STYLES[styleId] || GEL_STYLES.jelly;
    if (!evalAnchor(anchor, _p, _n)) return null;
    const r = radius ?? (st.radius * (0.85 + Math.random() * 0.35));
    const blob = this._push({
      styleId, st,
      colorArr: st.color.slice(), opacity: st.opacity,
      attached: true, anchor,
      pos: _p.clone(), prevPos: _p.clone(), vel: new Vector3(),
      nrm: _n.clone(),
      radius: r * 1.42, height: r * 0.56,
      splatT: 0.15, slump: 0, age: 0, stringCool: 0.25,
      wob: new Vector3(0, -0.55 * impact, 0),
      wobVel: new Vector3((Math.random() - 0.5) * 9 * impact, 11 * impact, (Math.random() - 0.5) * 9 * impact),
      prevAnchPos: _p.clone(), prevAnchVel: new Vector3(), hasPrevAnch: true,
      seed: [Math.random() * 6.28, Math.random() * 6.28, 0.6 + Math.random() * 0.45, 0],
      satellites: 0, onHit: null,
    });

    // Deposit thick viscous liquid into Soak if attached to that leg!
    if (soak && anchor.type === 'leg' && soak.leg === anchor.leg && hitUv) {
      soak.splat(hitUv.u, hitUv.v, r * 0.9, 0.095 * (r / 0.015) ** 2);
    }

    // Burst satellite micro-drops outward along the surface
    if (satellites > 0) {
      if (Math.abs(_n.y) < 0.9) _t1.set(0, 1, 0).cross(_n).normalize();
      else _t1.set(1, 0, 0).cross(_n).normalize();
      _t2.crossVectors(_n, _t1).normalize();
      for (let k = 0; k < satellites; k++) {
        const ang = (k / satellites) * Math.PI * 2 + (Math.random() - 0.5) * 0.55;
        const spd = 0.28 + Math.random() * 0.55;
        const vOut = new Vector3()
          .addScaledVector(_t1, Math.cos(ang) * spd)
          .addScaledVector(_t2, Math.sin(ang) * spd)
          .addScaledVector(_n, 0.14 + Math.random() * 0.24);
        const satPos = _p.clone().addScaledVector(_n, 0.005).addScaledVector(vOut, 0.012);
        const sat = this._push({
          styleId, st,
          colorArr: st.color.slice(), opacity: st.opacity * 0.92,
          attached: false, anchor: null,
          pos: satPos, prevPos: satPos.clone(), vel: vOut,
          nrm: _n.clone(),
          radius: r * (0.20 + Math.random() * 0.24), height: r * 0.22,
          splatT: 0, slump: 0, age: 0, stringCool: 1,
          wob: new Vector3(), wobVel: new Vector3(),
          prevAnchPos: new Vector3(), prevAnchVel: new Vector3(), hasPrevAnch: false,
          seed: [Math.random() * 6.28, Math.random() * 6.28, 0.4 + Math.random() * 0.4, 0],
          satellites: 0, onHit: null,
        });
        // Connect 2 satellites back to the parent splat with glistening viscous strings!
        if (strings && st.stringy > 0.4 && k < 2 && sat) {
          sat.parentAnchor = anchor;
        }
      }
    }
    return blob;
  }

  _push(blob) {
    if (this.blobs.length >= MAX_BLOBS) {
      // Drop oldest attached satellite or oldest blob
      const idx = this.blobs.findIndex((b) => b.attached && b.radius < 0.008);
      this.blobs.splice(idx >= 0 ? idx : 0, 1);
    }
    this.blobs.push(blob);
    return blob;
  }

  /** Collect raycast targets from active legs (outer skin/sock + shoe parts). */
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
        b.vel.y -= 6.8 * h;
        b.pos.addScaledVector(b.vel, h);
        if (dBelt) b.pos.z -= dBelt;

        // Swept segment raycast against legs/shoes
        _dir.subVectors(b.pos, b.prevPos);
        const segLen = _dir.length();
        let landed = false;
        if (segLen > 1e-5 && targetMeshes && targetMeshes.length) {
          this.ray.set(b.prevPos, _dir.divideScalar(segLen));
          this.ray.near = 0;
          this.ray.far = segLen + b.radius * 0.6;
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
        // Floor impact at y = 0
        if (!landed && b.pos.y <= b.radius * 0.45) {
          b.pos.y = 0.0005;
          const anchor = { type: 'world', pos: b.pos.clone(), normal: new Vector3(0, 1, 0), scrolls: true };
          this._stick(b, anchor, { soak, strings });
          landed = true;
        }
        if (!landed && (b.age > 3.5 || b.pos.y < -1)) continue;
      } else {
        // Scroll floor splats with walking belt
        if (dBelt && b.anchor?.scrolls) b.anchor.pos.z -= dBelt;
        if (!evalAnchor(b.anchor, _p, _n)) continue;

        // Compute anchor acceleration to physically excite jelly jiggle during footsteps & leg swings!
        if (b.hasPrevAnch) {
          _v.subVectors(_p, b.prevAnchPos).divideScalar(h);
          _acc.subVectors(_v, b.prevAnchVel).divideScalar(h);
          // Clamp extreme teleports (e.g. phase scrub)
          if (_acc.lengthSq() > 900) _acc.set(0, 0, 0);
          b.prevAnchVel.copy(_v);
        } else {
          _acc.set(0, 0, 0);
          b.hasPrevAnch = true;
        }
        b.prevAnchPos.copy(_p);
        b.pos.copy(_p);
        b.nrm.copy(_n);

        // Smooth splat flatten transition
        b.splatT = Math.min(1, b.splatT + h * 11);

        // Slow yield-stress gravitational slump on sloped surfaces (stronger for honey, subtle for jelly)
        const slope = Math.sqrt(Math.max(0, 1 - _n.y * _n.y));
        if (slope > 0.25 && b.st.slump > 0.01) {
          b.slump = Math.min(1.65, b.slump + h * b.st.slump * slope * (0.55 + b.radius * 30));
        }

        // 3D damped harmonic oscillator for gelatin jiggle!
        const kSpring = 155 * (0.7 + 0.55 * b.st.jiggle);
        const damp = Math.exp(-(4.2 + 2.5 * (1 - b.st.jiggle)) * h);
        // Project anchor acceleration into local normal & tangent basis
        const downTan = _t1.set(0, -1, 0).addScaledVector(_n, _n.y);
        if (downTan.lengthSq() > 1e-6) downTan.normalize();
        else downTan.set(1, 0, 0);
        _t2.crossVectors(_n, downTan).normalize();
        const aX = -_acc.dot(downTan) * 0.045 * b.st.jiggle;
        const aY = -_acc.dot(_n) * 0.055 * b.st.jiggle;
        const aZ = -_acc.dot(_t2) * 0.045 * b.st.jiggle;

        b.wobVel.x += (-kSpring * b.wob.x + aX) * h;
        b.wobVel.y += (-kSpring * 1.15 * b.wob.y + aY) * h;
        b.wobVel.z += (-kSpring * b.wob.z + aZ) * h;
        b.wobVel.multiplyScalar(damp);
        b.wob.addScaledVector(b.wobVel, h);
        b.wob.clampScalar(-0.85, 0.85);
      }

      this.blobs[keep++] = b;
    }
    this.blobs.length = keep;

    // Upload instance matrices & per-instance shader attributes
    const tint = this.aTint.array, wob = this.aWobble.array, seed = this.aSeed.array;
    for (let i = 0; i < this.blobs.length; i++) {
      const b = this.blobs[i];
      if (!b.attached) {
        // Velocity-aligned elongated teardrop in flight
        const spd = b.vel.length();
        const stretch = 1 + Math.min(0.65, spd * 0.16);
        const inv = 1 / Math.sqrt(stretch);
        if (spd > 1e-4) _q.setFromUnitVectors(UP, _v.copy(b.vel).divideScalar(spd));
        else _q.identity();
        _sc.set(b.radius * inv, b.radius * stretch, b.radius * inv);
        _m.compose(b.pos, _q, _sc);
      } else {
        // Surface-aligned basis: +Y = surface normal, +X = gravity down-slope tangent
        const down = _t1.set(0, -1, 0).addScaledVector(b.nrm, b.nrm.y);
        if (down.lengthSq() > 1e-6) down.normalize();
        else down.set(1, 0, 0);
        _t2.crossVectors(down, b.nrm).normalize();
        const r = b.radius * (0.72 + 0.28 * b.splatT);
        const ht = b.height * (1.45 - 0.45 * b.splatT);
        // Embed base 0.5 mm slightly into surface so curved surfaces never show an air gap
        _p.copy(b.pos).addScaledVector(b.nrm, -0.0004);
        _m.makeBasis(
          down.multiplyScalar(r),
          _v.copy(b.nrm).multiplyScalar(ht),
          _t2.multiplyScalar(r),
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
    const imp = Math.min(1.8, Math.max(0.45, spd * 0.48));
    b.attached = true;
    b.anchor = anchor;
    evalAnchor(anchor, b.pos, b.nrm);
    b.prevAnchPos.copy(b.pos);
    b.prevAnchVel.set(0, 0, 0);
    b.hasPrevAnch = true;
    b.splatT = 0.08;
    const r0 = b.radius;
    b.radius = r0 * (1.28 + 0.30 * imp);
    b.height = r0 * (0.62 - 0.14 * Math.min(1, imp * 0.5));
    b.wob.set(0, -0.58 * imp, 0);
    b.wobVel.set((Math.random() - 0.5) * 11 * imp, 13 * imp, (Math.random() - 0.5) * 11 * imp);

    // Feed Soak solver on the hit leg
    if (soak && anchor.type === 'leg' && soak.leg === anchor.leg && hitUv) {
      soak.splat(hitUv.u, hitUv.v, r0 * 0.95, 0.11 * (r0 / 0.015) ** 2);
    }

    // Bridge satellite back to its parent splat with a gleaming viscous string!
    if (b.parentAnchor && strings) {
      strings.spawn(b.parentAnchor, anchor, {
        color: b.colorArr, opacity: Math.min(0.92, b.opacity + 0.1),
        radius: Math.max(0.0011, r0 * 0.25), maxLen: 0.16, sag: 0.016,
      });
      b.parentAnchor = null;
    }

    // Spawn radial satellites on primary splat impact
    if (b.satellites > 0) {
      const cnt = b.satellites;
      b.satellites = 0;
      if (Math.abs(b.nrm.y) < 0.9) _t1.set(0, 1, 0).cross(b.nrm).normalize();
      else _t1.set(1, 0, 0).cross(b.nrm).normalize();
      _t2.crossVectors(b.nrm, _t1).normalize();
      for (let k = 0; k < cnt; k++) {
        const ang = (k / cnt) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
        const vMag = 0.26 + Math.random() * 0.52;
        const vOut = new Vector3()
          .addScaledVector(_t1, Math.cos(ang) * vMag)
          .addScaledVector(_t2, Math.sin(ang) * vMag)
          .addScaledVector(b.nrm, 0.16 + Math.random() * 0.24);
        const p0 = b.pos.clone().addScaledVector(b.nrm, 0.005).addScaledVector(vOut, 0.01);
        const sat = this._push({
          styleId: b.styleId, st: b.st,
          colorArr: b.colorArr.slice(), opacity: b.opacity * 0.9,
          attached: false, anchor: null,
          pos: p0, prevPos: p0.clone(), vel: vOut,
          nrm: b.nrm.clone(),
          radius: r0 * (0.20 + Math.random() * 0.25), height: r0 * 0.22,
          splatT: 0, slump: 0, age: 0, stringCool: 1,
          wob: new Vector3(), wobVel: new Vector3(),
          prevAnchPos: new Vector3(), prevAnchVel: new Vector3(), hasPrevAnch: false,
          seed: [Math.random() * 6.28, Math.random() * 6.28, 0.4 + Math.random() * 0.4, 0],
          satellites: 0, onHit: null,
          parentAnchor: (strings && b.st.stringy > 0.4 && k < 3) ? anchor : null,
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
