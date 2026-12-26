// Stills of any scene:  (echo 'globalThis.ARGS={dir:"/abs/dir",scene:"fit",list:[["name",{phase:.25}]]}'; cat tools/lib.js tools/scenes.js) | ego-browser nodejs
mkdirSync(A.dir, { recursive: true }); const page = await openShoefit(task.page('p1'), `&scene=${A.scene}`, A.size);
for (const [name, state] of A.list) { const [u, r] = await page.evaluate(async (o) => { const r = shoefit.goto(o); return [await grab('#fit,.tag:not([hidden])'), r]; }, state); save(`${A.dir}/${name}.jpg`, u); console.log(name, JSON.stringify(r)); }
