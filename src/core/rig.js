import { Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
/** Orbit camera on a moving target. Presets are {name, from: offset from the target, at: target in the scene's own frame}. */
export class Rig {
  constructor(camera, dom) { this.camera = camera; const c = this.controls = new OrbitControls(camera, dom); c.enableDamping = true; c.minDistance = 0.18; c.maxDistance = 2.2; c.maxPolarAngle = Math.PI / 2 - 0.01; this.track = new Vector3(); this.now = new Vector3(); }
  /** aim(name, out): where preset `name` looks right now, world space */
  use(cams, aim) { this.cams = cams; this.aim = aim; }
  set(name) { this.name = name; this.track.copy(this.aim(name, this.now)); this.place(this.cams[name].from); }
  /** [camera x, y, z, target x, y, z] relative to the tracked point */
  view(v) { this.track.copy(this.aim(this.name, this.now)); this.place(v.slice(0, 3), v.slice(3)); }
  place(from, off = [0, 0, 0]) { this.controls.target.set(...off).add(this.track); this.camera.position.set(...from).add(this.track); this.controls.update(); }
  follow() { const d = this.aim(this.name, this.now).sub(this.track); this.camera.position.add(d); this.controls.target.add(d); this.track.add(d); }
}
