import { patch, P, rgb } from './patch.js';
import { wetted } from './wet.js';

// Rest-space millimetres stay attached to the skin through the toe break
// and compression. Perfusion and mottling adapted from Humanoit foot-skin.js
// (MIT). Charts fitted to this mesh, independent of the editor's native UVs.
const SKIN = {
  pars: /* glsl */`
  varying float vThick; uniform vec4 uToe[5], uRay[5], uKnuckle[5], uMess, uMess2; uniform float uFlush;
  float gMessMask = 0.;
  float bell(float t){ return exp(-t*t); }
  int toeAt(float x){ return x < -11. ? 0 : x < 5. ? 1 : x < 18. ? 2 : x < 31. ? 3 : 4; }
  // Nail centre (x,z), half width and projected half length. The little toes
  // slope down towards the floor so their free edges also wrap onto the tip.
  vec4 bed(float x){
    if (x < -11.) return vec4(-23.7, 210.4, 7.5, 5.35);
    if (x <   5.) return vec4(-2.85, 209.0, 4.32, 2.94);
    if (x <  18.) return vec4(10.35, 200.8, 3.97, 2.63);
    if (x <  31.) return vec4(22.55, 189.5, 3.42, 2.14);
    return vec4(36.2, 177.6, 2.87, 2.09);
  }`,
  color: /* glsl */`
  vec3 mm = vRest*1000.;
  float px = length(fwidth(mm))*.55;
  float fine = 1.-smoothstep(.23,.80,px);
  float bloom = vn(mm*.054)-.5, fleck = vn(mm*.305)-.5;
  float pores = (vn(mm*1.9)-.5)*fine;
  float nail = 0., relief = 0., pulse = 0.;
  float sole = 1.-smoothstep(4.,18.,mm.y);
  if (mm.y < 160.) {
    float ray = mm.z + .32*mm.x + .005*mm.x*mm.x;
    float digit = smoothstep(156.,190.,ray);
    float cap = smoothstep(187.,212.,ray + max(0.,15.-mm.y)*.76);
    float heel = bell((mm.z-11.)/24.)*bell((mm.y-22.)/20.);
    float bone = bell((mm.y - (mm.x<0.?75.:64.))/14.)*bell((mm.z-48.)/16.);
    float warm = .44*digit + .47*heel + .21*bone + .33*sole;
    float cloud = clamp(3.3*bloom-1.1*fleck,-1.,1.);
    float perfusion = clamp(.82+.28*warm+.09*cloud,.38,1.16);
    float band = cap*(.69+.40*(1.-smoothstep(6.,24.,mm.y)));
    vec3 blood = vec3(.079,-.094,-.119)*digit+vec3(.068,-.142,-.135)*band;
    pulse = smoothstep(0.,.003,vPress);
    diffuseColor.rgb *= exp((.78-.44*pulse)*perfusion*blood + warm*vec3(.04,-.14,-.105)
                          + cloud*vec3(.025,-.021,-.016));
    if (uFlush > .001) {
      float fArea = clamp(.24 + .76 * warm + .36 * cap, 0., 1.25);
      diffuseColor.rgb *= exp(uFlush * fArea * vec3(.095, -.165, -.185));
    }
    diffuseColor.rgb *= mix(vec3(1.),vec3(1.06,1.03,.98),pulse);
    // Low contrast subcutaneous colour follows the extensor fan.
    float vein = mm.x+6.+.26*(mm.z-105.)+3.*sin(.093*mm.z)+2.*bloom;
    float dorsal = smoothstep(25.,48.,mm.y)*bell((mm.z-109.)/29.);
    diffuseColor.rgb *= 1.+vec3(-.085,-.014,.022)*bell(vein/2.4)*dorsal;
    relief += .10*bell(vein/1.28)*dorsal;
    if (ray > 159.) {
      vec4 b = bed(mm.x);
      vec2 d = mm.xz-b.xy;
      float scale = b.z/4.35;
      d.x -= d.y*.075;
      // The chart is a vertical projection. Split dorsal from plantar skin at
      // mid-height of the toe, or the plate prints again under the pulp.
      float top = smoothstep(-.9, .9, mm.y - (2. + 1.2*b.z));
      vec2 uv = d/b.zw;
      uv.y += .092*uv.x*uv.x + .023*fleck;
      uv.x *= 1.+.09*uv.y;
      vec2 t = abs(uv);
      float edge = pow(dot(t*t,t),1./3.);
      float aa = clamp(px/b.w,.045,.34);
      nail = (1.-smoothstep(1.-aa,1.+aa,edge))*top;
      float rim = bell((edge-1.04)/.096)*top;
      float tip = smoothstep(.78-aa,.88+aa,uv.y+.05*fleck);
      float moon = 1.-smoothstep(.91,1.03,length(vec2(uv.x*1.55,(uv.y+1.29)*1.80)));
      vec3 plate = mix(vec3(.65,.309,.274),vec3(.84,.627,.49),max(tip,.38*moon));
      diffuseColor.rgb = mix(diffuseColor.rgb*(1.-.22*rim),plate,nail);
      // Two curved creases at the dorsal interphalangeal joint.
      float joint = d.y/scale + 11.3 + .067*(d.x/scale)*(d.x/scale) + .37*bloom;
      // Bending a toe draws the skin over the knuckle tight, and shuts it
      // like a book on the other side; lifting does the reverse at the ball.
      int k = toeAt(mm.x); vec4 bend = uToe[k], line = uRay[k], hinge = uKnuckle[k];
      float along = dot(mm.xz-line.xy,line.zw), far = 1.-smoothstep(.4,1.3,px);
      float tight = smoothstep(.10,.75,bend.x);
      float folds = (bell(joint/.54)+.55*bell((joint+1.65)/.46))*bell(d.x/b.z)*top*(1.-.9*tight);
      float under = smoothstep(1.5,-2.5,mm.y-hinge.z)*smoothstep(150.,162.,ray);
      float wave = .5*vn(vec3(mm.x*.45,mm.y*.5,float(k)*7.))-.25;
      float mid = along-hinge.x+wave, end = along-hinge.y+wave;
      float shut = smoothstep(.05,.7,bend.x)*(bell(mid/.42)+.6*bell((mid-2.5)/.34)+.5*bell((mid+2.3)/.34))
                 + smoothstep(.05,.5,bend.y)*(.8*bell(end/.36)+.35*bell((end-1.9)/.30));
      shut *= under;
      float hump = along+2.2*wave;
      float rolled = smoothstep(.08,.5,bend.z)*(1.-smoothstep(7.,13.,abs(hump-1.)))*smoothstep(12.,20.,mm.y)
                   * (.5+.5*sin(hump*2.05+1.2*sin(mm.x*.23+float(k))));
      float crease = folds+1.5*shut+.55*rolled;
      diffuseColor.rgb *= 1.-.102*folds;
      diffuseColor.rgb *= exp(-shut*vec3(.20,.52,.55)-rolled*vec3(.035,.085,.09));
      diffuseColor.rgb = mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.05,1.10,1.10),tight*top*bell((along-hinge.x)/5.)*(1.-nail));
      relief += (.095*nail-.068*rim-.10*crease)*far;
    }
  }
  diffuseColor.rgb *= 1.+.077*bloom+.065*fleck+.07*pores;
  if (uMess.w > .001) {
    float nM = vn(vRest * vec3(48., 44., 48.) + vec3(1.7, 0.3, 2.9));
    float reach = uMess2.x;
    float lowFoot = (1. - smoothstep(reach * .55, reach + .018 * (nM - .3), vRest.y)) * smoothstep(.005, .045, vRest.z + .015);
    float patchM = smoothstep(.18, .78, nM * .75 + (1. - smoothstep(0., .018, vRest.y)) * .55);
    gMessMask = clamp(lowFoot * patchM * uMess.w, 0., 1.);
    vec3 mCol = mix(diffuseColor.rgb * .62, uMess.rgb * 1.02, clamp(uMess2.y * (.45 + .55 * gMessMask), 0., .92));
    diffuseColor.rgb = mix(diffuseColor.rgb, mCol, gMessMask * (.38 + .56 * uMess2.y));
  }`,
  rough: /* glsl */`
  roughnessFactor = mix(.47 + .09*sole + .095*fleck + .065*pores - .04*pulse,
                        .34 + .055*fleck, nail);
  if (gMessMask > .01) roughnessFactor = mix(roughnessFactor, .065, gMessMask);`,
  normal: /* glsl */`
  normal = bumpN(-vViewPosition,normal,.001*(relief+(1.-nail)*(.043*pores+.036*fleck)));`,
  phys: 'material.specularColorBlended *= 1. + .40*nail + .85*gMessMask;',
};

// e-folding depth of red, green, blue in flesh, metres: red from the measured diffuse mean free path of skin (3.7 mm, Jensen 2001) up to what a torch
// through a finger suggests. An estimate, kept low.
export const FLESH = [.0050, .0016, .0010];
export const makeSkin = (U, veiled, back = 0, soak = null) => patch(P({
  color: veiled ? rgb(.72, .421, .35) : rgb(.69, .402, .315),
  roughness: .47, specularIntensity: .58, sheen: .13,
  sheenRoughness: .60, sheenColor: rgb(.88, .55, .41),
}), U, wetted({ dyn: true, sss: veiled ? [.30, .17, .13] : [.42, .18, .10], glow: FLESH, vert: { pars: 'attribute float aThick; varying float vThick;', main: 'vThick = aThick;' }, frag: SKIN, back, key: back ? 'skin-back' : 'skin' }, soak, 'skin'));
