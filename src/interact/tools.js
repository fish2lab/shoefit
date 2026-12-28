import {
  AdditiveBlending, Box3, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage,
  Mesh, MeshBasicMaterial, Plane, Points, Raycaster, ShaderMaterial, Sphere, Vector2, Vector3,
} from 'three';
import { FLUIDS } from '../fx/soak.js';
import { GEL_STYLES } from '../fx/gel.js';
import { evalAnchor } from '../fx/strings.js';

export const TOOLS = {
  orbit:  { name: '浏览', hint: '拖拽360°旋转 · 双击鞋子/脚对焦 · 点搭扣开关' },
  fluid:  { name: '涂液', hint: '按住拖动在腿/脚/鞋面涂抹，或对准鞋口往鞋里注液' },
  splat:  { name: '水枪液柱', hint: '点击发射 ~2mL 液柱：命中鞋面流挂拉丝，对准鞋口往鞋里灌注积液' },
  tickle: { name: '挠痒/拉丝', hint: '轻划脚趾触发卷趾反射，或在脚/鞋上拖拽拉出粘丝' },
  tear:   { name: '撕丝袜', hint: '在薄丝袜上点击或划开自然破洞与抽丝' },
  dryer:  { name: '热风', hint: '按住吹干湿痕、吹散鞋内雾气与积液' },
};

const FLOOR_PLANE = new Plane(new Vector3(0, 1, 0), 0);
const DRYER_N = 90;
const _v = new Vector3(), _v2 = new Vector3(), _dir = new Vector3(), _hit = new Vector3(), _nrm = new Vector3();

/** Animated warm hairdryer airflow particle stream rendered as soft glowing air streaks. */
class DryerWind {
  constructor() {
    this.pos = new Float32Array(DRYER_N * 3);
    this.life = new Float32Array(DRYER_N);
    this.vel = Array.from({ length: DRYER_N }, () => new Vector3());
    this.active = false;
    this.origin = new Vector3();
    this.target = new Vector3();

    const g = this.geometry = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('aLife', new BufferAttribute(this.life, 1).setUsage(DynamicDrawUsage));
    this.material = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */`
        attribute float aLife;
        varying float vLife;
        void main() {
          vLife = aLife;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(24.0 / max(-mv.z, 0.2) * (0.4 + 0.9 * sin(aLife * 3.14159)), 2.0, 26.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying float vLife;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float a = (1.0 - d * d) * sin(clamp(vLife, 0.0, 1.0) * 3.14159) * 0.48;
          vec3 col = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.92, 0.80), vLife);
          gl_FragColor = vec4(col, a);
        }`,
    });
    this.points = new Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.userData.noAO = true;
  }

  update(dt) {
    let any = false;
    _dir.subVectors(this.target, this.origin);
    const dist = Math.max(0.08, _dir.length());
    _dir.divideScalar(dist);
    for (let i = 0; i < DRYER_N; i++) {
      if (this.life[i] <= 0) {
        if (!this.active) continue;
        this.life[i] = Math.random() * 0.25 + 0.01;
        const jitter = 0.025;
        this.pos[i * 3] = this.origin.x + (Math.random() - 0.5) * jitter;
        this.pos[i * 3 + 1] = this.origin.y + (Math.random() - 0.5) * jitter;
        this.pos[i * 3 + 2] = this.origin.z + (Math.random() - 0.5) * jitter;
        const spd = Math.max(1.2, dist * 3.2);
        this.vel[i].copy(_dir).multiplyScalar(spd).addScaledVector(_v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5), 0.32);
      } else {
        this.life[i] += dt * (2.2 + (i % 5) * 0.35);
        if (this.life[i] >= 1) {
          this.life[i] = 0;
          continue;
        }
      }
      any = true;
      this.pos[i * 3] += this.vel[i].x * dt;
      this.pos[i * 3 + 1] += this.vel[i].y * dt;
      this.pos[i * 3 + 2] += this.vel[i].z * dt;
    }
    this.points.visible = any;
    if (any) {
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.aLife.needsUpdate = true;
    }
  }

  dispose() {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * Unified interactive tactile lab controller attached to Stage.
 * Manages all 6 tools (orbit, fluid, splat, tickle/string, tear, dryer), direct buckle clicks,
 * memory-foam finger pokes, procedural footstep audio triggers, and automatic viscous stringing.
 */
export class TactileLab {
  constructor({ stage, rig, S, set, getAct, gel, strings, takenOff = null, audio, onReact = null }) {
    this.stage = stage;
    this.rig = rig;
    this.S = S;
    this.set = set;
    this.getAct = getAct;
    this.gel = gel;
    this.strings = strings;
    this.takenOff = takenOff;
    this.audio = audio;
    this.onReact = onReact;

    this.ray = new Raycaster();
    this.ndc = new Vector2();
    this.dryer = new DryerWind();
    this._pickProxy = new WeakMap();
    this._pickMat = new MeshBasicMaterial({ side: DoubleSide });
    stage.scene.add(this.dryer.points);

    this.downId = null;
    this.pullStrand = null;
    this.pullPointer = null;
    this.splatCool = 0;
    this.tickleDecay = 0;
    this.tickleReflex = [0, 0, 0, 0, 0];
    this.tickleFan = 0;
    this.tickleSaved = null;
    this.prevLoads = [0, 0];

    const el = this.el = stage.renderer.domElement;
    this._onDown = (e) => this.onDown(e);
    this._onMove = (e) => this.onMove(e);
    this._onUp = (e) => this.onUp(e);
    this._onDbl = (e) => this.onDblClick(e);
    el.addEventListener('pointerdown', this._onDown, true);
    el.addEventListener('pointermove', this._onMove, true);
    addEventListener('pointerup', this._onUp);
    addEventListener('pointercancel', this._onUp);
    el.addEventListener('dblclick', this._onDbl);
  }

  _ndc(e) {
    const r = this.el.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    this.ray.setFromCamera(this.ndc, this.stage.camera);
  }

  /** Ensure all active leg outer meshes have full CPU vertex positions for accurate calf-to-toe raycasting. */
  ensureWhole() {
    const act = this.getAct();
    for (const l of act?.legs || []) {
      if (!l?.outer) continue;
      const was = l.outer.all;
      l.outer.whole();
      if (!was || l.outer.laid !== l.outer.base.pos) {
        l.surface(l.lastP ?? 0.15, 0, this.S);
        l.surfaceFinish();
      }
    }
  }

  /**
   * Build/update a CPU raycast proxy matching the exact GPU vertex deformation (`toBend`: `uLeg` + `uBeta` around `uHinge`).
   * Guarantees accurate first-frame and mid-stride collision even when the leg bends up to 34 deg or calf vertices are GPU-skinned.
   */
  _pickMeshFor(mesh, leg, isOuter = false) {
    const srcGeo = mesh.geometry;
    const posAttr = srcGeo.attributes.position;
    if (!posAttr) return mesh;
    const aSAttr = srcGeo.attributes.aS;
    const beta = leg.beta || 0;
    const needLegSkin = isOuter && !leg.outer.all;
    const needBend = !!aSAttr && (Math.abs(beta) > 1e-4 || needLegSkin);

    if (!needBend) {
      if (isOuter || !srcGeo.boundingSphere || srcGeo.boundingSphere.radius < 0.01) srcGeo.computeBoundingSphere();
      return mesh;
    }

    let entry = this._pickProxy.get(mesh);
    const arrLen = posAttr.array.length;
    if (!entry || entry.pos.length !== arrLen || entry.idx !== srcGeo.index) {
      const pBuf = new Float32Array(arrLen);
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(pBuf, 3));
      if (srcGeo.index) geo.setIndex(srcGeo.index);
      geo.boundingBox = new Box3();
      geo.boundingSphere = new Sphere();
      const proxy = new Mesh(geo, this._pickMat);
      proxy.matrixAutoUpdate = false;
      entry = { proxy, geo, pos: pBuf, idx: srcGeo.index };
      this._pickProxy.set(mesh, entry);
    }

    const src = posAttr.array, dst = entry.pos, aS = aSAttr.array;
    const hy = leg.U.uHinge.value.x, hz = leg.U.uHinge.value.y;
    const m0 = leg.U.uLeg.value[0].elements, m1 = leg.U.uLeg.value[1].elements;
    const used = isOuter ? leg.outer.used : null;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    const n = aS.length;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      let x = src[k], y = src[k + 1], z = src[k + 2];
      const s = aS[i];
      if (s > 1.5) {
        const t = s - 2, it = 1 - t;
        const x0 = m0[0] * x + m0[4] * y + m0[8] * z + m0[12];
        const y0 = m0[1] * x + m0[5] * y + m0[9] * z + m0[13];
        const z0 = m0[2] * x + m0[6] * y + m0[10] * z + m0[14];
        const x1 = m1[0] * x + m1[4] * y + m1[8] * z + m1[12];
        const y1 = m1[1] * x + m1[5] * y + m1[9] * z + m1[13];
        const z1 = m1[2] * x + m1[6] * y + m1[10] * z + m1[14];
        x = t * x0 + it * x1; y = t * y0 + it * y1; z = t * z0 + it * z1;
      }
      const ang = beta * (s > 1 ? 1 : s);
      if (ang) {
        const c = Math.cos(ang), sn = Math.sin(ang);
        const dy = y - hy, dz = z - hz;
        y = c * dy - sn * dz + hy; z = sn * dy + c * dz + hz;
      }
      dst[k] = x; dst[k + 1] = y; dst[k + 2] = z;
      if (!used || used[i]) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
    }
    const { geo, proxy } = entry;
    if (minX <= maxX) {
      geo.boundingBox.min.set(minX, minY, minZ);
      geo.boundingBox.max.set(maxX, maxY, maxZ);
      geo.boundingBox.getBoundingSphere(geo.boundingSphere);
    } else {
      geo.boundingSphere.set(_v.set(0, 0, 0), 0);
    }
    proxy.matrixWorld.copy(mesh.matrixWorld);
    return proxy;
  }

  /** Raycast against active legs, worn shoes (including interior lining!), standalone solid TakenOffShoes, buckles, and floor plane. */
  pick(e) {
    this._ndc(e);
    const act = this.getAct();
    const legs = act?.legs || [];
    const meshes = [];
    const meta = new Map();

    for (const leg of legs) {
      if (!leg?.root) continue;
      leg.group.updateMatrixWorld(true);
      if (leg.buckle) {
        leg.buckle.updateWorldMatrix(true, false);
        if (!leg.buckle.geometry.boundingSphere || leg.buckle.geometry.boundingSphere.radius < 1e-4) leg.buckle.geometry.computeBoundingSphere();
        meshes.push(leg.buckle);
        meta.set(leg.buckle, { kind: 'buckle', leg, sourceMesh: leg.buckle });
      }
      const outerMesh = leg.root.children.find((o) => o.isMesh && o.geometry === leg.outer?.geometry);
      if (outerMesh) {
        if (leg.outer.laid !== leg.outer.base.pos) {
          leg.surface(leg.lastP ?? 0.15, 0, this.S);
          leg.surfaceFinish();
        }
        const pickTarget = this._pickMeshFor(outerMesh, leg, true);
        meshes.push(pickTarget);
        meta.set(pickTarget, { kind: 'leg', leg, layer: leg.outer, sourceMesh: outerMesh });
      }
      for (const k of ['upper', 'lining', 'sole', 'heel', 'strap', 'trim', 'saddle', 'rainbag']) {
        const m = leg.parts?.[k];
        if (m?.isMesh) {
          const pickTarget = this._pickMeshFor(m, leg, false);
          meshes.push(pickTarget);
          meta.set(pickTarget, { kind: 'part', leg, part: k, mesh: m, sourceMesh: m, isInside: k === 'lining' });
        }
      }
    }

    // Standalone / taken-off solid shoes (full upper, interior lining, insole pool mouth, strap, buckle, sole, heel!)
    for (const item of this.takenOff?.pickables() || []) {
      if (!item.mesh.geometry.boundingSphere) item.mesh.geometry.computeBoundingSphere();
      meshes.push(item.mesh);
      meta.set(item.mesh, {
        kind: item.isBuckle ? 'shoeBuckle' : 'shoeObj',
        shoeIdx: item.shoeIdx,
        pair: item.pair,
        part: item.part,
        isInside: item.isInside,
        mesh: item.mesh,
        sourceMesh: item.mesh,
      });
    }

    // Dressing mirror glass in `mirror` scene (allows refractive droplet splashes & hairdryer defogging!)
    if (act?.mirror?.plane?.mesh) {
      const mm = act.mirror.plane.mesh;
      mm.updateMatrixWorld(true);
      meshes.push(mm);
      meta.set(mm, { kind: 'mirror', mirror: act.mirror, mesh: mm, sourceMesh: mm });
    }

    const hits = meshes.length ? this.ray.intersectObjects(meshes, false) : [];
    if (hits.length) {
      const h = hits[0], info = meta.get(h.object);
      const nrm = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize() : new Vector3(0, 1, 0);
      let flipNormal = false;
      // Ensure DoubleSide interior surfaces (lining, insole pool, crystal inner wall) orient outward toward incoming ray
      if (nrm.dot(this.ray.ray.direction) > 0) {
        nrm.negate();
        flipNormal = true;
      }
      const res = { ...info, point: h.point.clone(), normal: nrm, face: h.face, bary: h.barycoord };
      if (info.kind === 'leg' && h.face && h.barycoord) {
        const g = (info.sourceMesh || h.object).geometry, f = h.face, bc = h.barycoord;
        res.anchor = { type: 'leg', leg: info.leg, layer: info.layer, idx: [f.a, f.b, f.c], bary: [bc.x, bc.y, bc.z] };
        if (g.attributes.aKnit) {
          const ka = g.attributes.aKnit.array;
          const k0 = bc.x * ka[f.a * 3] + bc.y * ka[f.b * 3] + bc.z * ka[f.c * 3];
          const k1 = bc.x * ka[f.a * 3 + 1] + bc.y * ka[f.b * 3 + 1] + bc.z * ka[f.c * 3 + 1];
          const k2 = bc.x * ka[f.a * 3 + 2] + bc.y * ka[f.b * 3 + 2] + bc.z * ka[f.c * 3 + 2];
          res.knit = { a: (Math.atan2(k1, k0) / (2 * Math.PI) + 1) % 1, v: k2 };
        }
        if (g.attributes.aTube) {
          const ta = g.attributes.aTube.array;
          const t0 = bc.x * ta[f.a * 3] + bc.y * ta[f.b * 3] + bc.z * ta[f.c * 3];
          const t1 = bc.x * ta[f.a * 3 + 1] + bc.y * ta[f.b * 3 + 1] + bc.z * ta[f.c * 3 + 1];
          const t2 = bc.x * ta[f.a * 3 + 2] + bc.y * ta[f.b * 3 + 2] + bc.z * ta[f.c * 3 + 2];
          res.tube = { u: (Math.atan2(t1, t0) / (2 * Math.PI) + 1) % 1, v: t2 };
        }
      } else if (info.kind === 'part' && h.face && h.barycoord) {
        const f = h.face, bc = h.barycoord;
        res.anchor = { type: 'part', leg: info.leg, mesh: info.mesh, idx: [f.a, f.b, f.c], bary: [bc.x, bc.y, bc.z], flipNormal };
      } else if ((info.kind === 'shoeObj' || info.kind === 'shoeBuckle') && h.face && h.barycoord) {
        const f = h.face, bc = h.barycoord;
        res.anchor = { type: 'mesh', mesh: info.mesh, idx: [f.a, f.b, f.c], bary: [bc.x, bc.y, bc.z], flipNormal };
        res.shoeHit = { shoeIdx: info.shoeIdx, pair: info.pair, part: info.part, isInside: info.isInside };
      } else if (info.kind === 'mirror') {
        const loc = info.mesh.worldToLocal(h.point.clone());
        res.localXY = { x: loc.x, y: loc.y };
        res.mirrorHit = { mirror: info.mirror, x: loc.x, y: loc.y };
        res.anchor = { type: 'world', pos: h.point.clone(), normal: nrm.clone(), scrolls: false };
      }
      return res;
    }

    // Fall back to floor y = 0 intersection
    if (this.ray.ray.intersectPlane(FLOOR_PLANE, _hit)) {
      return { kind: 'floor', point: _hit.clone(), normal: new Vector3(0, 1, 0), anchor: { type: 'world', pos: _hit.clone(), normal: new Vector3(0, 1, 0), scrolls: true } };
    }
    return null;
  }

  onDblClick(e) {
    if (this.S.tool !== 'orbit') return;
    const hit = this.pick(e);
    if (hit && hit.kind !== 'floor') {
      const targetPt = hit.kind === 'shoeObj' || hit.kind === 'shoeBuckle'
        ? this.takenOff.shoeCenter(hit.shoeIdx, _v.clone())
        : hit.point;
      this.rig.focusOn(targetPt, hit.kind === 'shoeObj' ? 0.34 : 0.42);
      this.stage.still.wake();
    }
  }

  onDown(e) {
    if (e.button !== 0 || this.downId !== null) return;
    const tool = this.S.tool || 'orbit';

    // In ink scene with orbit/fluid tool, let ink.js handle brush painting on the leg directly (unless clicking a solid resting shoe!)
    if (this.S.scene === 'ink' && (tool === 'orbit' || tool === 'fluid')) {
      const preHit = this.pick(e);
      if (preHit?.kind !== 'shoeObj' && preHit?.kind !== 'shoeBuckle') return;
    }

    // Alt-click in orbit mode smoothly focuses camera; clicking buckle toggles strap!
    if (tool === 'orbit') {
      if (e.altKey) {
        const hit = this.pick(e);
        if (hit) { this.rig.focusOn(hit.point, hit.kind === 'shoeObj' ? 0.34 : 0.45); e.stopImmediatePropagation(); }
        return;
      }
      // Shift-drag in foam scene pokes the memory foam / sand / ice!
      const act = this.getAct();
      if (e.shiftKey && act?.foam) {
        const hit = this.pick(e);
        if (hit) {
          this.downId = e.pointerId;
          this.el.setPointerCapture(e.pointerId);
          act.foam.poke.set(hit.point.x, hit.point.z, 0.028, 12);
          e.stopImmediatePropagation();
          this.stage.still.wake();
          return;
        }
      }
      // Check direct click on shoe buckle (worn OR standalone TakenOffShoes) to clasp/unclasp!
      const hit = this.pick(e);
      if (hit?.kind === 'buckle' || hit?.kind === 'shoeBuckle') {
        this.set({ open: !this.S.open });
        this.audio.buckle(!this.S.open);
        e.stopImmediatePropagation();
        return;
      }
      return;
    }

    // Active tactile tool: intercept OrbitControls!
    this.ensureWhole();
    const hit = this.pick(e);
    if (!hit) return;
    this.downId = e.pointerId;
    this.el.setPointerCapture(e.pointerId);
    e.stopImmediatePropagation();
    this.stage.still.wake();

    if (tool === 'splat') {
      if (this.splatCool <= 0) {
        this._fireGel(hit);
        this.splatCool = 0.16;
      }
    } else if (tool === 'fluid') {
      this._dabFluid(hit);
      this.splatCool = 0.07;
    } else if (tool === 'tear') {
      this._ripAt(hit);
    } else if (tool === 'tickle') {
      this._tickleAt(hit, true);
    } else if (tool === 'dryer') {
      this._blowAt(hit);
      this.audio.setDryer(true);
    }
  }

  onMove(e) {
    if (this.downId !== e.pointerId) return;
    const tool = this.S.tool || 'orbit';
    const act = this.getAct();
    e.stopImmediatePropagation();
    this.stage.still.wake();

    const hit = this.pick(e);
    if (tool === 'orbit' && act?.foam && hit) {
      act.foam.poke.set(hit.point.x, hit.point.z, 0.028, 12);
      return;
    }

    if (tool === 'tickle') {
      // Update live pulled viscous string toward 3D cursor ray at strand depth
      if (this.pullPointer && this.pullStrand && !this.pullStrand.snapped) {
        this._ndc(e);
        const dist = this.stage.camera.position.distanceTo(this.pullPointer.pos);
        this.pullPointer.pos.copy(this.stage.camera.position).addScaledVector(this.ray.ray.direction, dist);
      }
      if (hit) this._tickleAt(hit, false);
    } else if (tool === 'fluid' && hit && this.splatCool <= 0) {
      this._dabFluid(hit);
      this.splatCool = 0.065;
    } else if (tool === 'tear' && hit) {
      this._ripAt(hit);
    } else if (tool === 'dryer' && hit) {
      this._blowAt(hit);
    }
  }

  onUp(e) {
    if (this.downId !== e.pointerId) return;
    this.downId = null;
    this.pullStrand = null;
    this.pullPointer = null;
    this.dryer.active = false;
    this.audio.setDryer(false);
    const act = this.getAct();
    if (act?.damp) act.damp.blow.w = 0;
    if (act?.soak) act.soak.setBlow(0, 0, 0.05, 0);
    if (act?.foam) act.foam.poke.w = 0;
    if (act?.mistUniforms) act.mistUniforms.uBlow.value.w = 0;
    if (act?.mirror) act.mirror.setBlow(0, 0, false);
  }

  /** Brief involuntary toe-curl flinch when cold liquid splatters directly onto a bare/socked foot. */
  _flinchToes() {
    if (!this.tickleSaved && this.S.toes !== 'hand') this.tickleSaved = this.S.toes;
    for (let d = 0; d < 5; d++) this.tickleReflex[d] = 0.62 + (d % 2) * 0.14;
    this.tickleFan = 0.25;
    this.tickleDecay = Math.max(this.tickleDecay, 0.72);
    if (this.S.toes !== 'hand') this.S.toes = 'hand';
    for (let d = 0; d < 5; d++) this.S.toe[d] = this.tickleReflex[d];
    this.S.fan = this.tickleFan;
  }

  _fireGel(hit) {
    const camPos = this.stage.camera.position;
    // Launch ~0.36 m from the target along the camera-right-below vector so the ~2 mL arched liquid column
    // stays cleanly inside the 17.4-deg telephoto frustum and in sharp focal depth with a natural ~2 cm arc!
    const toTarget = _dir.subVectors(hit.point, camPos);
    const dist = Math.max(0.18, toTarget.length());
    toTarget.divideScalar(dist);
    const right = _v2.crossVectors(toTarget, new Vector3(0, 1, 0));
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    else right.normalize();
    const up = _v.crossVectors(right, toTarget).normalize();
    const standOff = Math.min(dist * 0.65, 0.36);
    const origin = hit.point.clone()
      .addScaledVector(toTarget, -standOff)
      .addScaledVector(right, 0.11)
      .addScaledVector(up, -0.045);
    const style = this.S.gel || 'cream';
    const st = GEL_STYLES[style] || GEL_STYLES.cream;
    const act = this.getAct();
    if (act?.soak && this.S.scene === 'ink' && st.soakId) act.soak.setMedium(st.soakId);
    this.gel.squirt(origin, hit.point, style, {
      anchor: hit.anchor,
      hitUv: hit.tube,
      normal: hit.normal,
      shoeHit: hit.shoeHit || null,
      mirrorHit: hit.mirrorHit || null,
      speed: 2.25,
      volumeMl: 2.0,
      onHit: () => {
        this.audio.splat(0.70);
        if (hit.kind === 'mirror') {
          this.onReact?.('mirror_splash');
        } else if (hit.shoeHit?.isInside) {
          this.onReact?.('squirt_shoe');
        } else if (hit.kind === 'leg') {
          this._flinchToes();
          if (hit.leg?.motion && 'v' in hit.leg.motion) hit.leg.motion.v += (Math.random() - 0.5) * 0.22;
          this.onReact?.('squirt_foot');
        }
      },
    });
  }

  _dabFluid(hit) {
    const medId = this.S.medium || 'cream';
    const med = FLUIDS[medId] || FLUIDS.cream;
    const act = this.getAct();
    const legSoak = hit.kind === 'leg'
      ? (act?.soak?.leg === hit.leg ? act.soak : act?.soaks?.find((s) => s?.leg === hit.leg) || null)
      : null;
    if (legSoak && hit.tube) {
      if (act?.soak === legSoak) legSoak.setMedium(medId);
      legSoak.splat(hit.tube.u, hit.tube.v, med.radius * 1.4, 0.045);
    }
    if (hit.anchor) {
      const styleId = medId in GEL_STYLES ? medId : (medId === 'water' || medId === 'oil' ? 'clear' : 'cream');
      const bl = this.gel.attach(hit.anchor, styleId, {
        radius: 0.008 + Math.random() * 0.005,
        impact: 0.65,
        soak: act?.soak,
        soaks: act?.soaks,
        strings: this.strings,
        takenOff: this.takenOff,
        shoeHit: hit.shoeHit || null,
        hitUv: hit.tube,
      });
      if (bl && med.stringy > 0.3 && this.gel.blobs.length >= 2) {
        const prev = this.gel.blobs[this.gel.blobs.length - 2];
        const sameLeg = prev?.anchor?.type === 'leg' && hit.anchor.type === 'leg' && prev.anchor.leg === hit.anchor.leg;
        if (prev?.anchor && prev.attached && !prev.isPuddle && !sameLeg && prev.pos.distanceTo(hit.point) < 0.085) {
          this.strings.spawn(prev.anchor, hit.anchor, {
            color: med.gelColor, opacity: Math.max(0.7, med.gelOpacity),
            radius: 0.0014, maxLen: 0.12, sag: 0.014,
          });
        }
      }
    }
  }

  _ripAt(hit) {
    if (hit.kind !== 'leg' || !hit.knit) return;
    const leg = hit.leg;
    if (!leg.tears) {
      // Automatically switch to thin stocking if user tries ripping while bare/thick? No, inform cleanly via gentle visual cue or ignore
      return;
    }
    leg.tears.rip(hit.knit.a, hit.knit.v, 0.009, 0.016);
    this.audio.rip();
    this.onReact?.('tear');
  }

  _tickleAt(hit, isDown) {
    const act = this.getAct();
    // In foam scene, pressing/dragging directly sculpts the viscoelastic cushion!
    if (act?.foam && hit.kind === 'floor') {
      act.foam.poke.set(hit.point.x, hit.point.z, 0.026, 12.5);
      return;
    }
    if (hit.kind === 'leg' || hit.kind === 'part' || hit.kind === 'shoeObj') {
      if (hit.kind === 'leg' || hit.kind === 'part') {
        // Trigger organic undulating toe curl & fan reflex!
        if (!this.tickleSaved && this.S.toes !== 'hand') this.tickleSaved = this.S.toes;
        const t = performance.now() * 0.009;
        for (let d = 0; d < 5; d++) {
          this.tickleReflex[d] = Math.max(-0.8, Math.min(0.95, 0.72 * Math.sin(t + d * 0.75) + 0.25));
        }
        this.tickleFan = 0.45 + 0.35 * Math.sin(t * 0.7);
        this.tickleDecay = 1.6;
        if (this.S.toes !== 'hand') this.S.toes = 'hand';
        for (let d = 0; d < 5; d++) this.S.toe[d] = this.tickleReflex[d];
        this.S.fan = this.tickleFan;
        if (isDown) { this.audio.tickle(); this.onReact?.('tickle'); }

        // Gentle swing impulse if seated leg
        if (hit.leg?.motion && 'v' in hit.leg.motion) {
          hit.leg.motion.v += (Math.random() - 0.5) * 0.18;
        }
      }

      // On pointer down, start pulling a gleaming 3D viscous filament from the foot OR solid shoe surface!
      if (isDown && hit.anchor) {
        const med = FLUIDS[this.S.medium] || FLUIDS.cream;
        const st = GEL_STYLES[this.S.gel] || GEL_STYLES.cream;
        const col = med.stringy > 0.25 ? med.gelColor : st.color;
        this.pullPointer = { type: 'pointer', pos: hit.point.clone().addScaledVector(hit.normal, 0.015) };
        this.pullStrand = this.strings.spawn(hit.anchor, this.pullPointer, {
          color: col, opacity: 0.88, radius: 0.0020, maxLen: 0.24, sag: 0.022, life: 15,
        });
      }
    }
  }

  _blowAt(hit) {
    const act = this.getAct();
    const camPos = this.stage.camera.position;
    this.dryer.active = true;
    this.dryer.origin.copy(camPos).addScaledVector(this.stage.camera.getWorldDirection(_v), 0.22);
    this.dryer.origin.y -= 0.05;
    this.dryer.target.copy(hit.point);

    // 1. Dry tile footprints 24x faster inside warm cone!
    if (act?.damp) {
      act.damp.blow.set(hit.point.x, hit.point.z, 0.10, 1.0);
    }
    // 2. Dry Soak fluid on leg/sock!
    if (act?.soak) {
      if (hit.tube) act.soak.setBlow(hit.tube.u, hit.tube.v, 0.055, 1.0);
      else act.soak.setBlow(0, 0, 0.055, 0);
    }
    // 3. Melt ice faster with warm hairdryer!
    if (act?.foam && act.foam.modeId === 'ice') {
      act.foam.poke.set(hit.point.x, hit.point.z, 0.045, 5.5);
    }
    // 4. Defrost windshield condensation mist OR dressing mirror droplets & breath haze!
    if (act?.mistUniforms && act.glassMesh) {
      const gh = this.ray.intersectObject(act.glassMesh, false)[0];
      if (gh?.uv) act.mistUniforms.uBlow.value.set(1 - gh.uv.x, gh.uv.y, 0.14, 1.0);
    }
    if (act?.mirror && hit.kind === 'mirror' && hit.localXY) {
      act.mirror.setBlow(hit.localXY.x, hit.localXY.y, true);
    } else if (act?.mirror) {
      act.mirror.setBlow(0, 0, false);
    }
    // 5. Aerodynamic push on swinging seated leg!
    for (const l of act?.legs || []) {
      if (l?.motion && 'v' in l.motion) l.motion.v += 0.025;
    }
  }

  clearFx() {
    this.gel.clear();
    this.strings.clear();
    this.takenOff?.clearLiquid();
    const act = this.getAct();
    for (const l of act?.legs || []) l?.tears?.clear();
    if (act?.foam) act.foam.clear();
    if (act?.mirror) act.mirror.clearDrops();
    this.stage.still.wake();
  }

  update(dt) {
    this.splatCool = Math.max(0, this.splatCool - dt);
    const act = this.getAct();
    const legs = act?.legs || [];
    const belt = act?.belt || 0;

    // Decay temporary tickle toe reflex smoothly back to rest
    if (this.tickleDecay > 0) {
      this.tickleDecay -= dt;
      for (let d = 0; d < 5; d++) this.S.toe[d] *= Math.exp(-dt * 2.2);
      this.S.fan *= Math.exp(-dt * 2.4);
      if (this.tickleDecay <= 0 && this.tickleSaved) {
        this.S.toes = this.tickleSaved;
        this.tickleSaved = null;
      }
      this.stage.still.wake();
    }

    // Update 3D gel splatter, organic surface rivulets, solid shoe pools & 3D viscous filaments/pendants
    const med = FLUIDS[this.S.medium] || FLUIDS.cream;
    this.gel.update(dt, { legs, soak: act?.soak || null, soaks: act?.soaks || null, strings: this.strings, takenOff: this.takenOff, belt });
    this.strings.autoSpawn(legs, this.gel, med, dt, belt);
    this.strings.update(dt, belt, {
      takenOff: this.takenOff,
      onDropFloor: (d) => this.gel.spawnFloorPuddle(d.pos, d.colorArr, d.opacity, 0.014 + Math.random() * 0.008),
    });
    this.takenOff?.update(dt, { drying: this.dryer.active, fog: this.S.fog });
    this.dryer.update(dt);
  }

  get busy() {
    const poolMoving = this.takenOff?.group?.visible && this.takenOff.pairs.some((p) => p.pool.fillMl > 0.01);
    return this.gel.active || this.strings.active || this.dryer.active || this.tickleDecay > 0 || !!poolMoving;
  }

  dispose() {
    this.el.removeEventListener('pointerdown', this._onDown, true);
    this.el.removeEventListener('pointermove', this._onMove, true);
    removeEventListener('pointerup', this._onUp);
    removeEventListener('pointercancel', this._onUp);
    this.el.removeEventListener('dblclick', this._onDbl);
    this._pickMat.dispose();
    this.dryer.dispose();
  }
}
