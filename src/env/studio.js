import { Box3, Vector2, LatheGeometry, Scene, Mesh, SphereGeometry, PlaneGeometry, MeshBasicMaterial, BackSide, DoubleSide, Color, PMREMGenerator, DirectionalLight, Group, CylinderGeometry, TorusGeometry, MeshStandardMaterial } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Soft boxes in a dark room, prefiltered like three.js RoomEnvironment. Layout read off the highlights in the reference clip. */
export function studioEnvironment(renderer) {
  const s = new Scene(), lit = (r, g, b, k) => new MeshBasicMaterial({ color: new Color(r * k, g * k, b * k), side: DoubleSide });
  s.add(new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: new Color(0.075, 0.082, 0.092), side: BackSide })));
  const card = (w, h, pos, m) => { const o = new Mesh(new PlaneGeometry(w, h), m); o.position.set(...pos); o.lookAt(0, 0, 0); s.add(o); };
  card(40, 40, [0, -3.0, 0], lit(0.80, 0.86, 1.0, 0.045));       // floor bounce
  card(9.0, 4.2, [-6.8, 5.8, 0.6], lit(0.92, 0.96, 1.0, 1.0));  // large panel behind and above: broad grey sheen on top of the toe box
  card(3.6, 1.5, [4.6, 7.9, -0.6], lit(1.0, 0.98, 0.96, 30.0));  // long key strip on the camera side: the hard highlight on the vamp
  card(0.8, 6.0, [-6.5, 3.6, -7.0], lit(0.88, 0.94, 1.0, 9.0));  // rear strip: counter edge
  card(3.0, 5.0, [6.5, 2.4, -5.5], lit(1.0, 0.93, 0.88, 0.22));  // dim fill behind the heel
  const p = new PMREMGenerator(renderer), t = p.fromScene(s, 0.012, 0.1, 50).texture; p.dispose(); return t;
}

export function studioLights(scene) {
  const key = new DirectionalLight(0xfff0e6, 1.5); key.position.set(0.34, 2.45, 0.10); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.0009;
  Object.assign(key.shadow.camera, { left: -0.62, right: 0.62, top: 0.8, bottom: -0.45, near: 0.5, far: 4 });
  const rim = new DirectionalLight(0xd4e0ff, 1.9); rim.position.set(-1.1, 1.0, -1.6); const fill = new DirectionalLight(0xffe6da, 2.2); fill.position.set(1.5, 1.3, 1.1); scene.add(key, rim, fill); return { key, rim, fill };
}

/** Out-of-focus things on the floor, carried by the belt. Croissant: Poly Haven, CC0. */
export async function makeProps() {
  const g = new Group(), PERIOD = 4.2, bread = (await new GLTFLoader().loadAsync('/assets/props/croissant/croissant_1k.gltf')).scene;
  const steel = new MeshStandardMaterial({ color: 0xc9c2bd, metalness: 0.3, roughness: 0.45 }), husk = new MeshStandardMaterial({ color: new Color(0.42, 0.135, 0.035), roughness: 0.6 }), wood = new MeshStandardMaterial({ color: 0x4a3f38, roughness: 0.8 });
  const key = (a) => mergeGeometries([new TorusGeometry(0.010, 0.0034, 8, 20), new CylinderGeometry(0.0034, 0.0034, 0.036, 8).translate(0, -0.027, 0)]).rotateZ(a);
  const ring = new Group(); ring.add(new Mesh(mergeGeometries([new TorusGeometry(0.020, 0.0028, 8, 32).rotateX(0.9), key(0.35).translate(0.004, -0.018, 0.006), key(1.15).translate(0.022, -0.016, 0.004), new SphereGeometry(0.013, 16, 12).translate(-0.030, -0.018, 0)]), steel)); ring.children[0].rotation.y = 1.35;
  // dried husk: tear-shaped, lying on its side with a thin stem
  const profile = [[0, -0.052], [0.006, -0.044], [0.017, -0.026], [0.026, -0.006], [0.027, 0.012], [0.019, 0.026], [0.006, 0.032], [0, 0.033]].map(([x, y]) => new Vector2(x, y));
  const pod = new Group(), a = new Mesh(new LatheGeometry(profile, 28).scale(1, 1, 0.8).rotateX(Math.PI / 2 - 0.12), husk), b = new Mesh(new CylinderGeometry(0.0013, 0.0018, 0.052, 6).rotateX(0.35).translate(0, 0.045, 0.002), wood); a.scale.set(1, 1, -1); pod.add(a, b);
  const put = (o, size, x, z, ry) => { const w = new Group(), c = o.clone(); c.scale.setScalar(size); w.add(c); w.updateMatrixWorld(true); c.position.y -= new Box3().setFromObject(c).min.y; w.position.set(x, 0, z); w.rotation.y = ry; w.userData.z = z; w.traverse((q) => { q.castShadow = false; }); g.add(w); };
  for (const [z, k] of [[0.79, 1], [2.91, 0.92]]) { put(bread, 0.62 * k, -0.86, z, 0.5); put(ring, 1.15 * k, -0.84, z - 0.12, 0.2); put(pod, 1.05 * k, -0.90, z - 0.36, 0.25); }
  return { group: g, set belt(v) { for (const o of g.children) o.position.z = ((((o.userData.z - v) + PERIOD / 2) % PERIOD) + PERIOD) % PERIOD - PERIOD / 2; } };
}
