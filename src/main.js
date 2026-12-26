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
const S = { foot: q.get('foot') || 'thin', shoe: q.get('shoe') || 'maryjane', cam: q.get('cam') || 'hero', phase: +(q.get('phase') || 0.96), speed: 0.83, playing: !q.has('phase'), slip: 1, slack: 0, open: false };
if (q.has('shot')) document.body.classList.add('shot');

const renderer = new THREE.WebGLRenderer({ canvas: $('#view'), antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.86; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), BG = new THREE.Color().setRGB(0.017, 0.020, 0.032); scene.background = BG; scene.fog = new THREE.Fog(BG, 0.76, 2.25);
const camera = new THREE.PerspectiveCamera(23, 1, 0.05, 12), controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.minDistance = 0.18; controls.maxDistance = 1.7; controls.maxPolarAngle = Math.PI / 2 - 0.01;

const key = new THREE.DirectionalLight(0xffebdd, 2.0); key.position.set(1.12, 2.2, 0.46); key.castShadow = true; key.shadow.mapSize.set(4096, 4096); key.shadow.radius = 13; key.shadow.bias = -0.0003; key.shadow.normalBias = 0.0009; Object.assign(key.shadow.camera, { left: -0.55, right: 0.55, top: 0.8, bottom: -0.45, near: 0.5, far: 4 });
const rim = new THREE.DirectionalLight(0xc9d7ff, 2.1); rim.position.set(-1.2, 1.0, -1.4); scene.add(key, rim);

const floor = makeFloor(); scene.add(floor.mesh);
const composer = new EffectComposer(renderer); const ao = new N8AOPass(scene, camera, 4, 4); Object.assign(ao.configuration, { aoRadius: 0.035, distanceFalloff: 0.6, intensity: 2.6, halfRes: true, depthAwareUpsampling: true, gammaCorrection: false, transparencyAware: false }); ao.setQualityMode('Medium');
composer.addPass(ao); composer.addPass(new OutputPass()); composer.addPass(new SMAAPass());

const [head, hdr] = await Promise.all([loadAssets(), new HDRLoader().loadAsync('/assets/studio_small_09_1k.hdr')]);
hdr.mapping = THREE.EquirectangularReflectionMapping; scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(hdr).texture; scene.environmentIntensity = 0.78; scene.environmentRotation.y = 3.7;
const legs = [new Leg(head, 1), new Leg(head, -1)]; for (const l of legs) scene.add(l.group);

// Targets in the rear shoe frame. Follow the actual bend pivot in macro views.
const CAMS = {
  hero: [[.712,.120,.34], [0,.095,.107]],
  heel: [[.264,.009,-.013], [0,.059,.031]],
  buckle: [[.274,.092,.104], [.024,.091,.100]],
  top: [[.34,.17,.20], [.012,.082,.121]],
};
const track = new THREE.Vector3(), now = new THREE.Vector3();
function tracked() {
  const l = legs[0], t = CAMS[S.cam][1];
  now.set(...t);
  if (S.cam === 'hero') {
    now.z += l.zc * .83;
    now.x += .036;
    now.y += .21 * Math.max(0,l.world.elements[13]-.055);
  } else {
    if (S.shoe === 'loafer') now.y -= .019;
    if (S.shoe === 'none') now.y -= .035;
    now.applyMatrix4(l.world).applyQuaternion(l.yaw.quaternion).add(l.group.position);
  }
  return now;
}
function setCam(n) {
  S.cam = n; legs[0].U.uCut.value = n === "heel" ? 1 : 0;
  track.copy(tracked());
  controls.target.copy(track);
  camera.position.set(...CAMS[n][0]).add(track);
  controls.update();
  sync();
}

function rebuild() { for (const l of legs) { l.build(S.foot, S.shoe); if (l.strap) l.strap.closed = !S.open; } sync(); }
function sync() {
  for (const g of document.querySelectorAll('[data-group]')) for (const b of g.children) b.classList.toggle('on', S[g.dataset.group] === b.dataset.v);
  $('#play').textContent = S.playing ? '暂停' : '播放'; $('#unbuckle').textContent = S.open ? '扣上搭扣' : '解开搭扣'; $('#unbuckle').disabled = S.shoe !== 'maryjane'; $('#slack').disabled = S.shoe !== 'maryjane'; $('#slip').disabled = S.shoe === 'none';
}
for (const g of document.querySelectorAll('[data-group]')) g.onclick = (e) => { const v = e.target.dataset.v; if (!v) return; if (g.dataset.group === 'cam') setCam(v); else { S[g.dataset.group] = v; rebuild(); } };
for (const k of ['speed', 'slip', 'slack']) $('#' + k).oninput = (e) => { S[k] = +e.target.value; };
$('#phase').oninput = (e) => { S.phase = +e.target.value; S.playing = false; sync(); };
$('#play').onclick = () => { S.playing = !S.playing; sync(); };
$('#unbuckle').onclick = () => { S.open = !S.open; for (const l of legs) if (l.strap) { l.strap.closed = !S.open; if (!S.open) l.strap.reset(); } sync(); };

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); camera.aspect = w / h; camera.fov = 23 * Math.max(1, 1.48 / camera.aspect); camera.clearViewOffset();
  if (!q.has('shot') && !document.body.classList.contains('immersive')) {
    if (w>960) camera.setViewOffset(w,h,135,0,w,h);
    else camera.setViewOffset(w,h,0,Math.min(.175*h,200),w,h);
  }
  camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

/** section through the near shoe: insole vs. underside of the foot, true scale */
function drawSection(c = $('#section')) {
  const l = legs[0], g = c.getContext('2d'), W = c.width, H = c.height, k = W / 0.265, X = (z) => W - (z + 0.022) * k, Y = (y) => H * 0.90 - y * k; g.clearRect(0, 0, W, H); if (!l.last) return;
  const s = l.section().filter((q) => q[0] > -0.012 && q[0] < 0.205), line = (j, pts = s) => { g.beginPath(); pts.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](X(q[0]), Y(q[j]))); };
  g.beginPath(); s.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](X(q[0]), Y(q[1]))); [...s].reverse().forEach((q) => g.lineTo(X(q[0]), Y(Math.min(q[1], q[2])))); g.fillStyle = '#ffb45488'; g.fill();
  g.lineWidth = W / 110; g.strokeStyle = '#8d94a3'; line(2); g.stroke(); g.strokeStyle = '#f3d9cc'; line(1); g.stroke();
}
let belt = 0; const stat = { cpu: 0, ms: 16, sim: 0 };
function sim(dt) {
  const t0 = performance.now(); legs[0].update(((S.phase % 1) + 1) % 1, dt, S.slip, S.slack); legs[1].update((((S.phase + 0.5) % 1) + 1) % 1, dt, S.slip, S.slack); stat.sim += (performance.now() - t0 - stat.sim) * 0.1;
  legs[0].U.uCut.value = S.cam === "heel" ? 1 : 0;
  belt = S.phase * STRIDE; floor.belt = belt;
  const d = now.copy(tracked()).sub(track); camera.position.add(d); controls.target.add(d); track.add(d);
}
function draw() { controls.update(); composer.render(); }
rebuild(); legs.forEach((l, i) => l.pose((S.phase + i * 0.5) % 1, 1)); setCam(S.cam);

let last = performance.now(), hud = 0, lastAdapt = last + 2000;
function frame(t) {
  requestAnimationFrame(frame); if (S.manual) return; const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000)); stat.ms += ((t - last) - stat.ms) * 0.05; last = t;
  if (S.playing) S.phase += dt * S.speed;
  // weaker GPUs: trade resolution for frame rate, never the other way round
  if (t - lastAdapt > 1500) { lastAdapt = t; const pr = renderer.getPixelRatio(); if (stat.ms > 21 && pr > 1 && document.hasFocus()) { renderer.setPixelRatio(Math.max(1, pr - 0.25)); resize(); } }
  const c0 = performance.now(); sim(dt); draw(); stat.cpu += (performance.now() - c0 - stat.cpu) * 0.05;
  if (S.playing) $('#phase').value = S.phase % 1;
  if ((hud += dt) > 0.05) { hud = 0; const l = legs[0], s = l.strap; drawSection(); $('#gap').textContent = l.last ? (l.heelGap() * 1000).toFixed(1) + ' mm' : '–'; $('#tension').textContent = s ? Math.round(s.tension * 100) + ' %' : '–'; $('#buckle').textContent = s ? (s.travel() * 1000).toFixed(1) + ' mm' : '–'; $('#press').textContent = l.last ? ((l.sock || l.skin).maxPen * 1000).toFixed(1) + ' mm' : '–'; $('#fps').textContent = `${(1000 / stat.ms).toFixed(0)} fps / ${stat.cpu.toFixed(1)} ms`; }
}
requestAnimationFrame(frame);

/** scripted capture: deterministic stepping, used by tools/shots.mjs */
window.shoefit = { drawSection, S, stat, legs, scene, camera, controls, renderer, setCam, rebuild,
  goto(o) { S.manual = true; const re = ('foot' in o && o.foot !== S.foot) || ('shoe' in o && o.shoe !== S.shoe); const target = o.phase ?? S.phase; Object.assign(S, o); S.playing = false; if (re) rebuild(); for (const l of legs) if (l.strap) l.strap.closed = !S.open; const n = o.warm ?? 40; for (let i = n; i >= 0; i--) { S.phase = target - i * 0.008; sim(1 / 60); } if (o.cam) setCam(o.cam); legs[1].group.visible = !o.solo; if (o.view) { track.set(0.056, 0, legs[0].zc); controls.target.set(...o.view.slice(3)).add(track); camera.position.set(...o.view.slice(0, 3)).add(track); } draw(); return this.read(); },
  step(dp, dt, show = true) { S.phase += dp; sim(dt); if (show) draw(); },
  read() { const l = legs[0], s = l.strap; return { gap: +(l.heelGap() * 1000).toFixed(2), tension: s ? +s.tension.toFixed(2) : null, strain: s?.strain, buckle: s ? +(s.travel() * 1000).toFixed(2) : null, press: +((l.sock || l.skin).maxPen * 1000).toFixed(2), at: (l.sock || l.skin).maxAt?.map((v) => Math.round(v * 1000)).join(), lobes: l.lobes?.map((q) => +(q.a * 1000).toFixed(2)), sim: +stat.sim.toFixed(2) }; } };
document.body.dataset.ready = '1';

$('#toggle').onclick = () => {
  const hidden = document.body.classList.toggle('immersive');
  $('#toggle').textContent = hidden ? '控制台' : '隐藏控制台';
  resize();
  $('#toggle').setAttribute('aria-expanded', String(!hidden));
};
