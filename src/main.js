import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { loadAssets } from './assets.js';
import { Leg } from './walker.js';
import { makeFloor } from './floor.js';
import { STRIDE } from './gait.js';

const $ = (s) => document.querySelector(s), q = new URLSearchParams(location.search);
const S = { foot: q.get('foot') || 'thick', shoe: q.get('shoe') || 'maryjane', cam: q.get('cam') || 'side', phase: +(q.get('phase') || 0), speed: 0.55, playing: !q.has('phase'), slip: 1, slack: 0, open: false, xray: false };
if (q.has('shot')) document.body.classList.add('shot');

const renderer = new THREE.WebGLRenderer({ canvas: $('#view'), antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
const scene = new THREE.Scene(), BG = new THREE.Color().setRGB(0.020, 0.023, 0.030); scene.background = BG; scene.fog = new THREE.Fog(BG, 1.6, 3.6);
const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 12), controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.minDistance = 0.18; controls.maxDistance = 2.2; controls.maxPolarAngle = Math.PI / 2 - 0.01;

const key = new THREE.DirectionalLight(0xfff1e2, 2.5); key.position.set(1.1, 1.9, 0.9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.blurSamples = 14; key.shadow.bias = -0.0002; key.shadow.normalBias = 0.0012; Object.assign(key.shadow.camera, { left: -0.55, right: 0.55, top: 0.8, bottom: -0.45, near: 0.5, far: 4 });
const rim = new THREE.DirectionalLight(0xbcd2ff, 1.5); rim.position.set(-1.2, 1.0, -1.4); scene.add(key, rim);

const floor = makeFloor(); scene.add(floor.mesh);
const composer = new EffectComposer(renderer); const ao = new N8AOPass(scene, camera, 4, 4); Object.assign(ao.configuration, { aoRadius: 0.035, distanceFalloff: 0.6, intensity: 2.6, halfRes: true, depthAwareUpsampling: true, gammaCorrection: false, transparencyAware: false }); ao.setQualityMode('Medium');
composer.addPass(ao); composer.addPass(new OutputPass()); composer.addPass(new SMAAPass());

const [head, hdr] = await Promise.all([loadAssets(), new HDRLoader().loadAsync('/assets/studio_small_09_1k.hdr')]);
hdr.mapping = THREE.EquirectangularReflectionMapping; scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(hdr).texture; scene.environmentIntensity = 0.62; scene.environmentRotation.y = 2.2;
const legs = [new Leg(head, 1), new Leg(head, -1)]; for (const l of legs) scene.add(l.group);

const CAMS = {   // [offset, target], tracked cameras ride on the near shoe
  side: [[1.18, 0.24, 0.30], [0, 0.125, 0.0]], heel: [[0.42, 0.14, -0.30], [0.012, 0.075, 0.045]],
  buckle: [[0.40, 0.20, 0.17], [0.012, 0.085, 0.085]], top: [[0.17, 0.42, 0.40], [0, 0.07, 0.11]],
};
const track = new THREE.Vector3(), now = new THREE.Vector3();
const tracked = () => { const l = legs[0]; now.set(0.056, S.shoe === 'none' ? 0 : l.rootM.elements[13] * 0.7, l.zc); return S.cam === 'side' ? now.set(0, 0, 0) : now; };
function setCam(n) { S.cam = n; const [o, t] = CAMS[n]; track.copy(tracked()); controls.target.set(...t).add(track); camera.position.set(...o).add(new THREE.Vector3(...t)).add(track); controls.update(); sync(); }

function rebuild() { for (const l of legs) { l.build(S.foot, S.shoe); if (l.strap) l.strap.closed = !S.open; } applyXray(); sync(); }
function applyXray() { for (const l of legs) for (const k of ['upper', 'trim', 'saddle', 'lining']) { const m = l.last && l.shoeMeshes[k]; if (m) { m.material.transparent = S.xray; m.material.opacity = S.xray ? 0.22 : 1; m.material.depthWrite = !S.xray; m.renderOrder = S.xray ? 5 : 0; m.material.needsUpdate = true; } } }
function sync() {
  for (const g of document.querySelectorAll('[data-group]')) for (const b of g.children) b.classList.toggle('on', S[g.dataset.group] === b.dataset.v);
  $('#play').textContent = S.playing ? '暂停' : '播放'; $('#unbuckle').textContent = S.open ? '扣上搭扣' : '解开搭扣'; $('#unbuckle').disabled = S.shoe !== 'maryjane'; $('#slack').disabled = S.shoe !== 'maryjane'; $('#xray').classList.toggle('on', S.xray); $('#xray').disabled = $('#slip').disabled = S.shoe === 'none';
}
for (const g of document.querySelectorAll('[data-group]')) g.onclick = (e) => { const v = e.target.dataset.v; if (!v) return; if (g.dataset.group === 'cam') setCam(v); else { S[g.dataset.group] = v; rebuild(); } };
for (const k of ['speed', 'slip', 'slack']) $('#' + k).oninput = (e) => { S[k] = +e.target.value; };
$('#phase').oninput = (e) => { S.phase = +e.target.value; S.playing = false; sync(); };
$('#play').onclick = () => { S.playing = !S.playing; sync(); };
$('#unbuckle').onclick = () => { S.open = !S.open; for (const l of legs) if (l.strap) { l.strap.closed = !S.open; if (!S.open) l.strap.reset(); } sync(); };
$('#xray').onclick = () => { S.xray = !S.xray; applyXray(); sync(); };

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

let belt = 0; const stat = { cpu: 0, ms: 16, sim: 0 };
function sim(dt) {
  const t0 = performance.now(); legs[0].update(((S.phase % 1) + 1) % 1, dt, S.slip, S.slack); legs[1].update((((S.phase + 0.5) % 1) + 1) % 1, dt, S.slip, S.slack); stat.sim += (performance.now() - t0 - stat.sim) * 0.1;
  belt = S.phase * STRIDE; floor.belt = belt;
  const d = now.copy(tracked()).sub(track); camera.position.add(d); controls.target.add(d); track.add(d);
}
function draw() { controls.update(); composer.render(); }
rebuild(); legs.forEach((l, i) => l.pose((S.phase + i * 0.5) % 1, 1)); setCam(S.cam);

let last = performance.now(), hud = 0;
function frame(t) {
  requestAnimationFrame(frame); if (S.manual) return; const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000)); stat.ms += ((t - last) - stat.ms) * 0.05; last = t;
  if (S.playing) S.phase += dt * S.speed / 1.0;
  const c0 = performance.now(); sim(dt); draw(); stat.cpu += (performance.now() - c0 - stat.cpu) * 0.05;
  if (S.playing) $('#phase').value = S.phase % 1;
  if ((hud += dt) > 0.12) { hud = 0; const l = legs[0], s = l.strap; $('#gap').textContent = l.last ? (l.heelGap() * 1000).toFixed(1) + ' mm' : '–'; $('#tension').textContent = s ? Math.round(s.tension * 100) + ' %' : '–'; $('#buckle').textContent = s ? (s.bucklePoint(new THREE.Vector3()).distanceTo(s.rest) * 1000).toFixed(1) + ' mm' : '–'; $('#press').textContent = l.last ? ((l.sock || l.skin).maxPen * 1000).toFixed(1) + ' mm' : '–'; $('#fps').textContent = `${(1000 / stat.ms).toFixed(0)} fps / ${stat.cpu.toFixed(1)} ms`; }
}
requestAnimationFrame(frame);

/** scripted capture: deterministic stepping, used by tools/shots.mjs */
window.shoefit = { S, stat, legs, scene, camera, controls, renderer, setCam, rebuild,
  goto(o) { S.manual = true; const re = ('foot' in o && o.foot !== S.foot) || ('shoe' in o && o.shoe !== S.shoe); const target = o.phase ?? S.phase; Object.assign(S, o); S.playing = false; if (re) rebuild(); const n = o.warm ?? 40; for (let i = n; i >= 0; i--) { S.phase = target - i * 0.008; sim(1 / 60); } if (o.cam) setCam(o.cam); draw(); return this.read(); },
  step(dp, dt) { S.phase += dp; sim(dt); draw(); },
  read() { const l = legs[0], s = l.strap; return { gap: +(l.heelGap() * 1000).toFixed(2), tension: s ? +s.tension.toFixed(2) : null, strain: s?.strain, buckle: s ? +(s.bucklePoint(new THREE.Vector3()).distanceTo(s.rest) * 1000).toFixed(2) : null, press: +((l.sock || l.skin).maxPen * 1000).toFixed(2), lobes: l.lobes?.map((q) => +(q.a * 1000).toFixed(2)), sim: +stat.sim.toFixed(2) }; } };
document.body.dataset.ready = '1';
