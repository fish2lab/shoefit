// Stills + video frames, run against the dev server:  ego-browser nodejs < tools/capture.js
// then: tools/encode.sh
const { writeFileSync, mkdirSync, rmSync } = await import('node:fs');
const ROOT = process.env.SHOEFIT_DIR || `${process.env.HOME}/Project/shoefit`, FR = `${ROOT}/node_modules/.capture`, URL_ = 'http://localhost:5188/?shot=1&phase=0.25';
rmSync(FR, { recursive: true, force: true }); mkdirSync(FR, { recursive: true }); mkdirSync(`${ROOT}/docs/shots`, { recursive: true });
const have = (await listTaskSpaces()).find((s) => s.name === 'shoefit demo'), task = have ? await useTaskSpace('shoefit demo') : await createTaskSpace('shoefit demo'), page = task.page('p1');
const size = (w, h, d) => page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: d, mobile: false });
const save = (f, u) => writeFileSync(f, Buffer.from(u.split(',')[1], 'base64'));
await size(1280, 720, 1.5); await page.goto(URL_); await page.waitForFunction(() => window.shoefit, undefined, { timeout: 15000 });
await page.evaluate(() => {
  const v = document.querySelector('#view'), canvas = document.createElement('canvas');
  canvas.width = 1280; canvas.height = 720;
  const g = canvas.getContext('2d');
  window.grab = (label) => {
    if (!label) return v.toDataURL('image/jpeg',.95);
    const {gap,buckle,lobes} = shoefit.read(), cam = shoefit.S.cam;
    const metric = cam === 'heel' ? ['离垫',gap] : cam === 'buckle' ? ['扣位移',buckle] : cam === 'top' ? ['鞋面形变',lobes[0]] : null;
    g.drawImage(v,0,0,1280,720);
    g.font = '500 19px sans-serif';
    const caption = label + (metric ? '    /    '+metric[0]+'  '+metric[1].toFixed(1)+' mm' : '');
    g.fillStyle = '#0e101aaf';
    g.beginPath(); g.roundRect(30,28,g.measureText(caption).width+38,46,23); g.fill();
    g.fillStyle = '#fff'; g.fillText(caption,49,58);
    return canvas.toDataURL('image/jpeg',.94);
  };
});
const combos = ['maryjane','loafer'].flatMap(shoe => ['thin','thick','bare'].map(foot=>({shoe,foot})));
const detail = c => c.shoe === 'maryjane' ? 'buckle' : 'top';
const results = [];
for (const c of combos) for (const [tag,cam,phase] of [
  ['walk','hero',.96],['heel','heel',.43],['detail',detail(c),.43],
  ['seated','heel',.18],['relaxed',detail(c),.18],
]) {
  const [img,metrics] = await page.evaluate(o=>[ (shoefit.goto(o),grab()),shoefit.read() ],{...c,cam,phase});
  save(`${ROOT}/docs/shots/${c.shoe}-${c.foot}-${tag}.jpg`,img);
  const {gap,buckle,lobes,tension,press} = metrics;
  results.push({...c,cam,phase,gap,buckle,lobes,tension,press});
}
writeFileSync(ROOT+'/docs/metrics.json',JSON.stringify(results,null,2)+'\n');
for (const [i,phase] of [0,.08,.25,.43,.55,.62,.74,.92].entries())
  save(`${FR}/g${i}.jpg`,await page.evaluate(phase=>{shoefit.goto({foot:'thin',shoe:'maryjane',cam:'hero',phase});return grab()},phase));
let n = 0;
for (const c of combos) for (const cam of ['hero',detail(c),'heel']) {
  const label = (c.shoe==='maryjane'?'玛丽珍':'乐福鞋')+'   ·   '+({thin:'薄白袜',thick:'厚白袜',bare:'裸足'})[c.foot];
  for (let k=0;k<(cam==='hero'?4:3);k++) {
    const frames = await page.evaluate(({c,cam,k,label})=>{
      const wide = cam==='hero';
      if (!k) shoefit.goto({...c,cam,phase:wide?.90:.12,warm:48});
      const out = [];
      const dp = wide ? 1/72 : .48/108;
      for(let i=0;i<18;i++) {
        shoefit.step(dp,1/60,false); shoefit.step(dp,1/60);
        out.push(grab(label));
      }
      return out;
    },{c,cam,k,label});
    for(const u of frames) save(`${FR}/${String(n++).padStart(5,'0')}.jpg`,u);
  }
}
console.log('frames',n);
