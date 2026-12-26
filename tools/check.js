// ego-browser nodejs < tools/check.js   (Vite on :5188)
// For every combination: one full cycle, deepest point of the outer layer outside the shoe cavity, and does the strap survive scrubbing.
const NAME = 'shoefit', task = (await listTaskSpaces()).some((s) => s.name === NAME) ? await useTaskSpace(NAME) : await createTaskSpace(NAME), page = task.page('p1');
await page.goto('http://localhost:5188/?shot=1'); await page.waitForFunction(() => window.shoefit, undefined, { timeout: 30000 });
let bad = 0; const page2 = await task.newPage(); await page2.goto('http://localhost:5188/?shot=1'); await page2.waitForFunction(() => window.shoefit, undefined, { timeout: 30000 });
const run = async (page, shoe) => { for (const foot of ['thin', 'thick', 'bare']) {
  const r = await page.evaluate((o) => {
    const d = shoefit; d.goto({ ...o, pair: 'one', open: false, phase: 0, cam: 'hero', warm: 6 }); const leg = d.legs[0], layer = leg.sock || leg.skin, s = leg.strap;
    const top = () => { let m = -1; for (let k = 1; k < s.x.length; k += 3) m = Math.max(m, s.x[k]); return m; };
    let through = 0, gap = 0, travel = [1, -1], strapTop = 1;
    for (let i = 0; i < 84; i++) {
      d.step(1 / 84, 1 / 60, false); gap = Math.max(gap, leg.heelGap()); if (s) { const t = s.travel(); travel = [Math.min(travel[0], t), Math.max(travel[1], t)]; }
      const p = layer.p; for (let k = 0; k < p.length; k += 3) {
        if (!layer.used[k / 3]) continue; const x = p[k], y = p[k + 1], z = p[k + 2]; if (!Number.isFinite(x + y + z)) throw Error('non-finite vertex');
        if (y > .16 || leg.last.rim(x, y, z) > -.002) continue; let pen = leg.last.sample(x, y, z);
        for (const b of leg.lobes) pen -= b.a * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2 + (z - b.z) ** 2) / b.r2); through = Math.max(through, pen);
      }
    }
    if (s) for (const p of [.5, .1, .8, .3, .95, .45, .7, .2]) { d.goto({ phase: p, warm: 1 }); strapTop = Math.min(strapTop, top()); }
    const mm = (v) => +(v * 1000).toFixed(2); return { ...o, throughMM: mm(through), heelGapMM: mm(gap), buckleMM: s ? travel.map(mm) : null, strapTopMM: s ? mm(strapTop) : null };
  }, { shoe, foot });
  if (r.throughMM > 1.8 || (r.strapTopMM ?? 999) < 90) bad++; console.log(JSON.stringify(r));     // the upper is 1.8 mm thick
} };
await Promise.all([run(page, 'maryjane'), run(page2, 'loafer')]); await page2.close();
console.log(bad ? `FAILED: ${bad}` : 'ok');
