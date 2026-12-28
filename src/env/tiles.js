import { Color, HemisphereLight } from 'three';
/** Daylight a half white floor throws back up: without it soles and the hollow of the foot are black. Add to the scene; reaches only what faces down. */
export const tileBounce = (k = 1.5) => new HemisphereLight(new Color(0), new Color().setRGB(1, 0.955, 0.90), k);
/**
 * Floor finish: glazed ceramic tiles laid as a chessboard, moving with the belt. Each tile sits a hair off level and is fired a touch
 * differently, its glaze is faintly wavy and rounds off into a sunk, matt joint. With fx/damp.js it also takes prints: a film of water
 * this thin breaks into beads, so it does not shine, it blurs and dulls the reflection, veils black glaze and greys white.
 */
export const tileFinish = (damp, { size = 0.150, joint = 0.0024, dark = [0.0085, 0.0088, 0.0098], light = [0.40, 0.392, 0.372] } = {}) => ({
  key: 'tiles' + JSON.stringify([size, joint, dark, light]), uniforms: { ...damp.uniforms },
  pars: /* glsl */`
  uniform sampler2D tDamp; uniform float uBelt, uTravel; uniform vec3 uSize;
  float h2(vec2 p){ vec3 q = fract(p.xyx*vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
  float v2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
  vec3 lamp(vec3 r, vec3 dir, float size){ return vec3(exp((max(dot(r, normalize(dir)), 0.) - 1.)/size)); }
  // chessboard averaged over the pixel (after Inigo Quilez), +1 light, -1 dark: far tiles melt into grey instead of moire
  float chess(vec2 s, vec2 w){ vec2 k = max(w/${size.toFixed(4)}*1.2, 1e-4), t = s/${size.toFixed(4)}; vec2 i = 2.*(abs(fract((t - .5*k)*.5) - .5) - abs(fract((t + .5*k)*.5) - .5))/k; return -clamp(i.x, -1., 1.)*clamp(i.y, -1., 1.); }
  // beads: one drop per cell of a jittered grid; xy = slope, z = cover. Its radius shrinks with the water that is left
  vec3 beads(vec2 p, float cell, float w){ vec2 q = p/cell, i = floor(q), best = vec2(0.); float cover = 0.;
    for (int k = 0; k < 9; k++) { vec2 o = vec2(float(k%3), float(k/3)) - 1., c = i + o; vec2 d = q - c - .5 - .7*(vec2(h2(c), h2(c + 17.3)) - .5); float r = (.24 + .36*h2(c + 5.1))*pow(clamp(w*(1.5 - h2(c + 9.7)), 0., 1.), .3333), l = length(d); if (l < r) { cover = 1. - smoothstep(r*.82, r, l); best = d/r; } }
    return vec3(best, cover); }`,
  shade: /* glsl */`
  { vec2 b = vR.xy/vR.w, st = vec2(vW.x, vW.z + uTravel), t = st/${size.toFixed(4)}, id = floor(t), f = fract(t) - .5; vec3 eye = normalize(vW - cameraPosition); float D = length(vW - cameraPosition), j = hh(gl_FragCoord.xy)*6.2831 + uTurn, px = max(length(dFdx(st)), length(dFdy(st)));
    // distance to the edge of the tile with slightly rounded corners, m
    vec2 e2 = .5 - abs(f); vec2 em = e2*${size.toFixed(4)} - ${(joint / 2).toFixed(5)}; float rc = .0022, edge = (em.x < rc && em.y < rc) ? rc - length(rc - em) : min(em.x, em.y);
    float tile = mix(smoothstep(-.5*px - .00012, .5*px + .00012, edge), .97, smoothstep(.004, .012, px)), black = .5 - .5*chess(st, vec2(length(vec2(dFdx(st.x), dFdy(st.x))), length(vec2(dFdx(st.y), dFdy(st.y))))), r1 = h2(id + 3.7), r2 = h2(id + 11.9), r3 = h2(id + 29.1);
    vec2 off = em.x < em.y ? vec2(sign(f.x), 0.) : vec2(0., sign(f.y)); float roll = exp(-max(edge, 0.)/.0011)*(1. - smoothstep(.0006, .0030, px));
    vec2 wave = vec2(v2(st*31. + id*7.) - .5, v2(st*31. + id*7. + 40.) - .5)*.0042 + (vec2(v2(st*190.), v2(st*190. + 9.)) - .5)*.0016*(1. - smoothstep(.0015, .005, px));
    vec2 slope = vec2(r1 - .5, r2 - .5)*.0050 + wave + off*roll*.55;
    // what the sole left
    vec2 q = vec2((vW.z + uBelt)/uSize.x, (vW.x - uSize.z)/uSize.y + .5); vec2 dm = q.y > 0. && q.y < 1. ? texture2D(tDamp, q).rg : vec2(0.); float w = dm.r, near = 1. - smoothstep(.00010, .00034, px);
    float grain = w > 0. ? v2(st*1500.)*.55 + v2(st*620.)*.45 : 0.;
    float film = smoothstep(0., .24, w - .34*(grain - .30)*mix(.35, 1., near))*smoothstep(.0, .045, w); vec3 bd = (near > 0. && w > .015) ? beads(st, .00105, clamp(w, 0., 1.)) : vec3(0.); bd.z *= near*smoothstep(.015, .09, w);
    float dew = .62*pow(clamp(dm.g/.40, 0., 1.), .667), haze = clamp(film*.90 + dew*(1. - film*.85), 0., 1.);      // beads keep their footing while they shrink: cover goes as volume^2/3
    // meniscus edge gradient: gives toe pads, ball and heel a crisp optical contour on bright white tiles as well as dark glaze
    vec2 men = vec2(0.); float edgeGlint = 0.;
    if (q.y > .005 && q.y < .995 && (w + dm.g) > .01) {
      vec2 stepQ = vec2(1./1280., 1./192.);
      float wR = texture2D(tDamp, q + vec2(stepQ.x, 0.)).r, wU = texture2D(tDamp, q + vec2(0., stepQ.y)).r;
      men = vec2(wU - w, wR - w); edgeGlint = clamp(length(men)*5.5, 0., 1.);
      slope += clamp(men*1.8, vec2(-.25), vec2(.25));
    }
    slope += bd.xy*bd.z*.48; vec3 nw = normalize(vec3(-slope.x, 1., -slope.y)), flatR = vec3(eye.x, -eye.y, eye.z), rr = reflect(eye, nw); rr.y = max(rr.y, .02); rr = normalize(rr);
    float L = 0., n = 0.; float d0 = texture2D(tReflD, b).r; if (d0 < 1.) { L += hitAt(b, d0); n += 1.; }
    for (int i = 0; i < 8; i++) { float r = sqrt((float(i) + .5)/8.)*.020, a = float(i)*2.39996 + j; vec2 p = b + vec2(cos(a)*.6, sin(a)*1.4)*r; float d = texture2D(tReflD, p).r; if (d < 1.) { L += hitAt(p, d); n += 1.; } }
    vec3 reflCol;
    if (n > 0.) {
      L /= n;
      vec4 p0 = uVP*vec4(vW + flatR*max(L, .02), 1.), p1 = uVP*vec4(vW + rr*max(L, .02), 1.); b += clamp((p1.xy/p1.w - p0.xy/p0.w)*.5, -.2, .2);
      float rad = clamp(mix(.0075 + .004*r3, .095, haze)*L/(D + L)*uFoc, .0004, .065); vec3 acc = vec3(0.);
      for (int i = 0; i < 16; i++) { float r = sqrt((float(i) + .5)/16.), a = float(i)*2.39996 + j; vec2 o = vec2(cos(a)*.8, sin(a)*1.6)*r*rad, p = b + o; acc += texture2D(tReflD, p).r < 1. ? min(texture2D(tRefl, p).rgb, vec3(3.)) : softbox(normalize(rr + vec3(0., -o.y*.35, o.x*.35)))*.8 + vec3(.010, .012, .015); }
      reflCol = acc * (1. / 16.);
    } else { reflCol = softbox(rr)*.8 + vec3(.010, .012, .015); }
    float cosv = max(-dot(eye, nw), 0.), fres = .055 + .945*pow(1. - cosv, 5.), sh = getShadowMask(); vec3 lit = outgoingLight/max(diffuseColor.rgb, vec3(1e-4));
    vec3 glaze = mix(vec3(${light.join(', ')}), vec3(${dark.join(', ')}), black)*(1. + (r3 - .5)*.10)*(1. + .05*(v2(st*60.) - .5)), grout = tile < .999 ? vec3(.105, .100, .094)*(.8 + .4*v2(st*900.))*(1. - .45*haze) : vec3(0.);
    float sunk = mix(.45, 1., smoothstep(-${(joint / 2).toFixed(5)}, .0002, edge));
    // white glaze: AgX/sRGB compresses bright values, so wet micro-beads need stronger linear cool-slate contrast + crisp sheen break to read naturally on white ceramic
    float lightHaze = pow(haze, .62);
    vec3 wetLight = glaze*mix(vec3(.38, .44, .52), vec3(.62, .66, .71), dew*(1. - film*.85));
    vec3 wetDark = glaze + vec3(.0185, .0195, .0210);
    glaze = mix(glaze, mix(wetLight, wetDark, black), mix(lightHaze*.96, haze*.94, black));
    glaze += vec3(.036, .042, .052)*edgeGlint*(1. - .40*black)*(.45 + .55*fres);
    vec3 base = mix(grout*sunk, glaze, tile)*lit*mix(.58, 1., sh);
    // crisp dry sheen broken into matte haze + tiny glinting beads & meniscus rim over wet footprints, lit by active look's lamps
    float sheenBreak = mix(mix(1., .16, lightHaze), mix(1., .62, haze), black);
    vec3 beadSparkle = vec3(.92, .96, 1.)*uLampC*(bd.z*lamp(rr, uLamp, .0045)*1.5 + edgeGlint*lamp(rr, uLamp, .009)*1.25);
    vec3 spec = reflCol*fres*sheenBreak*mix(1.22, 1., black) + (lamp(rr, uLamp, mix(.0009, .024, haze*(1. - bd.z)))*uLampC*2.6 + lamp(rr, vec3(-1.1, 1., -1.6), .0018)*uBack)*mix(.25, 1., sh)*mix(.38, .08, lightHaze*(1. - bd.z)) + beadSparkle*mix(.35, 1., sh);
    outgoingLight = base + spec*tile; }`,
});
