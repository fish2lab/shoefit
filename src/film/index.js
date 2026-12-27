import { CanvasTexture, SRGBColorSpace, Vector3 } from 'three';
import { loadAssets } from '../core/assets.js';
import { Stage } from '../core/stage.js';
import { loadTextures, HEAT } from '../materials/index.js';
import { CYCLE, FPS, alive } from './board.js';
import { place } from './motion.js';
import { FilmCamera } from './camera.js';
import { WORLDS, polish, buckleAt, toesAt } from './worlds.js';
import { Type } from './type.js';

const reel = new URLSearchParams(location.search).get('reel'), { SHOTS } = await (reel === 'closeup' ? import('./closeup.js') : reel === 'study' ? import('./study.js') : reel === 'lab' ? import('./lab.js') : import('./shots.js'));      // which storyboard
const stage = new Stage(document.querySelector('#view'), true); const [head] = await Promise.all([loadAssets(), stage.load(), loadTextures()]);
stage.resize(); const cam = new FilmCamera(stage), { key, rim, fill } = stage.lights, [W, H] = cam.size, type = new Type(document.querySelector('#type'), W, H);
key.shadow.mapSize.set(4096, 4096); const box = { left: -0.62, right: 0.62, top: 0.8, bottom: -0.45 };
/** the lamps. env/turn: strength and rotation (rad) of the soft boxes, key/rim/fill: lamps, glow: soft box seen in the floor, fade: lamp switch over everything */
const LIGHT = { wall: 1, env: 0.62, turn: 0, key: 1.5, rim: 1.9, fill: 2.2, glow: 1, exposure: 1.12, fade: 1, vignette: 0.5, bloom: 0.16 };
// a pool of light on the backdrop behind the shoe instead of one flat tone
{ const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1024; c.height = 384; g.fillStyle = '#5a5a5a'; g.fillRect(0, 0, 1024, 384); g.translate(512, 366); g.scale(1, 0.62); const r = g.createRadialGradient(0, 0, 0, 0, 0, 170); for (let i = 0; i <= 8; i++) { const u = i / 8; r.addColorStop(u, `rgba(255,255,255,${(1 - u * u * (3 - 2 * u)).toFixed(3)})`); } g.fillStyle = r; g.fillRect(-512, -640, 1024, 700); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; stage.wall.material.map = t; }
const wall = stage.wall.material.color.clone().multiplyScalar(2.3);
const BG_DEFAULT = stage.scene.background.clone();
const v = new Vector3(), q = new Vector3();

export class Film {
  constructor() { this.shots = SHOTS; this.size = [W, H]; this.parts = { stage, cam, type }; }
  /** build a shot's world and walk it up to the cut in */
  open(id) {
    this.world?.dispose(); stage.scene.background.copy(BG_DEFAULT);
    const s = this.shot = SHOTS.find((x) => x.id === id), [name, o] = s.world, w = this.world = WORLDS[name]({ stage, head }, { ...o, phase: s.phase - s.warm / CYCLE }); polish(stage.floor, W, H); if (w.act?.mirror) w.act.mirror.plane.target.setSize(W, H);
    Object.assign(key.shadow.camera, name === 'march' ? { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6 } : box); key.shadow.camera.updateProjectionMatrix();
    const n = Math.round(s.warm * 60); for (let i = 0; i < n; i++) w.go(1 / 60 / CYCLE, 1 / 60);
    if (s.init) s.init(w, (sec) => { const k = Math.max(1, Math.round(sec * 60)); for (let i = 0; i < k; i++) w.go(0, 1 / 60); });
    this.belt0 = this.belt; this.t = 0; this.f = 0; this.evtIdx = 0; this.sampling = null; this.see(0); return s.frames;
  }
  /** metres of floor that have gone by: none where people stand or sit */
  get belt() { const { world: w } = this; return w.act?.belt ?? w.S.phase * 0.94; }
  advance(t) {
    const { world: w, shot: s } = this, dt = t - this.t; if (dt <= 0) return; const r = s.rate(this.t + dt / 2); this.t = t;
    if (s.events) while (this.evtIdx < s.events.length && this.t >= s.events[this.evtIdx][0]) { s.events[this.evtIdx][1](w, this.t); this.evtIdx++; }
    if (s.onStep) s.onStep(this.t, dt, w);
    if (s.toes) w.S.toes = s.toes(t); if (r > 1e-4) w.go(dt * r / CYCLE, dt * r);
  }
  see(t) {
    const { world: w, shot: s } = this; if (s.spread) w.open((k) => s.spread(k, t), s.lift(t)); w.shoe = w.near ? w.near.group.position.z : 0; w.belt = this.belt - this.belt0; w.buckle = w.near ? buckleAt(w.near, v).toArray() : [0, 0, 0]; w.toes = w.near ? toesAt(w.near, v).toArray() : [0, 0, 0];
    const c = s.cam(t, s.T, w), view = place2(c), d = Math.hypot(...view.p.map((x, i) => x - view.at[i])), b = alive(s.id, s.start * 0.7 + t, d); view.p = view.p.map((x, i) => x + b[i]); view.at = view.at.map((x, i) => x + b[(i + 1) % 3] * 0.6); this.backdrop(view); return view;
  }
  /** seamless paper: always square to the lens and 2 m behind the shoe, so no orbit ever finds its edge */
  backdrop({ p, at }) { const dx = at[0] - p[0], dz = at[2] - p[2], l = Math.hypot(dx, dz) || 1, o = stage.wall; o.position.set(at[0] + dx / l * 2, 3, at[2] + dz / l * 2); o.rotation.y = Math.atan2(-dx, -dz); }
  light(t) {
    const s = this.shot, L = this.L = { ...LIGHT, ...s.light(t, s.T) }; stage.scene.environmentIntensity = L.env; stage.scene.environmentRotation.set(0, L.turn, 0); key.intensity = L.key; rim.intensity = L.rim; fill.intensity = L.fill; if (stage.floor?.glow) stage.floor.glow.value = L.glow; stage.wall.material.color.copy(wall).multiplyScalar(L.wall);
    if (L.bg) stage.scene.background.setRGB(...L.bg); else stage.scene.background.copy(BG_DEFAULT);
  }
  /** An omitted sampling argument can only be inferred at the next exposure.
   * If that differs, rebuild from the cut, including all stochastic state. */
  skip(f, n = this.sampling?.n ?? 16, shutter = this.sampling?.shutter ?? 0.5) {
    if (!Number.isInteger(f) || f < this.f || f > this.shot.frames) throw Error('invalid skip target');
    if (!Number.isInteger(n) || n < 1 || !(shutter >= 0 && shutter <= 1)) throw Error('invalid exposure');
    if (this.sampling && (n !== this.sampling.n || shutter !== this.sampling.shutter)) this.open(this.shot.id);
    this.sampling = { n, shutter };
    while (this.f < f) this.runFrame(n, shutter, false);
  }
  frame(n = this.sampling?.n ?? 16, shutter = this.sampling?.shutter ?? 0.5) {
    this.skip(this.f, n, shutter);
    if (this.f >= this.shot.frames) throw Error('end of shot');
    this.runFrame(n, shutter, true);
  }
  /** Both paths visit every exposure and the same six closed-shutter substeps. */
  runFrame(n, shutter, expose) {
    const { world: w, shot: s, f } = this, t0 = f / FPS;
    if (expose) cam.begin(!!w.layers);
    let line, view;
    for (let i = 0; i < n; i++) {
      const t = t0 + (i + 0.5) / n * shutter / FPS; this.advance(t);
      if (!expose) continue;
      this.light(t); view = this.see(t); view.turn = f * 2.4; cam.aim(view, i, n); w.act?.draw?.();
      if (w.layers) { const z = s.wipe(t, s.T) + w.shoe; line = this.line(z); for (const k of [0, 1]) if (k ? line[3] : line[4]) { w.layers[k](); cam.expose(1 / n, k); } } else cam.expose(1 / n);
    }
    const from = this.t, end = (f + 1) / FPS;
    for (let i = 1; i < 6; i++) this.advance(from + (end - from) * i / 6);
    this.advance(end); this.f++;
    if (!expose) return;
    cam.develop({ ...this.L, line, glow: line && line[3] && line[4] ? 1 : 0, seed: (s.start * 21 + f) % 97 * 0.01 }); type.draw(stage.renderer.domElement, s, t0, HEAT);
  }
  /** screen line where the plane z = const crosses the shoe: [a, b, c, layer 1 is in the picture, layer 0 is], positive on the side already scanned */
  line(z) {
    const c = stage.camera, a = v.set(0.05, 0, z).project(c), b = q.set(0.05, 0.25, z).project(c), k = W / H, ax = (a.x + 1) / 2 * k, ay = (a.y + 1) / 2, bx = (b.x + 1) / 2 * k, by = (b.y + 1) / 2; let nx = by - ay, ny = ax - bx; const l = Math.hypot(nx, ny); nx /= l; ny /= l;
    const front = new Vector3(0.05, 0.1, z + 0.1).project(c), s = Math.sign(((front.x + 1) / 2 * k - ax) * nx + ((front.y + 1) / 2 - ay) * ny) || 1, m = [nx * s, ny * s, -(ax * nx + ay * ny) * s], d = [[0, 0], [k, 0], [0, 1], [k, 1]].map(([x, y]) => x * m[0] + y * m[1] + m[2]);
    return Math.abs(z) > 5 ? [0, 0, 1, true, false] : [...m, Math.max(...d) > -0.01, Math.min(...d) < 0.01];
  }
  async grab(quality = 0.96) { const b = await new Promise((r) => type.canvas.toBlob(r, 'image/jpeg', quality)); return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); }
}
const place2 = (c) => (c.p ? { fov: 17.4, roll: 0, ap: 8, ...c } : place(c));
window.film = new Film(); document.body.dataset.ready = '1';
if (new URLSearchParams(location.search).has('play')) { let i = 0; const next = () => { if (film.f >= film.shot.frames) film.open(SHOTS[++i % SHOTS.length].id); film.frame(3); requestAnimationFrame(next); }; film.open(SHOTS[0].id); next(); }
