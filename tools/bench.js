// ego-browser nodejs < tools/bench.js   (Vite on :5188)
// `full` = simulate + render + wait for the GPU (readPixels), i.e. what one frame really costs; the browser throttles requestAnimationFrame in unfocused windows, so that is not used.
const SCENES = globalThis.ARGS?.scenes || ['walk', 'fit', 'wet'], NAME = globalThis.ARGS?.space || 'shoefit', task = (await listTaskSpaces()).some((s) => s.name === NAME) ? await useTaskSpace(NAME) : await createTaskSpace(NAME), page = task.page('p1');
for (const [w, h, dpr] of [[1440, 900, 1], [1440, 900, 2]]) {
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
  await page.goto(`http://localhost:${globalThis.ARGS?.port || 5188}/`); await page.waitForFunction(() => window.shoefit, undefined, { timeout: 30000 }); await page.cdp('Page.bringToFront');
  for (const scene of SCENES) for (const [shoe, foot] of scene === 'fit' ? [['maryjane', 'thin']] : ['maryjane', 'loafer'].flatMap((s) => ['thin', 'thick', 'bare'].map((f) => [s, f]))) console.log(JSON.stringify(await page.evaluate(async (o) => {
    const d = shoefit, gl = d.renderer.getContext(), px = new Uint8Array(4), q = (a, p) => +a.sort((x, y) => x - y)[Math.floor(a.length * p)].toFixed(1), t = [];
    d.goto({ ...o, phase: 0, cam: o.scene === 'fit' ? 'grid' : 'hero' }); for (let i = 0; i < 90; i++) { const s = performance.now(); d.step(1 / 84, 1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i >= 10) t.push(performance.now() - s); }
    return { ...o, buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight].join('x'), fullFPS: +(1000 * t.length / t.reduce((a, b) => a + b, 0)).toFixed(1), fullMedianMS: q(t, .5), fullP95MS: q(t, .95), longestMS: q(t, .999), over33: t.filter((v) => v > 1000 / 30).length, simMS: +d.stat.sim.toFixed(1) };
  }, scene === 'fit' ? { scene } : { scene, shoe, foot })));
}
