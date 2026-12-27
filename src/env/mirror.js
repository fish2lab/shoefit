import { BoxGeometry, Color, Group, Mesh, MeshPhysicalMaterial, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { planar, planarGLSL } from './planar.js';
/**
 * A real mirror: float glass with silver on its back. The eye gets a stack of images, not one:
 *   0  off the front of the glass, a few percent, more at a glancing angle
 *   1  through the glass, off the silver and out again: the picture. It leaves the glass 2 t tan(theta') further along than image 0
 *   2  the same light turned back once more by the front face: the faint ghost beside bright things
 * Every image is a ray from its own exit point, followed into the reflection by its depth, so the offsets grow with angle and shrink with
 * distance as they should. The glass absorbs along the path (iron: greenish), the ground bevel bends the view and splits its colours.
 */
export function makeMirror({ width = 0.90, height = 0.62, glass = 0.005, bevel = 0.016, size = [1600, 900], frame = true } = {}) {
  const plane = planar(new PlaneGeometry(width, height), { size, clipBias: 0.0002, seesAll: true }), group = new Group(), u = { ...plane.uniforms, uHalf: { value: new Vector2(width / 2, height / 2) } };
  plane.mesh.material = new ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 vW; varying vec2 vP; varying vec3 vN, vT, vB; void main(){ vP = position.xy; vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*vec3(0., 0., 1.)); vT = normalize(mat3(modelMatrix)*vec3(1., 0., 0.)); vB = cross(vN, vT); gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`varying vec3 vW, vN, vT, vB; varying vec2 vP; uniform vec2 uHalf; ${planarGLSL}
      const float IOR = 1.52, T = ${glass.toFixed(5)};
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + 1.), f.x), f.y); }
      float fresnel(float c){ float s = sqrt(max(0., 1. - c*c))/IOR, k = sqrt(1. - s*s), a = (c - IOR*k)/(c + IOR*k), b = (IOR*c - k)/(IOR*c + k); return .5*(a*a + b*b); }
      // the dim room on the camera's side, where no geometry stands: two long soft boxes and a floor glow
      vec3 room(vec3 r){ if (uRoom > 0.) return roomAt(r, 0.); float az = atan(r.z, r.x); return vec3(.012, .0135, .016) + vec3(.80, .86, 1.)*.34*smoothstep(.42, .60, r.y)*(1. - smoothstep(.80, .98, r.y))*exp(-pow((az - .35)/.55, 2.)) + vec3(1., .92, .84)*.10*exp(-pow((az + .9)/.16, 2.))*smoothstep(.05, .2, r.y); }
      // the reflection was drawn for this screen only: a ray that leaves it fades into the room and does not drag the last pixel along
      vec3 along(vec3 from, vec3 dir, float L){ vec4 p = uVP*vec4(from + dir*L, 1.); vec2 q = p.xy/p.w*.5 + .5, b = clamp(q, .001, .999), over = abs(q - b); vec3 far = room(dir); return texture2D(tReflD, b).r < 1. ? mix(min(texture2D(tRefl, b).rgb, vec3(12.)), far, p.w > 0. ? smoothstep(0., .03, max(over.x, over.y)) : 1.) : far; }
      void main(){
        vec3 eye = normalize(vW - cameraPosition); vec2 m = uHalf - abs(vP); float in0 = min(m.x, m.y), cut = 1. - smoothstep(${(bevel - 0.0006).toFixed(5)}, ${bevel.toFixed(5)}, in0); vec3 out0 = m.x < m.y ? vT*sign(vP.x) : vB*sign(vP.y);
        vec3 front = normalize(vN + out0*.115*cut); float c = max(-dot(eye, front), .02), F = fresnel(c), st = sqrt(max(0., 1. - c*c))/IOR, ct = sqrt(1. - st*st), thick = T*mix(1., .35 + .65*in0/${bevel.toFixed(5)}, cut);
        vec3 R = reflect(eye, vN), Rf = reflect(eye, front); vec3 slip = eye - vN*dot(eye, vN); float sl = length(slip); slip = sl > 1e-4 ? slip/sl : vec3(0.); float shift = 2.*thick*st/ct;
        // how far off the picture is along this ray, from the depth of the mirror image
        vec4 p = uVP*vec4(vW + R*.6, 1.); vec2 b = clamp(p.xy/p.w*.5 + .5, .002, .998); float L = .6; for (int i = 0; i < 3; i++) { float d = texture2D(tReflD, b).r; if (d < 1.) L = hitAt(b, d); p = uVP*vec4(vW + slip*shift + R*L, 1.); b = clamp(p.xy/p.w*.5 + .5, .002, .998); }
        vec3 pass = exp(-vec3(9.5, 3.6, 6.4)*(2.*thick/ct)), silver = vec3(.955, .960, .945), col = F*along(vW, Rf, L);
        // through the ground edge the two faces are not parallel: the ray is turned by (n - 1) times twice the wedge, a little more in blue
        vec3 one; if (cut > .01) { for (int k = 0; k < 3; k++) { float n = IOR - .012 + .012*float(k); vec3 d = normalize(R + out0*cut*.115*2.*(n - 1.)*1.6); one[k] = along(vW + slip*shift, d, L)[k]; } } else one = along(vW + slip*shift, R, L);
        col += (1. - F)*(1. - F)*silver*pass*one + (1. - F)*(1. - F)*F*silver*silver*pass*pass*along(vW + slip*shift*2., cut > .01 ? Rf : R, L);
        // what lies on the glass: a breath of dust and old wiping strokes, seen only against the dark and at a slant
        float dust = smoothstep(.72, 1., n2(vP*2400.))*.55 + smoothstep(.80, 1., n2(vP*900. + 7.))*.45, wipe = n2(vec2(dot(vP, vec2(.92, .39))*22., dot(vP, vec2(-.39, .92))*340.)); col += vec3(.95, .98, 1.)*(dust*.010 + wipe*wipe*.0035)*(.35 + 1.8*pow(1. - c, 2.));
        col += vec3(.75, .95, .88)*.05*(1. - smoothstep(.0, .0010, in0)) + vec3(.8, .9, .9)*.018*exp(-pow((in0 - ${bevel.toFixed(5)})/.0005, 2.));
        gl_FragColor = vec4(col, 1.); }` });
  group.add(plane.mesh); const glassy = new MeshPhysicalMaterial({ color: new Color().setRGB(0.05, 0.13, 0.10), roughness: 0.12, specularIntensity: 1 }), back = new Mesh(new BoxGeometry(width, height, glass), glassy); back.position.z = -glass / 2 - 0.0002; back.castShadow = true; group.add(back);
  const steel = new MeshPhysicalMaterial({ color: new Color().setRGB(0.045, 0.042, 0.040), metalness: 0.85, roughness: 0.34 }), bars = []; if (frame) { const k = 0.009, d = 0.024; for (const [w, h, x, y] of [[width + 2 * k, k, 0, height / 2 + k / 2], [width + 2 * k, k, 0, -height / 2 - k / 2], [k, height, width / 2 + k / 2, 0], [k, height, -width / 2 - k / 2, 0]]) { const o = new Mesh(new BoxGeometry(w, h, d), steel); o.position.set(x, y, -d / 2 + 0.003); o.castShadow = o.receiveShadow = true; bars.push(o); group.add(o); } }
  return { group, plane, height, dispose() { group.removeFromParent(); plane.mesh.geometry.dispose(); plane.mesh.material.dispose(); plane.mesh.dispose(); back.geometry.dispose(); glassy.dispose(); steel.dispose(); for (const o of bars) o.geometry.dispose(); } };
}
