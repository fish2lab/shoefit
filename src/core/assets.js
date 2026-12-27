// One JSON header + one binary blob, written by tools/bake.py.
export async function loadAssets() {
  const [head, buf] = await Promise.all([
    fetch('/assets/shoefit.json').then((r) => r.json()),
    fetch('/assets/shoefit.bin').then((r) => r.arrayBuffer()),
  ]);
  return decodeAssets(head, buf);
}

export function decodeAssets(head, buf) {
  const get = ([o, n, t]) => (t === '<f4' ? new Float32Array(buf, o, n) : new Uint32Array(buf, o, n));
  for (const m of Object.values(head.meshes)) for (const k of ['pos', 'idx', 'nrm', 'w', 'knit', 'seam', 'toeAt', 'toeW', 'thick']) if (m[k]) m[k] = get(m[k]);
  for (const s of Object.values(head.shoes)) s.sdf.data = get(s.sdf.data);
  return head;
}
