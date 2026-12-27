import { clothGrid, springForces } from '../vendor/cloth.js';

// Only the ankle of the thick sock has spare material. Solve in the local
// normal direction so global leg acceleration cannot pull yarn off the skin.
// stiff(i): the knit's stiffness against its shaft, see ribs() in index.js.
export function ankleCloth(layer, cols, stiff) {
  const rows = 25, start = 42*cols, count = rows*cols;
  const edges = [], lengths = [], p = layer.bind;
  function edge(i,j) {
    const a = (i+start)*3, b = (j+start)*3;
    edges.push(i*3,j*3);
    lengths.push(Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2]));
  }
  clothGrid(rows,cols,edge);
  for (let r=0; r<rows; r++) {
    const i = r*cols;
    edge(i,i+cols-1);
    if (r) { edge(i,i-1); edge(i-cols,i+cols-1); }
  }
  const ids = Uint16Array.from(edges), rest = Float32Array.from(lengths);
  const x = layer.p.subarray(start*3,(start+count)*3), n = layer.sn.subarray(start*3);
  const forces = new Float32Array(x.length), offset = new Float32Array(count), velocity = offset.slice();
  const hold = offset.map((_,i) => stiff(i+start));
  const mask = offset.map((_,i) => Math.sin(Math.PI*Math.floor(i/cols)/(rows-1))**2);
  let elapsed = 0;
  return dt => {
    elapsed += Math.min(.05,dt);
    // The tendons (foot/tendon.js) carry the knit along without stretching or crushing it: solve on the surface before that.
    const slide = sign => { if (layer.along) for (let i=0; i<count; i++) { const e = sign*layer.shift[i+start]; x[3*i+1] += layer.along[0]*e; x[3*i+2] += layer.along[1]*e; } };
    slide(-1);
    for (let i=0; i<x.length; i++) x[i] += n[i]*offset[Math.floor(i/3)];
    while (elapsed >= 1/120) {
      elapsed -= 1/120;
      springForces(x,forces,ids,rest);
      for (let i=0; i<count; i++) {
        const a = 3*i;
        const f = forces[a]*n[a]+forces[a+1]*n[a+1]+forces[a+2]*n[a+2];
        const v = velocity[i]*.96 + f*mask[i] - .12*hold[i]*offset[i];
        const limit = .0005*mask[i];
        const d = Math.max(-limit, Math.min(limit,offset[i]+v))-offset[i];
        offset[i] += d;
        velocity[i] = d;
        for (let k=a; k<a+3; k++) x[k] += n[k]*d;
      }
    }
    slide(1);
  };
}
