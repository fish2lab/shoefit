// Stills, metrics and video frames:  (echo 'globalThis.ARGS={out:"/abs/tmp/dir"}'; cat tools/capture.js) | ego-browser nodejs ; tools/encode.sh /abs/tmp/dir
const { writeFileSync, mkdirSync, rmSync } = await import('node:fs');
const ROOT = globalThis.ARGS?.root || `${process.env.HOME}/Project/shoefit`, FR = ARGS.out; mkdirSync(FR, { recursive: true }); mkdirSync(`${ROOT}/docs/shots`, { recursive: true });
const NAME = globalThis.ARGS?.space || 'shoefit', task = (await listTaskSpaces()).some((s) => s.name === NAME) ? await useTaskSpace(NAME) : await createTaskSpace(NAME);
const save = (f, u) => writeFileSync(f, Buffer.from(u.split(',')[1], 'base64'));
const open = async (page) => {
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1.5, mobile: false });
  await page.goto(`http://localhost:${globalThis.ARGS?.port || 5188}/?shot=1`); await page.waitForFunction(() => window.shoefit, undefined, { timeout: 30000 });
  await page.evaluate(() => {
    const v = document.querySelector('#view'), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1280; c.height = 720;
    window.grab = (label) => { g.drawImage(v, 0, 0, 1280, 720); if (label) { g.font = '500 18px sans-serif'; g.fillStyle = '#0e101aaf'; g.beginPath(); g.roundRect(28, 26, g.measureText(label).width + 36, 42, 21); g.fill(); g.fillStyle = '#fff'; g.fillText(label, 46, 53); } return c.toDataURL('image/jpeg', .93); };
  });
  return page;
};
const combos = ['maryjane', 'loafer'].flatMap((shoe) => ['thin', 'thick', 'bare'].map((foot) => ({ shoe, foot }))), detail = (c) => (c.shoe === 'maryjane' ? 'buckle' : 'top');
const clip = (page, from, n, state, prefix, label) => page.evaluate(({ from, n, state, label }) => { if (state) shoefit.goto(state); const out = []; for (let i = 0; i < n; i++) { shoefit.step(1 / 84, 1 / 60); out.push(grab(label)); } return out; }, { from, n, state, label }).then((a) => a.forEach((u, i) => save(`${FR}/${prefix}${String(from + i).padStart(5, '0')}.jpg`, u)));
const stills = async (page) => {
  const rows = [];
  for (const c of combos) for (const [tag, cam, phase] of [['walk', 'hero', .62], ['stance', 'hero', .25], ['heel', 'heel', .62], ['detail', detail(c), .5]]) {
    const [u, m] = await page.evaluate((o) => { const m = shoefit.goto(o); return [grab(), m]; }, { ...c, cam, phase }); save(`${ROOT}/docs/shots/${c.shoe}-${c.foot}-${tag}.jpg`, u); const { sim, ...rest } = m; rows.push({ ...c, cam, phase, ...rest });
  }
  writeFileSync(`${ROOT}/docs/metrics.json`, '[\n' + rows.map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n]\n');
};
// frames 340-475 of the reference clip, its steady straight walk: 84 frames per cycle, heel strike at 370
const versus = async (page) => { for (let k = 0; k < 136; k += 17) await clip(page, k, 17, k ? null : { foot: 'thin', shoe: 'maryjane', cam: 'hero', phase: ((339 - 370) / 84 + 1) % 1, warm: 60 }, 'c'); };
const N = { thin: '薄白丝', thick: '厚白袜', bare: '裸足', maryjane: '玛丽珍', loafer: '乐福鞋' };
const walk = async (page, list, n) => { for (const c of list) for (const [cam, len] of [['hero', 126], [detail(c), 84], ['heel', 63]]) for (let k = 0; k < len; k += 21) { await clip(page, n, 21, k ? null : { ...c, cam, phase: cam === 'hero' ? .9 : cam === 'heel' ? .25 : .1, warm: 60 }, 'w', `${N[c.foot]} · ${N[c.shoe]}`); n += 21; } };
const extra = await Promise.all([1, 2, 3].map(() => task.newPage())), pages = await Promise.all([task.page('p1'), ...extra].map(open));
await Promise.all([stills(pages[0]), versus(pages[1]), walk(pages[2], combos.slice(0, 3), 0), walk(pages[3], combos.slice(3), 819)]); await Promise.all(extra.map((p) => p.close()));
