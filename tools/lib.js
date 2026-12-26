// Shared by the capture scripts: cat tools/lib.js tools/<script>.js | ego-browser nodejs   (prepend globalThis.ARGS = {...})
const { writeFileSync, mkdirSync } = await import('node:fs');
const A = globalThis.ARGS || {}, PORT = A.port || 5188, SPACE = A.space || 'shoefit', task = (await listTaskSpaces()).some((s) => s.name === SPACE) ? await useTaskSpace(SPACE) : await createTaskSpace(SPACE);
const save = (f, u) => writeFileSync(f, Buffer.from(u.split(',')[1], 'base64'));
/** Opens the demo at a fixed size and installs grab(overlay): the WebGL canvas, optionally with the HTML read-outs drawn on top. A hidden page may never composite, so nothing here waits for the browser to paint. */
async function openShoefit(page, query = '', { w = 1280, h = 720, dpr = 1.5 } = {}) {
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
  await page.goto(`http://localhost:${PORT}/?shot=1${query}`); await page.waitForFunction(() => window.shoefit || window.__err, undefined, { timeout: 12000 }).catch(() => {}); const err = await page.evaluate(() => window.__err || (window.shoefit ? '' : 'page did not start: ' + performance.getEntriesByType('resource').filter((r) => r.responseStatus >= 400 || !r.responseEnd).map((r) => r.name))); if (err) throw Error(err);
  await page.evaluate(async ([w, h]) => {
    const view = document.querySelector('#view'), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = w; c.height = h; const css = await (await fetch('/src/ui/style.css?direct', { headers: { accept: 'text/css' } })).text();
    const flat = (e) => { const q = e.cloneNode(true), a = [...e.querySelectorAll('canvas')]; q.querySelectorAll('canvas').forEach((t, i) => { const m = document.createElement('img'); m.src = a[i].toDataURL(); m.className = t.className; t.replaceWith(m); }); return new XMLSerializer().serializeToString(q); };
    window.grab = async (overlay) => {
      g.drawImage(view, 0, 0, w, h); const list = overlay ? [...document.querySelectorAll(overlay)] : [];
      if (list.length) { const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px;position:relative;color:#cfd6da;font:12px/1.4 'PingFang SC',system-ui"><style>${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')} *{box-sizing:border-box}</style>${list.map(flat).join('')}</div></foreignObject></svg>`; const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await im.decode(); g.drawImage(im, 0, 0); }
      return c.toDataURL('image/jpeg', .93);
    };
  }, [w, h]);
  return page;
}
