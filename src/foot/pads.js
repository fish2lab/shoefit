// Shape the plantar surface in bind space, before toe articulation, fitting and
// ground contact. Dimensions are relative to each foot's rays, in bake mm.
// Use one continuous warp for skin and knit, including vertices spanning a web.
const bell = (t) => Math.exp(-t * t);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const shaped = new WeakMap();

export function plantarShape(mesh, head, thickness = 0) {
  const cached = shaped.get(mesh);
  if (cached?.head === head && cached.thickness === thickness) return cached.pos;
  const size = head.len * 1000, pos = mesh.pos.slice();
  const digits = head.toes.map(({ tip, joints, dir }, digit) => {
    const length = tip[2] - joints.at(-1)[2];
    // Estimate the pad axis from the distal skin. The rig tip can sit on
    // a flank, especially for the little toe.
    const { pos: skin, toeAt, toeW } = head.meshes.skin;
    let left = Infinity, right = -Infinity;
    for (let i = 0; i < toeAt.length; i++) {
      const j = 3 * toeAt[i], d = tip[2] - skin[j + 2] * 1000;
      if (toeW[i * head.toes.length + digit] < 0.85 || d < length * 0.25 || d > length * 0.85) continue;
      const x = skin[j] * 1000 + dir[0] * d;
      left = Math.min(left, x); right = Math.max(right, x);
    }
    if (!(right > left)) return { x: tip[0], r: length * 0.65, z: tip[2], slope: dir[0], length };
    return { x: (left + right) / 2, r: (right - left) / 2, z: tip[2], slope: dir[0], length };
  });
  // Compress the space between adjacent pads with one smooth field.
  // Each flank approaches the seam from its own side. Leave the web mobile.
  // A thick fabric bridges a cleft narrower than its wall. Keep the
  // broad pad curvature, attenuate only the local motion into the cleft.
  const detail = 1 - smooth((thickness / head.len - 0.0015) / 0.008);
  const seams = digits.slice(1).map((b, i) => {
    const a = digits[i], z = Math.min(a.z, b.z), r = Math.min(a.r, b.r);
    const x = (a.x + a.r + (z - a.z) * a.slope + b.x - b.r + (z - b.z) * b.slope) / 2;
    return { x, z, r, slope: (a.slope + b.slope) / 2 };
  });
  for (let j = 0; j < pos.length; j += 3) {
    const x = pos[j] * 1000, y = pos[j + 1] * 1000, z = pos[j + 2] * 1000;
    if (y > size * 0.13) continue;
    // Roll the margins up from the central heel pad. A shallow transverse
    // sulcus separates the forefoot pad from the toes.
    const a = (x / size + 0.02) / 0.107, b = z / size;
    let dy = size * (0.005 * a * a * bell((b - 0.15) / 0.105) + 0.006 * bell((b - 0.812 + 0.045 * a) / 0.043));
    let dx = 0;
    for (const toe of digits) {
      const back = toe.z - z, s = back / toe.length, u = (x - toe.x + back * toe.slope) / toe.r;
      const cap = bell((s - 0.63) / 0.61), neck = bell((s - 1.37) / 0.42);
      dy += toe.r * bell(u) * (0.12 * neck - 0.07 * cap);
      dx += toe.r * u * bell(u / 1.18) * (0.092 * cap - 0.05 * neck);
    }
    let closure = 0;
    for (const seam of seams) {
      const back = seam.z - z, u = x - seam.x + back * seam.slope;
      closure -= 0.60 * u * bell(u / (0.82 * seam.r)) * bell((back / seam.r - 1) / 1.85);
    }
    // The bake is weight-bearing. Preserve the contact patch and its tangent,
    // bringing out the contours only where the surface rolls away from it.
    const side = smooth((y / size - 0.012) / 0.024);
    pos[j] += side * (dx * (1 - smooth(y / (size * 0.13))) + detail * closure * (1 - smooth((y / size - 0.04) / 0.045))) / 1000;
    pos[j + 1] += side * dy * (1 - smooth(y / (size * 0.085))) / 1000;
  }
  shaped.set(mesh, { head, thickness, pos }); return pos;
}
