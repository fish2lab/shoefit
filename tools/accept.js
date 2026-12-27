// Acceptance numbers of docs/AUDIT-codex-2026-12-27.md that need a GPU.   (Vite dev server on :5188)
// cat tools/lib.js tools/accept.js | ego-browser nodejs      Prints one JSON line per item and throws at the end if a limit is missed.
const p1 = task.page('p1'), out = []; const say = (item, ok, r) => { out.push(ok); console.log(JSON.stringify({ item, ok, ...r })); };

// 2  a frame reached by skipping is the frame reached by rendering
await p1.cdp('Emulation.setDeviceMetricsOverride', { width: 384, height: 216, deviceScaleFactor: 1, mobile: false });
await p1.goto(`http://localhost:${PORT}/film.html`); await p1.waitForFunction(() => window.film, undefined, { timeout: 30000 });
{
  const r = await p1.evaluate(() => {
    const c = document.querySelector('#type'), N = 4, px = () => c.getContext('2d').getImageData(0, 0, c.width, c.height).data, live = () => film.world.act.splash.live.length;
    film.open('ripple'); let at = 0, most = 0; while (film.f < 30) { film.skip(film.f + 1, N); if (live() > most) { most = live(); at = film.f; } }      // the frame with most drops in the air
    const run = (skip) => { film.open('ripple'); if (skip) film.skip(at - 1, N); while (film.f < at) film.frame(N); return { a: px(), drops: live() }; }, A = run(false), B = run(true); let changed = 0, max = 0; for (let i = 0; i < A.a.length; i++) { const d = Math.abs(A.a[i] - B.a[i]); if (d) changed++; max = Math.max(max, d); } return { frame: at, changed, max, drops: [A.drops, B.drops] };
  }); say(2, r.max === 0 && r.drops[0] > 0 && r.drops[0] === r.drops[1], { shot: 'ripple', ...r });
}
const page = await openShoefit(p1, '', { w: 1280, h: 720, dpr: 1 });
await page.evaluate(() => { window.frameOf = () => { const g = shoefit.renderer.getContext(), w = g.drawingBufferWidth, h = g.drawingBufferHeight, a = new Uint8Array(w * h * 4); shoefit.draw(); g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, a); return a; }; window.differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) >= 10) n++; return n; }; });

// 6  the ground does not change where its simulation wraps round: the step across the seam changes as little as the next one
for (const [scene, o, seam] of [['tile', { move: 'walk', shoe: 'none', foot: 'bare' }, 2.4 / 0.94], ['wet', { wade: 'walk' }, 3]]) {
  const r = await page.evaluate(({ scene, o, seam }) => { const d = shoefit, e = 1e-6; d.goto({ scene, ...o, pair: 'both', warm: 10, phase: seam - e, blur: false }); const a = frameOf(), again = differ(a, frameOf()); d.step(2 * e, 2.8 * e, false); const b = frameOf(); d.step(2 * e, 2.8 * e, false); return { seam: differ(a, b), next: differ(b, frameOf()), again }; }, { scene, o, seam });
  say(6, r.seam <= r.next + 100, { scene, ...r });
}
// 10  what is asked for is what is worn; frozen means frozen; there and back is the same
{
  const r = await page.evaluate(() => {
    const d = shoefit, S = d.S, pick = () => [S.scene, S.shoe, S.foot].join(); d.goto({ scene: 'walk', foot: 'thin', shoe: 'maryjane', phase: 0.3 }); d.goto({ scene: 'ink', foot: 'thick', phase: 0.3 }); const ink = pick();
    d.goto({ scene: 'wet', wade: 'stand', shoe: 'maryjane', foot: 'thin', phase: 0.1, warm: 5 }); const shod = [!!d.act.soaks, 'soaked' in d.act.read()]; d.set({ shoe: 'none', foot: 'thick' }); const bare = [!!d.act.soaks, d.act.read().soaked?.length]; d.set({ shoe: 'maryjane' }); const back = [!!d.act.soaks, 'soaked' in d.act.read()];
    d.goto({ scene: 'wet', wade: 'stand', shoe: 'none', foot: 'thick', phase: 0.1, warm: 5 }); const w0 = d.act.read().soaked, a = frameOf(); for (let i = 0; i < 30; i++) d.draw(); const w1 = d.act.read().soaked, still = differ(a, frameOf()); for (let i = 0; i < 60; i++) d.step(0, 1 / 60, false); const w2 = d.act.read().soaked;
    return { ink, shod, bare, back, frozen: [w0, w1], redraw: still, observed: w2 };
  });
  say(10, r.ink === 'ink,none,thick' && !r.shod[0] && !r.shod[1] && r.bare[0] && r.bare[1] === 2 && !r.back[0] && !r.back[1] && String(r.frozen[0]) === String(r.frozen[1]) && r.redraw === 0 && r.observed[0] > r.frozen[0][0], r);
}
// 13  one shoe in the water wets one shoe
{
  const r = await page.evaluate(() => { const d = shoefit; d.goto({ scene: 'wet', wade: 'walk', shoe: 'maryjane', foot: 'thin', pair: 'both', phase: -0.1, warm: 2 }); let first = null; for (let i = 0; i < 40; i++) { d.step(1 / 84, 1 / 60, false); const q = d.act.read(); if (!first && Math.max(...q.soles) > 0.5) first = { phase: +d.S.phase.toFixed(3), soles: q.soles, leather: q.leather }; } return { first, later: d.act.read().leather }; });
  say(13, r.first && Math.abs(r.first.leather[0] - r.first.leather[1]) > 0.01, r);
}
// 14  what is on screen does not depend on which variant was compiled first
{
  const r = await page.evaluate(() => { const d = shoefit, at = (foot) => { d.goto({ scene: 'walk', shoe: 'none', foot, phase: 0.2, warm: 10, blur: false }); return frameOf(); }; const a = at('bare'), b = at('thin'), a2 = at('bare'), b2 = at('thin'); return { bare: differ(a, a2), thin: differ(b, b2) }; });
  say(14, r.bare === 0 && r.thin === 0, r);
}
// 17  a stroke leaves the same ink however fast it is drawn, across the seam of the tube and shorter than one step of the solver
{
  const r = await page.evaluate(() => {
    const d = shoefit; const one = (steps, dt, u0, u1) => { d.goto({ scene: 'ink', foot: 'thin', phase: 0, warm: 0 }); const k = d.act.soak; k.clear(); const before = k.poured, q = (f) => ({ u: u0 + (u1 - u0) * f, v: 0.3 }); for (let i = 0; i < steps; i++) { const a = q(i / steps), b = q((i + 1) / steps); k.pour(b.u, b.v, 0.0035, 0.2 / (steps * dt), a, 0, dt); k.update(dt); } for (let i = 0; i < 6; i++) k.update(1 / 60); const t = k.read(); return { poured: +(k.poured - before).toFixed(5), found: +(t.film + t.held).toFixed(4) }; };
    return { slow: one(60, 1 / 60, 0.10, 0.20), fast: one(6, 1 / 60, 0.10, 0.20), seam: one(30, 1 / 60, 0.46, 0.54), tap: one(1, 1 / 4000, 0.10, 0.10) };
  }); const v = Object.values(r); say(17, v.every((q) => Math.abs(q.poured - 0.2) < 0.002 && Math.abs(q.found / 0.2 - 1) < 0.02), r);
}
if (!out.every(Boolean)) throw Error(out.filter((x) => !x).length + ' limits missed');
