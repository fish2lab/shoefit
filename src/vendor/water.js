// Height-field water, from water.js of WebGL Water (https://github.com/evanw/webgl-water @73eda8b), Copyright 2011 Evan Wallace, MIT, see
// LICENSE.webgl-water. Kept: the (height, velocity) texture, the neighbour-average update, the cosine drop, and "add the old volume,
// subtract the new volume" for a moving body. Changed: wave speed is a uniform instead of the fixed factor 2, dry cells mirror the wave, velocity diffuses
// a little (viscosity: without it the grid's own shortest waves never die),
// and the body is any height map (here the soles) whose displaced water is pushed into a ring around it instead of vanishing.
export const waterStep = /* glsl */`
vec2 near(vec2 q, vec2 self){ return depthAt(q) > .05 ? texture2D(tState, q).rg : self; }
void waterUpdate(inout vec4 info, vec2 coord, vec2 delta, float k, float loss){
  vec2 dx = vec2(delta.x, 0.), dy = vec2(0., delta.y);
  vec2 average = (near(coord - dx, info.rg) + near(coord - dy, info.rg) + near(coord + dx, info.rg) + near(coord + dy, info.rg))*.25;
  info.g += (average.r - info.r)*k;
  info.g = mix(info.g, average.g, .10*uFine);
  info.g *= loss;
  info.r += info.g; }
float waterDrop(float dist, float radius){ float drop = max(0., 1. - dist/radius); return .5 - cos(drop*3.141592653589793)*.5; }
`;
