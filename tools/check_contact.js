// Run with ego-browser nodejs against Vite :5188. Inspect the deformed outer
// layer against the cavity plus the three displacement lobes, in rest space.
const task = (await listTaskSpaces()).some(t=>t.name==='shoefit demo') ? await useTaskSpace('shoefit demo') : await createTaskSpace('shoefit demo');
const page = task.page('p1');
await page.goto('http://localhost:5188/');
await page.waitForFunction(()=>window.shoefit);
for (const shoe of ['maryjane','loafer']) for (const foot of ['thin','thick','bare']) {
  console.log(await page.evaluate(o=>{
    const d = window.shoefit;
    d.goto({...o,phase:0,cam:'hero',warm:6});
    const leg = d.legs[0], layer = leg.sock || leg.skin;
    let worst = 0;
    for (let i=0; i<100; i++) {
      d.step(.01,1/60,false);
      const p = layer.p;
      for (let k=0; k<p.length; k+=3) {
        if (!layer.used[k/3]) continue;
        const x=p[k], y=p[k+1], z=p[k+2];
        if (!Number.isFinite(x+y+z)) throw Error('Nonfinite vertex');
        if (y>.16 || leg.last.rim(x,y,z)>-.002) continue;
        let pen = leg.last.sample(x,y,z);
        for (const b of leg.lobes)
          pen -= b.a*Math.exp(-((x-b.x)**2+(y-b.y)**2+(z-b.z)**2)/b.r2);
        worst = Math.max(worst,pen);
      }
    }
    if (!(worst < .0018)) throw Error('Outer layer through leather');
    return {...o,worstMM:worst*1000};
  },{shoe,foot}));
}
