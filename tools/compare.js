// Renders the reference phases at 1280x720. ego-browser does not forward the environment, so arguments are prepended:
//   (echo 'globalThis.ARGS={out:"/abs/dir"}'; cat tools/compare.js) | ego-browser nodejs ; tools/compare.sh /abs/dir out.jpg
const { writeFileSync, mkdirSync } = await import('node:fs');
const OUT = ARGS.out, Q = ARGS.state || {}; mkdirSync(OUT, { recursive: true });
const NAME = globalThis.ARGS?.space || 'shoefit', have = (await listTaskSpaces()).find((s) => s.name === NAME), task = have ? await useTaskSpace(NAME) : await createTaskSpace(NAME), page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1.5, mobile: false });
await page.goto(`http://localhost:${globalThis.ARGS?.port || 5188}/?shot=1&phase=0.2`); await page.waitForFunction(() => window.shoefit || window.__err, undefined, { timeout: 30000 });
const err = await page.evaluate(() => window.__err); if (err) console.log('page error', err);
// clip frame 370 is heel strike, 84 frames per cycle
for (const f of (ARGS.frames || [374, 391, 404, 412, 420, 427, 436, 446])) {
  const [u, r] = await page.evaluate(([o, p]) => { const r = shoefit.goto({ ...o, cam: o.cam || 'hero', phase: p }); return [document.querySelector('#view').toDataURL('image/jpeg', .95), r]; }, [Q, ((f - 370) / 84 + 1) % 1]);
  writeFileSync(`${OUT}/${String(f).padStart(4, '0')}.jpg`, Buffer.from(u.split(',')[1], 'base64')); console.log(f, JSON.stringify(r));
}
