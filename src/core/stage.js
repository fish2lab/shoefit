import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { studioEnvironment, studioLights, makeProps } from '../env/studio.js';
import { Lighting } from '../env/looks.js';
import { NO_REFLECT } from '../env/floor.js';
import { LensPass } from './lens.js';
import { ContactPass } from './contact.js';
import { Still } from './still.js';
import { installPCSS } from '../vendor/pcss.js';

const FOV = 17.4;
/** Renderer, lens and the dark studio every scene is shot in. Scenes add their own objects to `scene` and hand over a floor. */
export class Stage {
  constructor(canvas, shot) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: shot });
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMappingExposure = 1.0; r.shadowMap.enabled = true; r.shadowMap.type = THREE.BasicShadowMap; installPCSS(3.5, 1.24);
    const s = this.scene = new THREE.Scene(); s.background = new THREE.Color().setRGB(0.020, 0.0225, 0.025);
    const camera = this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 14); camera.layers.enable(NO_REFLECT);
    this.lights = studioLights(s);
    const wall = this.wall = new THREE.Mesh(new THREE.PlaneGeometry(16, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.0235, 0.0262, 0.0275) })); wall.position.set(-1.52, 3, -0.55); wall.rotation.y = Math.PI / 2 - 0.19; wall.layers.set(NO_REFLECT); wall.receiveShadow = true; s.add(wall); this.litWall = new THREE.MeshLambertMaterial();
    const composer = this.composer = new EffectComposer(r), ao = new N8AOPass(s, camera, 4, 4);
    Object.assign(ao.configuration, { aoRadius: 0.035, distanceFalloff: 0.6, intensity: 2.4, halfRes: true, depthAwareUpsampling: true, gammaCorrection: false, transparencyAware: false }); ao.setQualityMode('Medium'); ao.configuration.aoSamples = 12; ao.configuration.denoiseSamples = 6;
    this.lens = new LensPass(() => ao.beautyRenderTarget.depthTexture, camera); this.contact = new ContactPass(() => ao.beautyRenderTarget.depthTexture, camera, this.lights.key); for (const p of [ao, this.contact, this.lens, new OutputPass(), new SMAAPass()]) composer.addPass(p); this.still = new Still(this);
    s.environment = studioEnvironment(r); s.environmentIntensity = 0.62; this.ms = 16; this.last = performance.now(); this.lastAdapt = this.last + 2000; this.lowered = this.raised = -Infinity; this.wait = 8000; this.look = new Lighting(this);
  }
  async load() { this.props = await makeProps(); this.scene.add(this.props.group); }
  /** what a scene may change about the room; everything it leaves out goes back to the default */
  dress({ floor, props = false, tone = THREE.AgXToneMapping, wall = true, haze = 0.0042, vignette = 0.55 }) {
    if (this.floor !== floor) { if (this.floor) this.scene.remove(this.floor.mesh); this.floor = floor; this.scene.add(floor.mesh); }
    if (this.lowered > 0) { this.lowered = this.raised = -Infinity; this.wait = 8000; this.ms = 16; this.lastAdapt = performance.now() + 2000; this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); }
    this.props.group.visible = props; this.wall.visible = wall; this.renderer.toneMapping = tone; const u = this.lens.material.uniforms; u.uHaze.value = haze; u.uVignette.value = vignette; this.resize();
  }
  sharpen(pr) { this.renderer.setPixelRatio(pr); this.resize(); }
  resize() {
    this.still.wake();
    const { renderer: r, composer, camera } = this, w = r.domElement.clientWidth || innerWidth, h = r.domElement.clientHeight || innerHeight; this.size = `${w}x${h}`; r.setSize(w, h, false); composer.setPixelRatio(r.getPixelRatio()); composer.setSize(w, h);
    camera.aspect = w / h; camera.fov = FOV * Math.max(1, 1.45 / camera.aspect); camera.updateProjectionMatrix(); if (this.floor) this.floor.foc.value = camera.projectionMatrix.elements[5] / 2;
  }
  /** A GPU that falls behind trades resolution for frame rate. When it keeps up again it gets some back, on trial: if that was too much, the next try waits twice as long. A new scene starts sharp. */
  adapt(t) {
    this.ms += ((t - this.last) - this.ms) * 0.05; this.last = t; if (t - this.lastAdapt < 1500) return; this.lastAdapt = t; if (!document.hasFocus()) return; const pr = this.renderer.getPixelRatio(), full = Math.min(devicePixelRatio, 2);
    if (this.ms > 21 && pr > 1) { if (t - this.raised < 6000) this.wait = Math.min(120000, this.wait * 2); this.lowered = t; this.sharpen(Math.max(1, pr - 0.25)); }
    else if (this.ms < 17.6 && pr < full && t - this.lowered > this.wait) { this.raised = this.lowered = t; this.sharpen(Math.min(full, pr + 0.25)); }
  }
  focus(at, blur) { const u = this.lens.material.uniforms; u.uMax.value = blur ? 0.017 : 0; u.uFocus.value = this.camera.position.distanceTo(at); }
  draw(at, blur) { this.focus(at, blur); this.composer.render(); }
}
