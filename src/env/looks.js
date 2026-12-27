import { BackSide, BoxGeometry, Color, DoubleSide, Group, HalfFloatType, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, SphereGeometry, Vector3, WebGLCubeRenderTarget, CubeCamera, PMREMGenerator, LinearMipmapLinearFilter } from 'three';

/** What shaders need to know about the room: the floors, the mirror and the skin of every leg read these. uRoom 0 is the dark studio, whose reflections are formulas. */
export const ROOM = {
  tRoom: { value: null }, uRoom: { value: 0 }, uSun: { value: new Color(1, 1, 1) }, uShade: { value: new Color(0.3, 0.3, 0.3) }, uUnder: { value: 1 },
  uLamp: { value: new Vector3(0.34, 2.45, 0.10) }, uLampC: { value: new Color(1, 1, 1) }, uBack: { value: 1 },
};
export const roomGLSL = /* glsl */`
      uniform samplerCube tRoom; uniform float uRoom, uBack; uniform vec3 uSun, uShade, uLamp, uLampC;
      // the look's own room far along r, blurred over lod texels
      vec3 roomAt(vec3 r, float lod){ return min(textureLod(tRoom, r, lod).rgb, vec3(6.))*uRoom; }`;

const lit = (r, g, b, k = 1) => new MeshBasicMaterial({ color: new Color(r * k, g * k, b * k), side: DoubleSide });
const card = (s, w, h, pos, m) => { const o = new Mesh(new PlaneGeometry(w, h), m); o.position.set(...pos); o.lookAt(0, 0, 0); s.add(o); return o; };
/** A room is a scene around the origin, floor 3 below. Its walls are what glossy things show. */
function shell(walls, ceiling, floor) {
  const s = new Scene(); s.add(new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: walls, side: BackSide })));
  card(s, 40, 40, [0, 9, 0], new MeshBasicMaterial({ color: ceiling, side: DoubleSide })); card(s, 40, 40, [0, -3, 0], new MeshBasicMaterial({ color: floor, side: DoubleSide })); return s;
}
const SUN = [0.86, 1.02, 1.18];
/** late sun through a tall casement: the window stands where the light comes from */
function afternoon() {
  const s = shell(new Color(0.15, 0.115, 0.085), new Color(0.20, 0.16, 0.12), new Color(0.17, 0.115, 0.07)), w = new Group(), wood = lit(0.05, 0.035, 0.025);
  const add = (sx, sy, sz, x, y, m) => { const o = new Mesh(new BoxGeometry(sx, sy, sz), m); o.position.set(x, y, 0); w.add(o); };
  add(5.2, 6.6, 0.02, 0, 0, lit(0.86, 0.95, 1.10, 5)); for (const x of [-2.6, 0, 2.6]) add(0.26, 6.8, 0.2, x, 0, wood); for (const y of [-3.3, -1.1, 1.1, 3.3]) add(5.4, 0.2, 0.2, 0, y, wood);
  w.position.set(...SUN.map((v) => v * 5.2)); w.lookAt(0, w.position.y * 0.6, 0); s.add(w);
  card(s, 1.1, 5.0, [-6.4, 2.6, -5.6], lit(1, 0.74, 0.48, 2.2)); return s;      // sunlit door frame across the room
}
/** a white hallway by day: a wide frosted door on the camera's side, light walls all round */
function hallway() {
  const s = shell(new Color(0.24, 0.27, 0.25), new Color(0.42, 0.42, 0.41), new Color(0.26, 0.22, 0.17));
  card(s, 7, 6, [7.5, 5.2, 3.0], lit(1, 0.99, 0.97, 5.2)); card(s, 0.5, 6.4, [7.0, 5.0, 2.8], lit(0.3, 0.29, 0.28)); card(s, 2.2, 7, [-7.4, 3.0, -4.6], lit(0.95, 0.98, 1.05, 2.4));
  card(s, 3.4, 5.5, [-6.0, 1.4, 5.8], lit(0.22, 0.17, 0.13)); return s;      // a dark cupboard: something for gloss to draw an edge with
}
/** rainy night neon street: cyan and magenta neon signs flanking dark wet asphalt */
function neon() {
  const s = shell(new Color(0.015, 0.018, 0.038), new Color(0.022, 0.030, 0.055), new Color(0.014, 0.016, 0.030));
  card(s, 1.4, 6.2, [-6.2, 2.2, -3.8], lit(0.16, 0.88, 1.0, 4.4));
  card(s, 2.0, 5.4, [6.4, 2.0, 3.6], lit(1.0, 0.24, 0.64, 3.8));
  card(s, 4.5, 4.5, [0.4, 8.2, 0.4], lit(0.68, 0.80, 1.0, 1.8));
  card(s, 1.8, 3.2, [-3.0, 1.4, 6.2], lit(0.28, 0.56, 1.0, 2.2));
  return s;
}
/**
 * How the room is lit. key/rim/fill: [colour, intensity, direction]; shadow: which light vendor/pcss.js casts it with; wall, back: what stands behind;
 * sun, shade: brightness of floors that do not take the scene's lights, in and out of the key; under: how dark the floor below is, 0..1
 */
export const LOOKS = {
  studio: { name: '暗棚' },
  window: { name: '午后窗格', room: afternoon, env: 0.5, shadow: 2, contact: 0.65, key: [[1, 0.77, 0.50], 7, SUN], rim: [[1, 0.78, 0.58], 0.7, [-1.1, 0.9, -1.4]], fill: [[0.80, 0.90, 1], 0.45, [1.5, 1.3, 1.1]], back: [0.060, 0.045, 0.032], wall: [0.21, 0.155, 0.105], sun: [22, 12.6, 6.0], shade: [2.5, 1.75, 1.25], under: 0.7, lamp: [2.6, 2.1, 1.5], second: 0 },
  neon: { name: '雨夜霓虹', room: neon, env: 0.62, shadow: 2, contact: 0.55, key: [[0.72, 0.84, 1.0], 2.2, [0.45, 2.1, 0.45]], rim: [[0.18, 0.88, 1.0], 3.2, [-1.2, 0.95, -1.35]], fill: [[1.0, 0.28, 0.66], 2.4, [1.45, 1.05, 1.05]], back: [0.011, 0.014, 0.028], wall: [0.024, 0.028, 0.056], sun: [12, 16, 26], shade: [1.5, 1.9, 3.3], under: 0.8, lamp: [0.75, 1.15, 1.65], second: 1 },
  bright: { name: '明亮玄关', room: hallway, env: 0.80, shadow: 3, contact: 0.45, key: [[1, 0.965, 0.91], 2.7, [1.0, 1.45, 0.95]], rim: [[0.90, 0.96, 1], 1.0, [-1.1, 1, -1.6]], fill: [[1, 0.95, 0.90], 0.35, [1.5, 1.3, 1.1]], back: [0.155, 0.185, 0.172], wall: [0.225, 0.268, 0.248], sun: [30, 22, 13.5], shade: [7.0, 5.4, 3.8], under: 0.6, lamp: [0.5, 0.5, 0.5], second: 0 },
};

/** Lights a stage. The studio is whatever the stage was built with. */
export class Lighting {
  constructor(stage) {
    this.stage = stage; this.made = {}; const { key, rim, fill } = stage.lights, { scene, wall } = stage;
    this.studio = { lights: [key, rim, fill].map((l) => [l, l.color.clone(), l.intensity, l.position.clone()]), env: scene.environment, k: scene.environmentIntensity, back: scene.background.clone(), wall: wall.material, room: Object.fromEntries(Object.entries(ROOM).map(([n, u]) => [n, u.value?.clone?.() ?? u.value])) };
  }
  room(name) {
    if (this.made[name]) return this.made[name]; const { renderer: r } = this.stage, s = LOOKS[name].room(), tone = r.toneMapping, p = new PMREMGenerator(r), env = p.fromScene(s, 0.012, 0.1, 50).texture; p.dispose();
    const cube = new WebGLCubeRenderTarget(256, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }), eye = new CubeCamera(0.1, 50, cube); r.toneMapping = 0; eye.update(r, s); r.toneMapping = tone; s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    return this.made[name] = { env, cube: cube.texture };
  }
  /** below: 1 a floor that keeps light from what faces down, 0 none */
  set(name, below = 1) {
    const { stage, studio: was } = this, { scene, wall, lights: { key, rim, fill } } = stage, L = LOOKS[name], u = ROOM; if (!L) throw Error('unknown look ' + name); u.uUnder.value = below * (L.under ?? 1); if (this.name === name) return; this.name = name; stage.still.wake();
    for (const [l, c, k, p] of was.lights) { l.color.copy(c); l.intensity = k; l.position.copy(p); } scene.environment = was.env; scene.environmentIntensity = was.k; scene.background.copy(was.back); wall.material = was.wall; for (const n in u) { const v = u[n].value; if (v?.isColor || v?.isVector3) v.copy(was.room[n]); else if (n !== 'uUnder') u[n].value = was.room[n]; }
    stage.shadow = 1; key.shadow.radius = 1; stage.contact.u.k.value = 0.5; if (!L.room) return;
    const { env, cube } = this.room(name); scene.environment = env; scene.environmentIntensity = L.env; scene.background.setRGB(...L.back);
    for (const [l, [c, k, d]] of [[key, L.key], [rim, L.rim], [fill, L.fill]]) { l.color.setRGB(...c); l.intensity = k; l.position.set(...d).setLength(2.475); }
    stage.shadow = key.shadow.radius = L.shadow; stage.contact.u.k.value = L.contact; wall.material = stage.litWall; wall.material.color.setRGB(...L.wall);
    u.tRoom.value = cube; u.uRoom.value = L.env; u.uSun.value.setRGB(...L.sun); u.uShade.value.setRGB(...L.shade); u.uLamp.value.copy(key.position); u.uLampC.value.setRGB(...L.lamp); u.uBack.value = L.second;
  }
}
