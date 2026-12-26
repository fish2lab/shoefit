// Stills + video frames, run against the dev server:  ego-browser nodejs < tools/capture.js
// then: tools/encode.sh
const { writeFileSync, mkdirSync, rmSync } = await import('node:fs');
const ROOT = process.env.SHOEFIT_DIR || `${process.env.HOME}/Project/shoefit`, FR = `${ROOT}/node_modules/.capture`, URL_ = 'http://localhost:5188/?shot=1&phase=0.25';
rmSync(FR, { recursive: true, force: true }); mkdirSync(FR, { recursive: true }); mkdirSync(`${ROOT}/docs/shots`, { recursive: true });
const have = (await listTaskSpaces()).find((s) => s.name === 'shoefit demo'), task = have ? await useTaskSpace('shoefit demo') : await createTaskSpace('shoefit demo'), page = task.page('p1');
const size = (w, h, d) => page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: d, mobile: false });
const save = (f, u) => writeFileSync(f, Buffer.from(u.split(',')[1], 'base64'));
await size(1280, 720, 1.5); await page.goto(URL_); await page.waitForFunction(() => window.shoefit, undefined, { timeout: 15000 });
await page.evaluate(() => { window.grab = (inset, q) => { const v = document.querySelector('#view'); if (!inset) return v.toDataURL('image/jpeg', q); const c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const g = c.getContext('2d'), k = v.width / 1280, s = document.createElement('canvas'); s.width = 880; s.height = 300; shoefit.drawSection(s);
  g.drawImage(v, 0, 0); g.fillStyle = '#0b0d11cc'; g.fillRect(844 * k, 16 * k, 420 * k, 176 * k); g.drawImage(s, 854 * k, 24 * k, 400 * k, 136 * k); g.fillStyle = '#cfd4de'; g.font = `${13 * k}px sans-serif`; g.fillText(`鞋内剖面  灰=鞋垫 浅=脚底  脚跟离垫 ${shoefit.read().gap.toFixed(1)} mm`, 858 * k, 180 * k); return c.toDataURL('image/jpeg', q); }; });
const combos = ['maryjane', 'loafer'].flatMap((shoe) => ['thick', 'thin', 'bare'].map((foot) => ({ foot, shoe }))), detail = (c) => (c.shoe === 'maryjane' ? 'buckle' : 'top');
for (const c of combos) for (const [tag, o] of [['walk', { phase: 0.44, cam: 'hero' }], ['heel', { phase: 0.46, cam: 'heel' }], ['detail', { phase: 0.58, cam: detail(c) }]])
  save(`${ROOT}/docs/shots/${c.shoe}-${c.foot}-${tag}.jpg`, await page.evaluate((a) => { shoefit.goto(a); return grab(a.cam === 'heel', 0.93); }, { ...c, ...o }));
// one full cycle in the default view: heel strike, foot flat, mid-stance, heel lift, push-off, toe-off, swing, reach
for (const [i, phase] of [0, 0.08, 0.25, 0.44, 0.55, 0.62, 0.74, 0.92].entries()) save(`${FR}/g${i}.jpg`, await page.evaluate((a) => { shoefit.goto(a); return grab(false, 0.93); }, { foot: 'thin', shoe: 'maryjane', cam: 'hero', phase }));
await size(1280, 720, 1); await page.evaluate(() => window.dispatchEvent(new Event('resize')));
let n = 0;
for (const c of combos) for (const cam of ['hero', detail(c), 'heel']) for (let k = 0; k < (cam === 'hero' ? 3 : 2); k++) {
  const f = await page.evaluate(({ c, cam, k }) => { if (!k) shoefit.goto({ ...c, cam, phase: cam === 'hero' ? 0.9 : 0.1, warm: 60 }); const out = []; for (let i = 0; i < 30; i++) { shoefit.step(0.0112, 1 / 60, false); shoefit.step(0.0112, 1 / 60); out.push(grab(cam === 'heel', 0.9)); } return out; }, { c, cam, k });
  for (const u of f) save(`${FR}/${String(n++).padStart(5, '0')}.jpg`, u);
}
console.log('frames', n);
