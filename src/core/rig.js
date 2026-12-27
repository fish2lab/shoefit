import { Quaternion, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const GLIDE = 0.9;      // s
/** Orbit camera on a moving target, with smooth arc glides on preset switches and double-click point focus.
 *  Presets are {name, from: offset from the target, at: target in the scene's own frame}. */
export class Rig {
  constructor(camera, dom) {
    this.camera = camera;
    const c = this.controls = new OrbitControls(camera, dom);
    c.enableDamping = true; c.minDistance = 0.16; c.maxDistance = 2.4; c.maxPolarAngle = Math.PI / 2 - 0.01;
    this.track = new Vector3(); this.now = new Vector3(); this.half = new Quaternion();
    this.trip = null; this.anim = null;
    c.addEventListener('start', () => { this.trip = null; this.anim = null; });
  }
  /** aim(name, out): where preset `name` looks right now, world space */
  use(cams, aim) { this.cams = cams; this.aim = aim; this.trip = null; this.anim = null; }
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
  place(from, off = [0, 0, 0]) { this.controls.target.set(...off).add(this.track); this.camera.position.set(...from).add(this.track); this.controls.update(); }
  follow() {
    const d = this.aim(this.name, this.now).sub(this.track);
    this.camera.position.add(d); this.controls.target.add(d); this.track.add(d);
    if (this.anim) { this.anim.toPos.add(d); this.anim.toTarget.add(d); this.anim.fromPos.add(d); this.anim.fromTarget.add(d); }
  }
}
