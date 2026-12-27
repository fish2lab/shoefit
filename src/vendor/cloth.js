// Adapted from three r188 examples/webgpu_compute_cloth.html, setupVerletGeometry,
// and bandinopla/three-simplecloth 0.0.6 SimpleCloth.ts (edge deduplication).
// MIT, see LICENSE.three and LICENSE.simplecloth. Numeric ids instead of GPU buffers.
export function clothGrid(cols, rows, add) {
  const springDefined = new Set();
  function addVerletSpring(A, B) {
    const hash = A + "-" + B, hash2 = B + "-" + A;
    if (springDefined.has(hash) || springDefined.has(hash2)) return;
    springDefined.add(hash);
    add(A, B);
  }
  const vertexColumns = Array.from({length:cols}, (_,x) =>
    Array.from({length:rows}, (_,y) => x * rows + y));
  for (let x=0; x<cols; x++) for (let y=0; y<rows; y++) {
    const vertex0 = vertexColumns[x][y];
    if (x > 0) addVerletSpring(vertex0, vertexColumns[x-1][y]);
    if (y > 0) addVerletSpring(vertex0, vertexColumns[x][y-1]);
    if (x > 0 && y > 0) addVerletSpring(vertex0, vertexColumns[x-1][y-1]);
    if (x > 0 && y < rows-1) addVerletSpring(vertex0, vertexColumns[x-1][y+1]);
  }
}

// Matthias Müller, Ten Minute Physics 14-cloth.html (MIT, LICENSE.physics).
// Vector helpers and solveStretching inner loop, split out to allow mixed
// compliance and unilateral bends, reporting pre-projection error for the gore.
function vecScale(a,anr, scale) {
  anr *= 3;
  a[anr++] *= scale;
  a[anr++] *= scale;
  a[anr]   *= scale;
}
function vecAdd(a,anr, b,bnr, scale = 1.0) {
  anr *= 3; bnr *= 3;
  a[anr++] += b[bnr++] * scale;
  a[anr++] += b[bnr++] * scale;
  a[anr]   += b[bnr] * scale;
}

function vecSetDiff(dst,dnr, a,anr, b,bnr, scale = 1.0) {
  dnr *= 3; anr *= 3; bnr *= 3;
  dst[dnr++] = (a[anr++] - b[bnr++]) * scale;
  dst[dnr++] = (a[anr++] - b[bnr++]) * scale;
  dst[dnr]   = (a[anr] - b[bnr]) * scale;
}

function vecLengthSquared(a,anr) {
  anr *= 3;
  let a0 = a[anr], a1 = a[anr + 1], a2 = a[anr + 2];
  return a0 * a0 + a1 * a1 + a2 * a2;
}

// solveStretching for one edge, with the vector helpers written out.
export function project(pos, invMass, id0, id1, restLen, alpha, bend) {
  const w0 = invMass[id0], w1 = invMass[id1], w = w0 + w1;
  if (w === 0) return 0;
  const a = id0 * 3, b = id1 * 3;
  let x = pos[a] - pos[b], y = pos[a + 1] - pos[b + 1], z = pos[a + 2] - pos[b + 2];
  const len = Math.sqrt(x * x + y * y + z * z);
  if (!len) return 0;
  const C = len - restLen;
  if (bend && C > 0) return 0;
  const k = 1 / len, s = -C / (w + alpha), s0 = s * w0, s1 = -s * w1;
  x *= k; y *= k; z *= k;
  pos[a] += x * s0; pos[a + 1] += y * s0; pos[a + 2] += z * s0;
  pos[b] += x * s1; pos[b + 1] += y * s1; pos[b + 2] += z * s1;
  return C;
}

// CPU translation of SimpleCloth.ts computeSpringForces + computeVertexForces.
// Accumulate both endpoints in one pass. The host supplies the kinematic
// position and limits permitted movement to the thickness of the knit.
export function springForces(pos, force, edges, lengths) {
  const stiffness = .2;
  force.fill(0);
  for (let i=0; i<lengths.length; i++) {
    const a = edges[2*i], b = edges[2*i+1];
    const dx = pos[b]-pos[a], dy = pos[b+1]-pos[a+1], dz = pos[b+2]-pos[a+2];
    const dist = Math.max(.000001,Math.sqrt(dx*dx + dy*dy + dz*dz));
    const scale = (dist-lengths[i])*stiffness*.5/dist;
    force[a] += dx*scale; force[b] -= dx*scale;
    force[a+1] += dy*scale; force[b+1] -= dy*scale;
    force[a+2] += dz*scale; force[b+2] -= dz*scale;
  }
}
