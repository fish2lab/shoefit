import { Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/** Orbit camera on a moving target with smooth damped transitions on interactive preset switches & double-click focus.
 *  Presets are {name, from: offset from the target, at: target in the scene's own frame}. */
export class Rig {
  constructor(camera, dom) {
    this.camera = camera;
    const c = this.controls = new OrbitControls(camera, dom);
    c.enableDamping = true; c.minDistance = 0.16; c.maxDistance = 2.4; c.maxPolarAngle = Math.PI / 2 - 0.01;
    this.track = new Vector3(); this.now = new Vector3();
    this.anim = null;
    // Cancel any automated transition the instant the user grabs the viewport
    c.addEventListener('start', () => { this.anim = null; });
  }
  /** aim(name, out): where preset `name` looks right now, world space */
  use(cams, aim) { this.cams = cams; this.aim = aim; this.anim = null; }
  set(name, instant = true) {
    this.name = name;
    this.track.copy(this.aim(name, this.now));
    if (instant || !this.controls.target.lengthSq()) {
      this.anim = null;
      this.place(this.cams[name].from);
      return;
    }
    const toTarget = this.track.clone();
    const toPos = new Vector3(...this.cams[name].from).add(this.track);
    this.anim = { fromPos: this.camera.position.clone(), toPos, fromTarget: this.controls.target.clone(), toTarget, t: 0, dur: 0.42 };
  }
  /** Smoothly glide camera focus onto a clicked 3D world point. */
  focusOn(point, dist = 0.42) {
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(0.4, 0.2, 0.4);
    dir.normalize().multiplyScalar(dist);
    this.anim = {
      fromPos: this.camera.position.clone(), toPos: point.clone().add(dir),
      fromTarget: this.controls.target.clone(), toTarget: point.clone(),
      t: 0, dur: 0.36,
    };
  }
  /** [camera x, y, z, target x, y, z] relative to the tracked point */
  view(v) { this.anim = null; this.track.copy(this.aim(this.name, this.now)); this.place(v.slice(0, 3), v.slice(3)); }
  place(from, off = [0, 0, 0]) { this.controls.target.set(...off).add(this.track); this.camera.position.set(...from).add(this.track); this.controls.update(); }
  stepAnim(dt) {
    if (!this.anim) return false;
    const a = this.anim;
    a.t = Math.min(1, a.t + dt / a.dur);
    const e = 1 - Math.pow(1 - a.t, 3);
    this.camera.position.lerpVectors(a.fromPos, a.toPos, e);
    this.controls.target.lerpVectors(a.fromTarget, a.toTarget, e);
    if (a.t >= 1) this.anim = null;
    return true;
  }
  follow() {
    const d = this.aim(this.name, this.now).sub(this.track);
    this.camera.position.add(d); this.controls.target.add(d); this.track.add(d);
    if (this.anim) { this.anim.toPos.add(d); this.anim.toTarget.add(d); this.anim.fromPos.add(d); this.anim.fromTarget.add(d); }
  }
}
