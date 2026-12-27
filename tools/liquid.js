// Liquids against the closed forms:  (echo 'globalThis.ARGS={out:"/abs/docs/liquid.json",only:["wick","film"]}'; cat tools/liquid.js) | ego-browser nodejs   (Vite on :5188)
// Each part runs the page's own solver on a case whose answer is known. Parts are separate calls, on separate pages at the same time.
const { writeFileSync, readFileSync, existsSync } = await import('node:fs'); const A = globalThis.ARGS || {}, NAME = A.space || 'shoefit', task = (await listTaskSpaces()).some((s) => s.name === NAME) ? await useTaskSpace(NAME) : await createTaskSpace(NAME);
const PARTS = {
  // front of the water in a knit, level and climbing, against Washburn and Washburn with weight
  wick: async () => {
    const { Soak } = await import('/src/fx/soak.js'), P = await import('/src/fx/physics.js'), r = shoefit.renderer, out = {};
    for (const [name, length, T] of [['thin', 0.10, [2, 5, 10, 20, 60, 120]], ['thick', 0.10, [5, 10, 30, 60, 120, 240]]]) for (const slope of [0, -1]) {
      const s = new Soak(r, { cols: 4, rows: 160, step: 1 / 250 }).flat({ knit: P.KNITS[name], width: 0.0025, length, slope, fed: 1, t: name === 'thin' ? 2e-4 : 2.4e-3 }); s.dry = 0; let t = 0; const rows = []; for (const q of T) { s.run(q - t); t = q; const a = s.sample(), dx = length / 160; let k = 0; while (k < 160 && a[k * 16 + 1] > 0.02 * P.KNITS[name].hold * 1e6) k++; const mm = (k - 0.5) * dx * 1000, want = (slope ? P.rising(P.KNITS[name], q) : P.washburn(P.KNITS[name], q)) * 1000; rows.push({ s: q, mm: +mm.toFixed(1), theory: +want.toFixed(1), off: +((mm / want - 1) * 100).toFixed(1) }); }
      out[`${name} ${slope ? 'up' : 'level'}`] = rows; s.dispose();
    } return out;
  },
  // a fixed volume let go on a wall: Huppert's front, and what is left of the volume
  film: async () => {
    const { Soak } = await import('/src/fx/soak.js'), P = await import('/src/fx/physics.js'), r = shoefit.renderer, { DataTexture, RGBAFormat, FloatType } = shoefit.THREE, length = 0.20, rows = 400, cols = 4, h0 = 300, n0 = 16, dx = length / rows, dry = { ...P.KNITS.bare, hold: 1e-12 };
    const s = new Soak(r, { cols, rows, step: 1 / 1000, film: true }).flat({ knit: dry, width: cols * dx, length, slope: 1 }); s.dry = 0; const a = new Float32Array(cols * rows * 4); for (let j = 0; j < n0; j++) for (let i = 0; i < cols; i++) a[(j * cols + i) * 4] = h0;
    const tex = new DataTexture(a, cols, rows, RGBAFormat, FloatType); tex.needsUpdate = true; const keep = s.state[0]; s.state[0] = { texture: tex }; s.advance(); s.state[1] = keep; const V = h0 * n0 * dx * 1e-6, out = []; let t = s.step;
    for (const q of [0.5, 1, 2, 4, 8]) { s.run(q - t); t = q; const b = s.sample(); let k = rows - 1, sum = 0; for (let j = 0; j < rows; j++) sum += b[j * cols * 4]; while (k > 0 && b[k * cols * 4] < 5) k--; const x = (k + 0.5) * dx * 1000, want = P.huppert(V, q) * 1000; out.push({ s: q, mm: +x.toFixed(1), theory: +want.toFixed(1), off: +((x / want - 1) * 100).toFixed(1), volume: +(sum / (h0 * n0)).toFixed(5) }); } s.state.forEach((x) => x.dispose?.()); return out;
  },
  // a sheet running down a wall breaks into fingers: how far apart, against the length of the ridge at its front. The sheet is long enough to feed the front at full depth throughout
  fingers: async () => {
    const { Soak } = await import('/src/fx/soak.js'), P = await import('/src/fx/physics.js'), r = shoefit.renderer, { DataTexture, RGBAFormat, FloatType } = shoefit.THREE, cols = 384, rows = 640, dx = 5e-4, H = 200, L = 340, dry = { ...P.KNITS.bare, hold: 1e-12 }, out = [], xc = P.ridge(H * 1e-6) * 1000, u = P.nusselt(H * 1e-6) * 1000;
    for (const seed of [1, 2, 3, 4]) {
      const s = new Soak(r, { cols, rows, step: 1 / 1000, film: true }).flat({ knit: dry, width: cols * dx, length: rows * dx, slope: 1 }); s.dry = 0; let z = seed * 9973; const rnd = () => (z = (z * 16807) % 2147483647) / 2147483647, wave = Array.from({ length: 60 }, () => [rnd() * 6.283, 0.35 * rnd()]), edge = (i) => wave.reduce((q, [p, k], n) => q + k * Math.sin(2 * Math.PI * (n + 1) * i / cols + p), L);      // every wavelength from 3 mm up, equally likely
      const a = new Float32Array(cols * rows * 4); for (let i = 0; i < cols; i++) { const e = edge(i); for (let j = 0; j < rows; j++) a[(j * cols + i) * 4] = 12 + (H - 12) * Math.min(1, Math.max(0, e - j)); } const tex = new DataTexture(a, cols, rows, RGBAFormat, FloatType); tex.needsUpdate = true; const keep = s.state[0]; s.state[0] = { texture: tex }; s.advance(); s.state[1] = keep;
      s.run(L * dx * 1000 / (2 * u) * 0.9); const b = s.sample(), f = []; for (let i = 0; i < cols; i++) { let k = rows - 1; while (k > 0 && b[(k * cols + i) * 4] < 60) k--; f.push(k * dx * 1000); } const sm = f.map((_, i) => { let w = 0; for (let k = -5; k <= 5; k++) w += f[(i + k + cols) % cols]; return w / 11; }); let n = 0; for (let i = 0; i < cols; i++) if (sm[i] >= sm[(i + 1) % cols] && sm[i] > sm[(i - 1 + cols) % cols]) n++;
      out.push({ seed, n, mm: +(cols * dx * 1000 / n).toFixed(1), long: +(Math.max(...f) - Math.min(...f)).toFixed(1), ratio: +(cols * dx * 1000 / n / xc).toFixed(1), full: +(b[(L - 60) * cols * 4] / H).toFixed(2) }); s.dispose();
    } return { ridgeMM: +xc.toFixed(2), mean: +(out.reduce((q, o) => q + o.ratio, 0) / out.length).toFixed(1), theory: 'Kondic & Diez 2001: 11.8 +- 2.6 computed, 14 from linear stability', runs: out };
  },
};
const names = (A.only || Object.keys(PARTS)), got = {}; const pages = await Promise.all(names.map((_, i) => (i ? task.newPage() : task.page('p1'))));
await Promise.all(names.map(async (n, i) => { const page = pages[i]; await page.goto(`http://localhost:${A.port || 5188}/?shot=1&phase=0`); await page.waitForFunction(() => window.shoefit, undefined, { timeout: 30000 }); await page.evaluate(() => { shoefit.S.manual = true; }); const t = Date.now(); got[n] = await page.evaluate(PARTS[n]); console.log(n, `${((Date.now() - t) / 1000).toFixed(1)} s`, JSON.stringify(got[n])); if (i) await page.close(); }));
if (A.out) writeFileSync(A.out, JSON.stringify({ ...(existsSync(A.out) ? JSON.parse(readFileSync(A.out)) : {}), ...got }, null, 1));
