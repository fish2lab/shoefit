// ego-browser nodejs < tools/playback.js (Vite :5188)
const task = (await listTaskSpaces()).some(t=>t.name==='shoefit demo') ? await useTaskSpace('shoefit demo') : await createTaskSpace('shoefit demo');
const page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
await page.goto('http://localhost:5188/');
await page.waitForFunction(()=>window.shoefit,undefined,{timeout:15000});
await page.cdp('Page.bringToFront');
for (const shoe of ['maryjane','loafer']) for (const foot of ['thin','thick','bare']) {
  console.log(await page.evaluate(async o=>{
    const demo = window.shoefit;
    Object.assign(demo.S,o);
    demo.rebuild();
    const stamps = [];
    for (let i=0;i<151;i++){
      await new Promise(requestAnimationFrame);
      if(i>=30) stamps.push(performance.now());
    }
    const intervals = stamps.slice(1).map((t,i)=>t-stamps[i]).sort((a,b)=>a-b);
    return {...o,focus:document.hasFocus(),fps:120000/(stamps[120]-stamps[0]),median:intervals[60],p95:intervals[114],phase:demo.S.phase};
  },{shoe,foot}));
}
