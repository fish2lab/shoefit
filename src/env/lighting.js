import { Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { NO_REFLECT } from './floor.js';

/**
 * 4 switchable studio lighting moods.
 *   studio  Original moody overhead softbox studio (100% faithful default)
 *   window  Warm golden late-afternoon sunlight streaming through Venetian window slats
 *   neon    Rainy-night cyan & magenta rim lighting (dramatic on crystal shoes, wet tiles & honey)
 *   bright  Airy daylight entryway with soft warm bounce
 */
export const LIGHTINGS = {
  studio: {
    name: '暗棚',
    bg: [0.020, 0.0225, 0.025],
    wall: [0.0235, 0.0262, 0.0275],
    env: 0.62,
    exposure: 1.0,
    key:  { color: 0xfff0e6, intensity: 1.5, pos: [0.34, 2.45, 0.10] },
    rim:  { color: 0xd4e0ff, intensity: 1.9, pos: [-1.1, 1.0, -1.6] },
    fill: { color: 0xffe6da, intensity: 2.2, pos: [1.5, 1.3, 1.1] },
    blinds: false,
  },
  window: {
    name: '午后窗格',
    bg: [0.055, 0.044, 0.036],
    wall: [0.095, 0.076, 0.060],
    env: 0.78,
    exposure: 1.06,
    key:  { color: 0xffd7a0, intensity: 3.1, pos: [1.55, 1.48, 0.85] },
    rim:  { color: 0x9ec4ff, intensity: 1.6, pos: [-1.3, 1.2, -1.2] },
    fill: { color: 0xffdfbf, intensity: 1.45, pos: [0.8, 0.9, 1.4] },
    blinds: true,
  },
  neon: {
    name: '雨夜霓虹',
    bg: [0.011, 0.014, 0.028],
    wall: [0.018, 0.020, 0.042],
    env: 0.52,
    exposure: 1.05,
    key:  { color: 0xb8d4ff, intensity: 1.15, pos: [0.25, 2.35, 0.25] },
    rim:  { color: 0x2de2ff, intensity: 3.6, pos: [-1.2, 0.95, -1.35] },
    fill: { color: 0xff4fa8, intensity: 2.8, pos: [1.45, 1.05, 1.05] },
    blinds: false,
  },
  bright: {
    name: '明亮玄关',
    bg: [0.165, 0.162, 0.156],
    wall: [0.21, 0.205, 0.196],
    env: 1.08,
    exposure: 1.02,
    key:  { color: 0xfffaf0, intensity: 2.25, pos: [0.45, 2.55, 0.35] },
    rim:  { color: 0xd8e6ff, intensity: 1.85, pos: [-1.1, 1.4, -1.4] },
    fill: { color: 0xfff3e6, intensity: 2.95, pos: [1.45, 1.45, 1.15] },
    blinds: false,
  },
};

/** Shadow-casting Venetian blind slats floating between the window key light and the subject. */
function makeBlinds() {
  const g = new Group();
  const mat = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  // Invisible to camera & planar reflections, positioned close enough to cast crisp warm afternoon sunbeams!
  const slatGeo = new PlaneGeometry(1.4, 0.068);
  for (let i = -3; i <= 3; i++) {
    const m = new Mesh(slatGeo, mat);
    m.position.set(0, i * 0.145, 0);
    m.castShadow = true;
    m.layers.set(NO_REFLECT);
    m.userData.noAO = true;
    g.add(m);
  }
  const mul = new Mesh(new PlaneGeometry(0.055, 1.2), mat);
  mul.castShadow = true;
  mul.layers.set(NO_REFLECT);
  mul.userData.noAO = true;
  g.add(mul);

  g.position.set(0.58, 0.62, 0.34);
  g.lookAt(0, 0.15, 0.04);
  g.visible = false;
  return g;
}

export class LightingRig {
  constructor(stage) {
    this.stage = stage;
    this.current = 'studio';
    this.blinds = makeBlinds();
    stage.scene.add(this.blinds);
  }

  apply(id) {
    const p = LIGHTINGS[id] || LIGHTINGS.studio;
    this.current = id in LIGHTINGS ? id : 'studio';
    const { stage } = this, { key, rim, fill } = stage.lights;
    stage.scene.background.setRGB(...p.bg);
    stage.wall.material.color.setRGB(...p.wall);
    stage.scene.environmentIntensity = p.env;
    stage.renderer.toneMappingExposure = p.exposure;
    for (const [light, cfg] of [[key, p.key], [rim, p.rim], [fill, p.fill]]) {
      light.color.setHex(cfg.color);
      light.intensity = cfg.intensity;
      light.position.set(...cfg.pos);
    }
    this.blinds.visible = !!p.blinds;
    stage.still.wake();
    return p;
  }

  dispose() {
    this.blinds.removeFromParent();
    this.blinds.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  }
}
