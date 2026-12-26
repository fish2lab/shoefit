// Film frames. (echo 'globalThis.ARGS={out:"/abs/dir",port,w,h,dpr,n:16,reel:"closeup",shots:["edge"],pick:[0.1,0.5,0.9],pages:2}'; cat tools/film.js) | ego-browser nodejs
// pick: only these moments of each shot, for a storyboard; the frames in between are walked through with one exposure at no cost. Without it every frame, named by its place in the film.
// Killing the ego-browser command does not stop this: it runs on inside ego. To stop it, touch <out>/STOP. One run per task space: two would share the pages.
const { writeFileSync, mkdirSync, existsSync } = await import('node:fs'); const A = globalThis.ARGS, SPACE = A.space || 'shoefit-film', t0 = Date.now(); mkdirSync(A.out, { recursive: true });
const task = (await listTaskSpaces()).some((s) => s.name === SPACE) ? await useTaskSpace(SPACE) : await createTaskSpace(SPACE), pages = await Promise.all(Array.from({ length: A.pages || 1 }, (_, i) => (i ? task.newPage() : task.page('p1')))); const log = [];
const start = async (page) => { await page.cdp('Emulation.setDeviceMetricsOverride', { width: A.w || 960, height: A.h || 540, deviceScaleFactor: A.dpr || 1, mobile: false }); await page.goto(`http://localhost:${A.port || 5188}/film.html${A.reel ? '?reel=' + A.reel : ''}`); await page.waitForFunction(() => window.film, undefined, { timeout: 20000 }); };
await Promise.all(pages.map(start)); const all = await pages[0].evaluate(() => film.shots.map((s) => ({ id: s.id, start: s.start, frames: s.frames }))), todo = all.filter((s) => !A.shots || A.shots.includes(s.id)).sort((a, b) => b.frames - a.frames);
await Promise.all(pages.map(async (page) => {
  const stop = () => existsSync(`${A.out}/STOP`);
  for (let s; !stop() && (s = todo.shift());) {
    const want = A.pick ? A.pick.map((u) => Math.min(s.frames - 1, Math.floor(u * s.frames))) : [...Array(s.frames).keys()].slice(...(A.range || [])), name = (f) => (A.pick ? `${String(s.start).padStart(3, '0')}-${s.id}-${String(f).padStart(3, '0')}.jpg` : `${String(s.start * 21 + f).padStart(5, '0')}.jpg`), t1 = Date.now();
    const left = want.filter((f) => A.pick || A.redo || !existsSync(`${A.out}/${name(f)}`)); if (!left.length) continue; const k = (A.n || 16) * (A.w || 960) * (A.h || 540) * (A.dpr || 1) ** 2 > 4e7 ? 1 : 6;      /* a call may take 15 s at most */
    try { await page.evaluate((id) => { film.open(id); }, s.id);
    for (let i = 0; i < left.length && !stop(); i += k) for (const [f, u] of await page.evaluate(async ({ id, list, n }) => { const out = []; for (const f of list) { film.skip(f); if (film.shot.id !== id || film.f !== f) throw new Error(`another run is driving this page: ${film.shot.id} ${film.f}`); film.frame(n); out.push([f, await film.grab()]); } return out; }, { id: s.id, list: left.slice(i, i + k), n: A.n || 16 })) writeFileSync(`${A.out}/${name(f)}`, Buffer.from(u.split(',')[1], 'base64')); } catch (e) { s.tries = (s.tries || 0) + 1; log.push(`${s.id} failed (${s.tries}): ${String(e.message || e).slice(0, 80)}`); if (s.tries > 3) throw e; todo.unshift(s); await start(page); continue; }
    log.push(`${s.id} ${left.length}f ${((Date.now() - t1) / 1000).toFixed(1)}s`);
  }
})); await Promise.all(pages.slice(1).map((p) => p.close())); console.log(log.join(' | '), '| total', ((Date.now() - t0) / 1000).toFixed(0) + ' s');
