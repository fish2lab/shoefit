import { BoxGeometry, Color, Group, Mesh, MeshPhysicalMaterial, PlaneGeometry, ShaderMaterial, Vector2, Vector4 } from 'three';
import { planar, planarGLSL } from './planar.js';

const MAX_DROPS = 16;

/**
 * A real mirror: float glass with silver on its back. The eye gets a stack of images, not one:
 *   0  off the front of the glass, a few percent, more at a glancing angle
 *   1  through the glass, off the silver and out again: the picture. It leaves the glass 2 t tan(theta') further along than image 0
 *   2  the same light turned back once more by the front face: the faint ghost beside bright things
 * Every image is a ray from its own exit point, followed into the reflection by its depth, so the offsets grow with angle and shrink with
 * distance as they should. The glass absorbs along the path (iron: greenish), the ground bevel bends the view and splits its colours.
 * Also supports interactive refractive sliding liquid droplets (`splash`) and subtle lower-edge warm steam mist (`uMirrorMist`),
 * both clearable by the hairdryer tool (`setBlow`).
 */
export function makeMirror({ width = 0.90, height = 0.62, glass = 0.005, bevel = 0.016, size = [1600, 900], frame = true } = {}) {
  const drops = []; // { x, y, y0, r, col:[3], op, vy, life }
  const dropPos = Array.from({ length: MAX_DROPS }, () => new Vector4(0, 0, 0, 0)); // x, y, r, trailTopY
  const dropCol = Array.from({ length: MAX_DROPS }, () => new Vector4(1, 1, 1, 0)); // r, g, b, opacity
  const blow = new Vector4(0, 0, 0.12, 0); // x, y, rad, strength

  const plane = planar(new PlaneGeometry(width, height), { size, clipBias: 0.0002, seesAll: true }), group = new Group();
  const u = {
    ...plane.uniforms,
    uHalf: { value: new Vector2(width / 2, height / 2) },
    uDropCount: { value: 0 },
    uDropPos: { value: dropPos },
    uDropCol: { value: dropCol },
    uMirrorMist: { value: 0 },
    uMirrorBlow: { value: blow },
  };
  plane.mesh.material = new ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 vW; varying vec2 vP; varying vec3 vN, vT, vB; void main(){ vP = position.xy; vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*vec3(0., 0., 1.)); vT = normalize(mat3(modelMatrix)*vec3(1., 0., 0.)); vB = cross(vN, vT); gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`varying vec3 vW, vN, vT, vB; varying vec2 vP; uniform vec2 uHalf; uniform int uDropCount; uniform vec4 uDropPos[${MAX_DROPS}], uDropCol[${MAX_DROPS}]; uniform float uMirrorMist; uniform vec4 uMirrorBlow; ${planarGLSL}
      const float IOR = 1.52, T = ${glass.toFixed(5)};
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + 1.), f.x), f.y); }
      float fresnel(float c){ float s = sqrt(max(0., 1. - c*c))/IOR, k = sqrt(1. - s*s), a = (c - IOR*k)/(c + IOR*k), b = (IOR*c - k)/(IOR*c + k); return .5*(a*a + b*b); }
      // the dim room on the camera's side, where no geometry stands: two long soft boxes and a floor glow
      vec3 room(vec3 r){ if (uRoom > 0.) return roomAt(r, 0.); float az = atan(r.z, r.x); return vec3(.012, .0135, .016) + vec3(.80, .86, 1.)*.34*smoothstep(.42, .60, r.y)*(1. - smoothstep(.80, .98, r.y))*exp(-pow((az - .35)/.55, 2.)) + vec3(1., .92, .84)*.10*exp(-pow((az + .9)/.16, 2.))*smoothstep(.05, .2, r.y); }
      // the reflection was drawn for this screen only: a ray that leaves it fades into the room and does not drag the last pixel along
      vec3 along(vec3 from, vec3 dir, float L){ vec4 p = uVP*vec4(from + dir*L, 1.); vec2 q = p.xy/p.w*.5 + .5, b = clamp(q, .001, .999), over = abs(q - b); vec3 far = room(dir); return texture2D(tReflD, b).r < 1. ? mix(min(texture2D(tRefl, b).rgb, vec3(12.)), far, p.w > 0. ? smoothstep(0., .03, max(over.x, over.y)) : 1.) : far; }
      void main(){
        vec3 eye = normalize(vW - cameraPosition); vec2 m = uHalf - abs(vP); float in0 = min(m.x, m.y), cut = 1. - smoothstep(${(bevel - 0.0006).toFixed(5)}, ${bevel.toFixed(5)}, in0); vec3 out0 = m.x < m.y ? vT*sign(vP.x) : vB*sign(vP.y);
        vec3 front = normalize(vN + out0*.115*cut);
        // Interactive refractive droplets & slender gravity trails clinging to the mirror glass (smooth C1 lens dome, zero bottom notch!)
        vec2 dropGrad = vec2(0.); float dropMask = 0., trailMask = 0., dropEdge = 0., dropShade = 0.; vec3 dropTint = vec3(1.); float dropOp = 0.;
        if (uDropCount > 0) {
          for (int i = 0; i < ${MAX_DROPS}; i++) {
            if (i >= uDropCount) break;
            vec4 dp = uDropPos[i], dc = uDropCol[i];
            if (dp.z <= 1e-4) continue;
            vec2 off = vP - dp.xy;
            // Smooth continuous teardrop aspect: slightly plump bottom, gently tapered top
            float yScale = mix(1.06, 0.72, smoothstep(-dp.z, dp.z * 1.4, off.y));
            float xScale = mix(0.95, 1.24, smoothstep(-dp.z * 0.3, dp.z * 1.3, off.y));
            vec2 el = vec2(off.x * xScale, off.y * yScale) / dp.z;
            float r2 = dot(el, el);
            if (r2 < 1.15) {
              float d = sqrt(r2);
              float cov = smoothstep(1.02, .76, d);
              float dome = sqrt(max(0., 1. - min(r2, 1.)));
              if (cov > dropMask) { dropMask = cov; dropTint = dc.rgb; dropOp = dc.a; }
              dropEdge = max(dropEdge, smoothstep(.55, .94, d) * cov);
              dropShade = max(dropShade, smoothstep(.15, -.75, el.y) * smoothstep(.35, .92, d) * cov);
              dropGrad += el * (0.28 + 0.38 * (1. - dome)) * cov;
            }
            // Slender glistening wet trail left above a sliding droplet
            if (dp.w > dp.y + dp.z * .6 && vP.y > dp.y && vP.y < dp.w) {
              float ty = clamp((vP.y - dp.y) / max(dp.w - dp.y, 1e-4), 0., 1.);
              float tw = dp.z * mix(.34, .12, ty);
              float dx = abs(vP.x - dp.x) / max(tw, 1e-4);
              if (dx < 1.1) {
                float tc = smoothstep(1.02, .40, dx) * (1. - ty * .75);
                if (tc > trailMask) { trailMask = tc; if (dropMask < .05) { dropTint = dc.rgb; dropOp = dc.a * .50; } }
                dropGrad.x += sign(vP.x - dp.x) * dx * tc * .14;
              }
            }
          }
          float wetGlass = max(dropMask, trailMask * .55);
          if (wetGlass > .005) front = normalize(front + vT * dropGrad.x + vB * dropGrad.y);
        }
        float c = max(-dot(eye, front), .02), F = fresnel(c), st = sqrt(max(0., 1. - c*c))/IOR, ct = sqrt(1. - st*st), thick = T*mix(1., .35 + .65*in0/${bevel.toFixed(5)}, cut);
        vec3 R = reflect(eye, vN), Rf = reflect(eye, front); vec3 slip = eye - vN*dot(eye, vN); float sl = length(slip); slip = sl > 1e-4 ? slip/sl : vec3(0.); float shift = 2.*thick*st/ct;
        // how far off the picture is along this ray, from the depth of the mirror image
        vec4 p = uVP*vec4(vW + R*.6, 1.); vec2 b = clamp(p.xy/p.w*.5 + .5, .002, .998); float L = .6; for (int i = 0; i < 3; i++) { float d = texture2D(tReflD, b).r; if (d < 1.) L = hitAt(b, d); p = uVP*vec4(vW + slip*shift + R*L, 1.); b = clamp(p.xy/p.w*.5 + .5, .002, .998); }
        vec3 pass = exp(-vec3(9.5, 3.6, 6.4)*(2.*thick/ct)), silver = vec3(.955, .960, .945), col = F*along(vW, Rf, L);
        vec3 Rmain = max(dropMask, trailMask) > .01 ? normalize(mix(R, Rf, clamp(dropMask * .92 + trailMask * .45, 0., 1.))) : R;
        // through the ground edge the two faces are not parallel: the ray is turned by (n - 1) times twice the wedge, a little more in blue
        vec3 one; if (cut > .01) { for (int k = 0; k < 3; k++) { float n = IOR - .012 + .012*float(k); vec3 d = normalize(Rmain + out0*cut*.115*2.*(n - 1.)*1.6); one[k] = along(vW + slip*shift, d, L)[k]; } } else one = along(vW + slip*shift, Rmain, L);
        col += (1. - F)*(1. - F)*silver*pass*one + (1. - F)*(1. - F)*F*silver*silver*pass*pass*along(vW + slip*shift*2., cut > .01 ? Rf : Rmain, L);
        // Subtle warm breath/steam mist rising along the lower glass near warm bare/wet feet (cleared locally by hairdryer!)
        if (uMirrorMist > .004) {
          float lowH = 1. - smoothstep(-uHalf.y + .01, -uHalf.y + .26, vP.y);
          float nM = .55 * n2(vP * 11. + vec2(1.7, 2.3)) + .45 * n2(vP * 29. - vec2(.8, 4.1));
          float blowClear = uMirrorBlow.w > .01 ? smoothstep(uMirrorBlow.z * .35, uMirrorBlow.z, length(vP - uMirrorBlow.xy)) : 1.;
          float mist = clamp(lowH * smoothstep(.22, .82, nM + .22) * uMirrorMist * blowClear * (1. - dropMask * .85), 0., .58);
          col = mix(col, mix(col * .62 + vec3(.14, .16, .18), vec3(.78, .82, .86), .38), mist);
        }
        // Glossy glass-bead specular catchlights, crisp meniscus refraction & translucent liquid tint on mirror droplets
        if (dropMask > .01 || trailMask > .01) {
          float dm = max(dropMask, trailMask * .48);
          vec3 L1 = normalize(vec3(.28, .92, .30));
          float sp = pow(max(dot(Rf, L1), 0.), 240.) * 5.2 + pow(max(dot(Rf, normalize(vec3(-.5, .6, .6))), 0.), 110.) * 1.4;
          col *= 1. - dropShade * .26;
          col = mix(col, mix(col * .62, dropTint * .96, .52 + .38 * dropOp), dm * dropOp * .42);
          col += vec3(1., .995, .985) * (sp * dm + dropEdge * .16);
        }
        // what lies on the glass: a breath of dust and old wiping strokes, seen only against the dark and at a slant
        float dust = smoothstep(.72, 1., n2(vP*2400.))*.55 + smoothstep(.80, 1., n2(vP*900. + 7.))*.45, wipe = n2(vec2(dot(vP, vec2(.92, .39))*22., dot(vP, vec2(-.39, .92))*340.)); col += vec3(.95, .98, 1.)*(dust*.010 + wipe*wipe*.0035)*(.35 + 1.8*pow(1. - c, 2.));
        col += vec3(.75, .95, .88)*.05*(1. - smoothstep(.0, .0010, in0)) + vec3(.8, .9, .9)*.018*exp(-pow((in0 - ${bevel.toFixed(5)})/.0005, 2.));
        gl_FragColor = vec4(col, 1.); }` });
  group.add(plane.mesh); const glassy = new MeshPhysicalMaterial({ color: new Color().setRGB(0.05, 0.13, 0.10), roughness: 0.12, specularIntensity: 1 }), back = new Mesh(new BoxGeometry(width, height, glass), glassy); back.position.z = -glass / 2 - 0.0002; back.castShadow = true; group.add(back);
  const steel = new MeshPhysicalMaterial({ color: new Color().setRGB(0.045, 0.042, 0.040), metalness: 0.85, roughness: 0.34 }), bars = []; if (frame) { const k = 0.009, d = 0.024; for (const [w, h, x, y] of [[width + 2 * k, k, 0, height / 2 + k / 2], [width + 2 * k, k, 0, -height / 2 - k / 2], [k, height, width / 2 + k / 2, 0], [k, height, -width / 2 - k / 2, 0]]) { const o = new Mesh(new BoxGeometry(w, h, d), steel); o.position.set(x, y, -d / 2 + 0.003); o.castShadow = o.receiveShadow = true; bars.push(o); group.add(o); } }

  const syncDrops = () => {
    const n = Math.min(MAX_DROPS, drops.length);
    u.uDropCount.value = n;
    for (let i = 0; i < n; i++) {
      const d = drops[i];
      dropPos[i].set(d.x, d.y, d.r, d.y0);
      dropCol[i].set(d.col[0], d.col[1], d.col[2], d.op);
    }
  };
  const splash = (x, y, col = [0.985, 0.968, 0.925], op = 0.78, r = 0.0065, slump = 0.54) => {
    const hw = width / 2 - 0.025, hh = height / 2 - 0.025;
    const cx = Math.max(-hw, Math.min(hw, x)), cy = Math.max(-hh, Math.min(hh, y));
    const rr = Math.min(0.0085, Math.max(0.0038, r));
    if (drops.length >= MAX_DROPS) drops.shift();
    drops.push({ x: cx, y: cy, y0: cy, r: rr, col: col.slice(), op, slump, vy: 0.003 + 0.014 * slump, age: 0 });
    // Spawn 3-4 delicate realistic splash micro-beads scattered around impact!
    for (let k = 0; k < 4 && drops.length < MAX_DROPS; k++) {
      const ang = (k * 1.57 + Math.random() * 1.1), dist = rr * (1.8 + Math.random() * 2.6);
      const sx = Math.max(-hw, Math.min(hw, cx + Math.cos(ang) * dist));
      const sy = Math.max(-hh, Math.min(hh, cy + Math.sin(ang) * dist));
      drops.push({ x: sx, y: sy, y0: sy, r: rr * (0.28 + Math.random() * 0.28), col: col.slice(), op: op * 0.85, slump, vy: 0.0005 + 0.003 * slump, age: 0 });
    }
    syncDrops();
  };
  const setBlow = (x, y, on) => { blow.set(x, y, 0.13, on ? 1 : 0); };
  const clearDrops = () => { drops.length = 0; u.uMirrorMist.value = 0; syncDrops(); };
  const update = (dt, { mist = 0, drying = false } = {}) => {
    const h = Math.min(Math.max(dt, 1e-4), 0.05);
    const isDrying = drying || blow.w > 0.5;
    const targetMist = isDrying ? 0 : mist;
    u.uMirrorMist.value += (targetMist - u.uMirrorMist.value) * Math.min(1, h * (isDrying ? 2.4 : 0.45));
    if (!drops.length) return;
    const minY = -height / 2 + 0.018;
    let keep = 0;
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      d.age += h;
      if (d.r > 0.0045 && d.y > minY) {
        const creep = d.vy * Math.exp(-d.age * 0.14);
        d.y = Math.max(minY, d.y - creep * h);
      }
      if (isDrying && blow.w > 0.5 && Math.hypot(d.x - blow.x, d.y - blow.y) < blow.z) {
        d.r -= h * 0.024;
        d.op = Math.max(0, d.op - h * 1.2);
      }
      if (d.r > 0.0015 && d.op > 0.03) drops[keep++] = d;
    }
    drops.length = keep;
    syncDrops();
  };

  return { group, plane, height, width, splash, setBlow, clearDrops, update, get dropCount() { return drops.length; }, dispose() { group.removeFromParent(); plane.mesh.geometry.dispose(); plane.mesh.material.dispose(); plane.mesh.dispose(); back.geometry.dispose(); glassy.dispose(); steel.dispose(); for (const o of bars) o.geometry.dispose(); } };
}
