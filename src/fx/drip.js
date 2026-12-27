import { FloatType, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, MeshPhysicalMaterial, NearestFilter, Color, Quaternion, RGBAFormat, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NO_REFLECT } from '../env/planar.js';
import { G, RHO } from './physics.js';

/**
 * Liquid leaving a leg. The film of fx/soak.js gathers on what faces down; when more hangs at one place than surface tension can carry, a drop falls and
 * leaves a stain on the floor. The film is read back in blocks of a few millimetres. What a drop weighs is what the film has lost, measured, not assumed.
 */
const N = [32, 48], TICK = 1 / 20, MAX = 48, SPOTS = 160, Y = new Vector3(0, 1, 0), VERT = 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }';
/** m3: the drop a rounded tip some 4 mm across lets go of, 2 pi r gamma f / rho g with the share f = 0.65 that breaks off (Tate, Harkins & Brown); m: how far around it draws from, and the room it needs below */
const hang = ({ gamma }) => 2 * Math.PI * 0.002 * gamma * 0.65 / (RHO * G), REACH = 0.010, ROOM = 0.008;
/** a stain is a flat cap: height over radius from its contact angle, and never thicker than gravity lets a puddle be, m */
const SLOPE = 0.16, DEEP = 0.0013;
const radius = (V) => Math.cbrt(3 * V / (4 * Math.PI)), cap = (V) => { let R = Math.cbrt(2 * V / (Math.PI * SLOPE)), h = SLOPE * R; if (h > DEEP) { h = DEEP; R = Math.sqrt(2 * V / (Math.PI * h)); } return { R, h }; };
const random = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export class Drip {
  /** onto: {at(p): height of what a drop falls on, m; land(p, V)} where that is not a dry floor to stain; material: of the drops */
  constructor(scene, soak, { onto = null, material = null } = {}) {
    this.scene = scene; this.soak = soak; this.onto = onto; this.HANG = hang(soak.liquid); const { cols, rows } = soak; if (cols % N[0] || rows % N[1]) throw Error('blocks must divide the tube');
    this.sums = new WebGLRenderTarget(N[0], N[1] * 2, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false }); this.data = new Float32Array(N[0] * N[1] * 8);
    const pass = (uniforms, fragmentShader) => new FullScreenQuad(new ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VERT, uniforms: { tState: { value: null }, tCell: { value: null }, ...uniforms }, fragmentShader: `precision highp float; precision highp sampler2D; uniform sampler2D tState, tCell; const ivec2 N = ivec2(${cols}, ${rows}); ${fragmentShader}` }));
    // lower half: film volume in mm3, of that hanging; upper half: where what hangs is, weighted with it
    this.sum = pass({ tDrive: { value: soak.drive.texture }, tWhere: { value: null } }, /* glsl */`uniform sampler2D tDrive, tWhere;
      void main(){ ivec2 b = ivec2(gl_FragCoord.xy), D = N/ivec2(${N}); bool at = b.y >= ${N[1]}; b.y %= ${N[1]}; vec4 o = vec4(0.);
        for (int j = 0; j < D.y; j++) for (int i = 0; i < D.x; i++) { ivec2 c = b*D + ivec2(i, j); float h = texelFetch(tState, c, 0).r; vec2 m = texelFetch(tCell, c, 0).xy; float V = h*m.x*m.y*1e3, down = max(smoothstep(.15, .6, -texelFetch(tDrive, c, 0).z), smoothstep(.965, .985, (float(c.y) + .5)/float(N.y)))*V;      // the tube ends at the tips of the toes: nothing runs on from there
         
          if (at) o += vec4(texture2D(tWhere, (vec2(c) + .5)/vec2(N)).xyz, 1.)*down; else o += vec4(V, down, 0., 0.); }
        gl_FragColor = o; }`);
    this.take = pass({ uAt: { value: new Vector2() }, uShare: { value: 0 } }, /* glsl */`uniform vec2 uAt; uniform float uShare;
      void main(){ ivec2 c = ivec2(gl_FragCoord.xy); vec4 s = texelFetch(tState, c, 0); vec2 e = (vec2(c) + .5)/vec2(N) - uAt; e.x -= floor(e.x + .5); e *= texelFetch(tCell, c, 0).xy*vec2(N); s.r *= 1. - uShare*exp(-dot(e, e)/${(REACH * REACH).toExponential(4)}); gl_FragColor = s; }`);
    const ink = material || new MeshPhysicalMaterial({ color: new Color().setRGB(0.003, 0.010, 0.050), roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 1, envMapIntensity: 1.3 });
    this.balls = new InstancedMesh(new IcosahedronGeometry(1, 3), ink, MAX * 2); this.stains = new InstancedMesh(new LatheGeometry(Array.from({ length: 11 }, (_, i) => { const r = 1 - i / 10; return new Vector2(r, 1 - r * r); }), 40), ink, SPOTS); this.stains.layers.set(NO_REFLECT); this.stains.receiveShadow = true; this.balls.castShadow = !material; if (material) this.balls.renderOrder = 3;
    for (const m of [this.balls, this.stains]) { m.frustumCulled = false; scene.add(m); }
    this._pbo = null; this._sync = null; this._filmEst = 0;
    this.reset();
  }
  reset() { this.clock = 0; this.hanging = []; this.falling = []; this.floor = []; this.landed = this.shed = 0; this.hits = []; this.rnd = random(11); this.balls.count = this.stains.count = 0; this._clearAsync(); }
  _clearAsync() {
    const gl = this.soak?.renderer?.getContext?.();
    if (gl && this._sync) { gl.deleteSync(this._sync); this._sync = null; }
  }
  /** Non-blocking WebGL2 PBO readback: queues GPU reduction into a PIXEL_PACK_BUFFER and reads back on a subsequent frame once fenced complete (0 ms stall!). */
  _pollAsync() {
    const r = this.soak.renderer, gl = r.getContext();
    if (!(typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext)) return false;
    if (!this._pbo) {
      this._pbo = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this._pbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, this.data.byteLength, gl.STREAM_READ);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    }
    if (this._sync) {
      const status = gl.clientWaitSync(this._sync, 0, 0);
      if (status === gl.WAIT_FAILED) { gl.deleteSync(this._sync); this._sync = null; return false; }
      if (status !== gl.ALREADY_SIGNALED && status !== gl.CONDITION_SATISFIED) return false;
      gl.deleteSync(this._sync); this._sync = null;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this._pbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.data);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      let V = 0; for (let i = 0; i < N[0] * N[1]; i++) V += this.data[i * 4];
      this._filmEst = V * 1e-9;
      return true;
    }
    return false;
  }
  _kickAsync() {
    const { soak, sum } = this, r = soak.renderer, gl = r.getContext();
    if (!(typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) || this._sync) return false;
    if (!this._pbo) {
      this._pbo = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this._pbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, this.data.byteLength, gl.STREAM_READ);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    }
    const u = sum.material.uniforms, was = r.getRenderTarget();
    u.tState.value = soak.state[0].texture; u.tCell.value = soak.cell; u.tWhere.value = soak.where.texture;
    r.setRenderTarget(this.sums); sum.render(r);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this._pbo);
    gl.readPixels(0, 0, N[0], N[1] * 2, gl.RGBA, gl.FLOAT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this._sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    r.setRenderTarget(was);
    return true;
  }
  /** m3 of film on the leg; fills this.data */
  measure() {
    const { soak, sum, data } = this, { renderer: r } = soak, u = sum.material.uniforms, was = r.getRenderTarget(); u.tState.value = soak.state[0].texture; u.tCell.value = soak.cell; u.tWhere.value = soak.where.texture;
    r.setRenderTarget(this.sums); sum.render(r); r.readRenderTargetPixels(this.sums, 0, 0, N[0], N[1] * 2, data); r.setRenderTarget(was); let V = 0; for (let i = 0; i < N[0] * N[1]; i++) V += data[i * 4]; return V * 1e-9;
  }
  /** places where liquid hangs: {V, p, u, v}, heaviest first */
  places() {
    const { data: d, HANG } = this, [W, H] = N, out = [], near = (i, j) => { let V = 0, w = 0, x = 0, y = 0, z = 0, u = 0, v = 0; for (let b = Math.max(0, j - 1); b <= Math.min(H - 1, j + 1); b++) for (let a = i - 1; a <= i + 1; a++) { const k = (b * W + (a + W) % W) * 4, q = k + W * H * 4; V += d[k + 1]; u += d[k + 1] * a; v += d[k + 1] * b; x += d[q]; y += d[q + 1]; z += d[q + 2]; w += d[q + 3]; } return { V: V * 1e-9, u: (u / V + 0.5) / W, v: (v / V + 0.5) / H, p: new Vector3(x, y, z).divideScalar(w || 1) }; };
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (d[(j * W + i) * 4 + 1] * 1e-9 > HANG * 0.04) out.push(near(i, j));
    out.sort((a, b) => b.V - a.V); const keep = []; for (const o of out) if (o.V > HANG * 0.25 && !keep.some((k) => k.p.distanceTo(o.p) < 0.016)) keep.push(o); return keep;
  }
  /** the vertex a drop hangs from: low, and close to where the liquid has gathered */
  root(o) {
    const { outer } = this.soak.leg, t = outer.geometry.attributes.aTube.array, a = o.u * 2 * Math.PI, x = Math.cos(a), y = Math.sin(a), q = new Vector3(); let best = Infinity, at = -1;
    for (let i = 0; i < outer.n; i++) { if (!outer.used[i] || Math.abs(t[i * 3 + 2] - o.v) > 2 / N[1] || t[i * 3] * x + t[i * 3 + 1] * y < 0.8) continue; const d = this.spot(i, q).distanceTo(o.p) + q.y; if (d < best) { best = d; at = i; } }
    return at;
  }
  /** where a vertex is now, in the room */
  spot(i, out) { const { leg } = this.soak, { p, s } = leg.outer; return leg.toWorld(out.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]), s[i]); }
  /** which way the surface faces at a vertex that is at p */
  out(i, p) { const { leg } = this.soak, { p: q, nr: n, s } = leg.outer; return leg.toWorld(new Vector3(q[i * 3] + n[i * 3] * 0.01, q[i * 3 + 1] + n[i * 3 + 1] * 0.01, q[i * 3 + 2] + n[i * 3 + 2] * 0.01), s[i]).sub(p).normalize(); }
  /** a drop breaks off; returns its volume, m3 */
  shedAt(o, before) {
    const { soak, take } = this, { renderer: r, state } = soak, u = take.material.uniforms, was = r.getRenderTarget(); u.tState.value = state[0].texture; u.tCell.value = soak.cell; u.uAt.value.set(o.u - Math.floor(o.u), o.v); u.uShare.value = Math.min(0.9, this.HANG / o.V);
    r.setRenderTarget(state[1]); take.render(r); r.setRenderTarget(was); state.reverse(); soak.uniforms.tSoak.value = state[0].texture; return before - this.measure();
  }
  land(p, V) {
    this.landed += V; this.hits.push({ p: p.clone(), V }); if (this.onto) { this.onto.land(p, V); return; } const { floor, rnd } = this, r = radius(V); let one = { x: p.x, z: p.z, V, turn: rnd() * 6.28, oval: 1 + 0.10 * rnd(), now: { x: p.x, z: p.z, R: r, h: r } }; floor.push(one);
    // where two stains touch they pull together into one
    for (let i = 0; i < floor.length; i++) { const o = floor[i]; if (o === one || (Math.hypot(o.x - one.x, o.z - one.z) > (cap(o.V).R + cap(one.V).R) * 0.92 && floor.length <= SPOTS)) continue; const [a, b] = o.V > one.V ? [o, one] : [one, o], k = b.V / (a.V + b.V); a.x += (b.x - a.x) * k; a.z += (b.z - a.z) * k; a.V += b.V; floor.splice(floor.indexOf(b), 1); one = a; i = -1; }
  }
  update(dt, { sync = false } = {}) {
    const { hanging, falling, rnd, HANG, onto } = this, under = (p) => (onto ? onto.at(p) : 0); this.hits.length = 0; if (!(dt > 0)) dt = 0; this.clock += dt;
    const active = onto || this.soak.poured > 0;
    let readyFilm = null;
    if (active) {
      if (sync) {
        if (this.clock >= TICK) { this.clock %= TICK; readyFilm = this.measure(); }
      } else {
        if (this._pollAsync()) readyFilm = this._filmEst;
        if (this.clock >= TICK && !this._sync) { this.clock %= TICK; if (!this._kickAsync()) readyFilm = this.measure(); }
      }
    }
    if (readyFilm !== null) {
      let film = readyFilm; const at = this.places(); for (const h of hanging) h.want = 0;
      for (const o of at) {
        const i = this.root(o); if (i < 0) continue; this.spot(i, o.p); if (o.p.y < under(o.p) + ROOM) continue;
        let h = hanging.find((q) => !q.want && q.p.distanceTo(o.p) < 0.012); if (!h) { if (hanging.length >= MAX) continue; hanging.push(h = { p: o.p.clone(), off: new Vector3(), V: 0, v: new Vector3() }); } h.off.subVectors(h.p, o.p).projectOnPlane(this.out(i, o.p));      // moves over along the surface, not through the air
        if (h.i !== i) h.last = null; h.i = i; h.want = o.V;
        if (o.V > HANG * 1.15) {
          const V = sync ? this.shedAt(o, film) : this.shedAtFast(o);
          film -= V;
          if (V > 0) { this.shed += V; falling.push({ p: h.p.clone().setY(h.p.y - radius(V) * 1.5), v: h.v.clone(), V }); h.V = 0; h.want = Math.max(1e-12, o.V - V); }
        }
      }
    }
    const ease = 1 - Math.exp(-dt / 0.12), gone = 1 - Math.exp(-dt / 0.04), foot = new Vector3(); for (let i = hanging.length - 1; i >= 0; i--) { const h = hanging[i]; h.V += (Math.max(0, h.want - HANG * 0.25) - h.V) * (h.want ? ease : gone); h.p.copy(this.spot(h.i, foot)).add(h.off.multiplyScalar(1 - gone)); if (dt) { h.v.subVectors(foot, h.last || foot).divideScalar(dt); (h.last ||= new Vector3()).copy(foot); } if (!h.want && h.V < HANG * 0.01) hanging.splice(i, 1); }
    for (let i = falling.length - 1; i >= 0; i--) {
      const o = falling[i]; o.v.y -= G * dt; o.p.addScaledVector(o.v, dt); if (o.p.y > under(o.p)) continue; falling.splice(i, 1); let V = o.V;
      // a fast drop throws a few small ones; what they carry is not in the stain
      if (V > HANG * 0.2 && o.v.y < -1.2) for (let k = 2 + Math.floor(rnd() * 4); k > 0; k--) { const a = rnd() * 6.283, s = 0.10 + 0.32 * rnd(), q = o.V * (0.001 + 0.006 * rnd()); V -= q; falling.push({ p: o.p.clone().setY(under(o.p) + 0.0005), v: new Vector3(Math.cos(a) * s, 0.35 + 0.5 * rnd(), Math.sin(a) * s), V: q }); }
      this.land(o.p, V);
    }
    this.draw(dt);
  }
  draw(dt) {
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3(), n = new Vector3(); let c = 0;
    for (const h of this.hanging) { const r = radius(h.V); if (r < 0.0004) continue; const k = 1 + 0.35 * Math.min(1, h.V / this.HANG); this.balls.setMatrixAt(c++, m.compose(p.copy(h.p).setY(h.p.y - r * 0.45 * k), q.identity(), s.set(r * 0.95, r * k, r * 0.95))); }
    for (const o of this.falling) if (c < MAX * 2) { const r = radius(o.V), v = o.v.length(), k = 1 + Math.min(0.5, v * 0.18); q.setFromUnitVectors(Y, v > 1e-4 ? n.copy(o.v).divideScalar(v) : Y); this.balls.setMatrixAt(c++, m.compose(o.p, q, s.set(r / Math.sqrt(k), r * k, r / Math.sqrt(k)))); }
    this.balls.count = c; this.balls.instanceMatrix.needsUpdate = true;
    // a stain spreads fast at first, then creeps
    const f = 1 - Math.exp(-dt / 0.07); this.floor.forEach((o, i) => { const to = cap(o.V); o.now.x += (o.x - o.now.x) * f; o.now.z += (o.z - o.now.z) * f; o.now.R += (to.R - o.now.R) * f; o.now.h += (to.h - o.now.h) * f; this.stains.setMatrixAt(i, m.compose(p.set(o.now.x, 0.0002, o.now.z), q.setFromAxisAngle(Y, o.turn), s.set(o.now.R * o.oval, o.now.h, o.now.R / o.oval))); }); this.stains.count = this.floor.length; this.stains.instanceMatrix.needsUpdate = true;
  }
  /** ml: left the leg, still in the air, on the floor */
  read() { const ml = (v) => +(v * 1e6).toFixed(4); return { shed: ml(this.shed), air: ml(this.falling.reduce((a, o) => a + o.V, 0)), floor: ml(this.landed), stains: this.floor.length }; }
  /** non-blocking drop break-off for interactive frame pacing (avoids synchronous readPixels stall) */
  shedAtFast(o) {
    const { soak, take } = this, { renderer: r, state } = soak, u = take.material.uniforms, was = r.getRenderTarget();
    const share = Math.min(0.9, this.HANG / o.V);
    u.tState.value = state[0].texture; u.tCell.value = soak.cell; u.uAt.value.set(o.u - Math.floor(o.u), o.v); u.uShare.value = share;
    r.setRenderTarget(state[1]); take.render(r); r.setRenderTarget(was); state.reverse(); soak.uniforms.tSoak.value = state[0].texture;
    return o.V * share * 0.85;
  }
  dispose() {
    this._clearAsync();
    const gl = this.soak?.renderer?.getContext?.();
    if (gl && this._pbo) { gl.deleteBuffer(this._pbo); this._pbo = null; }
    this.sums.dispose(); for (const p of [this.sum, this.take]) { p.material.dispose(); p.dispose(); } for (const m of [this.balls, this.stains]) { this.scene.remove(m); m.geometry.dispose(); m.dispose(); } this.balls.material.dispose();
  }
}
