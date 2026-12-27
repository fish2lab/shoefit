import { Color, CylinderGeometry, Group, Mesh, MeshPhysicalMaterial, Quaternion, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
/** the thighs end behind the front edge of the seat: these corners stay out of the picture (Rig.reach) */
export const CUT = [[-0.16, 0.64, -0.06], [0.16, 0.64, -0.06], [-0.16, 0.64, 0.02], [0.16, 0.64, 0.02]];
/** A counter chair in dark oiled wood, high enough for the legs of whoever sits on it to hang free. Origin on the floor under the front edge of the seat, facing +z. */
export function makeChair({ seat = 0.650, width = 0.42, depth = 0.40 } = {}) {
  const g = new Group(), wood = new MeshPhysicalMaterial({ color: new Color().setRGB(0.060, 0.030, 0.017), roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.32 });
  wood.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGrain; varying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = aGrain;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec3 vG; float hw(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y)*p.z); } float nw(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(mix(hw(i), hw(i + vec3(1, 0, 0)), f.x), mix(hw(i + vec3(0, 1, 0)), hw(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hw(i + vec3(0, 0, 1)), hw(i + vec3(1, 0, 1)), f.x), mix(hw(i + vec3(0, 1, 1)), hw(i + 1.), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat ring = sin((length(vG.xz + .02*vec2(nw(vG*vec3(18., 3., 18.)), nw(vG*vec3(18., 3., 18.) + 9.)))*620.)), fib = nw(vG*vec3(1400., 26., 1400.)); diffuseColor.rgb *= .80 + .26*ring*ring + .42*(fib - .5);').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor += .16*(fib - .5);'); };
  const put = (geo, pos, along = 1, q) => { const p = geo.attributes.position, a = p.clone(); for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)]; a.setXYZ(i, v[(along + 2) % 3] + pos[0] * 0.3, v[along], v[(along + 1) % 3] + 0.05); } geo.setAttribute('aGrain', a); const o = new Mesh(geo, wood); o.position.set(...pos); if (q) o.quaternion.copy(q); o.castShadow = o.receiveShadow = true; g.add(o); };
  put(new RoundedBoxGeometry(width, 0.030, depth, 4, 0.010), [0, seat - 0.015, -depth / 2], 0);
  const bar = (a, b, r0, r1) => { const p = new Vector3(...a), q = new Vector3(...b), d = q.clone().sub(p); put(new CylinderGeometry(r1, r0, d.length(), 24, 1), p.add(q).multiplyScalar(0.5).toArray(), 1, new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize())); };
  const X = width / 2 - 0.045, lean = 0.045, leg = (sx, z, dz) => bar([sx * (X + lean), 0, z + dz], [sx * X, seat - 0.028, z], 0.0115, 0.0165); for (const s of [-1, 1]) { leg(s, -0.055, 0.020); leg(s, -depth + 0.045, -0.035); }
  const at = (y) => X + lean * (1 - y / (seat - 0.028)); for (const s of [-1, 1]) bar([s * at(0.30), 0.30, -0.046], [s * at(0.30), 0.30, -depth + 0.028], 0.008, 0.008); bar([-at(0.21), 0.21, -depth + 0.022], [at(0.21), 0.21, -depth + 0.022], 0.008, 0.008); bar([-at(0.30), 0.30, -depth * 0.52], [at(0.30), 0.30, -depth * 0.52], 0.008, 0.008);
  return { group: g, dispose() { g.removeFromParent(); wood.dispose(); for (const o of g.children) o.geometry.dispose(); } };
}
