import * as THREE from 'three';
import { loadAssets } from './core/assets.js';
import { Stage } from './core/stage.js';
import { Rig } from './core/rig.js';
import { Sound } from './core/sound.js';
import { loadTextures } from './materials/index.js';
import { SCENES } from './scenes/index.js';
import { SOCKS } from './sock/index.js';
import { SHOES } from './shoe/index.js';
import { makePanel } from './ui/panel.js';

const q = new URLSearchParams(location.search), get = (k, d) => q.get(k) || d;
/** everything the controls and the capture scripts can set */
const S = { scene: get('scene', 'walk'), look: get('look', 'studio'), foot: get('foot', 'thin'), shoe: get('shoe', 'maryjane'), pair: get('pair', 'one'), cam: get('cam', ''), phase: +get('phase', 0.96), move: get('move', 'stand'), wade: get('wade', 'walk'), speed: 1, observe: false, playing: !q.has('phase'), fit: get('fit', 'force'), mu: 0.30, slip: 1, slack: 0, open: false, blur: true, heat: 'gap', focus: 0, toes: get('toes', 'rest'), toe: [0, 0, 0, 0, 0], fan: 0, runs: 0 };
if (q.has('shot')) document.body.classList.add('shot');

const stage = new Stage(document.querySelector('#view'), q.has('shot')), rig = new Rig(stage.camera, stage.renderer.domElement), sound = new Sound(), stat = { cpu: 0, sim: 0 };
const [head] = await Promise.all([loadAssets(), stage.load(), loadTextures()]);
let def, act;                                        // scene definition and its running instance

let dirty = true;
function enter(id, o) {
  const next = SCENES.find((s) => s.id === id);
  if (!next) throw Error('unknown scene ' + id);
  const cam = o.cam ?? (id === def?.id ? S.cam : next.cam);
  const state = { ...S, speed: 1, observe: false, ...next.state, ...o, scene: id };
  if (!Object.hasOwn(SOCKS, state.foot) || !Object.hasOwn(SHOES, state.shoe)) throw Error('unknown shoe or sock');
  if (next.shod && state.shoe === 'none') throw Error(id + ' requires shoes');
  act?.dispose(); def = next; Object.assign(S, state); dirty = true;
  sound.listener.reset(); act = def.create({ stage, head, S, set }); act.build(); light(); rig.controls.maxPolarAngle = def.under ?? Math.PI / 2 - 0.01; rig.use(def.cams, (n, o) => act.aim(n, o)); setCam(def.cams[cam] ? cam : def.cam); panel.sync();
}
const light = () => stage.look.set(def.flat ? 'studio' : S.look, def.clear ? 0 : 1);
function setCam(n, glide) { S.cam = n; if (glide) rig.glide(n); else rig.set(n); act.framed?.(n); panel.sync(); }
/** change state the way the panel does: rebuilds only what the change needs */
function set(o) {
  const was = { ...S }, id = o.scene ?? S.scene;
  if (id !== S.scene || ['move', 'wade'].some((k) => k in o && o[k] !== S[k])) return enter(id, o);
  if (!Object.hasOwn(SOCKS, o.foot ?? S.foot) || !Object.hasOwn(SHOES, o.shoe ?? S.shoe)) throw Error('unknown shoe or sock');
  Object.assign(S, o); stage.still.wake();
  dirty ||= Object.keys(o).some((k) => !['playing', 'observe', 'blur', 'cam', 'focus', 'look'].includes(k) && was[k] !== S[k]);
  if (['foot', 'shoe', 'pair'].some((k) => S[k] !== was[k])) act.build(); else if (S.open !== was.open) act.clasp?.();
  if (S.look !== was.look) light();
  if (S.phase !== was.phase) act.seek?.();
  if (S.cam !== was.cam || S.focus !== was.focus) setCam(S.cam, !S.manual); act.changed?.(); panel.sync();
}
const panel = makePanel({ S, set, scene: () => def, act: () => act, stat, stage, sound });
enter(S.scene, Object.fromEntries(Object.entries(S).filter(([k]) => q.has(k)))); addEventListener('resize', () => stage.resize());

function sim(dt) { dirty = false; const t0 = performance.now(); act.update(dt); stat.sim += (performance.now() - t0 - stat.sim) * 0.1; rig.follow(); if (!S.manual) sound.update(act, S, dt, !!def.clear); }
const soft = () => S.blur && !def.flat;
function draw() { rig.controls.update(); act.draw?.(); stage.draw(rig.controls.target, soft()); }

let last = performance.now(), hud = 0;
function frame(t) {
  requestAnimationFrame(frame); if (S.manual) return; const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000)); last = t;
  if (S.playing) act.advance(dt);
  const c0 = performance.now();
  const busy = S.playing || S.observe || dirty; if (S.playing || S.observe) sim(dt); else if (dirty) sim(1 / 60);
  rig.go(dt);
  if (busy) stage.still.wake(); else rig.controls.update();
  if (busy || !stage.still.next(rig.controls.target, soft())) { stage.adapt(t); draw(); } else stage.last = t;
  stat.cpu += (performance.now() - c0 - stat.cpu) * 0.05;
  if ((hud += dt) > 0.05) { hud = 0; panel.hud(); }
}
requestAnimationFrame(frame);

/** scripted capture: deterministic stepping, used by tools/ */
window.shoefit = { THREE, S, stat, stage, rig, SCENES, set, draw, get act() { return act; }, get legs() { return act.legs; }, renderer: stage.renderer,
  /** jump to a state and settle it: {scene, foot, shoe, pair, open, cam, phase, warm: frames, view} */
  goto({ warm = 50, view, phase = S.phase, ...o }) {
    S.manual = true; S.playing = S.observe = false; set(o); act.seek?.(); for (let i = warm; i >= 0; i--) { S.phase = phase - i / 84; sim(1 / 60); }
    setCam(S.cam); if (view) rig.view(view); draw(); return this.read();
  },
  /** the picture a page at rest arrives at */
  settle() { stage.still.settle(rig.controls.target, soft()); },
  step(dp, dt, show = true) { S.phase += dp; sim(dt); if (show) draw(); },
  read() { const l = act.legs[0], s = l.strap, mm = (v, d = 2) => +(v * 1000).toFixed(d); return { gap: mm(l.heelGap()), tension: s ? +s.tension.toFixed(2) : null, buckle: s ? mm(s.travel()) : null, press: mm(l.outer.maxPen), lobes: l.lobes?.map((k) => mm(k.a)), ...l.toes.read(), ...l.sockRead(), ...l.loadRead(l.lastP), sim: +stat.sim.toFixed(2), ...act.read?.() }; } };
draw(); stage.still.warm(); document.body.dataset.ready = '1';
