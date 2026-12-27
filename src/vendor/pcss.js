// Percentage-closer soft shadows, adapted from three.js r170 examples/webgl_shadowmap_pcss.html (MIT, see LICENSE.three):
// findBlocker / PCF_Filter / PCSS, with the Poisson disk replaced by r188's own Vogel disk and the perspective
// penumbra estimate by the parallel-light one. The light's shadow.radius, which this has no use for, turns the disk: 1 is no turn. Shadows are crisp at the contact and widen with height.
import { ShaderChunk } from 'three';
export function installPCSS(tanLight, depthRange, width) {
  const body = 'float depth = textureLod( shadowMap, shadowCoord.xy, 0.0 ).r;', chunk = ShaderChunk.shadowmap_pars_fragment, a = chunk.lastIndexOf('float getShadow( sampler2D shadowMap'), b = chunk.indexOf(body);
  if (a < 0 || b < 0) throw Error('three.js shadow chunk changed');
  const end = chunk.indexOf('#endif', chunk.indexOf('shadow = step( shadowCoord.z, depth )', b)) + 6, K = (tanLight * depthRange / width).toFixed(5);
  ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, a) + /* glsl */`
    vec2 pcssDisk( int i, int n, float phi ) { float r = sqrt( ( float( i ) + 0.5 ) / float( n ) ), t = float( i ) * 2.399963229728653 + phi; return vec2( cos( t ), sin( t ) ) * r; }
    float findBlocker( sampler2D shadowMap, vec2 uv, float zReceiver, float phi ) {
      float sum = 0.0, num = 0.0;
      for ( int i = 0; i < 12; i ++ ) { float d = textureLod( shadowMap, uv + pcssDisk( i, 12, phi ) * ${K} * 0.10, 0.0 ).r; if ( d < zReceiver ) { sum += d; num += 1.0; } }
      return num == 0.0 ? -1.0 : sum / num;
    }
    float PCSS( sampler2D shadowMap, vec3 c, float texel, float turn ) {
      float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853 + turn, z = findBlocker( shadowMap, c.xy, c.z, phi );
      if ( z < 0.0 ) return 1.0;
      float radius = max( ( c.z - z ) * ${K}, texel * 2.0 ), sum = 0.0;
      for ( int i = 0; i < 24; i ++ ) sum += step( c.z, textureLod( shadowMap, c.xy + pcssDisk( i, 24, phi ) * radius, 0.0 ).r );
      return sum / 24.0;
    }
    ` + chunk.slice(a, b) + 'shadow = PCSS( shadowMap, shadowCoord.xyz, 1.0 / shadowMapSize.x, shadowRadius - 1.0 );' + chunk.slice(end);
}
