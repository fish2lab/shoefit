// Stills + video frames, run against the dev server:  ego-browser nodejs < tools/capture.js
// then: tools/encode.sh
const { writeFileSync, mkdirSync, rmSync } = await import('node:fs');
const ROOT = process.env.SHOEFIT_DIR || `${process.env.HOME}/Project/shoefit`, FR = `${ROOT}/node_modules/.capture`, URL_ = 'http://localhost:5188/?shot=1&phase=0.25';
rmSync(FR, { recursive: true, force: true }); mkdirSync(FR, { recursive: true }); mkdirSync(`${ROOT}/docs/shots`, { recursive: true });
const have = (await listTaskSpaces()).find((s) => s.name === 'shoefit demo'), task = have ? await useTaskSpace('shoefit demo') : await createTaskSpace('shoefit demo'), page = task.page('p1');
const size = (w, h, d) => page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: d, mobile: false });
const save = (f, u) => writeFileSync(f, Buffer.from(u.split(',')[1], 'base64'));
await size(1280, 720, 1.5); await page.goto(URL_); await page.waitForFunction(() => window.shoefit, undefined, { timeout: 15000 });
const combos = ['maryjane', 'loafer'].flatMap((shoe) => ['thick', 'thin', 'bare'].map((foot) => ({ foot, shoe })));
for (const c of combos) for (const [tag, o] of [['walk', { phase: 0.58, cam: 'side' }], ['heel', { phase: 0.58, cam: 'heel' }], ['detail', { phase: 0.58, cam: c.shoe === 'maryjane' ? 'buckle' : 'top' }]])
  save(`${ROOT}/docs/shots/${c.shoe}-${c.foot}-${tag}.jpg`, await page.evaluate((a) => { shoefit.goto(a); return document.querySelector('#view').toDataURL('image/jpeg', 0.93); }, { ...c, ...o }));
await size(1280, 720, 1); await page.evaluate(() => window.dispatchEvent(new Event('resize')));
let n = 0;
for (const c of combos) for (const cam of ['side', c.shoe === 'maryjane' ? 'buckle' : 'top', 'heel']) for (let k = 0; k < 2; k++) {
  const f = await page.evaluate(({ c, cam, k }) => { if (!k) shoefit.goto({ ...c, cam, phase: 0.1, warm: 60 }); const out = []; for (let i = 0; i < 30; i++) { shoefit.step(0.0117, 1 / 60, false); shoefit.step(0.0117, 1 / 60); out.push(document.querySelector('#view').toDataURL('image/jpeg', 0.9)); } return out; }, { c, cam, k });
  for (const u of f) save(`${FR}/${String(n++).padStart(5, '0')}.jpg`, u);
}
console.log('frames', n);
