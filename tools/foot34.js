// Run after tools/lib.js. Same lens, pose and world-space offsets for every bake.
const page = await openShoefit(task.page('p1'), '', { w: 1200, h: A.anatomy ? 800 : 720, dpr: 1.5 });
// tag, shoe, foot, phase, look-at in mm, camera offset in mm
const views = A.anatomy ? [
  ['toes', 'none', 'bare', .21, [0, 12, 189], [5, 258, 56]],
  ['side', 'none', 'bare', .21, [0, 39, 123], [405, 186, 299]],
  ['arch', 'none', 'bare', .21, [0, 43, 110], [-563, 40, 24]],
  ['heel', 'none', 'bare', .21, [0, 56, 52], [320, 92, -266]],
  ['lift', 'none', 'bare', .506, [0, 78, 103], [325, 122, -467]],
  ['pads', 'none', 'bare', .21, [0, 22, 185], [34, 20, 288]],
] : [
  ['medial', 'none', 'bare', .21, [0, 46, 110], [-503, 60, 40]],
  ['digits', 'none', 'bare', .21, [0, 16, 183], [28, 226, 165]],
  ['ankle', 'none', 'bare', .21, [0, 58, 85], [380, 65, -128]],
  ['silk', 'none', 'thin', .21, [0, 39, 123], [285, 169, 366]],
  ['cotton', 'loafer', 'thick', .29, [0, 73, 96], [351, 120, 218]],
  ['strap', 'maryjane', 'bare', .29, [13, 77, 88], [247, 108, 122]],
  ['mary', 'maryjane', 'thin', .21, [0, 52, 116], [490, 175, 244]],
  ['penny', 'loafer', 'bare', .21, [0, 43, 123], [376, 301, 308]],
  ['leather', 'loafer', 'thin', .21, [0, 40, 166], [220, 145, 194]],
  ['sole', 'maryjane', 'thick', .69, [0, 7, 112], [310, 10, -631]],
];
mkdirSync(A.out, {recursive:true});
for (const [tag, shoe, foot, phase, at, from] of views) {
  const data = await page.evaluate(async ({shoe,foot,phase,at,from,anatomy}) => {
    const d = shoefit;
    d.goto({shoe,foot,phase,cam:'top',blur:false});
    // Isolate the near foot for the landmark comparisons.
    if (anatomy) d.legs[1].group.visible = d.stage.props.group.visible = false;
    const v = new d.THREE.Vector3(...at).multiplyScalar(.001);
    const off = d.legs[0].toWorld(v, 0).sub(d.rig.track);
    d.rig.view([...off.toArray().map((a,i)=>a+from[i]/1000),...off.toArray()]);
    d.draw();
    const shot = await grab();
    if (anatomy) d.legs[1].group.visible = d.stage.props.group.visible = true;
    return shot;
  }, {shoe,foot,phase,at,from,anatomy:A.anatomy});
  save(A.out+'/'+tag+'.jpg',data);
}
console.log(A.out);
