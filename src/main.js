import * as THREE from 'three';
import { loadAssets } from './core/assets.js';
import { Stage } from './core/stage.js';
import { Rig } from './core/rig.js';
import { Sound } from './core/sound.js';
import { loadTextures, STOCKING_TINTS } from './materials/index.js';
import { SCENES } from './scenes/index.js';
import { SOCKS } from './sock/index.js';
import { SHOES } from './shoe/index.js';
import { GelSystem } from './fx/gel.js';
import { Strings } from './fx/strings.js';
import { Steam } from './fx/steam.js';
import { TakenOffShoes } from './shoe/takenoff.js';
import { ShoeMess, COMMAND_SHOES } from './fx/wearmess.js';
import { FoleyAudio } from './interact/audio.js';
import { TactileLab } from './interact/tools.js';
import { makePanel } from './ui/panel.js';

const q = new URLSearchParams(location.search), get = (k, d) => q.get(k) || d;
/** everything the controls and the capture scripts can set */
const S = {
  scene: get('scene', q.has('shot') ? 'walk' : 'foam'), look: get('look', get('light', 'studio')),
  foot: get('foot', 'thin'), shoe: get('shoe', 'maryjane'), pair: get('pair', 'one'),
  cam: get('cam', ''), phase: +get('phase', 0.96), move: get('move', 'stand'), wade: get('wade', 'walk'),
  speed: 1, observe: false, playing: !q.has('phase'), fit: get('fit', 'force'), mu: 0.30, slip: 1, slack: 0,
  open: false, blur: true, heat: 'gap', focus: 0, toes: get('toes', 'rest'), toe: [0, 0, 0, 0, 0], fan: 0, runs: 0,
  // tactile lab state
  tool: get('tool', 'orbit'), medium: get('medium', 'ink'), gel: get('gel', 'cream'),
  substrate: get('substrate', 'foam'),
  tint: get('tint', 'white'), denier: +(get('denier', '0.50')), fog: +(get('fog', '0.42')), sound: false, steam: q.has('steam'),
};
if (q.has('shot')) document.body.classList.add('shot');
else if (SCENES.find((s) => s.id === S.scene)?.offline) S.scene = 'foam';

const stage = new Stage(document.querySelector('#view'), q.has('shot')), rig = new Rig(stage.camera, stage.renderer.domElement), sound = new Sound(), stat = { cpu: 0, sim: 0 };
const gel = new GelSystem(), strings = new Strings(), steam = new Steam(), audio = new FoleyAudio();
steam.enabled = S.steam;
stage.scene.add(gel.group || gel.mesh, strings.mesh, steam.mesh);

const [head] = await Promise.all([loadAssets(), stage.load(), loadTextures()]);
const takenOff = new TakenOffShoes(head);
stage.scene.add(takenOff.group);
const shoeMess = new ShoeMess();
let lastWornShoe = S.shoe !== 'none' ? S.shoe : 'maryjane';
let lastFootScene = 'foam';
let def, act;                                        // scene definition and its running instance
const tools = new TactileLab({ stage, rig, S, set: (o) => set(o), getAct: () => act, gel, strings, takenOff, audio });

function syncTakenOff() {
  if (S.scene === 'shoe') {
    const id = (S.shoe && S.shoe !== 'none' && S.shoe !== 'rainbag') ? S.shoe : 'maryjane';
    if (COMMAND_SHOES.has(id)) shoeMess.preferredShoe = id;
    takenOff.setShoe(id);
    takenOff.setOpen(!!S.open);
    takenOff.place('shoe', true);
    return;
  }
  if (S.shoe !== 'none') {
    lastWornShoe = S.shoe;
    if (COMMAND_SHOES.has(S.shoe)) shoeMess.preferredShoe = S.shoe;
  }
  if (S.shoe === 'none') {
    takenOff.setShoe(lastWornShoe === 'rainbag' ? 'maryjane' : lastWornShoe);
    takenOff.setOpen(!!S.open);
  }
  takenOff.place(S.scene, S.shoe === 'none', act?.belt || 0);
}

/** Command `命令穿上`: put on the soiled (or clean) Mary Jane / Crystal Mary Jane without losing its liquid, triggering coating, strings & rim overflow! */
function commandWear(shoeOverride = null) {
  const targetShoe = COMMAND_SHOES.has(shoeOverride)
    ? shoeOverride
    : (S.scene === 'shoe' && COMMAND_SHOES.has(S.shoe))
      ? S.shoe
      : COMMAND_SHOES.has(takenOff.shoeId) ? takenOff.shoeId : shoeMess.preferredShoe;
  if (!COMMAND_SHOES.has(targetShoe)) return false;
  shoeMess.preferredShoe = targetShoe;
  lastWornShoe = targetShoe;

  // Capture exact per-shoe liquid state from the resting TakenOffShoes BEFORE rebuilding!
  if (takenOff.group.visible) shoeMess.captureFromTakenOff(takenOff);

  // If invoked from standalone `实体鞋` (`shoe`), transition directly into the last foot-bearing scene (`foam` / `tile` / `seat` / `ink`) wearing the dirty shoes!
  if (S.scene === 'shoe') {
    const dest = ['foam', 'tile', 'seat', 'ink'].includes(lastFootScene) ? lastFootScene : 'foam';
    const savedLoad = shoeMess.shoeLoad.map((s) => ({ ...s, color: s.color.slice(), deposits: s.deposits.map((d) => ({ ...d })) }));
    enter(dest, { shoe: targetShoe });
    shoeMess.shoeLoad = savedLoad;
    sim(1 / 60);
    shoeMess.onWear(act.legs, { shoeId: targetShoe, gel, strings, act, audio });
    if (S.cam === 'shoes') setCam(def.cam, !S.manual);
    dirty = true;
    stage.still.wake();
    panel.sync();
    return true;
  }

  if (S.shoe === targetShoe) return false;
  S.shoe = targetShoe;
  dirty = true;
  fogState.build = 0.35;
  gel.clear(); strings.clear(); takenOff.clearLiquid();
  act.build();
  syncTakenOff();
  applyLegLook();
  sim(1 / 60); // settle exact world poses before spawning rim overflow & shoe-to-foot strings!
  shoeMess.onWear(act.legs, { shoeId: targetShoe, gel, strings, act, audio });
  if (S.cam === 'shoes') setCam(def.cam, !S.manual);
  act.changed?.();
  stage.still.wake();
  panel.sync();
  return true;
}

/** Command `命令脱下`: take off Mary Jane / Crystal Mary Jane, keeping leftover shoe liquid, pulling off viscous strings & keeping soiled feet to stain ground/foam! */
function commandRemove() {
  if (!def?.panel?.includes('shoe-off') || !COMMAND_SHOES.has(S.shoe)) return false;
  const wornId = S.shoe;
  shoeMess.preferredShoe = wornId;
  lastWornShoe = wornId;

  S.shoe = 'none';
  dirty = true;
  fogState.build = 0.35;
  // Clear worn-shoe-bound strings/rivulets (their meshes are disposed by act.build()), while preserving floor puddles & foam stains!
  gel.clearAttached();
  strings.clear();
  act.build();
  syncTakenOff();
  applyLegLook();
  sim(1 / 60);
  shoeMess.onRemove(act.legs, { gel, strings, takenOff, act, audio });
  act.changed?.();
  stage.still.wake();
  panel.sync();
  return true;
}

function commandToggleWear() {
  if (S.scene === 'shoe' || S.shoe === 'none') return commandWear();
  return commandRemove();
}

function clearAllMess() {
  shoeMess.clear(act?.legs, act);
}

const fogState = { build: 0.45, time: 0 };

function applyLegLook() {
  const t = STOCKING_TINTS[S.tint] || STOCKING_TINTS.white;
  for (const l of act?.legs || []) {
    if (!l?.U) continue;
    l.U.uStockCol.value.setRGB(...t.color);
    l.U.uStockNap.value.setRGB(...t.nap);
    l.U.uStockDenier.value = S.denier;
    l.U.uShoeFog.value = S.fog;
    l.U.uFogBuild.value = fogState.build;
    l.U.uFogTime.value = fogState.time;
  }
}

const light = () => {
  if (def.id === 'windshield') {
    stage.look.set('studio', 0);
    stage.look.name = 'windshield';
    stage.scene.background.setRGB(0.003, 0.004, 0.009);
    stage.scene.environmentIntensity = 0.16;
    stage.lights.key.intensity = 0.24;
    stage.lights.fill.intensity = 0.14;
    stage.lights.rim.intensity = 0.35;
    return;
  }
  stage.look.set(def.flat ? 'studio' : S.look, def.clear ? 0 : 1);
};

let dirty = true;
function enter(id, o) {
  const next = SCENES.find((s) => s.id === id);
  if (!next) throw Error('unknown scene ' + id);
  const cam = o.cam ?? (id === def?.id ? S.cam : next.cam);
  const state = { ...S, speed: 1, observe: false, ...next.state, ...o, scene: id };
  if (!Object.hasOwn(SOCKS, state.foot) || !Object.hasOwn(SHOES, state.shoe)) throw Error('unknown shoe or sock');
  if (next.shod && state.shoe === 'none') throw Error(id + ' requires shoes');
  gel.clear(); strings.clear(); steam.clear(); takenOff.clearLiquid(); shoeMess.clear();
  act?.dispose(); def = next; Object.assign(S, state); steam.enabled = !!S.steam; dirty = true;
  if (['foam', 'tile', 'seat', 'ink'].includes(id)) lastFootScene = id;
  sound.listener.reset();
  act = def.create({ stage, head, S, set, gel, strings, steam, takenOff, audio }); act.build();
  if (S.tool !== 'orbit') tools.ensureWhole();
  syncTakenOff(); applyLegLook(); light();
  rig.controls.maxPolarAngle = def.under ?? Math.PI / 2 - 0.01;
  rig.controls.minPolarAngle = def.over ?? 0;
  rig.controls.minDistance = def.id === 'shoe' ? 0.14 : 0.16;
  rig.use(def.cams, (n, out) => act.aim(n, out), def);
  setCam(def.cams[cam] ? cam : def.cam, false);
  panel.sync();
}
function setCam(n, glide) { n = def.cams[n] ? n : def.cam; S.cam = n; if (glide) rig.glide(n); else rig.set(n); act.framed?.(n); panel.sync(); }
/** change state the way the panel does: rebuilds only what the change needs */
function set(o) {
  const was = { ...S }, id = o.scene ?? S.scene;
  if (id !== S.scene || ['move', 'wade'].some((k) => k in o && o[k] !== S[k])) return enter(id, o);
  if (!Object.hasOwn(SOCKS, o.foot ?? S.foot) || !Object.hasOwn(SHOES, o.shoe ?? S.shoe)) throw Error('unknown shoe or sock');
  if ('tint' in o && !('denier' in o) && STOCKING_TINTS[o.tint]) o = { ...o, denier: STOCKING_TINTS[o.tint].denier };
  Object.assign(S, o); stage.still.wake();
  dirty ||= Object.keys(o).some((k) => !['playing', 'observe', 'blur', 'cam', 'focus', 'look', 'tool', 'gel', 'sound'].includes(k) && was[k] !== S[k]);
  if (['foot', 'shoe', 'pair'].some((k) => S[k] !== was[k])) { gel.clear(); strings.clear(); if (S.shoe !== was.shoe) { takenOff.clearLiquid(); shoeMess.clear(); } fogState.build = 0.35; act.build(); syncTakenOff(); }
  else if (S.open !== was.open) { act.clasp?.(); takenOff.setOpen(!!S.open); }
  if (S.medium !== was.medium) act.setMedium?.(S.medium);
  if (S.substrate !== was.substrate) act.setSubstrate?.(S.substrate);
  if (S.look !== was.look) light();
  if (S.sound !== was.sound) { sound.setEnabled(S.sound); audio.setEnabled(S.sound); }
  if (S.steam !== was.steam) { steam.enabled = S.steam; if (!S.steam) steam.clear(); }
  if (S.tool !== was.tool && S.tool !== 'orbit') tools.ensureWhole();
  if (S.phase !== was.phase) act.seek?.();
  applyLegLook();
  if (S.cam !== was.cam || S.focus !== was.focus) setCam(S.cam, !S.manual);
  act.changed?.(); panel.sync();
}
const panel = makePanel({ S, set, scene: () => def, act: () => act, stat, stage, tools, takenOff, shoeMess, commandToggleWear, clearAllMess });
enter(S.scene, Object.fromEntries(Object.entries(S).filter(([k]) => q.has(k)))); let tall = innerHeight > innerWidth;
addEventListener('resize', () => { stage.resize(); const now = innerHeight > innerWidth; if (now !== tall && !S.manual) setCam(S.cam, false); tall = now; });      // a phone was turned
// a phone settles its toolbars after the resize event
new ResizeObserver(([{ target: v }]) => { if (stage.size !== `${v.clientWidth}x${v.clientHeight}`) stage.resize(); }).observe(stage.renderer.domElement);

function sim(dt) {
  dirty = false; const t0 = performance.now(); act.update(dt); tools.update(dt);
  shoeMess.update(dt, { legs: act?.legs, S, act, gel, strings, takenOff });
  // Accumulate warm inner condensation fog inside enclosed transparent shoes & rainbag (defrosted by hairdryer!)
  const hasEnclosedClear = (act?.legs || []).some((l) => l?.Shoe?.clear || l?.Shoe?.rainbag);
  if (hasEnclosedClear) {
    fogState.time += dt;
    if (tools.dryer?.active) {
      fogState.build = Math.max(0.02, fogState.build - dt * 0.55);
    } else {
      const rate = (S.steam ? 0.14 : 0.055) * (S.playing ? 1.25 : 0.65);
      fogState.build = Math.min(1.0, fogState.build + dt * rate);
    }
    for (const l of act?.legs || []) {
      if (!l?.U) continue;
      l.U.uFogBuild.value = fogState.build;
      l.U.uFogTime.value = fogState.time;
    }
  }
  const autoSteam = (S.scene === 'foam' && S.substrate === 'ice');
  steam.update(dt, act?.legs || [], { auto: autoSteam, intensity: autoSteam ? 0.85 : 1.0, takenOff, belt: act?.belt || 0, sceneId: S.scene });
  stat.sim += (performance.now() - t0 - stat.sim) * 0.1; rig.follow();
  if (!S.manual) sound.update(act, S, dt, !!def.clear);
}
const soft = () => S.blur && !def.flat;
function draw() { rig.update(); act.draw?.(); stage.draw(rig.controls.target, soft()); }

let last = performance.now(), hud = 0;
function frame(t) {
  requestAnimationFrame(frame); if (S.manual) return; const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000)); last = t;
  if (S.playing) act.advance(dt);
  const c0 = performance.now();
  const hasPassiveSteam = (S.playing || S.observe) && (takenOff.group.visible || S.shoe === 'rainbag');
  const busy = S.playing || S.observe || dirty || tools.busy || shoeMess.active || steam.enabled || steam.active || hasPassiveSteam || !!rig.trip || !!rig.anim;
  if (S.playing || S.observe || tools.busy || shoeMess.active || steam.enabled || steam.active || hasPassiveSteam) sim(dt); else if (dirty) sim(1 / 60);
  rig.go(dt);
  if (busy) stage.still.wake(); else rig.update();
  if (busy || !stage.still.next(rig.controls.target, soft())) { stage.adapt(t); draw(); } else stage.last = t;
  stat.cpu += (performance.now() - c0 - stat.cpu) * 0.05;
  if ((hud += dt) > 0.05) { hud = 0; panel.hud(); }
}
requestAnimationFrame(frame);

/** scripted capture: deterministic stepping, used by tools/ */
window.shoefit = { THREE, S, stat, stage, rig, sound, SCENES, set, draw, gel, strings, steam, takenOff, shoeMess, tools, audio, commandWear, commandRemove, commandToggleWear, get act() { return act; }, get legs() { return act.legs; }, renderer: stage.renderer,
  /** jump to a state and settle it: {scene, foot, shoe, pair, open, cam, phase, warm: frames, view} */
  goto({ warm = 50, view, phase = S.phase, ...o }) {
    S.manual = true; S.playing = S.observe = false; set(o); act.seek?.(); for (let i = warm; i >= 0; i--) { S.phase = phase - i / 84; sim(1 / 60); }
    setCam(S.cam, false); if (view) rig.view(view); draw(); return this.read();
  },
  /** the picture a page at rest arrives at */
  settle() { stage.still.settle(rig.controls.target, soft()); },
  step(dp, dt, show = true) { S.phase += dp; sim(dt); if (show) draw(); },
  read() { const l = act.legs[0]; if (!l) return { sim: +stat.sim.toFixed(2), ...act.read?.() }; const s = l.strap, mm = (v, d = 2) => +(v * 1000).toFixed(d); return { gap: mm(l.heelGap()), tension: s ? +s.tension.toFixed(2) : null, buckle: s ? mm(s.travel()) : null, press: mm(l.outer.maxPen), lobes: l.lobes?.map((k) => mm(k.a)), ...l.toes.read(), ...l.sockRead(), ...l.loadRead(l.lastP), sim: +stat.sim.toFixed(2), ...act.read?.() }; } };
sim(0); draw(); stage.still.warm(); document.body.dataset.ready = '1';
