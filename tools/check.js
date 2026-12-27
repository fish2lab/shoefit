// ego-browser nodejs < tools/check.js   (Vite on :5188)
// Every scene runs a cycle and frees what it allocated. Then, for every combination: one full cycle, deepest point of the outer layer outside the shoe cavity, and does the strap survive scrubbing.
const URL = `http://localhost:${globalThis.ARGS?.port || 5188}/?shot=1`, NAME = globalThis.ARGS?.space || 'shoefit', task = (await listTaskSpaces()).some((s) => s.name === NAME) ? await useTaskSpace(NAME) : await createTaskSpace(NAME), page = task.page('p1');
let bad = 0, count = 0;
const start = async (p) => { await p.goto(URL); await p.waitForFunction(() => window.shoefit, undefined, { timeout: 30000 }); };
const run = async (page, shoe) => { for (const fit of ['force', 'curve']) for (const foot of ['thin', 'thick', 'bare']) {
  const r = await page.evaluate((o) => {
    const d = shoefit; d.goto({ ...o, pair: 'one', open: false, phase: 0, cam: 'hero', warm: 6 }); const leg = d.legs[0], layer = leg.sock || leg.skin, s = leg.strap;
    const top = () => { let m = -1; for (let k = 1; k < s.x.length; k += 3) m = Math.max(m, s.x[k]); return m; };
    let through = 0, gap = 0, seated = 0, prev = 0, snap = 0, travel = [1, -1], strapTop = 1;
    for (let i = 0; i < 90; i++) {      // past the next touchdown: the heel must settle, not snap shut
      d.step(1 / 84, 1 / 60, false); { const h = leg.heelGap(); gap = Math.max(gap, h); snap = Math.max(snap, prev - h); prev = h; if (i > 8 && i < 18) seated = Math.max(seated, h); } if (s) { const t = s.travel(); travel = [Math.min(travel[0], t), Math.max(travel[1], t)]; }
      const p = layer.p; for (let k = 0; k < p.length; k += 3) {
        if (!layer.used[k / 3]) continue; const x = p[k], y = p[k + 1], z = p[k + 2]; if (!Number.isFinite(x + y + z)) throw Error('non-finite vertex');
        if (y > .16 || leg.last.rim(x, y, z) > -.002) continue; let pen = leg.last.sample(x, y, z);
        for (const b of leg.lobes) pen -= b.a * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2 + (z - b.z) ** 2) / b.r2); through = Math.max(through, pen);
      }
    }
    if (s) for (const p of [.5, .1, .8, .3, .95, .45, .7, .2]) { d.goto({ phase: p, warm: 1 }); strapTop = Math.min(strapTop, top()); }
    let drift = 0; for (const p of [.45, .55, .7]) { d.goto({ phase: p, warm: 1 }); const a = leg.slip; d.goto({ phase: p, warm: 80 }); drift = Math.max(drift, Math.abs(a - leg.slip) * 57.3); }
    const mm = (v) => +(v * 1000).toFixed(2); return { ...o, driftDeg: +drift.toFixed(2), throughMM: mm(through), heelGapMM: mm(gap), seatedMM: mm(seated), snapMM: mm(snap), buckleMM: s ? travel.map(mm) : null, strapTopMM: s ? mm(strapTop) : null };
  }, { shoe, foot, fit });
  count++;
  if (![r.throughMM, r.driftDeg, r.seatedMM, r.snapMM, r.heelGapMM, ...(shoe === 'maryjane' ? [r.strapTopMM, ...(r.buckleMM || [null])] : [])].every(Number.isFinite)) bad++;
  if (r.throughMM > 1.8 || r.driftDeg > 0.5 || r.seatedMM > 0.5 || (fit === 'force' && r.snapMM > 2) || r.heelGapMM < 1 || (r.strapTopMM ?? 999) < 90) bad++; console.log(JSON.stringify(r));     // the upper is 1.8 mm thick
} };
// one call per scene and lap: a call may take 15 s at most
const scenes = async (page) => {
  const ids = await page.evaluate(() => shoefit.SCENES.map((s) => s.id)), used = {};
  if (!ids.length || new Set(ids).size !== ids.length) throw Error('empty or duplicate scene selection');
  for (let lap = 0; lap < 3; lap++) for (const id of ids) {
    const r = await page.evaluate((id) => { const d = shoefit, gl = d.renderer.getContext(), mem = d.renderer.info.memory; d.goto({ scene: id, foot: 'thin', shoe: 'loafer', phase: 0, warm: 2 }); for (let i = 0; i < 84; i++) d.step(1 / 84, 1 / 60, i % 12 === 0); return { scene: id, finite: d.legs.every((l) => l.outer.p.every(Number.isFinite)), glError: gl.getError(), now: [mem.geometries, mem.textures] }; }, id);
    if (!r.finite || r.glError) bad++;
    if (lap === 1) used[id] = r.now; if (lap === 2) { r.leaked = r.now.map((v, i) => v - used[id][i]); delete r.now; if (r.leaked.some((v) => v > 0)) bad++; console.log(JSON.stringify(r)); }
  } };
const pages = [page];
try {
  for (let i = 0; i < 2; i++) pages.push(await task.newPage());
  await Promise.all(pages.map(start));
  const results = await Promise.allSettled([run(page, 'maryjane'), run(pages[1], 'loafer'), scenes(pages[2])]);
  for (const r of results) if (r.status === 'rejected') throw r.reason;
} finally { await Promise.all(pages.slice(1).map((p) => p.close())); }
if (bad || count !== 12) throw Error(`FAILED: ${bad} errors across ${count}/12 combinations`);
console.log('ok');
