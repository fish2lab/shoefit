// (echo 'globalThis.ARGS={out:"/abs/dir",port:5188,w:960,h:540,dpr:1,n:16,shutter:0.5,pages:2}'; cat tools/film.js) | ego-browser nodejs
// One run per space and output folder. touch <out>/STOP to interrupt; remove it to resume.
const { writeFileSync, mkdirSync, existsSync, readFileSync, renameSync, readdirSync, statSync } = await import('node:fs');
const { createHash } = await import('node:crypto'), { homedir } = await import('node:os');
const A = globalThis.ARGS, { out, root = homedir() + '/Project/shoefit', space = 'shoefit-film', reel = '', n = 16, shutter = 0.5, w = 960, h = 540, dpr = 1, pages = 1 } = A;
if (![w, h, n, pages].every((v) => Number.isInteger(v) && v > 0) || !(dpr > 0 && dpr <= 2 && shutter >= 0 && shutter <= 1) || !['', 'closeup', 'study', 'lab'].includes(reel)) throw Error('invalid render settings');
mkdirSync(out, { recursive: true });
const stop = () => existsSync(out + '/STOP'), t0 = Date.now();
function digest(paths) {
  const hash = createHash('sha256');
  function add(p) {
    if (statSync(root + '/' + p).isDirectory()) return readdirSync(root + '/' + p).sort().forEach((name) => add(p + '/' + name));
    if (!p.endsWith('.DS_Store')) hash.update(p).update(readFileSync(root + '/' + p));
  }
  paths.forEach(add); return hash.digest('hex');
}
const version = () => ({ source: digest(['src', 'film.html', 'pnpm-lock.yaml', 'tools/film.js']), assets: digest(['public/assets']) });
const inputs = version();
/** the typefaces set into the frames, each with the licence that travels with them */
function fonts() {
  const dir = root + '/src/film/fonts/', all = readdirSync(dir);
  return all.filter((f) => /\.(ttf|otf|woff2?)$/.test(f)).sort().map((file) => {
    const licence = all.find((f) => f === `OFL-${file.split('-')[0]}.txt`); if (!licence) throw Error('no licence for ' + file);
    return { file, licence, sha256: createHash('sha256').update(readFileSync(dir + file)).digest('hex') };
  });
}
function save(file, bytes) { writeFileSync(file + '.part', bytes); renameSync(file + '.part', file); }
const task = (await listTaskSpaces()).some((s) => s.name === space) ? await useTaskSpace(space) : await createTaskSpace(space);
const pool = [task.page('p1')];
async function start(page) {
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
  await page.goto(`http://localhost:${A.port || 5188}/film.html?reel=${reel}`);
  await page.waitForFunction(() => window.film, undefined, { timeout: 20000 });
  const size = await page.evaluate(() => film.size);
  if (size[0] !== Math.floor(w * dpr) || size[1] !== Math.floor(h * dpr)) throw Error('wrong framebuffer dimensions');
}
function frames(s) {
  if (A.pick) return [...new Set(A.pick.map((u) => {
    if (!(u >= 0 && u <= 1)) throw Error('invalid pick');
    return Math.min(s.frames - 1, Math.floor(u * s.frames));
  }))].sort((a, b) => a - b);
  return Array.from({ length: s.frames }, (_, i) => i).slice(...(A.range || []));
}
const pad = (i, k) => String(i).padStart(k, '0');
const path = (s, f) => out + '/' + (A.pick ? `${pad(s.start, 3)}-${s.id}-${pad(f, 3)}` : pad(s.start * 21 + f, 5)) + '.jpg';
async function reusable(page, file) {
  if (A.redo || !existsSync(file)) return false;
  const b = readFileSync(file);
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8 || b.readUInt16BE(b.length - 2) !== 0xffd9) return false;
  return page.evaluate(async (data) => {
    try {
      const img = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + data)).blob());
      const ok = img.width === film.size[0] && img.height === film.size[1]; img.close(); return ok;
    } catch { return false; }
  }, b.toString('base64'));
}
async function render(page, s) {
  const pending = [], startTime = Date.now();
  for (const f of frames(s)) if (!await reusable(page, path(s, f))) pending.push(f);
  if (!pending.length || stop()) return;
  await page.evaluate((id) => film.open(id), s.id);
  // Limit replay as well as exposure work per call, even for a single missing tail frame.
  const chunk = Math.max(1, Math.floor(48 / (n + 6)));
  let cursor = 0;
  for (const f of pending) {
    while (cursor < f && !stop()) {
      cursor = await page.evaluate(({ to, n, shutter }) => { film.skip(to, n, shutter); return film.f; }, { to: Math.min(cursor + chunk, f), n, shutter });
    }
    if (stop()) return;
    const data = await page.evaluate(async ({ id, f, n, shutter }) => {
      if (film.shot.id !== id || film.f !== f) throw Error('another run is driving this page');
      film.frame(n, shutter); return film.grab();
    }, { id: s.id, f, n, shutter });
    save(path(s, f), Buffer.from(data.split(',')[1], 'base64')); cursor++;
  }
  console.log(s.id, pending.length + 'f', ((Date.now() - startTime) / 1000).toFixed(1) + 's');
}
try {
  await start(pool[0]);
  const shots = await pool[0].evaluate(() => film.shots.map(({ id, start, frames }) => ({ id, start, frames })));
  const todo = shots.filter((s) => !A.shots || A.shots.includes(s.id)).sort((a, b) => b.frames - a.frames);
  if (!todo.length || A.shots?.some((id) => !todo.some((s) => s.id === id)) || todo.some((s) => !frames(s).length)) throw Error('empty or unknown shot/frame selection');
  const manifest = out + '/manifest.json', spec = JSON.stringify({ ...inputs, fonts: fonts(), reel, shots, w, h, dpr, shutter, n, seed: 7, fps: 30 }, null, 2);
  if (existsSync(manifest) ? readFileSync(manifest, 'utf8') !== spec : readdirSync(out).some((p) => p.endsWith('.jpg'))) throw Error('incompatible render directory, use a fresh one');
  save(manifest, spec);
  while (pool.length < Math.min(pages, todo.length)) pool.push(await task.newPage());
  await Promise.all(pool.slice(1).map(start));
  const results = await Promise.allSettled(pool.map(async (page) => {
    for (let s; !stop() && (s = todo.shift());) {
      for (let tries = 0; ; tries++) {
        try { await render(page, s); break; }
        catch (e) {
          if (tries >= 3 || JSON.stringify(version()) !== JSON.stringify(inputs)) throw e;
          console.log(s.id, 'retry', tries + 1, e.message); await start(page);
        }
      }
    }
  }));
  for (const r of results) if (r.status === 'rejected') throw r.reason;
  if (stop()) throw Error('render interrupted');
  console.log('total', ((Date.now() - t0) / 1000).toFixed(0) + 's');
} finally { await Promise.all(pool.slice(1).map((p) => p.close())); }
