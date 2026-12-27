// ego-browser nodejs < tools/bench.js   (Vite on :5188; `film` needs the dev server). Run it alone: another page on the GPU makes every number wrong.
// ARGS: scenes, wear: [[shoe, foot]], sizes: [[w, h, dpr]], frames, film: [[reel, shot id]], port, space
//   full   simulate + render + wait for the GPU, i.e. what one frame really costs. The browser throttles requestAnimationFrame in unfocused windows, so that is not used
//   sim    the solver's JS alone; draw = render + wait
//   saves  how much faster `draw` gets with one part left out, its last picture kept where others read it. Parts overlap, they do not add up to `draw`
//          leaving out a shade also leaves out its reflection
//   calls / ktris   what is submitted in one draw, and in the parts that render the scene again
// A frame cannot be cut into timed passes here (2026-12-27, ANGLE/Metal): timer queries span the queue and came to six times the frame, and neither finish() nor
// reading an unrelated target waits. Only reading a pixel that depends on the work does, so every number is a whole draw read back from the canvas.
const A = globalThis.ARGS || {}, NAME = A.space || 'shoefit', task = (await listTaskSpaces()).some((s) => s.name === NAME) ? await useTaskSpace(NAME) : await createTaskSpace(NAME), page = task.page('p1');
const WEAR = A.wear || [['maryjane', 'thin'], ['none', 'bare']], FRAMES = A.frames || 60, FILM = A.film ?? [['closeup', 'mirror']], port = A.port || 5188;

/** runs in the page */
function install() {
  const none = () => {}, px = new Uint8Array(4); window.quant = (a, p) => +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1);
  window.timed = (f) => { const t = performance.now(); f(); return performance.now() - t; };
  const swap = (o, k, v) => { const had = Object.hasOwn(o, k), was = o[k]; o[k] = v; return () => { if (had) o[k] = was; else delete o[k]; }; };
  /** the parts of a draw that can be left out: name -> function that does so and returns its undo */
  window.parts = ({ renderer: r, composer, floor }, mirror) => {
    const list = { shadow: () => swap(r.shadowMap, 'render', none), 'reflect floor': () => swap(floor.mesh, 'onBeforeRender', none), 'shade floor': () => swap(floor.mesh.material, 'visible', false) };
    if (mirror) { list['reflect mirror'] = () => swap(mirror.plane.mesh, 'onBeforeRender', none); list['shade mirror'] = () => swap(mirror.plane.mesh.material, 'visible', false); }
    composer.passes.forEach((p, i) => { list[i ? p.constructor.name.replace(/^_|Pass$/g, '').toLowerCase() : 'scene + ao'] = () => swap(p, 'enabled', false); }); return list;
  };
  /** takes turns, so that a drift of the clock hits every part alike */
  window.ablate = (list, draw, turns) => {
    const t = { all: [] }; for (let i = 0; i < turns + 2; i++) for (const k of ['all', ...Object.keys(list)]) { const undo = list[k]?.(), ms = timed(draw); undo?.(); if (i > 1) (t[k] ||= []).push(ms); }
    const all = quant(t.all, .5); return { draw: all, saves: Object.fromEntries(Object.keys(list).map((k) => [k, +(all - quant(t[k], .5)).toFixed(1)])) };
  };
  /** submitted work of one draw */
  window.count = (r, targets, draw) => {
    const auto = r.info.autoReset, now = () => [r.info.render.calls, r.info.render.triangles], calls = {}, ktris = {}, undo = []; r.info.autoReset = false;
    const add = (k, f) => { const [c, t] = now(); f(); const [d, u] = now(); calls[k] = (calls[k] || 0) + d - c; ktris[k] = (ktris[k] || 0) + (u - t) / 1000; }; let deep = 0;
    for (const [k, o, f] of targets) { const was = o[f]; undo.push(swap(o, f, function (...a) { if (deep) return was.apply(this, a); deep++; add(k, () => was.apply(this, a)); deep--; })); }
    add('all', draw); undo.forEach((f) => f()); r.info.autoReset = auto; for (const k in ktris) ktris[k] = Math.round(ktris[k]); return { calls, ktris };
  };
  window.again = (stage, mirror) => [['shadow', stage.renderer.shadowMap, 'render'], ['reflect floor', stage.floor.mesh, 'onBeforeRender'], ...(mirror ? [['reflect mirror', mirror.plane.mesh, 'onBeforeRender']] : [])];
  window.wait = (gl) => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
}

const size = (w, h, dpr) => page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
for (const [w, h, dpr] of A.sizes || [[1440, 900, 1], [1440, 900, 2]]) {
  await size(w, h, dpr); await page.goto(`http://localhost:${port}/?shot=1`); await page.waitForFunction(() => window.shoefit, undefined, { timeout: 30000 }); await page.evaluate(install); await page.cdp('Page.bringToFront');
  const known = await page.evaluate(() => shoefit.SCENES.map((s) => s.id)), ids = A.scenes || known;
  if (!ids.length || ids.some((id) => !known.includes(id))) throw Error('empty or unknown scene selection');
  for (const id of ids) for (const [shoe, foot] of id === 'fit' ? WEAR.slice(0, 1) : WEAR) console.log(JSON.stringify(await page.evaluate(({ state, FRAMES }) => {
    const d = shoefit, r = d.renderer, gl = r.getContext(), full = [], sim = []; d.goto(state);
    for (let i = 0; i < FRAMES + 10; i++) { const s = performance.now(); d.step(1 / 84, 1 / 60, false); const m = performance.now(); d.draw(); wait(gl); if (i >= 10) { full.push(performance.now() - s); sim.push(m - s); } }
    const { scene, shoe, foot, cam, move, wade } = d.S, { mirror } = d.act, draw = () => { d.draw(); wait(gl); };
    return { scene, shoe, foot, cam, legs: d.legs.length, ...(scene === 'tile' && { move }), ...(scene === 'wet' && { wade }), buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight].join('x'), full: quant(full, .5), p95: quant(full, .95), longest: quant(full, 1), over16: full.filter((v) => v > 1000 / 60).length, over33: full.filter((v) => v > 1000 / 30).length, sim: quant(sim, .5), ...ablate(parts(d.stage, mirror), draw, Math.ceil(FRAMES / 4)), ...count(r, again(d.stage, mirror), draw), heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), textures: r.info.memory.textures };
  }, { state: { scene: id, shoe, foot, phase: 0, warm: 4 }, FRAMES })));
}
// One 4K frame of a storyboard shot, per exposure and per frame. shot: its id, or the name of its world
for (const [reel, id] of FILM) {
  await size(1920, 1080, 2); await page.goto(`http://localhost:${port}/film.html?reel=${reel}`); await page.waitForFunction(() => window.film, undefined, { timeout: 30000 }); await page.evaluate(install); await page.cdp('Page.bringToFront');
  const shot = await page.evaluate((id) => film.shots.find((s) => s.id === id || s.world[0] === id)?.id, id); if (!shot) throw Error('unknown shot ' + id);
  console.log(JSON.stringify(await page.evaluate(async ({ shot, n }) => {
    film.open(shot); film.frame(n); const { stage, cam, type } = film.parts, { mirror } = film.world.act ?? {}, r = stage.renderer, one = new Float32Array(4), draw = () => { cam.expose(1 / n); r.readRenderTargetPixels(cam.sum[0], 0, 0, 1, 1, one); };
    const frame = [], jpeg = [], sim = []; for (let i = 0; i < 3; i++) { const was = film.advance; let js = 0; film.advance = function (t) { js += timed(() => was.call(this, t)); }; frame.push(timed(() => { film.frame(n); type.g.getImageData(0, 0, 1, 1); })); delete film.advance; sim.push(js); const s = performance.now(); await film.grab(); jpeg.push(performance.now() - s); }
    return { film: shot, world: film.shot.world[0], buffer: film.size.join('x'), exposures: n, frame: quant(frame, .5), sim: quant(sim, .5), jpeg: quant(jpeg, .5), ...ablate(parts(stage, mirror), draw, 5), ...count(r, again(stage, mirror), draw) };
  }, { shot, n: 8 })));
}
