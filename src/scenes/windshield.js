import {
  AdditiveBlending, BoxGeometry, Color, DoubleSide, FloatType, Group, HalfFloatType,
  LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  OrthographicCamera, PlaneGeometry, PointLight, RGBAFormat, Scene, ShaderMaterial,
  SphereGeometry, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Leg } from '../foot/leg.js';
import { VERT_PARS } from '../materials/patch.js';

const TILT = 0.48;                           // rad (~27.5 deg slant back overhead like a real car windshield)
const GLASS_POS = new Vector3(0, 0.28, 0.165);
const GLASS_W = 1.25, GLASS_H = 0.82;
const MIST_N = [512, 384];
const QUAD_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const cams = {
  cabin:   { name: '车内视角', from: [0.02, 0.04, -1.24], at: [0.0, 0.255, 0.16] },
  outside: { name: '窗外透视', from: [0.06, 0.56, 1.00],  at: [0.0, 0.285, 0.16] },
  macro:   { name: '雾痕特写', from: [0.32, 0.16, -0.58], at: [0.01, 0.285, 0.16] },
};

/** Build nighttime city traffic outside the windshield (red taillights, overpass, traffic signals, bokeh). */
function makeNightTraffic() {
  const g = new Group();

  // Elevated highway overpass silhouette spanning across the night horizon
  const bridge = new Mesh(
    new BoxGeometry(12, 0.28, 0.5),
    new MeshBasicMaterial({ color: new Color().setRGB(0.015, 0.016, 0.022) }),
  );
  bridge.position.set(0, 0.66, 3.8);
  bridge.userData.noAO = true;
  g.add(bridge);

  // Two dark car rear silhouettes stopped ahead in traffic
  const carMat = new MeshBasicMaterial({ color: new Color().setRGB(0.012, 0.013, 0.018) });
  for (const [cx, cy, cz, w, h] of [[0.72, -0.10, 2.25, 1.05, 0.68], [-0.88, -0.05, 2.65, 1.02, 0.66]]) {
    const car = new Mesh(new BoxGeometry(w, h, 0.4), carMat);
    car.position.set(cx, cy, cz);
    car.userData.noAO = true;
    g.add(car);
  }

  // Soft additive bokeh glow sprites for intense crimson brake lights, streetlamps, traffic lights, distant signs
  const glowMat = (rgb, boost = 1) => new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uCol: { value: new Color().setRGB(rgb[0] * boost, rgb[1] * boost, rgb[2] * boost) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */`
      uniform vec3 uCol; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2. - 1.; float r = length(p); if (r > 1.) discard;
        // Soft photographic bokeh disc with gentle bright core & outer halo
        float disc = smoothstep(1., .32, r) * .45 + exp(-r * r * 6.5) * 1.15;
        gl_FragColor = vec4(uCol * disc, disc);
      }`,
  });

  const addGlow = (x, y, z, sx, sy, rgb, boost = 1) => {
    const m = new Mesh(new PlaneGeometry(sx, sy), glowMat(rgb, boost));
    m.position.set(x, y, z);
    m.rotation.y = Math.PI; // face -Z toward cabin camera
    m.userData.noAO = true;
    g.add(m);
  };

  // Right-hand car intense crimson brake lights placed squarely in the lower-right glass beside the ankle!
  addGlow(0.24, 0.16, 1.35, 0.42, 0.28, [1.0, 0.02, 0.04], 4.5);
  addGlow(0.24, 0.16, 1.34, 0.16, 0.10, [1.0, 0.34, 0.22], 5.2);
  addGlow(0.46, 0.15, 1.45, 0.34, 0.22, [1.0, 0.02, 0.05], 3.4);

  // Left-hand car brake lights & pale rear reverse glow visible on the left side of the windshield!
  addGlow(-0.28, 0.18, 1.55, 0.38, 0.24, [1.0, 0.03, 0.05], 3.6);
  addGlow(-0.46, 0.17, 1.60, 0.28, 0.20, [1.0, 0.04, 0.06], 2.4);
  addGlow(-0.37, 0.17, 1.58, 0.14, 0.08, [0.96, 0.90, 0.76], 1.9);

  // Warm golden streetlamp / headlight glare right behind the pressed toes (backlights mist!)
  addGlow(0.03, 0.33, 1.65, 0.56, 0.40, [1.0, 0.84, 0.48], 2.2);
  addGlow(0.03, 0.33, 1.60, 0.18, 0.15, [1.0, 0.96, 0.82], 2.8);

  // Horizontal pair of red traffic signals mounted along the highway overpass
  addGlow(-0.20, 0.39, 2.0, 0.10, 0.10, [1.0, 0.06, 0.05], 3.5);
  addGlow(-0.12, 0.39, 2.0, 0.10, 0.10, [1.0, 0.06, 0.05], 3.5);

  // Distant yellow sign & scattered city bokeh lights
  addGlow(-0.36, 0.35, 2.2, 0.12, 0.12, [1.0, 0.76, 0.12], 2.8);
  addGlow(0.32, 0.40, 2.2, 0.14, 0.12, [0.85, 0.92, 1.0], 1.7);
  addGlow(-0.26, 0.46, 2.4, 0.15, 0.13, [1.0, 0.74, 0.42], 1.6);
  addGlow(0.20, 0.47, 2.4, 0.14, 0.12, [0.90, 0.95, 1.0], 1.5);

  // Dark matte car dashboard silhouette tucked low below the windshield base
  const dash = new Mesh(
    new BoxGeometry(1.7, 0.14, 0.36),
    new MeshBasicMaterial({ color: new Color().setRGB(0.008, 0.006, 0.009) }),
  );
  dash.position.set(0, -0.10, 0.32);
  dash.rotation.x = 0.12;
  dash.userData.noAO = true;
  g.add(dash);

  // Dim windshield A-pillar frames on far left & right
  const pilMat = new MeshStandardMaterial({ color: new Color().setRGB(0.018, 0.016, 0.020), roughness: 0.82 });
  for (const s of [-1, 1]) {
    const pil = new Mesh(new BoxGeometry(0.075, 0.95, 0.08), pilMat);
    pil.position.set(s * 0.62, 0.30, 0.20);
    pil.rotation.x = -TILT;
    pil.rotation.z = s * 0.08;
    pil.userData.noAO = true;
    g.add(pil);
  }

  return g;
}

/** Custom reclining foot pose pressing both soles/toes gently against the slanted windshield. */
class GlassPressMotion {
  constructor(side, baseZ) {
    this.side = side;
    this.baseZ = baseZ;
    this.t = 0;
    this.yaw = -side * 0.045;
    this.felt = new Vector3(0, -9.8, 0);
    this.shank = 0;
    this.thigh = 0;
  }
  update(dt) { this.t += dt; }
  open() { return 0; }
  root(leg) {
    // Rotate foot by -(pi/2 + TILT) around X:
    //   sole normal (0,-1,0) -> (0, +sin(TILT), +cos(TILT)) = flush outward against glass!
    //   toes (0,0,+1)        -> (0, +cos(TILT), -sin(TILT)) = pointing UP along the slanted windshield!
    const sway = Math.sin(this.t * 0.85 + (this.side > 0 ? 0 : 1.4)) * 0.026;
    const press = Math.sin(this.t * 1.1 + (this.side > 0 ? 0.5 : 2.1)) * 0.003;
    const rx = -(Math.PI * 0.5 + TILT) + sway;
    const y = 0.162 + press * 0.4;
    const z = this.baseZ + press;
    const m = new Matrix4()
      .makeTranslation(0, y, z)
      .multiply(new Matrix4().makeRotationX(rx));
    // Angle shin DOWN and BACK toward the passenger seat (-Y, -Z) well below the cabin POV lens!
    this.shank = -2.38 + sway * 0.35;
    this.thigh = -2.55;
    return { m, beta: 0.10 + Math.max(0, Math.sin(this.t * 0.7 + this.side)) * 0.06 };
  }
}

/**
 * Night Car Windshield Scene (`夜车前窗`).
 * Two feet pressed side-by-side against a slanted slightly smudged car windshield at night,
 * with live GPU condensation halos & damp toe-print smears illuminated by exterior crimson taillights & streetlamps.
 */
export default {
  id: 'windshield', name: '夜车前窗', cams, cam: 'cabin',
  panel: ['shoe-off'], under: true,
  state: { shoe: 'none', foot: 'thick', toes: 'rest', phase: 0 },
  create({ stage, head, S }) {
    const { renderer } = stage;
    const legs = [new Leg(head, 1), new Leg(head, -1)];
    const traffic = makeNightTraffic();

    // Dedicated night-car lighting: warm crimson taillight glow from ahead-right + warm streetlamp backlight from above-ahead
    const redGlow = new PointLight(0xff1a2e, 2.2, 2.8, 1.4);
    redGlow.position.set(0.32, 0.10, 0.55);
    const redLow = new PointLight(0xff2845, 1.15, 2.2, 1.5);
    redLow.position.set(-0.28, 0.06, 0.48);
    const lampTop = new PointLight(0xffe1a8, 1.65, 3.2, 1.2);
    lampTop.position.set(0.04, 0.58, 0.52);

    // Dummy minimal dark floor for Stage.dress()
    const floorMesh = new Mesh(new PlaneGeometry(0.1, 0.1), new MeshBasicMaterial({ visible: false }));
    const floor = { mesh: floorMesh, foc: { value: 3 }, glow: { value: 0 }, dispose() { floorMesh.geometry.dispose(); floorMesh.material.dispose(); } };

    // Glass plane basis (origin = GLASS_POS, tilted by -TILT around X so top leans back toward -Z cabin)
    const glassMat4 = new Matrix4().makeTranslation(GLASS_POS.x, GLASS_POS.y, GLASS_POS.z).multiply(new Matrix4().makeRotationX(-TILT));
    const glassInv = glassMat4.clone().invert();
    // Normal pointing OUTWARD through glass (+Z, +Y)
    const glassOut = new Vector3(0, Math.sin(TILT), Math.cos(TILT)).normalize();

    // Orthographic camera sitting just outside glass looking IN at the pressed toes/soles to measure exact mm distance to glass!
    const distTarget = new WebGLRenderTarget(MIST_N[0], MIST_N[1], { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
    const glassCam = new OrthographicCamera(-GLASS_W / 2, GLASS_W / 2, GLASS_H / 2, -GLASS_H / 2, 0.01, 0.55);
    glassCam.position.copy(GLASS_POS).addScaledVector(glassOut, 0.15);
    glassCam.lookAt(GLASS_POS);
    glassCam.updateMatrixWorld();
    const depthScene = new Scene();
    let depthMeshes = [];

    // GPU ping-pong condensation & toe-smear texture (r: direct damp smear, g: warm breath condensation halo)
    const mkRT = () => new WebGLRenderTarget(MIST_N[0], MIST_N[1], { type: FloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    const mist = [mkRT(), mkRT()];
    const mistUniforms = {
      tPrev: { value: null },
      tDist: { value: distTarget.texture },
      uDt: { value: 0 },
      uBlow: { value: new Vector4(0, 0, 0.12, 0) }, // uv.x, uv.y, radius, strength
    };
    const mistPass = new FullScreenQuad(new ShaderMaterial({
      depthTest: false, depthWrite: false,
      vertexShader: QUAD_VERT,
      uniforms: mistUniforms,
      fragmentShader: /* glsl */`
        varying vec2 vUv;
        uniform sampler2D tPrev, tDist;
        uniform float uDt;
        uniform vec4 uBlow;
        void main() {
          vec4 st = texture2D(tPrev, vUv);
          // distMm: distance behind the glass (0 = touching glass, > 40 = far away)
          float d = texture2D(tDist, vUv).r;
          // Slight 4-tap diffusion so warm breath halo spreads organically around pressed toes
          vec2 px = vec2(1.0 / ${MIST_N[0].toFixed(1)}, 1.0 / ${MIST_N[1].toFixed(1)}) * 2.5;
          float avgG = 0.25 * (
            texture2D(tPrev, vUv + vec2(px.x, 0.0)).g + texture2D(tPrev, vUv - vec2(px.x, 0.0)).g +
            texture2D(tPrev, vUv + vec2(0.0, px.y)).g + texture2D(tPrev, vUv - vec2(0.0, px.y)).g
          );
          st.g = mix(st.g, avgG, clamp(uDt * 1.4, 0.0, 0.15));

          // Direct toe/ball press leaves crisp oily/damp smear print (r)
          float touch = 1.0 - smoothstep(0.0, 7.5, d);
          st.r = max(st.r * exp(-uDt * 0.015), touch * 0.95);
          // Warm foot proximity (up to 32 mm) condenses misty vapor halo on the cool night glass (g)
          float near = 1.0 - smoothstep(2.0, 34.0, d);
          st.g = clamp(st.g + near * 0.65 * uDt - (1.0 - near) * 0.025 * uDt, 0.0, 1.0);

          // Defroster / hairdryer wipes mist clean
          if (uBlow.w > 0.01) {
            vec2 dp = vUv - uBlow.xy;
            float bw = uBlow.w * exp(-dot(dp, dp) / max(uBlow.z * uBlow.z, 1e-5));
            st.rg *= exp(-uDt * 6.5 * bw);
          }
          gl_FragColor = clamp(st, 0.0, 1.0);
        }`,
    }));

    // Seed an organic pre-existing faint smudge halo right around the toe region so even frame 1 has authentic windshield atmosphere
    const clearMist = () => {
      const was = renderer.getRenderTarget(), c = renderer.getClearColor(new Color()), a = renderer.getClearAlpha();
      renderer.setClearColor(0, 0);
      for (const t of mist) { renderer.setRenderTarget(t); renderer.clear(); }
      renderer.setRenderTarget(was); renderer.setClearColor(c, a);
    };
    clearMist();

    // Slanted Windshield Glass Mesh (renders smudged condensation, toe-prints, animated raindrops & headlight glare!)
    const glassUniforms = {
      tMist: { value: mist[0].texture },
      uTime: { value: 0 },
    };
    const glassMat = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide,
      uniforms: glassUniforms,
      vertexShader: /* glsl */`
        varying vec2 vUv;
        varying vec3 vWPos;
        varying vec3 vWNrm;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          vWNrm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tMist;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWPos;
        varying vec3 vWNrm;

        float h2(vec2 p){ vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y); }

        // Subtle sparse micro-raindrops on exterior glass (no repeating grid artifacts)
        float rainLayer(vec2 uv, float scale, float speed) {
          vec2 st = uv * vec2(scale, scale * 0.55);
          float colId = floor(st.x);
          st.y += uTime * speed * (0.6 + 0.7 * h2(vec2(colId, 7.1))) + h2(vec2(colId, scale)) * 13.7;
          vec2 id = floor(st), f = fract(st) - 0.5;
          float rnd = h2(id + scale * 1.3);
          if (rnd < 0.88) return 0.0;
          vec2 off = (vec2(h2(id + 3.3), h2(id + 9.1)) - 0.5) * 0.62;
          float r = 0.032 + 0.025 * h2(id + 5.5);
          return smoothstep(r, r * 0.25, length(f - off));
        }

        void main() {
          vec3 N = normalize(vWNrm);
          vec3 V = normalize(cameraPosition - vWPos);
          float fres = 0.05 + 0.95 * pow(1.0 - abs(dot(N, V)), 3.8);

          // Sample live GPU toe-smear (r) & warm breath condensation halo (g) — mirror X to match orthographic view
          vec2 mUv = vec2(1.0 - vUv.x, vUv.y);
          vec2 sm = texture2D(tMist, mUv).rg;
          float grain = vn(vUv * 120.0) * 0.55 + vn(vUv * 360.0) * 0.45;
          float dust = vn(vUv * 26.0) * vn(vUv * 68.0 + 4.1);
          float wiper = smoothstep(0.014, 0.0, abs(length(vUv - vec2(0.55, -0.15)) - 0.72)) * 0.09;
          float smear = clamp(sm.r * (0.55 + 0.45 * grain) + sm.g * (0.36 + 0.44 * grain) + dust * 0.11 + wiper, 0.0, 0.85);

          // Delicate edge gradient of toe-print smear catches streetlamp glare
          vec2 dUv = vec2(1.0 / 256.0, 1.0 / 192.0);
          float gR = texture2D(tMist, mUv + vec2(dUv.x, 0.0)).r + texture2D(tMist, mUv + vec2(dUv.x, 0.0)).g;
          float gU = texture2D(tMist, mUv + vec2(0.0, dUv.y)).r + texture2D(tMist, mUv + vec2(0.0, dUv.y)).g;
          float edgeRim = clamp(length(vec2(gR - (sm.r + sm.g), gU - (sm.r + sm.g))) * 2.6, 0.0, 0.85);

          // Animated exterior raindrops (tiny crisp beads)
          float rain = max(rainLayer(vUv, 46.0, 0.22), rainLayer(vUv + 0.37, 74.0, 0.13) * 0.65);

          // Exterior light scatter through the misty smudges: warm yellow streetlamp center + crimson taillights right & left!
          float yellowHalo = exp(-dot((vUv - vec2(0.51, 0.54)) * vec2(1.7, 2.2), (vUv - vec2(0.51, 0.54)) * vec2(1.7, 2.2)) * 8.5);
          float redRight   = exp(-dot((vUv - vec2(0.74, 0.28)) * vec2(1.8, 2.2), (vUv - vec2(0.74, 0.28)) * vec2(1.8, 2.2)) * 5.2);
          float redLeft    = exp(-dot((vUv - vec2(0.24, 0.30)) * vec2(2.0, 2.4), (vUv - vec2(0.24, 0.30)) * vec2(2.0, 2.4)) * 5.8);
          vec3 lightTint = vec3(0.38, 0.42, 0.50) * 0.20
                         + vec3(1.0, 0.85, 0.52) * yellowHalo * 0.95
                         + vec3(1.0, 0.10, 0.14) * (redRight * 1.15 + redLeft * 0.65);

          vec3 col = lightTint * (0.20 + smear * 0.72 + edgeRim * 0.68)
                   + vec3(1.0, 0.94, 0.86) * rain * (0.16 + 0.45 * yellowHalo + 0.40 * redRight)
                   + vec3(0.68, 0.76, 0.92) * fres * 0.22;

          float alpha = clamp(0.035 + smear * 0.38 + edgeRim * 0.24 + rain * 0.16 + fres * 0.16, 0.03, 0.60);
          gl_FragColor = vec4(col, alpha);
        }`,
    });

    const glassMesh = new Mesh(new PlaneGeometry(GLASS_W, GLASS_H), glassMat);
    glassMesh.matrixAutoUpdate = false;
    glassMesh.matrix.copy(glassMat4);
    glassMesh.matrixWorldNeedsUpdate = true;
    glassMesh.renderOrder = 5;
    glassMesh.userData.noAO = true;

    stage.scene.add(traffic, glassMesh, redGlow, redLow, lampTop, ...legs.map((l) => l.group));
    stage.dress({ floor, wall: false, haze: 0.0085, vignette: 0.65 });

    let lastPhase = S.phase;
    const motions = [new GlassPressMotion(1, 0.198), new GlassPressMotion(-1, 0.198)];

    const buildDepthScene = () => {
      for (const { o } of depthMeshes) o.material.dispose();
      depthScene.clear();
      depthMeshes = [];
      for (const l of legs) {
        const src = l.root.children.find((m) => m.geometry === l.outer?.geometry);
        if (!src) continue;
        const mat = new ShaderMaterial({
          side: DoubleSide,
          uniforms: { ...l.U, uShoe: { value: 0 }, uGlassInv: { value: glassInv } },
          vertexShader: VERT_PARS + `
            uniform mat4 uGlassInv;
            varying float vDistMm;
            void main() {
              vec4 wp = modelMatrix * vec4(toBend(position, normal), 1.0);
              vec4 gp = uGlassInv * wp;
              // gp.z < 0 is inside cabin behind glass; positive distance behind glass in mm
              vDistMm = max(0.0, -gp.z * 1000.0);
              gl_Position = projectionMatrix * viewMatrix * wp;
            }`,
          fragmentShader: `varying float vDistMm; void main() { gl_FragColor = vec4(vDistMm, 0., 0., 1.); }`,
        });
        const o = new Mesh(src.geometry, mat);
        o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false;
        o.frustumCulled = false;
        depthScene.add(o);
        depthMeshes.push({ src, o });
      }
    };

    return {
      legs, belt: 0, mistUniforms, glassMesh,
      build() {
        legs.forEach((l, i) => {
          l.motion = null;
          l.anchor = { x: l.side * 0.044, z: 0 };
          l.build(S.foot, S.shoe);
          l.motion = motions[i];
          l.pose(0.15, 0);
        });
        buildDepthScene();
        clearMist();
      },
      again() { clearMist(); },
      aim(name, out) { out.set(...cams[name].at); return out; },
      advance(dt) { S.phase += dt * S.speed / 4.0; },
      update(dt) {
        const d = (S.phase - lastPhase) * 4.0;
        const t = d > 0 && d < 0.5 ? d : dt;
        lastPhase = S.phase;
        glassUniforms.uTime.value += t;

        // Subtle gentle organic toe curl & wiggle against the glass when in 'rest' pose
        const savedToe = S.toes === 'rest' ? S.toe.slice() : null;
        if (savedToe) {
          const wt = glassUniforms.uTime.value;
          for (let k = 0; k < 5; k++) S.toe[k] = 0.24 + 0.16 * Math.sin(wt * 1.3 + k * 0.55);
        }

        legs.forEach((l, i) => {
          motions[i].update(t);
          const opts = savedToe ? { ...S, toes: 'hand' } : S;
          l.update(0.15, dt, opts);
          l.U.uCut.value = 0;
          l.group.updateMatrixWorld(true);
        });
        if (savedToe) for (let k = 0; k < 5; k++) S.toe[k] = savedToe[k];

        // Update GPU glass distance & condensation/toe-smear map
        const was = renderer.getRenderTarget(), ac = renderer.autoClear, c = renderer.getClearColor(new Color()), a = renderer.getClearAlpha(), sh = renderer.shadowMap.autoUpdate;
        for (const { src, o } of depthMeshes) { src.updateWorldMatrix(true, false); o.matrixWorld.copy(src.matrixWorld); }
        renderer.shadowMap.autoUpdate = false;
        renderer.setRenderTarget(distTarget);
        renderer.setClearColor(new Color(1000, 0, 0), 1);
        renderer.clear();
        renderer.autoClear = false;
        renderer.render(depthScene, glassCam);

        mistUniforms.uDt.value = Math.min(Math.max(t, 1 / 120), 0.05);
        mistUniforms.tPrev.value = mist[0].texture;
        renderer.setRenderTarget(mist[1]);
        mistPass.render(renderer);
        mist.reverse();
        glassUniforms.tMist.value = mist[0].texture;

        renderer.autoClear = ac;
        renderer.setClearColor(c, a);
        renderer.shadowMap.autoUpdate = sh;
        renderer.setRenderTarget(was);
      },
      dispose() {
        for (const l of legs) { l.dispose(); l.group.removeFromParent(); }
        for (const { o } of depthMeshes) o.material.dispose();
        depthScene.clear();
        distTarget.dispose();
        for (const t of mist) t.dispose();
        mistPass.material.dispose(); mistPass.dispose();
        glassMesh.removeFromParent(); glassMesh.geometry.dispose(); glassMat.dispose();
        traffic.removeFromParent(); traffic.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
        redGlow.removeFromParent(); redLow.removeFromParent(); lampTop.removeFromParent();
        floor.dispose();
      },
    };
  },
};
