import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { loadAssets } from './assets.js';
import { loadTextures } from './materials.js';
import { studioEnvironment, studioLights, makeProps } from './studio.js';
import { LensPass } from './post.js';
import { installPCSS } from './vendor/pcss.js';
import { Leg } from './walker.js';
import { makeFloor, NO_REFLECT } from './floor.js';
import { STRIDE, PERIOD } from './gait.js';

const $ = (s) => document.querySelector(s), q = new URLSearchParams(location.search), FOV = 17.4;
const S = { foot: q.get('foot') || 'thin', shoe: q.get('shoe') || 'maryjane', pair: q.get('pair') || 'one', cam: q.get('cam') || 'hero', phase: +(q.get('phase') || 0.96), speed: 1, playing: !q.has('phase'), fit: q.get('fit') || 'force', mu: 0.30, slip: 1, slack: 0, open: false, blur: true };
if (q.has('shot')) document.body.classList.add('shot');

const renderer = new THREE.WebGLRenderer({ canvas: $('#view'), antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.0; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap; installPCSS(0.105, 3.5, 1.24);
const scene = new THREE.Scene(); scene.background = new THREE.Color().setRGB(0.020, 0.0225, 0.025);
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 14); camera.layers.enable(NO_REFLECT);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.minDistance = 0.18; controls.maxDistance = 2.2; controls.maxPolarAngle = Math.PI / 2 - 0.01;
const lights = studioLights(scene);
const wall = new THREE.Mesh(new THREE.PlaneGeometry(16, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.0235, 0.0262, 0.0275) })); wall.position.set(-1.52, 3, -0.55); wall.rotation.y = Math.PI / 2 - 0.19; wall.layers.set(NO_REFLECT); scene.add(wall);

const floor = makeFloor(); scene.add(floor.mesh);
const composer = new EffectComposer(renderer), ao = new N8AOPass(scene, camera, 4, 4);
Object.assign(ao.configuration, { aoRadius: 0.035, distanceFalloff: 0.6, intensity: 2.4, halfRes: true, depthAwareUpsampling: true, gammaCorrection: false, transparencyAware: false }); ao.setQualityMode('Medium');
const lens = new LensPass(() => ao.beautyRenderTarget.depthTexture, camera);
composer.addPass(ao); composer.addPass(lens); composer.addPass(new OutputPass()); composer.addPass(new SMAAPass());

scene.environment = studioEnvironment(renderer); scene.environmentIntensity = 0.62;
const [head, props] = await Promise.all([loadAssets(), makeProps(), loadTextures()]); scene.add(props.group);
const legs = [new Leg(head, 1), new Leg(head, -1)]; for (const l of legs) scene.add(l.group);

// [offset from the target, target in the rear shoe frame]. Hero framing is solved from the reference clip: shoe 36 % of the
// frame wide, ground line at 76 % of the height, camera 20 degrees ahead of square and 11 degrees up.
const CAMS = {
  hero: [[1.050, 0.214, 0.205], [0, 0.088, 0.122]],
  heel: [[0.33, 0.012, -0.010], [0, 0.060, 0.030]],
  buckle: [[0.330, 0.100, 0.120], [0.022, 0.080, 0.078]],
  top: [[0.36, 0.185, 0.215], [0.010, 0.070, 0.105]],
};
const track = new THREE.Vector3(), now = new THREE.Vector3();
function tracked() {
  const l = legs[0]; now.set(...CAMS[S.cam][1]);
  if (S.cam === 'hero') { now.z += l.zc * 0.90; now.x += 0.036; return now; }
  if (S.shoe === 'loafer') now.y -= 0.016; if (S.shoe === 'none') now.y -= 0.030;
  return now.applyMatrix4(l.world).applyQuaternion(l.yaw.quaternion).add(l.group.position);
}
function setCam(n) {
  S.cam = n; legs[0].U.uCut.value = n === 'heel' ? 1 : 0; track.copy(tracked());
  controls.target.copy(track); camera.position.set(...CAMS[n][0]).add(track); controls.update(); sync();
}
function rebuild() { for (const l of legs) { l.fit = S.fit; l.mu = S.mu; } legs[0].build(S.foot, S.shoe); legs[1].build(S.foot, S.pair === 'one' ? 'none' : S.shoe); for (const l of legs) if (l.strap) l.strap.closed = !S.open; sync(); }

// ---------------------------------------------------------------- controls
const NAME = { thin: '薄白丝', thick: '厚白袜', bare: '裸足', maryjane: '玛丽珍', loafer: '乐福鞋', none: '脱鞋' }, COMBOS = ['maryjane', 'loafer'].flatMap((shoe) => ['thin', 'thick', 'bare'].map((foot) => ({ shoe, foot })));
function sync() {
  for (const g of document.querySelectorAll('[data-group]')) for (const b of g.children) b.classList.toggle('on', String(S[g.dataset.group]) === b.dataset.v);
  $('#play').textContent = S.playing ? '暂停' : '播放'; $('#unbuckle').textContent = S.open ? '扣上搭扣' : '解开搭扣'; $('#unbuckle').disabled = $('#slack').disabled = S.shoe !== 'maryjane'; $('#slip').disabled = S.shoe === 'none' || S.fit === 'force'; $('#mu').disabled = S.shoe === 'none' || S.fit === 'curve';
  $('#blur').textContent = `背景虚化 ${S.blur ? 'ON' : 'OFF'}`; $('#blur').classList.toggle('on', S.blur); $('#name').textContent = `${NAME[S.foot]} · ${NAME[S.shoe]}`;
}
for (const g of document.querySelectorAll('[data-group]')) g.onclick = (e) => { const v = e.target.dataset.v; if (!v) return; if (g.dataset.group === 'cam') setCam(v); else { S[g.dataset.group] = v; rebuild(); } };
for (const k of ['speed', 'slip', 'slack', 'mu']) $('#' + k).oninput = (e) => { S[k] = +e.target.value; };
$('#phase').oninput = (e) => { S.phase = +e.target.value; S.playing = false; sync(); };
$('#play').onclick = () => { S.playing = !S.playing; sync(); };
$('#blur').onclick = () => { S.blur = !S.blur; sync(); };
$('#unbuckle').onclick = () => { S.open = !S.open; for (const l of legs) if (l.strap) { l.strap.closed = !S.open; if (!S.open) l.strap.reset(); } sync(); };
const cycle = (d) => { const i = COMBOS.findIndex((c) => c.shoe === S.shoe && c.foot === S.foot); Object.assign(S, COMBOS[(i + d + COMBOS.length) % COMBOS.length]); rebuild(); };
$('#prev').onclick = () => cycle(-1); $('#next').onclick = () => cycle(1);
$('#toggle').onclick = () => { const hidden = document.body.classList.toggle('immersive'); $('#toggle').textContent = hidden ? '控制台' : '隐藏'; $('#toggle').setAttribute('aria-expanded', String(!hidden)); };
addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'ArrowLeft') cycle(-1); else if (e.key === 'ArrowRight') cycle(1); else if (e.key === ' ') { e.preventDefault(); $('#play').click(); } });

function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
  camera.aspect = w / h; camera.fov = FOV * Math.max(1, 1.45 / camera.aspect); camera.updateProjectionMatrix(); floor.foc.value = camera.projectionMatrix.elements[5] / 2;
}
addEventListener('resize', resize); resize();

/** section through the near shoe: insole vs. underside of the foot, true scale */
function drawSection(c = $('#section')) {
  const l = legs[0], g = c.getContext('2d'), W = c.width, H = c.height, k = W / 0.245, X = (z) => W - (z + 0.018) * k, Y = (y) => H * 0.90 - y * k; g.clearRect(0, 0, W, H); if (!l.last) return;
  const s = l.section().filter((p) => p[0] > -0.012 && p[0] < 0.190), line = (j) => { g.beginPath(); s.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[j]))); };
  g.beginPath(); s.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); [...s].reverse().forEach((p) => g.lineTo(X(p[0]), Y(Math.min(p[1], p[2])))); g.fillStyle = '#ffb45488'; g.fill();
  g.lineWidth = W / 110; g.strokeStyle = '#8d94a3'; line(2); g.stroke(); g.strokeStyle = '#f3d9cc'; line(1); g.stroke();
}
const stat = { cpu: 0, ms: 16, sim: 0 };
function sim(dt) {
  const t0 = performance.now(), wrap = (p) => ((p % 1) + 1) % 1; for (const l of legs) { l.fit = S.fit; l.mu = S.mu; } legs[0].update(wrap(S.phase), dt, S.slip, S.slack); legs[1].update(wrap(S.phase + 0.5), dt, S.slip, S.slack); stat.sim += (performance.now() - t0 - stat.sim) * 0.1;
  legs[0].U.uCut.value = S.cam === 'heel' ? 1 : 0; props.belt = S.phase * STRIDE;
  const d = now.copy(tracked()).sub(track); camera.position.add(d); controls.target.add(d); track.add(d);
}
function draw() { controls.update(); lens.enabled = true; lens.material.uniforms.uMax.value = S.blur ? 0.017 : 0; lens.material.uniforms.uFocus.value = camera.position.distanceTo(controls.target); composer.render(); }
rebuild(); legs.forEach((l, i) => l.pose((S.phase + i * 0.5) % 1)); setCam(S.cam);

let last = performance.now(), hud = 0, lastAdapt = last + 2000;
function frame(t) {
  requestAnimationFrame(frame); if (S.manual) return; const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000)); stat.ms += ((t - last) - stat.ms) * 0.05; last = t;
  if (S.playing) S.phase += dt * S.speed / PERIOD;
  // weaker GPUs: trade resolution for frame rate, never the other way round
  if (t - lastAdapt > 1500) { lastAdapt = t; const pr = renderer.getPixelRatio(); if (stat.ms > 21 && pr > 1 && document.hasFocus()) { renderer.setPixelRatio(Math.max(1, pr - 0.25)); resize(); } }
  const c0 = performance.now(); sim(dt); draw(); stat.cpu += (performance.now() - c0 - stat.cpu) * 0.05;
  if (S.playing) $('#phase').value = S.phase % 1;
  if ((hud += dt) > 0.05) {
    hud = 0; const l = legs[0], s = l.strap; if ($('#more').open) drawSection();
    $('#gap').textContent = l.last ? (l.heelGap() * 1000).toFixed(1) + ' mm' : '–'; $('#buckle').textContent = s ? (s.travel() * 1000).toFixed(1) + ' mm' : '–'; $('#tension').textContent = s ? Math.round(s.tension * 100) + ' %' : '–'; const b = S.fit === 'force' && l.slipModel?.last; $('#moment').textContent = b ? `${b.open.toFixed(2)} / ${b.close.toFixed(2)} / ±${b.grip.toFixed(2)} N·m` : '–'; $('#press').textContent = l.last ? ((l.sock || l.skin).maxPen * 1000).toFixed(1) + ' mm' : '–'; $('#fps').textContent = `${(1000 / stat.ms).toFixed(0)} fps / ${stat.cpu.toFixed(1)} ms`;
  }
}
requestAnimationFrame(frame);

/** scripted capture: deterministic stepping, used by tools/ */
window.shoefit = { THREE, drawSection, S, stat, legs, scene, camera, controls, renderer, lights, floor, lens, wall, props, CAMS, setCam, rebuild, draw,
  goto(o) {
    S.manual = true; const re = ['foot', 'shoe', 'pair'].some((k) => k in o && o[k] !== S[k]), target = o.phase ?? S.phase; Object.assign(S, o); S.playing = false; if (re) rebuild(); for (const l of legs) if (l.strap) l.strap.closed = !S.open;
    for (let i = o.warm ?? 50; i >= 0; i--) { S.phase = target - i / 84; sim(1 / 60); }
    if (o.cam) setCam(o.cam); if (o.view) { track.copy(tracked()); controls.target.set(...o.view.slice(3)).add(track); camera.position.set(...o.view.slice(0, 3)).add(track); }
    draw(); return this.read();
  },
  step(dp, dt, show = true) { S.phase += dp; sim(dt); if (show) draw(); },
  read() { const l = legs[0], s = l.strap; return { gap: +(l.heelGap() * 1000).toFixed(2), tension: s ? +s.tension.toFixed(2) : null, buckle: s ? +(s.travel() * 1000).toFixed(2) : null, press: +((l.sock || l.skin).maxPen * 1000).toFixed(2), lobes: l.lobes?.map((k) => +(k.a * 1000).toFixed(2)), sim: +stat.sim.toFixed(2) }; } };
document.body.dataset.ready = '1';
