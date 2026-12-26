// Stills and video frames of the fit and wet scenes; with only:"new" of the tiles, the chair and the mirror:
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
async function stills(page, scenes) {
  const rows = [];
  for (const [scene, list] of Object.entries(scenes || {
    fit: [['gap', { phase: 0.25, warm: 84 }], ['press', { phase: 0.5, heat: 'press', warm: 20 }], ['toe', { phase: 0.45, cam: 'toe', heat: 'gap', focus: 0, warm: 20 }], ['heel', { phase: 0.62, cam: 'heel', focus: 2, warm: 20 }], ['side', { phase: 0.25, cam: 'side', focus: 3, warm: 60 }]],
    wet: [['strike', { phase: 3.02, warm: 84 }], ['ripple', { phase: 3.62, warm: 50 }], ['low', { phase: 3.68, cam: 'low', warm: 6 }], ['upper', { phase: 4.2, cam: 'upper', warm: 50 }], ['prints', { phase: 5.2, cam: 'prints', warm: 110 }], ['loafer', { phase: 5.3, cam: 'hero', shoe: 'loafer', foot: 'thick', warm: 160 }]],
  })) { await openShoefit(page, `&scene=${scene}`); for (const [name, state] of list) { const [u, r] = await page.evaluate(async ([o, hud]) => { const r = shoefit.goto(o); return [await grab(hud), r]; }, [state, HUD]); save(`${SHOTS}/${scene}-${name}.jpg`, u); if (r.fit) rows[0] = r.fit; } }
  if (rows[0]) writeFileSync(`${ROOT}/docs/fit.json`, '[\n' + rows[0].map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n]\n');
}
const t0 = Date.now(), MJ = { foot: 'thin', shoe: 'maryjane' }, BARE = { foot: 'bare', shoe: 'none' };
await Promise.all(A.only === 'new' ? [
  stills(pages[0], {
    tile: [['hero', { ...MJ, phase: 1.45, warm: 110 }], ['print', { ...BARE, phase: 2.7, cam: 'print', warm: 220 }], ['graze', { ...BARE, phase: 3.2, cam: 'graze', warm: 42 }], ['sole', { ...MJ, move: 'walk', phase: 2.60, cam: 'sole', warm: 120 }], ['loafer', { move: 'walk', foot: 'thick', shoe: 'loafer', phase: 4.3, cam: 'hero', warm: 90 }]],
    seat: [['hero', { ...MJ, phase: 3.0, warm: 120 }], ['sole', { phase: 3.6, cam: 'sole', warm: 40 }], ['heel', { phase: 4.1, cam: 'heel', shoe: 'loafer', warm: 60 }], ['bare', { ...BARE, phase: 4.7, cam: 'front', warm: 60 }]],
    mirror: [['hero', { ...MJ, phase: 1.62, warm: 100 }], ['glass', { phase: 1.75, cam: 'glass', warm: 10 }], ['bevel', { phase: 1.9, cam: 'bevel', warm: 12 }], ['sole', { phase: 1.66, cam: 'sole', warm: 70 }]],
  }),
  clip(pages[1], 'tile', 'n', 0, [[{ ...MJ, move: 'walk', phase: 0.9, warm: 84 }, 168], [{ ...BARE, move: 'stand', cam: 'print', phase: 0.75 }, 336]], 1),
  clip(pages[2], 'seat', 'n', 504, [[{ ...MJ, phase: 0.9, warm: 84 }, 252], [{ cam: 'sole' }, 168]], 1),
  clip(pages[3], 'mirror', 'n', 924, [[{ ...MJ, phase: 0.9, warm: 84 }, 252], [{ cam: 'glass' }, 126]], 1),
] : [
  stills(pages[0]),
  clip(pages[1], 'fit', 'f', 0, [[{ phase: 0.9, warm: 84 }, 210], [{ heat: 'press' }, 168], [{ cam: 'toe', focus: 0, heat: 'gap' }, 105], [{ cam: 'heel', focus: 2 }, 126]], 0.6),
  clip(pages[2], 'wet', 'r', 0, [[{ phase: 2.75, warm: 84 }, 252], [{ cam: 'low' }, 168]], 1),
  clip(pages[3], 'wet', 'r', 420, [[{ phase: 7.75, cam: 'upper', warm: 84 }, 105], [{ cam: 'prints' }, 189]], 1),
]);
await Promise.all(pages.slice(1).map((p) => p.close())); console.log(((Date.now() - t0) / 1000).toFixed(0) + ' s');
