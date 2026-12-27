// Liquids against the closed forms:  (echo 'globalThis.ARGS={out:"/abs/docs/liquid.json",only:["wick","film"]}'; cat tools/liquid.js) | ego-browser nodejs   (Vite on :5188)
// Each part runs the page's own solver on a case whose answer is known. Parts are separate calls, on separate pages at the same time.
const { writeFileSync } = await import('node:fs'); const A = globalThis.ARGS || {}, NAME = A.space || 'shoefit', task = (await listTaskSpaces()).some((s) => s.name === NAME) ? await useTaskSpace(NAME) : await createTaskSpace(NAME);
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
  // one print of a bare foot on the tile, left alone: film, dew, wet area and warmth against time. The walk is stopped once the foot has gone; the floor goes on
  print: async (foot) => {
    const { afterglow, evaporation } = await import('/src/fx/physics.js'), d = shoefit, out = {};
    {
      d.goto({ scene: 'tile', shoe: 'none', foot, phase: 0, warm: 1 }); const D = d.act.damp, W = 2560, H = 384, hW = W / 2, dA = (2.4 / W) * (0.36 / H), on = new Float32Array(hW * H / 2), off = new Float32Array(hW * H / 2).fill(-1), u = new Uint16Array(W * H * 4), h = d.THREE.DataUtils.fromHalfFloat; let t = 0;
      const step = (move) => { d.step(move ? 1 / 60 / 1.4 : 0, 1 / 60, false); t += 1 / 60; }, look = () => { d.renderer.readRenderTargetPixels(D.under.target, 0, 0, W, H, u); for (let j = 0; j < H / 2; j++) for (let i = 0; i < hW; i++) { const g = h(u[(2 * (H / 2 - 1 - j) * W + (2 * i + hW) % W) * 4]); if (g < 0.3) { on[j * hW + i] += 0.1; off[j * hW + i] = -1; } else if (on[j * hW + i] > 0 && off[j * hW + i] < 0) off[j * hW + i] = t - 0.05; } };
      while (t < 2.9) { for (let k = 0; k < 6; k++) step(true); if (foot === 'bare') look(); }
      const a0 = D.sample(), mask = []; for (let i = 0; i < W * H; i++) { const x = ((i % W) + 0.5) / W * 2.4, z = x > 1.2 ? x - 2.4 : x, side = (Math.floor(i / W) + 0.5) / H - 0.5; if (z < 0.115 && side > 0 && a0[i * 4] + a0[i * 4 + 1] > 0.02) mask.push(i); }
      const curve = [], T0 = t; let half = null, gone = null, first = 0; for (let n = 0; n <= 60; n++) { const a = D.sample(); let r = 0, g = 0, wet = 0; for (const i of mask) { r += a[i * 4]; g += a[i * 4 + 1]; if (a[i * 4] + a[i * 4 + 1] > 0.02) wet++; } if (!n) first = r + g; if (half === null && r + g < first / 2) half = t - T0; if (gone === null && r + g < first * 0.05) gone = t - T0; if (n % 4 === 0 || n < 3) curve.push([+(t - T0).toFixed(1), +(r / mask.length).toFixed(3), +(g / mask.length).toFixed(3), +(wet * dA * 1e4).toFixed(1)]); for (let k = 0; k < 30; k++) step(false); if (gone !== null) break; }
      out[foot] = { columns: 's since the foot left, mean film um, mean dew um, wet cm2', curve, half, gone, flat: +(first / mask.length / (evaporation(21) * 1e6)).toFixed(1) };
      if (foot === 'bare') { d.goto({ scene: 'tile', shoe: 'none', foot, phase: 0, warm: 1 }); on.fill(0); off.fill(-1); t = 0; const E = d.act.damp, rows = [], clear = new Float32Array(on.length);      // clear: gap at the end, mm. The far foot is still down then and goes on warming its tile
         while (t < 2.9) { for (let k = 0; k < 6; k++) step(true); d.renderer.readRenderTargetPixels(E.under.target, 0, 0, W, H, u); for (let j = 0; j < H / 2; j++) for (let i = 0; i < hW; i++) { const g = h(u[(2 * (H / 2 - 1 - j) * W + (2 * i + hW) % W) * 4]), q = j * hW + i; clear[q] = g; if (g < 0.3) { on[q] += 0.1; off[q] = -1; } else if (on[q] > 0 && off[q] < 0) off[q] = t - 0.05; } }
        for (let n = 0; n < 5; n++) { const a = E.sample(E.heat[0]); let e = 0, m = 0, c = 0; for (let q = 0; q < on.length; q++) if (on[q] > 0.9 && off[q] > 0 && clear[q] > 3) { const want = 4.36 * afterglow(on[q] + t - off[q], on[q]); e += a[q * 4]; m += want; c++; } if (c) rows.push({ s: +t.toFixed(1), K: +(e / c).toFixed(2), theory: +(m / c).toFixed(2), cells: c }); for (let k = 0; k < 90; k++) step(false); } out.warmth = rows; }
    } return out;
  },
  // how much faster each spot of that print dries than a wide wet floor: CPU approximation and actual GPU flux against the diffusion equation in the still layer above it, solved in three dimensions
  edge: async () => {
    const { AIR, evaporation } = await import('/src/fx/physics.js'), { SIGMA } = await import('/src/fx/damp.js'), d = shoefit; d.goto({ scene: 'tile', shoe: 'none', foot: 'bare', phase: 0, warm: 1 }); for (let i = 0; i < 174; i++) d.step(1 / 60 / 1.4, 1 / 60, false); const D = d.act.damp, W = D.state[0].width, H = D.state[0].height, a = D.sample(), h = D.uniforms.uSize.value.x / W / 2, wet0 = (i, j) => { const q = (((i % W) + W) % W + j * W) * 4; return a[q] + a[q + 1] > 0.01; }; let i0 = 1e9, i1 = -1e9, j0 = 1e9, j1 = -1e9; for (let j = H / 2; j < H; j++) for (let i = -130; i < 122; i++) if (wet0(i, j)) { i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
    const pad = 8, nx = (i1 - i0 + 1 + 2 * pad) * 2, ny = (j1 - j0 + 1 + 2 * pad) * 2, nz = Math.round(AIR.layer / h), m = new Uint8Array(nx * ny); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) m[y * nx + x] = wet0(i0 - pad + (x >> 1), j0 - pad + (y >> 1)) ? 1 : 0;
    const c = new Float32Array(nx * ny * nz); for (let z = 0; z < nz; z++) for (let q = 0; q < nx * ny; q++) c[z * nx * ny + q] = m[q] * (1 - (z + 0.5) / nz); const N = nx * ny; for (let it = 0; it < 260; it++) for (let red = 0; red < 2; red++) for (let z = 0; z < nz; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1 + ((z + y + red) & 1); x < nx - 1; x += 2) { const q = z * N + y * nx + x; let s = c[q - 1] + c[q + 1] + c[q - nx] + c[q + nx], k = 4; if (z) { s += c[q - N]; k++; } else if (m[q]) { s += 2; k += 2; } if (z < nz - 1) { s += c[q + N]; k++; } else k += 2; c[q] += 1.75 * (s / k - c[q]); }
    const G = Math.ceil(3 * SIGMA / h), w = Array.from({ length: 2 * G + 1 }, (_, i) => Math.exp(-0.5 * ((i - G) * h / SIGMA) ** 2)), sum = w.reduce((p, v) => p + v, 0), b1 = new Float32Array(N), b2 = new Float32Array(N); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let s = 0; for (let i = -G; i <= G; i++) { const X = x + i; if (X >= 0 && X < nx) s += w[i + G] * m[y * nx + X]; } b1[y * nx + x] = s / sum; } for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let s = 0; for (let i = -G; i <= G; i++) { const Y = y + i; if (Y >= 0 && Y < ny) s += w[i + G] * b1[Y * nx + x]; } b2[y * nx + x] = s / sum; }
    const gain = (C) => { C = Math.min(0.9999, Math.max(0.02, C)); const y = 2 * C - 1, l = Math.log(1 - y * y), t = 4.3308 + 0.5 * l, x = Math.sign(y) * Math.sqrt(Math.sqrt(t * t - l / 0.147) - t) * SIGMA * Math.SQRT2; return 1 / Math.sqrt(1 - Math.exp(-Math.PI / AIR.layer * Math.max(x - 1.8e-4, 2e-4))) * Math.max(1, 0.5 / C); };
    // Remove the feet for one step. Use the solver's own half-float
    // blurred mask and the actual film + dew loss, at native resolution.
    const dt = 1 / 60, half = d.THREE.DataUtils.fromHalfFloat;
    for (const { o } of D.under.soles) o.visible = false;
    D.update(dt, D.uniforms.uTravel.value);
    const after = D.sample(), heat = D.sample(D.heat[0]), mask = new Uint16Array(W * H * 4);
    d.renderer.readRenderTargetPixels(D.edge[1], 0, 0, W, H, mask);
    const native = (i, j) => {
      const x = (i + W) % W, k = (j * W + x) * 4;
      const at = (u, v) => heat[(Math.floor(v / 2) * W / 2 + Math.floor(((u + W) % W) / 2)) * 4];
      // Bilinear heat lookup at the centre of the full-resolution cell.
      const dx = x % 2 ? 1 : -1, dy = j % 2 ? 1 : -1;
      const T = (9 * at(x, j) + 3 * at(x + dx, j) + 3 * at(x, j + dy) + at(x + dx, j + dy)) / 16;
      const flux = (a[k] + a[k + 1] - after[k] - after[k + 1]) / dt;
      return { flux, blur: half(mask[k]), gpu: flux / (1e6 * evaporation(AIR.T + T)) };
    };
    const dew = { cells: 0, flux: 0 };
    for (let j = j0 - pad; j <= j1 + pad; j++) for (let i = i0 - pad; i <= i1 + pad; i++) {
      const k = (j * W + (i + W) % W) * 4;
      if (a[k] === 0 && a[k + 1] > 0) { dew.cells++; dew.flux += native(i, j).flux; }
    }
    const bins = [[0, 1], [1, 2], [2, 3], [3, 5], [5, 99]].map(([p, q]) => ({ mm: `${p}-${q}`, p, q, n: 0 }));
    const mean = { n: 0 }, R = Math.ceil(0.006 / h);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (m[y * nx + x]) {
      let far = 99;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const X = x + i, Y = y + j;
        if (X >= 0 && Y >= 0 && X < nx && Y < ny && !m[Y * nx + X]) far = Math.min(far, Math.hypot(i, j));
      }
      const q = y * nx + x, mm = (far - 0.5) * h * 1000;
      const samples = { solved: 2 * (1 - c[q]) * nz, cpu: gain(b2[q]), ...native(i0 - pad + (x >> 1), j0 - pad + (y >> 1)) };
      for (const b of [mean, bins.find((o) => mm >= o.p && mm < o.q)]) {
        b.n++;
        for (const [k, v] of Object.entries(samples)) b[k] = (b[k] ?? 0) + v;
      }
    }
    if (!mean.n || !(mean.gpu > 0) || d.renderer.getContext().getError()) throw Error('invalid GPU edge measurement');
    function avg(b) {
      const result = { mm: b.mm, samples: b.n };
      for (const k of ['solved', 'cpu', 'blur', 'gpu', 'flux']) result[k] = +(b[k] / b.n).toFixed(4);
      return result;
    }
    return { cells: [nx, ny, nz], cm2: +(mean.n * h * h * 1e4).toFixed(1), fluxUnit: 'µm/s',
      mean: avg(mean), bins: bins.filter((b) => b.n).map(avg), dewOnly: { cells: dew.cells, flux: dew.cells ? dew.flux / dew.cells : null } };
  },
  // Frozen pose and no external sources or sinks. Move only the leg groups,
  // so the initial contact and its debit cannot silently use different poses.
  transfer: async (foot) => {
    const d = shoefit, r = d.renderer, { Color, DataUtils } = d.THREE;
    d.goto({ scene: 'wet', shoe: 'none', foot, wade: 'stand', phase: 0.1, warm: 1 });
    const { water: w, soaks } = d.act, out = {}, dt = 1 / 60;
    w.lapse = 0; w.drops.length = 0; w.pond.image.data.fill(0); w.pond.needsUpdate = true;
    const total = () => soaks.reduce((v, s) => { const q = s.read(); return v + q.film + q.held; }, 0);
    const film = () => {
      const t = w.film[0], u = new Uint16Array(t.width * t.height * 4);
      r.readRenderTargetPixels(t, 0, 0, t.width, t.height, u);
      let ml = 0;
      for (let i = 0; i < u.length; i += 4) ml += DataUtils.fromHalfFloat(u[i]);
      return ml * (w.length / t.width) * (w.width / t.height);
    };
    const color = r.getClearColor(new Color()), alpha = r.getClearAlpha(), was = r.getRenderTarget();
    const rest = d.legs.map((l) => l.group.position.clone());
    for (const mode of ['still', 'slide', 'lift']) {
      for (const t of w.film) w.clear(t);
      for (const s of soaks) {
        s.dry = 0; s.clear();
        r.setRenderTarget(s.state[0]); r.setClearColor(new Color(20, 0, 0), 1); r.clear();
        r.setRenderTarget(was); r.setClearColor(color, alpha);
        s.uniforms.tSoak.value = s.state[0].texture;
      }
      const before = total();
      for (let i = 0; i < 12; i++) {
        d.legs.forEach((l, j) => {
          l.group.position.copy(rest[j]);
          if (mode === 'slide') l.group.position.z += i * 0.006;
          if (mode === 'lift' && i > 0) l.group.position.y += 0.03;
          l.group.updateMatrixWorld(true);
          soaks[j].wade(w, 0); soaks[j].update(dt);
        });
        w.update(dt, 0);
      }
      const lost = before - total(), gained = film(), delta = gained - lost;
      if (!(gained > 1e-6) || Math.abs(delta) > 0.01 * gained || !Number.isFinite(delta)) throw Error(`unbalanced transfer ${foot} ${mode} ${lost}/${gained}`);
      out[mode] = { lost, gained, delta, offPct: gained > 1e-6 ? 100 * delta / gained : null };
    }
    return { [foot]: out };
  },
  // a sock that walks out of a puddle: what it loses the stone has; how high the water climbs while it stands
  wade: async (foot) => {
    const d = shoefit, out = {}, h = d.THREE.DataUtils.fromHalfFloat; {
      d.goto({ scene: 'wet', shoe: 'none', foot, wade: 'stand', phase: 0, warm: 1 }); const w = d.act.water, go = (s) => { for (let i = Math.round(s * 60); i > 0; i--) d.step(1 / 60 / 1.4, 1 / 60, false); }, stone = () => { const t = w.film[0], u = new Uint16Array(t.width * t.height * 4); d.renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, u); let s = 0; for (let j = 0; j < t.height; j++) for (let i = 0; i < t.width; i++) { s += h(u[(j * t.width + i) * 4]); } return s * (w.length / t.width) * (w.width / t.height); }, held = () => d.act.soaks.map((k) => { const r = k.read(); return r.film + r.held; });
      go(13.5); const k = d.act.soaks[0], r = k.read(), o = d.legs[0].outer, T = o.geometry.attributes.aTube.array, a = k.sample(), v = new d.THREE.Vector3(); let top = 0; for (let i = 0; i < o.n; i++) { if (!o.used[i] || T[i * 3 + 2] < 0.01) continue; const c = Math.floor((((Math.atan2(T[i * 3 + 1], T[i * 3]) / 6.2831853) % 1) + 1) % 1 * k.cols), q = Math.min(k.rows - 1, Math.floor(T[i * 3 + 2] * k.rows)); if (a[(q * k.cols + c) * 4 + 1] > 0.2 * k.knit.hold * 1e6) top = Math.max(top, v.set(o.p[i * 3], o.p[i * 3 + 1], o.p[i * 3 + 2]).applyMatrix4(d.legs[0].root.matrixWorld).y * 1000); }
      w.lapse = 0; d.act.soaks.forEach((s) => { s.dry = 0; }); go(17.1 - 13.5); w.pond.image.data.fill(0); w.pond.needsUpdate = true; w.depth = () => 0; w.drops.length = 0; d.act.splash.update = () => {}; go(0.1);      // from here on the stone has no water of its own
      const s0 = stone(), h0 = held(); go(3); const s1 = stone(), h1 = held(), lost = h0[0] + h0[1] - h1[0] - h1[1]; out[foot] = { after13s: { ml: +(r.film + r.held).toFixed(2), topMM: +top.toFixed(1) }, onStone: { sockLostML: +lost.toFixed(4), stoneGotML: +(s1 - s0).toFixed(4), off: +(((s1 - s0) / lost - 1) * 100).toFixed(1) } };
    } return out;
  },
  // ink fed to one end of a thin knit: how far the water, the quick dye and the slow dye have got
  dyes: async () => {
    const { Soak } = await import('/src/fx/soak.js'), P = await import('/src/fx/physics.js'), { DataTexture, RGBAFormat, FloatType } = shoefit.THREE, rows = 160, length = 0.08, s = new Soak(shoefit.renderer, { cols: 4, rows, step: 1 / 250 }).flat({ knit: P.KNITS.thin, width: 0.0025, length, t: 2e-4 }); s.dry = 0; s.ink = 1; s.main.material.uniforms.uInk.value = 1; const a = new Float32Array(4 * rows * 4); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) a[(j * 4 + i) * 4] = 4000; const tex = new DataTexture(a, 4, rows, RGBAFormat, FloatType); tex.needsUpdate = true; const keep = s.state[0]; s.state[0] = { texture: tex }; s.advance(); s.state[1] = keep;
    const out = []; let t = s.step; for (const q of [5, 20, 60]) { s.run(q - t); t = q; const b = s.sample(), at = (k, lim) => { let j = rows - 1; while (j > 0 && b[j * 16 + k] < lim) j--; return +((j + 0.5 - 4) * length / rows * 1000).toFixed(1); }; let water = 0, blue = 0; for (let j = 0; j < rows; j++) { water += b[j * 16 + 1]; blue += b[j * 16 + 2]; } out.push({ s: q, waterMM: at(1, 0.6), quickMM: at(3, 0.6), blueMM: at(2, 0.6), washburn: +(P.washburn(P.KNITS.thin, q) * 1000).toFixed(1), dyePerWater: +(blue / water).toFixed(3) }); } return out;
  },
  // how much light a sock lets through, dry and wet: only the sock is drawn, on nothing, and its alpha read back; the thick one is opaque, so there it is how much darker it gets
  light: async () => {
    const d = shoefit, T = d.THREE, out = {}, rt = new T.WebGLRenderTarget(720, 450, { type: T.FloatType, samples: 0 }), px = new Float32Array(720 * 450 * 4), r = d.renderer; for (const foot of ['thin', 'thick']) {
      d.goto({ scene: 'ink', shoe: 'none', foot, phase: 0, warm: 1 }); const leg = d.legs[0], s = d.act.soak, sock = []; leg.group.traverse((o) => { if (o.isMesh && o.geometry === leg.outer.geometry) sock.push(o); }); const scene = d.act.legs[0].group.parent, hidden = []; const shoot = () => {
        scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine) && !sock.includes(o) && o.visible) { o.visible = false; hidden.push(o); } }); const bg = scene.background, a = r.getClearAlpha(), was = r.getRenderTarget(); scene.background = null; r.setClearAlpha(0); r.setRenderTarget(rt); r.clear(); r.render(scene, d.stage.camera); r.readRenderTargetPixels(rt, 0, 0, 720, 450, px); r.setRenderTarget(was); r.setClearAlpha(a); scene.background = bg; hidden.splice(0).forEach((o) => { o.visible = true; }); return px.slice(); };
      const fill = (um) => { const t = s.state[0], a = new Float32Array(t.width * t.height * 4); for (let i = 1; i < a.length; i += 4) a[i] = um; const tex = new T.DataTexture(a, t.width, t.height, T.RGBAFormat, T.FloatType); tex.needsUpdate = true; tex.minFilter = tex.magFilter = T.NearestFilter; return tex; }, set = (um) => { const u = s.uniforms.tSoak, keep = u.value; u.value = fill(um); const p = shoot(); u.value = keep; return p; };
      const a = set(0), b = set(s.knit.hold * 1e6); let ta = 0, tb = 0, la = 0, lb = 0, n = 0; for (let i = 0; i < a.length; i += 4) if (a[i + 3] > 0.05) { ta += 1 - a[i + 3]; tb += 1 - b[i + 3]; la += a[i] + a[i + 1] + a[i + 2]; lb += b[i] + b[i + 1] + b[i + 2]; n++; } out[foot] = foot === 'thin' ? { pixels: n, dry: +(ta / n).toFixed(3), wet: +(tb / n).toFixed(3) } : { pixels: n, brightness: +(lb / la).toFixed(3) };
    } rt.dispose(); return out;
  },
};
// a call may take 14 s: the long parts go foot by foot
const FEET = ['bare', 'thin', 'thick'], names = (A.only || Object.keys(PARTS)).flatMap((n) => (['print', 'wade', 'transfer'].includes(n) ? FEET.map((f) => `${n}:${f}`) : [n])), got = {};
if (!names.length || names.some((name) => !Object.hasOwn(PARTS, name.split(':')[0]))) throw Error('unknown or empty liquid selection');
const pending = names.slice(), pages = [task.page('p1')];
async function run(page) {
  while (pending.length) {
    const n = pending.shift(), [part, foot] = n.split(':');
    await page.goto(`http://localhost:${A.port || 5188}/?shot=1&phase=0`);
    await page.waitForFunction(() => window.shoefit, undefined, { timeout: 30000 });
    await page.evaluate(() => { shoefit.S.manual = true; });
    const t = Date.now(), o = await page.evaluate(PARTS[part], foot ?? null);
    if (foot) Object.assign(got[part] ||= {}, o); else got[n] = o;
    console.log(n, `${((Date.now() - t) / 1000).toFixed(1)} s`, JSON.stringify(o));
  }
}
try {
  while (pages.length < Math.min(4, names.length)) pages.push(await task.newPage());
  const runs = await Promise.allSettled(pages.map(run));
  for (const r of runs) if (r.status === 'rejected') throw r.reason;
  // A partial experiment cannot certify rows from another revision.
  const missing = Object.keys(PARTS).filter((n) => !(n in got));
  if (A.out) writeFileSync(A.out, JSON.stringify({ run: { build: 'dev', revision: A.revision ?? null, names, missing }, ...got }, null, 1));
} finally { await Promise.all(pages.slice(1).map((p) => p.close())); }
