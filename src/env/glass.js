import { BoxGeometry, Color, CustomBlending, DirectionalLight, Group, Mesh, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial } from 'three';
import { underGLSL } from '../fx/underside.js';
import { ROOM, roomGLSL } from './looks.js';

/**
 * A pane to stand on, looked at from below. What fx/damp.js knows is drawn on its upper face: breath of the skin clouds the glass around the sole, and where skin touches there is
 * no air between them, so that patch is clear and its edge catches the light. A foot that has gone leaves the clouded print behind.
 */
export function glassFloor(damp, { size = 1.3 } = {}) {
  const mesh = new Group(), u = { ...ROOM, ...damp.uniforms, tSole: { value: damp.under.target.texture }, uFlesh: { value: 1 } }, under = new DirectionalLight(new Color().setRGB(1, 0.96, 0.92), 2.5); under.position.set(1.3, -0.95, 0.9);
  const mat = new ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: 2, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`varying vec3 vW; ${underGLSL} uniform sampler2D tDamp; uniform float uFlesh; ${roomGLSL}
      float h2(vec2 p){ vec3 q = fract(p.xyx*vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
      float v2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
      void main(){
        vec3 eye = normalize(vW - cameraPosition), up = vec3(0., -sign(eye.y), 0.); float c = max(abs(eye.y), .02), F = .04 + .96*pow(1. - c, 5.);
        vec2 p = vW.xz - eye.xz/(sign(eye.y)*c)*vW.y;      // on the upper face, y = 0
        vec2 q = vec2((p.y + uBelt)/uSize.x, (p.x - uSize.z)/uSize.y + .5); float inside = step(0., q.y)*step(q.y, 1.); vec2 d = texture2D(tDamp, q).rg*inside; vec4 f = inside > 0. ? soleAt(q) : vec4(1000., 0., 0., 0.); float gap = f.r;
        float px = max(fwidth(p.x), fwidth(p.y)), fine = 1. - smoothstep(.0002, .0009, px), grain = mix(.5, v2(p*2300.)*.6 + v2(p*900.)*.4, fine), touch = uFlesh > 0. ? smoothstep(2., 26., f.a + (grain - .5)*8.*step(1., f.a)) : 1. - smoothstep(.7, 1.5, gap);
        float film = smoothstep(.04, .55, d.r + (grain - .5)*.5*step(.01, d.r)), dew = smoothstep(.0, .5, d.g + (grain - .5)*.12*step(.01, d.g)), fog = max(film*.55, dew*.50)*(1. - touch)*(1. - uFlesh*smoothstep(0., 2., f.a));
        float rim = touch*(1. - touch)*4., pushed = smoothstep(1., 1.6, gap)*(1. - smoothstep(1.8, 5.5, gap)); vec3 light = uRoom > 0. ? roomAt(vec3(0., 1., 0.), 5.)*1.3 : vec3(.20, .215, .235);
        vec3 col = light*fog*(.75 + .5*grain) + vec3(1., .97, .93)*rim*mix(.05, .012, uFlesh), r = reflect(eye, up); float a = fog*.62 + rim*mix(.22, .05, uFlesh);
        col += F*(uRoom > 0. ? roomAt(r, 3.) : vec3(.020, .024, .030) + vec3(.5, .56, .64)*exp(-pow((atan(r.z, r.x) - .6)/.30, 2.))*smoothstep(.12, .3, abs(r.y))*(1. - smoothstep(.5, .75, abs(r.y))));
        a += F + .035;
        // skin pressed against the glass gives up its blood to what lies around it
        float press = touch*uFlesh*(.30 + .70*smoothstep(15., 120., f.a))*.40; vec3 lum = uRoom > 0. ? light*1.25 : vec3(.50, .48, .46); col = mix(col, vec3(1., .85, .71)*lum, press); a = mix(a, 1., press); a += pushed*uFlesh*.13; col += vec3(.34, .075, .05)*lum*pushed*uFlesh*.13;
        col += vec3(.010, .022, .018)*(.4 + .6/c)*.16;      // iron in the glass
        float smear = v2(vec2(dot(p, vec2(.8, .6))*14., dot(p, vec2(-.6, .8))*160.)), dust = smoothstep(.93, 1., v2(p*700.))*fine; col += light*(smear*smear*smear*.016 + dust*.07);
        gl_FragColor = vec4(col, min(a, 1.)); }`,
  });
  const pane = new Mesh(new PlaneGeometry(size, size), mat), steel = new MeshStandardMaterial({ color: new Color().setRGB(0.10, 0.098, 0.095), metalness: 0.9, roughness: 0.36 }), bars = []; pane.rotation.x = -Math.PI / 2; pane.position.y = -0.0018; pane.renderOrder = 5; mesh.add(pane, under);
  const k = 0.035, e = size / 2 + k / 2; for (const [w, d, x, z] of [[size + 2 * k, k, 0, e], [size + 2 * k, k, 0, -e], [k, size, e, 0], [k, size, -e, 0]]) { const o = new Mesh(new BoxGeometry(w, 0.05, d), steel); o.position.set(x, -0.024, z); bars.push(o); mesh.add(o); }
  return { mesh, /** 1 skin, 0 what hides it */ set flesh(v) { u.uFlesh.value = v; }, foc: { value: 3 }, glow: { value: 1 }, dispose() { mesh.removeFromParent(); mat.dispose(); steel.dispose(); under.dispose(); pane.geometry.dispose(); for (const o of bars) o.geometry.dispose(); } };
}
