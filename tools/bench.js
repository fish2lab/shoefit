// ego-browser nodejs < tools/bench.js (Vite :5188)
const task = (await listTaskSpaces()).some(t=>t.name==='shoefit demo') ? await useTaskSpace('shoefit demo') : await createTaskSpace('shoefit demo');
const page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
await page.goto('http://localhost:5188/');
await page.waitForFunction(()=>window.shoefit,undefined,{timeout:15000});
for (const shoe of ['maryjane','loafer']) for (const foot of ['thin','thick','bare']) {
  console.log(await page.evaluate(async o=>{
    const demo = window.shoefit;
    demo.goto({...o,phase:0,cam:'hero'});
    const gl = demo.renderer.getContext(), pixel = new Uint8Array(4);
    const intervals = [], times = [];
    let prev;
    for (let i=0;i<102;i++){
      const t=performance.now();
      const start=performance.now();
      demo.step(.01,1/60);
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      if(i>=12) { times.push(performance.now()-start); intervals.push(t-prev); }
      prev=t;
    }
    times.sort((a,b)=>a-b);
    return {...o,focus:document.hasFocus(),throughput:90000/intervals.reduce((a,b)=>a+b),median:times[45],p95:times[85],size:[gl.drawingBufferWidth,gl.drawingBufferHeight],error:gl.getError()};
  },{shoe,foot}));
}
