import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshStandardMaterial,
  TorusGeometry, Vector3,
} from 'three';
import { bendWeight } from '../foot/layer.js';
import { patch, P, rgb } from '../materials/patch.js';

/**
 * Procedural Transparent Crinkled Plastic Rain-Cover Bag (透明塑料雨套 + 橡皮筋束口).
 * Inspired by rain-puddle street photos: a glossy translucent polyethylene bag enveloping
 * the shoe and lower calf, cinched tightly by a colored rubber band at y ~ 0.255 m with a
 * flared pleated plastic cuff above, bending cleanly with the leg's own uLeg + toBend!
 */
const RAINBAG_FRAG = {
  pars: /* glsl */`
    uniform float uShoeFog, uFogBuild, uFogTime;
    float rbH(vec2 p){ vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
    float rbN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(rbH(i), rbH(i+vec2(1.,0.)), f.x), mix(rbH(i+vec2(0.,1.)), rbH(i+1.), f.x), f.y); }
    // Sharp crumpled polyethylene crease facets + vertical pleat folds near the rubber band cinch
    float crinkle(vec3 r){
      vec2 p = vec2(atan(r.x, r.z - .06), r.y*12.);
      float f1 = abs(rbN(p*vec2(5.0, 2.5)) - .5)*2.;
      float f2 = abs(rbN(p*vec2(10., 6.0) + 4.3) - .5)*2.;
      float pleat = sin(p.x*16. + r.y*14.)*exp(-pow((r.y - .255)/.045, 2.));
      return (1. - f1)*.55 + (1. - f2)*.30 + pleat*.22;
    }
    // Subtle clear convex water beads on PE film: returns (slope.x, slope.y, mask)
    vec3 rbDrops(vec2 p, float scale){
      vec2 q = p*scale, i = floor(q), f = fract(q) - .5;
      float rnd = rbH(i + scale);
      if (rnd < .80) return vec3(0.);
      vec2 c = (vec2(rbH(i + 3.1), rbH(i + 17.7)) - .5)*.52;
      float rad = .09 + .14*rbH(i + 9.4);
      vec2 d = (f - c)/rad;
      float r2 = dot(d, d);
      if (r2 > 1.) return vec3(0.);
      return vec3(d, 1. - smoothstep(.78, 1., sqrt(r2)));
    }
    float gCr, gMist;`,
  color: /* glsl */`
    gCr = crinkle(vRest);
    // Strict thermodynamic containment: warm vapor is sealed BELOW the rubber band (y < 0.256 m) and condenses onto the inner plastic wall; ZERO mist above the band!
    {
      float sealed = smoothstep(.025, .085, vRest.y) * (1. - smoothstep(.232, .256, vRest.y));
      float ang = atan(vRest.x, vRest.z - .06);
      float cloud = .38 + .62 * rbN(vec2(ang * 3.8, vRest.y * 18. - uFogTime * 0.025));
      float streak = .70 + .30 * rbN(vec2(ang * 19., vRest.y * 5.5 - uFogTime * 0.05));
      float beads = .60 + .40 * rbN(vec2(ang * 40., vRest.y * 175.));
      float lvl = clamp(uShoeFog * (0.35 + 0.90 * uFogBuild), 0.0, 1.3);
      gMist = clamp(sealed * cloud * streak * beads * lvl * 0.65, 0.0, 0.85);
    }
    diffuseColor.rgb = vec3(.90, .93, .97);`,
  rough: 'roughnessFactor = mix(mix(.045, .18, gCr), .44, gMist);',
  normal: /* glsl */`
    normal = bumpN(-vViewPosition, normal, gCr*.0011 + gMist * (rbN(vRest.xz * 260. + vRest.y * 180.) - .5) * .00028);`,
  end: /* glsl */`
    {
      vec3 Vv = normalize(vViewPosition);
      vec3 Nv = normalize(normal);
      float ndv = abs(dot(Nv, Vv));
      float fres = pow(1. - ndv, 2.8);
      vec3 wv = inverseTransformDirection(Vv, viewMatrix);
      vec3 wn = inverseTransformDirection(Nv, viewMatrix);
      // Clear exterior rain beads + inner trapped condensation beads tilt local reflection normal
      vec2 cylUv = vec2(atan(vRest.x, vRest.z - .06)*0.08, vRest.y);
      vec3 d1 = rbDrops(cylUv, 130.), d2 = rbDrops(cylUv + .31, 210.);
      vec3 dr = d1.z > d2.z ? d1 : d2;
      float dropMask = dr.z * smoothstep(.255, .025, vRest.y);
      vec3 dn = normalize(wn + vec3(dr.x, dr.y, 0.) * dropMask * 0.55);
      vec3 wr = reflect(-wv, dn);
      float sharp = mix(1.0, 0.45, gMist);
      float sp1 = pow(max(dot(wr, normalize(vec3(.28, .92, .22))), 0.), mix(110., 200., dropMask) * sharp)*2.5;
      float sp2 = pow(max(dot(wr, normalize(vec3(.34, .12, .93))), 0.), 65. * sharp)*1.40;
      float sp3 = pow(max(dot(wr, normalize(vec3(-.65, .55, -.52))), 0.), 45.)*0.85;
      float dropEdge = dropMask * smoothstep(.45, .95, length(dr.xy)) * 0.28;
      // Trapped inner condensation mist strictly bounded inside the sealed bag chamber below the rubber band
      vec3 sheen = vec3(.94, .97, 1.0)*(fres*.78 + sp1 + sp2 + sp3 + dropEdge);
      vec3 mistCol = vec3(.91, .94, .97) * gMist * (0.48 + 0.52 * fres);
      outgoingLight = outgoingLight*.20 + vec3(.86, .90, .95)*(.06 + .28*fres + .14*gCr*fres) + mistCol + sheen;
      diffuseColor.a = clamp(.09 + .58*fres + .12*gCr*fres + gMist*.54 + clamp(sp1 + sp2, 0., 1.)*.48 + dropEdge*.42, .08, .92);
    }`,
};

/** Build a crinkled plastic rain-cover mesh wrapping the baked sock/foot + Mary Jane shoe up to mid-calf. */
export function buildRainBag(head, U, mtpZ, side = 1) {
  const q = head.meshes.sockThin;
  const cols = q.cols, rows = q.rows, P0 = q.pos, N0 = q.nrm, W0 = q.w;
  const CINCH_Y = 0.258, TOP_Y = 0.315;

  // Find row range from toes up to TOP_Y (sockThin rows run from top of thigh down to toes!)
  const keepRows = [];
  for (let r = 0; r < rows; r++) {
    let meanY = 0;
    for (let c = 0; c < cols; c++) meanY += P0[(r * cols + c) * 3 + 1];
    meanY /= cols;
    if (meanY <= TOP_Y) keepRows.push(r);
  }
  const R = keepRows.length;
  const nV = R * cols;
  const pos = new Float32Array(nV * 3);
  const nrm = new Float32Array(nV * 3);
  const aS = new Float32Array(nV);

  // Measure cinch-row center & radius for the elastic rubber band
  let bandCx = 0, bandCz = 0, bandR = 0, bandCnt = 0;

  for (let ri = 0; ri < R; ri++) {
    const r = keepRows[ri];
    // Compute ring centroid
    let cx = 0, cy = 0, cz = 0;
    for (let c = 0; c < cols; c++) {
      const k = (r * cols + c) * 3;
      cx += P0[k]; cy += P0[k + 1]; cz += P0[k + 2];
    }
    cx /= cols; cy /= cols; cz /= cols;

    for (let c = 0; c < cols; c++) {
      const srcI = r * cols + c;
      const k = srcI * 3;
      const dstI = ri * cols + c;
      const o = dstI * 3;
      const x = P0[k], y = P0[k + 1], z = P0[k + 2];
      const ang = Math.atan2(x - cx, z - cz);

      // Soft polyethylene bag profile: hugs the Mary Jane shoe closely without boxy overhang,
      // drapes softly around the ankle, cinches tightly under the rubber band at CINCH_Y, then flares into a pleated cuff!
      const isFoot = Math.max(0, 1 - y / 0.105);
      const nearCinch = Math.exp(-(((y - CINCH_Y) / 0.020) ** 2));
      const aboveCinch = Math.max(0, (y - CINCH_Y) / (TOP_Y - CINCH_Y));
      const billow = 0.0115 * (1 - nearCinch) * Math.sin(Math.min(1, y / CINCH_Y) * Math.PI);
      const flare = 0.030 * aboveCinch * aboveCinch;
      const shoePad = 0.0085 * isFoot;
      // Subtle crinkled pleat waves around the circumference
      const pleat = (0.0020 * Math.sin(ang * 9 + y * 28) + 0.0014 * Math.cos(ang * 15 - y * 42)) * (0.35 + 0.65 * (1 - nearCinch) + 1.15 * aboveCinch);
      const out = shoePad + billow + flare + pleat + 0.0022;

      // Push radially outward from ring centroid (keep sole bottom just above y = 0.001)
      let dx = x - cx, dz = z - cz;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl; dz /= dl;
      const nx = N0[k], ny = N0[k + 1], nz = N0[k + 2];

      pos[o] = x + dx * out;
      pos[o + 1] = Math.max(0.0015, y + (isFoot > 0.3 && ny < -0.3 ? -0.002 : ny * out * 0.38));
      pos[o + 2] = z + dz * out + (z > 0.145 ? 0.011 * isFoot : z < 0.03 ? -0.005 * isFoot : 0);
      nrm[o] = nx; nrm[o + 1] = ny; nrm[o + 2] = nz;

      // Match rigid-calf GPU skinning (aS = 2 + thigh weight above y = 0.17) and toe-break below!
      aS[dstI] = y >= 0.17 ? 2 + W0[srcI * 4] : Math.max(bendWeight(pos[o + 2], mtpZ), W0[srcI * 4] + W0[srcI * 4 + 1]);

      if (Math.abs(y - CINCH_Y) < 0.005) {
        bandCx += pos[o]; bandCz += pos[o + 2];
        bandR += Math.hypot(pos[o] - cx, pos[o + 2] - cz);
        bandCnt++;
      }
    }
  }

  // Build triangle index & smooth vertex normals
  const idx = [];
  for (let ri = 0; ri < R - 1; ri++) {
    for (let c = 0; c < cols; c++) {
      const cn = (c + 1) % cols;
      const a = ri * cols + c, b = ri * cols + cn;
      const d = (ri + 1) * cols + c, e = (ri + 1) * cols + cn;
      idx.push(a, b, e, a, e, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nrm, 3));
  g.setAttribute('aS', new BufferAttribute(aS, 1));
  g.setIndex(idx);
  g.computeVertexNormals();

  const mat = patch(
    P({
      color: rgb(0.92, 0.95, 0.98), roughness: 0.09, metalness: 0.02,
      clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, depthWrite: false, side: DoubleSide,
    }),
    U,
    { key: 'rainbag-pvc', frag: RAINBAG_FRAG },
  );
  const bagMesh = new Mesh(g, mat);
  bagMesh.frustumCulled = false;
  bagMesh.castShadow = false;
  bagMesh.receiveShadow = true;
  bagMesh.renderOrder = 5;

  // Colorful elastic rubber band cinching the bag at CINCH_Y!
  const rBand = bandCnt ? (bandR / bandCnt) + 0.001 : 0.044;
  const cxB = bandCnt ? bandCx / bandCnt : 0;
  const czB = bandCnt ? bandCz / bandCnt : 0.02;
  const bandGeo = new TorusGeometry(rBand, 0.0022, 10, 42);
  bandGeo.rotateX(Math.PI / 2);
  bandGeo.translate(cxB, CINCH_Y, czB);
  const bCount = bandGeo.attributes.position.count;
  const bS = new Float32Array(bCount).fill(2.0); // shin-driven GPU skinning!
  bandGeo.setAttribute('aS', new BufferAttribute(bS, 1));
  const bandColor = side > 0 ? rgb(0.86, 0.72, 0.24) : rgb(0.90, 0.42, 0.56);
  const bandMat = patch(new MeshStandardMaterial({ color: bandColor, roughness: 0.55, metalness: 0.05 }), U, { key: 'rainbag-band' });
  const bandMesh = new Mesh(bandGeo, bandMat);
  bandMesh.frustumCulled = false;
  bandMesh.castShadow = false;
  bandMesh.renderOrder = 6;

  return [bagMesh, bandMesh];
}
