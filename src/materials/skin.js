import { patch, P, rgb } from './patch.js';

const SKIN = {
  color: /* glsl */`
  { vec3 r = vRest; float n = vn(r*55.)*.6 + vn(r*170.)*.4;
    float warm = smoothstep(.195,.235,r.z)*.75 + exp(-dot(r-vec3(0.,.02,-.004),r-vec3(0.,.02,-.004))/.0011)*.8 + exp(-pow((r.y-.082)/.02,2.))*smoothstep(.022,.040,abs(r.x+.008))*.55 + smoothstep(.40,.46,r.y)*.35 + exp(-pow((r.y-.004)/.010,2.))*.6;
    vec3 c = diffuseColor.rgb * mix(.88, 1.07, n);
    c = mix(c, c*vec3(1.0,.74,.70), clamp(warm*(.7+.6*n),0.,1.)*.62);
    float pr = clamp(vPress/.0030, 0., 1.);
    c = mix(c, c*vec3(1.0,.74,.70), smoothstep(.02,.5,pr)*.45); c = mix(c, c*vec3(1.08,1.06,1.0), smoothstep(.55,1.,pr)*.6);
    float vein = smoothstep(.56,.5,abs(vn(vec3(r.x*70.,r.y*26.,r.z*26.)+vn(r*60.)*1.4)-.5)+.5)*smoothstep(.05,.08,r.y)*(1.-smoothstep(.12,.17,r.y)); c = mix(c, c*vec3(.90,.97,1.02), vein*.22);
    diffuseColor.rgb = c; }`,
  rough: 'roughnessFactor *= mix(.88, 1.12, vn(vRest*420.));',
  normal: 'normal = bumpN(-vViewPosition, normal, vn(vRest*900.)*.00005 + vn(vRest*2200.)*.000018);',
};

export const makeSkin = (U, veiled, back = 0) => patch(P({ color: veiled ? rgb(0.72, 0.430, 0.365) : rgb(0.70, 0.435, 0.355), roughness: 0.50, specularIntensity: 0.5, sheen: 0.25, sheenRoughness: 0.5, sheenColor: rgb(0.9, 0.6, 0.5) }), U, { dyn: true, sss: veiled ? [0.30, 0.17, 0.13] : [0.40, 0.16, 0.10], frag: SKIN, back, key: back ? 'skin-back' : 'skin' });
