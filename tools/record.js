// Stills and video frames of the fit and wet scenes:
//   (echo 'globalThis.ARGS={out:"/abs/tmp",root:"/abs/repo"}'; cat tools/lib.js tools/record.js) | ego-browser nodejs ; tools/encode.sh /abs/tmp
const ROOT = A.root || `${process.env.HOME}/Project/shoefit`, SHOTS = `${ROOT}/docs/shots`, HUD = '#fit,.tag:not([hidden])'; mkdirSync(A.out, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
const pages = await Promise.all([Promise.resolve(task.page('p1')), task.newPage(), task.newPage(), task.newPage()]);
/** cuts: [state to jump or switch to, frames]. The first settles, later ones only move the camera or repaint, so water and gait run on */
async function clip(page, scene, prefix, from, cuts, rate) {
  await openShoefit(page, `&scene=${scene}`); let k = from;
  for (const [c, [state, n]] of cuts.entries()) for (let i = 0; i < n; i += 21) {
    const urls = await page.evaluate(async ({ state, first, n, rate, hud }) => { if (state) { if (first) shoefit.goto(state); else shoefit.set(state); } const out = []; for (let i = 0; i < n; i++) { shoefit.step(rate / 84, 1 / 60); out.push(await grab(hud)); } return out; }, { state: i ? null : state, first: c === 0, n: Math.min(21, n - i), rate, hud: HUD });
    for (const u of urls) save(`${A.out}/${prefix}${String(k++).padStart(5, '0')}.jpg`, u);
  }
}
async function stills(page) {
  const rows = [];
  for (const [scene, list] of Object.entries({
    fit: [['gap', { phase: 0.25, warm: 84 }], ['press', { phase: 0.5, heat: 'press', warm: 20 }], ['toe', { phase: 0.45, cam: 'toe', heat: 'gap', focus: 0, warm: 20 }], ['heel', { phase: 0.62, cam: 'heel', focus: 2, warm: 20 }], ['side', { phase: 0.25, cam: 'side', focus: 3, warm: 60 }]],
    wet: [['strike', { phase: 3.02, warm: 84 }], ['ripple', { phase: 3.62, warm: 50 }], ['low', { phase: 3.68, cam: 'low', warm: 6 }], ['upper', { phase: 4.2, cam: 'upper', warm: 50 }], ['prints', { phase: 5.2, cam: 'prints', warm: 110 }], ['loafer', { phase: 5.3, cam: 'hero', shoe: 'loafer', foot: 'thick', warm: 160 }]],
  })) { await openShoefit(page, `&scene=${scene}`); for (const [name, state] of list) { const [u, r] = await page.evaluate(async ([o, hud]) => { const r = shoefit.goto(o); return [await grab(hud), r]; }, [state, HUD]); save(`${SHOTS}/${scene}-${name}.jpg`, u); if (r.fit) rows[0] = r.fit; } }
  writeFileSync(`${ROOT}/docs/fit.json`, '[\n' + rows[0].map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n]\n');
}
const t0 = Date.now();
await Promise.all([
  stills(pages[0]),
  clip(pages[1], 'fit', 'f', 0, [[{ phase: 0.9, warm: 84 }, 210], [{ heat: 'press' }, 168], [{ cam: 'toe', focus: 0, heat: 'gap' }, 105], [{ cam: 'heel', focus: 2 }, 126]], 0.6),
  clip(pages[2], 'wet', 'r', 0, [[{ phase: 2.75, warm: 84 }, 252], [{ cam: 'low' }, 168]], 1),
  clip(pages[3], 'wet', 'r', 420, [[{ phase: 7.75, cam: 'upper', warm: 84 }, 105], [{ cam: 'prints' }, 189]], 1),
]);
await Promise.all(pages.slice(1).map((p) => p.close())); console.log(((Date.now() - t0) / 1000).toFixed(0) + ' s');
