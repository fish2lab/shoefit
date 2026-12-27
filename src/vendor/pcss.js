// Percentage-closer soft shadows, adapted from three.js r170 examples/webgl_shadowmap_pcss.html (MIT, see LICENSE.three):
// findBlocker / PCF_Filter / PCSS, with the Poisson disk replaced by r188's own Vogel disk and the perspective
// penumbra estimate by the parallel-light one. The light's shadow.radius, which this has no use for,
// says which light it is (whole part, see TAN) and turns the disk (the rest, in turns). Shadows are crisp at the contact and widen with height.
import { ShaderChunk } from 'three';
// width of the light over its distance: 1 studio soft box, 2 sun through a casement, 3 frosted door
const TAN = [0.105, 0.014, 0.24];
export function installPCSS(depthRange, width) {
  const body = 'float depth = textureLod( shadowMap, shadowCoord.xy, 0.0 ).r;', chunk = ShaderChunk.shadowmap_pars_fragment, a = chunk.lastIndexOf('float getShadow( sampler2D shadowMap'), b = chunk.indexOf(body);
  if (a < 0 || b < 0) throw Error('three.js shadow chunk changed');
  const end = chunk.indexOf('#endif', chunk.indexOf('shadow = step( shadowCoord.z, depth )', b)) + 6, K = TAN.map((t) => (t * depthRange / width).toFixed(5));
  ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, a) + /* glsl */`
    vec2 pcssDisk( int i, int n, float phi ) { float r = sqrt( ( float( i ) + 0.5 ) / float( n ) ), t = float( i ) * 2.399963229728653 + phi; return vec2( cos( t ), sin( t ) ) * r; }
    float findBlocker( sampler2D shadowMap, vec2 uv, float zReceiver, float phi, float K ) {
      float sum = 0.0, num = 0.0;
      for ( int i = 0; i < 12; i ++ ) { float d = textureLod( shadowMap, uv + pcssDisk( i, 12, phi ) * K * 0.10, 0.0 ).r; if ( d < zReceiver ) { sum += d; num += 1.0; } }
      return num == 0.0 ? -1.0 : sum / num;
    }
    float PCSS( sampler2D shadowMap, vec3 c, float texel, float light ) {
      float K = light < 2.0 ? ${K[0]} : light < 3.0 ? ${K[1]} : ${K[2]}, turn = fract( light ) * 6.2831853;
      float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853 + turn, z = findBlocker( shadowMap, c.xy, c.z, phi, K );
      if ( z < 0.0 ) return 1.0;
      float radius = max( ( c.z - z ) * K, texel * 2.0 ), sum = 0.0;
      for ( int i = 0; i < 24; i ++ ) sum += step( c.z, textureLod( shadowMap, c.xy + pcssDisk( i, 24, phi ) * radius, 0.0 ).r );
      return sum / 24.0;
    }
    // the casement, seen from the sun: two lights of glass by three, in a row of windows. p in metres across the light
    float bars( float x, float at, float half_, float soft ) { return smoothstep( half_ - soft, half_ + soft, abs( x - at ) ); }
    float casement( vec2 p ) {
      p.x = mod( p.x + 0.62, 1.24 ) - 0.62; float s = 0.007;
      return ( 1.0 - bars( p.x, 0.0, 0.40, s ) ) * bars( p.x, 0.0, 0.016, s ) * ( 1.0 - bars( p.y, 0.12, 0.62, s ) ) * bars( p.y, -0.10, 0.013, s ) * bars( p.y, 0.32, 0.013, s );
    }
    ` + chunk.slice(a, b) + 'shadow = PCSS( shadowMap, shadowCoord.xyz, 1.0 / shadowMapSize.x, shadowRadius );' + chunk.slice(end).replace('return mix( 1.0, shadow, shadowIntensity );', `if ( shadowRadius >= 2.0 && shadowRadius < 3.0 ) shadow *= casement( ( shadowCoord.xy - 0.5 ) * ${width.toFixed(3)} ); return mix( 1.0, shadow, shadowIntensity );`);
}
