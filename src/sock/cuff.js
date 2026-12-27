/**
 * How deep a knit band sinks into the leg. The band is a stretched hoop: tension T = modulus x strain, pressure p = T / r (Laplace), and the
 * flesh gives way by p w (1 - nu^2) / E. E is not the same all round: over the shin there is only skin on bone, behind it relaxed muscle and fat,
 * so the same band cuts deep into the calf and hardly marks the shin. What is pushed out from under the band wells up above it.
 *   band: {at: height m, width m, lip: how far above `at` the flesh wells up, girth: unstretched m, modulus: N/m of band width, soft, hard: kPa}
 * The moduli are middle values for relaxed tissue and rib knit, chosen for a pressure of about 15 mmHg. Estimates, not measurements of one leg.
 */
export function cuffBite(band, bind) {
  const ring = []; for (let i = 0; i < bind.length; i += 3) if (Math.abs(bind[i + 1] - band.at) < 0.005) ring.push([bind[i], bind[i + 2]]);
  const span = (k) => ring.reduce(([a, b], q) => [Math.min(a, q[k]), Math.max(b, q[k])], [9, -9]), [x0, x1] = span(0), [z0, z1] = span(1), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, edge = new Float32Array(48);
  for (const [x, z] of ring) { const k = Math.floor((Math.atan2(x - cx, z - cz) / (2 * Math.PI) + 0.5) * 48) % 48; edge[k] = Math.max(edge[k], Math.hypot(x - cx, z - cz)); }
  let girth = 0; for (let k = 0; k < 48; k++) { const a = edge[k], b = edge[(k + 1) % 48], c = Math.cos(2 * Math.PI / 48); girth += Math.sqrt(a * a + b * b - 2 * a * b * c); }
  const strain = girth / band.girth - 1, tension = band.modulus * strain, pressure = tension / (girth / (2 * Math.PI));
  const E = (x, z) => { const l = Math.hypot(x - cx, z - cz) || 1, front = (0.88 * (z - cz) - 0.47 * (x - cx)) / l, k = Math.max(0, front); return 1000 * (band.soft + (band.hard - band.soft) * k * k * k); };      // the bare face of the tibia looks forward and inward
  const depth = (x, z) => pressure * band.width * 0.80 / E(x, z), back = depth(cx, cz - 1), front = depth(cx - 0.47, cz + 0.88);
  return { strain, tension, pressure, back, front, girth, at: (x, y, z) => { const u = (y - band.at) / band.width, v = (y - band.at - band.lip) / 0.009; if (u * u > 9 && v * v > 9) return 0; const d = depth(x, z); return -d * Math.exp(-u * u) + 0.55 * d * Math.exp(-v * v); } };
}
