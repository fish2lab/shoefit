/** Floor finish for fx/water.js: matt stone, darker and shinier where it is damp, a rippling mirror where water stands. */
export const wetFinish = (water) => ({
  key: 'wet', uniforms: water.uniforms,
  pars: /* glsl */`
  uniform sampler2D tPond, tWave, tFilm; uniform float uBelt, uTravel; uniform vec4 uWater;
  float h2(vec2 p){ vec3 q = fract(p.xyx*vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
  float v2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
  vec2 onFloor(vec3 w){ return vec2((w.z + uBelt)/uWater.x, (w.x - uWater.z)/uWater.y + .5); }
  // surface height in mm: waves plus the rounded lip water keeps at the edge of a puddle
  float surf(vec2 q){ float d = texture2D(tPond, q).r; return texture2D(tWave, q).r + .55*smoothstep(0., .9, d); }
  vec3 lamp(vec3 r, vec3 dir, float size){ float c = max(dot(r, normalize(dir)), 0.); return vec3(exp((c - 1.)/size)); }`,
  shade: /* glsl */`
  { vec2 b = vR.xy/vR.w, q = onFloor(vW); vec3 eye = normalize(vW - cameraPosition), flatR = vec3(eye.x, -eye.y, eye.z); float D = length(vW - cameraPosition), j = hh(gl_FragCoord.xy)*6.2831 + uTurn;
    float depth = texture2D(tPond, q).r, pool = smoothstep(.02, .35, depth), film = min(texture2D(tFilm, q).r/12., 1.)*(1. - pool); vec2 st = vec2(vW.z + uTravel, vW.x);      // belt coordinates, m
    // the stone itself: broad tone, fine grain, a few pits that hold damp longer
    float tone = v2(st*7.)*.5 + v2(st*23.)*.3 + v2(st*71.)*.2, grain = v2(st*520.)*.6 + v2(st*1300.)*.4, px = fwidth(st.x*520.); grain = mix(grain, .5, clamp(px*1.2, 0., 1.));
    float halo = smoothstep(.0, .02, texture2D(tPond, q + vec2(.004, 0.)).r + texture2D(tPond, q - vec2(.004, 0.)).r + texture2D(tPond, q + vec2(0., .006)).r + texture2D(tPond, q - vec2(0., .006)).r);
    film = smoothstep(.10, .55, film + (grain - .5)*.25*step(.02, film)); float damp = max(max(pool, film*.92), halo*.75);
    vec2 e = vec2(1./768., 1./512.); vec2 slope = vec2(0.); float curve = 0.;
    if (pool > .001) {
      float sC = texture2D(tWave, q).r + .55*smoothstep(0., .9, depth);
      float sR = surf(q + vec2(e.x, 0.)), sL = surf(q - vec2(e.x, 0.)), sU = surf(q + vec2(0., e.y)), sD = surf(q - vec2(0., e.y));
      slope = vec2(sR - sL, sU - sD)*.5*uWater.w*pool;
      curve = sR + sL + sU + sD - 4.*sC;
    }
    vec2 rough = (vec2(v2(st*410.), v2(st*410. + 9.)) - .5)*(1. - clamp(px, 0., 1.)); slope += rough*mix(.05, .02, damp)*(1. - pool);
    vec3 nw = normalize(vec3(-slope.y, 1., -slope.x)), rr = reflect(eye, nw); rr.y = max(rr.y, .03); rr = normalize(rr);
    float L = 0., n = 0.; float d0 = texture2D(tReflD, b).r; if (d0 < 1.) { L += hitAt(b, d0); n += 1.; }
    for (int i = 0; i < 8; i++) { float r = sqrt((float(i) + .5)/8.)*.030, a = float(i)*2.39996 + j; vec2 p = b + vec2(cos(a)*.6, sin(a)*1.4)*r; float d = texture2D(tReflD, p).r; if (d < 1.) { L += hitAt(p, d); n += 1.; } }
    vec3 skyFill = vec3(.062, .080, .108)*exp(-3.4*rr.y);
    vec3 reflCol;
    if (n > 0.) {
      L /= n;
      // the mirror image is the real scene seen from below the floor: move the lookup to where the bent ray lands
      vec4 p0 = uVP*vec4(vW + flatR*max(L, .02), 1.), p1 = uVP*vec4(vW + rr*max(L, .02), 1.); b += (p1.xy/p1.w - p0.xy/p0.w)*.5;
      float rad = clamp(mix(.16, .006, damp)*L/(D + L)*uFoc, mix(.004, .0005, damp), .07); vec3 acc = vec3(0.);
      for (int i = 0; i < 16; i++) { float r = sqrt((float(i) + .5)/16.), a = float(i)*2.39996 + j; vec2 o = vec2(cos(a)*.75, sin(a)*1.9)*r*rad, p = b + o; acc += texture2D(tReflD, p).r < 1. ? min(texture2D(tRefl, p).rgb, vec3(mix(.5, 4., damp))) : softbox(normalize(rr + vec3(0., -o.y*.35, o.x*.35))) + skyFill; }
      reflCol = acc * (1. / 16.);
    } else { reflCol = softbox(rr) + skyFill; }
    float cosv = max(-dot(eye, nw), 0.), fres = mix(.05 + .30*pow(1. - cosv, 5.), .20 + .80*pow(1. - cosv, 4.), damp);
    float sh = getShadowMask(), light = uRoom > 0. ? 1. : 1. + 1.9*smoothstep(-.55, .32, vW.x);
    vec3 stone = diffuseColor.rgb*(.60 + .70*tone + .22*(grain - .5))*mix(1.9, .45, damp); stone *= 1. + clamp(-curve*2.2, -.5, 1.6)*pool;      // crests focus light on the bottom
    vec3 glint = lamp(rr, uLamp, .0012)*vec3(3.2, 3., 2.8)*uLampC + lamp(rr, vec3(-1.1, 1., -1.6), .0025)*vec3(1.1, 1.3, 1.6)*uBack;
    outgoingLight = stone*light*mix(uShade, uSun, sh) + reflCol*fres*mix(.72, 1., sh) + glint*damp*mix(.25, 1., sh)*.5; }`,
});
