import * as THREE from 'three';
import { loadAssets } from './core/assets.js';
import { Stage } from './core/stage.js';
import { Rig } from './core/rig.js';
import { loadTextures } from './materials/index.js';
import { SCENES } from './scenes/index.js';
import { makePanel } from './ui/panel.js';

const q = new URLSearchParams(location.search), get = (k, d) => q.get(k) || d;
/** everything the controls and the capture scripts can set */
const S = { scene: get('scene', 'walk'), foot: get('foot', 'thin'), shoe: get('shoe', 'maryjane'), pair: get('pair', 'one'), cam: get('cam', ''), phase: +get('phase', 0.96), move: get('move', 'stand'), wade: get('wade', 'walk'), speed: 1, playing: !q.has('phase'), fit: get('fit', 'force'), mu: 0.30, slip: 1, slack: 0, open: false, blur: true, heat: 'gap', focus: 0, toes: get('toes', 'rest'), toe: [0, 0, 0, 0, 0], fan: 0, runs: 0 };
if (q.has('shot')) document.body.classList.add('shot');

const stage = new Stage(document.querySelector('#view'), q.has('shot')), rig = new Rig(stage.camera, stage.renderer.domElement), stat = { cpu: 0, sim: 0 };
const [head] = await Promise.all([loadAssets(), stage.load(), loadTextures()]);
let def, act;                                        // scene definition and its running instance

function enter(id, cam) {
  act?.dispose(); def = SCENES.find((s) => s.id === id) || SCENES[0]; Object.assign(S, { speed: 1 }, def.state, { scene: def.id }); if (def.shod && S.shoe === 'none') S.shoe = 'maryjane';
  act = def.create({ stage, head, S, set }); act.build(); rig.controls.maxPolarAngle = def.under ? 2.3 : Math.PI / 2 - 0.01; rig.use(def.cams, (n, o) => act.aim(n, o)); setCam(def.cams[cam] ? cam : def.cam); panel.sync();
}
function setCam(n) { S.cam = n; rig.set(n); act.framed?.(n); panel.sync(); }
/** change state the way the panel does: rebuilds only what the change needs */
function set(o) {
  const was = { ...S }; Object.assign(S, o);
  if (['scene', 'move', 'wade'].some((k) => S[k] !== was[k])) return enter(S.scene, o.cam || (S.scene === was.scene ? S.cam : ''));
  if (['foot', 'shoe', 'pair'].some((k) => S[k] !== was[k])) act.build(); else if (S.open !== was.open) act.clasp?.();
  if (S.phase !== was.phase) act.seek?.();
  if (S.cam !== was.cam || S.focus !== was.focus) setCam(S.cam); act.changed?.(); panel.sync();
}
const panel = makePanel({ S, set, scene: () => def, act: () => act, stat, stage });
enter(S.scene, S.cam); addEventListener('resize', () => stage.resize());

function sim(dt) { const t0 = performance.now(); act.update(dt); stat.sim += (performance.now() - t0 - stat.sim) * 0.1; rig.follow(); }
function draw() { rig.controls.update(); act.draw?.(); stage.draw(rig.controls.target, S.blur && !def.flat); }

let last = performance.now(), hud = 0;
function frame(t) {
  requestAnimationFrame(frame); if (S.manual) return; const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000)); last = t; stage.adapt(t);
  if (S.playing) act.advance(dt); const c0 = performance.now(); sim(dt); draw(); stat.cpu += (performance.now() - c0 - stat.cpu) * 0.05;
  if ((hud += dt) > 0.05) { hud = 0; panel.hud(); }
}
requestAnimationFrame(frame);

/** scripted capture: deterministic stepping, used by tools/ */
window.shoefit = { THREE, S, stat, stage, rig, SCENES, set, draw, get act() { return act; }, get legs() { return act.legs; }, renderer: stage.renderer,
  /** jump to a state and settle it: {scene, foot, shoe, pair, open, cam, phase, warm: frames, view} */
  goto({ warm = 50, view, phase = S.phase, ...o }) {
    S.manual = true; S.playing = false; set(o); act.seek?.(); for (let i = warm; i >= 0; i--) { S.phase = phase - i / 84; sim(1 / 60); }
    setCam(S.cam); if (view) rig.view(view); draw(); return this.read();
  },
  step(dp, dt, show = true) { S.phase += dp; sim(dt); if (show) draw(); },
  read() { const l = act.legs[0], s = l.strap, mm = (v, d = 2) => +(v * 1000).toFixed(d); return { gap: mm(l.heelGap()), tension: s ? +s.tension.toFixed(2) : null, buckle: s ? mm(s.travel()) : null, press: mm(l.outer.maxPen), lobes: l.lobes?.map((k) => mm(k.a)), ...l.toes.read(), ...l.sockRead(), ...l.loadRead(l.lastP), sim: +stat.sim.toFixed(2), ...act.read?.() }; } };
document.body.dataset.ready = '1';
