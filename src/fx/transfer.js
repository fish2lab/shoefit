import { AdditiveBlending, BufferGeometry, HalfFloatType, NearestFilter, OrthographicCamera, Points, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Each donor cell has exactly one destination in this pose. Both passes use
// this map. Stock is measured in µm over a floor cell, debit in µm over the
// donor cell. Their volumes match even when a stretched surface tilts.
const map = /* glsl */`
  uniform highp sampler2D tWhere, tSoak, tCell;
  uniform vec3 uSize; uniform float uBelt; uniform vec2 uPixels;
  vec3 destination(ivec2 c, vec2 water){
    vec2 q = (vec2(c) + .5)/vec2(textureSize(tSoak, 0));
    vec3 p = textureLod(tWhere, q, 0.).xyz;
    vec2 uv = vec2(fract((p.z + uBelt)/uSize.x), (p.x - uSize.z)/uSize.y + .5);
    float available = p.y < .0014 && uv.y >= 0. && uv.y < 1. ? water.x + water.y : 0.;
    return vec3(floor(uv*uPixels), available);
  }`;

export class Transfer {
  constructor(width, height, { uSize, uBelt }) {
    this.stock = new WebGLRenderTarget(width, height, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
    const uniforms = this.u = { uSize, uBelt, uPixels: { value: new Vector2(width, height) },
      tWhere: { value: null }, tCell: { value: null }, tSoak: { value: null } };
    this.cam = new OrthographicCamera();
    this.points = new Points(new BufferGeometry(), new ShaderMaterial({
      uniforms, transparent: true, blending: AdditiveBlending, depthTest: false, depthWrite: false,
      vertexShader: map + /* glsl */`
        varying float amount;
        void main(){
          int n = textureSize(tSoak, 0).x;
          ivec2 c = ivec2(gl_VertexID % n, gl_VertexID / n);
          vec3 d = destination(c, texelFetch(tSoak, c, 0).rg);
          vec2 ratio = texelFetch(tCell, c, 0).xy * uPixels/uSize.xy;
          amount = d.z * ratio.x * ratio.y;
          gl_Position = vec4(d.z > 0. ? 2.*(d.xy + .5)/uPixels - 1. : vec2(2.), 0., 1.);
          gl_PointSize = 1.;
        }`,
      fragmentShader: 'varying float amount; void main(){ gl_FragColor = vec4(amount, 0., 0., 1.); }',
    }));
    this.points.frustumCulled = false;
    this.debit = new FullScreenQuad(new ShaderMaterial({
      uniforms: { ...uniforms, tShare: { value: null } }, depthTest: false, depthWrite: false,
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: map + /* glsl */`
        uniform highp sampler2D tShare;
        void main(){
          ivec2 c = ivec2(gl_FragCoord.xy);
          vec4 s = texelFetch(tSoak, c, 0);
          vec3 d = destination(c, s.rg);
          float take = d.z > 0. ? d.z * texelFetch(tShare, ivec2(d.xy), 0).g : 0.;
          float film = min(s.r, take);
          s.r -= film; s.g = max(0., s.g - (take - film));
          gl_FragColor = s;
        }`,
    }));
  }
  source(s) {
    this.u.tWhere.value = s.where.texture;
    this.u.tCell.value = s.cell;
    this.u.tSoak.value = s.state[0].texture;
  }
  collect(r, soaks) {
    const ac = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.stock);
    for (const s of soaks) {
      this.source(s);
      this.points.geometry.setDrawRange(0, s.rows * s.cols);
      r.render(this.points, this.cam);
    }
    r.autoClear = ac;
  }
  pay(r, soaks, film) {
    this.debit.material.uniforms.tShare.value = film.texture;
    for (const s of soaks) {
      this.source(s);
      r.setRenderTarget(s.state[1]);
      this.debit.render(r);
      s.state.reverse();
      s.uniforms.tSoak.value = s.state[0].texture;
    }
  }
  dispose() {
    this.stock.dispose();
    this.points.material.dispose(); this.points.geometry.dispose();
    this.debit.material.dispose(); this.debit.dispose();
  }
}
