import { Quaternion, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const GLIDE = 0.9;      // s
/** Orbit camera on a moving target. Presets are {name, from: offset from the target, at: target in the scene's own frame}. */
export class Rig {
  constructor(camera, dom) { this.camera = camera; const c = this.controls = new OrbitControls(camera, dom); c.enableDamping = true; c.minDistance = 0.18; c.maxDistance = 2.2; c.maxPolarAngle = Math.PI / 2 - 0.01; this.track = new Vector3(); this.now = new Vector3(); this.half = new Quaternion(); c.addEventListener('start', () => { this.trip = null; }); }
  /** aim(name, out): where preset `name` looks right now, world space */
  use(cams, aim) { this.cams = cams; this.aim = aim; }
  set(name) { this.name = name; this.trip = null; this.track.copy(this.aim(name, this.now)); this.place(this.cams[name].from); }
  /** to preset `name` in one move, around the shoe and not through it; touching the picture ends it */
  glide(name) {
    const { camera, controls } = this, at = controls.target.clone(), eye = camera.position.clone().sub(at); this.set(name);
    const to = camera.position.clone().sub(controls.target), turn = new Quaternion().setFromUnitVectors(eye.clone().normalize(), to.clone().normalize()); this.trip = { u: 0, at: at.sub(this.track), end: controls.target.clone().sub(this.track), eye, turn, far: [eye.length(), to.length()] }; this.go(0);
  }
  /** once a frame, after follow() */
  go(dt) {
    const g = this.trip; if (!g) return; g.u = Math.min(1, g.u + dt / GLIDE); const k = g.u * g.u * g.u * (g.u * (6 * g.u - 15) + 10), { camera, controls } = this;
    controls.target.lerpVectors(g.at, g.end, k).add(this.track); camera.position.copy(g.eye).applyQuaternion(this.half.identity().slerp(g.turn, k)).setLength(g.far[0] * (g.far[1] / g.far[0]) ** k).add(controls.target); if (g.u === 1) this.trip = null;
  }
  /** [camera x, y, z, target x, y, z] relative to the tracked point */
  view(v) { this.track.copy(this.aim(this.name, this.now)); this.place(v.slice(0, 3), v.slice(3)); }
  place(from, off = [0, 0, 0]) { this.controls.target.set(...off).add(this.track); this.camera.position.set(...from).add(this.track); this.controls.update(); }
  follow() { const d = this.aim(this.name, this.now).sub(this.track); this.camera.position.add(d); this.controls.target.add(d); this.track.add(d); }
}
