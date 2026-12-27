import { Quaternion, TOUCH, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const GLIDE = 0.9;      // s
const FAR = 2.4, LOW = 0.26;      // m: how far out the camera goes; how far down a preset may look to keep a cut out of the picture
const _p = new Vector3(), _f = new Vector3(), _u = new Vector3();
/** Orbit camera on a moving target, with smooth arc glides on preset switches and double-click point focus.
 *  Presets are {name, from: offset from the target, at: target in the scene's own frame}. */
export class Rig {
  constructor(camera, dom) {
    this.camera = camera;
    const c = this.controls = new OrbitControls(camera, dom);
    c.enableDamping = true; c.minDistance = 0.16; c.maxDistance = FAR; c.maxPolarAngle = Math.PI / 2 - 0.01;
    this.track = new Vector3(); this.now = new Vector3(); this.half = new Quaternion();
    this.trip = null; this.anim = null;
    c.addEventListener('start', () => { this.trip = null; this.anim = null; });
    this.pinch(dom);
  }
  /** Two fingers always move the camera. If the first one is drawing with a tool, the tool lets go of it. Runs before the tools and scenes see the event. */
  pinch(dom) {
    const c = this.controls, down = new Map();
    addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || e.target !== dom) return;
      const [first] = down.values(); down.set(e.pointerId, e); if (down.size < 2) return;
      e.stopImmediatePropagation(); if (down.size > 2) return;
      const drawing = !c._isTrackingPointer(first); c.touches.TWO = drawing ? TOUCH.DOLLY_ROTATE : TOUCH.DOLLY_PAN;
      if (drawing) { dispatchEvent(new PointerEvent('pointercancel', { pointerId: first.pointerId, pointerType: 'handover' })); c._onPointerDown(first); }
      c._onPointerDown(e);
    }, true);
    addEventListener('pointermove', (e) => { if (down.has(e.pointerId)) down.set(e.pointerId, e); }, true);
    for (const end of ['pointerup', 'pointercancel']) addEventListener(end, (e) => { if (e.pointerType === 'touch') down.delete(e.pointerId); }, true);
  }
  /** aim(name, out): where preset `name` looks right now, world space */
  use(cams, aim, { far = FAR, cut = null } = {}) { this.cams = cams; this.aim = aim; this.far = far; this.cut = cut; this.trip = null; this.anim = null; }
  /** how far out the camera can be, looking the way it does now, before a point of `cut` (where a model ends, world space) comes in at the top of the picture */
  reach() {
    let d = this.far; if (!this.cut) return d;
    const { camera, controls } = this, slope = 1 / camera.projectionMatrix.elements[5]; _f.copy(controls.target).sub(camera.position).normalize(); _u.set(0, 1, 0).addScaledVector(_f, -_f.y).normalize();
    for (const q of this.cut) { _p.set(...q).sub(controls.target); d = Math.min(d, Math.max(0, _p.dot(_u)) / slope - _p.dot(_f)); }
    return d;
  }
  /** in place of controls.update(): the limits hold whatever moved the camera */
  update() {
    const { camera, controls: c } = this, over = this.cut ? c.target.y - (this.cut[0][1] - 0.14) : 0; if (over > 0) { c.target.y -= over; camera.position.y -= over; }
    for (let i = 0; this.cut && i < 40 && this.reach() < c.minDistance; i++) { c.target.y -= 0.01; camera.position.y -= 0.01; }
    c.maxDistance = Math.max(c.minDistance, this.reach()); c.update();
  }
  set(name) { this.name = name; this.trip = null; this.anim = null; this.track.copy(this.aim(name, this.now)); this.place(this.cams[name].from); }
  /** to preset `name` in one move, around the shoe and not through it; touching the picture ends it */
  glide(name) {
    const { camera, controls } = this, at = controls.target.clone(), eye = camera.position.clone().sub(at); this.set(name);
    const to = camera.position.clone().sub(controls.target), turn = new Quaternion().setFromUnitVectors(eye.clone().normalize(), to.clone().normalize());
    this.trip = { u: 0, at: at.sub(this.track), end: controls.target.clone().sub(this.track), eye, turn, far: [eye.length(), to.length()] };
    this.go(0);
  }
  /** Smoothly glide camera focus onto a clicked 3D world point. */
  focusOn(point, dist = 0.42) {
    this.trip = null;
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(0.4, 0.2, 0.4);
    dir.normalize().multiplyScalar(dist);
    this.anim = {
      fromPos: this.camera.position.clone(), toPos: point.clone().add(dir),
      fromTarget: this.controls.target.clone(), toTarget: point.clone(),
      t: 0, dur: 0.36,
    };
  }
  /** once a frame, after follow(); returns true while a glide or focus transition is running */
  go(dt) {
    const g = this.trip;
    if (g) {
      g.u = Math.min(1, g.u + dt / GLIDE);
      const k = g.u * g.u * g.u * (g.u * (6 * g.u - 15) + 10), { camera, controls } = this;
      controls.target.lerpVectors(g.at, g.end, k).add(this.track);
      camera.position.copy(g.eye).applyQuaternion(this.half.identity().slerp(g.turn, k)).setLength(g.far[0] * (g.far[1] / g.far[0]) ** k).add(controls.target);
      if (g.u === 1) this.trip = null;
      return true;
    }
    const a = this.anim;
    if (!a) return false;
    a.t = Math.min(1, a.t + dt / a.dur);
    const e = 1 - Math.pow(1 - a.t, 3);
    this.camera.position.lerpVectors(a.fromPos, a.toPos, e);
    this.controls.target.lerpVectors(a.fromTarget, a.toTarget, e);
    if (a.t >= 1) this.anim = null;
    return true;
  }
  /** [camera x, y, z, target x, y, z] relative to the tracked point */
  view(v) { this.trip = null; this.anim = null; this.track.copy(this.aim(this.name, this.now)); this.place(v.slice(0, 3), v.slice(3)); }
  place(from, off = [0, 0, 0]) { this.controls.target.set(...off).add(this.track); this.camera.position.set(...from).add(this.track);
    const { camera, controls: { target } } = this; const far = () => this.cut && this.reach() < camera.position.distanceTo(target);
    while (target.y > LOW && far()) { target.y -= 0.01; camera.position.y -= 0.01; } while (camera.position.y < target.y && far()) camera.position.y += 0.01;      // then look up less steeply
    this.update();
  }
  follow() {
    const d = this.aim(this.name, this.now).sub(this.track);
    this.camera.position.add(d); this.controls.target.add(d); this.track.add(d);
    if (this.anim) { this.anim.toPos.add(d); this.anim.toTarget.add(d); this.anim.fromPos.add(d); this.anim.fromTarget.add(d); }
  }
}
