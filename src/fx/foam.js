import {
  Color, FloatType, LinearFilter, RGBAFormat, RepeatWrapping,
  ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Underside, underGLSL } from './underside.js';

/**
 * GPU viscoelastic soft-terrain solver (Memory Foam / Fine Sand / Thermal Melting Ice).
 * Uses Underside heightfield (mm above y = 0) to sculpt real 3D foot, 5-toe, and shoe-tread imprints:
 *   state.r  fast elastic indentation (mm, rebounds quickly)
 *   state.g  slow viscoelastic / plastic indentation (mm: ~7 s creep recovery in foam, permanent in sand, thermal melt pit in ice)
 *   state.b  volume-conserving displaced bulge rim pushed up around depressed zones (mm)
 *   state.a  thermal warmth / meltwater trace (0..1)
 */
const LENGTH = 2.2, WIDTH = 0.72, N = [1024, 320];
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

export const FOAM_MODES = {
  foam: { name: '记忆海绵', id: 0, padMm: 13.5, fastTau: 0.45, slowTau: 10.5, bulgeTau: 8.5, thermalTau: 11.0, pressRate: 22.0, bulgeGain: 0.52, meltMode: 0 },
  sand: { name: '细腻软沙', id: 1, padMm: 14.0, fastTau: 0.12, slowTau: 9999.0, bulgeTau: 9999.0, thermalTau: 60.0, pressRate: 26.0, bulgeGain: 0.62, meltMode: 0 },
  ice:  { name: '温感融冰', id: 2, padMm: 9.5,  fastTau: 0.25, slowTau: 14.0, bulgeTau: 3.0, thermalTau: 11.0, pressRate: 4.2, bulgeGain: 0.08, meltMode: 1 },
};

export class Foam {
  constructor(renderer, { center = 0, mode = 'foam' } = {}) {
    this.renderer = renderer;
    this.modeId = mode in FOAM_MODES ? mode : 'foam';
    const make = () => {
      const t = new WebGLRenderTarget(N[0], N[1], {
        type: FloatType, format: RGBAFormat,
        minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false,
      });
      t.texture.wrapS = RepeatWrapping;
      return t;
    };
    this.under = new Underside(renderer, { length: LENGTH, width: WIDTH, center, size: N });
    this.state = [make(), make()];
    this.wets = [{ value: 1 }, { value: 1 }];
    const cfg = FOAM_MODES[this.modeId];
    this.uniforms = {
      tFoam: { value: this.state[0].texture },
      uBelt: { value: 0 },
      uTravel: { value: 0 },
      uSize: { value: new Vector3(LENGTH, WIDTH, center) },
      uMode: { value: cfg.id },
      uPadMm: { value: cfg.padMm },
    };
    this.own = {
      ...this.uniforms,
      tState: { value: null },
      tSole: { value: this.under.target.texture },
      uDt: { value: 0 },
      uParams: { value: new Vector4(cfg.fastTau, cfg.slowTau, cfg.bulgeTau, cfg.pressRate) },
      uParams2: { value: new Vector4(cfg.bulgeGain, cfg.thermalTau, cfg.meltMode, 0) },
      uPoke: { value: new Vector4(0, 0, 0.032, 0) }, // worldX, worldZ, radius m, depth mm
    };
    this.poke = this.own.uPoke.value;

    this.pass = new FullScreenQuad(new ShaderMaterial({
      depthTest: false, depthWrite: false,
      vertexShader: VERT,
      uniforms: this.own,
      fragmentShader: /* glsl */`
        varying vec2 vUv;
        ${underGLSL}
        uniform sampler2D tState;
        uniform float uDt, uPadMm;
        uniform vec4 uParams, uParams2, uPoke;
        void main() {
          vec4 st = texture2D(tState, vUv);
          vec4 f = soleAt(vUv);
          // 4-neighbor sample for smooth viscoelastic lateral coupling & volume-conserving displaced bulge ring
          vec2 px = vec2(1.0 / ${N[0].toFixed(1)}, 1.0 / ${N[1].toFixed(1)});
          vec2 d2 = px * 3.5;
          vec4 sL = texture2D(tState, vUv - vec2(d2.x, 0.0));
          vec4 sR = texture2D(tState, vUv + vec2(d2.x, 0.0));
          vec4 sD = texture2D(tState, vUv - vec2(0.0, d2.y));
          vec4 sU = texture2D(tState, vUv + vec2(0.0, d2.y));
          float avgDep = 0.25 * ((sL.r + sL.g) + (sR.r + sR.g) + (sD.r + sD.g) + (sU.r + sU.g));
          float avgBulge = 0.25 * (sL.b + sR.b + sD.b + sU.b);

          // Penetration depth (mm) into the soft cushion (padMm tall above y = 0)
          float pen = clamp(uPadMm - f.r, 0.0, uPadMm);
          // Optional interactive finger press / trench drag via pointer
          if (uPoke.w > 0.01) {
            vec2 wp = vec2((vUv.y - 0.5) * uSize.y + uSize.z, along(vUv));
            vec2 dp = wp - uPoke.xy;
            float pokePen = uPoke.w * exp(-dot(dp, dp) / max(uPoke.z * uPoke.z, 1e-5));
            pen = max(pen, pokePen);
          }

          float fastTau = uParams.x, slowTau = uParams.y, bulgeTau = uParams.z, pressRate = uParams.w;
          float bulgeGain = uParams2.x, thermTau = uParams2.y, isIce = uParams2.z;

          float prevTot = st.r + st.g;
          // Separate indentation into fast elastic component + slow viscoelastic/memory component
          float targetFast = pen * (isIce > 0.5 ? 0.10 : (slowTau > 500.0 ? 0.05 : 0.28));
          float targetSlow = pen * (isIce > 0.5 ? 0.90 : (slowTau > 500.0 ? 0.95 : 0.72));

          // Loading: foam/sand compresses quickly; ice melts progressively under 31C foot contact!
          if (isIce > 0.5) {
            float touch = smoothstep(0.4, 3.0, pen);
            float meltAdd = touch * pressRate * (0.45 + 0.55 * clamp(pen / uPadMm, 0.0, 1.0)) * uDt;
            st.g = min(pen, st.g + meltAdd);
            st.r += (targetFast - st.r) * (1.0 - exp(-uDt / 0.08));
            // Refreeze slowly when foot is gone
            if (touch < 0.05) st.g *= exp(-uDt / slowTau);
            st.a = clamp(max(st.a * exp(-uDt / thermTau), touch * 0.95 + smoothstep(0.5, 4.5, st.g) * 0.65), 0.0, 1.0);
          } else {
            // Viscoelastic Kelvin-Voigt + Maxwell creep loading and recovery
            float loadK = 1.0 - exp(-uDt * pressRate);
            if (targetFast > st.r) st.r += (targetFast - st.r) * loadK;
            else st.r *= exp(-uDt / fastTau);

            if (targetSlow > st.g) st.g += (targetSlow - st.g) * (1.0 - exp(-uDt * (pressRate * 0.65)));
            else if (slowTau < 5000.0) st.g *= exp(-uDt / slowTau);

            // Slight lateral diffusion on memory foam recovery so edges soften organically as it rebounds
            if (slowTau < 5000.0 && pen < 0.2) {
              float avgSlow = 0.25 * (sL.g + sR.g + sD.g + sU.g);
              st.g = mix(st.g, avgSlow, clamp(uDt * 1.4, 0.0, 0.22));
            }
            float touch = smoothstep(0.6, 3.2, pen);
            st.a = max(st.a * exp(-uDt / thermTau), touch);
          }

          // Volume-conserving displaced bulge rim around the sinking foot/toes/heel!
          float curTot = st.r + st.g;
          float edgePush = max(0.0, avgDep - curTot);
          float newPress = max(0.0, curTot - prevTot);
          float targetBulge = clamp(edgePush * bulgeGain * 1.65, 0.0, 5.0);
          if (pen > 1.2) {
            // Directly beneath the sole, squash any old bulge down
            st.b *= exp(-uDt * 18.0);
          } else {
            st.b = max(st.b, mix(st.b, targetBulge, 1.0 - exp(-uDt * 9.0)));
            st.b = mix(st.b, avgBulge, clamp(uDt * 2.5, 0.0, 0.25));
            if (bulgeTau < 5000.0) st.b *= exp(-uDt / bulgeTau);
            else st.b += newPress * 0.0;
          }

          // Clear wrapping seam far behind the walker so belt loops cleanly
          if (abs(along(vUv)) > 0.5 * uSize.x - 0.12) st = vec4(0.0);
          gl_FragColor = max(st, 0.0);
        }
      `,
    }));
    this.clear();
  }

  setMode(mode) {
    const cfg = FOAM_MODES[mode] || FOAM_MODES.foam;
    this.modeId = mode in FOAM_MODES ? mode : 'foam';
    this.uniforms.uMode.value = cfg.id;
    this.uniforms.uPadMm.value = cfg.padMm;
    this.own.uParams.value.set(cfg.fastTau, cfg.slowTau, cfg.bulgeTau, cfg.pressRate);
    this.own.uParams2.value.set(cfg.bulgeGain, cfg.thermalTau, cfg.meltMode, 0);
    this.clear();
    return cfg;
  }

  clear() {
    const { renderer: r } = this, was = r.getRenderTarget(), c = r.getClearColor(new Color()), a = r.getClearAlpha();
    r.setClearColor(0, 0);
    for (const t of this.state) { r.setRenderTarget(t); r.clear(); }
    r.setRenderTarget(was); r.setClearColor(c, a);
  }

  wade(legs) {
    this.under.wade(legs, this.wets);
  }

  update(dt, belt) {
    const { renderer: r, state, own, uniforms: u } = this;
    const was = r.getRenderTarget(), ac = r.autoClear;
    u.uTravel.value = belt;
    u.uBelt.value = ((belt % LENGTH) + LENGTH) % LENGTH;
    this.under.render();
    r.autoClear = false;
    own.uDt.value = Math.min(Math.max(dt, 0), 0.05);
    own.tState.value = state[0].texture;
    r.setRenderTarget(state[1]);
    this.pass.render(r);
    state.reverse();
    u.tFoam.value = state[0].texture;
    r.setRenderTarget(was);
    r.autoClear = ac;
  }

  dispose() {
    this.under.dispose();
    for (const t of this.state) t.dispose();
    this.pass.material.dispose();
    this.pass.dispose();
  }
}
