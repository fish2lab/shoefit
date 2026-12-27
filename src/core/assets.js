// One JSON header + one binary blob, written by tools/pack.py. The header names its blob by content, so an old one cannot be paired with a new one.
export async function loadAssets() {
  const head = await (await fetch('/assets/shoefit.json', { cache: 'no-cache' })).json();
  return decodeAssets(head, await (await fetch('/assets/' + head.bin.file)).arrayBuffer());
}

export function decodeAssets(head, buf) {
  if (buf.byteLength !== head.bin.bytes) throw Error(`${head.bin.file}: ${buf.byteLength} bytes, header says ${head.bin.bytes}`);
  const get = ([o, n, t]) => (t === '<f4' ? new Float32Array(buf, o, n) : new Uint32Array(buf, o, n));
  for (const m of Object.values(head.meshes)) for (const k of ['pos', 'idx', 'nrm', 'w', 'knit', 'seam', 'toeAt', 'toeW', 'thick']) if (m[k]) m[k] = get(m[k]);
  for (const s of Object.values(head.shoes)) s.sdf.data = get(s.sdf.data);
  return head;
}
